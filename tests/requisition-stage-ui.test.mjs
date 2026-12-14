import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { buildRequisitionResubmission } from '../functions/api/finance-workflow.js';
import { buildRequisitionPosting } from '../functions/lib/requisition-posting.js';
import { assertRequisitionTransition, requisitionCapabilities, REQUISITION_STATUS, requisitionPendingTransition, approvalFlowLabel, hasPrincipalApprovalGrant } from '../functions/lib/requisition-workflow.js';

const [adminSource, workflowSource] = await Promise.all([
  readFile(new URL('../js/admin.js', import.meta.url), 'utf8'),
  readFile(new URL('../functions/api/finance-workflow.js', import.meta.url), 'utf8')
]);
const clean = value => String(value ?? '').trim();
const lower = value => clean(value).toLowerCase();
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const rowSource = adminSource.slice(adminSource.indexOf('function financeWorkflowStatus('), adminSource.indexOf('\nfunction financeRecordsSection('));
const render = vm.runInNewContext(`(() => { ${rowSource}; return financeRecordRow; })()`, {
  clean, escapeHtml, money: value => String(value || 0),
  pick: (record, keys) => keys.map(key => record[key]).find(value => clean(value)) || ''
});
const access = role => ({ ...requisitionCapabilities({ role }), canEditRequisitions: true });
const timestamp = '2026-09-27T13:00:00Z';

function approvalHarness(initial) {
  let record = { ...initial, __updateTime: 'v2' };
  const events = [];
  const journals = [];
  const source = workflowSource.slice(workflowSource.indexOf('function requestedRequisitionStatus('), workflowSource.indexOf('\nasync function reviewRecord('));
  const advance = vm.runInNewContext(`(() => { ${source}; return advanceRequisition; })()`, {
    clean, lower, REQUISITION_STATUS, assertRequisitionTransition, requisitionPendingTransition, approvalFlowLabel, hasPrincipalApprovalGrant,
    getDocument: async () => record, findOneByField: async () => null, safeId: value => value,
    scopedRows: rows => rows, capabilities: requisitionCapabilities, nowIso: () => timestamp,
    requireDecisionAuthorization: async () => 'Password', buildEndorsement: async () => ({}),
    validIsoDate: value => value,
    postApprovedRequisition: async (_env, existing, user, options) => {
      const posting = buildRequisitionPosting(existing, user, options, timestamp);
      journals.push(posting.journal);
      record = { ...posting.record, __updateTime: 'posted' };
      return { ok: true, record };
    },
    actor: user => user.displayName, removeFirestoreMetadata: row => row,
    documentVersion: row => row.__updateTime, endorsementId: (id, stage) => `${id}-${stage}`,
    auditWrite: (_user, action) => ({ collectionPath: 'accountingAudit', data: { Action: action } }),
    commitFinanceDecision: async (_env, writes) => {
      const update = writes.find(write => write.collectionPath === 'accountingExpenses');
      assert.equal(update.updateTime, record.__updateTime);
      record = { ...update.data, __updateTime: `${record.__updateTime}-next` };
    },
    notifyStaffRequisitionEvent: async (_env, _payload, event) => { events.push(event); }
  });
  return {
    advance: (user, decision) => advance({}, user, { recordId: initial.ExpenseNo, decision,
      recordVersion: record.__updateTime, postingDate: '2026-09-27', paymentReference: 'BANK-123' }, {}),
    record: () => record, events, journals
  };
}

test('named officer sees a numbered approval action and an unassigned administrator does not', () => {
  const row={ExpenseNo:'REQ',Status:'Submitted',__updateTime:'v3',ApprovalFlow:{Version:2},
    PendingApproval:{custom:true,level:7,role:'Level 7 · Review',verb:'approve',nextStatus:'Submitted',canAct:true}};
  const html=render(row,'requisition',access('Teacher'));
  assert.match(html,/Approve level 7/);
  assert.match(html,/data-decision="Submitted"/);
  assert.match(html,/data-decision="Rejected".*data-record-version="v3"/);
  row.PendingApproval.canAct=false;
  assert.doesNotMatch(render(row,'requisition',access('Super Admin')),/data-decision=/);
});

test('assigned officers see the correct level on bills and imprest, and administrators cannot override it',()=>{
  const imprestSource=adminSource.slice(adminSource.indexOf('function imprestRecordRow('),adminSource.indexOf('function imprestRecordsSection('));
  const imprest=vm.runInNewContext(`(()=>{${rowSource}\n${imprestSource};return imprestRecordRow;})()`,{
    currentUser:{username:'reviewer'},clean,escapeHtml,money:String,pick:(r,keys)=>r[keys[0]]
  });
  for(const kind of ['bill','imprest']){
    const row={BillNo:kind==='bill'?'B1':'',ImprestNo:kind==='imprest'?'I1':'',Status:'Submitted',__updateTime:'v2',
      ApprovalFlow:{Version:2},PendingApproval:{custom:true,level:8,role:'Level 8',verb:'approve',canAct:true},
      AmountRequested:100,Amount:100,ProposedAmount:85};
    const caps={canApprove:true,canAdminOverride:true};
    const view=()=>kind==='bill'?render(row,'bill',caps):imprest(row,caps);
    assert.match(view(),/Approve level 8/);
    assert.match(view(),/data-record-version="v2"/);
    if(kind==='imprest')assert.match(view(),/data-amount="85"/);
    row.PendingApproval.canAct=false;
    assert.doesNotMatch(view(),/data-decision=/);
    row.Status='Approved';row.PendingApproval=null;
    assert.doesNotMatch(view(),/data-decision="Approved"/);
  }
});

test('Director sees why approval is unavailable at Accounts Confirmed, while Admin sees Review', () => {
  const record = { ExpenseNo: 'REQ-1', Status: 'Accounts Confirmed', ResubmittedAt: timestamp, RevisionNumber: 2 };
  for (const role of ['Director', 'Super Admin']) {
    const html = render(record, 'requisition', access(role));
    assert.match(html, /Awaiting Admin review/);
    assert.match(html, /Final approval becomes available after the enabled earlier stages/);
    assert.match(html, /earlier approvals were reset/);
    assert.doesNotMatch(html, /data-decision="Approved"/);
  }
  const adminHtml = render(record, 'requisition', access('Admin'));
  assert.match(adminHtml, /data-decision="Admin Reviewed"/);
  assert.match(adminHtml, /<\/span> Review<\/button>/);
  assert.doesNotMatch(adminHtml, /data-decision="Approved"/);
});

test('an Admin-edited revision completes Accounts confirmation, Admin review, Director approval and Accounts posting in every edition', async () => {
  const admin = { role: 'Management', assignedRole: 'Admin', username: 'admin', displayName: 'Admin Editor', requisitionEditEnabled: true };
  for (const Edition of ['School', 'Church', 'Other Organisation']) {
    for (const RequisitionType of ['Standard', 'Material']) {
      for (const finalRole of ['Director', 'Super Admin']) {
        const previous = { ExpenseNo: 'REQ-1', RequisitionType, Edition, Description: 'Supplies', Date: '2026-09-27',
          Amount: 100, Status: 'Admin Reviewed', RevisionNumber: 1, AccountsConfirmedBy: 'Old accounts',
          AccountsConfirmedAt: 'old', AdminStageReviewedBy: 'Old admin', AdminStageReviewedAt: 'old',
          MaterialItems: [{ Item: 'Fuel', Specification: 'Litres', Quantity: 1, UnitPrice: 100, Total: 100 }] };
        const { payload } = buildRequisitionResubmission(previous, {
          description: 'Supplies', date: previous.Date, amount: 200,
          items: [{ item: 'Fuel', specification: 'Litres', quantity: 2, unitPrice: 100 }]
        }, admin, timestamp);
        assert.equal(payload.Status, 'Submitted');
        assert.equal(payload.AdminStageReviewedAt, '');
        assert.equal(payload.AccountsConfirmedAt, '');
        assert.equal(payload.ResubmittedBy, 'Admin Editor');
        const flow = approvalHarness(payload);
        const director = { role: 'Super Admin', assignedRole: finalRole, username: 'final', displayName: 'Final Approver' };
        await assert.rejects(flow.advance(director, 'Approved'), error => error.code === 'REQUISITION_STAGE_ROLE_REQUIRED');
        await flow.advance({ role: 'Accounts Officer', username: 'accounts', displayName: 'Accounts Officer' }, 'Accounts Confirmed');
        await assert.rejects(flow.advance(director, 'Approved'), error => error.code === 'REQUISITION_STAGE_ROLE_REQUIRED');
        await flow.advance(admin, 'Admin Reviewed');
        assert.equal(flow.record().AdminStageReviewedBy, 'Admin Editor');
        const html = render(flow.record(), 'requisition', access(finalRole));
        assert.match(html, /data-decision="Approved"/);
        assert.match(html, /<\/span> Approve<\/button>/);
        assert.doesNotMatch(html, /Director approval becomes available after Admin review/);
        await flow.advance(director, 'Approved');
        assert.equal(flow.record().Status, 'Approved');
        assert.equal(flow.record().FinalApprovedRole, finalRole);
        assert.equal(flow.record().ApprovedBy, 'Final Approver');
        assert.deepEqual(flow.events, ['Confirmed', 'Reviewed', 'Approved']);
        assert.match(render(flow.record(), 'requisition', access(finalRole)), /Awaiting Accounts posting \/ payment/);
        assert.match(render(flow.record(), 'requisition', access('Accounts Officer')), /data-decision="Posted"/);
        await flow.advance({ role: 'Accounts Officer', username: 'accounts', displayName: 'Accounts Officer' }, 'Posted');
        assert.equal(flow.record().Status, 'Posted');
        assert.equal(flow.record().PostedBy, 'Accounts Officer');
        assert.equal(flow.journals.length, 1);
        assert.equal(flow.journals[0].TotalDebit, 200);
        assert.equal(flow.journals[0].TotalCredit, 200);
        assert.deepEqual(flow.events, ['Confirmed', 'Reviewed', 'Approved', 'Posted']);
        assert.doesNotMatch(render(flow.record(), 'requisition', access('Accounts Officer')), /data-decision="Posted"/);
      }
    }
  }
});

test('pending-stage guidance does not add approval controls to bills or completed/rejected requisitions', () => {
  for (const Status of ['Rejected', 'Posted', 'Paid', 'Cancelled']) {
    const html = render({ ExpenseNo: 'REQ-1', Status, ResubmittedAt: timestamp }, 'requisition', access('Director'));
    assert.doesNotMatch(html, /finance-next-step|data-decision="Approved"/);
  }
  assert.doesNotMatch(render({ BillNo: 'BILL-1', Status: 'Submitted' }, 'bill', {}), /finance-next-step/);
  assert.match(render({ ExpenseNo: 'REQ-1', Status: 'Management Authorized' }, 'requisition', access('Director')), /data-decision="Approved"/);
});

test('actual web decisions retain stage evidence when Accounts or Admin is the final approver', async () => {
  for (const stages of [['accounts'], ['admin-review'], ['director'], ['accounts','admin-review'], ['accounts','director'], ['admin-review','director']]) {
    const flow = approvalHarness({ ExpenseNo: 'CONFIG-REQ', Description: 'Supplies', Amount: 200, Date: '2026-09-27',
      Status: 'Submitted', ApprovalFlow: { Version: 1, Stages: stages } });
    for (const stage of stages) {
      const next = requisitionPendingTransition(flow.record()), role = (next.roles || [next.role])[0];
      const record = { ...flow.record(), PendingApproval: next };
      assert.match(render(record, 'requisition', access(role)), new RegExp(`data-decision="${next.nextStatus}"`));
      await flow.advance({ role, username: 'officer', displayName: role }, next.nextStatus);
      if (stage === 'accounts') assert.equal(flow.record().AccountsConfirmedBy, role);
      if (stage === 'admin-review') assert.equal(flow.record().AdminStageReviewedBy, role);
    }
    assert.equal(flow.record().FinalApprovedStage, stages.at(-1));
    assert.equal(flow.record().Status, 'Approved');
    await flow.advance({ role: 'Accounts Officer', username: 'accounts', displayName: 'Accounts' }, 'Posted');
    assert.equal(flow.journals.length, 1);
  }
});
