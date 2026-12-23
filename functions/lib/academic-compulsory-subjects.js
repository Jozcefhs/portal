import {getFirestoreAccessToken,firestoreBaseUrl,buildStructuredQuery,firestoreDocumentToObject,batchCommitDocuments} from './firestore.js';
const clean=value=>String(value??'').trim();
const active=row=>!row.Status || row.Status==='Active';
const unique=items=>[...new Set((items||[]).map(clean).filter(Boolean))];
const sameScope=(row,target)=>['BranchId','SchoolSection','SessionId','TermId','ClassId'].every(key=>clean(row[key])===clean(target[key]));

// Compulsory curriculum additions are additive. Never replace electives, old
// subjects, score history or the learner's placement when updating class setup.
export function compulsoryMembershipUpdates(memberships,offerings,classes,removed=[],armOfferings=[]) {
  const required=offerings.filter(offering=>{
    const schoolClass=classes.find(row=>row.ClassId===offering.ClassId && row.BranchId===offering.BranchId && row.SchoolSection===offering.SchoolSection);
    if(!schoolClass||!active(schoolClass)||!active(offering))return false;
    if(schoolClass.SchoolStage==='senior-secondary')return false;
    return schoolClass.SchoolStage==='junior-secondary' || (schoolClass.SchoolSection==='primary'
      && (offering.SubjectRole||offering.RequirementType||(offering.Compulsory===true?'Core':'Optional'))==='Core');
  });
  return memberships.filter(active).flatMap(member=>{
    const added=unique(required.filter(offering=>sameScope(offering,member)&&(!offering.ArmId||offering.ArmId===member.ArmId)).map(row=>row.SubjectId));
    const protectedSubjects=new Set(armOfferings.filter(row=>active(row)&&row.ArmId===member.ArmId&&sameScope(row,member)).map(row=>row.SubjectId));
    const unassigned=new Set(removed.filter(row=>sameScope(row,member)&&!protectedSubjects.has(row.SubjectId)).map(row=>row.SubjectId));
    if(!added.length&&!unassigned.size)return [];
    const subjects=unique(member.SubjectIds),core=unique(member.CoreSubjectIds);
    const SubjectIds=unique([...subjects.filter(id=>!unassigned.has(id)),...added]);
    const CoreSubjectIds=unique([...core.filter(id=>!unassigned.has(id)),...added]);
    const data={SubjectIds,CoreSubjectIds,CurriculumStatus:SubjectIds.length?'Complete':'Subjects Not Configured'};
    const removedIds=new Set([...subjects,...core].filter(id=>unassigned.has(id)));
    for(const key of ['OptionalSubjectIds','TradeSubjectIds']){
      if((member[key]||[]).some(id=>unassigned.has(id))){
        data[key]=member[key].filter(id=>!unassigned.has(id));
        member[key].filter(id=>unassigned.has(id)).forEach(id=>removedIds.add(id));
      }
    }
    if(!removedIds.size&&SubjectIds.length===subjects.length&&CoreSubjectIds.length===core.length)return [];
    return [{member,data,added:added.filter(id=>!subjects.includes(id)),removed:[...removedIds]}];
  });
}

// Older pupil records may predate a compulsory subject. Derive the current
// junior roster for score entry, review and results without writing on read.
export function withJuniorCoreSubjects(state) {
  const junior=new Set(state.classes.filter(c=>active(c)&&c.SchoolStage==='junior-secondary').map(c=>c.ClassId));
  const available=new Set(state.subjects.filter(s=>active(s)&&s.AssessmentCategory!=='TimetableOnly').map(s=>s.SubjectId));
  const byClass=new Map();
  for(const row of state.offerings){
    if(!active(row)||!junior.has(row.ClassId)||!available.has(row.SubjectId))continue;
    if(!byClass.has(row.ClassId))byClass.set(row.ClassId,[]);
    byClass.get(row.ClassId).push(row);
  }
  return state.studentMemberships.map(member=>{
    if(!active(member)||member.SchoolSection!=='secondary'||!byClass.has(member.ClassId))return member;
    const ids=byClass.get(member.ClassId).filter(o=>sameScope(o,member)&&(!o.ArmId||o.ArmId===member.ArmId)).map(o=>o.SubjectId);
    if(!ids.length)return member;
    return {...member,SubjectIds:unique([...(member.SubjectIds||[]),...ids]),
      CoreSubjectIds:unique([...(member.CoreSubjectIds||[]),...ids])};
  });
}

function markLabels(score,sheet) {
  const names=new Map((sheet?.AssessmentComponents||[]).map(c=>[c.Id,c.Name||c.Id]));
  return (score.ComponentScores||[]).flatMap(component=>{
    const cells=component.Parts?.length?component.Parts:[component];
    return cells.flatMap(cell=>{
      const value=clean(cell.RawScore);
      if(!value&&(!cell.State||cell.State==='Missing'))return [];
      const label=names.get(component.ComponentId)||component.ComponentId||'Mark';
      return [[label,cell.PartId,value||cell.State].filter(Boolean).join(' ')];
    });
  });
}

function removalError(code,message,issues) {
  return Object.assign(new Error(message),{status:409,code,issues:issues.slice(0,500),issueCount:issues.length});
}

// Read affected subjects only, inside the membership transaction. A confirmation
// never overrides recorded marks, even if the teacher saved during the prompt.
async function checkRemovalHistory({removed,armOfferings,members,state,query,confirmRemoval}) {
  const issues=[],summary=[];
  const groupKey=r=>JSON.stringify([r.BranchId,r.SchoolSection,r.SessionId,r.TermId,r.ClassId]);
  const groups=Map.groupBy(removed,groupKey);
  for(const rows of groups.values()){
    const target=rows[0];
    const className=state.classes.find(c=>c.ClassId===target.ClassId)?.Name||target.ClassId;
    const label=(row,armId)=>{
      const arm=state.arms?.find(a=>a.ArmId===armId)?.Name||armId;
      return [className,arm,state.subjects.find(s=>s.SubjectId===row.SubjectId)?.Name||row.SubjectId].filter(Boolean).join(' / ');
    };
    const losesOffering=(o,armId)=>(!o.ArmId||o.ArmId===armId)
      &&!armOfferings.some(a=>active(a)&&sameScope(a,o)&&a.SubjectId===o.SubjectId&&a.ArmId===armId&&a.OfferingId!==o.OfferingId);
    const roster=members.filter(m=>active(m)&&sameScope(m,target));
    for(const o of rows){
      const count=roster.filter(m=>losesOffering(o,m.ArmId)).length;
      summary.push(label(o,o.ArmId)+' · '+count+' active pupil'+(count===1?'':'s'));
    }
    const ids=unique(rows.map(o=>o.SubjectId));
    for(let i=0;i<ids.length;i+=10){
      const subjects=ids.slice(i,i+10);
      const filters=['BranchId','SessionId','TermId','ClassId'].map(field=>({field,op:'==',value:target[field]}));
      filters.push({field:'SubjectId',op:'in',value:subjects});
      const keys=['BranchId','SchoolSection','SessionId','TermId','ClassId','ArmId','SubjectId','SheetId'];
      const affected=r=>sameScope({...r,SchoolSection:r.SchoolSection||target.SchoolSection},target)
        &&subjects.includes(r.SubjectId)&&rows.some(o=>o.SubjectId===r.SubjectId&&losesOffering(o,r.ArmId));
      const sheets=(await query('academicScoreSheets',filters,[...keys,'Status','AssessmentComponents','ComponentReviews'])).filter(affected);
      const scores=(await query('academicStudentScores',filters,[...keys,'StudentRef','ComponentScores','CompletionStatus','LockedScoreCellIds'])).filter(affected);
      const saved=new Map(sheets.map(s=>[s.SheetId,s]));
      for(const sheet of sheets){
        const reviews=Object.values(sheet.ComponentReviews||{}).filter(r=>r.Status&&r.Status!=='Draft');
        if((sheet.Status&&sheet.Status!=='Draft')||reviews.length){
          issues.push(label(sheet,sheet.ArmId)+' · '+[sheet.Status,...reviews.map(r=>[r.Name,r.Status].join(' '))].filter(Boolean).join(', '));
        }
      }
      for(const score of scores){
        const marks=markLabels(score,saved.get(score.SheetId));
        if(!marks.length&&score.CompletionStatus!=='Complete'&&!score.LockedScoreCellIds?.length)continue;
        const member=roster.find(m=>m.StudentRef===score.StudentRef);
        issues.push([label(score,score.ArmId),member?.StudentName||member?.DisplayName,score.StudentRef,
          marks.join(', ')||'Saved score record'].filter(Boolean).join(' · '));
      }
    }
  }
  if(issues.length)throw removalError('ACADEMIC_OFFERING_SCORES_PROTECTED',
    'These subjects have recorded marks or submitted reviews. No changes were saved. Keep the listed subjects checked and save again.',issues);
  if(!confirmRemoval)throw removalError('ACADEMIC_CONFIRM_SUBJECT_REMOVAL',
    'Review the subjects and affected pupils. Removing these subjects changes the class register for this term. No recorded marks were found.',summary);
}

export async function commitAcademicOfferingSetup(env,writes,offerings,state,user,dependencies={},removed=[],options={}) {
  if(!removed.length&&!compulsoryMembershipUpdates(offerings.map(row=>({...row,SubjectIds:[],CoreSubjectIds:[]})),offerings,state.classes).length)
    return (dependencies.commit||batchCommitDocuments)(env,writes);
  const token=await (dependencies.token||getFirestoreAccessToken)(env),base=(dependencies.base||firestoreBaseUrl)(env);
  const request=dependencies.fetch||fetch,commit=dependencies.commit||batchCommitDocuments;
  const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
  const fail=()=>Object.assign(new Error('The class subjects or pupil allocations changed during saving. Reload and apply the subjects again; this attempt changed no records.'),{status:409,code:'ACADEMIC_CURRICULUM_CHANGED'});
  const targets=[...offerings,...removed];
  const groups=[...new Map(targets.map(row=>[JSON.stringify([row.BranchId,row.SchoolSection,row.SessionId,row.TermId,row.ClassId]),row])).values()];
  let transaction='';
  try{
    const members=[];
    for(const group of groups){
      const {structuredQuery}=buildStructuredQuery('academicStudentMemberships',{filters:['BranchId','SessionId','TermId','ClassId'].map(field=>({field,op:'==',value:group[field]})),limit:5001});
      const response=await request(`${base}:runQuery`,{method:'POST',headers,body:JSON.stringify({structuredQuery,...(transaction?{transaction}:{newTransaction:{readWrite:{}}})})});
      const data=await response.json();if(!transaction)transaction=clean(data.find?.(row=>row.transaction)?.transaction);
      if(!response.ok||!transaction||!Array.isArray(data)||data.some(row=>row.error))throw fail();
      const rows=data.filter(row=>row.document).map(row=>firestoreDocumentToObject(row.document));
      if(rows.length>5000)throw fail();members.push(...rows.filter(row=>sameScope(row,group)));
    }
    const armOfferings=state.offerings.filter(row=>row.ArmId&&removed.some(r=>sameScope(row,r)&&row.SubjectId===r.SubjectId));
    const affectedClasses=new Set(targets.map(row=>row.ClassId)),affectedSubjects=new Set(targets.map(row=>row.SubjectId)),offeringIds=new Set([...targets,...armOfferings].map(row=>row.OfferingId));
    const guards=[...state.classes.filter(row=>affectedClasses.has(row.ClassId)),...state.subjects.filter(row=>affectedSubjects.has(row.SubjectId)),...state.offerings.filter(row=>offeringIds.has(row.OfferingId))];
    const paths=guards.map(row=>row.__name);if(paths.some(path=>!path)||guards.some(row=>!row.__updateTime))throw fail();
    const response=await request(`${base}:batchGet`,{method:'POST',headers,body:JSON.stringify({documents:paths,transaction})});
    const documents=await response.json();
    if(!response.ok||!Array.isArray(documents)||documents.some(row=>row.error)||guards.some(row=>!documents.some(item=>item.found?.name===row.__name&&item.found.updateTime===row.__updateTime)))throw fail();
    if(removed.length){
      const query=async(collection,filters,select)=>{
        const {structuredQuery}=buildStructuredQuery(collection,{filters,select,limit:5001});
        const result=await request(`${base}:runQuery`,{method:'POST',headers,body:JSON.stringify({structuredQuery,transaction})});
        const data=await result.json();
        if(!result.ok||!Array.isArray(data)||data.some(row=>row.error))throw fail();
        const rows=data.filter(row=>row.document).map(row=>firestoreDocumentToObject(row.document));
        if(rows.length>5000)throw fail();
        return rows;
      };
      await checkRemovalHistory({removed,armOfferings,members,state,query,confirmRemoval:options.confirmRemoval===true});
    }
    const changes=options.historyOnly?[]:compulsoryMembershipUpdates(members,offerings,state.classes,removed,armOfferings),timestamp=new Date().toISOString();
    const actor=clean(user.displayName||user.DisplayName||user.username||user.Username)||'Academic Management';
    const finalWrites=[...writes,...changes.map(({member,data})=>({collectionPath:'academicStudentMemberships',documentId:member.__id,
      data:{...data,UpdatedAt:timestamp,UpdatedBy:actor},updateMask:[...Object.keys(data),'UpdatedAt','UpdatedBy'],updateTime:member.__updateTime}))];
    if(changes.length){
      const id=`CURRICULUM-${crypto.randomUUID()}`,scope=groups[0];
      finalWrites.push({collectionPath:'academicManagementAudit',documentId:id,exists:false,data:{AuditId:id,Timestamp:timestamp,
        Action:'APPLY COMPULSORY SUBJECTS',RecordType:'offering',RecordId:id,BranchId:scope.BranchId,SchoolSection:scope.SchoolSection,SessionId:scope.SessionId,TermId:scope.TermId,
        Actor:actor,ActorUsername:clean(user.username||user.Username),ActorRole:clean(user.role||user.Role),
        Details:`Updated subject assignments for ${changes.length} existing pupil memberships. Placements and saved scores preserved.`,
        Changes:changes.map(({member,added,removed})=>({MembershipId:member.MembershipId,StudentRef:member.StudentRef,ClassId:member.ClassId,ArmId:member.ArmId,AddedSubjectIds:added,RemovedSubjectIds:removed}))}});
    }
    if(!finalWrites.length){await request(`${base}:rollback`,{method:'POST',headers,body:JSON.stringify({transaction})});return {writeResults:[],membershipsUpdated:0};}
    const result=await commit(env,finalWrites,{transaction,allowLargeAtomicBatch:true});return {...result,membershipsUpdated:changes.length};
  }catch(error){
    if(transaction)await request(`${base}:rollback`,{method:'POST',headers,body:JSON.stringify({transaction})}).catch(()=>{});
    throw error;
  }
}
