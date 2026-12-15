import { getDocument, queryCollectionPages, queryCollection } from './firestore.js';
import { beginStaffAccountChange, commitStaffAccountChanges, staffAccountCondition, staffAccountDocumentId } from './staff-account-integrity.js';
import { staffCredentialWriteGuard } from './staff-credential-state.js';
import { assignedStaffBranches } from './staff-branch-access.js';
import { employmentDocumentId, staffEmploymentAliases } from './staff-employment.js';
import { getStaffAttendanceDocument, safeStaffAttendanceDocumentId } from './staff-attendance-storage.js';
import { normalizeSchoolStructure } from './school-scope.js';
import { requiredDeploymentIdentity } from './deployment-identity.js';
import { staffRecordMatchesEdition } from './records-desk.js';
import { eligibleOfficers } from './approval-settings.js';
import { resolveOrganizationConfig } from './organization-config.js';
import { requisitionPendingTransition } from './requisition-workflow.js';

const postings = 'hrStaffPostings', locks = 'hrPostingReservations';
const clean = value => String(value ?? '').trim();
const lower = value => clean(value).toLowerCase();
const name = row => lower(row.Username || row.username || row.__id);
const role = row => clean(row.assignedRole || row.AssignedRole || row.role || row.Role);
const active = row => !!row && !['false','no','0','inactive','disabled'].includes(lower(row.Active ?? row.active));
const leads = ['Super Admin','HR Director','HR Manager'];
const fail = (message,status=409) => {throw Object.assign(new Error(message),{status});};
const canUse = (person,id) => assignedStaffBranches(person)?.includes(lower(id)) ?? true;
const sameBranch = (r,id) => lower(r.BranchId || r.branchId || 'main')===lower(id);
const label = row => clean(row.DisplayName || row.displayName || name(row));
const personal = row => ({id:name(row),name:label(row)});
const match = (row,identity) => (!row.WorkspaceId || row.WorkspaceId===identity.workspaceId)
  && (!(row.OrganisationEdition || row.OrganizationEdition || row.Edition) || staffRecordMatchesEdition(row,identity));
const validDate = day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
const dayBefore = day => new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
const plain = row => Object.fromEntries(Object.entries(row).filter(([k])=>!k.startsWith('__')));
const write = (collectionPath,documentId,data,previous) => ({collectionPath,documentId,data,restoreJsonTypes:true,
  ...staffAccountCondition(previous),...(previous?{updateMask:Object.keys(data)}:{})});
const production = {
  now:()=>new Date().toISOString(), get:getDocument, query:queryCollectionPages, begin:beginStaffAccountChange,
  commit:commitStaffAccountChanges, credential:staffCredentialWriteGuard,
  attendance:(env,branch,username)=>getStaffAttendanceDocument(env,'state',branch,safeStaffAttendanceDocumentId(username)),
  officers:async(env,branch)=>eligibleOfficers(env,resolveOrganizationConfig({env,organizationProfile:await getDocument(env,'settings','organisationProfile')}),branch),
  due:(env,now)=>queryCollection(env,postings,{filters:[{field:'NextCheck',op:'<=',value:now}],orderBy:[{field:'NextCheck'}],limit:3})
};

// The first real instant of a local date can differ from midnight during a clock change.
function calendar(zone){
  const f=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const day=ms=>{
    const p=Object.fromEntries(f.formatToParts(new Date(ms)).map(part=>[part.type,part.value]));
    return [p.year,p.month,p.day].join('-');
  };
  return {day,start(date){
    let a=Date.parse(date)-86400000,b=a+3*86400000;
    while(b-a>1){const mid=Math.floor((a+b)/2);if(day(mid)<date)a=mid;else b=mid;}
    if(day(b)!==date)fail('Choose a valid local date for this branch.',400);
    return new Date(b).toISOString();
  }};
}

export function canManagePostings(user){
  const ids=assignedStaffBranches(user);
  return leads.includes(role(user)) && (ids===null || ids.length>1) && !user.subscriptionReadOnly && user.subscriptionActive!==false;
}

async function directory(env,io,identity){
  const [state,root]=await Promise.all([io.begin(env),io.get(env,'settings','schoolStructure')]);
  if(!root?.__updateTime)fail('Save the branch directory before transferring staff.');
  const branches=normalizeSchoolStructure(root).Branches.filter(b=>!(root.InactiveBranchIds||[]).includes(b.Id));
  const people=state.rows.filter(p=>active(p)&&staffRecordMatchesEdition(p,identity)&&match(p,identity));
  const lookup=username=>{
    const found=people.filter(p=>name(p)===lower(username));
    if(found.length!==1)fail('Select an active, unique staff account.');
    return found[0];
  };
  return {state,root,branches,people,lookup};
}
function safeStaff(env,row){
  return assignedStaffBranches(row)?.length===1 && !row.RegionalManager &&
    !['Super Admin','External Auditor','Vendor User','Sales Personnel'].includes(role(row)) &&
    name(row)!==lower(env.ADMIN_WEB_USERNAME || 'admin');
}

function entries(dir,identity,user,env){
  return {
    branches:dir.branches.filter(b=>canUse(user,b.Id)).map(b=>({id:b.Id,name:b.Name,
      zone:b.RegionalLocale?.timeZone||'Africa/Lagos',currency:b.RegionalLocale?.currency||''})),
    staff:dir.people.filter(p=>safeStaff(env,p)&&name(p)!==name(user)&&canUse(user,assignedStaffBranches(p)[0]))
      .map(p=>({...personal(p),branch:assignedStaffBranches(p)[0],position:clean(p.Position)})),
    canApprove:role(user)==='Super Admin', actor:name(user)
  };
}

function loadContext(env,dir,user,input){
  const username=lower(input.Username), staff=dir.lookup(username);
  const from=assignedStaffBranches(staff)?.[0], to=lower(input.ToBranchId);
  const source=dir.branches.find(b=>lower(b.Id)===from), destination=dir.branches.find(b=>lower(b.Id)===to);
  if(!safeStaff(env,staff)||!source||!destination||to===from||name(user)===username||
     !canUse(user,from)||!canUse(user,to))fail('Choose a different active destination and a single-branch employee within your authority.',403);
  const both=p=>canUse(p,from)&&canUse(p,to);
  const others=dir.people.filter(p=>name(p)!==username && !['External Auditor','Vendor User','Sales Personnel'].includes(role(p)));
  const approvers=others.filter(p=>role(p)==='Super Admin'&&both(p)).map(personal);
  // The deployment owner can be authenticated without a staffUsers document.
  if(role(user)==='Super Admin' && !approvers.some(o=>o.id===name(user)) && name(user)===lower(env.ADMIN_WEB_USERNAME||'admin'))
    approvers.push(personal(user));
  return {staff,username,from,to,source,destination,approvers,
    managers:others.filter(p=>canUse(p,to)).map(personal), substitutes:others.filter(p=>canUse(p,from)).map(personal)};
}

const kinds={accountingExpenses:'staff',accountingSupplierBills:'bill',accountingImprests:'imprest',vendorSettlementRequests:'vendor'};

async function obligations(env,io,context,identity){
  const {username,staff,from}=context;
  const aliases=[...new Set([...staffEmploymentAliases(staff),staff.Username,staff.LoginUsername].filter(Boolean))];
  const by=(c,field,values=aliases)=>io.query(env,c,{filters:[{field,op:'in',value:values}],pageSize:250,maxRows:10000,
    ...(kinds[c]?{select:['BranchId','WorkspaceId','OrganisationEdition','OrganizationEdition','Edition','Status','ApprovalFlow',
      'ApprovalDecisions','RequestedByUsername','CreatedByUsername','SubmittedByUsername','RevisionNumber']}:{} )});
  const [employees,profiles,charges,leaves,reports,settings,shift,finance]=await Promise.all([
    by('hrEmployees','Username'),by('payrollProfiles','Username'),by('academicSalaryDeductions','Username'),
    by('hrLeaveRequests','Username'),by('hrEmployees','ManagerUsername'),
    io.get(env,'settings','requisition-approvals-'+identity.edition+'-branch-'+encodeURIComponent(from)),
    io.attendance(env,from,username),
    Promise.all(Object.keys(kinds).map(async c=>[c,await by(c,'Status',['Submitted','Accounts Confirmed','Admin Reviewed','Management Authorized'])]))
  ]);
  const employee=employees[0],profile=profiles[0];
  if(employees.length>1||profiles.length>1||[employee,profile].some(r=>r&&(!sameBranch(r,from)||!match(r,identity)||!r.__updateTime)) ||
    (profile&&(!profile.EmployeeId || employee?.EmployeeId && employee.EmployeeId!==profile.EmployeeId)))
    fail('HR or payroll is linked to another branch or employee. Reconcile the employee records before transferring.');
  if(employee && /^(exited|terminated|inactive|suspended)$/i.test(employee.Status))fail('Only active employees can be transferred.');
  const pending=charges.filter(r=>r.Status==='Pending');
  if(pending.some(r=>!sameBranch(r,from)||!match(r,identity)||!profile||r.EmployeeId!==profile.EmployeeId))fail('Reconcile the employee’s pending payroll deductions first.');
  const duties=[];
  for(const [collection,rows] of finance)for(const row of rows){
    const flow=row.ApprovalFlow;
    if(!sameBranch(row,from)||!match(row,identity)||flow?.Version!==2||!flow.Levels?.some(l=>l.officers.includes(username)))continue;
    const transition=requisitionPendingTransition(row);
    if(!transition?.custom)continue;
    const remaining=flow.Levels.filter(l=>l.number>transition.level || (l.number===transition.level && transition.officers.includes(username)));
    if(remaining.some(l=>l.officers.includes(username)))duties.push({collection,row,remaining});
  }
  return {employee,profile,pending,leaves:leaves.filter(r=>match(r,identity)),duties,settings,shift,
    reports:reports.filter(r=>sameBranch(r,from)&&match(r,identity)&&!/^(exited|terminated)$/i.test(r.Status))};
}

// Closed payroll remains in the original branch. A monthly profile must never pay twice.
async function payrollStart(env,io,profile,from,date,identity){
  const month=date.slice(0,7);
  if(!profile)return '';
  const items=await io.query(env,'payrollItems',{filters:[{field:'EmployeeId',op:'==',value:profile.EmployeeId}],
    select:['EmployeeId','Month','BranchId','RunId','Username','OrganisationEdition','WorkspaceId']});
  const relevant=items.filter(i=>match(i,identity)&&i.Month>=month);
  if(relevant.length>1||relevant.some(i=>!sameBranch(i,from)||i.Month!==month||lower(i.Username)!==lower(profile.Username)))
    fail('Review payroll already generated in the destination or a later pay period.');
  if(!relevant.length)return month;
  const runs=await io.query(env,'payrollRuns',{filters:[{field:'RunId',op:'==',value:relevant[0].RunId}]});
  if(runs.length!==1||!sameBranch(runs[0],from)||!['approved','posted','part paid','paid','finalized'].includes(lower(runs[0].Status)))
    fail('Finish or correct the existing payroll run for '+month+' before transferring this employee.');
  return new Date(Date.parse(month+'-01')+32*86400000).toISOString().slice(0,7);
}

async function plan(env,io,dir,identity,user,input,scheduled=false){
  const ctx=loadContext(env,dir,user,input);
  const {staff,username,source,destination,from,to,managers,substitutes,approvers}=ctx;
  const date=clean(input.EffectiveDate),position=clean(input.Position),reason=clean(input.Reason);
  const manager=lower(input.ManagerUsername),handover=lower(input.Handover),approver=lower(input.Approver);
  const zone=destination.RegionalLocale?.timeZone||'Africa/Lagos', local=calendar(zone);
  if(!validDate(date)||(!scheduled&&date<local.day(io.now())))fail('Choose today or a future date at the destination.',400);
  if(!position||position.length>120||!reason||reason.length>600)fail('Enter a designation and the reason for posting.',400);
  if(!approvers.some(r=>r.id===approver))fail('Select a Super Admin with access to both branches.',403);
  if(manager&&!managers.some(r=>r.id===manager))fail('Choose a reporting officer at the destination.');
  if(handover&&!substitutes.some(r=>r.id===handover))fail('Choose a handover officer at the current branch.');
  const {employee,profile,pending,leaves,duties,settings,shift,reports}=await obligations(env,io,ctx,identity);
  const previous=clean(staff.PostingStart || employee?.HireDate || staff.HireDate);
  if(validDate(previous)&&(date<previous || (staff.PostingStart && date===previous)))fail('Choose a date after the last posting and on or after the employment start date.');
  if(Object.values(settings?.Routes||{}).some(routes=>routes.some(route=>route.levels.some(level=>level.officers.includes(username)))))
    fail('Replace this staff member in the current branch’s approval settings first. Pending documents can then be handed over here.');
  if(leaves.some(l=>sameBranch(l,from)&&lower(l.Status)==='pending'))fail('Resolve pending leave requests before transferring this employee.');
  if(shift?.State==='CLOCKED_IN' && date<=local.day(io.now()))fail('Close the open attendance shift at the current branch first.');
  if((reports.length||duties.length)&&!handover)fail('Choose a handover officer for '+reports.length+' direct reports and '+duties.length+' pending approvals.',400);
  if(reports.some(r=>name(r)===handover))fail('Select a handover officer who is not one of the direct reports.');
  const currency=clean(profile?.Currency||source.RegionalLocale?.currency||'NGN').toUpperCase();
  if(profile&&clean(destination.RegionalLocale?.currency||'NGN').toUpperCase()!==currency)
    fail('The destination uses a different currency. Accounts must reconcile the salary currency first. No salary will be converted automatically.');
  const payrollGuard=profile?await io.get(env,'settings','payrollPostingGuard'):null;
  const payrollMonth=await payrollStart(env,io,profile,from,date,identity);
  const changes=[];
  if(duties.length){
    const officer=(await io.officers(env,from)).find(p=>p.username===handover);
    for(const {collection,row,remaining} of duties){
      const flow=row.ApprovalFlow;
      if(!officer?.kinds.includes(flow.Kind||kinds[collection])||[row.RequestedByUsername,row.CreatedByUsername,row.SubmittedByUsername].some(p=>lower(p)===handover)||
         flow.Levels.some(l=>l.officers.includes(handover)) || (row.ApprovalDecisions||[]).some(v=>lower(v.Username)===handover))
        fail('Choose a different eligible handover officer. The requester and existing officers cannot take a second place on an approval route.');
      const Levels=flow.Levels.map(l=>remaining.includes(l)?{...l,officers:l.officers.map(o=>o===username?handover:o)}:l);
      changes.push(write(collection,row.__id,{ApprovalFlow:{...flow,Levels}},row));
    }
  }
  for(const r of reports)changes.push(write('hrEmployees',r.__id,{ManagerUsername:handover},r));
  // Carry approved leave into the new roster, retaining the original application and approval.
  const approved=leaves.filter(l=>lower(l.Status)==='approved'&&l.EndDate>=date&&(l.AttendanceBranchId?l.AttendanceBranchId===from:sameBranch(l,from)));
  const summary={
    Username:username,DisplayName:label(staff),EmployeeId:clean(employee?.EmployeeId||profile?.EmployeeId),
    FromBranchId:from,FromBranch:source.Name,ToBranchId:to,ToBranch:destination.Name,
    PreviousPostingId:clean(staff.LastPostingId),PreviousStart:validDate(previous)?previous:'',
    PreviousEnd:previous===date?date:dayBefore(date),
    PreviousPosition:clean(employee?.Position||staff.Position),Position:position,
    ManagerUsername:manager,Reason:reason,Approver:approver,Handover:handover,
    EffectiveDate:date,TimeZone:zone,EffectiveAt:local.start(date),
    PayrollMonth:payrollMonth,PendingDeductions:pending.length,
    HandoverReports:reports.map(r=>name(r)).sort(),
    HandoverDocuments:duties.map(({collection,row})=>collection+'/'+row.__id).sort(),
    ApprovedLeave:approved.length,HasSalaryGrade:!!profile?.PayGradeId,
    PreviousManager:clean(employee?.ManagerUsername),PreviousGrade:clean(profile?.PayGradeId)
  };
  const review=JSON.stringify([summary,role(staff),profile?.__id||'',employee?.__id||'',
    changes.map(w=>[w.collectionPath,w.documentId,w.updateTime]).sort(),pending.map(r=>r.__id).sort(),approved.map(r=>r.__id).sort()]);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(review));
  const reviewKey=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  return {staff,employee,profile,pending,summary,reviewKey,changes,approved,payrollGuard};
}

async function applyPlan(env,io,dir,plan,record,at){
  const {staff,employee,profile,pending,changes,approved}=plan;
  const {Username,ToBranchId,Position,ManagerUsername,EffectiveDate,FromBranchId,PostingId,ApprovedBy,OrganisationEdition}=record;
  const stamp={UpdatedAt:at,UpdatedBy:ApprovedBy,LastPostingId:PostingId};
  const credential=await io.credential(env,Username,staff.PasswordRecoveryEpoch||'');
  credential.data.Epoch=crypto.randomUUID();
  const job={BranchId:ToBranchId,Position,...stamp};
  const account=write('staffUsers',staff.__id,{...job,BranchAccess:'selected',BranchIds:[ToBranchId],
    PendingPostingId:'',PostingDueAt:'',PostingStart:EffectiveDate,PasswordRecoveryEpoch:credential.data.Epoch},staff);
  // Staff-account integrity checks need to see the unchanged role as well.
  account.data.Role=staff.Role||staff.role;
  if(!account.data.Role)fail('Set a valid staff role before transferring.');
  account.updateMask.push('Role');
  const hr=write('hrEmployees',employee?.__id||employmentDocumentId(Username),{
    ...job,Username,ManagerUsername,PostingStart:EffectiveDate,OrganisationEdition,
    ...(!employee?{EmployeeId:record.EmployeeId,DisplayName:record.DisplayName,Department:clean(staff.Department),Status:'Active',CreatedAt:at,CreatedBy:ApprovedBy}:{})
  },employee);
  const writes=[credential,account,hr,...changes.map(w=>({...w,data:{...w.data,LastPostingId:PostingId},updateMask:[...w.updateMask,'LastPostingId']}))];
  if(profile){
    writes.push(write('settings','payrollPostingGuard',{Revision:crypto.randomUUID()},plan.payrollGuard));
    // Keep the actual pay components, but a branch-specific pay grade must not be used in the new branch.
    writes.push(write('payrollProfiles',profile.__id,{...job,PostingPayrollFrom:record.PayrollMonth,PostingPayrollUntil:'',PendingPostingId:'',
      ...(profile.PayGradeId?{PayGradeId:'',PayGradeName:''}:{})},profile));
  }
  for(const r of pending)writes.push(write('academicSalaryDeductions',r.__id,
    {BranchId:ToBranchId,OriginalBranchId:r.OriginalBranchId||FromBranchId,LastPostingId:PostingId},r));
  for(const r of approved)writes.push(write('hrLeaveRequests',r.__id,
    {AttendanceBranchId:ToBranchId,AttendanceFrom:EffectiveDate,LastPostingId:PostingId},r));
  // Directory edits and concurrent approvals must invalidate the entire transfer.
  writes.push(write('settings','schoolStructure',{LastStaffPostingId:PostingId},dir.root));
  return writes;
}
const finished = ['Completed','Rejected','Cancelled'];
const pendingFields = {NextCheck:'9999-12-31T23:59:59.999Z',Issue:''};
function audit(record,action,actor,at){
  return write('hrAudit',crypto.randomUUID(),{
    Timestamp:at,Action:'STAFF POSTING '+action.toUpperCase(),Reference:record.PostingId,Username:record.Username,
    ActorUsername:actor,Actor:actor,BranchId:record.FromBranchId,ToBranchId:record.ToBranchId,
    Details:[record.Username,record.FromBranch+' → '+record.ToBranch,record.EffectiveDate,record.Reason,record.DecisionReason].filter(Boolean).join(' · '),
    OrganisationEdition:record.OrganisationEdition
  });
}
const scoped=(p,user,identity)=>p.WorkspaceId===identity.workspaceId && p.OrganisationEdition===identity.edition &&
  canUse(user,p.FromBranchId)&&canUse(user,p.ToBranchId);
const publicPosting=p=>{const {ReviewKey,NextCheck,...out}=plain(p);return out;};
const release=lock=>({collectionPath:locks,documentId:lock.__id,operation:'delete',...staffAccountCondition(lock)});

async function transition(env,io,identity,user,body,dir,automatic=false){
  const actor=name(user),at=io.now(),action=lower(body.action),id=clean(body.id);
  if(!/^[a-f0-9-]{36}$/.test(id))fail('Choose a saved posting.',400);
  const existing=await io.get(env,postings,id);
  if(!existing||!scoped(existing,user,identity))fail('Posting unavailable.',404);
  if(finished.includes(existing.Status))fail('This posting has already been decided.');
  const lock=await io.get(env,locks,staffAccountDocumentId(existing.Username));
  if(lock?.PostingId!==id)fail('Posting changed. Refresh and try again.');
  const isApprover=actor===existing.Approver && role(user)==='Super Admin' && actor!==existing.Username;
  const reason=clean(body.DecisionReason).slice(0,600);
  const updates={...pendingFields,UpdatedAt:at};
  const writes=[];
  if(action==='postingcancel'||action==='postingreject'){
    if(!(isApprover||action==='postingcancel'&&actor===existing.RequestedBy&&existing.Status==='Pending'))fail('Only the requester or designated approver can cancel this request.',403);
    if(!reason)fail('Explain the decision.',400);
    Object.assign(updates,{Status:action==='postingcancel'?'Cancelled':'Rejected',DecisionReason:reason,DecidedBy:actor});
    if(existing.Status==='Scheduled'){
      const staff=dir.state.rows.find(r=>name(r)===existing.Username && r.PendingPostingId===id);
      if(staff)writes.push(write('staffUsers',staff.__id,{Role:staff.Role||staff.role,PendingPostingId:'',PostingDueAt:''},staff));
      if(existing.PayrollMonth){
        const profiles=await io.query(env,'payrollProfiles',{filters:[{field:'PendingPostingId',op:'==',value:id}]});
        for(const row of profiles)writes.push(write('payrollProfiles',row.__id,{PostingPayrollUntil:'',PendingPostingId:''},row));
      }
    }
    writes.push(release(lock));
  }else{
    if(!isApprover)fail('Only the designated Super Admin can approve this posting.',403);
    const scheduled=existing.Status==='Scheduled';
    if(scheduled && at<existing.EffectiveAt)fail('This posting is not due yet.');
    if(automatic&&!scheduled)fail('This posting has not been approved.');
    const current=await plan(env,io,dir,identity,user,existing,scheduled);
    if(current.reviewKey!==existing.ReviewKey)fail('The posting or handover details changed. Cancel this request and review a new transfer.');
    if(!scheduled)Object.assign(updates,{ApprovedAt:at,ApprovedBy:actor});
    if(existing.EffectiveAt>at){
      Object.assign(updates,{Status:'Scheduled',NextCheck:existing.EffectiveAt});
      writes.push(write('staffUsers',current.staff.__id,{Role:current.staff.Role||current.staff.role,PendingPostingId:id,
        PostingDueAt:existing.EffectiveAt},current.staff));
      if(current.profile){
        writes.push(write('settings','payrollPostingGuard',{Revision:crypto.randomUUID()},current.payrollGuard));
        writes.push(write('payrollProfiles',current.profile.__id,{PendingPostingId:id,PostingPayrollUntil:existing.PayrollMonth},current.profile));
      }
    }else{
      Object.assign(updates,{Status:'Completed',CompletedAt:at});
      writes.push(...await applyPlan(env,io,dir,current,{...existing,...updates},at),release(lock));
    }
  }
  const after={...existing,...updates};
  writes.push(write(postings,id,updates,existing),audit(after,updates.Status,automatic?'system:postings':actor,at));
  await io.commit(env,dir.state,writes);
  return {id,status:updates.Status};
}

export async function postingAction(env,user,body,io=production){
  const identity=requiredDeploymentIdentity(env), action=lower(body.action),actor=name(user),now=io.now();
  if(user.edition!==identity.edition||!actor||!canManagePostings(user)||!user.allowedSections?.includes('humanResources'))
    fail('Staff transfers require HR leadership access to both branches.',403);
  const dir=await directory(env,io,identity);
  if(action==='postinglist'){
    const history=await io.query(env,postings,{filters:[{field:'WorkspaceId',op:'==',value:identity.workspaceId}],maxRows:10000});
    const visible=history.filter(r=>scoped(r,user,identity)).map(publicPosting);
    const ends=new Map(visible.filter(r=>r.Status==='Completed'&&r.PreviousPostingId).map(r=>[r.PreviousPostingId,r.PreviousEnd]));
    for(const row of visible)if(row.Status==='Completed')row.ServiceEnd=ends.get(row.PostingId)||'';
    return {ok:true,...entries(dir,identity,user,env),postings:visible.sort((a,b)=>b.CreatedAt.localeCompare(a.CreatedAt))};
  }
  if(action==='postingoptions'){
    const {approvers,managers,substitutes}=loadContext(env,dir,user,body);
    return {ok:true,approvers,managers,substitutes};
  }
  if(['postingapprove','postingcancel','postingreject'].includes(action)){
    return {ok:true,...await transition(env,io,identity,user,body,dir)};
  }
  if(!['postingpreview','postingrequest'].includes(action))fail('Unknown posting action.',400);
  const {summary,reviewKey}=await plan(env,io,dir,identity,user,body);
  const key=staffAccountDocumentId(summary.Username);
  if(await io.get(env,locks,key))fail('This employee already has a pending or scheduled transfer. Review Posting history.');
  if(action==='postingpreview')return {ok:true,summary,reviewKey};
  if(reviewKey!==body.reviewKey)fail('Refresh the transfer preview before requesting approval.');
  const id=crypto.randomUUID();
  const data={...summary,...pendingFields,ReviewKey:reviewKey,PostingId:id,WorkspaceId:identity.workspaceId,OrganisationEdition:identity.edition,
    Status:'Pending',CreatedAt:now,RequestedBy:actor,UpdatedAt:now};
  await io.commit(env,dir.state,[write(postings,id,data),write(locks,key,{PostingId:id}),audit(data,'requested',actor,now)]);
  return {ok:true,id,status:data.Status};
}

export async function processStaffPostings(env,io=production,employee=null){
  const now=io.now(),identity=requiredDeploymentIdentity(env);
  // A signed-in employee may trigger only their own previously approved and due transfer.
  const due=employee ? (employee.PendingPostingId && employee.PostingDueAt<=now
    ? [await io.get(env,postings,employee.PendingPostingId)].filter(r=>r&&r.Username===name(employee)&&r.NextCheck<=now) : [])
    : io.due?await io.due(env,now):await io.query(env,postings,{filters:[{field:'NextCheck',op:'<=',value:now}]});
  let completed=0,held=0;
  for(const r of due){
    if(r.Status!=='Scheduled'||r.WorkspaceId!==identity.workspaceId||r.OrganisationEdition!==identity.edition)continue;
    const dir=await directory(env,io,identity);
    try{
      const owner=r.ApprovedBy===lower(env.ADMIN_WEB_USERNAME||'admin');
      const user=dir.people.find(p=>name(p)===r.ApprovedBy) ||
        (owner&&!dir.state.rows.some(p=>name(p)===r.ApprovedBy)?{Username:r.ApprovedBy,Role:'Super Admin',BranchAccess:'all'}:null);
      if(!user||role(user)!=='Super Admin')fail('The approving officer is no longer authorised.');
      await transition(env,io,identity,user,{action:'postingapprove',id:r.PostingId},dir,true);
      completed++;
    }catch(error){
      if(![400,403,404,409].includes(error.status))throw error;
      const update={Issue:error.message,NextCheck:new Date(Date.parse(now)+3600000).toISOString()};
      try{await io.commit(env,dir.state,[write(postings,r.PostingId,update,r)]);held++;}
      catch(conflict){if(conflict.status!==409)throw conflict;}
    }
  }
  return {completed,held};
}
