import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { classroomAttendanceDays } from '../functions/lib/academic-school-calendar.js';

const term = { SessionId:'s', TermId:'t', StartDate:'2026-11-30', EndDate:'2026-12-10' };
const room = { SessionId:'s', TermId:'t', ClassId:'c', ArmId:'a', BranchId:'main', SchoolSection:'primary' };
const roster = ['p1', 'p2', 'p3'].map(StudentRef => ({...room, StudentRef, Status:'Active'}));
const calendar = { ...term, OperatingWeekdays:['MON','TUE','WED','THU','FRI'],
  Exceptions:[{Date:'2026-12-02',Status:'Closed'}, {Date:'2026-12-05',Status:'Open'}] };
const mark = (AttendanceDate, StudentRef, extra={}) => ({ ...room, Mode:'Daily', Status:'Absent', AttendanceDate, StudentRef, ...extra });
const records = [
  ...roster.map(p => mark('2026-12-01', p.StudentRef)),
  mark('2026-12-01', 'P1'), mark('2026-12-03','p2'), mark('2026-12-03','other'),
  mark('2026-12-03','p1',{Mode:'Subject'}), mark('2026-12-03','p1',{ArmId:'other'}),
  mark('2026-12-03','p1',{SchoolSection:'secondary'}), mark('2026-12-03','p1',{BranchId:'other'}),
  mark('2026-12-03','p1',{TermId:'previous'}), mark('2026-12-03','p1',{ClassId:'other'})
];
const source = await readFile(new URL('../functions/lib/academic-management.js', import.meta.url),'utf8');
const body = source.slice(source.indexOf('async function getClassAttendanceDays('), source.indexOf('async function getIndividualPresence('));
const authority = source.slice(source.indexOf('function academicAttendanceAuthority('), source.indexOf('function academicParentContacts('));
function fixture(arm='a', role='Assistant Teacher') {
  const reads = [];
  const run = runInNewContext(authority + body + '\ngetClassAttendanceDays', {
    clean: x => String(x ?? '').trim(), lower: x => String(x ?? '').toLowerCase(), requireCapability: () => ({}),
    academicScope: () => ({branchId:'main',section:'primary'}), actorUsername: () => 'staff',
    oneOf: x => x, ACADEMIC_ATTENDANCE_MODES:['Daily'], failure: message => new Error(message),
    loadScopedAcademicState: () => ({ terms:[term], schoolCalendars:[calendar],
      teacherAllocations:[{...room, ArmId:arm, TeacherUsername:'staff', AllocationRole:role, Status:'Active'}] }),
    statusActive: r => r.Status === 'Active', nowIso: () => '2026-12-04T23:05:00Z', withoutMetadata: r => r,
    scopedAcademicRows: rows => rows.filter(r => r.SchoolSection === 'primary'),
    classroomAttendanceDays, academicOperationalStudentRoster: (_,scope,state,rows) => rows,
    ACADEMIC_MANAGEMENT_COLLECTIONS:{studentAttendance:'marks',studentMemberships:'roster'},
    queryCollectionPages: (_, key, options) => {
      reads.push(key);
      return (key === 'marks' ? records : roster).filter(row => options.filters.every(f => row[f.field] === f.value));
    }
  });
  return {reads,run:(input={}) => run({}, {}, {...room,...input})};
}
test('counts distinct daily marks within this classroom and term, including an open Saturday after WAT midnight', async () => {
  const result = await fixture().run();
  assert.equal(result.pupilCount,3);
  assert.deepEqual(result.days,[
    {date:'2026-12-05',marked:0}, {date:'2026-12-04',marked:0}, {date:'2026-12-03',marked:1},
    {date:'2026-12-01',marked:3}, {date:'2026-11-30',marked:0}
  ]);
  assert.equal(result.calendarConfigured,true);
  assert.deepEqual(result.upcoming,['2026-12-10','2026-12-09','2026-12-08','2026-12-07']);
  assert.deepEqual([result.termStart,result.termEnd,result.asOf],[term.StartDate,term.EndDate,'2026-12-05']);
});
test('calendar fallback omits weekends, future days and dates beyond term end', () => {
  const summary = classroomAttendanceDays(term,null,roster,[],'2027-01-01');
  assert.equal(summary.calendarConfigured,false);
  assert.equal(summary.days[0].date,term.EndDate);
  assert.ok(!summary.days.some(d => d.date === '2026-12-05'));
  assert.deepEqual(classroomAttendanceDays(term,null,roster,[],'2026-11-01').days,[]);
});
test('the selected day reads fresh daily marks for this classroom only', async () => {
  const f = fixture('a','Form Teacher');
  const result = await f.run({AttendanceDate:'2026-12-03'});
  assert.deepEqual(Array.from(result.records, r => r.StudentRef), ['p2','other']);
  assert.deepEqual(f.reads,['marks']);
});
test('other classrooms and subject-only allocations cannot read the daily checklist or its saved rows', async () => {
  for (const f of [fixture('other'),fixture('a','Subject Teacher')]) {
    await assert.rejects(f.run(), /assigned form/);
    await assert.rejects(f.run({AttendanceDate:'2026-12-01'}), /assigned form/);
    assert.deepEqual(f.reads,[]);
  }
});
