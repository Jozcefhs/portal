import {batchCommitDocuments,firestoreBaseUrl,getFirestoreAccessToken,queryCollection,getDocument} from './firestore.js';
import {effectiveBranchProfile} from './branch-profile-settings.js';

const conflict = message => Object.assign(new Error(message),{status:409,code:'ACADEMIC_DELETE_REFERENCED'});
const same = (a,b) => !!a && !!b && String(a).trim().toLowerCase()===String(b).trim().toLowerCase();
async function transactionCall(env,action,body) {
  const response=await fetch(firestoreBaseUrl(env)+':'+action,{method:'POST',
    headers:{Authorization:'Bearer '+await getFirestoreAccessToken(env),'Content-Type':'application/json'},
    body:JSON.stringify(body)});
  if (!response.ok) throw conflict('Calendar checks could not be completed. Reload before retrying.');
  return response.json();
}
const live={
  begin:async env=>(await transactionCall(env,'beginTransaction',{options:{readWrite:{}}})).transaction,
  rollback:(env,transaction)=>transactionCall(env,'rollback',{transaction}),
  profile:async(env,branch)=>effectiveBranchProfile(env,await getDocument(env,'settings','schoolProfile')||{},branch),
  query:queryCollection,commit:batchCommitDocuments
};

// All statuses matter here, including withdrawn reports and former memberships.
// Only existence is needed. Never fetch an entire register to delete a period.
export async function commitUnusedPeriod(env,type,record,session,collections,writes,io=live) {
  const isTerm=type==='term', id=isTerm?'TermId':'SessionId';
  if (!record[id] || !session?.Name || !record.BranchId || !record.SchoolSection ||
      session.BranchId!==record.BranchId || session.SchoolSection!==record.SchoolSection)
    throw conflict('Calendar identity is incomplete. Check the session and term before deleting.');
  if (!['Planned','Closed','Archived'].includes(record.Status)) throw conflict('An active or unrecognised '+type+' cannot be deleted.');
  if (record.CbtPaperCleanupJobId || record.CbtPaperCleanupStatus==='Pending' || record.AttendanceRegisterClosure)
    throw conflict('This period has linked cleanup or attendance records.');
  const profile=await io.profile(env,record.BranchId);
  const currentSession=same(profile.CurrentAcademicSession,session.Name)||same(profile.CurrentAcademicSessionId,session.SessionId);
  if (isTerm ? same(profile.CurrentTermId,record.TermId) || (currentSession && same(profile.CurrentTerm,record.Name)) : currentSession)
    throw conflict('The current school '+type+' cannot be deleted.');
  const transaction=await io.begin(env);
  if (!transaction) throw conflict('Could not start the calendar checks.');
  try {
    const check=async (collection,fields,label)=>{
      const rows=await io.query(env,collection,{transaction,limit:1,select:['__name__'],
        filters:Object.entries(fields).map(([field,value])=>({field,op:'==',value}))});
      if (rows.length) throw conflict('This '+type+' is linked to '+label+'. '+
        (collection===collections.terms?'Delete unused terms individually first.':'Only unused periods can be deleted.'));
    };
    const link={[id]:record[id]};
    if (!isTerm) await check(collections.terms,link,'one or more terms');
    const targets=Object.entries(collections).filter(([key])=>!['sessions','terms','audit'].includes(key)).map(([,name])=>name);
    targets.push('academicWeeklyDiaries','academicDiarySchemes','academicDiaryHistory','academicSubmissionSettings','academicHomework',
      'academicPendingSubmissions','academicSubmissionReceipts','academicCbtPaperCleanupJobs','portalCbtTests');
    const tasks=targets.map(name=>()=>check(name,link,name.replace(/^academic/,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()));
    const period={AcademicSession:session.Name,...(isTerm?{Term:record.Name}:{})};
    for(const name of ['invoices','ledger']) tasks.push(()=>check(name,{BranchId:record.BranchId,...period},name));
    tasks.push(()=>check('academicPolicyAssignments',{'Period.Session':session.Name,...(isTerm?{'Period.Term':record.Name}:{}),
      'Scope.BranchId':record.BranchId,'Scope.Id':record.SchoolSection},'an assessment policy'));
    for(let i=0;i<tasks.length;i+=4){
      const group=await Promise.allSettled(tasks.slice(i,i+4).map(task=>task()));
      const failed=group.find(item=>item.status==='rejected');
      if(failed) throw failed.reason;
    }
    await io.commit(env,writes,{transaction});
  } catch(error) {
    await io.rollback(env,transaction).catch(()=>{});
    throw error;
  }
}
