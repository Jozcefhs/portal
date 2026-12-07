import test from 'node:test';
import assert from 'node:assert/strict';
import {applySubmissionDeductions,approveSubmissionDeductions} from '../functions/lib/payroll/submission-deductions.js';
import {securityAuditDisplayLabels} from '../functions/lib/security-audit-labels.js';
test('drafts preview the one-off deduction and approval guards each charge against concurrent collection or pardon',()=>{
  const staff={EmployeeId:'1',Username:'teacher'};
  const base={NetPay:1200,TotalDeductions:50,OtherDeductionTotal:10,OtherDeductions:[]};
  const charge={...staff,Reference:'ACS-test',AmountKobo:10025,__updateTime:'v7'};
  const item={...staff,...applySubmissionDeductions(base,staff,[charge])};
  assert.equal(item.NetPay,1099.75);assert.equal(item.TotalDeductions,150.25);assert.equal(item.OtherDeductionTotal,110.25);
  assert.equal(applySubmissionDeductions(base,{...staff,EmployeeId:'2'},[charge]),base);
  assert.throws(()=>applySubmissionDeductions({...base,NetPay:50},staff,[charge]),/exceed/);
  const [write]=approveSubmissionDeductions([item],[charge],'run','date');
  assert.equal(write.updateTime,'v7');assert.equal(write.data.Status,'Processed');
  assert.throws(()=>approveSubmissionDeductions([item],[],'run','date'),/recalculation/);
});
test('audit summary and details hide compound sheet IDs while preserving the underlying evidence',async()=>{
  const id='score-sheet__branch__session__old__class__arm__subject__hndw';
  const row={BranchId:'main',EntityId:id,Subject:'Grade 1 · Excellence · Handwriting',Summary:'Affected record: '+id+'.',Details:id};
  const [display]=await securityAuditDisplayLabels({},[row],{db:{getSchoolStructure:async()=>({}),getDocuments:async()=>[]}});
  assert.equal(display.SummaryDisplay,'Affected record: Grade 1 · Excellence · Handwriting.');
  assert.equal(display.EntityDisplay,row.Subject);assert.equal(display.DetailsDisplay,row.Subject);assert.equal(display.EntityId,id);
});
