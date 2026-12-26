import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {normalizeAcademicTerm,ACADEMIC_MANAGEMENT_COLLECTIONS} from '../../functions/lib/academic-management.js';
import {nextAcademicTermStart} from '../../functions/lib/academic-result-access.js';

const scope={branchId:'main',section:'primary'};
const session={BranchId:'main',SchoolSection:'primary',SessionId:'s',Name:'Training',Status:'Closed',__updateTime:'rev'};
const term={...session,TermId:'t',Name:'Second Term',StartDate:'2027-01-03',EndDate:'2027-03-09'};
const first={...term,TermId:'first',Name:'First Term',StartDate:'2026-09-14',EndDate:'2026-12-10'};

test('Primary manager edits a closed term, hides the tentative date, then confirms it without republishing',()=>{
  const hidden=normalizeAcademicTerm({...term,HideStartDateOnResults:true},scope,term);
  assert.equal(nextAcademicTermStart(first,[first,hidden]),'');
  const confirmed=normalizeAcademicTerm({...hidden,HideStartDateOnResults:false},scope,hidden);
  assert.equal(nextAcademicTermStart(first,[first,confirmed]),term.StartDate);
});

test('Main primary admin selects Delete, confirms unused training term then session, preserving audit and blocking history',async()=>{
  const source=readFileSync(new URL('../../functions/lib/academic-management.js',import.meta.url),'utf8');
  const ui=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
  for(const type of ['term','session']) assert.ok(ui.includes("academicActionButtons('"+type+"', row, canManage, permissions.canArchive, permissions.canDelete"));
  const {commitUnusedPeriod}=await import('../../functions/lib/academic-period-delete.js');
  const commits=[];
  let linked='academicResults',profile={};
  const deps={begin:async()=> 'tx',rollback:async()=>{},profile:async()=>profile,
    query:async(_,collection,options)=>{
      assert.equal(options.transaction,'tx');
      if (linked==='offline') throw new Error('Database unavailable');
      return collection===linked?[{...term,Status:'Archived'}]:[];
    },commit:async(_,writes,options)=>{assert.equal(options.transaction,'tx');commits.push(writes);}};
  const ctx=vm.createContext({ACADEMIC_MANAGEMENT_COLLECTIONS,
    RECORD_TYPES:{term:{collection:'academicTerms'},session:{collection:'academicSessions'}},
    commitUnusedPeriod:(...args)=>commitUnusedPeriod(...args,deps),
    requireWritableSubscription:()=>{},requireCapability:(_,cap)=>assert.equal(cap,'canDelete'),
    normalizedRecordType:String,academicScope:async()=>scope,loadScopedAcademicState:async()=>({terms:[term],sessions:[session]}),
    ACADEMIC_RECORD_DEPENDENCY_STATE_KEYS:{},effectiveAcademicSection:r=>r.SchoolSection,
    academicRecordResponseView:()=> 'structure',bootstrapAcademicManagement:async()=>({}),
    findById:rows=>rows[0],recordId:r=>r.TermId||r.SessionId,clean:v=>String(v??'').trim(),
    failure:message=>new Error(message),withoutMetadata:r=>({...r}),auditWrite:()=>({data:{}})});
  for(const name of ['academicPermanentDeleteWrites','deleteAcademicManagementRecord'])
    vm.runInContext(source.match(new RegExp('(?:async )?function '+name+'\\([\\s\\S]*?\\n}'))[0],ctx);
  const run=(type='term',revision='rev')=>ctx.deleteAcademicManagementRecord({}, {},{
    RecordType:type,RecordId:type==='term'?'t':'s',ConfirmPeriodDeletion:true,RevisionToken:revision});
  await assert.rejects(run('term','old'),/changed/i);
  for(linked of ['academicResults','academicStudentMemberships','academicStudentAttendance','academicScoreSheets','academicCbtTests','academicWeeklyDiaries'])
    await assert.rejects(run(),/used|linked/i);
  linked='academicTerms';
  await assert.rejects(run('session'),/term/i);
  linked='';
  term.Status='Active';
  await assert.rejects(run(),/active/i);
  term.Status='Closed';
  profile={CurrentTerm:'Second Term',CurrentAcademicSession:'Training'};
  await assert.rejects(run(),/current/i);
  profile={};
  linked='offline';
  await assert.rejects(run(),/Database unavailable/);
  linked='';
  assert.equal(commits.length,0);
  await run();
  await run('session');
  assert.deepEqual(commits.map(w=>w[0].documentId),['t','s']);
  for(const writes of commits){
    assert.equal(writes.length,2);
    assert.equal(writes[0].operation,'delete');
    assert.equal(writes[0].updateTime,'rev');
    assert.equal(writes[1].data.DeletedRevision,'rev');
  }
});

test('Manager cancels then confirms the term trash button and sees the refreshed calendar',async()=>{
  const ui=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
  const start=ui.indexOf("panelEl.querySelectorAll('[data-academic-delete]')");
  let click,allow=false,requests=0,rendered;
  const button={dataset:{academicDelete:'term',academicId:'t'},addEventListener:(_,fn)=>{click=fn;}};
  const ctx=vm.createContext({
    panelEl:{querySelectorAll:()=>[button]},academicManagementFilters:{section:'primary'},
    academicRecordRows:()=>[{...term,RevisionToken:'rev'}],academicFind:(rows,id)=>rows.find(r=>r.TermId===id),
    academicRecordId:r=>r.TermId,document:{getElementById:()=>null},
    window:{DynamaxDialogs:{confirm:async options=>{assert.match(options.message,/Second Term/);return allow;}}},
    runButtonAction:(_,label,fn)=>fn(),academicManagementRequest:async(action,input)=>{
      requests++;
      assert.equal(action,'deleteAcademicRecord');
      assert.equal(input.RecordId,'t');
      assert.equal(input.RevisionToken,'rev');
      assert.equal(input.ConfirmPeriodDeletion,true);
      return {terms:[first]};
    },renderAcademicManagement:data=>{rendered=data;}
  });
  vm.runInContext(ui.slice(start,ui.indexOf('\n}',start)),ctx);
  await click();
  assert.equal(requests,0);
  allow=true;
  await click();
  assert.equal(requests,1);
  assert.deepEqual(rendered.terms,[first]);
});
