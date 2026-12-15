import { hasFullModuleAccess } from './module-authority.js';
import { assignedStaffBranches } from './staff-branch-access.js';
import { getDocument, batchCommitDocuments, listCollection } from './firestore.js';
import { resolveOrganizationConfig } from './organization-config.js';
import { normalizeSchoolStructure } from './school-scope.js';
import { sectionAccessFor } from './staff-auth.js';
import { APPROVAL_STAGES, validateApprovalStages, approvalFlowLabel } from './requisition-workflow.js';

const clean = value => String(value ?? '').trim();
const lower = value => clean(value).toLowerCase();
const defaults = () => ({ staff: APPROVAL_STAGES.map(s => s.id), vendor: APPROVAL_STAGES.map(s => s.id) });
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const branchKey = (id, branch) => id + '-branch-' + encodeURIComponent(lower(branch));
const routeKinds = ['staff','vendor','imprest','bill'];
const emptyRoutes = () => Object.fromEntries(routeKinds.map(kind=>[kind,[]]));
export function canManageApprovalSettings(user = {}, branch = false) {
  return clean(user.assignedRole || user.AssignedRole || user.role || user.Role) === 'Super Admin'
    || ((branch || assignedStaffBranches(user) === null) && hasFullModuleAccess(user, ['financeRequests', 'vendorSettlements']));
}
async function load(env) {
  const organizationProfile = await getDocument(env, 'settings', 'organisationProfile');
  const config = resolveOrganizationConfig({ env, organizationProfile });
  const id = `requisition-approvals-${config.Edition}`;
  const record = await getDocument(env, 'settings', id);
  const policies = record ? { staff: validateApprovalStages(record.Policies?.staff), vendor: validateApprovalStages(record.Policies?.vendor) } : defaults();
  return { id, config, record, policies, edition: config.Edition };
}

export async function eligibleOfficers(env, config, scope) {
  const select = ['Username','DisplayName','Role','AssignedRole','Active','BranchId','BranchIds','BranchAccess','Department','TabAccess','ApprovalEnabled'];
  const fields = select.flatMap(name=>[name, name[0].toLowerCase()+name.slice(1)]);
  const [users, roleAccess] = await Promise.all([listCollection(env,'staffUsers',{select:fields}),getDocument(env,'settings','roleModuleAccess')]);
  const officers = [];
  for (const row of users) {
    const ids = assignedStaffBranches(row);
    if (ids && (!scope || !ids.includes(scope))) continue;
    const username = lower(row.Username || row.username || row.__id);
    const role = clean(row.AssignedRole || row.Role || row.role);
    if (!username || !role || ['Vendor User','External Auditor','Sales Personnel'].includes(role)
        || ['no','false','0','inactive','disabled'].includes(lower(row.Active ?? row.active))) continue;
    const approvalEnabled = ['yes','true','1'].includes(lower(row.ApprovalEnabled ?? row.approvalEnabled));
    const { allowedSections } = sectionAccessFor({ ...row, username, BranchId:scope, branchId:scope, assignedRole:role, approvalEnabled }, config, roleAccess);
    const kinds = routeKinds.filter(k => allowedSections.includes(k === 'vendor' ? 'vendorSettlements' : 'financeRequests'));
    if (kinds.length) officers.push({ username, name:clean(row.DisplayName || row.displayName) || username, role, kinds });
  }
  return officers.sort((a,b)=>a.name.localeCompare(b.name));
}

function validateRoutes(input, officers) {
  const result = emptyRoutes();
  const title = value => {
    if (typeof value !== 'string' || !clean(value) || value.length > 80) fail('Enter a route and level name of up to 80 characters.');
    return clean(value);
  };
  for (const kind of routeKinds) {
    const routes = input?.[kind];
    if (!Array.isArray(routes)) fail('Reload the approval routes before saving.');
    const eligible = new Set(officers.filter(o=>o.kinds.includes(kind)).map(o=>o.username));
    const amounts = new Set(), names = new Set();
    for (const r of routes) {
      const name = title(r?.name), minimum = r.minimum;
      if (!Number.isFinite(minimum) || minimum < 0 || Number(minimum.toFixed(2)) !== minimum || !Number.isSafeInteger(Math.round(minimum*100))
          || amounts.has(minimum) || names.has(lower(name))) fail('Use a unique name and starting amount for each route, with up to two decimal places.');
      amounts.add(minimum);
      names.add(lower(name));
      if (!Array.isArray(r.levels) || !r.levels.length) fail('Add at least one approval level to each route.');
      const seen = new Set();
      const levels = r.levels.map(l=>{
        if (!Number.isSafeInteger(l?.number) || l.number < 1 || seen.has(l.number)) fail('Give each level a different positive whole number.');
        seen.add(l.number);
        if (!['any','all'].includes(l.mode)) fail('Choose any one or all officers.');
        const assigned = Array.isArray(l.officers) ? l.officers.map(lower) : [];
        if (!assigned.length || new Set(assigned).size !== assigned.length || assigned.some(id=>!eligible.has(id))) {
          fail('Select active officers with access to the request type and branch at every level.');
        }
        return {number:l.number,name:title(l.name),mode:l.mode,officers:assigned};
      }).sort((a,b)=>a.number-b.number);
      result[kind].push({name,minimum,levels});
    }
    if (routes.length && !amounts.has(0)) fail('Start the first route at 0 to cover every amount.');
    result[kind].sort((a,b)=>a.minimum-b.minimum);
  }
  if (JSON.stringify(result).length > 60000) fail('The combined approval settings are too large. Reduce the number of assignments.');
  return result;
}

const regionalOfficer = id => /^@unit-manager:[0-5]$/.test(id);

export function resolveManagerLevels(route,tree,branch,officers,kind){
  const units=new Map((tree?.Units||[]).map(u=>[u.id,u]));
  const path=[];
  let unit=units.get(branch?.UnitId);
  while(unit && path.length<6){path.unshift(unit);unit=units.get(unit.parent);}
  const allowed=new Set(officers.filter(o=>o.kinds.includes(kind)).map(o=>o.username));
  return route.levels.map(level=>{
    const names=level.officers.map(id=>{
      if(!regionalOfficer(id))return id;
      const index=Number(id.split(':')[1]);
      const name=path[index]?.manager;
      if(!name || !allowed.has(name))fail('Assign an eligible '+(tree?.Levels?.[index]||'regional')+' manager for this branch before submitting.',409);
      return name;
    });
    if(new Set(names).size!==names.length)fail('The same manager appears twice in one approval level.',409);
    return {...level,officers:names};
  });
}

export async function approvalSnapshot(env, kind, branch = 'main', value = 0, requester = '') {
  if (!routeKinds.includes(kind)) fail('Unknown request type.');
  const { id, policies, record, edition, config } = await load(env);
  const local = await getDocument(env,'settings',branchKey(id,branch || 'main'));
  const override = local?.Routes?.[kind]?.length > 0;
  const policy = override ? local : record;
  const routes = policy?.Routes?.[kind] || [];
  const common = { Kind:kind, Edition:edition, SettingsRevision:policy?.Revision || 0, CapturedAt:new Date().toISOString() };
  if (!routes.length && !policies[kind]) return null;
  if (!routes.length) return { ...common, Version:1, Stages:policies[kind] };
  const index = routes.findLastIndex(r=>value >= r.minimum);
  const route = routes[index];
  if (!route || !Number.isFinite(value) || !route.levels?.length) fail('Check the saved approval route for this amount.',409);
  let resolved=route.levels;
  if(resolved.some(level=>level.officers.some(regionalOfficer))){
    const [tree,link,eligible]=await Promise.all([getDocument(env,'settings','regionalManagement'),
      getDocument(env,'regionalBranches',lower(branch||'main')),eligibleOfficers(env,config,lower(branch||'main'))]);
    resolved=resolveManagerLevels(route,tree,link,eligible,kind);
  }
  const levels = resolved.map(level=>{
    const officers = level.officers.filter(id=>id!==lower(requester));
    if (!officers.length || (level.mode==='all' && officers.length!==level.officers.length)) {
      fail('The requester cannot approve their own request. Ask a finance administrator to assign an independent officer at level ' + level.number + '.',409);
    }
    return {...level,officers};
  });
  return { ...common, Version:2, Scope:override ? lower(branch) : '', Name:route.name, Minimum:route.minimum,
    NextMinimum:routes[index+1]?.minimum ?? null, Levels:levels };
}

export async function handleApprovalSettings(env, user, body = {}) {
  if (!clean(user.username) || !canManageApprovalSettings(user, true)) fail('Requisition approval settings require finance management access.',403);
  const action = body.Command || body.action || 'get';
  if (!['get','save'].includes(action)) fail('Unknown approval settings action.');
  if (action === 'save' && (user.subscriptionActive === false || user.subscriptionReadOnly === true)) fail('This workspace is read-only.',403);
  const org = await load(env);
  const { policies, edition } = org;
  const editor = Object.hasOwn(body,'scope') || Object.hasOwn(body,'routes');
  // Explicit module authority can come from the currently selected branch's role policy.
  const branchManager = clean(user.assignedRole || user.role) !== 'Super Admin' && lower(user.branchId);
  const allowed = assignedStaffBranches(user) ?? (branchManager ? [branchManager] : null);
  const unrestricted = allowed === null;
  const scope = lower(body.scope ?? (unrestricted ? '' : user.branchId || allowed?.[0]));
  if (!editor && !unrestricted) fail('Open the portal to manage branch routes.',403);
  if (!unrestricted && (!scope || !allowed.includes(scope) || (user.branchId && scope !== lower(user.branchId)))) fail('Choose your own branch.',403);
  const branches = editor ? normalizeSchoolStructure(await getDocument(env,'settings','schoolStructure') || {}).Branches
    .filter(b=>unrestricted || (allowed.includes(b.Id) && (!user.branchId || b.Id===lower(user.branchId)))) : [];
  if (editor && scope && !branches.some(b=>b.Id===scope)) fail('Choose a configured branch.',403);
  const id = scope ? branchKey(org.id,scope) : org.id;
  const record = scope ? await getDocument(env,'settings',id) : org.record;
  const previous = { ...emptyRoutes(), ...record?.Routes };
  const officers = editor ? await eligibleOfficers(env,org.config,scope) : [];
  const regional = editor ? await getDocument(env,'settings','regionalManagement') : null;
  if(regional?.Units?.length) regional.Levels.forEach((name,index)=>{
    officers.push({username:'@unit-manager:'+index,name:name+' manager',role:'From requesting branch',kinds:routeKinds});
  });
  if (action === 'get') return { ok:true, policies, edition, recordVersion:record?.__updateTime || '', stages:APPROVAL_STAGES,
    ...(editor ? {scope, branches, organisation:unrestricted, officers, routes:previous} : {}) };
  if (clean(body.recordVersion) !== clean(record?.__updateTime)) fail('Approval settings changed. Reload them before saving.',409);
  if (!editor && (scope || routeKinds.some(k=>previous[k].length))) fail('Use the portal approval route editor for these settings.',409);
  const selected = scope ? policies : { staff:validateApprovalStages(body.policies?.staff), vendor:validateApprovalStages(body.policies?.vendor) };
  // Older route editors only send staff and vendor. Never clear the other two on their behalf.
  const routes = editor ? validateRoutes({imprest:previous.imprest,bill:previous.bill,...body.routes},officers) : previous;
  const timestamp = new Date().toISOString(), auditId = 'APPROVAL-POLICY-' + crypto.randomUUID();
  const label = p => approvalFlowLabel({ ApprovalFlow: { Stages:p } });
  const details = `Staff requisitions: ${label(policies.staff)} → ${label(selected.staff)}. Vendor payment requests: ${label(policies.vendor)} → ${label(selected.vendor)}. Applies to new requests only. Existing requests retain their saved paths.`;
  await batchCommitDocuments(env, [
    { collectionPath:'settings', documentId:id, data:{ ...(scope ? {BranchId:scope} : {Policies:selected}), Routes:routes,
      Revision:(record?.Revision || 0)+1, Edition:edition, UpdatedAt:timestamp, UpdatedBy:user.username },
      ...(record ? { updateTime:record.__updateTime } : { exists:false }) },
    { collectionPath:'accountingAudit', documentId:auditId, exists:false, data:{
      AuditId:auditId, Timestamp:timestamp, Action:'Configured requisition approval stages', EntityType:'Approval settings',
      EntityId:id, User:user.displayName || user.username, ActorUsername:user.username, UserRole:clean(user.assignedRole || user.role || user.Role),
      SourcePlatform:user.sourcePlatform || 'Web', BranchId:scope || 'all', OrganisationEdition:edition, Details:details,
      PreviousRoutes:previous, NewRoutes:routes } }
  ]);
  return {ok:true,message:'Approval settings saved for new requests. Existing requests are unchanged.'};
}
