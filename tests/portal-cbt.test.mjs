import test from 'node:test';
import assert from 'node:assert/strict';
import { CBT, createPortalCbtService, portalCbtScope, cbtHash, encodeExamRecord, decodeExamRecord } from '../functions/lib/portal-cbt.js';
import { normalizeQuestions, normalizeAnswers, markAnswers } from '../functions/lib/portal-cbt-model.js';
import { objectToFirestoreFields, firestoreDocumentToObject, buildStructuredQuery } from '../functions/lib/firestore.js';
import { verifyAcademicCbtScoreSignature, academicCbtScoreBatchDigest } from '../functions/lib/academic-management.js';
import { onRequestPost as publicApi } from '../functions/api/portal-cbt.js';
import { hashStudentPassword, studentLoginCredentialCollection, studentLoginCredentialId } from '../functions/lib/student-login-credentials.js';
import { academicCbtPaperDigest } from '../functions/lib/academic-cbt-papers.js';

const actor = { username: 'reviewer', role: 'ICT', edition: 'school', allowedSections: ['academics', 'applications'], schoolSectionAccess: 'All' };
const scope = { Audience: 'applicant', BranchId: 'main', SchoolSection: 'secondary' };
const source = 'schoolBranches/main/sections/secondary/applications';
const client = 'browser_tab_123456789';
const questions = [
  { Prompt: '2 + 2?', Options: ['3', '4'], AnswerKey: 'B', MaximumScore: 60 },
  { Prompt: 'Explain your answer.', QuestionType: 'extended', MaximumScore: 40 }
];

function fixture(overrides = {}) {
  let revision = 0, now = Date.parse('2026-10-24T09:00:00Z');
  const db = new Map(), events = [];
  const env = { ORGANISATION_EDITION: 'school', DYNAMAX_WORKSPACE_ID: 'school-a', STAFF_SESSION_SECRET: 'fixture-secret-never-for-production' };
  const objects = new Map();
  env.DYNAMAX_DOCUMENTS = { delete: async key => objects.delete(key), put: async (key, bytes) => { objects.set(key, bytes.slice()); return { etag: 'test' }; }, get: async key => objects.has(key) ? { arrayBuffer: async () => objects.get(key).buffer } : null };
  const put = (path, id, data) => {
    const row = firestoreDocumentToObject({ fields: objectToFirestoreFields(data), name: `${path}/${id}`, updateTime: `r${++revision}` });
    db.set(`${path}/${id}`, row); return row;
  };
  const get = async (_env, path, id) => structuredClone(db.get(`${path}/${id}`) || null);
  const list = path => [...db.entries()].filter(([key]) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/')).map(([, row]) => structuredClone(row));
  const query = async (_env, path, opts) => {
    buildStructuredQuery(path, opts); // Validate production operator syntax too.
    return list(path).filter(row => opts.filters.every(filter => {
      const value = filter.field.split('.').reduce((value, key) => value?.[key], row);
      return filter.op === 'in' ? filter.value.includes(value) : value === filter.value;
    }));
  };
  let conflictNext = false;
  const commit = async (_env, writes) => {
    if (conflictNext) { conflictNext = false; throw Object.assign(new Error('Retry conflict'), { status: 409 }); }
    for (const write of writes) {
      const old = db.get(`${write.collectionPath}/${write.documentId}`);
      if ((write.exists === false && old) || (write.updateTime && write.updateTime !== old?.__updateTime)) throw Object.assign(new Error('Write conflict'), { status: 409 });
      assert.ok(write.exists === false || write.updateTime, 'Every mutation must be conditional');
    }
    writes.forEach(write => {
      const key = `${write.collectionPath}/${write.documentId}`, previous = db.get(key);
      events.push(structuredClone(write)); put(write.collectionPath, write.documentId, write.data);
      if (write.updateMask) {
        const merged = { ...previous, ...db.get(key) };
        for (const field of write.updateMask) if (!Object.hasOwn(write.data, field)) delete merged[field];
        db.set(key, merged);
      }
    });
  };
  put('settings', 'schoolProfile', { SchoolName: 'Fixture School', EntranceExamSubjects: [{ id: 'logic', name: 'Logic', maxScore: 100 }] });
  put(source, 'app-1', { ApplicationReference: 'APP/001', ApplicantName: 'Candidate One', AcademicSession: '2026/2027', Term: 'First Term', ClassApplyingFor: 'Grade 7', BranchId: 'main', SchoolSection: 'secondary', PaymentRef: 'keep-payment', AdmissionHistory: 'keep-history' });
  put(source, 'app-2', { ApplicationReference: 'APP/002', ApplicantName: 'Candidate Two', AcademicSession: '2026/2027', Term: 'First Term', ClassApplyingFor: 'Grade 7', BranchId: 'main', SchoolSection: 'secondary' });
  const dependencies = { get, query, commit, now: () => now,
    studentQuery: async (_env, _collection, options) => list('students').filter(row => options.filters.every(filter => row[filter.field] === filter.value)).map(row => ({ ...row, __scopePath: 'students' })),
    schoolRows: async (_env, collection) => list(collection === 'applications' ? source : 'students').map(row => ({ ...row, __scopePath: collection === 'applications' ? source : 'students' })), ...overrides };
  const service = createPortalCbtService(env, actor, dependencies);
  const publicService = createPortalCbtService(env, null, dependencies);
  const create = extra => service.create({ ...scope, AcademicSession: '2026/2027', Term: 'First Term', ClassName: 'Grade 7', SubjectId: 'logic', Questions: questions,
    StartsAt: '2026-10-24T09:00:00Z', EndsAt: '2026-10-24T10:00:00Z', DurationMinutes: 30, ...extra });
  async function ready(delivery = 'online') {
    const created = await create();
    await service.enroll({ TestId: created.TestId, References: ['APP/001', 'APP/002'], Delivery: delivery });
    const cards = await service.cards(created);
    await service.schedule(created);
    return { ...created, card: cards.cards[0], cards: cards.cards };
  }
  async function login(ready, extra = {}) { return publicService.login({ TestId: ready.TestId, Reference: ready.card.Reference, Password: ready.card.Password, ClientId: client, ...extra }); }
  async function action(login, action, extra = {}) {
    const result = await publicService.candidateAction({ CandidateId: login.CandidateId, ClientId: client, action, BaseVersion: login.savedVersion || 0, ...extra }, login.session);
    login.savedVersion = result.attempt.SaveVersion;
    return result;
  }
  return { service, publicService, env, db, objects, events, put, get, create, ready, login, action, dependencies,
    conflict: () => { conflictNext = true; }, advance: milliseconds => { now += milliseconds; }, now: () => now };
}

const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLCkAAAAASUVORK5CYII=';
const paperInput = () => ({ ContentMode: 'document', MaximumScore: 100, NumberOfQuestions: 2, OptionCount: 4, AnswerKey: 'B, D',
  Paper: { PreviewConfirmed: true, Source: { FileName: 'mathematics.pdf', FileBase64: btoa('%PDF-1.7 synthetic') }, Pages: [{ FileName: 'page-1.png', FileBase64: tinyPng }] } });

test('an unused scheduled exam can be corrected after sign-in, but starting protects its paper and register', async () => {
  const f = fixture(), test = await f.ready(), login = await f.login(test);
  const { test: original, candidates } = await f.service.details(test);
  const edited = { ...original, Title: 'Corrected logic', DurationMinutes: 20, Questions: [{ ...original.Questions[0], AnswerKey: 'A' }, original.Questions[1]] };
  await f.service.editScheduled(edited);
  const current = await f.service.details(test);
  assert.equal(current.test.Title, edited.Title); assert.equal(current.test.DurationMinutes, 20); assert.equal(current.test.Questions[0].AnswerKey, 'A');
  assert.deepEqual(current.candidates, candidates); assert.equal(current.test.Status, 'Scheduled');
  await assert.rejects(f.service.deleteScheduled(original), /changed/);
  await f.action(login, 'start');
  const locked = (await f.service.details(test)).test;
  assert.match(locked.ScheduledChangeBlock, /already started/);
  await assert.rejects(f.service.editScheduled(locked), /already started/);
  await assert.rejects(f.service.deleteScheduled(locked), /already started/);
});

test('deleting an unused test retires its link and allows a clean replacement for the same assessment', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  const original = (await f.service.details(ready)).test;
  await f.service.deleteScheduled(original); const events = f.events.length;
  await f.service.deleteScheduled(original); assert.equal(f.events.length, events);
  assert.deepEqual((await f.service.state(scope)).tests, []);
  const replacement = await f.create();
  assert.notEqual(replacement.TestId, ready.TestId);
  assert.equal((await f.service.details(replacement)).candidates.length, 0);
  await assert.rejects(f.login(ready), /not available/);
  await assert.rejects(f.action(login, 'start'), /not available/);
});

test('an issued offline package protects the scheduled exam even before results arrive', async () => {
  const f = fixture(), ready = await f.ready('offline');
  await f.service.offlinePackage({ ...ready, ServerId: 'a'.repeat(64) });
  const locked = (await f.service.details(ready)).test;
  await assert.rejects(f.service.deleteScheduled(locked), /server has already collected/);
  await assert.rejects(f.service.editScheduled(locked), /server has already collected/);
});

test('a concurrent first start and deletion cannot both succeed', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  const exam = (await f.service.details(ready)).test;
  const [start, removal] = await Promise.allSettled([f.action(login, 'start'), f.service.deleteScheduled(exam)]);
  assert.equal([start, removal].filter(result => result.status === 'fulfilled').length, 1);
  const row = await f.get(null, CBT.candidates, login.CandidateId);
  if (start.status === 'fulfilled') {
    assert.equal(row.Status, 'In progress'); assert.equal((await f.service.details(ready)).test.Status, 'Scheduled');
  } else {
    assert.equal(row.Status, 'Ready'); await assert.rejects(f.service.details(ready), /not available/);
  }
});

test('document papers stay private until an active sitting and offline receives the same verified pages', async () => {
  const f = fixture(), created = await f.create(paperInput());
  await f.service.enroll({ ...created, References: ['APP/001'], Delivery: 'online' });
  await f.service.enroll({ ...created, References: ['APP/002'], Delivery: 'offline' });
  await f.service.schedule(created);
  const cards = (await f.service.cards(created)).cards;
  const ready = { ...created, card: cards.find(row => row.Delivery === 'online') }, login = await f.login(ready);
  const request = { CandidateId: login.CandidateId, ClientId: client, PageIndex: 0 };
  await assert.rejects(f.publicService.paperPage(request, login.session), /Start the examination/);
  await f.action(login, 'start');
  assert.equal((await f.publicService.paperPage(request, login.session)).page.FileBase64, tinyPng);
  await assert.rejects(f.publicService.paperPage(request, 'wrong-cookie'));
  await assert.rejects(f.publicService.paperPage({ ...request, PageIndex: 99 }, login.session));
  const state = await f.service.state(scope), details = await f.service.details(created);
  assert.ok(!JSON.stringify([state, details]).includes('private-portal-cbt'));
  const packet = (await f.service.offlinePackage({ ...created, ServerId: 'a'.repeat(64) })).package;
  assert.equal(packet.ContentMode, 'document'); assert.equal(packet.PaperPages[0].FileBase64, tinyPng);
  await f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: 'B', Q2: 'D' } });
  await assert.rejects(f.publicService.paperPage(request, login.session), /Start the examination/);
  assert.equal((await f.service.review({ ...created, CandidateId: login.CandidateId })).candidate.RawScore, 100);
  const before = f.objects.size;
  await assert.rejects(f.create(paperInput()), /already has a register/); assert.equal(f.objects.size, before);
});

test('document validation rejects missing previews, answer keys, wrong types and damaged pages without a saved test', async () => {
  for (const change of [p => p.Paper.PreviewConfirmed = false, p => p.AnswerKey = 'B', p => p.Paper.Source.FileName = 'bad.exe',
    p => p.Paper.Pages = [], p => p.Paper.Pages[0].FileBase64 = btoa('not png'), p => p.MaximumScore = 50]) {
    const f = fixture(), input = paperInput(); change(input);
    await assert.rejects(f.create(input)); assert.equal((await f.service.state(scope)).tests.length, 0);
  }
  const f = fixture(), input = paperInput(); input.Paper.Source = { FileName: 'paper.docx', FileBase64: btoa('PK\x03\x04fixture') };
  const created = await f.create(input);
  const details = await f.service.details(created);
  assert.equal(details.test.Paper.FileName, 'paper.docx');
  const pageKey = [...f.objects.keys()].find(key => key.includes('/page-'));
  f.objects.set(pageKey, new TextEncoder().encode('damaged'));
  await assert.rejects(f.service.paperPage({ ...created, PageIndex: 0 }), /integrity/);
});

test('school-specific subjects and role, branch and section isolation are enforced', async () => {
  const f = fixture(); const state = await f.service.state(scope);
  assert.deepEqual(state.subjects.map(row => row.name), ['Logic']);
  for (const user of [{ ...actor, branchId: 'other' }, { ...actor, schoolSectionAccess: 'Primary' }, { ...actor, role: 'Accounts Officer' }, { ...actor, subscriptionActive: false }]) {
    assert.throws(() => portalCbtScope(f.env, user, scope));
  }
  await assert.rejects(f.create({ SubjectId: 'english' }), /configured entrance/);
  assert.equal(portalCbtScope(f.env, { ...actor, role: 'Admissions Officer', allowedSections: ['admissions'] }, scope).BranchId, 'main');
});

test('ready/finished status reads and fresh active leases do not cause unnecessary writes', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  const count = f.events.length;
  await f.action(login, 'session'); assert.equal(f.events.length, count);
  await f.action(login, 'start'); const started = f.events.length;
  await f.action(login, 'session'); assert.equal(f.events.length, started);
  f.advance(30000); await f.action(login, 'session'); assert.ok(f.events.length > started);
  await f.action(login, 'submit', { SaveVersion: 1, Answers: {} });
  const submitted = f.events.length;
  await f.action(login, 'session'); await f.action(login, 'session');
  assert.equal(f.events.length, submitted);
});

test('published tests freeze questions and candidate list; duplicate subject tests cannot replace attempts', async () => {
  const f = fixture(), ready = await f.ready();
  await assert.rejects(f.create(), /already has a register/);
  await assert.rejects(f.service.enroll({ ...ready, References: ['APP/002'], Delivery: 'online' }), /before opening/);
  assert.equal((await f.service.details(ready)).candidates.length, 2);
});

test('register is idempotent and does not change a previously assigned delivery mode', async () => {
  const f = fixture(), created = await f.create();
  await f.service.enroll({ ...created, References: ['APP/001'], Delivery: 'offline' });
  const replay = await f.service.enroll({ ...created, References: ['APP/001'], Delivery: 'offline' }); assert.equal(replay.added, 0);
  await assert.rejects(f.service.enroll({ ...created, References: ['APP/001'], Delivery: 'online' }), /already assigned/);
  await assert.rejects(f.service.enroll({ ...created, References: ['not-in-class'], Delivery: 'online' }), /uniquely verified/);
});

test('before start no questions or answer keys leak; only assigned online candidates can authenticate', async () => {
  const f = fixture(), ready = await f.ready();
  await assert.rejects(f.login(ready, { Password: 'wrong-password' }), /incorrect/);
  const login = await f.login(ready);
  assert.deepEqual(login.attempt.Questions, []);
  assert.equal(JSON.stringify(login).includes('AnswerKey'), false);
  const started = await f.action(login, 'start');
  assert.equal(started.attempt.Questions.length, 2);
  assert.equal(JSON.stringify(started).includes('AnswerKey'), false);
  const offline = fixture(), offReady = await offline.ready('offline');
  await assert.rejects(offline.login(offReady), /incorrect/);
});

test('answers preserve text, leading zeros and whitespace through the real database encoder', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  await f.action(login, 'start');
  await f.action(login, 'save', { SaveVersion: 1, Answers: { Q1: 'B', Q2: ' 0012\n' } });
  const resumed = await f.action(login, 'session');
  assert.equal(resumed.attempt.Answers.Q2, ' 0012\n');
  assert.equal(resumed.attempt.Questions[0].Options[0].Text, '3');
  const encoded = encodeExamRecord({ Answers: { Q1: '0012' } });
  assert.deepEqual(decodeExamRecord(encoded).Answers, { Q1: '0012' });
});

test('server timer cannot be reset by start/resume, and late answer packets are never accepted', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  const started = await f.action(login, 'start');
  f.advance(60000);
  const resumed = await f.action(login, 'start'); assert.equal(resumed.attempt.ExpiresAt, started.attempt.ExpiresAt);
  await f.action(login, 'save', { SaveVersion: 1, Answers: { Q1: 'B' } });
  f.advance(30 * 60000);
  const ended = await f.action(login, 'submit', { SaveVersion: 2, Answers: { Q1: 'A', Q2: 'too late' } });
  assert.equal(ended.attempt.Status, 'Submitted');
  const review = await f.service.review({ ...ready, CandidateId: login.CandidateId });
  assert.deepEqual(review.Answers, { Q1: 'B' }); assert.equal(review.candidate.RawScore, 60);
});

test('individual extensions outlast the shared window, survive autosave conflicts and never duplicate on retry', async () => {
  const f = fixture(), paper = await f.ready(), login = await f.login(paper);
  const other = await f.login({ ...paper, card: paper.cards[1] });
  const original = (await f.action(login, 'start')).attempt;
  await f.action(other, 'start');
  const person = { TestId: paper.TestId, CandidateId: login.CandidateId };
  const change = { ...person, PreviousExpiresAt: original.ExpiresAt, ExpiresAt: '2026-10-24T11:01:13+01:00' };
  await f.action(login, 'save', { SaveVersion: 1, Answers: { Q1: 'B', Q2: ' 0012 ' } });
  await assert.rejects(f.service.extendTime({ ...change, CandidateId: 'a'.repeat(64) }), /not in this test/);
  const restricted = createPortalCbtService(f.env, { ...actor, schoolSectionAccess: 'primary' }, f.dependencies);
  await assert.rejects(restricted.extendTime(change), /not assigned/);
  await assert.rejects(f.service.extendTime({ ...change, ExpiresAt: original.ExpiresAt }), /later than/);
  f.conflict();
  await Promise.all([f.service.extendTime(change), f.service.extendTime(change)]);
  assert.equal(f.events.filter(e => e.data.Action === 'EXTEND_CANDIDATE_TIME').length, 1);
  assert.equal((await f.service.details(paper)).test.EndsAt, '2026-10-24T10:00:00.000Z');
  assert.equal((await f.action(other, 'session')).attempt.ExpiresAt, original.ExpiresAt);
  await assert.rejects(f.service.extendTime({ ...change, ExpiresAt: '2026-10-24T11:05:00Z' }), /deadline changed/);
  f.advance(30 * 60000);
  const stale = await f.action(login, 'submit', { SaveVersion: 2, ExpectedExpiresAt: original.ExpiresAt, Answers: { Q1: 'B', Q2: ' 0012 ' } });
  assert.equal(stale.attempt.Status, 'In progress');
  assert.deepEqual(stale.attempt.Answers, { Q1:'B', Q2:' 0012 ' });
  assert.equal(stale.attempt.AttemptId, original.AttemptId);
  assert.equal((await f.action(other, 'session')).attempt.TimedOut, true);
  f.advance(30 * 60000);
  assert.equal((await f.action(login, 'session')).attempt.Status, 'In progress');
  await f.action(login, 'submit', { SaveVersion:3, ExpectedExpiresAt:stale.attempt.ExpiresAt, Answers: stale.attempt.Answers });
  await assert.rejects(f.service.extendTime({ ...change, PreviousExpiresAt:stale.attempt.ExpiresAt, ExpiresAt:'2026-10-24T12:00:00Z' }), /timer-submitted/);
});

test('reopening a timed-out paper retains its saved answers and attempt ID while removing provisional marks', async () => {
  const f = fixture(), paper = await f.ready(), login = await f.login(paper);
  const original = (await f.action(login, 'start')).attempt;
  const answers = { Q1:'B', Q2:' 0012 ' };
  await f.action(login, 'save', { SaveVersion:1, Answers:answers });
  f.advance(61 * 60000);
  assert.equal((await f.action(login, 'session')).attempt.TimedOut, true);
  const person = { TestId:paper.TestId, CandidateId:login.CandidateId };
  const change = { ...person, PreviousExpiresAt:original.ExpiresAt, ExpiresAt:'2026-10-24T10:10:00Z' };
  assert.equal((await f.service.details(paper)).candidates.find(row=>row.CandidateId===login.CandidateId).CanExtendTime,true);
  await assert.rejects(f.service.extendTime({ ...change, ExpiresAt:'2026-10-24T09:50:00Z' }), /future/);
  await f.service.extendTime(change);
  const {attempt} = await f.action(login, 'session');
  assert.equal(attempt.Status, 'In progress'); assert.equal(attempt.AttemptId, original.AttemptId);
  assert.deepEqual(attempt.Answers,answers); assert.equal(attempt.SaveVersion,1);
  const raw = await f.get(null,CBT.candidates,login.CandidateId);
  for (const field of ['SubmittedAt','TimedOut','RawScore','QuestionMarks','NeedsMarking']) assert.equal(Object.hasOwn(raw,field),false);
  await f.action(login, 'save', { SaveVersion:2, Answers:{Q1:'B',Q2:'Updated answer'} });
  f.advance(10*60000);
  assert.equal((await f.action(login,'session')).attempt.TimedOut,true);
  const review=await f.service.review(person);
  assert.equal(review.Answers.Q2,'Updated answer');
  await f.service.approve({ ...person, Revision:review.candidate.Revision, Marks:{Q2:35} });
  await assert.rejects(f.service.extendTime({...change,PreviousExpiresAt:attempt.ExpiresAt,ExpiresAt:'2026-10-24T12:00:00Z'}),/timer-submitted/);
});

test('schedule opening and closing are enforced on the server', async () => {
  const f = fixture(); const ready = await f.ready(); const login = await f.login(ready);
  f.advance(-60000); await assert.rejects(f.action(login, 'start'), /not started/);
  f.advance(62 * 60000); await assert.rejects(f.action(login, 'start'), /window has closed/);
});

test('stale versions and conflicting tabs cannot replace or submit newer answers', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  await f.action(login, 'start');
  await f.action(login, 'save', { SaveVersion: 2, Answers: { Q1: 'B' } });
  await assert.rejects(f.action(login, 'save', { SaveVersion: 1, Answers: { Q1: 'A' } }), /Newer answers/);
  await assert.rejects(f.action(login, 'save', { SaveVersion: 2, Answers: { Q1: 'A' } }), /Newer answers/);
  await assert.rejects(f.action(login, 'save', { BaseVersion: 0, SaveVersion: 99, Answers: { Q1: 'A' } }), /Newer answers/);
  await assert.rejects(f.action(login, 'submit', { BaseVersion: 0, SaveVersion: 99, Answers: { Q1: 'A' } }), /Newer answers/);
  await f.action(login, 'save', { BaseVersion: 0, SaveVersion: 2, Answers: { Q1: 'B' } }); // Safe exact replay after a lost response.
  await assert.rejects(f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: 'A' } }), /Newer answers/);
  await assert.rejects(f.publicService.candidateAction({ CandidateId: login.CandidateId, ClientId: 'wrong-tab', action: 'session' }, login.session), /Sign in/);
  await assert.rejects(f.login(ready, { ClientId: 'different_tab_123456' }), /another browser/);
  assert.equal((await f.action(login, 'session')).attempt.Answers.Q1, 'B');
});

test('cross-candidate cookies and other-school test IDs cannot read any answers', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  await assert.rejects(f.action({ ...login, CandidateId: ready.cards[1].CandidateId }, 'session'), /Sign in/);
  const other = createPortalCbtService({ ...f.env, DYNAMAX_WORKSPACE_ID: 'school-b' }, null, f.dependencies);
  await assert.rejects(other.login({ ...ready, Reference: ready.card.Reference, Password: ready.card.Password, ClientId: client }), /not available/);
});

test('submission is idempotent, written answers need review, then only the application receives the score', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  await f.action(login, 'start');
  await f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: 'B', Q2: 'Because 2 pairs have 4 items.' }, RawScore: 10000 });
  await f.action(login, 'submit', { SaveVersion: 2, Answers: { Q1: 'A' } });
  const review = await f.service.review({ ...ready, CandidateId: login.CandidateId });
  assert.equal(review.candidate.NeedsMarking, true);
  await assert.rejects(f.service.approve({ ...ready, CandidateId: login.CandidateId, Revision: review.candidate.Revision, Marks: {} }), /Mark every/);
  await f.service.approve({ ...ready, CandidateId: login.CandidateId, Revision: review.candidate.Revision, Marks: { Q2: 30 } });
  f.db.get(`${source}/app-1`).CustomOriginalText = ' 0012\n';
  f.conflict(); const posted = await f.service.post({ ...ready, CandidateId: login.CandidateId }); assert.equal(posted.ok, true);
  const app = await f.get(null, source, 'app-1');
  assert.equal(app.EntranceSubjectScores[0].score, 90); assert.equal(app.PaymentRef, 'keep-payment'); assert.equal(app.AdmissionHistory, 'keep-history');
  assert.equal(app.CustomOriginalText, ' 0012\n');
  const applicationWrite = f.events.find(write => write.collectionPath === source);
  assert.ok(applicationWrite.updateMask.includes('EntranceSubjectScores'));
  assert.equal(Object.hasOwn(applicationWrite.data, 'PaymentRef'), false);
  assert.equal([...f.db.keys()].some(key => key.startsWith('academicStudentScores/')), false);
  const repeat = await f.service.post({ ...ready, CandidateId: login.CandidateId }); assert.match(repeat.message, /Already recorded/);
});

test('an existing entrance score including zero is always preserved', async () => {
  const f = fixture(), ready = await f.ready(), login = await f.login(ready);
  await f.action(login, 'start'); await f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: 'B' } });
  const r = await f.service.review({ ...ready, CandidateId: login.CandidateId });
  await f.service.approve({ ...ready, CandidateId: login.CandidateId, Revision: r.candidate.Revision });
  f.put(source, 'app-1', { ...await f.get(null, source, 'app-1'), EntranceSubjectScores: [{ id: 'logic', name: 'Logic', maxScore: 100, score: 0 }] });
  const result = await f.service.post({ ...ready, CandidateId: login.CandidateId }); assert.match(result.message, /preserved/);
  assert.equal((await f.get(null, source, 'app-1')).EntranceSubjectScores[0].score, 0);
});

test('offline package is reserved to one server; uploads are isolated per applicant and safe to retry', async () => {
  const f = fixture(), ready = await f.ready('offline'), server = 'a'.repeat(32);
  const packet = await f.service.offlinePackage({ ...ready, ServerId: server }); assert.equal(packet.package.Candidates.length, 2);
  assert.ok(packet.package.Candidates.every(row => row.StudentRef.startsWith('ENT-') && row.Identity.Password.PasswordHash));
  await assert.rejects(f.service.offlinePackage({ ...ready, ServerId: 'b'.repeat(32) }), /another CBT server/);
  const result = { CandidateId: ready.card.CandidateId, AttemptId: 'local-attempt', SubmittedAt: '2026-10-24T09:10:00Z', Answers: { Q1: 'B' } };
  const response = await f.service.offlineResults({ ...ready, ServerId: server, Results: [result, { ...result, CandidateId: 'wrong' }] });
  assert.equal(response.results[0].saved, true); assert.equal(response.results[1].saved, false);
  const replay = await f.service.offlineResults({ ...ready, ServerId: server, Results: [{ ...result, Answers: { Q1: 'A' } }] });
  assert.equal(replay.results[0].alreadyRecorded, true);
  assert.equal((await f.service.review({ ...ready, CandidateId: ready.card.CandidateId })).Answers.Q1, 'B');
});

test('remote student results use the verified academic commit flow and a stable signed batch', async () => {
  const calls = [];
  const academic = async () => ({ component: { Id: 'ca1', Name: 'CA1', MaximumScore: 100, SourceMode: 'built-in-cbt' }, context: {
    subject: { SubjectId: 'logic', Name: 'Logic' }, schoolClass: { Name: 'Grade 7' }, session: { Name: '2026/2027' }, term: { Name: 'First Term' }, allocation: { TeacherUsername: 'teacher' }, roster: [{ StudentRef: 'ST/001' }]
  } });
  const f = fixture({ academic, resolvePlacement: async (_env, _actor, input) => ({ scoreUploadPlacements: input.StudentRefs.map(StudentRef => ({ StudentRef, Ready: true, ArmId: 'merit' })) }), sync: async (_env, _actor, payload) => {
    calls.push(payload); assert.equal(await academicCbtScoreBatchDigest(payload), payload.BatchDigest); await verifyAcademicCbtScoreSignature(payload);
    return payload.ScoreSyncPreparation ? { ok: true, message: 'Verified online', scoreSyncReceipt: { VerifiedOnline: true, ImportedRows: 1, VerifiedRows: 1 } } : { commitRequired: true, scoreSyncPreparation: { test: true } };
  } });
  f.put('students', 'student1', { AdmissionNo: 'ST/001', StudentName: 'Student One' });
  const ready = await f.create({ Audience: 'student', SessionId: 'session', TermId: 'term', ClassId: 'class7', SubjectId: 'logic', AssessmentComponentId: 'ca1' });
  await seedEligibleStudent(f);
  ready.card = { Reference: 'ST/001', Password: 'StudentPass1!' }; await f.service.schedule(ready);
  const login = await f.login(ready); await f.action(login, 'start'); await f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: 'B' } });
  const review = await f.service.review({ ...ready, CandidateId: login.CandidateId });
  await f.service.approve({ ...ready, CandidateId: login.CandidateId, Revision: review.candidate.Revision });
  const remoteScope = {...scope, Audience:'student'};
  const batch = {...remoteScope, ...ready, CandidateId:login.CandidateId, OnlyUnposted:true};
  assert.deepEqual((await f.service.state(remoteScope)).tests[0].ScorePosting.ready,[login.CandidateId]);
  await f.service.post(batch);
  assert.equal((await f.service.post(batch)).skipped,true);
  assert.equal((await f.service.state(remoteScope)).tests[0].ScorePosting.posted,1);
  assert.deepEqual((await f.service.details(ready)).test.ScorePosting.ready,[]);
  await f.service.post({ ...ready, CandidateId: login.CandidateId });
  assert.equal(calls.length, 4); assert.equal(calls[0].BatchDigest, calls[2].BatchDigest); assert.equal(calls[0].Scores[0].RawScore, 60);
  assert.equal(calls[0].ArmId, 'merit', 'Remote results use the verified current classroom instead of an unnecessary class-only holding sheet');
  assert.equal((await f.get(null, source, 'app-1')).EntranceSubjectScores, undefined);
});

async function seedEligibleStudent(f, ref = 'ST/001') {
  f.put('students', ref.replaceAll('/', '-'), { AdmissionNo: ref, StudentName: `Student ${ref}`, BranchId: 'main', SchoolSection: 'secondary', Status: 'Active' });
  f.put('academicClasses', 'class7', { ClassId: 'class7', Name: 'Grade 7', BranchId: 'main', SchoolSection: 'secondary', SchoolStage: 'senior-secondary', Status: 'Active' });
  f.put('academicStudentMemberships', ref.replaceAll('/', '-'), { BranchId: 'main', SchoolSection: 'secondary', StudentRef: ref, ClassId: 'class7', SessionId: 'session', TermId: 'term', SubjectIds: ['logic'], Status: 'Active' });
  f.put(studentLoginCredentialCollection(scope), await studentLoginCredentialId(ref), { BranchId: 'main', SchoolSection: 'secondary', StudentRef: ref, Active: true, ...await hashStudentPassword('StudentPass1!') });
}

async function uploadedFixture(split = false) {
  const f = fixture({ academic: async (_env, _actor, input) => ({ component: { Id: 'ca1', Name: 'CA1', MaximumScore: 100,
    ...(split ? { ScoreEntryMode: 'objective-theory', ObjectiveMaximumScore: 40, TheoryMaximumScore: 60,
      ScoreParts: [{ Id: 'objective', SourceMode: 'built-in-cbt' }, { Id: 'theory', SourceMode: 'manual' }] } : {}) },
    context: { subject: { SubjectId: 'logic', Name: 'Logic' }, schoolClass: { Name: 'Grade 7' }, session: { Name: '2026/2027' },
      term: { Name: 'First Term' }, allocation: { TeacherUsername: 'teacher' }, roster: [{ StudentRef: 'ST/001' }] } }) });
  await seedEligibleStudent(f);
  const bytes = new TextEncoder().encode('%PDF-1.7 synthetic question paper');
  const digest = await academicCbtPaperDigest(btoa('%PDF-1.7 synthetic question paper'));
  const key = 'v1/school/school-a/cbt/source.pdf'; f.objects.set(key, bytes);
  const metadata = { Url: `r2://dynamax-documents/${key}`, FileName: 'logic.pdf', MimeType: 'application/pdf', Digest: digest, ByteLength: bytes.length };
  f.put('academicCbtTests', 'uploaded-cbt', { CbtTestId: 'uploaded-cbt', ...scope, SessionId: 'session', TermId: 'term', ClassId: 'class7', SubjectId: 'logic',
    TeacherUsername: 'teacher', AssessmentComponentId: 'ca1', AssessmentComponentName: 'CA1', Title: 'CA1 · Logic · Grade 7', SubjectName: 'Logic',
    PaperMode: split ? 'split' : 'single', MaximumScore: 100, ObjectiveMaximumScore: 40, TheoryMaximumScore: 60,
    PaperFiles: [metadata], TheoryPaperFiles: split ? [metadata] : [], Options: ['True', 'False'], AnswerKey: ['True', 'False'], NumberOfQuestions: 2,
    DurationMinutes: 30, TheoryDurationMinutes: 40, PackageDigest: 'original-digest', Status: 'Downloaded', StudentRefs: ['ST/001'] });
  const sourceRecord = await f.get(null, 'academicCbtTests', 'uploaded-cbt');
  const input = { ...scope, Audience: 'student', CbtTestId: 'uploaded-cbt', Revision: sourceRecord.__updateTime,
    StartsAt: '2026-10-24T09:00:00Z', EndsAt: '2026-10-24T11:00:00Z', DurationMinutes: 30, AssessmentPartId: split ? 'objective' : '' };
  return { ...f, input, sourceRecord, sourceKey: key };
}

test('single-paper previews preserve the uploaded image order and use the original option labels', async () => {
  const f = await uploadedFixture(), digest = await academicCbtPaperDigest(tinyPng);
  const files = ['first.png', 'second.png'].map(name => {
    const key = 'v1/school/school-a/cbt/' + name; f.objects.set(key, Uint8Array.from(atob(tinyPng), c => c.charCodeAt(0)));
    return { FileName:name, MimeType:'image/png', Url:'r2://dynamax-documents/' + key, Digest:digest, ByteLength:atob(tinyPng).length };
  });
  f.put('academicCbtTests', 'uploaded-cbt', { ...f.sourceRecord, PaperFiles:files });
  const ref = { ...f.input, PackageDigest:f.sourceRecord.PackageDigest };
  const info = await f.service.previewUploaded(ref);
  assert.deepEqual(info.Parts, [{ Id:'', DurationMinutes:30, StartsAt:'', MaximumScore:f.sourceRecord.MaximumScore, Files:['first.png','second.png'] }]);
  assert.deepEqual(info.Options, ['True','False']);
  for (const [index, file] of files.entries()) {
    const { page } = await f.service.previewUploaded({ ...ref, AssessmentPartId:'', PageIndex:index });
    assert.equal(page.FileName, file.FileName); assert.equal(page.FileBase64,tinyPng);
  }
  await assert.rejects(f.service.previewUploaded({ ...ref, AssessmentPartId:'theory', PageIndex:0 }), /Choose a saved paper/);
});

test('staff can preview both original files and keys before scheduling, without writing or exposing storage URLs', async () => {
  const f = await uploadedFixture(true), original = structuredClone([...f.db]);
  const manifest = await f.service.previewUploaded(f.input);
  assert.deepEqual(manifest.Parts.map(p => p.Id), ['objective','theory']);
  assert.deepEqual(manifest.AnswerKey, ['True','False']); assert.ok(!JSON.stringify(manifest).includes('r2://'));
  for (const p of manifest.Parts) {
    const {page} = await f.service.previewUploaded({ ...f.input, AssessmentPartId: p.Id, PageIndex: 0 });
    assert.equal(page.MimeType,'application/pdf'); assert.equal(atob(page.FileBase64), '%PDF-1.7 synthetic question paper');
  }
  await assert.rejects(f.service.previewUploaded({ ...f.input, BranchId:'other' }), /not available/);
  await assert.rejects(f.service.previewUploaded({ ...f.input, Revision:'stale' }), /changed/);
  await assert.rejects(f.service.previewUploaded({ ...f.input, PageIndex:1 }), /unavailable/);
  assert.deepEqual([...f.db], original); assert.equal(f.events.length, 0);
  const pair = await f.service.useUploadedTest({ ...f.input, AssessmentPartId:'both', AnswerKey:['False','True'], TheoryWindow:f.input });
  assert.deepEqual((await f.service.details(pair)).test.Questions.map(q => q.AnswerKey), ['B','A']);
  assert.deepEqual((await f.service.previewUploaded(f.input)).AnswerKey, manifest.AnswerKey);
  await f.service.schedule(pair);
  const theory = (await f.service.details({ TestId:pair.TheoryTestId })).test;
  await f.service.deleteScheduled(theory);
  const objective = (await f.service.details(pair)).test;
  assert.equal(objective.Status, 'Scheduled'); assert.equal(objective.CompanionTestId, undefined);
  assert.equal((await f.service.uploadedResults(f.input)).tests.length,1);
  f.objects.set(f.sourceKey, new Uint8Array([1,2,3]));
  await assert.rejects(f.service.previewUploaded({ ...f.input, PageIndex:0 }), /integrity/);
});

test('a saved Objective draft can gain a Theory paper once, keeping its link, corrected key and both chosen windows', async () => {
  const f = await uploadedFixture(true);
  const draft = await f.service.useUploadedTest({ ...f.input, AnswerKey:['False','True'] });
  const before = (await f.service.details(draft)).test;
  const input = { ...f.input, ...before.SplitSource, ExistingDraftId:draft.TestId, ExistingDraftRevision:before.Revision,
    AssessmentPartId:'both', DurationMinutes:40, Instructions:'Write clearly.', TheoryWindow:{ ...f.input, DurationMinutes:50 } };
  await assert.rejects(f.service.useUploadedTest({...input, ExistingDraftRevision:'stale'}), /changed/);
  const result = await f.service.useUploadedTest(input);
  assert.equal(result.TestId, draft.TestId);
  const count = f.events.length;
  assert.equal((await f.service.useUploadedTest(input)).TheoryTestId,result.TheoryTestId);
  assert.equal(f.events.length,count);
  const after = (await f.service.details(draft)).test, theory = (await f.service.details({TestId:result.TheoryTestId})).test;
  assert.deepEqual(after.Questions,before.Questions); assert.deepEqual(after.Paper,before.Paper);
  assert.equal(after.DurationMinutes,40); assert.equal(theory.DurationMinutes,50);
  assert.equal(theory.CompanionTestId,draft.TestId); assert.equal(after.CompanionTestId,result.TheoryTestId);
  assert.equal(after.Status,'Draft'); assert.equal(theory.Status,'Draft');
  assert.deepEqual(await f.get(null,'academicCbtTests','uploaded-cbt'),f.sourceRecord);
  await assert.rejects(f.service.useUploadedTest({...input, DurationMinutes:35}), /already has a linked/);
});

test('deleting a draft retires only that remote paper and preserves its source and companion on retry', async () => {
  const f = await uploadedFixture(true);
  const pair = await f.service.useUploadedTest({ ...f.input, AssessmentPartId: 'both', TheoryWindow: f.input });
  const original = (await f.service.details(pair)).test;
  await assert.rejects(f.service.deleteScheduled(original), /changed/);
  await assert.rejects(f.service.deleteDraft({ ...original, Revision: 'stale' }), /changed/);
  await f.service.deleteDraft(original);
  const writes = f.events.length;
  await f.service.deleteDraft(original);
  assert.equal(f.events.length, writes);
  await assert.rejects(f.service.details(pair), /not available/);
  const sibling = (await f.service.details({ TestId: pair.TheoryTestId })).test;
  assert.equal(sibling.CompanionTestId, undefined); assert.equal(sibling.Status, 'Draft');
  assert.deepEqual(await f.get(null, 'academicCbtTests', 'uploaded-cbt'), f.sourceRecord);
  await f.service.schedule(sibling);
  await assert.rejects(f.service.deleteDraft((await f.service.details(sibling)).test), /changed/);
});

test('separately scheduled uploads offer the correct date and duration for each remote paper', async () => {
  const f = await uploadedFixture(true);
  const objective = '2099-01-01T09:00:00.000Z', theory = '2099-01-03T14:00:00.000Z';
  f.put('academicCbtTests', 'uploaded-cbt', { ...f.sourceRecord, StartsAt: objective, TheoryStartsAt: theory });
  const { tests } = await f.service.uploadedTests({ ...scope, SessionId: 'session', TermId: 'term', ClassId: 'class7' });
  assert.deepEqual(tests[0].Parts.map(p => [p.Id, p.StartsAt, p.DurationMinutes]),
    [['objective', objective, 30], ['theory', theory, 40]]);
});

test('split setup opens both uploaded papers once and enforces independent timers and results', async () => {
  const f = await uploadedFixture(true);
  const input = { ...f.input, AssessmentPartId: 'both', TheoryWindow: { StartsAt: '2026-10-24T09:30:00Z', EndsAt: '2026-10-24T11:30:00Z', DurationMinutes: 45 } };
  await assert.rejects(f.service.useUploadedTest({ ...input, TheoryWindow: { ...input.TheoryWindow, DurationMinutes: 300 } }), /window/);
  assert.equal(f.events.length, 0);
  const [pair, retry] = await Promise.all([f.service.useUploadedTest(input), f.service.useUploadedTest(input)]);
  assert.deepEqual(pair, retry);
  assert.equal(f.events.filter(row => row.collectionPath === CBT.tests).length, 2);
  await f.service.schedule(pair); await f.service.schedule({ TestId: pair.TheoryTestId });
  const card = { Reference: 'ST/001', Password: 'StudentPass1!' };
  const a = await f.login({ TestId: pair.TestId, card }), b = await f.login({ TestId: pair.TheoryTestId, card });
  assert.equal(a.attempt.CompanionTestId, pair.TheoryTestId);
  assert.equal(b.attempt.CompanionTestId, pair.TestId);
  assert.equal((await f.action(a, 'start')).attempt.ExpiresAt, '2026-10-24T09:30:00.000Z');
  await assert.rejects(f.action(b, 'start'), /not started/);
  await f.action(a, 'submit', { SaveVersion: 1, Answers: { Q1: 'A', Q2: 'B' } });
  f.advance(30 * 60000);
  assert.equal((await f.action(b, 'start')).attempt.ExpiresAt, '2026-10-24T10:15:00.000Z');
  await f.action(b, 'submit', { SaveVersion: 1, Answers: { Q1: 'A written response.' } });
  const theory = { TestId: pair.TheoryTestId, CandidateId: b.CandidateId };
  const review = await f.service.review(theory);
  assert.equal(review.candidate.NeedsMarking, true);
  await f.service.approve({ ...theory, Revision: review.candidate.Revision, Marks: { Q1: 45 } });
  const writes = f.events.length;
  await assert.rejects(f.service.post(theory), /manually in the scorebook/);
  assert.equal(f.events.length, writes);
  assert.equal((await f.service.review(theory)).candidate.RawScore, 45);
  assert.equal((await f.service.review({ TestId: pair.TestId, CandidateId: a.CandidateId })).candidate.RawScore, 40);
  assert.deepEqual(await f.get(null, 'academicCbtTests', 'uploaded-cbt'), f.sourceRecord);
});

test('new split drafts validate both parts together and retain existing dates and marks on retry', async () => {
  const f = await uploadedFixture(true);
  const input = { ...f.input, SessionId: 'session', TermId: 'term', ClassId: 'class7', SubjectId: 'logic', TeacherUsername: 'teacher',
    AssessmentComponentId: 'ca1', SplitRequestId: 'paired-test-request-01',
    Questions: [{ ...questions[0], MaximumScore: 40 }], TheoryWindow: { ...f.input, Prompt: 'Explain the diagram.', MaximumScore: 60, Paper: paperInput().Paper } };
  await assert.rejects(f.service.create({ ...input, TheoryWindow: { ...input.TheoryWindow, MaximumScore: 1 } }), /total 60/);
  assert.equal(f.events.length, 0);
  const pair = await f.service.create(input);
  await f.service.schedule(pair); const writes = f.events.length;
  assert.deepEqual(await f.service.create(input), pair);
  assert.equal(f.events.length, writes);
  await assert.rejects(f.service.create({ ...input, SplitRequestId: 'different-request-id' }), /already exists/);
  const theory = await f.service.details({ TestId: pair.TheoryTestId });
  assert.equal(theory.test.Paper.PageCount, 1);
  assert.equal(theory.test.Questions[0].Prompt.Text, 'Explain the diagram.');
  assert.equal(theory.test.Questions[0].QuestionType, 'extended');
});

test('the exam picker lists assigned branches and reports which section has a complete catalogue', async () => {
  const f = fixture();
  f.put('settings', 'schoolStructure', { Branches: [{ Id: 'main', Name: 'Main Branch' }, { Id: 'area1', Name: 'Area 1 Primary' }] });
  for (const [collection, row] of [['academicSessions', { SessionId: 's' }], ['academicTerms', { SessionId: 's', TermId: 't' }], ['academicClasses', { ClassId: 'c' }]]) {
    f.put(collection, 'primary', { ...row, Name: 'Primary catalogue', BranchId: 'area1', SchoolSection: 'primary', Status: 'Active' });
  }
  assert.deepEqual((await f.service.examLocations()).branches.map(row => row.Id), ['main','area1']);
  const empty = await f.service.uploadOptions({ ...scope, BranchId: 'area1' });
  assert.deepEqual(empty.availableSections, ['primary']); assert.deepEqual(empty.sessions, []);
  const restricted = createPortalCbtService(f.env, { ...actor, branchAccess: 'selected', assignedBranchIds: ['area1'], branchId: 'area1', schoolSectionAccess: 'secondary' }, f.dependencies);
  const choices = await restricted.examLocations();
  assert.deepEqual(choices.branches.map(row => row.Id), ['area1']); assert.deepEqual(choices.sections, ['secondary']);
  assert.deepEqual((await restricted.uploadOptions({ ...scope, BranchId: 'area1' })).availableSections, []);
  await assert.rejects(restricted.uploadOptions(scope), /another branch/);
  await assert.rejects(restricted.uploadOptions({ ...scope, BranchId: 'area1', SchoolSection: 'primary' }), /not assigned/);
});

test('uploaded CBT selection is period-scoped, private, verified and safe to retry without changing local tests', async () => {
  const f = await uploadedFixture();
  const filter = { ...scope, Audience: 'student', SessionId: 'session', TermId: 'term', ClassId: 'class7' };
  await assert.rejects(f.service.uploadedTests({ ...scope, Audience: 'student' }), /Choose the session/);
  assert.equal((await f.service.uploadedTests({ ...filter, ClassId: 'other' })).tests.length, 0);
  const listed = await f.service.uploadedTests(filter); assert.equal(listed.tests.length, 1);
  assert.doesNotMatch(JSON.stringify(listed), /AnswerKey|r2:|True|False/);
  const [created, replay] = await Promise.all([f.service.useUploadedTest(f.input), f.service.useUploadedTest(f.input)]);
  assert.equal(replay.TestId, created.TestId);
  const saved = decodeExamRecord(await f.get(null, CBT.tests, created.TestId));
  assert.deepEqual(saved.Questions.map(q => q.AnswerKey), ['A', 'B']);
  assert.deepEqual(saved.Questions[0].Options.map(q => q.Text), ['True', 'False']);
  assert.deepEqual(await f.get(null, 'academicCbtTests', 'uploaded-cbt'), f.sourceRecord);
  assert.equal(f.events.filter(row => row.collectionPath === CBT.tests).length, 1);
  f.objects.delete(f.sourceKey);
  assert.match((await f.service.paperPage({ ...created, PageIndex: 0 })).page.MimeType, /pdf/);
  assert.equal((await f.service.details(created)).available.length, 0, 'No student list or manual registration is loaded');
});

test('all eligible students can sign in after opening without registration; new memberships qualify automatically', async () => {
  const f = await uploadedFixture(), ready = await f.service.useUploadedTest(f.input);
  await f.service.schedule(ready); assert.equal((await f.service.cards(ready)).automaticAccess, true);
  await assert.rejects(f.service.enroll({ ...ready, References: ['ST/001'], Delivery: 'online' }), /No separate registration/);
  ready.card = { Reference: 'ST/001', Password: 'StudentPass1!' };
  const login = await f.login(ready), req = { CandidateId: login.CandidateId, ClientId: client, PageIndex: 0 };
  await assert.rejects(f.publicService.paperPage(req, login.session), /Start the examination/);
  const started = await f.action(login, 'start'); assert.doesNotMatch(JSON.stringify(started), /AnswerKey|private-portal/);
  assert.equal((await f.publicService.paperPage(req, login.session)).page.MimeType, 'application/pdf');
  await seedEligibleStudent(f, 'ST/002');
  const second = await f.login({ ...ready, card: { Reference: 'ST/002', Password: 'StudentPass1!' } });
  assert.notEqual(second.CandidateId, login.CandidateId);
  await f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: 'A', Q2: 'B' } });
  assert.equal((await f.service.review({ ...ready, CandidateId: login.CandidateId })).candidate.RawScore, 100);
  const resumed = await f.publicService.login({ ...ready, Reference: 'ST/001', Password: 'StudentPass1!', ClientId: client }, login.session);
  assert.equal(resumed.attempt.Status, 'Submitted');
  assert.equal((await f.action(resumed, 'start')).attempt.Status, 'Submitted');
});

test('editing a remote draft schedule preserves the copied paper; an opened sitting cannot be reset', async () => {
  const f = await uploadedFixture(), created = await f.service.useUploadedTest(f.input);
  const before = await f.get(null, CBT.tests, created.TestId);
  await f.service.updateSchedule({ ...created, Revision: before.__updateTime, StartsAt: f.input.StartsAt, EndsAt: f.input.EndsAt, DurationMinutes: 45, Instructions: 'Read carefully.' });
  const after = await f.get(null, CBT.tests, created.TestId);
  assert.deepEqual(after.Paper, before.Paper); assert.equal(after.QuestionsJson, before.QuestionsJson);
  assert.equal(after.DurationMinutes, 45);
  await assert.rejects(f.service.updateSchedule({ ...created, Revision: before.__updateTime }), /current draft/);
  await f.service.schedule(created);
  await assert.rejects(f.service.updateSchedule({ ...created, Revision: after.__updateTime }), /current draft/);
  assert.deepEqual(await f.get(null, 'academicCbtTests', 'uploaded-cbt'), f.sourceRecord);
});

test('a local download does not block remote reuse when the uploaded package is unchanged', async () => {
  const f = await uploadedFixture();
  f.put('academicCbtTests', 'uploaded-cbt', { ...f.sourceRecord, DownloadedBy: 'second-local-server' });
  const result = await f.service.useUploadedTest({ ...f.input, PackageDigest: f.sourceRecord.PackageDigest });
  assert.ok(result.TestId);
  await assert.rejects(f.service.useUploadedTest({ ...f.input, PackageDigest: 'different-package' }), /changed/);
});

test('student credentials, active status, branch, class, subject and current membership are enforced before access', async () => {
  for (const changed of ['password', 'profile', 'membership', 'subject', 'class', 'branch', 'credential']) {
    const f = await uploadedFixture(), ready = await f.service.useUploadedTest(f.input); await f.service.schedule(ready);
    if (changed === 'profile') f.put('students', 'ST-001', { AdmissionNo: 'ST/001', BranchId: 'main', SchoolSection: 'secondary', Status: 'Withdrawn' });
    if (['membership', 'subject', 'class', 'branch'].includes(changed)) {
      const row = await f.get(null, 'academicStudentMemberships', 'ST-001');
      f.put('academicStudentMemberships', 'ST-001', { ...row, ...({ membership: { Status: 'Archived' }, subject: { SubjectIds: ['other'] }, class: { ClassId: 'other' }, branch: { BranchId: 'other' } }[changed]) });
    }
    if (changed === 'credential') { const id = await studentLoginCredentialId('ST/001'), path = studentLoginCredentialCollection(scope); f.put(path, id, { ...await f.get(null, path, id), Active: false }); }
    await assert.rejects(f.login({ ...ready, card: { Reference: 'ST/001', Password: changed === 'password' ? 'wrong-password' : 'StudentPass1!' } }), /not eligible/);
    assert.equal(f.events.filter(row => row.collectionPath === CBT.candidates).length, 0);
  }
  const f = await uploadedFixture(), ready = await f.service.useUploadedTest(f.input); await f.service.schedule(ready);
  const login = await f.login({ ...ready, card: { Reference: 'ST/001', Password: 'StudentPass1!' } });
  f.put('academicStudentMemberships', 'ST-001', { ...await f.get(null, 'academicStudentMemberships', 'ST-001'), Status: 'Archived' });
  await assert.rejects(f.action(login, 'start'), /not eligible/);
});

test('uploaded tests reject changed or foreign papers; objective/theory stay separate and theory needs marking', async () => {
  const f = await uploadedFixture(true);
  await assert.rejects(f.service.useUploadedTest({ ...f.input, BranchId: 'other' }), /not available/);
  await assert.rejects(f.service.useUploadedTest({ ...f.input, Revision: 'stale' }), /changed/);
  const objective = await f.service.useUploadedTest(f.input), theory = await f.service.useUploadedTest({ ...f.input, AssessmentPartId: 'theory' });
  assert.notEqual(objective.TestId, theory.TestId);
  assert.equal((await f.service.details(objective)).test.MaximumScore, 40);
  assert.equal((await f.service.details(theory)).test.MaximumScore, 60);
  await f.service.schedule(theory);
  const login = await f.login({ ...theory, card: { Reference: 'ST/001', Password: 'StudentPass1!' } });
  await f.action(login, 'start'); await f.action(login, 'submit', { SaveVersion: 1, Answers: { Q1: '1. My written answer' } });
  assert.equal((await f.service.review({ ...theory, CandidateId: login.CandidateId })).candidate.NeedsMarking, true);
  const damaged = await uploadedFixture(); damaged.objects.set(damaged.sourceKey, new TextEncoder().encode('damaged'));
  await assert.rejects(damaged.service.useUploadedTest(damaged.input), /integrity/);
  assert.equal(damaged.events.length, 0);
});

test('validation rejects unknown questions, malformed marks and oversized answer packets', () => {
  const q = normalizeQuestions(questions), paper = { Questions: q };
  assert.throws(() => normalizeAnswers(paper, { unknown: 'B' }));
  assert.throws(() => normalizeAnswers(paper, { Q1: 'Z' }));
  assert.throws(() => normalizeAnswers(paper, { Q2: 'x'.repeat(12001) }));
  assert.throws(() => markAnswers(paper, { Q2: 'some answer' }, { Q2: 100 }));
  assert.throws(() => normalizeQuestions([{ ...questions[0], AnswerKey: 'F' }]));
});

test('public API denies cross-site requests before reading credentials or accessing the database', async () => {
  const response = await publicApi({ env: {}, request: new Request('https://school.test/api/portal-cbt', { method: 'POST', headers: { Origin: 'https://other.test', 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login' }) }) });
  assert.equal(response.status, 403); assert.match(response.headers.get('Cache-Control'), /no-store/);
});


test('entrance exam subject choices and validation use the exam branch instead of the organisation list', async () => {
  const f = fixture();
  f.put('branchProfileOverrides', 'primary', { OverrideFields: ['EntranceExamSubjects'], Values: {
    EntranceExamSubjects: [{ id: 'numeracy', name: 'Numeracy', maxScore: 100 }]
  } });
  const primary = await f.service.state({ ...scope, BranchId: 'primary' });
  const secondary = await f.service.state(scope);
  assert.deepEqual(primary.subjects.map(row => row.name), ['Numeracy']);
  assert.deepEqual(secondary.subjects.map(row => row.name), ['Logic']);
  const oldRecord = structuredClone(f.db.get(`${source}/app-1`));
  await assert.rejects(f.create({ BranchId: 'primary', SubjectId: 'logic' }), /configured entrance-subject/);
  await f.create({ BranchId: 'primary', SubjectId: 'numeracy' });
  assert.deepEqual(f.db.get(`${source}/app-1`), oldRecord);
});


test('uploaded answer register lists only matching authorised remote sittings without writing records', async () => {
  const f = await uploadedFixture(true);
  assert.deepEqual((await f.service.uploadedResults(f.input)).tests, []);
  const objective = await f.service.useUploadedTest(f.input);
  const theory = await f.service.useUploadedTest({ ...f.input, AssessmentPartId: 'theory' });
  const saved = decodeExamRecord(await f.get(null, CBT.tests, objective.TestId));
  f.put(CBT.tests, 'foreign', {...saved, TestId: 'foreign', Scope: {...saved.Scope, BranchId:'other'}});
  f.put(CBT.tests, 'other-source', {...saved, TestId:'other-source', SourceCbtTestId:'different-test'});
  const before = f.events.length;
  const results = await f.service.uploadedResults(f.input);
  assert.deepEqual(results.tests.map(row=>row.TestId).sort(),[objective.TestId,theory.TestId].sort());
  assert.doesNotMatch(JSON.stringify(results), /AnswerKey|Questions|private-portal/);
  assert.equal(f.events.length,before);
  await assert.rejects(f.service.uploadedResults({...f.input,BranchId:'other'}), /not available/);
  await assert.rejects(f.service.uploadedResults({...f.input,SchoolSection:'primary'}), /not available/);
  await assert.rejects(f.service.uploadedResults({...f.input,CbtTestId:'../bad'}), /Choose an uploaded/);
  // Removing only the cloud paper must not hide completed remote attempts.
  f.put('academicCbtTests','uploaded-cbt',{...f.sourceRecord,CloudPaperRemovedAt:'2026-11-03T00:00:00Z'});
  assert.equal((await f.service.uploadedResults(f.input)).tests.length,2);
});

test('candidate saves retain previous answers and a timed submission is attributed to the timer', async () => {
  const f=fixture(), scheduled=await f.ready(), login=await f.login(scheduled);
  await f.action(login,'start');
  await f.action(login,'save',{SaveVersion:1,Answers:{Q1:'B'}});
  await f.action(login,'save',{SaveVersion:2,Answers:{Q1:'A'}});
  const events=()=>f.events.filter(w=>w.collectionPath==='portalCbtAudit').map(w=>w.data);
  const last=events().at(-1);
  assert.equal(last.ActorUsername,scheduled.card.Reference);
  assert.deepEqual(last.Changes,[{StudentRef:scheduled.card.Reference,Field:'Q1',Before:'B',After:'A'}]);
  const count=events().length;
  await f.action(login,'save',{SaveVersion:2,Answers:{Q1:'A'}});
  assert.equal(events().length,count);
  f.advance(31*60000);
  await f.action(login,'session');
  assert.equal(events().at(-1).ActorUsername,'system:exam-timer');
  assert.equal(events().at(-1).Changes[0].After,'Submitted');
});
