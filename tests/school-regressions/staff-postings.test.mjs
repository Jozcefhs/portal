import test from 'node:test';
import assert from 'node:assert/strict';
import { postingAction, processStaffPostings } from '../../functions/lib/staff-postings.js';

function fixture(edition='faith') {
  const env={DYNAMAX_WORKSPACE_ID:'sample-workspace',ORGANISATION_EDITION:edition};
  const actor={username:'hq',role:'Super Admin',branchAccess:'all',branchId:'main',edition,allowedSections:['humanResources']};
  let now='2026-12-15T13:00:00.000Z', version=0;
  const db=new Map(), key=(c,id)=>c+'/'+id;
  function put(c,id,row){db.set(key(c,id),{...row,__id:id,__updateTime:'v'+(++version)});}
  const get=(c,id)=>db.get(key(c,id))||null;
  const list=c=>[...db].filter(([path])=>path.startsWith(c+'/')).map(([,r])=>r);
  const staff=(name,branch,role='Staff')=>put('staffUsers',name,{Username:name,DisplayName:name,Role:role,Active:true,
    OrganisationEdition:edition,BranchId:branch,BranchAccess:branch?'selected':'all',BranchIds:branch?[branch]:[],PasswordHash:'private'});
  staff('hq','','Super Admin');staff('director','','HR Director');staff('lee','main');staff('head','east');staff('relief','main');
  put('settings','schoolStructure',{Branches:[{Id:'main',Name:'Central'},{Id:'east',Name:'East',RegionalLocale:{timeZone:'Asia/Tokyo'}}]});
  put('hrEmployees','lee',{Username:'lee',BranchId:'main',OrganisationEdition:edition,EmployeeId:'007',Position:'Clerk',HireDate:'2024-02-01',LeaveBalance:9});
  put('payrollProfiles','007',{Username:'lee',EmployeeId:'007',BranchId:'main',LoanBalance:2700,OtherDeductions:[{Name:'Loan',Amount:100}],BasicSalary:30000});
  put('payrollItems','old',{Username:'lee',EmployeeId:'007',Month:'2026-11',BranchId:'main'});
  put('academicSalaryDeductions','fee',{Username:'lee',EmployeeId:'007',BranchId:'main',Status:'Pending',AmountKobo:100});
  put('hrLeaveRequests','prev',{Username:'lee',BranchId:'main',Status:'Approved',Days:3,EndDate:'2026-10-15'});
  const io={now:()=>now,begin:async()=>({rows:list('staffUsers')}),get:async(_,c,id)=>get(c,id),
    attendance:async()=>null, credential:async(_,username,expected)=>{
      const old=get('staffCredentialRevocations',username);
      assert.equal(old?.Epoch||'',expected);
      return {collectionPath:'staffCredentialRevocations',documentId:username,data:{},...(old?{updateTime:old.__updateTime}:{exists:false})};
    },
    officers:async()=>[{username:'relief',kinds:['staff']}],
    query:async(_,c,opts)=>list(c).filter(row=>(opts.filters||[]).every(({field,op,value})=>op==='in'?value.includes(row[field]):op==='<='?row[field]<=value:row[field]===value)),
    commit:async(_,state,writes)=>{
      for(const w of writes){
        const old=get(w.collectionPath,w.documentId);
        if(w.exists===false ? old : !w.updateTime||old?.__updateTime!==w.updateTime)throw Error('Stale write '+w.collectionPath);
      }
      for(const w of writes) {
        if(w.operation==='delete')db.delete(key(w.collectionPath,w.documentId));
        else put(w.collectionPath,w.documentId,{...(w.updateMask?get(w.collectionPath,w.documentId):{}),...w.data});
      }
    }};
  const call=(action,data={},user=actor)=>postingAction(env,user,{action,...data},io);
  const form={Username:'lee',ToBranchId:'east',Position:'Coordinator',ManagerUsername:'head',EffectiveDate:'2026-12-15',
    Reason:'Open new office',Approver:'hq',Handover:'relief'};
  const request=async (input=form)=>{
    const {reviewKey}=await call('postingpreview',input);
    return call('postingrequest',{...input,reviewKey},{...actor,username:'director',role:'HR Director'});
  };
  return {call,request,env,io,get,put,list,form,actor,setTime:t=>now=t};
}

for(const edition of ['school','faith','organization'])test(edition+' HR Director previews a transfer, HQ approves, and HR reopens posting history without moving past pay or leave',async()=>{
  const {call,request,get,list}=fixture(edition);
  const old=get('payrollItems','old'),staff=get('staffUsers','lee');
  const {id}=await request();
  assert.equal(get('staffUsers','lee'),staff);
  await call('postingapprove',{id});
  assert.deepEqual(get('staffUsers','lee').BranchIds,['east']);
  assert.equal(get('staffUsers','lee').PasswordHash,'private');
  assert.equal(get('hrEmployees','lee').Position,'Coordinator');
  assert.equal(get('hrEmployees','lee').ManagerUsername,'head');
  assert.equal(get('hrEmployees','lee').LeaveBalance,9);
  assert.equal(get('payrollProfiles','007').BranchId,'east');
  assert.equal(get('payrollProfiles','007').LoanBalance,2700);
  assert.equal(get('academicSalaryDeductions','fee').BranchId,'east');
  assert.equal(get('payrollItems','old'),old);
  assert.equal(get('hrLeaveRequests','prev').BranchId,'main');
  const view=await call('postinglist');
  assert.doesNotMatch(JSON.stringify(view),/private|BasicSalary|AmountKobo/);
  assert.equal(view.postings[0].Status,'Completed');
  assert.equal(view.postings[0].ApprovedBy,'hq');
  assert.equal(view.postings[0].PreviousStart,'2024-02-01');
  await assert.rejects(call('postingapprove',{id}));
  assert.equal(list('hrStaffPostings').length,1);
  assert.equal(list('hrAudit').length,2);
});

test('A future posting uses destination local midnight and only one scheduler run can move the account',async()=>{
  const {request,form,call,io,env,get,setTime}=fixture();
  const {id}=await request({...form,EffectiveDate:'2026-12-16'});
  await call('postingapprove',{id});
  assert.equal(get('hrStaffPostings',id).Status,'Scheduled');
  await processStaffPostings(env,io);
  assert.equal(get('hrEmployees','lee').BranchId,'main');
  setTime('2026-12-15T15:01:00.000Z');
  await processStaffPostings(env,io);await processStaffPostings(env,io);
  assert.equal(get('hrEmployees','lee').BranchId,'east');
  assert.equal(get('hrStaffPostings',id).Status,'Completed');
});

test('On a portal without a timer, a verified staff session can apply only its own approved posting when due',async()=>{
  const {request,form,call,io,env,get,setTime}=fixture('organization');
  const {id}=await request({...form,EffectiveDate:'2026-12-16'});
  await call('postingapprove',{id});
  const employee=get('staffUsers','lee');
  assert.equal(employee.PendingPostingId,id);
  assert.equal(get('payrollProfiles','007').PostingPayrollUntil,'2026-12');
  assert.equal((await processStaffPostings(env,io,employee)).completed,0);
  setTime('2026-12-15T15:01:00.000Z');
  assert.equal((await processStaffPostings(env,io,{...employee,Username:'other'})).completed,0);
  io.attendance=async()=>({State:'CLOCKED_IN'});
  assert.equal((await processStaffPostings(env,io,employee)).held,1);
  assert.match(get('hrStaffPostings',id).Issue,/open attendance shift/);
  assert.equal(get('hrEmployees','lee').BranchId,'main');
  io.attendance=async()=>null;
  setTime('2026-12-15T16:02:00.000Z');
  assert.equal((await processStaffPostings(env,io,employee)).completed,1);
  assert.equal(get('staffUsers','lee').PendingPostingId,'');
  assert.equal(get('payrollProfiles','007').PostingPayrollUntil,'');
  assert.equal(get('hrEmployees','lee').BranchId,'east');
});

test('Only authorised HR can request across branches, changed previews and duplicate requests fail, and cancellation releases the reservation',async()=>{
  const {request,form,call,actor,get}=fixture();
  await assert.rejects(call('postinglist',{}, {...actor,branchAccess:'selected',assignedBranchIds:['main']}),/both branches/);
  await assert.rejects(call('postinglist',{}, {...actor,role:'Staff'}),/HR leadership/);
  await assert.rejects(call('postingpreview',{...form,Username:'hq'}));
  const {reviewKey}=await call('postingpreview',form);
  await assert.rejects(call('postingrequest',{...form,reviewKey,Position:'COORDINATOR'}),/preview/);
  const {id}=await request({...form,EffectiveDate:'2026-12-16'});
  await assert.rejects(request(),/already has/);
  await assert.rejects(call('postingapprove',{id},{...actor,username:'director',role:'HR Director'}),/designated/);
  await call('postingapprove',{id});
  await call('postingcancel',{id,DecisionReason:'Branch opening postponed'});
  assert.equal(get('hrStaffPostings',id).Status,'Cancelled');
  assert.equal(get('staffUsers','lee').PendingPostingId,'');
  assert.equal(get('payrollProfiles','007').PostingPayrollUntil,'');
  const second=await request();
  await call('postingreject',{id:second.id,DecisionReason:'Awaiting new start date'});
  assert.equal(get('staffUsers','lee').BranchId,'main');
});

test('Only pending approval levels and direct reports go to the eligible handover officer, approved leave follows from the effective date',async()=>{
  const {request,form,put,call,get}=fixture('school');
  put('hrEmployees','trainee',{Username:'trainee',ManagerUsername:'lee',BranchId:'main'});
  put('hrLeaveRequests','holiday',{Username:'lee',Status:'Approved',BranchId:'main',StartDate:'2026-12-10',EndDate:'2026-12-20'});
  const votes=[{Username:'other',Decision:'Approved',Level:1}];
  put('accountingExpenses','req',{BranchId:'main',Status:'Submitted',RequestedByUsername:'requester',
    ApprovalFlow:{Version:2,Scope:'main',Kind:'staff',Levels:[{number:1,officers:['other'],mode:'any'},{number:2,officers:['lee'],mode:'any'}]},ApprovalDecisions:votes});
  await assert.rejects(request({...form,Handover:''}),/1 direct reports and 1 pending approvals/);
  const {id}=await request();
  await call('postingapprove',{id});
  assert.equal(get('hrEmployees','trainee').ManagerUsername,'relief');
  const doc=get('accountingExpenses','req');
  assert.deepEqual(doc.ApprovalDecisions,votes);
  assert.deepEqual(doc.ApprovalFlow.Levels.map(l=>l.officers),[['other'],['relief']]);
  assert.equal(get('hrLeaveRequests','holiday').BranchId,'main');
  assert.equal(get('hrLeaveRequests','holiday').AttendanceFrom,'2026-12-15');
  assert.equal(get('hrLeaveRequests','holiday').AttendanceBranchId,'east');
});

test('Payroll already in progress stops a transfer, closed pay starts the destination next month and no automatic currency conversion occurs',async()=>{
  const {form,put,call,get}=fixture();
  put('payrollItems','dec',{Username:'lee',EmployeeId:'007',Month:'2026-12',BranchId:'main',RunId:'dec'});
  put('payrollRuns','dec',{RunId:'dec',Status:'Draft',BranchId:'main'});
  await assert.rejects(call('postingpreview',form),/payroll run/);
  put('payrollRuns','dec',{RunId:'dec',Status:'Paid',BranchId:'main'});
  assert.equal((await call('postingpreview',form)).summary.PayrollMonth,'2027-01');
  const branches=get('settings','schoolStructure').Branches;
  put('settings','schoolStructure',{Branches:[branches[0],{...branches[1],RegionalLocale:{currency:'USD',timeZone:'America/New_York'}}]});
  await assert.rejects(call('postingpreview',form),/different currency/);
});

test('A second posting closes the actual service period for the first destination and preserves both decisions',async()=>{
  const {form,call,request,setTime}=fixture('faith');
  const first=await request();
  await call('postingapprove',{id:first.id});
  setTime('2027-01-10T10:00:00.000Z');
  const back=await request({...form,ToBranchId:'main',ManagerUsername:'relief',Handover:'head',EffectiveDate:'2027-01-10'});
  await call('postingapprove',{id:back.id});
  const {postings}=await call('postinglist');
  assert.equal(postings.length,2);
  assert.equal(postings[1].ServiceEnd,'2027-01-09');
  assert.equal(postings[0].PreviousStart,'2026-12-15');
  assert.equal(postings[0].ServiceEnd,'');
});
