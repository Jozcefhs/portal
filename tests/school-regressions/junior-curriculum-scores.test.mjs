import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {ACADEMIC_SCOREBOOK_STATE_KEYS,academicWorkspaceRecordFilters,scopedAcademicRows} from '../../functions/lib/academic-management.js';
import * as curriculum from '../../functions/lib/academic-compulsory-subjects.js';
import {objectToFirestoreFields} from '../../functions/lib/firestore.js';

// A school administrator unchecks Intermediate Science after a teacher submits
// five JSS 3 Gold marks. Exercise the actual transactional save, including retries.
const scope = {BranchId:'main',SchoolSection:'secondary',SessionId:'2026',TermId:'first',ClassId:'jss3'};
const meta = name => ({__name:'projects/test/databases/(default)/documents/'+name,__updateTime:'v1'});
const schoolClass = {...scope,Name:'JSS 3',SchoolStage:'junior-secondary',...meta('academicClasses/jss3')};
const subject = {SubjectId:'science',Name:'Intermediate Science',...meta('academicSubjects/science')};
const offering = {...scope,SubjectId:'science',OfferingId:'o',Status:'Active',ArmId:'',...meta('academicSubjectOfferings/o')};
const pupils = Array.from({length:5},(_,i)=>({...scope,MembershipId:'m'+i,StudentRef:'P'+i,ArmId:'gold',
  StudentName:'Pupil '+i,Status:'Active',SubjectIds:['science','math'],CoreSubjectIds:['science','math']}));
const sheet = {...scope,SubjectId:'science',ArmId:'gold',SheetId:'s',Status:'Submitted',
  AssessmentComponents:[{Id:'test',Name:'CA1'},{Id:'exam',Name:'Exam'}]};
const marks = pupils.map(({StudentRef},i)=>({...scope,StudentRef,SheetId:'s',SubjectId:'science',ArmId:'gold',
  ComponentScores:[{ComponentId:'test',State:'Numeric',RawScore:i===0?0:14},
    {ComponentId:'exam',Parts:[{PartId:'A',State:'Numeric',RawScore:62-i}]}]}));

function setup(sheets=[sheet],scores=marks) {
  const commits=[],queries=[],rollbacks=[];
  const state={classes:[schoolClass],subjects:[subject],offerings:[offering],arms:[{ArmId:'gold',Name:'Gold'}]};
  const db={academicStudentMemberships:pupils,academicScoreSheets:sheets,academicStudentScores:scores};
  const deps={base:()=> 'https://fixture.invalid/documents',token:async()=>'',commit:async(_,writes)=>{commits.push(writes);return {};},
    fetch:async(url,options)=>{
      const body=JSON.parse(options.body);
      if(url.endsWith(':rollback')){rollbacks.push(body);return {ok:true};}
      if(url.endsWith(':batchGet'))return Response.json(body.documents.map(name=>({found:{name,updateTime:'v1'}})));
      assert.ok(url.endsWith(':runQuery'));
      const collection=body.structuredQuery.from[0].collectionId;
      if(collection!=='academicStudentMemberships')assert.equal(body.transaction,'tx');
      queries.push(collection);
      return Response.json([{transaction:'tx'},...db[collection].map((row,i)=>({document:{
        name:meta(collection+'/m'+i).__name,updateTime:'v1',fields:objectToFirestoreFields(row)
      }}))]);
    }};
  const save=(confirmed=true)=>curriculum.commitAcademicOfferingSetup({},[{collectionPath:'academicSubjectOfferings',documentId:'o'}],
    [],state,{role:'Super Admin'},deps,[offering],{confirmRemoval:confirmed});
  return {save,queries,commits,rollbacks,db,state,deps};
}

test('unchecking JSS 3 Science after submission lists the five pupils and their marks and rolls back the whole save',async()=>{
  const f=setup();
  for(const confirmed of [false,true])await assert.rejects(f.save(confirmed),error=>{
    assert.equal(error.code,'ACADEMIC_OFFERING_SCORES_PROTECTED');
    const detail=error.issues.join(' ');
    assert.match(detail,/JSS 3.*Gold.*Intermediate Science.*Submitted/);
    for(const p of pupils)assert.ok(detail.includes(p.StudentRef));
    assert.match(detail,/CA1 0/);
    assert.match(detail,/Exam A 62/);
    return true;
  });
  assert.equal(f.rollbacks.length,2);
  assert.equal(f.commits.length,0);
});
test('a blank subject can be removed only after confirmation and a fresh check for late marks',async()=>{
  const f=setup([],[]);
  await assert.rejects(f.save(false),{code:'ACADEMIC_CONFIRM_SUBJECT_REMOVAL'});
  f.db.academicStudentScores=[marks[0]];
  await assert.rejects(f.save(),{code:'ACADEMIC_OFFERING_SCORES_PROTECTED'});
  assert.equal(f.commits.length,0);
  f.db.academicStudentScores=[];
  await f.save();
  assert.equal(f.commits.length,1);
  assert.equal(f.commits[0].filter(x=>x.collectionPath==='academicStudentMemberships').length,5);
});
test('a submitted sheet alone, draft zero and absent marks each prevent removal',async()=>{
  for (const f of [setup([sheet],[]), ...[{RawScore:0,State:'Numeric'},{State:'Absent'}].map(cell=>
    setup([{...sheet,Status:'Draft'}],[{...marks[0],ComponentScores:[{ComponentId:'test',...cell}]}]))]){
    await assert.rejects(f.save(),{code:'ACADEMIC_OFFERING_SCORES_PROTECTED'});
    assert.equal(f.commits.length,0);
  }
});
test('a reviewer loads a junior roster with stale selections and sees only current compulsory offerings for this arm',async()=>{
  const stale=pupils.map(row=>({...row,SubjectIds:['math'],CoreSubjectIds:['math']}));
  const state={classes:[schoolClass],studentMemberships:stale,subjects:[subject],offerings:[offering]};
  const source=readFileSync(new URL('../../functions/lib/academic-management.js',import.meta.url),'utf8');
  const ctx=vm.createContext({...curriculum,academicWorkspaceRecordFilters,scopedAcademicRows,
    ACADEMIC_MANAGEMENT_COLLECTIONS:{offerings:'academicSubjectOfferings'},clean:s=>String(s||'').trim(),
    statusActive:r=>r.Status==='Active',scopedAcademicState:s=>s,
    loadAcademicState:async()=>({...state,offerings:[]}),
    queryCollectionPages:async(_,collection,options)=>{
      assert.equal(collection,'academicSubjectOfferings');
      for(const filter of options.filters)assert.equal(filter.value,scope[filter.field]);
      return state.offerings;
    }});
  for(const name of ['loadScopedAcademicState','academicScoreRoster']){
    const start=source.indexOf((name.startsWith('load')?'async ':'')+'function '+name+'(');
    vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),ctx);
  }
  const load=async()=>ctx.loadScopedAcademicState({},{branchId:'main',section:'secondary'},ACADEMIC_SCOREBOOK_STATE_KEYS,
    {...scope,WorkspaceRead:true,SubjectId:'science'});
  const current=await load();
  assert.equal(ctx.academicScoreRoster(current,sheet).length,5);
  assert.ok(current.studentMemberships.every(row=>row.CoreSubjectIds.includes('science')));
  for(const mismatch of [{ArmId:'silver'},{BranchId:'other'},{Status:'Inactive'},{TermId:'second'},{ClassId:'jss2'}]){
    state.offerings=[{...offering,...mismatch}];assert.deepEqual((await load()).studentMemberships,stale);
  }
  state.offerings=[offering];state.classes=[{...schoolClass,SchoolStage:'senior-secondary'}];
  assert.deepEqual((await load()).studentMemberships,stale);
  assert.deepEqual(stale[0].SubjectIds,['math']);
});

test('other terms, branches and arms retaining a separate offering do not block a safe removal',async()=>{
  const f=setup([{...sheet,TermId:'other'}],[{...marks[0],BranchId:'other'},...marks]);
  f.state.offerings.push({...offering,ArmId:'gold',OfferingId:'gold-science',...meta('academicSubjectOfferings/gold-science')});
  await f.save();
  assert.equal(f.commits[0].length,1);
  assert.equal(f.commits[0][0].collectionPath,'academicSubjectOfferings');
});

test('restoring a junior subject reattaches all five pupils without touching any saved score or approval',async()=>{
  const f=setup();
  f.state.offerings=[{...offering,Status:'Inactive'}];
  f.db.academicStudentMemberships=pupils.map(row=>({...row,SubjectIds:['math'],CoreSubjectIds:['math']}));
  await curriculum.commitAcademicOfferingSetup({},[],[offering],f.state,{role:'Super Admin'},f.deps);
  assert.equal(f.commits[0].filter(row=>row.collectionPath==='academicStudentMemberships'
    &&row.data.SubjectIds.includes('science')&&row.data.CoreSubjectIds.includes('science')).length,5);
  assert.ok(f.commits[0].every(row=>!['academicStudentScores','academicScoreSheets'].includes(row.collectionPath)));
});
