import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from '../helpers/module-policy-vm.mjs';
import {defaultAcademicPolicy,academicPolicyIssues} from '../../functions/lib/academic-policy.js';
import {academicResultMembership,calculateAcademicTermResultDrafts} from '../../functions/lib/academic-term-results.js';
import {academicScoreMembershipGuards} from '../../functions/lib/academic-management.js';
import {registerLastDay} from '../../functions/lib/academic-school-calendar.js';
import {activeAcademicStudentRoster} from '../../functions/lib/academic-student-status-roster.js';
import {planAcademicResultBatch} from '../../functions/lib/academic-result-batch.js';
import {academicResultWithWeightedComponents} from '../../functions/lib/academic-result-marks.js';
import '../../js/academic-result-template.js';

const source=await readFile(new URL('../../functions/lib/academic-management.js',import.meta.url),'utf8');

// Use the actual calculation and publication endpoints. Only storage, notifications and identity are local.
test('Main secondary reviewer calculates Grade 7 Brilliance with a published mid-term, then prints the draft and published full term without reloading',async()=>{
  const scope={BranchId:'main',SchoolSection:'secondary',SessionId:'s',TermId:'t',ClassId:'c',ArmId:'a'};
  const student={...scope,StudentRef:'TEST/1'};
  const mid={...student,ResultType:'Mid-Term',ResultId:'midterm-result',Status:'Published',PublicationStatus:'Published',
    Subjects:[{SubjectId:'math',Total:80}],__updateTime:'published-v1'};
  const original=structuredClone(mid);
  const policy=defaultAcademicPolicy();
  policy.Position.Mode='none';
  policy.Promotion.Mode='manual-review';
  policy.ResultAccess.VisibilityMode='current-term';
  policy.ResultAccess.FinancialClearance.Mode='none';
  policy.Assessment.Components=['CA1','CA2','CA3','Exam'].map((Name,i)=>({
    Id:Name.toLowerCase(),Name,MaximumScore:i===3?70:10,WeightPercentage:i===3?70:10,Required:true
  }));
  policy.Assessment.GradeBands=[{Grade:'A',MinimumPercentage:0,MaximumPercentage:100}];
  policy.MidTerm={Enabled:true,ComponentIds:['ca1']};
  const components=policy.Assessment.Components.map(({Id,Name,MaximumScore,WeightPercentage},i)=>({
    ComponentId:Id,ComponentName:Name,MaximumScore,WeightPercentage,State:'Numeric',RawScore:[8,9,10,65][i]
  }));
  components[3].Parts=[{PartId:'a',State:'Numeric',MaximumScore:25,RawScore:20},{PartId:'b',State:'Numeric',MaximumScore:45,RawScore:45}];
  const state={sessions:[{SessionId:'s',Name:'2026/2027'}],terms:[{SessionId:'s',TermId:'t',Name:'First Term'}],
    classes:[{ClassId:'c',Name:'Grade 7'}],arms:[{ClassId:'c',ArmId:'a',Name:'Brilliance'}],
    subjects:[{SubjectId:'math',Name:'Mathematics'}],studentAttendance:[],schoolCalendars:[],termResults:[mid],
    studentMemberships:[{...student,MembershipId:'membership',Status:'Active',SubjectIds:['math'],__updateTime:'m-v1'}],
    scoreSheets:[{...scope,SheetId:'sheet',SubjectId:'math',Status:'Approved',AssessmentRevisionId:'r',__updateTime:'sheet-v1'}],
    studentScores:[{...student,SheetId:'sheet',SubjectId:'math',AssessmentRevisionId:'r',CompletionStatus:'Complete',
      WeightedTotal:92,Percentage:92,Grade:'A',ComponentScores:[components[0],components[2],components[1],components[3]]}]};
  const context={state,scope:{branchId:'main',section:'secondary'},session:state.sessions[0],term:state.terms[0],
    schoolClass:state.classes[0],arm:state.arms[0],policy,policyRevisionIds:['r'],policyFingerprint:'fingerprint'};
  const writes=[];
  const commit=async(_env,batch)=>{
    writes.push(...batch);
    return {writeResults:batch.map((_,i)=>({updateTime:'commit-'+writes.length+'-'+i}))};
  };
  const sandbox=vm.createContext({academicResultMembership,calculateAcademicTermResultDrafts,academicPolicyIssues,
    academicResultWithWeightedComponents,academicScoreMembershipGuards,registerLastDay,activeAcademicStudentRoster,planAcademicResultBatch,
    clean:v=>String(v??'').trim(),lower:v=>String(v??'').trim().toLowerCase(),studentReference:row=>row.AdmissionNo,
    failure:m=>new Error(m),statusActive:r=>r.Status==='Active',requireWritableSubscription:()=>{},
    requireCapability:(user,cap)=>assert.ok(user[cap]),assertReference:row=>{assert.ok(row);return row;},
    academicTermResultContext:async()=>context,academicOperationalContext:async()=>context,
    findById:(rows,id)=>rows.find(row=>[row.ResultId,row.ArmId].includes(id)),getDocument:async()=>null,
    queryCollectionPages:async()=>state.studentMemberships,scopedAcademicRows:rows=>rows,uniqueIds:ids=>[...new Set(ids)],
    loadAcademicCalculationScores:async()=>state.studentScores,academicId:prefix=>prefix,academicResultReference:async id=>id,
    subjectSelection:r=>({SubjectIds:r.SubjectIds}),withoutMetadata:r=>structuredClone(r),
    nowIso:()=> '2026-12-23T12:00:00Z',actorName:()=> 'Reviewer',actorUsername:()=> 'reviewer',
    publicRecord:r=>({...r,RevisionToken:r.__updateTime}),writePrecondition:(r,token)=>{
      if(r)assert.equal(token,r.__updateTime);
      return r?{updateTime:token}:{exists:false};
    },
    ACADEMIC_MANAGEMENT_COLLECTIONS:{termResults:'academicResults',resultEvents:'events',studentMemberships:'memberships'},
    academicResultEventWrite:(_u,r,event)=>({collectionPath:'events',data:{ResultId:r.ResultId,EventType:event}}),
    auditWrite:()=>({collectionPath:'audit',data:{}}),academicResultBatchRecipients:async()=>[],
    notifyAcademicResultLifecycle:async()=>({warnings:0}),commitAcademicBatch:commit,commitAcademicResultBatch:commit});
  for(const name of ['academicOperationalStudentRoster','academicTermResultId','resultRevisionToken','calculateAcademicResultsForType','batchChangeAcademicResultStatus']){
    vm.runInContext(source.match(new RegExp(`(?:export )?(?:async )?function ${name}\\([\\s\\S]*?\\n}`))[0].replace('export ',''),sandbox);
  }
  const reviewer={canCalculateResults:true,canReviewResults:true,canPublishResults:true};
  const input={...scope,ResultType:'End of Term',ResultResponseMode:'delta',AllowPartialResults:true};
  const calculation=await sandbox.calculateAcademicResultsForType({},reviewer,input,'End of Term');
  assert.equal(calculation.resultCalculationUpdate.results.length,1);
  const [draft]=calculation.resultCalculationUpdate.results;
  assert.equal(draft.ResultId,'term-result');
  assert.equal(draft.Status,'Calculated Draft');
  const stored=writes.find(w=>w.collectionPath==='academicResults').data;
  state.termResults.push({...stored,__updateTime:draft.RevisionToken});
  const published=await sandbox.batchChangeAcademicResultStatus({},reviewer,{...input,Status:'ReviewApprovePublish',
    Items:[{ResultId:draft.ResultId,RevisionToken:draft.RevisionToken}]});
  assert.equal(published.batchResults[0].Outcome,'Updated',published.batchResults[0].message);
  assert.equal(published.resultCalculationUpdate.results[0].Status,'Published');
  assert.deepEqual(mid,original);
  assert.ok(writes.every(w=>w.documentId!==mid.ResultId && w.data.ResultId!==mid.ResultId));
  for(const w of writes.filter(w=>w.collectionPath==='academicResults'))assert.equal(w.data.Subjects[0].WeightedComponents,undefined);
  for(const report of [draft,published.batchResults[0].result,published.resultCalculationUpdate.results[0]]){
    const html=globalThis.DynamaxAcademicResultTemplate.weightedMarkup(report);
    assert.match(html,/<th>Subject<\/th><th>CA1 \(10\)<\/th><th>CA2 \(10\)<\/th><th>CA3 \(10\)<\/th><th>Exam \(70\)<\/th><th>Total<\/th><th>Highest<\/th><th>Lowest<\/th><th>Class average<\/th><th>Grade<\/th>/);
    assert.match(html,/<td>8\.0<\/td><td>9\.0<\/td><td>10\.0<\/td><td>65\.0<\/td><td>92\.0<\/td><td>92\.0<\/td><td>92\.0<\/td>/);
  }
});
