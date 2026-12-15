import test from 'node:test';
import assert from 'node:assert/strict';
import { departureReport, saveDepartmentHead, applyOuting, departureNotice, departureAccess } from '../../functions/lib/staff-departures.js';
import { notificationTargetsRecipient } from '../../functions/lib/notifications.js';

const branch='main', bob={Username:'bob',Department:'Operations',DisplayName:'Bob',Role:'Staff'};
const directory=[bob,{...bob,Username:'lee',Department:'Finance'},{...bob,Username:'supervisor',Department:'Admin'}];
const hr={username:'hr',branchId:branch,role:'HR Manager',allowedSections:['humanResources']};
const hod={username:'supervisor',branchId:branch,role:'Department User',department:'Admin',allowedSections:['staffAttendance']};
const daily={Username:'bob',BranchId:branch,DisplayName:'Bob',Date:'2026-12-15',TimeZone:'UTC',
  FirstClockIn:'2026-12-15T08:00:00Z',ScheduledResumptionTime:'08:00',ScheduledClosingTime:'17:00',AttendanceStatus:'Present'};
const left={...daily,LastClockOut:'2026-12-15T16:15:00Z',EarlyDepartureMinutes:45,IpFingerprint:'private'};
const shift={WorkDay:true,Active:'YES',StartAt:'2026-12-15T08:00:00Z',EndAt:'2026-12-15T17:00:00Z'};
const now='2026-12-15T13:00:00Z';
const config={Assignments:[{Department:'Operations',Username:'supervisor'}],Revision:'v1',__updateTime:'time1'};
const report=(user,days,heads=config,states=[])=>departureReport({user,branch,directory,days,heads,states,now,policy:{TimeZone:'UTC',PresenceCheckMode:'RANDOM',PresenceCheckGraceMinutes:10}});

for(const edition of ['school','faith','organization'])test(edition+' HR opens departures after an early clock-out, a normal closing, a correction and a missed check',()=>{
  const r=report({...hr,edition},[left,{...left,BranchId:'other'},{...left,LastClockOut:shift.EndAt,EarlyDepartureMinutes:0},
    {...daily,MissedPresenceChecks:2,Username:'lee'},{...daily,AttendanceStatus:'Absent',FirstClockIn:''}]);
  assert.equal(r.departures.length,1);
  assert.equal(r.departures[0].minutes,45);
  assert.equal(r.missed.length,1);
  assert.equal(r.missed[0].count,2);
  assert.doesNotMatch(JSON.stringify(r),/private|IpFingerprint/);
});

test('A separately appointed HOD can see only their assigned department and cannot assign anyone or view another branch',async()=>{
  const days=[left,{...left,Username:'lee',Department:'Finance',DisplayName:'Finance Person',MissedPresenceChecks:1}];
  const view=report(hod,days);
  assert.equal(view.departures.length,1);
  assert.equal(view.missed.length,0);
  assert.doesNotMatch(JSON.stringify(view),/Finance Person|Finance|Assignments/);
  assert.throws(()=>report(hod,days,{}),{status:403});
  assert.throws(()=>report({...hod,username:'lee',role:'Line Manager'},days),{status:403});
  assert.throws(()=>report({...hod,branchId:'west'},days),{status:403});
  assert.equal(report(hod,[{...left,DepartmentAtClockIn:'Finance'}]).departures.length,0);
  let writes=[];
  const io={commit:async(_,w)=>{writes=w}};
  const body={Department:'Operations',Username:'lee',Revision:'v1'};
  await assert.rejects(saveDepartmentHead({},hod,branch,body,directory,config,io),{status:403});
  await assert.rejects(saveDepartmentHead({},hr,branch,{...body,Username:'not-here'},directory,config,io));
  await assert.rejects(saveDepartmentHead({},hr,branch,{...body,Revision:'old'},directory,config,io));
  assert.equal(writes.length,0);
  const env={DYNAMAX_WORKSPACE_ID:'test-school',ORGANISATION_EDITION:'school'};
  await saveDepartmentHead(env,hr,branch,body,directory,config,io);
  assert.equal(writes[0].updateTime,'time1');
  assert.equal(writes[1].data.PreviousUsername,'supervisor');
  assert.equal(writes[1].data.Username,'lee');
  assert.equal(departureAccess(hod,writes[0].data).canView,false);
});

test('Temporary departures can repeat without replacing the original shift times, including overnight returns',()=>{
  const night={...shift,EndAt:'2026-12-16T04:00:00Z',StartAt:'2026-12-15T20:00:00Z'};
  const first={...daily,FirstClockIn:night.StartAt,ShiftSnapshot:night};
  const start=applyOuting(first,night,'stepout','Official duty','2026-12-15T23:45:00Z');
  assert.equal(start.LastClockOut,undefined);
  assert.throws(()=>applyOuting(start,night,'stepout','Break','2026-12-15T23:46:00Z'));
  const end=applyOuting(start,night,'returnoffice','','2026-12-16T00:05:00Z');
  assert.equal(end.FirstClockIn,first.FirstClockIn);
  assert.throws(()=>applyOuting(end,night,'returnoffice','','2026-12-16T00:06:00Z'));
  const second=applyOuting(end,night,'stepout','Break','2026-12-16T01:00:00Z');
  const view=report(hr,[second]);
  assert.equal(view.departures.length,2);
  assert.equal(view.departures.find(r=>r.returnedAt).minutes,20);
  assert.throws(()=>applyOuting(left,shift,'stepout','Break',now));
  assert.throws(()=>applyOuting(daily,shift,'stepout','Break',shift.EndAt));
  assert.throws(()=>applyOuting(daily,shift,'stepout','Break','2026-12-15T07:00:00Z'));
});

test('Overdue presence is counted once for its open shift only and never treated as evidence of leaving',()=>{
  const state={Username:'bob',AttendanceDate:daily.Date,BranchId:'main',State:'CLOCKED_IN',NextPresenceCheckDueAt:'2026-12-15T12:10:00Z'};
  const r=report(hr,[daily],config,[state]);
  assert.equal(r.departures.length,0);
  assert.equal(r.missed[0].count,1);
  assert.equal(report(hr,[daily],config,[{...state,AttendanceDate:'2026-12-14'}]).missed.length,0);
  assert.equal(report(hr,[daily],config,[{...state,NextPresenceCheckDueAt:'2026-12-15T12:55:00Z'}]).missed.length,0);
  assert.equal(report(hr,[{...left,MissedPresenceChecks:1}],config,[state]).missed[0].count,1);
});

test('Only the configured HOD receives the in-app notice, with no staff or location details in the message',()=>{
  const notice=departureNotice(config,{...left,DepartmentAtClockIn:'Operations'},'early','id1','example');
  const recipient={audience:'staff',branchId:'main',schoolId:'example',username:hod.username};
  assert.equal(notificationTargetsRecipient(notice.data,recipient),true);
  assert.equal(notificationTargetsRecipient(notice.data,{...recipient,username:'lee'}),false);
  assert.equal(notificationTargetsRecipient(notice.data,{...recipient,branchId:'other'}),false);
  assert.deepEqual(notice.data.Channels,['InApp']);
  assert.match(notice.data.ActionUrl,/officeDepartures=departures&shiftDate=2026-12-15&branch=main/);
  const missed=departureNotice(config,{...left,DepartmentAtClockIn:'Operations'},'missed','id2','example');
  assert.match(missed.data.ActionUrl,/officeDepartures=missed/);
  assert.doesNotMatch(notice.data.Message,/Bob|private/);
  assert.equal(departureNotice(config,{...left,DepartmentAtClockIn:'Finance'},'early','id1','example'),null);
});
