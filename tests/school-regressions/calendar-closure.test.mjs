import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
if(!globalThis.crypto) globalThis.crypto=webcrypto;
const scope={BranchId:'main',SchoolSection:'primary',SessionId:'s',__updateTime:'v1'};
const session={...scope,Name:'Training',Status:'Active'};
const term={...scope,TermId:'t',Name:'First Term',StartDate:'2026-09-01',EndDate:'2026-09-01',Status:'Active'};
const next={...term,TermId:'n',Name:'Second Term',StartDate:'2027-01-05',EndDate:'2027-04-01',Status:'Planned'};
const pupil={ClassId:'c',ArmId:'a',StudentRef:'one',Status:'Active',SubjectIds:['math','club']};
const state={sessions:[session],terms:[term,next],subjects:[{SubjectId:'club',AssessmentCategory:'TimetableOnly'}]};
const library=()=>import('../../functions/lib/academic-period-closure.js');
test('Primary manager opens closure checklist before closing a term or session',async()=>{
  const ui=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
  assert.match(ui,/data-period-checklist/);
  const {periodChecklist}=await library();
  const records={studentMemberships:[pupil],attendanceCorrections:[{Status:'Pending'}]};
  const checks=periodChecklist(term,state,records);
  assert.equal(checks.submissions.count,1);
  assert.equal(checks.attendance.count,1);
  assert.equal(checks.corrections.count,1);
  assert.equal(checks.results.count,1);
  const annual=periodChecklist(session,state,records);
  assert.equal(annual.terms.count,2);
  assert.equal(annual.promotions.count,1);
  const complete=periodChecklist(term,state,{studentMemberships:[pupil],scoreSheets:[{...pupil,SubjectId:'math',Status:'Approved'}],
    studentAttendance:[{...pupil,AttendanceDate:'2026-09-01',Status:'Absent'}],termResults:[{...pupil,Status:'Published'}]});
  assert.ok(Object.values(complete).every(item=>item.count===0));
});

test('Main admin closes first term and activates the next in one plan, with cleanup and before/after audit',async()=>{
  const {periodPlan}=await library();
  const input={Operation:'advance',RevisionToken:'v1',NextTermId:'n',NextRevision:'v1',ConfirmCleanup:true};
  const plan=await periodPlan(term,state,input,'Admin','2026-12-26T00:00:00Z');
  assert.equal(plan.changes[0].after.Status,'Closed');
  assert.equal(plan.changes[0].after.CbtPaperCleanupStatus,'Pending');
  assert.equal(plan.changes[1].after.Status,'Active');
  assert.equal(plan.queue.length,1);
  assert.equal(term.Status,'Active');
  await assert.rejects(periodPlan(term,state,{...input,NextRevision:'old'}),/changed/);
  await assert.rejects(periodPlan(term,state,{...input,ConfirmCleanup:false}),/cleanup/);
  const closed={...term,Status:'Closed'};
  await assert.rejects(periodPlan(closed,state,{Operation:'reopen',RevisionToken:'v1'}),/reason/);
  const reopened=await periodPlan(closed,{...state,terms:[closed,next]},{Operation:'reopen',RevisionToken:'v1',Reason:'Correct attendance'});
  assert.equal(reopened.changes[0].after.Status,'Active');
  await assert.rejects(periodPlan(closed,{...state,terms:[closed,{...next,Status:'Active'}]},{Operation:'reopen',RevisionToken:'v1',Reason:'Fix marks'}),/other active/);
  await assert.rejects(periodPlan(session,state,{Operation:'close',RevisionToken:'v1'}),/remaining terms/);
});

test('Scope, recheck, exception authority and one atomic write for advance and audit',async()=>{
  const source=readFileSync(new URL('../../functions/lib/academic-management.js',import.meta.url),'utf8');
  const commits=[];
  let count=0;
  const ctx=vm.createContext({...await library(),requireWritableSubscription:()=>{},
    requireCapability:(_,cap)=>assert.equal(cap,'canManageStructure'),
    academicScope:async()=>({branchId:'main',section:'primary'}),normalizedRecordType:String,
    loadScopedAcademicState:async()=>state,findById:rows=>rows[0],effectiveAcademicSection:r=>r.SchoolSection,
    nowIso:()=>new Date().toISOString(),readPeriodChecks:async()=>({results:{count}}),queryCollectionPages:async()=>[],
    ACADEMIC_MANAGEMENT_COLLECTIONS:{audit:'audit'},RECORD_TYPES:{term:{collection:'academicTerms'}},
    clean:v=>String(v??'').trim(),lower:v=>String(v??'').toLowerCase(),failure:m=>new Error(m),
    actorName:u=>u.role,actorUsername:()=> 'reviewer',recordId:r=>r.TermId,withoutMetadata:r=>r,crypto:webcrypto,
    commitAcademicBatch:async(_,writes)=>commits.push(writes)});
  for(const name of ['auditWrite','manageAcademicPeriod']) vm.runInContext(source.match(new RegExp('(?:async )?function '+name+'\\([\\s\\S]*?\\n}'))[0],ctx);
  const user={role:'Principal'},input={RecordType:'term',RecordId:'t',RevisionToken:'v1',NextRevision:'v1',NextTermId:'n',
    Operation:'advance',Confirmed:true,ConfirmCleanup:true};
  const run=save=>ctx.manageAcademicPeriod({},user,input,save);
  input.Counts=(await run(false)).counts;
  count=1;
  await assert.rejects(run(true),/changed/);
  input.Counts=(await run(false)).counts;
  input.Override=true;input.Reason='Outstanding paper';
  await assert.rejects(run(true),/Super Admin/);
  assert.equal(commits.length,0);
  user.role='Super Admin';
  await run(true);
  assert.equal(commits.length,1);
  const audit=commits[0].filter(w=>w.collectionPath==='audit');
  assert.equal(audit.length,2);
  assert.equal(audit[0].data.ActorUsername,'reviewer');
  assert.equal(audit[0].data.Changes[0].Before,'Active');
  assert.equal(audit[0].data.Changes[0].After,'Closed');
  assert.equal(audit[0].data.Checklist.results,1);
  assert.equal(audit[1].data.Action,'ACTIVATE');
  assert.equal(commits[0].filter(w=>w.collectionPath==='academicTerms').length,2);
  const prior=state.classes;
  try{
    state.classes=[{...scope,ClassId:'c',Name:'Reception'}];
    Object.assign(input,{Operation:'exemptions',ClassIds:['foreign']});
    await assert.rejects(run(true),/Super Admin/);
    input.ClassIds=['c'];
    user.role='Principal';
    await assert.rejects(run(true),/Super Admin/);
    user.role='Super Admin';
    await run(true);
    assert.equal(commits.length,2);
    assert.equal(commits[1][0].data.Status,'Active');
    assert.equal(commits[1][0].data.ClosureExemptClassIds[0],'c');
    assert.equal(commits[1][1].data.Action,'RESULT_EXEMPTIONS');
  }finally{state.classes=prior;}
});
