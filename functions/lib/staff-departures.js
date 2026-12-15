import { modulePermissionRole } from './module-authority.js';
import { batchCommitLiteralDocuments, getDocument } from './firestore.js';
import { staffAttendanceCollectionPath, getCanonicalStaffAttendanceDocument, resolveStaffAttendanceBranch } from './staff-attendance-storage.js';
import { normalizeNotification } from './notifications.js';
import { employmentDocumentId } from './staff-employment.js';
import { staffRecordMatchesEdition } from './records-desk.js';

const clean = s => String(s ?? '').trim();
const key = s => clean(s).normalize('NFC').replace(/\s+/g,' ').toLowerCase();
const who = u => clean(u.username || u.Username).toLowerCase();
const deny = (message,status=403) => { throw Object.assign(new Error(message),{status}); };
const headsId = 'department-heads';
const hrRoles = ['Super Admin','HR Director','HR Manager','HR Officer','HR Business Partner','HR Assistant','Employee Relations Officer'];
const assignments = heads => Array.isArray(heads?.Assignments) ? heads.Assignments : [];
const eligible = person => !['Vendor User','External Auditor','Sales Personnel'].includes(person.Role || person.role);
export const loadHeads = (env,branch) => getCanonicalStaffAttendanceDocument(env,'policy',branch,headsId);

export function departureAccess(user,heads) {
  const staff=who(user);
  const allowed=user.allowedSections || [];
  if (!staff || !eligible(user) || user.subscriptionActive===false) return {canView:false,canAssign:false};
  const roles=['humanResources','staffAttendance'].filter(name=>allowed.includes(name)).map(name=>modulePermissionRole(user,name));
  const hr=roles.some(role=>hrRoles.includes(role));
  const canAssign=!user.subscriptionReadOnly && roles.some(role=>['Super Admin','HR Director','HR Manager'].includes(role));
  const departments=assignments(heads).filter(a=>who(a)===staff).map(a=>key(a.Department)).filter(Boolean);
  return {hr,canAssign,canView:hr||!!departments.length,departments};
}

export async function saveDepartmentHead(env,user,branch,body,directory,heads,io={commit:batchCommitLiteralDocuments}) {
  resolveStaffAttendanceBranch(user,branch);
  if (!departureAccess(user,heads).canAssign) deny('Only HR leadership and Super Admin can assign department heads.');
  if (clean(body.Revision)!==clean(heads?.Revision) || (heads&&!heads.__updateTime)) deny('The HOD assignments changed. Refresh and try again.',409);
  const department=key(body.Department),username=who(body);
  const previous=assignments(heads).find(a=>key(a.Department)===department);
  const label=directory.find(p=>key(p.Department)===department)?.Department || previous?.Department;
  if (!department || !label) deny('Choose a department in this branch.',400);
  if (username && !directory.some(p=>who(p)===username&&eligible(p))) deny('Choose an active staff member in this branch.',400);
  if (username===who(previous||{})) deny('Choose a different head or remove the current assignment.',400);
  const next=assignments(heads).filter(a=>key(a.Department)!==department);
  if (username) next.push({Department:label,Username:username});
  const Revision=crypto.randomUUID(),Timestamp=new Date().toISOString();
  await io.commit(env,[
    {collectionPath:staffAttendanceCollectionPath(env,'policy',branch),documentId:headsId,
      data:{BranchId:branch,Revision,Assignments:next,UpdatedAt:Timestamp,UpdatedBy:who(user)},restoreJsonTypes:true,
      ...(heads?{updateTime:heads.__updateTime}:{exists:false})},
    {collectionPath:staffAttendanceCollectionPath(env,'audit',branch),documentId:Revision,exists:false,restoreJsonTypes:true,
      data:{AuditId:Revision,Action:'ATTENDANCE_DEPARTMENT_HEAD',Timestamp,ActorUsername:who(user),BranchId:branch,
        Department:label,PreviousUsername:who(previous||{}),Username:username}}
  ]);
  return {ok:true,message:username?'Attendance HOD assigned.':'Attendance HOD removed.'};
}

// Snapshot the employment department so later transfers cannot disclose old records to another HOD.
export async function attendanceDepartment(env,user,branch) {
  const employee=await getDocument(env,'hrEmployees',employmentDocumentId(who(user)),{
    select:['Username','Department','BranchId','OrganisationEdition','Edition','OrganizationEdition']
  });
  if (employee) {
    if (who(employee)!==who(user)||key(employee.BranchId||'main')!==key(branch)||
       !staffRecordMatchesEdition(employee,{...user,username:who(user)})) return '';
    if (clean(employee.Department)) return clean(employee.Department);
  }
  return clean(user.department||user.Department);
}

export function departureNotice(heads,daily,type,id,workspace) {
  const dept=key(daily.DepartmentAtClockIn);
  const head=dept && assignments(heads).find(a=>key(a.Department)===dept);
  if (!head || !who(head) || who(head)===who(daily)) return null;
  const labels={early:'Early clock-out',stepout:'Temporary departure',returnoffice:'Return to office',missed:'Missed presence check'};
  const data=normalizeNotification({Audience:'Staff',Category:'Attendance',Channels:['InApp'],Type:'Office departures',
    EventKey:'attendance-departure-'+id,BranchId:daily.BranchId,SchoolId:workspace,TargetUsernames:[who(head)],
    Title:labels[type],Message:'Open Office departures on your dashboard to review your department’s attendance for '+daily.Date+'.',
    ActionUrl:'admin.html?section=overview&officeDepartures='+(type==='missed'?'missed':'departures')+'&shiftDate='+encodeURIComponent(daily.Date)+'&branch='+encodeURIComponent(daily.BranchId),RecordType:'Staff attendance',RecordId:id});
  return {collectionPath:'notifications',documentId:data.NotificationId,data,restoreJsonTypes:true,exists:false};
}

export function applyOuting(daily,shift,action,reason,timestamp) {
  const at=Date.parse(timestamp);
  if (!daily?.FirstClockIn || daily.LastClockOut || !(at>=Date.parse(daily.FirstClockIn))) deny('Clock in first. Your shift must still be open.',409);
  const outings=[...(daily.OfficeOutings||[])], last=outings.at(-1);
  const open=last && !last.ReturnedAt;
  if (action==='stepout') {
    if (open) deny('Record your return before stepping out again.',409);
    if (shift?.Active!=='YES' || shift.WorkDay===false || !(at>=Date.parse(shift.StartAt)&&at<Date.parse(shift.EndAt)))
      deny('You can step out only during your scheduled working hours.',409);
    if (!['Official duty','Personal','Break','Other'].includes(reason)) deny('Choose the reason for stepping out.',400);
    if (outings.length>=60) deny('Ask HR to review the number of outings in this shift.',409);
    outings.push({LeftAt:timestamp,Reason:reason,ReturnedAt:''});
  } else {
    if (action!=='returnoffice'||!open||at<Date.parse(last.LeftAt)) deny('There is no matching open outing for this shift.',409);
    outings[outings.length-1]={...last,ReturnedAt:timestamp};
  }
  return {...daily,OfficeOutings:outings};
}

export function departureReport({user,branch,directory,days,states,heads,now,policy}) {
  resolveStaffAttendanceBranch(user,branch);
  const access=departureAccess(user,heads);
  const people=new Map(directory.map(p=>[who(p),p]));
  if (!access.canView||(!access.hr&&!people.has(who(user)))) deny('You do not have access to office departures in this branch.');
  const local=r=>key(r.BranchId||branch)===key(branch);
  const checks=new Map(states.filter(local).map(r=>[who(r),r]));
  const departures=[], missed=[];
  for (const day of days) {
    if (!local(day)||!day.FirstClockIn) continue;
    const username=who(day),person=people.get(username);
    const department=clean(day.DepartmentAtClockIn??person?.Department);
    if (!access.hr && (!department||!access.departments.includes(key(department)))) continue;
    const base={username,name:clean(day.DisplayName)||person?.DisplayName||username,date:day.Date,
      zone:day.TimeZone||policy.TimeZone,department,closing:day.ScheduledClosingTime||day.ShiftSnapshot?.ClosingTime||'',
      endAt:day.ScheduledEndAt||day.ShiftSnapshot?.EndAt||''};
    if (day.LastClockOut && Number(day.EarlyDepartureMinutes)>0 && day.ShiftSnapshot?.WorkDay!==false
        && !['Overtime day','Recorded','Absent','On leave'].includes(day.AttendanceStatus)) {
      departures.push({...base,kind:'early',at:day.LastClockOut,minutes:Number(day.EarlyDepartureMinutes)});
    }
    for (const out of day.OfficeOutings||[]) {
      const end=Date.parse(out.ReturnedAt);
      departures.push({...base,kind:out.ReturnedAt?'returned':day.LastClockOut||Date.parse(now)>=Date.parse(base.endAt)?'unconfirmed':'out',
        at:out.LeftAt,reason:out.Reason,returnedAt:out.ReturnedAt||'',minutes:out.ReturnedAt?Math.max(0,Math.round((end-Date.parse(out.LeftAt))/60000)):null});
    }
    const state=checks.get(username), due=state?.NextPresenceCheckDueAt;
    const overdue=policy.PresenceCheckMode==='RANDOM' && !day.LastClockOut && state?.AttendanceDate===day.Date &&
      state.State==='CLOCKED_IN' && Date.parse(due)+Number(policy.PresenceCheckGraceMinutes??20)*60000<Date.parse(now)
      && (!base.endAt||Date.parse(due)<Date.parse(base.endAt));
    const count=Number(day.MissedPresenceChecks||0)+(overdue?1:0);
    if (count) missed.push({...base,count,due:overdue?due:'',lastConfirmed:day.LastPresenceCheckAt||'',status:overdue?'Overdue':day.PresenceStatus||'Missed'});
  }
  departures.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const departments=new Map();
  for(const p of [...directory,...assignments(heads)])if(key(p.Department))departments.set(key(p.Department),p.Department);
  const result={ok:true,branch,departures,missed,canAssign:access.canAssign,scope:access.hr?'Branch':'My departments',
    departments:[...departments].filter(([k])=>access.hr||access.departments.includes(k)).map(([,d])=>d).sort()};
  if (access.canAssign)Object.assign(result,{revision:heads?.Revision||'',assignments:assignments(heads),
    officers:directory.filter(eligible).map(p=>({username:who(p),name:p.DisplayName||who(p)}))});
  return result;
}
