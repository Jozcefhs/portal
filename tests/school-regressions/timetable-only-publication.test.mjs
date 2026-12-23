import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultAcademicPolicy} from '../../functions/lib/academic-policy.js';
import {calculateAcademicTermResultDrafts} from '../../functions/lib/academic-term-results.js';
import {planAcademicResultBatch} from '../../functions/lib/academic-result-batch.js';
import {withJuniorCoreSubjects} from '../../functions/lib/academic-compulsory-subjects.js';

test('Main Grade 7 reviewer recalculates 22 drafts alongside six published results then reviews and publishes only graded subjects',()=>{
  const scope={BranchId:'main',SchoolSection:'secondary',SessionId:'s',TermId:'t',ClassId:'c',ArmId:'a',ResultType:'End of Term'};
  const policy=defaultAcademicPolicy();
  policy.Position.Mode='none';policy.Promotion.Mode='manual-review';
  policy.ResultAccess.VisibilityMode='current-term';policy.ResultAccess.FinancialClearance.Mode='none';
  policy.Assessment.Components=[{Id:'ca',Name:'CA1',MaximumScore:100,WeightPercentage:100,Required:true}];
  policy.Assessment.GradeBands=[{Grade:'A',MinimumPercentage:0,MaximumPercentage:100}];
  const slots=['diy','leap','lib','ntc'],graded=Array.from({length:17},(_,i)=>'subject'+i),all=[...graded,...slots];
  const subjects=all.map(SubjectId=>({SubjectId,Name:SubjectId,AssessmentCategory:slots.includes(SubjectId)?'TimetableOnly':'Graded'}));
  const studentMemberships=Array.from({length:28},(_,i)=>({...scope,StudentRef:'test'+i,MembershipId:'m'+i,
    Status:'Active',SubjectIds:i<22?graded:all,CoreSubjectIds:i<22?graded:all}));
  const scoreSheets=graded.map(SubjectId=>({...scope,SubjectId,SheetId:'sheet'+SubjectId,Status:'Approved',AssessmentRevisionId:'rev'}));
  const studentScores=studentMemberships.flatMap(({StudentRef})=>scoreSheets.map(sheet=>({...sheet,StudentRef,
    CompletionStatus:'Complete',Percentage:75,WeightedTotal:75,ComponentScores:[{ComponentId:'ca',State:'Numeric',RawScore:75}]})));
  const state={subjects,studentMemberships,scoreSheets,studentScores,offerings:all.map(SubjectId=>({...scope,SubjectId})),
    sessions:[{SessionId:'s'}],terms:[{SessionId:'s',TermId:'t'}],classes:[{ClassId:'c',Name:'Grade 7',SchoolStage:'junior-secondary'}],
    arms:[{ArmId:'a',ClassId:'c',Name:'Brilliance'}]};
  const members=withJuniorCoreSubjects(state);
  const calc=calculateAcademicTermResultDrafts({...scope,Policy:policy,Memberships:members,ScoreSheets:scoreSheets,
    StudentScores:studentScores,Subjects:subjects,ResultIdFor:m=>'r'+m.StudentRef});
  assert.equal(calc.Results.length,28);
  // Legacy snapshots retained timetable IDs even though only graded marks were printed.
  state.termResults=calc.Results.map((r,i)=>({...r,...scope,__updateTime:'v1',
    SubjectSelectionSnapshot:{SubjectIds:all,CoreSubjectIds:all},...(i>=22?{Status:'Published',PublicationStatus:'Published'}:{})}));
  const items=state.termResults.map(({ResultId})=>({ResultId,RevisionToken:'v1'}));
  const plan=()=>planAcademicResultBatch(state,scope,items,'ReviewApprovePublish');
  const before=structuredClone(state),result=plan();
  assert.equal(result.outcomes.filter(r=>r.Outcome==='Updated').length,22);
  assert.equal(result.outcomes.filter(r=>r.Outcome==='Already complete').length,6);
  assert.ok(result.changes.every(c=>c.previous.Subjects.length===17));
  assert.deepEqual(state,before);
  assert.deepEqual(members[0].SubjectIds,graded);
  state.studentMemberships[0].SubjectIds=graded.slice(1);
  assert.equal(plan().outcomes.find(r=>r.StudentRef==='test0').Outcome,'Pending');
});
