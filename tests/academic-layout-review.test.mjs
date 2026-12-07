import {appendMarkHistory} from '../functions/lib/academic-management.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import * as engine from '../functions/lib/academic-layout-review.js';
import {backupJsonValue,firestoreDocumentToObject} from '../functions/lib/firestore.js';
import {academicAssessmentScheme,calculateAcademicStudentScore} from '../functions/lib/academic-scorebook.js';

const source=await readFile(new URL('../functions/lib/academic-management.js',import.meta.url),'utf8');
const handler=source.slice(source.indexOf('const layoutArchiveCollection'),source.indexOf('export async function applyActiveAcademicScoreLayout'));
const scope={SheetId:'math',BranchId:'main',SchoolSection:'secondary',SessionId:'session',TermId:'term',ClassId:'8',ArmId:'distinction',SubjectId:'maths'};
const bands=[{Grade:'A',MinimumPercentage:0,MaximumPercentage:100,GradePoint:5}];
function scheme(id,old) {
  const Components=[{Name:'CA2',Id:old?'two':'three',MaximumScore:old?100:10,WeightPercentage:40,
    ScoreEntryMode:old?'objective-theory':'single',ObjectiveMaximumScore:50,TheoryMaximumScore:50},
    {Name:'CA3',Id:old?'three':'two',MaximumScore:10,WeightPercentage:60}];
  const result=academicAssessmentScheme({Assessment:{Components,GradeBands:bands}},{RevisionId:id});
  assert.equal(result.Ready,true,result.Issues.join(' '));return result;
}
const old=scheme('old',true),next=scheme('new',false);
function pupil(i) {
  const values=calculateAcademicStudentScore(old,[{ComponentId:'two',Parts:[{PartId:'objective',State:'Missing',StateExplicit:true},{PartId:'theory',State:'Missing'}]},
    {ComponentId:'three',State:'Numeric',RawScore:i===0?0:9.6}]);
  values.ComponentScores[0].Parts.forEach(p=>p.RawScore='');
  return {...scope,...values,ScoreId:'score'+i,StudentRef:'P'+i,__updateTime:'initial',
    CbtScoreSources:[{CellId:'two:objective',SourceTestId:'original-test',AttemptId:'signed-attempt'+i}],
    ManualScoreCorrections:[{CellId:'two:objective',Before:{State:'Numeric',RawScore:i},After:{State:'Missing',RawScore:''}}]};
}
function setup() {
  const db=new Map(),key=(c,id)=>c+'/'+id,archives='academicScoreLayoutArchives';
  db.set('sheets/math',{...scope,__updateTime:'initial',Status:'Draft',AssessmentRevisionId:'old',ScoreEditingReactivated:true});
  for (let i=0;i<3;i++)db.set('scores/score'+i,pupil(i));
  let serial=0;
  const settings={canManageScoreCorrections:true};
  const fn=vm.runInNewContext(handler+'\nreviewedAcademicScoreLayout',{
    ...engine,academicAssessmentScheme,ACADEMIC_SCOREBOOK_STATE_KEYS:[],ACADEMIC_MANAGEMENT_COLLECTIONS:{studentScores:'scores',scoreSheets:'sheets'},
    clean:v=>String(v??'').trim(),lower:v=>String(v??'').trim().toLowerCase(),failure:(m,s)=>Object.assign(new Error(m),{status:s}),
    academicScoreSheetContext:async()=>{const existing=db.get('sheets/math');return {existing,permissions:settings,
      snapshotScheme:existing.AssessmentRevisionId==='old'?old:next,activeScheme:next,roster:[0,1,2].map(i=>({StudentRef:'P'+i})),
      state:{studentScores:[...db.entries()].filter(([k])=>k.startsWith('scores/')).map(([,r])=>r),scoreSyncBatches:[]},
      subject:{Name:'Maths'},schoolClass:{Name:'Grade 8'},arm:{Name:'Distinction'}};},
    actorName:()=> 'Admin',actorUsername:()=> 'admin',nowIso:()=> 'now',
    withoutMetadata:({__updateTime,...data})=>data,academicScoreSheetCounts:()=>({}),academicScoreMembershipGuards:()=>[],
    academicRecordedScoreComponentIds:()=>[],academicRecordedScoreCellIds:()=>[],writePrecondition:r=>({updateTime:r.__updateTime}),
    academicScoreSheetRecord:(ctx,prev,_u,_ts,updates)=>({...prev,AssessmentRevisionId:ctx.snapshotScheme.RevisionId,...updates}),
    appendMarkHistory, auditWrite:()=>({collectionPath:'audits',documentId:String(serial),data:{}}),
    getDocument:async(_env,c,id)=>db.get(key(c,id)),getDocuments:async(_env,c,ids)=>ids.map(id=>db.get(key(c,id))),
    commitAcademicBatch:async(_env,writes)=>{for(const w of writes){
      const prev=db.get(key(w.collectionPath,w.documentId));
      if(w.exists===false)assert.equal(prev,undefined);
      if(w.updateTime)assert.equal(w.updateTime,prev.__updateTime);
    } serial++; for(const w of writes){const stored=w.restoreJsonTypes ? firestoreDocumentToObject({fields:backupJsonValue(w.data).mapValue.fields}) : structuredClone(w.data);
      db.set(key(w.collectionPath,w.documentId),{...stored,__updateTime:String(serial)});}}
  });
  const call=(restore=false,commit=false,input={})=>fn({}, {}, {Reason:'Review of previous CA2',...input},restore,commit);
  return {db,archives,call,settings};
}
test('preview then atomic apply and retry preserve every CA3 including zero and archive original signed evidence',async()=>{
  const {db,call,archives}=setup();
  const before=structuredClone(db.get('scores/score0')),size=db.size;
  const {layoutReview:p}=await call();
  assert.equal(db.size,size);assert.equal(p.blocked,'');assert.ok(p.rows.every(r=>r.ca3Verified && r.ca2After==='Missing'));
  await call(false,true,{PreviewToken:p.token});const sizeAfter=db.size;
  const sheet=db.get('sheets/math'), archive=db.get(archives+'/'+sheet.LayoutArchiveIds[0]+'__0');
  assert.deepEqual(archive.Before.CbtScoreSources,before.CbtScoreSources);
  assert.deepEqual(archive.Before.ManualScoreCorrections,before.ManualScoreCorrections);
  assert.equal(db.get('scores/score0').ComponentScores[0].StateExplicit,true);
  assert.equal(db.get('scores/score0').ComponentScores[1].RawScore,0);
  await call(false,true,{PreviewToken:p.token});assert.equal(db.size,sizeAfter);
  assert.equal(engine.archivedCbtConflict(db.get('scores/score0'),next.Components[1],{SourceTestId:'original-test'}),true);
  assert.equal(engine.archivedCbtConflict(db.get('scores/score0'),next.Components[1],{SourceTestId:'new-test'}),false);
});
for(const earlier of [false,true])test('restore the '+(earlier?'pre-Missing':'as-saved')+' scores with later CA3 preserved and a replay-safe archive',async()=>{
  const {db,call,archives}=setup();
  await call(false,true,{PreviewToken:(await call()).layoutReview.token});
  const id=db.get('sheets/math').LayoutArchiveIds[0],copy=structuredClone(db.get(archives+'/'+id+'__0'));
  const later=db.get('scores/score0');later.ComponentScores[1].RawScore=8;later.__updateTime='later';
  const opts={RecoverEarlier:earlier,ArchiveId:id};
  const {layoutReview:p}=await call(true,false,opts);assert.equal(p.blocked,'');
  assert.equal(p.rows[0].ca3After,'8');assert.deepEqual([...p.rows[0].priorScores],['objective 0']);
  await call(true,true,{...opts,PreviewToken:p.token});const count=db.size;
  const r=db.get('scores/score0');assert.equal(r.ComponentScores[1].RawScore,8);
  assert.equal(r.ComponentScores[0].Parts[0].State,earlier?'Numeric':'Missing');
  assert.equal(r.ComponentScores[0].Parts[0].RawScore,earlier?0:'');
  assert.equal(r.ManualScoreCorrections[0].After.State,earlier?'Numeric':'Missing');
  assert.equal(r.CbtScoreSources[0].AttemptId,'signed-attempt0');
  await call(true,true,{...opts,PreviewToken:p.token});assert.equal(db.size,count);
  assert.deepEqual(db.get(archives+'/'+id+'__0'),copy);
});
test('stale preview, changed choices, unauthorised correction, cross-sheet recovery and later incompatible marks cannot overwrite records',async()=>{
  const {db,call,settings}=setup(),size=db.size;
  const p=(await call()).layoutReview;
  await assert.rejects(call(false,true,{PreviewToken:p.token,MissingStudentRefs:['P1']}),/changed/);
  await assert.rejects(call(false,false,{MissingStudentRefs:['other']}),/does not belong/);
  db.get('scores/score1').__updateTime='edited';await assert.rejects(call(false,true,{PreviewToken:p.token}),/changed/);
  assert.equal(db.size,size);
  settings.canManageScoreCorrections=false;db.get('sheets/math').ScoreEditingReactivated=false;
  await assert.rejects(call(),/reactivate/i);
  settings.canManageScoreCorrections=true;await call(false,true,{PreviewToken:(await call()).layoutReview.token});
  await assert.rejects(call(true,false,{ArchiveId:'another-class'}),/from this sheet/);
  const later=db.get('scores/score1');later.ComponentScores[0].State='Numeric';later.ComponentScores[0].RawScore=8;
  const plan=(await call(true)).layoutReview;assert.match(plan.blocked,/flagged/);
  await assert.rejects(call(true,true,{PreviewToken:plan.token}),/flagged/);assert.equal(later.ComponentScores[0].RawScore,8);
});
test('recorded CA2 requires individual selection to omit it while preserving its copy',()=>{
  const r=pupil(2);Object.assign(r.ComponentScores[0].Parts[0],{State:'Numeric',RawScore:0});
  const first=engine.reviewLayoutRow(r,old,next,false);assert.ok(first.row.canChooseMissing);assert.ok(first.row.issue);
  const reviewed=engine.reviewLayoutRow(r,old,next,true);assert.equal(reviewed.row.ca2After,'Missing');assert.equal(reviewed.row.ca3After,'9.6');
  assert.equal(r.ComponentScores[0].Parts[0].RawScore,0);
});

