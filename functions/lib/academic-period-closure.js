import {classroomAttendanceDays} from './academic-school-calendar.js';
import {academicCbtRetentionActivationWrites,assertAcademicTermRetentionEdit,closedPaperWrites} from './academic-cbt-paper-retention.js';
import {queryCollectionPages} from './firestore.js';

const fail=message=>Object.assign(new Error(message),{status:409,code:'PERIOD_REVIEW_REQUIRED'});
const lower=value=>String(value??'').trim().toLowerCase();
const room=row=>JSON.stringify([row.ClassId,row.ArmId]);
const person=row=>JSON.stringify([room(row),lower(row.StudentRef)]);
const sheet=row=>JSON.stringify([room(row),lower(row.SubjectId)]);
const termsFor=(record,state)=>state.terms.filter(t=>t.SessionId===record.SessionId);
const check=label=>({label,count:0,examples:[]});
function add(item,detail,count=1){
  item.count+=count;
  if(detail && item.examples.length<6 && !item.examples.includes(detail)) item.examples.push(detail);
}

export function periodChecklist(record,state,data){
  const roster=(data.studentMemberships||[]).filter(r=>!r.SupersededByMembershipId &&
    !['inactive','withdrawn','transferred','archived','cancelled','expelled','graduated','left school'].includes(lower(r.Status)));
  const names=new Map([...(state.classes||[]),...(state.arms||[]),...(state.subjects||[])].map(r=>[r.ArmId||r.SubjectId||r.ClassId,r.Name]));
  const label=r=>[names.get(r.ClassId),names.get(r.ArmId)].filter(Boolean).join(' / ');
  if(!record.TermId){
    const terms=check('Terms still open or planned'),annual=check('Annual results not locked'),promotions=check('Promotion decisions not committed');
    for(const t of termsFor(record,state)) if(!['Closed','Archived'].includes(t.Status)) add(terms,t.Name);
    const completed=new Set((data.cumulativeResults||[]).filter(r=>r.Status==='Locked').map(person));
    const decided=new Set((data.promotionDecisions||[]).filter(r=>r.Status==='Committed').map(person));
    for(const r of roster){
      if(!completed.has(person(r))) add(annual,label(r));
      if(!decided.has(person(r))) add(promotions,label(r));
    }
    return {terms,annual,promotions};
  }
  const submissions=check('Subject sheets awaiting submission'),approvals=check('Submitted sheets awaiting approval'),
    attendance=check('Incomplete daily registers (class days)'),results=check('Pupils without a published end-of-term result'),
    corrections=check('Pending corrections or reopened score sheets');
  const published=new Set((data.termResults||[]).filter(r=>lower(r.ResultType)!=='mid-term' &&
    ['Published','Locked'].includes(r.Status) && !r.CalculationPending && !r.SubjectChangeRecalculationRequired).map(person));
  const excluded=new Set(state.subjects.filter(s=>s.AssessmentCategory==='TimetableOnly').map(s=>lower(s.SubjectId)));
  const rooms=new Map(),required=new Map();
  for(const r of roster){
    if(!rooms.has(room(r))) rooms.set(room(r),[]);
    rooms.get(room(r)).push(r);
    if(r.PendingSubjectChange) add(corrections,label(r));
    if(!published.has(person(r))) add(results,label(r));
    for(const SubjectId of r.SubjectIds||[]){
      const item={...r,SubjectId};
      if(!excluded.has(lower(SubjectId))) required.set(sheet(item),item);
    }
  }
  for(const r of data.scoreSheets||[]){
    if(excluded.has(lower(r.SubjectId)) || ['Archived','Cancelled'].includes(r.Status)) continue;
    required.set(sheet(r),r);
  }
  for(const r of required.values()){
    const detail=[label(r),names.get(r.SubjectId)].filter(Boolean).join(' · ');
    if(r.Status==='Submitted') add(approvals,detail);
    else if(!['Approved','Locked'].includes(r.Status)) add(submissions,detail);
    if(r.ScoreEditingReactivated) add(corrections,detail);
  }
  for(const r of data.attendanceCorrections||[]) if(['pending','submitted','requested'].includes(lower(r.Status))) add(corrections,label(r));
  const marks=new Map();
  for(const r of data.studentAttendance||[]){
    if(!marks.has(room(r))) marks.set(room(r),[]);
    marks.get(room(r)).push(r);
  }
  for(const [key,pupils] of rooms){
    const {days,pupilCount}=classroomAttendanceDays(record,data.schoolCalendars?.[0],pupils,marks.get(key)||[],record.EndDate,pupils[0].ArmId);
    const missing=days.filter(day=>day.marked<pupilCount);
    if(missing.length) add(attendance,label(pupils[0])+' · '+missing.length+' days',missing.length);
  }
  return {submissions,approvals,attendance,results,corrections};
}

export async function readPeriodChecks(env,record,state,collections,readTime){
  const {BranchId,SchoolSection,SessionId,TermId}=record;
  const last=termsFor(record,state).sort((a,b)=>b.StartDate.localeCompare(a.StartDate))[0];
  const read=(key,extra=[],where={})=>queryCollectionPages(env,collections[key],{readTime,pageSize:900,maxRows:150000,
    filters:Object.entries({BranchId,SchoolSection,SessionId,...(TermId && !['cumulativeResults','promotionDecisions'].includes(key)?{TermId}:{}),...where}).map(([field,value])=>({field,op:'==',value})),
    ...(key==='schoolCalendars'?{}:{select:['ClassId','ArmId','Status','StudentRef',...extra]})});
  const studentMemberships=await read('studentMemberships',['SubjectIds','SupersededByMembershipId','PendingSubjectChange'],!TermId&&last?{TermId:last.TermId}:{});
  if(!TermId){
    const [cumulativeResults,promotionDecisions]=await Promise.all([read('cumulativeResults'),read('promotionDecisions')]);
    return periodChecklist(record,state,{studentMemberships,cumulativeResults,promotionDecisions});
  }
  const [scoreSheets,termResults,attendanceCorrections,schoolCalendars]=await Promise.all([
    read('scoreSheets',['SubjectId','ScoreEditingReactivated']),read('termResults',['ResultType','CalculationPending','SubjectChangeRecalculationRequired']),
    read('attendanceCorrections'),read('schoolCalendars')]);
  const studentAttendance=studentMemberships.length?await read('studentAttendance',['AttendanceDate'],{Mode:'Daily'}):[];
  const checks=periodChecklist(record,state,{studentMemberships,scoreSheets,termResults,attendanceCorrections,schoolCalendars,studentAttendance});
  if(last?.TermId===TermId && (/^(third term|3rd term|term 3)$/i.test(record.Name)||termsFor(record,state).length>=3)){
    const [cumulativeResults,promotionDecisions]=await Promise.all([read('cumulativeResults'),read('promotionDecisions')]);
    const {annual,promotions}=periodChecklist({SessionId},state,{studentMemberships,cumulativeResults,promotionDecisions});
    Object.assign(checks,{annual,promotions});
  }
  return checks;
}

export function nextPlannedTerm(record,state){
  if(!record.TermId) return null;
  const next=termsFor(record,state).filter(t=>t.StartDate>record.EndDate).sort((a,b)=>a.StartDate.localeCompare(b.StartDate))[0];
  return next?.Status==='Planned'?next:null;
}

export async function periodPlan(record,state,input,actor,now){
  const changes=[],queue=[],isTerm=!!record.TermId;
  const change=(before,Status)=>{
    const after={...before,Status,UpdatedBy:actor,UpdatedAt:now};
    if(isTerm) assertAcademicTermRetentionEdit(before,after);
    changes.push({before,after});
    return after;
  };
  if(!input.RevisionToken || record.__updateTime!==input.RevisionToken) throw fail('Calendar changed. Refresh and review again.');
  if(input.Operation==='cleanup'){
    if(input.ConfirmCleanup!==true) throw fail('Confirm permanent CBT question-paper removal.');
    const [update,job]=await closedPaperWrites(record,actor,now);
    return {changes:[{before:record,after:update.data}],queue:[job]};
  }
  if(isTerm && !state.sessions.some(s=>s.SessionId===record.SessionId && s.Status==='Active'))
    throw fail('Open the parent session first.');
  if(input.Operation==='reopen'){
    if(!lower(input.Reason)) throw fail('Enter a reopening reason.');
    if(record.Status!=='Closed') throw fail('Only a closed period can be reopened.');
    if((isTerm?termsFor(record,state):state.sessions).some(r=>r.Status==='Active')) throw fail('Close the other active period before reopening this one.');
    const reopened=change(record,'Active');
    if(isTerm && record.CbtPaperCleanupStatus==='Complete') reopened.CbtPaperCleanupStatus='';
  }else{
    if(!['Active','Planned'].includes(record.Status)||!['close','advance'].includes(input.Operation)) throw fail('Choose an open period to close.');
    if(!isTerm && termsFor(record,state).some(t=>!['Closed','Archived'].includes(t.Status))) throw fail('Close the remaining terms first.');
    const closed=change(record,'Closed');
    if(input.Operation==='advance'){
      const next=nextPlannedTerm(record,state);
      if(record.Status!=='Active'||!next||next.TermId!==input.NextTermId||!input.NextRevision||next.__updateTime!==input.NextRevision)
        throw fail('Next term changed. Review the calendar again.');
      if(input.ConfirmCleanup!==true) throw fail('Confirm the CBT paper cleanup warning.');
      const active=change(next,'Active');
      const jobs=await academicCbtRetentionActivationWrites(active,next,state.terms.map(t=>t.TermId===record.TermId?closed:t),actor,now);
      for(const job of jobs){
        if(job.collectionPath==='academicTerms' && job.documentId===record.TermId) Object.assign(closed,job.data);
        else queue.push(job);
      }
    }
  }
  return {changes,queue};
}
