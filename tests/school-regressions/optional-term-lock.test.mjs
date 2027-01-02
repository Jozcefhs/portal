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
  const calculate=()=>calculateAcademicCumulativeDrafts({...scope,Policy,TermResults:reports,VerifiedPublishedResults:new Set(reports.filter(r=>check().ready.includes(r.StudentRef))),Memberships:members.filter(m=>check().ready.includes(m.StudentRef))});
  return {members,reports,scores,check,calculate};
}
test('published classroom with one corrected pupil: preview, calculate unchanged only, preserve original publication',()=>{
  const {scores,reports,check,calculate}=fixture();
  reports.forEach(r=>r.Status='Published');
  const original=structuredClone(reports);
  assert.deepEqual(check().ready,['P1','P2']);
  scores[0].Percentage=97;
  assert.deepEqual(check().ready,['P2']);
  assert.deepEqual(calculate().Results.map(r=>[r.StudentRef,r.OverallAverage]),[['P2',76.5]]);
  assert.deepEqual(reports,original);
  scores[0].Percentage=65;
  for(const status of ['Withdrawn','Approved','Calculated Draft']){
    reports[0].Status=status;
    assert.deepEqual(check().ready,['P2']);
  }
  reports[0].Status='Published';
  reports.push({...reports[0],Status:'Locked'});
  assert.deepEqual(check().ready,['P2']);
});
