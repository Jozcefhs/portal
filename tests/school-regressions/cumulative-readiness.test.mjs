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
test('correct first and second term after publication, hold affected pupil until recalculation, republication without locking',()=>{
  const {scores,reports,check,calculate}=fixture();
  scores[0].Percentage=85;scores[1].Percentage=80;
  assert.deepEqual(check().issues.map(x=>[x.Term,x.Saved,x.Current]),[['First',65,85],['Second',70,80]]);
  assert.deepEqual(calculate().Results.map(x=>[x.StudentRef,x.OverallAverage]),[['P2',76.5]]);
  reports[0].Subjects[0].Total=85;reports[1].Subjects[0].Total=80;
  reports[0].Status='Published';
  assert.deepEqual(check().ready,['P1','P2']);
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

test('open readiness, cancel partial calculation, then confirm only the unaffected pupil', async()=>{
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('  async function previewCumulative(arm)'),source.indexOf("  panelEl.querySelectorAll('[data-academic-cumulative-status]"));
  const calls=[], buttons=[], cells=[];
  let accept=false;
  const box={insertAdjacentHTML(){},querySelector:()=>({insertRow:()=>({insertCell:()=>{
    const cell={append:b=>buttons.push(b)};cells.push(cell);return cell;
  }})})};
  const control={isConnected:true,addEventListener(name,cb){this[name]=cb;}};
  const form={...control,elements:{ArmId:{value:'A'}},querySelector:key=>key==='[data-cumulative-check]'?box:control};
  const arm={ClassId:'C',ArmId:'A'};
  const {scores,check}=fixture();
  scores[0].Percentage=85;
  const env={cumulativeCalculator:form,selectedBranchId:'main',academicManagementFilters:{sessionId:'2027',section:'primary',termId:'Third'},
    academicManagementData:{arms:[arm],permissions:{canReviewScores:true}},academicFind:()=>arm,academicLabel:(_,id)=>id,
    document:{createElement:()=>({...control}),getElementById:()=>({})},runButtonAction:(_,label,cb)=>cb(),
    window:{DynamaxDialogs:{confirm:async()=>accept}},renderAcademicManagement(){},
    academicManagementRequest:async(action,payload)=>{calls.push({action,payload});return {readiness:check()};}};
  Function(...Object.keys(env),body)(...Object.values(env));
  await control.click();
  assert.deepEqual(cells.slice(3,6).map(c=>c.textContent),[65,85,'Recalculation required']);
  assert.deepEqual(buttons.map(b=>b.textContent),['View correction history','Open term results']);
  await form.submit({preventDefault(){}});
  assert.ok(calls.every(c=>c.action==='previewCumulativeReadiness'));
  accept=true;
  await form.submit({preventDefault(){}});
  assert.equal(calls.at(-1).action,'calculateAcademicCumulativeResults');
  assert.deepEqual(calls.at(-1).payload.ReadyRefs,['P2']);
});
