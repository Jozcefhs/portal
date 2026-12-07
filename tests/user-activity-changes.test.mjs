import test from 'node:test';
import assert from 'node:assert/strict';
import { academicMarkChanges, appendMarkHistory } from '../functions/lib/academic-management.js';
import { auditVerifiedParent } from '../functions/lib/parent-auth.js';
import { normalizedLegacyAudit } from '../functions/lib/security-audit.js';
import { studentProfileAuditWrite } from '../functions/lib/student-profile-audit.js';
import { accountValueAudit } from '../functions/api/staff-users.js';
import { backupJsonValue, firestoreDocumentToObject } from '../functions/lib/firestore.js';

const mark = (value, state = 'Numeric') => ({ComponentId:'exam', State:state, RawScore:value});
const row = (...marks) => ({StudentRef:'001', ComponentScores:marks});
const labels = [{Id:'exam',Name:'Exam'}];
test('profile and staff history show reviewable changes without copying credentials or private contact values', () => {
  const actor = {username:'administrator',role:'Super Admin'};
  const pupil = {AdmissionNo:'001',BranchId:'garden',ParentPhone:'private old',ClassName:'Grade 4'};
  const change = studentProfileAuditWrite(pupil,{...pupil,ClassName:'Grade 5',ParentPhone:'private new'},actor);
  assert.deepEqual(change.data.Changes.map(c => [c.Field,c.Before,c.After]),[
    ['ClassName','Grade 4','Grade 5'],['ParentPhone','Private','Changed']
  ]);
  const previous = {Username:'teacher',BranchId:'garden',Active:true,PasswordHash:'secret old'};
  const entry = accountValueAudit(actor,previous,{...previous,Active:false,PasswordHash:'secret new'},true);
  assert.deepEqual(entry.data.Changes,[{Record:'teacher',Field:'Active',Before:true,After:false}]);
  assert.match(entry.data.Details,/Password changed/);
  assert.doesNotMatch(JSON.stringify(entry.data),/secret old|secret new/);
});
test('entry, amendment, clearing, numeric zero and unchanged row saves have distinct histories', () => {
  for (const [before,after,expected] of [
    [null,row(mark(0)),['Missing',0]],
    [row(mark(42)),row(mark(38)),[42,38]],
    [row(mark(38)),row(mark(null,'Missing')),[38,'Missing']],
    [row(mark(0)),row(mark(null,'Absent')),[0,'Absent']]
  ]) {
    assert.deepEqual(academicMarkChanges(before,after,labels),[{StudentRef:'001',Field:'Exam',Before:expected[0],After:expected[1]}]);
  }
  assert.deepEqual(academicMarkChanges(row(mark(0)),row(mark(0)),labels),[]);
});

test('split exam preserves objective, theory and combined mark while keeping renamed CA identifiers aligned by label', () => {
  const before=row({ComponentId:'exam',Parts:[{PartId:'objective',State:'Numeric',RawScore:20},{PartId:'theory',State:'Numeric',RawScore:22}]},
    {ComponentId:'old3',State:'Numeric',RawScore:9});
  const after=row(mark(42),{ComponentId:'new3',State:'Numeric',RawScore:9});
  const changes=academicMarkChanges(before,after,[...labels,{Id:'old3',Name:'CA3'}],[...labels,{Id:'new3',Name:'CA3'}]);
  assert.deepEqual(changes.map(c=>[c.Field,c.Before,c.After]),[['Exam / objective',20,'Missing'],['Exam / theory',22,'Missing'],['Exam','Missing',42]]);
});

test('batch evidence retains the authenticated editor, pupil references, zero and scope in storage',()=>{
  const writes=[], sheet={SheetId:'grade4-agric',RecordId:'grade4-agric',ClassId:'4',ArmId:'excellence',SubjectId:'agric',
    SchoolSection:'primary',BranchId:'garden',AssessmentComponents:labels};
  const pairs=Array.from({length:151},(_,i)=>({record:{...row(mark(0)),StudentRef:String(i).padStart(3,'0')}}));
  appendMarkHistory(writes,{username:'teacher',role:'Subject Teacher'},'ENTER_SCORE_CHANGES',sheet,pairs);
  assert.deepEqual(writes.map(w=>w.data.Changes.length),[150,1]);
  assert.equal(new Set(writes.map(w=>w.documentId)).size,2);
  for(const w of writes) {
    assert.equal(w.exists,false);assert.equal(w.restoreJsonTypes,true);
    const saved=firestoreDocumentToObject({fields:backupJsonValue(w.data).mapValue.fields});
    assert.equal(saved.ActorUsername,'teacher');assert.equal(saved.SchoolSection,'primary');
    assert.deepEqual(saved.Changes,w.data.Changes);
  }
  const unchanged=[];appendMarkHistory(unchanged,{username:'submitter'},'SUBMITTED',sheet,[{previous:row(mark(42)),record:row(mark(42))}]);
  assert.deepEqual(unchanged,[]);
});

test('verified parent identity is searchable by email and the account changing a record is separate from the subject',()=>{
  const ctx={};auditVerifiedParent(ctx,'');assert.equal(ctx.data,undefined);
  auditVerifiedParent(ctx,'Parent@Example.COM','garden');
  assert.deepEqual(ctx.data.securityAuditActor,{username:'parent@example.com',displayName:'parent@example.com',role:'Parent',branchId:'garden'});
  const changes=[{Field:'WalletDailyLimit',Before:0,After:500}];
  const shown=normalizedLegacyAudit({ActorUsername:ctx.data.securityAuditActor.username,Subject:'student-1',Changes:changes},
    {collection:'platformSecurityAudit'});
  assert.equal(shown.ActorUsername,'parent@example.com');assert.equal(shown.Subject,'student-1');assert.deepEqual(shown.Changes,changes);
});
