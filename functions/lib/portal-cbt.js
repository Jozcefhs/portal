import { hasFullModuleAccess } from './module-authority.js';
import { getDocument, queryCollectionPages, batchCommitDocuments } from './firestore.js';
import { listSchoolCollection, normalizeSchoolStructure, querySchoolCollection } from './school-scope.js';
import { assignedStaffBranches } from './staff-branch-access.js';
import { enforceActorBranch } from './branch-scope.js';
import { applyBranchProfileOverrides, BRANCH_PROFILE_OVERRIDE_COLLECTION } from './branch-profile-settings.js';
import { requiredDeploymentIdentity } from './deployment-identity.js';
import { academicManagementCapabilities, portalCbtAcademicContext, portalCbtManualTheory, bootstrapAcademicManagement, resolveAcademicCbtScorePlacement, syncAcademicCbtScores, academicCbtScoreBatchDigest } from './academic-management.js';
import { normalizeEntranceSubjects, entranceSubjectRows, entranceScoreUpdates } from './entrance-subjects.js';
import { hashStudentPassword, verifyStudentPasswordHash } from './student-login-credentials.js';
import { secureSecretEqual } from './request-security.js';
import { documentQuestions, saveExamPaper, readExamPage } from './portal-cbt-papers.js';
import { clean, lower, fail, fields, condition, conflict, normalizeQuestions, normalizeSchedule, normalizeAnswers, markAnswers, publicTest, publicAttempt, startAttempt, completeAttempt } from './portal-cbt-model.js';
import { automaticStudentAccess, uploadedScopeFields, uploadedPaperFiles, uploadedQuestions, readUploadedFile, copyUploadedPaper, eligibleRemoteStudent } from './portal-cbt-uploaded.js';

export const CBT = Object.freeze({ tests: 'portalCbtTests', candidates: 'portalCbtCandidates', audit: 'portalCbtAudit' });
const encoder = new TextEncoder();
const iso = now => new Date(now).toISOString();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function cbtHash(value) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
const token = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const actorName = user => clean(user.username || user.Username);
function canExtendTime(row) {
  return row.Delivery === 'online' && Boolean(row.AttemptId && row.ExpiresAt)
    && !row.ApprovedAt && !row.PostedAt && !row.ScoreBatch
    && (row.Status === 'In progress' || (row.Status === 'Submitted' && row.TimedOut === true));
}
const candidateView = row => Object.fromEntries(['CandidateId', 'Reference', 'LoginId', 'DisplayName', 'Delivery', 'Status', 'StartedAt', 'ExpiresAt', 'SubmittedAt', 'NeedsMarking', 'RawScore', 'PostedAt', 'PostMessage', 'OfflineServerId'].map(key => [key, row[key] ?? '']));

// The legacy database import encoder coerces numeric-looking strings. Keep
// examination text verbatim, including "0012", whitespace and written answers.
export function encodeExamRecord(row) {
  const result = fields(row);
  for (const key of ['Questions', 'Answers']) if (Object.hasOwn(result, key)) {
    result[`${key}Json`] = JSON.stringify(result[key]); delete result[key];
  }
  return result;
}
export function decodeExamRecord(row) {
  if (!row) return row;
  const result = { ...row };
  for (const key of ['Questions', 'Answers']) if (result[`${key}Json`]) {
    result[key] = JSON.parse(result[`${key}Json`]); delete result[`${key}Json`];
  }
  return result;
}

export function portalCbtScope(env, user, input) {
  if (requiredDeploymentIdentity(env).edition !== 'school' || user.subscriptionActive === false || user.subscriptionReadOnly === true) throw fail('An active school workspace is required.', 403);
  const section = lower(input.SchoolSection);
  if (!['primary', 'secondary'].includes(section)) throw fail('Choose Primary or Secondary.');
  const access = lower(user.schoolSectionAccess || user.UserSchoolSectionAccess || 'all');
  if (!['all', '', section].includes(access)) throw fail('This school section is not assigned to your account.', 403);
  const branch = enforceActorBranch(user, input.BranchId);
  const permissions = academicManagementCapabilities(user);
  const admission = (hasFullModuleAccess(user, 'academics') || hasFullModuleAccess(user, 'admissions') || ['Super Admin', 'Director', 'Admin', 'Admissions Officer', 'Principal', 'Head Teacher', 'Management', 'ICT', 'Examination Officer'].includes(user.role))
    && (user.allowedSections || []).some(value => ['admissions', 'applications', 'academics'].includes(value));
  if (input.Audience === 'applicant' ? !admission : !permissions.canReviewScores) throw fail('Your role cannot manage these examinations.', 403);
  return { BranchId: branch, SchoolSection: section, WorkspaceId: requiredDeploymentIdentity(env).workspaceId };
}

export function createPortalCbtService(env, user = null, dependencies = {}) {
  const rawGet = dependencies.get || getDocument;
  const get = async (...args) => decodeExamRecord(await rawGet(...args));
  const entranceProfile = async branchId => {
    const [base, branch] = await Promise.all([get(env, 'settings', 'schoolProfile'), get(env, BRANCH_PROFILE_OVERRIDE_COLLECTION, branchId)]);
    return applyBranchProfileOverrides(base || {}, branch, branchId);
  };
  const query = dependencies.query || queryCollectionPages;
  const commit = dependencies.commit || batchCommitDocuments;
  const schoolRows = dependencies.schoolRows || listSchoolCollection;
  const studentQuery = dependencies.studentQuery || querySchoolCollection;
  const academic = dependencies.academic || portalCbtAcademicContext;
  const clock = dependencies.now || Date.now;
  const sync = dependencies.sync || syncAcademicCbtScores;
  const bootstrap = dependencies.bootstrap || bootstrapAcademicManagement;
  const resolvePlacement = dependencies.resolvePlacement || resolveAcademicCbtScorePlacement;
  const write = (collectionPath, documentId, data, before) => ({ collectionPath, documentId,
    data: [CBT.tests, CBT.candidates].includes(collectionPath) ? encodeExamRecord(data) : fields(data), ...condition(before) });
  const audit = (action, test, reference = '') => ({ collectionPath: CBT.audit, documentId: crypto.randomUUID(), exists: false,
    data: { ...test.Scope, TestId: test.TestId, Action: action, Reference: reference, Actor: actorName(user || {}), ActorUsername: user?.username || '', Timestamp: iso(clock()), At: iso(clock()), SourcePlatform: 'Web' } });
  function candidateAudit(action, test, candidate, changes = []) {
    const entry = audit(action, test, candidate.Reference);
    entry.restoreJsonTypes = true;
    Object.assign(entry.data, {
      AuditId: entry.documentId, Timestamp: entry.data.At, Actor: candidate.DisplayName || candidate.Reference,
      ActorUsername: candidate.Reference, ActorRole: test.Audience === 'student' ? 'Student' : 'Candidate',
      Subject: test.Title, Module: 'Online CBT', Changes: changes, SourcePlatform: 'Web'
    });
    return entry;
  }
  async function retry(task) {
    for (let i = 0; ; i++) {
      try { return await task(); } catch (error) { if (i >= 4 || !conflict(error)) throw error; }
    }
  }
  async function rows(collection, field, value) {
    return (await query(env, collection, { filters: [{ field, op: '==', value }], pageSize: 500, maxRows: 10000 })).map(decodeExamRecord);
  }
  async function testById(id, includeDeleted = false) {
    if (!/^[a-f0-9]{64}$/.test(clean(id))) throw fail('Choose a valid test.', 404);
    const test = await get(env, CBT.tests, id);
    if (!test || (!includeDeleted && test.Status === 'Deleted') || test.Scope?.WorkspaceId !== requiredDeploymentIdentity(env).workspaceId) throw fail('This test is not available.', 404);
    return test;
  }
  async function staffTest(id, includeDeleted = false) {
    const test = await testById(id, includeDeleted);
    const scope = portalCbtScope(env, user, { ...test.Scope, Audience: test.Audience });
    if (Object.keys(scope).some(key => scope[key] !== test.Scope[key])) throw fail('This test belongs to another workspace.', 403);
    return test;
  }
  async function passwordFor(candidate) {
    const secret = clean(env.STAFF_SESSION_SECRET || env.BACKEND_SHARED_SECRET);
    if (!secret) throw fail('Examination access is not configured.', 503);
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return b64(await crypto.subtle.sign('HMAC', key, encoder.encode(`portal-cbt-access-v1|${candidate.CandidateId}|${candidate.PasswordNonce}`))).slice(0, 16);
  }
  async function sources(test) {
    const collection = test.Audience === 'applicant' ? 'applications' : 'students';
    const all = await schoolRows(env, collection, { branchId: test.Scope.BranchId, section: test.Scope.SchoolSection });
    if (test.Audience === 'applicant') return all.filter(row => !row.AdmissionDetailsRemovedAt
      && clean(row.AcademicSession) === test.AcademicSession && clean(row.Term) === test.Term
      && lower(row.ClassApplyingFor || row.ClassName) === lower(test.ClassName));
    const { context } = await academic(env, user, { ...test.Scope, ...test.Academic });
    const refs = new Set(context.roster.map(row => lower(row.StudentRef)));
    return all.filter(row => refs.has(lower(row.AdmissionNo || row.StudentRef || row.AccountRef || row.__id)));
  }
  function sourceIdentity(test, row) {
    const reference = clean(test.Audience === 'applicant' ? row.ApplicationReference || row.ApplicationID || row.__id : row.AdmissionNo || row.StudentRef || row.AccountRef || row.__id);
    return { Reference: reference, SourceId: row.__id, SourcePath: row.__scopePath,
      DisplayName: clean(row.ApplicantName || row.StudentName || row.DisplayName || row.FullName || [row.Surname, row.FirstName, row.OtherNames].filter(Boolean).join(' ')) || reference };
  }
  async function examLocations() {
    if (requiredDeploymentIdentity(env).edition !== 'school' || !user) throw fail('A school staff account is required.', 403);
    const structure = normalizeSchoolStructure(await get(env, 'settings', 'schoolStructure'));
    const assigned = assignedStaffBranches(user);
    const branches = structure.Branches.filter(row => assigned === null || assigned.includes(row.Id));
    const access = lower(user.schoolSectionAccess || user.UserSchoolSectionAccess || 'all');
    const sections = structure.Sections.filter(section => access === 'all' || access === section);
    return { ok: true, branches, sections, defaultBranchId: structure.ActiveBranchId };
  }
  function postingSummary(test, candidates) {
    const summary = { manual: test.Academic?.ManualScoreEntry === true, posted: 0, ready: [],
      approval: 0, marking: 0, active: 0, manualApproved: 0 };
    for (const row of candidates) {
      if (row.PostedAt) summary.posted++;
      else if (row.Status === 'In progress') summary.active++;
      else if (row.Status === 'Submitted' || row.Status === 'Approved') {
        if (row.NeedsMarking) summary.marking++;
        else if (row.Status === 'Submitted') summary.approval++;
        else if (summary.manual) summary.manualApproved++;
        else if (test.Status === 'Scheduled') summary.ready.push(row.CandidateId);
      }
    }
    return summary;
  }
  async function attachPostingSummaries(tests, views) {
    // Only query authorised papers. A short projection keeps answers, credentials
    // and signed score envelopes out of the list, even for large registers.
    for (let start = 0; start < tests.length; start += 20) {
      const group = tests.slice(start, start + 20);
      const byTest = new Map(group.filter(t => t.Status === 'Scheduled').map(t => [t.TestId, []]));
      const ids = [...byTest.keys()];
      if (ids.length) {
        try {
          const candidates = await query(env, CBT.candidates, {
            filters: [{field: 'TestId', op: 'in', value: ids}],
            select: ['TestId', 'CandidateId', 'Status', 'PostedAt', 'NeedsMarking'],
            pageSize: 1000, maxRows: 20000
          });
          for (const row of candidates) byTest.get(row.TestId)?.push(row);
        } catch {
          // A missing summary must never look like zero submissions or block opening a register.
          continue;
        }
      }
      group.forEach((test, i) => {
        views[start + i].ScorePosting = postingSummary(test, byTest.get(test.TestId) || []);
      });
    }
  }
  async function state(input) {
    const scope = portalCbtScope(env, user, input);
    const [tests, profile] = await Promise.all([rows(CBT.tests, 'Scope.BranchId', scope.BranchId), entranceProfile(scope.BranchId)]);
    const scoped = tests.filter(test => test.Status !== 'Deleted' && test.Scope?.SchoolSection === scope.SchoolSection && test.Scope?.WorkspaceId === scope.WorkspaceId && test.Audience === input.Audience);
    const views = scoped.map(test => ({ ...publicTest(test), ...test.Scope, Revision: test.__updateTime, CandidateCount: test.CandidateCount || 0 }));
    if (input.Audience === 'student') await attachPostingSummaries(scoped, views);
    return { ok: true, subjects: normalizeEntranceSubjects(profile?.EntranceExamSubjects), tests: views };
  }
  async function options(input) {
    const scope = portalCbtScope(env, user, input);
    if (input.Audience === 'student') {
      const data = await bootstrap(env, user, { ...scope, ...input, View: 'cbt' });
      return { ok: true, sessions: data.sessions, terms: data.terms, classes: data.classes, subjects: data.subjects,
        allocations: data.teacherAllocations, components: data.assessmentScheme?.Components || [], selection: data.selection };
    }
    const apps = await schoolRows(env, 'applications', { branchId: scope.BranchId, section: scope.SchoolSection });
    return { ok: true, periods: [...new Map(apps.filter(row => !row.AdmissionDetailsRemovedAt).map(row => [JSON.stringify([row.AcademicSession, row.Term, row.ClassApplyingFor]), {
      AcademicSession: clean(row.AcademicSession), Term: clean(row.Term), ClassName: clean(row.ClassApplyingFor)
    }])).values()].filter(row => row.AcademicSession && row.Term && row.ClassName) };
  }
  async function assessment(input) {
    const scope = portalCbtScope(env, user, { ...input, Audience: 'student' });
    const { context } = await academic(env, user, { ...input, ...scope, AssessmentComponentId: '' });
    return { ok: true, components: context.scheme.Components };
  }
  async function uploadOptions(input) {
    const scope = portalCbtScope(env, user, { ...input, Audience: 'student' });
    const groups = await Promise.all(['academicSessions', 'academicTerms', 'academicClasses'].map(collection =>
      rows(collection, 'BranchId', scope.BranchId).then(records => records.filter(row => !['archived', 'inactive'].includes(lower(row.Status))))));
    const access = lower(user.schoolSectionAccess || user.UserSchoolSectionAccess || 'all');
    const availableSections = ['primary', 'secondary'].filter(section => (access === 'all' || access === section)
      && groups.every(records => records.some(row => row.SchoolSection === section)));
    const [sessions, terms, classes] = groups.map(records => records.filter(row => row.SchoolSection === scope.SchoolSection));
    return { ok: true, availableSections, sessions: sessions.map(row => ({ SessionId: row.SessionId, Name: row.Name, Status: row.Status })),
      terms: terms.map(row => ({ SessionId: row.SessionId, TermId: row.TermId, Name: row.Name, Status: row.Status })),
      classes: classes.map(row => ({ ClassId: row.ClassId, Name: row.Name })) };
  }
  async function uploadedTests(input) {
    const scope = portalCbtScope(env, user, { ...input, Audience: 'student' });
    if (['SessionId', 'TermId', 'ClassId'].some(key => !clean(input[key]))) throw fail('Choose the session, term and class before loading uploaded tests.');
    const target = { ...input, ...scope };
    const records = await query(env, 'academicCbtTests', { filters: uploadedScopeFields.map(field => ({ field, op: '==', value: target[field] })), pageSize: 100, maxRows: 1000 });
    return { ok: true, tests: records.filter(row => uploadedScopeFields.every(field => row[field] === target[field])
      && !['superseded', 'archived', 'cancelled'].includes(lower(row.Status)) && !row.CloudPaperRemovedAt && uploadedPaperFiles(row).length)
      .map(row => ({ CbtTestId: row.CbtTestId || row.__id, Revision: row.__updateTime, PackageDigest: row.PackageDigest || '', Title: row.Title, SubjectName: row.SubjectName,
        AssessmentComponentName: row.AssessmentComponentName, Status: row.Status,
        Parts: row.PaperMode === 'split' ? [{ Id: 'objective', Name: 'Objective', ...(row.TheoryStartsAt ? { StartsAt: row.StartsAt } : {}), DurationMinutes: row.ObjectiveDurationMinutes || row.DurationMinutes },
          ...(uploadedPaperFiles(row, 'theory').length ? [{ Id: 'theory', Name: 'Theory — written answers', ...(row.TheoryStartsAt ? { StartsAt: row.TheoryStartsAt } : {}), DurationMinutes: row.TheoryDurationMinutes }] : [])]
          : [{ Id: '', Name: 'Complete paper', DurationMinutes: row.DurationMinutes }] })) };
  }
  async function uploadedResults(input) {
    const scope = portalCbtScope(env, user, { ...input, Audience: 'student' });
    const id = clean(input.CbtTestId);
    if (!/^[\w.:-]{1,250}$/.test(id)) throw fail('Choose an uploaded CBT test.');
    const source = await get(env, 'academicCbtTests', id);
    if (!source || source.CbtTestId !== id || lower(source.BranchId || 'main') !== lower(scope.BranchId)
      || source.SchoolSection !== scope.SchoolSection) throw fail('This uploaded CBT test is not available in the selected branch and section.', 403);
    const [linked, locations] = await Promise.all([rows(CBT.tests, 'SourceCbtTestId', id), examLocations()]);
    return { ok: true, locations, source: { Title: source.Title, CbtTestId: id }, tests: linked.filter(test => test.Status !== 'Deleted' && test.Audience === 'student'
      && test.Scope?.WorkspaceId === scope.WorkspaceId && test.Scope?.BranchId === scope.BranchId && test.Scope?.SchoolSection === scope.SchoolSection)
      .map(test => ({ ...publicTest(test), ...test.Scope, Revision: test.__updateTime, CandidateCount: test.CandidateCount || 0 })) };
  }
  async function uploadedSource(input) {
    const scope = portalCbtScope(env, user, { ...input, Audience: 'student' });
    if (!/^[\w.:-]{1,250}$/.test(clean(input.CbtTestId))) throw fail('Choose an uploaded CBT test.');
    const source = await get(env, 'academicCbtTests', input.CbtTestId);
    if (!source || source.CbtTestId !== input.CbtTestId || lower(source.BranchId || 'main') !== lower(scope.BranchId)
      || source.SchoolSection !== scope.SchoolSection || ['superseded', 'archived', 'cancelled'].includes(lower(source.Status))) throw fail('This uploaded CBT test is not available in the selected branch and section.', 403);
    if (source.CloudPaperRemovedAt) throw fail('The cloud copy of this paper was removed. Its local copies and scores are preserved.', 409);
    if (input.PackageDigest ? input.PackageDigest !== source.PackageDigest : !input.Revision || input.Revision !== source.__updateTime) throw fail('This uploaded test changed. Reload its list before continuing.', 409);
    return { source, scope };
  }
  async function previewUploaded(input) {
    const { source } = await uploadedSource(input);
    const parts = source.PaperMode === 'split' ? ['objective', 'theory'].filter(id => uploadedPaperFiles(source, id).length) : [''];
    if (Object.hasOwn(input, 'PageIndex')) {
      if (!parts.includes(input.AssessmentPartId)) throw fail('Choose a saved paper.');
      const files = uploadedPaperFiles(source, input.AssessmentPartId), index = input.PageIndex;
      if (!Number.isInteger(index) || index < 0 || index >= files.length) throw fail('This paper file is unavailable.', 404);
      const file = files[index], { encoded, mimeType } = await readUploadedFile(env, file);
      return { ok: true, page: { FileName: file.FileName, FileBase64: encoded, MimeType: mimeType } };
    }
    const options = source.Options || [];
    return { ok: true, Options: options, AnswerKey: (source.AnswerKey || []).map(key => options.find(option => lower(option) === lower(key)) ?? ''),
      NumberOfQuestions: source.NumberOfQuestions,
      Teacher: source.TeacherName || source.TeacherUsername || '', MaximumScore: source.MaximumScore,
      Parts: parts.map(Id => ({ Id, DurationMinutes: (Id === 'theory' ? source.TheoryDurationMinutes : source.ObjectiveDurationMinutes) || source.DurationMinutes,
        StartsAt: source.TheoryStartsAt ? (Id === 'theory' ? source.TheoryStartsAt : source.StartsAt) : '',
        MaximumScore: Id === 'theory' ? source.TheoryMaximumScore : Id === 'objective' ? source.ObjectiveMaximumScore : source.MaximumScore,
        Files: uploadedPaperFiles(source, Id).map(file => file.FileName) })) };
  }
  async function useUploadedTest(input) {
    const { source, scope } = await uploadedSource(input);
    const part = source.PaperMode === 'split' ? clean(input.AssessmentPartId) : '';
    if (input.ExistingDraftId && part !== 'both') throw fail('Choose both papers to split this draft.');
    if (source.PaperMode === 'split' && !['objective', 'theory', 'both'].includes(part)) throw fail('Choose Objective, Theory or both papers.');
    if (input.AnswerKey !== undefined && (part === 'theory' || !Array.isArray(input.AnswerKey) || input.AnswerKey.length !== Number(source.NumberOfQuestions)
      || input.AnswerKey.some(answer => !source.Options.includes(answer)))) throw fail('Choose one valid answer for each Objective question.');
    const questionSource = input.AnswerKey ? { ...source, AnswerKey: input.AnswerKey } : source;
    const build = (part, window) => prepareDraft({ ...scope, Audience: 'student', ...Object.fromEntries(['SessionId', 'TermId', 'ClassId', 'SubjectId', 'TeacherUsername', 'AssessmentComponentId'].map(key => [key, source[key]])),
      AssessmentPartId: part, ContentMode: 'document', Title: `${source.Title}${part ? ` · ${part === 'theory' ? 'Theory' : 'Objective'}` : ''}`,
      StartsAt: window.StartsAt, EndsAt: window.EndsAt, DurationMinutes: window.DurationMinutes,
      Instructions: clean(input.Instructions) }, { source, part, changedKey: Boolean(input.AnswerKey) && part !== 'theory', questions: uploadedQuestions(questionSource, part) }, part !== '' && input.AssessmentPartId === 'both');
    if (input.AssessmentPartId === 'both') {
      if (source.PaperMode !== 'split' || !uploadedPaperFiles(source, 'theory').length) throw fail('Both Objective and Theory files are required.');
      normalizeSchedule(input.TheoryWindow || {});
      if (input.ExistingDraftId) {
        const existing = await staffTest(input.ExistingDraftId);
        if (existing.Status !== 'Draft' || existing.SourceCbtTestId !== source.CbtTestId || existing.Academic?.AssessmentPartId !== 'objective'
          || (existing.SourcePackageDigest ? existing.SourcePackageDigest !== source.PackageDigest : existing.SourceRevision !== source.__updateTime)) {
          throw fail('Reopen the original Objective draft to split it using its saved upload.', 409);
        }
        const window = normalizeSchedule(input), instructions = clean(input.Instructions);
        if (Date.parse(window.EndsAt) <= clock() || instructions.length > 8000 || input.AnswerKey !== undefined) throw fail('Choose a future closing time and keep the Objective draft’s saved answer key.');
        const requestId = await cbtHash(JSON.stringify([existing.TestId, input.ExistingDraftRevision, window, normalizeSchedule(input.TheoryWindow), instructions]));
        if (existing.CompanionTestId) {
          if (existing.SplitRequestId === requestId) return { ok: true, TestId: existing.TestId, TheoryTestId: existing.CompanionTestId, message: 'Both papers are already linked.' };
          throw fail('This draft already has a linked paper. Reopen its register.', 409);
        }
        await checkUnused(existing, input.ExistingDraftRevision, 'Draft');
        const theory = await build('theory', input.TheoryWindow);
        if (theory.reuse) throw fail('A separate Theory exam already exists. Open its register before changing the split.', 409);
        return savePair({ test: { ...existing, ...window, Instructions: instructions, UpdatedAt: iso(clock()) }, previous: existing }, theory, requestId);
      }
      return savePair(await build('objective', input), await build('theory', input.TheoryWindow));
    }
    return saveSingle(await build(part, input), true);
  }
  async function prepareDraft(input, imported = null, paired = false) {
    const audience = input.Audience;
    if (!['applicant', 'student'].includes(audience)) throw fail('Choose applicants or enrolled students.');
    const scope = portalCbtScope(env, user, input);
    const profile = await entranceProfile(scope.BranchId);
    const documentMode = input.ContentMode === 'document';
    const questions = normalizeQuestions(imported?.questions || (documentMode ? documentQuestions(input) : input.Questions));
    const maximum = Number(questions.reduce((sum, q) => sum + q.MaximumScore, 0).toFixed(4));
    const schedule = normalizeSchedule(input);
    if (Date.parse(schedule.EndsAt) <= clock()) throw fail('Choose a future examination window.');
    let subject, academicFields = null, session = clean(input.AcademicSession), term = clean(input.Term), className = clean(input.ClassName);
    if (audience === 'applicant') {
      subject = normalizeEntranceSubjects(profile?.EntranceExamSubjects).find(row => row.id === input.SubjectId);
      if (!subject || Math.abs(subject.maxScore - maximum) > 0.0001) throw fail('Question marks must add up to the configured entrance-subject maximum.');
      if (!/^\d{4}\/\d{4}$/.test(session) || !['First Term', 'Second Term', 'Third Term'].includes(term) || !className || className.length > 100) throw fail('Choose the admission session, term and applying class.');
    } else {
      const { context, component } = await academic(env, user, { ...scope, ...input, View: 'cbt' });
      if (!component) throw fail('Choose the assessment test type.');
      if (paired && (component.ScoreEntryMode !== 'objective-theory' || !['objective', 'theory'].includes(input.AssessmentPartId))) throw fail('Choose an assessment configured for Objective and Theory.');
      const part = component.ScoreEntryMode === 'objective-theory' ? clean(input.AssessmentPartId) || 'objective' : '';
      if (part && !['objective', 'theory'].includes(part)) throw fail('Choose Objective or Theory.');
      const manualTheory = portalCbtManualTheory(component, part);
      if (manualTheory && questions.some(q => q.QuestionType !== 'extended')) throw fail('Use written questions for manually marked Theory.');
      if (paired && part === 'objective' && questions.some(q => q.QuestionType !== 'single')) throw fail('Use multiple-choice questions for the Objective paper. Enter written questions in Theory.');
      const expected = Number(part ? (part === 'theory' ? component.TheoryMaximumScore : component.ObjectiveMaximumScore) : component.MaximumScore);
      if (Math.abs(expected - maximum) > 0.0001) throw fail(`Question marks must total ${expected}, the configured ${part ? part + ' ' : ''}maximum.`);
      subject = { id: context.subject.SubjectId, name: context.subject.Name, maxScore: expected };
      session = context.session.Name; term = context.term.Name; className = context.schoolClass.Name;
      academicFields = Object.fromEntries(['SessionId', 'TermId', 'ClassId', 'SubjectId', 'AssessmentComponentId', 'TeacherUsername'].map(key => [key, clean(input[key])]));
      academicFields.TeacherUsername = context.allocation.TeacherUsername;
      academicFields.AssessmentComponentName = component.Name;
      academicFields.ScoreEntryMode = component.ScoreEntryMode;
      if (manualTheory) academicFields.ManualScoreEntry = true;
      if (part) academicFields.AssessmentPartId = part;
    }
    let id = await cbtHash(JSON.stringify([scope, audience, session, term, lower(className), subject.id, academicFields?.AssessmentComponentId || 'entrance', academicFields?.AssessmentPartId || '']));
    let previous = await get(env, CBT.tests, id);
    // A replacement gets its own link and register, even for the same assessment.
    while (previous?.Status === 'Deleted') {
      id = previous.NextTestId;
      previous = await get(env, CBT.tests, id);
    }
    if (input.TestId && input.TestId !== id) throw fail('The draft belongs to a different assessment. Reopen its register.', 409);
    if (previous && (imported || paired)) {
      if (imported?.changedKey && (previous.Questions?.length !== questions.length || questions.some((q,i) => previous.Questions[i].AnswerKey !== q.AnswerKey))) throw fail('A remote test already exists for this paper. Open its register to edit its answer key.', 409);
      if (paired && (imported ? previous.SourceCbtTestId !== imported.source.CbtTestId || (previous.SourcePackageDigest && previous.SourcePackageDigest !== imported.source.PackageDigest) : !input.SplitRequestId || previous.SplitRequestId !== input.SplitRequestId)) throw fail('A different examination already exists for this paper. Open its register to review it.', 409);
      return { test: previous, previous, reuse: true };
    }
    if (previous && (previous.Status !== 'Draft' || previous.CandidateCount)) throw fail('This examination already has a register. Open it to continue; its paper and existing attempts are preserved.', 409);
    if (previous && input.Revision !== previous.__updateTime) throw fail('Reload the existing draft before replacing its questions.', 409);
    const title = clean(input.Title) || `${className} · ${subject.name} · ${audience === 'applicant' ? 'Entrance exam' : academicFields.AssessmentComponentName}`;
    if (title.length > 180 || clean(input.Instructions).length > 8000) throw fail('The title or instructions are too long.');
    const paper = imported ? await copyUploadedPaper(env, imported.source, imported.part, id)
      : documentMode ? (input.Paper ? await saveExamPaper(env, id, input.Paper) : previous?.Paper)
      : previous?.CompanionTestId && previous.Academic?.AssessmentPartId === 'theory' ? previous.Paper : null;
    if (documentMode && !paper) throw fail('Upload and preview the question paper first.');
    const test = { TestId: id, Scope: scope, Audience: audience, SubjectId: subject.id, SubjectName: subject.name, MaximumScore: maximum,
      ContentMode: documentMode ? 'document' : 'native', Paper: paper,
      AccessMode: audience === 'student' ? 'eligible-students' : 'registered-candidates',
      ...(imported ? { SourceCbtTestId: imported.source.CbtTestId, SourcePackageDigest: imported.source.PackageDigest || '', SourceRevision: imported.source.__updateTime } : {}),
      Academic: academicFields, AcademicSession: session, Term: term, ClassName: className, Title: title,
      SchoolName: clean(profile?.SchoolName || profile?.Name), Instructions: clean(input.Instructions), Questions: questions,
      ...schedule, Status: 'Draft', CandidateCount: 0, CreatedBy: actorName(user), CreatedAt: iso(clock()), UpdatedAt: iso(clock()) };
    if (previous?.CompanionTestId) { test.CompanionTestId = previous.CompanionTestId; test.SplitRequestId = previous.SplitRequestId || ''; }
    return { test, previous };
  }
  async function saveSingle({ test, previous, reuse }, imported = false) {
    const id = test.TestId;
    if (reuse) return { ok: true, TestId: id, message: 'A remote examination already exists for this assessment. Open its existing test; its paper, answers and scores were preserved.' };
    try { await commit(env, [write(CBT.tests, id, test, previous), audit('SAVE_DRAFT', test)]); }
    catch (error) {
      if (!imported || !conflict(error) || !await get(env, CBT.tests, id)) throw error;
      return { ok: true, TestId: id, message: 'This remote examination was already created. Its existing paper and results were preserved.' };
    }
    return { ok: true, TestId: id, message: test.Audience === 'student' ? 'Draft saved. Open the examination to allow all eligible students to sign in with their student login. No registration is needed.' : 'Draft saved. Register candidates and choose their delivery mode before opening the test.' };
  }
  async function savePair(objective, theory, requestId = '') {
    const writes = [];
    for (const [part, sibling] of [[objective, theory], [theory, objective]]) {
      if (part.test.CompanionTestId === sibling.test.TestId) continue;
      if (part.test.CompanionTestId) throw fail('This paper is already linked to another examination.', 409);
      const linked = { ...part.test, CompanionTestId: sibling.test.TestId, SplitRequestId: requestId };
      writes.push(write(CBT.tests, linked.TestId, linked, part.previous), audit('LINK_SPLIT_PAPER', linked));
    }
    if (writes.length) {
      try { await commit(env, writes); }
      catch (error) {
        if (!conflict(error)) throw error;
        const [a, b] = await Promise.all([objective, theory].map(({ test }) => get(env, CBT.tests, test.TestId)));
        if (a?.CompanionTestId !== theory.test.TestId || b?.CompanionTestId !== objective.test.TestId ||
          (requestId ? a.SplitRequestId !== requestId : a.SourceCbtTestId !== objective.test.SourceCbtTestId)) throw error;
      }
    }
    return { ok: true, TestId: objective.test.TestId, TheoryTestId: theory.test.TestId, message: 'Objective and Theory are linked. Each paper keeps its own timer, answers and marks.' };
  }
  async function create(input) {
    if (!input.TheoryWindow) return saveSingle(await prepareDraft(input));
    if (input.Audience !== 'student' || input.TestId || !/^[\w-]{16,80}$/.test(clean(input.SplitRequestId))) throw fail('Start a new split student examination.');
    const window = normalizeSchedule(input.TheoryWindow);
    const theory = input.TheoryWindow;
    const objective = await prepareDraft({ ...input, AssessmentPartId: 'objective' }, null, true);
    const part = await prepareDraft({ ...input, ...window, Title: input.Title ? input.Title + ' · Theory' : '', AssessmentPartId: 'theory',
      ContentMode: 'native', Questions: [{ QuestionId: 'Q1', QuestionType: 'extended', Prompt: theory.Prompt, MaximumScore: theory.MaximumScore }] }, null, true);
    if (!part.reuse && theory.Paper) part.test.Paper = await saveExamPaper(env, part.test.TestId, theory.Paper);
    if (!input.Title) {
      if (!objective.reuse) objective.test.Title += ' · Objective';
      if (!part.reuse) part.test.Title += ' · Theory';
    }
    return savePair(objective, part, input.SplitRequestId);
  }
  async function details(input) {
    const test = await staffTest(input.TestId);
    const candidates = await rows(CBT.candidates, 'TestId', test.TestId);
    const splitSource = test.Status === 'Draft' && !test.CompanionTestId && test.SourceCbtTestId && test.Academic?.AssessmentPartId === 'objective'
      ? { CbtTestId: test.SourceCbtTestId, PackageDigest: test.SourcePackageDigest, Revision: test.SourceRevision } : null;
    return { ok: true, test: { ...publicTest(test), ScorePosting: postingSummary(test, candidates), SplitSource: splitSource, ScheduledChangeBlock: scheduledChangeBlock(test, candidates), UsesUploadedPaper: Boolean(test.SourceCbtTestId), ContentMode: test.ContentMode || 'native', Paper: test.Paper ? { FileName: test.Paper.FileName, PageCount: test.Paper.Pages.length } : null, Academic: test.Academic, Revision: test.__updateTime, Questions: test.Questions },
      candidates: candidates.map(row => ({ ...candidateView(row), CanExtendTime: test.Status === 'Scheduled' && canExtendTime(row) })), available: (test.Status === 'Draft' && !automaticStudentAccess(test) ? await sources(test) : []).map(row => sourceIdentity(test, row)).map(({ SourcePath, ...row }) => row) };
  }
  async function extendTime(input) {
    const test = await staffTest(input.TestId);
    if (test.Status !== 'Scheduled') throw fail('Open the scheduled paper first.', 409);
    const deadline = Date.parse(input.ExpiresAt);
    if (!Number.isFinite(deadline)) throw fail('Choose a valid new deadline.');
    const expiresAt = iso(deadline);
    if (!/^[a-f0-9]{64}$/.test(clean(input.CandidateId))) throw fail('Choose a candidate in this register.');
    return retry(async () => {
      const row = await get(env, CBT.candidates, input.CandidateId);
      if (!row || row.TestId !== test.TestId) throw fail('The candidate is not in this test.', 404);
      if (row.ExtendedFrom && row.ExtendedFrom === input.PreviousExpiresAt && row.ExpiresAt === expiresAt) {
        return { ok: true, message: 'This deadline was already saved.' };
      }
      if (!canExtendTime(row)) throw fail('Only a running or timer-submitted online attempt can receive extra time.', 409);
      if (row.ExpiresAt !== input.PreviousExpiresAt) throw fail('The deadline changed. Refresh the register and check the new time.', 409);
      if (deadline <= Math.max(clock(), Date.parse(row.ExpiresAt))) throw fail('Choose a future deadline later than the current one.');
      const change = { ExpiresAt: expiresAt, ExtendedFrom: row.ExpiresAt, Status: 'In progress' };
      const mask = Object.keys(change);
      if (row.Status === 'Submitted') mask.push('SubmittedAt', 'TimedOut', 'QuestionMarks', 'RawScore', 'NeedsMarking');
      const entry = audit('EXTEND_CANDIDATE_TIME', test, row.Reference);
      Object.assign(entry.data, { CandidateId: row.CandidateId, PreviousExpiresAt: row.ExpiresAt, ExpiresAt: expiresAt, PreviousStatus: row.Status });
      await commit(env, [{ ...write(CBT.candidates, row.CandidateId, change, row), updateMask: mask }, entry]);
      return { ok: true, message: 'New deadline saved for ' + row.DisplayName + '.' };
    });
  }
  async function enroll(input) {
    const test = await staffTest(input.TestId);
    if (automaticStudentAccess(test)) throw fail('All eligible students already have access. No separate registration is needed.');
    if (test.Status !== 'Draft') throw fail('Register candidates before opening the test.', 409);
    if (!['offline', 'online'].includes(input.Delivery) || (test.Audience === 'student' && input.Delivery !== 'online')) throw fail('Choose a permitted delivery mode. Enrolled students use the existing Local CBT workflow for school-network tests.');
    const refs = [...new Set((input.References || []).map(lower))];
    if (!refs.length || refs.length > 25) throw fail('Register between 1 and 25 candidates in each request.');
    const available = (await sources(test)).map(row => sourceIdentity(test, row));
    const writes = [];
    for (const ref of refs) {
      const matches = available.filter(row => lower(row.Reference) === ref);
      if (matches.length !== 1) throw fail(`The applicant/student ${ref} could not be uniquely verified in this class and period.`, 409);
      const source = matches[0];
      const id = await cbtHash(`${test.TestId}|${ref}`);
      const previous = await get(env, CBT.candidates, id);
      if (previous) {
        if (previous.Delivery !== input.Delivery) throw fail(`${source.Reference} is already assigned to ${previous.Delivery}.`, 409);
        continue;
      }
      const row = { ...source, CandidateId: id, TestId: test.TestId, Scope: test.Scope, Audience: test.Audience, Delivery: input.Delivery,
        LoginId: test.Audience === 'applicant' ? `ENT-${test.TestId.slice(0, 8)}-${source.Reference}` : source.Reference,
        PasswordNonce: token(), Status: 'Ready', CreatedAt: iso(clock()) };
      row.Password = await hashStudentPassword(await passwordFor(row));
      writes.push(write(CBT.candidates, id, row, null));
    }
    await commit(env, [...writes, write(CBT.tests, test.TestId, { ...test, CandidateCount: (test.CandidateCount || 0) + writes.length }, test), audit('REGISTER_CANDIDATES', test)]);
    return { ok: true, added: writes.length };
  }
  async function schedule(input) {
    const test = await staffTest(input.TestId);
    if (test.CompanionTestId) {
      const sibling = await staffTest(test.CompanionTestId);
      if (sibling.CompanionTestId !== test.TestId || ![test, sibling].every(automaticStudentAccess)) throw fail('Check the linked papers before opening this examination.', 409);
      const writes = [];
      for (const paper of [test, sibling]) {
        if (paper.Status === 'Scheduled') continue;
        if (paper.Status !== 'Draft' || Date.parse(paper.EndsAt) <= clock()) throw fail('Both papers need a valid examination window before opening.', 409);
        writes.push(write(CBT.tests, paper.TestId, { ...paper, Status: 'Scheduled', OpenedBy: actorName(user), OpenedAt: iso(clock()) }, paper), audit('OPEN_TEST', paper));
      }
      if (writes.length) await commit(env, writes);
      return { ok: true, message: 'Both papers are open for their scheduled windows.' };
    }
    if (test.Status !== 'Draft' || (!automaticStudentAccess(test) && !test.CandidateCount)) throw fail('Save a draft and register at least one candidate first.', 409);
    if (Date.parse(test.EndsAt) <= clock()) throw fail('This test window has already ended.');
    await commit(env, [write(CBT.tests, test.TestId, { ...test, Status: 'Scheduled', OpenedBy: actorName(user), OpenedAt: iso(clock()) }, test), audit('OPEN_TEST', test)]);
    return { ok: true, message: automaticStudentAccess(test) ? 'Examination opened for all eligible students. Share its link; students use their existing admission number and student password.' : 'Test scheduled. Print the access cards or pull the offline package on the CBT server.' };
  }
  async function updateSchedule(input) {
    const test = await staffTest(input.TestId);
    if (test.Status !== 'Draft' || input.Revision !== test.__updateTime) throw fail('Only the current draft schedule can be edited. Reload the examination.', 409);
    const window = normalizeSchedule(input);
    if (Date.parse(window.EndsAt) <= clock()) throw fail('Choose a future examination window.');
    if (clean(input.Instructions).length > 8000) throw fail('The instructions are too long.');
    await commit(env, [write(CBT.tests, test.TestId, { ...test, ...window, Instructions: clean(input.Instructions) }, test), audit('EDIT_DRAFT_SCHEDULE', test)]);
    return { ok: true, TestId: test.TestId, message: 'Remote schedule saved. Its question paper was preserved.' };
  }
  function scheduledChangeBlock(test, candidates) {
    if (candidates.some(row => row.OfflineServerId)) return 'A school CBT server has already collected this paper.';
    if (test.FirstUsedAt || candidates.some(row => row.Status !== 'Ready' || row.AttemptId || row.StartedAt || row.SubmittedAt || row.PostedAt || Object.keys(row.Answers || {}).length)) return 'A candidate has already started this paper.';
    return '';
  }
  async function checkUnused(test, revision, expectedStatus = 'Scheduled') {
    if (test.Status !== expectedStatus || !revision || revision !== test.__updateTime) throw fail('The examination changed. Reopen its register and try again.', 409);
    const reason = scheduledChangeBlock(test, await rows(CBT.candidates, 'TestId', test.TestId));
    if (reason) throw fail(reason, 409);
  }
  function firstUseWrites(test) {
    return test.FirstUsedAt ? [] : [{ ...write(CBT.tests, test.TestId, { FirstUsedAt: iso(clock()) }, test), updateMask: ['FirstUsedAt'] }];
  }
  async function editScheduled(input) {
    const test = await staffTest(input.TestId);
    await checkUnused(test, input.Revision);
    const window = normalizeSchedule(input);
    if (Date.parse(window.EndsAt) <= clock()) throw fail('Choose a future closing time.');
    const title = clean(input.Title), instructions = clean(input.Instructions);
    if (!title || title.length > 180 || instructions.length > 8000) throw fail('Enter a title of up to 180 characters and instructions of up to 8,000 characters.');
    const questions = normalizeQuestions(input.Questions);
    const maximum = questions.reduce((sum, question) => sum + question.MaximumScore, 0);
    if (Math.abs(maximum - test.MaximumScore) > 0.0001) throw fail('Question marks must total ' + test.MaximumScore + '.');
    if (test.Academic?.AssessmentPartId === 'objective' && questions.some(q => q.QuestionType !== 'single')) throw fail('Use multiple-choice questions for the Objective paper.');
    const paper = input.Paper ? await saveExamPaper(env, test.TestId, input.Paper) : test.Paper;
    await commit(env, [write(CBT.tests, test.TestId, { ...test, ...window, Title: title, Instructions: instructions, Questions: questions, Paper: paper || null, UpdatedAt: iso(clock()) }, test), audit('EDIT_SCHEDULED_TEST', test)]);
    return { ok: true, TestId: test.TestId, message: 'Scheduled test updated. The same candidate link is ready to use.' };
  }
  async function deleteUnusedTest(input, expectedStatus) {
    const label = expectedStatus === 'Draft' ? 'Draft' : 'Scheduled test';
    const test = await staffTest(input.TestId, true);
    if (test.Status === 'Deleted' && test.DeletedFromRevision === input.Revision) return { ok: true, message: label + ' already deleted.' };
    await checkUnused(test, input.Revision, expectedStatus);
    const removal = { Status: 'Deleted', NextTestId: await cbtHash(crypto.randomUUID()), DeletedFromRevision: test.__updateTime, DeletedAt: iso(clock()), CompanionTestId: '' };
    const writes = [{ ...write(CBT.tests, test.TestId, removal, test), updateMask: Object.keys(removal) }, audit(expectedStatus === 'Draft' ? 'DELETE_DRAFT' : 'DELETE_SCHEDULED_TEST', test)];
    if (test.CompanionTestId) {
      const sibling = await staffTest(test.CompanionTestId);
      if (sibling.CompanionTestId !== test.TestId) throw fail('Check the linked papers before deleting this test.', 409);
      writes.push({ ...write(CBT.tests, sibling.TestId, { CompanionTestId: '' }, sibling), updateMask: ['CompanionTestId'] });
    }
    await commit(env, writes);
    return { ok: true, message: label + ' deleted. Its candidate link is closed.' };
  }
  const deleteDraft = input => deleteUnusedTest(input, 'Draft');
  const deleteScheduled = input => deleteUnusedTest(input, 'Scheduled');
  async function cards(input) {
    const test = await staffTest(input.TestId);
    if (automaticStudentAccess(test)) return { ok: true, test: publicTest(test), cards: [], automaticAccess: true };
    const candidates = await rows(CBT.candidates, 'TestId', test.TestId);
    return { ok: true, test: publicTest(test), cards: await Promise.all(candidates.map(async row => ({ ...candidateView(row), Password: await passwordFor(row) }))) };
  }
  async function login(input, oldSession = '') {
    if (!/^[a-zA-Z0-9_-]{16,80}$/.test(clean(input.ClientId))) throw fail('This browser could not create an exam session. Enable site storage and reload.');
    if (!clean(input.Reference) || clean(input.Reference).length > 160 || !input.Password || String(input.Password).length > 128) throw fail('Enter your admission/reference number and password.', 401);
    const test = await testById(input.TestId);
    if (test.Status !== 'Scheduled') throw fail('This test is not available. Contact the school.', 403);
    const identity = automaticStudentAccess(test) ? await eligibleRemoteStudent(env, test, input.Reference, String(input.Password || ''), { get, query, studentQuery }) : null;
    const id = await cbtHash(`${test.TestId}|${lower(input.Reference)}`);
    return retry(async () => {
      const previous = await get(env, CBT.candidates, id);
      const row = previous || (identity ? { ...identity, CandidateId: id, TestId: test.TestId, Scope: test.Scope, Audience: 'student',
        Delivery: 'online', LoginId: identity.Reference, Status: 'Ready', CreatedAt: iso(clock()) } : null);
      if (!row || row.Delivery !== 'online' || (!identity && !(await verifyStudentPasswordHash(row.Password, clean(input.Password))))) throw fail('The test reference or examination password is incorrect.', 401);
      const same = oldSession && row.ClientId === input.ClientId && await secureSecretEqual(row.SessionHash, await cbtHash(oldSession));
      if (row.Status === 'In progress' && Date.parse(row.LeaseUntil) > clock() && !same) throw fail('This test is open in another browser. Close it and wait one minute before resuming here.', 409);
      const session = same ? oldSession : token();
      const updated = { ...row, ClientId: input.ClientId, SessionHash: await cbtHash(session), SessionExpiresAt: iso(Math.max(Date.parse(test.EndsAt), clock()) + 12 * 3600000), LeaseUntil: iso(clock() + 60000) };
      await commit(env, [write(CBT.candidates, id, updated, previous), candidateAudit('EXAM SIGN IN', test, updated)]);
      return { ok: true, session, CandidateId: id, attempt: publicAttempt(test, updated, clock()) };
    });
  }
  async function authenticated(input, session) {
    if (!/^[a-f0-9]{64}$/.test(clean(input.CandidateId)) || !session) throw fail('Sign in to the examination again.', 401);
    const row = await get(env, CBT.candidates, input.CandidateId);
    if (!row || row.Delivery !== 'online' || row.ClientId !== input.ClientId || Date.parse(row.SessionExpiresAt) <= clock() || !await secureSecretEqual(row.SessionHash, await cbtHash(session))) throw fail('Sign in to the examination again.', 401);
    return { test: await testById(row.TestId), row };
  }
  async function candidateAction(input, session) {
    return retry(async () => {
      const { test, row } = await authenticated(input, session);
      let next = row;
      if (row.Status === 'In progress' && clock() >= Date.parse(row.ExpiresAt)) next = completeAttempt(test, row, clock());
      else if (input.action === 'start') {
        if (automaticStudentAccess(test) && row.Status === 'Ready') await eligibleRemoteStudent(env, test, row.Reference, undefined, { get, query, studentQuery });
        next = startAttempt(test, row, clock());
      }
      else if (['save', 'submit'].includes(input.action) && row.Status === 'In progress') {
        const version = Number(input.SaveVersion);
        if (!Number.isSafeInteger(version) || version < 1) throw fail('The answer version is invalid.');
        const answers = normalizeAnswers(test, input.Answers);
        const base = input.BaseVersion;
        if (version < (row.SaveVersion || 0) || (version === row.SaveVersion && JSON.stringify(answers) !== JSON.stringify(row.Answers || {}))
          || (version > (row.SaveVersion || 0) && (!Number.isSafeInteger(base) || base !== (row.SaveVersion || 0)))) {
          throw fail('Newer answers were saved in another tab. Close duplicate tabs and reload this test before continuing.', 409);
        }
        if (version > (row.SaveVersion || 0)) next = { ...row, Answers: answers, SaveVersion: version, SavedAt: iso(clock()) };
        // A stale tab cannot submit another tab's newer answer packet.
        if (input.action === 'submit' && row.ExtendedFrom && !input.ExpectedExpiresAt) {
          throw fail('Your time was extended. Reload this exam to see the new deadline before submitting.', 409);
        }
        if (input.action === 'submit' && (!row.ExtendedFrom || input.ExpectedExpiresAt === row.ExpiresAt)) {
          if (version < row.SaveVersion) throw fail('Newer answers were saved. Reload this test before submitting.', 409);
          next = completeAttempt(test, next, clock());
        }
      } else if (!['session', 'save', 'submit', 'start'].includes(input.action)) throw fail('Choose a valid examination action.');
      // Only active sittings need a browser lease. Finished/ready status reads
      // do not rewrite the candidate, and fresh leases are not written twice.
      if (next.Status === 'In progress' && Date.parse(next.LeaseUntil || '') - clock() < 35000) {
        next = { ...next, LeaseUntil: iso(clock() + 60000) };
      }
      if (next !== row) {
        const writes = [write(CBT.candidates, row.CandidateId, next, row)];
        if (row.Status === 'Ready' && next.Status === 'In progress') writes.push(...firstUseWrites(test));
        const changes = [];
        if (next.SaveVersion !== row.SaveVersion) {
          for (const question of test.Questions) {
            const field = question.QuestionId, before = row.Answers?.[field] ?? '', after = next.Answers?.[field] ?? '';
            if (before !== after) changes.push({StudentRef:row.Reference, Field:field, Before:before, After:after});
          }
        }
        if (next.Status !== row.Status) changes.push({StudentRef:row.Reference, Field:'Attempt status', Before:row.Status, After:next.Status});
        if (changes.length) {
          const event = candidateAudit('EXAM ' + input.action.toUpperCase(), test, row, changes);
          if (next.TimedOut && !row.TimedOut) Object.assign(event.data, {
            Action:'EXAM TIMER SUBMISSION', Actor:'Exam timer', ActorUsername:'system:exam-timer', ActorRole:'System'
          });
          writes.push(event);
        }
        await commit(env, writes);
      }
      return { ok: true, attempt: publicAttempt(test, next, clock()) };
    });
  }
  async function review(input) {
    const test = await staffTest(input.TestId);
    let row = await get(env, CBT.candidates, clean(input.CandidateId));
    if (!row || row.TestId !== test.TestId) throw fail('The candidate is not in this test.', 404);
    if (row.Status === 'In progress' && clock() >= Date.parse(row.ExpiresAt)) {
      const next = completeAttempt(test, row, clock());
      await commit(env, [write(CBT.candidates, row.CandidateId, next, row)]);
      row = await get(env, CBT.candidates, row.CandidateId);
    }
    if (!['Submitted', 'Approved'].includes(row.Status)) throw fail('This candidate has not submitted the test.', 409);
    return { ok: true, test: publicTest(test), candidate: { ...candidateView(row), Revision: row.__updateTime }, Questions: test.Questions, Answers: row.Answers || {}, QuestionMarks: row.QuestionMarks || {} };
  }
  async function paperPage(input, session) {
    let test;
    if (user) test = await staffTest(input.TestId);
    else {
      const authenticatedExam = await authenticated(input, session);
      test = authenticatedExam.test;
      if (authenticatedExam.row.Status !== 'In progress' || clock() >= Date.parse(authenticatedExam.row.ExpiresAt)) throw fail('Start the examination to view its question paper.', 403);
    }
    return { ok: true, page: await readExamPage(env, test.Paper, Number(input.PageIndex)) };
  }
  async function approve(input) {
    const test = await staffTest(input.TestId);
    const row = await get(env, CBT.candidates, clean(input.CandidateId));
    if (!row || row.TestId !== test.TestId || !['Submitted', 'Approved'].includes(row.Status)) throw fail('Review a submitted candidate first.', 409);
    if (row.Status === 'Approved') return { ok: true, message: 'This result is already approved.' };
    if (input.Revision !== row.__updateTime) throw fail('The result changed. Open its review again.', 409);
    const marked = markAnswers(test, row.Answers || {}, input.Marks || {});
    if (marked.NeedsMarking) throw fail('Mark every written answer before approval.');
    await commit(env, [write(CBT.candidates, row.CandidateId, { ...row, ...marked, Status: 'Approved', ApprovedBy: actorName(user), ApprovedAt: iso(clock()) }, row), audit('APPROVE_RESULT', test, row.Reference)]);
    return { ok: true, message: test.Academic?.ManualScoreEntry ? 'Theory result approved. Enter the mark in the scorebook.' : 'Result approved. Post it to the application or scorebook.' };
  }
  async function post(input) {
    const test = await staffTest(input.TestId);
    if (input.OnlyUnposted && (test.Audience !== 'student' || input.Audience !== 'student'
        || test.Status !== 'Scheduled' || test.Scope.BranchId !== input.BranchId || test.Scope.SchoolSection !== input.SchoolSection)) {
      throw fail('Reload the scheduled remote papers for this branch and section.', 409);
    }
    const row = await get(env, CBT.candidates, clean(input.CandidateId));
    if (!row || row.TestId !== test.TestId || row.Status !== 'Approved') throw fail('Approve this result before posting.', 409);
    if (test.Academic?.ManualScoreEntry) throw fail('Enter the approved Theory mark manually in the scorebook.', 409);
    if (input.OnlyUnposted && row.PostedAt) return { ok: true, skipped: true, message: 'Already posted.' };
    if (input.OnlyUnposted && row.NeedsMarking) throw fail('Finish marking before posting.', 409);
    if (test.Audience === 'student') return postStudent(test, row);
    return retry(async () => {
      const current = await get(env, CBT.candidates, row.CandidateId);
      const application = await get(env, current.SourcePath, current.SourceId);
      if (!application || lower(application.ApplicationReference || application.ApplicationID || application.__id) !== lower(current.Reference)) throw fail('The original application cannot be verified. The exam result is retained.', 409);
      const profile = await entranceProfile(test.Scope.BranchId);
      const subjects = entranceSubjectRows(application, profile || {});
      const subject = subjects.find(item => item.id === test.SubjectId);
      if (!subject || Math.abs(subject.maxScore - test.MaximumScore) > 0.0001) throw fail('The application subject maximum changed. The original result is retained for review.', 409);
      const present = subject.score !== '' && subject.score != null;
      const message = present ? 'Already recorded: the existing entrance score was preserved.' : 'Entrance score saved to the application.';
      const writes = [];
      if (!present) {
        const updates = entranceScoreUpdates(application, { EntranceSubjectScores: subjects.map(item => item.id === test.SubjectId ? { ...item, score: current.RawScore } : item) }, profile || {});
        const changed = { ...updates,
          EntranceCbtResults: { ...(application.EntranceCbtResults || {}), [test.SubjectId]: { TestId: test.TestId, CandidateId: current.CandidateId, RawScore: current.RawScore, MaximumScore: test.MaximumScore, SubmittedAt: current.SubmittedAt } } };
        // Field masks leave payments, admission history and custom fields byte-for-
        // byte untouched by the legacy encoder; only entrance result fields change.
        writes.push({ ...write(current.SourcePath, current.SourceId, changed, application), updateMask: Object.keys(changed) });
      }
      writes.push(write(CBT.candidates, current.CandidateId, { ...current, PostedAt: iso(clock()), PostMessage: message }, current), audit('POST_ENTRANCE_RESULT', test, current.Reference));
      await commit(env, writes);
      return { ok: true, message };
    });
  }
  async function postStudent(test, row) {
    // Persist the signed envelope once. A retry uses exactly the same batch,
    // even after another centre or reviewer has updated the scorebook.
    let current = row;
    if (!current.ScoreBatch) {
      const placement = await resolvePlacement(env, user, { ...test.Scope, ...test.Academic, StudentRefs: [row.Reference] });
      const target = placement.scoreUploadPlacements?.find(item => lower(item.StudentRef) === lower(row.Reference));
      if (!target?.Ready) throw fail('The current class placement could not be verified. The approved exam and answers are retained for review.', 409);
      const payload = { Version: 'dynamax-cbt-score-batch-v1', BatchId: `remote-${row.CandidateId}`, ExamId: test.TestId, SourceTestId: '', SourcePackageDigest: '',
        ...test.Academic, ArmId: target.ArmId || '', MaximumScore: test.MaximumScore, SourceType: 'BuiltInCBT', MarkingRevision: 1,
        ApprovalStatus: 'Approved', ApprovedBy: row.ApprovedBy, ApprovedAt: row.ApprovedAt,
        Scores: [{ StudentRef: row.Reference, State: 'Numeric', RawScore: row.RawScore, AttemptId: row.AttemptId, AttemptStatus: 'Submitted', SubmittedAt: row.SubmittedAt }] };
      payload.BatchDigest = await academicCbtScoreBatchDigest(payload);
      const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
      const pub = await crypto.subtle.exportKey('spki', pair.publicKey);
      const raw = btoa(String.fromCharCode(...new Uint8Array(pub)));
      payload.SigningPublicKey = `-----BEGIN PUBLIC KEY-----\n${raw.match(/.{1,64}/g).join('\n')}\n-----END PUBLIC KEY-----`;
      payload.SigningKeyId = [...new Uint8Array(await crypto.subtle.digest('SHA-256', pub))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
      payload.SignatureAlgorithm = 'RSASSA-PKCS1-v1_5-SHA256';
      payload.Signature = b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, encoder.encode(payload.BatchDigest)));
      await retry(async () => {
        current = await get(env, CBT.candidates, row.CandidateId);
        if (!current.ScoreBatch) await commit(env, [write(CBT.candidates, current.CandidateId, { ...current, ScoreBatch: payload }, current)]);
      });
      current = await get(env, CBT.candidates, row.CandidateId);
    }
    const payload = { ...current.ScoreBatch, ...test.Scope, SupportsPreparedScoreCommit: true };
    const result = await sync(env, user, payload);
    const completed = result.commitRequired ? await sync(env, user, { ...payload, ScoreSyncPreparation: result.scoreSyncPreparation }) : result;
    const receipt = completed.scoreSyncReceipt;
    if (!receipt || receipt.VerifiedOnline !== true || !(receipt.VerifiedRows > 0 || receipt.AlreadyRecordedCount > 0)) {
      return { ok: false, message: receipt?.RejectedScores?.[0]?.Reason || 'The scorebook has not confirmed this mark. The approved result remains saved for retry.', receipt };
    }
    await retry(async () => {
      const fresh = await get(env, CBT.candidates, row.CandidateId);
      await commit(env, [write(CBT.candidates, row.CandidateId, { ...fresh, PostedAt: iso(clock()), PostMessage: completed.message, ScoreReceipt: receipt }, fresh)]);
    });
    return { ok: true, message: completed.message, receipt };
  }
  async function offlinePackage(input) {
    const server = clean(input.ServerId);
    if (!/^[a-f0-9]{32,64}$/.test(server)) throw fail('The CBT server identity is required.');
    return retry(async () => {
      const test = await staffTest(input.TestId);
      if (test.Audience !== 'applicant' || test.Status !== 'Scheduled') throw fail('Choose a scheduled entrance exam.', 409);
      const candidates = (await rows(CBT.candidates, 'TestId', test.TestId)).filter(row => row.Delivery === 'offline');
      if (!candidates.length) throw fail('No candidates are assigned to the school network.');
      if (candidates.some(row => row.OfflineServerId && row.OfflineServerId !== server)) throw fail('This entrance exam is already assigned to another CBT server. Use that server or restore its backup.', 409);
      await commit(env, [...candidates.filter(row => !row.OfflineServerId).map(row => write(CBT.candidates, row.CandidateId, { ...row, OfflineServerId: server }, row)), ...firstUseWrites(test)], { allowLargeAtomicBatch: true });
      return { ok: true, package: { Version: 1, TestId: test.TestId, Scope: test.Scope, Title: test.Title, SubjectId: test.SubjectId, SubjectName: test.SubjectName,
        AcademicSession: test.AcademicSession, Term: test.Term, ClassName: test.ClassName, MaximumScore: test.MaximumScore,
        StartsAt: test.StartsAt, EndsAt: test.EndsAt, DurationMinutes: test.DurationMinutes, Instructions: test.Instructions, Questions: test.Questions,
        ContentMode: test.ContentMode || 'native', PaperPages: test.Paper ? await Promise.all(test.Paper.Pages.map((_, i) => readExamPage(env, test.Paper, i))) : [],
        Candidates: candidates.map(row => ({ CandidateId: row.CandidateId, StudentRef: row.LoginId, Reference: row.Reference, DisplayName: row.DisplayName,
          Identity: { StudentRef: row.LoginId, Password: row.Password } })) } };
    });
  }
  async function offlineResults(input) {
    const test = await staffTest(input.TestId);
    if (test.Audience !== 'applicant') throw fail('Use academic score synchronization for enrolled students.');
    if (!Array.isArray(input.Results) || !input.Results.length || input.Results.length > 25) throw fail('Upload 1 to 25 entrance results per request.');
    const report = [];
    for (const result of input.Results) {
      try {
        await retry(async () => {
          const row = await get(env, CBT.candidates, clean(result.CandidateId));
          if (!row || row.TestId !== test.TestId || row.Delivery !== 'offline' || row.OfflineServerId !== input.ServerId) throw fail('This result belongs to a different exam, candidate or CBT server.', 409);
          if (row.Status !== 'Ready') { report.push({ CandidateId: row.CandidateId, saved: true, alreadyRecorded: true }); return; }
          if (!result.AttemptId || !Number.isFinite(Date.parse(result.SubmittedAt))) throw fail('A completed attempt and submission time are required.');
          const answers = normalizeAnswers(test, result.Answers);
          const marked = markAnswers(test, answers, result.QuestionMarks || {});
          if (marked.NeedsMarking) throw fail('Finish reviewing written answers on the CBT server before upload.');
          await commit(env, [write(CBT.candidates, row.CandidateId, { ...row, ...marked, Answers: answers, AttemptId: result.AttemptId,
            SubmittedAt: result.SubmittedAt, Status: 'Approved', ApprovedBy: actorName(user), ApprovedAt: iso(clock()), OfflineUploadedAt: iso(clock()) }, row), audit('UPLOAD_OFFLINE_RESULT', test, row.Reference)]);
          report.push({ CandidateId: row.CandidateId, saved: true });
        });
      } catch (error) { report.push({ CandidateId: result.CandidateId, saved: false, message: error.message }); }
    }
    return { ok: true, results: report };
  }
  return { examLocations, state, options, assessment, uploadOptions, uploadedTests, previewUploaded, uploadedResults, useUploadedTest, updateSchedule, editScheduled, deleteScheduled, deleteDraft, create, details, extendTime, enroll, schedule, cards, login, candidateAction, paperPage, review, approve, post, offlinePackage, offlineResults };
}
