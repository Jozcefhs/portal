import * as placementGuards from '../functions/lib/academic-placement-guards.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from './helpers/module-policy-vm.mjs';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import * as management from '../functions/lib/academic-management.js';
import * as outcomes from '../functions/lib/academic-session-outcomes.js';
import * as studentStatus from '../functions/lib/student-academic-status.js';
import * as schoolScope from '../functions/lib/school-scope.js';
import { formatPersonName } from '../functions/lib/person-name-format.js';
import {studentProfileAuditWrite} from '../functions/lib/student-profile-audit.js';
import { normalizeClassKey } from '../functions/lib/class-names.js';

const source = await readFile(new URL('../functions/lib/academic-management.js', import.meta.url), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const scope = { __updateTime: 'structure-1', BranchId: 'area-1-primary', SchoolSection: 'primary' };
const period = { SessionId: 'session', TermId: 'term' };
const reference = 'TEST/26/0356';
const profilePath = 'schoolBranches/area-1-primary/sections/primary/students';
const actor = { role: 'Super Admin', username: 'test-admin', edition: 'school', allowedSections: ['academics','students'] };
const membership = patch => ({ ...scope, ...period, StudentRef: reference,
  RecordId: 'legacy-membership', MembershipId: 'legacy-membership', ClassId: 'reception', ArmId: 'distinction',
  Status: 'Active', SubjectIds: ['math', 'retained-old-subject'], CoreSubjectIds: ['math'], OptionalSubjectIds: ['retained-old-subject'],
  TradeSubjectIds: [], DepartmentId: '', CurriculumStatus: 'Saved', PendingCurriculum: true,
  CustomHistory: { keep: true }, __updateTime: 'membership-v1', ...patch });

function harness(options = {}) {
  const state = Object.fromEntries(Object.keys(management.ACADEMIC_MANAGEMENT_COLLECTIONS).map(key => [key, []]));
  Object.assign(state, {
    sessions: [{ ...scope, SessionId: 'session', Name: '2026/2027', Status: 'Active' }],
    terms: [{ ...scope, ...period, Name: 'First Term', Status: 'Active' }],
    classes: [{ ...scope, ClassId: 'reception', Code: 'REC', Name: 'Reception', Status: 'Active', SchoolStage: 'primary' },
      { ...scope, ClassId: 'creche', Code: 'CRE', Name: 'Crèche', Status: 'Active', SchoolStage: 'primary' }],
    arms: [{ ...scope, ArmId: 'distinction', ClassId: 'reception', Name: 'Distinction', Code: 'DIS', Status: 'Active' },
      { ...scope, ArmId: 'merit', ClassId: 'reception', Name: 'Merit', Code: 'MER', Status: 'Active' }],
    subjects: [{ ...scope, SubjectId: 'math', Code: 'MAT', Name: 'Mathematics', Status: 'Active' },
      { ...scope, SubjectId: 'eng', Code: 'ENG', Name: 'English', Status: 'Active' }],
    offerings: [{ ...scope, ...period, ClassId: 'reception', SubjectId: 'eng', SubjectRole: 'Core', Status: 'Active' }],
    studentMemberships: options.newPupil ? [] : [membership(options.membership)],
    studentMovements: [{ ...scope, ...period, StudentRef: reference, MovementId: 'original-movement', CreatedAt: 'original' }],
    studentScores: [{ ...scope, ...period, StudentRef: reference, ScoreId: 'original-score', Score: 89 }]
  });
  const profiles = [], writes = [], store = Object.fromEntries(Object.entries(state).map(([key, rows]) => [management.ACADEMIC_MANAGEMENT_COLLECTIONS[key], rows]));
  store[profilePath] = profiles;
  const foreignPath = 'schoolBranches/main/sections/secondary/students';
  store[foreignPath] = [{ ...scope, BranchId: 'main', SchoolSection: 'secondary', AdmissionNo: reference,
    __id: 'TEST-26-0356', DisplayName: 'Different learner', GuardianEmail: 'private@example.invalid' }];
  const h = { state, profiles, writes, store, foreignPath, beforeCommit: null };
  const rowId = row => row.__id || row.RecordId || row.MembershipId || row.MovementId || row.AuditId || row.ScoreId || row.ArmId || row.ClassId;
  const context = vm.createContext({ ...placementGuards, ...management, ...outcomes, ...studentStatus, ...schoolScope,
    formatPersonName, normalizeClassKey, crypto: webcrypto, TextEncoder, TextDecoder,
    studentProfileAuditWrite, listSchoolCollection:async () => clone(profiles), getDocument:async (_env,path,id) => clone((store[path] || []).find(row=>row.__id===id) || null),
    loadOrganizationNameProfile: async () => ({SchoolCode:'TEST'}),
    batchCommitDocuments: async (_env, batch) => {
      if (h.beforeCommit) h.beforeCommit();
      for (const write of batch) {
        const previous = (store[write.collectionPath] || []).find(row => rowId(row) === write.documentId);
        if ((write.exists === false && previous) || (write.updateTime && write.updateTime !== previous?.__updateTime)) {
          throw Object.assign(new Error('Concurrent edit'), { status: 409 });
        }
      }
      for (const write of batch) {
        const rows = store[write.collectionPath] ||= [], index = rows.findIndex(row => rowId(row) === write.documentId);
        const next = { ...(write.updateMask ? rows[index] : {}), ...clone(write.data), __id: write.documentId, __updateTime: 'saved-v2' };
        if (index < 0) rows.push(next); else rows[index] = next;
      }
      writes.push(...clone(batch));
    }
  });
  vm.runInContext(source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, ''), context);
  context.academicScope = async () => ({ branchId: scope.BranchId, section: scope.SchoolSection });
  context.loadScopedAcademicState = async () => clone(state);
  context.loadPeople = async (_env, _user, requested) => {
    assert.equal(requested.branchId, scope.BranchId);
    assert.equal(requested.section, scope.SchoolSection);
    return { staff: [], students: clone(profiles).map(row => ({ ...row, __scopePath: profilePath })) };
  };
  context.bootstrapAcademicManagement = async () => ({ ok: true });
  h.exportClass = (patch={},user=actor) => context.getClassProfileImportRows({},user,{...scope,...period,ClassId:'reception',...patch});
  h.run = (patch = {}, input = {}, user = actor) => context.bulkImportAcademicStudentMemberships({}, user, { ...scope, ...period,
    Rows: [{ StudentRef: reference, FirstName: 'Test', Surname: 'Pupil', ClassCode: 'REC', ...patch }], ...input });
  return h;
}

test('re-import restores a missing pupil profile from its active membership without changing placement, subjects or records', async () => {
  const h = harness(), original = clone(h.state.studentMemberships[0]), scores = clone(h.state.studentScores), movements = clone(h.state.studentMovements);
  const foreign = clone(h.store[h.foreignPath]);
  const result = await h.run();
  assert.equal(result.importResult.Imported, 0);
  assert.equal(result.importResult.ProfilesCreated, 1);
  assert.equal(result.importResult.ProfilesRestored, 1);
  assert.equal(result.importResult.Skipped, 1);
  assert.match(result.message, /restored with saved classroom and subjects preserved/);
  const profile = h.profiles[0];
  assert.equal(profile.AdmissionNo, reference);
  assert.equal(profile.ClassName, 'Reception');
  assert.equal(profile.ClassArm, 'Distinction');
  assert.equal(profile.AcademicMembershipId, original.MembershipId);
  assert.equal(profile.ProfileRestoredFromMembershipId, original.MembershipId);
  assert.equal(profile.ProfileCompletionStatus, 'Needs completion');
  assert.equal(profile.BranchId, scope.BranchId);
  assert.equal(profile.SchoolSection, 'primary');
  assert.equal(profile.GuardianEmail, undefined);
  for (const [key, value] of Object.entries(original)) if (!key.startsWith('__')) assert.deepEqual(h.state.studentMemberships[0][key], value);
  assert.deepEqual(h.state.studentScores, scores);
  assert.deepEqual(h.state.studentMovements, movements);
  assert.deepEqual(h.store[h.foreignPath], foreign);
  assert.equal(h.writes.length, 5, 'membership and destination guards, one profile creation, one audit');
  assert.deepEqual(h.writes[0].data, { Status: 'Active' });
  assert.deepEqual(h.writes[0].updateMask, ['Status']);
  assert.equal(h.writes[1].exists, false);
  const count = h.writes.length;
  const retry = await h.run();
  assert.equal(retry.importResult.ProfilesRestored, 0);
  assert.equal(retry.importResult.Skipped, 1);
  assert.equal(h.writes.length, count, 'retry adds no profile, membership, movement or audit writes');
});

test('existing membership preserves saved choices on a retry even when current subject offerings have changed', async () => {
  const h = harness();
  h.profiles.push({ AdmissionNo: reference, ClassName: 'Reception', Status: 'Active', __id: 'TEST-26-0356' });
  const before = clone(h.state.studentMemberships);
  assert.equal((await h.run({ ArmCode: 'DIS', CoreSubjectCodes: 'MAT' })).importResult.Skipped, 1);
  assert.deepEqual(h.state.studentMemberships, before);
  assert.equal(h.writes.length, 0);
});

test('changed class, arm or explicit subjects cannot silently replace an existing membership during profile recovery', async () => {
  for (const patch of [{ ClassCode: 'CRE' }, { ArmCode: 'MER' }, { CoreSubjectCodes: 'ENG' }, { OptionalSubjectCodes: 'ENG' }]) {
    const h = harness();
    await assert.rejects(h.run(patch), error => error.code === 'ACADEMIC_IMPORT_MEMBERSHIP_CONFLICT'
      && /restore the missing pupil profile/.test(error.message));
    assert.equal(h.writes.length, 0);
    assert.equal(h.profiles.length, 0);
  }
});

test('inactive memberships and ambiguous duplicates require review before a profile can be recreated', async () => {
  for (const Status of ['Archived', 'Inactive', 'Withdrawn']) {
    const h = harness({ membership: { Status } });
    await assert.rejects(h.run(), { code: 'ACADEMIC_IMPORT_MEMBERSHIP_CONFLICT' });
    assert.equal(h.writes.length, 0);
  }
  const duplicate = harness();
  duplicate.state.studentMemberships.push(membership({ MembershipId: 'other', RecordId: 'other' }));
  await assert.rejects(duplicate.run(), { code: 'ACADEMIC_DUPLICATE_MEMBERSHIP' });
  assert.equal(duplicate.writes.length, 0);
});

test('missing profile restoration checks revision, classroom scope and document-name collisions', async () => {
  const revision = harness({ membership: { __updateTime: '' } });
  await assert.rejects(revision.run(), { code: 'ACADEMIC_WRITE_CONFLICT' });
  const classroom = harness();
  classroom.state.arms[0].BranchId = 'main';
  await assert.rejects(classroom.run(), { code: 'ACADEMIC_REFERENCE_INVALID' });
  const collision = harness();
  collision.profiles.push({ AdmissionNo: 'DIFFERENT/26/0356', __id: 'TEST-26-0356' });
  await assert.rejects(collision.run(), { code: 'ACADEMIC_IMPORT_STUDENT_ID_CONFLICT' });
  for (const h of [revision, classroom, collision]) assert.equal(h.writes.length, 0);
});

test('concurrent transfer or profile creation aborts recovery atomically', async () => {
  for (const kind of ['membership', 'profile']) {
    const h = harness();
    h.beforeCommit = () => {
      if (kind === 'membership') Object.assign(h.state.studentMemberships[0], { ArmId: 'merit', __updateTime: 'changed' });
      else h.profiles.push({ AdmissionNo: reference, __id: 'TEST-26-0356', DisplayName: 'Concurrent profile' });
    };
    await assert.rejects(h.run(), { code: 'ACADEMIC_WRITE_CONFLICT' });
    assert.equal(h.writes.length, 0);
    assert.equal(h.state.audit.length, 0);
    if (kind === 'membership') assert.equal(h.profiles.length, 0);
    else assert.equal(h.profiles[0].DisplayName, 'Concurrent profile');
  }
});

test('profile recovery cannot recreate occupancy after its destination is concurrently removed', async () => {
  for (const key of ['classes', 'arms']) {
    const h = harness();
    h.beforeCommit = () => h.state[key].splice(0, 1);
    await assert.rejects(h.run(), { code: 'ACADEMIC_WRITE_CONFLICT' });
    assert.equal(h.profiles.length, 0);
    assert.equal(h.writes.length, 0);
  }
});

test('a later invalid row prevents partial restoration and an ordinary new import remains retry-safe', async () => {
  const h = harness();
  await assert.rejects(h.run({}, { Rows: [
    { StudentRef: reference, FirstName: 'Test', Surname: 'Pupil', ClassCode: 'REC' },
    { StudentRef: 'TEST/25/0382', FirstName: 'New', Surname: 'Pupil', ClassCode: 'UNKNOWN' }
  ] }), { code: 'ACADEMIC_IMPORT_REFERENCE_INVALID' });
  assert.equal(h.profiles.length, 0);
  assert.equal(h.writes.length, 0);
  const fresh = harness({ newPupil: true });
  const first = await fresh.run({ ClassCode: 'CRE' });
  assert.equal(first.importResult.Imported, 1);
  assert.equal(first.importResult.ProfilesRestored, 0);
  assert.equal(fresh.state.studentMemberships.length, 1);
  const count = fresh.writes.length;
  assert.equal((await fresh.run({ ClassCode: 'CRE' })).importResult.Skipped, 1);
  assert.equal(fresh.writes.length, count);
});


test('1,000 pupils in bounded batches resume after a lost reply with the same assigned admission numbers', async () => {
  const h = harness({newPupil:true});
  const file = 'a'.repeat(64);
  for (let offset=0; offset<1000; offset+=20) {
    const input = {ImportFileId:file, Offset:offset, Rows:Array.from({length:20}, (_,i)=>({
      FirstName:'Pupil '+(offset+i), Surname:'Example', ClassCode:'REC',
      ...(offset+i === 0 ? {StudentRef:'TEST/26/000150', Gender:'Female', ParentPhone:'08001234567', PreviousSchool:'Example School'} : {})
    }))};
    const result = await h.run({},input);
    assert.equal(result.importResult.Imported,20);
    if (offset===480) {
      const before=h.writes.length;
      const retry=await h.run({},input);
      assert.equal(retry.replayed,true);
      assert.deepEqual(clone(retry.importResult.Generated),clone(result.importResult.Generated));
      assert.equal(h.writes.length,before);
    }
  }
  assert.equal(h.profiles.length,1000);
  assert.equal(new Set(h.profiles.map(p=>p.AdmissionNo)).size,1000);
  assert.equal(h.profiles[1].AdmissionNo,'TEST/26/000151');
  assert.equal(h.profiles[0].ParentPhone,'08001234567');
  assert.equal(h.profiles[0].PreviousSchool,'Example School');
  assert.equal(h.profiles[1].Gender,undefined);
  await assert.rejects(h.run({}, {ImportFileId:file, Offset:1000, Rows:[{FirstName:'X',Surname:'Y',ClassCode:'REC'}]}),/Invalid CSV batch/);
});

test('existing pupil import fills supplied profile gaps and preserves saved values', async () => {
  const h=harness();
  h.profiles.push({AdmissionNo:reference, FirstName:'Test', Surname:'Pupil', Status:'Active', ParentPhone:'08010000000', __id:'TEST-26-0356', __updateTime:'v1'});
  await h.run({ParentPhone:'', PreviousSchool:'Old School', MedicalCondition:'None', StudentLoginPassword:'not-imported'});
  assert.equal(h.profiles[0].ParentPhone,'08010000000');
  assert.equal(h.profiles[0].PreviousSchool,'Old School');
  assert.equal(h.profiles[0].MedicalCondition,'None');
  assert.equal(h.profiles[0].StudentLoginPassword,undefined);
});

test('portal file chooser resumes a 1,000-row pupil file and rejects 1,001 before writing', async () => {
  const admin = await readFile(new URL('../js/admin.js', import.meta.url),'utf8');
  const start = admin.indexOf("  studentImportFile?.addEventListener('change'");
  const end = admin.indexOf("  const armSubjectForm",start);
  const csvParser = admin.slice(admin.indexOf('function parseCsv('),admin.indexOf('async function academicUnzipEntries'));
  const records = Array.from({length:1000},(_,i)=>'First'+i+',Last,REC');
  let contents = ['FirstName,Surname,ClassCode',...records].join('\n'), choose, message, lost = false;
  const saved = new Map(), keys = new Set();
  const file = {size:contents.length,text:async()=>contents};
  const context=vm.createContext({
    crypto:webcrypto, TextEncoder, Uint8Array, clean:value=>String(value??'').trim(),
    studentImportFile:{files:[file],addEventListener:(_name,callback)=>{choose=callback;}},
    studentImportButton:{textContent:'Import'}, setButtonLoading(){},
    studentImportForm:{isConnected:true,elements:{SessionId:{value:'session'},TermId:{value:'term'}}},
    document:{getElementById:()=>({})},window:{DynamaxDialogs:{confirm:async()=>true}},
    ACADEMIC_STUDENT_IMPORT_REQUIRED_COLUMNS:['FirstName','Surname','ClassCode'],
    selectedBranchId:scope.BranchId, academicManagementFilters:{section:'primary'},
    setStatus:(_element,text)=>{message=text;},renderAcademicManagement:(_data,text)=>{message=text;},
    academicManagementRequest:async(action,payload)=>{
      if(action==='bootstrap') return {};
      assert.equal(action,'bulkImportAcademicStudentMemberships');
      assert.ok(payload.Rows.length<=20); keys.add(payload.ImportFileId);
      const id=payload.ImportFileId+payload.Offset;
      if(!saved.has(id)) saved.set(id,payload.Rows.length);
      if(!lost && payload.Offset===480) {lost=true;throw Error('Lost reply');}
      return {importResult:{Imported:saved.get(id),Skipped:0}};
    }
  });
  vm.runInContext(csvParser+admin.slice(start,end),context);
  await choose();
  assert.match(message,/480 of 1000 pupils confirmed/);
  await choose();
  assert.match(message,/1000 memberships imported/);
  assert.equal(keys.size,1);
  assert.equal([...saved.values()].reduce((sum,n)=>sum+n,0),1000);
  contents += '\nToo,Many,REC';
  await choose();
  assert.match(message,/1 to 1,000 pupils/);
  assert.equal(saved.size,50);
});

test('class download and upload fill gaps on the original pupil and retain placement, saved details and history',async () => {
  const h=harness();
  const original=clone(h.state.studentMemberships[0]);
  h.profiles.push({AdmissionNo:reference,FirstName:'Ada',Surname:'Bello',ParentPhone:'+2348000000000',MedicalCondition:'None',
    DateOfBirth:'06/01/2015',ParentLoginCode:'private',ActiveRosterExcluded:false,__id:'TEST-26-0356',__updateTime:'v1'});
  h.state.studentMemberships.push(membership({ClassId:'creche',StudentRef:'OTHER-CLASS',MembershipId:'other'}),
    membership({Status:'Withdrawn',StudentRef:'INACTIVE',MembershipId:'old'}),membership({TermId:'past',StudentRef:'OLD-TERM',MembershipId:'past'}));
  const response=await h.exportClass();
  assert.equal(response.profileRows.length,1);
  const row=clone(response.profileRows[0]);
  assert.deepEqual([row.StudentRef,row.FirstName,row.Surname,row.ClassCode,row.ArmCode,row.ParentPhone,row.MedicalCondition,row.PreviousSchool],
    [reference,'Ada','Bello','REC','DIS','+2348000000000','None','']);
  assert.equal(row.ParentLoginCode,undefined);
  assert.equal(h.writes.length,0);
  await h.run({...row,PreviousSchool:'Example Primary',MiddleName:'Grace'});
  assert.equal(h.profiles.length,1);
  assert.equal(h.profiles[0].PreviousSchool,'Example Primary');
  assert.equal(h.profiles[0].MiddleName,'Grace');
  assert.equal(h.profiles[0].ParentPhone,row.ParentPhone);
  assert.deepEqual(h.state.studentMemberships[0],original);
  const changes=h.writes.length;
  await h.run({...row,PreviousSchool:'Example Primary',MiddleName:'Grace'});
  assert.equal(h.writes.length,changes);
  await assert.rejects(h.run({...row,StudentRef:'OTHER-ID'}),/no longer matches/);
  await assert.rejects(h.exportClass({}, {...actor,role:'Teacher'}));
  await assert.rejects(h.exportClass({}, {...actor,allowedSections:['academics']}));
  assert.equal(h.profiles.length,1);
});

test('prefilled class CSV isolates the chosen arm and includes unassigned pupils in All arms', async () => {
  const h = harness();
  h.state.studentMemberships.push(membership({StudentRef:'MERIT-PUPIL',ArmId:'merit',MembershipId:'m2'}),
    membership({StudentRef:'UNASSIGNED',ArmId:'',MembershipId:'m3'}));
  h.state.arms.push({...scope,ClassId:'creche',ArmId:'other',Status:'Active'},
    {...scope,ClassId:'reception',ArmId:'archived',Status:'Archived'});
  const refs = async armId => Array.from((await h.exportClass({ArmId:armId})).profileRows, row => row.StudentRef).sort();
  assert.deepEqual(await refs('distinction'),[reference]);
  assert.deepEqual(await refs('merit'),['MERIT-PUPIL']);
  assert.deepEqual(await refs(''),['MERIT-PUPIL', reference, 'UNASSIGNED'].sort());
  for (const arm of ['other','archived','unknown']) await assert.rejects(refs(arm),/arm/i);
});

test('class download button writes re-importable CSV and splits larger rosters at 1,000 rows', async () => {
  const admin = await readFile(new URL('../js/admin.js',import.meta.url),'utf8');
  const source = admin.slice(admin.indexOf('  const csvParts = studentImportForm?'),admin.indexOf("  studentImportButton?.addEventListener('click'"));
  const files=[], buttons=[], names=[], requests=[];
  let listener, change;
  const armSelect={value:'',selectedOptions:[],set innerHTML(markup){this.optionsMarkup=markup;this.value='';}};
  const button={addEventListener:(_event,fn)=>{listener=fn;},isConnected:true};
  const parts={replaceChildren:()=>{buttons.length=0;},append:b=>buttons.push(b)};
  const form={isConnected:true,dataset:{allArms:'true'},addEventListener:(_event,fn)=>{change=fn;},querySelector:key=>key.includes('parts')?parts:button,
    elements:{ExportArmId:armSelect,SessionId:{value:'session'},TermId:{value:'term'},ExportClassId:{value:'reception',selectedOptions:[{textContent:'Reception'}]}}};
  const h=harness();
  h.profiles.push({AdmissionNo:reference,FirstName:'Ada',Surname:'Bello',ParentPhone:'+2348123456789',ResidentialAddress:'20, School Road',
    __id:'TEST-26-0356',__updateTime:'v1'});
  let {profileRows}=await h.exportClass();
  const context=vm.createContext({studentImportForm:form,selectedBranchId:'main',academicManagementFilters:{section:'primary'},
    academicManagementData:{sessions:[],terms:[],arms:h.state.arms},academicIsActive:arm=>arm.Status==='Active',
    academicSelectOptions:(arms,_selected,label,placeholder)=>[placeholder,...arms.map(label)].join('|'),academicLabel:(_rows,id)=>id,document:{getElementById:()=>({}),createElement:()=>({})},
    setButtonLoading(){},setStatus(){}, clean:v=>String(v??'').trim(),academicManagementRequest:async(_action,params)=>{requests.push(params);return {profileRows};},
    downloadCsvFile:(name,contents)=>{names.push(name);files.push(contents);}});
  vm.runInContext(admin.slice(admin.indexOf('function academicProfileCsvArms'),admin.indexOf('function academicStudentWorkspace'))+admin.slice(admin.indexOf('const ACADEMIC_IMPORT_PROFILE_FIELDS'),admin.indexOf('function academicStudentMembershipImportRows'))
    +admin.slice(admin.indexOf('function csvCell('),admin.indexOf('\n}',admin.indexOf('function csvCell('))+2)
    +admin.slice(admin.indexOf('function parseCsv('),admin.indexOf('async function academicUnzipEntries'))+source,context);
  await listener({currentTarget:button});
  assert.equal(armSelect.optionsMarkup,'All arms|Distinction|Merit');
  assert.equal(requests[0].ArmId,'');
  assert.match(names[0],/Reception-+All-arms/);
  const [row]=context.parseCsv(files[0],true);
  assert.deepEqual([row.StudentRef,row.ClassCode,row.ArmCode,row.PreviousSchool,row.ResidentialAddress],[reference,'REC','DIS','','20, School Road']);
  assert.equal(row.ParentPhone,"'+2348123456789");
  await h.run({...row,PreviousSchool:'New school'});
  assert.equal(h.profiles[0].ParentPhone,'+2348123456789');
  assert.equal(h.profiles[0].PreviousSchool,'New school');
  profileRows=Array.from({length:1001},(_,i)=>({...row,StudentRef:'TEST/'+i}));
  await listener({currentTarget:button});
  assert.equal(buttons.length,2);
  buttons.forEach(b=>b.onclick());
  assert.deepEqual(files.slice(1).map(file=>context.parseCsv(file,true).length),[1000,1]);
  armSelect.value='distinction';
  armSelect.selectedOptions=[{textContent:'Distinction'}];
  change({target:{name:'ExportArmId'}});
  assert.equal(buttons.length,0);
  profileRows=(await h.exportClass({ArmId:'distinction'})).profileRows;
  await listener({currentTarget:button});
  assert.equal(requests.at(-1).ArmId,'distinction');
  assert.match(names.at(-1),/Reception-+Distinction/);
  form.elements.ExportClassId.value='creche';
  change({target:{name:'ExportClassId'}});
  assert.equal(armSelect.value,'');
  assert.equal(armSelect.optionsMarkup,'All arms');
  assert.equal(armSelect.disabled,true);
});


test('a form teacher can fill profile gaps for their own arm only, with allocation and placement checked on save and retry', async () => {
  const h = harness();
  const teacher = {...actor,role:'Teacher',username:'teacher-1',allowedSections:['academics']};
  const target = {ClassId:'reception',ArmId:'distinction',ImportFileId:'a'.repeat(64)};
  const allocation = {...scope,...period,...target,TeacherUsername:teacher.username,AllocationRole:'Form Teacher',
    RecordId:'teacher-allocation',Status:'Active',__updateTime:'assignment-1'};
  h.state.teacherAllocations.push(allocation);
  h.profiles.push({AdmissionNo:reference,FirstName:'Test',Surname:'Pupil',ParentName:'Original',__id:'TEST-26-0356',__updateTime:'p1'});
  const [downloaded] = (await h.exportClass(target,teacher)).profileRows;
  const edited = {...downloaded,PreviousSchool:'Nursery A',ParentName:'Replaced'};
  await assert.rejects(h.exportClass({},teacher), /Only an administrator/);
  await assert.rejects(h.exportClass({...target,ArmId:'merit'},teacher), /assigned to you/);
  await assert.rejects(h.exportClass(target,{...teacher,username:'subject-teacher'}), /assigned to you/);
  await assert.rejects(h.run({...edited,StudentRef:'OTHER'},target,teacher), /outside the selected register/);
  await assert.rejects(h.run({...edited,StudentRef:''},target,teacher), /keep each admission number/);
  await assert.rejects(h.run({...edited,ArmCode:'MER'},target,teacher), /outside the selected register/);
  assert.equal(h.writes.length,0);
  const first=await h.run(edited,target,teacher);
  assert.equal(first.importResult.ProfilesFilled,1);
  assert.equal(h.profiles[0].PreviousSchool,'Nursery A');
  assert.equal(h.profiles[0].ParentName,'Original');
  const count=h.writes.length;
  assert.equal((await h.run(edited,target,teacher)).replayed,true);
  assert.equal(h.writes.length,count);
  const current=h.state.teacherAllocations[0];
  current.AllocationRole='Subject Teacher';
  await assert.rejects(h.run(edited,target,teacher), /assigned to you/);
  for(const role of ['Subject Teacher','Assistant Teacher']) {
    current.AllocationRole=role;
    await assert.rejects(h.exportClass(target,teacher),/assigned to you/);
  }
  current.AllocationRole='Form Teacher';
  h.beforeCommit=()=>{ h.state.studentMemberships[0].__updateTime='transferred'; };
  await assert.rejects(h.run({...edited,CityArea:'Area 1'},{...target,ImportFileId:'b'.repeat(64)},teacher));
  assert.equal(h.profiles[0].CityArea,undefined);
});

test('all-arms downloads require an actual administrator even with a full academics module grant',async()=>{
  const h=harness();
  for(const role of ['Admin','Super Admin']) assert.equal((await h.exportClass({}, {...actor,role})).profileRows.length,1);
  for(const role of ['ICT','Principal','Admissions Officer','Teacher'])
    await assert.rejects(h.exportClass({}, {...actor,role,fullAccessModules:['academics']}), /Only an administrator/);
});
