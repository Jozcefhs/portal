import { hasFullModuleAccess } from './module-authority.js';
function clean(value) {
  return String(value ?? '').trim();
}

function lower(value) {
  return clean(value).toLowerCase();
}

export const REQUISITION_STATUS = Object.freeze({
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  ACCOUNTS_CONFIRMED: 'Accounts Confirmed',
  ADMIN_REVIEWED: 'Admin Reviewed',
  MANAGEMENT_AUTHORIZED: 'Management Authorized',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  POSTED: 'Posted'
});

const TRANSITIONS = Object.freeze({
  [REQUISITION_STATUS.SUBMITTED]: Object.freeze({
    role: 'Accounts Officer',
    nextStatus: REQUISITION_STATUS.ACCOUNTS_CONFIRMED,
    event: 'Confirmed',
    stage: 'accounts',
    verb: 'confirm'
  }),
  [REQUISITION_STATUS.ACCOUNTS_CONFIRMED]: Object.freeze({
    role: 'Admin',
    nextStatus: REQUISITION_STATUS.ADMIN_REVIEWED,
    event: 'Reviewed',
    stage: 'admin-review',
    verb: 'review'
  }),
  [REQUISITION_STATUS.ADMIN_REVIEWED]: Object.freeze({
    role: 'Director or Super Admin',
    roles: ['Director', 'Super Admin'],
    nextStatus: REQUISITION_STATUS.APPROVED,
    event: 'Approved',
    stage: 'director',
    verb: 'approve'
  }),
  [REQUISITION_STATUS.MANAGEMENT_AUTHORIZED]: Object.freeze({
    role: 'Director or Super Admin',
    roles: ['Director', 'Super Admin'],
    nextStatus: REQUISITION_STATUS.APPROVED,
    event: 'Approved',
    stage: 'director',
    verb: 'approve'
  }),
  [REQUISITION_STATUS.APPROVED]: Object.freeze({
    role: 'Accounts Officer',
    nextStatus: REQUISITION_STATUS.POSTED,
    event: 'Posted',
    stage: 'posting',
    verb: 'post and pay'
  })
});

export function requisitionWorkflowStatus(record = {}) {
  const status = lower(record.Status);
  if (status === 'approved' && !record.ApprovalFlow && !clean(record.AdminReviewedAt)) {
    // Records approved under the previous workflow still require the new
    // administrative approval before Accounts may post or pay them.
    return REQUISITION_STATUS.MANAGEMENT_AUTHORIZED;
  }
  return ({
    draft: REQUISITION_STATUS.DRAFT,
    submitted: REQUISITION_STATUS.SUBMITTED,
    confirmed: REQUISITION_STATUS.ACCOUNTS_CONFIRMED,
    'accounts confirmed': REQUISITION_STATUS.ACCOUNTS_CONFIRMED,
    'admin reviewed': REQUISITION_STATUS.ADMIN_REVIEWED,
    authorized: REQUISITION_STATUS.MANAGEMENT_AUTHORIZED,
    authorised: REQUISITION_STATUS.MANAGEMENT_AUTHORIZED,
    'management authorized': REQUISITION_STATUS.MANAGEMENT_AUTHORIZED,
    'management authorised': REQUISITION_STATUS.MANAGEMENT_AUTHORIZED,
    approved: REQUISITION_STATUS.APPROVED,
    rejected: REQUISITION_STATUS.REJECTED,
    posted: REQUISITION_STATUS.POSTED,
    paid: REQUISITION_STATUS.POSTED,
    processed: REQUISITION_STATUS.POSTED
  })[status] || clean(record.Status);
}

export function requisitionCapabilities(user = {}) {
  const role = clean(user.assignedRole || user.AssignedRole || user.role || user.Role || user.UserRole);
  const full = hasFullModuleAccess(user, 'financeRequests');
  return {
    canConfirmRequisitions: full || role === 'Accounts Officer',
    canReviewRequisitions: full || role === 'Admin',
    canApproveRequisitions: full || ['Director', 'Super Admin'].includes(role) || hasPrincipalApprovalGrant(user),
    canApproveFinalStage: full || hasPrincipalApprovalGrant(user),
    canPostRequisitions: full || role === 'Accounts Officer'
  };
}

// This is an approval grant, not accounting or payment-posting authority.
// Callers supply the server-resolved staff identity, never request-body grants.
export function hasPrincipalApprovalGrant(user = {}) {
  return !['External Auditor', 'Vendor User'].includes(clean(user.assignedRole || user.AssignedRole || user.role || user.Role))
    && user.approvalEnabled === true;
}

export function assertPrincipalApprovalScope(user, record) {
  const value = record.SettlementId ? Number(record.AmountCents) / 100 : Number(record.ImprestNo ? record.ProposedAmount ?? record.AmountRequested : record.Amount);
  const maximum = Number(user.approvalMaxAmount);
  const accounts = Array.isArray(user.approvalAccounts) ? user.approvalAccounts.map(lower) : [];
  const required = record.SettlementId
    ? [record.PayableAccount, ...(record.Allocations || []).map(row => row.PayableAccount || record.PayableAccount)]
    : record.ImprestNo ? [] : [record.BillNo ? record.AccountCode : record.ExpenseAccount];
  if (!hasPrincipalApprovalGrant(user) || !Number.isFinite(value) || value <= 0
      || !Number.isFinite(maximum) || maximum <= 0 || value > maximum) {
    throw Object.assign(new Error('This request exceeds your financial document approval amount limit.'), { status: 403 });
  }
  if (required.some(code => !clean(code) || !accounts.includes(lower(code)))) {
    throw Object.assign(new Error('This request uses an account code outside your financial document approval permission.'), { status: 403 });
  }
}

function customLevel(record) {
  const flow = record.ApprovalFlow;
  const decisions = record.ApprovalDecisions || [];
  if (!Array.isArray(flow.Levels) || !flow.Levels.length || !Array.isArray(decisions)
      || (flow.Scope && lower(record.BranchId || 'main') !== flow.Scope)) {
    throw Object.assign(new Error('Check the saved approval route and branch.'),{status:409});
  }
  let cursor = 0;
  for (const [index, level] of flow.Levels.entries()) {
    const remaining = new Set(level.officers);
    while (remaining.size && cursor < decisions.length) {
      const vote = decisions[cursor++];
      if (vote.Level !== level.number || vote.Decision !== 'Approved' || !remaining.delete(lower(vote.Username))) {
        throw Object.assign(new Error('The approval history does not match this route.'),{status:409});
      }
      if (level.mode === 'any') remaining.clear();
    }
    if (remaining.size) {
      const final = index === flow.Levels.length - 1 && (remaining.size === 1 || level.mode === 'any');
      const officers = [...remaining];
      return { custom:true, level:level.number, stage:'level-' + level.number + '-' + cursor + '-rev-' + (record.RevisionNumber || 1),
        role:`Level ${level.number} · ${level.name} (${officers.join(level.mode === 'all' ? ' and ' : ' or ')})`,
        officers, verb:'approve', nextStatus:final ? 'Approved' : 'Submitted', event:final ? 'Approved' : 'Reviewed' };
    }
  }
  throw Object.assign(new Error('No further approval is due.'),{status:409});
}

export function approvalDecisionFields(record, transition, user, at, method, notes, signed = false) {
  if (!transition?.custom) return {};
  const vote = { Stage:transition.stage, Signed:signed, Level:transition.level, Username:lower(user.username), By:clean(user.displayName || user.username),
    Decision:transition.event === 'Rejected' ? 'Rejected' : 'Approved', At:at, Method:method, Notes:clean(notes).slice(0,1000) };
  return { ApprovalDecisions:[...(record.ApprovalDecisions || []),vote] };
}

export function checkRouteAmount(flow, value) {
  if (flow?.Version === 2 && (!Number.isFinite(value) || value < flow.Minimum || (flow.NextMinimum != null && value >= flow.NextMinimum))) {
    throw Object.assign(new Error('This amount changes the approval route. Create a new request for the revised amount.'),{status:409});
  }
}

function customOfficerAllowed(record, transition, user) {
  const username = lower(user.username), role = clean(user.assignedRole || user.role);
  const branch = lower(user.branchId);
  return transition.officers.includes(username) && username !== lower(record.RequestedByUsername)
    && user.subscriptionReadOnly !== true && user.subscriptionActive !== false
    && !['Vendor User','External Auditor','Sales Personnel'].includes(role)
    && (!branch || branch === 'all' || branch === lower(record.BranchId || 'main'))
    && (!Array.isArray(user.allowedSections) || user.allowedSections.includes(record.SettlementId ? 'vendorSettlements' : 'financeRequests'));
}

export function requisitionPendingTransition(record = {}) {
  const status = requisitionWorkflowStatus(record);
  if (record.ApprovalFlow?.Version === 2 && status === 'Approved' && (record.BillNo || record.ImprestNo)) {
    return { role:'Accounts Officer', stage:'accounts', verb:record.ImprestNo ? 'issue imprest' : 'process supplier bill' };
  }
  if (!record.ApprovalFlow || !['Submitted', 'Accounts Confirmed', 'Admin Reviewed', 'Management Authorized'].includes(status)) {
    return TRANSITIONS[status] || null;
  }
  if (record.ApprovalFlow.Version === 2) return customLevel(record);
  const stages = validateApprovalStages(record.ApprovalFlow.Stages);
  const completed = { Submitted: -1, 'Accounts Confirmed': 0, 'Admin Reviewed': 1, 'Management Authorized': 1 }[status];
  const stage = APPROVAL_STAGES.find((s, index) => index > completed && stages.includes(s.id));
  if (!stage) throw Object.assign(new Error('The saved approval path does not match this request. Contact an administrator.'), { status: 409 });
  const original = Object.values(TRANSITIONS).find(t => t.stage === stage.id);
  const final = stages.at(-1) === stage.id;
  return { ...original, nextStatus: final ? 'Approved' : original.nextStatus,
    event: final ? 'Approved' : original.event };
}

export const APPROVAL_STAGES = Object.freeze([
  { id: 'accounts', label: 'Accounts confirmation' },
  { id: 'admin-review', label: 'Admin review' },
  { id: 'director', label: 'Final approval (Director / Super Admin / authorised officer)' }
]);

export function validateApprovalStages(stages) {
  const ordered = APPROVAL_STAGES.map(s => s.id);
  if (!Array.isArray(stages) || !stages.length || stages.some(s => !ordered.includes(s)) || new Set(stages).size !== stages.length) {
    throw Object.assign(new Error('Select at least one valid approval stage for each request type.'), { status: 400 });
  }
  return ordered.filter(s => stages.includes(s));
}

export function approvalFlowLabel(record = {}) {
  if (record.ApprovalFlow?.Version === 2) {
    const flow = record.ApprovalFlow;
    return flow.Name + ' · ' + [...flow.Levels.map(l=>l.number + '. ' + l.name + ' (' + l.officers.join(l.mode === 'all' ? ' and ' : ' or ') + ')'), record.ImprestNo ? 'Accounts issues imprest' : 'Accounts records payment'].join(' → ');
  }
  const stages = record.ApprovalFlow ? validateApprovalStages(record.ApprovalFlow.Stages) : APPROVAL_STAGES.map(s => s.id);
  return [...APPROVAL_STAGES.filter(s => stages.includes(s.id)).map(s => s.label), 'Accounts records payment'].join(' → ');
}

export function withApprovalRoute(record, user = {}) {
  if ((record.BillNo || record.ImprestNo) && !record.ApprovalFlow) return record;
  const pending = requisitionPendingTransition(record);
  if (pending?.custom) return { ...record, PendingApproval:{ ...pending, canAct:customOfficerAllowed(record,pending,user) }, ApprovalFlowLabel:approvalFlowLabel(record) };
  return { ...record, PendingApproval: pending?.nextStatus === 'Approved'
    ? { ...pending, role: `${pending.role} or authorised officer` } : pending, ApprovalFlowLabel: approvalFlowLabel(record) };
}

export function assertRequisitionTransition(record = {}, userRole = '', requestedStatus = '') {
  const currentStatus = requisitionWorkflowStatus(record);
  const transition = requisitionPendingTransition(record);
  const user = typeof userRole === 'object' && userRole !== null ? userRole : { role: userRole };
  const role = clean(user.assignedRole || user.role);
  const nextStatus = requisitionWorkflowStatus({
    Status: requestedStatus,
    AdminReviewedAt: lower(requestedStatus) === 'approved' ? 'pending' : ''
  });

  if (!transition) {
    const err = new Error(`A requisition in ${currentStatus || 'an unknown state'} cannot be advanced.`);
    err.status = 409;
    err.code = 'REQUISITION_STAGE_COMPLETE';
    throw err;
  }
  const full = hasFullModuleAccess(user, record.SettlementId ? 'vendorSettlements' : 'financeRequests');
  if (transition.custom) {
    if (!customOfficerAllowed(record,transition,user)) {
      throw Object.assign(new Error('Only a different, assigned officer at the current level can decide this request.'),{status:403});
    }
    if (hasPrincipalApprovalGrant(user)) assertPrincipalApprovalScope(user, record);
    if (nextStatus === 'Rejected') return { ...transition, currentStatus, nextStatus, event:'Rejected' };
    if (nextStatus !== transition.nextStatus) throw Object.assign(new Error('Approve the current level first.'),{status:409});
    return { ...transition, currentStatus, nextStatus };
  }
  const delegated = !full && transition.nextStatus === REQUISITION_STATUS.APPROVED && hasPrincipalApprovalGrant(user); // Any enabled final stage; never payment posting.
  if (!full && !(transition.roles || [transition.role]).includes(role) && !delegated) {
    const err = new Error(`Only ${transition.role} can ${transition.verb} a requisition at the ${currentStatus} stage.`);
    err.status = 403;
    err.code = 'REQUISITION_STAGE_ROLE_REQUIRED';
    throw err;
  }
  if (delegated) assertPrincipalApprovalScope(user, record);
  if (nextStatus === REQUISITION_STATUS.REJECTED) {
    if (currentStatus === REQUISITION_STATUS.APPROVED) {
      const err = new Error('An approved requisition must be posted and paid by Accounts; it can no longer be rejected in this workflow.');
      err.status = 409;
      err.code = 'REQUISITION_ALREADY_APPROVED';
      throw err;
    }
    return { ...transition, currentStatus, nextStatus, event: 'Rejected' };
  }
  if (nextStatus !== transition.nextStatus) {
    const err = new Error(`${currentStatus} must move to ${transition.nextStatus}; requisition stages cannot be skipped or reordered.`);
    err.status = 409;
    err.code = 'REQUISITION_STAGE_ORDER_REQUIRED';
    throw err;
  }
  return { ...transition, currentStatus, nextStatus };
}
