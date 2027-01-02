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

import {applyCumulativeDecisions,cumulativeDecisionWrites} from '../../functions/lib/academic-management.js';
const admin={role:'Super Admin',username:'reviewer',allowedSections:['academics'],edition:'school'};
const scope={branchId:'garden',section:'primary'};
for(const Decision of ['retain','accept'])for(const count of [1,2]){
  test('preview changed published scores, '+Decision+' with a reason and refresh '+count+' decisions',async()=>{
    const {members,reports,scores,check}=fixture();
    reports.forEach(r=>r.Status='Published');
    scores[0].Percentage=97;scores[3].Percentage=75;
    const original=structuredClone({reports,scores});
    const store=new Map();
    const preview=(branch=scope)=>applyCumulativeDecisions(branch,members,reports,scores,check(),ids=>ids.map(id=>store.get(id)));
    const before=await preview();
    const ids=before.issues.slice(0,count).map(x=>x.DecisionId);
    const save=(input={},user=admin,view=before)=>cumulativeDecisionWrites(user,scope,'2027',view,{
      Decision,DecisionIds:ids,DecisionReason:'Checked original scripts',...input});
    assert.throws(()=>save({DecisionReason:'  '}),/reason/);
    assert.throws(()=>save({},{}),/permitted/);
    assert.throws(()=>save({DecisionIds:[ids[0],'unknown']}),/selection/);
    const writes=save();
    assert.equal(writes.length,count*2);
    assert.equal(writes[0].data.BatchId,writes.at(-2).data.BatchId);
    for(let i=0;i<writes.length;i+=2){
      const decision=writes[i],event=writes[i+1];
      assert.equal(decision.exists,false);assert.equal(event.exists,false);
      assert.equal(event.data.ActorUsername,'reviewer');
      assert.match(event.data.Details,/Checked original scripts/);
      assert.equal(event.data.RecordId,decision.documentId);
      store.set(decision.documentId,decision.data);
    }
    const after=await preview();
    assert.deepEqual(after.ready,Decision==='retain'?['P1','P2'].slice(0,count):[]);
    assert.equal(after.decisions.length,count);
    assert.throws(()=>save({},admin,after),/selection/);
    assert.equal((await preview({...scope,branchId:'other'})).decisions.length,0);
    assert.deepEqual({reports,scores},original);
    if(Decision==='retain'){
      const Policy=defaultAcademicPolicy();
      Policy.Cumulative.Terms=['First','Second','Third'].map((t,i)=>({Id:t,TermName:t,Required:true,Order:i+1,WeightPercentage:[30,30,40][i]}));
      const result=calculateAcademicCumulativeDrafts({...members[0],Policy,TermResults:reports,VerifiedPublishedResults:new Set(reports),Memberships:[members[0]]});
      assert.equal(result.Results[0].OverallAverage,76.5);
    }
    scores[0].Percentage=96;
    assert.ok(!(await preview()).ready.includes('P1'));
    reports[0].Subjects[0].Total=96;
    reports[0].Status='Withdrawn';
    assert.ok(!(await preview()).ready.includes('P1'));
    reports[0].Status='Published';
    assert.ok((await preview()).ready.includes('P1'));
  });
}

test('tick one row or select all, cancel or supply the reason and refresh without calculating',async()=>{
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('  async function previewCumulative(arm)'),source.indexOf("  panelEl.querySelectorAll('[data-academic-cumulative-status]"));
  const calls=[],buttons=[{},{},{}],checks=[],status={};
  const toolbar={isConnected:true,querySelectorAll:()=>buttons,querySelector:()=>status};
  const table={insertRow:()=>({cells:[{prepend:cb=>checks.push(cb)}],insertCell:()=>({append(){},prepend:cb=>checks.push(cb)})})};
  const box={insertAdjacentHTML(){},querySelector:k=>k==='tbody'?table:toolbar,querySelectorAll:()=>checks};
  const control={isConnected:true,addEventListener(name,cb){this[name]=cb;}};
  const form={...control,elements:{ArmId:{value:'A'}},querySelector:key=>key==='[data-cumulative-check]'?box:control};
  const arm={ClassId:'C',ArmId:'A'};
  let answer=null;
  const env={cumulativeCalculator:form,selectedBranchId:'main',academicManagementFilters:{sessionId:'2027',section:'primary',termId:'Third'},
    academicManagementData:{arms:[arm],permissions:{canPublishResults:true}},academicFind:()=>arm,academicLabel:(_,id)=>id,
    document:{createElement:()=>({...control,dataset:{},setAttribute(){}})},runButtonAction:(_,label,cb)=>cb(),
    window:{DynamaxDialogs:{prompt:async()=>answer}},
    academicManagementRequest:async(action,payload)=>{
      calls.push({action,payload});
      return {readiness:{issues:['a','b'].map(DecisionId=>({DecisionId,StudentRef:DecisionId})),ready:[],total:2}};
    }};
  Function(...Object.keys(env),body)(...Object.values(env));
  await control.click();
  const [all,retain,accept]=buttons;
  assert.ok(retain.disabled);
  checks[0].checked=true;checks[0].onchange();
  await retain.onclick();
  assert.equal(calls.length,1);
  answer='Original paper confirmed';
  await retain.onclick();
  assert.deepEqual(calls[1].payload.DecisionIds,['a']);
  assert.equal(calls[1].payload.Decision,'retain');
  all.onclick();await accept.onclick();
  assert.deepEqual(calls[3].payload.DecisionIds,['a','b']);
  assert.equal(calls[3].payload.Decision,'accept');
  assert.equal(calls[3].payload.DecisionReason,answer);
  assert.equal(calls.at(-1).action,'previewCumulativeReadiness');
  assert.ok(calls.every(c=>['previewCumulativeReadiness','decideCumulativeDiscrepancies'].includes(c.action)));
});
