import assert from 'node:assert/strict';
import test from 'node:test';
import {cumulativeReadiness,calculateAcademicCumulativeDrafts} from '../../functions/lib/academic-session-outcomes.js';
import {defaultAcademicPolicy} from '../../functions/lib/academic-policy.js';

function fixture(){
  const Policy=defaultAcademicPolicy();
  Policy.Cumulative.MissingTermMode='block';
  Policy.Cumulative.Terms=['First','Second','Third'].map((t,i)=>({Id:t,TermName:t,Required:true,Order:i+1,WeightPercentage:[30,30,40][i]}));
  const scope={ClassId:'C',ArmId:'A',SessionId:'2027'};
  const members=['P1','P2'].map(StudentRef=>({...scope,StudentRef,SubjectIds:['math']}));
  const reports=members.flatMap(m=>Policy.Cumulative.Terms.map(({Id},i)=>({...m,Term:Id,TermId:Id,ResultId:m.StudentRef+Id,Status:'Locked',
    Subjects:[{SubjectId:'math',SubjectName:'Maths',SheetId:Id,Total:[65,70,90][i]}]})));
  const scores=reports.map(r=>({StudentRef:r.StudentRef,SheetId:r.TermId,Percentage:r.Subjects[0].Total,CompletionStatus:'Complete'}));
  const check=(existing=[])=>cumulativeReadiness(members,reports,scores,Policy.Cumulative,existing);
  const calculate=()=>calculateAcademicCumulativeDrafts({...scope,Policy,TermResults:reports,Memberships:members.filter(m=>check().ready.includes(m.StudentRef))});
  return {members,reports,scores,check,calculate};
}
test('correct first and second term after publication, hold affected pupil until recalculation, republication and locking',()=>{
  const {scores,reports,check,calculate}=fixture();
  scores[0].Percentage=85;scores[1].Percentage=80;
  assert.deepEqual(check().issues.map(x=>[x.Term,x.Saved,x.Current]),[['First',65,85],['Second',70,80]]);
  assert.deepEqual(calculate().Results.map(x=>[x.StudentRef,x.OverallAverage]),[['P2',76.5]]);
  reports[0].Subjects[0].Total=85;reports[1].Subjects[0].Total=80;
  reports[0].Status='Published';
  assert.deepEqual(check().ready,['P2']);
  reports[0].Status='Locked';
  assert.equal(calculate().Results.find(x=>x.StudentRef==='P1').OverallAverage,85.5);
});
test('check component corrections even if totals match, ignore mid-term and preserve existing approvals',()=>{
  const {scores,reports,check}=fixture();
  reports.push({...reports[0],ResultType:'Mid-Term'});
  assert.equal(check().issues.length,0);
  reports[0].Subjects[0].ComponentScores=[{ComponentId:'Exam',Parts:[{PartId:'A',RawScore:0}]}];
  scores[0].ComponentScores=[{ComponentId:'Exam',Parts:[{PartId:'A',RawScore:1}]}];
  assert.deepEqual(check([{StudentRef:'P2',Status:'Approved'}]).ready,[]);
  assert.match(check().issues[0].Reason,/Recalculation/);
  scores.shift();
  assert.match(check().issues[0].Reason,/verify/);
  reports[0].Status='Withdrawn';
  assert.deepEqual(check().ready,['P2']);
});
