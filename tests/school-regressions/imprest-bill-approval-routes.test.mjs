import test from 'node:test';
import assert from 'node:assert/strict';
import vm from '../helpers/module-policy-vm.mjs';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import * as workflow from '../../functions/lib/requisition-workflow.js';
import * as imprest from '../../functions/lib/imprest.js';
import { assertFinanceRoleLimit } from '../../functions/lib/accounting-mutation-guards.js';
import { assignedStaffBranches } from '../../functions/lib/staff-branch-access.js';
import { resolveOrganizationConfig } from '../../functions/lib/organization-config.js';
import { normalizeSchoolStructure } from '../../functions/lib/school-scope.js';
import { sectionAccessFor } from '../../functions/lib/staff-auth.js';
import { staffRequisitionEventNotification } from '../../functions/lib/notifications.js';

const source=path=>readFileSync(new URL('../../functions/'+path,import.meta.url),'utf8');
const settings=source('lib/approval-settings.js').replace(/^import .*;\r?\n/gm,'').replaceAll('export ','');
const finance=source('api/finance-workflow.js');
const clean=x=>String(x??'').trim(),lower=x=>clean(x).toLowerCase();
const owner={username:'owner',role:'Super Admin',branchAccess:'all'};
const officer=username=>({username,role:'Admin',branchId:'east',department:'Admin',allowedSections:['financeRequests']});
const route={name:'Local',minimum:0,levels:[{number:2,name:'Review',officers:['first'],mode:'any'},
  {number:8,name:'Release',officers:['last'],mode:'any'}]};
function fixture(edition) {
  const env={ORGANISATION_EDITION:edition},db=new Map();
  const get=(c,id)=>structuredClone(db.get(c+'/'+id)||null);
  let serial=0;
  const put=(c,id,data)=>db.set(c+'/'+id,{...structuredClone(data),__updateTime:'v'+(++serial)});
  put('settings','schoolStructure',{Branches:['east','west']});
  const commit=async(_env,writes)=>{
    for(const w of writes){
      const {collectionPath:c,documentId:id}=w;
      if(w.updateTime)assert.equal(w.updateTime,get(c,id).__updateTime);
      if(w.operation==='delete')db.delete(c+'/'+id); else put(c,id,w.data);
    }
  };
  const common={...workflow,...imprest,crypto:webcrypto,assignedStaffBranches,normalizeSchoolStructure,resolveOrganizationConfig,sectionAccessFor,
    getDocument:async(_,c,id)=>get(c,id),batchCommitDocuments:commit,
    listCollection:async()=>['first','last'].map(Username=>({Username,Role:'Admin',BranchId:'east',TabAccess:['financeRequests']}))};
  const config=vm.runInNewContext(settings+'\n({handleApprovalSettings,approvalSnapshot})',common);
  const names=['scopedRows','reviewRecord','reviewImprest','submitImprest','submitBill','findImprest','imprestOpenClaimId','reviewRoutedDocument','issueImprest','accountsReview'];
  const declarations=names.map(name=>finance.match(new RegExp('^(?:async )?function '+name+'\\([\\s\\S]*?^}', 'm'))?.[0]||'').join('\n');
  const api=vm.runInNewContext(declarations+'\n({submitBill,submitImprest,reviewRecord,reviewImprest,issueImprest,accountsReview})',{
    ...common,...config,assertFinanceRoleLimit,clean,lower,amount:Number,same:(a,b)=>lower(a)===lower(b),
    userDepartment:u=>u.department,requireSubmitter:()=> 'Science',validIsoDate:clean,dateToday:()=> '2026-12-14',
    requestNumber:()=> 'DOC',nowIso:()=> '2026-12-14T12:00:00Z',actor:u=>u.username,safeId:clean,
    capabilities:()=>({canViewAll:true,canApprove:true,canAccountsReview:true}),queryCollectionPages:async()=>[],
    commitFinanceDecision:commit,removeFirestoreMetadata:r=>r,upsertDocument:async(_,c,id,data)=>put(c,id,data),
    accountingSettingRows:async()=>[],buildEndorsement:async()=>null,requireDecisionAuthorization:async()=> 'Password',
    notifyStaffRequisitionEvent:async()=>{},writeAudit:async()=>{},documentVersion:x=>x.__updateTime,
    auditWrite:()=>({collectionPath:'audit',documentId:String(++serial),data:{}})
  });
  return {get,env,api,config,save:async routes=>config.handleApprovalSettings(env,owner,{scope:'east',action:'save',
    routes:{staff:[],vendor:[],...routes},recordVersion:get('settings','requisition-approvals-'+edition+'-branch-east')?.__updateTime})};
}

for(const edition of ['school','faith','organization'])for(const kind of ['bill','imprest']) {
  test(edition+' rejects routed '+kind+' and releases only the matching advance claim',async()=>{
    const {get,env,api,save}=fixture(edition);
    await save({[kind]:[route]});
    const bill=kind==='bill';
    await (bill?api.submitBill:api.submitImprest)(env,officer('requester'),{amount:100,description:'Books',vendorName:'Store',purpose:'Travel',date:'2026-12-14',dueDate:'2026-12-16'});
    const row=()=>get(bill?'accountingSupplierBills':'accountingImprests','DOC');
    const decide=(user,decision)=>(bill?api.reviewRecord:api.reviewImprest)(env,officer(user),
      {recordId:'DOC',recordType:kind,decision,recordVersion:row().__updateTime},{});
    await decide('first','Approved');
    if(!bill)assert.ok(get('accountingImprestOpenClaims','east-requester'));
    await decide('last','Rejected');
    assert.equal(row().Status,'Rejected');
    assert.equal(row().ApprovalDecisions.length,2);
    assert.equal(get('accountingImprestOpenClaims','east-requester'),null);
  });
  test(edition+' East administrator routes '+kind+' through two officers before Accounts can act',async()=>{
    const {get,env,api,config,save}=fixture(edition);
    const bill=kind==='bill';
    await save({[kind]:[route]});
    const editor=await config.handleApprovalSettings(env,owner,{scope:'east',action:'get'});
    assert.equal(editor.routes[kind]?.[0]?.name,'Local');
    assert.equal(await config.approvalSnapshot(env,kind,'west',100),null);
    const submit=bill?api.submitBill:api.submitImprest;
    await submit(env,officer('requester'),{amount:100,AmountRequested:100,description:'Books',vendorName:'Store',purpose:'Travel',date:'2026-12-14',dueDate:'2026-12-16'});
    const row=()=>get(bill?'accountingSupplierBills':'accountingImprests','DOC');
    assert.equal(row().ApprovalFlow.Kind,kind);
    await save({[kind]:[]});
    const decide=(username,extra={},actor={})=>(bill?api.reviewRecord:api.reviewImprest)(env,{...officer(username),...actor},
      {recordId:'DOC',recordType:kind,decision:'Approved',recordVersion:row().__updateTime,...extra},{});
    await assert.rejects(decide('last'),e=>e.status===403);
    await assert.rejects(decide('first',{}, {branchId:'west'}),e=>e.status===404);
    await assert.rejects(decide('first',{}, {approvalEnabled:true,approvalMaxAmount:40,approvalAccounts:['6090']}),e=>e.status===403);
    const old=row().__updateTime;
    await decide('first',{approvedAmount:85});
    assert.equal(row().Status,'Submitted');
    assert.equal(row().ApprovalDecisions.length,1);
    assert.equal(row().ApprovedAt,undefined);
    assert.deepEqual(staffRequisitionEventNotification(row(),'Reviewed').TargetUsernames,['last']);
    await assert.rejects((bill?api.accountsReview:api.issueImprest)(env,officer('accounts'),{recordId:'DOC',recordType:kind},{}),e=>e.status===409);
    await assert.rejects(decide('last',{recordVersion:old}),e=>e.status===409);
    if(!bill)await assert.rejects(decide('last',{approvedAmount:99}),e=>e.status===409);
    await decide('last');
    assert.equal(row().Status,'Approved');
    assert.equal(row().ApprovalDecisions.length,2);
    assert.equal(row().ApprovedByUsername,'last');
    assert.equal(bill?row().PaidAmount:row().AmountIssued,0);
    if(!bill)assert.equal(row().AmountApproved,85);
    await assert.rejects(decide('last'),e=>e.status===409);
  });
}
