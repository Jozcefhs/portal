import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFile } from 'node:fs/promises';
import * as calendar from '../functions/lib/academic-school-calendar.js';
import { attendanceForStudent } from '../functions/lib/academic-term-results.js';

const src = await readFile(new URL('../functions/lib/academic-management.js', import.meta.url), 'utf8');
const handler = src.slice(src.indexOf('async function manageAttendanceRegisterClosure('),src.indexOf('async function getClassAttendanceDays('));
function fixture() {
  const term = {TermId:'term',StartDate:'2020-12-01',EndDate:'2020-12-11',__updateTime:'rev1'};
  const base = {BranchId:'garden',SchoolSection:'primary',SessionId:'s',TermId:'term',ClassId:'c',ArmId:'a'};
  const pupil = (ref,arm) => ({...base,StudentRef:ref,ArmId:arm,Status:'Active'});
  const members = [pupil('p','a'),pupil('q','a'),pupil('r','b')];
  const marks = members.flatMap(member=>['01','02','04','07'].map(day=>({...member,Mode:'Daily',
    AttendanceDate:'2020-12-'+day,Status:member.StudentRef === 'q' && day === '02' ? 'Absent' : 'Present'})));
  const records = {studentMemberships:members,studentAttendance:marks,students:[],termResults:[
    {...members[0],ResultType:'End of Term',Status:'Published',Attendance:{AttendancePercentage:75}}]};
  const state = {arms:['a','b'].map(ArmId=>({ArmId,ClassId:'c',Name:ArmId})),classes:[{ClassId:'c',Name:'Grade 1'}],
    schoolCalendars:[{SessionId:'s',TermId:'term',Exceptions:[{Date:'2020-12-03',Status:'Closed'}]}]};
  const writes=[];
  const run=runInNewContext(handler+'\nmanageAttendanceRegisterClosure',{
    ...calendar,attendanceForStudent,academicOperationalContext:async (_,user,input,cap)=>{
      assert.equal(cap,'canManageTimetables'); if(!user.manager) throw Error('Forbidden');
      return {term,state,scope:{branchId:'garden',section:'primary'},session:{SessionId:'s'}};
    }, failure:message=>Error(message),statusActive:()=>true,clean:s=>String(s||'').trim(),lower:s=>s.toLowerCase(),
    findById:(rows,id)=>rows.find(row=>row.ClassId===id),nowIso:()=>new Date().toISOString(),
    ACADEMIC_MANAGEMENT_COLLECTIONS:{...Object.fromEntries(Object.keys(records).map(key=>[key,key])),terms:'terms'},
    scopedAcademicRows:(rows,scope)=>rows.filter(row=>row.SchoolSection===scope.section),
    scopedCollectionPath:()=> 'students',studentReference:row=>row.StudentRef,
    queryCollectionPages:(_,key,options)=>records[key].filter(row=>(options.filters||[]).every(f=>row[f.field]===f.value)),
    academicOperationalStudentRoster:(_,scope,state,rows)=>rows,
    generationDigest:data=>JSON.stringify(data),recordId:row=>row.TermId,
    auditWrite:()=>({collectionPath:'audit'}),commitAcademicBatch:(_,items)=>{
      writes.push(...items);Object.assign(term,items[0].data);term.__updateTime+='x';
    }
  });
  return {term,records,writes,call:(input={},save=false,manager=true)=>run({},{manager},{
    Operation:'close',LastDay:'2020-12-04',AllClassrooms:true,Reason:'Exams finished',...input},save)};
}
test('closing the register counts the final school day, retains genuine absences and protects saved results',async()=>{
  const f=fixture();
  const old=structuredClone(f.records);
  const preview=await f.call();
  const room=preview.summary[0];
  assert.equal(room.comparisons[0].before,75);
  assert.equal(room.comparisons[0].after,100);
  assert.equal(room.comparisons[0].expected,3);
  assert.equal(room.comparisons[1].after,66.7);
  assert.equal(room.missing.length,0);
  assert.equal(f.writes.length,0);
  await f.call({PreviewToken:preview.token},true);
  assert.deepEqual(f.writes.map(x=>x.collectionPath),['terms','audit']);
  assert.equal(f.writes[0].updateTime,'rev1');
  assert.deepEqual(f.records,old);
  const days=calendar.classroomAttendanceDays(f.term,null,[],[],'2020-12-08','a');
  assert.ok(days.registerClosed.includes('2020-12-07'));
  assert.equal(days.days[0].date,'2020-12-04');
  const reopen={Operation:'reopen',ArmIds:['a'],AllClassrooms:false};
  const again=await f.call(reopen);
  await f.call({...reopen,PreviewToken:again.token},true);
  assert.equal(calendar.registerLastDay(f.term,'a'),'');
  assert.equal(calendar.registerLastDay(f.term,'b'),'2020-12-04');
});
test('partial days are flagged, changes invalidate confirmation, and only managers can close an in-scope classroom',async()=>{
  const f=fixture(), first=await f.call();
  f.records.studentAttendance.shift();
  assert.ok((await f.call()).summary[0].missing.includes('2020-12-01'));
  await assert.rejects(f.call({PreviewToken:first.token},true),/preview/i);
  const input={AllClassrooms:false,ArmIds:['a']};
  const next=await f.call(input);
  await assert.rejects(f.call({...input,Reason:' ',PreviewToken:next.token},true),/reason/i);
  await assert.rejects(f.call({},false,false),/Forbidden/);
  await assert.rejects(f.call({LastDay:'2020-12-12'}),/within the term/);
  await assert.rejects(f.call({...input,ArmIds:['elsewhere']}),/Choose classrooms/);
  await f.call({...input,PreviewToken:next.token},true);
  assert.equal(calendar.registerLastDay(f.term,'b'),'');
});

test('read-only classroom comparison reports the current daily register beside every saved end-of-term percentage',async()=>{
  const f=fixture();
  Object.assign(f.term,{StartDate:'2020-09-21',EndDate:'2020-12-11',AttendanceRegisterClosure:{LastDay:'2020-12-04'}});
  const roster=Array.from({length:30},(_,index)=>({...f.records.studentMemberships[0],StudentRef:'P'+index}));
  f.records.studentMemberships=roster;
  const schedule=calendar.classroomAttendanceDays(f.term,{Exceptions:[{Date:'2020-12-03',Status:'Closed'}]},roster,[],'2020-12-11','a');
  const dates=schedule.days.filter(day=>day.date!=='2020-10-22');
  f.records.studentAttendance=dates.flatMap(({date})=>roster.map(member=>({...member,AttendanceDate:date,Mode:'Daily',Status:'Present'})));
  f.records.termResults=roster.map(member=>({...member,Status:'Approved',ResultType:'End of Term',Attendance:{AttendancePercentage:59.3}}));
  assert.equal(f.records.studentAttendance.length,1590);
  const saved=structuredClone(f.records.termResults);
  const {summary,changed}=await f.call({Operation:'review',AllClassrooms:false,ArmIds:['a']});
  assert.equal(changed,false);
  assert.deepEqual(Array.from(summary[0].missing),['2020-10-22']);
  assert.equal(summary[0].comparisons.length,30);
  for (const row of summary[0].comparisons) {
    assert.equal(row.before,59.3);
    assert.equal(row.status,'Approved');
    assert.equal(row.expected,54);
    assert.equal(row.attended,53);
    assert.equal(row.after,98.1);
  }
  assert.deepEqual(f.records.termResults,saved);
  assert.equal(f.writes.length,0);
});
