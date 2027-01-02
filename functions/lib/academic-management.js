import { loadResultLetterhead } from './academic-result-letterhead.js';
import { suggestedScoreRanges, validatedScoreRanges } from '../../js/academic-comment-ranges.js';
import { hasFullModuleAccess, modulePermissionRole } from './module-authority.js';
import { academicTradeRequired, academicCurriculumSettingId } from './academic-curriculum-settings.js';
import { selectAssignedStaffBranch, staffAccountVisibleInBranch } from './staff-branch-access.js';
import { batchCommitDocuments, getDocument, getDocuments, listCollection, queryCollection, queryCollectionPages } from './firestore.js';
import { commitAcademicCbtRoster } from './academic-cbt-roster-commit.js';
import { academicCbtRetentionActivationWrites, assertAcademicTermRetentionEdit } from './academic-cbt-paper-retention.js';
import { academicCbtLateEntryPlan, academicCbtLateEntryRecord, sameCbtAssessmentPeriod, academicCbtAllStudentRefs } from './academic-cbt-late-entry.js';
import { academicCbtRosterAdditionPlan } from './academic-cbt-roster-additions.js';
import { commitAcademicCbtLateEntry } from './academic-cbt-late-entry-commit.js';
import { copyAcademicCbtLateEntryPapers } from './academic-cbt-late-entry-papers.js';
import { academicCbtScoreSources } from './academic-cbt-multiserver.js';
import { layoutDigest, reviewLayoutRow, recoverLayoutRow, archivedCbtConflict } from './academic-layout-review.js';
import { academicResultWithWeightedComponents } from './academic-result-marks.js';
import { nextAcademicTermStart, withAcademicSubjectRanges } from './academic-result-access.js';
import { commitUnusedPeriod } from './academic-period-delete.js';
import {readPeriodChecks,periodPlan,nextPlannedTerm} from './academic-period-closure.js';
import { academicResultWithSubjectLabels } from './academic-result-subject-labels.js';
import { buildAcademicClassScoreRegister } from './academic-class-score-register.js';
import { activeAcademicStudentRoster, academicRosterWithStudentStatuses } from './academic-student-status-roster.js';
import { academicTeacherScoreClassrooms, loadAcademicClassroomScoreRegister } from './academic-classroom-score-register.js';
import { commitAcademicOfferingSetup, withJuniorCoreSubjects } from './academic-compulsory-subjects.js';
import { loadAcademicAuditLog, scoreCorrectionHistory, termCorrectionRows } from './academic-audit-log.js';
import { loadAcademicReviewArmSummary } from './academic-review-arm-summary.js';
import { academicDuplicateScoreResolution } from './academic-duplicate-score-resolution.js';
import { loadAcademicResultsReadiness } from './academic-results-readiness.js';
import { planAcademicResultBatch } from './academic-result-batch.js';
import { commitAcademicResultBatch } from './academic-result-batch-commit.js';
import { handleDiary } from './academic-diary.js';
import { listActiveSubmissionDeadlines, SUBMISSION_TYPES, commitAcademicSubmission, submissionSettings, submissionPaymentAction, scorebookButtonCharge, scorePardonAction } from './academic-submissions.js';
import { checkClassroomRemovals } from './academic-classroom-removal.js';
import { appendAcademicPlacementGuards, academicPlacementGuardWrites } from './academic-placement-guards.js';
import { studentProfileAuditWrite } from './student-profile-audit.js';
import { academicAttendanceId, findExistingAttendance, attendanceCorrectionMatches } from './academic-attendance-identity.js';
import { isAcademicArmTransfer, preserveAcademicArmSubjects, planAcademicArmDataTransfer } from './academic-arm-transfer.js';
import { academicCarriedScoreSnapshot } from './academic-carried-score-review.js';
import { enforceActorBranch } from './branch-scope.js';
import { normalizeClassKey } from './class-names.js';
import { readBranchClassCatalogueRevision, branchClassCatalogueRevisionWrite, branchArmNameKey } from './branch-class-catalogue.js';
import { assertStudentCanHaveActiveMembership, studentStatusChanged } from './student-academic-status.js';
import { staffRecordMatchesEdition } from './records-desk.js';
import { createNotification } from './notifications.js';
import { dailyAttendanceBasis, registerLastDay, schoolCalendarDate, classroomAttendanceDays, normalizeSchoolCalendar, schoolCalendarDayIsOpen, schoolCalendarSummary } from './academic-school-calendar.js';
import {academicComponentReviews, academicComponentReviewTransition} from './academic-component-review.js';
import {
  advanceAcademicTimetableGeneration, buildAcademicGenerationProblem,
  normalizeAcademicGenerationRules, validateAcademicGeneratedEntries
} from './academic-timetable-generator.js';
import { academicCumulativePolicyIssues, academicPolicyIssues, academicPolicyScopeChain, normalizeAcademicPolicy } from './academic-policy.js';
import { loadAcademicPolicyView, loadActivePolicyEntries } from './academic-policy-store.js';
import { deleteStoredDocument, getStoredDocument, parseStoredDocumentReference } from './document-storage.js';
import { safeStoredDocument } from './document-files.js';
import { academicCbtPaperDigest } from './academic-cbt-papers.js';
import { studentLoginCredentialCollection, studentLoginCredentialId } from './student-login-credentials.js';
import { loadOrganizationNameProfile } from './organization-name-format.js';
import { formatPersonName } from './person-name-format.js';
import {
  STUDENT_FACE_MODEL_ID,
  studentFaceTemplateDocumentId,
  decryptFaceDescriptor,
  faceTemplateIsUsable,
  studentFaceTemplateEncryptionSecret,
  studentFaceTemplateMeta
} from './student-face-templates.js';
import {
  getSchoolStructure, listSchoolCollection, safeScopeId, schoolSectionFor, scopedCollectionPath
} from './school-scope.js';
import {
  ACADEMIC_ATTENDANCE_MODES,
  ACADEMIC_ATTENDANCE_STATUSES,
  ACADEMIC_TIMETABLE_VERSION_STATUSES,
  academicTeacherLoadIssues,
  academicAttendanceSummary,
  academicTimetableConflicts,
  normalizeAcademicAttendanceEntries,
  normalizeAcademicTeacherUnavailableSlots,
  normalizeAcademicTimetableDays,
  normalizeAcademicTimetableEntry,
  normalizeAcademicTimetablePeriods
} from './academic-timetable-attendance.js';
import {
  ACADEMIC_SCORE_IMPORT_MODES,
  ACADEMIC_SCORE_SHEET_STATUSES,
  academicAssessmentScheme,
  academicEffectiveScoreSources,
  academicScoreSourceIssues,
  calculateAcademicStudentScore,
  migrateAcademicScoreLayout,
  normalizeAcademicComponentScores,
  validateAcademicCbtScoreBatch,
  validateAcademicScoreImport
} from './academic-scorebook.js';
import {
  attendanceForStudent,
  ACADEMIC_TERM_RESULT_STATUSES,
  academicTermResultTransition,
  academicResultMembership,
  editedResultCommentOrigins,
  applyResultCommentDefaults,
  calculateAcademicMidTermResultDrafts,
  calculateAcademicTermResultDrafts
} from './academic-term-results.js';
import {
  ACADEMIC_CUMULATIVE_STATUSES,
  ACADEMIC_PROMOTION_OUTCOMES,
  ACADEMIC_PROMOTION_STATUSES,
  ACADEMIC_TRANSCRIPT_STATUSES,
  academicCumulativeTransition,
  academicPromotionTransition,
  academicTranscriptTransition,
  buildAcademicProbationResit,
  buildAcademicTranscriptDraft,
  cumulativeReadiness, calculateAcademicCumulativeDrafts,
  evaluateAcademicPromotionDecision
} from './academic-session-outcomes.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();
const nowIso = () => new Date().toISOString();
const identityEncoder = new TextEncoder();

function identityBase64Url(value) {
  const bytes = typeof value === 'string' ? identityEncoder.encode(value) : new Uint8Array(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function identityBase64UrlBytes(value) {
  const text = clean(value).replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binary = atob(text + '='.repeat((4 - text.length % 4) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch (_error) {
    throw failure('The local CBT score signature is invalid.', 409, 'ACADEMIC_CBT_SIGNATURE_INVALID');
  }
}

function identityBase64UrlText(value, message = 'The CBT score synchronization preparation is invalid.') {
  try {
    return new TextDecoder().decode(identityBase64UrlBytes(value));
  } catch (_error) {
    throw failure(message, 409, 'ACADEMIC_CBT_SYNC_PREPARATION_INVALID');
  }
}

async function academicCbtSyncPreparationKey(env = {}) {
  const privateMaterial = String(env.FIREBASE_PRIVATE_KEY || '');
  if (!privateMaterial.trim()) {
    throw failure(
      'The online score synchronization signer is not configured.',
      503,
      'ACADEMIC_CBT_SYNC_SIGNER_REQUIRED'
    );
  }
  const material = identityEncoder.encode([
    'dynamax-academic-cbt-sync-preparation-v1',
    clean(env.FIREBASE_PROJECT_ID),
    clean(env.DYNAMAX_WORKSPACE_ID),
    privateMaterial
  ].join('|'));
  const derived = await crypto.subtle.digest('SHA-256', material);
  return crypto.subtle.importKey(
    'raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
  );
}

export async function createAcademicCbtSyncPreparation(env, user, details = {}) {
  const prepared = {
    Version: 'dynamax-academic-cbt-sync-preparation-v1',
    ExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    WorkspaceId: clean(env.DYNAMAX_WORKSPACE_ID),
    ActorUsername: actorUsername(user),
    BranchId: clean(details.BranchId),
    SchoolSection: clean(details.SchoolSection),
    BatchDigest: clean(details.BatchDigest).toLowerCase(),
    SyncId: clean(details.SyncId),
    Message: clean(details.Message),
    Writes: Array.isArray(details.Writes) ? details.Writes : [],
    Receipt: details.Receipt || {}
  };
  const payload = identityBase64Url(JSON.stringify(prepared));
  const signature = await crypto.subtle.sign(
    'HMAC', await academicCbtSyncPreparationKey(env), identityEncoder.encode(payload)
  );
  return { Payload: payload, Signature: identityBase64Url(signature) };
}

export async function verifyAcademicCbtSyncPreparation(env, user, input = {}) {
  const token = input.ScoreSyncPreparation;
  const payload = clean(token?.Payload);
  const signature = clean(token?.Signature);
  if (!payload || !signature) {
    throw failure(
      'The CBT score synchronization preparation is missing.',
      409,
      'ACADEMIC_CBT_SYNC_PREPARATION_REQUIRED'
    );
  }
  let verified = false;
  try {
    verified = await crypto.subtle.verify(
      'HMAC', await academicCbtSyncPreparationKey(env),
      identityBase64UrlBytes(signature), identityEncoder.encode(payload)
    );
  } catch (_error) {
    verified = false;
  }
  if (!verified) {
    throw failure(
      'The CBT score synchronization preparation could not be verified.',
      409,
      'ACADEMIC_CBT_SYNC_PREPARATION_INVALID'
    );
  }
  let prepared;
  try {
    prepared = JSON.parse(identityBase64UrlText(payload));
  } catch (_error) {
    throw failure(
      'The CBT score synchronization preparation is invalid.',
      409,
      'ACADEMIC_CBT_SYNC_PREPARATION_INVALID'
    );
  }
  if (clean(prepared.Version) !== 'dynamax-academic-cbt-sync-preparation-v1') {
    throw failure('The CBT score synchronization preparation uses an unsupported version.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_INVALID');
  }
  const expiresAt = Date.parse(clean(prepared.ExpiresAt));
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw failure('The CBT score synchronization preparation expired. Retry Push Results Online.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_EXPIRED');
  }
  if (lower(prepared.WorkspaceId) !== lower(env.DYNAMAX_WORKSPACE_ID)
      || lower(prepared.ActorUsername) !== actorUsername(user)
      || lower(prepared.BranchId) !== lower(input.BranchId)
      || lower(prepared.SchoolSection) !== lower(input.SchoolSection)
      || lower(prepared.BatchDigest) !== lower(input.BatchDigest)) {
    throw failure('The CBT score synchronization preparation does not match this workspace or approved batch.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_MISMATCH');
  }
  const allowedCollections = new Set([
    ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
    ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,
    ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches,
    ACADEMIC_MANAGEMENT_COLLECTIONS.audit
  ]);
  const writes = Array.isArray(prepared.Writes) ? prepared.Writes : [];
  const rejectionOnly = prepared.Receipt?.ImportedRows === 0 && prepared.Receipt?.RejectedCount > 0
    && writes.length === 2 && writes.every(write => [ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches,
      ACADEMIC_MANAGEMENT_COLLECTIONS.audit].includes(write.collectionPath));
  if ((!rejectionOnly && writes.length < 4) || writes.length > 500
      || writes.some((write) => !allowedCollections.has(clean(write?.collectionPath)))) {
    throw failure('The CBT score synchronization preparation contains invalid database writes.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_INVALID');
  }
  if (!writes.some((write) => clean(write.collectionPath) === ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches
      && clean(write.documentId) === clean(prepared.SyncId))) {
    throw failure('The CBT score synchronization preparation is incomplete.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_INVALID');
  }
  if (!rejectionOnly && !writes.some((write) => write.collectionPath === ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships
    && write.updateMask?.includes('ScoreHistoryRevision') && clean(write.updateTime))) {
    throw failure('Prepare the CBT batch again so its student memberships can be checked safely.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_EXPIRED');
  }
  return prepared;
}

function identityPublicKeyBytes(pem) {
  const normalized = clean(pem)
    .replace(/\\n/g, '\n')
    .replace('-----BEGIN PUBLIC KEY-----', '')
    .replace('-----END PUBLIC KEY-----', '')
    .replace(/\s+/g, '');
  if (!normalized) throw failure('The local CBT encryption key is missing.');
  try {
    const binary = atob(normalized);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch (_error) {
    throw failure('The local CBT encryption key is invalid.');
  }
}

export async function encryptLocalCbtIdentityPackage(publicKeyPem, payload, aad) {
  let publicKey;
  try {
    publicKey = await crypto.subtle.importKey(
      'spki',
      identityPublicKeyBytes(publicKeyPem),
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt']
    );
  } catch (_error) {
    throw failure('The local CBT encryption key is invalid.');
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const rawKey = await crypto.subtle.exportKey('raw', key);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv: nonce, additionalData: identityEncoder.encode(aad)
  }, key, identityEncoder.encode(JSON.stringify(payload)));
  const wrappedKey = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawKey);
  return {
    Version: 'dynamax-local-cbt-identity-v1',
    Algorithm: 'RSA-OAEP-256+A256GCM',
    Aad: aad,
    WrappedKey: identityBase64Url(wrappedKey),
    Nonce: identityBase64Url(nonce),
    Ciphertext: identityBase64Url(ciphertext)
  };
}

export const ACADEMIC_MANAGEMENT_COLLECTIONS = Object.freeze({
  sessions: 'academicSessions',
  terms: 'academicTerms',
  classes: 'academicClasses',
  armTemplates: 'academicArmTemplates',
  arms: 'academicArms',
  subjects: 'academicSubjects',
  departments: 'academicDepartments',
  offerings: 'academicSubjectOfferings',
  teacherAllocations: 'academicTeacherAllocations',
  studentMemberships: 'academicStudentMemberships',
  studentMovements: 'academicStudentMovements',
  timetableSettings: 'academicTimetableSettings',
  schoolCalendars: 'academicSchoolCalendars',
  timetableConstraints: 'academicTimetableConstraints',
  timetableVersions: 'academicTimetableVersions',
  timetableEntries: 'academicTimetableEntries',
  timetableSubstitutions: 'academicTimetableSubstitutions',
  studentAttendance: 'academicStudentAttendance',
  attendanceCorrections: 'academicAttendanceCorrections',
  scoreSheets: 'academicScoreSheets',
  studentScores: 'academicStudentScores',
  scoreImports: 'academicScoreImports',
  scoreSyncBatches: 'academicScoreSyncBatches',
  cbtTests: 'academicCbtTests',
  termResults: 'academicResults',
  resultClearances: 'academicResultClearances',
  resultEvents: 'academicResultEvents',
  cumulativeResults: 'academicCumulativeResults',
  cumulativeEvents: 'academicCumulativeEvents',
  promotionDecisions: 'academicPromotionDecisions',
  promotionEvents: 'academicPromotionEvents',
  transcripts: 'academicTranscripts',
  transcriptEvents: 'academicTranscriptEvents',
  audit: 'academicManagementAudit'
});

export const ACADEMIC_SCOREBOOK_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'teacherAllocations',
  'studentMemberships', 'scoreSheets', 'studentScores', 'scoreImports', 'scoreSyncBatches'
]);

export const ACADEMIC_CBT_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'teacherAllocations',
  'studentMemberships', 'cbtTests'
]);

export const ACADEMIC_SUBJECT_TEACHER_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'departments',
  'offerings', 'teacherAllocations'
]);

export const ACADEMIC_CLASS_TEACHER_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'teacherAllocations'
]);

export const ACADEMIC_CLASSROOM_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'armTemplates', 'arms', 'departments',
  'teacherAllocations', 'studentMemberships'
]);

export const ACADEMIC_STRUCTURE_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'armTemplates', 'arms', 'subjects',
  'departments', 'studentMemberships'
]);

export const ACADEMIC_BULK_SETUP_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'armTemplates', 'arms'
]);

export const ACADEMIC_DEPARTMENT_STATE_KEYS = Object.freeze(['subjects', 'departments']);

export const ACADEMIC_OFFERING_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'departments', 'offerings'
]);

export const ACADEMIC_STUDENT_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'departments', 'offerings',
  'teacherAllocations', 'studentMemberships', 'studentMovements'
]);

export const ACADEMIC_TIMETABLE_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'teacherAllocations',
  'studentMemberships', 'timetableSettings', 'schoolCalendars', 'timetableConstraints',
  'timetableVersions', 'timetableEntries', 'timetableSubstitutions', 'studentAttendance'
]);

export const ACADEMIC_ATTENDANCE_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'teacherAllocations',
  'studentMemberships', 'schoolCalendars', 'timetableVersions', 'timetableEntries',
  'studentAttendance', 'attendanceCorrections'
]);

export const ACADEMIC_RESULTS_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'teacherAllocations',
  'studentMemberships', 'schoolCalendars', 'studentAttendance', 'scoreSheets', 'studentScores',
  'termResults', 'resultEvents'
]);

// Calculation needs no teacher directory, lifecycle history or other classrooms.
// Marks are fetched after the selected sheets, using their stable identities.
export const ACADEMIC_RESULT_CALCULATION_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'studentMemberships',
  'schoolCalendars', 'studentAttendance', 'scoreSheets', 'termResults'
]);

export const ACADEMIC_OUTCOMES_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'teacherAllocations',
  'studentMemberships', 'termResults', 'cumulativeResults', 'cumulativeEvents',
  'promotionDecisions', 'promotionEvents', 'transcripts', 'transcriptEvents'
]);

export const ACADEMIC_ANALYSIS_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'departments',
  'teacherAllocations', 'studentMemberships', 'termResults',
  'cumulativeResults', 'promotionDecisions'
]);

export const ACADEMIC_CLEARANCE_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'studentMemberships', 'resultClearances'
]);

export const ACADEMIC_READINESS_STATE_KEYS = Object.freeze([
  'sessions', 'terms', 'classes', 'arms', 'subjects', 'studentMemberships',
  'scoreSheets', 'studentScores', 'termResults'
]);

export const ACADEMIC_SUMMARY_STATE_KEYS = Object.freeze([
  'classes', 'arms', 'armTemplates', 'subjects', 'departments',
  'teacherAllocations', 'studentMemberships'
]);

export const ACADEMIC_VIEW_STATE_KEYS = Object.freeze({
  audit: ['sessions', 'terms'],
  classrooms: ACADEMIC_CLASSROOM_STATE_KEYS,
  classstaff: ACADEMIC_CLASS_TEACHER_STATE_KEYS,
  structure: ACADEMIC_STRUCTURE_STATE_KEYS,
  bulksetup: ACADEMIC_BULK_SETUP_STATE_KEYS,
  departments: ACADEMIC_DEPARTMENT_STATE_KEYS,
  offerings: ACADEMIC_OFFERING_STATE_KEYS,
  teachers: ACADEMIC_SUBJECT_TEACHER_STATE_KEYS,
  students: ACADEMIC_STUDENT_STATE_KEYS,
  timetable: ACADEMIC_TIMETABLE_STATE_KEYS,
  presence: ACADEMIC_ATTENDANCE_STATE_KEYS,
  attendance: ACADEMIC_ATTENDANCE_STATE_KEYS,
  scorebook: ACADEMIC_SCOREBOOK_STATE_KEYS,
  results: ACADEMIC_RESULTS_STATE_KEYS,
  outcomes: ACADEMIC_OUTCOMES_STATE_KEYS,
  analysis: ACADEMIC_ANALYSIS_STATE_KEYS,
  clearances: ACADEMIC_CLEARANCE_STATE_KEYS,
  readiness: ACADEMIC_READINESS_STATE_KEYS,
  cbt: ACADEMIC_CBT_STATE_KEYS
});

function normalizedAcademicView(value = '') {
  const view = lower(value).replace(/[^a-z]/g, '');
  if (['teacher', 'subjectteacher', 'subjectteachers'].includes(view)) return 'teachers';
  if (['classteacher', 'classteachers', 'classstaff'].includes(view)) return 'classstaff';
  if (['catalogue', 'catalogues'].includes(view)) return 'structure';
  return Object.hasOwn(ACADEMIC_VIEW_STATE_KEYS, view) ? view : 'classrooms';
}

export function academicManagementViewStateKeys(value = '', permissions = {}) {
  const view = permissions.financeView ? 'clearances' : normalizedAcademicView(value);
  return ACADEMIC_VIEW_STATE_KEYS[view];
}

const ACADEMIC_VIEW_PEOPLE = Object.freeze({
  audit: { staff: false, students: false },
  classrooms: { staff: true, students: true },
  classstaff: { staff: true, students: false },
  structure: { staff: false, students: false },
  bulksetup: { staff: false, students: false },
  departments: { staff: false, students: false },
  offerings: { staff: false, students: false },
  teachers: { staff: true, students: false },
  students: { staff: true, students: true },
  timetable: { staff: true, students: true },
  presence: { staff: false, students: true },
  attendance: { staff: false, students: true },
  scorebook: { staff: true, students: true },
  results: { staff: false, students: true },
  outcomes: { staff: true, students: true },
  analysis: { staff: true, students: true },
  clearances: { staff: false, students: true },
  readiness: { staff: false, students: false },
  cbt: { staff: true, students: true }
});

export const ACADEMIC_SESSION_STATUSES = Object.freeze(['Planned', 'Active', 'Closed', 'Archived']);
export const ACADEMIC_TERM_STATUSES = Object.freeze(['Planned', 'Active', 'Closed', 'Archived']);
export const ACADEMIC_RECORD_STATUSES = Object.freeze(['Active', 'Inactive', 'Archived']);
export const ACADEMIC_MEMBERSHIP_STATUSES = Object.freeze(['Active', 'Inactive', 'Withdrawn', 'Archived']);
export const ACADEMIC_SUBJECT_ROLES = Object.freeze(['Core', 'Trade', 'Optional']);
export const ACADEMIC_SENIOR_CHOICE_ROLES = Object.freeze(['Trade', 'Optional']);
const ACADEMIC_IMPORT_PROFILE_FIELDS = ['Gender', 'DateOfBirth', 'Nationality', 'StateOfOrigin', 'LGA', 'Religion', 'NIN', 'PreviousSchool', 'StudentType', 'BillingCategory', 'EnrollmentCategory', 'AcademicProgress', 'ParentName', 'ParentPhone', 'ParentEmail', 'FatherName', 'FatherPhone', 'FatherEmail', 'FatherOccupation', 'FatherOfficeAddress', 'MotherName', 'MotherPhone', 'MotherEmail', 'MotherOccupation', 'MotherOfficeAddress', 'GuardianName', 'GuardianPhone', 'GuardianEmail', 'LivingWith', 'ResidentialAddress', 'CityArea', 'StateOfResidence', 'BloodGroup', 'Genotype', 'MedicalCondition', 'EmergencyContactName', 'EmergencyContactPhone', 'ProfileCompletionStatus'];
export const ACADEMIC_STUDENT_IMPORT_COLUMNS = Object.freeze([
  'StudentRef', 'FirstName', 'Surname', 'MiddleName', 'ClassCode', 'ArmCode', 'CoreSubjectCodes',
  'TradeSubjectCodes', 'OptionalSubjectCodes', 'Reason', ...ACADEMIC_IMPORT_PROFILE_FIELDS
]);
export const ACADEMIC_STUDENT_IMPORT_REQUIRED_COLUMNS = Object.freeze([
  'FirstName', 'Surname', 'ClassCode'
]);
export const ACADEMIC_STUDENT_MOVEMENT_TYPES = Object.freeze([
  'Allocation', 'Class Transfer', 'Arm Transfer', 'Department Change', 'Subject Change', 'Withdrawal', 'Reinstatement'
]);
export const ACADEMIC_SCHOOL_STAGES = Object.freeze(['primary', 'junior-secondary', 'senior-secondary']);
export const ACADEMIC_TEACHER_ALLOCATION_ROLES = Object.freeze(['Subject Teacher', 'Form Teacher', 'Assistant Teacher']);

const STRUCTURE_MANAGERS = new Set([
  'Super Admin', 'Principal', 'Vice Principal Academics', 'Vice Principal Administration',
  'Head Teacher', 'Assistant Head Teacher', 'Management', 'ICT'
]);
const ALLOCATION_MANAGERS = new Set([...STRUCTURE_MANAGERS, 'Admissions Officer']);
const TIMETABLE_MANAGERS = new Set([...STRUCTURE_MANAGERS, 'Examination Officer']);
const TIMETABLE_PUBLISHERS = new Set([
  'Super Admin', 'Principal', 'Vice Principal Academics', 'Vice Principal Administration',
  'Head Teacher', 'Assistant Head Teacher', 'Management', 'ICT'
]);
const SCORE_REVIEWERS = new Set([...STRUCTURE_MANAGERS, 'Examination Officer']);
const SCORE_APPROVERS = new Set([...STRUCTURE_MANAGERS, 'Examination Officer']);
const FINANCE_CLEARANCE_MANAGERS = new Set([...STRUCTURE_MANAGERS, 'Accounts Officer', 'Finance Officer']);

function failure(message, status = 400, code = '', details = {}) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  if (Array.isArray(details.issues)) {
    error.issues = details.issues.map(clean).filter(Boolean);
    error.issueCount = Math.max(error.issues.length, Number(details.issueCount || 0));
  }
  return error;
}

function activeValue(value, fallback = true) {
  if (typeof value === 'boolean') return value;
  const normalized = lower(value);
  if (!normalized) return fallback;
  return !['no', 'false', '0', 'inactive', 'disabled', 'archived', 'closed'].includes(normalized);
}

function oneOf(value, choices, fallback) {
  const wanted = lower(value);
  return choices.find((choice) => lower(choice) === wanted) || fallback;
}

export function academicOfferingSubjectRole(offering = {}, schoolStage = '') {
  if (schoolStageValue(schoolStage) === 'junior-secondary') return 'Core';
  return oneOf(
    offering.SubjectRole || offering.RequirementType,
    ACADEMIC_SUBJECT_ROLES,
    offering.Compulsory === true ? 'Core' : 'Optional'
  );
}

function wholeNumber(value, fallback = 0, minimum = 0, maximum = 1000000) {
  if (value === '' || value === undefined || value === null) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.floor(number)));
}

function dateValue(value, label, required = true) {
  const date = clean(value);
  if (!date && !required) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw failure(`Enter a valid ${label}.`);
  return date;
}

function assertDateOrder(start, end, label) {
  if (start && end && start > end) throw failure(`${label} end date cannot be before its start date.`);
}

function uniqueIds(value) {
  const supplied = Array.isArray(value) ? value : clean(value).split(',');
  return [...new Set(supplied.map((item) => clean(item)).filter(Boolean))];
}

function schoolStageValue(value, section = '', className = '') {
  if (lower(section) === 'primary') return lower(value) === 'nursery' ? 'nursery' : 'primary';
  const wanted = lower(value).replace(/[\s_]+/g, '-');
  if (['junior', 'jss', 'junior-secondary'].includes(wanted)) return 'junior-secondary';
  if (['senior', 'sss', 'senior-secondary'].includes(wanted)) return 'senior-secondary';
  const name = lower(className);
  if (/\b(jss|junior)(?:[\s_-]*\d+)?\b/.test(name)) return 'junior-secondary';
  if (/\b(sss?|senior)(?:[\s_-]*\d+)?\b/.test(name)) return 'senior-secondary';
  if (/\bgrade[\s_-]*(?:10|11|12)\b/.test(name)) return 'senior-secondary';
  return '';
}

function academicId(...parts) {
  const normalized = parts.map((part) => safeScopeId(part, '')).filter(Boolean);
  if (normalized.length !== parts.length) throw failure('Academic record identifiers cannot be blank.');
  return normalized.join('__');
}

function legacyDocumentId(value) {
  return clean(value)
    .replace(/[\/\\?#\[\]]/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/-+/g, '-')
    .slice(0, 140);
}

function actorName(user = {}) {
  return clean(user.displayName || user.DisplayName || user.username || user.Username) || 'Administrator';
}

function actorUsername(user = {}) {
  return lower(user.username || user.Username);
}

function recordId(row = {}) {
  return clean(
    row.RecordId || row.recordId || row.ClearanceId || row.TranscriptEventId || row.TranscriptId || row.PromotionEventId || row.PromotionDecisionId || row.CumulativeEventId || row.CumulativeResultId || row.ResultEventId || row.ResultId || row.CbtTestId || row.ImportId || row.ScoreId || row.SheetId || row.SubstitutionId || row.AttendanceId || row.EntryId || row.VersionId || row.ConstraintId || row.SchoolCalendarId || row.TimetableSettingId
      || row.MovementId || row.MembershipId || row.AllocationId || row.OfferingId
      || row.DepartmentId || row.SubjectId || row.ArmId || row.ArmTemplateId || row.ClassId || row.TermId || row.SessionId || row.__id
  );
}

function statusActive(row) {
  if (!row || typeof row !== 'object') return false;
  return row.ActiveRosterExcluded !== true && !['archived', 'inactive', 'closed', 'withdrawn', 'cancelled',
    'on leave', 'suspended', 'expelled', 'graduated', 'transferred', 'left school', 'deceased'].includes(lower(row.Status));
}

export function academicSeniorCoreSubjectIds(departments = []) {
  return uniqueIds((departments || []).filter(statusActive).flatMap((department) => department.CoreSubjectIds || []));
}

export function academicStudentDepartmentForClassroom(membership = {}, classroom = {}) {
  // Department is a classroom property. Blank means mixed, not a fallback to
  // the student's legacy department (which may describe an old placement).
  return clean(classroom?.DepartmentId);
}

function publicRecord(row = {}) {
  const copy = { ...row, RecordId: recordId(row), RevisionToken: clean(row.__updateTime) };
  delete copy.__name;
  delete copy.__id;
  delete copy.__createTime;
  delete copy.__updateTime;
  delete copy.__scopePath;
  delete copy.GenerationPlan;
  return copy;
}

function isSchoolEdition(user = {}) {
  return lower(user.edition || user.Edition || user.OrganisationEdition || user.OrganizationEdition) === 'school';
}

function isAcademicsDepartmentUser(user = {}) {
  const role = lower(user.role || user.Role);
  const department = lower(user.department || user.Department);
  return role === 'department user' && department === 'academics';
}

function isAcademicsDepartmentStaff(row = {}) {
  return lower(row.Role || row.role) === 'teacher' || lower(row.Department || row.department) === 'academics';
}

export function academicSubjectTeacherCandidates(rows = [], schoolSection = '') {
  const section = lower(schoolSection);
  return (rows || []).filter((row) => {
    if (!activeValue(row.Active, true) || !isAcademicsDepartmentStaff(row)) return false;
    const assignedSection = lower(row.SchoolSectionAccess || row.schoolSectionAccess || 'all');
    return !section || !['primary', 'secondary'].includes(assignedSection) || assignedSection === section;
  });
}

// Only authenticated web routes may attach this marker. JSON request fields and
// the desktop backend cannot opt into the web companion's ICT authority.
const ACADEMIC_WEB_ACTOR = Symbol('academic-web-actor');
export function academicWebActor(user = {}) {
  return { ...user, [ACADEMIC_WEB_ACTOR]: true };
}

export function academicManagementCapabilities(user = {}) {
  const role = modulePermissionRole(user, 'academics');
  const allowed = new Set((user.allowedSections || user.TabAccess || []).map(clean).filter(Boolean));
  const school = isSchoolEdition(user);
  const academicsDepartmentUser = !hasFullModuleAccess(user, 'academics') && isAcademicsDepartmentUser(user);
  const enabled = school && (allowed.has('academics') || academicsDepartmentUser);
  const accountRole = lower(user.assignedRole || user.AssignedRole || user.role || user.Role || user.UserRole);
  const profileAdmin = ['admin','super admin'].includes(accountRole) && allowed.has('students');
  const assignedProfiles = accountRole === 'teacher' || isAcademicsDepartmentUser(user);
  return {
    enabled,
    fullAcademicAccess: enabled && clean(user.assignedRole || user.role || user.Role) === 'ICT' && user[ACADEMIC_WEB_ACTOR] === true,
    canManageStructure: enabled && STRUCTURE_MANAGERS.has(role),
    canManageAllocations: enabled && ALLOCATION_MANAGERS.has(role),
    canDownloadClassProfiles: enabled && (assignedProfiles || profileAdmin || (ALLOCATION_MANAGERS.has(role) && allowed.has('students'))),
    canDownloadAllArmProfiles: enabled && profileAdmin,
    classProfilesAssignedOnly: enabled && assignedProfiles,
    canAllocateClassStudents: enabled && (ALLOCATION_MANAGERS.has(role)
      || (user[ACADEMIC_WEB_ACTOR] === true && (role === 'Teacher' || academicsDepartmentUser))),
    canConfigureClassStudentSubjects: enabled && (ALLOCATION_MANAGERS.has(role) || role === 'Teacher' || academicsDepartmentUser),
    canApproveSubjectChanges: enabled && STRUCTURE_MANAGERS.has(role),
    canManageTimetables: enabled && TIMETABLE_MANAGERS.has(role),
    canPublishTimetables: enabled && TIMETABLE_PUBLISHERS.has(role),
    canMarkAttendance: enabled && (TIMETABLE_MANAGERS.has(role) || role === 'Teacher' || academicsDepartmentUser),
    canEnterScores: enabled && (SCORE_REVIEWERS.has(role) || role === 'Teacher' || academicsDepartmentUser),
    canApplyScoreLayout: enabled && (STRUCTURE_MANAGERS.has(role) || role === 'Teacher' || academicsDepartmentUser),
    canCreateCbt: enabled && (SCORE_REVIEWERS.has(role) || role === 'Teacher' || academicsDepartmentUser),
    canReviewScores: enabled && SCORE_REVIEWERS.has(role),
    // Viewing a register does not confer score review, editing or publication.
    canViewClassScoreRegister: enabled && (SCORE_REVIEWERS.has(role)
      || (user[ACADEMIC_WEB_ACTOR] === true && ['Director', 'Admin', 'Admissions Officer'].includes(role))),
    canViewClassroomScores: enabled && user[ACADEMIC_WEB_ACTOR] === true && (SCORE_REVIEWERS.has(role)
      || ['Director', 'Admin', 'Admissions Officer', 'Teacher'].includes(role) || academicsDepartmentUser),
    canApproveScores: enabled && SCORE_APPROVERS.has(role),
    canManageScoreCorrections: enabled && STRUCTURE_MANAGERS.has(role),
    canCalculateResults: enabled && SCORE_REVIEWERS.has(role),
    canReviewResults: enabled && SCORE_REVIEWERS.has(role),
    canPublishResults: enabled && SCORE_APPROVERS.has(role),
    canCalculateCumulativeResults: enabled && SCORE_REVIEWERS.has(role),
    canViewResultsAnalysis: enabled && STRUCTURE_MANAGERS.has(role),
    canManagePromotions: enabled && SCORE_APPROVERS.has(role),
    canIssueTranscripts: enabled && SCORE_APPROVERS.has(role),
    canManageFinancialClearance: enabled && FINANCE_CLEARANCE_MANAGERS.has(role),
    canImportScores: enabled && (SCORE_REVIEWERS.has(role) || role === 'Teacher' || academicsDepartmentUser),
    canArchive: enabled && STRUCTURE_MANAGERS.has(role),
    canDelete: enabled && STRUCTURE_MANAGERS.has(role),
    teacherView: enabled && (role === 'Teacher' || academicsDepartmentUser),
    financeView: enabled && ['Accounts Officer', 'Finance Officer'].includes(role)
  };
}

function requireCapability(user, capability = 'enabled') {
  const permissions = academicManagementCapabilities(user);
  if (permissions[capability]) return permissions;
  throw failure('This staff account is not permitted to use Academic Management.', 403, 'ACADEMIC_ACCESS_FORBIDDEN');
}

function requireWritableSubscription(user = {}) {
  if (user.subscriptionActive === false) {
    throw failure(user.subscriptionMessage || 'The organisation subscription is not active.', 402, 'SUBSCRIPTION_REQUIRED');
  }
  if (user.subscriptionReadOnly === true) {
    throw failure(user.subscriptionMessage || 'Academic records are read-only during the payment grace period.', 403, 'SUBSCRIPTION_READ_ONLY');
  }
}

export function scopedSection(input = {}, required = true) {
  const value = lower(input.SchoolSection || input.schoolSection || input.Section || input.section);
  if (!value && !required) return '';
  if (value === 'all' && !required) return '';
  if (!['primary', 'secondary'].includes(value)) throw failure('Choose Primary or Secondary school section.');
  return value;
}

export function academicCanConfigureClassStudentSubjects(user = {}, allocations = [], input = {}, permissions = academicManagementCapabilities(user)) {
  if (permissions.canManageAllocations) return true;
  if (!permissions.canConfigureClassStudentSubjects || !permissions.teacherView) return false;
  const username = actorUsername(user);
  return (allocations || []).some((row) => statusActive(row)
    && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole))
    && lower(row.TeacherUsername) === username
    && row.SessionId === input.SessionId && row.TermId === input.TermId
    && row.ClassId === input.ClassId && row.ArmId === input.ArmId);
}

// Initial placement is deliberately separate from transfer/import authority.
export function academicStudentAllocationClassrooms(state = {}, user = {}, input = {}) {
  const permissions = academicManagementCapabilities(user);
  if (!permissions.canAllocateClassStudents) return [];
  const inScope = row => lower(row.BranchId || 'main') === lower(input.BranchId)
    && lower(row.SchoolSection || 'secondary') === lower(input.SchoolSection);
  return (state.arms || []).filter(arm => statusActive(arm) && inScope(arm)
    && (state.classes || []).some(row => row.ClassId === arm.ClassId && statusActive(row) && inScope(row))
    && (permissions.canManageAllocations || (state.teacherAllocations || []).some(row => statusActive(row)
      && inScope(row) && lower(row.TeacherUsername) === actorUsername(user)
      && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole))
      && row.SessionId === input.SessionId && row.TermId === input.TermId
      && row.ClassId === arm.ClassId && row.ArmId === arm.ArmId)));
}

export function academicInitialAllocationCandidates(state = {}, students = [], classrooms = [], input = {}) {
  const classIds = new Set(classrooms.map(row => row.ClassId));
  const classes = (state.classes || []).filter(row => classIds.has(row.ClassId));
  return students.filter(student => {
    const schoolClass = classes.find(row => academicStudentMatchesClass(student, row));
    if (!schoolClass) return false;
    try {
      assertStudentCanHaveActiveMembership(student, { Status: 'Active' });
      const existing = findAcademicStudentMembership(state.studentMemberships, { ...input, StudentRef: studentReference(student) });
      return !existing || (academicMembershipCanReceiveInitialArm(existing, {
        sessionId: input.SessionId, termId: input.TermId, classId: schoolClass.ClassId
      }) && !existing.PendingSubjectChange);
    } catch { return false; } // Conflicting/history-only placements require an administrator.
  });
}

export function academicLegacyClassCompatibilityEnabled(input = {}) {
  // Kept for older consumers: every branch now uses the academic catalogue.
  // A web request must never write organisation-wide legacy class defaults.
  return false;
}

function assertUserSection(user = {}, section = '') {
  const assigned = lower(user.schoolSectionAccess || user.SchoolSectionAccess || 'all');
  if (assigned !== 'all' && section && assigned !== section) {
    throw failure('This staff account is restricted to another school section.', 403, 'ACADEMIC_SECTION_FORBIDDEN');
  }
}

async function academicScope(env, user = {}, input = {}, { requireSection = false } = {}) {
  const structure = await getSchoolStructure(env);
  const requestedBranch = clean(input.BranchId || input.branchId || user.branchId || user.BranchId);
  if (!requestedBranch || lower(requestedBranch) === 'all') {
    throw failure('Select one school branch before opening Academic Management.', 400, 'ACADEMIC_BRANCH_REQUIRED');
  }
  const branchId = enforceActorBranch(user, requestedBranch, '', structure.ActiveBranchId || 'main');
  const branch = structure.Branches.find((row) => lower(row.Id || row.id) === lower(branchId));
  if (!branch) throw failure('The selected branch is not configured for this school.', 403, 'ACADEMIC_BRANCH_FORBIDDEN');
  const requestedSection = scopedSection(input, requireSection);
  const assignedSection = lower(user.schoolSectionAccess || user.SchoolSectionAccess || 'all');
  const section = requestedSection || (assignedSection !== 'all' ? assignedSection : '');
  assertUserSection(user, section);
  return {
    branchId: safeScopeId(branchId),
    section,
    structure
  };
}

export function normalizeAcademicSession(input = {}, context = {}, existing = null) {
  const name = clean(input.Name || input.SessionName || input.AcademicSession);
  if (!name) throw failure('Enter the academic session name, for example 2026/2027.');
  const startDate = dateValue(input.StartDate, 'session start date');
  const endDate = dateValue(input.EndDate, 'session end date');
  assertDateOrder(startDate, endDate, 'Academic session');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const sessionId = clean(existing?.SessionId || input.SessionId || input.RecordId)
    || academicId('session', branchId, section, name);
  return {
    ...(existing || {}), RecordId: sessionId, SessionId: sessionId, Name: name,
    StartDate: startDate, EndDate: endDate,
    Status: oneOf(input.Status, ACADEMIC_SESSION_STATUSES, existing?.Status || 'Planned'),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicTerm(input = {}, context = {}, existing = null) {
  const sessionId = clean(input.SessionId || existing?.SessionId);
  const name = clean(input.Name || input.TermName || input.Term);
  if (!sessionId) throw failure('Choose the academic session for this term.');
  if (!name) throw failure('Enter the term name.');
  const startDate = dateValue(input.StartDate, 'term start date');
  const endDate = dateValue(input.EndDate, 'term end date');
  assertDateOrder(startDate, endDate, 'Academic term');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const termId = clean(existing?.TermId || input.TermId || input.RecordId)
    || academicId(sessionId, 'term', section, name);
  return {
    ...(existing || {}), RecordId: termId, TermId: termId, SessionId: sessionId, Name: name,
    StartDate: startDate, EndDate: endDate,
    Status: oneOf(input.Status, ACADEMIC_TERM_STATUSES, existing?.Status || 'Planned'),
    HideStartDateOnResults: activeValue(input.HideStartDateOnResults, existing?.HideStartDateOnResults === true),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicClass(input = {}, context = {}, existing = null) {
  const name = clean(input.Name || input.ClassName);
  if (!name) throw failure('Enter the class name.');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const schoolStage = schoolStageValue(input.SchoolStage || input.SecondaryDivision || existing?.SchoolStage, section, name);
  if (section === 'secondary' && !schoolStage) throw failure('Choose Junior Secondary or Senior Secondary for this class.');
  const classId = clean(existing?.ClassId || input.ClassId || input.RecordId) || academicId('class', branchId, section, name);
  return {
    ...(existing || {}), RecordId: classId, ClassId: classId, Name: name,
    Code: clean(input.Code || input.ClassCode || existing?.Code) || safeScopeId(name, 'class').toUpperCase(),
    Capacity: wholeNumber(input.Capacity, wholeNumber(existing?.Capacity, 0), 0, 10000),
    SortOrder: wholeNumber(input.SortOrder, wholeNumber(existing?.SortOrder, 100), 1, 10000),
    NextClassId: clean(input.NextClassId ?? existing?.NextClassId),
    SchoolStage: schoolStage,
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    LegacyDocumentId: clean(existing?.LegacyDocumentId) || legacyDocumentId(name),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicDepartment(input = {}, context = {}, existing = null) {
  const name = clean(input.Name || input.DepartmentName);
  const code = clean(input.Code || input.DepartmentCode).toUpperCase();
  if (!name) throw failure('Enter the senior secondary department name.');
  if (!code) throw failure('Enter a stable department code.');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  if (section !== 'secondary') throw failure('Academic departments are available only in Secondary school.');
  const departmentId = clean(existing?.DepartmentId || input.DepartmentId || input.RecordId)
    || academicId('department', branchId, 'senior-secondary', code);
  return {
    ...(existing || {}), RecordId: departmentId, DepartmentId: departmentId,
    Name: name, Code: code,
    CoreSubjectIds: uniqueIds(input.CoreSubjectIds ?? existing?.CoreSubjectIds ?? []),
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: 'secondary', SchoolStage: 'senior-secondary'
  };
}

export function normalizeAcademicArm(input = {}, context = {}, existing = null) {
  const classId = clean(input.ClassId || existing?.ClassId);
  const name = clean(input.Name || input.ArmName || input.ClassArm);
  if (!classId) throw failure('Choose the class for this arm.');
  if (!name) throw failure('Enter the arm name.');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const armId = clean(existing?.ArmId || input.ArmId || input.RecordId) || academicId(classId, 'arm', name);
  return {
    ...(existing || {}), RecordId: armId, ArmId: armId, ClassId: classId, Name: name,
    ArmTemplateId: clean(input.ArmTemplateId ?? existing?.ArmTemplateId),
    DepartmentId: clean(input.DepartmentId ?? existing?.DepartmentId),
    IsClassroom: activeValue(input.IsClassroom ?? existing?.IsClassroom, false),
    Code: clean(input.Code || input.ArmCode || existing?.Code).toUpperCase(),
    Capacity: wholeNumber(input.Capacity, wholeNumber(existing?.Capacity, 0), 0, 10000),
    Room: clean(input.Room ?? existing?.Room),
    SortOrder: wholeNumber(input.SortOrder, wholeNumber(existing?.SortOrder, 100), 1, 10000),
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicArmTemplate(input = {}, context = {}, existing = null) {
  const name = clean(input.Name || input.ArmName || input.TemplateName);
  if (!name) throw failure('Enter the reusable arm name.');
  const code = clean(input.Code || input.ArmCode || existing?.Code).toUpperCase()
    || safeScopeId(name, 'ARM').toUpperCase();
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const templateId = clean(existing?.ArmTemplateId || input.ArmTemplateId || input.RecordId)
    || academicId('arm-template', branchId, section, code);
  return {
    ...(existing || {}), RecordId: templateId, ArmTemplateId: templateId,
    Name: name, Code: code,
    DefaultCapacity: wholeNumber(input.DefaultCapacity ?? input.Capacity, wholeNumber(existing?.DefaultCapacity, 0), 0, 10000),
    SortOrder: wholeNumber(input.SortOrder, wholeNumber(existing?.SortOrder, 100), 1, 10000),
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicSubject(input = {}, context = {}, existing = null) {
  const name = clean(input.Name || input.SubjectName);
  const code = clean(input.Code || input.SubjectCode).toUpperCase();
  if (!name) throw failure('Enter the subject name.');
  if (!code) throw failure('Enter a stable subject code.');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const subjectId = clean(existing?.SubjectId || input.SubjectId || input.RecordId) || academicId('subject', branchId, section, code);
  const seniorChoiceRole = input.SeniorChoiceRole === undefined
    ? oneOf(existing?.SeniorChoiceRole, ACADEMIC_SENIOR_CHOICE_ROLES, '')
    : oneOf(input.SeniorChoiceRole, ACADEMIC_SENIOR_CHOICE_ROLES, '');
  const assessmentCategory = clean(input.AssessmentCategory ?? existing?.AssessmentCategory ?? 'Graded');
  if (!['Graded', 'TimetableOnly'].includes(assessmentCategory)) {
    throw failure('Choose Graded or Timetable-only for the subject assessment category.');
  }
  const record = {
    ...(existing || {}), RecordId: subjectId, SubjectId: subjectId, Name: name, Code: code,
    SeniorChoiceRole: section === 'secondary' ? seniorChoiceRole : '',
    AssessmentCategory: assessmentCategory,
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: section
  };
  delete record.Category;
  delete record.SubjectCategory;
  return record;
}

export function normalizeAcademicOffering(input = {}, context = {}, existing = null) {
  const sessionId = clean(input.SessionId || existing?.SessionId);
  const termId = clean(input.TermId || existing?.TermId);
  const classId = clean(input.ClassId || existing?.ClassId);
  const armId = clean(input.ArmId ?? existing?.ArmId);
  const subjectId = clean(input.SubjectId || existing?.SubjectId);
  if (!sessionId || !termId || !classId || !subjectId) throw failure('Choose a session, term, class and subject for the offering.');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const offeringId = clean(existing?.OfferingId || input.OfferingId || input.RecordId)
    || academicId('offering', branchId, section, sessionId, termId, classId, armId || 'all-arms', subjectId);
  const suppliedRole = clean(input.SubjectRole || input.RequirementType);
  const fallbackRole = input.Compulsory !== undefined
    ? (activeValue(input.Compulsory, false) ? 'Core' : 'Optional')
    : academicOfferingSubjectRole(existing || {});
  const subjectRole = oneOf(suppliedRole, ACADEMIC_SUBJECT_ROLES, fallbackRole);
  return {
    ...(existing || {}), RecordId: offeringId, OfferingId: offeringId,
    SessionId: sessionId, TermId: termId, ClassId: classId, ArmId: armId, SubjectId: subjectId,
    SubjectRole: subjectRole, Compulsory: subjectRole === 'Core',
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicTeacherAllocation(input = {}, context = {}, existing = null) {
  const sessionId = clean(input.SessionId || existing?.SessionId);
  const termId = clean(input.TermId || existing?.TermId);
  const teacherUsername = lower(input.TeacherUsername || input.Username || existing?.TeacherUsername);
  const classId = clean(input.ClassId || existing?.ClassId);
  const armId = clean(input.ArmId ?? existing?.ArmId);
  const allocationRole = oneOf(input.AllocationRole, ACADEMIC_TEACHER_ALLOCATION_ROLES, existing?.AllocationRole || 'Subject Teacher');
  const subjectTeacher = allocationRole === 'Subject Teacher';
  const subjectId = subjectTeacher ? clean(input.SubjectId ?? existing?.SubjectId) : '';
  if (!sessionId || !termId || !teacherUsername || !classId) {
    throw failure('Choose a session, term, teacher and class for this allocation.');
  }
  if (subjectTeacher && !subjectId) throw failure('Choose a subject for a Subject Teacher assignment.');
  if (!subjectTeacher && !armId) throw failure('Choose the class arm for a Form Teacher or Assistant Teacher assignment.');
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const responsibilityId = subjectTeacher ? subjectId : lower(allocationRole);
  const allocationId = clean(existing?.AllocationId || input.AllocationId || input.RecordId)
    || academicId('teacher', branchId, section, sessionId, termId, teacherUsername, classId, armId || 'all-arms', responsibilityId);
  return {
    ...(existing || {}), RecordId: allocationId, AllocationId: allocationId,
    SessionId: sessionId, TermId: termId, TeacherUsername: teacherUsername,
    ClassId: classId, ArmId: armId, SubjectId: subjectId,
    AllocationRole: allocationRole,
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: section
  };
}

// Membership document IDs can outlive an admission-number correction. Identity
// is the student and academic period, never the old spelling of the document ID.
export function sameAcademicMembershipIdentity(left = {}, right = {}) {
  return ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'StudentRef']
    .every((field) => clean(left[field]) && lower(left[field]) === lower(right[field]));
}

export function findAcademicStudentMembership(rows = [], identity = {}) {
  const matches = rows.filter((row) => sameAcademicMembershipIdentity(row, identity));
  const active = matches.filter(statusActive);
  if (active.length > 1) {
    throw failure('This student has duplicate current memberships. Use an authorised transfer to confirm one classroom before allocating or importing again.', 409, 'ACADEMIC_DUPLICATE_MEMBERSHIP');
  }
  if (active.length === 1) return active[0];
  const retained = matches.filter((row) => !clean(row.SupersededByMembershipId));
  if (retained.length > 1) throw failure('This student has multiple historical memberships in this period. Review the membership history before allocating again.', 409, 'ACADEMIC_DUPLICATE_MEMBERSHIP');
  if (retained.length === 1) return retained[0];
  if (matches.length) throw failure('This membership was superseded. Reload and use the retained membership; do not recreate the archived duplicate.', 409, 'ACADEMIC_MEMBERSHIP_SUPERSEDED');
  return null;
}

export function planAcademicDuplicateMembershipRetirement(rows = [], retained = {}, options = {}) {
  if (!statusActive(retained)) return [];
  const duplicates = rows.filter((row) => statusActive(row)
    && recordId(row) !== recordId(retained) && sameAcademicMembershipIdentity(row, retained));
  if (!duplicates.length) return [];
  assertNoPendingSubjectChange(retained);
  if (!recordId(retained) || !clean(retained.__updateTime)
    || duplicates.some((row) => !recordId(row) || !clean(row.__updateTime))) {
    throw failure('Reload the current memberships before retiring duplicates.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  duplicates.forEach(assertNoPendingSubjectChange);
  const timestamp = clean(options.timestamp) || nowIso();
  const reason = clean(options.reason);
  if (!reason) throw failure('A reason is required to retire a duplicate membership.');
  return duplicates.map((before) => ({ before, after: {
    ...withoutMetadata(before), Status: 'Archived', SupersededByMembershipId: recordId(retained),
    SupersededAt: timestamp, SupersededReason: reason,
    UpdatedAt: timestamp, UpdatedBy: clean(options.actor) || 'Academic Management'
  } }));
}

function duplicateMembershipRetirementWrites(state, retained, user, reason, supersededRequests = new Map()) {
  const fields = ['Status', 'SupersededByMembershipId', 'SupersededAt', 'SupersededReason', 'UpdatedAt', 'UpdatedBy'];
  // Only direct web ICT actions supply resolutions, together with their
  // append-only history writes in the same commit. Other callers keep the guard.
  const directIct = academicManagementCapabilities(user).fullAcademicAccess;
  if (supersededRequests.size && !directIct) throw failure('Only web ICT can supersede pending academic requests directly.', 403);
  const rows = state.studentMemberships.map(row => {
    if (!supersededRequests.has(recordId(row))) return row;
    const copy = { ...row };
    delete copy.PendingSubjectChange;
    return copy;
  });
  // A profile reconciliation can leave the retained membership's own request
  // pending. Archiving duplicate copies must not cancel that current request.
  const planningRetained = { ...retained };
  if (directIct) delete planningRetained.PendingSubjectChange;
  return planAcademicDuplicateMembershipRetirement(rows, planningRetained, { reason, actor: actorName(user) })
    .flatMap(({ before, after }) => {
      const resolved = supersededRequests.get(recordId(before));
      const data = Object.fromEntries(fields.map((field) => [field, after[field]]));
      if (resolved) data.LastSupersededSubjectChange = resolved;
      return [
        { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, documentId: recordId(before), data,
          // An omitted masked field is deleted by Firestore, atomically with archival.
          updateMask: resolved ? [...fields, 'PendingSubjectChange', 'LastSupersededSubjectChange'] : fields,
          updateTime: before.__updateTime },
        auditWrite(user, 'RETIRE DUPLICATE MEMBERSHIP', 'studentmembership', after, reason,
          `Duplicate membership ${recordId(before)} archived; current membership ${recordId(retained)} retained. All scores, results and movement history preserved.`)
      ];
    });
}

export function normalizeAcademicStudentMembership(input = {}, context = {}, existing = null) {
  if (clean(existing?.SupersededByMembershipId)) {
    throw failure('This duplicate membership was archived. Reload and use the retained current membership.', 409, 'ACADEMIC_MEMBERSHIP_SUPERSEDED');
  }
  const sessionId = clean(input.SessionId || existing?.SessionId);
  const termId = clean(input.TermId || existing?.TermId);
  const studentRef = clean(input.StudentRef || input.AdmissionNo || existing?.StudentRef);
  const classId = clean(input.ClassId || existing?.ClassId);
  const armId = clean(input.ArmId || existing?.ArmId);
  if (!sessionId || !termId || !studentRef || !classId || (!armId && context.allowMissingArm !== true)) {
    throw failure('Choose a session, term, student, class and arm for this membership.');
  }
  const branchId = safeScopeId(context.branchId || input.BranchId || existing?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || existing?.SchoolSection });
  const membershipId = clean(existing?.MembershipId || input.MembershipId || input.RecordId)
    || academicId('student', branchId, section, sessionId, termId, studentRef);
  return {
    ...(existing || {}), RecordId: membershipId, MembershipId: membershipId,
    SessionId: sessionId, TermId: termId, StudentRef: studentRef,
    ClassId: classId, ArmId: armId, DepartmentId: clean(input.DepartmentId ?? existing?.DepartmentId),
    SubjectIds: uniqueIds(input.SubjectIds ?? existing?.SubjectIds ?? []),
    CoreSubjectIds: uniqueIds(input.CoreSubjectIds ?? existing?.CoreSubjectIds ?? []),
    TradeSubjectIds: uniqueIds(input.TradeSubjectIds ?? existing?.TradeSubjectIds ?? []),
    OptionalSubjectIds: uniqueIds(input.OptionalSubjectIds ?? existing?.OptionalSubjectIds ?? []),
    CurriculumStatus: clean(input.CurriculumStatus ?? existing?.CurriculumStatus),
    Status: oneOf(input.Status, ACADEMIC_MEMBERSHIP_STATUSES, existing?.Status || 'Active'),
    BranchId: branchId, SchoolSection: section
  };
}

export function normalizeAcademicResultClearance(input = {}, context = {}, existing = null) {
  const branchId = safeScopeId(context.branchId);
  const section = scopedSection({ SchoolSection: context.section });
  const sessionId = clean(input.SessionId ?? existing?.SessionId);
  const termId = clean(input.TermId ?? existing?.TermId);
  const studentRef = clean(input.StudentRef ?? existing?.StudentRef);
  const clearanceId = clean(existing?.ClearanceId || input.ClearanceId || input.RecordId)
    || academicId('clearance', branchId, section, sessionId, termId, studentRef);
  const expiryDate = dateValue(input.ExpiryDate ?? existing?.ExpiryDate, 'clearance expiry date', false);
  return {
    ...(existing || {}), RecordId: clearanceId, ClearanceId: clearanceId,
    StudentRef: studentRef, ResultId: clean(input.ResultId ?? existing?.ResultId),
    SessionId: sessionId, TermId: termId,
    AcademicSession: clean(input.AcademicSession ?? existing?.AcademicSession),
    Term: clean(input.Term ?? existing?.Term),
    Reason: clean(input.Reason ?? existing?.Reason).slice(0, 1000),
    ExpiryDate: expiryDate,
    ExpiresAt: expiryDate ? `${expiryDate}T23:59:59.999Z` : '',
    Status: oneOf(input.Status, ['Approved', 'Revoked'], existing?.Status || 'Approved'),
    BranchId: branchId, SchoolSection: section
  };
}

const RECORD_TYPES = Object.freeze({
  session: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.sessions, normalize: normalizeAcademicSession, capability: 'canManageStructure' },
  term: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.terms, normalize: normalizeAcademicTerm, capability: 'canManageStructure' },
  class: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.classes, normalize: normalizeAcademicClass, capability: 'canManageStructure' },
  armtemplate: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.armTemplates, normalize: normalizeAcademicArmTemplate, capability: 'canManageStructure' },
  arm: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.arms, normalize: normalizeAcademicArm, capability: 'canManageStructure' },
  subject: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.subjects, normalize: normalizeAcademicSubject, capability: 'canManageStructure' },
  department: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.departments, normalize: normalizeAcademicDepartment, capability: 'canManageStructure' },
  offering: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.offerings, normalize: normalizeAcademicOffering, capability: 'canManageStructure' },
  teacherallocation: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations, normalize: normalizeAcademicTeacherAllocation, capability: 'canManageAllocations' },
  studentmembership: { collection: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, normalize: normalizeAcademicStudentMembership, capability: 'canManageAllocations' }
});

function normalizedRecordType(value) {
  return lower(value).replace(/[^a-z]/g, '');
}

const ACADEMIC_RECORD_STATE_KEYS = Object.freeze({
  session: Object.freeze(['sessions']),
  term: Object.freeze(['sessions', 'terms']),
  class: Object.freeze(['classes', 'arms', 'studentMemberships']),
  armtemplate: Object.freeze(['armTemplates']),
  arm: Object.freeze(['classes', 'arms', 'departments', 'studentMemberships']),
  subject: Object.freeze(['subjects', 'scoreSheets', 'cbtTests']),
  department: Object.freeze(['subjects', 'departments']),
  offering: Object.freeze(['sessions', 'terms', 'classes', 'arms', 'subjects', 'offerings']),
  teacherallocation: ACADEMIC_SUBJECT_TEACHER_STATE_KEYS,
  studentmembership: ACADEMIC_STUDENT_STATE_KEYS
});

const ACADEMIC_RECORD_DEPENDENCY_STATE_KEYS = Object.freeze({
  session: Object.freeze(['sessions', 'terms', 'offerings', 'teacherAllocations', 'studentMemberships']),
  term: Object.freeze(['terms', 'offerings', 'teacherAllocations', 'studentMemberships']),
  class: Object.freeze(['classes', 'arms', 'offerings', 'teacherAllocations', 'studentMemberships', 'sessions', 'terms']),
  armtemplate: Object.freeze(['armTemplates', 'arms']),
  arm: Object.freeze(['classes', 'arms', 'offerings', 'teacherAllocations', 'studentMemberships', 'sessions', 'terms']),
  subject: Object.freeze(['subjects', 'departments', 'offerings', 'teacherAllocations', 'studentMemberships', 'sessions', 'terms', 'cbtTests', 'timetableEntries']),
  department: Object.freeze(['departments', 'arms', 'studentMemberships', 'sessions', 'terms']),
  offering: Object.freeze(['classes', 'arms', 'subjects', 'offerings', 'teacherAllocations', 'studentMemberships', 'sessions', 'terms']),
  teacherallocation: Object.freeze(['teacherAllocations'])
});
const ACADEMIC_RECORD_DEFAULT_VIEW = Object.freeze({
  session: 'structure', term: 'structure', class: 'structure', armtemplate: 'bulksetup',
  arm: 'classrooms', subject: 'structure', department: 'departments', offering: 'offerings',
  teacherallocation: 'teachers', studentmembership: 'students'
});

function academicRecordResponseView(input = {}, type = '') {
  const supplied = clean(input.View || input.Workspace);
  return supplied ? normalizedAcademicView(supplied) : (ACADEMIC_RECORD_DEFAULT_VIEW[type] || 'classrooms');
}

// Query the same scope that is checked after the read. Never filter by arm:
// previous-arm marks are still needed to prevent duplicate score uploads.
export function academicScoreReadFilters(branchId, scope = {}) {
  const fields = ['ClassId', 'SubjectId', 'SessionId', 'TermId'];
  const filters = fields.filter(field => clean(scope[field]))
    .map(field => ({ field, op: '==', value: clean(scope[field]) }));
  // Class-scoped legacy scores can have no BranchId. The existing in-memory
  // branch check continues to interpret those as main-branch records.
  if (!clean(scope.ClassId)) filters.unshift({ field: 'BranchId', op: '==', value: branchId });
  return filters;
}

export function academicBootstrapReadKeys(keys, view, input = {}, options = {}) {
  const omitted = new Set();
  if (view === 'scorebook' && input.ScoreRowsMode === 'on-demand') omitted.add('studentScores');
  if (options.classRegister === true) {
    omitted.delete('studentScores');
    omitted.add('scoreImports');
    omitted.add('scoreSyncBatches');
  }
  return keys.filter(key => !omitted.has(key));
}

// Navigation never loads historical records just to display selectors. Reports,
// mutations and older clients retain the complete context they require.
export function academicWorkspaceReadPlan(view, keys, input = {}, { classRegister = false, registerOnly = false } = {}) {
  if (view === 'audit') return { keys: ['sessions', 'terms'], deferred: false, requested: false };
  if (view === 'readiness' && input.WorkspaceLoadMode !== 'records') return {keys:['sessions','terms','classes'],deferred:true,requested:false};
  const mode = input.WorkspaceLoadMode;
  if (classRegister || !['navigation', 'records'].includes(mode)) return { keys, deferred: false, requested: false };
  if (registerOnly) return { keys, deferred: false, requested: false };
  const setupViews = ['classrooms', 'classstaff', 'teachers', 'structure', 'bulksetup', 'departments', 'offerings'];
  if (mode === 'navigation' && !setupViews.includes(view)) {
    return { keys: ['sessions', 'terms', 'classes'], deferred: true, requested: false };
  }
  const omitted = new Set();
  if (view === 'structure') omitted.add('studentMemberships');
  // Classroom setup needs definitions, not the pupil directory or memberships.
  // The existing Open classroom action requests the selected class explicitly.
  if (view === 'classrooms' && mode === 'navigation') {
    omitted.add('studentMemberships');
    omitted.add('teacherAllocations');
  }
  if (view === 'results') for (const key of ['studentScores', 'scoreSheets', 'studentAttendance', 'schoolCalendars']) omitted.add(key);
  return { keys: keys.filter(key => !omitted.has(key)), deferred: false, requested: mode === 'records',
    setup: mode === 'navigation' && setupViews.includes(view) };
}

export function academicWorkspaceRecordFilters(key, branchId, scope = {}) {
  if (!scope.WorkspaceRead) return null;
  if (key === 'studentAttendance' && scope.AttendanceDate) {
    return [{field:'BranchId',op:'==',value:branchId},
      ...['SessionId','TermId','ClassId','ArmId','AttendanceDate'].filter(field=>clean(scope[field]))
        .map(field=>({field,op:'==',value:clean(scope[field])}))];
  }
  if (scope.ResultCalculation === true) {
    const classroomKeys = ['studentMemberships','studentAttendance','scoreSheets','termResults'];
    const fields = classroomKeys.includes(key) ? ['SessionId','TermId','ClassId','ArmId']
      : key === 'schoolCalendars' ? ['SessionId','TermId'] : [];
    if (fields.length) return [{field:'BranchId',op:'==',value:branchId},
      ...fields.filter(field=>clean(scope[field])).map(field=>({field,op:'==',value:clean(scope[field])}))];
  }
  const termClassKeys = ['offerings', 'teacherAllocations', 'studentMemberships', 'studentAttendance', 'scoreSheets', 'studentScores',
    'scoreImports', 'scoreSyncBatches', 'cbtTests', 'termResults', 'resultEvents', 'resultClearances'];
  const sessionClassKeys = ['cumulativeResults', 'cumulativeEvents', 'promotionDecisions', 'promotionEvents'];
  const fields = termClassKeys.includes(key) ? ['SessionId', 'TermId', 'ClassId']
    : sessionClassKeys.includes(key) ? ['SessionId', 'ClassId'] : [];
  if (!fields.length) return null;
  return [{ field: 'BranchId', op: '==', value: branchId },
    ...fields.filter(field => clean(scope[field])).map(field => ({ field, op: '==', value: clean(scope[field]) })),
    ...(key === 'studentAttendance' && scope.DailyTeacherArm ? [{field:'ArmId',op:'==',value:scope.DailyTeacherArm},{field:'Mode',op:'==',value:'Daily'}] : []),
    ...(['scoreSheets','studentScores'].includes(key) && clean(scope.SubjectId) ? [{field:'SubjectId',op:'==',value:clean(scope.SubjectId)}] : [])];
}

async function loadAcademicState(env, branchId, requestedKeys = null, scoreReadScope = {}) {
  if (!Array.isArray(requestedKeys) || !requestedKeys.length) {
    throw failure('Academic Management must request a focused workspace data bundle.', 500, 'ACADEMIC_STATE_BUNDLE_REQUIRED');
  }
  const unknownKeys = requestedKeys.filter((key) => !Object.hasOwn(ACADEMIC_MANAGEMENT_COLLECTIONS, key) || key === 'audit');
  if (unknownKeys.length) {
    throw failure(`Academic Management requested an invalid data bundle: ${unknownKeys.join(', ')}.`, 500, 'ACADEMIC_STATE_BUNDLE_INVALID');
  }
  const requested = new Set(requestedKeys);
  const allCollections = Object.entries(ACADEMIC_MANAGEMENT_COLLECTIONS).filter(([key]) => key !== 'audit');
  // Read the version before lessons. Every lesson mutation also conditionally
  // advances it, so a later write cannot validate against a stale lesson snapshot.
  const collections = allCollections.filter(([key]) => requested.has(key))
    .sort(([left], [right]) => Number(right === 'timetableVersions') * 2 + Number(right === 'studentMemberships')
      - Number(left === 'timetableVersions') * 2 - Number(left === 'studentMemberships'));
  const loadCollection = async ([key, collection]) => {
    const paged = ['studentScores', 'scoreSheets', 'scoreImports', 'scoreSyncBatches'].includes(key);
    // Equality filters use Firestore's existing merged indexes. Restrict marks
    // before fetching them, retaining every arm for duplicate-score protection.
    const classroomRoster = ['studentMemberships', 'teacherAllocations'].includes(key)
      && clean(scoreReadScope.ClassId);
    const readScope = classroomRoster ? { ClassId: scoreReadScope.ClassId,
      SessionId: scoreReadScope.SessionId, TermId: scoreReadScope.TermId } : scoreReadScope;
    const workspaceFilters = academicWorkspaceRecordFilters(key, branchId, scoreReadScope);
    const options = { filters: key === 'teacherAllocations' && scoreReadScope.ClassroomRegisterTeacher
      ? [{ field: 'BranchId', op: '==', value: branchId },
        { field: 'TeacherUsername', op: '==', value: scoreReadScope.ClassroomRegisterTeacher },
        ...['SessionId', 'TermId', 'ClassId'].filter(field => clean(scoreReadScope[field]))
          .map(field => ({ field, op: '==', value: clean(scoreReadScope[field]) }))]
      : workspaceFilters || (paged || classroomRoster ? academicScoreReadFilters(branchId, readScope)
      : [{ field: 'BranchId', op: '==', value: branchId }]) };
    const rows = paged || workspaceFilters || ['studentAttendance','timetableEntries'].includes(key)
      ? await queryCollectionPages(env, collection, { ...options,
        pageSize: 250, maxRows: 50000, readTime: nowIso() })
      : await queryCollection(env, collection, options);
    return !paged ? rows : rows.filter(row => ['ClassId', 'SubjectId', 'SessionId', 'TermId']
      .every(field => !clean(scoreReadScope[field]) || clean(row[field]) === clean(scoreReadScope[field])));
  };
  // Establish the shared Firestore access token before parallel focused reads. On a
  // cold Worker instance, starting every query together otherwise creates one OAuth
  // request per collection and can exceed the invocation subrequest allowance.
  const groups = [];
  if (collections.length) {
    // Membership revisions also serialize score writes against subject changes.
    // Read memberships before scores, never concurrently with their evidence.
    const membershipIndex = collections.findIndex(([key]) => key === 'studentMemberships');
    const sequentialCount = membershipIndex < 0 ? 1 : membershipIndex + 1;
    for (const collection of collections.slice(0, sequentialCount)) groups.push(await loadCollection(collection));
    groups.push(...await Promise.all(collections.slice(sequentialCount).map(loadCollection)));
  }
  const loaded = new Map(collections.map(([key], index) => [
    key, groups[index].filter((row) => lower(row.BranchId || 'main') === lower(branchId))
  ]));
  return Object.fromEntries(allCollections.map(([key]) => [key, loaded.get(key) || []]));
}

function findById(rows = [], id = '') {
  return rows.find((row) => lower(recordId(row)) === lower(id)) || null;
}

function studentReference(row = {}) {
  return clean(row.AdmissionNo || row.AccountRef || row.ApplicationReference || row.__id);
}

export function academicMigrationReadiness(state = {}, students = []) {
  const issues = [];
  const add = (severity, code, message, recordType = '', recordIdValue = '', recordLabel = '') => issues.push({
    Severity: severity, Code: code, Message: message,
    RecordType: recordType, RecordId: clean(recordIdValue), RecordLabel: clean(recordLabel)
  });
  const sessionRows = new Map((state.sessions || []).map((row) => [recordId(row), row]));
  const termRows = new Map((state.terms || []).map((row) => [recordId(row), row]));
  const classes = new Map((state.classes || []).map((row) => [recordId(row), row]));
  const arms = new Map((state.arms || []).map((row) => [recordId(row), row]));
  const subjectRows = new Map((state.subjects || []).map((row) => [recordId(row), row]));
  const departments = new Map((state.departments || []).map((row) => [recordId(row), row]));
  const studentRows = new Map((students || []).map((row) => [lower(studentReference(row)), row]).filter(([key]) => key));
  const sessions = new Set(sessionRows.keys());
  const terms = new Set(termRows.keys());
  const subjects = new Set(subjectRows.keys());
  const studentRefs = new Set(studentRows.keys());
  const readableName = (row = {}, fallback = '') => clean(
    row.Name || row.DisplayName || row.StudentName || row.FullName
      || [row.FirstName, row.MiddleName, row.Surname || row.LastName].map(clean).filter(Boolean).join(' ')
      || fallback
  );
  const academicPeriodLabel = (row = {}) => {
    const termName = readableName(termRows.get(row.TermId), row.Term || row.TermName || row.TermId);
    const sessionName = readableName(sessionRows.get(row.SessionId), row.AcademicSession || row.SessionId);
    return [termName, sessionName].filter(Boolean).join(', ');
  };
  const classroomLabel = (row = {}) => {
    const className = readableName(classes.get(row.ClassId), row.ClassName || row.ClassId || 'Unknown class');
    const armName = row.ArmId
      ? readableName(arms.get(row.ArmId), row.ArmName || row.ArmId || 'Unknown arm')
      : 'All arms';
    return `${className} / ${armName}`;
  };
  const offeringLabel = (row = {}) => {
    const subjectName = readableName(subjectRows.get(row.SubjectId), row.SubjectName || row.SubjectId || 'Unknown subject');
    return [subjectName, classroomLabel(row), academicPeriodLabel(row)].filter(Boolean).join(' — ');
  };
  const membershipLabel = (row = {}) => {
    const studentName = readableName(studentRows.get(lower(row.StudentRef)), row.StudentName || row.StudentRef || 'Unknown student');
    return [studentName, classroomLabel(row), academicPeriodLabel(row)].filter(Boolean).join(' — ');
  };

  (state.arms || []).forEach((row) => {
    if (!classes.has(row.ClassId)) add('Error', 'ORPHAN_ARM_CLASS', 'This classroom references a class that no longer exists.', 'arm', recordId(row), readableName(row, 'Unlinked classroom'));
  });
  (state.departments || []).forEach((row) => (row.CoreSubjectIds || []).forEach((subjectId) => {
    if (!subjects.has(subjectId)) add('Error', 'ORPHAN_DEPARTMENT_SUBJECT', 'This department references a Core subject that no longer exists.', 'department', recordId(row), `${readableName(row, 'Unnamed department')} — Missing Core subject`);
  }));
  (state.offerings || []).forEach((row) => {
    const schoolClass = classes.get(row.ClassId);
    if (!sessions.has(row.SessionId) || !terms.has(row.TermId) || !schoolClass || !subjects.has(row.SubjectId) || (row.ArmId && !arms.has(row.ArmId))) {
      add('Error', 'ORPHAN_SUBJECT_OFFERING', 'This subject offering contains a missing session, term, class, arm or subject reference.', 'offering', recordId(row), offeringLabel(row));
    } else if (schoolStageValue(schoolClass.SchoolStage, schoolClass.SchoolSection, schoolClass.Name) === 'senior-secondary') {
      add('Warning', 'LEGACY_SENIOR_OFFERING', 'This legacy Senior class offering no longer controls Core, Trade or Optional curriculum and should be reviewed.', 'offering', recordId(row), offeringLabel(row));
    }
  });

  const currentMemberships = new Map();
  (state.studentMemberships || []).forEach((row) => {
    const id = recordId(row);
    const schoolClass = classes.get(row.ClassId);
    const arm = arms.get(row.ArmId);
    if (!sessions.has(row.SessionId) || !terms.has(row.TermId) || !schoolClass || !arm || arm.ClassId !== row.ClassId) {
      add('Error', 'ORPHAN_STUDENT_MEMBERSHIP', 'This membership contains a missing or mismatched session, term, class or arm reference.', 'student membership', id, membershipLabel(row));
    }
    if (!studentRefs.has(lower(row.StudentRef))) {
      add('Error', 'MISSING_STUDENT_PROFILE', 'This academic membership has no matching branch and section student profile.', 'student membership', id, membershipLabel(row));
    }
    const stage = schoolStageValue(row.SchoolStage || schoolClass?.SchoolStage, row.SchoolSection, schoolClass?.Name);
    if (stage === 'senior-secondary' && arm?.DepartmentId && !departments.has(arm.DepartmentId)) {
      add('Warning', 'PENDING_SENIOR_DEPARTMENT', 'Choose a valid department for this classroom, or set it to Mixed departments.', 'student membership', id, membershipLabel(row));
    }
    if (stage === 'senior-secondary' && academicTradeRequired(state) && !(row.TradeSubjectIds || []).length) {
      add('Warning', 'PENDING_TRADE_SUBJECT', 'This Senior student must choose at least one Trade subject.', 'student membership', id, membershipLabel(row));
    }
    if (/pending/i.test(clean(row.CurriculumStatus)) && !(stage === 'senior-secondary'
      && !academicTradeRequired(state) && lower(row.CurriculumStatus) === 'pending trade selection')) {
      add('Warning', 'PENDING_CURRICULUM', 'This student curriculum is still marked for completion.', 'student membership', id, membershipLabel(row));
    }
    if (lower(row.Status) === 'active') {
      const key = [lower(row.BranchId), lower(row.SchoolSection), row.SessionId, row.TermId, lower(row.StudentRef)].join('|');
      if (currentMemberships.has(key)) {
        add('Error', 'DUPLICATE_CURRENT_MEMBERSHIP', 'The student has more than one active membership in the same academic period.', 'student membership', id, membershipLabel(row));
      } else currentMemberships.set(key, id);
    }
  });

  const errors = issues.filter((issue) => issue.Severity === 'Error').length;
  const warnings = issues.filter((issue) => issue.Severity === 'Warning').length;
  return {
    Status: errors ? 'Blocked' : warnings ? 'Review required' : 'Ready',
    Errors: errors,
    Warnings: warnings,
    Issues: issues,
    Counts: {
      Sessions: (state.sessions || []).length,
      Terms: (state.terms || []).length,
      Classes: (state.classes || []).length,
      Arms: (state.arms || []).length,
      Subjects: (state.subjects || []).length,
      Departments: (state.departments || []).length,
      Offerings: (state.offerings || []).length,
      Memberships: (state.studentMemberships || []).length,
      StudentProfiles: studentRefs.size
    }
  };
}

function academicStudentDocumentId(reference) {
  return clean(reference)
    .replace(/[\/\\?#\[\]]/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/-+/g, '-')
    .slice(0, 140);
}

export function importedAcademicStudentProfile(row, scope, schoolClass, arm, session, term, user, nameProfile = {}) {
  const timestamp = nowIso();
  const studentRef = clean(row.StudentRef);
  const firstName = clean(row.FirstName);
  const middleName = clean(row.MiddleName);
  const surname = clean(row.Surname);
  const studentName = formatPersonName({ FirstName: firstName, MiddleName: middleName, Surname: surname }, nameProfile);
  const documentId = academicStudentDocumentId(studentRef);
  return {
    __id: documentId,
    __scopePath: scopedCollectionPath('students', scope.branchId, scope.section),
    AdmissionNo: studentRef,
    AccountRef: studentRef,
    DisplayName: studentName,
    ApplicantName: studentName,
    FirstName: firstName,
    MiddleName: middleName,
    Surname: surname,
    BranchId: scope.branchId,
    SchoolSection: scope.section,
    ClassName: clean(schoolClass?.Name),
    ClassAdmitted: clean(schoolClass?.Name),
    ClassArm: clean(arm?.Name),
    AcademicClassId: clean(schoolClass?.ClassId),
    AcademicArmId: clean(arm?.ArmId),
    AcademicSession: clean(session?.Name),
    Term: clean(term?.Name),
    EnrollmentCategory: 'Returning',
    Status: 'Active',
    ProfileCompletionStatus: 'Needs completion',
    ...academicImportProfileFields(row),
    ParentOnboardingStatus: 'PendingProfile',
    ImportedAt: timestamp,
    ImportedBy: actorName(user),
    ImportSource: 'Academic Management',
    CreatedAt: timestamp,
    CreatedBy: actorName(user),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
}

export function academicStudentMatchesClass(student = {}, schoolClass = {}) {
  const selectedClassId = clean(schoolClass.ClassId || schoolClass.RecordId);
  const existingClassId = clean(student.AcademicClassId);
  if (existingClassId && selectedClassId) return lower(existingClassId) === lower(selectedClassId);
  const studentClassKeys = [
    student.ClassName, student.ClassAdmitted, student.ClassApplyingFor, student.CurrentClass
  ].map(normalizeClassKey).filter(Boolean);
  const selectedClassKeys = [
    schoolClass.Name, schoolClass.Code, schoolClass.LegacyDocumentId
  ].map(normalizeClassKey).filter(Boolean);
  return studentClassKeys.some((key) => selectedClassKeys.includes(key));
}

function academicStudentClassId(student = {}, classes = []) {
  const direct = findById(classes, student.AcademicClassId);
  if (direct) return clean(direct.ClassId);
  return clean(classes.find((schoolClass) => academicStudentMatchesClass(student, schoolClass))?.ClassId);
}

function assertReference(row, message) {
  if (!row || !statusActive(row)) throw failure(message, 409, 'ACADEMIC_REFERENCE_INVALID');
  return row;
}

export function applyAcademicStudentCurriculum(state = {}, record = {}, options = {}) {
  const offerings = (state.offerings || []).filter((row) => statusActive(row)
    && row.SessionId === record.SessionId && row.TermId === record.TermId && row.ClassId === record.ClassId
    && (!row.ArmId || row.ArmId === record.ArmId));
  // Senior curriculum belongs to the classroom. Mixed classrooms offer the
  // union of department Core subjects, but only explicitly selected subjects
  // are assigned to a student. Legacy student departments cannot narrow it.
  const classroom = (state.arms || []).find((row) => clean(row.ArmId) === clean(record.ArmId) && row.ClassId === record.ClassId && statusActive(row));
  const mixedClassroom = record.SchoolStage === 'senior-secondary' && Boolean(classroom) && !clean(classroom.DepartmentId);
  const curriculumOfferings = record.SchoolStage === 'senior-secondary' ? [] : offerings;
  const roleBySubject = new Map();
  const rolePriority = { Optional: 1, Trade: 2, Core: 3 };
  curriculumOfferings.forEach((offering) => {
    const role = academicOfferingSubjectRole(offering, record.SchoolStage);
    const current = roleBySubject.get(offering.SubjectId) || 'Optional';
    if (rolePriority[role] >= rolePriority[current]) roleBySubject.set(offering.SubjectId, role);
  });
  const seniorChoiceSubjects = record.SchoolStage === 'senior-secondary'
    ? (state.subjects || []).filter((subject) => statusActive(subject)
      && subject.SchoolSection === 'secondary'
      && ACADEMIC_SENIOR_CHOICE_ROLES.includes(subject.SeniorChoiceRole))
    : [];
  seniorChoiceSubjects.forEach((subject) => {
    const role = subject.SeniorChoiceRole;
    const current = roleBySubject.get(subject.SubjectId) || 'Optional';
    if (rolePriority[role] >= rolePriority[current]) roleBySubject.set(subject.SubjectId, role);
  });
  const available = new Set([...curriculumOfferings.map((row) => row.SubjectId), ...seniorChoiceSubjects.map((row) => row.SubjectId)]);
  const offeredCore = curriculumOfferings.map((row) => row.SubjectId).filter((subjectId) => roleBySubject.get(subjectId) === 'Core');
  let coreSubjectIds = uniqueIds(offeredCore);
  if (record.SchoolStage === 'junior-secondary') {
    record.DepartmentId = '';
    coreSubjectIds = uniqueIds(curriculumOfferings.map((row) => row.SubjectId));
  } else if (record.SchoolStage === 'senior-secondary') {
    record.DepartmentId = academicStudentDepartmentForClassroom(record, classroom);
    const department = findById(state.departments || [], record.DepartmentId);
    if (!classroom && options.allowIncompleteCurriculum !== true) {
      throw failure('Assign this student to a classroom before choosing Senior subjects.');
    }
    if (record.DepartmentId && !department) {
      throw failure('Choose an active Senior department for this classroom, or set it to Mixed departments.');
    }
    if (department) {
      assertReference(department, 'Choose an active Senior department for this classroom.');
      if (department.SchoolStage !== 'senior-secondary') throw failure('The selected department is not a Senior Secondary department.');
      coreSubjectIds = uniqueIds([...coreSubjectIds, ...(department.CoreSubjectIds || [])]);
      coreSubjectIds.forEach((subjectId) => {
        available.add(subjectId);
        roleBySubject.set(subjectId, 'Core');
      });
    }
    if (mixedClassroom) {
      const offered = academicSeniorCoreSubjectIds(state.departments);
      offered.forEach((subjectId) => { available.add(subjectId); roleBySubject.set(subjectId, 'Core'); });
      const selected = new Set(uniqueIds(record.SubjectIds));
      coreSubjectIds = offered.filter((subjectId) => selected.has(subjectId));
      if (options.requireTradeSelection === true && !coreSubjectIds.length) {
        throw failure('Choose at least one Core subject for each student in this mixed classroom.');
      }
    }
  } else {
    record.DepartmentId = '';
  }
  if (!available.size && options.allowIncompleteCurriculum !== true) {
    throw failure(record.SchoolStage === 'senior-secondary'
      ? 'Configure department core subjects and the Senior Trade subject list before allocating students.'
      : 'Offer subjects to this class or arm before allocating students.');
  }
  const requestedSubjects = uniqueIds(record.SubjectIds);
  const invalidSubjects = requestedSubjects.filter((subjectId) => !available.has(subjectId));
  if (invalidSubjects.length) throw failure('One or more selected subjects are not available to this class or arm.');
  const coreSet = new Set(coreSubjectIds);
  const tradeAvailable = [...available].filter((subjectId) => !coreSet.has(subjectId) && roleBySubject.get(subjectId) === 'Trade');
  const tradeSet = new Set(tradeAvailable);
  const optionalAvailable = [...available].filter((subjectId) => !coreSet.has(subjectId)
    && !tradeSet.has(subjectId) && roleBySubject.get(subjectId) === 'Optional');
  const optionalSet = new Set(optionalAvailable);
  const suppliedTrade = uniqueIds(record.TradeSubjectIds);
  const suppliedOptional = uniqueIds(record.OptionalSubjectIds);
  if (suppliedTrade.some((subjectId) => !tradeSet.has(subjectId))) {
    throw failure('One or more selected Trade subjects are not offered as Trade subjects to this class or arm.');
  }
  if (suppliedOptional.some((subjectId) => !optionalSet.has(subjectId))) {
    throw failure('One or more selected optional subjects are not offered as optional subjects to this class or arm.');
  }
  const selectedTrade = uniqueIds([...suppliedTrade, ...requestedSubjects.filter((subjectId) => tradeSet.has(subjectId))]);
  const selectedOptional = uniqueIds([...suppliedOptional, ...requestedSubjects.filter((subjectId) => optionalSet.has(subjectId))]);
  if (record.SchoolStage === 'senior-secondary' && options.requireTradeSelection === true && academicTradeRequired(state)) {
    if (!tradeAvailable.length) throw failure('Configure at least one school-wide Senior Trade subject before completing subject selection.');
    if (!selectedTrade.length) throw failure('Every Senior Secondary student must select at least one Trade subject.');
  }
  record.CoreSubjectIds = coreSubjectIds;
  record.TradeSubjectIds = record.SchoolStage === 'senior-secondary' ? selectedTrade : [];
  record.OptionalSubjectIds = record.SchoolStage === 'junior-secondary' ? [] : selectedOptional;
  record.SubjectIds = record.SchoolStage === 'junior-secondary'
    ? coreSubjectIds
    : uniqueIds([...requestedSubjects, ...coreSubjectIds, ...record.TradeSubjectIds, ...record.OptionalSubjectIds]);
  if (record.SchoolStage === 'senior-secondary') {
    record.CurriculumStatus = !classroom
      ? 'Pending Classroom Assignment'
      : !coreSubjectIds.length
        ? 'Pending Core Selection'
      : !academicTradeRequired(state) ? 'Complete'
      : !tradeAvailable.length
        ? 'Trade Subjects Not Configured'
        : record.TradeSubjectIds.length ? 'Complete' : 'Pending Trade Selection';
  } else {
    record.CurriculumStatus = coreSubjectIds.length ? 'Complete' : 'Subjects Not Configured';
  }
  if (!record.SubjectIds.length && options.allowIncompleteCurriculum !== true) {
    throw failure('Choose at least one offered subject for this student.');
  }
  return record;
}

function sortedIds(value) {
  return uniqueIds(value).sort((a, b) => a.localeCompare(b));
}

function membershipMateriallyChanged(before = {}, after = {}) {
  return ['ClassId', 'ArmId', 'DepartmentId', 'Status'].some((key) => clean(before[key]) !== clean(after[key]))
    || ['SubjectIds', 'CoreSubjectIds', 'TradeSubjectIds', 'OptionalSubjectIds'].some((key) => (
      JSON.stringify(sortedIds(before[key])) !== JSON.stringify(sortedIds(after[key]))
    ))
    || clean(before.CurriculumStatus) !== clean(after.CurriculumStatus);
}

const SUBJECT_SELECTION_FIELDS = ['SubjectIds', 'CoreSubjectIds', 'TradeSubjectIds', 'OptionalSubjectIds'];

function subjectSelection(record = {}) {
  return Object.fromEntries(SUBJECT_SELECTION_FIELDS.map((key) => [key, uniqueIds(record[key])]));
}

export function academicSubjectSelectionChanged(before = {}, after = {}) {
  return SUBJECT_SELECTION_FIELDS.some((key) => JSON.stringify(sortedIds(before[key])) !== JSON.stringify(sortedIds(after[key])));
}

export function academicSubjectChangeImpact(before, after, evidence = {}, scope = {}) {
  const classroomChanged = Boolean(after.ClassId && after.ClassId !== before.ClassId)
    || (after.ArmId !== undefined && after.ArmId !== before.ArmId);
  const changed = new Set(SUBJECT_SELECTION_FIELDS.flatMap((key) => {
    const from = uniqueIds(before[key]);
    const to = uniqueIds(after[key]);
    return [...from.filter((id) => !to.includes(id)), ...to.filter((id) => !from.includes(id))];
  }));
  const matchesStudent = (row) => lower(row.StudentRef) === lower(before.StudentRef)
    && row.SessionId === before.SessionId && row.TermId === before.TermId
    && lower(row.BranchId) === lower(before.BranchId)
    && effectiveAcademicSection(row, scope) === effectiveAcademicSection(before, scope);
  // Even an incomplete/zero/absent score record is assessment history. Do not
  // infer that a falsey total means there is nothing to protect.
  const scores = (evidence.studentScores || []).filter((row) => matchesStudent(row) && (classroomChanged || changed.has(row.SubjectId)));
  const results = (evidence.termResults || []).filter(matchesStudent);
  return {
    RequiresApproval: (classroomChanged || changed.size > 0) && (scores.length > 0 || results.length > 0),
    ClassroomChanged: classroomChanged,
    ChangedSubjectIds: [...changed],
    RecordedSubjectIds: uniqueIds(scores.map((row) => row.SubjectId)),
    ScoreRecordCount: scores.length,
    Results: results.map((row) => ({ ResultId: row.ResultId, ResultType: row.ResultType || 'End of Term', Status: row.Status }))
  };
}

async function loadAcademicSubjectChangeEvidence(env, scope, membership) {
  // Include history from earlier classrooms in the same term. Bound each query
  // to the actual students, never scan every branch/term's scores.
  const refs = uniqueIds(membership.StudentRefs || [membership.StudentRef]);
  const evidence = { studentScores: [], termResults: [] };
  // Four predicates per disjunct: 20 references keep the expanded query bounded.
  for (let offset = 0; offset < refs.length; offset += 20) {
    const filters = ['SessionId', 'TermId'].map((field) => ({ field, op: '==', value: membership[field] }));
    filters.push({ field: 'BranchId', op: '==', value: scope.branchId },
      { field: 'StudentRef', op: 'in', value: refs.slice(offset, offset + 20) });
    await Promise.all(Object.keys(evidence).map(async (key) => {
      const rows = await queryCollection(env, ACADEMIC_MANAGEMENT_COLLECTIONS[key], { filters, limit: 10001 });
      if (rows.length > 10000) throw failure('Too much assessment history to check safely. No subject changes were saved.', 413, 'ACADEMIC_SUBJECT_HISTORY_LIMIT');
      evidence[key].push(...scopedAcademicRows(rows, scope));
    }));
  }
  return evidence;
}

function assertNoPendingSubjectChange(membership) {
  if (membership?.PendingSubjectChange) throw failure(`${membership.StudentRef} has a subject change awaiting approval. Resolve or cancel it before changing this membership.`, 409, 'ACADEMIC_SUBJECT_CHANGE_PENDING');
}

export function academicScoreMembershipGuards(state, scores) {
  const memberships = new Map();
  for (const score of scores) {
    const matches = (state.studentMemberships || []).filter((row) => lower(row.StudentRef) === lower(score.StudentRef)
      && row.SessionId === score.SessionId && row.TermId === score.TermId);
    if (!matches.length || matches.some(row => !clean(row.__updateTime))) throw failure('Reload the classroom before saving scores; its membership revision is missing.', 409, 'ACADEMIC_WRITE_CONFLICT');
    for (const membership of matches) memberships.set(recordId(membership), membership);
  }
  return [...memberships.values()].map((membership) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
    documentId: recordId(membership), updateTime: membership.__updateTime,
    data: { ScoreHistoryRevision: crypto.randomUUID() }, updateMask: ['ScoreHistoryRevision']
  }));
}

function membershipSnapshot(record = {}, prefix = '') {
  return {
    [`${prefix}ClassId`]: clean(record.ClassId),
    [`${prefix}ArmId`]: clean(record.ArmId),
    [`${prefix}DepartmentId`]: clean(record.DepartmentId),
    [`${prefix}SubjectIds`]: uniqueIds(record.SubjectIds),
    [`${prefix}CoreSubjectIds`]: uniqueIds(record.CoreSubjectIds),
    [`${prefix}TradeSubjectIds`]: uniqueIds(record.TradeSubjectIds),
    [`${prefix}OptionalSubjectIds`]: uniqueIds(record.OptionalSubjectIds),
    [`${prefix}CurriculumStatus`]: clean(record.CurriculumStatus)
  };
}

function movementType(before, after, operation = '') {
  const requested = lower(operation);
  if (requested === 'withdraw') return 'Withdrawal';
  if (requested === 'reinstate') return 'Reinstatement';
  if (!before) return 'Allocation';
  if (before.ClassId !== after.ClassId) return 'Class Transfer';
  if (before.ArmId !== after.ArmId) return 'Arm Transfer';
  if (before.DepartmentId !== after.DepartmentId) return 'Department Change';
  return 'Subject Change';
}

export function normalizeAcademicStudentMovement(input = {}, context = {}, before = null, after = null) {
  const branchId = safeScopeId(context.branchId || input.BranchId || before?.BranchId || after?.BranchId);
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection || before?.SchoolSection || after?.SchoolSection });
  const studentRef = clean(input.StudentRef || before?.StudentRef || after?.StudentRef);
  const sessionId = clean(input.SessionId || before?.SessionId || after?.SessionId);
  const termId = clean(input.TermId || before?.TermId || after?.TermId);
  if (!studentRef || !sessionId || !termId) throw failure('Student, session and term are required for an academic movement.');
  const type = oneOf(input.MovementType || movementType(before, after, input.Operation), ACADEMIC_STUDENT_MOVEMENT_TYPES, 'Allocation');
  const effectiveDate = dateValue(input.EffectiveDate || nowIso().slice(0, 10), 'movement effective date');
  const reason = clean(input.Reason || input.MovementReason);
  if (type !== 'Allocation' && !reason) throw failure('Enter the reason for this student movement.');
  const token = globalThis.crypto.randomUUID();
  const movementId = clean(input.MovementId) || academicId('movement', branchId, section, sessionId, termId, studentRef, token);
  return {
    RecordId: movementId, MovementId: movementId, MovementType: type,
    StudentRef: studentRef, SessionId: sessionId, TermId: termId,
    ...membershipSnapshot(before || {}, 'From'),
    ...membershipSnapshot(after || {}, 'To'),
    EffectiveDate: effectiveDate, Reason: reason,
    BranchId: branchId, SchoolSection: section, Status: 'Applied'
  };
}

function academicMovementForState(state, input, context, before = null, after = null) {
  const termId = clean(input.TermId || before?.TermId || after?.TermId);
  const term = assertReference(findById(state.terms || [], termId), 'The selected term is not active.');
  const effectiveDate = clean(input.EffectiveDate) || clean(term.StartDate) || nowIso().slice(0, 10);
  if (term.StartDate && effectiveDate < term.StartDate) throw failure('Movement date cannot be before the selected term starts.');
  if (term.EndDate && effectiveDate > term.EndDate) throw failure('Movement date cannot be after the selected term ends.');
  return normalizeAcademicStudentMovement({ ...input, EffectiveDate: effectiveDate }, context, before, after);
}

export function assertAcademicMembershipCapacity(state = {}, record = {}, excludeMembershipId = '') {
  if (!statusActive(record)) return { ClassCount: 0, ClassCapacity: 0, ArmCount: 0, ArmCapacity: 0 };
  const activeMemberships = (state.studentMemberships || []).filter((row) => statusActive(row)
    && recordId(row) !== clean(excludeMembershipId)
    && !(excludeMembershipId && sameAcademicMembershipIdentity(row, record))
    && row.SessionId === record.SessionId && row.TermId === record.TermId);
  const schoolClass = assertReference(findById(state.classes || [], record.ClassId), 'The selected class is not active.');
  const classCapacity = wholeNumber(schoolClass.Capacity, 0, 0, 10000);
  const classCount = activeMemberships.filter((row) => row.ClassId === record.ClassId).length;
  if (classCapacity && classCount >= classCapacity) {
    throw failure(`${schoolClass.Name || 'The selected class'} has reached its configured capacity.`, 409, 'ACADEMIC_CLASS_CAPACITY_REACHED');
  }
  if (!clean(record.ArmId)) {
    return { ClassCount: classCount, ClassCapacity: classCapacity, ArmCount: 0, ArmCapacity: 0 };
  }
  const arm = assertReference(findById(state.arms || [], record.ArmId), 'The selected class arm is not active.');
  const armCapacity = wholeNumber(arm.Capacity, 0, 0, 10000);
  const armCount = activeMemberships.filter((row) => row.ClassId === record.ClassId && row.ArmId === record.ArmId).length;
  if (armCapacity && armCount >= armCapacity) {
    throw failure(`${arm.Name || 'The selected arm'} has reached its configured capacity.`, 409, 'ACADEMIC_ARM_CAPACITY_REACHED');
  }
  return { ClassCount: classCount, ClassCapacity: classCapacity, ArmCount: armCount, ArmCapacity: armCapacity };
}

function validateActiveConflict(state, type, record, existing) {
  if (!statusActive(record)) return;
  if (type === 'session') {
    const conflict = state.sessions.find((row) => statusActive(row) && lower(row.Status) === 'active' && recordId(row) !== recordId(existing || record));
    if (lower(record.Status) === 'active' && conflict) throw failure(`Close ${conflict.Name || 'the current session'} before activating another academic session.`, 409);
  }
  if (type === 'term') {
    const conflict = state.terms.find((row) => row.SessionId === record.SessionId && statusActive(row) && lower(row.Status) === 'active' && recordId(row) !== recordId(existing || record));
    if (lower(record.Status) === 'active' && conflict) throw failure(`Close ${conflict.Name || 'the current term'} before activating another term in this session.`, 409);
  }
}

function validateAcademicRecord(state, type, record, people = {}) {
  validateActiveConflict(state, type, record, people.existing);
  if (type === 'term') {
    const session = assertReference(findById(state.sessions, record.SessionId), 'The selected academic session is not active.');
    if (record.StartDate < session.StartDate || record.EndDate > session.EndDate) throw failure('Term dates must fall within the selected academic session.');
  }
  if (type === 'arm') {
    const equivalent = state.arms.find(row => recordId(row) !== recordId(record)
      && row.ClassId === record.ClassId
      && lower(row.SchoolSection || record.SchoolSection) === lower(record.SchoolSection)
      && branchArmNameKey(row.Name) === branchArmNameKey(record.Name));
    if (equivalent && (!people.existing || branchArmNameKey(people.existing.Name) !== branchArmNameKey(record.Name))) {
      throw failure(`${equivalent.Name} already exists in this class. Edit or reactivate its original arm record instead of creating another copy.`, 409, 'ACADEMIC_ARM_AMBIGUOUS');
    }
    const schoolClass = assertReference(findById(state.classes, record.ClassId), 'The selected class is not active.');
    if (schoolClass.SchoolSection !== record.SchoolSection) throw failure('The class arm must belong to the same school section as its class.');
    const schoolStage = schoolStageValue(schoolClass.SchoolStage, schoolClass.SchoolSection, schoolClass.Name);
    if (record.DepartmentId) {
      if (schoolStage !== 'senior-secondary') throw failure('Academic departments can be assigned only to Senior Secondary classrooms.');
      const department = assertReference(findById(state.departments, record.DepartmentId), 'Choose an active Senior Secondary department for this classroom.');
      if (department.SchoolStage !== 'senior-secondary' || department.SchoolSection !== 'secondary') {
        throw failure('The selected department is not a Senior Secondary academic department.');
      }
    }
  }
  if (type === 'class') {
    const nameKey = normalizeClassKey(record.Name);
    if (people.existing && nameKey !== normalizeClassKey(people.existing.Name)) {
      // Billing rules, admission defaults and imported profiles can still use
      // the class label. Retaining ClassId alone cannot migrate those links.
      throw failure('Only display formatting of an existing class name can be changed here. A different class name needs a reviewed setup and transfer so linked fee rules and pupil records remain correct. The existing class and records are unchanged.', 409, 'ACADEMIC_CLASS_RENAME_REVIEW_REQUIRED');
    }
    if (!people.existing || nameKey !== normalizeClassKey(people.existing.Name)) {
      const equivalent = state.classes.find(row => recordId(row) !== recordId(record)
        && lower(row.SchoolSection || record.SchoolSection) === lower(record.SchoolSection)
        && normalizeClassKey(row.Name) === nameKey);
      if (equivalent) throw failure(`${equivalent.Name} already exists in this school section. Edit or reactivate that original class instead of creating another spelling.`, 409, 'ACADEMIC_CLASS_AMBIGUOUS');
    }
    if (record.NextClassId) {
      if (record.NextClassId === record.ClassId) throw failure('A class cannot be its own next class.');
      const nextClass = assertReference(findById(state.classes, record.NextClassId), 'The selected next class is not active.');
      if (nextClass.SchoolSection !== record.SchoolSection) throw failure('The next class must belong to the same school section.');
      const visited = new Set([record.ClassId]);
      let cursor = nextClass;
      while (cursor) {
        if (visited.has(cursor.ClassId)) throw failure('The next-class sequence cannot contain a cycle.');
        visited.add(cursor.ClassId);
        cursor = cursor.NextClassId ? findById(state.classes, cursor.NextClassId) : null;
      }
    }
    const capacity = wholeNumber(record.Capacity, 0, 0, 10000);
    const periodCounts = new Map();
    state.studentMemberships.filter((row) => statusActive(row) && row.ClassId === record.ClassId).forEach((row) => {
      const key = `${row.SessionId}|${row.TermId}`;
      periodCounts.set(key, (periodCounts.get(key) || 0) + 1);
    });
    const highestEnrollment = Math.max(0, ...periodCounts.values());
    if (capacity && highestEnrollment > capacity) throw failure(`Class capacity cannot be below its current enrollment of ${highestEnrollment}.`, 409);
  }
  if (type === 'arm') {
    const capacity = wholeNumber(record.Capacity, 0, 0, 10000);
    const periodCounts = new Map();
    state.studentMemberships.filter((row) => statusActive(row) && row.ArmId === record.ArmId).forEach((row) => {
      const key = `${row.SessionId}|${row.TermId}`;
      periodCounts.set(key, (periodCounts.get(key) || 0) + 1);
    });
    const highestEnrollment = Math.max(0, ...periodCounts.values());
    if (capacity && highestEnrollment > capacity) throw failure(`Arm capacity cannot be below its current enrollment of ${highestEnrollment}.`, 409);
  }
  if (type === 'department') {
    if (!record.CoreSubjectIds.length) throw failure('Assign at least one core subject to this senior secondary department.');
    const invalidSubjects = record.CoreSubjectIds.filter((subjectId) => {
      const subject = findById(state.subjects, subjectId);
      return !subject || !statusActive(subject) || subject.SchoolSection !== 'secondary';
    });
    if (invalidSubjects.length) throw failure('Every department core subject must be an active Secondary subject.');
    const seniorChoiceSubjects = record.CoreSubjectIds.filter((subjectId) => {
      const subject = findById(state.subjects, subjectId);
      return ACADEMIC_SENIOR_CHOICE_ROLES.includes(subject?.SeniorChoiceRole);
    });
    if (seniorChoiceSubjects.length) {
      throw failure('A department Core subject cannot also be a school-wide Senior Trade or Optional subject. Remove it from Senior choices first.');
    }
  }
  if (['offering', 'teacherallocation', 'studentmembership'].includes(type)) {
    const session = assertReference(findById(state.sessions, record.SessionId), 'The selected session is not active.');
    const term = assertReference(findById(state.terms, record.TermId), 'The selected term is not active.');
    const schoolClass = assertReference(findById(state.classes, record.ClassId), 'The selected class is not active.');
    if (term.SessionId !== session.SessionId) throw failure('The selected term does not belong to this academic session.');
    if (schoolClass.SchoolSection !== record.SchoolSection) throw failure('The selected class belongs to another school section.');
    record.SchoolStage = schoolStageValue(schoolClass.SchoolStage, schoolClass.SchoolSection, schoolClass.Name);
    if (schoolClass.SchoolSection === 'secondary' && !record.SchoolStage) {
      throw failure('Classify this class as Junior Secondary or Senior Secondary before using it for allocations.');
    }
    if (record.ArmId) {
      const arm = assertReference(findById(state.arms, record.ArmId), 'The selected class arm is not active.');
      if (arm.ClassId !== record.ClassId) throw failure('The selected class arm does not belong to this class.');
      if (type === 'studentmembership') record.DepartmentId = academicStudentDepartmentForClassroom(record, arm);
    }
  }
  if (type === 'offering' || (type === 'teacherallocation' && record.AllocationRole === 'Subject Teacher')) {
    const subject = assertReference(findById(state.subjects, record.SubjectId), 'The selected subject is not active.');
    if (subject.SchoolSection !== record.SchoolSection) throw failure('The selected subject belongs to another school section.');
  }
  if (type === 'offering' && record.SchoolStage === 'junior-secondary') {
    record.SubjectRole = 'Core';
    record.Compulsory = true;
  }
  if (type === 'offering' && record.SchoolStage === 'senior-secondary') {
    throw failure('Senior subjects are configured through Senior departments and Senior choices. Legacy Senior class offerings can be removed from the Offering register.', 409, 'ACADEMIC_SENIOR_OFFERING_DEPRECATED');
  }
  if (type === 'offering' && record.SubjectRole === 'Trade' && record.SchoolStage !== 'senior-secondary') {
    throw failure('Trade subjects can be configured only for Senior Secondary classes.');
  }
  if (type === 'teacherallocation') {
    const teacher = people.staff.find((row) => lower(row.Username || row.username || row.__id) === record.TeacherUsername);
    if (!teacher || !activeValue(teacher.Active, true)) throw failure('The selected teacher is not an active staff account in this branch.');
    if (!isAcademicsDepartmentStaff(teacher)) {
      throw failure('Select an active Teacher or a staff member in the Academics department.', 409, 'ACADEMIC_TEACHER_DEPARTMENT_INVALID');
    }
    const teacherSection = lower(teacher.SchoolSectionAccess || teacher.schoolSectionAccess || 'all');
    if (['primary', 'secondary'].includes(teacherSection) && teacherSection !== record.SchoolSection) {
      throw failure('The selected teacher is restricted to another school section.', 409, 'ACADEMIC_TEACHER_SECTION_INVALID');
    }
    if (record.AllocationRole === 'Subject Teacher') {
      const offering = record.SchoolStage === 'senior-secondary' ? null : state.offerings.find((row) => statusActive(row)
        && row.SessionId === record.SessionId && row.TermId === record.TermId
        && row.ClassId === record.ClassId && row.SubjectId === record.SubjectId
        && (!row.ArmId || !record.ArmId || row.ArmId === record.ArmId));
      const subject = findById(state.subjects, record.SubjectId);
      const globallyAvailableSeniorChoice = record.SchoolStage === 'senior-secondary'
        && ACADEMIC_SENIOR_CHOICE_ROLES.includes(subject?.SeniorChoiceRole);
      const classroom = findById(state.arms, record.ArmId);
      const availableSeniorCore = record.SchoolStage === 'senior-secondary'
        && academicSeniorCoreSubjectIds(state.departments).includes(record.SubjectId);
      if (!offering && !globallyAvailableSeniorChoice && !availableSeniorCore) {
        const schoolClass = findById(state.classes, record.ClassId);
        const classroomName = `${schoolClass?.Name || 'Class'} / ${classroom?.Name || 'arm'}`;
        if (record.SchoolStage === 'senior-secondary') {
          throw failure(`${subject?.Name || 'This subject'} is not Core in any active Senior department or configured as a Senior Trade or Optional subject. Configure its curriculum role before allocating a teacher to ${classroomName}.`, 409, 'ACADEMIC_SENIOR_SUBJECT_NOT_CONFIGURED');
        }
        throw failure(`${subject?.Name || 'This subject'} is not offered to ${classroomName} for this session and term. Configure the class subject before allocating a teacher.`, 409, 'ACADEMIC_SUBJECT_NOT_OFFERED');
      }
    }
  }
  if (type === 'studentmembership') {
    if (statusActive(record) && people.allowDuplicateMembershipRetirement !== true
      && state.studentMemberships.some((row) => statusActive(row) && recordId(row) !== recordId(people.existing || {})
        && sameAcademicMembershipIdentity(row, record))) {
      throw failure('This student already has a current membership in this period. Reload and use the existing membership or the transfer workflow.', 409, 'ACADEMIC_DUPLICATE_MEMBERSHIP');
    }
    const student = people.students.find((row) => lower(studentReference(row)) === lower(record.StudentRef));
    if (!student) throw failure('The selected student was not found in this branch and school section.', 404);
    assertStudentCanHaveActiveMembership(student, record);
    const schoolClass = findById(state.classes, record.ClassId);
    if (!people.existing && !academicStudentMatchesClass(student, schoolClass)) {
      const currentClass = clean(student.ClassName || student.ClassAdmitted || student.ClassApplyingFor) || 'another class';
      throw failure(`${record.StudentRef} belongs to ${currentClass}. Choose an arm within that student\u2019s existing class.`, 409, 'ACADEMIC_STUDENT_CLASS_MISMATCH');
    }
    if (people.preserveArmSubjects === true && isAcademicArmTransfer(people.existing, record)) {
      preserveAcademicArmSubjects(people.existing, record);
    } else applyAcademicStudentCurriculum(state, record, {
      allowIncompleteCurriculum: people.allowIncompleteCurriculum === true
    });
    assertAcademicMembershipCapacity(state, record, recordId(people.existing || {}));
  }
}

function writePrecondition(existing, revisionToken) {
  if (!existing) return { exists: false };
  const expected = clean(revisionToken);
  if (!expected || expected !== clean(existing.__updateTime)) {
    throw failure('This academic record changed after it was loaded. Reload before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  return { updateTime: expected };
}

function auditWrite(user, action, type, record, details = '', summary = '', comparison = null) {
  const id = `ACADEMIC-${Date.now()}-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  return {
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.audit,
    documentId: id,
    exists: false,
    ...(comparison ? {restoreJsonTypes:true} : {}),
    data: {
      AuditId: id, Timestamp: nowIso(), Action: clean(action).toUpperCase(), RecordType: type,
      RecordId: recordId(record), BranchId: clean(record.BranchId), SchoolSection: clean(record.SchoolSection),
      StudentRef: clean(record.StudentRef), RecordLabel: clean(record.StudentName || record.Name),
      SessionId: clean(record.SessionId), TermId: clean(record.TermId),
      Actor: actorName(user), ActorUsername: actorUsername(user), ActorRole: clean(user.role || user.Role),
      ...(comparison ? {Changes:comparison.fields.flatMap(Field => {
        const Before = comparison.before?.[Field] ?? null, After = comparison.after?.[Field] ?? null;
        return JSON.stringify(Before) === JSON.stringify(After) ? []
          : [{StudentRef:clean(record.StudentRef), Record:recordId(record), Field, Before, After}];
      })} : {}),
      Details: clean(details).slice(0, 1000),
      ...(summary ? { Summary: clean(summary).slice(0, 700) } : {})
    }
  };
}

function movementWrite(user, movement) {
  const recordedAt = nowIso();
  return {
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMovements,
    documentId: movement.MovementId,
    exists: false,
    data: {
      ...withoutMetadata(movement), RecordedAt: recordedAt,
      RecordedBy: actorName(user), RecordedByUsername: actorUsername(user), RecordedByRole: clean(user.role || user.Role)
    }
  };
}

function withoutMetadata(row = {}) {
  const copy = { ...row };
  ['__id', '__name', '__createTime', '__updateTime', '__scopePath', 'RevisionToken'].forEach((key) => delete copy[key]);
  return copy;
}

function studentCompatibilityWrite(people, state, record) {
  const student = people.students.find((row) => lower(studentReference(row)) === lower(record.StudentRef));
  assertStudentCanHaveActiveMembership(student, record);
  const schoolClass = findById(state.classes, record.ClassId);
  const arm = findById(state.arms, record.ArmId);
  const session = findById(state.sessions, record.SessionId);
  const term = findById(state.terms, record.TermId);
  const department = findById(state.departments, record.DepartmentId);
  if (!student || !student.__scopePath || !student.__id || !student.__updateTime) return null;
  return {
    collectionPath: student.__scopePath,
    documentId: student.__id,
    updateTime: student.__updateTime,
    data: {
      ...withoutMetadata(student),
      ClassName: clean(schoolClass?.Name),
      ClassAdmitted: clean(schoolClass?.Name),
      ClassArm: clean(arm?.Name),
      AcademicClassId: clean(record.ClassId),
      AcademicArmId: clean(record.ArmId),
      AcademicMembershipId: clean(record.MembershipId),
      AcademicEnrollmentStatus: clean(record.Status),
      SchoolStage: clean(record.SchoolStage || schoolClass?.SchoolStage),
      AcademicDepartmentId: clean(record.DepartmentId),
      AcademicDepartment: clean(department?.Name),
      AcademicDepartmentCode: clean(department?.Code),
      AcademicSession: clean(session?.Name),
      Term: clean(term?.Name),
      UpdatedAt: nowIso(),
      UpdatedBy: 'Academic Management'
    }
  };
}

async function loadPeople(env, user, scope, options = {}) {
  const includeStaff = options.staff !== false;
  const includeStudents = options.students !== false;
  const [staff, students] = await Promise.all([
    includeStaff ? listCollection(env, 'staffUsers') : Promise.resolve([]),
    includeStudents ? listSchoolCollection(env, 'students', {
      branchId: scope.branchId,
      schoolSectionAccess: scope.section || user.schoolSectionAccess || 'All'
    }, options.studentFields) : Promise.resolve([])
  ]);
  return {
    staff: staff.filter((row) => staffRecordMatchesEdition(row, { ...user, edition: 'school' })
      && activeValue(row.Active, true)
      && staffAccountVisibleInBranch(row, { branchId: scope.branchId })),
    students
  };
}

function effectiveAcademicSection(row = {}, scope = {}) {
  const section = lower(row.SchoolSection);
  if (['primary', 'secondary'].includes(section)) return section;
  const configuredSections = [...new Set((scope.structure?.Sections || [])
    .map(lower).filter((value) => ['primary', 'secondary'].includes(value)))];
  if (configuredSections.length === 1) return configuredSections[0];
  // Academic periods and reusable arms created before section isolation were
  // stored as organisation-wide records. The legacy desktop workflow was the
  // Secondary workflow, so preserve those records there without leaking them
  // into a newly configured Primary section.
  return 'secondary';
}

export function scopedAcademicRows(rows, scope) {
  if (!scope.section) return rows;
  return rows.filter((row) => effectiveAcademicSection(row, scope) === scope.section);
}

function scopedAcademicState(state, scope) {
  return Object.fromEntries(Object.entries(state).map(([key, rows]) => [key, key === 'curriculumSettings' ? rows : scopedAcademicRows(rows, scope)]));
}

// A branch with a single calendar may use those period IDs in both sections.
export function submissionCalendarState(branchState, scope) {
  const scoped = scopedAcademicState(branchState, scope);
  if (scoped.sessions.length || scoped.terms.length) return scoped;
  const sessions = branchState.sessions.filter(row => row.BranchId === scope.branchId);
  const sections = new Set(sessions.map(row => effectiveAcademicSection(row, scope)));
  if (sections.size !== 1) return scoped;
  const ids = new Set(sessions.map(row => row.SessionId));
  return { ...scoped, sessions, terms: branchState.terms.filter(row =>
    row.BranchId === scope.branchId && sections.has(effectiveAcademicSection(row, scope)) && ids.has(row.SessionId)) };
}

async function loadScopedAcademicState(env, scope, requestedKeys, scoreReadScope = {}) {
  const state = scopedAcademicState(await loadAcademicState(env, scope.branchId, requestedKeys, scoreReadScope), scope);
  // Resolve only the Junior curriculum needed for current academic work. Do
  // not change historical score sheets, result snapshots or senior choices.
  if (scope.section === 'secondary' && state.studentMemberships.length && requestedKeys.includes('subjects')
      && (requestedKeys.includes('scoreSheets') || requestedKeys.includes('cbtTests') || requestedKeys.includes('termResults'))
      && state.classes.some(row => row.SchoolStage === 'junior-secondary'
        && (!scoreReadScope.ClassId || row.ClassId === scoreReadScope.ClassId))) {
    const offerings = requestedKeys.includes('offerings') ? state.offerings : scopedAcademicRows(
      await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.offerings, {
        filters: academicWorkspaceRecordFilters('offerings',scope.branchId,{...scoreReadScope,WorkspaceRead:true}),
        pageSize:250,maxRows:50000
      }),scope);
    state.studentMemberships = withJuniorCoreSubjects({...state,offerings});
  }
  if (scope.section !== 'primary' && requestedKeys.includes('subjects') && (requestedKeys.includes('departments') || scoreReadScope.IncludeCurriculumSettings)) state.curriculumSettings = await getDocument(env, 'settings', academicCurriculumSettingId(scope.branchId)) || {};
  return state;
}

export function academicManagementSummary(state = {}) {
  const count = (key) => (state[key] || []).filter(statusActive).length;
  return {
    Classes: count('classes'),
    Arms: count('arms'),
    ArmTemplates: count('armTemplates'),
    Subjects: count('subjects'),
    Departments: count('departments'),
    TeacherAllocations: count('teacherAllocations'),
    StudentMemberships: count('studentMemberships')
  };
}

async function loadAcademicManagementSummary(env, scope, focusedState, focusedStateKeys) {
  const counts = academicManagementSummary(focusedState);
  // Do not fetch unrelated memberships/allocations just to decorate a workspace.
  // An unloaded counter is different from a confirmed zero.
  return Object.fromEntries(ACADEMIC_SUMMARY_STATE_KEYS.map(key => {
    const label = key[0].toUpperCase() + key.slice(1);
    return [label, focusedStateKeys.includes(key) ? counts[label] : '—'];
  }));
}

function displayStaff(rows = []) {
  return rows.map((row) => ({
    Username: clean(row.Username || row.username || row.__id),
    DisplayName: clean(row.DisplayName || row.displayName || row.Username || row.__id),
    Role: clean(row.Role || row.role), Department: clean(row.Department || row.department),
    SchoolSectionAccess: clean(row.SchoolSectionAccess || row.schoolSectionAccess || 'All')
  })).sort((a, b) => a.DisplayName.localeCompare(b.DisplayName));
}

function academicPupilName(row, reference) {
  const parts = [row.FirstName || row.firstName, row.MiddleName || row.middleName, row.Surname || row.surname || row.LastName || row.lastName]
    .map(clean).filter(Boolean).join(' ');
  return [row.DisplayName, row.ApplicantName, row.StudentName, row.FullName, parts].map(clean)
    .find(name => name && lower(name) !== lower(reference)) || reference;
}

function displayStudents(rows = [], classes = []) {
  return rows.map((row) => ({
    StudentRef: studentReference(row),
    Status: clean(row.Status || row.status), BranchId: clean(row.BranchId || 'main'),
    StudentName: academicPupilName(row,studentReference(row)),
    AcademicClassId: academicStudentClassId(row, classes),
    AcademicArmId: clean(row.AcademicArmId), AcademicDepartmentCode: clean(row.AcademicDepartmentCode),
    ClassName: clean(row.ClassName || row.ClassAdmitted), ClassAdmitted: clean(row.ClassAdmitted),
    ClassArm: clean(row.ClassArm), SchoolSection: clean(row.SchoolSection),
    Gender: clean(row.Gender || row.gender), DateOfBirth: clean(row.DateOfBirth || row.dateOfBirth),
    StudentType: clean(row.StudentType || row.studentType),
    WalletCardId: clean(row.WalletCardId || row.walletCardId || row.CardId || row.cardId),
    PassportPhotoAvailable: Boolean(clean(
      row.documents?.PassportPhotograph?.url
      || row.DocPassportPhotographUrl
      || row.PassportPhotographUrl
      || row.PassportPhotographLink
    )),
    PassportPhotoApplicationReference: clean(
      row.ApplicationReference || row.AdmissionNo || row.AccountRef || studentReference(row)
    ),
    PassportPhotoScopePath: clean(row.__scopePath)
  })).filter((row) => row.StudentRef).sort((a, b) => a.StudentName.localeCompare(b.StudentName));
}

function sortAcademicState(state) {
  const byName = (a, b) => clean(a.Name).localeCompare(clean(b.Name), undefined, { numeric: true, sensitivity: 'base' });
  const byOrder = (a, b) => Number(a.SortOrder || 100) - Number(b.SortOrder || 100) || byName(a, b);
  return {
    curriculumSettings: state.curriculumSettings,
    sessions: [...state.sessions].sort((a, b) => clean(b.StartDate).localeCompare(clean(a.StartDate))),
    terms: [...state.terms].sort((a, b) => clean(a.StartDate).localeCompare(clean(b.StartDate))),
    classes: [...state.classes].sort(byOrder), armTemplates: [...state.armTemplates].sort(byName), arms: [...state.arms].sort(byName),
    subjects: [...state.subjects].sort(byName), departments: [...state.departments].sort(byName),
    offerings: [...state.offerings].sort((a, b) => clean(a.ClassId).localeCompare(clean(b.ClassId)) || clean(a.SubjectId).localeCompare(clean(b.SubjectId))),
    teacherAllocations: [...state.teacherAllocations].sort((a, b) =>
      clean(a.TeacherUsername).localeCompare(clean(b.TeacherUsername))
      || clean(a.ClassId).localeCompare(clean(b.ClassId))
      || clean(a.ArmId).localeCompare(clean(b.ArmId))
      || clean(a.SubjectId).localeCompare(clean(b.SubjectId))),
    studentMemberships: [...state.studentMemberships].sort((a, b) => clean(a.StudentRef).localeCompare(clean(b.StudentRef))),
    studentMovements: [...state.studentMovements].sort((a, b) => clean(b.RecordedAt || b.EffectiveDate).localeCompare(clean(a.RecordedAt || a.EffectiveDate))),
    timetableSettings: [...state.timetableSettings].sort((a, b) => clean(b.UpdatedAt).localeCompare(clean(a.UpdatedAt))),
    schoolCalendars: [...state.schoolCalendars].sort((a, b) => clean(b.UpdatedAt).localeCompare(clean(a.UpdatedAt))),
    timetableConstraints: [...state.timetableConstraints].sort((a, b) => clean(a.TeacherUsername).localeCompare(clean(b.TeacherUsername))),
    timetableVersions: [...state.timetableVersions].sort((a, b) => clean(b.CreatedAt).localeCompare(clean(a.CreatedAt))),
    timetableEntries: [...state.timetableEntries].sort((a, b) => clean(a.DayCode).localeCompare(clean(b.DayCode))
      || clean(a.StartPeriodCode).localeCompare(clean(b.StartPeriodCode))
      || clean(a.ClassId).localeCompare(clean(b.ClassId))),
    timetableSubstitutions: [...state.timetableSubstitutions].sort((a, b) => clean(b.SubstitutionDate).localeCompare(clean(a.SubstitutionDate))
      || clean(a.TimetableEntryId).localeCompare(clean(b.TimetableEntryId))),
    studentAttendance: [...state.studentAttendance].sort((a, b) => clean(b.AttendanceDate).localeCompare(clean(a.AttendanceDate))
      || clean(a.StudentRef).localeCompare(clean(b.StudentRef))),
    attendanceCorrections: [...state.attendanceCorrections].sort((a, b) => clean(b.RequestedAt).localeCompare(clean(a.RequestedAt))),
    scoreSheets: [...state.scoreSheets].sort((a, b) => clean(a.ClassId).localeCompare(clean(b.ClassId))
      || clean(a.ArmId).localeCompare(clean(b.ArmId)) || clean(a.SubjectId).localeCompare(clean(b.SubjectId))),
    studentScores: [...state.studentScores].sort((a, b) => clean(a.SheetId).localeCompare(clean(b.SheetId))
      || clean(a.StudentRef).localeCompare(clean(b.StudentRef))),
    scoreImports: [...state.scoreImports].sort((a, b) => clean(b.CommittedAt || b.CreatedAt).localeCompare(clean(a.CommittedAt || a.CreatedAt))),
    scoreSyncBatches: [...state.scoreSyncBatches].sort((a, b) => clean(b.SynchronizedAt || b.CreatedAt).localeCompare(clean(a.SynchronizedAt || a.CreatedAt))),
    cbtTests: [...state.cbtTests].sort((a, b) => clean(b.StartsAt || b.CreatedAt).localeCompare(clean(a.StartsAt || a.CreatedAt))),
    termResults: [...state.termResults].map(row => academicResultWithSubjectLabels(academicResultWithWeightedComponents(row), state.subjects)).sort((a, b) => clean(a.ClassId).localeCompare(clean(b.ClassId))
      || clean(a.ArmId).localeCompare(clean(b.ArmId)) || clean(a.StudentRef).localeCompare(clean(b.StudentRef))),
    resultClearances: [...state.resultClearances].sort((a, b) => clean(a.StudentRef).localeCompare(clean(b.StudentRef))
      || clean(b.ApprovedAt || b.UpdatedAt).localeCompare(clean(a.ApprovedAt || a.UpdatedAt))),
    resultEvents: [...state.resultEvents].sort((a, b) => clean(b.CreatedAt).localeCompare(clean(a.CreatedAt))),
    cumulativeResults: [...state.cumulativeResults].map(row => academicResultWithSubjectLabels(row, state.subjects)).sort((a, b) => clean(a.ClassId).localeCompare(clean(b.ClassId))
      || clean(a.ArmId).localeCompare(clean(b.ArmId)) || clean(a.StudentRef).localeCompare(clean(b.StudentRef))),
    cumulativeEvents: [...state.cumulativeEvents].sort((a, b) => clean(b.CreatedAt).localeCompare(clean(a.CreatedAt))),
    promotionDecisions: [...state.promotionDecisions].sort((a, b) => clean(a.ClassId).localeCompare(clean(b.ClassId))
      || clean(a.ArmId).localeCompare(clean(b.ArmId)) || clean(a.StudentRef).localeCompare(clean(b.StudentRef))),
    promotionEvents: [...state.promotionEvents].sort((a, b) => clean(b.CreatedAt).localeCompare(clean(a.CreatedAt))),
    transcripts: [...state.transcripts].sort((a, b) => clean(a.StudentName || a.StudentRef).localeCompare(clean(b.StudentName || b.StudentRef))),
    transcriptEvents: [...state.transcriptEvents].sort((a, b) => clean(b.CreatedAt).localeCompare(clean(a.CreatedAt)))
  };
}

function currentSelection(state, input = {}) {
  const session = findById(state.sessions, input.SessionId)
    || state.sessions.find((row) => lower(row.Status) === 'active') || state.sessions.find(statusActive) || null;
  const terms = state.terms.filter((row) => !session || row.SessionId === session.SessionId);
  const term = findById(terms, input.TermId) || terms.find((row) => lower(row.Status) === 'active') || terms.find(statusActive) || null;
  return { SessionId: clean(session?.SessionId), TermId: clean(term?.TermId) };
}

export function academicTeacherVisibleMemberships(state = {}, username = '', substituteClassrooms = []) {
  const teacherUsername = lower(username);
  const allocations = (state.teacherAllocations || []).filter((row) => statusActive(row)
    && lower(row.TeacherUsername) === teacherUsername);
  const homeroomKeys = new Set(allocations
    .filter((row) => lower(row.AllocationRole) !== 'subject teacher')
    .map((row) => `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId || '*'}`));
  (substituteClassrooms || []).forEach((row) => homeroomKeys.add(`${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`));
  const subjectKeys = new Set(allocations
    .filter((row) => lower(row.AllocationRole) === 'subject teacher' && clean(row.SubjectId))
    .map((row) => `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.SubjectId}`));
  return (state.studentMemberships || []).filter((row) => (
    homeroomKeys.has(`${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`)
    || homeroomKeys.has(`${row.SessionId}|${row.TermId}|${row.ClassId}|*`)
    || (row.SubjectIds || []).some((subjectId) => subjectKeys.has(`${row.SessionId}|${row.TermId}|${row.ClassId}|${subjectId}`))
  ));
}

export function academicTeacherCanReadScoreSheet(row = {}, allocations = [], substituteClassrooms = []) {
  const classroomMatches = (allocation) => allocation.SessionId === row.SessionId
    && allocation.TermId === row.TermId && allocation.ClassId === row.ClassId
    && (!clean(allocation.ArmId) || allocation.ArmId === row.ArmId);
  return allocations.some((allocation) => statusActive(allocation) && classroomMatches(allocation)
    && (lower(allocation.AllocationRole) !== 'subject teacher' || allocation.SubjectId === row.SubjectId))
    || substituteClassrooms.some((allocation) => classroomMatches(allocation) && allocation.SubjectId === row.SubjectId);
}

export function academicTeacherVisibleTimetable(state = {}, username = '', focusedView = 'timetable') {
  const teacherUsername = lower(username);
  const timetableView = focusedView === 'timetable';
  const allowedStatuses = new Set(timetableView ? ['draft', 'approved', 'published'] : ['published']);
  const versions = (state.timetableVersions || []).filter((row) => allowedStatuses.has(lower(row.Status)));
  const allowedVersionIds = new Set(versions.map((row) => row.VersionId));
  const homerooms = new Set((state.teacherAllocations || []).filter((row) => statusActive(row)
    && lower(row.TeacherUsername) === teacherUsername
    && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole)))
    .map((row) => `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`));
  const substitutions = new Set((state.timetableSubstitutions || []).filter((row) => lower(row.Status) === 'scheduled'
    && lower(row.SubstituteTeacherUsername) === teacherUsername).map((row) => row.TimetableEntryId));
  const entries = (state.timetableEntries || []).filter((row) => allowedVersionIds.has(row.VersionId)
    && (lower(row.TeacherUsername) === teacherUsername || substitutions.has(row.EntryId)
      || homerooms.has(`${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`)));
  const visibleVersionIds = new Set(entries.map((row) => row.VersionId));
  return {
    versions: timetableView ? versions.filter((row) => visibleVersionIds.has(row.VersionId)) : versions,
    entries
  };
}

export function academicTeacherWorkspace(state, user, scope, input, view, registerOnly = false) {
  const period = currentSelection(state, input);
  const inScope = row => lower(row.BranchId || 'main') === lower(scope.branchId)
    && lower(row.SchoolSection || 'secondary') === lower(scope.section);
  const allocations = (state.teacherAllocations || []).filter(row => statusActive(row) && inScope(row)
    && lower(row.TeacherUsername) === actorUsername(user) && row.SessionId === period.SessionId && row.TermId === period.TermId);
  const allRooms = (state.arms || []).filter(arm => statusActive(arm) && inScope(arm)
    && state.classes.some(row => row.ClassId === arm.ClassId && statusActive(row) && inScope(row)))
    .map(arm => {
      const assigned = allocations.filter(row => row.ClassId === arm.ClassId && (!row.ArmId || row.ArmId === arm.ArmId));
      const home = assigned.some(row => ['form teacher','assistant teacher'].includes(lower(row.AllocationRole)) && row.ArmId === arm.ArmId);
      return {...arm, assigned:assigned.length > 0, home};
    }).filter(arm => arm.assigned);
  const homeOnly = registerOnly || ['students','presence','results'].includes(view);
  const rooms = allRooms.filter(arm => !homeOnly || arm.home)
    .sort((a,b) => Number(b.home)-Number(a.home) || clean(a.Name).localeCompare(clean(b.Name)));
  const requestedArm = clean(input.RecordArmId), requestedClass = clean(input.RecordClassId);
  if (requestedArm && !allRooms.some(arm => arm.ArmId === requestedArm)) throw failure('This classroom is not assigned to you for the selected branch and term.',403,'ACADEMIC_TEACHER_CLASSROOM_FORBIDDEN');
  if (requestedClass && requestedClass !== '*' && !allRooms.some(arm => arm.ClassId === requestedClass)) throw failure('This class is not assigned to you for the selected branch and term.',403,'ACADEMIC_TEACHER_CLASSROOM_FORBIDDEN');
  const selected = rooms.find(arm => arm.ArmId === requestedArm)
    || rooms.find(arm => arm.ClassId === requestedClass) || rooms[0];
  return { ...period, BranchId:scope.branchId, SchoolSection:scope.section,
    ClassId:selected?.ClassId || '', ArmId:selected?.ArmId || '',
    Classrooms:rooms.map(arm => ({ClassId:arm.ClassId,ArmId:arm.ArmId,Name:arm.Name,
      ClassName:state.classes.find(row => row.ClassId === arm.ClassId)?.Name || '',Homeroom:arm.home})) };
}

export async function bootstrapAcademicManagement(env, user = {}, input = {}, scoreReadScope = {}, loadOptions = {}) {
  const permissions = requireCapability(user, 'enabled');
  const scope = await academicScope(env, user, input, { requireSection: false });
  const focusedView = permissions.financeView ? 'clearances' : normalizedAcademicView(input.View || input.Workspace);
  if (focusedView === 'audit') requireCapability(user, 'canReviewScores');
  if (focusedView === 'readiness') {
    requireCapability(user, 'canReviewScores');
    if (input.WorkspaceLoadMode === 'records' && (!scope.section || !clean(input.RecordClassId) || input.RecordClassId === '*'
      || !clean(input.SessionId) || !clean(input.TermId))) {
      throw failure('Choose one school section, class, academic session and term before checking Results Readiness.');
    }
  }
  if (focusedView === 'analysis' && !permissions.canViewResultsAnalysis) {
    throw failure('Only school management may open the end-of-session results analysis.', 403, 'ACADEMIC_ANALYSIS_FORBIDDEN');
  }
  // The all-arm register has its own class-scoped read action. Opening its
  // selectors must not preload the hidden entry, review and import workspaces.
  // Older clients and explicit class reports retain their existing contract.
  const registerOnly = focusedView === 'scorebook' && (permissions.canViewClassScoreRegister || permissions.canViewClassroomScores)
    && input.ScorebookTask === 'classRegister' && !loadOptions.classRegister;
  const teacherRegisterOnly = registerOnly && permissions.canViewClassroomScores && !permissions.canViewClassScoreRegister;
  const teacherAllocationView = focusedView === 'students' && permissions.teacherView && permissions.canAllocateClassStudents;
  const teacherDirect = permissions.teacherView && user[ACADEMIC_WEB_ACTOR] === true && input.TeacherAutoScope === true
    && !loadOptions.classRegister && !['timetable','attendance','cbt','teachers'].includes(focusedView);
  let teacherSelectors = null, teacherWorkspace = null;
  if (teacherDirect) {
    // Resolve active assignments before requesting any student or score records.
    // Reuse these five selector collections in the requested workspace below.
    teacherSelectors = await loadScopedAcademicState(env,scope,ACADEMIC_CLASS_TEACHER_STATE_KEYS,{
      ClassroomRegisterTeacher:actorUsername(user),SessionId:input.SessionId,TermId:input.TermId
    });
    if (!scope.section) {
      const assigned = teacherSelectors.teacherAllocations.filter(row => statusActive(row) && lower(row.TeacherUsername) === actorUsername(user))
        .sort((a,b) => Number(['form teacher','assistant teacher'].includes(lower(b.AllocationRole)))
          - Number(['form teacher','assistant teacher'].includes(lower(a.AllocationRole))));
      const active = assigned.find(row => {
        const section = lower(row.SchoolSection || 'secondary');
        const period = currentSelection(scopedAcademicState(teacherSelectors,{...scope,section}),input);
        return row.SessionId === period.SessionId && row.TermId === period.TermId;
      });
      if (active) {
        scope.section = lower(active.SchoolSection || 'secondary');
        teacherSelectors = scopedAcademicState(teacherSelectors,scope);
      }
    }
    teacherWorkspace = academicTeacherWorkspace(teacherSelectors,user,scope,input,focusedView,teacherRegisterOnly);
    input = {...input,SessionId:teacherWorkspace.SessionId,TermId:teacherWorkspace.TermId,
      RecordClassId:teacherWorkspace.ClassId,RecordArmId:teacherWorkspace.ArmId,
      WorkspaceLoadMode:teacherWorkspace.ArmId && (focusedView !== 'presence' || input.WorkspaceLoadMode === 'records') ? 'records' : 'navigation'};
  }
  const baseStateKeys = registerOnly ? ['sessions', 'terms', 'classes', ...(permissions.canViewClassroomScores ? ['arms'] : []), ...(teacherRegisterOnly ? ['teacherAllocations'] : [])] : academicBootstrapReadKeys(
    academicManagementViewStateKeys(focusedView, permissions), focusedView, input, loadOptions);
  const readPlan = teacherDirect && !teacherWorkspace.ArmId
    ? {keys:[...ACADEMIC_CLASS_TEACHER_STATE_KEYS],deferred:true,requested:false}
    : academicWorkspaceReadPlan(focusedView, baseStateKeys, input, { ...loadOptions, registerOnly });
  const requestedClassId = clean(input.RecordClassId) === '*' ? '' : clean(input.RecordClassId);
  const focusedStateKeys = teacherAllocationView || teacherDirect
    ? [...new Set([...readPlan.keys.filter(key => key !== 'studentMovements'), 'teacherAllocations', 'arms'])]
    : readPlan.keys;
  const pageDailyRegister = focusedView === 'presence' && readPlan.requested && input.DailyRegisterPages === true
    && permissions.canManageTimetables && !permissions.teacherView && scope.section && clean(input.SessionId) && clean(input.TermId);
  const includePeople = !registerOnly && !readPlan.deferred && !(readPlan.setup && focusedView === 'classrooms')
    && input.IncludePeople !== false && lower(input.IncludePeople) !== 'false';
  const peopleOptions = includePeople
    ? (loadOptions.classRegister ? { staff: false, students: true }
      : teacherAllocationView ? { staff: false, students: true }
      : ACADEMIC_VIEW_PEOPLE[focusedView] || ACADEMIC_VIEW_PEOPLE.classrooms)
    : { staff: false, students: false };
  const includeReportProfile = !readPlan.deferred && ['results', 'outcomes'].includes(focusedView);
  const rosterPeople = peopleOptions.students && readPlan.requested && requestedClassId
    && ['primary','secondary'].includes(scope.section) && !teacherDirect && !pageDailyRegister
    && !['students','classrooms'].includes(focusedView);
  // Resolve the active period before loading assignment/configuration records
  // when the first navigation has not yet selected its session and term.
  const setupPeriod = readPlan.setup && ['classstaff', 'teachers', 'offerings'].includes(focusedView)
    && (!clean(input.SessionId) || !clean(input.TermId))
    ? await loadScopedAcademicState(env, scope, ['sessions', 'terms']) : null;
  if (setupPeriod) input = {...input, ...currentSelection(setupPeriod, input)};
  const remainingKeys = teacherSelectors ? focusedStateKeys.filter(key => !ACADEMIC_CLASS_TEACHER_STATE_KEYS.includes(key))
    : setupPeriod ? focusedStateKeys.filter(key => !['sessions', 'terms'].includes(key)) : focusedStateKeys;
  // Daily marking and its reports do not use lesson schedules. Read daily history separately in bounded pages.
  const readKeys = pageDailyRegister ? remainingKeys.filter(key =>
    !['studentAttendance','timetableVersions','timetableEntries'].includes(key)) : remainingKeys;
  const [loadedState, people, reportProfile] = await Promise.all([
    readKeys.length ? loadScopedAcademicState(env, scope, readKeys, readPlan.requested || readPlan.setup ? {
      ...scoreReadScope, WorkspaceRead: true, ClassId: requestedClassId,
      ...(focusedView === 'presence' && teacherWorkspace?.ArmId ? {DailyTeacherArm:teacherWorkspace.ArmId} : {}),
      IncludeCurriculumSettings: focusedView === 'readiness',
      SessionId: clean(input.SessionId), TermId: clean(input.TermId),
      ...(teacherAllocationView ? { ClassroomRegisterTeacher: actorUsername(user) } : {})
    } : teacherRegisterOnly || teacherAllocationView ? { ClassroomRegisterTeacher: actorUsername(user), SessionId: input.SessionId, TermId: input.TermId } : scoreReadScope) : Promise.resolve({}),
    teacherDirect && !teacherAllocationView
      ? Promise.resolve({staff:peopleOptions.staff ? [{Username:actorUsername(user),DisplayName:actorName(user),
        Role:clean(user.role || user.Role),Department:clean(user.department || user.Department)}] : [],students:[]})
      : loadPeople(env, user, scope, pageDailyRegister ? {...peopleOptions,studentFields:[
        'AdmissionNo','StudentRef','AccountRef','BranchId','SchoolSection','Status','status','StudentName','DisplayName','FullName',
        'ApplicantName','Surname','LastName','FirstName','MiddleName','AcademicClassId','AcademicArmId','ClassName','ClassAdmitted','ClassArm',
        'WalletCardId','WalletCard','CardId'
      ]} : rosterPeople ? {...peopleOptions,students:false} : peopleOptions),
    includeReportProfile
      ? loadResultLetterhead(env, scope.branchId)
      : Promise.resolve(null)
  ]);
  const rawState = teacherSelectors ? {...teacherSelectors, curriculumSettings: loadedState.curriculumSettings || teacherSelectors.curriculumSettings,
    ...Object.fromEntries(remainingKeys.map(key => [key,loadedState[key] || []]))}
    : setupPeriod ? {...loadedState, sessions:setupPeriod.sessions, terms:setupPeriod.terms} : loadedState;
  if (rosterPeople) {
    // Names for a selected class come from its membership/result references,
    // not from downloading every student profile in the school section.
    people.students = await academicResultBatchRecipients(env,scope,
      ['studentMemberships','studentAttendance','termResults','cumulativeResults','promotionDecisions'].flatMap(key=>rawState[key] || [])
        .filter(row=>row.ClassId === requestedClassId));
  }
  if (teacherDirect && !teacherAllocationView && peopleOptions.students) {
    const roster = academicTeacherVisibleMemberships(rawState,actorUsername(user)).filter(row =>
      row.SessionId === teacherWorkspace.SessionId && row.TermId === teacherWorkspace.TermId
      && row.ClassId === teacherWorkspace.ClassId && row.ArmId === teacherWorkspace.ArmId);
    people.students = await academicResultBatchRecipients(env,scope,roster);
  }
  rawState.studentMemberships = academicRosterWithStudentStatuses(rawState.studentMemberships || [], people.students || [], rawState);
  let summary = loadOptions.classRegister || teacherDirect ? academicManagementSummary(rawState)
    : await loadAcademicManagementSummary(env, scope, rawState, focusedStateKeys);
  let state = rawState;
  if (readPlan.requested && requestedClassId && focusedView !== 'classrooms') {
    state.arms = state.arms.filter(row => row.ClassId === requestedClassId);
  }
  let students = people.students;
  if (pageDailyRegister && requestedClassId) {
    const refs = new Set(state.studentMemberships.map(row=>lower(row.StudentRef)));
    students = students.filter(row=>refs.has(lower(studentReference(row))));
  }
  const allocationPeriod = { ...currentSelection(state, input), BranchId: scope.branchId, SchoolSection: scope.section };
  const allocationClassrooms = teacherAllocationView ? academicStudentAllocationClassrooms(state, user, allocationPeriod) : [];
  const allocationCandidates = teacherAllocationView && !readPlan.deferred
    ? academicInitialAllocationCandidates(state, students, allocationClassrooms, allocationPeriod) : [];
  if (permissions.financeView) {
    const visibleStudents = new Set(state.studentMemberships.map((row) => lower(row.StudentRef)));
    students = students.filter((row) => visibleStudents.has(lower(studentReference(row))));
  } else if (permissions.teacherView) {
    const username = actorUsername(user);
    const substituteEntryIds = new Set(state.timetableSubstitutions.filter((row) => lower(row.Status) === 'scheduled'
      && lower(row.SubstituteTeacherUsername) === username).map((row) => row.TimetableEntryId));
    const substituteClassrooms = state.timetableEntries.filter((row) => substituteEntryIds.has(row.EntryId));
    state.teacherAllocations = state.teacherAllocations.filter((row) => lower(row.TeacherUsername) === username);
    state.studentMemberships = academicTeacherVisibleMemberships(state, username, substituteClassrooms);
    if (teacherWorkspace) state.studentMemberships = state.studentMemberships.filter(row => row.ClassId === teacherWorkspace.ClassId && row.ArmId === teacherWorkspace.ArmId);
    const ownDailyClassrooms = new Set(state.teacherAllocations.filter((row) => statusActive(row)
      && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole)))
      .map((row) => `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`));
    if (focusedView === 'presence') {
      state.studentMemberships = state.studentMemberships.filter((row) => ownDailyClassrooms.has(
        `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`));
    }
    const visibleStudents = new Set(state.studentMemberships.map((row) => lower(row.StudentRef)));
    const membershipKey = (row) => `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}|${lower(row.StudentRef)}`;
    const visibleMemberships = new Set(state.studentMemberships.map(membershipKey));
    const sessionKey = (row) => `${row.SessionId}|${row.ClassId}|${row.ArmId}|${lower(row.StudentRef)}`;
    const visibleSessions = new Set(state.studentMemberships.map(sessionKey));
    state.studentMovements = state.studentMovements.filter((row) => state.studentMemberships.some((membership) =>
      lower(row.StudentRef) === lower(membership.StudentRef) && row.SessionId === membership.SessionId && row.TermId === membership.TermId));
    const visibleTimetable = academicTeacherVisibleTimetable(state, username, focusedView);
    state.timetableVersions = visibleTimetable.versions;
    state.timetableEntries = visibleTimetable.entries;
    const visibleEntries = new Set(state.timetableEntries.map((row) => row.EntryId));
    state.timetableSubstitutions = state.timetableSubstitutions.filter((row) => visibleEntries.has(row.TimetableEntryId)
      || lower(row.SubstituteTeacherUsername) === username);
    state.timetableConstraints = state.timetableConstraints.filter((row) => lower(row.TeacherUsername) === username);
    state.studentAttendance = state.studentAttendance.filter((row) => visibleMemberships.has(membershipKey(row))
      && (focusedView !== 'presence' || (lower(row.Mode) === 'daily' && ownDailyClassrooms.has(
        `${row.SessionId}|${row.TermId}|${row.ClassId}|${row.ArmId}`))));
    const visibleAttendanceIds = new Set(state.studentAttendance.map((row) => row.AttendanceId));
    state.attendanceCorrections = state.attendanceCorrections.filter((row) => lower(row.RequestedByUsername) === username
      && (focusedView !== 'presence' || visibleAttendanceIds.has(row.AttendanceId)));
    state.scoreSheets = state.scoreSheets.filter((row) => academicTeacherCanReadScoreSheet(row, state.teacherAllocations, substituteClassrooms)
      && (!teacherWorkspace || (row.ClassId === teacherWorkspace.ClassId && row.ArmId === teacherWorkspace.ArmId)));
    const visibleScoreSheets = new Set(state.scoreSheets.map((row) => row.SheetId));
    state.studentScores = state.studentScores.filter((row) => visibleScoreSheets.has(row.SheetId) && visibleStudents.has(lower(row.StudentRef)));
    state.scoreImports = state.scoreImports.filter((row) => visibleScoreSheets.has(row.SheetId));
    state.scoreSyncBatches = state.scoreSyncBatches.filter((row) => visibleScoreSheets.has(row.SheetId));
    state.cbtTests = state.cbtTests.filter((row) => lower(row.TeacherUsername) === username);
    state.termResults = state.termResults.filter((row) => visibleMemberships.has(membershipKey(row)));
    const visibleResults = new Set(state.termResults.map((row) => row.ResultId));
    state.resultEvents = state.resultEvents.filter((row) => visibleResults.has(row.ResultId));
    state.cumulativeResults = state.cumulativeResults.filter((row) => visibleSessions.has(sessionKey(row)));
    const visibleCumulative = new Set(state.cumulativeResults.map((row) => row.CumulativeResultId));
    state.cumulativeEvents = state.cumulativeEvents.filter((row) => visibleCumulative.has(row.CumulativeResultId));
    state.promotionDecisions = state.promotionDecisions.filter((row) => visibleSessions.has(sessionKey(row)));
    const visiblePromotions = new Set(state.promotionDecisions.map((row) => row.PromotionDecisionId));
    state.promotionEvents = state.promotionEvents.filter((row) => visiblePromotions.has(row.PromotionDecisionId));
    // Transcripts span historical periods outside an ordinary teaching allocation.
    state.transcripts = [];
    const visibleTranscripts = new Set(state.transcripts.map((row) => row.TranscriptId));
    state.transcriptEvents = state.transcriptEvents.filter((row) => visibleTranscripts.has(row.TranscriptId));
    students = students.filter((row) => visibleStudents.has(lower(studentReference(row))));
  }
  state = sortAcademicState(state);
  const resultsReadiness = focusedView === 'readiness' && readPlan.requested
    ? await loadAcademicResultsReadiness(env, state, {BranchId:scope.branchId, SchoolSection:scope.section,
      ClassId:requestedClassId, SessionId:clean(input.SessionId), TermId:clean(input.TermId),
      ResultType:input.ReadinessResultType === 'Mid-Term' ? 'Mid-Term' : 'End of Term'})
    : null;
  const includesAcademicPeriod = focusedStateKeys.includes('sessions') && focusedStateKeys.includes('terms');
  const selection = includesAcademicPeriod ? currentSelection(state, input) : null;
  const selectedSession = selection ? findById(state.sessions, selection.SessionId) : null;
  const selectedTerm = selection ? findById(state.terms, selection.TermId) : null;
  if (teacherRegisterOnly) {
    state.arms = academicTeacherScoreClassrooms(state, actorUsername(user), selection || {});
    const classIds = new Set(state.arms.map(row => row.ClassId));
    state.classes = state.classes.filter(row => classIds.has(row.ClassId));
  }
  if (teacherWorkspace) {
    state.classes = state.classes.filter(row => row.ClassId === teacherWorkspace.ClassId);
    state.arms = state.arms.filter(row => row.ArmId === teacherWorkspace.ArmId);
    state.teacherAllocations = state.teacherAllocations.filter(row => row.ClassId === teacherWorkspace.ClassId
      && (!row.ArmId || row.ArmId === teacherWorkspace.ArmId));
    summary = academicManagementSummary(state);
  }
  let assessmentScheme = academicAssessmentScheme({});
  const includeAssessmentPolicy = !registerOnly && !readPlan.deferred && input.IncludeAssessmentPolicy !== false && lower(input.IncludeAssessmentPolicy) !== 'false';
  if (includeAssessmentPolicy && selectedSession && selectedTerm && ['scorebook', 'cbt'].includes(focusedView)) {
    try {
      const schoolClass = findById(state.classes, teacherWorkspace?.ClassId || requestedClassId || input.ClassId);
      assessmentScheme = await academicAssessmentForPeriod(env, scope, selectedSession, selectedTerm, { required: false, schoolClass });
    } catch (error) {
      assessmentScheme = { ...academicAssessmentScheme({}), Issues: [clean(error?.message || error)] };
    }
  }
  const visibleStaff = permissions.teacherView
    ? people.staff.filter((row) => lower(row.Username || row.__id) === actorUsername(user))
    : people.staff;
  return {
    ok: true,
    partialAcademicManagement: true,
    ...(pageDailyRegister ? { dailyRegisterPages: {SchoolSection:scope.section,SessionId:input.SessionId,TermId:input.TermId,ClassId:requestedClassId} } : {}),
    loadedAcademicView: focusedView,
    ...(focusedView === 'results' ? {nextTermDates: Object.fromEntries(state.terms.map(term =>
      [term.TermId, nextAcademicTermStart(term, state.terms)]))} : {}),
    workspaceDataDeferred: readPlan.deferred,
    classroomDetailsDeferred: focusedView === 'classrooms' && readPlan.setup === true,
    workspaceSetup: readPlan.setup === true,
    teacherWorkspace,
    ...(readPlan.setup && focusedView === 'classrooms' ? {students:[],staff:[],studentMemberships:[],teacherAllocations:[]} : {}),
    workspaceRecordSelection: readPlan.requested ? { ClassId: clean(input.RecordClassId), SessionId: clean(input.SessionId), TermId: clean(input.TermId),
      ...(teacherWorkspace ? {ArmId:teacherWorkspace.ArmId} : {}),
      ...(focusedView === 'readiness' ? {ResultType:input.ReadinessResultType === 'Mid-Term' ? 'Mid-Term' : 'End of Term'} : {}) } : null,
    ...(readPlan.deferred ? {
      ...Object.fromEntries(Object.keys(ACADEMIC_MANAGEMENT_COLLECTIONS).filter(key => key !== 'audit' && !focusedStateKeys.includes(key)).map(key => [key, []])),
      staff: [], students: []
    } : {}),
    ...(focusedView === 'scorebook' ? { scorebookWorkspaceDeferred: Boolean(registerOnly) } : {}),
    ...(registerOnly ? {
      // Clear any previous workspace's hidden detail rows in partial responses.
      arms: [], subjects: [], teacherAllocations: [], studentMemberships: [],
      scoreSheets: [], studentScores: [], scoreImports: [], scoreSyncBatches: [], staff: [], students: []
    } : {}),
    message: focusedView === 'cbt'
      ? 'Online CBT schedule and class-wide rosters loaded.'
      : `${focusedView.charAt(0).toUpperCase()}${focusedView.slice(1)} academic workspace loaded.`,
    ...(focusedView === 'results' ? { manageResultCommentDefaults: branchResultCommentAdmin(user, permissions) } : {}),
    permissions,
    summary,
    scope: { BranchId: scope.branchId, SchoolSection: scope.section || 'all' },
    // Separate candidate data avoids widening normal teacher/student visibility.
    allocationCandidates: displayStudents(allocationCandidates, state.classes).map(row => ({
      StudentRef: row.StudentRef, StudentName: row.StudentName, AcademicClassId: row.AcademicClassId,
      SchoolSection: row.SchoolSection, WalletCardId: row.WalletCardId
    })),
    allocationPeriod: teacherAllocationView ? allocationPeriod : null,
    ...(teacherAllocationView ? { studentMovements: [] } : {}),
    ...(state.curriculumSettings ? { curriculumSettings: { RequireTradeSubject: academicTradeRequired(state) } } : {}),
    sections: scope.structure.Sections,
    ...(selection ? { selection } : {}),
    ...(includeAssessmentPolicy && ['scorebook', 'cbt'].includes(focusedView) ? { assessmentScheme } : {}),
    ...(focusedView === 'readiness' ? {resultsReadiness, migrationReadiness:null} : {}),
    ...(reportProfile ? { reportProfile } : {}),
    ...Object.fromEntries(Object.entries(state)
      .filter(([key]) => focusedStateKeys.includes(key))
      .map(([key, rows]) => [key, focusedView === 'readiness' && !['sessions','terms','classes'].includes(key) ? [] :
        (focusedView === 'results' && key === 'termResults' ? withAcademicSubjectRanges(rows) : rows).map(publicRecord)])),
    ...(peopleOptions.staff ? { staff: displayStaff(academicSubjectTeacherCandidates(visibleStaff, scope.section)) } : {}),
    ...(peopleOptions.students ? { students: displayStudents(students, state.classes) } : {})
  };
}

export async function saveAcademicManagementRecord(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const type = normalizedRecordType(input.RecordType || input.recordType || input.Type);
  const definition = RECORD_TYPES[type];
  if (!definition) throw failure('Choose a valid academic record type.');
  requireCapability(user, definition.capability);
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueChange = ['class', 'arm', 'armtemplate'].includes(type);
  const catalogueRevision = catalogueChange ? await readBranchClassCatalogueRevision(env, scope.branchId) : null;
  const peopleOptions = type === 'teacherallocation'
    ? { students: false }
    : type === 'studentmembership'
    ? { staff: false }
    : { staff: false, students: false };
  const [state, people] = await Promise.all([
    loadScopedAcademicState(env, scope, ACADEMIC_RECORD_STATE_KEYS[type]),
    loadPeople(env, user, scope, peopleOptions)
  ]);
  const requestedId = clean(input.RecordId || input.recordId);
  const existing = requestedId ? findById(state[Object.keys(ACADEMIC_MANAGEMENT_COLLECTIONS).find((key) => ACADEMIC_MANAGEMENT_COLLECTIONS[key] === definition.collection)] || [], requestedId) : null;
  if (requestedId && !existing) throw failure('The academic record was not found in the selected branch.', 404);
  if (existing && effectiveAcademicSection(existing, scope) !== scope.section) throw failure('This academic record belongs to another school section.', 403);
  const normalizedInput = type === 'studentmembership' && !existing ? { ...input, Status: 'Active' } : input;
  const record = definition.normalize(normalizedInput, scope, existing);
  if (['session','term'].includes(type) && existing?.Status !== record.Status &&
      (['Closed','Archived'].includes(record.Status) || ['Closed','Archived'].includes(existing?.Status) ||
        (existing?.Status==='Active' && record.Status==='Planned'))) {
    throw failure('Use the closure checklist on the calendar row to close or reopen this period.',409);
  }
  if (type === 'offering' && existing && ['SessionId','TermId','ClassId','SubjectId','ArmId'].some(key=>clean(record[key])!==clean(existing[key]))) {
    throw failure('Remove the old subject assignment first, then add the new one. This keeps student marks linked to the correct classroom.',409,'ACADEMIC_OFFERING_SCOPE_CHANGED');
  }
  if (type === 'armtemplate' && !existing) {
    if (existingAcademicArmTemplate(state.armTemplates, record)) {
      const response = await bootstrapAcademicManagement(env, user, {
        ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'bulksetup'
      });
      response.message = `${record.Name} is ready to use in this branch. Its saved settings were kept. Use Apply arms to classes to create classrooms; use Edit to change the existing definition.`;
      return response;
    }
    availableAcademicArmId(state.armTemplates, record, 'ArmTemplateId');
  }
  if (type === 'term') {
    record.ClosureExemptClassIds=existing?.ClosureExemptClassIds||[];
    assertAcademicTermRetentionEdit(existing, record);
  }
  if (type === 'term' && existing?.CbtPaperCleanupStatus === 'Complete'
      && record.Status === 'Active' && existing.Status !== 'Active') {
    // A reopened term may receive new uploads. A later closure can clean those
    // papers too; the previous job and its audit history remain unchanged.
    record.CbtPaperCleanupStatus = '';
    record.CbtPaperCleanupJobId = '';
  }
  validateAcademicRecord(state, type, record, { ...people, existing });
  if (type === 'subject' && existing && clean(existing.AssessmentCategory || 'Graded') !== record.AssessmentCategory
    && record.AssessmentCategory === 'TimetableOnly'
    && (state.scoreSheets.some((row) => lower(row.SubjectId) === lower(record.SubjectId))
      || state.cbtTests.some((row) => lower(row.SubjectId) === lower(record.SubjectId)))) {
    throw failure('This subject already has score sheets or CBT tests. Keep it Graded so existing assessment history is not hidden.', 409, 'ACADEMIC_SUBJECT_ASSESSMENT_HISTORY');
  }
  if (type === 'studentmembership' && existing && membershipMateriallyChanged(existing, record)) {
    throw failure('Use the transfer, curriculum-change, withdrawal or reinstatement workflow so this membership change is preserved in history.', 409, 'ACADEMIC_MOVEMENT_REQUIRED');
  }
  const timestamp = nowIso();
  record.CreatedAt = clean(existing?.CreatedAt) || timestamp;
  record.CreatedBy = clean(existing?.CreatedBy) || actorName(user);
  record.UpdatedAt = timestamp;
  record.UpdatedBy = actorName(user);
  const precondition = writePrecondition(existing, input.RevisionToken);
  const writes = [{ collectionPath: definition.collection, documentId: recordId(record), data: withoutMetadata(record), ...precondition }];
  if (type === 'term') {
    writes.push(...await academicCbtRetentionActivationWrites(record, existing,
      state.terms.map(row => ({ ...row, SchoolSection: effectiveAcademicSection(row, scope) })), actorName(user), timestamp));
  }
  writes.push(auditWrite(user, existing ? 'UPDATE' : 'CREATE', type, record, clean(record.Name || record.StudentRef || record.TeacherUsername), '', {
    before:existing, after:record, fields:['Name','Code','ClassId','ArmId','SubjectId','SubjectIds','DepartmentId',
      'TeacherUsername','FormTeacherUsername','AssistantTeacherUsername','Status','StartDate','EndDate','SortOrder']
  }));
  if (type === 'studentmembership' && !existing) {
    writes.push(movementWrite(user, academicMovementForState(state, input, scope, null, record)));
  }
  if (catalogueChange) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), timestamp));
  if (type === 'studentmembership') {
    const projected = { ...state, studentMemberships: [...state.studentMemberships.filter((row) => recordId(row) !== recordId(record)), record] };
    const compatibility = studentCompatibilityWrite(people, projected, record);
    if (compatibility) writes.push(compatibility);
    appendAcademicPlacementGuards(writes, state, scope);
  }
  try {
    if (type === 'offering' && existing && statusActive(existing) && !statusActive(record)) {
      if (!existing.ArmId) throw failure('Uncheck this subject in the class curriculum and save to review affected pupils before removal.',409,'ACADEMIC_CURRICULUM_REMOVAL_REQUIRED');
      await commitAcademicOfferingSetup(env,writes,[],state,user,{},[existing],{confirmRemoval:true,historyOnly:true});
    }
    else if (type === 'offering') await commitAcademicOfferingSetup(env,writes,[record],state,user);
    else await batchCommitDocuments(env, writes);
  } catch (error) {
    if (error.code==='ACADEMIC_OFFERING_SCORES_PROTECTED'||error.code==='ACADEMIC_CURRICULUM_REMOVAL_REQUIRED') throw error;
    if ([409, 412].includes(Number(error?.status))) {
      throw failure('This academic record changed while it was being saved. Reload and try again.', 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    throw error;
  }
  return bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section,
    View: academicRecordResponseView(input, type)
  });
}

function uniqueStudentReferences(value) {
  const supplied = Array.isArray(value) ? value : clean(value).split(',');
  const seen = new Set();
  return supplied.map(clean).filter((reference) => {
    const key = lower(reference);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function importCodeList(value) {
  const seen = new Set();
  return clean(value).split(/[;|]/).map(clean).filter((item) => {
    const key = lower(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function normalizeAcademicStudentImportRows(value) {
  let supplied = value;
  if (typeof supplied === 'string') {
    try { supplied = JSON.parse(supplied); } catch (_error) { supplied = []; }
  }
  if (!Array.isArray(supplied)) return [];
  return supplied.map((row = {}) => ({
    StudentRef: clean(row.StudentRef || row.AdmissionNo || row.AccountRef),
    FirstName: clean(row.FirstName || row.firstName || row.GivenName || row.givenName),
    Surname: clean(row.Surname || row.surname || row.LastName || row.lastName || row.FamilyName || row.familyName),
    MiddleName: clean(row.MiddleName || row.middleName || row.OtherName || row.otherName),
    ClassCode: clean(row.ClassCode || row.ClassId || row.ClassName),
    ArmCode: clean(row.ArmCode || row.ArmId || row.ArmName),
    DepartmentCode: clean(row.DepartmentCode || row.DepartmentId || row.DepartmentName),
    CoreSubjectCodes: importCodeList(row.CoreSubjectCodes || row.CoreSubjects),
    TradeSubjectCodes: importCodeList(row.TradeSubjectCodes || row.TradeSubjects),
    OptionalSubjectCodes: importCodeList(row.OptionalSubjectCodes || row.OptionalSubjects),
    ...(Object.hasOwn(row,'ClassMembershipId') ? {ClassMembershipId:clean(row.ClassMembershipId)} : {}),
    ...academicImportProfileFields(row),
    Reason: clean(row.Reason)
  }));
}

function academicImportProfileFields(row) {
  return Object.fromEntries(ACADEMIC_IMPORT_PROFILE_FIELDS.filter(field => clean(row[field])).map(field => [field, clean(row[field])]));
}

function academicImportReference(rows, suppliedValue, keys, label, rowNumber) {
  const value = clean(suppliedValue);
  if (!value) throw failure(`Row ${rowNumber}: enter the ${label}.`);
  const wanted = lower(value);
  const matches = rows.filter((row) => statusActive(row)
    && keys.some((key) => lower(row[key]) === wanted));
  if (!matches.length) throw failure(`Row ${rowNumber}: ${label} "${value}" was not found or is inactive.`, 404, 'ACADEMIC_IMPORT_REFERENCE_INVALID');
  if (matches.length > 1) throw failure(`Row ${rowNumber}: ${label} "${value}" is ambiguous. Use its unique code.`, 409, 'ACADEMIC_IMPORT_REFERENCE_AMBIGUOUS');
  return matches[0];
}

function stampAcademicRecord(record, user, existing = null) {
  const timestamp = nowIso();
  record.CreatedAt = clean(existing?.CreatedAt) || timestamp;
  record.CreatedBy = clean(existing?.CreatedBy) || actorName(user);
  record.UpdatedAt = timestamp;
  record.UpdatedBy = actorName(user);
  return record;
}

function batchLines(value) {
  return clean(value).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function batchParts(line, index, expectedCount, format) {
  const parts = line.split('|').map((part) => part.trim());
  if (parts.length !== expectedCount) {
    throw failure(`Line ${index + 1} is not in the required format. Use ${format}.`);
  }
  return parts;
}

export function parseAcademicClassBatch(input = {}, context = {}) {
  const section = scopedSection({ SchoolSection: context.section || input.SchoolSection });
  if (Array.isArray(input.Classes)) return input.Classes.map((row, index) => ({ ...row, SortOrder: row.SortOrder || (index + 1) * 10 }));
  return batchLines(input.ClassLines || input.Classes).map((line, index) => {
    const parts = batchParts(
      line, index, section === 'secondary' ? 4 : 3,
      section === 'secondary' ? 'Name | Code | Junior Secondary or Senior Secondary | Capacity' : 'Name | Code | Capacity'
    );
    return section === 'secondary'
      ? { Name: parts[0], Code: parts[1], SchoolStage: parts[2], Capacity: parts[3], SortOrder: (index + 1) * 10 }
      : { Name: parts[0], Code: parts[1], Capacity: parts[2], SchoolStage: 'primary', SortOrder: (index + 1) * 10 };
  });
}

export function parseAcademicArmTemplateBatch(input = {}) {
  if (Array.isArray(input.ArmTemplates)) return input.ArmTemplates.map((row, index) => ({ ...row, SortOrder: row.SortOrder || (index + 1) * 10 }));
  return batchLines(input.ArmTemplateLines || input.ArmTemplates).map((line, index) => {
    const parts = batchParts(line, index, 3, 'Name | Code | Default capacity');
    return { Name: parts[0], Code: parts[1], DefaultCapacity: parts[2], SortOrder: (index + 1) * 10 };
  });
}

export function parseAcademicSubjectBatch(input = {}) {
  if (Array.isArray(input.Subjects)) return input.Subjects.map((row) => ({
    ...row, AssessmentCategory: row.AssessmentCategory || input.AssessmentCategory || 'Graded'
  }));
  return batchLines(input.SubjectLines || input.Subjects).map((line, index) => {
    const count = line.split('|').length;
    if (![2, 3].includes(count)) throw failure(`Line ${index + 1} is not in the required format. Use Name | Code | optional TimetableOnly.`);
    const parts = batchParts(line, index, count, 'Name | Code | optional TimetableOnly');
    const assessmentCategory = parts[2] || clean(input.AssessmentCategory);
    return { Name: parts[0], Code: parts[1], ...(assessmentCategory ? { AssessmentCategory: assessmentCategory } : {}) };
  });
}

function sameSetupRecord(existing, record, keys) {
  return statusActive(existing) && keys.every((key) => {
    if (['Capacity', 'DefaultCapacity', 'SortOrder'].includes(key)) return Number(existing[key] || 0) === Number(record[key] || 0);
    if (key === 'AssessmentCategory') return clean(existing[key] || 'Graded') === clean(record[key] || 'Graded');
    return clean(existing[key]) === clean(record[key]);
  });
}

function existingAcademicArmTemplate(rows, record) {
  // IDs stay immutable when a definition is renamed. A generated ID may now
  // belong to an unrelated definition; identify reusable arms by current fields.
  const matches = rows.filter(row => lower(row.Code) === lower(record.Code) || lower(row.Name) === lower(record.Name));
  if (matches.length > 1) throw failure(`${record.Name} matches more than one reusable arm in this branch. Open the reusable arm catalogue to review them.`, 409, 'ACADEMIC_ARM_TEMPLATE_AMBIGUOUS');
  const existing = matches[0];
  if (!existing) return null;
  if (!statusActive(existing)) throw failure(`${existing.Name} is inactive in this branch. Edit its existing reusable-arm catalogue entry and set Status to Active; do not create another copy.`, 409, 'ACADEMIC_ARM_TEMPLATE_INACTIVE');
  if (lower(existing.Name) !== lower(record.Name) || lower(existing.Code) !== lower(record.Code)) {
    throw failure(`${existing.Name} already uses code ${existing.Code} in this branch. Use that name and code, or edit its existing reusable-arm catalogue entry.`, 409, 'ACADEMIC_BULK_ARM_TEMPLATE_CONFLICT');
  }
  return existing;
}

function availableAcademicArmId(rows, record, key) {
  const base = record[key];
  let id = base, suffix = 2;
  while (findById(rows, id)) id = `${base}__${suffix++}`;
  // Deterministic allocation plus exists:false also serializes concurrent creates.
  record.RecordId = record[key] = id;
}

async function commitAcademicBatch(env, writes, conflictMessage, options = {}) {
  if (!writes.length) return { writeResults: [] };
  try {
    return await batchCommitDocuments(env, writes, options);
  } catch (error) {
    if ([409, 412].includes(Number(error?.status))) {
      throw failure(conflictMessage, 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    throw error;
  }
}

function classSetupSection(row, scope, existing = null) {
  const supplied = lower(row.SchoolSection || row.schoolSection);
  if (supplied && !['primary', 'secondary'].includes(supplied)) throw failure('Choose Primary or Secondary for each class.');
  const current = existing ? schoolSectionFor({ ...existing, ClassName: existing.Name }) : '';
  if (current && supplied && current !== supplied) throw failure('An existing class cannot be moved to another school section. Its pupils and history must keep the same identity.', 409, 'ACADEMIC_SECTION_MISMATCH');
  const name = normalizeClassKey(row.ClassName || row.Name);
  const inferred = /^(creche|prenursery|nursery[1-3]|primary[1-6]|reception|kindergarten)$/.test(name) ? 'primary'
    : /^(grade(?:[7-9]|1[0-2])|jss[1-3]|ss[1-3])$/.test(name) ? 'secondary' : '';
  const section = current || supplied || scope.section || inferred;
  if (!section) throw failure(`Choose the school section for ${clean(row.ClassName || row.Name)} before saving.`);
  if (scope.section && section !== scope.section) throw failure('This class belongs to another school section.', 403, 'ACADEMIC_SECTION_FORBIDDEN');
  return section;
}

function classSetupArmKey(value) {
  return branchArmNameKey(value);
}

// Plan only catalogue changes. Never rewrite placements, subject selections,
// scores or other historical records when a display name is edited.
export function planBranchAcademicClassSetup(state, scope, input = {}) {
  const supplied = input.Classes || input.classes || input.SchoolClasses;
  if (!Array.isArray(supplied) || supplied.length > 150) throw failure('Supply up to 150 class definitions.');
  const freshCatalogue = Object.hasOwn(input, 'CatalogueRevision') || Object.hasOwn(input, 'CatalogueRevisionToken');
  const projected = { ...state, classes: [...state.classes], arms: [...state.arms], armTemplates: [...state.armTemplates] };
  const changes = [], removals = [], deactivations = [], seen = new Set(), suppliedClassIds = new Set();
  const addChange = (type, record, existing, row = {}) => {
    if (existing && clean(row.RevisionToken) && clean(row.RevisionToken) !== clean(existing.__updateTime)) {
      throw failure('This class or arm changed after it was loaded. Refresh before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    changes.push({ type, record, existing });
    const key = type === 'class' ? 'classes' : type === 'arm' ? 'arms' : 'armTemplates';
    projected[key] = [...projected[key].filter(item => recordId(item) !== recordId(record)), record];
  };
  for (const row of supplied) {
    const name = clean(row.ClassName || row.Name);
    if (!name) throw failure('Every class needs a name.');
    const requestedId = clean(row.AcademicClassId || row.ClassId);
    const explicitSection = lower(row.SchoolSection || row.schoolSection);
    let matches = requestedId ? state.classes.filter(item => item.ClassId === requestedId)
      : state.classes.filter(item => normalizeClassKey(item.Name) === normalizeClassKey(name)
        && (!explicitSection || schoolSectionFor({ ...item, ClassName: item.Name }) === explicitSection));
    if (requestedId && !matches.length) throw failure(`${name} is no longer in this branch. Refresh the class list.`, 409, 'ACADEMIC_WRITE_CONFLICT');
    if (matches.length > 1) throw failure(`${name} matches more than one saved class. Select its school section and original class record.`, 409, 'ACADEMIC_CLASS_AMBIGUOUS');
    const existing = matches[0] || null;
    const section = classSetupSection(row, scope, existing), context = { ...scope, section };
    const key = `${section}|${normalizeClassKey(name)}`;
    if (seen.has(key)) throw failure(`${name} appears more than once in this class setup.`, 409, 'ACADEMIC_CLASS_AMBIGUOUS');
    seen.add(key);
    const conflict = projected.classes.find(item => item.ClassId !== existing?.ClassId
      && schoolSectionFor({ ...item, ClassName: item.Name }) === section && normalizeClassKey(item.Name) === normalizeClassKey(name));
    if (conflict) throw failure(`${name} already exists in this school section. Edit its existing record.`, 409, 'ACADEMIC_CLASS_AMBIGUOUS');
    const desiredStatus = Object.hasOwn(row, 'Active') ? (activeValue(row.Active, true) ? 'Active' : 'Archived')
      : clean(row.Status) || existing?.Status || 'Active';
    const classInput = { ...(existing || {}), Name: name, Status: desiredStatus,
      SortOrder: row.SortOrder ?? row.Progression ?? existing?.SortOrder,
      SchoolStage: row.SchoolStage || existing?.SchoolStage || (section === 'secondary' && /^(grade[7-9]|jss[1-3])$/.test(normalizeClassKey(name)) ? 'junior-secondary' : '') };
    const record = normalizeAcademicClass(classInput, context, existing);
    suppliedClassIds.add(record.ClassId);
    const classChanged = !existing || ['Name', 'Status', 'SortOrder', 'SchoolStage'].some(field => clean(record[field]) !== clean(existing[field]));
    if (classChanged) {
      if (existing && !freshCatalogue && !clean(row.RevisionToken)
        && (record.Name !== existing.Name || statusActive(record) !== statusActive(existing))) {
        throw failure('Refresh Classes & Arms before changing an existing class name or status. An older desktop can add definitions; use Academic Management to edit existing ones.', 409, 'ACADEMIC_WRITE_CONFLICT');
      }
      validateAcademicRecord(projected, 'class', record, { existing });
      addChange('class', record, existing, row);
      if (existing && statusActive(existing) && !statusActive(record)) deactivations.push({ type: 'class', record: existing });
    }
    if (!Object.hasOwn(row, 'Arms')) continue;
    const armNames = (Array.isArray(row.Arms) ? row.Arms : clean(row.Arms).split(','))
      .map(item => clean(typeof item === 'object' ? item.Name || item.ArmName : item)).filter(Boolean);
    const armKeys = armNames.map(classSetupArmKey);
    if (armKeys.some((key, index) => !key || armKeys.indexOf(key) !== index)) throw failure(`${name} has a repeated arm name.`, 409, 'ACADEMIC_ARM_AMBIGUOUS');
    const existingArms = state.arms.filter(item => item.ClassId === record.ClassId && statusActive(item));
    for (const armName of armNames) {
      const armMetadata = (Array.isArray(row.ArmRecords) ? row.ArmRecords : []).filter(item => classSetupArmKey(item.Name || item.ArmName) === classSetupArmKey(armName));
      if (armMetadata.length > 1) throw failure(`${name} / ${armName} has ambiguous arm metadata.`, 409, 'ACADEMIC_ARM_AMBIGUOUS');
      const expectedArm = armMetadata[0];
      const armMatches = expectedArm?.ArmId ? state.arms.filter(item => item.ArmId === expectedArm.ArmId)
        : state.arms.filter(item => item.ClassId === record.ClassId && classSetupArmKey(item.Name) === classSetupArmKey(armName));
      if (armMatches.length > 1) throw failure(`${name} / ${armName} matches duplicate saved arms. Resolve them in Academic Management first.`, 409, 'ACADEMIC_ARM_AMBIGUOUS');
      const previous = armMatches[0];
      if (expectedArm?.ArmId && (!previous || previous.ClassId !== record.ClassId || effectiveAcademicSection(previous, scope) !== section)) {
        throw failure('An arm no longer belongs to this class and section. Refresh before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
      }
      if (previous && !statusActive(previous)) throw failure(`${name} / ${armName} is archived. Reactivate its original record in Academic Management first.`, 409);
      if (previous && previous.Name === armName) continue;
      if (previous && !freshCatalogue && !clean(expectedArm?.RevisionToken)) throw failure('Refresh before renaming an existing arm.', 409, 'ACADEMIC_WRITE_CONFLICT');
      const templates = projected.armTemplates.filter(item => effectiveAcademicSection(item, scope) === section
        && classSetupArmKey(item.Name) === classSetupArmKey(armName));
      if (templates.length > 1) throw failure(`${armName} has duplicate reusable definitions. Resolve them in Academic Management first.`, 409, 'ACADEMIC_ARM_AMBIGUOUS');
      let template = templates[0];
      if (!previous && template && !statusActive(template)) throw failure(`${armName} has an archived reusable definition. Reactivate that original definition in Academic Management first.`, 409);
      if (!previous && !template) {
        template = normalizeAcademicArmTemplate({ Name: armName, Code: safeScopeId(armName, 'arm').toUpperCase(), Status: 'Active' }, context);
        availableAcademicArmId(projected.armTemplates, template, 'ArmTemplateId');
        addChange('armtemplate', template, null);
      }
      const arm = normalizeAcademicArm({ ...(previous || {}), ClassId: record.ClassId, Name: armName,
        ArmTemplateId: previous?.ArmTemplateId || template?.ArmTemplateId || '',
        IsClassroom: previous?.IsClassroom ?? true, Status: 'Active',
        Capacity: previous?.Capacity ?? template?.DefaultCapacity, SortOrder: previous?.SortOrder ?? template?.SortOrder }, context, previous);
      if (!previous) availableAcademicArmId(projected.arms, arm, 'ArmId');
      validateAcademicRecord(projected, 'arm', arm, { existing: previous });
      addChange('arm', arm, previous, expectedArm);
    }
    const omitted = existingArms.filter(item => !armKeys.includes(classSetupArmKey(item.Name))
      && !changes.some(change => change.type === 'arm' && change.existing?.ArmId === item.ArmId));
    if (omitted.length && !freshCatalogue) throw failure('This older desktop cannot safely remove saved arms. Use Academic Management to remove unused classrooms, or refresh with the updated Classes & Arms screen.', 409, 'ACADEMIC_WRITE_CONFLICT');
    for (const arm of omitted) removals.push({ type: 'arm', record: arm });
  }
  for (const id of uniqueIds(input.DeletedClassIds)) {
    if (!freshCatalogue) throw failure('Refresh the branch catalogue before deleting a class.', 409, 'ACADEMIC_WRITE_CONFLICT');
    const record = findById(state.classes, id);
    if (!record) continue;
    if (scope.section && effectiveAcademicSection(record, scope) !== scope.section) throw failure('The class belongs to another school section.', 403);
    if (suppliedClassIds.has(id) || changes.some(change => ['class', 'arm'].includes(change.type) && change.record.ClassId === id)) {
      throw failure('A class cannot be included in the saved setup and deleted in the same request. Remove it from the saved rows before requesting deletion.');
    }
    removals.push({ type: 'class', record });
    state.arms.filter(arm => arm.ClassId === id).forEach(arm => removals.push({ type: 'arm', record: arm }));
  }
  const uniqueRemovals = [...new Map(removals.map(item => [`${item.type}|${recordId(item.record)}`, item])).values()];
  return { changes, removals: uniqueRemovals, deactivations, projected };
}

export async function saveBranchAcademicClassSetup(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input);
  const catalogueRevision = await readBranchClassCatalogueRevision(env, scope.branchId);
  const state = await loadScopedAcademicState(env, scope, ['classes', 'arms', 'armTemplates', 'departments']);
  const plan = planBranchAcademicClassSetup(state, scope, input);
  if (plan.removals.length || plan.deactivations.length) {
    throw failure('Remove or deactivate classes and arms through Academic Management so their current assignments can be reviewed. This setup screen saves additions and display changes only. No records were changed.', 409, 'ACADEMIC_CLASS_REMOVAL_REVIEW_REQUIRED');
  }
  if (!plan.changes.length && !plan.removals.length) return { ok: true, changed: false, message: 'The branch classes and arms already match. No records were changed.' };
  const suppliedRevision = clean(input.CatalogueRevision ?? input.CatalogueRevisionToken);
  if ((Object.hasOwn(input, 'CatalogueRevision') || Object.hasOwn(input, 'CatalogueRevisionToken'))
    && suppliedRevision !== clean(catalogueRevision?.ClassCatalogueRevision)) {
    throw failure('The branch class catalogue changed after it was loaded. Refresh before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const timestamp = nowIso(), writes = [];
  for (const change of plan.changes) {
    stampAcademicRecord(change.record, user, change.existing);
    writes.push({ collectionPath: RECORD_TYPES[change.type].collection, documentId: recordId(change.record), data: withoutMetadata(change.record),
      ...writePrecondition(change.existing, change.existing?.__updateTime) });
  }
  const audit = auditWrite(user, 'SAVE BRANCH CLASS SETUP', 'class', { BranchId: scope.branchId, SchoolSection: scope.section, RecordId: scope.branchId },
    `${plan.changes.length} class/arm definitions saved. Existing pupils, placements, scores and historical records were preserved.`);
  audit.data.CatalogueChanges = plan.changes.map(({ type, record, existing }) => ({ Type: type, RecordId: recordId(record), Before: existing ? withoutMetadata(existing) : null, After: withoutMetadata(record) }));
  writes.push(audit, branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), timestamp));
  if (writes.length > 450) throw failure('Save fewer class and arm changes at a time. No records were changed.');
  await commitAcademicBatch(env, writes, 'The branch catalogue changed while saving. Refresh and try again; no partial changes were saved.');
  return { ok: true, changed: true, saved: plan.changes.length, removed: plan.removals.length,
    message: 'Branch classes and arms saved. Academic Management uses these same definitions; existing pupil records and scores were preserved.' };
}

export async function bulkCreateAcademicClasses(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueRevision = await readBranchClassCatalogueRevision(env, scope.branchId);
  const rows = parseAcademicClassBatch(input, scope);
  if (!rows.length) throw failure('Enter at least one class definition.');
  if (rows.length > 50) throw failure('Create at most 50 classes in one batch.');
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_RECORD_STATE_KEYS.class);
  const projected = { ...state, classes: [...state.classes] };
  const writes = [];
  let skipped = 0;
  const createdRecords = [];
  for (const row of rows) {
    const record = normalizeAcademicClass({ ...row, Status: 'Active' }, scope);
    const existing = findById(projected.classes, record.ClassId);
    if (existing) {
      if (sameSetupRecord(existing, record, ['Name', 'Code', 'SchoolStage', 'Capacity'])) {
        skipped += 1;
        continue;
      }
      throw failure(`${record.Name} already exists with different class settings. Edit that class instead.`, 409, 'ACADEMIC_BULK_CLASS_CONFLICT');
    }
    validateAcademicRecord(projected, 'class', record, {});
    stampAcademicRecord(record, user);
    projected.classes.push(record);
    createdRecords.push(record);
    writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.classes, documentId: record.ClassId, data: withoutMetadata(record), exists: false });
  }
  if (createdRecords.length) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), nowIso()));
  if (createdRecords.length) writes.push(auditWrite(user, 'BULK CREATE', 'class', {
    BranchId: scope.branchId, SchoolSection: scope.section, ClassId: `bulk-${Date.now()}`
  }, `${createdRecords.length} class(es) created; ${skipped} already matched.`));
  await commitAcademicBatch(env, writes, 'The class catalogue changed while this batch was being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'bulksetup'
  });
  response.message = createdRecords.length
    ? `${createdRecords.length} class${createdRecords.length === 1 ? '' : 'es'} created online${skipped ? `; ${skipped} already matched and were skipped` : ''}.`
    : 'Every submitted class already exists with the same settings.';
  response.bulkResult = { Requested: rows.length, Created: createdRecords.length, Skipped: skipped };
  return response;
}

export async function bulkCreateAcademicArmTemplates(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueRevision = await readBranchClassCatalogueRevision(env, scope.branchId);
  const rows = parseAcademicArmTemplateBatch(input);
  if (!rows.length) throw failure('Enter at least one reusable arm definition.');
  if (rows.length > 50) throw failure('Create at most 50 reusable arms in one batch.');
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_RECORD_STATE_KEYS.armtemplate);
  const projected = { ...state, armTemplates: [...state.armTemplates] };
  const writes = [];
  const createdRecords = [];
  let skipped = 0;
  for (const row of rows) {
    const record = normalizeAcademicArmTemplate({ ...row, Status: 'Active' }, scope);
    const existing = existingAcademicArmTemplate(projected.armTemplates, record);
    if (existing) {
      // Creation reuses a matching definition, including legacy document IDs.
      // Capacity changes belong in the explicit edit form, never a create retry.
      skipped += 1;
      continue;
    }
    availableAcademicArmId(projected.armTemplates, record, 'ArmTemplateId');
    stampAcademicRecord(record, user);
    projected.armTemplates.push(record);
    createdRecords.push(record);
    writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.armTemplates, documentId: record.ArmTemplateId, data: withoutMetadata(record), exists: false });
  }
  if (createdRecords.length) writes.push(auditWrite(user, 'BULK CREATE', 'armtemplate', {
    BranchId: scope.branchId, SchoolSection: scope.section, ArmTemplateId: `bulk-${Date.now()}`
  }, `${createdRecords.length} reusable arm(s) created; ${skipped} already matched.`));
  if (createdRecords.length) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), nowIso()));
  await commitAcademicBatch(env, writes, 'The reusable arm catalogue changed while this batch was being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'bulksetup'
  });
  response.message = createdRecords.length
    ? `${createdRecords.length} reusable arm${createdRecords.length === 1 ? '' : 's'} created online${skipped ? `; ${skipped} existing definitions kept with their saved settings` : ''}. Use Apply arms to classes to create classrooms.`
    : 'These reusable arms are ready to use in this branch. Their saved settings were kept. Use Apply arms to classes to create classrooms.';
  response.bulkResult = { Requested: rows.length, Created: createdRecords.length, Skipped: skipped };
  return response;
}

export async function bulkCreateAcademicSubjects(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const rows = parseAcademicSubjectBatch(input);
  if (!rows.length) throw failure('Enter at least one subject definition.');
  if (rows.length > 50) throw failure('Create at most 50 subjects in one batch.');
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_RECORD_STATE_KEYS.subject);
  const projected = { ...state, subjects: [...state.subjects] };
  const writes = [];
  const createdRecords = [];
  let skipped = 0;
  for (const row of rows) {
    const record = normalizeAcademicSubject({ ...row, Status: 'Active' }, scope);
    const existing = findById(projected.subjects, record.SubjectId);
    if (existing) {
      if (sameSetupRecord(existing, record, ['Name', 'Code', 'AssessmentCategory'])) {
        skipped += 1;
        continue;
      }
      throw failure(`${record.Name} already exists with different subject settings. Edit that subject instead.`, 409, 'ACADEMIC_BULK_SUBJECT_CONFLICT');
    }
    stampAcademicRecord(record, user);
    projected.subjects.push(record);
    createdRecords.push(record);
    writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.subjects, documentId: record.SubjectId, data: withoutMetadata(record), exists: false });
  }
  if (createdRecords.length) writes.push(auditWrite(user, 'BULK CREATE', 'subject', {
    BranchId: scope.branchId, SchoolSection: scope.section, SubjectId: `bulk-${Date.now()}`
  }, `${createdRecords.length} reusable subject(s) created; ${skipped} already matched.`));
  await commitAcademicBatch(env, writes, 'The subject catalogue changed while this batch was being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'bulksetup'
  });
  response.message = createdRecords.length
    ? `${createdRecords.length} reusable subject${createdRecords.length === 1 ? '' : 's'} created online${skipped ? `; ${skipped} already matched and were skipped` : ''}.`
    : 'Every submitted subject already exists with the same settings.';
  response.bulkResult = { Requested: rows.length, Created: createdRecords.length, Skipped: skipped };
  return response;
}

export async function configureAcademicSeniorChoiceSubjects(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  if (scope.section !== 'secondary') {
    throw failure('Senior Trade and Optional subjects can be configured only in the Secondary school section.');
  }
  const tradeSubjectIds = uniqueIds(input.TradeSubjectIds || input.TradeSubjectId);
  const optionalSubjectIds = uniqueIds(input.OptionalSubjectIds || input.OptionalSubjectId);
  const tradeSet = new Set(tradeSubjectIds);
  const overlap = optionalSubjectIds.filter((subjectId) => tradeSet.has(subjectId));
  if (overlap.length) throw failure('A subject cannot be both Trade and Optional. Choose only one category for each subject.');

  const state = await loadScopedAcademicState(env, scope, ACADEMIC_DEPARTMENT_STATE_KEYS);
  const requireTrade = input.RequireTradeSubject === undefined ? academicTradeRequired(state)
    : ![false, 'false', 'no', 'off', '0'].includes(typeof input.RequireTradeSubject === 'string' ? lower(input.RequireTradeSubject) : input.RequireTradeSubject);
  if (requireTrade && !tradeSubjectIds.length) throw failure('Choose at least one Trade subject, or turn off compulsory Trade selection.');
  const configuredIds = new Set([...tradeSubjectIds, ...optionalSubjectIds]);
  const coreSubjectIds = new Set(academicSeniorCoreSubjectIds(state.departments));
  if ([...configuredIds].some((subjectId) => coreSubjectIds.has(subjectId))) {
    throw failure('Subjects already assigned as department Core cannot be selected as Senior Trade or Optional subjects.');
  }
  configuredIds.forEach((subjectId) => {
    const subject = assertReference(findById(state.subjects, subjectId), 'Every selected Senior choice subject must be active.');
    if (lower(subject.SchoolSection) !== 'secondary') {
      throw failure('Every selected Senior choice subject must belong to the Secondary subject catalogue.');
    }
  });

  const writes = [];
  let updated = 0;
  if (requireTrade !== academicTradeRequired(state)) {
    writes.push({ collectionPath: 'settings', documentId: academicCurriculumSettingId(scope.branchId),
      data: { ...withoutMetadata(state.curriculumSettings), BranchId: scope.branchId, RequireTradeSubject: requireTrade, UpdatedAt: nowIso(), UpdatedBy: actorUsername(user) },
      ...(state.curriculumSettings?.__updateTime ? { updateTime: state.curriculumSettings?.__updateTime } : { exists: false }) });
    updated += 1;
  }
  state.subjects.filter((subject) => lower(subject.SchoolSection) === 'secondary').forEach((subject) => {
    const desiredRole = tradeSet.has(subject.SubjectId)
      ? 'Trade'
      : optionalSubjectIds.includes(subject.SubjectId) ? 'Optional' : '';
    if (clean(subject.SeniorChoiceRole) === desiredRole) return;
    const record = normalizeAcademicSubject({
      ...subject,
      SeniorChoiceRole: desiredRole
    }, scope, subject);
    stampAcademicRecord(record, user, subject);
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.subjects,
      documentId: record.SubjectId,
      data: withoutMetadata(record),
      updateTime: subject.__updateTime
    });
    updated += 1;
  });
  if (updated) writes.push(auditWrite(user, 'CONFIGURE', 'subject', {
    BranchId: scope.branchId,
    SchoolSection: scope.section,
    SubjectId: `senior-choices-${Date.now()}`
  }, `${tradeSubjectIds.length} school-wide Senior Trade subject(s) and ${optionalSubjectIds.length} Optional subject(s) configured. Trade selection ${requireTrade ? 'required' : 'optional'}.`));
  await commitAcademicBatch(env, writes, 'The subject catalogue changed while Senior choices were being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input,
    BranchId: scope.branchId,
    SchoolSection: scope.section,
    View: 'offerings'
  });
  response.message = updated
    ? 'Senior Trade and Optional subjects saved online and made available to every Senior classroom.'
    : 'Senior Trade and Optional subjects already match the saved configuration.';
  response.seniorChoiceResult = {
    TradeSubjects: tradeSubjectIds.length,
    OptionalSubjects: optionalSubjectIds.length,
    Updated: updated
  };
  return response;
}

export async function bulkApplyAcademicArmTemplates(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueRevision = await readBranchClassCatalogueRevision(env, scope.branchId);
  const classIds = uniqueIds(input.ClassIds || input.ClassId);
  const templateIds = uniqueIds(input.ArmTemplateIds || input.ArmTemplateId);
  const removalRequested = Array.isArray(input.RemoveClassrooms) && input.RemoveClassrooms.length > 0;
  if (removalRequested) requireCapability(user, 'canDelete');
  if (!classIds.length || (!templateIds.length && !removalRequested)) throw failure('Choose a class and an arm to create or remove.');
  if (classIds.length * templateIds.length > 200) throw failure('Apply at most 200 class-arm combinations in one batch.');
  const state = await loadScopedAcademicState(env, scope, [
    'classes', 'armTemplates', 'arms', 'departments', 'studentMemberships', 'sessions', 'terms'
  ]);
  const projected = { ...state, arms: [...state.arms] };
  const classes = classIds.map((id) => assertReference(findById(state.classes, id), 'One selected class is not active.'));
  const templates = templateIds.map((id) => assertReference(findById(state.armTemplates, id), 'One selected reusable arm is not active.'));
  if (classes.some((row) => lower(row.SchoolSection) !== scope.section)) {
    throw failure('Every selected class must belong to the selected school section.', 409, 'ACADEMIC_SECTION_MISMATCH');
  }
  const writes = [];
  const createdRecords = [];
  const upgradedRecords = [];
  const removedRecords = await checkClassroomRemovals({
    input: { ...input, ClassIds: classIds }, state, scope,
    query: (collection, options) => queryCollectionPages(env, collection, options),
    students: async () => (await loadPeople(env, user, scope, { staff: false })).students
  });
  for (const row of removedRecords) {
    const template = templates.find(item => item.ArmTemplateId === row.ArmTemplateId
      || (!row.ArmTemplateId && (lower(item.Code) === lower(row.Code) || lower(item.Name) === lower(row.Name))));
    if (template) throw failure('The same classroom cannot be selected for creation and removal. Reload and review your selections.');
    projected.arms = projected.arms.filter(item => item.ArmId !== row.ArmId);
    writes.push(...academicPermanentDeleteWrites(user, 'arm', row));
  }
  let skipped = 0;
  for (const schoolClass of classes) {
    for (const template of templates) {
      const record = normalizeAcademicArm({
        ClassId: schoolClass.ClassId, Name: template.Name, Code: template.Code,
        ArmTemplateId: template.ArmTemplateId, Capacity: template.DefaultCapacity,
        SortOrder: template.SortOrder, IsClassroom: true, Status: 'Active'
      }, scope);
      const matches = projected.arms.filter(row => row.ClassId === schoolClass.ClassId
        && (row.ArmTemplateId === template.ArmTemplateId || lower(row.Name) === lower(template.Name)));
      if (matches.length > 1) throw failure(`${schoolClass.Name} / ${template.Name} matches more than one existing classroom. Review the applied class arms before continuing.`, 409, 'ACADEMIC_ARM_AMBIGUOUS');
      const existing = matches[0];
      if (existing) {
        if (statusActive(existing) && lower(existing.Name) === lower(record.Name)) {
          if (!activeValue(existing.IsClassroom, false)) {
            const upgraded = normalizeAcademicArm({ ...existing, IsClassroom: true }, scope, existing);
            stampAcademicRecord(upgraded, user, existing);
            projected.arms = projected.arms.map((row) => recordId(row) === recordId(existing) ? upgraded : row);
            upgradedRecords.push(upgraded);
            writes.push({
              collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.arms,
              documentId: upgraded.ArmId,
              data: withoutMetadata(upgraded),
              updateTime: existing.__updateTime
            });
            continue;
          }
          skipped += 1;
          continue;
        }
        throw failure(`${schoolClass.Name} / ${template.Name} already exists with different arm settings. Edit that arm instead.`, 409, 'ACADEMIC_BULK_ARM_CONFLICT');
      }
      availableAcademicArmId(projected.arms, record, 'ArmId');
      validateAcademicRecord(projected, 'arm', record, {});
      stampAcademicRecord(record, user);
      projected.arms.push(record);
      createdRecords.push(record);
      writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.arms, documentId: record.ArmId, data: withoutMetadata(record), exists: false });
    }
  }
  const changedRecords = [...createdRecords, ...upgradedRecords, ...removedRecords];
  if (changedRecords.length) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), nowIso()));
  if (changedRecords.length) writes.push(auditWrite(user, 'BULK APPLY', 'arm', {
    BranchId: scope.branchId, SchoolSection: scope.section, ArmId: `bulk-${Date.now()}`
  }, `${createdRecords.length} classroom(s) created; ${upgradedRecords.length} existing arm(s) upgraded to classrooms; ${removedRecords.length} empty classroom(s) permanently deleted with history preserved; ${skipped} already matched.`));
  await commitAcademicBatch(env, writes, 'The class or arm catalogue changed while assignments were being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'bulksetup'
  });
  response.message = changedRecords.length
    ? `${createdRecords.length} classroom${createdRecords.length === 1 ? '' : 's'} created online${upgradedRecords.length ? `; ${upgradedRecords.length} existing arm${upgradedRecords.length === 1 ? '' : 's'} upgraded to ${upgradedRecords.length === 1 ? 'a classroom' : 'classrooms'}` : ''}${skipped ? `; ${skipped} already matched and were skipped` : ''}.`
    : 'Every selected class already has the selected reusable-arm classrooms.';
  response.bulkResult = {
    Removed: removedRecords.length,
    Requested: classIds.length * templateIds.length,
    Created: createdRecords.length,
    Upgraded: upgradedRecords.length,
    Skipped: skipped
  };
  if (removedRecords.length) response.message = `${removedRecords.length} empty classroom(s) permanently deleted; ${createdRecords.length} created; ${skipped} existing classrooms kept. Past transfers, attendance, diaries, answers and scores were preserved.`;
  return response;
}

export async function bulkApplyAcademicSubjects(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const classIds = uniqueIds(input.ClassIds || input.ClassId);
  const subjectIds = uniqueIds(input.SubjectIds || input.SubjectId);
  if (!clean(input.SessionId) || !clean(input.TermId)) throw failure('Choose the academic session and term.');
  const removals = Array.isArray(input.RemoveOfferings) ? input.RemoveOfferings : [];
  if (!classIds.length || (!subjectIds.length && !removals.length)) throw failure('Choose a class and a subject assignment to change.');
  if (classIds.length * subjectIds.length + removals.length > 200) throw failure('Apply at most 200 class-subject combinations in one batch.');
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_OFFERING_STATE_KEYS);
  const projected = { ...state, offerings: [...state.offerings] };
  const classes = classIds.map((id) => assertReference(findById(state.classes, id), 'One selected class is not active.'));
  const subjects = subjectIds.map((id) => assertReference(findById(state.subjects, id), 'One selected subject is not active.'));
  if (classes.some((row) => lower(row.SchoolSection) !== scope.section)) {
    throw failure('Every selected class must belong to the selected school section.', 409, 'ACADEMIC_SECTION_MISMATCH');
  }
  if (scope.section === 'secondary' && classes.some((row) => schoolStageValue(row.SchoolStage, row.SchoolSection, row.Name) !== 'junior-secondary')) {
    throw failure('Bulk subject application in the Secondary section is only for Junior Secondary classes. Configure Senior subjects through departments and Senior choices.', 409, 'ACADEMIC_JUNIOR_SUBJECT_APPLICATION_ONLY');
  }
  if (subjects.some((row) => lower(row.SchoolSection) !== scope.section)) {
    throw failure('Every selected subject must belong to the selected school section.', 409, 'ACADEMIC_SECTION_MISMATCH');
  }
  const writes = [];
  const createdRecords = [];
  const removed = [];
  for (const request of removals) {
    const row = findById(state.offerings, request.OfferingId);
    if (!row || !statusActive(row) || row.ArmId || !classIds.includes(row.ClassId)
      || row.SessionId !== input.SessionId || row.TermId !== input.TermId || subjectIds.includes(row.SubjectId)
      || !request.RevisionToken || request.RevisionToken !== row.__updateTime || removed.includes(row)) {
      throw failure('The subject assignment changed. Reload the class and review the subjects again.', 409);
    }
    removed.push(row);
    writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.offerings, documentId: row.OfferingId,
      data: { Status: 'Inactive', UpdatedAt: nowIso(), UpdatedBy: actorName(user) },
      updateMask: ['Status', 'UpdatedAt', 'UpdatedBy'], updateTime: row.__updateTime });
  }
  let skipped = 0;
  for (const schoolClass of classes) {
    for (const subject of subjects) {
      const record = normalizeAcademicOffering({
        SessionId: input.SessionId, TermId: input.TermId, ClassId: schoolClass.ClassId,
        ArmId: '', SubjectId: subject.SubjectId,
        SubjectRole: scope.section === 'secondary' ? 'Core' : (input.SubjectRole || input.RequirementType || 'Core'),
        Compulsory: scope.section === 'secondary' ? true : input.Compulsory,
        Status: 'Active'
      }, scope);
      validateAcademicRecord(projected, 'offering', record, {});
      const existing = findById(projected.offerings, record.OfferingId);
      if (existing && existing.Status !== 'Inactive') {
        if (sameSetupRecord(existing, record, ['SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId'])
          && academicOfferingSubjectRole(existing, record.SchoolStage) === record.SubjectRole) {
          skipped += 1;
          continue;
        }
        throw failure(`${schoolClass.Name} / ${subject.Name} already exists with different offering settings. Edit that offering instead.`, 409, 'ACADEMIC_BULK_SUBJECT_OFFERING_CONFLICT');
      }
      stampAcademicRecord(record, user, existing);
      projected.offerings.push(record);
      createdRecords.push(record);
      writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.offerings, documentId: record.OfferingId, data: withoutMetadata(record),
        ...(existing ? { updateTime: existing.__updateTime } : { exists: false }) });
    }
  }
  if (createdRecords.length || removed.length) writes.push(auditWrite(user, 'BULK APPLY', 'offering', {
    BranchId: scope.branchId, SchoolSection: scope.section,
    SessionId: clean(input.SessionId), TermId: clean(input.TermId), OfferingId: `bulk-${Date.now()}`
  }, `${createdRecords.length} class-subject offering(s) added; ${skipped} kept. Removed: ${removed.map(row =>
    findById(state.classes,row.ClassId).Name+' / '+(findById(state.subjects,row.SubjectId)?.Name||row.SubjectId)).join(', ') || 'none'}.`));
  const linked = await commitAcademicOfferingSetup(env,writes,projected.offerings.filter(row =>
    row.SessionId === input.SessionId && row.TermId === input.TermId && classIds.includes(row.ClassId)
    && subjectIds.includes(row.SubjectId) && !row.ArmId && statusActive(row)),state,user,{},removed,
    {confirmRemoval:input.ConfirmSubjectRemoval===true});
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'offerings'
  });
  response.message = createdRecords.length
    ? `${createdRecords.length} class-subject offering${createdRecords.length === 1 ? '' : 's'} created online${skipped ? `; ${skipped} already matched and were skipped` : ''}.`
    : 'Every selected class already has the selected reusable subjects.';
  response.bulkResult = { Requested: classIds.length * subjectIds.length, Created: createdRecords.length, Skipped: skipped, MembershipsUpdated: linked.membershipsUpdated || 0 };
  response.bulkResult.Removed = removed.length;
  if (removed.length) response.message = `${removed.length} class-subject assignment(s) removed; ${createdRecords.length} added. Saved marks were preserved.`;
  if (linked.membershipsUpdated) response.message += ` Compulsory subject lists updated for ${linked.membershipsUpdated} existing pupils; scores were preserved.`;
  return response;
}

export async function bulkAssignAcademicClassroomDepartments(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageStructure');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueRevision = await readBranchClassCatalogueRevision(env, scope.branchId);
  if (scope.section !== 'secondary') throw failure('Senior classroom departments are available only in Secondary school.');
  const assignments = Array.isArray(input.Assignments) ? input.Assignments : [];
  if (!assignments.length || assignments.length > 100) throw failure('Choose between 1 and 100 Senior classroom departments to update.');
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_RECORD_STATE_KEYS.arm);
  const seen = new Set();
  const writes = [];
  for (const assignment of assignments) {
    const armId = clean(assignment?.ClassroomId);
    const departmentId = clean(assignment?.DepartmentId);
    if (!armId) throw failure('Choose a Senior classroom for every changed department.');
    if (seen.has(armId)) throw failure('Each classroom may appear only once in this batch.');
    seen.add(armId);
    const existing = assertReference(findById(state.arms, armId), 'One selected classroom is not active.');
    const schoolClass = assertReference(findById(state.classes, existing.ClassId), 'One selected classroom belongs to an inactive class.');
    if (!activeValue(existing.IsClassroom, false) || schoolStageValue(schoolClass.SchoolStage, schoolClass.SchoolSection, schoolClass.Name) !== 'senior-secondary') {
      throw failure(`${schoolClass.Name} / ${existing.Name} is not a Senior Secondary classroom.`);
    }
    if (existing.DepartmentId === departmentId) continue;
    const record = normalizeAcademicArm({ ...existing, DepartmentId: departmentId }, scope, existing);
    validateAcademicRecord(state, 'arm', record, { existing });
    stampAcademicRecord(record, user, existing);
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.arms,
      documentId: record.ArmId,
      data: withoutMetadata(record),
      ...writePrecondition(existing, assignment.RevisionToken)
    });
    writes.push(auditWrite(user, 'UPDATE', 'arm', record, `Classroom department: ${schoolClass.Name} / ${record.Name} -> ${findById(state.departments, departmentId)?.Name || 'Mixed departments'}. Existing student subject selections and scores were not changed.`));
  }
  const changed = writes.length / 2;
  if (changed) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), nowIso()));
  await commitAcademicBatch(env, writes, 'A classroom changed while its department was being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'classrooms'
  });
  response.message = changed
    ? `${changed} Senior classroom department${changed === 1 ? '' : 's'} saved. Existing subject selections and scores are unchanged; review student subjects before saving new selections.`
    : 'The selected classroom departments already match the saved settings.';
  response.bulkResult = { Requested: assignments.length, Updated: changed };
  return response;
}

export function academicMembershipCanReceiveInitialArm(membership = {}, context = {}) {
  return Boolean(clean(membership.MembershipId || membership.RecordId || membership.StudentRef))
    && statusActive(membership)
    && clean(membership.SessionId) === clean(context.sessionId || context.SessionId)
    && clean(membership.TermId) === clean(context.termId || context.TermId)
    && clean(membership.ClassId) === clean(context.classId || context.ClassId)
    && !clean(membership.ArmId);
}

export function normalizeAcademicClassTeacherAssignments(input = {}) {
  const supplied = Array.isArray(input.Assignments) ? input.Assignments : [];
  if (!supplied.length) throw failure('Choose at least one classroom and class teacher.');
  if (supplied.length > 100) throw failure('Assign class teachers to at most 100 classrooms in one batch.');
  const seen = new Set();
  return supplied.map((row, index) => {
    const rowNumber = index + 1;
    const classroomId = clean(row.ClassroomId || row.ArmId);
    const formTeacherUsername = lower(row.FormTeacherUsername || row.ClassTeacherUsername);
    const assistantTeacherUsername = lower(row.AssistantTeacherUsername);
    if (!classroomId) throw failure(`Row ${rowNumber}: choose a classroom.`);
    if (!formTeacherUsername) throw failure(`Row ${rowNumber}: choose a class teacher.`);
    if (assistantTeacherUsername && assistantTeacherUsername === formTeacherUsername) {
      throw failure(`Row ${rowNumber}: the class teacher and assistant must be different staff members.`);
    }
    const classroomKey = lower(classroomId);
    if (seen.has(classroomKey)) throw failure(`Row ${rowNumber}: each classroom can appear only once.`);
    seen.add(classroomKey);
    return {
      ClassroomId: classroomId,
      FormTeacherUsername: formTeacherUsername,
      AssistantTeacherUsername: assistantTeacherUsername,
      FormTeacherAllocationId: clean(row.FormTeacherAllocationId),
      FormTeacherRevisionToken: clean(row.FormTeacherRevisionToken),
      AssistantTeacherAllocationId: clean(row.AssistantTeacherAllocationId),
      AssistantTeacherRevisionToken: clean(row.AssistantTeacherRevisionToken)
    };
  });
}

function assertAcademicClassTeacherSnapshot(current = [], allocationId = '', revisionToken = '', rowNumber = 0, role = '') {
  const expectedId = clean(allocationId);
  const expectedRevision = clean(revisionToken);
  const matches = current.length === 1
    && recordId(current[0]) === expectedId
    && clean(current[0].__updateTime) === expectedRevision;
  if ((!current.length && !expectedId && !expectedRevision) || matches) return;
  throw failure(
    `Row ${rowNumber}: this classroom's ${role.toLowerCase()} changed after the page loaded. Refresh before saving.`,
    409,
    'ACADEMIC_WRITE_CONFLICT'
  );
}

export function academicFormTeacherForClassroom(allocations = [], classroom = {}, sessionId = '', termId = '') {
  const matches = allocations.filter((row) => statusActive(row)
    && row.SessionId === sessionId && row.TermId === termId
    && row.ClassId === classroom.ClassId && row.ArmId === classroom.ArmId
    && row.AllocationRole === 'Form Teacher');
  if (matches.length !== 1) {
    throw failure(`${classroom.Name || 'This classroom'} must have one assigned class teacher before adding timetable-only subjects.`,
      409, 'ACADEMIC_FORM_TEACHER_REQUIRED');
  }
  return matches[0];
}

export async function bulkAssignAcademicClassTeachers(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageAllocations');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const assignments = normalizeAcademicClassTeacherAssignments(input);
  const sessionId = clean(input.SessionId);
  const termId = clean(input.TermId);
  if (!sessionId || !termId) throw failure('Choose the academic session and term.');
  const [state, people] = await Promise.all([
    loadScopedAcademicState(env, scope, ACADEMIC_CLASS_TEACHER_STATE_KEYS),
    loadPeople(env, user, scope, { students: false })
  ]);
  const writes = [];
  const changedClassrooms = new Set();
  let savedRoles = 0;
  let clearedAssistants = 0;
  let unchangedClassrooms = 0;

  assignments.forEach((assignment, index) => {
    const rowNumber = index + 1;
    const classroom = assertReference(findById(state.arms, assignment.ClassroomId), `Row ${rowNumber}: choose an active classroom.`);
    if (!activeValue(classroom.IsClassroom, false)) {
      throw failure(`Row ${rowNumber}: ${classroom.Name} is an arm definition, not an opened classroom.`, 409, 'ACADEMIC_CLASSROOM_REQUIRED');
    }
    const schoolClass = assertReference(findById(state.classes, classroom.ClassId), `Row ${rowNumber}: the classroom class is not active.`);
    if (lower(classroom.SchoolSection) !== scope.section || lower(schoolClass.SchoolSection) !== scope.section) {
      throw failure(`Row ${rowNumber}: the classroom belongs to another school section.`, 409, 'ACADEMIC_SECTION_MISMATCH');
    }
    let rowChanged = false;
    const roles = [
      {
        role: 'Form Teacher', username: assignment.FormTeacherUsername,
        allocationId: assignment.FormTeacherAllocationId,
        revisionToken: assignment.FormTeacherRevisionToken
      },
      {
        role: 'Assistant Teacher', username: assignment.AssistantTeacherUsername,
        allocationId: assignment.AssistantTeacherAllocationId,
        revisionToken: assignment.AssistantTeacherRevisionToken
      }
    ];

    roles.forEach(({ role, username, allocationId, revisionToken }) => {
      const current = state.teacherAllocations.filter((row) => statusActive(row)
        && row.SessionId === sessionId && row.TermId === termId
        && row.ArmId === classroom.ArmId && row.AllocationRole === role);
      assertAcademicClassTeacherSnapshot(current, allocationId, revisionToken, rowNumber, role);
      if (!username) {
        current.forEach((existing) => writes.push({
          collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
          documentId: recordId(existing), operation: 'delete', updateTime: clean(existing.__updateTime)
        }));
        if (current.length) {
          clearedAssistants += 1;
          rowChanged = true;
        }
        return;
      }
      if (current.length === 1 && lower(current[0].TeacherUsername) === username) return;
      const candidate = normalizeAcademicTeacherAllocation({
        SessionId: sessionId, TermId: termId, TeacherUsername: username,
        ClassId: schoolClass.ClassId, ArmId: classroom.ArmId,
        AllocationRole: role, Status: 'Active'
      }, scope);
      const exactExisting = findById(state.teacherAllocations, candidate.AllocationId);
      validateAcademicRecord(state, 'teacherallocation', candidate, { ...people, existing: exactExisting });
      current.forEach((existing) => writes.push({
        collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
        documentId: recordId(existing), operation: 'delete', updateTime: clean(existing.__updateTime)
      }));
      const record = exactExisting
        ? normalizeAcademicTeacherAllocation({ ...candidate, Status: 'Active' }, scope, exactExisting)
        : candidate;
      delete record.ArchivedAt;
      delete record.ArchivedBy;
      stampAcademicRecord(record, user, exactExisting);
      writes.push({
        collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
        documentId: record.AllocationId,
        data: withoutMetadata(record),
        ...(exactExisting ? { updateTime: clean(exactExisting.__updateTime) } : { exists: false })
      });
      savedRoles += 1;
      rowChanged = true;
    });
    if (rowChanged) changedClassrooms.add(classroom.ArmId);
    else unchangedClassrooms += 1;
  });

  if (writes.length > 498) {
    throw failure('This batch is too large to save atomically. Save fewer classroom rows at once.', 400, 'ACADEMIC_CLASS_TEACHER_BATCH_TOO_LARGE');
  }
  if (writes.length) {
    writes.push(auditWrite(user, 'BULK ASSIGN', 'classroom staff', {
      BranchId: scope.branchId, SchoolSection: scope.section,
      SessionId: sessionId, TermId: termId, AllocationId: `class-staff-${Date.now()}`
    }, `${changedClassrooms.size} classroom(s) updated; ${savedRoles} role(s) assigned; ${clearedAssistants} assistant assignment(s) cleared.`));
  }
  await commitAcademicBatch(env, writes, 'A classroom or teacher assignment changed while the batch was being saved. Refresh and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'classStaff'
  });
  response.message = changedClassrooms.size
    ? `${changedClassrooms.size} classroom staff assignment${changedClassrooms.size === 1 ? '' : 's'} saved online.`
    : 'Every selected classroom assignment is already up to date.';
  response.bulkResult = {
    Requested: assignments.length,
    Updated: changedClassrooms.size,
    RolesSaved: savedRoles,
    AssistantsCleared: clearedAssistants,
    Unchanged: unchangedClassrooms
  };
  return response;
}

// The named teacher editor submits the assignments it displayed along with the new selection.
function planSubjectTeacherSelection(state, teacherUsername, subjectId, sessionId, termId, classroomIds, snapshots) {
  const saved = state.teacherAllocations.filter((row) => statusActive(row)
    && lower(row.AllocationRole) === 'subject teacher' && lower(row.TeacherUsername) === teacherUsername
    && row.SubjectId === subjectId && row.SessionId === sessionId && row.TermId === termId);
  if (!saved.length && !classroomIds.length) return { covered: new Set(), removals: [] };
  const revisions = new Map(snapshots.map((row) => [clean(row?.AllocationId), row?.RevisionToken]));
  if (saved.length !== snapshots.length || saved.some((row) => !revisions.has(recordId(row)))) {
    throw failure('The saved teacher assignments changed. Reload them before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const selected = new Set(classroomIds);
  const activeClasses = new Set((state.classes || []).filter(statusActive).map((row) => row.ClassId));
  const available = (state.arms || []).filter((row) => statusActive(row)
    && activeClasses.has(row.ClassId) && activeValue(row.IsClassroom, false));
  const covered = new Set();
  const removals = [];
  for (const row of saved) {
    writePrecondition(row, revisions.get(recordId(row)));
    // An older allocation can cover every arm of a class with one record.
    const arms = row.ArmId ? available.filter((arm) => arm.ArmId === row.ArmId)
      : available.filter((arm) => arm.ClassId === row.ClassId);
    // A partial edit keeps assignments in rooms the editor could not display.
    if (selected.size && arms.every((arm) => selected.has(arm.ArmId))) {
      for (const arm of arms) covered.add(arm.ArmId);
    } else {
      removals.push(row);
    }
  }
  return { covered, removals };
}

export async function bulkAssignAcademicSubjectTeacher(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageAllocations');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const classroomIds = uniqueIds(input.ClassroomIds || input.ArmIds || input.ArmId);
  const sessionId = clean(input.SessionId);
  const termId = clean(input.TermId);
  const assignToFormTeachers = input.AssignToFormTeachers === true || lower(input.AssignToFormTeachers) === 'true';
  const teacherUsername = lower(input.TeacherUsername || input.Username);
  const subjectIds = assignToFormTeachers ? uniqueIds(input.SubjectIds || input.SubjectId) : uniqueIds(input.SubjectId);
  if (!sessionId || !termId || (!assignToFormTeachers && !teacherUsername) || !subjectIds.length) {
    throw failure(assignToFormTeachers
      ? 'Choose the session, term and at least one timetable-only subject.'
      : 'Choose the session, term, teacher and subject.');
  }
  const reconcile = !assignToFormTeachers && Object.hasOwn(input, 'SavedSubjectAssignments');
  if (reconcile && (!Array.isArray(input.SavedSubjectAssignments) || !Array.isArray(input.ClassroomIds)
    || input.ClassroomIds.some((id) => typeof id !== 'string' || !clean(id)))) {
    throw failure('Reload the saved classrooms and submit the checkbox selection again.');
  }
  if (!reconcile && !classroomIds.length) {
    throw failure('Choose at least one classroom.');
  }
  if (!assignToFormTeachers && subjectIds.length !== 1) {
    throw failure('Choose one subject for a named subject teacher.');
  }
  if (classroomIds.length > 200) {
    throw failure('Assign at most 200 classrooms in one batch.');
  }
  if (classroomIds.length * subjectIds.length > 200) {
    throw failure('Assign at most 200 classroom-subject combinations in one batch.');
  }
  const formTeacherSnapshots = new Map();
  if (assignToFormTeachers) {
    const supplied = Array.isArray(input.FormTeacherSnapshots) ? input.FormTeacherSnapshots : [];
    if (supplied.length) {
      if (supplied.length !== classroomIds.length) throw failure('Provide a class-teacher snapshot for every selected classroom.');
      supplied.forEach((snapshot) => {
        const classroomId = clean(snapshot?.ClassroomId);
        if (!classroomIds.includes(classroomId) || formTeacherSnapshots.has(classroomId)) {
          throw failure('Class-teacher snapshots must match the selected classrooms exactly.');
        }
        formTeacherSnapshots.set(classroomId, snapshot);
      });
    } else if (classroomIds.length === 1) {
      formTeacherSnapshots.set(classroomIds[0], {
        FormTeacherAllocationId: input.FormTeacherAllocationId,
        FormTeacherRevisionToken: input.FormTeacherRevisionToken
      });
    } else {
      throw failure('Refresh and select the classrooms again before assigning their class teachers.');
    }
  }
  const [state, people] = await Promise.all([
    loadScopedAcademicState(env, scope, classroomIds.length ? ACADEMIC_SUBJECT_TEACHER_STATE_KEYS : ['subjects', 'teacherAllocations'],
      { WorkspaceRead: true, SessionId: sessionId, TermId: termId }),
    classroomIds.length ? loadPeople(env, user, scope, { students: false }) : { staff: [], students: [] }
  ]);
  const projected = { ...state, teacherAllocations: [...state.teacherAllocations] };
  const classrooms = classroomIds.map((id) => assertReference(findById(state.arms, id), 'One selected classroom is not active.'));
  const subjects = subjectIds.map((id) => assertReference(findById(state.subjects, id), 'One selected subject is not active.'));
  subjects.forEach((subject) => {
    if (lower(subject.SchoolSection) !== scope.section) {
      throw failure('Every subject must belong to the selected school section.', 409, 'ACADEMIC_SECTION_MISMATCH');
    }
    if (assignToFormTeachers && subject.AssessmentCategory !== 'TimetableOnly') {
      throw failure('Only timetable-only subjects can be assigned through the class-teacher option.', 409, 'ACADEMIC_TIMETABLE_ONLY_REQUIRED');
    }
  });
  const { covered, removals } = reconcile
    ? planSubjectTeacherSelection(state, teacherUsername, subjectIds[0], sessionId, termId, classroomIds, input.SavedSubjectAssignments)
    : { covered: new Set(), removals: [] };
  const timestamp = nowIso();
  const actor = actorName(user);
  const writes = removals.map((row) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
    documentId: recordId(row), updateTime: row.__updateTime,
    data: { ...withoutMetadata(row), Status: 'Archived', ArchivedAt: timestamp, ArchivedBy: actor,
      UpdatedAt: timestamp, UpdatedBy: actor }
  }));
  if (removals.length) {
    const removed = new Set(removals);
    projected.teacherAllocations = projected.teacherAllocations.filter((row) => !removed.has(row));
  }
  let created = 0;
  let restored = 0;
  let skipped = 0;
  const assignedClassTeacherUsernames = new Set();
  for (const [index, classroom] of classrooms.entries()) {
    if (!activeValue(classroom.IsClassroom, false)) {
      throw failure(`${classroom.Name} is an arm definition, not an opened classroom.`, 409, 'ACADEMIC_CLASSROOM_REQUIRED');
    }
    const schoolClass = assertReference(findById(state.classes, classroom.ClassId), 'The class for one selected classroom is not active.');
    if (lower(schoolClass.SchoolSection) !== scope.section || lower(classroom.SchoolSection) !== scope.section) {
      throw failure('Every selected classroom must belong to the selected school section.', 409, 'ACADEMIC_SECTION_MISMATCH');
    }
    if (covered.has(classroom.ArmId)) {
      skipped += 1;
      continue;
    }
    const formTeacher = assignToFormTeachers
      ? academicFormTeacherForClassroom(state.teacherAllocations, classroom, sessionId, termId) : null;
    if (assignToFormTeachers) {
      const snapshot = formTeacherSnapshots.get(classroom.ArmId);
      assertAcademicClassTeacherSnapshot([formTeacher], snapshot?.FormTeacherAllocationId,
        snapshot?.FormTeacherRevisionToken, index + 1, 'Form Teacher');
    }
    const classroomTeacherUsername = assignToFormTeachers ? lower(formTeacher.TeacherUsername) : teacherUsername;
    if (assignToFormTeachers) assignedClassTeacherUsernames.add(classroomTeacherUsername);
    for (const subject of subjects) {
      const candidate = normalizeAcademicTeacherAllocation({
        SessionId: sessionId, TermId: termId, TeacherUsername: classroomTeacherUsername,
        ClassId: schoolClass.ClassId, ArmId: classroom.ArmId, SubjectId: subject.SubjectId,
        AllocationRole: 'Subject Teacher', Status: 'Active'
      }, scope);
      const existing = findById(projected.teacherAllocations, candidate.AllocationId);
      if (existing && statusActive(existing)) {
        skipped += 1;
        continue;
      }
      const record = existing
        ? normalizeAcademicTeacherAllocation({ ...candidate, Status: 'Active' }, scope, existing)
        : candidate;
      if (existing) {
        delete record.ArchivedAt;
        delete record.ArchivedBy;
      }
      validateAcademicRecord(projected, 'teacherallocation', record, { ...people, existing });
      stampAcademicRecord(record, user, existing);
      if (existing) {
        projected.teacherAllocations = projected.teacherAllocations.map((row) => recordId(row) === record.AllocationId ? record : row);
        writes.push({
          collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
          documentId: record.AllocationId, data: withoutMetadata(record), updateTime: clean(existing.__updateTime)
        });
        restored += 1;
      } else {
        projected.teacherAllocations.push(record);
        writes.push({
          collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
          documentId: record.AllocationId, data: withoutMetadata(record), exists: false
        });
        created += 1;
      }
    }
  }
  if (writes.length) {
    writes.push(auditWrite(user, 'BULK ASSIGN', 'teacherallocation', {
      BranchId: scope.branchId, SchoolSection: scope.section, SessionId: sessionId, TermId: termId,
      TeacherUsername: assignToFormTeachers && assignedClassTeacherUsernames.size === 1
        ? [...assignedClassTeacherUsernames][0] : (assignToFormTeachers ? '' : teacherUsername),
      SubjectId: subjects.length === 1 ? subjects[0].SubjectId : '', AllocationId: `bulk-${Date.now()}`
    }, `${created} subject-teacher allocation(s) created; ${restored} restored; ${skipped} already active${removals.length ? `; archived: ${removals.map(recordId).join(', ')}` : ''}${assignToFormTeachers ? ` across ${classrooms.length} classroom(s) and ${assignedClassTeacherUsernames.size} class teacher(s): ${subjects.map((subject) => subject.Name).join(', ')}` : ''}.`));
  }
  await commitAcademicBatch(env, writes, 'A selected class, arm or teacher allocation changed while the batch was being saved. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'teachers'
  });
  response.message = created || restored
    ? `${created + restored} subject-teacher assignment${created + restored === 1 ? '' : 's'} saved online${skipped ? `; ${skipped} already existed` : ''}.${assignToFormTeachers ? ' Each uses the selected classroom’s current form teacher.' : ' Repeat for another subject if needed.'}`
    : 'Every selected subject-teacher assignment already exists.';
  response.bulkResult = { Requested: classroomIds.length * subjectIds.length, Created: created, Restored: restored, Skipped: skipped };
  if (reconcile) {
    response.bulkResult.Archived = removals.length;
    response.message = classroomIds.length
      ? `Subject assignment saved for ${classroomIds.length} classroom${classroomIds.length === 1 ? '' : 's'} in this period.`
      : (removals.length ? 'Subject removed from this teacher for the selected session and term.' : 'This teacher has no classrooms assigned for this subject and period.');
  }
  return response;
}

export async function updateAcademicSubjectTeacherAllocation(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageAllocations');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const recordIdToReplace = clean(input.RecordId || input.AllocationId);
  const revisionToken = clean(input.RevisionToken);
  if (!recordIdToReplace || !revisionToken) throw failure('Reload the saved allocation before editing it.');
  const [state, people] = await Promise.all([
    loadScopedAcademicState(env, scope, ACADEMIC_SUBJECT_TEACHER_STATE_KEYS),
    loadPeople(env, user, scope, { students: false })
  ]);
  const existing = findById(state.teacherAllocations, recordIdToReplace);
  if (!existing) throw failure('The subject-teacher allocation was not found in the selected branch.', 404);
  if (existing.AllocationRole !== 'Subject Teacher') throw failure('Form and Assistant Teachers must be changed inside their classroom.');
  if (lower(existing.SchoolSection) !== scope.section) throw failure('This allocation belongs to another school section.', 403);
  const precondition = writePrecondition(existing, revisionToken);
  const classroom = assertReference(findById(state.arms, input.ClassroomId || input.ArmId), 'Choose an active classroom.');
  if (!activeValue(classroom.IsClassroom, false)) {
    throw failure(`${classroom.Name} is an arm definition, not an opened classroom.`, 409, 'ACADEMIC_CLASSROOM_REQUIRED');
  }
  const schoolClass = assertReference(findById(state.classes, classroom.ClassId), 'The selected classroom class is not active.');
  if (lower(classroom.SchoolSection) !== scope.section || lower(schoolClass.SchoolSection) !== scope.section) {
    throw failure('The selected classroom belongs to another school section.', 409, 'ACADEMIC_SECTION_MISMATCH');
  }
  const record = normalizeAcademicTeacherAllocation({
    ...input, RecordId: '', AllocationId: '', ClassId: schoolClass.ClassId, ArmId: classroom.ArmId,
    AllocationRole: 'Subject Teacher', Status: clean(input.Status) || 'Active'
  }, scope);
  const duplicate = state.teacherAllocations.find((row) => recordId(row) !== recordId(existing) && statusActive(row)
    && row.SessionId === record.SessionId && row.TermId === record.TermId
    && row.TeacherUsername === record.TeacherUsername && row.ClassId === record.ClassId
    && row.ArmId === record.ArmId && row.SubjectId === record.SubjectId
    && row.AllocationRole === 'Subject Teacher');
  if (duplicate) throw failure('This subject-teacher allocation already exists.', 409, 'ACADEMIC_TEACHER_ALLOCATION_DUPLICATE');
  validateAcademicRecord(state, 'teacherallocation', record, { ...people, existing });
  stampAcademicRecord(record, user, existing);
  const changedIdentity = recordId(record) !== recordId(existing);
  const writes = changedIdentity
    ? [
      { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations, documentId: recordId(existing), operation: 'delete', ...precondition },
      { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations, documentId: recordId(record), data: withoutMetadata(record), exists: false }
    ]
    : [{
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
      documentId: recordId(existing), data: withoutMetadata(record), ...precondition
    }];
  writes.push(auditWrite(user, 'UPDATE', 'teacherallocation', record, `${record.TeacherUsername} · ${record.SubjectId}`));
  await commitAcademicBatch(env, writes, 'This subject-teacher allocation changed while it was being updated. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'teachers'
  });
  response.message = 'Subject-teacher allocation updated online.';
  return response;
}

export async function bulkAllocateAcademicStudents(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user, 'canAllocateClassStudents');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const studentRefs = uniqueStudentReferences(input.StudentRefs || input.StudentRef);
  if (!studentRefs.length) throw failure('Choose at least one student for bulk allocation.');
  if (studentRefs.length > 100) throw failure('Allocate at most 100 students in one batch.');
  if (['SessionId', 'TermId', 'ClassId', 'ArmId'].some(key => !clean(input[key]))) {
    throw failure('Choose the academic session, term, class and classroom before allocating students.');
  }
  const keys = ACADEMIC_STUDENT_STATE_KEYS.filter(key => key !== 'studentMovements');
  const authorityKeys = permissions.canManageAllocations ? keys : ['sessions', 'terms', 'classes', 'arms', 'teacherAllocations'];
  const readScope = { WorkspaceRead: true, SessionId: clean(input.SessionId), TermId: clean(input.TermId) };
  let state = await loadScopedAcademicState(env, scope, authorityKeys, {
    ...readScope, ...(!permissions.canManageAllocations ? { ClassroomRegisterTeacher: actorUsername(user) } : {})
  });
  let allocationGuard = null;
  if (!permissions.canManageAllocations) {
    const target = { BranchId: scope.branchId, SchoolSection: scope.section,
      SessionId: clean(input.SessionId), TermId: clean(input.TermId), ClassId: clean(input.ClassId), ArmId: clean(input.ArmId) };
    const classrooms = academicStudentAllocationClassrooms(state, user, target);
    if (!classrooms.some(row => row.ClassId === target.ClassId && row.ArmId === target.ArmId)) {
      throw failure('You may allocate students only to your assigned classroom in the selected session and term.', 403, 'ACADEMIC_CLASS_ALLOCATION_FORBIDDEN');
    }
    allocationGuard = state.teacherAllocations.find(row => statusActive(row)
      && lower(row.TeacherUsername) === actorUsername(user)
      && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole))
      && row.SessionId === target.SessionId && row.TermId === target.TermId
      && row.ClassId === target.ClassId && row.ArmId === target.ArmId);
    // A caller cannot use the placement endpoint to edit subjects, identity or history.
    input = { ...target, Reason: clean(input.Reason), StudentRefs: studentRefs };
  }
  // Check classroom authority before reading pupil profiles or memberships.
  const remainingKeys = keys.filter(key => !authorityKeys.includes(key));
  const [remainingState, people] = await Promise.all([
    remainingKeys.length ? loadScopedAcademicState(env, scope, remainingKeys, readScope) : Promise.resolve({}),
    loadPeople(env, user, scope, { staff: false })
  ]);
  state = { ...state, ...Object.fromEntries(remainingKeys.map(key => [key, remainingState[key]])) };
  const projected = { ...state, studentMemberships: [...state.studentMemberships] };
  const writes = [];
  const skipped = [];
  let created = 0;
  let completed = 0;
  for (const studentRef of studentRefs) {
    const existing = findAcademicStudentMembership(projected.studentMemberships, {
      BranchId: scope.branchId, SchoolSection: scope.section, SessionId: input.SessionId, TermId: input.TermId, StudentRef: studentRef
    });
    const record = normalizeAcademicStudentMembership({
      ...input, StudentRef: studentRef, Status: 'Active',
      ...(existing ? {} : { SubjectIds: [], CoreSubjectIds: [], TradeSubjectIds: [], OptionalSubjectIds: [] })
    }, scope, existing);
    validateAcademicRecord(projected, 'studentmembership', record, {
      ...people, existing, allowIncompleteCurriculum: true
    });
    if (existing) {
      if (!membershipMateriallyChanged(existing, record)) {
        skipped.push(studentRef);
        continue;
      }
      if (!academicMembershipCanReceiveInitialArm(existing, {
        sessionId: input.SessionId, termId: input.TermId, classId: input.ClassId
      })) {
        throw failure(`${studentRef} already has a different membership in this term. Use the transfer workflow instead.`, 409, 'ACADEMIC_BULK_MEMBERSHIP_CONFLICT');
      }
      if (!permissions.fullAcademicAccess) assertNoPendingSubjectChange(existing);
      if (academicSubjectSelectionChanged(existing, record) || (permissions.fullAcademicAccess && existing.ArmId !== record.ArmId)) {
        const evidence = await loadAcademicSubjectChangeEvidence(env, scope, existing);
        const impact = academicSubjectChangeImpact(existing, record, evidence, scope);
        if (impact.RequiresApproval) {
          if (!permissions.fullAcademicAccess) throw failure('Use Student subjects to request approval before changing assessed subjects.', 409, 'ACADEMIC_SUBJECT_CHANGE_APPROVAL_REQUIRED');
          writes.push(...academicSubjectChangeResultGuards(impact, evidence));
        }
      }
      const movement = academicMovementForState(projected, { ...input, StudentRef: studentRef, MovementType: 'Allocation',
        Reason: clean(input.Reason) || 'Complete initial classroom arm allocation' }, scope, existing, record);
      if (permissions.fullAcademicAccess) {
        const superseded = supersededAcademicRequests([existing], record, movement, scope, user, movement.Reason, 'ICT arm allocation');
        writes.push(...superseded.writes);
        applySupersededAcademicRequest(record, superseded.resolutions);
      }
      stampAcademicRecord(record, user, existing);
      projected.studentMemberships = projected.studentMemberships.map((row) => recordId(row) === recordId(existing) ? record : row);
      writes.push({
        collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
        documentId: recordId(existing), data: withoutMetadata(record),
        ...writePrecondition(existing, clean(existing.__updateTime))
      });
      writes.push(movementWrite(user, movement));
      completed += 1;
    } else {
      stampAcademicRecord(record, user);
      projected.studentMemberships.push(record);
      writes.push({
        collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
        documentId: record.MembershipId, data: withoutMetadata(record), exists: false
      });
      writes.push(movementWrite(user, academicMovementForState(projected, { ...input, StudentRef: studentRef }, scope, null, record)));
      created += 1;
    }
    const compatibility = studentCompatibilityWrite(people, projected, record);
    if (compatibility) writes.push(compatibility);
  }
  const allocated = created + completed;
  if (allocated) {
    appendAcademicPlacementGuards(writes, state, scope);
    if (allocationGuard) writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations,
      documentId: recordId(allocationGuard), data: { Status: allocationGuard.Status }, updateMask: ['Status'],
      ...writePrecondition(allocationGuard, allocationGuard.__updateTime)
    });
    if (writes.length >= 500) throw failure('This batch includes too many history updates. Select fewer students and try again; nothing has been saved.', 400, 'ACADEMIC_BATCH_TOO_LARGE');
    writes.push(auditWrite(user, 'BULK ALLOCATE', 'studentmembership', {
      BranchId: scope.branchId, SchoolSection: scope.section,
      SessionId: clean(input.SessionId), TermId: clean(input.TermId),
      MembershipId: `bulk-${Date.now()}`
    }, `${allocated} student(s) allocated; ${created} new membership(s); ${completed} pending arm assignment(s) completed; ${skipped.length} already matched.`));
    try {
      await batchCommitDocuments(env, writes);
    } catch (error) {
      if ([409, 412].includes(Number(error?.status))) {
        throw failure('A selected student changed while the batch was being saved. Reload and try again.', 409, 'ACADEMIC_WRITE_CONFLICT');
      }
      throw error;
    }
  }
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'students',
    ...(!permissions.canManageAllocations ? { WorkspaceLoadMode: 'records', RecordClassId: input.ClassId } : {})
  });
  response.message = allocated
    ? `${allocated} student${allocated === 1 ? '' : 's'} allocated online${completed ? `; ${completed} existing class membership${completed === 1 ? '' : 's'} completed with an arm` : ''}${skipped.length ? `; ${skipped.length} already matched and were skipped` : ''}.`
    : 'Every selected student already has this exact allocation.';
  response.bulkResult = {
    Requested: studentRefs.length, Allocated: allocated, Created: created,
    Updated: completed, Skipped: skipped.length
  };
  return response;
}

async function classProfileAssignment(env, user, permissions, scope, input) {
  if (!permissions.classProfilesAssignedOnly) return null;
  const {SessionId,TermId,ClassId,ArmId} = input;
  if (SessionId && TermId && ClassId && ArmId && actorUsername(user)) {
    const state = await loadScopedAcademicState(env,scope,['teacherAllocations'], {
      WorkspaceRead:true, ClassroomRegisterTeacher:actorUsername(user), SessionId,TermId,ClassId
    });
    const assignment = state.teacherAllocations.find(row => statusActive(row) && lower(row.AllocationRole) === 'form teacher'
      && lower(row.BranchId || 'main') === lower(scope.branchId) && effectiveAcademicSection(row,scope) === scope.section
      && lower(row.TeacherUsername) === actorUsername(user) && row.SessionId === SessionId && row.TermId === TermId
      && row.ClassId === ClassId && row.ArmId === ArmId);
    if (assignment) return assignment;
  }
  throw failure('Choose a class and arm assigned to you as its class teacher for this term.',403);
}

function savedImportProfileValue(pupil, key) {
  const camel = key.charAt(0).toLowerCase() + key.slice(1);
  return clean(pupil?.[key]) || clean(pupil?.[camel]) || (key === 'Surname' ? clean(pupil?.LastName || pupil?.lastName) : '');
}

export async function getClassProfileImportRows(env, user, input) {
  const permissions = requireCapability(user, 'canDownloadClassProfiles');
  const scope = await academicScope(env, user, input, { requireSection:true });
  const {SessionId, TermId, ClassId} = input;
  if (![SessionId, TermId, ClassId].every(value => clean(value))) throw failure('Choose a session, term and class.');
  if (!clean(input.ArmId) && !permissions.canDownloadAllArmProfiles) throw failure('Choose one arm. Only an administrator can download all arms.',403);
  await classProfileAssignment(env,user,permissions,scope,input);
  const state = await loadScopedAcademicState(env, scope, ['sessions','terms','classes','arms','studentMemberships'],
    {WorkspaceRead:true, SessionId, TermId, ClassId});
  const classroom = assertReference(findById(state.classes, ClassId), 'Choose an active class.');
  const session = assertReference(findById(state.sessions, SessionId), 'Choose an active session.');
  const term = assertReference(findById(state.terms, TermId), 'Choose an active term.');
  if (term.SessionId !== session.SessionId) throw failure('The term does not belong to this session.');
  const armId = clean(input.ArmId);
  if (armId) {
    const arm = assertReference(findById(state.arms, armId), 'Choose an active arm in this class.');
    if (arm.ClassId !== ClassId) throw failure('Choose an arm belonging to the selected class.');
  }
  const members = state.studentMemberships.filter(member => member.SessionId === SessionId && member.TermId === TermId
    && member.ClassId === ClassId && (!armId || member.ArmId === armId) && statusActive(member));
  const wanted = new Set(members.map(member => lower(member.StudentRef)));
  if (wanted.has('') || wanted.size !== members.length) throw failure('Review missing or duplicate admission numbers in this class register.',409);
  if (!members.length) return {ok:true, profileRows:[]};
  const fields = ['FirstName','Surname','MiddleName', ...ACADEMIC_IMPORT_PROFILE_FIELDS];
  const camel = key => key.charAt(0).toLowerCase() + key.slice(1);
  const selected = [...new Set(['AdmissionNo','AccountRef','ApplicationReference','BranchId','SchoolSection','ClassName','ClassAdmitted',
    'LastName','lastName','Status','ActiveRosterExcluded', ...fields, ...fields.map(camel)])];
  const people = await loadPeople(env,user,scope,{staff:false,studentFields:selected});
  const profiles = new Map();
  for (const pupil of people.students) {
    const ref = lower(studentReference(pupil));
    if (!wanted.has(ref)) continue;
    if (profiles.has(ref)) throw failure('Multiple profiles match admission number ' + studentReference(pupil) + '. Review the pupil register.',409);
    profiles.set(ref,pupil);
  }
  const profileRows = members.flatMap(member => {
    const pupil = profiles.get(lower(member.StudentRef));
    if (pupil && !statusActive(pupil)) return [];
    const arm = member.ArmId ? findById(state.arms,member.ArmId) : null;
    if (member.ArmId && (!arm || arm.ClassId !== ClassId)) throw failure('Review the saved arm for ' + member.StudentRef + '.',409);
    const details = Object.fromEntries(fields.map(key => [key,savedImportProfileValue(pupil,key)]));
    return [{...details, StudentRef:member.StudentRef, ClassCode:classroom.Code || classroom.Name,
      ArmCode:arm?.Code || arm?.Name || '', ClassMembershipId:member.MembershipId || recordId(member)}];
  }).sort((a,b) => a.Surname.localeCompare(b.Surname) || a.FirstName.localeCompare(b.FirstName) || a.StudentRef.localeCompare(b.StudentRef));
  return {ok:true, profileRows};
}

export async function bulkImportAcademicStudentMemberships(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user);
  const profilesOnly = permissions.classProfilesAssignedOnly || !permissions.canManageAllocations;
  if (profilesOnly) requireCapability(user, 'canDownloadClassProfiles');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const rows = normalizeAcademicStudentImportRows(input.Rows || input.StudentMemberships || input.Students);
  if (!rows.length) throw failure('The student membership CSV has no data rows.');
  if (rows.length > 100) throw failure('Import at most 100 student memberships at a time.');
  const sessionId = clean(input.SessionId);
  const termId = clean(input.TermId);
  if (!sessionId || !termId) throw failure('Choose the academic session and term for this import.');
  const assignment = await classProfileAssignment(env,user,permissions,scope,input);
  if (profilesOnly && (!clean(input.ClassId) || rows.some(row => !row.StudentRef || !row.ClassMembershipId)))
    throw failure('Use the prefilled CSV for your selected classroom and keep each admission number and membership ID.',403);
  const isBatch = input.ImportFileId !== undefined;
  const offset = Number(input.Offset || 0);
  let receiptPath, receiptId, fingerprint;
  if (isBatch) {
    if (!/^[a-f0-9]{64}$/.test(input.ImportFileId) || !Number.isInteger(offset) || offset < 0 || offset + rows.length > 1000 || rows.length > 20)
      throw failure('Invalid CSV batch. Choose up to 1,000 pupils and send up to 20 at a time.');
    receiptPath = scopedCollectionPath('studentCsvImportBatches', scope.branchId, scope.section);
    receiptId = await generationDigest(profilesOnly
      ? ['class-profile',actorUsername(user),sessionId,termId,input.ClassId,clean(input.ArmId),input.ImportFileId,offset]
      : [sessionId, termId, input.ImportFileId, offset]);
    fingerprint = await generationDigest(rows);
    const receipt = await getDocument(env, receiptPath, receiptId);
    if (receipt) {
      if (receipt.Fingerprint !== fingerprint) throw failure('This batch was already saved with different rows.', 409);
      return {ok:true, importResult:receipt.Result, replayed:true};
    }
  }
  const [state, people, nameProfile] = await Promise.all([
    loadScopedAcademicState(env, scope, profilesOnly ? ['sessions','terms','classes','arms','studentMemberships']
      : ACADEMIC_STUDENT_STATE_KEYS.filter(key => key !== 'studentMovements'),
      profilesOnly ? {WorkspaceRead:true,SessionId:sessionId,TermId:termId,ClassId:input.ClassId} : {}),
    loadPeople(env, user, scope, { staff: false }),
    loadOrganizationNameProfile(env, scope.branchId, rows.some(row => !row.StudentRef))
  ]);
  const session = assertReference(findById(state.sessions, sessionId), 'The selected session is not active.');
  const term = assertReference(findById(state.terms, termId), 'The selected term is not active.');
  if (term.SessionId !== session.SessionId) throw failure('The selected term does not belong to this academic session.');
  const projected = { ...state, studentMemberships: [...state.studentMemberships] };
  const writes = [];
  const skipped = [];
  const imported = [];
  const createdProfiles = [];
  const restoredProfiles = [];
  const seenStudents = new Set();
  const filledProfiles = [];
  const generated = [];
  const reservedRefs = new Set([...people.students.map(studentReference), ...rows.map(row => row.StudentRef),
    ...state.studentMemberships.map(row => row.StudentRef)].filter(Boolean).map(lower));
  let nextSerial = 0, prefix = '', sequenceId = '', sequence = null;
  if (rows.some(row => !row.StudentRef)) {
    if (!isBatch) throw failure('Choose the CSV again to generate admission numbers safely.');
    prefix = (clean(nameProfile.SchoolCode).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ORG') + '/' + (clean(session.Name).match(/20(\d{2})/)?.[1] || String(new Date().getFullYear()).slice(-2)) + '/';
    sequenceId = 'student-import-series-' + await generationDigest(prefix);
    sequence = await getDocument(env, 'settings', sequenceId);
    if (sequence) nextSerial = Number(sequence.LastIssued);
    if (!Number.isSafeInteger(nextSerial) || nextSerial < 0) throw failure('The saved admission number sequence needs review.');
    if (!sequence) {
      // Two sections may use the same prefix. Seed the shared series once using only pupil identifiers.
      const identities = await listSchoolCollection(env, 'students', null, ['AdmissionNo','AccountRef']);
      for (const pupil of identities) reservedRefs.add(lower(studentReference(pupil)));
    }
    for (const ref of reservedRefs) {
      if (!ref.startsWith(lower(prefix))) continue;
      const suffix = ref.slice(prefix.length);
      if (/^\d{1,12}$/.test(suffix)) nextSerial = Math.max(nextSerial, Number(suffix));
    }
  }

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const rowNumber = Number(input.Rows?.[index]?.CsvRow) || offset + index + 2;
    try {

      if (!row.FirstName) throw failure(`Row ${rowNumber}: enter FirstName.`, 400, 'ACADEMIC_IMPORT_FIRST_NAME_REQUIRED');
      if (!row.Surname) throw failure(`Row ${rowNumber}: enter Surname.`, 400, 'ACADEMIC_IMPORT_SURNAME_REQUIRED');
      const needsNumber = !row.StudentRef;
      if (needsNumber) {
        const ref = prefix + String(++nextSerial).padStart(6, '0');
        row.StudentRef = ref;
        generated.push({Row:rowNumber, StudentRef:ref});
      }
      const studentKey = lower(row.StudentRef);
      if (seenStudents.has(studentKey)) throw failure(`Row ${rowNumber}: ${row.StudentRef} appears more than once in this import.`);
      seenStudents.add(studentKey);
      const schoolClass = academicImportReference(
        state.classes.filter((candidate) => lower(candidate.SchoolSection) === scope.section),
        row.ClassCode,
        ['ClassId', 'RecordId', 'Code', 'Name', 'LegacyDocumentId'],
        'class code',
        rowNumber
      );
      const arm = row.ArmCode
        ? academicImportReference(
          state.arms.filter((candidate) => candidate.ClassId === schoolClass.ClassId),
          row.ArmCode,
          ['ArmId', 'RecordId', 'Code', 'Name'],
          'arm code',
          rowNumber
        )
        : null;
      const existing = findAcademicStudentMembership(projected.studentMemberships, {
        BranchId: scope.branchId, SchoolSection: scope.section, SessionId: sessionId, TermId: termId, StudentRef: row.StudentRef
      });
      let student = people.students.find((candidate) => lower(studentReference(candidate)) === studentKey);
      if (profilesOnly && (!existing || !student || !statusActive(existing) || !statusActive(student)
          || existing.ClassId !== input.ClassId || schoolClass.ClassId !== input.ClassId
          || (input.ArmId && (existing.ArmId !== input.ArmId || arm?.ArmId !== input.ArmId))
          || (existing.MembershipId || recordId(existing)) !== row.ClassMembershipId)) {
        throw failure('This pupil is outside the selected register or their membership has changed. Download a fresh CSV.',403);
      }
      if (needsNumber && people.students.some(person =>
        lower(person.FirstName) === lower(row.FirstName) && lower(person.Surname) === lower(row.Surname)
        && lower(person.MiddleName) === lower(row.MiddleName) && academicStudentMatchesClass(person, schoolClass))) {
        throw failure('A pupil with this name is already in this class. Supply an admission number to identify the pupil.');
      }
      const details = academicImportProfileFields(row);
      const fill = student ? Object.fromEntries(Object.entries(details).filter(([key,value]) =>
        !savedImportProfileValue(student,key) || (key === 'ProfileCompletionStatus' && value === 'Complete' && savedImportProfileValue(student,key) === 'Needs completion'))) : {};
      const fromRegister = Object.hasOwn(row,'ClassMembershipId');
      if (fromRegister) {
        if (!row.ClassMembershipId || !existing || (existing.MembershipId || recordId(existing)) !== row.ClassMembershipId)
          throw failure('This row no longer matches its saved class membership. Download the class CSV again.',409);
        if (student) {
          for (const key of ['FirstName','MiddleName','Surname']) {
            if (!savedImportProfileValue(student,key) && clean(row[key])) fill[key] = row[key];
          }
          if (['FirstName','MiddleName','Surname'].some(key => Object.hasOwn(fill,key))) {
            fill.DisplayName = formatPersonName({...student,...fill}, nameProfile);
            fill.ApplicantName = fill.DisplayName;
          }
        }
      }
      const check = fromRegister && student ? fill : row;
      for (const field of ACADEMIC_IMPORT_PROFILE_FIELDS) {
        if ((check[field] || '').length > 2000) throw failure(field + ' exceeds 2,000 characters.');
        if (check[field] && field.endsWith('Email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(check[field])) throw failure('Check ' + field + '.');
      }
      if (check.DateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(check.DateOfBirth) || !Number.isFinite(Date.parse(check.DateOfBirth)) || new Date(check.DateOfBirth).toISOString().slice(0, 10) !== check.DateOfBirth)) throw failure('Use YYYY-MM-DD for DateOfBirth.');
      if (check.ProfileCompletionStatus && !['Complete','Needs completion'].includes(check.ProfileCompletionStatus)) throw failure('Use Complete or Needs completion for ProfileCompletionStatus.');
      if (Object.keys(fill).length) {
        if (!student.__updateTime || !student.__scopePath) throw failure('Reload the pupil profile before filling in missing details.',409);
        if ((lower(student.FirstName) && lower(student.FirstName) !== lower(row.FirstName)) ||
            (lower(student.Surname) && lower(student.Surname) !== lower(row.Surname))) throw failure('The admission number and saved pupil name disagree.');
        const audit = studentProfileAuditWrite(student, {...student, ...fill}, user);
        if (audit) writes.push(audit);
        Object.assign(student, fill);
        filledProfiles.push(row.StudentRef);
      }
      if (existing) {
        const existingClass = findById(state.classes, existing.ClassId);
        const existingArm = findById(state.arms, existing.ArmId);
        const placement = [clean(existingClass?.Name) || 'another class', clean(existingArm?.Name)].filter(Boolean).join(' / ');
        const recoveryHelp = !student ? ` To restore the missing pupil profile, import ${row.StudentRef} with its saved class ${clean(existingClass?.Name) || 'shown in the membership register'} and leave the arm and subject columns blank.` : '';
        if (!statusActive(existing)) {
          throw failure(`${row.StudentRef} has a ${clean(existing.Status) || 'historical'} membership in ${placement}. Review its saved membership before restoring or reallocating it.`, 409, 'ACADEMIC_IMPORT_MEMBERSHIP_CONFLICT');
        }
        if (existing.ClassId !== schoolClass.ClassId || (arm && existing.ArmId !== arm.ArmId)) {
          throw failure(`${row.StudentRef} already belongs to ${placement} in this term. Use the transfer workflow to change its placement.${recoveryHelp}`, 409, 'ACADEMIC_IMPORT_MEMBERSHIP_CONFLICT');
        }
        // Blank CSV choices retain the saved curriculum. Re-importing an existing
        // pupil must not recalculate subjects from settings changed after import.
        for (const [codes, field, label] of [
          [row.CoreSubjectCodes, 'CoreSubjectIds', 'Core'],
          [row.TradeSubjectCodes, 'TradeSubjectIds', 'Trade'],
          [row.OptionalSubjectCodes, 'OptionalSubjectIds', 'optional']
        ]) {
          if (!codes.length) continue;
          const requested = codes.map(code => academicImportReference(
            state.subjects.filter(candidate => lower(candidate.SchoolSection) === scope.section), code,
            ['SubjectId', 'RecordId', 'Code', 'Name'], `${label} subject code`, rowNumber
          ).SubjectId);
          if (JSON.stringify(sortedIds(requested)) !== JSON.stringify(sortedIds(existing[field]))) {
            throw failure(`${row.StudentRef} already has different saved ${label} subjects. Use Student subjects to review changes.${recoveryHelp}`, 409, 'ACADEMIC_IMPORT_MEMBERSHIP_CONFLICT');
          }
        }
        if (student) {
          assertStudentCanHaveActiveMembership(student, existing);
          if (profilesOnly && Object.keys(fill).length) writes.push({
            collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, documentId:recordId(existing),
            data:{Status:existing.Status || 'Active'}, updateMask:['Status'], ...writePrecondition(existing,existing.__updateTime)
          });
          if (Object.keys(fill).length) writes.push({collectionPath:student.__scopePath, documentId:student.__id,
            data:fill, updateMask:Object.keys(fill), updateTime:student.__updateTime});
          skipped.push(row.StudentRef);
          continue;
        }
        if (clean(existing.ArmId) && (!existingArm || existingArm.ClassId !== existing.ClassId
          || lower(existingArm.SchoolSection) !== scope.section || clean(existingArm.BranchId) !== scope.branchId)) {
          throw failure(`${row.StudentRef} has an unresolved saved classroom. Review its membership before restoring the pupil profile.`, 409, 'ACADEMIC_REFERENCE_INVALID');
        }
        const documentId = academicStudentDocumentId(row.StudentRef);
        if (people.students.some(candidate => lower(candidate.__id) === lower(documentId))) {
          throw failure(`Student reference "${row.StudentRef}" conflicts with another student record.`, 409, 'ACADEMIC_IMPORT_STUDENT_ID_CONFLICT');
        }
        const recovered = importedAcademicStudentProfile(row, scope, schoolClass, existingArm, session, term, user, nameProfile);
        const department = findById(state.departments, existing.DepartmentId);
        Object.assign(recovered, {
          AcademicDepartmentId: clean(existing.DepartmentId), AcademicDepartment: clean(department?.Name),
          AcademicDepartmentCode: clean(department?.Code), AcademicMembershipId: clean(existing.MembershipId || recordId(existing)),
          AcademicEnrollmentStatus: clean(existing.Status), SchoolStage: clean(existing.SchoolStage || schoolClass.SchoolStage),
          ProfileRestoredFromMembershipId: recordId(existing), ProfileRestoredAt: nowIso()
        });
        // This narrow guard serializes recovery with a concurrent class transfer.
        // The membership's saved placement, curriculum and history stay intact.
        writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
          documentId: recordId(existing), data: { Status: existing.Status }, updateMask: ['Status'],
          ...writePrecondition(existing, existing.__updateTime) });
        writes.push({ collectionPath: recovered.__scopePath, documentId: recovered.__id,
          data: withoutMetadata(recovered), exists: false });
        people.students.push(recovered);
        createdProfiles.push(recovered);
        restoredProfiles.push(row.StudentRef);
        skipped.push(row.StudentRef);
        continue;
      }
      let createdProfile = null;
      if (!student) {
        // Admission references identify pupils within this branch and section.
        // A matching reference elsewhere must never block an import or supply
        // another pupil's profile, credentials, memberships or scores.
        const documentId = academicStudentDocumentId(row.StudentRef);
        const documentConflict = people.students.find((candidate) => lower(candidate.__id) === lower(documentId));
        if (documentConflict) {
          throw failure(`Row ${rowNumber}: student reference "${row.StudentRef}" conflicts with another student record.`, 409, 'ACADEMIC_IMPORT_STUDENT_ID_CONFLICT');
        }
        createdProfile = importedAcademicStudentProfile(row, scope, schoolClass, arm, session, term, user, nameProfile);
        student = createdProfile;
        people.students.push(student);
      }
      const schoolStage = schoolStageValue(schoolClass.SchoolStage, schoolClass.SchoolSection, schoolClass.Name);
      // Legacy DepartmentCode columns are accepted but cannot override the classroom.
      const departmentId = schoolStage === 'senior-secondary' ? clean(arm?.DepartmentId) : '';
      const resolveSubjectIds = (codes, label) => codes.map((code) => academicImportReference(
        state.subjects.filter((candidate) => lower(candidate.SchoolSection) === scope.section),
        code,
        ['SubjectId', 'RecordId', 'Code', 'Name'],
        label,
        rowNumber
      ).SubjectId);
      const coreSubjectIds = resolveSubjectIds(row.CoreSubjectCodes, 'Core subject code');
      const tradeSubjectIds = resolveSubjectIds(row.TradeSubjectCodes, 'Trade subject code');
      const optionalSubjectIds = resolveSubjectIds(row.OptionalSubjectCodes, 'optional subject code');
      const record = normalizeAcademicStudentMembership({
        SessionId: sessionId, TermId: termId, StudentRef: row.StudentRef,
        ClassId: schoolClass.ClassId, ArmId: arm?.ArmId || '', DepartmentId: departmentId,
        SubjectIds: [...coreSubjectIds, ...tradeSubjectIds, ...optionalSubjectIds], CoreSubjectIds: [],
        TradeSubjectIds: tradeSubjectIds, OptionalSubjectIds: optionalSubjectIds, CurriculumStatus: '', Status: 'Active'
      }, { ...scope, allowMissingArm: true }, existing);
      validateAcademicRecord(projected, 'studentmembership', record, {
        ...people, existing, allowIncompleteCurriculum: true
      });
      if (createdProfile) {
        const department = findById(projected.departments, record.DepartmentId);
        createdProfile.AcademicDepartmentId = clean(record.DepartmentId);
        createdProfile.AcademicDepartment = clean(department?.Name);
        createdProfile.AcademicDepartmentCode = clean(department?.Code);
        createdProfile.AcademicMembershipId = clean(record.MembershipId);
        createdProfile.AcademicEnrollmentStatus = clean(record.Status);
        createdProfile.SchoolStage = clean(record.SchoolStage || schoolClass.SchoolStage);
        createdProfiles.push(createdProfile);
        writes.push({
          collectionPath: createdProfile.__scopePath,
          documentId: createdProfile.__id,
          data: withoutMetadata(createdProfile),
          exists: false
        });
      }
      stampAcademicRecord(record, user);
      projected.studentMemberships.push(record);
      imported.push(record);
      writes.push({
        collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
        documentId: record.MembershipId, data: withoutMetadata(record), exists: false
      });
      writes.push(movementWrite(user, academicMovementForState(projected, {
        ...input, StudentRef: row.StudentRef,
        Reason: row.Reason || clean(input.Reason) || 'Imported into Academic Management.'
      }, scope, null, record)));
      const compatibility = studentCompatibilityWrite(people, projected, record);
      if (compatibility) writes.push(compatibility);
    } catch (error) {
      if (clean(error?.message).startsWith(`Row ${rowNumber}:`)) throw error;
      throw failure(`Row ${rowNumber}: ${clean(error?.message) || 'The membership is invalid.'}`, Number(error?.status) || 400, clean(error?.code));
    }
  }

  const result = { Requested:rows.length, Imported:imported.length, ProfilesCreated:createdProfiles.length,
    ProfilesRestored:restoredProfiles.length, Skipped:skipped.length, ProfilesFilled:filledProfiles.length, Generated:generated };
  if (generated.length) writes.push({collectionPath:'settings', documentId:sequenceId,
    ...(sequence ? {updateTime:sequence.__updateTime} : {exists:false}), data:{Prefix:prefix, LastIssued:nextSerial}});
  if (assignment && filledProfiles.length) writes.push({
    collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.teacherAllocations, documentId:recordId(assignment),
    data:{Status:assignment.Status || 'Active'}, updateMask:['Status'], ...writePrecondition(assignment,assignment.__updateTime)
  });
  if (isBatch) writes.push({collectionPath:receiptPath, documentId:receiptId, exists:false,
    data:{Fingerprint:fingerprint, Result:result, CreatedAt:nowIso(), CreatedBy:actorUsername(user)}, restoreJsonTypes:true});
  if (imported.length || createdProfiles.length || filledProfiles.length) {
    appendAcademicPlacementGuards(writes, state, scope);
    writes.push(auditWrite(user, 'BULK IMPORT', 'studentmembership', {
      BranchId: scope.branchId, SchoolSection: scope.section,
      SessionId: sessionId, TermId: termId, MembershipId: `import-${Date.now()}`
    }, `${imported.length} student membership(s) imported; ${createdProfiles.length} incomplete student profile(s) created${restoredProfiles.length ? ` (${restoredProfiles.length} restored from existing memberships)` : ''}; ${skipped.length} existing membership(s) retained.`));
  }
  if (writes.length) {
    await commitAcademicBatch(env, writes, 'A selected student changed while the CSV was being imported. Reload and try again.');
  }
  if (isBatch) return {ok:true, importResult:result};
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'students'
  });
  response.message = imported.length || createdProfiles.length
    ? `${imported.length} student membership${imported.length === 1 ? '' : 's'} imported online${createdProfiles.length ? `; ${createdProfiles.length} missing student profile${createdProfiles.length === 1 ? '' : 's'} created for completion in Students` : ''}${restoredProfiles.length ? `; ${restoredProfiles.length} profile${restoredProfiles.length === 1 ? '' : 's'} restored with saved classroom and subjects preserved` : ''}${skipped.length ? `; ${skipped.length} existing membership${skipped.length === 1 ? '' : 's'} retained` : ''}.`
    : 'Every CSV row already has this exact academic membership.';
  response.importResult = {
    Requested: rows.length,
    Imported: imported.length,
    ProfilesCreated: createdProfiles.length,
    ProfilesRestored: restoredProfiles.length,
    Skipped: skipped.length
  };
  return response;
}

export async function bulkAssignAcademicArmStudentSubjects(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user, 'canConfigureClassStudentSubjects');
  const scope = await academicScope(env, user, input, { requireSection: true });
  let assignments = input.Assignments || input.StudentSubjectAssignments || [];
  if (typeof assignments === 'string') {
    try { assignments = JSON.parse(assignments); } catch (_error) { assignments = []; }
  }
  if (!Array.isArray(assignments) || !assignments.length) throw failure('Choose at least one student subject selection to save.');
  if (assignments.length > 200) throw failure('Update at most 200 student subject selections in one arm batch.');
  const sessionId = clean(input.SessionId);
  const termId = clean(input.TermId);
  const classId = clean(input.ClassId);
  const armId = clean(input.ArmId);
  if (!sessionId || !termId || !classId || !armId) throw failure('Choose the session, term, Senior Secondary class and arm.');
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_STUDENT_STATE_KEYS);
  const session = assertReference(findById(state.sessions, sessionId), 'The selected session is not active.');
  const term = assertReference(findById(state.terms, termId), 'The selected term is not active.');
  if (term.SessionId !== session.SessionId) throw failure('The selected term does not belong to this academic session.');
  const schoolClass = assertReference(findById(state.classes, classId), 'The selected class is not active.');
  if (schoolClass.SchoolSection !== scope.section) throw failure('The selected class belongs to another school section.');
  const schoolStage = schoolStageValue(schoolClass.SchoolStage, schoolClass.SchoolSection, schoolClass.Name);
  if (schoolStage !== 'senior-secondary') throw failure('Trade and optional subject selection is available only for Senior Secondary classes.');
  const arm = assertReference(findById(state.arms, armId), 'The selected class arm is not active.');
  if (arm.ClassId !== classId) throw failure('The selected class arm does not belong to this class.');
  if (!academicCanConfigureClassStudentSubjects(user, state.teacherAllocations,
    { SessionId: sessionId, TermId: termId, ClassId: classId, ArmId: armId }, permissions)) {
    throw failure('Only this classroom’s assigned class teacher, assistant or an authorised administrator may configure its student subjects.',
      403, 'ACADEMIC_CLASS_SUBJECTS_FORBIDDEN');
  }

  const projected = { ...state, studentMemberships: [...state.studentMemberships] };
  const writes = [];
  const skipped = [];
  const seen = new Set();
  const reason = clean(input.Reason) || 'Classroom student subject selections updated.';
  let evidence;
  let pendingCount = 0;
  for (const assignment of assignments) {
    const membershipId = clean(assignment?.MembershipId || assignment?.RecordId);
    if (!membershipId || seen.has(lower(membershipId))) throw failure('Every student subject selection must identify one unique membership.');
    seen.add(lower(membershipId));
    const existing = findById(projected.studentMemberships, membershipId);
    if (!existing || !statusActive(existing)) throw failure('One selected student membership is not active.', 409, 'ACADEMIC_REFERENCE_INVALID');
    if (existing.SessionId !== sessionId || existing.TermId !== termId || existing.ClassId !== classId || existing.ArmId !== armId) {
      throw failure(`${existing.StudentRef || 'A selected student'} does not belong to the selected class arm and period.`, 409, 'ACADEMIC_MEMBERSHIP_SCOPE_MISMATCH');
    }
    const revisionToken = clean(assignment.RevisionToken);
    if (!revisionToken || revisionToken !== clean(existing.__updateTime)) {
      throw failure(`${existing.StudentRef || 'A selected student'} changed after this arm register was loaded. Reload before saving.`, 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    const tradeSubjectIds = uniqueIds(assignment.TradeSubjectIds);
    const optionalSubjectIds = uniqueIds(assignment.OptionalSubjectIds);
    // Validate the proposed selection, not the obsolete selection it repairs.
    // Keep the original membership for score-impact checks and movement history.
    // Older desktop clients omit CoreSubjectIds. Retain their existing Core
    // choices instead of clearing them when they save Trade/Optional choices.
    const coreSubjectIds = assignment.CoreSubjectIds === undefined
      ? uniqueIds(existing.CoreSubjectIds ?? uniqueIds(existing.SubjectIds).filter((id) => academicSeniorCoreSubjectIds(state.departments).includes(id)))
      : uniqueIds(assignment.CoreSubjectIds);
    const record = normalizeAcademicStudentMembership({
      ...withoutMetadata(existing), SubjectIds: [...coreSubjectIds, ...tradeSubjectIds, ...optionalSubjectIds],
      CoreSubjectIds: [], TradeSubjectIds: tradeSubjectIds, OptionalSubjectIds: optionalSubjectIds,
      CurriculumStatus: '', Status: existing.Status
    }, scope, existing);
    record.SchoolStage = schoolStage;
    applyAcademicStudentCurriculum(projected, record, { requireTradeSelection: true });
    if (academicSubjectSelectionChanged(existing, record)) delete record.MidTermSubjectSelection;
    if (!membershipMateriallyChanged(existing, record)) {
      skipped.push(existing.StudentRef);
      continue;
    }
    if (!permissions.fullAcademicAccess) assertNoPendingSubjectChange(existing);
    evidence ||= await loadAcademicSubjectChangeEvidence(env, scope, {
      SessionId: sessionId, TermId: termId,
      StudentRefs: assignments.map((item) => findById(state.studentMemberships, item.MembershipId || item.RecordId)?.StudentRef).filter(Boolean)
    });
    const impact = academicSubjectChangeImpact(existing, record, evidence, scope);
    let directChange;
    if (impact.RequiresApproval) {
      const requestedReason = clean(assignment.Reason || input.Reason);
      if (requestedReason.length < 5 || requestedReason.length > 1000) throw failure(`Enter a specific reason (5–1000 characters) for ${existing.StudentRef}'s assessed subject change. No selections were changed.`, 400, 'ACADEMIC_SUBJECT_CHANGE_REASON_REQUIRED');
      const request = {
        RequestId: crypto.randomUUID(), Status: 'Pending',
        Before: subjectSelection(existing), After: subjectSelection(record),
        Reason: requestedReason, Impact: impact,
        RequestedAt: nowIso(), RequestedBy: actorName(user), RequestedByUsername: actorUsername(user),
        ClassId: existing.ClassId, ArmId: existing.ArmId
      };
      if (permissions.fullAcademicAccess) {
        writes.push(...academicSubjectChangeResultGuards(impact, evidence));
        directChange = directAcademicChange(user, request);
        record.LastSubjectChange = directChange;
      } else {
        const pending = { ...withoutMetadata(existing), PendingSubjectChange: request };
        stampAcademicRecord(pending, user, existing);
        writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
          documentId: membershipId, data: pending, updateTime: revisionToken });
        const movement = academicMovementForState(projected, { ...input, StudentRef: existing.StudentRef,
          Reason: requestedReason, MovementType: 'Subject Change' }, scope, existing, record);
        writes.push(movementWrite(user, { ...movement, Status: 'Pending approval', SubjectChangeRequest: request }));
        pendingCount += 1;
        continue;
      }
    }
    const movement = academicMovementForState(projected, {
      ...input, StudentRef: existing.StudentRef, Reason: directChange?.Reason || reason, MovementType: 'Subject Change'
    }, scope, existing, record);
    if (permissions.fullAcademicAccess) {
      const superseded = supersededAcademicRequests([existing], record, movement, scope, user, movement.Reason, 'ICT subject update');
      writes.push(...superseded.writes);
      applySupersededAcademicRequest(record, superseded.resolutions);
    }
    stampAcademicRecord(record, user, existing);
    projected.studentMemberships = projected.studentMemberships.map((row) => recordId(row) === membershipId ? record : row);
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
      documentId: membershipId, data: withoutMetadata(record), updateTime: revisionToken
    });
    writes.push(movementWrite(user, { ...movement, ...(directChange ? { Status: 'Approved', SubjectChangeRequest: directChange } : {}) }));
  }
  const updated = assignments.length - skipped.length;
  if (updated) {
    if (writes.length >= 500) throw failure('This batch includes too many history updates. Select fewer students and try again; nothing has been saved.', 400, 'ACADEMIC_BATCH_TOO_LARGE');
    writes.push(auditWrite(user, 'BULK SUBJECT ASSIGNMENT', 'studentmembership', {
      BranchId: scope.branchId, SchoolSection: scope.section, SessionId: sessionId, TermId: termId,
      MembershipId: `arm-subjects-${Date.now()}`
    }, `${updated - pendingCount} subject selection(s) applied; ${pendingCount} assessed subject change(s) requested, awaiting authorised approval; ${skipped.length} unchanged. Existing scores and results were preserved.`,
    `${actorName(user)} saved subject choices for ${schoolClass.Name} / ${arm.Name}: ${updated - pendingCount} applied immediately and ${pendingCount} sent for approval. Pending students keep their current subjects until another authorised academic administrator approves. No scores were deleted or copied.`));
    try {
      await batchCommitDocuments(env, writes);
    } catch (error) {
      if ([409, 412].includes(Number(error?.status))) {
        throw failure('A student membership changed while arm subjects were being saved. Reload and try again.', 409, 'ACADEMIC_WRITE_CONFLICT');
      }
      throw error;
    }
  }
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'students'
  });
  response.message = updated
    ? `${updated - pendingCount} student subject selection(s) applied; ${pendingCount} awaiting authorised approval${skipped.length ? `; ${skipped.length} unchanged` : ''}. Existing scores are preserved.`
    : 'Every student already has the selected subjects.';
  response.bulkResult = { Requested: assignments.length, Updated: updated - pendingCount, PendingApproval: pendingCount, Skipped: skipped.length };
  return response;
}

function endTermSubjectApproval(input) {
  if (!input.ApprovalScope || input.ApprovalScope === 'Whole term') return false;
  if (input.ApprovalScope === 'End of Term only') return true;
  throw failure('Choose a valid subject approval scope.');
}

function academicSubjectChangeResultGuards(impact, evidence, endTermOnly = false) {
  const affected = impact.Results.filter(result => !endTermOnly || lower(result.ResultType) !== 'mid-term');
  if (affected.some((result) => lower(result.Status) !== 'calculated draft')) throw failure(endTermOnly ? 'Return the affected End of Term result to Calculated Draft before approving this change.' : 'Reopen or withdraw the existing result through the controlled result workflow and return it to Calculated Draft before applying this change.', 409, 'ACADEMIC_RESULT_IMMUTABLE');
  return evidence.termResults.filter((row) => affected.some((item) => item.ResultId === row.ResultId)).map((result) => {
    if (!result.__updateTime) throw failure('Reload the existing results before applying this change.', 409, 'ACADEMIC_WRITE_CONFLICT');
    return { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.termResults, documentId: result.ResultId,
      updateTime: result.__updateTime, updateMask: ['SubjectChangeRecalculationRequired'], data: { SubjectChangeRecalculationRequired: true } };
  });
}

async function academicArmTransferPlan(env, state, existing, record, evidence, scope, user) {
  return planAcademicArmDataTransfer(env, { state, before: existing, after: record, evidence,
    sheetIdFor: subjectId => academicScoreSheetId(scope, record.SessionId, record.TermId, record.ClassId, record.ArmId, subjectId),
    actor: { timestamp: nowIso(), name: actorName(user) } }, { queryCollection, getDocuments,
    sectionFor: row => effectiveAcademicSection(row, scope) });
}

function academicTransferDuplicateWrites(state, record, user, reason, resolutions, armTransfer) {
  const writes = duplicateMembershipRetirementWrites(state, record, user, reason, resolutions);
  if (!armTransfer) return writes;
  // Legacy duplicate documents remain as inactive aliases for old references.
  // A normal transfer updates the one existing active membership in place.
  for (const write of writes) {
    if (write.collectionPath === ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships) write.data.Status = 'Inactive';
    else if (write.collectionPath === ACADEMIC_MANAGEMENT_COLLECTIONS.audit) {
      write.data.Action = 'CONSOLIDATE DUPLICATE MEMBERSHIP';
      write.data.Details = `Duplicate linked to current membership ${recordId(record)}. Student data moved with the current placement; original references preserved.`;
      write.data.Summary = write.data.Details;
    }
  }
  return writes;
}

function directAcademicChange(user, request) {
  return { ...request, Status: 'Approved', ApprovalMode: 'Direct ICT web', ReviewReason: request.Reason,
    ReviewedAt: nowIso(), ReviewedBy: actorName(user), ReviewedByUsername: actorUsername(user) };
}

function supersededAcademicRequests(memberships, record, movement, scope, user, reason, actionLabel) {
  const resolutions = new Map();
  const writes = [];
  const affected = memberships.filter(row => row.PendingSubjectChange);
  if (affected.length && !academicManagementCapabilities(user).fullAcademicAccess) throw failure('Only web ICT can supersede pending academic requests directly.', 403);
  for (const membership of affected) {
    const request = membership.PendingSubjectChange;
    const resolved = { ...request, Status: 'Superseded', ApprovalMode: 'Direct ICT web',
      ReviewReason: `Superseded by ${actionLabel}: ${reason}`, ReviewedAt: nowIso(),
      ReviewedBy: actorName(user), ReviewedByUsername: actorUsername(user),
      SourceMembershipId: recordId(membership), SupersededByMembershipId: recordId(record),
      SupersededByMovementId: movement.MovementId };
    resolutions.set(recordId(membership), resolved);
    const requested = { ...membership, ...subjectSelection(request.After || {}),
      ClassId: request.After?.ClassId || membership.ClassId, ArmId: request.After?.ArmId || membership.ArmId };
    const history = normalizeAcademicStudentMovement({ MovementType: 'Subject Change',
      EffectiveDate: movement.EffectiveDate, Reason: resolved.ReviewReason }, scope, membership, requested);
    writes.push(
      movementWrite(user, { ...history, Status: 'Superseded', SubjectChangeRequest: resolved,
        OriginalSubjectChangeRequest: request }),
      auditWrite(user, 'SUBJECT CHANGE SUPERSEDED', 'studentmembership', membership, resolved.ReviewReason,
        `Pending request ${clean(request.RequestId)} superseded by ${actionLabel}, movement ${movement.MovementId}. The original request and all scores and records were preserved.`)
    );
  }
  return { resolutions, writes };
}

function academicDuplicateMemberships(state, record) {
  return statusActive(record) ? state.studentMemberships.filter(row => statusActive(row)
    && recordId(row) !== recordId(record) && sameAcademicMembershipIdentity(row, record)) : [];
}

function applySupersededAcademicRequest(record, resolutions) {
  if (!resolutions.has(recordId(record))) return;
  delete record.PendingSubjectChange;
  record.LastSupersededSubjectChange = resolutions.get(recordId(record));
}

export async function reviewAcademicSubjectChange(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const decision = oneOf(input.Decision, ['Approve', 'Reject', 'Cancel'], '');
  if (!decision) throw failure('Choose Approve, Reject or Cancel.');
  const permissions = requireCapability(user, decision === 'Cancel' ? 'canConfigureClassStudentSubjects' : 'canApproveSubjectChanges');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_STUDENT_STATE_KEYS);
  const plan = await planAcademicSubjectReview(env, user, input, decision, permissions, scope, state);
  await commitAcademicBatch(env, plan.writes, 'The student or request changed during review. Reload before trying again.', { allowLargeAtomicBatch: plan.armTransfer });
  const response = await bootstrapAcademicManagement(env, user, { ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'students' });
  response.message = plan.message;
  return response;
}

async function planAcademicSubjectReview(env, user, input, decision, permissions, scope, state, sharedEvidence) {
  const existing = findById(state.studentMemberships, input.MembershipId);
  const request = existing?.PendingSubjectChange;
  if (!existing || !request || request.RequestId !== clean(input.RequestId)) throw failure('This subject-change request is no longer pending. Reload the register.', 409, 'ACADEMIC_SUBJECT_CHANGE_NOT_PENDING');
  if (!clean(input.RevisionToken) || input.RevisionToken !== existing.__updateTime) throw failure('The student or their scores changed. Reload and review the latest request.', 409, 'ACADEMIC_WRITE_CONFLICT');
  const isTransfer = request.Kind === 'Classroom transfer';
  const endTermOnly = endTermSubjectApproval(input);
  if (endTermOnly && (isTransfer || decision !== 'Approve')) throw failure('End of Term only is available when approving subject additions or removals.');
  const changeLabel = isTransfer ? 'classroom transfer' : 'subject change';
  if (decision === 'Cancel') {
    if (!permissions.fullAcademicAccess && (actorUsername(user) !== request.RequestedByUsername || !academicCanConfigureClassStudentSubjects(user, state.teacherAllocations, existing, permissions))) {
      throw failure('Only the requester with current classroom access may cancel this request.', 403);
    }
  } else if (!permissions.fullAcademicAccess && actorUsername(user) === request.RequestedByUsername) {
    throw failure('Another authorised academic administrator must review this request; you cannot approve or reject your own request.', 403, 'ACADEMIC_SUBJECT_CHANGE_SELF_APPROVAL');
  }
  const note = clean(input.Reason);
  if (note.length < 5 || note.length > 1000) throw failure('Enter a review reason of 5–1000 characters.');
  let record = { ...withoutMetadata(existing) };
  let impact = request.Impact;
  const resultGuards = [];
  let armTransferPlan;
  const armTransfer = isTransfer && isAcademicArmTransfer(existing, { ...existing, ...request.After });
  if (decision === 'Approve') {
    assertReference(findById(state.sessions, existing.SessionId), 'The academic session is closed or inactive.');
    assertReference(findById(state.terms, existing.TermId), 'The academic term is closed or inactive.');
    if ((isTransfer ? existing.Status !== request.BeforeStatus : !statusActive(existing)) || existing.ClassId !== request.ClassId || existing.ArmId !== request.ArmId
      || academicSubjectSelectionChanged(existing, request.Before)) throw failure('This membership has changed since the request. Reject it and submit a new request.', 409);
    record = normalizeAcademicStudentMembership({ ...existing, ...request.After }, scope, existing);
    if (isTransfer) {
      const people = await loadPeople(env, user, scope, { staff: false });
      validateAcademicRecord(state, 'studentmembership', record, { ...people, existing,
        allowDuplicateMembershipRetirement: true, preserveArmSubjects: armTransfer,
        allowIncompleteCurriculum: request.ResetSubjectSelections === true });
      delete record.WithdrawalDate;
      delete record.WithdrawalReason;
      const compatibility = studentCompatibilityWrite(people, state, record);
      if (compatibility) resultGuards.push(compatibility);
    } else {
      applyAcademicStudentCurriculum(state, record, { requireTradeSelection: true });
    }
    if (!armTransfer && academicSubjectSelectionChanged(record, request.After)) throw failure('The classroom curriculum has changed. Reject this request and submit the revised choices.', 409);
    const evidence = sharedEvidence || await loadAcademicSubjectChangeEvidence(env, scope, existing);
    impact = academicSubjectChangeImpact(existing, record, evidence, scope);
    if (armTransfer) {
      armTransferPlan = await academicArmTransferPlan(env, state, existing, record, evidence, scope, user);
      resultGuards.push(...armTransferPlan.writes);
    } else {
      resultGuards.push(...academicSubjectChangeResultGuards(impact, evidence, endTermOnly));
      if (endTermOnly) record.MidTermSubjectSelection = subjectSelection(academicResultMembership(existing, 'Mid-Term'));
      else delete record.MidTermSubjectSelection;
    }
  }
  delete record.PendingSubjectChange;
  const resolved = { ...request, ...(decision === 'Approve' && !isTransfer ? { ApprovalScope: endTermOnly ? 'End of Term only' : 'Whole term' } : {}), Status: decision === 'Approve' ? 'Approved' : decision === 'Reject' ? 'Rejected' : 'Cancelled',
    ...(armTransfer && decision === 'Approve' ? { OriginalRequestedAfter: request.After,
      After: { ...request.After, ...subjectSelection(record), DepartmentId: record.DepartmentId }, ResetSubjectSelections: false } : {}),
    ...(permissions.fullAcademicAccess ? { ApprovalMode: 'Direct ICT web' } : {}),
    ReviewReason: note, ReviewedAt: nowIso(), ReviewedBy: actorName(user), ReviewedByUsername: actorUsername(user), Impact: impact };
  record.LastSubjectChange = resolved;
  stampAcademicRecord(record, user, existing);
  const movementInput = { ...input, EffectiveDate: isTransfer ? request.EffectiveDate : input.EffectiveDate,
    Reason: request.Reason, MovementType: isTransfer ? request.MovementType : 'Subject Change', StudentRef: existing.StudentRef };
  const movement = decision === 'Approve'
    ? academicMovementForState(state, movementInput, scope, existing, record)
    : normalizeAcademicStudentMovement(movementInput, scope, existing, { ...existing, ...request.After });
  const superseded = permissions.fullAcademicAccess && decision === 'Approve' && isTransfer
    ? supersededAcademicRequests(academicDuplicateMemberships(state, record), record, movement, scope, user,
      note, 'ICT transfer approval') : { resolutions: new Map(), writes: [] };
  const writes = appendAcademicPlacementGuards([
    ...resultGuards,
    ...superseded.writes,
    ...(decision === 'Approve' && isTransfer ? academicTransferDuplicateWrites(state,
      { ...record, __updateTime: existing.__updateTime }, user, `Approved transfer: ${request.Reason}`, superseded.resolutions, armTransfer) : []),
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, documentId: recordId(existing),
      data: withoutMetadata(record), updateTime: existing.__updateTime },
    movementWrite(user, { ...movement, Status: resolved.Status, SubjectChangeRequest: resolved,
      ...(armTransferPlan ? { ArmDataTransfer: armTransferPlan.summary } : {}) }),
    auditWrite(user, `${changeLabel.toUpperCase()} ${resolved.Status.toUpperCase()}`, 'studentmembership', record,
      `${existing.StudentRef}: ${resolved.Status.toLowerCase()} ${changeLabel} requested by ${request.RequestedBy}. Request: ${request.Reason}. Review: ${note}. ${endTermOnly ? 'Scope: End of Term only. ' : ''}${armTransfer && decision === 'Approve' ? 'Saved subjects, marks, results and attendance moved with the student; no student was archived.' : 'Existing marks preserved.'}`,
      `${actorName(user)} ${resolved.Status.toLowerCase()} ${request.RequestedBy}'s ${changeLabel} request for ${existing.StudentRef}. ${decision === 'Approve' ? armTransfer ? 'The student and their saved data are now in the destination arm.' : endTermOnly ? 'The new subjects apply to End of Term only.' : 'The requested placement and subject choices are now active; existing drafts require recalculation.' : 'The current placement, subjects and scores were not changed.'}`)
  ], state, scope);
  const message = `${existing.StudentRef}: ${changeLabel} ${resolved.Status.toLowerCase()}. ${decision === 'Approve' ? armTransfer ? 'Saved subjects, marks, results and attendance moved with the student. The same active membership was retained; no student was archived.' : endTermOnly ? 'The new subjects apply to End of Term only. Published Mid-Term reports remain available under the same parent access rules.' : `Old scores remain under their original classrooms and subjects. ${isTransfer ? 'Complete destination subject choices under Student subjects. ' : ''}Assess the new subjects and recalculate draft results separately.` : 'Current placement, subjects and scores are unchanged.'}`;
  return { writes, message, armTransfer };
}

export async function batchApproveAcademicSubjectChanges(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user, 'canApproveSubjectChanges');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const endTermOnly = endTermSubjectApproval(input);
  const { Items: items } = input;
  const sessionId = clean(input.SessionId), termId = clean(input.TermId), reason = clean(input.Reason);
  if (!sessionId || !termId || !Array.isArray(items) || !items.length || items.length > 20
    || items.some(item => !clean(item?.MembershipId) || !clean(item.RequestId) || !clean(item.RevisionToken))
    || new Set(items.map(item => lower(item.MembershipId))).size !== items.length
    || new Set(items.map(item => lower(item.RequestId))).size !== items.length) {
    throw failure('Select up to 20 distinct subject requests with their saved revisions for this session and term.');
  }
  if (reason.length < 5 || reason.length > 1000) throw failure('Enter a review reason of 5–1000 characters.');
  const members = await getDocuments(env, ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, items.map(item => item.MembershipId));
  const state = await loadScopedAcademicState(env, scope,
    ['sessions', 'terms', 'classes', 'arms', 'subjects', 'departments', 'offerings'],
    { WorkspaceRead: true, SessionId: sessionId, TermId: termId });
  state.studentMemberships = scopedAcademicRows(members.filter(row => row && lower(row.BranchId || 'main') === lower(scope.branchId)), scope);
  const outcomes = [], ready = [], writes = [];
  for (const item of items) {
    const member = findById(state.studentMemberships, item.MembershipId);
    const pending = member?.PendingSubjectChange;
    const outcome = { RequestId: item.RequestId, Outcome: 'Pending' };
    outcomes.push(outcome);
    if (!member || member.SessionId !== sessionId || member.TermId !== termId) {
      outcome.message = 'This membership is outside the selected period or workspace.';
    } else if (member.LastSubjectChange?.RequestId === item.RequestId && member.LastSubjectChange.Status === 'Approved') {
      outcome.Outcome = 'Already approved';
      outcome.ApprovalScope = member.LastSubjectChange.ApprovalScope || 'Whole term';
    } else if (pending?.RequestId !== item.RequestId || member.__updateTime !== item.RevisionToken) {
      outcome.message = 'The request or student record changed. Refresh and review it again.';
    } else if (pending.Kind === 'Classroom transfer') {
      outcome.message = 'Review classroom transfers individually.';
    } else if (!permissions.fullAcademicAccess && actorUsername(user) === pending.RequestedByUsername) {
      outcome.message = 'Another authorised administrator must approve your request.';
    } else {
      ready.push({ item, member, outcome });
    }
  }
  if (ready.length) {
    const evidence = await loadAcademicSubjectChangeEvidence(env, scope, {
      SessionId: sessionId, TermId: termId, StudentRefs: ready.map(entry => entry.member.StudentRef)
    });
    const resultGuards = new Set();
    for (const { item, outcome } of ready) {
      try {
        const plan = await planAcademicSubjectReview(env, user, { MembershipId: item.MembershipId, RequestId: item.RequestId,
          RevisionToken: item.RevisionToken, Reason: reason, SessionId: sessionId, TermId: termId,
          ApprovalScope: endTermOnly ? 'End of Term only' : 'Whole term' }, 'Approve', permissions, scope, state, evidence);
        for (const write of plan.writes) {
          if (write.collectionPath === ACADEMIC_MANAGEMENT_COLLECTIONS.termResults) {
            if (resultGuards.has(write.documentId)) continue;
            resultGuards.add(write.documentId);
          }
          writes.push(write);
        }
        outcome.Outcome = 'Approved';
      } catch (error) {
        if (![400, 403, 404, 409].includes(error.status)) throw error;
        outcome.message = error.message;
      }
    }
    if (writes.length > 500) throw failure('Select fewer requests for this batch.');
    await commitAcademicBatch(env, writes, 'A selected request or result changed. Refresh and review the pending requests again.');
  }
  return { ok: true, subjectReviewOutcomes: outcomes };
}

export async function manageAcademicStudentMembership(env, user = {}, input = {}, options = {}) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user, 'canManageAllocations');
  // Internal callers may prepare a movement for a larger atomic profile save.
  // These options are never read from client JSON.
  const scope = options.context?.scope || await academicScope(env, user, input, { requireSection: true });
  const [state, people] = options.context ? [options.context.state, options.context.people] : await Promise.all([
    loadScopedAcademicState(env, scope, ACADEMIC_STUDENT_STATE_KEYS),
    loadPeople(env, user, scope, { staff: false })
  ]);
  const existing = findById(state.studentMemberships, input.RecordId || input.MembershipId);
  if (!existing) throw failure('The selected student membership was not found.', 404);
  if (lower(existing.SchoolSection) !== scope.section) throw failure('This membership belongs to another school section.', 403);
  const expected = clean(input.RevisionToken);
  if (!expected || expected !== clean(existing.__updateTime)) {
    throw failure('This student membership changed after it was loaded. Reload before continuing.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const operation = lower(input.Operation || input.MovementOperation || 'transfer').replace(/[^a-z]/g, '');
  if (!['transfer', 'move', 'change', 'withdraw', 'withdrawal', 'reinstate', 'reinstatement'].includes(operation)) {
    throw failure('Choose transfer, withdrawal or reinstatement for this student movement.');
  }
  if (!permissions.fullAcademicAccess) assertNoPendingSubjectChange(existing);
  const reason = clean(input.Reason || input.MovementReason);
  if (!reason) throw failure('Enter the reason for this student movement.');
  const armTransfer = !operation.startsWith('withdraw') && isAcademicArmTransfer(existing, {
    ...existing, ClassId: input.ClassId || existing.ClassId, ArmId: input.ArmId || existing.ArmId });
  const resetSubjects = !armTransfer && !operation.startsWith('withdraw')
    && (input.ResetSubjectSelections === true || lower(input.ResetSubjectSelections) === 'true');
  let record;
  if (operation === 'withdraw' || operation === 'withdrawal') {
    if (!statusActive(existing)) throw failure('Only an active membership can be withdrawn.', 409);
    record = {
      ...withoutMetadata(existing), Status: 'Withdrawn',
      WithdrawalDate: dateValue(input.EffectiveDate || nowIso().slice(0, 10), 'withdrawal date'),
      WithdrawalReason: reason
    };
  } else {
    const reinstating = operation === 'reinstate' || operation === 'reinstatement';
    const reassigningWithdrawn = !reinstating && lower(existing.Status) === 'withdrawn';
    if (reinstating && lower(existing.Status) !== 'withdrawn') throw failure('Only a withdrawn membership can be reinstated.', 409);
    if (!reinstating && !statusActive(existing) && !reassigningWithdrawn) throw failure('Only an active or withdrawn membership can be transferred or changed.', 409);
    record = normalizeAcademicStudentMembership({
      ...input, SessionId: existing.SessionId, TermId: existing.TermId,
      StudentRef: existing.StudentRef, Status: 'Active'
    }, scope, existing);
    if (resetSubjects) {
      if (existing.ClassId === record.ClassId && existing.ArmId === record.ArmId) throw failure('Choose a different classroom before resetting subject selections. Use Student subjects to change choices in the current classroom.');
      Object.assign(record, subjectSelection({}), { DepartmentId: '' });
    }
    validateAcademicRecord(state, 'studentmembership', record, { ...people, existing,
      allowDuplicateMembershipRetirement: true, preserveArmSubjects: armTransfer, allowIncompleteCurriculum: resetSubjects });
    if (reassigningWithdrawn && existing.ClassId === record.ClassId && existing.ArmId === record.ArmId) {
      throw failure('Choose a different classroom, or use Reinstate to restore the student to the original classroom.');
    }
    if (!reinstating && !membershipMateriallyChanged(existing, record)) {
      throw failure('Choose a different class, arm or subject allocation before recording a movement.');
    }
    if (reinstating || reassigningWithdrawn) {
      delete record.WithdrawalDate;
      delete record.WithdrawalReason;
    }
  }
  const resultGuards = [];
  let directChange;
  let armTransferEvidence;
  const classroomChanged = record.ClassId !== existing.ClassId || record.ArmId !== existing.ArmId;
  if (academicSubjectSelectionChanged(existing, record) || classroomChanged) {
    if (!armTransfer) delete record.MidTermSubjectSelection;
    const evidence = await loadAcademicSubjectChangeEvidence(env, scope, existing);
    if (armTransfer) armTransferEvidence = evidence;
    const impact = academicSubjectChangeImpact(existing, record, evidence, scope);
    if (impact.RequiresApproval) {
      if (!classroomChanged && !permissions.fullAcademicAccess) throw failure('This movement changes assessed subjects. Request approval under Student subjects before changing this membership; no subjects or scores were changed.', 409, 'ACADEMIC_SUBJECT_CHANGE_APPROVAL_REQUIRED');
      if (reason.length < 5 || reason.length > 1000) throw failure('Enter a transfer reason of 5–1000 characters.');
      const movement = academicMovementForState(state, { ...input, Reason: reason, MovementType: movementType(existing, record, operation) }, scope, existing, record);
      const request = { RequestId: crypto.randomUUID(), Kind: 'Classroom transfer', Status: 'Pending',
        Before: subjectSelection(existing), BeforeStatus: existing.Status,
        After: { ...subjectSelection(record), ClassId: record.ClassId, ArmId: record.ArmId, DepartmentId: record.DepartmentId, Status: 'Active' },
        ClassId: existing.ClassId, ArmId: existing.ArmId, ResetSubjectSelections: resetSubjects,
        EffectiveDate: movement.EffectiveDate, MovementType: movement.MovementType,
        Reason: reason, Impact: impact, RequestedAt: nowIso(), RequestedBy: actorName(user), RequestedByUsername: actorUsername(user) };
      if (permissions.fullAcademicAccess) {
        if (!armTransfer) resultGuards.push(...academicSubjectChangeResultGuards(impact, evidence));
        directChange = directAcademicChange(user, request);
        record.LastSubjectChange = directChange;
      } else {
        const pending = { ...withoutMetadata(existing), PendingSubjectChange: request };
        stampAcademicRecord(pending, user, existing);
        const writes = [
          { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, documentId: existing.MembershipId, data: pending, updateTime: expected },
          movementWrite(user, { ...movement, Status: 'Pending approval', SubjectChangeRequest: request }),
          auditWrite(user, 'CLASSROOM TRANSFER REQUESTED', 'studentmembership', pending, reason,
            `${actorName(user)} requested a classroom transfer for ${existing.StudentRef}. Existing assessment history requires another authorised administrator's approval. Current placement, subjects and scores remain unchanged.`)
        ];
        const message = `${existing.StudentRef}: transfer request saved, awaiting another authorised administrator's approval under Student subjects. Current classroom, subjects and all existing scores are unchanged.`;
        if (options.prepareOnly === true) return { writes, record: pending, pendingApproval: true, message };
        await commitAcademicBatch(env, writes, 'The student or their scores changed while requesting this transfer. Reload and try again.');
        const response = await bootstrapAcademicManagement(env, user, { ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'students' });
        response.bulkResult = { PendingApproval: 1 };
        response.message = message;
        return response;
      }
    }
  }
  const armTransferPlan = armTransfer
    ? await academicArmTransferPlan(env, state, existing, record, armTransferEvidence, scope, user) : null;
  if (armTransferPlan) resultGuards.push(...armTransferPlan.writes);
  stampAcademicRecord(record, user, existing);
  const movement = academicMovementForState(state, {
    ...input, StudentRef: existing.StudentRef,
    Operation: operation, MovementType: movementType(existing, record, operation)
  }, scope, existing, operation.startsWith('withdraw') ? null : record);
  const actionLabel = classroomChanged ? 'ICT transfer' : operation.startsWith('withdraw') ? 'ICT withdrawal'
    : operation.startsWith('reinstate') ? 'ICT reinstatement' : 'ICT subject update';
  const superseded = permissions.fullAcademicAccess
    ? supersededAcademicRequests([existing, ...academicDuplicateMemberships(state, record)], record, movement, scope, user, reason, actionLabel)
    : { resolutions: new Map(), writes: [] };
  applySupersededAcademicRequest(record, superseded.resolutions);
  const projected = {
    ...state,
    studentMemberships: [...state.studentMemberships.filter((row) => recordId(row) !== recordId(existing)), record]
  };
  const writes = [
    ...resultGuards,
    ...superseded.writes,
    ...academicTransferDuplicateWrites(state, { ...record, __updateTime: expected }, user, reason, superseded.resolutions, armTransfer),
    {
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
      documentId: existing.MembershipId, data: withoutMetadata(record), updateTime: expected
    },
    movementWrite(user, { ...movement, ...(directChange ? { Status: 'Approved', SubjectChangeRequest: directChange } : {}),
      ...(armTransferPlan ? { ArmDataTransfer: armTransferPlan.summary } : {}) }),
    auditWrite(user, movement.MovementType, 'studentmembership', record, reason)
  ];
  const compatibility = studentCompatibilityWrite(people, projected, record);
  if (compatibility) writes.push(compatibility);
  const message = `${movement.MovementType} recorded online for ${existing.StudentRef}.${armTransfer ? ' Saved subjects, marks, results and attendance moved with the student; no student was archived.' : ''}${superseded.resolutions.size ? ` ${superseded.resolutions.size} pending request(s) superseded by ${actionLabel}; the original requests are preserved in Movement history.` : ''}${resetSubjects ? ' Previous subject selections were disconnected; existing scores and history were preserved. Complete the destination Core, Trade and Optional choices under Student subjects.' : ''}`;
  appendAcademicPlacementGuards(writes, state, scope);
  if (options.prepareOnly === true) return { writes, record, pendingApproval: false, message };
  try {
    await batchCommitDocuments(env, writes, { allowLargeAtomicBatch: armTransfer });
  } catch (error) {
    if ([409, 412].includes(Number(error?.status))) {
      throw failure('This student or membership changed while the movement was being saved. Reload and try again.', 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    throw error;
  }
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section, View: 'students'
  });
  response.message = message;
  return response;
}

export function studentProfilePlacementChanged(before = {}, after = {}) {
  return normalizeClassKey(before.ClassName || before.ClassAdmitted) !== normalizeClassKey(after.ClassName || after.ClassAdmitted)
    || ['ClassArm', 'AcademicSession', 'Term'].some(key => lower(before[key]) !== lower(after[key]));
}

// The profile route supplies server-read records and an authenticated web actor.
// No student scores, attendance, published results or old movement records are
// rewritten. The existing membership ID is retained even after a class transfer.
export async function saveStudentProfileAcademicPlacement(env, user, before, after, revisionToken) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user, 'canManageAllocations');
  if (studentStatusChanged(before, after)) {
    throw failure('Save the student status separately from a class/arm transfer. Existing placement and records have not changed.', 409, 'STUDENT_STATUS_AND_PLACEMENT_CHANGE');
  }
  if (!before.__scopePath || !before.__id || !clean(revisionToken)
    || clean(revisionToken) !== clean(before.__updateTime)) {
    throw failure('This student profile changed or was loaded by an older page. Refresh the student register and reopen Edit Student Profile before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const scope = await academicScope(env, user, {
    BranchId: before.BranchId || 'main', SchoolSection: schoolSectionFor(before)
  }, { requireSection: true });
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_STUDENT_STATE_KEYS);
  const people = { students: [before], staff: [] };
  const resolveNamed = (rows, name, label, matches = row => lower(row.Name) === lower(name)) => {
    const found = (rows || []).filter(row => statusActive(row) && matches(row));
    if (found.length !== 1) throw failure(`Choose one configured, active ${label}. The supplied ${label} is missing, unknown or ambiguous; nothing was saved.`, 409, 'ACADEMIC_PROFILE_PLACEMENT_INVALID');
    return found[0];
  };
  const session = resolveNamed(state.sessions, after.AcademicSession, 'academic session');
  const term = resolveNamed(state.terms.filter(row => row.SessionId === session.SessionId), after.Term, 'term');
  if (lower(before.AcademicSession) !== lower(after.AcademicSession) || lower(before.Term) !== lower(after.Term)) {
    throw failure('Use Academic Management allocation or promotion to change a student’s academic session or term. Edit Student Profile can transfer class or arm within the current saved period; nothing was saved.', 409, 'ACADEMIC_PROFILE_PERIOD_CHANGE');
  }
  const schoolClass = resolveNamed(state.classes, after.ClassName, 'class', row => normalizeClassKey(row.Name) === normalizeClassKey(after.ClassName));
  const arm = resolveNamed(state.arms.filter(row => row.ClassId === schoolClass.ClassId), after.ClassArm, 'class arm');
  const identity = { BranchId: scope.branchId, SchoolSection: scope.section, SessionId: session.SessionId, TermId: term.TermId, StudentRef: studentReference(before) };
  const matches = state.studentMemberships.filter(row => sameAcademicMembershipIdentity(row, identity));
  // A confirmed profile link can disambiguate legacy duplicate copies. Otherwise
  // use semantic identity, never a newly generated ID that could create a copy.
  const linked = matches.find(row => statusActive(row) && recordId(row) === clean(before.AcademicMembershipId));
  const existing = linked || findAcademicStudentMembership(matches, identity);
  const input = { ...identity, ClassId: schoolClass.ClassId, ArmId: arm.ArmId,
    Reason: 'Class or arm changed in Edit Student Profile', Operation: 'transfer' };
  let plan;
  if (existing) {
    if (!statusActive(existing)) throw failure('Use Academic Management to reinstate this inactive membership before changing its classroom.', 409, 'ACADEMIC_PROFILE_MEMBERSHIP_INACTIVE');
    if (existing.ClassId === schoolClass.ClassId && existing.ArmId === arm.ArmId) {
      if (!permissions.fullAcademicAccess) assertNoPendingSubjectChange(existing);
      if (!existing.__updateTime) throw failure('Reload this membership before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
      const movement = academicMovementForState(state, { ...input, MovementType: 'Allocation',
        Reason: 'Student profile synchronized to the retained academic membership' }, scope, existing, existing);
      const superseded = permissions.fullAcademicAccess
        ? supersededAcademicRequests(academicDuplicateMemberships(state, existing), existing, movement, scope, user,
          movement.Reason, 'ICT membership reconciliation') : { resolutions: new Map(), writes: [] };
      plan = { record: existing, writes: [
        ...superseded.writes,
        ...(superseded.writes.length ? [movementWrite(user, movement)] : []),
        ...duplicateMembershipRetirementWrites(state, existing, user, input.Reason, superseded.resolutions),
        { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, documentId: recordId(existing),
          updateTime: existing.__updateTime, data: { UpdatedAt: nowIso(), UpdatedBy: actorName(user) }, updateMask: ['UpdatedAt', 'UpdatedBy'] }
      ], message: 'Student profile and academic membership are now in sync. Existing scores and records were preserved.' };
    } else {
      plan = await manageAcademicStudentMembership(env, user, { ...input, RecordId: recordId(existing), RevisionToken: existing.__updateTime,
        ResetSubjectSelections: existing.ClassId !== schoolClass.ClassId || clean(existing.DepartmentId) !== clean(arm.DepartmentId)
      }, { prepareOnly: true, context: { scope, state, people } });
    }
  } else {
    // Initial allocation shares the profile CAS guard with every other placement
    // writer, and reserves the canonical ID without overwriting a historical row.
    const record = normalizeAcademicStudentMembership(input, scope);
    validateAcademicRecord(state, 'studentmembership', record, { students: [after], staff: [], allowIncompleteCurriculum: true });
    stampAcademicRecord(record, user);
    plan = { record, writes: [
      { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, documentId: recordId(record), data: withoutMetadata(record), exists: false },
      movementWrite(user, academicMovementForState(state, input, scope, null, record)),
      auditWrite(user, 'ALLOCATION FROM STUDENT PROFILE', 'studentmembership', record, input.Reason)
    ], message: 'Student profile and academic membership saved together. Existing scores and records were preserved.' };
  }
  // Keep unrelated profile edits, but take placement fields from the actual
  // resulting membership (the old placement if approval is still required).
  const profileWrite = studentCompatibilityWrite({ students: [after] }, state, plan.record);
  if (!profileWrite) throw failure('The current student profile revision is missing. Reload before saving.', 409, 'ACADEMIC_WRITE_CONFLICT');
  profileWrite.updateTime = before.__updateTime;
  const writes = plan.writes.filter(write => write.collectionPath !== before.__scopePath || write.documentId !== before.__id);
  writes.push(profileWrite);
  const profileAudit = studentProfileAuditWrite(before, {...before,...profileWrite.data}, user);
  if (profileAudit) writes.push(profileAudit);
  if (!plan.pendingApproval) {
    appendAcademicPlacementGuards(writes, state, scope);
    // The profile can acquire a placement that its retained membership already
    // had; it still shares the destination's deletion fence.
    for (const guard of academicPlacementGuardWrites(state, plan.record, scope)) {
      if (!writes.some(write => write.collectionPath === guard.collectionPath && write.documentId === guard.documentId)) writes.push(guard);
    }
  }
  const committed = await commitAcademicBatch(env, writes, 'This student, membership or assessment history changed while saving. Refresh and try again; no partial changes were saved.', { allowLargeAtomicBatch: true });
  return { student: { ...profileWrite.data, __id: before.__id, __scopePath: before.__scopePath,
    __updateTime: committed?.writeResults?.[writes.indexOf(profileWrite)]?.updateTime || '' },
    pendingApproval: plan.pendingApproval === true, message: plan.message };
}

function activeDependants(state, type, record) {
  const id = recordId(record);
  if (type === 'session') return [...state.terms, ...state.offerings, ...state.teacherAllocations, ...state.studentMemberships].filter((row) => row.SessionId === id && statusActive(row));
  if (type === 'term') return [...state.offerings, ...state.teacherAllocations, ...state.studentMemberships].filter((row) => row.TermId === id && statusActive(row));
  if (type === 'class') return [...state.arms, ...state.offerings, ...state.teacherAllocations, ...state.studentMemberships].filter((row) => row.ClassId === id && statusActive(row));
  if (type === 'arm') return [...state.offerings, ...state.teacherAllocations, ...state.studentMemberships].filter((row) => row.ArmId === id && statusActive(row));
  if (type === 'subject') return [...state.departments, ...state.offerings, ...state.teacherAllocations, ...state.studentMemberships].filter((row) => (row.SubjectId === id || (row.SubjectIds || []).includes(id) || (row.CoreSubjectIds || []).includes(id)) && statusActive(row));
  if (type === 'department') return [...state.arms, ...state.studentMemberships].filter((row) => row.DepartmentId === id && statusActive(row));
  if (type === 'offering') return [...state.teacherAllocations, ...state.studentMemberships].filter((row) => row.SessionId === record.SessionId && row.TermId === record.TermId && row.ClassId === record.ClassId && (row.SubjectId === record.SubjectId || (row.SubjectIds || []).includes(record.SubjectId)) && statusActive(row));
  return [];
}

export function academicRecordInCurrentUse(state, row, today = new Date(Date.now() + 3600000).toISOString().slice(0, 10)) {
  if (!row || row.SupersededByMembershipId || !statusActive(row)
    || ['deleted', 'transferred', 'superseded', 'completed', 'expelled', 'graduated', 'left school', 'deceased', 'suspended', 'on leave'].includes(lower(row.Status))) return false;
  const ended = period => period && (['closed', 'archived'].includes(lower(period.Status))
    || (/^\d{4}-\d{2}-\d{2}$/.test(clean(period.EndDate)) && period.EndDate < today));
  return !ended((state.sessions || []).find(period => period.SessionId === row.SessionId))
    && !ended((state.terms || []).find(period => period.TermId === row.TermId));
}

function academicPermanentDeleteWrites(user, type, record) {
  const audit = auditWrite(user, 'DELETE', type, record, clean(record.Name || record.Code || recordId(record)));
  // Delete the catalogue document, retaining its original identity and labels in
  // an immutable audit entry. Never cascade into student or assessment history.
  audit.data.DeletedRecord = withoutMetadata(record);
  audit.data.DeletedRevision = clean(record.__updateTime);
  return [
    { collectionPath: RECORD_TYPES[type].collection, documentId: recordId(record), operation: 'delete', updateTime: record.__updateTime },
    audit
  ];
}

export function academicPermanentDeleteDependants(state = {}, typeValue = '', record = {}) {
  const type = normalizedRecordType(typeValue);
  const id = recordId(record);
  // Historical references remain valid audit evidence, not current usage.
  state = Object.fromEntries(Object.entries(state).map(([key, rows]) => [key,
    key === 'studentMovements' ? [] : (rows || []).filter(row => academicRecordInCurrentUse(state, row))]));
  if (type === 'class') {
    return [
      ...(state.classes || []).filter((row) => recordId(row) !== id && row.NextClassId === id),
      ...(state.arms || []).filter((row) => row.ClassId === id && !activeValue(row.IsClassroom, false)),
      ...(state.studentMemberships || []).filter((row) => row.ClassId === id),
      ...(state.studentMovements || []).filter((row) => row.FromClassId === id || row.ToClassId === id)
    ];
  }
  if (type === 'armtemplate') {
    return (state.arms || []).filter((row) => row.ArmTemplateId === id);
  }
  if (type === 'arm') {
    return [
      ...(state.offerings || []).filter((row) => row.ArmId === id),
      ...(state.teacherAllocations || []).filter((row) => row.ArmId === id),
      ...(state.studentMemberships || []).filter((row) => row.ArmId === id),
      ...(state.studentMovements || []).filter((row) => row.FromArmId === id || row.ToArmId === id)
    ];
  }
  if (type === 'subject') {
    const usesSubject = (row) => row.SubjectId === id
      || (row.SubjectIds || []).includes(id)
      || (row.CoreSubjectIds || []).includes(id)
      || (row.FromSubjectIds || []).includes(id)
      || (row.ToSubjectIds || []).includes(id);
    return [
      ...(state.cbtTests || []).filter(usesSubject),
      ...(state.timetableEntries || []).filter(usesSubject),
      ...(state.departments || []).filter(usesSubject),
      ...(state.offerings || []).filter(usesSubject),
      ...(state.teacherAllocations || []).filter(usesSubject),
      ...(state.studentMemberships || []).filter(usesSubject),
      ...(state.studentMovements || []).filter(usesSubject)
    ];
  }
  if (type === 'department') {
    return [
      ...(state.arms || []).filter((row) => row.DepartmentId === id),
      ...(state.studentMemberships || []).filter((row) => row.DepartmentId === id),
      ...(state.studentMovements || []).filter((row) => row.FromDepartmentId === id || row.ToDepartmentId === id)
    ];
  }
  if (type === 'offering') {
    const matchesPeriod = (row) => row.SessionId === record.SessionId && row.TermId === record.TermId;
    const matchesArm = (armId) => !record.ArmId || armId === record.ArmId;
    return [
      ...(state.teacherAllocations || []).filter((row) => matchesPeriod(row) && row.ClassId === record.ClassId
        && row.SubjectId === record.SubjectId && matchesArm(row.ArmId)),
      ...(state.studentMemberships || []).filter((row) => matchesPeriod(row) && row.ClassId === record.ClassId
        && (row.SubjectIds || []).includes(record.SubjectId) && matchesArm(row.ArmId)),
      ...(state.studentMovements || []).filter((row) => matchesPeriod(row) && (
        (row.FromClassId === record.ClassId && (row.FromSubjectIds || []).includes(record.SubjectId) && matchesArm(row.FromArmId))
        || (row.ToClassId === record.ClassId && (row.ToSubjectIds || []).includes(record.SubjectId) && matchesArm(row.ToArmId))
      ))
    ];
  }
  return [];
}

export async function archiveAcademicManagementRecord(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const type = normalizedRecordType(input.RecordType || input.recordType || input.Type);
  if (['session','term'].includes(type)) throw failure('Use the calendar closure checklist first.',409);
  const definition = RECORD_TYPES[type];
  if (!definition) throw failure('Choose a valid academic record type.');
  if (type === 'studentmembership') {
    throw failure('Use the withdrawal workflow for student memberships so the change is preserved in movement history.', 409, 'ACADEMIC_MOVEMENT_REQUIRED');
  }
  requireCapability(user, ['teacherallocation', 'studentmembership'].includes(type) ? 'canManageAllocations' : 'canArchive');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueChange = ['class', 'arm', 'armtemplate'].includes(type);
  const catalogueRevision = catalogueChange ? await readBranchClassCatalogueRevision(env, scope.branchId) : null;
  const state = await loadScopedAcademicState(env, scope, ACADEMIC_RECORD_DEPENDENCY_STATE_KEYS[type]);
  const stateKey = Object.keys(ACADEMIC_MANAGEMENT_COLLECTIONS).find((key) => ACADEMIC_MANAGEMENT_COLLECTIONS[key] === definition.collection);
  const existing = findById(state[stateKey] || [], input.RecordId);
  if (!existing) throw failure('The academic record was not found in the selected branch.', 404);
  if (effectiveAcademicSection(existing, scope) !== scope.section) throw failure('This academic record belongs to another school section.', 403);
  const classroom = type === 'arm' && activeValue(existing.IsClassroom, false);
  if (classroom) {
    await checkClassroomRemovals({ input: { ClassIds: [existing.ClassId], ConfirmClassroomRemoval: true,
      RemoveClassrooms: [{ ArmId: existing.ArmId, RevisionToken: input.RevisionToken }] }, state, scope,
      query: (collection, options) => queryCollectionPages(env, collection, options),
      students: async () => (await loadPeople(env, user, scope, { staff: false })).students });
  } else {
    const dependants = activeDependants(state, type, existing);
    if (dependants.length) throw failure(`Archive the ${dependants.length} active dependent record${dependants.length === 1 ? '' : 's'} first.`, 409, 'ACADEMIC_DEPENDANTS_ACTIVE');
  }
  const revisionToken = clean(input.RevisionToken);
  if (!revisionToken || revisionToken !== clean(existing.__updateTime)) throw failure('This academic record changed after it was loaded. Reload before archiving.', 409, 'ACADEMIC_WRITE_CONFLICT');
  const archived = {
    ...withoutMetadata(existing), Status: 'Archived', ArchivedAt: nowIso(), ArchivedBy: actorName(user),
    BranchId: scope.branchId, SchoolSection: scope.section,
    UpdatedAt: nowIso(), UpdatedBy: actorName(user)
  };
  if (type === 'term') assertAcademicTermRetentionEdit(existing, archived);
  const writes = [
    { collectionPath: definition.collection, documentId: recordId(existing), data: archived, updateTime: revisionToken },
    auditWrite(user, 'ARCHIVE', type, archived, clean(existing.Name || existing.StudentRef || existing.TeacherUsername))
  ];
  if (catalogueChange) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), nowIso()));
  if (type==='offering') await commitAcademicOfferingSetup(env,writes,[],state,user,{},[existing],{confirmRemoval:true,historyOnly:true});
  else await commitAcademicBatch(env, writes, 'The classroom or academic record changed while archiving. Refresh and try again; no partial changes were saved.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section,
    View: academicRecordResponseView(input, type)
  });
  if (classroom) response.message = 'Empty classroom archived. Past transfers, attendance, diaries, answers and scores were preserved.';
  return response;
}

export async function deleteAcademicManagementRecord(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const type = normalizedRecordType(input.RecordType || input.recordType || input.Type);
  requireCapability(user, type === 'teacherallocation' ? 'canManageAllocations' : 'canDelete');
  const period = type === 'session' || type === 'term';
  if (!period && !['class', 'armtemplate', 'arm', 'subject', 'department', 'offering', 'teacherallocation'].includes(type)) {
    throw failure('Only an unused structure record, subject offering or teacher allocation can be permanently deleted.');
  }
  const definition = RECORD_TYPES[type];
  const scope = await academicScope(env, user, input, { requireSection: true });
  const catalogueChange = ['class', 'arm', 'armtemplate'].includes(type);
  const catalogueRevision = catalogueChange ? await readBranchClassCatalogueRevision(env, scope.branchId) : null;
  const state = await loadScopedAcademicState(env, scope, period ? ['sessions','terms'] : ACADEMIC_RECORD_DEPENDENCY_STATE_KEYS[type]);
  const stateKey = Object.keys(ACADEMIC_MANAGEMENT_COLLECTIONS).find((key) => ACADEMIC_MANAGEMENT_COLLECTIONS[key] === definition.collection);
  const existing = findById(state[stateKey] || [], input.RecordId);
  if (!existing) throw failure('The academic record was not found in the selected branch.', 404);
  if (effectiveAcademicSection(existing, scope) !== scope.section) throw failure('This academic record belongs to another school section.', 403);
  if (period) {
    if (input.ConfirmPeriodDeletion !== true) throw failure('Confirm deletion of this unused calendar record.');
    if (!input.RevisionToken || input.RevisionToken !== existing.__updateTime)
      throw failure('This calendar record changed. Reload before deleting.',409,'ACADEMIC_WRITE_CONFLICT');
    const session = type === 'session' ? existing : state.sessions.find(row=>row.SessionId===existing.SessionId);
    await commitUnusedPeriod(env,type,existing,session,ACADEMIC_MANAGEMENT_COLLECTIONS,academicPermanentDeleteWrites(user,type,existing));
    const response = await bootstrapAcademicManagement(env,user,{...input,View:'structure',
      SessionId:type==='term'?existing.SessionId:'',TermId:'',BranchId:scope.branchId,SchoolSection:scope.section});
    response.message = `Unused ${type} “${existing.Name}” deleted. The audit history was preserved.`;
    return response;
  }
  const classroom = type === 'arm' && activeValue(existing.IsClassroom, false);
  const classroomTargets = classroom ? [existing] : type === 'class'
    ? state.arms.filter(row => row.ClassId === recordId(existing) && activeValue(row.IsClassroom, false)) : [];
  let students;
  const loadStudents = async () => students ||= (await loadPeople(env, user, scope, { staff: false })).students;
  for (let offset = 0; offset < classroomTargets.length; offset += 10) {
    const targets = classroomTargets.slice(offset, offset + 10);
    await checkClassroomRemovals({ input: { ClassIds: [...new Set(targets.map(row => row.ClassId))], ConfirmClassroomRemoval: true,
      RemoveClassrooms: targets.map(row => ({ ArmId: row.ArmId, RevisionToken: row.__updateTime })) }, state, scope,
      query: (collection, options) => queryCollectionPages(env, collection, options), students: loadStudents });
  }
  if (type === 'class') {
    const currentMembers = (state.studentMemberships || []).filter(row => academicRecordInCurrentUse(state, row));
    const assigned = new Set(currentMembers.map(row => lower(row.StudentRef)));
    const profiles = await loadStudents();
    if (profiles.some(row => academicRecordInCurrentUse(state, row)
      && ![row.StudentRef, row.AdmissionNo, row.AccountRef].some(ref => ref && assigned.has(lower(ref)))
      && (clean(row.AcademicClassId) === recordId(existing) || lower(row.ClassName || row.ClassAdmitted) === lower(existing.Name)))) {
      throw failure('An active student profile still uses this class. Transfer or update that student first.', 409, 'ACADEMIC_DELETE_REFERENCED');
    }
  }
  const dependants = classroom ? [] : academicPermanentDeleteDependants(state, type, existing);
  if (dependants.length) {
    const label = type === 'armtemplate' ? 'reusable arm definition' : (type === 'offering' ? 'subject offering' : type);
    throw failure(`This ${label} is currently used by ${dependants.length} active record${dependants.length === 1 ? '' : 's'}. Clear its current assignments before deleting. Past transfers and closed-period records do not block deletion.`, 409, 'ACADEMIC_DELETE_REFERENCED');
  }
  const revisionToken = clean(input.RevisionToken);
  if (!revisionToken || revisionToken !== clean(existing.__updateTime)) {
    throw failure('This academic record changed after it was loaded. Reload before deleting.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const deletedLabel = type === 'offering' ? 'Subject offering'
    : (type === 'teacherallocation' ? 'Subject-teacher allocation' : clean(existing.Name || existing.Code || 'Academic record'));
  const writes = academicPermanentDeleteWrites(user, type, existing);
  if (type === 'class') {
    for (const classroomRecord of classroomTargets) writes.push(...academicPermanentDeleteWrites(user, 'arm', classroomRecord));
  }
  if (catalogueChange) writes.push(branchClassCatalogueRevisionWrite(scope.branchId, catalogueRevision, actorName(user), nowIso()));
  if (type==='offering') await commitAcademicOfferingSetup(env,writes,[],state,user,{},[existing],{confirmRemoval:true,historyOnly:true});
  else await commitAcademicBatch(env, writes, 'This academic record changed while it was being deleted. Reload and try again.');
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section,
    View: academicRecordResponseView(input, type)
  });
  response.message = `${deletedLabel} deleted permanently online. Scores, payments, transfers and all historical records were preserved.`;
  return response;
}

function academicOperationalViewForCapability(capability = '') {
  const key = lower(capability);
  if (key.includes('timetable')) return 'timetable';
  if (key.includes('attendance')) return 'attendance';
  if (key.includes('score')) return 'scorebook';
  if (key.includes('cumulative') || key.includes('promotion') || key.includes('transcript')) return 'outcomes';
  if (key.includes('result')) return 'results';
  if (key.includes('cbt')) return 'cbt';
  return '';
}

async function academicOperationalContext(env, user, input, capability, options = {}) {
  requireWritableSubscription(user);
  const permissions = requireCapability(user, capability);
  const scope = await academicScope(env, user, input, { requireSection: true });
  const operationalView = options.view || input.View || input.Workspace
    || academicOperationalViewForCapability(capability) || 'classrooms';
  if (!clean(input.View || input.Workspace)) input.View = normalizedAcademicView(operationalView);
  const stateKeys = options.stateKeys || academicManagementViewStateKeys(operationalView);
  const scopedState = await loadScopedAcademicState(env, scope, stateKeys, options.scoreReadScope);
  const session = assertReference(findById(scopedState.sessions, input.SessionId), 'Choose an active academic session.');
  const term = assertReference(findById(scopedState.terms, input.TermId), 'Choose an active academic term.');
  if (term.SessionId !== session.SessionId) throw failure('The selected term does not belong to this academic session.');
  return { permissions, scope, state: scopedState, session, term };
}

function academicOperationalResponse(env, user, input, scope, message, view = '') {
  return bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section,
    View: view || input.View || input.Workspace || 'classrooms'
  }).then((response) => ({ ...response, message }));
}

export async function saveAcademicTimetableSettings(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const timetableSettingId = academicId('timetable-settings', scope.branchId, scope.section, session.SessionId, term.TermId);
  const existing = findById(state.timetableSettings, timetableSettingId);
  const timestamp = nowIso();
  const days = normalizeAcademicTimetableDays(input.Days);
  const record = {
    ...(existing || {}), RecordId: timetableSettingId, TimetableSettingId: timetableSettingId,
    SessionId: session.SessionId, TermId: term.TermId,
    Days: days,
    Periods: normalizeAcademicTimetablePeriods(input.Periods, days),
    BranchId: scope.branchId, SchoolSection: scope.section,
    CreatedAt: clean(existing?.CreatedAt) || timestamp, CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableSettings, documentId: timetableSettingId, data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, existing ? 'UPDATE' : 'CREATE', 'timetableSettings', record, `${record.Days.length} days; ${record.Periods.length} periods`)
  ], 'The timetable configuration changed while it was being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'School days and periods saved online.');
}

export async function saveAcademicSchoolCalendar(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables', {
    view: 'timetable', stateKeys: ['sessions', 'terms', 'schoolCalendars']
  });
  const { scope, state, session, term } = context;
  const calendarId = academicId('school-calendar', scope.branchId, scope.section, session.SessionId, term.TermId);
  const existing = findById(state.schoolCalendars, calendarId);
  const normalized = normalizeSchoolCalendar(input, term);
  const changed = !existing || JSON.stringify(existing.OperatingWeekdays || []) !== JSON.stringify(normalized.OperatingWeekdays)
    || JSON.stringify(existing.Exceptions || []) !== JSON.stringify(normalized.Exceptions);
  if (changed) {
    // A published or approved result is a dated snapshot. Require its controlled
    // withdrawal before changing the calendar that underpins attendance totals.
    const resultRows = await queryCollection(env, ACADEMIC_MANAGEMENT_COLLECTIONS.termResults, {
      filters: [{ field: 'BranchId', op: '==', value: scope.branchId }],
      select: ['BranchId', 'SchoolSection', 'TermId', 'Status']
    });
    const protectedResult = scopedAcademicRows(resultRows, scope).find((row) => row.TermId === term.TermId
      && !['calculated draft', 'withdrawn'].includes(lower(row.Status)));
    if (protectedResult) {
      throw failure('This term has reviewed, approved or published results. Reopen or withdraw them before changing its school calendar.',
        409, 'ACADEMIC_CALENDAR_RESULTS_LOCKED');
    }
  }
  const timestamp = nowIso();
  const record = {
    ...(existing || {}), RecordId: calendarId, SchoolCalendarId: calendarId,
    SessionId: session.SessionId, TermId: term.TermId,
    ...normalized, BranchId: scope.branchId, SchoolSection: scope.section,
    CreatedAt: clean(existing?.CreatedAt) || timestamp, CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.schoolCalendars, documentId: calendarId,
      data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, existing ? 'UPDATE' : 'CREATE', 'schoolCalendar', record,
      `${record.OperatingWeekdays.join(', ')} operating weekdays; ${record.Exceptions.length} dated exceptions`)
  ], 'The school calendar changed while it was being saved. Reload and try again.');
  const summary = schoolCalendarSummary(term, record);
  return academicOperationalResponse(env, user, input, scope,
    `School calendar saved: ${summary.PlannedOpenDays} planned open days for the term; ${summary.OpenDaysToDate} through today.`);
}

function academicTimetableConstraint(state = {}, candidate = {}) {
  return (state.timetableConstraints || []).find((row) => statusActive(row)
    && row.SessionId === candidate.SessionId && row.TermId === candidate.TermId
    && lower(row.TeacherUsername) === lower(candidate.TeacherUsername));
}

function assertAcademicTeacherScheduleRules(state, candidate, entries = state.timetableEntries || []) {
  const constraint = academicTimetableConstraint(state, candidate);
  const issues = academicTeacherLoadIssues(candidate, entries.filter(statusActive), constraint);
  if (!issues.length) return;
  const unavailable = issues.find((row) => row.Type === 'Availability');
  if (unavailable) {
    throw failure(`This teacher is unavailable on ${unavailable.DayCode} during ${unavailable.PeriodCode}.`, 409, 'ACADEMIC_TEACHER_UNAVAILABLE');
  }
  const daily = issues.find((row) => row.Type === 'DailyLoad');
  if (daily) {
    throw failure(`This lesson would give the teacher ${daily.Actual} periods on ${daily.DayCode}; the configured daily maximum is ${daily.Limit}.`, 409, 'ACADEMIC_TEACHER_DAILY_LOAD');
  }
  const weekly = issues.find((row) => row.Type === 'WeeklyLoad');
  throw failure(`This lesson would give the teacher ${weekly.Actual} periods this week; the configured weekly maximum is ${weekly.Limit}.`, 409, 'ACADEMIC_TEACHER_WEEKLY_LOAD');
}

export async function saveAcademicTimetableConstraint(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const settings = state.timetableSettings.find((row) => row.SessionId === session.SessionId && row.TermId === term.TermId);
  if (!settings) throw failure('Configure the school days and periods before setting teacher availability.');
  const teacherUsername = lower(input.TeacherUsername);
  if (!teacherUsername) throw failure('Choose the teacher whose timetable limits you want to configure.');
  const people = await loadPeople(env, user, scope);
  const teacher = people.staff.find((row) => lower(row.Username || row.username || row.__id) === teacherUsername);
  if (!teacher) throw failure('The selected teacher was not found in this branch and school section.');
  const constraintId = academicId('timetable-constraint', scope.branchId, scope.section, session.SessionId, term.TermId, teacherUsername);
  const existing = findById(state.timetableConstraints, constraintId);
  const timestamp = nowIso();
  const record = {
    ...(existing || {}), RecordId: constraintId, ConstraintId: constraintId,
    TeacherUsername: teacherUsername, SessionId: session.SessionId, TermId: term.TermId,
    UnavailableSlots: normalizeAcademicTeacherUnavailableSlots(input.UnavailableSlots, settings),
    MaxPeriodsPerDay: wholeNumber(input.MaxPeriodsPerDay, wholeNumber(existing?.MaxPeriodsPerDay, 0), 0, 100),
    MaxPeriodsPerWeek: wholeNumber(input.MaxPeriodsPerWeek, wholeNumber(existing?.MaxPeriodsPerWeek, 0), 0, 1000),
    Status: oneOf(input.Status, ACADEMIC_RECORD_STATUSES, existing?.Status || 'Active'),
    BranchId: scope.branchId, SchoolSection: scope.section,
    CreatedAt: clean(existing?.CreatedAt) || timestamp, CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableConstraints, documentId: constraintId, data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, existing ? 'UPDATE' : 'CREATE', 'timetableConstraint', record, `${teacherUsername}: ${record.UnavailableSlots.length} unavailable slot(s)`)
  ], 'These teacher timetable limits changed while they were being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'Teacher availability and workload limits saved online.');
}

export async function deleteAcademicTimetableConstraint(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state } = context;
  const existing = findById(state.timetableConstraints, input.ConstraintId || input.RecordId);
  if (!existing) throw failure('The teacher timetable limits were not found.', 404);
  const revisionToken = clean(input.RevisionToken);
  if (!revisionToken || revisionToken !== clean(existing.__updateTime)) {
    throw failure('These teacher timetable limits changed after they were loaded. Reload and try again.', 409);
  }
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableConstraints, documentId: existing.ConstraintId, operation: 'delete', updateTime: revisionToken },
    auditWrite(user, 'DELETE', 'timetableConstraint', existing, existing.TeacherUsername)
  ], 'These teacher timetable limits changed while they were being deleted. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'Teacher availability and workload limits deleted.');
}

export async function createAcademicTimetableVersion(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const settings = state.timetableSettings.find((row) => row.SessionId === session.SessionId && row.TermId === term.TermId);
  if (!settings) throw failure('Configure the school days and periods before creating a timetable version.');
  const name = clean(input.Name);
  if (!name) throw failure('Enter a timetable version name, for example First draft.');
  const duplicate = state.timetableVersions.find((row) => row.SessionId === session.SessionId && row.TermId === term.TermId && lower(row.Name) === lower(name));
  if (duplicate) throw failure('A timetable version with this name already exists.');
  const versionId = academicId('timetable-version', scope.branchId, scope.section, session.SessionId, term.TermId, name);
  const timestamp = nowIso();
  const record = {
    RecordId: versionId, VersionId: versionId, Name: name, Status: 'Draft',
    SessionId: session.SessionId, TermId: term.TermId, BranchId: scope.branchId, SchoolSection: scope.section,
    Days: settings.Days, Periods: settings.Periods,
    CreatedAt: timestamp, CreatedBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: versionId, data: withoutMetadata(record), exists: false },
    auditWrite(user, 'CREATE', 'timetableVersion', record, name)
  ], 'This timetable version already exists. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, `${name} created as a draft timetable.`);
}

function generationSourceVersion(context, id) {
  const version = findById(context.state.timetableVersions, id);
  if (!version || version.SessionId !== context.session.SessionId || version.TermId !== context.term.TermId
      || !['draft', 'approved', 'published', 'withdrawn'].includes(lower(version.Status))) {
    throw failure('Choose an available timetable version from this branch, section and term.', 409);
  }
  return version;
}

async function generationDigest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function academicGenerationSnapshot(state, version) {
  const rows = (key) => (state[key] || []).filter((row) => (!row.SessionId || row.SessionId === version.SessionId)
    && (!row.TermId || row.TermId === version.TermId)).map(withoutMetadata)
    .sort((a, b) => recordId(a).localeCompare(recordId(b)));
  return {
    Version: withoutMetadata(version), Classes: rows('classes'), Arms: rows('arms'), Subjects: rows('subjects'),
    Allocations: rows('teacherAllocations'), Constraints: rows('timetableConstraints'),
    Entries: (state.timetableEntries || []).filter((row) => row.VersionId === version.VersionId).map(withoutMetadata)
      .sort((a, b) => recordId(a).localeCompare(recordId(b)))
  };
}

export async function saveAcademicTimetableGenerationRules(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables', { view: 'timetable' });
  const version = generationSourceVersion(context, input.VersionId);
  if (lower(version.Status) !== 'draft') throw failure('Generator requirements can be changed only on a Draft version.', 409);
  const updated = { ...version, GenerationRules: normalizeAcademicGenerationRules(input, version), UpdatedAt: nowIso(), UpdatedBy: actorName(user) };
  buildAcademicGenerationProblem(context.state, updated, { includeTasks: false });
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: version.VersionId,
      data: withoutMetadata(updated), ...writePrecondition(version, input.RevisionToken) },
    auditWrite(user, 'CONFIGURE_GENERATOR', 'timetableVersion', updated, `${updated.GenerationRules.Requirements.length} classroom-subject requirements`)
  ], 'The generator requirements changed. Reload before saving.');
  return academicOperationalResponse(env, user, input, context.scope, 'Weekly periods, subject cutoffs and generator rules saved.', 'timetable');
}

export async function previewAcademicTimetableGeneration(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables', { view: 'timetable' });
  const version = generationSourceVersion(context, input.VersionId);
  const signature = await generationDigest(academicGenerationSnapshot(context.state, version));
  if (input.Checkpoint && clean(input.SourceSignature) !== signature) {
    throw failure('Allocations, limits, requirements or source lessons changed during generation. Start a fresh preview.', 409, 'ACADEMIC_GENERATOR_STALE');
  }
  const problem = buildAcademicGenerationProblem(context.state, version);
  const generation = advanceAcademicTimetableGeneration(problem, input.Checkpoint || null);
  return { ok: true, generation: { ...generation, SourceSignature: signature, SourceVersionId: version.VersionId, VersionName: version.Name } };
}

// Previews are not trusted. Every plan is normalized and checked again before
// persistence. Intermediate batches cannot be edited, approved or published.
export async function saveAcademicTimetableGeneration(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables', { view: 'timetable' });
  const { state, scope } = context;
  let target;
  if (clean(input.TargetVersionId)) {
    target = findById(state.timetableVersions, input.TargetVersionId);
    if (!target || target.SessionId !== context.session.SessionId || target.TermId !== context.term.TermId
        || !target.GenerationSourceVersionId) throw failure('The generated draft was not found in this academic period.', 404);
    if (lower(target.Status) === 'draft' && !target.GenerationPlan) {
      return { ...await academicOperationalResponse(env, user, input, scope, 'The generated draft is already saved.', 'timetable'), generationSave: { Complete: true, VersionId: target.VersionId } };
    }
    if (lower(target.Status) !== 'generating') throw failure('Only an unfinished generated draft can resume saving.', 409);
  } else {
    if (!/^[a-z0-9-]{16,64}$/i.test(clean(input.SaveRequestId))) throw failure('Start saving with a unique request identifier.');
    const source = generationSourceVersion(context, input.VersionId);
    const signature = await generationDigest(academicGenerationSnapshot(state, source));
    if (signature !== clean(input.SourceSignature)) throw failure('The source timetable or its allocations changed. Generate a fresh preview before saving.', 409, 'ACADEMIC_GENERATOR_STALE');
    const problem = buildAcademicGenerationProblem(state, source, { includeTasks: false });
    const entries = validateAcademicGeneratedEntries(problem, input.Entries, true);
    const name = clean(input.Name).slice(0, 120);
    if (!name) throw failure('Enter a name for the generated draft.');
    const versionId = academicId('generated-timetable', scope.branchId, scope.section, context.session.SessionId, context.term.TermId, input.SaveRequestId);
    const previewDigest = await generationDigest(entries);
    target = findById(state.timetableVersions, versionId);
    if (target && (target.GenerationSourceSignature !== signature || target.GenerationPreviewDigest !== previewDigest || target.Name !== name)) throw failure('This save identifier belongs to another preview. Start a fresh save.', 409);
    if (!target) {
      if (state.timetableVersions.some((row) => row.SessionId === source.SessionId && row.TermId === source.TermId && lower(row.Name) === lower(name))) throw failure('A timetable with this name already exists. Choose a new draft name.');
      const timestamp = nowIso();
      const record = {
        RecordId: versionId, VersionId: versionId, Name: name, Status: 'Generating',
        SessionId: source.SessionId, TermId: source.TermId, BranchId: scope.branchId, SchoolSection: scope.section,
        Days: source.Days, Periods: source.Periods, GenerationRules: normalizeAcademicGenerationRules(source.GenerationRules, source),
        GenerationSourceVersionId: source.VersionId, GenerationSourceSignature: signature, GenerationPreviewDigest: previewDigest,
        GenerationPlan: entries, GenerationWritten: 0, GenerationTotal: entries.length,
        CreatedAt: timestamp, CreatedBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user)
      };
      if (new TextEncoder().encode(JSON.stringify(record)).length > 850000) throw failure('This generated draft is too large to save safely. Use a smaller timetable scope.');
      await commitAcademicBatch(env, [{ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: versionId, data: record, exists: false }], 'Saving already started. Retry the same request to resume.');
      target = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, versionId);
    }
    if (lower(target.Status) === 'draft' && !target.GenerationPlan) {
      return { ...await academicOperationalResponse(env, user, input, scope, 'The generated draft is already saved.', 'timetable'), generationSave: { Complete: true, VersionId: target.VersionId } };
    }
    if (lower(target.Status) !== 'generating') throw failure('This generated timetable is no longer awaiting completion.', 409);
  }
  const source = generationSourceVersion(context, target.GenerationSourceVersionId);
  if (await generationDigest(academicGenerationSnapshot(state, source)) !== target.GenerationSourceSignature) throw failure('The source or scheduling rules changed while saving. Delete the unfinished generated draft and generate a fresh preview.', 409, 'ACADEMIC_GENERATOR_STALE');
  const problem = buildAcademicGenerationProblem(state, source, { includeTasks: false });
  const entries = validateAcademicGeneratedEntries(problem, target.GenerationPlan, true);
  const offset = Number(target.GenerationWritten || 0), chunk = entries.slice(offset, offset + 60);
  const timestamp = nowIso();
  const writes = chunk.map((entry, index) => {
    const entryId = academicId('generated-lesson', target.VersionId, offset + index);
    return { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries, documentId: entryId, exists: false,
      data: { ...entry, RecordId: entryId, EntryId: entryId, VersionId: target.VersionId,
        SessionId: target.SessionId, TermId: target.TermId, BranchId: scope.branchId, SchoolSection: scope.section,
        Status: 'Active', CreatedAt: timestamp, CreatedBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user) } };
  });
  const complete = offset + chunk.length === entries.length;
  const updated = { ...target, GenerationWritten: offset + chunk.length, UpdatedAt: timestamp, UpdatedBy: actorName(user) };
  if (complete) { updated.Status = 'Draft'; delete updated.GenerationPlan; updated.GenerationCompletedAt = timestamp; }
  writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: target.VersionId, data: withoutMetadata(updated), updateTime: target.__updateTime });
  if (complete) writes.push(auditWrite(user, 'GENERATE_DRAFT', 'timetableVersion', updated, `${entries.length} validated lessons; published timetables unchanged`));
  await commitAcademicBatch(env, writes, 'This save step changed concurrently. Resume saving the same generated draft.');
  const progress = { Complete: complete, VersionId: target.VersionId, Written: updated.GenerationWritten, Total: entries.length };
  return complete ? { ...await academicOperationalResponse(env, user, input, scope, `${target.Name} saved as a new Draft. Review before approval and publication.`, 'timetable'), generationSave: progress }
    : { ok: true, generationSave: progress };
}

export async function updateAcademicTimetableVersion(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const version = findById(state.timetableVersions, input.VersionId || input.RecordId);
  if (!version || version.SessionId !== session.SessionId || version.TermId !== term.TermId) {
    throw failure('The timetable version was not found.', 404);
  }
  if (lower(version.Status) !== 'draft') {
    throw failure('Only a Draft timetable version can be edited.', 409, 'ACADEMIC_TIMETABLE_LOCKED');
  }
  const name = clean(input.Name);
  if (!name) throw failure('Enter a timetable version name.');
  const duplicate = state.timetableVersions.find((row) => row.VersionId !== version.VersionId
    && row.SessionId === session.SessionId && row.TermId === term.TermId && lower(row.Name) === lower(name));
  if (duplicate) throw failure('A timetable version with this name already exists.');
  const timestamp = nowIso();
  const updated = {
    ...version, Name: name, UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: version.VersionId,
      data: withoutMetadata(updated), ...writePrecondition(version, input.RevisionToken) },
    auditWrite(user, 'UPDATE', 'timetableVersion', updated, `${version.Name} -> ${name}`)
  ], 'The timetable version changed while it was being edited. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, `${name} draft updated.`);
}

export async function deleteAcademicTimetableVersion(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  let version = findById(state.timetableVersions, input.VersionId || input.RecordId);
  if (!version || version.SessionId !== session.SessionId || version.TermId !== term.TermId) {
    throw failure('The timetable version was not found.', 404);
  }
  if (!['draft', 'generating', 'deleting'].includes(lower(version.Status))) {
    throw failure('Only a Draft timetable version can be deleted.', 409, 'ACADEMIC_TIMETABLE_LOCKED');
  }
  const versionEntries = state.timetableEntries.filter((row) => row.VersionId === version.VersionId);
  const entryIds = new Set(versionEntries.map((row) => row.EntryId));
  if (state.timetableSubstitutions.some((row) => entryIds.has(row.TimetableEntryId))
      || state.studentAttendance.some((row) => entryIds.has(row.TimetableEntryId))) {
    throw failure('This timetable version has attendance or substitution history and cannot be deleted.', 409, 'ACADEMIC_TIMETABLE_IN_USE');
  }

  if (['draft', 'generating'].includes(lower(version.Status))) {
    const revisionToken = clean(input.RevisionToken);
    if (!revisionToken || revisionToken !== clean(version.__updateTime)) {
      throw failure('This timetable version changed after it was loaded. Reload and try again.', 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    const timestamp = nowIso();
    const deleting = {
      ...version, Status: 'Deleting', DeletionStartedAt: timestamp,
      UpdatedAt: timestamp, UpdatedBy: actorName(user)
    };
    await commitAcademicBatch(env, [{
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions,
      documentId: version.VersionId, data: withoutMetadata(deleting), updateTime: revisionToken
    }], 'The timetable version changed while deletion was starting. Reload and try again.');
    version = deleting;
  }

  // Marking the version as Deleting prevents new lesson writes. Query the
  // authoritative collection after that marker so a concurrent final lesson
  // save cannot be left behind.
  let deletedCount = 0;
  while (true) {
    let remaining = await queryCollection(env, ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries, {
      filters: [{ field: 'VersionId', op: '==', value: version.VersionId }]
    });
    remaining = remaining.filter((row) => lower(row.BranchId || 'main') === lower(scope.branchId)
      && lower(row.SchoolSection) === lower(scope.section));
    if (!remaining.length) break;
    for (let offset = 0; offset < remaining.length; offset += 450) {
      const chunk = remaining.slice(offset, offset + 450);
      await commitAcademicBatch(env, chunk.map((entry) => ({
        collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries,
        documentId: entry.EntryId || recordId(entry), operation: 'delete',
        ...(entry.__updateTime ? { updateTime: entry.__updateTime } : {})
      })), 'A timetable lesson changed while the draft was being deleted. Run Delete again to safely resume.');
      deletedCount += chunk.length;
    }
  }

  const freshVersion = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, version.VersionId);
  if (!freshVersion) {
    return academicOperationalResponse(env, user, input, scope, 'The draft timetable was already deleted.');
  }
  if (lower(freshVersion.Status) !== 'deleting') {
    throw failure('This timetable version changed while it was being deleted. Reload and try again.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions,
      documentId: freshVersion.VersionId, operation: 'delete', updateTime: freshVersion.__updateTime },
    auditWrite(user, 'DELETE', 'timetableVersion', freshVersion,
      `${freshVersion.Name}; ${deletedCount} lesson(s) deleted`)
  ], 'The timetable version changed while deletion was finishing. Run Delete again to safely resume.');
  return academicOperationalResponse(env, user, input, scope, `${freshVersion.Name} draft and its lessons were deleted.`);
}

function assertAcademicTimetableVersionLessons(state, version, entries) {
  if (version.GenerationRules) validateAcademicGeneratedEntries(buildAcademicGenerationProblem(state, version, { includeTasks: false }), entries, true);
  entries.forEach((entry) => {
    if (!academicSubjectTeacherAllocation(state, entry)) {
      throw failure(`The ${entry.DayCode} ${entry.StartPeriodCode} lesson cannot be used because its subject-teacher allocation is no longer active.`, 409, 'ACADEMIC_TIMETABLE_ALLOCATION_INVALID');
    }
    const conflicts = academicTimetableConflicts(entry, entries);
    if (conflicts.length) {
      const types = [...new Set(conflicts.map((row) => row.Type))].join(', ').toLowerCase();
      throw failure(`Resolve the ${types} conflict in ${version.Name} before continuing.`, 409, 'ACADEMIC_TIMETABLE_CONFLICT');
    }
    assertAcademicTeacherScheduleRules(state, entry, entries);
  });
}

export async function copyAcademicTimetableVersion(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const source = findById(state.timetableVersions, input.SourceVersionId);
  if (!source || source.SessionId !== session.SessionId || source.TermId !== term.TermId) {
    throw failure('Choose a timetable version from the selected academic period to copy.');
  }
  if (!['draft', 'approved', 'published', 'withdrawn'].includes(lower(source.Status))) {
    throw failure('Finish or remove the unfinished source timetable before copying it.');
  }
  const sourceEntries = state.timetableEntries.filter((row) => row.VersionId === source.VersionId && statusActive(row));
  if (!sourceEntries.length) throw failure('Add at least one lesson to the source timetable before copying it.');
  assertAcademicTimetableVersionLessons(state, source, sourceEntries);
  const name = clean(input.Name);
  if (!name) throw failure('Enter a name for the new draft timetable.');
  const versionId = academicId('timetable-version', scope.branchId, scope.section, session.SessionId, term.TermId, name);
  let target = findById(state.timetableVersions, versionId)
    || state.timetableVersions.find((row) => row.SessionId === session.SessionId && row.TermId === term.TermId && lower(row.Name) === lower(name));
  if (target && !(lower(target.Status) === 'copying' && target.CopySourceVersionId === source.VersionId)) {
    throw failure('A timetable version with this name already exists.');
  }
  const timestamp = nowIso();
  if (!target) {
    target = {
      RecordId: versionId, VersionId: versionId, Name: name, Status: 'Copying',
      CopySourceVersionId: source.VersionId, SessionId: session.SessionId, TermId: term.TermId,
      BranchId: scope.branchId, SchoolSection: scope.section, Days: source.Days, Periods: source.Periods,
      ...(source.GenerationRules ? { GenerationRules: source.GenerationRules } : {}),
      CreatedAt: timestamp, CreatedBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user)
    };
    await commitAcademicBatch(env, [{
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions,
      documentId: versionId, data: withoutMetadata(target), exists: false
    }], 'A timetable version with this name was created by someone else. Reload and try again.');
  }
  const existingCopySources = new Set(state.timetableEntries.filter((row) => row.VersionId === target.VersionId)
    .map((row) => clean(row.CopySourceEntryId)).filter(Boolean));
  const pendingWrites = sourceEntries.filter((entry) => !existingCopySources.has(entry.EntryId)).map((entry) => {
    const entryId = academicId('timetable-entry-copy', target.VersionId, entry.EntryId);
    const copied = {
      ...entry, RecordId: entryId, EntryId: entryId, VersionId: target.VersionId,
      CopySourceEntryId: entry.EntryId, CreatedAt: timestamp, CreatedBy: actorName(user),
      UpdatedAt: timestamp, UpdatedBy: actorName(user), Status: 'Active'
    };
    delete copied.__id;
    delete copied.__name;
    delete copied.__createTime;
    delete copied.__updateTime;
    delete copied.__scopePath;
    return { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries, documentId: entryId, data: copied, exists: false };
  });
  for (let offset = 0; offset < pendingWrites.length; offset += 450) {
    await commitAcademicBatch(env, pendingWrites.slice(offset, offset + 450), 'This timetable copy was interrupted by another update. Run the same copy again to resume it safely.');
  }
  const freshVersions = await queryCollection(env, ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, { filters: [{ field: 'BranchId', op: '==', value: scope.branchId }] });
  const freshTarget = findById(freshVersions, target.VersionId);
  if (!freshTarget) throw failure('The copied timetable version could not be finalized. Run the same copy again to resume it.', 409);
  const completedAt = nowIso();
  const completed = {
    ...freshTarget, Status: 'Draft', CopiedEntryCount: sourceEntries.length,
    CopyCompletedAt: completedAt, UpdatedAt: completedAt, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: freshTarget.VersionId,
      data: withoutMetadata(completed), updateTime: freshTarget.__updateTime },
    auditWrite(user, 'COPY', 'timetableVersion', completed, `${source.Name} -> ${name}; ${sourceEntries.length} lesson(s)`)
  ], 'The copied timetable changed while it was being finalized. Run the same copy again to resume it.');
  return academicOperationalResponse(env, user, input, scope, `${sourceEntries.length} lesson${sourceEntries.length === 1 ? '' : 's'} copied into ${name} as a new draft.`);
}

export function academicTimetableTargetCopyPlan(state = {}, input = {}, context = {}) {
  const source = findById(state.timetableVersions, input.SourceVersionId);
  const target = findById(state.timetableVersions, input.TargetVersionId);
  if (!source || !['draft', 'approved', 'published', 'withdrawn'].includes(lower(source.Status))) throw failure('Choose an available source timetable version.');
  if (!target || target.SessionId !== context.session?.SessionId || target.TermId !== context.term?.TermId) {
    throw failure('Choose a target timetable version from the selected academic period.');
  }
  if (lower(target.Status) !== 'draft') throw failure('Targeted lessons can be copied only into a Draft timetable version.', 409, 'ACADEMIC_TIMETABLE_LOCKED');
  const sourceArm = assertReference(findById(state.arms, input.SourceArmId), 'Choose the source classroom arm.');
  const targetArm = assertReference(findById(state.arms, input.TargetArmId), 'Choose the target classroom arm.');
  const sourceClass = assertReference(findById(state.classes, input.SourceClassId || sourceArm.ClassId), 'Choose the source class.');
  const targetClass = assertReference(findById(state.classes, input.TargetClassId || targetArm.ClassId), 'Choose the target class.');
  if (sourceArm.ClassId !== sourceClass.ClassId || targetArm.ClassId !== targetClass.ClassId) {
    throw failure('Each selected arm must belong to its selected class.');
  }
  const sourceEntries = state.timetableEntries.filter((row) => statusActive(row) && row.VersionId === source.VersionId
    && row.ClassId === sourceClass.ClassId && row.ArmId === sourceArm.ArmId);
  if (!sourceEntries.length) throw failure('The selected source classroom has no lessons in that timetable version.');
  const existingTargetEntries = state.timetableEntries.filter((row) => statusActive(row) && row.VersionId === target.VersionId);
  const planned = [];
  const issues = [];
  sourceEntries.forEach((sourceEntry) => {
    const entryId = academicId('timetable-target-copy', target.VersionId, sourceEntry.EntryId, targetClass.ClassId, targetArm.ArmId);
    try {
      const candidate = {
        ...normalizeAcademicTimetableEntry({
          ...sourceEntry, ClassId: targetClass.ClassId, ArmId: targetArm.ArmId
        }, target),
        RecordId: entryId, EntryId: entryId, VersionId: target.VersionId,
        SessionId: context.session.SessionId, TermId: context.term.TermId,
        BranchId: context.scope.branchId, SchoolSection: context.scope.section,
        CopySourceEntryId: sourceEntry.EntryId, CopySourceVersionId: source.VersionId,
        CopySourceClassId: sourceClass.ClassId, CopySourceArmId: sourceArm.ArmId,
        Status: 'Active'
      };
      if (!academicSubjectTeacherAllocation(state, candidate)) {
        throw failure('The same subject-teacher allocation is not active in the target classroom and term.');
      }
      const combined = [...existingTargetEntries, ...planned.map((row) => row.Entry)];
      const conflicts = academicTimetableConflicts(candidate, combined);
      if (conflicts.length) {
        const types = [...new Set(conflicts.map((row) => row.Type))].join(', ').toLowerCase();
        throw failure(`The copied lesson has a ${types} conflict in the target timetable.`);
      }
      assertAcademicTeacherScheduleRules(state, candidate, combined);
      if (target.GenerationRules) validateAcademicGeneratedEntries(buildAcademicGenerationProblem(state, target, { includeTasks: false }),
        [...combined.filter((entry) => entry.EntryId !== candidate.EntryId), candidate]);
      planned.push({ Entry: candidate, Existing: Boolean(findById(existingTargetEntries, entryId)) });
    } catch (error) {
      issues.push({
        SourceEntryId: sourceEntry.EntryId,
        DayCode: sourceEntry.DayCode,
        StartPeriodCode: sourceEntry.StartPeriodCode,
        SubjectId: sourceEntry.SubjectId,
        Message: clean(error?.message || error || 'This lesson cannot be copied.')
      });
    }
  });
  return {
    SourceVersionId: source.VersionId, SourceVersionName: source.Name,
    TargetVersionId: target.VersionId, TargetVersionName: target.Name,
    SourceClassId: sourceClass.ClassId, SourceArmId: sourceArm.ArmId,
    TargetClassId: targetClass.ClassId, TargetArmId: targetArm.ArmId,
    SourceCount: sourceEntries.length, ValidCount: planned.length,
    ExistingCount: planned.filter((row) => row.Existing).length,
    NewCount: planned.filter((row) => !row.Existing).length,
    Issues: issues, PlannedEntries: planned
  };
}

export async function previewAcademicTimetableCopy(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const plan = academicTimetableTargetCopyPlan(context.state, input, context);
  const response = await academicOperationalResponse(env, user, input, context.scope,
    plan.Issues.length
      ? `${plan.ValidCount} of ${plan.SourceCount} lessons passed validation; resolve ${plan.Issues.length} issue${plan.Issues.length === 1 ? '' : 's'} before copying.`
      : `${plan.NewCount} lesson${plan.NewCount === 1 ? '' : 's'} are ready to copy; ${plan.ExistingCount} matching lesson${plan.ExistingCount === 1 ? '' : 's'} already exist.`);
  response.copyPreview = { ...plan, PlannedEntries: undefined };
  return response;
}

export async function copyAcademicTimetableSelection(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const plan = academicTimetableTargetCopyPlan(context.state, input, context);
  if (plan.Issues.length) {
    throw failure(`Resolve the ${plan.Issues.length} targeted-copy validation issue${plan.Issues.length === 1 ? '' : 's'} before copying.`, 409, 'ACADEMIC_TIMETABLE_COPY_INVALID');
  }
  const timestamp = nowIso();
  const writes = plan.PlannedEntries.filter((row) => !row.Existing).map(({ Entry }) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries,
    documentId: Entry.EntryId,
    data: withoutMetadata({ ...Entry, CreatedAt: timestamp, CreatedBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user) }),
    exists: false
  }));
  if (writes.length > 498) throw failure('Copy at most 498 lessons into a draft at once.');
  await commitAcademicBatch(env, [...writes,
    academicTimetableMutationGuard(findById(context.state.timetableVersions, plan.TargetVersionId), user),
    auditWrite(user, 'TARGETED_COPY', 'timetableEntry', {
    RecordId: plan.TargetVersionId, VersionId: plan.TargetVersionId,
    BranchId: context.scope.branchId, SchoolSection: context.scope.section,
    SessionId: context.session.SessionId, TermId: context.term.TermId
  }, `${plan.SourceVersionName}: ${plan.SourceClassId}/${plan.SourceArmId} -> ${plan.TargetVersionName}: ${plan.TargetClassId}/${plan.TargetArmId}; ${writes.length} lesson(s)`)],
  'The target timetable changed while lessons were being copied. Preview the selection again.');
  return academicOperationalResponse(env, user, input, context.scope,
    writes.length
      ? `${writes.length} validated lesson${writes.length === 1 ? '' : 's'} copied into ${plan.TargetVersionName}.`
      : `Every selected lesson already exists in ${plan.TargetVersionName}; nothing was duplicated.`);
}

function academicSubjectTeacherAllocation(state, candidate) {
  return state.teacherAllocations.find((row) => statusActive(row)
    && row.SessionId === candidate.SessionId && row.TermId === candidate.TermId
    && lower(row.AllocationRole) === 'subject teacher'
    && lower(row.TeacherUsername) === lower(candidate.TeacherUsername)
    && row.ClassId === candidate.ClassId && (!row.ArmId || row.ArmId === candidate.ArmId)
    && row.SubjectId === candidate.SubjectId);
}

function academicTimetableMutationGuard(version, user) {
  if (!version || lower(version.Status) !== 'draft') throw failure('Only a draft timetable can be changed.', 409, 'ACADEMIC_TIMETABLE_LOCKED');
  return {
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions,
    documentId: version.VersionId,
    data: withoutMetadata({ ...version, UpdatedAt: nowIso(), UpdatedBy: actorName(user), LessonMutationId: globalThis.crypto.randomUUID() }),
    ...writePrecondition(version, version.__updateTime)
  };
}

export async function saveAcademicTimetableEntry(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const version = assertReference(findById(state.timetableVersions, input.VersionId), 'Choose an active timetable version.');
  if (version.SessionId !== session.SessionId || version.TermId !== term.TermId) throw failure('The timetable version belongs to another academic period.');
  if (lower(version.Status) !== 'draft') throw failure('Only a draft timetable can be changed.', 409, 'ACADEMIC_TIMETABLE_LOCKED');
  const requestedId = clean(input.EntryId || input.RecordId);
  const existing = requestedId ? findById(state.timetableEntries, requestedId) : null;
  if (requestedId && !existing) throw failure('The timetable lesson was not found.', 404);
  if (existing && existing.VersionId !== version.VersionId) throw failure('The timetable lesson belongs to another version.', 403);
  const entryId = clean(existing?.EntryId) || academicId('timetable-entry', version.VersionId, globalThis.crypto.randomUUID());
  const record = {
    ...normalizeAcademicTimetableEntry(input, version, existing),
    RecordId: entryId, EntryId: entryId, VersionId: version.VersionId,
    SessionId: session.SessionId, TermId: term.TermId, BranchId: scope.branchId, SchoolSection: scope.section
  };
  const schoolClass = assertReference(findById(state.classes, record.ClassId), 'Choose an active class.');
  record.GeneratorLocked = input.GeneratorLocked === undefined ? existing?.GeneratorLocked === true
    : input.GeneratorLocked === true || lower(input.GeneratorLocked) === 'yes';
  const arm = assertReference(findById(state.arms, record.ArmId), 'Choose an active classroom arm.');
  if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
  assertReference(findById(state.subjects, record.SubjectId), 'Choose an active subject.');
  if (!academicSubjectTeacherAllocation(state, record)) {
    throw failure('Assign this teacher to the selected subject and classroom before scheduling the lesson.');
  }
  const conflicts = academicTimetableConflicts(record, state.timetableEntries.filter(statusActive));
  if (conflicts.length) {
    const types = [...new Set(conflicts.map((row) => row.Type))].join(', ');
    throw failure(`Resolve the ${types.toLowerCase()} timetable conflict before saving.`, 409, 'ACADEMIC_TIMETABLE_CONFLICT');
  }
  assertAcademicTeacherScheduleRules(state, record);
  if (version.GenerationRules) {
    const projected = state.timetableEntries.filter((row) => statusActive(row) && row.VersionId === version.VersionId && row.EntryId !== record.EntryId);
    validateAcademicGeneratedEntries(buildAcademicGenerationProblem({ ...state, timetableEntries: projected }, version, { includeTasks: false }), [...projected, record]);
  }
  const timestamp = nowIso();
  record.Status = 'Active';
  record.CreatedAt = clean(existing?.CreatedAt) || timestamp;
  record.CreatedBy = clean(existing?.CreatedBy) || actorName(user);
  record.UpdatedAt = timestamp;
  record.UpdatedBy = actorName(user);
  await commitAcademicBatch(env, [
    academicTimetableMutationGuard(version, user),
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries, documentId: entryId, data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, existing ? 'UPDATE' : 'CREATE', 'timetableEntry', record, `${record.DayCode} ${record.PeriodCodes.join(', ')}`)
  ], 'This timetable lesson changed while it was being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'Timetable lesson saved without conflicts.');
}

export function academicTimetableBatchPlan(state = {}, input = {}, context = {}) {
  const lessons = Array.isArray(input.Entries) ? input.Entries : [];
  if (!lessons.length) throw failure('Add at least one lesson to the batch.');
  if (lessons.length > 50) throw failure('Save at most 50 timetable lessons in one batch.');
  const version = assertReference(findById(state.timetableVersions || [], input.VersionId), 'Choose an active timetable version.');
  if (version.SessionId !== context.session?.SessionId || version.TermId !== context.term?.TermId) {
    throw failure('The timetable version belongs to another academic period.');
  }
  if (lower(version.Status) !== 'draft') throw failure('Only a draft timetable can be changed.', 409, 'ACADEMIC_TIMETABLE_LOCKED');
  const projectedEntries = (state.timetableEntries || []).filter(statusActive).slice();
  return lessons.map((lesson, index) => {
    try {
      if (!lesson || typeof lesson !== 'object' || Array.isArray(lesson) || clean(lesson.EntryId || lesson.RecordId)) {
        throw failure('Batch lessons must be new entries. Edit saved lessons individually.');
      }
      const entryId = academicId('timetable-entry', version.VersionId, globalThis.crypto.randomUUID());
      const record = {
        ...normalizeAcademicTimetableEntry(lesson, version),
        GeneratorLocked: lesson.GeneratorLocked === true || lower(lesson.GeneratorLocked) === 'yes',
        RecordId: entryId, EntryId: entryId, VersionId: version.VersionId,
        SessionId: context.session.SessionId, TermId: context.term.TermId,
        BranchId: context.scope.branchId, SchoolSection: context.scope.section,
        Status: 'Active'
      };
      const schoolClass = assertReference(findById(state.classes || [], record.ClassId), 'Choose an active class.');
      const arm = assertReference(findById(state.arms || [], record.ArmId), 'Choose an active classroom arm.');
      if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
      assertReference(findById(state.subjects || [], record.SubjectId), 'Choose an active subject.');
      if (!academicSubjectTeacherAllocation(state, record)) {
        throw failure('Assign this teacher to the selected subject and classroom before scheduling the lesson.');
      }
      const conflicts = academicTimetableConflicts(record, projectedEntries);
      if (conflicts.length) {
        const types = [...new Set(conflicts.map((row) => row.Type))].join(', ').toLowerCase();
        throw failure(`Resolve the ${types} timetable conflict before saving.`, 409, 'ACADEMIC_TIMETABLE_CONFLICT');
      }
      assertAcademicTeacherScheduleRules(state, record, projectedEntries);
      if (version.GenerationRules) validateAcademicGeneratedEntries(buildAcademicGenerationProblem(state, version, { includeTasks: false }),
        [...projectedEntries.filter((row) => row.VersionId === version.VersionId), record]);
      projectedEntries.push(record);
      return record;
    } catch (error) {
      throw failure(`Lesson ${index + 1}: ${clean(error?.message || error)}`, Number(error?.status) || 400, clean(error?.code));
    }
  });
}

export async function bulkSaveAcademicTimetableEntries(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const records = academicTimetableBatchPlan(context.state, input, context);
  const timestamp = nowIso();
  const writes = records.flatMap((record) => {
    const saved = { ...record, CreatedAt: timestamp, CreatedBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user) };
    return [
      { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries, documentId: record.EntryId, data: withoutMetadata(saved), exists: false },
      auditWrite(user, 'CREATE', 'timetableEntry', saved, `${record.DayCode} ${record.PeriodCodes.join(', ')}; batch of ${records.length}`)
    ];
  });
  writes.push(academicTimetableMutationGuard(findById(context.state.timetableVersions, input.VersionId), user));
  await commitAcademicBatch(env, writes, 'The timetable changed while this batch was being saved. Reload and review the lessons before trying again.');
  return academicOperationalResponse(env, user, input, context.scope,
    `${records.length} timetable lesson${records.length === 1 ? '' : 's'} saved without conflicts.`);
}

export async function deleteAcademicTimetableEntry(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state } = context;
  const existing = findById(state.timetableEntries, input.EntryId || input.RecordId);
  if (!existing) throw failure('The timetable lesson was not found.', 404);
  const version = findById(state.timetableVersions, existing.VersionId);
  if (!version || lower(version.Status) !== 'draft') throw failure('Only lessons in a draft timetable can be deleted.', 409);
  const revisionToken = clean(input.RevisionToken);
  if (!revisionToken || revisionToken !== clean(existing.__updateTime)) throw failure('This timetable lesson changed after it was loaded. Reload and try again.', 409);
  await commitAcademicBatch(env, [
    academicTimetableMutationGuard(version, user),
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableEntries, documentId: existing.EntryId, operation: 'delete', updateTime: revisionToken },
    auditWrite(user, 'DELETE', 'timetableEntry', existing, `${existing.DayCode} ${existing.PeriodCodes?.join(', ') || ''}`)
  ], 'This timetable lesson changed while it was being deleted. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'Timetable lesson deleted.');
}

function academicIsoWeekdayCode(value) {
  const date = new Date(`${clean(value)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? '' : ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][date.getUTCDay()];
}

export async function saveAcademicTimetableSubstitution(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state, session, term } = context;
  const lesson = assertReference(findById(state.timetableEntries, input.TimetableEntryId), 'Choose a published timetable lesson.');
  const version = findById(state.timetableVersions, lesson.VersionId);
  if (!version || lower(version.Status) !== 'published') throw failure('Teacher substitutions can be scheduled only for a published timetable.');
  const substitutionDate = dateValue(input.SubstitutionDate, 'substitution date');
  if (substitutionDate < term.StartDate || substitutionDate > term.EndDate) throw failure('The substitution date must fall within the selected term.');
  const weekday = academicIsoWeekdayCode(substitutionDate);
  if (/^(SUN|MON|TUE|WED|THU|FRI|SAT)$/.test(clean(lesson.DayCode).toUpperCase()) && weekday !== clean(lesson.DayCode).toUpperCase()) {
    throw failure(`The selected lesson runs on ${lesson.DayCode}, but ${substitutionDate} is ${weekday}.`);
  }
  const substituteUsername = lower(input.SubstituteTeacherUsername);
  if (!substituteUsername) throw failure('Choose the substitute teacher.');
  if (substituteUsername === lower(lesson.TeacherUsername)) throw failure('Choose a different teacher for this substitution.');
  const people = await loadPeople(env, user, scope);
  const substitute = people.staff.find((row) => lower(row.Username || row.username || row.__id) === substituteUsername);
  if (!substitute) throw failure('The substitute teacher was not found in this branch.');
  const qualified = state.teacherAllocations.some((row) => statusActive(row)
    && row.SessionId === session.SessionId && row.TermId === term.TermId
    && lower(row.AllocationRole) === 'subject teacher' && row.SubjectId === lesson.SubjectId
    && lower(row.TeacherUsername) === substituteUsername);
  if (!qualified) throw failure('Assign this subject to the substitute teacher in the selected term before scheduling the substitution.');
  const candidate = { ...lesson, TeacherUsername: substituteUsername };
  const substitutionId = academicId('timetable-substitution', scope.branchId, scope.section, session.SessionId, term.TermId, substitutionDate, lesson.EntryId);
  const requestedExisting = clean(input.SubstitutionId || input.RecordId)
    ? findById(state.timetableSubstitutions, input.SubstitutionId || input.RecordId) : null;
  if (clean(input.SubstitutionId || input.RecordId) && !requestedExisting) throw failure('The teacher substitution being edited was not found.', 404);
  if (requestedExisting && lower(requestedExisting.Status) !== 'scheduled') throw failure('Only a scheduled teacher substitution can be edited.', 409);
  const conflicts = academicTimetableConflicts(candidate, state.timetableEntries.filter((row) => statusActive(row) && row.VersionId === version.VersionId));
  const teacherConflict = conflicts.find((row) => row.Type === 'Teacher');
  if (teacherConflict) throw failure('The substitute teacher already has another lesson during this period.', 409, 'ACADEMIC_TIMETABLE_CONFLICT');
  const occupied = new Set(lesson.PeriodCodes || []);
  const substitutionConflict = state.timetableSubstitutions.some((row) => lower(row.Status) === 'scheduled'
    && ![substitutionId, requestedExisting?.SubstitutionId].includes(row.SubstitutionId) && row.SubstitutionDate === substitutionDate
    && lower(row.SubstituteTeacherUsername) === substituteUsername
    && (row.PeriodCodes || []).some((periodCode) => occupied.has(periodCode)));
  if (substitutionConflict) throw failure('The substitute teacher already has another substitution during this period.', 409, 'ACADEMIC_TIMETABLE_CONFLICT');
  assertAcademicTeacherScheduleRules(state, candidate);
  const reason = clean(input.Reason).slice(0, 500);
  if (!reason) throw failure('Enter the approved reason for this teacher substitution.');
  const existing = findById(state.timetableSubstitutions, substitutionId);
  if (existing && requestedExisting && existing.SubstitutionId !== requestedExisting.SubstitutionId) {
    throw failure('Another substitution is already scheduled for this lesson and date.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const previous = requestedExisting || existing;
  const timestamp = nowIso();
  const record = {
    ...(previous || {}), RecordId: substitutionId, SubstitutionId: substitutionId,
    SessionId: session.SessionId, TermId: term.TermId, VersionId: version.VersionId,
    TimetableEntryId: lesson.EntryId, SubstitutionDate: substitutionDate,
    OriginalTeacherUsername: lesson.TeacherUsername, SubstituteTeacherUsername: substituteUsername,
    ClassId: lesson.ClassId, ArmId: lesson.ArmId, SubjectId: lesson.SubjectId,
    DayCode: lesson.DayCode, PeriodCodes: lesson.PeriodCodes || [], Reason: reason, Status: 'Scheduled',
    BranchId: scope.branchId, SchoolSection: scope.section,
    CreatedAt: clean(previous?.CreatedAt) || timestamp, CreatedBy: clean(previous?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  const relocating = previous && previous.SubstitutionId !== substitutionId;
  await commitAcademicBatch(env, [
    ...(relocating ? [{ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableSubstitutions,
      documentId: previous.SubstitutionId, operation: 'delete', updateTime: clean(input.RevisionToken) }] : []),
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableSubstitutions, documentId: substitutionId,
      data: withoutMetadata(record), ...(relocating ? { exists: false } : writePrecondition(existing, input.RevisionToken)) },
    auditWrite(user, previous ? 'UPDATE_SUBSTITUTION' : 'CREATE_SUBSTITUTION', 'timetableSubstitution', record, reason)
  ], 'This teacher substitution changed while it was being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'Teacher substitution scheduled and conflict-checked online.');
}

export async function cancelAcademicTimetableSubstitution(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables');
  const { scope, state } = context;
  const existing = findById(state.timetableSubstitutions, input.SubstitutionId || input.RecordId);
  if (!existing || lower(existing.Status) !== 'scheduled') throw failure('The scheduled teacher substitution was not found.', 404);
  const reason = clean(input.Reason).slice(0, 500);
  if (!reason) throw failure('Enter the reason for cancelling this substitution.');
  const timestamp = nowIso();
  const updated = {
    ...existing, Status: 'Cancelled', CancellationReason: reason,
    CancelledAt: timestamp, CancelledBy: actorName(user), UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableSubstitutions, documentId: existing.SubstitutionId,
      data: withoutMetadata(updated), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, 'CANCEL_SUBSTITUTION', 'timetableSubstitution', updated, reason)
  ], 'This teacher substitution changed while it was being cancelled. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, 'Teacher substitution cancelled.');
}

export async function changeAcademicTimetableVersionStatus(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canPublishTimetables');
  const { scope, state, session, term } = context;
  const version = findById(state.timetableVersions, input.VersionId || input.RecordId);
  if (!version || version.SessionId !== session.SessionId || version.TermId !== term.TermId) throw failure('The timetable version was not found.', 404);
  const requested = oneOf(input.Status, ACADEMIC_TIMETABLE_VERSION_STATUSES, '');
  const transitions = { draft: ['Approved'], approved: ['Published', 'Draft'], published: ['Withdrawn'], withdrawn: [] };
  if (!(transitions[lower(version.Status)] || []).includes(requested)) throw failure(`A ${version.Status} timetable cannot move to ${requested || 'that status'}.`, 409);
  const entries = state.timetableEntries.filter((row) => row.VersionId === version.VersionId && statusActive(row));
  if (['Approved', 'Published'].includes(requested) && !entries.length) throw failure('Add at least one lesson before approving or publishing this timetable.');
  if (['Approved', 'Published'].includes(requested)) assertAcademicTimetableVersionLessons(state, version, entries);
  const reason = clean(input.Reason).slice(0, 500);
  if (requested === 'Withdrawn' && !reason) throw failure('Enter the reason for withdrawing this timetable.');
  const timestamp = nowIso();
  const updated = {
    ...version, Status: requested, UpdatedAt: timestamp, UpdatedBy: actorName(user),
    ...(requested === 'Approved' ? { ApprovedAt: timestamp, ApprovedBy: actorName(user) } : {}),
    ...(requested === 'Published' ? { PublishedAt: timestamp, PublishedBy: actorName(user) } : {}),
    ...(requested === 'Withdrawn' ? { WithdrawnAt: timestamp, WithdrawnBy: actorName(user), WithdrawalReason: reason } : {})
  };
  const writes = [{
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: version.VersionId,
    data: withoutMetadata(updated), ...writePrecondition(version, input.RevisionToken)
  }];
  if (requested === 'Published') {
    state.timetableVersions.filter((row) => row.VersionId !== version.VersionId
      && row.SessionId === session.SessionId && row.TermId === term.TermId && lower(row.Status) === 'published').forEach((row) => {
      writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.timetableVersions, documentId: row.VersionId,
        data: withoutMetadata({ ...row, Status: 'Withdrawn', WithdrawnAt: timestamp, WithdrawnBy: actorName(user), WithdrawalReason: 'Superseded by a newly published timetable.', UpdatedAt: timestamp, UpdatedBy: actorName(user) }), updateTime: row.__updateTime });
    });
  }
  writes.push(auditWrite(user, requested.toUpperCase(), 'timetableVersion', updated, reason || updated.Name));
  await commitAcademicBatch(env, writes, 'The timetable version changed while its status was being updated. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, `${version.Name} is now ${requested.toLowerCase()}.`);
}

function academicAttendanceAuthority(user, state, input, permissions) {
  if (permissions.canManageTimetables) return true;
  const username = actorUsername(user);
  const mode = oneOf(input.Mode, ACADEMIC_ATTENDANCE_MODES, 'Daily');
  if (mode === 'Period') {
    const entry = findById(state.timetableEntries, input.TimetableEntryId);
    const substitution = entry && state.timetableSubstitutions.some((row) => lower(row.Status) === 'scheduled'
      && row.TimetableEntryId === entry.EntryId && row.SubstitutionDate === clean(input.AttendanceDate)
      && lower(row.SubstituteTeacherUsername) === username);
    return Boolean(entry && entry.ClassId === input.ClassId && entry.ArmId === input.ArmId
      && (lower(entry.TeacherUsername) === username || substitution));
  }
  return state.teacherAllocations.some((row) => statusActive(row) && lower(row.TeacherUsername) === username
    && row.SessionId === input.SessionId && row.TermId === input.TermId && row.ClassId === input.ClassId
    && (!row.ArmId || row.ArmId === input.ArmId)
    && (mode === 'Daily'
      ? ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole))
      : lower(row.AllocationRole) === 'subject teacher' && row.SubjectId === input.SubjectId));
}

function academicParentContacts(student = {}) {
  const emails = uniqueIds([
    ...(Array.isArray(student.ParentEmails) ? student.ParentEmails : []),
    student.ParentEmail, student.VerificationEmail, student.Email,
    student.FatherEmail, student.MotherEmail, student.GuardianEmail
  ]).map(lower).filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  const accountRefs = uniqueIds([
    studentReference(student), student.AccountRef, student.AdmissionNo, student.ApplicationReference
  ]).map(lower).filter(Boolean);
  return { emails, accountRefs };
}

async function notifyAcademicAbsences(env, students = [], records = [], context = {}) {
  const byStudent = new Map(students.map((row) => [lower(studentReference(row)), row]));
  const uniqueRecords = new Map(records.filter((row) => lower(row.Status) === 'absent')
    .map((row) => [row.AttendanceId, row]));
  const results = await Promise.allSettled([...uniqueRecords.values()].map((record) => {
    const student = byStudent.get(lower(record.StudentRef)) || {};
    const contacts = academicParentContacts(student);
    const studentName = clean(student.DisplayName || student.ApplicantName || student.StudentName || record.StudentRef);
    const eventRevision = clean(record.MarkedAt || record.UpdatedAt || record.CreatedAt || record.AttendanceDate);
    return createNotification(env, {
      EventKey: `academic-absence:${record.AttendanceId}:${eventRevision}`,
      Type: 'Student absence', Category: 'Attendance', Audience: 'Parent', Channels: ['InApp', 'Push'],
      TargetEmails: contacts.emails, TargetAccountRefs: contacts.accountRefs,
      Title: `${studentName} was marked absent`,
      Message: `${studentName} was marked absent on ${record.AttendanceDate} in the ${record.Mode || 'Daily'} attendance register. Contact the school if this needs correction.`,
      ActionUrl: 'parent-dashboard.html?section=academics', RecordType: 'studentAttendance', RecordId: record.AttendanceId,
      BranchId: context.scope?.branchId || record.BranchId, SchoolSection: context.scope?.section || record.SchoolSection,
      ActorType: 'Staff', ActorId: context.actorUsername || record.MarkedByUsername || 'Academic Management',
      CreatedBy: context.actorName || record.MarkedBy || 'Academic Management'
    });
  }));
  return results.filter((result) => result.status === 'fulfilled' && result.value?.created).length;
}

export async function saveAcademicStudentAttendance(env, user = {}, input = {}) {
  // Keep every mode for the selected day so legacy entries and corrections
  // remain visible without loading attendance for the entire branch.
  const context = await academicOperationalContext(env, user, input, 'canMarkAttendance', {
    scoreReadScope: {WorkspaceRead:true, SessionId:input.SessionId, TermId:input.TermId,
      ClassId:input.ClassId, ArmId:input.ArmId, AttendanceDate:input.AttendanceDate}
  });
  const { permissions, scope, state, session, term } = context;
  const attendanceDate = clean(input.AttendanceDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate)) throw failure('Choose a valid attendance date.');
  if (attendanceDate < term.StartDate || attendanceDate > term.EndDate) throw failure('The attendance date must fall within the selected term.');
  const calendar = state.schoolCalendars.find((row) => row.SessionId === session.SessionId && row.TermId === term.TermId);
  if (calendar && !schoolCalendarDayIsOpen(calendar, attendanceDate)) {
    const reason = (calendar.Exceptions || []).find((row) => row.Date === attendanceDate)?.Reason;
    throw failure(`${attendanceDate} is a closed school day${reason ? ` (${reason})` : ''}. Change the school calendar before marking attendance.`,
      409, 'ACADEMIC_SCHOOL_CLOSED');
  }
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  const arm = assertReference(findById(state.arms, input.ArmId), 'Choose an active classroom arm.');
  if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
  const mode = oneOf(input.Mode, ACADEMIC_ATTENDANCE_MODES, 'Daily');
  const cutoff = registerLastDay(term, arm.ArmId);
  if (mode === 'Daily' && cutoff && attendanceDate > cutoff) throw failure(`The daily register closed on ${cutoff}. Choose an earlier day or ask an administrator to reopen it.`, 409);
  if (mode === 'Daily' && cutoff && !calendar && !schoolCalendarDayIsOpen(null, attendanceDate)) throw failure('This date falls outside the school week.', 409);
  const authorityInput = { ...input, Mode: mode, SessionId: session.SessionId, TermId: term.TermId, ClassId: schoolClass.ClassId, ArmId: arm.ArmId };
  if (!academicAttendanceAuthority(user, state, authorityInput, permissions)) {
    throw failure('Only an allocated form, assistant or subject teacher may mark this register.', 403, 'ACADEMIC_ATTENDANCE_FORBIDDEN');
  }
  if (mode === 'Subject') assertReference(findById(state.subjects, input.SubjectId), 'Choose the subject for this attendance register.');
  if (mode === 'Period') {
    const lesson = findById(state.timetableEntries, input.TimetableEntryId);
    const version = lesson ? findById(state.timetableVersions, lesson.VersionId) : null;
    if (!lesson || !version || lower(version.Status) !== 'published') throw failure('Choose a lesson from the published timetable.');
  }
  const rosterProfiles = new Map();
  const memberships = await academicOperationalStudentRoster(env, scope, state, state.studentMemberships.filter((row) => statusActive(row)
    && row.SessionId === session.SessionId && row.TermId === term.TermId && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId), rosterProfiles);
  const attendanceRows = normalizeAcademicAttendanceEntries(input.Entries, memberships.map((row) => row.StudentRef));
  const correctionReason = clean(input.CorrectionReason).slice(0, 500);
  const registerDiscriminator = mode === 'Period' ? clean(input.TimetableEntryId) : mode === 'Subject' ? clean(input.SubjectId) : 'daily';
  const registerId = academicId('attendance-register', scope.branchId, scope.section, session.SessionId, term.TermId, attendanceDate, schoolClass.ClassId, arm.ArmId, mode, registerDiscriminator);
  const timestamp = nowIso();
  const writes = [];
  let created = 0;
  let corrected = 0;
  let requested = 0;
  const absentRecords = [];
  for (const row of attendanceRows) {
    const identity = {
      BranchId: scope.branchId, SchoolSection: scope.section,
      SessionId: session.SessionId, TermId: term.TermId, AttendanceDate: attendanceDate,
      ClassId: schoolClass.ClassId, ArmId: arm.ArmId, Mode: mode,
      SubjectId: mode === 'Subject' ? clean(input.SubjectId) : '',
      TimetableEntryId: mode === 'Period' ? clean(input.TimetableEntryId) : '', StudentRef: row.StudentRef
    };
    const newAttendanceId = await academicAttendanceId(identity);
    const existing = findExistingAttendance(state.studentAttendance, identity, newAttendanceId);
    const attendanceId = existing ? recordId(existing) : newAttendanceId;
    if (existing && existing.Status === row.Status && Number(existing.MinutesLate || 0) === row.MinutesLate && clean(existing.Note) === row.Note) {
      if (lower(existing.Status) === 'absent') absentRecords.push(existing);
      continue;
    }
    const record = {
      ...(existing || {}), RecordId: attendanceId, AttendanceId: attendanceId, RegisterId: registerId,
      SessionId: session.SessionId, TermId: term.TermId, AttendanceDate: attendanceDate,
      ClassId: schoolClass.ClassId, ArmId: arm.ArmId, Mode: mode,
      SubjectId: mode === 'Subject' ? clean(input.SubjectId) : '',
      TimetableEntryId: mode === 'Period' ? clean(input.TimetableEntryId) : '',
      StudentRef: row.StudentRef, Status: row.Status, MinutesLate: row.MinutesLate, Note: row.Note,
      BranchId: scope.branchId, SchoolSection: scope.section,
      CreatedAt: clean(existing?.CreatedAt) || timestamp, CreatedBy: clean(existing?.CreatedBy) || actorName(user),
      MarkedAt: timestamp, MarkedBy: actorName(user), MarkedByUsername: actorUsername(user), MarkedByRole: clean(user.role || user.Role),
      UpdatedAt: timestamp, UpdatedBy: actorName(user)
    };
    if (existing && !permissions.canManageTimetables) {
      if (!correctionReason) throw failure(`Explain the correction requested for ${row.StudentRef}.`);
      const correctionId = academicId('attendance-correction', attendanceId, globalThis.crypto.randomUUID());
      const correction = {
        RecordId: correctionId, CorrectionId: correctionId, AttendanceId: attendanceId,
        AttendanceRevision: clean(existing.__updateTime), PreviousStatus: existing.Status, ProposedStatus: row.Status,
        ProposedMinutesLate: row.MinutesLate, ProposedNote: row.Note, Reason: correctionReason, Status: 'Pending',
        SessionId: session.SessionId, TermId: term.TermId, AttendanceDate: attendanceDate,
        ClassId: schoolClass.ClassId, ArmId: arm.ArmId, StudentRef: row.StudentRef,
        Mode: mode, SubjectId: identity.SubjectId, TimetableEntryId: identity.TimetableEntryId,
        BranchId: scope.branchId, SchoolSection: scope.section,
        RequestedAt: timestamp, RequestedBy: actorName(user), RequestedByUsername: actorUsername(user), RequestedByRole: clean(user.role || user.Role)
      };
      writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.attendanceCorrections, documentId: correctionId, data: withoutMetadata(correction), exists: false });
      writes.push(auditWrite(user, 'REQUEST_CORRECTION', 'studentAttendance', correction, correctionReason));
      requested += 1;
      continue;
    }
    if (existing && !correctionReason) throw failure(`Enter a correction reason before changing ${row.StudentRef}.`);
    writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentAttendance, documentId: attendanceId, data: withoutMetadata({
      ...record, ...(existing ? { CorrectedAt: timestamp, CorrectedBy: actorName(user), CorrectionReason: correctionReason } : {})
    }), ...writePrecondition(existing, existing ? input.RevisionTokens?.[attendanceId] || existing.__updateTime : '') });
    writes.push(auditWrite(user, existing ? 'CORRECT' : 'MARK', 'studentAttendance', record,
      existing ? `${existing.Status} -> ${record.Status}: ${correctionReason}` : record.Status, '',
      {before:existing, after:record, fields:['Status','MinutesLate','Note']}));
    if (lower(record.Status) === 'absent') absentRecords.push(record);
    if (existing) corrected += 1; else created += 1;
  }
  // A register opened before an arm transfer must not create new attendance in
  // the old classroom after the transfer has committed.
  writes.push(...academicScoreMembershipGuards(state, writes.filter(write => [
    ACADEMIC_MANAGEMENT_COLLECTIONS.studentAttendance, ACADEMIC_MANAGEMENT_COLLECTIONS.attendanceCorrections
  ].includes(write.collectionPath)).map(write => write.data)));
  if (writes.length) await commitAcademicSubmission(env, context, user, {
    ...input, SubjectId: mode === 'Subject' ? clean(input.SubjectId) : ''
  }, 'attendance', writes);
  let absenceNotifications = 0;
  if (absentRecords.length) {
    absenceNotifications = await notifyAcademicAbsences(env, [...rosterProfiles.values()].filter(Boolean), absentRecords, {
      scope, actorName: actorName(user), actorUsername: actorUsername(user)
    }).catch(() => 0);
  }
  const summary = academicAttendanceSummary(attendanceRows);
  const message = requested
    ? `Attendance saved; ${requested} correction request${requested === 1 ? '' : 's'} sent for approval.`
    : `Attendance saved: ${summary.Present} present, ${summary.Absent} absent, ${summary.Late} late${corrected ? `; ${corrected} corrected` : ''}${absenceNotifications ? `; ${absenceNotifications} new parent absence notification${absenceNotifications === 1 ? '' : 's'}` : ''}.`;
  return academicOperationalResponse(env, user, input, scope, message);
}

export async function decideAcademicAttendanceCorrection(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManageTimetables', {
    stateKeys: ACADEMIC_ATTENDANCE_STATE_KEYS, view: 'attendance'
  });
  const { scope, state } = context;
  const correction = findById(state.attendanceCorrections, input.CorrectionId || input.RecordId);
  if (!correction || lower(correction.Status) !== 'pending') throw failure('The pending attendance correction was not found.', 404);
  const decision = oneOf(input.Decision, ['Approved', 'Rejected'], '');
  if (!decision) throw failure('Choose Approved or Rejected.');
  const reason = clean(input.Reason).slice(0, 500);
  if (!reason) throw failure('Enter the decision reason.');
  const existing = findById(state.studentAttendance, correction.AttendanceId);
  if (!existing) throw failure('The original attendance record was not found.', 409);
  const lastDay = registerLastDay(findById(state.terms || [], existing.TermId), existing.ArmId);
  if (decision === 'Approved' && existing.Mode === 'Daily' && lastDay && existing.AttendanceDate > lastDay) {
    throw failure('Reopen the daily register before approving a correction after its last day.', 409);
  }
  if (decision === 'Approved' && !attendanceCorrectionMatches(correction, existing)) {
    throw failure('This correction refers to a different attendance day or register. Reject it and mark the intended day separately; the original history is unchanged.', 409, 'ACADEMIC_ATTENDANCE_REGISTER_MISMATCH');
  }
  if (decision === 'Approved' && clean(existing.__updateTime) !== clean(correction.AttendanceRevision)
    && correction.AttendanceTransferState !== academicCarriedScoreSnapshot(withoutMetadata(existing))) {
    throw failure('The attendance record changed after this correction was requested. Reject it and review the latest record.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const timestamp = nowIso();
  const decided = {
    ...correction, Status: decision, DecisionReason: reason, DecidedAt: timestamp,
    DecidedBy: actorName(user), DecidedByUsername: actorUsername(user), DecidedByRole: clean(user.role || user.Role)
  };
  const writes = [{
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.attendanceCorrections, documentId: correction.CorrectionId,
    data: withoutMetadata(decided), ...writePrecondition(correction, input.RevisionToken)
  }];
  if (decision === 'Approved') {
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentAttendance, documentId: existing.AttendanceId,
      data: withoutMetadata({ ...existing, Status: correction.ProposedStatus, MinutesLate: correction.ProposedMinutesLate,
        Note: correction.ProposedNote, CorrectedAt: timestamp, CorrectedBy: actorName(user), CorrectionReason: correction.Reason,
        UpdatedAt: timestamp, UpdatedBy: actorName(user) }), updateTime: existing.__updateTime
    });
  }
  writes.push(auditWrite(user, decision === 'Approved' ? 'APPROVE_CORRECTION' : 'REJECT_CORRECTION', 'studentAttendance', decided, reason, '',
    decision === 'Approved' ? {before:existing, after:writes[1].data, fields:['Status','MinutesLate','Note']}
      : {before:correction, after:decided, fields:['Status']}));
  await commitAcademicBatch(env, writes, 'The attendance correction changed while it was being decided. Reload and try again.');
  let absenceNotifications = 0;
  if (decision === 'Approved' && lower(correction.ProposedStatus) === 'absent') {
    const people = await loadPeople(env, user, scope).catch(() => ({ students: [] }));
    absenceNotifications = await notifyAcademicAbsences(env, people.students || [], [{
      ...existing, Status: 'Absent', MinutesLate: correction.ProposedMinutesLate, Note: correction.ProposedNote,
      MarkedAt: timestamp, UpdatedAt: timestamp
    }], { scope, actorName: actorName(user), actorUsername: actorUsername(user) }).catch(() => 0);
  }
  return academicOperationalResponse(env, user, input, scope,
    `Attendance correction ${decision.toLowerCase()}${absenceNotifications ? '; the parent was notified of the approved absence' : ''}.`);
}

async function academicAssessmentFingerprint(scheme = {}) {
  const material = JSON.stringify({ Components: scheme.Components || [], GradeBands: scheme.GradeBands || [] });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return `assessment-${[...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('').slice(0, 32)}`;
}

async function academicResultPolicyFingerprint(policy = {}) {
  const material = JSON.stringify(normalizeAcademicPolicy(policy));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return `result-policy-${[...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('').slice(0, 32)}`;
}

async function academicResultReference(resultId) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean(resultId)));
  return `TR-${[...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('').slice(0, 16).toUpperCase()}`;
}

async function academicAssessmentForPeriod(env, scope, session, term, { required = true, schoolClass, subjectId = '', activeEntries } = {}) {
  const scopeChain = academicPolicyScopeChain({
    BranchId: scope.branchId, SectionId: scope.section, ClassId: schoolClass?.ClassId, SchoolClass: schoolClass, SubjectId: subjectId
  });
  const view = await loadAcademicPolicyView(env, {
    scope: scopeChain.at(-1),
    scopeChain,
    period: { Session: session.Name, Term: term.Name }, activeEntries
  });
  const sourceRevisionIds = (view.Sources || []).map((row) => clean(row.RevisionId)).filter(Boolean);
  const scheme = academicAssessmentScheme(view.ActivePolicy);
  scheme.MidTerm = normalizeAcademicPolicy(view.ActivePolicy || {}).MidTerm;
  if (sourceRevisionIds.length) {
    scheme.RevisionId = await academicAssessmentFingerprint(scheme);
    scheme.SourceRevisionIds = sourceRevisionIds;
  } else {
    scheme.Ready = false;
    scheme.Issues = [...scheme.Issues, 'Activate the assessment and grading policy for this academic period.'];
  }
  if (required && !scheme.Ready) {
    throw failure(scheme.Issues[0] || 'Configure and activate the assessment and grading policy first.', 409, 'ACADEMIC_ASSESSMENT_SCHEME_REQUIRED');
  }
  return scheme;
}

function academicScoreSheetId(scope, sessionId, termId, classId, armId, subjectId) {
  if (!clean(armId)) return academicId('class-score-sheet', scope.branchId, scope.section, sessionId, termId, classId, subjectId);
  return academicId('score-sheet', scope.branchId, scope.section, sessionId, termId, classId, armId, subjectId);
}

function academicScoreChildId(prefix, sheetId, suffix) {
  // SheetId is already a composite identity. safeScopeId truncates at 80
  // characters and loses its subject/arm suffix, colliding across scorebooks.
  const parts = [prefix, sheetId, suffix].map(value => clean(value).toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, ''));
  const id = parts.join('__');
  if (parts.some(part => !part) || id.length > 1400) {
    throw failure('The score record identity is invalid.', 409, 'ACADEMIC_SCORE_IDENTITY_INVALID');
  }
  return id;
}

function academicStudentScoreId(sheetId, studentRef) {
  return academicScoreChildId('student-score', sheetId, studentRef);
}

function academicExistingStudentScore(scores, sheetId, studentRef) {
  // Keep legacy IDs in place ONLY for their actual sheet/student. Never merge
  // another subject's marks, locks or attempt provenance through a colliding ID.
  const matches = scores.filter(row => row.SheetId === sheetId
    && lower(row.StudentRef) === lower(studentRef));
  if (matches.length > 1) throw failure('Duplicate score records require review; no marks were changed.',
    409, 'ACADEMIC_SCORE_IDENTITY_AMBIGUOUS');
  const previous = matches[0] || null;
  const ScoreId = previous?.ScoreId || academicStudentScoreId(sheetId, studentRef);
  const occupied = findById(scores, ScoreId);
  if (occupied && occupied !== previous) throw failure('A score record identity belongs to another scorebook; no marks were changed.',
    409, 'ACADEMIC_SCORE_IDENTITY_CONFLICT');
  return { ScoreId, previous };
}

function academicScoreRoster(state, candidate) {
  return state.studentMemberships.filter((row) => statusActive(row)
    && row.SessionId === candidate.SessionId && row.TermId === candidate.TermId
    && row.ClassId === candidate.ClassId && clean(row.ArmId) === clean(candidate.ArmId)
    && (row.SubjectIds || []).includes(candidate.SubjectId));
}

async function academicOperationalStudentRoster(env, scope, state, memberships, cache = null) {
  const profiles = cache || new Map();
  const key = ref => `${scope.branchId}|${scope.section}|${lower(ref)}`;
  const missing = memberships.filter(row => !profiles.has(key(row.StudentRef)));
  if (missing.length) {
    const rows = await academicResultBatchRecipients(env, scope, missing);
    for (const membership of missing) profiles.set(key(membership.StudentRef), null);
    for (const row of rows) profiles.set(key(studentReference(row)), row);
  }
  return activeAcademicStudentRoster(memberships, [...profiles.values()].filter(Boolean), state);
}

export function academicScoreTeacherAllocations(state, candidate, options = {}) {
  const classWideSubjectAuthority = options.classWideSubjectAuthority === true;
  return state.teacherAllocations.filter((row) => statusActive(row)
    && row.SessionId === candidate.SessionId && row.TermId === candidate.TermId
    && lower(row.AllocationRole) === 'subject teacher'
    && row.ClassId === candidate.ClassId
    && (classWideSubjectAuthority || !row.ArmId || row.ArmId === candidate.ArmId)
    && row.SubjectId === candidate.SubjectId);
}

export function assertAcademicScoreSheetAuthority(user, permissions, state, candidate, existing = null, options = {}) {
  const allocations = academicScoreTeacherAllocations(state, candidate, options);
  if (!allocations.length) {
    const target = options.classWideSubjectAuthority ? 'class and subject' : 'classroom and subject';
    throw failure(`Assign a subject teacher to this ${target} before opening its scorebook.`, 409, 'ACADEMIC_SCORE_TEACHER_REQUIRED');
  }
  const username = actorUsername(user);
  // The captured sheet teacher is provenance, not a permanent access grant.
  // A replacement teacher must use their CURRENT allocation; a former teacher
  // must not retain access through an old sheet or a supplied username.
  const requestedTeacher = permissions.teacherView ? username : lower(candidate.TeacherUsername);
  let allocation = allocations.find((row) => !requestedTeacher || lower(row.TeacherUsername) === requestedTeacher);
  if (!allocation && existing && !permissions.teacherView
      && requestedTeacher === lower(existing.TeacherUsername)) {
    // Desktop workflow actions can still send the historical sheet teacher.
    // Managers may act through a current allocation without rewriting history.
    allocation = allocations[0];
  }
  if (!allocation) throw failure('The selected teacher is not allocated to this subject and classroom.', 403, 'ACADEMIC_SCORE_ALLOCATION_FORBIDDEN');
  if (permissions.teacherView && lower(allocation.TeacherUsername) !== username) {
    throw failure('Teachers may enter scores only for their own allocated subjects and classrooms.', 403, 'ACADEMIC_SCORE_ALLOCATION_FORBIDDEN');
  }
  return allocation;
}

async function academicScoreSheetContext(env, user, input, capability = 'canEnterScores', stateKeys = ACADEMIC_SCOREBOOK_STATE_KEYS, options = {}) {
  const context = await academicOperationalContext(env, user, input, capability, {
    stateKeys,
    scoreReadScope: { ...(options.workspaceRead ? {WorkspaceRead:true} : {}), ClassId: input.ClassId, SubjectId: input.SubjectId,
      SessionId: input.SessionId, TermId: input.TermId }
  });
  const { permissions, scope, state, session, term } = context;
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  const classOnly = options.allowUnassignedCbt === true && !clean(input.ArmId) && permissions.canReviewScores;
  const arm = classOnly ? { ArmId: '', ClassId: schoolClass.ClassId, Name: 'Unassigned (class only)' }
    : assertReference(findById(state.arms, input.ArmId), 'Choose an active classroom arm.');
  const subject = assertReference(findById(state.subjects, input.SubjectId), 'Choose an active subject.');
  if (subject.AssessmentCategory === 'TimetableOnly') {
    throw failure('This subject is timetable-only and does not accept scores.', 409, 'ACADEMIC_SUBJECT_NOT_ASSESSED');
  }
  if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
  if (schoolClass.SchoolSection !== scope.section || subject.SchoolSection !== scope.section) {
    throw failure('The selected scorebook belongs to another school section.', 403, 'ACADEMIC_SECTION_FORBIDDEN');
  }
  const candidate = {
    SessionId: session.SessionId, TermId: term.TermId, ClassId: schoolClass.ClassId,
    ArmId: arm.ArmId, SubjectId: subject.SubjectId, TeacherUsername: lower(input.TeacherUsername)
  };
  const SheetId = academicScoreSheetId(scope, session.SessionId, term.TermId, schoolClass.ClassId, arm.ArmId, subject.SubjectId);
  const existing = findById(state.scoreSheets, input.SheetId || SheetId);
  if (input.SheetId && !existing) throw failure('The selected score sheet was not found.', 404);
  if (existing && existing.SheetId !== SheetId) throw failure('The selected score sheet belongs to another classroom, subject or period.', 403);
  const cbtReviewer = options.allowUnassignedCbt === true && permissions.canReviewScores;
  const allocations = cbtReviewer ? academicScoreTeacherAllocations(state, candidate, options) : [];
  const allocation = cbtReviewer ? (allocations.find(row => lower(row.TeacherUsername) === candidate.TeacherUsername)
    || allocations[0] || { TeacherUsername: existing?.TeacherUsername || candidate.TeacherUsername || actorUsername(user) })
    : assertAcademicScoreSheetAuthority(user, permissions, state, candidate, existing, options);
  // Submitted built-in CBT evidence is not lost because subject choices or
  // downloaded arm lists changed after the sitting. Class membership is still
  // verified in this branch/period, and existing marks are protected per cell.
  const candidates = options.allowUnassignedCbt === true ? state.studentMemberships.filter(row => statusActive(row)
    && row.SessionId === candidate.SessionId && row.TermId === candidate.TermId
    && row.ClassId === candidate.ClassId && (!candidate.ArmId || clean(row.ArmId) === candidate.ArmId))
    : academicScoreRoster(state, candidate);
  const roster = await academicOperationalStudentRoster(env, scope, state, candidates, options.rosterProfiles);
  if (!roster.length && existing && schoolClass.SchoolStage==='junior-secondary' && !candidates.length) {
    throw failure(`No current pupil allocation for ${schoolClass.Name} / ${subject.Name}. Saved marks are preserved. Check Class subjects → Junior curriculum for this term, restore the subject if applicable, then reload the scorebook.`,409,'ACADEMIC_JUNIOR_SUBJECT_INACTIVE');
  }
  if (!roster.length) throw failure('No students in this classroom are allocated to the selected subject.', 409, 'ACADEMIC_SCORE_ROSTER_EMPTY');
  let scheme;
  if (existing) {
    scheme = academicAssessmentScheme({ Assessment: {
      Components: existing.AssessmentComponents || [], GradeBands: existing.GradeBands || []
    } }, { RevisionId: existing.AssessmentRevisionId });
    scheme.SourceRevisionIds = existing.AssessmentSourceRevisionIds || [];
    if (!scheme.Ready || !scheme.RevisionId) {
      throw failure('This score sheet has an invalid historical assessment snapshot. An academic administrator must review it before scores can change.', 409, 'ACADEMIC_SCORE_SNAPSHOT_INVALID');
    }
  } else {
    scheme = await academicAssessmentForPeriod(env, scope, session, term, {
      schoolClass, subjectId: subject.SubjectId
    });
  }
  const snapshotScheme = scheme;
  const activeScheme = existing ? await academicAssessmentForPeriod(env, scope, session, term, {
    required: false, schoolClass, subjectId: subject.SubjectId
  }) : scheme;
  scheme = academicEffectiveScoreSources(snapshotScheme, activeScheme);
  return { ...context, schoolClass, arm, subject, SheetId, existing, allocation, roster, scheme, snapshotScheme, activeScheme };
}

function academicScoreSheetRecord(context, existing, user, timestamp, updates = {}) {
  const { scope, session, term, schoolClass, arm, subject, SheetId, allocation, roster } = context;
  const scheme = context.snapshotScheme || context.scheme;
  return {
    ...(existing || {}), RecordId: SheetId, SheetId,
    SessionId: session.SessionId, TermId: term.TermId,
    ClassId: schoolClass.ClassId, ArmId: arm.ArmId, SubjectId: subject.SubjectId,
    TeacherUsername: lower(existing?.TeacherUsername || allocation.TeacherUsername),
    AssessmentRevisionId: scheme.RevisionId,
    AssessmentSourceRevisionIds: scheme.SourceRevisionIds || [],
    AssessmentComponents: scheme.Components,
    GradeBands: scheme.GradeBands,
    RosterCount: roster.length,
    Status: existing?.Status || 'Draft',
    ...(!arm.ArmId ? { ClassOnlyScorebook: true } : {}),
    BranchId: scope.branchId, SchoolSection: scope.section,
    CreatedAt: clean(existing?.CreatedAt) || timestamp,
    CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp, UpdatedBy: actorName(user),
    ...updates
  };
}

function academicScoreRowsInput(value) {
  let rows = value;
  if (typeof rows === 'string') {
    try { rows = JSON.parse(rows); } catch (_error) { rows = []; }
  }
  return Array.isArray(rows) ? rows : [];
}

export async function getAcademicClassroomScoreRegister(env, user = {}, input = {}) {
  requireCapability(user, 'canViewClassroomScores');
  const canViewAllClassrooms = academicManagementCapabilities(user).canViewClassScoreRegister;
  if (['SessionId', 'TermId', 'ClassId', 'ArmId'].some(field => !clean(input[field]))) {
    throw failure('Choose a classroom, academic session and term.');
  }
  const scope = await academicScope(env, user, input, { requireSection: true });
  const state = await loadScopedAcademicState(env, scope,
    ['sessions', 'terms', 'classes', 'arms', 'subjects', ...(canViewAllClassrooms ? [] : ['teacherAllocations'])],
    { ...(canViewAllClassrooms ? {} : { ClassroomRegisterTeacher: actorUsername(user) }), ClassId: input.ClassId, SessionId: input.SessionId, TermId: input.TermId });
  const classScoreRegister = await loadAcademicClassroomScoreRegister(env, scope, state, actorUsername(user), input, {
    canViewAllClassrooms,
    assessmentScheme: (session, term) => academicAssessmentForPeriod(env, scope, session, term, {
      required: false, schoolClass: findById(state.classes, input.ClassId)
    })
  });
  return { ok: true, partialAcademicManagement: true, classScoreRegister };
}

export async function getAcademicClassScoreRegister(env, user = {}, input = {}) {
  requireCapability(user, 'canViewClassScoreRegister');
  const data = await bootstrapAcademicManagement(env, user, {
    ...input, View: 'scorebook', IncludePeople: true, IncludeAssessmentPolicy: false
  }, {
    ClassId: input.ClassId, SessionId: input.SessionId, TermId: input.TermId
  }, { classRegister: true });
  if (!(data.sessions || []).some(row => row.SessionId === input.SessionId)
      || !(data.terms || []).some(row => row.TermId === input.TermId && row.SessionId === input.SessionId)
      || !(data.classes || []).some(row => row.ClassId === input.ClassId)) {
    throw failure('Choose a permitted class, academic session and term.', 403, 'ACADEMIC_CLASS_REGISTER_FORBIDDEN');
  }
  return { ok: true, partialAcademicManagement: true, classScoreRegister: buildAcademicClassScoreRegister(data, input) };
}

async function getAcademicClassroomLayoutStatuses(env, user = {}, input = {}) {
  if (!clean(input.ClassId) || !clean(input.ArmId)) throw failure('Choose a classroom to check its layouts.');
  const { state, scope, permissions, session, term } = await academicOperationalContext(env, user, input, 'canApplyScoreLayout', {
    stateKeys: ['sessions','terms','classes','arms','teacherAllocations'],
    scoreReadScope: {WorkspaceRead:true, ClassId:input.ClassId, SessionId:input.SessionId, TermId:input.TermId}
  });
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  const arm = assertReference(findById(state.arms, input.ArmId), 'Choose an active classroom arm.');
  if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
  const classroom = {BranchId:scope.branchId, SessionId:session.SessionId, TermId:term.TermId,
    ClassId:schoolClass.ClassId, ArmId:arm.ArmId, Status:'Draft'};
  const drafts = await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, {
    filters:Object.entries(classroom).map(([field,value]) => ({field,op:'==',value})),
    select:[...Object.keys(classroom),'SchoolSection','SubjectId','SheetId','AssessmentRevisionId'], readTime:nowIso()
  });
  const sheets = scopedAcademicRows(drafts, scope).filter(sheet => academicScoreTeacherAllocations(state, sheet)
    .some(allocation => !permissions.teacherView || lower(allocation.TeacherUsername) === actorUsername(user)));
  const scopes = sheets.flatMap(sheet => academicPolicyScopeChain({BranchId:scope.branchId, SectionId:scope.section,
    ClassId:schoolClass.ClassId, SchoolClass:schoolClass, SubjectId:sheet.SubjectId}));
  const activeEntries = await loadActivePolicyEntries(env, scopes, {Session:session.Name, Term:term.Name});
  const layoutStatuses = await Promise.all(sheets.map(async sheet => {
    const scheme = await academicAssessmentForPeriod(env, scope, session, term, {
      schoolClass, subjectId:sheet.SubjectId, required:false, activeEntries
    });
    let status = 'unavailable';
    if (scheme.Ready && scheme.RevisionId && sheet.AssessmentRevisionId) {
      status = scheme.RevisionId === sheet.AssessmentRevisionId ? 'current' : 'required';
    }
    return {SheetId:sheet.SheetId, status};
  }));
  return {ok:true, partialAcademicManagement:true, layoutStatuses};
}

export async function getAcademicScorebookContext(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env, user, input, 'canEnterScores',
    ACADEMIC_SCOREBOOK_STATE_KEYS.filter(key => !['scoreImports', 'scoreSyncBatches'].includes(key)));
  const activeScheme = context.activeScheme;
  const componentReviews = context.existing ? await academicComponentReviews(context.existing, context.roster, context.state.studentScores) : [];
  const snapshot = academicScorebookSnapshot(context, await academicSheetCbtReceipts(env, context));
  // Include the verified display summary in this already-requested snapshot.
  // It is response-only: no extra reads or stored marks are changed.
  if (snapshot.sheet) snapshot.sheet.TestReviewStatus = componentReviews.map(({ComponentId,Name,Status,Stale,CompleteCount,RosterCount}) => ({ComponentId,Name,Status,Stale,CompleteCount,RosterCount}));
  const layoutUpdateAvailable = Boolean(
    context.existing
    && activeScheme.Ready
    && lower(context.existing.Status) === 'draft'
    && clean(activeScheme.RevisionId)
    && clean(activeScheme.RevisionId) !== clean(context.scheme.RevisionId)
  );
  return {
    ok: true,
    partialAcademicManagement: true,
    message: 'Scorebook context loaded.',
    assessmentScheme: context.scheme,
    scorebookSnapshot: snapshot,
    componentReviews,
    scorebookContext: {
      SheetId: context.SheetId,
      SessionId: context.session.SessionId,
      TermId: context.term.TermId,
      ClassId: context.schoolClass.ClassId,
      ArmId: context.arm.ArmId,
      SubjectId: context.subject.SubjectId,
      TeacherUsername: context.allocation.TeacherUsername,
      RosterCount: context.roster.length,
      MidTerm: activeScheme.MidTerm || { Enabled: false, ComponentIds: [] },
      LayoutUpdateAvailable: layoutUpdateAvailable,
      ActiveAssessmentRevisionId: layoutUpdateAvailable ? activeScheme.RevisionId : ''
    },
    ...(layoutUpdateAvailable ? { activeAssessmentScheme: activeScheme } : {})
  };
}

async function academicSheetCbtReceipts(env, context) {
  const scores = context.state.studentScores.filter(row => row.SheetId === context.SheetId);
  if (!context.existing || !scores.length) return [];
  const sheetIds = [...new Set([context.SheetId, ...scores.map(row => row.OriginalClassOnlySheetId).filter(Boolean)])];
  const receipts = [];
  for (let offset = 0; offset < sheetIds.length; offset += 10) {
    receipts.push(...await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches, {
      filters: [{field:'SheetId', op:'in', value:sheetIds.slice(offset, offset + 10)}],
      select: ['SheetId','Status','SourceType','SourceTestId','AssessmentComponentId','AssessmentPartId','AffectedScoreIds']
    }));
  }
  return receipts;
}

export function academicConfirmedCbtCells(score, receipts = []) {
  const confirmed = new Set();
  if (!score) return confirmed;
  for (const source of score.CbtScoreSources || []) {
    if (source.CellId && ((source.AttemptId && source.SourceTestId) || (source.SourceType === 'ExternalCBT' && source.SyncId))) {
      confirmed.add(source.CellId);
    }
  }
  for (const receipt of receipts) {
    if (!score.ScoreId || !receipt.SheetId || (receipt.SheetId !== score.SheetId && receipt.SheetId !== score.OriginalClassOnlySheetId)
        || !['BuiltInCBT','ExternalCBT'].includes(receipt.SourceType)
        || !['Committed','Partially committed'].includes(receipt.Status) || !receipt.AffectedScoreIds?.includes(score.ScoreId)) continue;
    const component = score.ComponentScores?.find(cell => cell.ComponentId === receipt.AssessmentComponentId);
    if (!component || (score.LayoutCbtGuards?.length && archivedCbtConflict(score, {Id:component.ComponentId, Name:component.ComponentName}, receipt))) continue;
    const part = receipt.AssessmentPartId || (component.Parts?.length ? 'objective' : '');
    if (part && !component.Parts?.some(cell => cell.PartId === part)) continue;
    confirmed.add(part ? component.ComponentId + ':' + part : component.ComponentId);
  }
  return confirmed;
}

export function academicScorebookSnapshot(context, receipts = []) {
  // Return only the authorised sheet, not the branch-wide state loaded to
  // validate it. This refreshes stale clients after another CBT server uploads.
  return {
    SheetId: context.SheetId,
    sheet: context.existing ? publicRecord(context.existing) : null,
    scores: context.existing
      ? context.state.studentScores.filter(row => row.SheetId === context.SheetId).map(row => ({
        ...publicRecord(row), ConfirmedCbtCellIds: [...academicConfirmedCbtCells(row, receipts)]
      }))
      : []
  };
}

function academicScoreSheetCounts(scores = []) {
  return {
    EnteredCount: scores.length,
    CompleteCount: scores.filter((row) => row.CompletionStatus === 'Complete').length,
    IncompleteCount: scores.filter((row) => row.CompletionStatus !== 'Complete').length
  };
}

const ACADEMIC_RECORDED_SCORE_STATES = new Set(['Numeric', 'Absent', 'Exempt']);

export function academicLockedScoreComponentIds(score = {}) {
  if (Array.isArray(score.LockedComponentIds)) {
    return [...new Set(score.LockedComponentIds.map(clean).filter(Boolean))];
  }
  return [...new Set((score.ComponentScores || [])
    .filter((component) => ACADEMIC_RECORDED_SCORE_STATES.has(clean(component.State)))
    .map((component) => clean(component.ComponentId)).filter(Boolean))];
}

function academicRecordedScoreComponentIds(componentScores = []) {
  return [...new Set(componentScores
    .filter((component) => ACADEMIC_RECORDED_SCORE_STATES.has(clean(component.State)))
    .map((component) => clean(component.ComponentId)).filter(Boolean))];
}

function academicScoreCells(componentScores = []) {
  return (componentScores || []).flatMap((component) => {
    const componentId = clean(component.ComponentId);
    const parts = Array.isArray(component.Parts) ? component.Parts : [];
    if (!parts.length) return componentId ? [{ CellId: componentId, ...component }] : [];
    return parts.map((part) => ({
      CellId: `${componentId}:${clean(part.PartId)}`,
      ComponentId: componentId,
      PartId: clean(part.PartId),
      ...part
    })).filter((part) => part.ComponentId && part.PartId);
  });
}

// Capture only assessment values. A row save, lock or submit alone does not
// establish that the actor entered every mark on that pupil's record.
export function academicMarkChanges(previous, record, oldComponents = [], newComponents = oldComponents) {
  function values(row, components) {
    const names = new Map(components.map(c => [c.Id, c.Name || c.Id]));
    return new Map(academicScoreCells(row?.ComponentScores).map(cell => {
      const field = [names.get(cell.ComponentId) || cell.ComponentId, cell.PartId].filter(Boolean).join(' / ');
      const state = cell.State || (cell.RawScore != null && cell.RawScore !== '' ? 'Numeric' : 'Missing');
      return [field, state === 'Numeric' ? Number(cell.RawScore) : state];
    }));
  }
  const before = values(previous, oldComponents), after = values(record, newComponents);
  const changes = [];
  for (const field of new Set([...before.keys(), ...after.keys()])) {
    const earlier = before.get(field) ?? 'Missing';
    const current = after.get(field) ?? 'Missing';
    if (earlier !== current) changes.push({
      StudentRef: record?.StudentRef || previous.StudentRef,
      Field: field, Before: earlier, After: current
    });
  }
  return changes;
}

export async function requirePublishedReasons(env,sheet,pairs,input,read=queryCollectionPages){
  if(!sheet?.ScoreEditingReactivated||!pairs.length)return;
  const filters=['BranchId','SchoolSection','SessionId','TermId','ClassId'].map(field=>({field,op:'==',value:sheet[field]}));
  const published=new Set();
  for(const collection of ['resultEvents','termResults']){
    const rows=await read(env,ACADEMIC_MANAGEMENT_COLLECTIONS[collection],{filters,select:['StudentRef','EventType','Status','PublishedAt']});
    for(const r of rows) if(r.EventType==='PUBLISHED'||r.PublishedAt||['Published','Locked'].includes(r.Status)) published.add(lower(r.StudentRef));
  }
  const supplied=new Map(academicScoreRowsInput(input.CorrectionReasons).map(r=>[lower(r.StudentRef),clean(r.Reason)]));
  const missing=[];
  for(const pair of pairs){
    const ref=pair.record.StudentRef;
    if(!published.has(lower(ref))||!academicMarkChanges(pair.previous,pair.record,sheet.AssessmentComponents).length)continue;
    const reason=clean(input.RecordedCbtCorrection?.Reason)||supplied.get(lower(ref));
    if(!reason||reason.length<5||reason.length>500||lower(reason)===lower(sheet.ScoreEditingReactivationReason)){
      missing.push(ref);continue;
    }
    pair.individualReason=reason;
    for(const cell of pair.corrections||[])cell.Reason=reason;
  }
  if(missing.length)throw failure('Give an individual reason for each changed pupil with a published result. Use 5–500 characters and explain the change separately from the reopening reason.',409,'PUPIL_REASONS_REQUIRED',{issues:missing});
}

export function appendMarkHistory(writes, user, action, sheet, pairs, oldComponents = sheet.AssessmentComponents) {
  const changes = pairs.flatMap(({ previous, record,individualReason }) => academicMarkChanges(previous, record, oldComponents, sheet.AssessmentComponents)
    .map(change=>individualReason?{...change,Reason:individualReason,ReactivatedBy:sheet.ScoreEditingReactivatedBy,ReactivatedAt:sheet.ScoreEditingReactivatedAt,ReactivationReason:sheet.ScoreEditingReactivationReason}:change));
  for (let offset = 0; offset < changes.length; offset += 150) {
    const entry = auditWrite(user, action, 'scoreSheet', sheet, 'Pupil mark changes');
    entry.restoreJsonTypes = true;
    Object.assign(entry.data, {
      ClassId: clean(sheet.ClassId), ArmId: clean(sheet.ArmId), SubjectId: clean(sheet.SubjectId),
      RecordLabel: [sheet.ClassId, sheet.ArmId, sheet.SubjectId].filter(Boolean).join(' · '),
      Changes: changes.slice(offset, offset + 150)
    });
    writes.push(entry);
  }
}

export function academicLockedScoreCellIds(score = {}) {
  if (Array.isArray(score.LockedScoreCellIds)) {
    return [...new Set(score.LockedScoreCellIds.map(clean).filter(Boolean))];
  }
  const legacyLocked = new Set(academicLockedScoreComponentIds(score));
  return [...new Set(academicScoreCells(score.ComponentScores).filter((cell) => (
    legacyLocked.has(cell.ComponentId) || ACADEMIC_RECORDED_SCORE_STATES.has(clean(cell.State))
  )).map((cell) => cell.CellId))];
}

function academicRecordedScoreCellIds(componentScores = []) {
  return [...new Set(academicScoreCells(componentScores)
    .filter((cell) => ACADEMIC_RECORDED_SCORE_STATES.has(clean(cell.State)))
    .map((cell) => cell.CellId))];
}

export function academicLockedScoreChanges(previous = null, nextScores = [], editingReactivated = false) {
  if (!previous || editingReactivated) return [];
  const locked = new Set(academicLockedScoreCellIds(previous));
  const beforeByCell = new Map(academicScoreCells(previous.ComponentScores).map((cell) => [cell.CellId, cell]));
  return academicScoreCells(nextScores).filter((cell) => {
    if (!locked.has(cell.CellId)) return false;
    const before = beforeByCell.get(cell.CellId);
    return !before || clean(before.State) !== clean(cell.State)
      || Number(before.RawScore ?? 0) !== Number(cell.RawScore ?? 0);
  }).map((cell) => cell.CellId);
}

function academicChangedComponentScores(previousScores = [], nextScores = []) {
  const beforeByCell = new Map(academicScoreCells(previousScores).map((cell) => [cell.CellId, cell]));
  return nextScores.flatMap((score) => {
    if (!Array.isArray(score.Parts) || !score.Parts.length) {
      const before = beforeByCell.get(clean(score.ComponentId));
      return !before || clean(before.State) !== clean(score.State) || Number(before.RawScore ?? 0) !== Number(score.RawScore ?? 0)
        ? [score]
        : [];
    }
    const changedParts = score.Parts.filter((part) => {
      const before = beforeByCell.get(`${clean(score.ComponentId)}:${clean(part.PartId)}`);
      return !before || clean(before.State) !== clean(part.State) || Number(before.RawScore ?? 0) !== Number(part.RawScore ?? 0);
    });
    return changedParts.length ? [{ ...score, Parts: changedParts }] : [];
  });
}

function academicCbtEntryKind(score, cellId, saved, source, historical, confirmed) {
  const correction = (score?.ManualScoreCorrections || []).find(row => row.CellId === cellId);
  const recorded = ACADEMIC_RECORDED_SCORE_STATES.has(clean(saved?.State));
  if (recorded && confirmed.has(cellId)) return 'recorded';
  if (correction?.Kind === 'PaperEntry') return 'paper';
  const cbtSource = mode => ['built-in-cbt', 'external-cbt'].includes(lower(mode));
  if (cbtSource(source) || correction
      || (recorded && (cbtSource(historical) || cbtSource(saved.SourceMode) || /^(Built-in|External) CBT batch /i.test(saved.Note || '')))) {
    return 'paper';
  }
  return '';
}

export function academicManualScoreCorrection(scheme, previous, nextScores, sheet = {}, correctionRequest = null, channel = 'manual', receipts = [], historyCells = null) {
  const confirmed = academicConfirmedCbtCells(previous, receipts);
  const previousScores = normalizeAcademicComponentScores(previous?.ComponentScores || [], scheme);
  const original = new Map(academicScoreCells(previous?.ComponentScores).map(cell => [cell.CellId, cell]));
  const before = new Map(academicScoreCells(previousScores).map(cell => [cell.CellId, { ...cell, SourceMode: original.get(cell.CellId)?.SourceMode }]));
  const changes = academicChangedComponentScores(previousScores, nextScores);
  const corrections = [];
  const requiresSourceValidation = changes.flatMap(componentScore => {
    const definition = scheme.Components.find(row => row.Id === componentScore.ComponentId);
    const check = (cell, part) => {
      const cellId = `${componentScore.ComponentId}${part ? `:${cell.PartId}` : ''}`;
      const old = before.get(cellId);
      const source = lower(part ? definition?.ScoreParts?.find(row => row.Id === cell.PartId)?.SourceMode : definition?.SourceMode);
      const historical = (sheet.AssessmentComponents || []).find(row => row.Id === componentScore.ComponentId);
      const historicalSource = historical ? lower(part
        ? historical?.ScoreParts?.find(row => row.Id === cell.PartId)?.SourceMode
          || (historical?.SourceMode === 'any' ? 'any' : cell.PartId === 'objective' ? 'built-in-cbt' : 'manual')
        : historical.SourceMode) : '';
      const restrictedPaper = channel === 'manual' && sheet.ScoreEditingReactivated && !['any','manual'].includes(source);
      const kind = academicCbtEntryKind(previous, cellId, old, source, historicalSource, confirmed) || (restrictedPaper ? 'paper' : '');
      const targeted = (correctionRequest?.CellId === cellId || historyCells?.has(cellId)) && kind === 'recorded';
      if (correctionRequest && !targeted) throw failure('Select one recorded CBT mark for correction.');
      if (!kind) return true;
      if (channel !== 'manual' || sheet.ScoreEditingReactivated !== true || clean(sheet.ScoreEditingReactivationReason).length < 5
          || (kind === 'recorded' && !targeted)) {
        throw failure(kind === 'recorded' ? 'Use Correct recorded CBT mark for this pupil.'
          : 'Reactivate the subject to enter a paper mark.', 409, 'ACADEMIC_SCORE_SOURCE_FORBIDDEN');
      }
      if (!['Numeric', 'Missing'].includes(cell.State) || (targeted && cell.State !== 'Numeric')) {
        throw failure('Enter the raw paper mark or leave the paper entry Missing.', 409, 'ACADEMIC_SCORE_SOURCE_FORBIDDEN');
      }
      corrections.push({ CellId: cellId, Kind: targeted ? 'CbtCorrection' : 'PaperEntry',
        Before: { State: old?.State || 'Missing', RawScore: old?.RawScore ?? null },
        After: { State: cell.State, RawScore: cell.RawScore ?? null },
        Reason: historyCells?.get(cellId) ?? (targeted ? clean(correctionRequest.Reason) : clean(sheet.ScoreEditingReactivationReason)),
        AuthorisedBy: clean(sheet.ScoreEditingReactivatedByUsername || sheet.ScoreEditingReactivatedBy),
        AuthorisedAt: clean(sheet.ScoreEditingReactivatedAt) });
      return false;
    };
    if (!componentScore.Parts?.length) return check(componentScore, false) ? [componentScore] : [];
    const Parts = componentScore.Parts.filter(cell => check(cell, true));
    return Parts.length ? [{ ...componentScore, Parts }] : [];
  });
  const issues = academicScoreSourceIssues(scheme, requiresSourceValidation, channel);
  if (issues.length) throw failure(issues[0], 409, 'ACADEMIC_SCORE_SOURCE_FORBIDDEN');
  return corrections;
}

// Resolve the target from the published snapshot, never a replacement value from the browser.
export function publishedScoreReversals(sheet,reports,scores){
  if(!sheet?.ScoreEditingReactivated || lower(sheet.Status)!=='draft')throw failure('Reactivate score editing for this sheet first.',409);
  const eligible=reports.filter(r=>['published','locked'].includes(lower(r.Status)) && lower(r.ResultType)!=='mid-term'
    && ['BranchId','SchoolSection','SessionId','TermId','ClassId','ArmId'].every(k=>r[k]===sheet[k]));
  const changes=[];
  for(const r of eligible){
    const same=x=>lower(x.StudentRef)===lower(r.StudentRef);
    if(eligible.filter(same).length!==1 || !r.__updateTime || !r.ResultId)continue;
    const subjects=(r.Subjects||[]).filter(x=>x.SheetId===sheet.SheetId && x.SubjectId===sheet.SubjectId);
    const records=scores.filter(x=>same(x)&&x.SheetId===sheet.SheetId);
    if(subjects.length!==1 || records.length!==1 || !records[0].__updateTime)continue;
    const score=records[0],saved=academicScoreCells(subjects[0].ComponentScores||[]),live=academicScoreCells(score.ComponentScores||[]);
    for(const mark of saved){
      const matches=x=>x.CellId===mark.CellId;
      const now=live.find(matches);
      if(!now || live.filter(matches).length!==1 || saved.filter(matches).length!==1 ||
        mark.State!=='Numeric' || mark.RawScore==null || mark.RawScore==='' || !Number.isFinite(Number(mark.RawScore)) ||
        !(Number(mark.MaximumScore)>0) || Number(mark.MaximumScore)!==Number(now.MaximumScore) ||
        (now.State==='Numeric' && now.RawScore!=null && Number(mark.RawScore)===Number(now.RawScore)))continue;
      const label=(sheet.AssessmentComponents||[]).find(x=>x.Id===mark.ComponentId)?.Name || mark.ComponentId;
      changes.push({StudentRef:r.StudentRef,CellId:mark.CellId,Assessment:[label,mark.PartId].filter(Boolean).join(' / '),
        Current:now.RawScore??now.State,Published:Number(mark.RawScore),ResultId:r.ResultId,ResultRevision:r.__updateTime,
        RevisionToken:score.__updateTime});
    }
  }
  return changes;
}

export function reversalInput(options,input){
  const target=options.find(x=>['StudentRef','CellId','ResultId','ResultRevision','RevisionToken','Current','Published']
    .every(k=>x[k]===input.Reversal?.[k]));
  if(!target)throw failure('This mark or publication changed. Refresh the scorebook and review it again.',409);
  const reason=typeof input.Reason==='string'?input.Reason.trim():'';
  if(reason.length<5||reason.length>500)throw failure('Give a reversal reason of 5 to 500 characters.');
  const [ComponentId,PartId]=target.CellId.split(':');
  const mark={State:'Numeric',RawScore:target.Published};
  return {target,reason,row:{StudentRef:target.StudentRef,RevisionToken:target.RevisionToken,
    ComponentScores:[PartId?{ComponentId,Parts:[{PartId,...mark}]}:{ComponentId,...mark}]}};
}

export function historyReversalPlan(sheet,events,scores,selection){
  if(!Array.isArray(selection)||!selection.length||selection.length>100)throw failure('Select 1 to 100 changes per sheet.');
  const history=scoreCorrectionHistory(events,sheet.AssessmentComponents,sheet);
  const pupils=new Map(),targets=[];
  for(const selected of selection){
    const matches=history.filter(x=>x.reversal&&Object.keys(x.reversal).every(k=>x.reversal[k]===selected?.[k]));
    if(matches.length!==1)throw failure('A selected correction is no longer current. Refresh history.',409);
    const x=matches[0].reversal,ref=lower(x.StudentRef);
    const records=scores.filter(s=>s.SheetId===sheet.SheetId && lower(s.StudentRef)===ref);
    const score=records[0];
    const cells=academicScoreCells(score?.ComponentScores).filter(c=>c.CellId===x.CellId);
    if(records.length!==1||!score.__updateTime||cells.length!==1||cells[0].State!=='Numeric'||cells[0].RawScore!==x.After||
       x.Before<0||!(cells[0].MaximumScore>0)||x.Before>cells[0].MaximumScore)
      throw failure('A mark changed or cannot be verified. Refresh the scorebook and history.',409);
    if(!pupils.has(ref))pupils.set(ref,{StudentRef:score.StudentRef,RevisionToken:score.__updateTime,
      ComponentScores:structuredClone(score.ComponentScores),targets:[]});
    const row=pupils.get(ref);
    if(row.targets.some(t=>t.CellId===x.CellId))throw failure('Select only one change per assessment.');
    const cell=cells[0],component=row.ComponentScores.find(c=>c.ComponentId===cell.ComponentId);
    const value=cell.PartId?component.Parts.find(p=>p.PartId===cell.PartId):component;
    value.RawScore=x.Before;
    row.targets.push(x);targets.push({...x,RevisionToken:score.__updateTime});
  }
  return {rows:[...pupils.values()],targets};
}

export async function saveAcademicScoreDraft(env, user = {}, input = {}, reversalMode='') {
  let correctionRequest = input.RecordedCbtCorrection;
  let reversal;
  const capability = correctionRequest || reversalMode ? 'canManageScoreCorrections' : 'canEnterScores';
  const context = await academicScoreSheetContext(env, user, input, capability,
    ACADEMIC_SCOREBOOK_STATE_KEYS.filter(key => !['scoreImports', 'scoreSyncBatches'].includes(key)));
  const { scope, state, SheetId, existing, roster, scheme } = context;
  if (existing && lower(existing.Status) !== 'draft') throw failure('Only a Draft score sheet can be edited.', 409, 'ACADEMIC_SCORE_SHEET_LOCKED');
  let historyPlan;
  const historyMode=reversalMode==='historyPreview'||reversalMode==='historyRestore';
  if(historyMode){
    if(!existing||existing.ScoreEditingReactivated!==true||existing.SheetId!==SheetId)throw failure('Reactivate score editing for this subject first.',409);
    writePrecondition(existing,input.SheetRevisionToken);
    const events=await queryCollectionPages(env,ACADEMIC_MANAGEMENT_COLLECTIONS.audit,{
      filters:[{field:'RecordId',op:'==',value:SheetId}],readTime:nowIso(),
      select:['BranchId','SchoolSection','AuditId','RecordType','Action','Timestamp','ScoreCorrections','Changes']});
    historyPlan=historyReversalPlan(existing,scopedAcademicRows(events,scope).filter(e=>e.BranchId===scope.branchId&&e.RecordType==='scoreSheet'),state.studentScores,input.Selection);
    const reason=typeof input.Reason==='string'?input.Reason.trim():'';
    if(reversalMode==='historyRestore'){
      if(reason.length<5||reason.length>500||lower(reason)===lower(existing.ScoreEditingReactivationReason))
        throw failure('Give a separate reversal reason of 5 to 500 characters.');
      if(historyPlan.targets.some((x,i)=>x.RevisionToken!==input.Selection[i].RevisionToken))
        throw failure('Scores changed since the preview. Refresh history.',409);
    }
    correctionRequest=null;
    input={...input,Rows:historyPlan.rows,RecordedCbtCorrection:null,Reason:reason,
      CorrectionReasons:historyPlan.rows.map(r=>({StudentRef:r.StudentRef,Reason:reason}))};
  }else if(reversalMode){
    if(!existing || existing.SheetId!==SheetId || existing.ScoreEditingReactivated!==true)throw failure('Reactivate score editing first.',409);
    writePrecondition(existing,input.SheetRevisionToken);
    const reports=await queryCollectionPages(env,ACADEMIC_MANAGEMENT_COLLECTIONS.termResults,{
      filters:['BranchId','SessionId','TermId','ClassId','ArmId'].map(field=>({field,op:'==',value:existing[field]})),readTime:nowIso()});
    const options=publishedScoreReversals(existing,reports,state.studentScores).filter(x=>roster.some(m=>lower(m.StudentRef)===lower(x.StudentRef)));
    if(reversalMode==='preview')return {ok:true,options};
    reversal=reversalInput(options,input);
    if(lower(reversal.reason)===lower(existing.ScoreEditingReactivationReason))throw failure('Explain the reversal separately from the reactivation reason.');
    correctionRequest=null;
    input={...input,RecordedCbtCorrection:null,Rows:[reversal.row],CorrectionReasons:[{StudentRef:reversal.target.StudentRef,Reason:reversal.reason}]};
  }
  const suppliedRows = academicScoreRowsInput(input.Rows);
  if (correctionRequest && (clean(correctionRequest.Reason).length < 5 || !clean(correctionRequest.CellId)
      || suppliedRows.length !== 1 || !clean(suppliedRows[0].RevisionToken))) {
    throw failure('Select one recorded CBT mark and provide a correction reason.');
  }
  if (!suppliedRows.length) throw failure('Enter at least one student score before saving.');
  if (suppliedRows.length > 200) throw failure('Save at most 200 student scores at a time.');
  const receipts = await academicSheetCbtReceipts(env, context);
  const rosterRefs = new Set(roster.map((row) => lower(row.StudentRef)));
  const seen = new Set();
  const timestamp = nowIso();
  // Keep the existing desktop combined-save contract until its UI is updated.
  // All authenticated web subject teachers use the separate save/lock workflow.
  const lockOnSave = user[ACADEMIC_WEB_ACTOR] !== true;
  const updatedScores = suppliedRows.map((row) => {
    const studentRef = clean(row.StudentRef);
    const key = lower(studentRef);
    if (!studentRef || !rosterRefs.has(key)) throw failure(`${studentRef || 'A selected student'} is not in this subject roster.`, 409, 'ACADEMIC_SCORE_STUDENT_INVALID');
    if (seen.has(key)) throw failure(`${studentRef} appears more than once in this score save.`);
    seen.add(key);
    const { ScoreId, previous } = academicExistingStudentScore(state.studentScores, SheetId, studentRef);
    const normalizedScores = normalizeAcademicComponentScores(row.ComponentScores, scheme, {
      existing: previous?.ComponentScores || [], partial: true
    });
    const lockedChanges = academicLockedScoreChanges(previous, normalizedScores, existing?.ScoreEditingReactivated === true);
    if (lockedChanges.length) {
      throw failure('One or more saved score cells are locked. Ask an Admin or Management user to reactivate this subject and arm before editing them.', 409, 'ACADEMIC_SCORE_CELL_LOCKED');
    }
    if(reversal){
      const cells=academicScoreCells(academicChangedComponentScores(previous.ComponentScores,normalizedScores));
      if(cells.length!==1 || cells[0].CellId!==reversal.target.CellId || cells[0].RawScore!==reversal.target.Published)
        throw failure('The assessment layout has changed. Review the score sheet.',409);
      if(academicConfirmedCbtCells(previous,receipts).has(reversal.target.CellId))
        correctionRequest={CellId:reversal.target.CellId,Reason:reversal.reason};
    }
    if(historyMode){
      const changed=academicScoreCells(academicChangedComponentScores(previous.ComponentScores,normalizedScores));
      if(changed.length!==row.targets.length||changed.some(c=>!row.targets.some(t=>t.CellId===c.CellId&&t.Before===c.RawScore)))
        throw failure('The assessment layout changed. Review the score sheet.',409);
    }
    const corrections = academicManualScoreCorrection(scheme, previous, normalizedScores, existing || {}, correctionRequest, 'manual', receipts,
      historyMode?new Map(row.targets.map(t=>[t.CellId,input.Reason])):null)
      .map(correction => ({ ...correction, CorrectedAt: timestamp, CorrectedBy: actorName(user), CorrectedByUsername: actorUsername(user),
        ReactivatedBy: existing.ScoreEditingReactivatedBy, ReactivatedByUsername: existing.ScoreEditingReactivatedByUsername,
        ReactivatedAt: existing.ScoreEditingReactivatedAt, ReactivationReason: existing.ScoreEditingReactivationReason,
        ...(correctionRequest || historyMode ? { AuthorisedAt: timestamp, AuthorisedBy: actorUsername(user) } : {}) }));
    if (correctionRequest && corrections.length !== 1) {
      throw failure('A correction must change exactly the selected recorded CBT mark.');
    }
    const calculated = calculateAcademicStudentScore(scheme, normalizedScores);
    return {
      previous,
      corrections,
      record: {
        ...(previous || {}), RecordId: ScoreId, ScoreId, SheetId, StudentRef: studentRef,
        SessionId: context.session.SessionId, TermId: context.term.TermId,
        ClassId: context.schoolClass.ClassId, ArmId: context.arm.ArmId, SubjectId: context.subject.SubjectId,
        AssessmentRevisionId: scheme.RevisionId,
        ...calculated,
        LockedComponentIds: lockOnSave ? academicRecordedScoreComponentIds(calculated.ComponentScores)
          : existing?.ScoreEditingReactivated ? [] : academicLockedScoreComponentIds(previous || {}),
        LockedScoreCellIds: lockOnSave ? academicRecordedScoreCellIds(calculated.ComponentScores)
          : existing?.ScoreEditingReactivated ? [] : academicLockedScoreCellIds(previous || {}),
        ...(lockOnSave ? { ScoreCellsLockedAt: timestamp, ScoreCellsLockedBy: actorName(user),
          ScoreCellsLockedByUsername: actorUsername(user) } : {}),
        SourceType: corrections.length ? (corrections.every(c => c.Kind === 'PaperEntry') ? 'PaperEntry' : 'ManualCorrection') : 'Manual', SourceId: '',
        ...(corrections.length ? { ManualScoreCorrections: [
          ...(previous?.ManualScoreCorrections || []).filter(old => !corrections.some(row => row.CellId === old.CellId)),
          ...corrections
        ] } : {}),
        BranchId: scope.branchId, SchoolSection: scope.section,
        CreatedAt: clean(previous?.CreatedAt) || timestamp,
        CreatedBy: clean(previous?.CreatedBy) || actorName(user),
        UpdatedAt: timestamp, UpdatedBy: actorName(user), UpdatedByUsername: actorUsername(user)
      },
      revisionToken: clean(row.RevisionToken),
      unchanged: !lockOnSave && previous && JSON.stringify(calculateAcademicStudentScore(scheme, previous.ComponentScores).ComponentScores) === JSON.stringify(calculated.ComponentScores)
    };
  }).filter(item => !item.unchanged);
  if (!updatedScores.length) return {ok:true,partialAcademicManagement:true,message:'No changed scores to save. Use Lock recorded scores when you are ready to submit.'};
  if(historyMode){
    if(updatedScores.length!==historyPlan.rows.length)throw failure('The scorebook changed. Refresh history.',409);
    if(reversalMode==='historyPreview')return {ok:true,targets:historyPlan.targets};
    for(const pair of updatedScores)pair.individualReason=input.Reason;
  }
  await requirePublishedReasons(env,existing,updatedScores,input);
  const projectedScores = [
    ...state.studentScores.filter((row) => row.SheetId === SheetId && !updatedScores.some((item) => item.record.ScoreId === row.ScoreId)),
    ...updatedScores.map((item) => item.record)
  ];
  const sheet = academicScoreSheetRecord(context, existing, user, timestamp, {
    ...academicScoreSheetCounts(projectedScores), LastSavedAt: timestamp, LastSavedBy: actorName(user),
    ...(lockOnSave ? { ScoreEditingReactivated: false,
    ScoreEditingRelockedAt: timestamp,
    ScoreEditingRelockedBy: actorName(user),
    ScoreEditingRelockedByUsername: actorUsername(user) } : {})
  });
  const writes = updatedScores.map(({ previous, record, revisionToken }) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    documentId: record.ScoreId, data: withoutMetadata(record), ...writePrecondition(previous, revisionToken)
  }));
  writes.push(...academicScoreMembershipGuards(state, updatedScores.map((item) => item.record)));
  writes.push({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,
    documentId: SheetId, data: withoutMetadata(sheet), ...writePrecondition(existing, input.SheetRevisionToken)
  });
  writes.push(auditWrite(user, 'SAVE_DRAFT', 'scoreSheet', sheet, `${updatedScores.length} student score${updatedScores.length === 1 ? '' : 's'}`));
  if(historyMode){
    const batchId=crypto.randomUUID();
    for(const x of historyPlan.targets){
      const event=auditWrite(user,'REVERSE_SCORE_CHANGE','scoreSheet',sheet,input.Reason);
      Object.assign(event.data,{BatchId:batchId,SourceAuditId:x.AuditId,StudentRef:x.StudentRef,CellId:x.CellId,
        Before:x.After,After:x.Before,SubjectId:sheet.SubjectId,ClassId:sheet.ClassId,ArmId:sheet.ArmId});
      writes.push(event);
    }
  }
  if(reversal){
    const x=reversal.target;
    const event=auditWrite(user,'REVERSE_SCORE_CHANGE','scoreSheet',sheet,reversal.reason);
    Object.assign(event.data,{StudentRef:x.StudentRef,CellId:x.CellId,ResultId:x.ResultId,ResultRevision:x.ResultRevision,
      Before:x.Current,After:x.Published,SubjectId:sheet.SubjectId,ClassId:sheet.ClassId,ArmId:sheet.ArmId});
    writes.push(event);
  }
  appendMarkHistory(writes, user, 'ENTER_SCORE_CHANGES', sheet, updatedScores);
  const corrected = updatedScores.filter(item => item.corrections.length);
  // Structured audit chunks retain complete before/after evidence without
  // exceeding Firestore's 500-write transaction limit for a 200-student save.
  for (let index = 0; index < corrected.length; index += 25) {
    const audit = historyMode ? auditWrite(user,'REVERSE_HISTORY_MARKS','scoreSheet',sheet,input.Reason) : correctionRequest ? auditWrite(user, 'CORRECT_CBT_SCORE', 'scoreSheet', sheet, 'Authorised CBT score correction')
      : auditWrite(user, 'ENTER_PAPER_MARK', 'scoreSheet', sheet, 'Paper marks entered after subject reactivation');
    audit.data.ScoreCorrections = corrected.slice(index, index + 25).map(item => ({
      ScoreId: item.record.ScoreId, StudentRef: item.record.StudentRef, Cells: item.corrections
    }));
    writes.push(audit);
  }
  await commitAcademicBatch(env, writes, 'The score sheet changed while it was being saved. Reload before entering scores again.');
  return {
    ok: true,
    ...(historyMode?{reversed:historyPlan.targets.length}:{refreshAcademicManagement:true}),
    SheetId,
    message: `${updatedScores.length} student score${updatedScores.length === 1 ? '' : 's'} saved. ${lockOnSave ? 'Recorded score cells are now locked.' : 'Use Lock recorded scores before submitting.'}`
  };
}

export async function lockAcademicRecordedScores(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env, user, input, 'canEnterScores',
    ACADEMIC_SCOREBOOK_STATE_KEYS.filter(key => !['scoreImports', 'scoreSyncBatches'].includes(key)));
  const {existing, state, roster, SheetId} = context;
  if (!existing || lower(existing.Status) !== 'draft') throw failure('Save a Draft score sheet before locking recorded scores.', 409);
  const refs = new Set(roster.map(row => lower(row.StudentRef)));
  const scores = state.studentScores.filter(row => row.SheetId === SheetId && refs.has(lower(row.StudentRef)));
  const counts = new Map();
  for (const row of scores) counts.set(lower(row.StudentRef),(counts.get(lower(row.StudentRef)) || 0)+1);
  const duplicates = [...counts.values()].filter(count => count > 1).length;
  const recorded = scores.filter(row => counts.get(lower(row.StudentRef)) === 1 && academicRecordedScoreCellIds(row.ComponentScores).length);
  if (!recorded.length) throw failure(duplicates ? 'Resolve duplicate score records or save another student’s scores before locking.' : 'Save at least one recorded score before locking.', 409, duplicates ? 'ACADEMIC_SCORE_DUPLICATE' : 'ACADEMIC_SCORE_SHEET_EMPTY');
  const pending = recorded.filter(row => academicRecordedScoreCellIds(row.ComponentScores)
    .some(id => !academicLockedScoreCellIds(row).includes(id)));
  if (!pending.length && existing.ScoreEditingReactivated !== true) return {ok:true,partialAcademicManagement:true,message:'Recorded scores are already locked. No changes were needed.'};
  const timestamp = nowIso();
  const writes = pending.map(row => ({collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    documentId:row.ScoreId, ...writePrecondition(row,row.__updateTime), data:withoutMetadata({...row,
      LockedScoreCellIds:academicRecordedScoreCellIds(row.ComponentScores),
      LockedComponentIds:academicRecordedScoreComponentIds(row.ComponentScores),
      ScoreCellsLockedAt:timestamp, ScoreCellsLockedBy:actorName(user), ScoreCellsLockedByUsername:actorUsername(user)
    })}));
  const record = academicScoreSheetRecord(context, existing, user, timestamp, {
    ScoreEditingReactivated:false, ScoreEditingRelockedAt:timestamp,
    ScoreEditingRelockedBy:actorName(user), ScoreEditingRelockedByUsername:actorUsername(user)
  });
  writes.push(...academicScoreMembershipGuards(state, recorded));
  writes.push({collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,documentId:SheetId,
    data:withoutMetadata(record),...writePrecondition(existing,input.SheetRevisionToken || input.RevisionToken)},
    auditWrite(user,'LOCK_RECORDED_SCORES','scoreSheet',record,`${recorded.length} students with recorded scores locked; missing scores remain pending`));
  await commitAcademicBatch(env,writes,'The scores changed before they could be locked. Reload the scorebook and try again.');
  return {ok:true,refreshAcademicManagement:true,SheetId,message:`Recorded scores locked. You may now submit mid-term scores or the full-term sheet. Missing scores remain pending.${duplicates ? ` ${duplicates} students with duplicate records remain pending for review.` : ''}`};
}

export async function submitAcademicMidTermScores(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env,user,input,'canEnterScores',
    ACADEMIC_SCOREBOOK_STATE_KEYS.filter(key => !['scoreImports', 'scoreSyncBatches'].includes(key)));
  const {existing,roster,state,permissions,activeScheme} = context;
  if (!existing) throw failure('Save and lock recorded scores before submitting mid-term scores.',409);
  const policy = activeScheme.MidTerm || {};
  const ids = [...new Set(policy.ComponentIds || [])];
  if (!policy.Enabled || !ids.length) throw failure('Enable mid-term results and select their tests in the active Academic Policy first.',409,'ACADEMIC_MIDTERM_POLICY_REQUIRED');
  const reviews = await academicComponentReviews(existing,roster,state.studentScores);
  const selected = ids.map(id => reviews.find(row => row.ComponentId === id));
  if (selected.some(row => !row)) throw failure('The mid-term policy uses tests missing from this score sheet. Review the active assessment layout first.',409);
  const timestamp = nowIso(), updates = [];
  for (const review of selected) {
    if (['Submitted','Approved','Locked'].includes(review.Status) && !review.Stale) continue;
    if (!review.CompleteCount) continue; // Entirely missing tests remain pending.
    const update = academicComponentReviewTransition(existing,review,'Submitted',permissions,
      {timestamp,name:actorName(user),username:actorUsername(user)},'',true);
    if (update) updates.push(update);
  }
  if (!updates.length) {
    if (!selected.some(row => row.CompleteCount)) throw failure('No complete mid-term test scores are ready to submit. Missing students remain pending.',409,'ACADEMIC_COMPONENT_INCOMPLETE');
    return {ok:true,partialAcademicManagement:true,message:'Ready mid-term tests are already submitted or approved. No duplicate submission was recorded.'};
  }
  const record = academicScoreSheetRecord(context,existing,user,timestamp,{
    ComponentReviews:{...(existing.ComponentReviews || {}),...Object.fromEntries(updates.map(row => [row.ComponentId,row]))}
  });
  const audit = auditWrite(user,'SUBMIT_MIDTERM_SCORES','scoreSheet',record,updates.map(row => `${row.Name}: ${row.CompleteCount} ready, ${row.PendingStudentRefs.length} pending`).join('; '));
  audit.data.ComponentIds = updates.map(row => row.ComponentId);
  await commitAcademicSubmission(env,context,user,{...input,ComponentId:`midterm:${[...ids].sort().join(',')}`},'scorebook',[
    {collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,documentId:record.SheetId,
      data:withoutMetadata(record),...writePrecondition(existing,input.SheetRevisionToken || input.RevisionToken)},audit
  ]);
  return {ok:true,refreshAcademicManagement:true,SheetId:record.SheetId,message:`Mid-term scores submitted for ${updates.map(row => row.Name).join(', ')}. Incomplete students remain pending; the full-term sheet stays Draft.`};
}

export async function reactivateAcademicScoreEditing(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env, user, input, 'canManageScoreCorrections');
  const { existing } = context;
  if (!existing) throw failure('Save at least one score before reactivating score editing.', 409, 'ACADEMIC_SCORE_SHEET_EMPTY');
  const reason = clean(input.Reason).slice(0, 500);
  if (reason.length < 5) throw failure('Enter a correction reason of at least 5 characters.');
  if (existing.ScoreEditingReactivated === true && lower(existing.Status) === 'draft') {
    return {
      ok: true,
      refreshAcademicManagement: true,
      message: 'Score editing is already reactivated for this subject and arm.'
    };
  }
  const timestamp = nowIso();
  const record = academicScoreSheetRecord(context, existing, user, timestamp, {
    Status: 'Draft',
    ScoreEditingReactivated: true,
    ScoreEditingReactivatedAt: timestamp,
    ScoreEditingReactivatedBy: actorName(user),
    ScoreEditingReactivatedByUsername: actorUsername(user),
    ScoreEditingReactivationReason: reason
  });
  await commitAcademicBatch(env, [
    {
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,
      documentId: record.SheetId,
      data: withoutMetadata(record),
      ...writePrecondition(existing, input.RevisionToken || input.SheetRevisionToken)
    },
    auditWrite(user, 'REACTIVATE_SCORE_EDITING', 'scoreSheet', record, reason)
  ], 'The score sheet changed while score editing was being reactivated. Reload and try again.');
  return {
    ok: true,
    refreshAcademicManagement: true,
    message: `Score editing reactivated for ${context.schoolClass.Name} / ${context.arm.Name} · ${context.subject.Name}. Save corrections, then lock the recorded scores before submitting.`
  };
}

function scoreReactivationWrites(user, existing, revision, reason, timestamp, action) {
  const record = { ...existing, Status: 'Draft', ScoreEditingReactivated: true,
    ScoreEditingReactivatedAt: timestamp, ScoreEditingReactivatedBy: actorName(user),
    ScoreEditingReactivatedByUsername: actorUsername(user), ScoreEditingReactivationReason: reason,
    UpdatedAt: timestamp, UpdatedBy: actorName(user) };
  return [{ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,
    documentId: record.SheetId, data: withoutMetadata(record), ...writePrecondition(existing, revision) },
    auditWrite(user, action, 'scoreSheet', record, reason)];
}

export async function reactivateSelectedAcademicScoreEditing(env, user = {}, input = {}) {
  const { scope, state, session, term } = await academicOperationalContext(env, user, input, 'canManageScoreCorrections', {
    stateKeys: ['sessions', 'terms', 'classes', 'arms', 'scoreSheets'],
    scoreReadScope: { WorkspaceRead: true, ClassId: input.ClassId, SessionId: input.SessionId, TermId: input.TermId }
  });
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  const arm = assertReference(findById(state.arms, input.ArmId), 'Choose an active classroom arm.');
  if (effectiveAcademicSection(schoolClass, scope) !== scope.section || arm.ClassId !== schoolClass.ClassId) {
    throw failure('Choose a classroom in this school section.', 403);
  }
  const reason = clean(input.Reason);
  if (reason.length < 5 || reason.length > 500) throw failure('Enter a correction reason of 5 to 500 characters.');
  if (!Array.isArray(input.Items) || !input.Items.length) throw failure('Select at least one subject.');
  const available = new Map(state.scoreSheets.filter(sheet => sheet.BranchId === scope.branchId
    && effectiveAcademicSection(sheet, scope) === scope.section && sheet.SessionId === session.SessionId && sheet.TermId === term.TermId
    && sheet.ClassId === schoolClass.ClassId && sheet.ArmId === arm.ArmId && ACADEMIC_SCORE_SHEET_STATUSES.includes(sheet.Status))
    .map(sheet => [sheet.SheetId, sheet]));
  const selected = new Set(), writes = [], updates = [];
  const timestamp = nowIso();
  for (const item of input.Items) {
    const sheet = available.get(clean(item?.SheetId));
    if (!sheet || !sheet.SubjectId || sheet.SubjectId !== clean(item?.SubjectId)) {
      throw failure('A selected subject does not have an available scorebook in this classroom and period.', 409);
    }
    if (selected.has(sheet.SheetId)) throw failure('A scorebook was selected twice.');
    selected.add(sheet.SheetId);
    if (sheet.Status === 'Draft' && sheet.ScoreEditingReactivated === true) {
      updates.push(publicRecord(sheet));
      continue;
    }
    const [write, audit] = scoreReactivationWrites(user, sheet, item.RevisionToken, reason, timestamp, 'REACTIVATE_SCORE_EDITING');
    writes.push(write, audit);
    updates.push(publicRecord(write.data));
  }
  const commit = await commitAcademicBatch(env, writes, 'A selected scorebook changed. Refresh the scorebooks and try again.',
    { allowLargeAtomicBatch: true });
  const revisions = new Map();
  for (let i = 0; i < writes.length; i += 2) revisions.set(writes[i].documentId, commit.writeResults[i].updateTime);
  for (const sheet of updates) if (revisions.has(sheet.SheetId)) sheet.RevisionToken = revisions.get(sheet.SheetId);
  return { ok: true, partialAcademicManagement: true, reactivatedSheets: updates,
    message: `${schoolClass.Name} / ${arm.Name}: ${revisions.size} reopened, ${updates.length - revisions.size} already open.` };
}

export async function reactivateAcademicClassScoreEditing(env, user = {}, input = {}) {
  const { scope, state, session, term } = await academicOperationalContext(env, user, input, 'canManageScoreCorrections', {
    stateKeys: ['sessions', 'terms', 'classes', 'scoreSheets']
  });
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  if (schoolClass.SchoolSection !== scope.section) throw failure('Choose a class in this school section.', 403);
  const reason = clean(input.Reason).slice(0, 500);
  if (reason.length < 5) throw failure('Enter a correction reason of at least 5 characters.');
  const sheets = state.scoreSheets.filter(sheet => sheet.ClassId === schoolClass.ClassId
    && sheet.SessionId === session.SessionId && sheet.TermId === term.TermId
    && sheet.BranchId === scope.branchId && sheet.SchoolSection === scope.section
    && ACADEMIC_SCORE_SHEET_STATUSES.includes(sheet.Status));
  if (!sheets.length) throw failure('This class has no saved scorebooks in the selected period.', 409, 'ACADEMIC_SCORE_SHEET_EMPTY');
  const timestamp = nowIso();
  const pending = sheets.filter(sheet => !(sheet.Status === 'Draft' && sheet.ScoreEditingReactivated === true));
  const writes = pending.flatMap(sheet => scoreReactivationWrites(user, sheet, sheet.__updateTime, reason, timestamp, 'REACTIVATE_CLASS_SCORE_EDITING'));
  // One atomic commit, including every audit entry. A concurrent save rejects
  // the whole operation instead of leaving some arms open and others locked.
  await commitAcademicBatch(env, writes,
    'A scorebook changed while the class was being reactivated. No scorebooks were reopened. Reload and try again.',
    { allowLargeAtomicBatch: true });
  return { ok: true, partialAcademicManagement: true, ReactivatedCount: pending.length,
    AlreadyReactivatedCount: sheets.length - pending.length,
    message: `${schoolClass.Name}: ${pending.length} scorebooks reopened across all arms and subjects; ${sheets.length - pending.length} already open. Saved marks and published results are unchanged. Save corrections, then lock recorded scores before submitting.` };
}

async function assertAcademicScoreSheetComplete(state, sheet, roster, options = {}) {
  const scores = state.studentScores.filter((row) => row.SheetId === sheet.SheetId);
  const scheme = academicAssessmentScheme({Assessment:{Components:sheet.AssessmentComponents,GradeBands:sheet.GradeBands}}, {RevisionId:sheet.AssessmentRevisionId});
  const complete = new Set(scores.filter((row) => {
    try { return calculateAcademicStudentScore(scheme, row.ComponentScores).CompletionStatus === 'Complete'; }
    catch { return false; }
  }).filter(row => scores.filter(other => lower(other.StudentRef) === lower(row.StudentRef)).length === 1).map((row) => lower(row.StudentRef)));
  const pending = roster.filter((row) => !complete.has(lower(row.StudentRef)));
  if (!roster.length) throw failure('This subject has no current students to submit or approve.', 409, 'ACADEMIC_SCORE_SHEET_EMPTY');
  if (pending.length && pending.length === roster.length) {
    const reviews = await academicComponentReviews(sheet, roster, scores);
    const missing = reviews.filter(row => row.MissingCount && scheme.Components.find(c => c.Id === row.ComponentId)?.Required !== false).map(row => `${row.Name} (${row.MissingCount})`);
    throw failure(`${pending.length} student score${pending.length === 1 ? ' is' : 's are'} incomplete for the full-term sheet. Required marks still missing: ${missing.join(', ') || 'review unresolved or exempt-only scores'}. To submit a completed test such as CA1, use Review individual tests.`, 409, 'ACADEMIC_SCORE_SHEET_INCOMPLETE');
  }
  return options.summary ? {Scores:scores,PendingStudentRefs:pending.map(row=>row.StudentRef),CompleteCount:roster.length-pending.length} : scores;
}

async function changeAcademicComponentReview(env, user, input, context) {
  const {existing, roster, state, permissions} = context;
  const reviews = await academicComponentReviews(existing, roster, state.studentScores);
  const review = reviews.find(row => row.ComponentId === clean(input.ComponentId));
  const target = clean(input.Status || input.TargetStatus), timestamp = nowIso();
  const update = academicComponentReviewTransition(existing, review, target, permissions,
    {timestamp, name:actorName(user), username:actorUsername(user)}, input.Reason, input.AllowPendingStudents === true);
  if (!update) return {ok:true,partialAcademicManagement:true,message:`${review.Name} is already ${target}. No duplicate review was recorded.`};
  const record = academicScoreSheetRecord(context, existing, user, timestamp, {
    ComponentReviews:{...(existing.ComponentReviews || {}), [review.ComponentId]:update}
  });
  const writes = [{collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,documentId:record.SheetId,
    data:withoutMetadata(record),...writePrecondition(existing,input.RevisionToken || input.SheetRevisionToken)},
    auditWrite(user, `TEST_${target.toUpperCase()}`, 'scoreSheet', record, `${review.Name}: ${review.Status} -> ${target}; ${review.CompleteCount} complete, ${review.MissingCount} pending${input.Reason ? `; ${clean(input.Reason)}` : ''}`)];
  Object.assign(writes[1].data,{ComponentId:review.ComponentId,ComponentName:review.Name,ReviewStatus:target,ScoreDigest:review.ScoreDigest,RosterCount:review.RosterCount});
  if (target === 'Submitted') await commitAcademicSubmission(env,context,user,input,'scorebook',writes);
  else await commitAcademicBatch(env,writes,'The marks or test review changed. Reload the saved test before continuing.');
  return {ok:true,partialAcademicManagement:true,reviewUpdate:update,message:`${review.Name} moved to ${target}; ${review.MissingCount} students remain pending. Other tests and all saved marks are unchanged.`};
}

export async function changeAcademicScoreSheetStatus(env, user = {}, input = {}, loadedContext = null) {
  const context = loadedContext || await academicScoreSheetContext(env, user, input, 'canEnterScores');
  const { permissions, scope, state, existing, roster } = context;
  if (!existing) throw failure('Save at least one draft score before changing the score-sheet status.', 409);
  if (clean(input.ComponentId)) return changeAcademicComponentReview(env,user,input,context);
  const target = oneOf(input.Status || input.TargetStatus, ACADEMIC_SCORE_SHEET_STATUSES, '');
  if (!target) throw failure('Choose Draft, Submitted, Approved or Locked.');
  const current = clean(existing.Status || 'Draft');
  if (target === 'Approved' && !permissions.canReviewScores) throw failure('Only an academic reviewer may approve submitted scores.', 403);
  if (target === 'Locked' && !permissions.canApproveScores) throw failure('Only an academic approver may lock approved scores.', 403);
  if (current === target && ['Submitted','Approved','Locked'].includes(target)) return {ok:true,partialAcademicManagement:true,message:`The sheet is already ${target}. No duplicate approval was recorded.`};
  const reason = clean(input.Reason).slice(0, 500);
  const normalTransition = (current === 'Draft' && target === 'Submitted')
    || (current === 'Submitted' && target === 'Approved')
    || (current === 'Approved' && target === 'Locked');
  const reopening = target === 'Draft' && ['Submitted', 'Approved', 'Locked'].includes(current);
  if (!normalTransition && !reopening) throw failure(`${current} score sheets cannot move directly to ${target}.`, 409, 'ACADEMIC_SCORE_STATUS_INVALID');
  const completion = ['Submitted','Approved','Locked'].includes(target)
    ? await assertAcademicScoreSheetComplete(state, existing, roster, {summary:true,allowPending:input.AllowPendingStudents === true || existing.AllowPendingStudents === true}) : null;
  if (target === 'Submitted') {
    const pending = new Set(completion.PendingStudentRefs.map(lower));
    const ready = roster.filter(row => !pending.has(lower(row.StudentRef)));
    const reviews = await academicComponentReviews(existing,ready,state.studentScores);
    if (reviews.some(row => row.UnlockedCompleteCount > 0)) throw failure('Lock recorded scores before submitting the full-term sheet.',409,'ACADEMIC_SCORE_LOCK_REQUIRED');
  }
  if (reopening && !permissions.canManageScoreCorrections) throw failure('Only an Admin or Management user may reopen recorded scores.', 403);
  if (reopening && !reason) throw failure('Enter the approved reason for reopening this score sheet.');
  const timestamp = nowIso();
  const eventName = target === 'Submitted' ? 'Submitted' : target === 'Approved' ? 'Approved' : target === 'Locked' ? 'Locked' : 'Reopened';
  const record = academicScoreSheetRecord(context, existing, user, timestamp, {
    Status: target,
    ...(completion ? {PendingStudentRefs:completion.PendingStudentRefs,AllowPendingStudents:completion.PendingStudentRefs.length > 0,
      ApprovedStudentCount:target === 'Submitted' ? 0 : completion.CompleteCount} : {}),
    [`${eventName}At`]: timestamp,
    [`${eventName}By`]: actorName(user),
    [`${eventName}ByUsername`]: actorUsername(user),
    ...(reopening ? {
      ReopenReason: reason,
      ScoreEditingReactivated: true,
      ScoreEditingReactivatedAt: timestamp,
      ScoreEditingReactivatedBy: actorName(user),
      ScoreEditingReactivatedByUsername: actorUsername(user),
      ScoreEditingReactivationReason: reason
    } : {})
  });
  const statusWrites = [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, documentId: record.SheetId,
      data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken || input.SheetRevisionToken) },
    auditWrite(user, eventName.toUpperCase(), 'scoreSheet', record, reason || `${current} -> ${target}; ${completion?.CompleteCount || 0} complete, ${completion?.PendingStudentRefs.length || 0} pending`, '', {before:existing, after:record, fields:['Status']})
  ];
  if (target === 'Submitted') await commitAcademicSubmission(env, context, user, input, 'scorebook', statusWrites);
  else await commitAcademicBatch(env, statusWrites, 'The score sheet changed while its status was being updated. Reload and try again.');
  return {
    ok: true,
    refreshAcademicManagement: true,
    message: reopening ? `Score sheet reopened as Draft: ${reason}` : `Score sheet moved from ${current} to ${target}: ${completion.CompleteCount} complete students; ${completion.PendingStudentRefs.length} students remain pending. Missing marks and all existing scores are unchanged.`
  };
}

export async function batchReviewAcademicScores(env, user = {}, input = {}) {
  requireCapability(user, 'canReviewScores');
  const items = input.Items;
  const target = clean(input.Status);
  if (!['Submitted','Approved'].includes(target) || !Array.isArray(items) || !items.length || items.length > 25) {
    throw failure('Choose Submit or Approve and between 1 and 25 subject sheets per batch.');
  }
  if (!clean(input.SessionId) || !clean(input.TermId) || !clean(input.SchoolSection)) throw failure('Choose a school section, session and term.');
  const outcomes = [], seen = new Set(), rosterProfiles = new Map();
  for (const item of items) {
    const key = `${clean(item.SheetId)}|${clean(item.ComponentId)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Never accept a branch, term or permissions override from an individual item.
    const request = {BranchId:input.BranchId,SchoolSection:input.SchoolSection,SessionId:input.SessionId,TermId:input.TermId,
      SheetId:clean(item.SheetId),ClassId:clean(item.ClassId),ArmId:clean(item.ArmId),SubjectId:clean(item.SubjectId),
      TeacherUsername:clean(item.TeacherUsername),ComponentId:clean(item.ComponentId),RevisionToken:clean(item.RevisionToken),
      Status:target,AllowPendingStudents:input.AllowPendingStudents === true};
    try {
      if (!request.SheetId || !request.ClassId || !request.ArmId || !request.SubjectId) throw failure('Choose a saved classroom subject sheet.');
      const context = await academicScoreSheetContext(env,user,request,'canReviewScores',
        ACADEMIC_SCOREBOOK_STATE_KEYS.filter(key=>!['scoreImports','scoreSyncBatches'].includes(key)),{workspaceRead:true,rosterProfiles});
      const result = await changeAcademicScoreSheetStatus(env,user,request,context);
      const saved = await getDocument(env,ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,request.SheetId);
      outcomes.push({SheetId:request.SheetId,ComponentId:request.ComponentId,ok:true,message:result.message,sheet:publicRecord(saved)});
    } catch (error) {
      outcomes.push({SheetId:request.SheetId,ComponentId:request.ComponentId,ok:false,message:clean(error.message),code:clean(error.code)});
    }
  }
  return {ok:true,partialAcademicManagement:true,batchReview:outcomes,
    message:`${outcomes.filter(row=>row.ok).length} subject sheets processed; ${outcomes.filter(row=>!row.ok).length} need attention. Saved marks were not changed.`};
}

async function loadAcademicCalculationScores(env, scope, sheets, studentRef = '') {
  const sheetIds = uniqueIds(sheets.map(row=>row.SheetId));
  if (clean(studentRef)) {
    // One pupil's correction needs only that pupil's scores, never every
    // classmate's marks. Sheet identity retains support for older arm metadata.
    const scores = await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores, {
      filters:[{field:'StudentRef',op:'==',value:clean(studentRef)}],pageSize:500,maxRows:50000,readTime:nowIso()
    });
    const selected = new Set(sheetIds);
    return scopedAcademicRows(scores.filter(row => selected.has(clean(row.SheetId))
      && lower(row.StudentRef) === lower(studentRef) && lower(row.BranchId || 'main') === lower(scope.branchId)),scope);
  }
  const groups = [];
  for (let offset=0; offset<sheetIds.length; offset+=10) groups.push(sheetIds.slice(offset,offset+10));
  const scores = [], readTime = nowIso();
  for (let offset=0; offset<groups.length; offset+=4) {
    const pages = await Promise.all(groups.slice(offset,offset+4).map(ids=>queryCollectionPages(env,
      ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores, {filters:[{field:'SheetId',op:'in',value:ids}],
        pageSize:500,maxRows:50000,readTime})));
    scores.push(...pages.flat());
  }
  const selected = new Set(sheetIds);
  // Sheet identity also finds older marks whose ArmId was never populated.
  return scopedAcademicRows(scores.filter(row=>selected.has(clean(row.SheetId))
    && lower(row.BranchId || 'main') === lower(scope.branchId)),scope);
}

async function academicTermResultContext(env, user, input, capability = 'canCalculateResults') {
  const calculation = capability === 'canCalculateResults';
  if (calculation && ['ClassId','ArmId','SessionId','TermId'].some(field=>!clean(input[field]))) {
    throw failure('Choose a class, classroom, academic session and term before calculating results.');
  }
  const context = await academicOperationalContext(env, user, input, capability, {
    ...(calculation ? {stateKeys:ACADEMIC_RESULT_CALCULATION_STATE_KEYS} : {}),
    scoreReadScope:{WorkspaceRead:true,ClassId:input.ClassId,SessionId:input.SessionId,TermId:input.TermId,
      ...(calculation ? {ResultCalculation:true,ArmId:input.ArmId} : {})}});
  const { scope, state, session, term } = context;
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  const arm = assertReference(findById(state.arms, input.ArmId), 'Choose an active classroom arm.');
  if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
  const selectedResult = calculation && clean(input.ResultId) ? findById(state.termResults, input.ResultId) : null;
  if (calculation && clean(input.ResultId)) {
    if (!selectedResult || selectedResult.SessionId !== session.SessionId || selectedResult.TermId !== term.TermId
      || selectedResult.ClassId !== schoolClass.ClassId || selectedResult.ArmId !== arm.ArmId) {
      throw failure('The result is not in the selected classroom and term.', 409);
    }
    if (lower(selectedResult.Status) !== 'calculated draft') throw failure('Reopen this result as a Calculated Draft before recalculating it.', 409);
    writePrecondition(selectedResult, resultRevisionToken(input, selectedResult.ResultId));
  }
  const scopeChain = academicPolicyScopeChain({
    BranchId: scope.branchId, SectionId: scope.section, ClassId: schoolClass.ClassId, SchoolClass: schoolClass
  });
  const [policyView, scores] = await Promise.all([
    loadAcademicPolicyView(env, {scope:scopeChain.at(-1),scopeChain,period:{Session:session.Name,Term:term.Name}}),
    calculation ? loadAcademicCalculationScores(env,scope,state.scoreSheets,selectedResult?.StudentRef) : Promise.resolve(null)
  ]);
  if (calculation) state.studentScores = scores;
  const policyRevisionIds = (policyView.Sources || []).map((row) => clean(row.RevisionId)).filter(Boolean);
  if (!policyRevisionIds.length) {
    throw failure('Activate the academic policy for this class and term before calculating results.', 409, 'ACADEMIC_RESULT_POLICY_REQUIRED');
  }
  const policy = normalizeAcademicPolicy(policyView.ActivePolicy || {});
  const policyIssues = academicPolicyIssues(policy, { forActivation: true });
  if (policyIssues.length) {
    throw failure(`Complete the active academic policy before calculating results: ${policyIssues[0].message}`, 409, 'ACADEMIC_RESULT_POLICY_INCOMPLETE');
  }
  return {
    ...context, schoolClass, arm, policy, policyRevisionIds,
    policyFingerprint: await academicResultPolicyFingerprint(policy)
  };
}

function academicTermResultId(scope, sessionId, termId, classId, armId, studentRef, resultType = 'End of Term') {
  const prefix = lower(resultType) === 'mid-term' ? 'midterm-result' : 'term-result';
  return academicId(prefix, scope.branchId, scope.section, sessionId, termId, classId, armId, studentRef);
}

const layoutArchiveCollection = 'academicScoreLayoutArchives';

async function reviewedAcademicScoreLayout(env, user, input, restore, commit) {
  const context = await academicScoreSheetContext(env,user,input,'canApplyScoreLayout',ACADEMIC_SCOREBOOK_STATE_KEYS.filter(key => key !== 'scoreImports'),{workspaceRead:true});
  const {existing, state, snapshotScheme: current} = context;
  if (!existing) throw failure('Choose a saved score sheet.',404);
  if (!context.permissions.canManageScoreCorrections && !existing.ScoreEditingReactivated)
    throw failure('An administrator must reactivate score editing for this subject before resolving corrections.',403);
  const action = restore ? 'RESTORE_SCORE_LAYOUT' : 'APPLY_REVIEWED_SCORE_LAYOUT';
  if (commit && input.PreviewToken && existing.LastLayoutReviewToken === input.PreviewToken && existing.LastLayoutReviewAction === action)
    return {ok:true,refreshAcademicManagement:true,message:'This reviewed change was already saved.'};
  const reason = clean(input.Reason);
  if (commit && (reason.length < 5 || reason.length > 500)) throw failure('Enter a correction reason of 5 to 500 characters.');
  const identity = Object.fromEntries(['SheetId','BranchId','SchoolSection','SessionId','TermId','ClassId','ArmId','SubjectId'].map(key => [key,existing[key]]));
  const scores = state.studentScores.filter(row => row.SheetId === existing.SheetId).sort((a,b)=>a.ScoreId.localeCompare(b.ScoreId));
  const ids = scores.map(row=>row.ScoreId);
  const refs = new Set(scores.map(row=>lower(row.StudentRef)));
  if (refs.size !== ids.length || new Set(ids).size !== ids.length || scores.some(row=>!row.StudentRef || !row.__updateTime || Object.entries(identity).some(([key,value])=>row[key] !== value)))
    throw failure('This sheet has ambiguous pupil records. Review their identities before changing the layout.',409);
  const selected = new Set((Array.isArray(input.MissingStudentRefs) ? input.MissingStudentRefs : []).map(lower));
  if ([...selected].some(ref=>!refs.has(ref))) throw failure('A selected pupil does not belong to this sheet.');
  const archives = existing.LayoutArchiveIds || [];
  const archiveId = restore ? clean(input.ArchiveId || archives.at(-1)) : '';
  const recoverEarlier = restore && input.RecoverEarlier === true;
  let target = context.activeScheme, snapshots = [], blocked = '';
  if (restore) {
    if (!archives.includes(archiveId)) throw failure('Choose a recovery copy from this sheet.',404);
    const manifest = await getDocument(env,layoutArchiveCollection,archiveId);
    if (!manifest || Object.entries(identity).some(([key,value])=>manifest[key]!==value)) throw failure('This recovery copy does not match the sheet.',409);
    target = academicAssessmentScheme({Assessment:{Components:manifest.PreviousComponents,GradeBands:manifest.PreviousGradeBands}},{RevisionId:manifest.PreviousAssessmentRevisionId});
    target.SourceRevisionIds = manifest.PreviousSourceRevisionIds;
    if (current.RevisionId !== manifest.AppliedAssessmentRevisionId) blocked = 'This copy belongs to a different layout revision. You can inspect its preserved scores.';
    snapshots = await getDocuments(env,layoutArchiveCollection,manifest.ScoreIds.map((_,i)=>archiveId+'__'+i));
    if (snapshots.some((s,i)=>!s || s.ArchiveId!==archiveId || s.Before.ScoreId!==manifest.ScoreIds[i] || s.Before.SheetId!==existing.SheetId))
      throw failure('The preserved pupil records are incomplete.',409);
    if (JSON.stringify(ids)!==JSON.stringify(manifest.ScoreIds)) blocked = 'The set of saved pupil records has changed. Review the preserved scores before restoring.';
  } else if (target?.RevisionId === current.RevisionId) blocked = 'This sheet already uses the active layout.';
  if (!target?.Ready) throw failure('The requested assessment layout is unavailable.',409);
  if (lower(existing.Status)!=='draft') blocked = 'Only a Draft sheet can change layout.';
  const lookup = new Map(snapshots.map(s=>[s.Before.ScoreId,s]));
  const plan = scores.map(previous=>{
    const snapshot = lookup.get(previous.ScoreId);
    const item = restore ? (snapshot && lower(snapshot.Before.StudentRef)===lower(previous.StudentRef)
      ? recoverLayoutRow(previous,snapshot,target,current,recoverEarlier)
      : {row:{StudentRef:previous.StudentRef,issue:'No matching preserved pupil record.'}})
      : reviewLayoutRow(previous,current,target,selected.has(lower(previous.StudentRef)),state.scoreSyncBatches);
    return {...item,previous};
  });
  if (restore) for (const s of snapshots.filter(s=>!ids.includes(s.Before.ScoreId))) {
    const item = recoverLayoutRow(s.After,s,target,current,false);
    plan.push({row:{...item.row,issue:'This pupil has no current score record.'}});
  }
  const token = await layoutDigest([action,identity,existing.__updateTime,target.RevisionId,archiveId,recoverEarlier,
    [...selected].sort(),context.roster.map(r=>r.StudentRef).sort(),plan.map(p=>[p.previous?.ScoreId,p.previous?.__updateTime,p.row,p.result])]);
  if (plan.some(p=>!p.result || !p.row.ca3Verified) && !blocked) blocked = 'Resolve the flagged pupils and review the comparison again.';
  const rosterWithoutScores = context.roster.filter(r=>!refs.has(lower(r.StudentRef))).length;
  if (!commit) return {ok:true,partialAcademicManagement:true,layoutReview:{token,blocked,rows:plan.map(p=>p.row),
    archives,archiveId,rosterWithoutScores,subject:context.subject.Name,room:context.schoolClass.Name+' / '+context.arm.Name}};
  if (input.PreviewToken!==token) throw failure('The sheet, layout or choices have changed. Review the latest comparison before saving.',409);
  if (blocked) throw failure(blocked,409);
  const timestamp = nowIso(), copyId = restore ? archiveId : 'layout-'+token;
  const writes = [], records = [];
  if (!restore) writes.push({collectionPath:layoutArchiveCollection,documentId:copyId,exists:false,restoreJsonTypes:true,data:{
    ...identity,ArchiveId:copyId,ScoreIds:ids,PreviousComponents:current.Components,PreviousGradeBands:current.GradeBands,
    PreviousAssessmentRevisionId:current.RevisionId,PreviousSourceRevisionIds:current.SourceRevisionIds || [],
    AppliedAssessmentRevisionId:target.RevisionId,CreatedAt:timestamp,CreatedBy:actorUsername(user),Reason:reason}});
  plan.forEach(({previous,result,row},i)=>{
    if (recoverEarlier) for (const correction of result.ManualScoreCorrections || []) {
      if (correction.LayoutRecovered === true) Object.assign(correction,{Reason:reason,CorrectedAt:timestamp,CorrectedBy:actorName(user),CorrectedByUsername:actorUsername(user)});
    }
    const record = {...previous,...result,AssessmentRevisionId:target.RevisionId,
      LockedComponentIds:academicRecordedScoreComponentIds(result.ComponentScores),LockedScoreCellIds:academicRecordedScoreCellIds(result.ComponentScores),
      UpdatedAt:timestamp,UpdatedBy:actorName(user),UpdatedByUsername:actorUsername(user)};
    records.push(record);
    if (!restore) writes.push({collectionPath:layoutArchiveCollection,documentId:copyId+'__'+i,exists:false,restoreJsonTypes:true,data:{ArchiveId:copyId,...identity,
      Before:withoutMetadata(previous),After:{ScoreId:previous.ScoreId,StudentRef:previous.StudentRef,ComponentScores:result.ComponentScores,Percentage:result.Percentage,
        CbtScoreSources:record.CbtScoreSources || [],ManualScoreCorrections:record.ManualScoreCorrections || []},
      KeptMissing:!!row.keptMissing,History:row.history,CbtRecords:row.cbtRecords || []}});
    writes.push({collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,documentId:previous.ScoreId,restoreJsonTypes:true,data:withoutMetadata(record),...writePrecondition(previous,previous.__updateTime)});
  });
  const sheet = academicScoreSheetRecord({...context,snapshotScheme:target},existing,user,timestamp,{
    ...academicScoreSheetCounts(records),LayoutArchiveIds:restore ? archives : [...archives,copyId],
    LastLayoutReviewAction:action,LastLayoutReviewToken:token,PreviousAssessmentRevisionId:current.RevisionId,
    AssessmentLayoutMigratedAt:timestamp,AssessmentLayoutMigratedBy:actorName(user),AssessmentLayoutMigratedByUsername:actorUsername(user)});
  writes.push(...academicScoreMembershipGuards(state,records),
    {collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,documentId:sheet.SheetId,data:withoutMetadata(sheet),...writePrecondition(existing,existing.__updateTime)},
    auditWrite(user,action,'scoreSheet',sheet,reason+' | '+copyId+(recoverEarlier?' | recover prior CA2 marks':'')));
  appendMarkHistory(writes, user, action, sheet, plan.map(({previous}, i) => ({previous, record:records[i]})), current.Components);
  await commitAcademicBatch(env,writes,'The sheet changed while saving. Review it again.',{allowLargeAtomicBatch:true});
  return {ok:true,refreshAcademicManagement:true,message:restore ? 'The reviewed scores and previous layout were restored.' : 'The reviewed layout was applied. The previous scores are available under Recover preserved scores.'};
}

export async function applyActiveAcademicScoreLayout(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env, user, input, 'canApplyScoreLayout');
  const { scope, state, existing } = context;
  if (!existing) throw failure('Create the Draft score sheet before applying an updated assessment layout.', 409, 'ACADEMIC_SCORE_SHEET_EMPTY');
  if (lower(existing.Status) !== 'draft') {
    throw failure('Only a Draft score sheet can adopt a newer assessment layout.', 409, 'ACADEMIC_SCORE_SHEET_LOCKED');
  }
  const activeScheme = await academicAssessmentForPeriod(env, scope, context.session, context.term, {
    schoolClass: context.schoolClass,
    subjectId: context.subject.SubjectId
  });
  if (clean(activeScheme.RevisionId) === clean(context.scheme.RevisionId)) {
    return { ok: true, refreshAcademicManagement: true, message: 'This Draft already uses the active assessment layout.' };
  }
  const timestamp = nowIso();
  const previousRevisionId = clean(context.scheme.RevisionId);
  const sheetScores = state.studentScores.filter((row) => row.SheetId === existing.SheetId);
  let migratedScores;
  try {
    migratedScores = sheetScores.map((previous) => {
      const calculated = migrateAcademicScoreLayout(context.snapshotScheme, activeScheme, previous);
      return {
        previous,
        record: {
          ...previous,
          AssessmentRevisionId: activeScheme.RevisionId,
          ...calculated,
          PreviousLayoutComponentScores: previous.ComponentScores || [],
          LockedComponentIds: academicRecordedScoreComponentIds(calculated.ComponentScores),
          LockedScoreCellIds: academicRecordedScoreCellIds(calculated.ComponentScores),
          AssessmentLayoutMigratedAt: timestamp,
          AssessmentLayoutMigratedBy: actorName(user),
          AssessmentLayoutMigratedByUsername: actorUsername(user),
          PreviousAssessmentRevisionId: previousRevisionId,
          UpdatedAt: timestamp,
          UpdatedBy: actorName(user),
          UpdatedByUsername: actorUsername(user)
        }
      };
    });
  } catch (error) {
    throw failure(`The active assessment layout cannot be applied safely: ${clean(error?.message || error)}`, 409, 'ACADEMIC_SCORE_LAYOUT_MIGRATION_UNSAFE');
  }
  const activeContext = { ...context, scheme: activeScheme, snapshotScheme: activeScheme };
  const sheet = academicScoreSheetRecord(activeContext, existing, user, timestamp, {
    ...academicScoreSheetCounts(migratedScores.map((item) => item.record)),
    AssessmentLayoutMigratedAt: timestamp,
    AssessmentLayoutMigratedBy: actorName(user),
    AssessmentLayoutMigratedByUsername: actorUsername(user),
    PreviousAssessmentRevisionId: previousRevisionId
  });
  const writes = migratedScores.map(({ previous, record }) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    documentId: record.ScoreId,
    data: withoutMetadata(record),
    ...writePrecondition(previous, previous.__updateTime)
  }));
  writes.push(...academicScoreMembershipGuards(state, migratedScores.map((item) => item.record)));
  writes.push({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,
    documentId: sheet.SheetId,
    data: withoutMetadata(sheet),
    ...writePrecondition(existing, input.RevisionToken || input.SheetRevisionToken)
  });
  writes.push(auditWrite(
    user,
    'APPLY_ACTIVE_SCORE_LAYOUT',
    'scoreSheet',
    sheet,
    `${previousRevisionId} -> ${activeScheme.RevisionId}; ${migratedScores.length} student score record${migratedScores.length === 1 ? '' : 's'}`
  ));
  appendMarkHistory(writes, user, 'MIGRATE_SCORE_CHANGES', sheet, migratedScores, context.snapshotScheme.Components);
  await commitAcademicBatch(env, writes, 'The score sheet changed while the active assessment layout was being applied. Reload and try again.');
  return {
    ok: true,
    refreshAcademicManagement: true,
    message: `The active assessment layout was applied for ${context.subject.Name}. ${migratedScores.length} student score record${migratedScores.length === 1 ? '' : 's'} preserved.`
  };
}

function resultRevisionToken(input = {}, resultId = '') {
  let supplied = input.RevisionTokens || {};
  if (typeof supplied === 'string') {
    try { supplied = JSON.parse(supplied); } catch (_error) { supplied = {}; }
  }
  return clean(supplied?.[resultId] || (clean(input.ResultId) === clean(resultId) ? input.RevisionToken : ''));
}

function academicResultEventWrite(user, result, eventType, details = '') {
  const eventId = `RESULT-EVENT-${Date.now()}-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  return {
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.resultEvents,
    documentId: eventId,
    exists: false,
    data: {
      RecordId: eventId, ResultEventId: eventId, ResultId: result.ResultId,
      StudentRef: result.StudentRef, SessionId: result.SessionId, TermId: result.TermId,
      ClassId: result.ClassId, ArmId: result.ArmId,
      EventType: clean(eventType), Status: clean(result.Status),
      Details: clean(details).slice(0, 1000),
      BranchId: result.BranchId, SchoolSection: result.SchoolSection,
      CreatedAt: nowIso(), CreatedBy: actorName(user), CreatedByUsername: actorUsername(user)
    }
  };
}

async function notifyAcademicResultLifecycle(env, user, scope, results, target, students = null) {
  if (!['Published', 'Withdrawn'].includes(target)) return;
  const people = students ? {students} : await loadPeople(env, user, scope, { staff: false }).catch(() => ({ students: [] }));
  const byStudent = new Map((people.students || []).map((row) => [lower(studentReference(row)), row]));
  const outcomes = await Promise.allSettled(results.map((result) => {
    const student = byStudent.get(lower(result.StudentRef)) || {};
    const contacts = academicParentContacts(student);
    if (!contacts.emails.length && !contacts.accountRefs.length) return {skipped:true};
    const name = clean(student.DisplayName || student.ApplicantName || student.StudentName || result.StudentRef);
    const published = target === 'Published';
    return createNotification(env, {
      EventKey: `academic-result:${result.ResultId}:${target}:${clean(published ? result.PublishedAt || result.UpdatedAt : result.UpdatedAt)}`,
      Type: published ? 'Term result published' : 'Term result withdrawn',
      Category: 'Academics', Audience: 'Parent', Channels: ['InApp', 'Push'],
      TargetEmails: contacts.emails, TargetAccountRefs: contacts.accountRefs,
      Title: published ? `${name}'s ${lower(result.ResultType) === 'mid-term' ? 'mid-term' : 'term'} result is published` : `${name}'s result is temporarily unavailable`,
      Message: published
        ? `The ${result.Term || 'current term'} result is published. Sign in to the parent dashboard; access remains subject to the school's active result policy.`
        : `The ${result.Term || 'term'} result was withdrawn for controlled correction and is no longer available to parents. The school will republish it after review.`,
      ActionUrl: 'parent-dashboard.html?section=results', RecordType: 'academicResult', RecordId: result.ResultId,
      BranchId: scope.branchId, SchoolSection: scope.section,
      ActorType: 'Staff', ActorId: actorUsername(user), CreatedBy: actorName(user)
    });
  }));
  return {warnings:outcomes.filter(row => row.status === 'rejected' || row.value?.skipped).length};
}

async function calculateAcademicResultsForType(env, user = {}, input = {}, resultType = 'End of Term') {
  const context = await academicTermResultContext(env, user, input, 'canCalculateResults');
  const { scope, state, session, term, schoolClass, arm, policy, policyRevisionIds, policyFingerprint } = context;
  const midTerm = lower(resultType) === 'mid-term';
  if (!midTerm && (input.NotTaughtSubjectIds || []).length) throw failure('Subjects not taught can be excluded only from a mid-term result.');
  const memberships = await academicOperationalStudentRoster(env, scope, state, state.studentMemberships.filter((row) => statusActive(row)
    && row.SessionId === session.SessionId && row.TermId === term.TermId
    && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId));
  if (memberships.length > 200) throw failure('Calculate at most 200 student results in one classroom batch.');
  const existingResults = state.termResults.filter((row) => row.SessionId === session.SessionId && row.TermId === term.TermId
    && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId
    && (midTerm ? lower(row.ResultType) === 'mid-term' : lower(row.ResultType || 'End of Term') !== 'mid-term'));
  const selectedResult = clean(input.ResultId) ? existingResults.find(row => row.ResultId === clean(input.ResultId)) : null;
  if (clean(input.ResultId)) {
    if (!selectedResult) throw failure('The selected result does not match this report type, classroom and term.', 409);
    if (lower(selectedResult.Status) !== 'calculated draft') throw failure('Reopen this result as a Calculated Draft before recalculating it.', 409);
    writePrecondition(selectedResult, resultRevisionToken(input, selectedResult.ResultId));
    if (!memberships.some(row => lower(row.StudentRef) === lower(selectedResult.StudentRef))) {
      throw failure('This student is no longer active in the selected classroom. Check their current placement.', 409);
    }
  }
  // A student's incomplete or already reviewed result must not hold classmates
  // back, including requests from older web/desktop clients without this flag.
  const allowPartial = true;
  const preservedResults = existingResults.filter(row => lower(row.Status) !== 'calculated draft'
    || (selectedResult && row.ResultId !== selectedResult.ResultId));
  const preservedRefs = new Set(preservedResults.map(row => lower(row.StudentRef)));
  const calculationMemberships = memberships.filter(row => !preservedRefs.has(lower(row.StudentRef))
    && (!selectedResult || lower(row.StudentRef) === lower(selectedResult.StudentRef)));
  if (!calculationMemberships.length) throw failure('There are no new or draft results to calculate. Existing reviewed, approved and published results remain unchanged.', 409);
  const ids = new Map();
  const references = new Map();
  await Promise.all(calculationMemberships.map(async membership => {
    // Arm transfers retain result IDs and parent links. Recalculate that same
    // draft, rather than creating a second result under the destination ID.
    const retained = existingResults.filter(row => lower(row.StudentRef) === lower(membership.StudentRef));
    if (retained.length > 1) throw failure('This student has duplicate results in the selected period. Resolve the duplicate references before recalculating.', 409);
    const id = retained[0]?.ResultId || academicTermResultId(scope, session.SessionId, term.TermId, schoolClass.ClassId, arm.ArmId, membership.StudentRef, resultType);
    ids.set(lower(membership.StudentRef), id);
    references.set(lower(membership.StudentRef), clean(findById(existingResults, id)?.ResultReference) || await academicResultReference(id));
  }));
  const calculation = (midTerm ? calculateAcademicMidTermResultDrafts : calculateAcademicTermResultDrafts)({
    CommentDefaults: await getDocument(env, 'settings', `academicResultCommentDefaults-${scope.branchId}`),
    SessionId: session.SessionId, AcademicSession: session.Name,
    TermId: term.TermId, Term: term.Name,
    ClassId: schoolClass.ClassId, ClassName: schoolClass.Name,
    SchoolStage: schoolClass.SchoolStage,
    ArmId: arm.ArmId, ArmName: arm.Name,
    Memberships: calculationMemberships,
    AllowPartialResults: allowPartial,
    ScoreSheets: state.scoreSheets,
    StudentScores: state.studentScores,
    Subjects: state.subjects,
    Attendance: state.studentAttendance,
    NotTaughtSubjectIds: midTerm ? input.NotTaughtSubjectIds : [],
    NotTaughtReason: midTerm ? input.NotTaughtReason : '',
    SchoolCalendar: state.schoolCalendars.find((row) => row.SessionId === session.SessionId && row.TermId === term.TermId) || null,
    TermDates: { StartDate: term.StartDate, EndDate: term.EndDate },
    RegisterLastDay: registerLastDay(term, arm.ArmId),
    AttendanceMode: 'Daily',
    ExistingResults: existingResults,
    PreservedResults: preservedResults.filter(row => memberships.some(member => lower(member.StudentRef) === lower(row.StudentRef))),
    Policy: policy,
    PolicyRevisionIds: policyRevisionIds,
    PolicyFingerprint: policyFingerprint,
    ResultIdFor: (membership) => ids.get(lower(membership.StudentRef)),
    ResultReferenceFor: (membership) => references.get(lower(membership.StudentRef))
  });
  if (!calculation.Ready && !(allowPartial && calculation.PendingResults?.length)) {
    const summary = calculation.Issues.slice(0, 5).join(' ');
    const remaining = calculation.Issues.length > 5 ? ` ${calculation.Issues.length - 5} more issue(s) require attention.` : '';
    throw failure(`${summary}${remaining}`, 409, 'ACADEMIC_RESULT_CALCULATION_BLOCKED', {
      issues: calculation.Issues,
      issueCount: calculation.Issues.length
    });
  }
  const timestamp = nowIso();
  const writes = [];
  calculation.Results.forEach((draft) => {
    const existing = findById(existingResults, draft.ResultId);
    const result = {
      ...(existing || {}), ...draft,
      SubjectSelectionSnapshot: subjectSelection(academicResultMembership(memberships.find((row) => lower(row.StudentRef) === lower(draft.StudentRef)), resultType, state.subjects)),
      SubjectChangeRecalculationRequired: false,
      CalculationPending: false, CalculationPendingIssues: [],
      RecordId: draft.ResultId,
      BranchId: scope.branchId, SchoolSection: scope.section,
      CalculationRevision: Number(existing?.CalculationRevision || 0) + 1,
      CalculatedAt: timestamp, CalculatedBy: actorName(user), CalculatedByUsername: actorUsername(user),
      CreatedAt: clean(existing?.CreatedAt) || timestamp,
      CreatedBy: clean(existing?.CreatedBy) || actorName(user),
      UpdatedAt: timestamp, UpdatedBy: actorName(user)
    };
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.termResults,
      documentId: result.ResultId,
      data: withoutMetadata(result),
      ...writePrecondition(existing, resultRevisionToken(input, result.ResultId))
    });
    writes.push(academicResultEventWrite(user, result, existing ? 'RECALCULATED' : 'CALCULATED',
      `${result.ResultType}; ${result.SubjectCount} subject(s); ${result.Attendance.RegisterType} attendance; policy ${result.PolicyFingerprint}${(result.NotTaughtSubjects || []).length ? `; Not taught this mid-term: ${result.NotTaughtSubjects.map(row => `${row.SubjectName}: ${row.Reason}`).join('; ')}` : ''}`));
  });
  // Retain any earlier draft and all its marks, but prevent stale drafts from
  // being published while the student's current calculation is incomplete.
  for (const pending of calculation.PendingResults || []) {
    const existing = existingResults.find(row => lower(row.StudentRef) === lower(pending.StudentRef));
    if (!existing || lower(existing.Status) !== 'calculated draft') continue;
    if (existing.CalculationPending && JSON.stringify(existing.CalculationPendingIssues) === JSON.stringify(pending.Issues)) continue;
    writes.push({collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.termResults,documentId:existing.ResultId,
      data:{CalculationPending:true,CalculationPendingIssues:pending.Issues},updateMask:['CalculationPending','CalculationPendingIssues'],
      ...writePrecondition(existing,resultRevisionToken(input,existing.ResultId))});
  }
  // Creating a result races the same membership revision as a transfer. This
  // prevents a new old-arm result appearing after its student's records moved.
  if (writes.length) writes.push(...academicScoreMembershipGuards(state, calculation.Results));
  if (writes.length) writes.push(auditWrite(user, existingResults.length ? 'RECALCULATE' : 'CALCULATE', 'termResult', {
    RecordId: `classroom-results-${schoolClass.ClassId}-${arm.ArmId}`,
    SessionId: session.SessionId, TermId: term.TermId,
    BranchId: scope.branchId, SchoolSection: scope.section
  }, `${calculation.Results.length} ${resultType} Calculated Draft result(s); ${(calculation.PendingResults || []).length} pending; ${preservedResults.length} existing reviewed or published results preserved; policy ${policyFingerprint}`));
  const committed = await commitAcademicBatch(env, writes, 'One or more term results changed while the classroom was being calculated. Reload and try again.', { allowLargeAtomicBatch: true });
  const message = `${calculation.Results.length} ${resultType.toLowerCase()} result${calculation.Results.length === 1 ? '' : 's'} calculated as Draft from recorded scores. ${(calculation.PendingResults || []).length} students remain pending; ${preservedResults.length} other saved results preserved.`;
  if (input.ResultResponseMode === 'delta') {
    // Keep preserved results current too: another officer may have reviewed or
    // published them since the client loaded its snapshot. No extra reads.
    const updatedResults = new Map(existingResults.map(row=>[row.ResultId,publicRecord(row)]));
    const events = [];
    writes.forEach((write,index)=>{
      const revision = clean(committed?.writeResults?.[index]?.updateTime);
      if (write.collectionPath === ACADEMIC_MANAGEMENT_COLLECTIONS.termResults) {
        const previous = write.updateMask ? findById(existingResults,write.documentId) : {};
        updatedResults.set(write.documentId,publicRecord({...previous,...write.data,__updateTime:revision}));
      } else if (write.collectionPath === ACADEMIC_MANAGEMENT_COLLECTIONS.resultEvents) {
        events.push(publicRecord({...write.data,__updateTime:revision}));
      }
    });
    return {ok:true,partialAcademicManagement:true,message,
      resultCalculationPending:calculation.PendingResults || [],resultCalculationPreserved:preservedResults.length,
      resultCalculationUpdate:{results:[...updatedResults.values()].map(academicResultWithWeightedComponents),events,scope:{BranchId:scope.branchId,SchoolSection:scope.section,
        SessionId:session.SessionId,TermId:term.TermId,ClassId:schoolClass.ClassId,ArmId:arm.ArmId,ResultType:resultType}}};
  }
  // Older desktop clients still expect the complete workspace response.
  const response = await academicOperationalResponse(env, user, input, scope, message);
  return {...response,resultCalculationPending:calculation.PendingResults || [],resultCalculationPreserved:preservedResults.length};
}

export async function calculateAcademicTermResults(env, user = {}, input = {}) {
  return calculateAcademicResultsForType(env, user, input, 'End of Term');
}

export async function calculateAcademicMidTermResults(env, user = {}, input = {}) {
  return calculateAcademicResultsForType(env, user, input, 'Mid-Term');
}

function academicTermResultIds(value) {
  let ids = value;
  if (typeof ids === 'string') {
    try { ids = JSON.parse(ids); } catch (_error) { ids = ids.split(','); }
  }
  return uniqueIds(Array.isArray(ids) ? ids : []);
}

async function academicSelectedResultContext(env, user, input, capability) {
  const context = await academicOperationalContext(env, user, input, capability, {
    stateKeys: ['sessions', 'terms'], view: 'results'
  });
  const ids = academicTermResultIds(input.ResultIds || [input.ResultId]);
  if (!ids.length || ids.length > 200) throw failure('Choose between 1 and 200 term results.');
  const rows = await getDocuments(env, ACADEMIC_MANAGEMENT_COLLECTIONS.termResults, ids);
  const selected = scopedAcademicRows(rows.filter(row => row && lower(row.BranchId || 'main') === lower(context.scope.branchId)), context.scope);
  if (selected.length !== ids.length || selected.some(row => row.SessionId !== input.SessionId || row.TermId !== input.TermId
    || (input.ClassId && row.ClassId !== input.ClassId) || (input.ArmId && row.ArmId !== input.ArmId)
    || (input.ResultType && (row.ResultType || 'End of Term') !== input.ResultType))) {
    throw failure('One or more selected results are outside this workspace or period. Refresh the result list.', 409);
  }
  context.state.termResults = selected;
  return context;
}

export async function previewAcademicTermResultWithdrawal(env, user = {}, input = {}) {
  const context = await academicSelectedResultContext(env, user, input, 'canPublishResults');
  const results = context.state.termResults;
  const eligible = results.filter((row) => ['published', 'locked'].includes(lower(row.Status)));
  if (eligible.length !== results.length) throw failure('Only Published or Locked results can be withdrawn.', 409);
  return {
    ok: true,
    message: `${eligible.length} published result${eligible.length === 1 ? '' : 's'} will become unavailable to parents immediately. The saved result snapshot and audit history will be retained.`,
    resultWithdrawalPreview: {
      ResultCount: eligible.length,
      ResultIds: eligible.map(row => row.ResultId),
      StudentRefs: eligible.map((row) => row.StudentRef),
      ParentAccessRemoved: true,
      SnapshotRetained: true,
      RequiresReason: true,
      RequiresReapprovalBeforeRepublishing: true
    }
  };
}

async function academicResultBatchRecipients(env, scope, results) {
  const references = uniqueIds(results.map(row=>row.StudentRef)), students = [];
  for (let offset=0;offset<references.length;offset+=10) {
    const refs=references.slice(offset,offset+10);
    const referenceVariants = values => [...new Set(values.flatMap(value => [value, lower(value), clean(value).toUpperCase()]))];
    const options={filters:[{field:'AdmissionNo',op:'in',value:referenceVariants(refs)}],pageSize:100,maxRows:1000};
    const rows=await queryCollectionPages(env,scopedCollectionPath('students',scope.branchId,scope.section),options);
    students.push(...rows.filter(row=>lower(row.BranchId || scope.branchId)===lower(scope.branchId)
      && lower(row.SchoolSection || scope.section)===lower(scope.section)));
    const missing=refs.filter(ref=>!students.some(row=>lower(studentReference(row))===lower(ref)));
    if (missing.length) students.push(...scopedAcademicRows((await queryCollectionPages(env,'students',{
      ...options,filters:[{field:'AdmissionNo',op:'in',value:referenceVariants(missing)},
        ...(scope.branchId==='main'?[]:[{field:'BranchId',op:'==',value:scope.branchId}])]
    })).filter(row=>lower(row.BranchId || 'main')===lower(scope.branchId)),scope));
  }
  return students;
}

export async function batchChangeAcademicResultStatus(env, user = {}, input = {}) {
  const action=clean(input.Status);
  if (!['Reviewed','Approved','Published','ReviewApprovePublish'].includes(action)) throw failure('Choose a batch result action.');
  requireWritableSubscription(user);
  requireCapability(user,['Published','ReviewApprovePublish'].includes(action)?'canPublishResults':'canReviewResults');
  if (action==='ReviewApprovePublish') requireCapability(user,'canReviewResults');
  if (['SessionId','TermId','ClassId','ArmId'].some(key=>!clean(input[key])) || !['Mid-Term','End of Term'].includes(input.ResultType)) {
    throw failure('Choose one classroom, academic session, term and report type.');
  }
  if (!Array.isArray(input.Items) || !input.Items.length || input.Items.length>25) throw failure('Choose between 1 and 25 results per batch.');
  const items=[...new Map(input.Items.map(item=>[clean(item.ResultId),{ResultId:clean(item.ResultId),RevisionToken:clean(item.RevisionToken)}])).values()];
  if (items.some(item=>!item.ResultId)) throw failure('Every selected result must have an identity.');
  const context=await academicOperationalContext(env,user,input,['Published','ReviewApprovePublish'].includes(action)?'canPublishResults':'canReviewResults',{
    view:'results',stateKeys:['sessions','terms','classes','arms','subjects','studentMemberships','scoreSheets','termResults'],
    scoreReadScope:{WorkspaceRead:true,ResultCalculation:true,SessionId:input.SessionId,TermId:input.TermId,ClassId:input.ClassId,ArmId:input.ArmId}
  });
  const {scope,state}=context;
  const arm=assertReference(findById(state.arms,input.ArmId),'Choose a valid classroom.');
  if (arm.ClassId!==input.ClassId) throw failure('The classroom does not belong to the selected class.');
  const selectedIds=new Set(items.map(item=>item.ResultId));
  const refs=uniqueIds(state.termResults.filter(row=>selectedIds.has(row.ResultId)).map(row=>row.StudentRef));
  const related=[];
  for (let offset=0;offset<refs.length;offset+=10) related.push(...scopedAcademicRows(await queryCollectionPages(env,
    ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,{filters:[{field:'BranchId',op:'==',value:scope.branchId},
      {field:'SessionId',op:'==',value:input.SessionId},{field:'TermId',op:'==',value:input.TermId},
      {field:'StudentRef',op:'in',value:refs.slice(offset,offset+10)}],pageSize:100,maxRows:1000}),scope));
  // The focused placement query can be newer than the initial context. Validate
  // and lock the same versions, including students moved out of this classroom.
  const selectedRefs=new Set(refs.map(lower));
  state.studentMemberships=[...state.studentMemberships.filter(row=>!selectedRefs.has(lower(row.StudentRef))),
    ...related.filter(row=>row.ClassId===input.ClassId && row.ArmId===input.ArmId)];
  state.studentScores=await loadAcademicCalculationScores(env,scope,state.scoreSheets);
  const batchScope={BranchId:scope.branchId,SchoolSection:scope.section,SessionId:input.SessionId,TermId:input.TermId,
    ClassId:input.ClassId,ArmId:input.ArmId,ResultType:input.ResultType};
  const plan=planAcademicResultBatch(state,batchScope,items,action,related);
  const timestamp=nowIso(),writes=[],resultWriteIndexes=new Map();
  for (const change of plan.changes) {
    const result={...change.previous};
    const events=[];
    if (change.pendingIssues) {
      result.CalculationPending=true;result.CalculationPendingIssues=change.pendingIssues;
      events.push(academicResultEventWrite(user,result,'PENDING_ASSESSMENTS','Batch check: missing or changed assessments; existing marks and result snapshot preserved.'));
    } else for (const target of change.stages) {
      Object.assign(result,{Status:target,PublicationStatus:target,UpdatedAt:timestamp,UpdatedBy:actorName(user),
        [`${target}At`]:timestamp,[`${target}By`]:actorName(user),[`${target}ByUsername`]:actorUsername(user)});
      events.push(academicResultEventWrite(user,result,target.toUpperCase(),'Selected batch result workflow.'));
    }
    resultWriteIndexes.set(result.ResultId,writes.length);
    writes.push({collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.termResults,documentId:result.ResultId,
      ...(change.pendingIssues ? {data:{CalculationPending:true,CalculationPendingIssues:change.pendingIssues},
        updateMask:['CalculationPending','CalculationPendingIssues']} : {data:withoutMetadata(result)}),
      ...writePrecondition(change.previous,change.previous.__updateTime)});
    writes.push(...events);
    plan.outcomes.find(row=>row.ResultId===result.ResultId).result=result;
  }
  const published=plan.target==='Published' ? plan.outcomes.filter(row=>['Updated','Already complete'].includes(row.Outcome)
    && row.result?.Status==='Published').map(row=>row.result) : [];
  const students=published.length?await academicResultBatchRecipients(env,scope,published):[];
  if (writes.length) writes.push(auditWrite(user,'BATCH_RESULT_WORKFLOW','termResult',{
    RecordId:`classroom-results-${input.ClassId}-${input.ArmId}`,...batchScope
  },`${action}: ${plan.outcomes.filter(row=>row.Outcome==='Updated').length} advanced; ${plan.outcomes.filter(row=>row.Outcome==='Pending').length} pending. Selected students only.`));
  const committed=await commitAcademicResultBatch(env,writes,batchScope,{
    refs:uniqueIds(plan.changes.map(change=>change.previous.StudentRef)),memberships:related,sheets:state.scoreSheets
  });
  const updates=plan.outcomes.filter(row=>row.result).map(outcome=>{
    const index=resultWriteIndexes.get(outcome.ResultId);
    const saved=publicRecord({...outcome.result,...(index===undefined?{}:{__updateTime:clean(committed?.writeResults?.[index]?.updateTime)})});
    outcome.result=academicResultWithWeightedComponents(saved);
    return outcome.result;
  });
  const notification=published.length?await notifyAcademicResultLifecycle(env,user,scope,published,'Published',students):null;
  const events=writes.filter(write=>write.collectionPath===ACADEMIC_MANAGEMENT_COLLECTIONS.resultEvents).map(write=>publicRecord(write.data));
  return {ok:true,partialAcademicManagement:true,batchResults:plan.outcomes,
    resultCalculationUpdate:{results:updates,events,scope:batchScope},notificationWarnings:notification?.warnings || 0,
    message:`${plan.outcomes.filter(row=>row.Outcome==='Updated').length} results advanced; ${plan.outcomes.filter(row=>row.Outcome==='Pending').length} students remain pending. Other outcomes are shown individually.`};
}

export async function changeAcademicTermResultStatus(env, user = {}, input = {}) {
  const target = ACADEMIC_TERM_RESULT_STATUSES.find((value) => lower(value) === lower(input.Status || input.TargetStatus));
  if (!target) throw failure('Choose a valid term-result status.');
  const capability = ['Published', 'Locked', 'Withdrawn'].includes(target) ? 'canPublishResults' : 'canReviewResults';
  const batchReopen = target === 'Calculated Draft' && input.ResultResponseMode === 'delta' && Array.isArray(input.ResultIds);
  if (batchReopen && (['SessionId','TermId','ClassId','ArmId'].some(field => !clean(input[field]))
    || !['Mid-Term','End of Term'].includes(input.ResultType))) throw failure('Choose one classroom, term and report type to reopen.');
  const context = target === 'Withdrawn' || batchReopen ? await academicSelectedResultContext(env, user, input, capability)
    : await academicOperationalContext(env, user, input, capability);
  const { scope, state } = context;
  const ids = academicTermResultIds(input.ResultIds || [input.ResultId]);
  if (!ids.length || ids.length > 200) throw failure('Choose between 1 and 200 term results.');
  let results = ids.map((id) => findById(state.termResults, id));
  if (results.some((row) => !row)) throw failure('One or more selected term results were not found.', 404);
  const outcomes = [];
  if (['Reviewed', 'Approved', 'Published', 'Locked'].includes(target)) {
    // Check each selected result separately. An incomplete student must never
    // prevent classmates from advancing, including through older clients.
    results = results.filter((result) => {
      const stages = ['Calculated Draft', 'Reviewed', 'Approved', 'Published', 'Locked'];
      if (stages.indexOf(result.Status) >= stages.indexOf(target)) {
        outcomes.push({ResultId:result.ResultId,StudentRef:result.StudentRef,Outcome:'Already complete',message:`Already ${result.Status}; unchanged.`});
        return false;
      }
      const membership = state.studentMemberships.find((row) => row.SessionId === result.SessionId && row.TermId === result.TermId
        && lower(row.StudentRef) === lower(result.StudentRef));
      const stale = result.CalculationPending || result.SubjectChangeRecalculationRequired || (membership && result.SubjectSelectionSnapshot
        && (academicSubjectSelectionChanged(academicResultMembership(membership, result.ResultType, state.subjects),
          academicResultMembership(result.SubjectSelectionSnapshot, result.ResultType, state.subjects))
          || membership.ClassId !== result.ClassId || membership.ArmId !== result.ArmId));
      const error = stale
        ? failure(result.CalculationPending ? `${result.StudentRef}'s result is pending incomplete assessments. Complete the missing tests and recalculate; other complete students may proceed.` : `${result.StudentRef}'s subjects changed after this result was calculated. Recalculate the draft before reviewing or publishing it.`, 409, 'ACADEMIC_SUBJECT_RESULT_STALE')
        : target === 'Published' && academicPolicyIssues(result.PolicySnapshot || {}, {forActivation:true}).length
          ? failure(`${result.StudentRef} has an incomplete policy snapshot and cannot be published. Recalculate it after activating the complete policy.`, 409, 'ACADEMIC_RESULT_POLICY_SNAPSHOT_INVALID')
          : !academicTermResultTransition(result.Status, target).Allowed
            ? failure(`This result cannot move directly to ${target}. Complete its preceding workflow stage first.`, 409, 'ACADEMIC_RESULT_STATUS_INVALID') : null;
      if (!error) return true;
      if (ids.length === 1) throw error;
      outcomes.push({ResultId:result.ResultId,StudentRef:result.StudentRef,Outcome:'Pending',message:error.message,code:error.code});
      return false;
    });
  }
  const reason = clean(input.Reason).slice(0, 500);
  const transitions = results.map((result) => academicTermResultTransition(result.Status, target));
  if (transitions.some((transition) => !transition.Allowed)) {
    throw failure(`The selected results cannot move directly to ${target}.`, 409, 'ACADEMIC_RESULT_STATUS_INVALID');
  }
  if (transitions.some((transition) => transition.RequiresReason) && !reason) {
    throw failure('Enter the approved reason for this result withdrawal or reopening.');
  }
  if (target === 'Withdrawn' && input.ImpactAcknowledged !== true) {
    throw failure('Preview and acknowledge the parent-access impact before withdrawing published results.', 409, 'ACADEMIC_RESULT_IMPACT_ACKNOWLEDGEMENT_REQUIRED');
  }
  if (!results.length) return {ok:true,partialAcademicManagement:true,resultWorkflowOutcomes:outcomes,
    message:`No results changed. ${outcomes.filter(row=>row.Outcome==='Pending').length} students remain pending; ${outcomes.filter(row=>row.Outcome==='Already complete').length} already complete.`};
  const timestamp = nowIso();
  const writes = [];
  results.forEach((existing) => {
    const event = target === 'Calculated Draft' ? 'Reopened' : target;
    const result = {
      ...existing,
      Status: target,
      PublicationStatus: target,
      UpdatedAt: timestamp, UpdatedBy: actorName(user),
      [`${event.replace(/\s+/g, '')}At`]: timestamp,
      [`${event.replace(/\s+/g, '')}By`]: actorName(user),
      [`${event.replace(/\s+/g, '')}ByUsername`]: actorUsername(user),
      ...(reason ? { [`${event.replace(/\s+/g, '')}Reason`]: reason } : {}),
      ...(target === 'Withdrawn' ? { WithdrawnFromStatus: existing.Status } : {})
    };
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.termResults,
      documentId: result.ResultId,
      data: withoutMetadata(result),
      ...writePrecondition(existing, resultRevisionToken(input, result.ResultId))
    });
    writes.push(academicResultEventWrite(user, result, event.toUpperCase(), reason || `${existing.Status} -> ${target}`));
  });
  writes.push(auditWrite(user, target.toUpperCase(), 'termResult', {
    RecordId: results[0].ResultId,
    SessionId: results[0].SessionId, TermId: results[0].TermId,
    BranchId: scope.branchId, SchoolSection: scope.section
  }, `${results.length} result(s): ${reason || `${results[0].Status} -> ${target}`}`));
  const committed = await commitAcademicBatch(env, writes, 'One or more selected term results changed while their status was being updated. Reload and try again.');
  if (batchReopen) {
    const changedResults = [], events = [];
    writes.forEach((write,index) => {
      const row=publicRecord({...write.data,__updateTime:committed?.writeResults?.[index]?.updateTime});
      if (write.collectionPath===ACADEMIC_MANAGEMENT_COLLECTIONS.termResults) changedResults.push(academicResultWithWeightedComponents(row));
      if (write.collectionPath===ACADEMIC_MANAGEMENT_COLLECTIONS.resultEvents) events.push(row);
    });
    return {ok:true,partialAcademicManagement:true,resultCalculationUpdate:{results:changedResults,events},
      resultWorkflowOutcomes:changedResults.map(row=>({ResultId:row.ResultId,StudentRef:row.StudentRef,Outcome:'Updated',message:target})),
      message:`${changedResults.length} results reopened. Recalculate the drafts before reviewing them again.`};
  }
  const batchWithdrawal = target === 'Withdrawn' && results.length > 1;
  const recipients = batchWithdrawal ? await academicResultBatchRecipients(env, scope, results).catch(() => []) : null;
  const notices = await notifyAcademicResultLifecycle(env, user, scope, results.map((existing) => ({
    ...existing, Status: target, UpdatedAt: timestamp
  })), target, recipients);
  const message = target === 'Withdrawn'
    ? `${results.length} result${results.length === 1 ? '' : 's'} withdrawn. Parent access has been removed.${notices?.warnings ? ` Check ${notices.warnings} parent notification(s).` : ''}`
    : `${results.length} term result${results.length === 1 ? '' : 's'} moved to ${target}. ${outcomes.filter(row=>row.Outcome==='Pending').length} students remain pending; their records are unchanged.`;
  const response = await academicOperationalResponse(env, user, input, scope, message);
  return {...response,resultWorkflowOutcomes:[...outcomes,...results.map(result=>({ResultId:result.ResultId,StudentRef:result.StudentRef,Outcome:'Updated',message:target}))]};
}

function branchResultCommentAdmin(user, permissions) {
  return permissions.canPublishResults && lower(user.schoolSectionAccess || user.SchoolSectionAccess || 'all') === 'all';
}

async function manageResultCommentDefaults(env, user, input, action) {
  const permissions = requireCapability(user, 'canPublishResults');
  if (!branchResultCommentAdmin(user, permissions)) throw failure('Result publication access to all sections in this branch is required.', 403);
  const requested = clean(input.BranchId || input.branchId);
  if (!requested || lower(requested) === 'all') throw failure('Select one branch for default result comments.', 400, 'ACADEMIC_BRANCH_REQUIRED');
  selectAssignedStaffBranch(user, requested);
  const scope = await academicScope(env, user, input);
  const branch = scope.structure.Branches.find(row => lower(row.Id || row.id) === scope.branchId);
  const branchInfo = { BranchId: scope.branchId, BranchName: clean(branch?.Name || branch?.name) || scope.branchId };
  const key = `academicResultCommentDefaults-${scope.branchId}`;
  const current = await getDocument(env, 'settings', key);
  const version = clean(current?.Version);
  const fields = ['TeacherRemark', 'PrincipalRemark'];
  const templates = Object.fromEntries(fields.map(field => [field, clean(current?.[field])]));
  const useScoreRanges = current?.UseScoreRanges === true;
  const scoreRanges = current?.ScoreRanges || suggestedScoreRanges();
  if (action === 'getresultcommentdefaults') return { ok: true, ...branchInfo, templates, version, useScoreRanges, scoreRanges };
  requireWritableSubscription(user);
  if (clean(input.Version) !== version) throw failure('Default comments changed. Reopen the settings to use the latest wording.', 409);
  const settingsWrite = { collectionPath: 'settings', documentId: key, ...writePrecondition(current, current?.__updateTime) };
  if (action === 'saveresultcommentdefaults') {
    const next = {};
    for (const field of fields) {
      if (typeof input[field] !== 'string') throw failure('Enter both default comments.');
      const value = clean(input[field]);
      if (value.length > 1000 || /[{}]/.test(value.replace(/\{(standardComment|average)\}/g, ''))) {
        throw failure('Use up to 1,000 characters and only the placeholders shown.');
      }
      next[field] = value;
    }
    if (input.UseScoreRanges !== undefined && typeof input.UseScoreRanges !== 'boolean') {
      throw failure('Choose whether to use score-range comments.');
    }
    const nextMode = input.UseScoreRanges ?? useScoreRanges;
    let nextRanges = scoreRanges;
    if (input.ScoreRanges !== undefined) {
      try { nextRanges = validatedScoreRanges(input.ScoreRanges); }
      catch (error) { throw failure(error.message); }
    }
    const nextSettings = { ...next, UseScoreRanges: nextMode, ScoreRanges: nextRanges };
    const Version = globalThis.crypto.randomUUID();
    await commitAcademicBatch(env, [
      { ...settingsWrite, restoreJsonTypes: true, data: { ...nextSettings, BranchId: scope.branchId, Version, UpdatedBy: actorName(user), UpdatedAt: nowIso() } },
      auditWrite(user, 'SAVE DEFAULT RESULT COMMENTS', 'resultCommentSettings', { RecordId: key, BranchId: scope.branchId }, 'Updated branch default wording.', '',
        { fields: [...fields, 'UseScoreRanges', 'ScoreRanges'], before: { ...templates, UseScoreRanges: useScoreRanges, ScoreRanges: scoreRanges }, after: nextSettings })
    ], 'Default comments changed. Reopen the settings before saving.');
    return { ok: true, ...branchInfo, version: Version, templates: next, useScoreRanges: nextMode, scoreRanges: nextRanges };
  }
  if (!version) throw failure('Save the default wording before applying it.');
  const cumulative = input.Kind === 'cumulative';
  if (!cumulative && input.Kind !== 'term') throw failure('Choose a result type.');
  const collection = ACADEMIC_MANAGEMENT_COLLECTIONS[cumulative ? 'cumulativeResults' : 'termResults'];
  const rows = await queryCollection(env, collection, {
    filters: [{ field: 'BranchId', op: '==', value: scope.branchId }, { field: 'Status', op: '==', value: 'Calculated Draft' }],
    select: ['RecordId','ResultId','CumulativeResultId','StudentRef','SessionId','TermId','FinalTermId','BranchId','SchoolSection',
      'Status','Subjects','SchoolStage','OverallAverage','PolicySnapshot','AutomaticComments', ...fields],
    orderBy: [{ field: '__name__' }], limit: 25, startAfterName: clean(input.Cursor)
  });
  const writes = [];
  let updated = 0;
  for (const row of rows) {
    if (row.BranchId !== scope.branchId || row.Status !== 'Calculated Draft') {
      throw failure('The draft batch could not be verified for this branch. Reload and try again.', 409);
    }
    const next = applyResultCommentDefaults(row, row, current, true);
    if (fields.every(field => next[field] === row[field])) continue;
    const data = { ...next, UpdatedAt: nowIso(), UpdatedBy: actorName(user) };
    writes.push({ collectionPath: collection, documentId: row.__id, literalDocumentId: true, restoreJsonTypes: true,
      ...writePrecondition(row, row.__updateTime), data, updateMask: Object.keys(data) },
      auditWrite(user, 'APPLY DEFAULT RESULT COMMENTS', cumulative ? 'cumulativeResult' : 'termResult', row,
        'Updated generated draft comments.', '', { fields, before: row, after: next }));
    updated++;
  }
  if (writes.length) {
    // Guard the chosen wording and every result in the same atomic commit.
    writes.push({ ...settingsWrite, data: { Version: version }, updateMask: ['Version'] });
    await commitAcademicBatch(env, writes, 'A draft or its defaults changed. Apply again to continue safely.');
  }
  return { ok: true, ...branchInfo, updated, checked: rows.length, nextCursor: rows.length === 25 ? rows.at(-1).__name : '' };
}

export async function saveAcademicTermResultRemarks(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canEnterScores', {
    stateKeys: ACADEMIC_RESULTS_STATE_KEYS, view: 'results'
  });
  const { permissions, scope, state } = context;
  const existing = findById(state.termResults, input.ResultId);
  if (!existing) throw failure('Choose a calculated term result.', 404);
  if (lower(existing.Status) !== 'calculated draft') {
    throw failure('Remarks can change only while the result is a Calculated Draft.', 409, 'ACADEMIC_RESULT_REMARKS_LOCKED');
  }
  if (permissions.teacherView) {
    const assigned = state.teacherAllocations.some((row) => statusActive(row)
      && row.SessionId === existing.SessionId && row.TermId === existing.TermId
      && row.ClassId === existing.ClassId && row.ArmId === existing.ArmId
      && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole))
      && lower(row.TeacherUsername) === actorUsername(user));
    if (!assigned) throw failure('Only this classroom’s Form Teacher or Assistant may enter the teacher remark.', 403);
  }
  const timestamp = nowIso();
  const result = {
    ...existing,
    TeacherRemark: clean(input.TeacherRemark).slice(0, 1000),
    Recommendation: clean(input.Recommendation).slice(0, 1000),
    ...(permissions.canPublishResults ? { PrincipalRemark: clean(input.PrincipalRemark).slice(0, 1000) } : {}),
    UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  result.AutomaticComments = editedResultCommentOrigins(existing, result);
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.termResults, documentId: result.ResultId,
      data: withoutMetadata(result), ...writePrecondition(existing, input.RevisionToken) },
    academicResultEventWrite(user, result, 'REMARKS_UPDATED', 'Draft result comments updated.'),
    auditWrite(user, 'UPDATE_REMARKS', 'termResult', result, 'Draft result comments updated.')
  ], 'This result changed while its remarks were being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, `${result.StudentRef} result remarks saved.`);
}

function academicOutcomeEventWrite(user, collectionPath, prefix, record, eventType, details = '') {
  const eventId = `${prefix}-EVENT-${Date.now()}-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const identity = prefix === 'CUMULATIVE'
    ? { CumulativeEventId: eventId, CumulativeResultId: record.CumulativeResultId }
    : prefix === 'PROMOTION'
      ? { PromotionEventId: eventId, PromotionDecisionId: record.PromotionDecisionId }
      : { TranscriptEventId: eventId, TranscriptId: record.TranscriptId };
  return {
    collectionPath,
    documentId: eventId,
    exists: false,
    data: {
      RecordId: eventId,
      ...identity,
      StudentRef: record.StudentRef,
      SessionId: clean(record.SessionId),
      TermId: clean(record.FinalTermId || record.TermId),
      ClassId: clean(record.ClassId),
      ArmId: clean(record.ArmId),
      EventType: clean(eventType),
      Status: clean(record.Status),
      Details: clean(details).slice(0, 1000),
      BranchId: record.BranchId,
      SchoolSection: record.SchoolSection,
      CreatedAt: nowIso(),
      CreatedBy: actorName(user),
      CreatedByUsername: actorUsername(user)
    }
  };
}

async function academicOutcomeReference(recordIdValue, prefix) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean(recordIdValue)));
  return `${prefix}-${[...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('').slice(0, 16).toUpperCase()}`;
}

function academicCumulativeResultId(scope, sessionId, classId, armId, studentRef) {
  return academicId('cumulative-result', scope.branchId, scope.section, sessionId, classId, armId, studentRef);
}


const decisionCollection='academicCumulativeDecisions';
export async function applyCumulativeDecisions(scope,members,reports,scores,readiness,load){
  const items=readiness.issues.filter(x=>x.ResultId && x.Reason==='Recalculation required');
  if(!items.length)return readiness;
  const ids=await Promise.all(items.map(async x=>{
    const r=reports.find(r=>r.ResultId===x.ResultId);
    const s=scores.find(s=>lower(s.SheetId)===lower(x.SheetId)&&lower(s.StudentRef)===lower(x.StudentRef));
    const material=JSON.stringify([scope.branchId,scope.section,r.SessionId,x.TermId,x.StudentRef,x.ResultId,x.SubjectId,x.SheetId,
      r.__updateTime,r.CalculatedAt,r.PublishedAt,s.__updateTime,s.UpdatedAt,x.Saved,x.Current,
      r.Subjects.find(t=>t.SubjectId===x.SubjectId)?.ComponentScores,s.ComponentScores]);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(material));
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  }));
  const rows=await load(ids),decisions=[];
  items.forEach((x,i)=>{
    const row=rows[i];
    if(!row){x.DecisionId=ids[i];return;}
    if(row.DecisionId!==ids[i] || !['retain','accept'].includes(row.Decision))throw failure('Invalid cumulative decision.',409);
    x.Decision=row.Decision;
    decisions.push(row);
    if(row.Decision==='accept')x.Reason='Correction accepted - recalculate and republish';
  });
  const issues=readiness.issues.filter(x=>x.Decision!=='retain');
  const held=new Set(issues.map(x=>lower(x.StudentRef)));
  return {...readiness,issues,decisions,ready:members.map(m=>m.StudentRef).filter(ref=>!held.has(lower(ref)))};
}

export function cumulativeDecisionWrites(user,scope,sessionId,readiness,input){
  requireCapability(user,'canPublishResults');
  const {Decision,DecisionIds:ids}=input;
  const reason=typeof input.DecisionReason==='string'?input.DecisionReason.trim():'';
  if(!reason || reason.length>500)throw failure('Enter a reason of up to 500 characters.');
  if(!['retain','accept'].includes(Decision)||!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length)
    throw failure('Choose a decision and 1 to 100 different discrepancies.');
  const BatchId=crypto.randomUUID(),DecidedAt=nowIso();
  return ids.flatMap(id=>{
    const item=readiness.issues.find(x=>x.DecisionId && x.DecisionId===id);
    if(!item)throw failure('This selection changed or was already decided. Refresh readiness.',409);
    const data={...item,BranchId:scope.branchId,SchoolSection:scope.section,SessionId:sessionId,
      Decision,DecisionReason:reason,BatchId,DecidedAt,Officer:actorName(user),Username:actorUsername(user),Role:clean(user.role||user.Role)};
    return [{collectionPath:decisionCollection,documentId:id,exists:false,data},
      auditWrite(user,Decision==='retain'?'RETAIN_PUBLISHED':'ACCEPT_CORRECTED','cumulativeDecision',{...data,RecordId:id},
        [BatchId,item.Term,item.Subject,'Published '+item.Saved,'Scorebook '+item.Current,reason].join(' | '))];
  });
}

async function checkCumulativeSources(env,scope,members,policy,existing = []) {
  const refs = uniqueIds(members.map(row=>row.StudentRef));
  const reports = [], readTime = nowIso();
  for (let i=0; i<refs.length; i+=10) {
    const rows = await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.termResults, {
      filters:[{field:'BranchId',op:'==',value:scope.branchId},{field:'SessionId',op:'==',value:members[0].SessionId},
        {field:'StudentRef',op:'in',value:refs.slice(i,i+10)}],pageSize:500,maxRows:50000,readTime});
    reports.push(...scopedAcademicRows(rows,scope).filter(row=>lower(row.ResultType)!=='mid-term'));
  }
  const subjects = reports.flatMap(row=>row.Subjects || []).filter(row=>row.SheetId);
  const scores = subjects.length ? await loadAcademicCalculationScores(env,scope,subjects) : [];
  const readiness=cumulativeReadiness(members,reports,scores,policy.Cumulative,existing);
  return {reports,readiness:await applyCumulativeDecisions(scope,members,reports,scores,readiness,
    ids=>getDocuments(env,decisionCollection,ids))};
}

export async function calculateAcademicCumulativeResults(env, user = {}, input = {}, decide=false) {
  if(decide)requireCapability(user,'canPublishResults');
  const context = await academicTermResultContext(env, user, input, 'canCalculateCumulativeResults');
  const { scope, state, session, term, schoolClass, arm, policy, policyRevisionIds, policyFingerprint } = context;
  const cumulativeIssues = academicCumulativePolicyIssues(policy);
  if (cumulativeIssues.length) {
    throw failure(`Complete the cumulative-result policy before calculating: ${cumulativeIssues[0].message}`, 409, 'ACADEMIC_CUMULATIVE_POLICY_INCOMPLETE');
  }
  let memberships = state.studentMemberships.filter((row) => statusActive(row)
    && row.SessionId === session.SessionId && row.TermId === term.TermId
    && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId);
  if (memberships.length > 200) throw failure('Calculate at most 200 cumulative results in one classroom batch.');
  const existingResults = state.cumulativeResults.filter((row) => row.SessionId === session.SessionId
    && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId);
  const {reports, readiness} = await checkCumulativeSources(env,scope,memberships,policy,existingResults);
  if(decide){
    const writes=cumulativeDecisionWrites(user,scope,session.SessionId,readiness,input);
    await commitAcademicBatch(env,writes,'A decision already exists. Refresh readiness.');
    return {ok:true,recorded:writes.length/2};
  }
  if (input.ReadinessOnly === true) return {ok:true, readiness};
  if (readiness.issues.length && input.ProceedUnaffected !== true)
    throw failure('Run the cumulative readiness check and resolve or exclude affected pupils.',409,'CUMULATIVE_NOT_READY');
  memberships = memberships.filter(row => readiness.ready.includes(row.StudentRef));
  if (!memberships.length) throw failure('No pupils are ready for cumulative calculation.',409);
  if (input.ProceedUnaffected === true && JSON.stringify([...readiness.ready].sort()) !==
      JSON.stringify([...(input.ReadyRefs || [])].sort())) throw failure('Readiness changed. Check the classroom again.',409);
  const ids = new Map();
  const references = new Map();
  for (const membership of memberships) {
    const id = academicCumulativeResultId(scope, session.SessionId, schoolClass.ClassId, arm.ArmId, membership.StudentRef);
    ids.set(lower(membership.StudentRef), id);
    references.set(lower(membership.StudentRef), clean(findById(existingResults, id)?.CumulativeReference)
      || await academicOutcomeReference(id, 'CR'));
  }
  const calculation = calculateAcademicCumulativeDrafts({
    CommentDefaults: await getDocument(env, 'settings', `academicResultCommentDefaults-${scope.branchId}`),
    SessionId: session.SessionId,
    AcademicSession: session.Name,
    FinalTermId: term.TermId,
    ClassId: schoolClass.ClassId,
    ClassName: schoolClass.Name,
    SchoolStage: schoolClass.SchoolStage,
    ArmId: arm.ArmId,
    ArmName: arm.Name,
    Memberships: memberships,
    TermResults: reports,
    VerifiedPublishedResults: new Set(reports.filter(row => readiness.ready.some(ref => lower(ref) === lower(row.StudentRef)))),
    Subjects: state.subjects,
    ExistingResults: existingResults,
    Policy: policy,
    PolicyRevisionIds: policyRevisionIds,
    PolicyFingerprint: policyFingerprint,
    ResultIdFor: (membership) => ids.get(lower(membership.StudentRef)),
    ResultReferenceFor: (membership) => references.get(lower(membership.StudentRef))
  });
  if (!calculation.Ready) {
    const summary = calculation.Issues.slice(0, 5).join(' ');
    const remaining = calculation.Issues.length > 5 ? ` ${calculation.Issues.length - 5} more issue(s) require attention.` : '';
    throw failure(`${summary}${remaining}`, 409, 'ACADEMIC_CUMULATIVE_CALCULATION_BLOCKED', {
      issues: calculation.Issues,
      issueCount: calculation.Issues.length
    });
  }
  const timestamp = nowIso();
  const writes = [];
  calculation.Results.forEach((draft) => {
    const existing = findById(existingResults, draft.CumulativeResultId);
    const result = {
      ...(existing || {}),
      ...draft,
      RecordId: draft.CumulativeResultId,
      BranchId: scope.branchId,
      SchoolSection: scope.section,
      CalculationRevision: Number(existing?.CalculationRevision || 0) + 1,
      CalculatedAt: timestamp,
      CalculatedBy: actorName(user),
      CalculatedByUsername: actorUsername(user),
      CreatedAt: clean(existing?.CreatedAt) || timestamp,
      CreatedBy: clean(existing?.CreatedBy) || actorName(user),
      UpdatedAt: timestamp,
      UpdatedBy: actorName(user)
    };
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cumulativeResults,
      documentId: result.CumulativeResultId,
      data: withoutMetadata(result),
      ...writePrecondition(existing, resultRevisionToken(input, result.CumulativeResultId))
    });
    writes.push(academicOutcomeEventWrite(
      user,
      ACADEMIC_MANAGEMENT_COLLECTIONS.cumulativeEvents,
      'CUMULATIVE',
      result,
      existing ? 'RECALCULATED' : 'CALCULATED',
      `${result.SubjectCount} subject(s); ${result.ContributingResultIds.length} published or locked term result(s); policy ${policyFingerprint}`
    ));
  });
  writes.push(auditWrite(user, existingResults.length ? 'RECALCULATE' : 'CALCULATE', 'cumulativeResult', {
    RecordId: `cumulative-${schoolClass.ClassId}-${arm.ArmId}`,
    SessionId: session.SessionId,
    TermId: term.TermId,
    BranchId: scope.branchId,
    SchoolSection: scope.section
  }, `${calculation.Results.length} Calculated Draft cumulative result(s); policy ${policyFingerprint}`));
  await commitAcademicBatch(env, writes, 'One or more cumulative results changed while the classroom was being calculated. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope,
    `${calculation.Results.length} cumulative result${calculation.Results.length === 1 ? '' : 's'} calculated as Draft from published or locked term results. ${readiness.total - memberships.length} excluded.`);
}

export async function changeAcademicCumulativeStatus(env, user = {}, input = {}) {
  const target = ACADEMIC_CUMULATIVE_STATUSES.find((value) => lower(value) === lower(input.Status || input.TargetStatus));
  if (!target) throw failure('Choose a valid cumulative-result status.');
  const context = await academicOperationalContext(env, user, input, 'canCalculateCumulativeResults');
  const ids = academicTermResultIds(input.CumulativeResultIds || [input.CumulativeResultId]);
  if (!ids.length || ids.length > 200) throw failure('Choose between 1 and 200 cumulative results.');
  const results = ids.map((id) => findById(context.state.cumulativeResults, id));
  if (results.some((row) => !row)) throw failure('One or more selected cumulative results were not found.', 404);
  const transitions = results.map((result) => academicCumulativeTransition(result.Status, target));
  if (transitions.some((transition) => !transition.Allowed)) {
    throw failure(`The selected cumulative results cannot move directly to ${target}.`, 409, 'ACADEMIC_CUMULATIVE_STATUS_INVALID');
  }
  // A draft can become stale between calculation and approval, even after a term was republished.
  if (target !== 'Calculated Draft') {
    const first = results[0];
    if (results.some(row=>row.SessionId!==context.session.SessionId || row.ClassId!==first.ClassId ||
        row.ArmId!==first.ArmId || row.FinalTermId!==context.term.TermId))
      throw failure('Choose results from the selected final classroom and period.',409);
    const source = await academicTermResultContext(env,user,{...input,View:'outcomes',ClassId:first.ClassId,ArmId:first.ArmId},'canCalculateCumulativeResults');
    const {reports,readiness} = await checkCumulativeSources(env,context.scope,results,source.policy);
    const current = new Map(reports.filter(row=>['locked','published'].includes(lower(row.Status))).map(row=>[row.ResultId,row]));
    if (readiness.issues.length || results.some(row=>
      (row.ContributingResultIds || []).some(id=>!current.has(id) || current.get(id).CalculatedAt > row.CalculatedAt) ||
      (row.Subjects || []).some(subject=>(subject.Terms || []).some(term=>{
        if (!term.ResultId || term.Missing) return false;
        const saved = current.get(term.ResultId)?.Subjects?.find(s=>lower(s.SubjectId)===lower(subject.SubjectId));
        return !saved || Math.abs(Number(saved.Total ?? saved.WeightedTotal)-Number(term.Total)) > 0.00501;
      }))))
      throw failure('Term marks or results need review. Run the cumulative readiness check and recalculate affected drafts.',409,'CUMULATIVE_STALE');
  }
  const reason = clean(input.Reason).slice(0, 500);
  if (transitions.some((transition) => transition.RequiresReason) && !reason) throw failure('Enter the approved reason for reopening these results.');
  const timestamp = nowIso();
  const writes = [];
  results.forEach((existing) => {
    const result = {
      ...existing,
      Status: target,
      UpdatedAt: timestamp,
      UpdatedBy: actorName(user),
      [`${target.replace(/\s+/g, '')}At`]: timestamp,
      [`${target.replace(/\s+/g, '')}By`]: actorName(user),
      ...(reason ? { ReopenReason: reason } : {})
    };
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cumulativeResults,
      documentId: result.CumulativeResultId,
      data: withoutMetadata(result),
      ...writePrecondition(existing, resultRevisionToken(input, result.CumulativeResultId))
    });
    writes.push(academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.cumulativeEvents,
      'CUMULATIVE', result, target.toUpperCase(), reason || `${existing.Status} -> ${target}`));
  });
  writes.push(auditWrite(user, target.toUpperCase(), 'cumulativeResult', {
    RecordId: ids.join(',').slice(0, 250),
    SessionId: context.session.SessionId,
    TermId: context.term.TermId,
    BranchId: context.scope.branchId,
    SchoolSection: context.scope.section
  }, reason || `${results.length} cumulative result(s) moved to ${target}.`));
  await commitAcademicBatch(env, writes, 'One or more cumulative results changed while their status was being updated. Reload and try again.');
  return academicOperationalResponse(env, user, input, context.scope,
    `${results.length} cumulative result${results.length === 1 ? '' : 's'} moved to ${target}.`);
}

export async function saveAcademicCumulativeResultRemarks(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canCalculateCumulativeResults', {
    stateKeys: ACADEMIC_OUTCOMES_STATE_KEYS, view: 'outcomes'
  });
  const { permissions, scope, state } = context;
  const existing = findById(state.cumulativeResults, input.CumulativeResultId);
  if (!existing) throw failure('Choose a calculated cumulative result.', 404);
  if (lower(existing.Status) !== 'calculated draft') {
    throw failure('Comments can change only while the cumulative result is a Calculated Draft.', 409, 'ACADEMIC_CUMULATIVE_REMARKS_LOCKED');
  }
  const timestamp = nowIso();
  const result = {
    ...existing,
    TeacherRemark: clean(input.TeacherRemark).slice(0, 1000),
    PrincipalRemark: clean(input.PrincipalRemark).slice(0, 1000),
    Recommendation: clean(input.Recommendation).slice(0, 1000),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  result.AutomaticComments = editedResultCommentOrigins(existing, result);
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cumulativeResults, documentId: result.CumulativeResultId,
      data: withoutMetadata(result), ...writePrecondition(existing, input.RevisionToken) },
    academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.cumulativeEvents,
      'CUMULATIVE', result, 'REMARKS_UPDATED', 'Draft cumulative-result comments updated.'),
    auditWrite(user, 'UPDATE_REMARKS', 'cumulativeResult', result, 'Draft cumulative-result comments updated.')
  ], 'This cumulative result changed while its comments were being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope, `${result.StudentRef} cumulative-result comments saved.`);
}

function academicPromotionDecisionId(scope, sessionId, classId, armId, studentRef) {
  return academicId('promotion-decision', scope.branchId, scope.section, sessionId, classId, armId, studentRef);
}

export async function calculateAcademicPromotionDecisions(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManagePromotions');
  const { scope, state, session } = context;
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose a class.');
  const arm = assertReference(findById(state.arms, input.ArmId), 'Choose a classroom arm.');
  if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
  const cumulative = state.cumulativeResults.filter((row) => lower(row.Status) === 'locked'
    && row.SessionId === session.SessionId && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId);
  if (!cumulative.length) throw failure('Lock the classroom cumulative results before calculating promotion decisions.', 409, 'ACADEMIC_CUMULATIVE_LOCK_REQUIRED');
  const existingDecisions = state.promotionDecisions.filter((row) => row.SessionId === session.SessionId
    && row.ClassId === schoolClass.ClassId && row.ArmId === arm.ArmId);
  const immutable = existingDecisions.find((row) => lower(row.Status) !== 'draft');
  if (immutable) throw failure(`${immutable.StudentRef} already has a ${immutable.Status} promotion decision. Reopen it before recalculating.`, 409, 'ACADEMIC_PROMOTION_IMMUTABLE');
  const resitStarted = existingDecisions.find((row) => clean(row.ProbationResitStatus));
  if (resitStarted) {
    throw failure(`${resitStarted.StudentRef} already has a probation re-sit record. Its captured decision cannot be recalculated.`, 409, 'ACADEMIC_PROBATION_RESIT_RECALCULATION_BLOCKED');
  }
  const timestamp = nowIso();
  const writes = [];
  cumulative.forEach((result) => {
    const id = academicPromotionDecisionId(scope, session.SessionId, schoolClass.ClassId, arm.ArmId, result.StudentRef);
    const existing = findById(existingDecisions, id);
    const recommendation = evaluateAcademicPromotionDecision(result, result.PolicySnapshot || {});
    const probationResitPolicy = normalizeAcademicPolicy(result.PolicySnapshot || {}).Promotion.ProbationResit;
    const decision = {
      ...(existing || {}),
      RecordId: id,
      PromotionDecisionId: id,
      CumulativeResultId: result.CumulativeResultId,
      CumulativeReference: result.CumulativeReference,
      StudentRef: result.StudentRef,
      SessionId: session.SessionId,
      AcademicSession: session.Name,
      FinalTermId: result.FinalTermId,
      ClassId: schoolClass.ClassId,
      ClassName: schoolClass.Name,
      SchoolStage: clean(result.SchoolStage || schoolClass.SchoolStage),
      ArmId: arm.ArmId,
      ArmName: arm.Name,
      DepartmentId: result.DepartmentId,
      OverallAverage: result.OverallAverage,
      AttendancePercentage: result.Attendance?.AttendancePercentage || 0,
      ...recommendation,
      FinalOutcome: recommendation.RecommendedOutcome,
      ProbationResitAllowed: probationResitPolicy.Enabled === true && recommendation.RecommendedOutcome === 'Probation',
      ProbationResitPassPercentage: probationResitPolicy.PassPercentage,
      OverrideReason: '',
      Status: 'Draft',
      PolicyRevisionIds: result.PolicyRevisionIds || [],
      PolicyFingerprint: result.PolicyFingerprint,
      PolicySnapshot: result.PolicySnapshot,
      BranchId: scope.branchId,
      SchoolSection: scope.section,
      CalculatedAt: timestamp,
      CalculatedBy: actorName(user),
      CreatedAt: clean(existing?.CreatedAt) || timestamp,
      CreatedBy: clean(existing?.CreatedBy) || actorName(user),
      UpdatedAt: timestamp,
      UpdatedBy: actorName(user)
    };
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.promotionDecisions,
      documentId: id,
      data: withoutMetadata(decision),
      ...writePrecondition(existing, resultRevisionToken(input, id))
    });
    writes.push(academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.promotionEvents,
      'PROMOTION', decision, existing ? 'RECALCULATED' : 'CALCULATED', `${recommendation.RecommendationType}: ${recommendation.RecommendedOutcome}`));
  });
  writes.push(auditWrite(user, existingDecisions.length ? 'RECALCULATE' : 'CALCULATE', 'promotionDecision', {
    RecordId: `promotion-${schoolClass.ClassId}-${arm.ArmId}`,
    SessionId: session.SessionId,
    TermId: context.term.TermId,
    BranchId: scope.branchId,
    SchoolSection: scope.section
  }, `${cumulative.length} Draft promotion recommendation(s) calculated from Locked cumulative results.`));
  await commitAcademicBatch(env, writes, 'One or more promotion decisions changed while recommendations were being calculated. Reload and try again.');
  return academicOperationalResponse(env, user, input, scope,
    `${cumulative.length} promotion recommendation${cumulative.length === 1 ? '' : 's'} calculated as Draft.`);
}

export async function saveAcademicPromotionOutcome(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManagePromotions');
  const existing = findById(context.state.promotionDecisions, input.PromotionDecisionId);
  if (!existing) throw failure('Choose a promotion decision.', 404);
  if (lower(existing.Status) !== 'draft') throw failure('The final outcome can change only while the decision is Draft.', 409);
  const outcome = ACADEMIC_PROMOTION_OUTCOMES.find((value) => lower(value) === lower(input.FinalOutcome));
  if (!outcome) throw failure('Choose a valid promotion outcome.');
  const reason = clean(input.OverrideReason || input.Reason).slice(0, 500);
  if (outcome !== existing.RecommendedOutcome && !reason) throw failure('Enter the reason for overriding the calculated recommendation.');
  const decision = {
    ...existing,
    FinalOutcome: outcome,
    OverrideReason: outcome === existing.RecommendedOutcome ? '' : reason,
    UpdatedAt: nowIso(),
    UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.promotionDecisions, documentId: decision.PromotionDecisionId,
      data: withoutMetadata(decision), ...writePrecondition(existing, input.RevisionToken) },
    academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.promotionEvents,
      'PROMOTION', decision, 'OUTCOME_UPDATED', reason || `Final outcome set to ${outcome}.`),
    auditWrite(user, 'UPDATE_OUTCOME', 'promotionDecision', decision,
      reason || `${existing.RecommendedOutcome} -> ${outcome}`)
  ], 'This promotion decision changed while its outcome was being saved. Reload and try again.');
  return academicOperationalResponse(env, user, input, context.scope, `${decision.StudentRef} final outcome saved as ${outcome}.`);
}

export async function changeAcademicPromotionStatus(env, user = {}, input = {}) {
  const target = ACADEMIC_PROMOTION_STATUSES.find((value) => lower(value) === lower(input.Status || input.TargetStatus));
  if (!target) throw failure('Choose a valid promotion-decision status.');
  const context = await academicOperationalContext(env, user, input, 'canManagePromotions');
  const existing = findById(context.state.promotionDecisions, input.PromotionDecisionId);
  if (!existing) throw failure('Choose a promotion decision.', 404);
  const transition = academicPromotionTransition(existing.Status, target);
  if (!transition.Allowed) throw failure(`This promotion decision cannot move directly to ${target}.`, 409);
  const reason = clean(input.Reason).slice(0, 500);
  if (transition.RequiresReason && !reason) throw failure('Enter the approved reason for reopening this promotion decision.');
  if (target === 'Approved' && existing.FinalOutcome === 'Pending') {
    throw failure('Choose a final promotion outcome before approving this decision.', 409, 'ACADEMIC_PROMOTION_OUTCOME_REQUIRED');
  }
  const timestamp = nowIso();
  let destination = null;
  const writes = [];
  if (target === 'Committed' && ['Promoted', 'Probation', 'Repeated'].includes(existing.FinalOutcome)) {
    const destinationSession = assertReference(findById(context.state.sessions, input.DestinationSessionId), 'Choose the destination academic session.');
    const destinationTerm = assertReference(findById(context.state.terms, input.DestinationTermId), 'Choose the destination term.');
    const destinationClass = assertReference(findById(context.state.classes, input.DestinationClassId), 'Choose the destination class.');
    const destinationArm = assertReference(findById(context.state.arms, input.DestinationArmId), 'Choose the destination classroom arm.');
    if (destinationTerm.SessionId !== destinationSession.SessionId || destinationArm.ClassId !== destinationClass.ClassId) {
      throw failure('The selected promotion destination is inconsistent.');
    }
    destination = normalizeAcademicStudentMembership({
      SessionId: destinationSession.SessionId,
      TermId: destinationTerm.TermId,
      StudentRef: existing.StudentRef,
      ClassId: destinationClass.ClassId,
      ArmId: destinationArm.ArmId,
      DepartmentId: clean(destinationArm.DepartmentId),
      SubjectIds: [], CoreSubjectIds: [], TradeSubjectIds: [], OptionalSubjectIds: [],
      CurriculumStatus: 'Pending subject allocation', Status: 'Active'
    }, context.scope);
    const people = await loadPeople(env, user, context.scope, { staff: false });
    const student = people.students.find(row => lower(studentReference(row)) === lower(destination.StudentRef));
    if (!student?.__scopePath || !student.__id || !student.__updateTime) throw failure('The student profile revision is required before promotion. Refresh and retry.', 409, 'ACADEMIC_WRITE_CONFLICT');
    assertStudentCanHaveActiveMembership(student, destination);
    // Status transitions and promotion share the same profile CAS fence. Do not
    // change the current profile's class/period when reserving a future placement.
    writes.push({ collectionPath: student.__scopePath, documentId: student.__id, literalDocumentId: true,
      data: { Status: student.Status || 'Active' }, updateMask: ['Status'], updateTime: student.__updateTime });
    const currentDestination = findAcademicStudentMembership(context.state.studentMemberships, destination);
    if (currentDestination && (!statusActive(currentDestination)
      || currentDestination.ClassId !== destination.ClassId || currentDestination.ArmId !== destination.ArmId)) {
      throw failure('This student already has a different membership in the destination period.', 409, 'ACADEMIC_PROMOTION_DESTINATION_CONFLICT');
    }
    if (currentDestination) {
      destination = currentDestination;
      // A concurrent transfer must not leave the promotion pointing at a stale
      // destination. Guard the reused legacy membership without rewriting it.
      writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
        documentId: recordId(currentDestination), data: { Status: currentDestination.Status }, updateMask: ['Status'],
        ...writePrecondition(currentDestination, currentDestination.__updateTime) });
    }
    if (!currentDestination) {
      assertAcademicMembershipCapacity(context.state, destination);
      destination.CreatedAt = timestamp;
      destination.CreatedBy = actorName(user);
      destination.UpdatedAt = timestamp;
      destination.UpdatedBy = actorName(user);
      writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships,
        documentId: destination.MembershipId, data: withoutMetadata(destination), exists: false });
      writes.push(movementWrite(user, academicMovementForState(context.state, {
        SessionId: destination.SessionId,
        TermId: destination.TermId,
        StudentRef: destination.StudentRef,
        MovementType: 'Allocation',
        Reason: `${existing.FinalOutcome} from ${existing.AcademicSession}.`
      }, context.scope, null, destination)));
    }
  }
  const decision = {
    ...existing,
    Status: target,
    ...(destination ? {
      DestinationSessionId: destination.SessionId,
      DestinationTermId: destination.TermId,
      DestinationClassId: destination.ClassId,
      DestinationArmId: destination.ArmId,
      DestinationMembershipId: destination.MembershipId
    } : {}),
    ...(target === 'Committed' ? { CommittedAt: timestamp, CommittedBy: actorName(user) } : {}),
    ...(reason ? { ReopenReason: reason } : {}),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  writes.unshift({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.promotionDecisions,
    documentId: decision.PromotionDecisionId, data: withoutMetadata(decision), ...writePrecondition(existing, input.RevisionToken) });
  writes.push(academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.promotionEvents,
    'PROMOTION', decision, target.toUpperCase(), reason || `${existing.Status} -> ${target}`));
  writes.push(auditWrite(user, target.toUpperCase(), 'promotionDecision', decision,
    reason || `${existing.Status} -> ${target}${destination ? '; destination membership created' : ''}`));
  appendAcademicPlacementGuards(writes, context.state, context.scope);
  await commitAcademicBatch(env, writes, 'This promotion decision changed while its status was being updated. Reload and try again.');
  return academicOperationalResponse(env, user, input, context.scope,
    `${decision.StudentRef} promotion decision moved to ${target}${destination ? ' and the next-session membership was created' : ''}.`);
}

function academicTranscriptId(scope, studentRef) {
  return academicId('transcript', scope.branchId, scope.section, studentRef);
}

function transcriptPriorVersion(record = {}) {
  return {
    Version: record.Version,
    Status: record.Status,
    IssuedAt: record.IssuedAt,
    IssuedBy: record.IssuedBy,
    Sessions: record.Sessions || [],
    Terms: record.Terms || [],
    Outcomes: record.Outcomes || [],
    ReplacedAt: nowIso()
  };
}

export async function createAcademicTranscriptDraft(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canIssueTranscripts');
  const studentRef = clean(input.StudentRef);
  if (!studentRef) throw failure('Choose a student for this transcript.');
  const cumulative = context.state.cumulativeResults.filter((row) => lower(row.StudentRef) === lower(studentRef));
  const lockedCumulative = cumulative.filter((row) => lower(row.Status) === 'locked');
  if (!lockedCumulative.length) throw failure('At least one locked cumulative session result is required before creating a transcript.', 409, 'ACADEMIC_TRANSCRIPT_CUMULATIVE_REQUIRED');
  const transcriptId = academicTranscriptId(context.scope, studentRef);
  const existing = findById(context.state.transcripts, transcriptId);
  const reissuing = lower(existing?.Status) === 'issued';
  const reason = clean(input.Reason || input.ReissueReason).slice(0, 500);
  if (reissuing && !reason) throw failure('Enter the reason for creating a corrected transcript version.');
  if (existing && !['draft', 'issued'].includes(lower(existing.Status))) {
    throw failure(`This transcript is ${existing.Status}. Reopen it before rebuilding the draft.`, 409, 'ACADEMIC_TRANSCRIPT_IMMUTABLE');
  }
  const people = await loadPeople(env, user, context.scope);
  const student = people.students.find((row) => lower(studentReference(row)) === lower(studentRef)) || {};
  const transcriptNumber = clean(existing?.TranscriptNumber) || await academicOutcomeReference(transcriptId, 'TRN');
  const previous = reissuing
    ? [...(existing.PreviousIssuedVersions || []), transcriptPriorVersion(existing)].slice(-20)
    : (existing?.PreviousIssuedVersions || []);
  const timestamp = nowIso();
  const draft = buildAcademicTranscriptDraft({
    TranscriptId: transcriptId,
    TranscriptNumber: transcriptNumber,
    StudentRef: studentRef,
    StudentName: clean(student.DisplayName || student.ApplicantName || student.StudentName || studentRef),
    CumulativeResults: lockedCumulative,
    TermResults: context.state.termResults.filter((row) => lower(row.StudentRef) === lower(studentRef)),
    PromotionDecisions: context.state.promotionDecisions.filter((row) => lower(row.StudentRef) === lower(studentRef)),
    Version: Number(existing?.Version || 0) + (reissuing ? 1 : (existing ? 0 : 1)),
    PreviousIssuedVersions: previous
  });
  const record = {
    ...(existing || {}),
    ...draft,
    RecordId: transcriptId,
    BranchId: context.scope.branchId,
    SchoolSection: context.scope.section,
    ReissueReason: reissuing ? reason : '',
    CreatedAt: clean(existing?.CreatedAt) || timestamp,
    CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.transcripts, documentId: transcriptId,
      data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.transcriptEvents,
      'TRANSCRIPT', record, reissuing ? 'REISSUE_DRAFTED' : (existing ? 'REBUILT' : 'CREATED'), reason || `${record.Sessions.length} locked session(s)`),
    auditWrite(user, reissuing ? 'REISSUE_DRAFT' : (existing ? 'REBUILD_DRAFT' : 'CREATE_DRAFT'),
      'transcript', record, reason || `${record.Sessions.length} locked session(s)`)
  ], 'This transcript changed while its draft was being created. Reload and try again.');
  return academicOperationalResponse(env, user, input, context.scope,
    `${record.TranscriptNumber} version ${record.Version} saved as Draft from locked academic records.`);
}

export async function changeAcademicTranscriptStatus(env, user = {}, input = {}) {
  const target = ACADEMIC_TRANSCRIPT_STATUSES.find((value) => lower(value) === lower(input.Status || input.TargetStatus));
  if (!target) throw failure('Choose a valid transcript status.');
  const context = await academicOperationalContext(env, user, input, 'canIssueTranscripts');
  const existing = findById(context.state.transcripts, input.TranscriptId);
  if (!existing) throw failure('Choose a transcript.', 404);
  const transition = academicTranscriptTransition(existing.Status, target);
  if (!transition.Allowed) throw failure(`This transcript cannot move directly to ${target}.`, 409);
  const reason = clean(input.Reason).slice(0, 500);
  if (transition.RequiresReason && !reason) throw failure('Enter the approved reason for reopening this transcript.');
  const timestamp = nowIso();
  const record = {
    ...existing,
    Status: target,
    ...(target === 'Issued' ? { IssuedAt: timestamp, IssuedBy: actorName(user), IssuedByUsername: actorUsername(user) } : {}),
    ...(reason ? { ReopenReason: reason } : {}),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.transcripts, documentId: record.TranscriptId,
      data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.transcriptEvents,
      'TRANSCRIPT', record, target.toUpperCase(), reason || `${existing.Status} -> ${target}`),
    auditWrite(user, target.toUpperCase(), 'transcript', record, reason || `${existing.Status} -> ${target}`)
  ], 'This transcript changed while its status was being updated. Reload and try again.');
  return academicOperationalResponse(env, user, input, context.scope, `${record.TranscriptNumber} moved to ${target}.`);
}

export async function previewAcademicScoreImport(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env, user, input, 'canImportScores');
  if (context.existing && lower(context.existing.Status) !== 'draft') throw failure('Spreadsheet imports are allowed only while the score sheet is Draft.', 409);
  const preview = validateAcademicScoreImport(input.Rows, {
    scheme: context.scheme,
    roster: context.roster,
    sourceMode: 'spreadsheet',
    existingScores: context.state.studentScores.filter((row) => row.SheetId === context.SheetId)
  });
  return {
    ok: true,
    partialAcademicManagement: true,
    message: `${preview.ValidRows} of ${preview.TotalRows} spreadsheet row${preview.TotalRows === 1 ? '' : 's'} passed validation.`,
    assessmentScheme: context.scheme,
    scoreImportPreview: preview
  };
}

function normalizedImportKey(value) {
  const key = clean(value).replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 100);
  if (key.length < 8) throw failure('The score import needs a stable idempotency key of at least 8 characters.');
  return key;
}

export async function importAcademicScores(env, user = {}, input = {}) {
  const context = await academicScoreSheetContext(env, user, input, 'canImportScores');
  const { scope, state, SheetId, existing, scheme } = context;
  if (existing && lower(existing.Status) !== 'draft') throw failure('Spreadsheet imports are allowed only while the score sheet is Draft.', 409);
  const mode = oneOf(input.CommitMode, ACADEMIC_SCORE_IMPORT_MODES, 'all-or-nothing');
  const importKey = normalizedImportKey(input.ImportKey || input.IdempotencyKey);
  const ImportId = academicId('score-import', SheetId, importKey);
  const previousImport = findById(state.scoreImports, ImportId);
  if (previousImport) {
    return {
      ok: true,
      refreshAcademicManagement: true,
      message: 'This spreadsheet import was already processed; no score was duplicated.',
      scoreImport: publicRecord(previousImport)
    };
  }
  const preview = validateAcademicScoreImport(input.Rows, {
    scheme,
    roster: context.roster,
    sourceMode: 'spreadsheet',
    existingScores: state.studentScores.filter((row) => row.SheetId === SheetId)
  });
  if (!preview.TotalRows) throw failure('The spreadsheet has no score rows.');
  if (preview.TotalRows > 200) throw failure('Import at most 200 student scores at a time.');
  if (mode === 'all-or-nothing' && preview.InvalidRows) {
    const error = failure(`The import has ${preview.InvalidRows} invalid row${preview.InvalidRows === 1 ? '' : 's'}. Correct every row before committing an all-or-nothing import.`, 409, 'ACADEMIC_SCORE_IMPORT_INVALID');
    error.preview = preview;
    throw error;
  }
  const valid = preview.Rows.filter((row) => row.Valid);
  if (!valid.length) throw failure('No valid score rows are available to import.', 409, 'ACADEMIC_SCORE_IMPORT_INVALID');
  const timestamp = nowIso();
  const PreviousScores = [];
  const importedScores = valid.map((row) => {
    const { ScoreId, previous } = academicExistingStudentScore(state.studentScores, SheetId, row.StudentRef);
    const lockedChanges = academicLockedScoreChanges(previous, row.Calculated.ComponentScores, existing?.ScoreEditingReactivated === true);
    if (lockedChanges.length) {
      throw failure('The spreadsheet would replace saved score cells. Ask an Admin or Management user to reactivate this subject and arm before importing corrections.', 409, 'ACADEMIC_SCORE_CELL_LOCKED');
    }
    academicManualScoreCorrection(scheme, previous, row.Calculated.ComponentScores, existing || {}, null, 'spreadsheet', state.scoreSyncBatches);
    PreviousScores.push({ ScoreId, Existed: Boolean(previous), Data: previous ? withoutMetadata(previous) : null });
    return {
      previous,
      record: {
        ...(previous || {}), RecordId: ScoreId, ScoreId, SheetId, StudentRef: row.StudentRef,
        SessionId: context.session.SessionId, TermId: context.term.TermId,
        ClassId: context.schoolClass.ClassId, ArmId: context.arm.ArmId, SubjectId: context.subject.SubjectId,
        AssessmentRevisionId: scheme.RevisionId,
        ...row.Calculated,
        LockedComponentIds: academicRecordedScoreComponentIds(row.Calculated.ComponentScores),
        LockedScoreCellIds: academicRecordedScoreCellIds(row.Calculated.ComponentScores),
        ScoreCellsLockedAt: timestamp, ScoreCellsLockedBy: actorName(user),
        ScoreCellsLockedByUsername: actorUsername(user),
        SourceType: 'SpreadsheetImport', SourceId: ImportId,
        BranchId: scope.branchId, SchoolSection: scope.section,
        CreatedAt: clean(previous?.CreatedAt) || timestamp,
        CreatedBy: clean(previous?.CreatedBy) || actorName(user),
        UpdatedAt: timestamp, UpdatedBy: actorName(user), UpdatedByUsername: actorUsername(user)
      }
    };
  });
  const projectedScores = [
    ...state.studentScores.filter((row) => row.SheetId === SheetId && !importedScores.some((item) => item.record.ScoreId === row.ScoreId)),
    ...importedScores.map((item) => item.record)
  ];
  const sheet = academicScoreSheetRecord(context, existing, user, timestamp, {
    ...academicScoreSheetCounts(projectedScores), LastSavedAt: timestamp, LastSavedBy: actorName(user), LastImportId: ImportId,
    ScoreEditingReactivated: false,
    ScoreEditingRelockedAt: timestamp,
    ScoreEditingRelockedBy: actorName(user),
    ScoreEditingRelockedByUsername: actorUsername(user)
  });
  const importRecord = {
    RecordId: ImportId, ImportId, ImportKey: importKey, SheetId, Status: 'Committed', CommitMode: mode,
    SourceFileName: clean(input.SourceFileName).slice(0, 240),
    SourceFormat: oneOf(input.SourceFormat, ['CSV', 'XLSX'], 'CSV'),
    TotalRows: preview.TotalRows, ImportedRows: valid.length, RejectedRows: preview.InvalidRows,
    Rejected: preview.Rows.filter((row) => !row.Valid).map((row) => ({ RowNumber: row.RowNumber, StudentRef: row.StudentRef, Issues: row.Issues })),
    AffectedScoreIds: importedScores.map((row) => row.record.ScoreId), PreviousScores,
    SessionId: context.session.SessionId, TermId: context.term.TermId,
    ClassId: context.schoolClass.ClassId, ArmId: context.arm.ArmId, SubjectId: context.subject.SubjectId,
    AssessmentRevisionId: scheme.RevisionId,
    BranchId: scope.branchId, SchoolSection: scope.section,
    CommittedAt: timestamp, CommittedBy: actorName(user), CommittedByUsername: actorUsername(user)
  };
  const writes = importedScores.map(({ previous, record }) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    documentId: record.ScoreId, data: withoutMetadata(record), ...(previous ? { updateTime: previous.__updateTime } : { exists: false })
  }));
  writes.push(...academicScoreMembershipGuards(state, importedScores.map((item) => item.record)));
  writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, documentId: SheetId,
    data: withoutMetadata(sheet), ...(existing ? { updateTime: existing.__updateTime } : { exists: false }) });
  writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreImports, documentId: ImportId,
    data: withoutMetadata(importRecord), exists: false });
  writes.push(auditWrite(user, 'IMPORT', 'scoreSheet', sheet, `${valid.length} imported; ${preview.InvalidRows} rejected; ${mode}`));
  await requirePublishedReasons(env,existing,importedScores,{CorrectionReasons:input.CorrectionReasons});
  appendMarkHistory(writes, user, 'IMPORT_SCORE_CHANGES', sheet, importedScores);
  await commitAcademicBatch(env, writes, 'The score sheet changed while the spreadsheet was being imported. Preview the file again.');
  return {
    ok: true,
    refreshAcademicManagement: true,
    message: `${valid.length} spreadsheet score${valid.length === 1 ? '' : 's'} imported as Draft${preview.InvalidRows ? `; ${preview.InvalidRows} invalid row${preview.InvalidRows === 1 ? '' : 's'} skipped` : ''}.`,
    scoreImport: publicRecord(importRecord)
  };
}

export async function rollbackAcademicScoreImport(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canImportScores', {
    stateKeys: ACADEMIC_SCOREBOOK_STATE_KEYS
  });
  const { permissions, scope, state } = context;
  const importRecord = findById(state.scoreImports, input.ImportId || input.RecordId);
  if (!importRecord || lower(importRecord.Status) !== 'committed') throw failure('The committed score import was not found.', 404);
  const sheet = findById(state.scoreSheets, importRecord.SheetId);
  if (!sheet || lower(sheet.Status) !== 'draft') throw failure('Only an unpublished Draft score import can be rolled back.', 409, 'ACADEMIC_SCORE_IMPORT_LOCKED');
  assertAcademicScoreSheetAuthority(user, permissions, state, sheet, sheet);
  const reason = clean(input.Reason).slice(0, 500);
  if (!reason) throw failure('Enter the approved reason for rolling back this score import.');
  const previousById = new Map((importRecord.PreviousScores || []).map((row) => [row.ScoreId, row]));
  const currentScores = (importRecord.AffectedScoreIds || []).map((scoreId) => findById(state.studentScores, scoreId));
  if (currentScores.some((row) => !row || row.SourceId !== importRecord.ImportId || row.UpdatedAt !== importRecord.CommittedAt)) {
    throw failure('One or more imported scores changed after this import. Reopen and correct them manually instead of rolling back.', 409, 'ACADEMIC_SCORE_IMPORT_CHANGED');
  }
  const timestamp = nowIso();
  const writes = currentScores.map((current) => {
    const previous = previousById.get(current.ScoreId);
    return previous?.Existed
      ? { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores, documentId: current.ScoreId,
          data: previous.Data, updateTime: current.__updateTime }
      : { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores, documentId: current.ScoreId,
          operation: 'delete', updateTime: current.__updateTime };
  });
  writes.push(...academicScoreMembershipGuards(state, currentScores));
  const restoredScores = state.studentScores.filter((row) => row.SheetId === sheet.SheetId
    && !(importRecord.AffectedScoreIds || []).includes(row.ScoreId));
  (importRecord.PreviousScores || []).filter((row) => row.Existed).forEach((row) => restoredScores.push(row.Data));
  const updatedSheet = {
    ...sheet, ...academicScoreSheetCounts(restoredScores), LastImportId: '',
    UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  const rolledBack = {
    ...importRecord, Status: 'RolledBack', RollbackReason: reason,
    RolledBackAt: timestamp, RolledBackBy: actorName(user), RolledBackByUsername: actorUsername(user)
  };
  writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, documentId: sheet.SheetId,
    data: withoutMetadata(updatedSheet), updateTime: sheet.__updateTime });
  writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreImports, documentId: importRecord.ImportId,
    data: withoutMetadata(rolledBack), ...writePrecondition(importRecord, input.RevisionToken) });
  writes.push(auditWrite(user, 'ROLLBACK_IMPORT', 'scoreSheet', sheet, reason));
  appendMarkHistory(writes, user, 'ROLLBACK_SCORE_CHANGES', sheet, currentScores.map(previous => ({previous, record:previousById.get(previous.ScoreId)?.Data})));
  await commitAcademicBatch(env, writes, 'The score import changed while it was being rolled back. Reload and try again.');
  return {
    ok: true,
    refreshAcademicManagement: true,
    message: `${currentScores.length} imported student score${currentScores.length === 1 ? '' : 's'} rolled back.`
  };
}

function canonicalAcademicCbtValue(value) {
  if (Array.isArray(value)) return value.map(canonicalAcademicCbtValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => [key, canonicalAcademicCbtValue(value[key])]));
  }
  return value;
}

function academicCbtScoreBatchMaterial(input = {}) {
  const keys = [
    'Version', 'BatchId', 'ExamId', 'SourceTestId', 'SourcePackageDigest',
    'SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId', 'TeacherUsername',
    'AssessmentComponentId', 'AssessmentPartId', 'MaximumScore', 'SourceType', 'MarkingRevision',
    'ApprovalStatus', 'ApprovedBy', 'ApprovedAt', 'ProviderId', 'SourceFileName', 'Scores'
  ];
  return Object.fromEntries(keys.filter((key) => input[key] !== undefined).map((key) => [key, input[key]]));
}

export async function academicCbtScoreBatchDigest(input = {}) {
  const material = JSON.stringify(canonicalAcademicCbtValue(academicCbtScoreBatchMaterial(input)));
  const digest = await crypto.subtle.digest('SHA-256', identityEncoder.encode(material));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyAcademicCbtScoreSignature(input = {}) {
  if (clean(input.SignatureAlgorithm) !== 'RSASSA-PKCS1-v1_5-SHA256') {
    throw failure('The local CBT score batch uses an unsupported signature algorithm.', 409, 'ACADEMIC_CBT_SIGNATURE_INVALID');
  }
  let publicBytes;
  let publicKey;
  try {
    publicBytes = identityPublicKeyBytes(input.SigningPublicKey);
    publicKey = await crypto.subtle.importKey(
      'spki', publicBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']
    );
  } catch (_error) {
    throw failure('The local CBT score-signing public key is invalid.', 409, 'ACADEMIC_CBT_SIGNATURE_INVALID');
  }
  const keyDigest = await crypto.subtle.digest('SHA-256', publicBytes);
  const calculatedKeyId = [...new Uint8Array(keyDigest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
  if (lower(input.SigningKeyId) !== calculatedKeyId) {
    throw failure('The local CBT signing-key identifier does not match its public key.', 409, 'ACADEMIC_CBT_SIGNATURE_INVALID');
  }
  const verified = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', publicKey, identityBase64UrlBytes(input.Signature),
    identityEncoder.encode(clean(input.BatchDigest).toLowerCase())
  );
  if (!verified) throw failure('The local CBT score batch signature could not be verified.', 409, 'ACADEMIC_CBT_SIGNATURE_INVALID');
  return calculatedKeyId;
}

// Explicitly authorised repair for one already-issued paper. Keep this rule
// stable for receipt retries; never infer conversion from a title or mismatch.
function academicCbtUploadConversion(env, input, component) {
  if (env.FIREBASE_PROJECT_ID !== 'school-management-suite-27064'
      || env.DYNAMAX_WORKSPACE_ID !== 'school'
      || input.SourceType !== 'BuiltInCBT'
      || input.BranchId !== 'main' || input.SchoolSection !== 'secondary'
      || input.SessionId !== 'session__main__secondary__2026-2027'
      || input.TermId !== 'session__main__secondary__2026-2027__term__secondary__first-term'
      || input.ClassId !== 'class__main__secondary__grade-9'
      || input.SubjectId !== 'subject__main__secondary__fre'
      || input.AssessmentComponentId !== 'ca1'
      || input.SourceTestId !== 'cbt-test-6df1ba297013ad79f1e8ea566d366fd6ca4986c725476fd09a4986d8562f2a30'
      || Number(input.MaximumScore) !== 10 || component?.Id !== 'ca1'
      || component.ScoreEntryMode === 'objective-theory'
      || Number(component.MaximumScore) !== 100) return null;
  return { RuleId: 'dca-grade9-french-ca1-2026-term1-10-to-100-v1',
    SourceMaximumScore: 10, TargetMaximumScore: 100, Factor: 10 };
}

function academicCbtConvertedMark(value, conversion) {
  if (!conversion) return Number(value);
  // Match the validator's four-decimal source precision before converting.
  return Math.round((Math.round(Number(value) * 10000) / 10000) * conversion.Factor * 10000) / 10000;
}

function academicCbtExistingScoreEvidence(scores, sheets, input, rejection) {
  // An error label is not proof of a saved mark. Match the exact student,
  // subject, period and assessment cell, across arms, against a real sheet.
  if (!['ACADEMIC_CBT_SYNC_ATTEMPT_CONFLICT', 'ACADEMIC_SCORE_CELL_LOCKED'].includes(rejection.Code)) return null;
  const matches = scores.filter(score => score && lower(score.StudentRef) === lower(rejection.StudentRef)
    && ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'ClassId', 'SubjectId']
      .every(key => clean(score[key]) === clean(input[key]))).flatMap(score => {
    const sheet = sheets.find(value => value?.SheetId === score.SheetId);
    if (!sheet || ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId']
      .some(key => clean(sheet[key]) !== clean(score[key]))) return [];
    const component = (sheet.AssessmentComponents || []).find(value => value.Id === input.AssessmentComponentId);
    const saved = (score.ComponentScores || []).find(value => value.ComponentId === input.AssessmentComponentId);
    if (!component) return [];
    const part = clean(input.AssessmentPartId) || 'objective';
    const cell = component.ScoreEntryMode === 'objective-theory' ? saved?.Parts?.find(value => value.PartId === part) : saved;
    const maximum = Number(component.ScoreEntryMode === 'objective-theory' ? (part === 'theory' ? component.TheoryMaximumScore : component.ObjectiveMaximumScore) : component.MaximumScore);
    if (!ACADEMIC_RECORDED_SCORE_STATES.has(cell?.State) || (cell.State === 'Numeric'
      && (cell.RawScore == null || !Number.isFinite(Number(cell.RawScore)) || !Number.isFinite(maximum)
        || maximum <= 0 || Number(cell.RawScore) < 0 || Number(cell.RawScore) > maximum))) return [];
    return [{ StudentRef: rejection.StudentRef, ScoreId: score.ScoreId, SheetId: score.SheetId }];
  });
  return matches.length === 1 ? matches[0] : null;
}

async function verifiedAcademicCbtReceipt(env, input, expected, previousState = null) {
  const unverified = () => failure(
    'The uploaded marks could not be verified in the online scorebook. Local answers and scores are retained; retry this same batch.',
    503, 'ACADEMIC_CBT_SYNC_UNVERIFIED');
  const receipt = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches, expected.SyncId);
  const ids = receipt?.AffectedScoreIds;
  const count = receipt?.ImportedRows;
  const rejected = Number(receipt?.RejectedCount || 0);
  const rejectedRows = receipt?.RejectedScores || [];
  const suppliedRefs = new Set((input.Scores || []).map(row => lower(row.StudentRef)));
  const rejectedRefs = new Set((Array.isArray(rejectedRows) ? rejectedRows : []).map(row => lower(row?.StudentRef)));
  if (!receipt || receipt.BatchDigest !== expected.BatchDigest
      || receipt.SigningKeyId !== expected.SigningKeyId || receipt.SheetId !== expected.SheetId
      || receipt.BatchId !== normalizedImportKey(input.BatchId)
      || receipt.SourceType !== input.SourceType
      || (clean(receipt.AssessmentPartId) || 'objective') !== (clean(input.AssessmentPartId) || 'objective')
      || !Number.isInteger(count) || count < 0 || count > 200
      || !Array.isArray(ids) || ids.length !== count || new Set(ids).size !== count
      || !Number.isInteger(rejected) || rejected < 0
      || !Array.isArray(rejectedRows) || rejectedRows.length !== rejected || rejectedRefs.size !== rejected
      || [...rejectedRefs].some(ref => !ref || !suppliedRefs.has(ref))
      || count + rejected !== input.Scores?.length
      || ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId', 'AssessmentComponentId']
        .some(key => clean(receipt[key]) !== clean(input[key]))) throw unverified();
  const [sheet, scores] = await Promise.all([
    getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, receipt.SheetId),
    getDocuments(env, ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores, ids)
  ]);
  if (scores.length !== count || (count && (!sheet || sheet.SheetId !== receipt.SheetId
      || ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId']
        .some(key => clean(sheet[key]) !== clean(receipt[key]))))) throw unverified();
  const component = (sheet?.AssessmentComponents || []).find(row => row.Id === receipt.AssessmentComponentId);
  if (count && !component) throw unverified();
  const conversion = academicCbtUploadConversion(env, input, component);
  if (count && (conversion ? (!receipt.ScoreConversion
      || Object.keys(conversion).some(key => receipt.ScoreConversion[key] !== conversion[key])
      || Number(receipt.MaximumScore) !== conversion.TargetMaximumScore)
    : receipt.ScoreConversion)) throw unverified();
  const partId = component?.ScoreEntryMode === 'objective-theory' ? (clean(input.AssessmentPartId) || 'objective') : '';
  const cellId = `${component?.Id}${partId ? `:${partId}` : ''}`;
  const supplied = new Map(input.Scores.map(row => [lower(row.StudentRef), row]));
  const placedSheetIds = [...new Set(scores.filter(score => !receipt.ArmId
    && score?.OriginalClassOnlySheetId === receipt.SheetId && clean(score.ArmId)).map(score => score.SheetId))];
  const placedSheets = placedSheetIds.length ? await getDocuments(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, placedSheetIds) : [];
  const seen = new Set();
  let preservedCorrections = 0;
  for (const score of scores) {
    const ref = lower(score?.StudentRef), row = supplied.get(ref);
    const placedClassScore = !receipt.ArmId && score?.OriginalClassOnlySheetId === receipt.SheetId && clean(score.ArmId);
    if (placedClassScore) {
      const destination = placedSheets.find(value => value?.SheetId === score.SheetId);
      if (!destination || ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId']
        .some(key => clean(destination[key]) !== clean(score[key]))) throw unverified();
    }
    if (!score || !row || seen.has(ref) || rejectedRefs.has(ref) || !ids.includes(score.ScoreId)
        || (score.SheetId !== receipt.SheetId && !placedClassScore)
        || ['BranchId', 'SchoolSection', 'SessionId', 'TermId', 'ClassId', 'ArmId', 'SubjectId']
          .some(key => !(key === 'ArmId' && placedClassScore) && clean(score[key]) !== clean(receipt[key]))) throw unverified();
    seen.add(ref);
    const savedComponent = (score.ComponentScores || []).find(value => value.ComponentId === component.Id);
    const cell = partId ? savedComponent?.Parts?.find(value => value.PartId === partId) : savedComponent;
    if (!cell || !ACADEMIC_RECORDED_SCORE_STATES.has(cell.State)) throw unverified();
    const corrected = (score.ManualScoreCorrections || []).some(value => value.CellId === cellId);
    if (corrected) { preservedCorrections++; continue; }
    if (lower(cell.State) !== lower(row.State)
        || (cell.State === 'Numeric' && (cell.RawScore == null || row.RawScore == null
          || !Number.isFinite(Number(cell.RawScore)) || !Number.isFinite(Number(row.RawScore))
          || Math.abs(Number(cell.RawScore) - academicCbtConvertedMark(row.RawScore, conversion)) > 0.0001))) throw unverified();
    if (receipt.SourceType === 'BuiltInCBT') {
      const source = (score.CbtScoreSources || []).find(value => value.CellId === cellId);
      if (source ? (lower(source.SigningKeyId) !== lower(receipt.SigningKeyId)
        || clean(source.SourceTestId) !== clean(input.SourceTestId || input.ExamId)
        || clean(source.AttemptId) !== clean(row.AttemptId))
        : score.SourceId !== receipt.SyncId) throw unverified();
      if (conversion && (!source?.ScoreConversion
          || Object.keys(conversion).some(key => source.ScoreConversion[key] !== conversion[key])
          || (cell.State === 'Numeric' && (source.OriginalRawScore == null
            || Number(source.OriginalRawScore) !== Number(row.RawScore)))
          || (cell.State === 'Absent' && source.OriginalRawScore !== null))) throw unverified();
    }
  }
  // Older partial receipts have no saved-score pointer. On a safe retry use
  // scoped state only to find that pointer, then read the mark and sheet back.
  const evidence = rejectedRows.map(row => ({ row, id: clean(row.ExistingScoreId)
    || (previousState && academicCbtExistingScoreEvidence(previousState.studentScores,
      previousState.scoreSheets, input, row)?.ScoreId) })).filter(item => item.id);
  const existingScores = evidence.length ? await getDocuments(env, ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    [...new Set(evidence.map(item => item.id))]) : [];
  const existingSheetIds = [...new Set(existingScores.filter(Boolean).map(score => score.SheetId))];
  const existingSheets = existingSheetIds.length
    ? await getDocuments(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, existingSheetIds) : [];
  const alreadyRecorded = evidence.flatMap(({ row, id }) => {
    const proof = academicCbtExistingScoreEvidence(existingScores.filter(score => score?.ScoreId === id), existingSheets, input, row);
    return proof ? [proof] : [];
  });
  if (!count && !alreadyRecorded.length) throw unverified();
  return { ...publicRecord(receipt), VerifiedOnline: true, VerifiedRows: count,
    AlreadyRecordedCount: alreadyRecorded.length, AlreadyRecordedScores: alreadyRecorded,
    VerificationVersion: 2, VerifiedAt: nowIso(), PreservedCorrectionCount: preservedCorrections };
}

export async function resolveAcademicCbtScorePlacement(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canImportScores', {
    stateKeys: ['sessions', 'terms', 'classes', 'arms', 'subjects', 'studentMemberships', 'scoreSheets']
  });
  if (!context.permissions.canReviewScores) throw failure('An academic reviewer or ICT officer must upload these results.', 403);
  const { state, session, term } = context;
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  assertReference(findById(state.subjects, input.SubjectId), 'Choose an active subject.');
  const refs = uniqueIds(input.StudentRefs);
  if (!refs.length || refs.length > 200) throw failure('Resolve between 1 and 200 students at a time.');
  const placements = refs.map(StudentRef => {
    const memberships = state.studentMemberships.filter(row => statusActive(row)
      && lower(row.StudentRef) === lower(StudentRef) && row.ClassId === schoolClass.ClassId
      && row.SessionId === session.SessionId && row.TermId === term.TermId);
    const assigned = memberships.filter(row => clean(row.ArmId) && state.arms.some(arm =>
      arm.ArmId === row.ArmId && arm.ClassId === schoolClass.ClassId && statusActive(arm)
      && lower(arm.Name) !== 'unassigned'));
    const candidates = assigned.length ? assigned : memberships.filter(row => !clean(row.ArmId)
      || state.arms.some(arm => arm.ArmId === row.ArmId && arm.ClassId === schoolClass.ClassId && statusActive(arm)));
    const arms = [...new Set(candidates.map(row => clean(row.ArmId)))];
    if (!memberships.length) return { StudentRef, Ready: false,
      Reason: 'No active membership in the test class and period; the score is retained locally.' };
    let ArmId = arms.length === 1 ? arms[0] : '';
    const target = state.scoreSheets.find(row => row.SessionId === session.SessionId && row.TermId === term.TermId
      && row.ClassId === schoolClass.ClassId && row.ArmId === ArmId && row.SubjectId === input.SubjectId);
    // A closed classroom sheet must not swallow new students' marks or be
    // silently reopened. Retain them in the class-level Draft register instead.
    if (target && lower(target.Status) !== 'draft') ArmId = '';
    return { StudentRef, Ready: true, ArmId, ClassOnly: !ArmId };
  });
  return { ok: true, partialAcademicManagement: true, scoreUploadPlacements: placements };
}

export async function syncAcademicCbtScores(env, user = {}, input = {}) {
  // Two centres can invalidate each other's sheet or membership revisions even
  // for different subjects. Retry only a verified commit's CAS collision, never
  // validation/permission failures. Keep recovery within one bounded request;
  // the desktop can continue with a new request if contention persists.
  const recoveryDeadline = Date.now() + 12_000;
  let current = input;
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await syncAcademicCbtScoresAttempt(env, user, current);
      return attempt ? { ...response, automaticScoreRetries: attempt } : response;
    } catch (error) {
      if (error?.code !== 'ACADEMIC_WRITE_CONFLICT' || error?.cbtCommitConflict !== true
          || attempt >= 2 || Date.now() >= recoveryDeadline) throw error;
      const jitter = crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000;
      const delay = Math.round(250 * (2 ** attempt) * (1 + jitter));
      if (Date.now() + delay >= recoveryDeadline) throw error;
      await new Promise(resolve => setTimeout(resolve, delay));
      if (Date.now() >= recoveryDeadline) throw error;
      // Retain the original signed scores, but discard every prepared write and
      // recheck live permissions, roster, marks, provenance and record revisions.
      const fresh = { ...input, SupportsPreparedScoreCommit: true };
      delete fresh.ScoreSyncPreparation;
      const response = await syncAcademicCbtScoresAttempt(env, user, fresh);
      if (!response.commitRequired) return { ...response, automaticScoreRetries: attempt + 1 };
      current = { ...fresh, ScoreSyncPreparation: response.scoreSyncPreparation };
    }
  }
}

async function syncAcademicCbtScoresAttempt(env, user = {}, input = {}) {
  if (input.SupportsPreparedScoreCommit !== true && !input.ScoreSyncPreparation) {
    throw failure(
      'This Dynamax client must be updated or restarted before it can push CBT scores safely.',
      409,
      'ACADEMIC_CBT_SYNC_CLIENT_UPDATE_REQUIRED'
    );
  }
  if (input.ScoreSyncPreparation) {
    requireWritableSubscription(user);
    const permissions = requireCapability(user, 'canImportScores');
    if (!permissions.canReviewScores) {
      throw failure('Only an academic or examination reviewer may synchronize an approved CBT score batch.', 403, 'ACADEMIC_CBT_SYNC_REVIEWER_REQUIRED');
    }
    const assignedBranch = clean(user.branchId || user.BranchId);
    if (assignedBranch && lower(assignedBranch) !== 'all'
        && safeScopeId(assignedBranch) !== safeScopeId(input.BranchId)) {
      throw failure('This staff account is restricted to another branch.', 403, 'ACADEMIC_BRANCH_FORBIDDEN');
    }
    assertUserSection(user, scopedSection(input));
    const prepared = await verifyAcademicCbtSyncPreparation(env, user, input);
    if (prepared.Receipt?.ReceiptVersion !== 2) {
      throw failure('Prepare this batch again using the repaired subject identities.', 409, 'ACADEMIC_CBT_SYNC_PREPARATION_EXPIRED');
    }
    if (await academicCbtScoreBatchDigest(input) !== prepared.BatchDigest) {
      throw failure('The prepared batch no longer matches its scores.', 409, 'ACADEMIC_CBT_SCORE_DIGEST_INVALID');
    }
    try {
      await commitAcademicBatch(env, prepared.Writes,
        'Another upload changed the online scorebook. The approved batch remains safely queued; no existing marks were overwritten.');
    } catch (error) {
      const status = Number(error?.status || 500);
      const commitOutcomeMayBeUncertain = status === 409
        || [408, 425, 429, 500, 502, 503, 504].includes(status);
      if (commitOutcomeMayBeUncertain) {
        const previousBatch = await getDocument(
          env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches, prepared.SyncId
        ).catch(() => null);
        if (previousBatch && lower(previousBatch.BatchDigest) === lower(prepared.BatchDigest)
            && lower(previousBatch.SigningKeyId) === lower(prepared.Receipt?.SigningKeyId)) {
          return {
            ok: true,
            refreshAcademicManagement: true,
            scoreSyncReplayed: true,
            message: 'This approved CBT batch was already synchronized; no score was duplicated.',
            scoreSyncReceipt: await verifiedAcademicCbtReceipt(env, input, previousBatch)
          };
        }
      }
      if ([408, 425, 429, 502, 503, 504].includes(status)) {
        throw failure(
          'The online scorebook is temporarily unavailable. Dynamax kept the approved batch safely queued and will not duplicate scores when it is retried.',
          status === 429 ? 429 : 503,
          'ACADEMIC_CBT_SYNC_TEMPORARY'
        );
      }
      if (status >= 500) {
        const upstreamCode = clean(error?.upstreamCode || error?.code || 'FIRESTORE_COMMIT_FAILED');
        const detail = clean(error?.message || 'The database rejected the CBT score batch.').slice(0, 260);
        console.error(JSON.stringify({
          event: 'academic_cbt_score_commit_failed',
          status,
          upstreamCode,
          syncId: prepared.SyncId,
          writeCount: Array.isArray(prepared.Writes) ? prepared.Writes.length : 0
        }));
        throw failure(
          `The online scorebook could not save this submitted-score batch. ${detail}`,
          500,
          'ACADEMIC_CBT_SYNC_COMMIT_FAILED'
        );
      }
      // Set only after this preparation's authentication/digest verification and
      // receipt lookup. A missing revision during preparation is not retryable.
      if (error?.code === 'ACADEMIC_WRITE_CONFLICT') error.cbtCommitConflict = true;
      throw error;
    }
    return {
      ok: true,
      refreshAcademicManagement: true,
      scoreSyncReplayed: false,
      message: prepared.Message,
      scoreSyncReceipt: await verifiedAcademicCbtReceipt(env, input, prepared.Receipt)
    };
  }
  const context = await academicScoreSheetContext(
    env, user, input, 'canImportScores', ACADEMIC_SCOREBOOK_STATE_KEYS,
    { classWideSubjectAuthority: true, allowUnassignedCbt: input.SourceType === 'BuiltInCBT' }
  );
  const { permissions, scope, state, SheetId, existing, scheme } = context;
  if (!permissions.canReviewScores) {
    throw failure('Only an academic or examination reviewer may synchronize an approved CBT score batch.', 403, 'ACADEMIC_CBT_SYNC_REVIEWER_REQUIRED');
  }
  if (existing && lower(existing.Status) !== 'draft') {
    throw failure('CBT scores can synchronize only while the online score sheet is Draft.', 409, 'ACADEMIC_SCORE_SHEET_LOCKED');
  }
  if (lower(input.ApprovalStatus) !== 'approved') {
    throw failure('Review and approve the submitted CBT results before synchronization.', 409, 'ACADEMIC_CBT_MARKING_NOT_APPROVED');
  }
  const sourceType = oneOf(input.SourceType, ['BuiltInCBT', 'ExternalCBT'], '');
  if (!sourceType) throw failure('Choose BuiltInCBT or ExternalCBT as the score source.');
  const sourceMode = sourceType === 'BuiltInCBT' ? 'built-in-cbt' : 'external-cbt';
  const targetComponent = scheme.Components.find(row => row.Id === input.AssessmentComponentId);
  const conversion = academicCbtUploadConversion(env, input, targetComponent);
  // Validate original /10 marks (including range and eligibility) first. Only
  // valid rows are scaled for the destination; the signed input is never edited.
  const validationScheme = conversion ? { ...scheme, Components: scheme.Components.map(row =>
    row.Id === targetComponent.Id ? { ...row, MaximumScore: conversion.SourceMaximumScore } : row) } : scheme;
  const preview = validateAcademicCbtScoreBatch(input, {
    scheme: validationScheme, roster: context.roster, sourceMode
  });
  if (!preview.BatchReady) {
    const error = failure(preview.BatchIssues[0] || 'The CBT score batch did not pass online validation.', 409, 'ACADEMIC_CBT_SCORE_BATCH_INVALID');
    error.preview = preview;
    throw error;
  }
  const expectedDigest = clean(input.BatchDigest).toLowerCase();
  const calculatedDigest = await academicCbtScoreBatchDigest(input);
  if (!/^[a-f0-9]{64}$/.test(expectedDigest) || expectedDigest !== calculatedDigest) {
    throw failure('The CBT score batch digest does not match its score payload.', 409, 'ACADEMIC_CBT_SCORE_DIGEST_INVALID');
  }
  let signingKeyId = '';
  if (sourceType === 'BuiltInCBT') {
    signingKeyId = await verifyAcademicCbtScoreSignature(input);
    // The authorised review and verified signature approve this server's batch.
    // Do not pin the entire branch to its first server: each result retains its
    // signer/attempt identity and conflicting attempts are blocked per score cell.
  }
  if (conversion) {
    preview.Component = targetComponent;
    const originals = new Map(input.Scores.map(row => [lower(row.StudentRef), row]));
    preview.Rows = preview.Rows.map(row => !row.Valid ? row : { ...row,
      OriginalRawScore: row.State === 'Numeric' ? Number(originals.get(lower(row.StudentRef)).RawScore) : null,
      RawScore: row.State === 'Numeric' ? academicCbtConvertedMark(row.RawScore, conversion) : null });
  }
  const batchKey = normalizedImportKey(input.BatchId);
  let SyncId = academicScoreChildId('score-sync', SheetId, batchKey);
  let previousBatch = findById(state.scoreSyncBatches, SyncId);
  const legacyBatch = findById(state.scoreSyncBatches, academicId('score-sync', SheetId, batchKey));
  if (!previousBatch && legacyBatch?.SheetId === SheetId) previousBatch = legacyBatch;
  if (previousBatch) {
    if (previousBatch.SheetId !== SheetId || lower(previousBatch.BatchDigest) !== expectedDigest
        || lower(previousBatch.SigningKeyId) !== lower(signingKeyId)) {
      throw failure('This CBT synchronization key was already used for a different score payload.', 409, 'ACADEMIC_CBT_SYNC_KEY_REUSED');
    }
    if (previousBatch.ReceiptVersion === 2 || (!previousBatch.RejectedCount && previousBatch.ImportedRows > 0)) {
      return {
        ok: true,
        refreshAcademicManagement: true,
        // ImportedRows belongs to the historical receipt, not this request.
        // Keep that evidence intact and distinguish a live-verified retry.
        scoreSyncReplayed: true,
        message: 'This batch is verified in the online scorebook; no score was duplicated.',
        scoreSyncReceipt: await verifiedAcademicCbtReceipt(env, input, previousBatch, state)
      };
    }
    // Old zero/partial receipts may have rejected another subject because of
    // truncated score IDs. Revalidate the original signed payload, preserving
    // the old receipt and every legitimate first-accepted attempt/correction.
    SyncId = `${SyncId}__scope-v2`;
    const repairedBatch = findById(state.scoreSyncBatches, SyncId);
    if (repairedBatch) {
      if (repairedBatch.SheetId !== SheetId || lower(repairedBatch.BatchDigest) !== expectedDigest
          || lower(repairedBatch.SigningKeyId) !== lower(signingKeyId)) {
        throw failure('This recovery key belongs to a different batch.', 409, 'ACADEMIC_CBT_SYNC_KEY_REUSED');
      }
      return { ok: true, refreshAcademicManagement: true, scoreSyncReplayed: true,
        message: 'This recovered batch is verified online; no score was duplicated.',
        scoreSyncReceipt: await verifiedAcademicCbtReceipt(env, input, repairedBatch, state) };
    }
  }
  const timestamp = nowIso();
  const component = preview.Component;
  const rejectedScores = [];
  const updatedScores = preview.Rows.flatMap((row) => {
    if (!row.Valid) {
      rejectedScores.push({ StudentRef: row.StudentRef, Code: row.RejectionCode,
        Reason: row.Issues.join(' ') });
      return [];
    }
    let ScoreId, previous;
    let cbtSources = null;
    const correctedCellId = `${component.Id}${component.ScoreEntryMode === 'objective-theory' ? `:${clean(input.AssessmentPartId) || 'objective'}` : ''}`;
    try {
      ({ ScoreId, previous } = academicExistingStudentScore(state.studentScores, SheetId, row.StudentRef));
      const others = state.studentScores.filter(score => score.SheetId !== SheetId
        && lower(score.StudentRef) === lower(row.StudentRef) && score.ClassId === input.ClassId
        && score.SessionId === input.SessionId && score.TermId === input.TermId && score.SubjectId === input.SubjectId);
      const holding = others.filter(score => !clean(score.ArmId) && score.ClassOnlyPlacement === true);
      if (!previous && clean(input.ArmId) && holding.length === 1) {
        const originSheet = findById(state.scoreSheets, holding[0].SheetId);
        const signature = components => JSON.stringify((components || []).map(c => [c.Id, c.MaximumScore, c.WeightPercentage,
          c.ScoreEntryMode, c.ObjectiveMaximumScore, c.TheoryMaximumScore]));
        if (originSheet && lower(originSheet.Status) === 'draft'
            && signature(originSheet.AssessmentComponents) === signature(scheme.Components)
            && JSON.stringify(originSheet.GradeBands) === JSON.stringify(scheme.GradeBands)) {
          previous = holding[0]; ScoreId = previous.ScoreId;
        }
      }
      if (previous?.LayoutCbtGuards?.length && archivedCbtConflict(previous,component,input)) {
        rejectedScores.push({StudentRef:row.StudentRef,Code:'ACADEMIC_CBT_SYNC_ATTEMPT_CONFLICT',Reason:'The reviewed layout preserves this result in history. This upload cannot replace the reviewed mark.'});
        return [];
      }
      const cellOf = score => {
        const value = (score.ComponentScores || []).find(cell => cell.ComponentId === component.Id);
        return component.ScoreEntryMode === 'objective-theory' ? value?.Parts?.find(cell => cell.PartId === (clean(input.AssessmentPartId) || 'objective')) : value;
      };
      if (others.some(score => score !== previous && ACADEMIC_RECORDED_SCORE_STATES.has(cellOf(score)?.State))) {
        throw failure('An existing score for this student, subject and test is preserved in another arm or the class register.', 409, 'ACADEMIC_CBT_SYNC_ATTEMPT_CONFLICT');
      }
      const savedCell = previous && cellOf(previous);
      if (savedCell && ACADEMIC_RECORDED_SCORE_STATES.has(savedCell.State)
          && (savedCell.State !== row.State || (row.State === 'Numeric' && Number(savedCell.RawScore) !== Number(row.RawScore)))) {
        throw failure('An existing score for this student, subject and test is preserved. Use authorised score editing for a correction.', 409, 'ACADEMIC_CBT_SYNC_ATTEMPT_CONFLICT');
      }
      if ((previous?.ManualScoreCorrections || []).some(cell => cell.CellId === correctedCellId)) {
        throw failure('An authorised manual correction is preserved; this upload cannot replace it.', 409, 'ACADEMIC_CBT_SYNC_ATTEMPT_CONFLICT');
      }
      if (sourceType === 'BuiltInCBT') cbtSources = academicCbtScoreSources(
        previous, component, row, input, signingKeyId, SyncId, state.scoreSyncBatches
      );
      else if (!previous?.CbtScoreSources?.some(source => source.CellId === correctedCellId && source.AttemptId && source.SourceTestId))
        cbtSources = [...(previous?.CbtScoreSources || []).filter(source => source.CellId !== correctedCellId),
        {CellId:correctedCellId, SourceType:sourceType, SyncId, SourceTestId:clean(input.SourceTestId)}];
      if (conversion) cbtSources = cbtSources.map(source => source.CellId !== component.Id ? source : {
        ...source, OriginalRawScore: row.OriginalRawScore, ScoreConversion: conversion,
        OriginalBatchDigest: expectedDigest
      });
    } catch (error) {
      // A second centre must never replace the first accepted attempt. Reject
      // only this result; signature, scope, roster and CAS checks still apply.
      if (!['ACADEMIC_CBT_SYNC_ATTEMPT_CONFLICT', 'ACADEMIC_CBT_SYNC_ATTEMPT_REQUIRED',
        'ACADEMIC_SCORE_IDENTITY_AMBIGUOUS', 'ACADEMIC_SCORE_IDENTITY_CONFLICT'].includes(error?.code)) throw error;
      rejectedScores.push({ StudentRef: row.StudentRef, Code: error.code,
        Reason: (previous?.ManualScoreCorrections || []).some(c => c.CellId === correctedCellId && c.Kind === 'PaperEntry')
          ? 'A paper entry is preserved. Review this CBT attempt before changing the mark.'
          : error.code === 'ACADEMIC_CBT_SYNC_ATTEMPT_REQUIRED' ? error.message : (previous?.ManualScoreCorrections || []).length
          ? 'An authorised score correction is preserved. This attempt was not posted.'
          : 'An earlier accepted result is preserved. This attempt was not posted.' });
      return [];
    }
    const componentScores = normalizeAcademicComponentScores([
      component.ScoreEntryMode === 'objective-theory' ? {
        ComponentId: component.Id,
        Parts: [{
          PartId: clean(input.AssessmentPartId) || 'objective', State: row.State, RawScore: row.RawScore,
          Note: `${sourceType === 'BuiltInCBT' ? 'Built-in' : 'External'} CBT batch ${batchKey}`
        }]
      } : {
        ComponentId: component.Id,
        State: row.State,
        RawScore: row.RawScore,
        Note: `${sourceType === 'BuiltInCBT' ? 'Built-in' : 'External'} CBT batch ${batchKey}`
      }
    ], scheme, { existing: previous?.ComponentScores || [], partial: true });
    const lockedChanges = academicLockedScoreChanges(previous, componentScores, existing?.ScoreEditingReactivated === true);
    if (lockedChanges.length) {
      rejectedScores.push({ StudentRef: row.StudentRef, Code: 'ACADEMIC_SCORE_CELL_LOCKED',
        Reason: 'The destination score cell is already locked. Its saved mark is unchanged. Ask an Admin or Management user to reactivate this subject and arm before synchronizing a replacement score.' });
      return [];
    }
    const calculated = calculateAcademicStudentScore(scheme, componentScores);
    return {
      previous,
      record: {
        ...(previous || {}), RecordId: ScoreId, ScoreId, SheetId, StudentRef: row.StudentRef,
        ClassOnlyPlacement: !clean(input.ArmId),
        ...(previous && previous.SheetId !== SheetId ? { OriginalClassOnlySheetId: previous.SheetId,
          ClassroomPlacedAt: timestamp, ClassroomPlacedBy: actorUsername(user) } : {}),
        SessionId: context.session.SessionId, TermId: context.term.TermId,
        ClassId: context.schoolClass.ClassId, ArmId: context.arm.ArmId, SubjectId: context.subject.SubjectId,
        AssessmentRevisionId: scheme.RevisionId,
        ...calculated,
        ...(cbtSources ? { CbtScoreSources: cbtSources } : {}),
        LockedComponentIds: academicRecordedScoreComponentIds(calculated.ComponentScores),
        LockedScoreCellIds: academicRecordedScoreCellIds(calculated.ComponentScores),
        ScoreCellsLockedAt: timestamp, ScoreCellsLockedBy: actorName(user),
        ScoreCellsLockedByUsername: actorUsername(user),
        SourceType: sourceType, SourceId: SyncId, SourceBatchId: batchKey,
        BranchId: scope.branchId, SchoolSection: scope.section,
        CreatedAt: clean(previous?.CreatedAt) || timestamp,
        CreatedBy: clean(previous?.CreatedBy) || actorName(user),
        UpdatedAt: timestamp, UpdatedBy: actorName(user), UpdatedByUsername: actorUsername(user)
      }
    };
  });
  const projectedScores = [
    ...state.studentScores.filter((row) => row.SheetId === SheetId
      && !updatedScores.some((item) => item.record.ScoreId === row.ScoreId)),
    ...updatedScores.map((item) => item.record)
  ];
  for (const rejection of rejectedScores) {
    const proof = academicCbtExistingScoreEvidence(state.studentScores, state.scoreSheets, input, rejection);
    if (proof) rejection.ExistingScoreId = proof.ScoreId;
  }
  if (!updatedScores.length && !rejectedScores.some(row => row.ExistingScoreId)) {
    const error = failure('No marks from this batch were saved. Every student result needs review; existing scores and local answers are unchanged. '
      + rejectedScores.map(row => `${row.StudentRef}: ${row.Reason}`).join('\n'),
      409, 'ACADEMIC_CBT_SYNC_NO_SCORES_SAVED');
    error.preview = { ImportedRows: 0, RejectedCount: rejectedScores.length, RejectedScores: rejectedScores };
    throw error;
  }
  const sheet = academicScoreSheetRecord(context, existing, user, timestamp, {
    ...academicScoreSheetCounts(projectedScores), LastSavedAt: timestamp,
    LastSavedBy: actorName(user), LastScoreSyncId: SyncId,
    ScoreEditingReactivated: false,
    ScoreEditingRelockedAt: timestamp,
    ScoreEditingRelockedBy: actorName(user),
    ScoreEditingRelockedByUsername: actorUsername(user)
  });
  const syncRecord = {
    RecordId: SyncId, SyncId, BatchId: batchKey, BatchDigest: expectedDigest,
    SheetId, Status: rejectedScores.length ? 'Partially committed' : 'Committed', SourceType: sourceType,
    ReceiptVersion: 2,
    SourceTestId: clean(input.SourceTestId || input.ExamId),
    ProviderId: clean(input.ProviderId).slice(0, 120),
    SourceFileName: clean(input.SourceFileName).slice(0, 240),
    SigningKeyId: signingKeyId,
    AssessmentComponentId: component.Id,
    ...(clean(input.AssessmentPartId) ? { AssessmentPartId: clean(input.AssessmentPartId) } : {}),
    MaximumScore: component.ScoreEntryMode === 'objective-theory' ? (input.AssessmentPartId === 'theory' ? component.TheoryMaximumScore : component.ObjectiveMaximumScore) : component.MaximumScore,
    ...(conversion ? { ScoreConversion: conversion } : {}),
    NumericCount: updatedScores.filter(({ record }) => preview.Rows.some(row => row.StudentRef === record.StudentRef && row.State === 'Numeric')).length,
    AbsentCount: updatedScores.filter(({ record }) => preview.Rows.some(row => row.StudentRef === record.StudentRef && row.State === 'Absent')).length,
    ImportedRows: updatedScores.length, RosterCount: preview.RosterCount,
    RejectedCount: rejectedScores.length, RejectedScores: rejectedScores,
    AffectedScoreIds: updatedScores.map((row) => row.record.ScoreId),
    SessionId: context.session.SessionId, TermId: context.term.TermId,
    ClassId: context.schoolClass.ClassId, ArmId: context.arm.ArmId, SubjectId: context.subject.SubjectId,
    BranchId: scope.branchId, SchoolSection: scope.section,
    SynchronizedAt: timestamp, SynchronizedBy: actorName(user), SynchronizedByUsername: actorUsername(user)
  };
  const writes = updatedScores.map(({ previous, record }) => ({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,
    documentId: record.ScoreId, data: withoutMetadata(record),
    ...(previous ? { updateTime: previous.__updateTime } : { exists: false })
  }));
  const relocatedSheets = new Set(updatedScores.filter(item => item.previous && item.previous.SheetId !== SheetId)
    .map(item => item.previous.SheetId));
  for (const originId of relocatedSheets) {
    const origin = findById(state.scoreSheets, originId);
    const remaining = state.studentScores.filter(score => score.SheetId === originId
      && !updatedScores.some(item => item.record.ScoreId === score.ScoreId));
    writes.push({ collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, documentId: originId,
      data: { ...withoutMetadata(origin), ...academicScoreSheetCounts(remaining), UpdatedAt: timestamp },
      updateTime: origin.__updateTime });
  }
  writes.push(...academicScoreMembershipGuards(state, updatedScores.map((item) => item.record)));
  if (updatedScores.length) writes.push({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets,
    documentId: SheetId, data: withoutMetadata(sheet),
    ...(existing ? { updateTime: existing.__updateTime } : { exists: false })
  });
  writes.push({
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches,
    documentId: SyncId, data: withoutMetadata(syncRecord), exists: false
  });
  writes.push(auditWrite(user, 'SYNC_CBT_SCORES', 'scoreSyncBatch', syncRecord,
    `${sourceType}; ${updatedScores.length} students; ${syncRecord.AbsentCount} absent; ${rejectedScores.length} rejected`));
  await requirePublishedReasons(env,existing,updatedScores,{CorrectionReasons:input.CorrectionReasons});
  if (updatedScores.length) appendMarkHistory(writes, user, 'SYNC_SCORE_CHANGES', sheet, updatedScores);
  const message = `${updatedScores.length} approved CBT score${updatedScores.length === 1 ? '' : 's'} synchronized into the Draft scorebook.`
    + (conversion ? ' Grade 9 French CA1 marks converted from /10 to /100 during upload; original marks and answers are preserved.' : '')
    + (rejectedScores.length ? ` ${rejectedScores.length} student result(s) rejected separately; their saved marks and local answers are unchanged.` : '');
  const scoreSyncPreparation = await createAcademicCbtSyncPreparation(env, user, {
    BranchId: scope.branchId,
    SchoolSection: scope.section,
    BatchDigest: expectedDigest,
    SyncId,
    Message: message,
    Writes: writes,
    Receipt: publicRecord(syncRecord)
  });
  return {
    ok: true,
    commitRequired: true,
    message: 'The approved CBT batch passed online validation and is ready to commit.',
    scoreSyncPreparation
  };
}

export const ACADEMIC_CBT_OPTION_STYLES = Object.freeze({
  ABC: Object.freeze(['A', 'B', 'C']),
  ABCD: Object.freeze(['A', 'B', 'C', 'D']),
  ABCDE: Object.freeze(['A', 'B', 'C', 'D', 'E']),
  ABCDEF: Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']),
  TRUE_FALSE: Object.freeze(['True', 'False'])
});

function academicCbtOptionStyle(value) {
  const normalized = clean(value).toUpperCase().replace(/[\s/-]+/g, '_');
  if (ACADEMIC_CBT_OPTION_STYLES[normalized]) return normalized;
  throw failure('Choose ABC, ABCD, ABCDE, ABCDEF or True/False answer style.', 400, 'ACADEMIC_CBT_OPTION_STYLE_INVALID');
}

function academicCbtAuthority(user, context, record) {
  if (context.permissions.teacherView && lower(record.TeacherUsername) !== actorUsername(user)) {
    throw failure('Teachers may manage only their own allocated CBT tests.', 403, 'ACADEMIC_CBT_OWNER_FORBIDDEN');
  }
  return record;
}

async function academicCbtClassContext(env, user = {}, input = {}, loadedContext = null, includeScheme = true) {
  const context = loadedContext || await academicOperationalContext(env, user, input, 'canCreateCbt', {
    stateKeys: ACADEMIC_CBT_STATE_KEYS
  });
  const { permissions, scope, state, session, term } = context;
  const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
  const subject = assertReference(findById(state.subjects, input.SubjectId), 'Choose an active subject.');
  if (subject.AssessmentCategory === 'TimetableOnly') {
    throw failure('This subject is timetable-only and does not accept CBT marks.', 409, 'ACADEMIC_SUBJECT_NOT_ASSESSED');
  }
  if (schoolClass.SchoolSection !== scope.section || subject.SchoolSection !== scope.section) {
    throw failure('The selected CBT class or subject belongs to another school section.', 403, 'ACADEMIC_SECTION_FORBIDDEN');
  }
  const allocations = (state.teacherAllocations || []).filter((row) => statusActive(row)
    && row.SessionId === session.SessionId && row.TermId === term.TermId
    && lower(row.AllocationRole) === 'subject teacher'
    && row.ClassId === schoolClass.ClassId && row.SubjectId === subject.SubjectId);
  if (!allocations.length) {
    throw failure('Assign a subject teacher to this class and subject before creating its CBT test.', 409, 'ACADEMIC_CBT_TEACHER_REQUIRED');
  }
  const requestedTeacher = lower(input.TeacherUsername || (permissions.teacherView ? actorUsername(user) : ''));
  const allocation = allocations.find((row) => !requestedTeacher || lower(row.TeacherUsername) === requestedTeacher);
  if (!allocation || (permissions.teacherView && lower(allocation.TeacherUsername) !== actorUsername(user))) {
    throw failure('The selected teacher is not allocated to this class and subject.', 403, 'ACADEMIC_CBT_ALLOCATION_FORBIDDEN');
  }
  const roster = (state.studentMemberships || []).filter((row) => statusActive(row)
    && row.SessionId === session.SessionId && row.TermId === term.TermId
    && row.ClassId === schoolClass.ClassId
    // Junior subjects are compulsory for the class, including memberships
    // created before its curriculum was configured or transferred into it.
    && (schoolClass.SchoolStage === 'junior-secondary' || (row.SubjectIds || []).includes(subject.SubjectId)));
  if (!roster.length) {
    throw failure('No students in this class offer the selected subject.', 409, 'ACADEMIC_CBT_ROSTER_EMPTY');
  }
  const scheme = includeScheme ? await academicAssessmentForPeriod(env, scope, session, term, {
    schoolClass, subjectId: subject.SubjectId
  }) : { Components: [] };
  return {
    ...context, schoolClass, subject, allocation, roster, scheme,
    arm: { ArmId: '', Name: 'All arms' }
  };
}

async function academicCbtPackageDigest(record = {}) {
  const paperFiles = academicCbtPaperFiles(record);
  const theoryPaperFiles = academicCbtPaperFiles(record, 'theory');
  const material = JSON.stringify({
    CbtTestId: record.CbtTestId,
    SessionId: record.SessionId,
    TermId: record.TermId,
    ClassId: record.ClassId,
    ArmId: record.ArmId,
    SubjectId: record.SubjectId,
    TeacherUsername: record.TeacherUsername,
    AssessmentComponentId: record.AssessmentComponentId,
    MaximumScore: record.MaximumScore,
    PaperMode: record.PaperMode || 'single',
    ScoreEntryMode: record.ScoreEntryMode || 'single',
    ObjectiveMaximumScore: record.ObjectiveMaximumScore,
    TheoryMaximumScore: record.TheoryMaximumScore,
    StartsAt: record.StartsAt,
    ...(record.TheoryStartsAt ? { TheoryStartsAt: record.TheoryStartsAt } : {}),
    EndsAt: record.EndsAt,
    ObjectiveDurationMinutes: record.ObjectiveDurationMinutes || record.DurationMinutes,
    TheoryDurationMinutes: record.TheoryDurationMinutes || 0,
    NumberOfQuestions: record.NumberOfQuestions,
    OptionStyle: record.OptionStyle,
    Options: record.Options,
    AnswerKey: record.AnswerKey,
    StudentRefs: record.StudentRefs,
    PaperDigest: record.PaperDigest,
    PaperFiles: paperFiles.map((file) => ({
      FileName: file.FileName,
      MimeType: file.MimeType,
      Digest: file.Digest,
      ByteLength: file.ByteLength,
      PageNumber: file.PageNumber
    })),
    TheoryPaperFiles: theoryPaperFiles.map((file) => ({
      FileName: file.FileName,
      MimeType: file.MimeType,
      Digest: file.Digest,
      ByteLength: file.ByteLength,
      PageNumber: file.PageNumber
    }))
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function academicCbtPaperFiles(input = {}, paperType = 'objective') {
  const theory = paperType === 'theory';
  const supplied = Array.isArray(theory ? input.TheoryPaperFiles : input.PaperFiles)
    ? (theory ? input.TheoryPaperFiles : input.PaperFiles) : [];
  const legacyUrl = clean(theory ? input.TheoryPaperUrl : input.PaperUrl);
  const legacy = legacyUrl ? [{
    Url: legacyUrl,
    FileName: theory ? input.TheoryPaperFileName : input.PaperFileName,
    MimeType: theory ? input.TheoryPaperMimeType : input.PaperMimeType,
    Digest: theory ? input.TheoryPaperDigest : input.PaperDigest,
    ByteLength: theory ? input.TheoryPaperByteLength : input.PaperByteLength,
    PageNumber: 1
  }] : [];
  return (supplied.length ? supplied : legacy).map((file, index) => ({
    Url: clean(file?.Url || file?.PaperUrl),
    FileName: clean(file?.FileName || file?.PaperFileName),
    MimeType: lower(file?.MimeType || file?.PaperMimeType),
    Digest: lower(file?.Digest || file?.PaperDigest),
    ByteLength: Number(file?.ByteLength || file?.PaperByteLength || 0),
    PageNumber: index + 1
  }));
}

function validateAcademicCbtPaperFiles(files = [], label = 'question paper') {
  if (!files.length || files.length > 12) {
    throw failure(`Upload one PDF or between 1 and 12 PNG/JPG pages for the ${label}.`, 400, 'ACADEMIC_CBT_PAPER_REQUIRED');
  }
  files.forEach((file) => {
    if (!file.Url || !file.FileName || !['application/pdf', 'image/jpeg', 'image/png'].includes(file.MimeType)) {
      throw failure(`Upload a valid PDF, JPEG or PNG ${label}.`, 400, 'ACADEMIC_CBT_PAPER_REQUIRED');
    }
    if (!/^[a-f0-9]{64}$/.test(file.Digest)) {
      throw failure('An uploaded question-paper page has an invalid digest.', 400, 'ACADEMIC_CBT_PAPER_DIGEST_INVALID');
    }
  });
  if (files.some((file) => file.MimeType === 'application/pdf') && files.length !== 1) {
    throw failure('Upload one PDF by itself, or upload several PNG/JPG pages.', 400, 'ACADEMIC_CBT_PAPER_MIXED_FORMAT');
  }
  if (files.reduce((sum, file) => sum + Math.max(0, file.ByteLength), 0) > 32 * 1024 * 1024) {
    throw failure('The complete question paper exceeds the 32 MB multi-page limit.', 413, 'ACADEMIC_CBT_PAPER_TOO_LARGE');
  }
  return files;
}

// One regular assessment per class and academic period, regardless of its date,
// arm, uploader or browser request ID. Late-entry sittings keep separate IDs.
export function academicCbtUploadMatches(row, target) {
  return !row.LateEntryParentId && lower(row.Status) !== 'superseded'
    && ['SessionId', 'TermId', 'ClassId', 'SubjectId'].every(key => clean(row[key]) === clean(target[key]))
    && lower(row.BranchId || 'main') === lower(target.BranchId || 'main')
    && lower(row.SchoolSection) === lower(target.SchoolSection)
    && (clean(row.AssessmentComponentId) === clean(target.AssessmentComponentId)
      || (clean(row.AssessmentComponentName) && lower(row.AssessmentComponentName) === lower(target.AssessmentComponentName)));
}

function splitPaperSchedule(startsAt, objectiveMinutes, theoryMinutes, theoryStart) {
  if (!clean(theoryStart)) return { endsAt: new Date(startsAt.getTime() + (objectiveMinutes + theoryMinutes) * 60000) };
  const theory = new Date(theoryStart);
  if (!theoryMinutes || !Number.isFinite(theory.getTime())) {
    throw failure('Choose a valid Theory start time for a split test.', 400, 'ACADEMIC_CBT_SCHEDULE_INVALID');
  }
  return { theoryStartsAt: theory.toISOString(), endsAt: new Date(Math.max(
    startsAt.getTime() + objectiveMinutes * 60000, theory.getTime() + theoryMinutes * 60000)) };
}

export async function academicCbtUploadId(target) {
  const material = JSON.stringify([lower(target.BranchId), lower(target.SchoolSection),
    ...['SessionId', 'TermId', 'ClassId', 'SubjectId'].map(key => clean(target[key])),
    lower(target.AssessmentComponentName || target.AssessmentComponentId)]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return `cbt-test-${[...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('')}`;
}

export function portalCbtManualTheory(component, partId) {
  return component.ScoreEntryMode === 'objective-theory' && partId === 'theory'
    && component.ScoreParts?.find(part => part.Id === 'theory')?.SourceMode === 'manual';
}

// The remote service uses the same academic allocation, roster and assessment
// authority as local CBT. This helper is never exposed to candidates.
export async function portalCbtAcademicContext(env, user, input) {
  const context = await academicCbtClassContext(env, user, input);
  const component = context.scheme.Components.find(row => row.Id === input.AssessmentComponentId);
  if (input.AssessmentComponentId && (!component || !['any', 'built-in-cbt'].includes(lower(component.SourceMode)))) {
    throw failure('Choose a test type that accepts Built-in CBT scores.', 409);
  }
  if (component) {
    const cells = component.ScoreEntryMode === 'objective-theory'
      ? [{ ComponentId: component.Id, Parts: [{ PartId: clean(input.AssessmentPartId) || 'objective', State: 'Numeric', RawScore: 0 }] }]
      : [{ ComponentId: component.Id, State: 'Numeric', RawScore: 0 }];
    // Scheduling a written paper does not post a CBT mark to the scorebook.
    const source = portalCbtManualTheory(component, input.AssessmentPartId) ? 'manual' : 'built-in-cbt';
    const issues = academicScoreSourceIssues(context.scheme, cells, source);
    if (issues.length) throw failure(issues[0], 409);
  }
  return { context, component };
}

export async function validateAcademicCbtTestInput(env, user = {}, input = {}) {
  const context = await academicCbtClassContext(env, user, input);
  const componentId = clean(input.AssessmentComponentId);
  const component = (context.scheme.Components || []).find((row) => row.Id === componentId);
  if (!component || !['any', 'built-in-cbt'].includes(lower(component.SourceMode))) {
    throw failure('Choose an active Test Type that accepts Built-in CBT scores.', 409, 'ACADEMIC_CBT_COMPONENT_REQUIRED');
  }
  const splitPaper = component.ScoreEntryMode === 'objective-theory';
  const questionCount = Number(input.NumberOfQuestions);
  if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 200) {
    throw failure('Number of questions must be a whole number between 1 and 200.', 400, 'ACADEMIC_CBT_QUESTION_COUNT_INVALID');
  }
  const durationMinutes = Number(input.DurationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
    throw failure(`${splitPaper ? 'Paper 1 duration' : 'Duration'} must be a whole number between 1 and 480 minutes.`, 400, 'ACADEMIC_CBT_DURATION_INVALID');
  }
  const theoryDurationMinutes = splitPaper ? Number(input.TheoryDurationMinutes) : 0;
  if (splitPaper && (!Number.isInteger(theoryDurationMinutes) || theoryDurationMinutes < 1 || theoryDurationMinutes > 480)) {
    throw failure('Paper 2 duration must be a whole number between 1 and 480 minutes.', 400, 'ACADEMIC_CBT_THEORY_DURATION_INVALID');
  }
  const optionStyle = academicCbtOptionStyle(input.OptionStyle);
  const options = [...ACADEMIC_CBT_OPTION_STYLES[optionStyle]];
  const answerKey = Array.isArray(input.AnswerKey) ? input.AnswerKey.map(clean) : [];
  if (answerKey.length !== questionCount || answerKey.some((answer) => !options.includes(answer))) {
    throw failure('Select one valid correct answer for every question.', 400, 'ACADEMIC_CBT_ANSWER_KEY_INCOMPLETE');
  }
  const startsAt = new Date(clean(input.StartsAt));
  if (!Number.isFinite(startsAt.getTime())) throw failure('Choose a valid test date and start time.', 400, 'ACADEMIC_CBT_SCHEDULE_INVALID');
  const suppliedPaperFiles = academicCbtPaperFiles(input);
  const suppliedTheoryPaperFiles = academicCbtPaperFiles(input, 'theory');
  if (input.RequirePaper !== false) {
    validateAcademicCbtPaperFiles(suppliedPaperFiles, splitPaper ? 'Paper 1 Objective paper' : 'question paper');
    if (splitPaper) validateAcademicCbtPaperFiles(suppliedTheoryPaperFiles, 'Paper 2 Theory paper');
    const uploadBytes = [...suppliedPaperFiles, ...suppliedTheoryPaperFiles]
      .reduce((sum, file) => sum + Math.max(0, file.ByteLength), 0);
    if (uploadBytes > 32 * 1024 * 1024) {
      throw failure('Paper 1 and Paper 2 together exceed the 32 MB upload limit.', 413, 'ACADEMIC_CBT_PAPERS_TOO_LARGE');
    }
  }
  const requestedId = clean(input.CbtTestId);
  const target = { BranchId: context.scope.branchId, SchoolSection: context.scope.section,
    SessionId: context.session.SessionId, TermId: context.term.TermId,
    ClassId: context.schoolClass.ClassId, SubjectId: context.subject.SubjectId,
    AssessmentComponentId: component.Id, AssessmentComponentName: component.Name };
  const candidates = (context.state.cbtTests || []).filter(row => academicCbtUploadMatches(
    { ...row, SchoolSection: effectiveAcademicSection(row, context.scope) }, target))
    .sort((a, b) => clean(a.CreatedAt).localeCompare(clean(b.CreatedAt)) || recordId(a).localeCompare(recordId(b)));
  const requested = requestedId ? findById(context.state.cbtTests, requestedId) : null;
  if (requestedId && !requested) throw failure('The selected CBT test was not found.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
  if (requested && !candidates.includes(requested)) {
    throw failure('Choose the current regular test for this class, subject, assessment and academic period. Late-entry sittings cannot replace its paper.', 409, 'ACADEMIC_CBT_UPLOAD_SCOPE_CHANGED');
  }
  for (const previous of candidates) {
    academicCbtAuthority(user, context, previous);
    if (clean(previous.LocalDownloadedAt || previous.LocalPackageIssuedAt)
        || ['running', 'completed', 'synced'].includes(lower(previous.Status))
        || (context.state.cbtTests || []).some(row => row.LateEntryParentId === previous.CbtTestId)) {
      throw failure('This assessment has already been issued or has a late-entry sitting. Its paper cannot be replaced or uploaded as a duplicate. Existing answers and scores are preserved; use the schedule or student-list actions instead.', 409, 'ACADEMIC_CBT_ALREADY_DOWNLOADED');
    }
    if (!clean(previous.__updateTime)) throw failure('Reload the test register before replacing its paper.', 409, 'ACADEMIC_WRITE_CONFLICT');
  }
  const existing = requested || candidates[0] || null;
  const { endsAt, theoryStartsAt } = splitPaperSchedule(startsAt, durationMinutes, theoryDurationMinutes, input.TheoryStartsAt ?? (splitPaper ? existing?.TheoryStartsAt : null));
  if (endsAt.getTime() <= Date.now()) throw failure('The test schedule has already ended. Choose a current or future start time.', 400, 'ACADEMIC_CBT_SCHEDULE_ENDED');
  const replacementCandidates = candidates.filter(row => row !== existing);
  const timestamp = nowIso();
  const baseId = existing?.CbtTestId || await academicCbtUploadId(target);
  let cbtTestId = baseId;
  // A delayed acknowledgement from an abandoned import must never reach its replacement.
  for (let generation = 2; !existing && findById(context.state.cbtTests, cbtTestId)?.CancelledAfterIssue; generation++) {
    cbtTestId = `${baseId}-${generation}`;
  }
  const studentRefs = [...new Map(context.roster.map((row) => clean(row.StudentRef)).filter(Boolean)
    .map((reference) => [lower(reference), reference])).values()]
    .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base' }));
  const maximumScore = Number(component.MaximumScore);
  const paperFiles = suppliedPaperFiles.length ? suppliedPaperFiles : academicCbtPaperFiles(existing || {});
  const theoryPaperFiles = splitPaper
    ? (suppliedTheoryPaperFiles.length ? suppliedTheoryPaperFiles : academicCbtPaperFiles(existing || {}, 'theory'))
    : [];
  const firstPaper = paperFiles[0] || {};
  const firstTheoryPaper = theoryPaperFiles[0] || {};
  const record = {
    ...(existing || {}),
    RecordId: cbtTestId,
    CbtTestId: cbtTestId,
    Title: `${clean(component.Name)} · ${clean(context.subject.Name)} · ${clean(context.schoolClass.Name)}`,
    SessionId: context.session.SessionId,
    TermId: context.term.TermId,
    ClassId: context.schoolClass.ClassId,
    ArmId: '',
    SubjectId: context.subject.SubjectId,
    SubjectName: clean(context.subject.Name),
    TeacherUsername: lower(context.allocation.TeacherUsername),
    AssessmentComponentId: component.Id,
    AssessmentComponentName: clean(component.Name),
    MaximumScore: maximumScore,
    PaperMode: splitPaper ? 'split' : 'single',
    ScoreEntryMode: splitPaper ? 'objective-theory' : 'single',
    ObjectiveMaximumScore: splitPaper ? Number(component.ObjectiveMaximumScore) : maximumScore,
    TheoryMaximumScore: splitPaper ? Number(component.TheoryMaximumScore) : 0,
    StartsAt: startsAt.toISOString(),
    EndsAt: endsAt.toISOString(),
    DurationMinutes: durationMinutes,
    ObjectiveDurationMinutes: durationMinutes,
    TheoryDurationMinutes: theoryDurationMinutes,
    NumberOfQuestions: questionCount,
    OptionStyle: optionStyle,
    Options: options,
    AnswerKey: answerKey,
    StudentRefs: studentRefs,
    RosterCount: studentRefs.length,
    PaperFiles: paperFiles,
    PaperUrl: firstPaper.Url || clean(existing?.PaperUrl),
    PaperFileName: firstPaper.FileName || clean(existing?.PaperFileName),
    PaperMimeType: firstPaper.MimeType || clean(existing?.PaperMimeType),
    PaperDigest: firstPaper.Digest || clean(existing?.PaperDigest),
    PaperByteLength: Number(firstPaper.ByteLength || existing?.PaperByteLength || 0),
    TheoryPaperFiles: theoryPaperFiles,
    TheoryPaperUrl: firstTheoryPaper.Url || '',
    TheoryPaperFileName: firstTheoryPaper.FileName || '',
    TheoryPaperMimeType: firstTheoryPaper.MimeType || '',
    TheoryPaperDigest: firstTheoryPaper.Digest || '',
    TheoryPaperByteLength: Number(firstTheoryPaper.ByteLength || 0),
    CloudPaperRemovedAt: '',
    CloudPaperRemovedBy: '',
    CloudPaperRemovalReason: '',
    CloudPaperRemovalStatus: '',
    CloudPaperCleanupJobId: '',
    CloudPaperObjectCount: 0,
    Status: 'Scheduled',
    PackageRevision: Number(existing?.PackageRevision || 0) + 1,
    BranchId: context.scope.branchId,
    SchoolSection: context.scope.section,
    CreatedAt: clean(existing?.CreatedAt) || timestamp,
    CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  if (theoryStartsAt) record.TheoryStartsAt = theoryStartsAt;
  else delete record.TheoryStartsAt;
  record.PackageDigest = await academicCbtPackageDigest(record);
  return { context, component, existing, replacementCandidates, record,
    replacementRevisionToken: requestedId ? clean(input.RevisionToken) : clean(existing?.__updateTime) };
}

async function finalizeAcademicCbtPaper(validation, input = {}) {
  const splitPaper = validation.record.PaperMode === 'split';
  const paperFiles = validateAcademicCbtPaperFiles(academicCbtPaperFiles(input), splitPaper ? 'Paper 1 Objective paper' : 'question paper');
  const theoryPaperFiles = splitPaper
    ? validateAcademicCbtPaperFiles(academicCbtPaperFiles(input, 'theory'), 'Paper 2 Theory paper') : [];
  const uploadBytes = [...paperFiles, ...theoryPaperFiles]
    .reduce((sum, file) => sum + Math.max(0, file.ByteLength), 0);
  if (uploadBytes > 32 * 1024 * 1024) {
    throw failure('Paper 1 and Paper 2 together exceed the 32 MB upload limit.', 413, 'ACADEMIC_CBT_PAPERS_TOO_LARGE');
  }
  const firstPaper = paperFiles[0];
  const firstTheoryPaper = theoryPaperFiles[0] || {};
  const record = {
    ...validation.record,
    PaperFiles: paperFiles,
    PaperUrl: firstPaper.Url,
    PaperFileName: firstPaper.FileName,
    PaperMimeType: firstPaper.MimeType,
    PaperDigest: firstPaper.Digest,
    PaperByteLength: firstPaper.ByteLength,
    TheoryPaperFiles: theoryPaperFiles,
    TheoryPaperUrl: firstTheoryPaper.Url || '',
    TheoryPaperFileName: firstTheoryPaper.FileName || '',
    TheoryPaperMimeType: firstTheoryPaper.MimeType || '',
    TheoryPaperDigest: firstTheoryPaper.Digest || '',
    TheoryPaperByteLength: Number(firstTheoryPaper.ByteLength || 0)
  };
  record.PackageDigest = await academicCbtPackageDigest(record);
  return { ...validation, record };
}

export async function saveAcademicCbtTest(env, user = {}, input = {}, options = {}) {
  const validation = options.validation
    ? await finalizeAcademicCbtPaper(options.validation, input)
    : await validateAcademicCbtTestInput(env, user, { ...input, RequirePaper: true });
  const { existing, replacementCandidates = [], record } = validation;
  const writes = [{
    collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,
    documentId: record.CbtTestId,
    data: withoutMetadata(record),
    ...writePrecondition(existing, validation.replacementRevisionToken ?? input.RevisionToken)
  }];
  replacementCandidates.forEach((previous) => {
    writes.push({
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,
      documentId: previous.CbtTestId,
      data: withoutMetadata({
        ...previous,
        Status: 'Superseded',
        PaperFiles: [],
        PaperUrl: '',
        PaperFileName: '',
        PaperMimeType: '',
        PaperDigest: '',
        PaperByteLength: 0,
        TheoryPaperFiles: [],
        TheoryPaperUrl: '',
        TheoryPaperFileName: '',
        TheoryPaperMimeType: '',
        TheoryPaperDigest: '',
        TheoryPaperByteLength: 0,
        SupersededByCbtTestId: record.CbtTestId,
        SupersededAt: record.UpdatedAt,
        SupersededBy: record.UpdatedBy,
        UpdatedAt: record.UpdatedAt,
        UpdatedBy: record.UpdatedBy
      }),
      updateTime: clean(previous.__updateTime)
    });
  });
  writes.push(auditWrite(user, existing ? 'UPDATE' : 'CREATE', 'cbtTests', record,
    `${record.AssessmentComponentName}; ${record.NumberOfQuestions} questions; ${record.RosterCount} students; starts ${record.StartsAt}; replaced papers ${replacementCandidates.length}`));
  let commit;
  try {
    commit = await commitAcademicSubmission(env, validation.context, user, input, 'cbt', writes);
  } catch (error) {
    if (Number(error?.status || 500) < 500 && !error?.outcomeUncertain) throw error;
    // A lost commit response is not evidence that the transaction rolled back.
    const persisted = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests, record.CbtTestId).catch(() => null);
    if (persisted && persisted.PackageDigest === record.PackageDigest && persisted.UpdatedAt === record.UpdatedAt
        && persisted.PaperUrl === record.PaperUrl && persisted.TheoryPaperUrl === record.TheoryPaperUrl) {
      commit = { writeResults: [{ updateTime: persisted.__updateTime }] };
    } else {
      throw Object.assign(new Error('The CBT save outcome could not be confirmed. The uploaded papers have been retained. Reload the test list before attempting another upload.'), {
        status: 503, code: 'ACADEMIC_CBT_SAVE_UNCERTAIN', outcomeUncertain: true
      });
    }
  }
  const savedRecord = publicRecord({ ...record, __updateTime: clean(commit?.writeResults?.[0]?.updateTime) });
  return {
    ok: true,
    partialAcademicManagement: true,
    message: `${record.AssessmentComponentName} CBT test scheduled for ${record.RosterCount} student${record.RosterCount === 1 ? '' : 's'}${existing || replacementCandidates.length ? '; the existing test paper was replaced, not duplicated' : ''}.`,
    cbtTest: savedRecord,
    supersededCbtTestIds: replacementCandidates.map((row) => row.CbtTestId)
  };
}

export function academicCbtRosterRefreshPlan(record = {}, roster = [], timestamp = Date.now()) {
  if (record.LateEntryParentId || lower(record.Status) !== 'scheduled' || clean(record.LocalDownloadedAt || record.LocalPackageIssuedAt)
    || !Number.isFinite(Date.parse(record.StartsAt)) || Date.parse(record.StartsAt) <= timestamp) {
    throw failure('Only scheduled tests that have not started or been downloaded can refresh their student list. Existing local tests and attempts are preserved.', 409, 'ACADEMIC_CBT_ROSTER_LOCKED');
  }
  const canonicalRefs = values => [...new Map(values.map(clean).filter(Boolean).map(value => [lower(value),value])).values()]
    .sort((a,b)=>lower(a).localeCompare(lower(b)));
  const previous = canonicalRefs(record.StudentRefs || []);
  const StudentRefs = canonicalRefs(roster.map(row => row.StudentRef));
  if (!StudentRefs.length) throw failure('No eligible students remain for this test. Review the class and subject assignments.', 409, 'ACADEMIC_CBT_ROSTER_EMPTY');
  if (StudentRefs.length > 1000) throw failure('A CBT student list cannot exceed 1,000 students.', 413);
  const previousSet = new Set(previous.map(lower)), currentSet = new Set(StudentRefs.map(lower));
  return { StudentRefs, PreviousCount: previous.length, RosterCount: StudentRefs.length,
    Added: StudentRefs.filter(ref => !previousSet.has(lower(ref))), Removed: previous.filter(ref => !currentSet.has(lower(ref))) };
}

export async function refreshAcademicCbtRoster(env, user = {}, input = {}, post = false) {
  const context = await academicOperationalContext(env, user, input, 'canCreateCbt', { stateKeys: ACADEMIC_CBT_STATE_KEYS });
  const record = findById(context.state.cbtTests, input.CbtTestId);
  if (!record || record.SessionId !== context.session.SessionId || record.TermId !== context.term.TermId) {
    throw failure('The selected CBT test was not found in this academic period.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
  }
  academicCbtAuthority(user, context, record);
  const { roster, schoolClass } = await academicCbtClassContext(env, user, {
    ClassId: record.ClassId, SubjectId: record.SubjectId, TeacherUsername: record.TeacherUsername
  }, context);
  const plan = academicCbtRosterRefreshPlan(record, roster);
  const revision = clean(record.__updateTime);
  if (!revision) throw failure('Reload the test before reviewing its student list.', 409);
  // Rebuild from current server state on both preview and confirmation. The
  // reviewed token is invalidated by changes to the test or eligible memberships.
  const material = JSON.stringify([record.CbtTestId, revision, record.PackageDigest, plan,
    roster.map(row => [row.MembershipId, row.__updateTime]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  const PreviewToken = [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
  const review = { ...plan, PreviewToken, RevisionToken: revision,
    Rule: schoolClass.SchoolStage === 'junior-secondary' ? 'All active students in this junior class.' : 'Active students in this class who offer the selected subject.' };
  if (!post) return { ok:true, rosterReview:review, message:'Student list reviewed. No test or attempt has changed.' };
  if (clean(input.PreviewToken) !== PreviewToken || clean(input.RevisionToken) !== revision) {
    throw failure('The test or student list changed after review. Review it again before confirming.', 409, 'ACADEMIC_CBT_ROSTER_CHANGED');
  }
  if (!plan.Added.length && !plan.Removed.length && record.RosterCount === plan.RosterCount) {
    return { ok:true, partialAcademicManagement:true, cbtTest:publicRecord(record), message:'The student list already matches. No changes were needed.' };
  }
  const timestamp = nowIso();
  const updated = { ...record, StudentRefs:plan.StudentRefs, RosterCount:plan.RosterCount,
    PackageRevision:Number(record.PackageRevision || 0) + 1, RosterRefreshedAt:timestamp, RosterRefreshedBy:actorName(user),
    UpdatedAt:timestamp, UpdatedBy:actorName(user) };
  updated.PackageDigest = await academicCbtPackageDigest(updated);
  academicCbtRosterRefreshPlan(record, roster); // Recheck the start-time boundary before writing.
  const result = await commitAcademicCbtRoster(env, [
    { collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests, documentId:record.CbtTestId,
      data:withoutMetadata(updated), updateTime:revision },
    auditWrite(user,'REFRESH_ROSTER','cbtTests',updated,
      `${plan.PreviousCount} -> ${plan.RosterCount} students; added ${plan.Added.join(', ') || 'none'}; removed ${plan.Removed.join(', ') || 'none'}; papers, answers, schedule and attempts preserved`)
  ], record, context.state.studentMemberships);
  return { ok:true, partialAcademicManagement:true,
    cbtTest:publicRecord({...updated,__updateTime:clean(result?.writeResults?.[0]?.updateTime)}),
    message:`Student list refreshed: ${plan.RosterCount} eligible students. Papers, schedule and attempts were not changed.` };
}

export async function createAcademicCbtLateEntry(env, user = {}, input = {}, post = false) {
  const context = await academicOperationalContext(env,user,input,'canCreateCbt',{stateKeys:ACADEMIC_CBT_STATE_KEYS});
  for (const key of ['studentMemberships','cbtTests']) {
    context.state[key] = context.state[key].map(row=>({...row,SchoolSection:effectiveAcademicSection(row,context.scope)}));
  }
  const source = findById(context.state.cbtTests,input.CbtTestId);
  if (!source || source.SessionId !== context.session.SessionId || source.TermId !== context.term.TermId) {
    throw failure('The original test was not found in this academic period.',404,'ACADEMIC_CBT_TEST_NOT_FOUND');
  }
  academicCbtAuthority(user,context,source);
  const token = clean(input.PreviewToken);
  // The full digest fits the storage owner's 96-character path segment limit.
  const id = /^[a-f0-9]{64}$/.test(token) ? academicId('cbt-late',token) : '';
  const existing = id && findById(context.state.cbtTests,id);
  if (post && existing?.LateEntryParentId === source.CbtTestId && existing.LateEntryPreviewToken === token) {
    return {ok:true,partialAcademicManagement:true,cbtTest:publicRecord(existing),message:'This reviewed late-entry sitting already exists. No student or test was duplicated.'};
  }
  const {roster} = await academicCbtClassContext(env,user,{ClassId:source.ClassId,SubjectId:source.SubjectId,
    TeacherUsername:source.TeacherUsername},context);
  const scoreHistory = await queryCollection(env,ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,{
    filters:[{field:'SubjectId',op:'==',value:source.SubjectId}],limit:10001
  });
  if (scoreHistory.length >= 10001) throw failure('This subject history needs a scoped archive review before scheduling late entry. No partial eligibility list was used.',409,'ACADEMIC_CBT_LATE_ENTRY_HISTORY_LIMIT');
  context.state.studentScores = scoreHistory.map(row=>({...row,SchoolSection:effectiveAcademicSection(row,context.scope)}))
    .filter(row=>sameCbtAssessmentPeriod(row,source));
  const activeMemberships = context.state.studentMemberships.filter(row=>statusActive(row)
    && row.SessionId === source.SessionId && row.TermId === source.TermId && row.SchoolSection === source.SchoolSection);
  const plan = academicCbtLateEntryPlan(source,roster,context.state.cbtTests,context.state.studentScores,input,Date.now(),activeMemberships);
  const evidence = [source.CbtTestId,source.__updateTime,plan,...['studentMemberships','cbtTests','studentScores'].map(key=>
    (context.state[key] || []).map(row=>[recordId(row),row.__updateTime]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))];
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(evidence)));
  const PreviewToken = [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
  const review = {...plan,PreviewToken,RevisionToken:source.__updateTime,OriginalTestId:source.CbtTestId,
    OriginalTitle:source.Title,Rule:'Only new eligible students. Previous candidates and recorded scores are excluded. Offline starts are allowed; the first accepted online score is preserved.'};
  if (!post) return {ok:true,lateEntryReview:review,message:'Late-entry candidates reviewed. Nothing has changed.'};
  if (!id || token !== PreviewToken || clean(input.RevisionToken) !== clean(source.__updateTime)) {
    throw failure('The review changed. Review the candidates and schedule again.',409,'ACADEMIC_CBT_LATE_ENTRY_CHANGED');
  }
  if (!plan.StudentRefs.length) throw failure('There are no selected eligible newcomers for this sitting.',409,'ACADEMIC_CBT_LATE_ENTRY_EMPTY');
  const record = {...academicCbtLateEntryRecord(source,plan,id,actorName(user),nowIso()),LateEntryPreviewToken:token,
    ...await copyAcademicCbtLateEntryPapers(env,source,id)};
  record.PackageDigest = await academicCbtPackageDigest(record);
  const audit = auditWrite(user,'CREATE_LATE_ENTRY','cbtTests',record,`${plan.StudentRefs.length} reviewed newcomers; original test ${source.CbtTestId}; existing attempts and scores preserved`);
  audit.data.StudentRefs = plan.StudentRefs;
  let commit;
  try {
    commit = await commitAcademicCbtLateEntry(env,[
      {collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,documentId:id,data:withoutMetadata(record),exists:false},audit
    ],source,context.state,plan.StartsAt,{legacySection:effectiveAcademicSection({},context.scope)});
  } catch(error) {
    if (Number(error?.status || 500) < 500 && !error?.outcomeUncertain) throw error;
    const persisted = await getDocument(env,ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,id).catch(()=>null);
    if (persisted?.LateEntryParentId === source.CbtTestId && persisted.LateEntryPreviewToken === token) {
      commit = {writeResults:[{updateTime:persisted.__updateTime}]};
    } else {
      throw Object.assign(new Error('The late-entry save outcome could not be confirmed. Reload the test register before retrying; paper copies were retained and existing tests were not changed.'),
        {status:503,code:'ACADEMIC_CBT_LATE_ENTRY_SAVE_UNCERTAIN',outcomeUncertain:true});
    }
  }
  return {ok:true,partialAcademicManagement:true,cbtTest:publicRecord({...record,__updateTime:clean(commit?.writeResults?.[0]?.updateTime)}),
    message:`Late-entry sitting scheduled for ${plan.StudentRefs.length} new student(s). Pull this date on every CBT server. The original sitting, answers and scores are unchanged.`};
}

export async function addAcademicCbtRosterStudents(env, user = {}, input = {}, post = false) {
  const context = await academicOperationalContext(env,user,input,'canCreateCbt',{stateKeys:ACADEMIC_CBT_STATE_KEYS});
  for (const key of ['studentMemberships','cbtTests']) {
    context.state[key] = context.state[key].map(row=>({...row,SchoolSection:effectiveAcademicSection(row,context.scope)}));
  }
  const source = findById(context.state.cbtTests,input.CbtTestId);
  if (!source || source.SessionId !== context.session.SessionId || source.TermId !== context.term.TermId) {
    throw failure('The test was not found in this academic period.',404,'ACADEMIC_CBT_TEST_NOT_FOUND');
  }
  academicCbtAuthority(user,context,source);
  if (post && clean(input.PreviewToken) && source.RosterAdditionPreviewToken === input.PreviewToken) {
    return {ok:true,partialAcademicManagement:true,cbtTest:publicRecord(source),message:'These additions were already saved. No students were duplicated.'};
  }
  const {roster} = await academicCbtClassContext(env,user,{ClassId:source.ClassId,SubjectId:source.SubjectId,
    TeacherUsername:source.TeacherUsername},context);
  const scores = await queryCollection(env,ACADEMIC_MANAGEMENT_COLLECTIONS.studentScores,{
    filters:[{field:'SubjectId',op:'==',value:source.SubjectId}],limit:10001
  });
  if (scores.length >= 10001) throw failure('The subject score history is too large for a complete eligibility review. No partial list was saved.',409);
  context.state.studentScores = scores.map(row=>({...row,SchoolSection:effectiveAcademicSection(row,context.scope)}))
    .filter(row=>sameCbtAssessmentPeriod(row,source));
  const members = context.state.studentMemberships.filter(row=>statusActive(row)
    && row.SessionId === source.SessionId && row.TermId === source.TermId && row.SchoolSection === source.SchoolSection);
  const plan = academicCbtRosterAdditionPlan(source,roster,context.state.cbtTests,context.state.studentScores,members);
  const evidence = [source.CbtTestId,source.__updateTime,plan,...['studentMemberships','cbtTests','studentScores'].map(key=>
    (context.state[key] || []).map(row=>[recordId(row),row.__updateTime]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))];
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(evidence)));
  const PreviewToken = [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('');
  const review = {...plan,PreviewToken,RevisionToken:source.__updateTime};
  if (!post) return {ok:true,rosterReview:review,message:'Missing eligible students reviewed. No test was changed.'};
  if (input.PreviewToken !== PreviewToken || input.RevisionToken !== source.__updateTime) {
    throw failure('The eligibility review changed. Review again before adding students.',409,'ACADEMIC_CBT_ROSTER_CHANGED');
  }
  if (!plan.Added.length) return {ok:true,partialAcademicManagement:true,cbtTest:publicRecord(source),message:'No missing eligible students to add.'};
  const timestamp = nowIso();
  const updated = {...source, AdditionalStudentRefs:[...(source.AdditionalStudentRefs || []),...plan.Added],
    RosterCount:plan.RosterCount, RosterRevision:Number(source.RosterRevision || 0)+1,
    RosterAdditionPreviewToken:PreviewToken, RosterAddedAt:timestamp, RosterAddedBy:actorName(user),
    UpdatedAt:timestamp, UpdatedBy:actorName(user)};
  // Keep StudentRefs, PackageRevision and PackageDigest immutable. Old servers
  // and signed uploads continue to refer to their original issued package.
  const rosterHash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(academicCbtAllStudentRefs(updated))));
  updated.RosterDigest = [...new Uint8Array(rosterHash)].map(v=>v.toString(16).padStart(2,'0')).join('');
  const audit = auditWrite(user,'ADD_CBT_STUDENTS','cbtTests',updated,`${plan.Added.length} reviewed additions; original package and all attempts preserved`);
  audit.data.StudentRefs = plan.Added;
  const commit = await commitAcademicCbtLateEntry(env,[
    {collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,documentId:source.CbtTestId,data:withoutMetadata(updated),
      ...writePrecondition(source,input.RevisionToken)},audit
  ],source,context.state,source.StartsAt,{addOnlyRoster:true,legacySection:effectiveAcademicSection({},context.scope)});
  return {ok:true,partialAcademicManagement:true,cbtTest:publicRecord({...updated,__updateTime:commit?.writeResults?.[0]?.updateTime}),
    message:`${plan.Added.length} missing students added. Pull this test on every updated CBT server. Existing answers and scores are unchanged; its date and time have not changed.`};
}

export async function getAcademicCbtRosterAdditions(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env,user,input,'canCreateCbt',{stateKeys:['sessions','terms','cbtTests']});
  const source = findById(context.state.cbtTests,input.CbtTestId);
  if (!source || source.SessionId !== context.session.SessionId || source.TermId !== context.term.TermId || source.Status !== 'Scheduled') {
    throw failure('The scheduled test was not found in this academic period.',404,'ACADEMIC_CBT_TEST_NOT_FOUND');
  }
  academicCbtAuthority(user,context,source);
  return {ok:true,rosterPackage:{
    CbtTestId:source.CbtTestId, SessionId:source.SessionId, TermId:source.TermId, ClassId:source.ClassId,
    SubjectId:source.SubjectId, AssessmentComponentId:source.AssessmentComponentId,
    LateEntryParentId:source.LateEntryParentId || '', RosterRevision:Number(source.RosterRevision || 0),
    RosterDigest:source.RosterDigest || '', StudentRefs:academicCbtAllStudentRefs(source)
  }};
}

export async function rescheduleAcademicCbtTest(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canCreateCbt', {
    stateKeys: ['sessions', 'terms', 'cbtTests']
  });
  const record = findById(context.state.cbtTests, input.CbtTestId);
  if (!record || lower(record.Status) === 'superseded') {
    throw failure('The selected CBT test was not found.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
  }
  academicCbtAuthority(user, context, record);
  const startsAt = new Date(clean(input.StartsAt));
  if (!Number.isFinite(startsAt.getTime())) {
    throw failure('Choose a valid new test date and start time.', 400, 'ACADEMIC_CBT_SCHEDULE_INVALID');
  }
  // Older clients send date/time only. Omitted durations retain their saved values.
  const durationMinutes = Number(input.DurationMinutes ?? record.ObjectiveDurationMinutes ?? record.DurationMinutes ?? 0);
  const theoryDurationMinutes = record.PaperMode === 'split' ? Number(input.TheoryDurationMinutes ?? record.TheoryDurationMinutes ?? 0) : 0;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
    throw failure('Duration must be a whole number between 1 and 480 minutes.', 400, 'ACADEMIC_CBT_DURATION_INVALID');
  }
  if (record.PaperMode === 'split' && (!Number.isInteger(theoryDurationMinutes) || theoryDurationMinutes < 1 || theoryDurationMinutes > 480)) {
    throw failure('Paper 2 duration must be a whole number between 1 and 480 minutes.', 400, 'ACADEMIC_CBT_THEORY_DURATION_INVALID');
  }
  const { endsAt, theoryStartsAt } = splitPaperSchedule(startsAt, durationMinutes, theoryDurationMinutes,
    input.TheoryStartsAt ?? record.TheoryStartsAt);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1
    || (record.PaperMode === 'split' && (!Number.isInteger(theoryDurationMinutes) || theoryDurationMinutes < 1))
    || endsAt.getTime() <= Date.now()) {
    throw failure('The new test schedule must leave enough time for students to complete the test.', 400, 'ACADEMIC_CBT_SCHEDULE_ENDED');
  }
  const timestamp = nowIso();
  const updated = {
    ...record,
    StartsAt: startsAt.toISOString(),
    EndsAt: endsAt.toISOString(),
    Status: 'Scheduled',
    DurationMinutes: durationMinutes,
    ObjectiveDurationMinutes: durationMinutes,
    TheoryDurationMinutes: theoryDurationMinutes,
    PackageRevision: Number(record.PackageRevision || 0) + 1,
    ScheduleRevision: Number(record.ScheduleRevision || 0) + 1,
    ScheduleUpdatedAt: timestamp,
    ScheduleUpdatedBy: actorName(user),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  if (theoryStartsAt) updated.TheoryStartsAt = theoryStartsAt;
  else delete updated.TheoryStartsAt;
  updated.PackageDigest = await academicCbtPackageDigest(updated);
  const commit = await commitAcademicBatch(env, [
    {
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,
      documentId: updated.CbtTestId,
      data: withoutMetadata(updated),
      ...writePrecondition(record, input.RevisionToken)
    },
    auditWrite(user, 'RESCHEDULE', 'cbtTests', updated,
      `${clean(record.StartsAt)} -> ${updated.StartsAt}; duration ${record.DurationMinutes} -> ${durationMinutes} minutes; theory ${record.TheoryDurationMinutes || 0} -> ${theoryDurationMinutes} minutes; theory start ${record.TheoryStartsAt || 'shared'} -> ${theoryStartsAt || 'shared'}; running timers and completed local attempts preserved`)
  ], 'The CBT schedule changed while it was being updated. Reload and try again.');
  const savedRecord = publicRecord({ ...updated, __updateTime: clean(commit?.writeResults?.[0]?.updateTime) });
  return {
    ok: true,
    partialAcademicManagement: true,
    message: 'The CBT date, time and duration were updated. Pull Online Tests on every CBT server to apply the new schedule. Running timers and submitted attempts will remain unchanged.',
    CbtTest: savedRecord,
    cbtTest: savedRecord
  };
}

async function deleteAcademicCbtPapers(env, record = {}) {
  const urls = [...new Set([
    ...academicCbtPaperFiles(record), ...academicCbtPaperFiles(record, 'theory')
  ].map((file) => file.Url).filter(Boolean))];
  await Promise.all(urls.map((url) => deleteStoredDocument(env, url)));
  return urls.length;
}

export async function saveAcademicProbationResit(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canManagePromotions');
  const existing = findById(context.state.promotionDecisions, input.PromotionDecisionId);
  if (!existing) throw failure('Choose a student promotion decision.', 404);
  let resit;
  try {
    resit = buildAcademicProbationResit(existing, input);
  } catch (error) {
    throw failure(clean(error?.message || error), 409, 'ACADEMIC_PROBATION_RESIT_INVALID');
  }
  const timestamp = nowIso();
  const priorResult = clean(existing.ProbationResitResult);
  const decision = {
    ...existing,
    ...resit,
    Status: 'Draft',
    OverrideReason: resit.ProbationResitResult === 'Passed'
      ? 'Promoted after passing the policy-authorized probation re-sit.'
      : '',
    ProbationResitUpdatedAt: timestamp,
    ProbationResitUpdatedBy: actorName(user),
    ProbationResitUpdatedByUsername: actorUsername(user),
    ...(resit.ProbationResitStatus === 'Completed'
      ? { ProbationResitRecordedAt: timestamp, ProbationResitRecordedBy: actorName(user) }
      : { ProbationResitScheduledAt: timestamp, ProbationResitScheduledBy: actorName(user) }),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user)
  };
  const eventType = resit.ProbationResitStatus === 'Scheduled'
    ? (clean(existing.ProbationResitStatus) ? 'PROBATION_RESIT_RESCHEDULED' : 'PROBATION_RESIT_SCHEDULED')
    : `PROBATION_RESIT_${resit.ProbationResitResult.toUpperCase()}`;
  const resultDetail = resit.ProbationResitStatus === 'Completed'
    ? `${resit.ProbationResitScore}/${resit.ProbationResitMaximumScore} (${resit.ProbationResitPercentage}%); pass mark ${resit.ProbationResitPassPercentage}%; final outcome ${resit.FinalOutcome}.`
    : `Scheduled for ${resit.ProbationResitDate}; final outcome remains Probation.`;
  const details = `${resit.ProbationResitAssessment}${resit.ProbationResitSubjects ? `; ${resit.ProbationResitSubjects}` : ''}; ${resultDetail}`;
  await commitAcademicBatch(env, [
    {
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.promotionDecisions,
      documentId: decision.PromotionDecisionId,
      data: withoutMetadata(decision),
      ...writePrecondition(existing, input.RevisionToken)
    },
    academicOutcomeEventWrite(user, ACADEMIC_MANAGEMENT_COLLECTIONS.promotionEvents,
      'PROMOTION', decision, eventType, details),
    auditWrite(user, eventType, 'promotionDecision', decision,
      `${details}${priorResult ? ` Previous result: ${priorResult}.` : ''}`)
  ], 'This student promotion decision changed while the probation re-sit was being saved. Reload and try again.');
  const message = resit.ProbationResitStatus === 'Scheduled'
    ? `${decision.StudentRef} probation re-sit scheduled. The promotion decision remains Probation.`
    : `${decision.StudentRef} probation re-sit recorded as ${resit.ProbationResitResult}. The final promotion outcome is now ${decision.FinalOutcome} and must follow the normal review and approval workflow.`;
  return academicOperationalResponse(env, user, input, context.scope, message);
}

function withoutAcademicCbtCloudPapers(record = {}, details = {}) {
  return {
    ...record,
    PaperFiles: [],
    PaperUrl: '',
    PaperFileName: '',
    PaperMimeType: '',
    PaperDigest: '',
    PaperByteLength: 0,
    TheoryPaperFiles: [],
    TheoryPaperUrl: '',
    TheoryPaperFileName: '',
    TheoryPaperMimeType: '',
    TheoryPaperDigest: '',
    TheoryPaperByteLength: 0,
    CloudPaperRemovedAt: clean(details.removedAt),
    CloudPaperRemovedBy: clean(details.removedBy),
    CloudPaperRemovalReason: clean(details.reason),
    CloudPaperObjectCount: Number(details.objectCount || 0),
    UpdatedAt: clean(details.removedAt),
    UpdatedBy: clean(details.removedBy)
  };
}

export async function deleteAcademicCbtTest(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canCreateCbt', {
    stateKeys: ['sessions', 'terms', 'cbtTests']
  });
  const record = findById(context.state.cbtTests, input.CbtTestId);
  if (!record) throw failure('The selected CBT test was not found.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
  academicCbtAuthority(user, context, record);
  if (lower(record.Status) !== 'scheduled' || clean(record.LocalDownloadedAt)
      || context.state.cbtTests.some(row => row.LateEntryParentId === record.CbtTestId)) {
    throw failure('Only a scheduled test without a confirmed import or linked late-entry sitting can be deleted.', 409, 'ACADEMIC_CBT_ALREADY_DOWNLOADED');
  }
  const issued = Boolean(clean(record.LocalPackageIssuedAt));
  if (issued && input.ConfirmFailedImport !== true) {
    throw failure('Confirm the pull failed on every server and no pupil started this test.', 409);
  }
  const precondition = writePrecondition(record, input.RevisionToken);
  const scores = await queryCollection(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSyncBatches, {
    filters: [{ field: 'SourceTestId', op: '==', value: record.CbtTestId }], limit: 1
  });
  if (scores.length) throw failure('This test has recorded scores and cannot be deleted.', 409);
  const deletion = issued ? { data: {
    CbtTestId: record.CbtTestId, BranchId: record.BranchId, SchoolSection: record.SchoolSection,
    SessionId: record.SessionId, TermId: record.TermId, ClassId: record.ClassId, SubjectId: record.SubjectId,
    TeacherUsername: record.TeacherUsername, Status: 'Superseded', CancelledAfterIssue: true
  } } : { operation: 'delete' };
  await commitAcademicBatch(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests, documentId: record.CbtTestId, ...deletion, ...precondition },
    auditWrite(user, 'DELETE', 'cbtTests', record, clean(input.Reason) || 'CBT test created in error.')
  ], 'The CBT test changed while it was being deleted. Reload and try again.');
  const deletedObjectCount = await deleteAcademicCbtPapers(env, record).catch(() => null);
  return {
    ok: true,
    partialAcademicManagement: true,
    message: deletedObjectCount === null ? 'The test was deleted. Stored paper cleanup could not be confirmed.' : `The unused online CBT test and ${deletedObjectCount} stored paper file${deletedObjectCount === 1 ? '' : 's'} were permanently deleted.`,
    deletedCbtTestId: record.CbtTestId
  };
}

export async function removeAcademicCbtCloudPapers(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canCreateCbt', {
    stateKeys: ['sessions', 'terms', 'cbtTests']
  });
  const record = findById(context.state.cbtTests, input.CbtTestId);
  if (!record) throw failure('The selected CBT test was not found.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
  academicCbtAuthority(user, context, record);
  if (!clean(record.LocalDownloadedAt)) {
    throw failure('This test has not reached the local CBT server. Delete the unused test instead.', 409, 'ACADEMIC_CBT_NOT_DOWNLOADED');
  }
  const revisionToken = clean(input.RevisionToken);
  if (!revisionToken) throw failure('Reload this CBT register before removing the stored paper.', 409);
  const urls = [...academicCbtPaperFiles(record), ...academicCbtPaperFiles(record, 'theory')]
    .map((file) => clean(file.Url)).filter(Boolean);
  if (!urls.length) {
    return {
      ok: true,
      partialAcademicManagement: true,
      message: 'The cloud copy of this CBT paper was already removed.',
      cbtTest: publicRecord(record)
    };
  }
  const removedAt = nowIso();
  const removedBy = actorName(user);
  const reason = clean(input.Reason) || 'Cloud paper removed after successful local synchronization.';
  const deletedObjectCount = await deleteAcademicCbtPapers(env, record);
  const updated = withoutAcademicCbtCloudPapers(record, {
    removedAt, removedBy, reason, objectCount: deletedObjectCount
  });
  const commit = await commitAcademicBatch(env, [
    {
      collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests,
      documentId: record.CbtTestId,
      data: withoutMetadata(updated),
      updateTime: revisionToken
    },
    auditWrite(user, 'DELETE_CLOUD_PAPERS', 'cbtTests', updated,
      `${deletedObjectCount} R2 paper file${deletedObjectCount === 1 ? '' : 's'} removed; ${reason}`)
  ], 'The CBT test changed while its cloud paper was being removed. Reload and try again.');
  return {
    ok: true,
    partialAcademicManagement: true,
    message: `${deletedObjectCount} cloud paper file${deletedObjectCount === 1 ? '' : 's'} permanently removed from Cloudflare R2. The local test and its audit record were preserved.`,
    cbtTest: publicRecord({ ...updated, __updateTime: clean(commit?.writeResults?.[0]?.updateTime) })
  };
}

async function loadAcademicCbtPaperFile(env, metadata, { binaryPreview = false } = {}) {
  const file = await getStoredDocument(env, metadata.Url);
  const bytes = new Uint8Array(await file.object.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  const fileBase64 = btoa(binary);
  const stored = safeStoredDocument(file.fileName || metadata.FileName, fileBase64);
  if (!stored.valid || !stored.inlineSafe || !['application/pdf', 'image/jpeg', 'image/png'].includes(stored.mimeType)) {
    throw failure('The stored CBT paper failed its file validation.', 409, 'ACADEMIC_CBT_PAPER_INVALID');
  }
  if (await academicCbtPaperDigest(fileBase64) !== lower(metadata.Digest)) {
    throw failure('The stored CBT paper no longer matches its scheduled package.', 409, 'ACADEMIC_CBT_PAPER_DIGEST_MISMATCH');
  }
  if (binaryPreview) return { bytes, mimeType: stored.mimeType, fileName: metadata.FileName || stored.fileName };
  return { FileName: stored.fileName, MimeType: stored.mimeType, FileBase64: fileBase64, PageNumber: metadata.PageNumber };
}

export async function previewAcademicCbtPaper(env, user, input) {
  const permissions = requireCapability(user, 'canCreateCbt');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const id = clean(input.CbtTestId);
  const page = Number(input.Page);
  if (!/^[a-z\d_-]{1,240}$/i.test(id) || !['objective', 'theory'].includes(input.Paper)
      || !Number.isInteger(page) || page < 1 || page > 12) {
    throw failure('Choose a saved CBT paper and page.', 400);
  }
  const record = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests, id);
  if (!record || record.CancelledAfterIssue || record.Status === 'Superseded'
      || clean(record.BranchId) !== scope.branchId || effectiveAcademicSection(record, scope) !== scope.section) {
    throw failure('This test is unavailable in the selected branch and section.', 404);
  }
  academicCbtAuthority(user, { permissions }, record);
  if (record.CloudPaperRemovedAt) throw failure('The uploaded papers have been removed from online storage.', 410);
  if (clean(input.Revision) && clean(record.PackageRevision) !== clean(input.Revision)) {
    throw failure('The test papers have changed. Refresh the register to preview the current files.', 409);
  }
  const file = academicCbtPaperFiles(record, input.Paper)[page - 1];
  if (!file?.Url) throw failure('This paper has no saved file for the requested page.', 404);
  const { key } = parseStoredDocumentReference(env, file.Url);
  const [, , , category, branch, section, owner] = key.split('/');
  if (category !== 'academic-cbt' || branch !== scope.branchId || section !== scope.section
      || ![id, clean(record.LateEntryParentId)].includes(owner)) {
    throw failure('The saved file does not belong to this test.', 409);
  }
  return loadAcademicCbtPaperFile(env, file, { binaryPreview: true });
}

async function loadAcademicCbtPapers(env, record, paperType = 'objective') {
  const label = paperType === 'theory' ? 'Paper 2 Theory paper' : (record.PaperMode === 'split' ? 'Paper 1 Objective paper' : 'question paper');
  const files = validateAcademicCbtPaperFiles(academicCbtPaperFiles(record, paperType), label);
  return Promise.all(files.map((file) => loadAcademicCbtPaperFile(env, file)));
}

export async function downloadAcademicCbtTestPackage(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canCreateCbt', {
    stateKeys: ['sessions', 'terms', 'cbtTests']
  });
  const record = findById(context.state.cbtTests, input.CbtTestId);
  if (!record || record.CancelledAfterIssue) throw failure('The selected CBT test was not found.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
  academicCbtAuthority(user, context, record);
  if (record.TheoryStartsAt && input.SeparatePaperSchedulesSupported !== true) {
    throw failure('Update the local CBT server to download separately scheduled papers.', 409, 'ACADEMIC_CBT_CLIENT_UPDATE_REQUIRED');
  }
  if (clean(record.CloudPaperRemovedAt)) {
    throw failure(
      'The cloud paper for this test was permanently removed after local synchronization. Restore the local CBT backup instead of downloading it again.',
      410,
      'ACADEMIC_CBT_CLOUD_PAPER_REMOVED'
    );
  }
  const papers = await loadAcademicCbtPapers(env, record);
  const theoryPapers = record.PaperMode === 'split' ? await loadAcademicCbtPapers(env, record, 'theory') : [];
  // Freeze the roster before releasing a package, not only after the desktop's
  // acknowledgement. This serializes downloads against reviewed roster edits.
  let releasedRecord = record;
  if (!clean(record.LocalPackageIssuedAt || record.LocalDownloadedAt)) {
    releasedRecord = { ...record, LocalPackageIssuedAt:nowIso(), LocalPackageIssuedBy:actorName(user) };
    try {
      const commit = await commitAcademicBatch(env, [
        { collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests, documentId:record.CbtTestId,
          data:withoutMetadata(releasedRecord), ...writePrecondition(record, record.__updateTime) },
        auditWrite(user,'ISSUE_LOCAL_PACKAGE','cbtTests',releasedRecord,'Student list locked before releasing the local CBT package.')
      ], 'The CBT test changed while preparing its download. Reload and download the current package.');
      releasedRecord.__updateTime = clean(commit?.writeResults?.[0]?.updateTime);
    } catch (error) {
      if (Number(error.status) !== 409) throw error;
      const fresh = await academicOperationalContext(env, user, input, 'canCreateCbt', {
        stateKeys: ['sessions', 'terms', 'cbtTests']
      });
      const current = findById(fresh.state.cbtTests, input.CbtTestId);
      if (!current) throw error;
      academicCbtAuthority(user, fresh, current);
      // Another centre can freeze the SAME package first. A changed paper,
      // schedule or roster must still be downloaded again, never silently reused.
      if (!clean(current.LocalPackageIssuedAt || current.LocalDownloadedAt)
          || clean(current.CloudPaperRemovedAt)
          || !clean(record.PackageDigest) || record.PackageDigest !== current.PackageDigest
          || Number(record.PackageRevision) !== Number(current.PackageRevision)
          || JSON.stringify(record.StudentRefs) !== JSON.stringify(current.StudentRefs)) throw error;
      releasedRecord = current;
    }
  }
  return {
    ok: true,
    message: 'The scheduled CBT package is ready for local import.',
    cbtPackage: {
      ...publicRecord(releasedRecord),
      StudentRefs: academicCbtAllStudentRefs(releasedRecord),
      Paper: papers[0], Papers: papers,
      TheoryPaper: theoryPapers[0] || null, TheoryPapers: theoryPapers
    }
  };
}

export async function acknowledgeAcademicCbtImport(env, user = {}, input = {}) {
  // Acknowledgements from other servers only change download metadata. Validate
  // the package revision and CAS the freshly read record, not a previous server's
  // revision token. Re-read once if two centres acknowledge simultaneously.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const context = await academicOperationalContext(env, user, input, 'canCreateCbt', {
      stateKeys: ['sessions', 'terms', 'cbtTests']
    });
    const record = findById(context.state.cbtTests, input.CbtTestId);
    if (!record || record.CancelledAfterIssue) throw failure('The selected CBT test was not found.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
    academicCbtAuthority(user, context, record);
    if (Number(input.PackageRevision) !== Number(record.PackageRevision)) {
      throw failure('The online CBT package changed before the local import completed. Download it again.', 409, 'ACADEMIC_CBT_PACKAGE_CHANGED');
    }
    const updated = {
      ...record,
      LocalDownloadedAt: clean(record.LocalDownloadedAt) || nowIso(),
      LocalDownloadedBy: clean(record.LocalDownloadedBy) || actorName(user),
      LocalPackageDigest: clean(input.LocalPackageDigest),
      LocalPackageRevision: Number(input.PackageRevision || record.PackageRevision || 0),
      LocalScheduleSyncedAt: nowIso(),
      UpdatedAt: nowIso(), UpdatedBy: actorName(user)
    };
    try {
      const commit = await commitAcademicBatch(env, [
        { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.cbtTests, documentId: record.CbtTestId, data: withoutMetadata(updated), ...writePrecondition(record, record.__updateTime) },
        auditWrite(user, 'DOWNLOAD', 'cbtTests', updated, 'Scheduled test imported into the desktop local CBT server.')
      ], 'The CBT test changed before its local import could be acknowledged.');
      return {
        ok: true,
        partialAcademicManagement: true,
        message: 'The local CBT import was acknowledged online.',
        cbtTest: publicRecord({ ...updated, __updateTime: clean(commit?.writeResults?.[0]?.updateTime) })
      };
    } catch (error) {
      if (Number(error.status) !== 409 || attempt === 1) throw error;
    }
  }
}

const classCodeCollection = 'academicPrivateClassCodeSettings';

async function classCodeSettingsId(scope, session, term) {
  return generationDigest([scope.branchId, scope.section, session, term]);
}

async function pupilClassCode(key, reference) {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey('raw', encoder.encode(key), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(lower(reference)));
  return String(new DataView(signature).getUint32(0) % 10000).padStart(4, '0');
}

async function classCodeDigest(code) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}

async function classroomTestCodes(env,user,input,save) {
  const context = await academicOperationalContext(env,user,input,'canEnterScores',{
    stateKeys:['sessions','terms','arms','teacherAllocations','studentMemberships']
  });
  const {state,scope} = context;
  const admin = lower(user.assignedRole || user.role || user.Role) === 'super admin';
  const arm = assertReference(findById(state.arms,input.ArmId),'Choose an active classroom.');
  const matches = row => statusActive(row) && row.SessionId === input.SessionId && row.TermId === input.TermId
    && row.ClassId === arm.ClassId && row.ArmId === arm.ArmId;
  if (save && !admin) throw failure('Only a Super Admin can change the class test code settings.', 403);
  const username = actorUsername(user);
  const classroomTeacher = username && state.teacherAllocations.some(row => matches(row)
    && ['form teacher', 'assistant teacher'].includes(lower(row.AllocationRole))
    && lower(row.TeacherUsername) === username);
  if (!admin && !context.permissions.fullAcademicAccess && !classroomTeacher) {
    throw failure('Class test codes are available to the assigned form teacher, assigned assistant teacher, ICT or Super Admin.', 403);
  }
  const id = await classCodeSettingsId(scope,input.SessionId,input.TermId);
  let config = await getDocument(env,classCodeCollection,id);
  if (save) {
    if (typeof input.Enabled !== 'boolean') throw failure('Choose whether to enable class codes.');
    const active = Boolean(config?.Key && Date.parse(config.ExpiresAt)>Date.now());
    if (active !== input.Enabled) {
      const next = input.Enabled ? {Key:crypto.randomUUID(),ExpiresAt:new Date(Date.now()+7*86400000).toISOString()} : {Key:'',ExpiresAt:''};
      await commitAcademicBatch(env,[{collectionPath:classCodeCollection,documentId:id,data:next,
        ...writePrecondition(config,config?.__updateTime)},auditWrite(user,'SET_CLASS_TEST_CODES','classroom',arm,
        input.Enabled ? 'Enabled class codes for this academic period.' : 'Disabled class codes for this academic period.')],
        'Class code settings changed. Refresh and try again.');
      config=next;
    }
  }
  const enabled=Boolean(config?.Key && Date.parse(config.ExpiresAt)>Date.now());
  const roster=state.studentMemberships.filter(matches);
  const missing=enabled ? roster.filter(row=>!clean(row.StudentName || row.DisplayName)) : [];
  const profiles=missing.length ? displayStudents(await academicResultBatchRecipients(env,scope,missing)) : [];
  const names=new Map(profiles.map(row=>[lower(row.StudentRef),row.StudentName]));
  return {ok:true,enabled,expiresAt:config?.ExpiresAt || '',canManage:admin,
    codes:enabled ? await Promise.all(roster.map(async row => ({StudentRef:row.StudentRef,
      DisplayName:clean(row.StudentName || row.DisplayName || names.get(lower(row.StudentRef))),Code:await pupilClassCode(config.Key,row.StudentRef)}))) : []};
}

export async function prepareLocalCbtIdentityPackage(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  const readiness = lower(input.ExamKind) === 'readiness';
  const practicePins = lower(input.ExamKind) === 'practice' && input.PracticeClassPinsOnly === true
    && !clean(input.CbtTestId) && input.ClassPinPortalSupported === true && input.ClassTestCodesSupported === true;
  let context;
  let packagedTest = null;
  if (readiness) {
    const operational = await academicOperationalContext(env, user, input, 'canCreateCbt');
    const { permissions, scope, state, session, term } = operational;
    const schoolClass = assertReference(findById(state.classes, input.ClassId), 'Choose an active class.');
    const arm = assertReference(findById(state.arms, input.ArmId), 'Choose an active classroom arm.');
    const subject = assertReference(findById(state.subjects, input.SubjectId), 'Choose an active subject.');
    if (subject.AssessmentCategory === 'TimetableOnly') {
      throw failure('This subject is timetable-only and does not accept CBT marks.', 409, 'ACADEMIC_SUBJECT_NOT_ASSESSED');
    }
    if (arm.ClassId !== schoolClass.ClassId) throw failure('The selected arm does not belong to this class.');
    if (schoolClass.SchoolSection !== scope.section || subject.SchoolSection !== scope.section) {
      throw failure('The selected CBT roster belongs to another school section.', 403, 'ACADEMIC_SECTION_FORBIDDEN');
    }
    const candidate = {
      SessionId: session.SessionId, TermId: term.TermId, ClassId: schoolClass.ClassId,
      ArmId: arm.ArmId, SubjectId: subject.SubjectId, TeacherUsername: lower(input.TeacherUsername)
    };
    const allocation = assertAcademicScoreSheetAuthority(user, permissions, state, candidate);
    const roster = academicScoreRoster(state, candidate);
    if (!roster.length) throw failure('No students in this classroom are allocated to the selected subject.', 409, 'ACADEMIC_SCORE_ROSTER_EMPTY');
    context = { ...operational, schoolClass, arm, subject, allocation, roster, scheme: { Components: [] } };
  } else if (clean(input.CbtTestId)) {
    const operational = await academicOperationalContext(env, user, input, 'canCreateCbt', {
      stateKeys: ['sessions', 'terms', 'cbtTests']
    });
    packagedTest = findById(operational.state.cbtTests, input.CbtTestId);
    if (!packagedTest || packagedTest.Status !== 'Scheduled'
        || packagedTest.SessionId !== operational.session.SessionId || packagedTest.TermId !== operational.term.TermId) {
      throw failure('The scheduled test was not found in this academic period.', 404, 'ACADEMIC_CBT_TEST_NOT_FOUND');
    }
    academicCbtAuthority(user, operational, packagedTest);
    for (const field of ['ClassId', 'SubjectId', 'AssessmentComponentId']) {
      if (clean(input[field]) && clean(input[field]) !== clean(packagedTest[field])) {
        throw failure('The requested logins belong to a different CBT test.', 403, 'ACADEMIC_CBT_ROSTER_FORBIDDEN');
      }
    }
    // Every centre uses the same saved roster plus reviewed additions. A later
    // class transfer must not break login refresh for the rest of this sitting.
    context = { ...operational, roster: academicCbtAllStudentRefs(packagedTest).map(StudentRef => ({ StudentRef })),
      allocation: { TeacherUsername: packagedTest.TeacherUsername } };
  } else {
    context = await academicCbtClassContext(env, user, input, null, !practicePins);
  }
  const { scope } = context;
  const componentId = clean(input.AssessmentComponentId);
  const component = readiness ? null : packagedTest
    ? { Id: packagedTest.AssessmentComponentId, Name: packagedTest.AssessmentComponentName, SourceMode: 'built-in-cbt' }
    : (context.scheme.Components || []).find((row) => row.Id === componentId);
  if (!readiness && !practicePins && (!component || !['any', 'built-in-cbt'].includes(lower(component.SourceMode)))) {
    throw failure('Choose an active test type that accepts built-in CBT scores.', 409, 'ACADEMIC_CBT_COMPONENT_REQUIRED');
  }
  const requested = Array.isArray(input.StudentRefs) ? input.StudentRefs.map(clean).filter(Boolean) : [];
  const studentRefs = [...new Set(requested.map(lower))];
  if (!studentRefs.length) throw failure('Add at least one student to the local CBT roster.');
  if (studentRefs.length > 1000) throw failure('A local CBT identity package cannot exceed 1,000 students.', 413);
  const permittedStudents = new Set((context.roster || []).map((row) => lower(row.StudentRef)));
  const forbidden = studentRefs.filter((reference) => !permittedStudents.has(reference));
  if (forbidden.length) {
    throw failure('One or more requested students are not allocated to this teacher, classroom and subject.', 403, 'ACADEMIC_CBT_ROSTER_FORBIDDEN');
  }
  async function attachClassCodes(rows) {
    const setting = await getDocument(env, classCodeCollection, await classCodeSettingsId(scope, input.SessionId, input.TermId));
    const enabled = input.ClassPinPortalSupported === true && setting?.Key && Date.parse(setting.ExpiresAt) > Date.now();
    await Promise.all(rows.map(async row => {
      row.ClassTestCode = enabled ? {
        Hash: await classCodeDigest(await pupilClassCode(setting.Key, row.StudentRef)), ExpiresAt: setting.ExpiresAt
      } : null;
    }));
  }

  function seal(identities, extra = {}) {
    const workspace = clean(env.DYNAMAX_WORKSPACE_ID || env.FIREBASE_PROJECT_ID);
    const aad = ['dynamax-local-cbt-identity-v1', workspace, scope.branchId, scope.section].join('|');
    return encryptLocalCbtIdentityPackage(input.PublicKeyPem, {
      Version: 1, WorkspaceId: workspace, BranchId: scope.branchId, SchoolSection: scope.section,
      GeneratedAt: nowIso(), FaceModelId: STUDENT_FACE_MODEL_ID, Identities: identities, ...extra
    }, aad);
  }

  if (practicePins) {
    const rows = studentRefs.map(StudentRef => ({StudentRef}));
    await attachClassCodes(rows);
    return {ok: true, envelope: await seal(rows, {
      Purpose: 'practice-class-pins', SessionId: input.SessionId, TermId: input.TermId,
      ClassId: input.ClassId, SubjectId: input.SubjectId
    })};
  }

  const wanted = new Set(studentRefs);
  const credentialPath = studentLoginCredentialCollection({ BranchId: scope.branchId, SchoolSection: scope.section });
  const templatePath = scopedCollectionPath('studentFaceTemplates', scope.branchId, scope.section);
  // Fetch the selected candidates, not the whole growing credential collection.
  // Read failures must be reported, never disguised as students with no login.
  const [credentialIds, templateIds] = await Promise.all([
    Promise.all(studentRefs.map(studentLoginCredentialId)),
    Promise.all(studentRefs.map(studentFaceTemplateDocumentId))
  ]);
  const [allStudents, allCredentials, allTemplates] = await Promise.all([
    listSchoolCollection(env, 'students', {
      branchId: scope.branchId,
      schoolSectionAccess: scope.section
    }),
    getDocuments(env, credentialPath, credentialIds),
    getDocuments(env, templatePath, templateIds)
  ]);
  const studentsByRef = new Map();
  allStudents.forEach((student) => {
    if (safeScopeId(student.BranchId || 'main') !== scope.branchId) return;
    if (schoolSectionFor(student) !== scope.section) return;
    const reference = studentReference(student);
    if (!wanted.has(lower(reference)) || studentsByRef.has(lower(reference))) return;
    studentsByRef.set(lower(reference), student);
  });
  const credentialsByRef = new Map(allCredentials.filter(Boolean).map((row) => [lower(row.StudentRef), row]));
  const templatesByRef = new Map(allTemplates.filter(Boolean).map((row) => [lower(row.StudentRef), row]));

  const identities = [];
  const missing = [];
  for (const normalizedReference of studentRefs) {
    const student = studentsByRef.get(normalizedReference);
    if (!student) {
      missing.push({ StudentRef: requested.find((value) => lower(value) === normalizedReference) || normalizedReference, Reason: 'Student not found in this branch and school section.' });
      continue;
    }
    const reference = studentReference(student);
    const identity = {
      StudentRef: reference,
      DisplayName: academicPupilName(student,reference),
      Password: null,
      Face: null
    };
    const credential = credentialsByRef.get(lower(reference));
    if (credential && credential.Active !== false && clean(credential.PasswordHash)) {
      identity.PasswordChangedAt = clean(credential.PasswordChangedAt || credential.UpdatedAt);
      identity.Password = {
        Salt: clean(credential.Salt),
        PasswordHash: clean(credential.PasswordHash),
        PasswordIterations: Number(credential.PasswordIterations || 10000),
        PasswordHashVersion: clean(credential.PasswordHashVersion)
      };
    }
    const template = templatesByRef.get(lower(reference));
    if (template && faceTemplateIsUsable(template) && clean(template.DescriptorCiphertext)) {
      try {
        identity.Face = {
          Descriptor: await decryptFaceDescriptor(
            template,
            studentFaceTemplateEncryptionSecret(env, template),
            studentFaceTemplateMeta(env, template)
          ),
          ModelId: clean(template.ModelId || STUDENT_FACE_MODEL_ID),
          TemplateVersion: Number(template.TemplateVersion || 1),
          TemplateExpiresAt: clean(template.TemplateExpiresAt)
        };
      } catch (_error) {
        identity.Face = null;
      }
    }
    if (!identity.Password && !identity.Face) {
      missing.push({
        StudentRef: reference,
        DisplayName: identity.DisplayName,
        Reason: 'Set a student password or enroll an active face template before using local CBT.'
      });
    }
    identities.push(identity);
  }

  if (input.ClassTestCodesSupported === true) await attachClassCodes(identities);
  const envelope = await seal(identities);
  const codeReady = new Set(identities.filter(identity=>identity.ClassTestCode).map(identity=>lower(identity.StudentRef)));
  const unresolved = missing.filter(row=>!codeReady.has(lower(row.StudentRef)));
  const readyCount = identities.filter(identity => identity.Password || identity.Face || identity.ClassTestCode).length;
  return {
    ok: true,
    message: unresolved.length
      ? `${readyCount} student login${readyCount === 1 ? '' : 's'} ready; ${unresolved.length} still require a login.`
      : `${identities.length} student login${identities.length === 1 ? '' : 's'} secured for offline CBT.`,
    envelope,
    summary: {
      Requested: studentRefs.length,
      Packaged: identities.length,
      AssessmentComponentId: component?.Id || '',
      AssessmentComponentName: component?.Name || '',
      TeacherUsername: context.allocation.TeacherUsername,
      PasswordReady: identities.filter((identity) => identity.Password).length,
      FaceReady: identities.filter((identity) => identity.Face).length,
      Missing: unresolved
    }
  };
}

export async function syncLocalCbtStudentPasswords(env, user = {}, input = {}) {
  const context = await academicOperationalContext(env, user, input, 'canImportScores', {
    stateKeys: ['sessions', 'terms', 'studentMemberships']
  });
  if (!context.permissions.canReviewScores) {
    throw failure('Only an academic or examination reviewer may synchronize student password changes.', 403, 'ACADEMIC_CBT_PASSWORD_SYNC_REVIEWER_REQUIRED');
  }
  const updates = Array.isArray(input.PasswordUpdates) ? input.PasswordUpdates : [];
  if (!updates.length) return { ok: true, message: 'No student password changes were waiting to synchronize.', synchronizedStudentRefs: [] };
  if (updates.length > 400) throw failure('Synchronize at most 400 student password changes in one batch.', 413);
  const allowed = new Set((context.state.studentMemberships || []).filter((row) => statusActive(row)
    && row.SessionId === context.session.SessionId && row.TermId === context.term.TermId)
    .map((row) => lower(row.StudentRef)));
  const timestamp = nowIso();
  const seen = new Set();
  const normalized = updates.map((row) => {
    const studentRef = clean(row.StudentRef);
    const key = lower(studentRef);
    const password = row.Password || {};
    if (!studentRef || seen.has(key) || !allowed.has(key)) {
      throw failure('A queued password change does not belong to a current student in this academic period.', 403, 'ACADEMIC_CBT_PASSWORD_STUDENT_FORBIDDEN');
    }
    seen.add(key);
    if (lower(password.PasswordHashVersion) !== 'pbkdf2-sha256-v1'
      || !/^[a-f0-9]{32}$/i.test(clean(password.Salt))
      || !/^[a-f0-9]{64}$/i.test(clean(password.PasswordHash))
      || Number(password.PasswordIterations) !== 10000) {
      throw failure(`The queued password change for ${studentRef} has an invalid secure verifier.`, 400, 'ACADEMIC_CBT_PASSWORD_VERIFIER_INVALID');
    }
    return {
      studentRef,
      changedAt: Number.isFinite(Date.parse(row.PasswordChangedAt)) ? new Date(row.PasswordChangedAt).toISOString() : timestamp,
      password: {
        Salt: lower(password.Salt), PasswordHash: lower(password.PasswordHash),
        PasswordIterations: 10000, PasswordHashVersion: 'pbkdf2-sha256-v1'
      }
    };
  });
  const collectionPath = studentLoginCredentialCollection({
    BranchId: context.scope.branchId, SchoolSection: context.scope.section
  });
  const documentIds = await Promise.all(normalized.map((row) => studentLoginCredentialId(row.studentRef)));
  const previousCredentials = await getDocuments(env, collectionPath, documentIds);
  const synchronizedStudentRefs = [], supersededStudentRefs = [];
  const writes = normalized.flatMap((row, index) => {
    const previous = previousCredentials[index];
    if (previous && (lower(previous.StudentRef) !== lower(row.studentRef) || !previous.__updateTime)) {
      throw failure('The saved student credential changed. Refresh before retrying.', 409, 'ACADEMIC_WRITE_CONFLICT');
    }
    if (previous && Date.parse(previous.PasswordChangedAt || previous.UpdatedAt) >= Date.parse(row.changedAt)) {
      if (previous.PasswordHash === row.password.PasswordHash && previous.Salt === row.password.Salt) synchronizedStudentRefs.push(row.studentRef);
      else supersededStudentRefs.push(row.studentRef);
      return [];
    }
    synchronizedStudentRefs.push(row.studentRef);
    return {
    collectionPath,
    documentId: documentIds[index],
    ...(previous ? { updateTime: previous.__updateTime } : { exists: false }),
    data: {
      StudentRef: row.studentRef,
      BranchId: context.scope.branchId,
      SchoolSection: context.scope.section,
      ...row.password,
      Active: true,
      PasswordChangedAt: row.changedAt,
      UpdatedAt: timestamp,
      UpdatedBy: actorName(user),
      CreatedAt: previous?.CreatedAt || row.changedAt,
      CreatedBy: previous?.CreatedBy || actorName(user)
    }
  }; });
  writes.push(auditWrite(user, 'SYNC_LOCAL_CBT_PASSWORDS', 'studentCredentials', {
    BranchId: context.scope.branchId, SchoolSection: context.scope.section,
    SessionId: context.session.SessionId, TermId: context.term.TermId
  }, `${synchronizedStudentRefs.length} student password verifiers acknowledged; ${supersededStudentRefs.length} newer online passwords preserved`));
  await commitAcademicBatch(env, writes, 'Student password changes could not be synchronized. Retry the same results push.');
  return {
    ok: true,
    message: `${synchronizedStudentRefs.length} student password changes synchronized securely; ${supersededStudentRefs.length} newer online passwords preserved.`,
    synchronizedStudentRefs, supersededStudentRefs
  };
}

export async function grantAcademicResultClearance(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageFinancialClearance');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const state = await loadScopedAcademicState(env, scope, [
    'sessions', 'terms', 'classes', 'studentMemberships', 'resultClearances'
  ]);
  const scopedState = scopedAcademicState(state, scope);
  const session = assertReference(findById(scopedState.sessions, input.SessionId), 'Choose a valid academic session.');
  const term = assertReference(findById(scopedState.terms, input.TermId), 'Choose a valid academic term.');
  if (term.SessionId !== session.SessionId) throw failure('The selected term does not belong to this academic session.');
  const studentRef = clean(input.StudentRef);
  const membership = scopedState.studentMemberships.find((row) => lower(row.StudentRef) === lower(studentRef)
    && row.SessionId === session.SessionId && row.TermId === term.TermId);
  if (!membership) throw failure('The selected student has no membership in this academic period.', 404, 'ACADEMIC_CLEARANCE_STUDENT_NOT_FOUND');
  const scopeChain = academicPolicyScopeChain({
    BranchId: scope.branchId, SectionId: scope.section, ClassId: membership.ClassId,
    SchoolClass: findById(scopedState.classes, membership.ClassId)
  });
  const policyView = await loadAcademicPolicyView(env, {
    scope: scopeChain.at(-1), scopeChain,
    period: { SessionId: session.SessionId, TermId: term.TermId, Session: session.Name, Term: term.Name }
  });
  const financial = normalizeAcademicPolicy(policyView.ActivePolicy || {}).ResultAccess.FinancialClearance;
  if (financial.Mode !== 'manual-clearance' && financial.AllowManualExemptions !== true) {
    throw failure('The active financial policy does not permit manual result clearance for this class and period.', 409, 'ACADEMIC_CLEARANCE_POLICY_FORBIDDEN');
  }
  const reason = clean(input.Reason);
  if (reason.length < 5) throw failure('Enter a clear finance reason of at least 5 characters.');
  const requestedId = clean(input.ClearanceId || input.RecordId)
    || academicId('clearance', scope.branchId, scope.section, session.SessionId, term.TermId, studentRef);
  const existing = findById(scopedState.resultClearances, requestedId);
  const record = normalizeAcademicResultClearance({
    ...input, ClearanceId: requestedId, StudentRef: membership.StudentRef,
    SessionId: session.SessionId, TermId: term.TermId,
    AcademicSession: session.Name, Term: term.Name, Reason: reason, Status: 'Approved'
  }, scope, existing);
  if (record.ExpiryDate && record.ExpiryDate < nowIso().slice(0, 10)) {
    throw failure('The clearance expiry date cannot be in the past.');
  }
  const timestamp = nowIso();
  Object.assign(record, {
    CreatedAt: clean(existing?.CreatedAt) || timestamp,
    CreatedBy: clean(existing?.CreatedBy) || actorName(user),
    ApprovedAt: timestamp,
    ApprovedBy: actorName(user),
    ApprovedByUsername: actorUsername(user),
    UpdatedAt: timestamp,
    UpdatedBy: actorName(user),
    RevokedAt: '', RevokedBy: '', RevokedByUsername: '', RevocationReason: ''
  });
  await batchCommitDocuments(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.resultClearances, documentId: record.ClearanceId,
      data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, existing ? 'REAPPROVE' : 'GRANT', 'result clearance', record,
      `${record.StudentRef}; expires ${record.ExpiryDate || 'when revoked'}`)
  ]);
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section,
    SessionId: session.SessionId, TermId: term.TermId
  });
  return { ...response, message: `Result clearance approved for ${record.StudentRef}.` };
}

export async function revokeAcademicResultClearance(env, user = {}, input = {}) {
  requireWritableSubscription(user);
  requireCapability(user, 'canManageFinancialClearance');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const state = await loadScopedAcademicState(env, scope, ['resultClearances']);
  const existing = scopedAcademicRows(state.resultClearances, scope).find((row) => recordId(row) === clean(input.ClearanceId));
  if (!existing) throw failure('The selected result clearance was not found.', 404, 'ACADEMIC_CLEARANCE_NOT_FOUND');
  if (lower(existing.Status) !== 'approved') throw failure('This result clearance is not currently active.', 409, 'ACADEMIC_CLEARANCE_NOT_ACTIVE');
  const reason = clean(input.Reason);
  if (reason.length < 5) throw failure('Enter a revocation reason of at least 5 characters.');
  const timestamp = nowIso();
  const record = {
    ...existing, Status: 'Revoked', RevokedAt: timestamp,
    RevokedBy: actorName(user), RevokedByUsername: actorUsername(user),
    RevocationReason: reason.slice(0, 1000), UpdatedAt: timestamp, UpdatedBy: actorName(user)
  };
  await batchCommitDocuments(env, [
    { collectionPath: ACADEMIC_MANAGEMENT_COLLECTIONS.resultClearances, documentId: record.ClearanceId,
      data: withoutMetadata(record), ...writePrecondition(existing, input.RevisionToken) },
    auditWrite(user, 'REVOKE', 'result clearance', record, `${record.StudentRef}; ${reason}`)
  ]);
  const response = await bootstrapAcademicManagement(env, user, {
    ...input, BranchId: scope.branchId, SchoolSection: scope.section,
    SessionId: existing.SessionId, TermId: existing.TermId
  });
  return { ...response, message: `Result clearance revoked for ${record.StudentRef}.` };
}

async function manageAttendanceRegisterClosure(env, user, input, save) {
  const {scope,state,term,session} = await academicOperationalContext(env, user, input, 'canManageTimetables', {
    view:'attendance', stateKeys:['sessions','terms','classes','arms','schoolCalendars']
  });
  const all = input.AllClassrooms === true;
  const requested = new Set(Array.isArray(input.ArmIds) ? input.ArmIds : []);
  if (!['close','reopen','review'].includes(input.Operation)) throw failure('Choose close, reopen or review.');
  const available = state.arms.filter(statusActive);
  const rooms = available.filter(room => all || requested.has(room.ArmId)).sort((a,b) => a.ArmId.localeCompare(b.ArmId));
  if (!rooms.length || (!all && rooms.length !== requested.size)) throw failure('Choose classrooms in this branch and school section.');
  const today = new Date(Date.now() + 3600000).toISOString().slice(0,10);
  const close = input.Operation === 'close', review = input.Operation === 'review';
  const proposed = close ? schoolCalendarDate(input.LastDay, 'last attendance day') : '';
  if (close && (proposed < term.StartDate || proposed > term.EndDate || proposed > today)) throw failure('Choose a last attendance day within the term and on or before today.');
  const previous = term.AttendanceRegisterClosure || {};
  const next = all ? {LastDay:proposed, Rooms:{}} : {LastDay:previous.LastDay || '', Rooms:{...previous.Rooms}};
  if (!all) for (const room of rooms) {
    if (next.LastDay === proposed) delete next.Rooms[room.ArmId];
    else next.Rooms[room.ArmId] = proposed;
  }
  const nextTerm = review ? term : {...term, AttendanceRegisterClosure:next};
  const changed = !review && (all ? (previous.LastDay || '') !== proposed || Object.keys(previous.Rooms || {}).length > 0
    : rooms.some(room => registerLastDay(term,room.ArmId) !== proposed));
  const calendar = state.schoolCalendars.find(row => row.TermId === term.TermId && row.SessionId === session.SessionId);
  const filters = Object.entries({BranchId:scope.branchId,SessionId:session.SessionId,TermId:term.TermId,
    ...(!all && rooms.length === 1 ? {ArmId:rooms[0].ArmId} : {})}).map(([field,value]) => ({field,op:'==',value}));
  const readTime = nowIso();
  const roomClasses = new Map(rooms.map(room => [room.ArmId,room.ClassId]));
  const read = async (key, fields, extra = []) => scopedAcademicRows(await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS[key], {
    filters:[...filters,...extra], readTime, pageSize:1000, maxRows:500000,
    select:['BranchId','SchoolSection','SessionId','TermId','ClassId','ArmId','StudentRef',...fields]
  }),scope).filter(row => roomClasses.has(row.ArmId) && roomClasses.get(row.ArmId) === row.ClassId);
  const [members, marks, results] = await Promise.all([
    read('studentMemberships',['Status','StudentName']),
    read('studentAttendance',['Status','AttendanceDate'],[{field:'Mode',op:'==',value:'Daily'}]),
    read('termResults',['ResultType','Status','StudentName','Attendance.AttendancePercentage'])
  ]);
  const activeMembers = members.filter(statusActive);
  let roster;
  if (rooms.length === 1) {
    roster = await academicOperationalStudentRoster(env,scope,state,activeMembers);
  } else {
    // A section-wide preview reads the profile directory once instead of querying each ten pupils.
    const fields = ['AdmissionNo','StudentRef','AccountRef','Status','status','BranchId','SchoolSection'];
    const directory = await queryCollectionPages(env,scopedCollectionPath('students',scope.branchId,scope.section),{
      select:fields,readTime,pageSize:1000,maxRows:50000
    });
    const profiles = directory.filter(row=>lower(row.BranchId || scope.branchId)===lower(scope.branchId)
      && lower(row.SchoolSection || scope.section)===lower(scope.section));
    const cache = new Map(profiles.map(row=>[`${scope.branchId}|${scope.section}|${lower(studentReference(row))}`,row]));
    roster = await academicOperationalStudentRoster(env,scope,state,activeMembers,cache);
  }
  const group = (rows, key) => {
    const map = new Map();
    for (const row of rows) {const id = key(row); if (!map.has(id)) map.set(id,[]); map.get(id).push(row);}
    return map;
  };
  const byRoom = rows => group(rows,row=>row.ArmId);
  const roomMarks = byRoom(marks), roomRosters = byRoom(roster), roomResults = byRoom(results);
  const summary = rooms.map(room => {
    const id = room.ArmId, lastDay = registerLastDay(nextTerm,id);
    const rosterRows = roomRosters.get(id) || [], attendance = roomMarks.get(id) || [];
    const days = classroomAttendanceDays(nextTerm,calendar,rosterRows,attendance,today,id);
    const basis = dailyAttendanceBasis(term,calendar,lastDay,today);
    const byStudent = group(attendance.filter(row=>basis.includes(row.AttendanceDate)),row=>lower(row.StudentRef));
    const reports = group(roomResults.get(id) || [],row=>lower(row.StudentRef));
    const pupils = new Map([...rosterRows,...(roomResults.get(id)||[])].map(row=>[lower(row.StudentRef),row]));
    const comparisons = [];
    for (const [ref,pupil] of pupils) {
      const revised = attendanceForStudent(byStudent.get(ref)||[],ref,{Mode:'Daily',SchoolDaysOpen:basis.openDays});
      for (const report of reports.get(ref) || [null]) comparisons.push({
        student:pupil.StudentName || pupil.StudentRef, reference:pupil.StudentRef, type:report ? report.ResultType || 'End of Term' : '',
        status:report?.Status || '', before:report?.Attendance?.AttendancePercentage ?? null,
        after:revised.AttendancePercentage, attended:revised.Attended, expected:basis.openDays ?? revised.Total
      });
    }
    return {classroom:[findById(state.classes,room.ClassId)?.Name,room.Name].filter(Boolean).join(' / '),
      armId:id, lastDay, missing:days.days.filter(day=>day.marked < days.pupilCount).map(day=>day.date),
      comparisons};
  });
  const token = await generationDigest([scope.branchId,scope.section,term.TermId,term.__updateTime,input.Operation,proposed,all,summary]);
  if (!save) return {ok:true, summary, token, changed};
  if (!changed || token !== input.PreviewToken) throw failure('The preview has changed. Preview the attendance changes again before saving.',409);
  const reason = clean(input.Reason);
  if (!reason || reason.length > 500) throw failure('Enter a reason of up to 500 characters.');
  const details = {RecordId:term.TermId,BranchId:scope.branchId,SchoolSection:scope.section,SessionId:session.SessionId,TermId:term.TermId};
  await commitAcademicBatch(env,[
    {collectionPath:ACADEMIC_MANAGEMENT_COLLECTIONS.terms, documentId:recordId(term), updateTime:term.__updateTime,
      updateMask:['AttendanceRegisterClosure'],data:{AttendanceRegisterClosure:next},restoreJsonTypes:true},
    auditWrite(user,close ? 'CLOSE ATTENDANCE REGISTER' : 'REOPEN ATTENDANCE REGISTER','term',details,
      [all ? 'All classrooms' : rooms.map(room=>room.Name).join(', '),proposed,reason].filter(Boolean).join(' · '),'',
      {fields:['AttendanceRegisterClosure'],before:{AttendanceRegisterClosure:previous},after:{AttendanceRegisterClosure:next}})
  ],'The register changed. Preview it again before saving.');
  return {ok:true, closure:next};
}


async function getDailyRegisterPage(env, user, input) {
  const permissions = requireCapability(user, 'canManageTimetables');
  if (permissions.teacherView) throw failure('This register requires branch attendance access.',403);
  const scope = await academicScope(env,user,input,{requireSection:true});
  const {SessionId,TermId,ClassId} = input;
  if (!clean(SessionId) || !clean(TermId)) throw failure('Select a session and term.');
  const collection = ACADEMIC_MANAGEMENT_COLLECTIONS.studentAttendance;
  const after = clean(input.After);
  if (after.includes('/') || after.length > 1500) throw failure('Invalid register page.');
  const readTime = input.ReadTime || nowIso();
  if (!Number.isFinite(Date.parse(readTime)) || Math.abs(Date.now()-Date.parse(readTime)) > 900000)
    throw failure('The register read expired. Load the records again.',409);
  const limit = 700;
  const rows = await queryCollection(env, collection, {
    filters:Object.entries({BranchId:scope.branchId,SessionId,TermId,Mode:'Daily',...(ClassId ? {ClassId} : {})})
      .map(([field,value])=>({field,op:'==',value})),
    limit, readTime, orderBy:[{field:'__name__'}],
    ...(after ? {startAfterName:`projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${collection}/${after}`} : {})
  });
  return {ok:true,records:scopedAcademicRows(rows,scope).map(publicRecord),readTime,
    next:rows.length===limit ? rows.at(-1).__id : ''};
}

async function getClassAttendanceDays(env, user, input) {
  const permissions = requireCapability(user, 'canMarkAttendance');
  const scope = await academicScope(env, user, input, { requireSection: true });
  const { SessionId, TermId, ClassId, ArmId } = input;
  if (![SessionId, TermId, ClassId, ArmId].every(id => typeof id === 'string' && clean(id))) {
    throw failure('Select a term and classroom before checking attendance days.');
  }
  if (!permissions.canManageTimetables) {
    const state = await loadScopedAcademicState(env, scope, ['teacherAllocations'], {
      ClassroomRegisterTeacher: actorUsername(user), SessionId, TermId
    });
    if (!academicAttendanceAuthority(user, state, {SessionId, TermId, ClassId, ArmId, Mode:'Daily'}, permissions)) {
      throw failure('Only the assigned form or assistant teacher can open this class register.', 403);
    }
  }
  const readTime = nowIso();
  const filters = Object.entries({ BranchId:scope.branchId, SessionId, TermId, ClassId, ArmId })
    .map(([field, value]) => ({ field, op:'==', value }));
  const daily = [...filters, {field:'Mode', op:'==', value:'Daily'}];
  const collection = ACADEMIC_MANAGEMENT_COLLECTIONS;
  if (input.AttendanceDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.AttendanceDate)) throw failure('Select a valid register date.');
    const records = scopedAcademicRows(await queryCollectionPages(env, collection.studentAttendance, {
      filters:[...daily, {field:'AttendanceDate', op:'==', value:input.AttendanceDate}], readTime
    }), scope);
    return { ok:true, records:records.map(withoutMetadata) };
  }
  const [state, memberships, saved] = await Promise.all([
    loadScopedAcademicState(env, scope, ['terms', 'schoolCalendars'], {WorkspaceRead:true, SessionId, TermId}),
    queryCollectionPages(env, collection.studentMemberships, {filters, readTime}),
    queryCollectionPages(env, collection.studentAttendance, {filters:daily, readTime, maxRows:50000,
      select:['SchoolSection','AttendanceDate','StudentRef','Status']})
  ]);
  const term = state.terms.find(row => row.SessionId === SessionId && row.TermId === TermId);
  if (!term) throw failure('The selected term is unavailable.');
  const calendar = state.schoolCalendars.find(row => row.SessionId === SessionId && row.TermId === TermId);
  const roster = await academicOperationalStudentRoster(env, scope, state, scopedAcademicRows(memberships, scope).filter(statusActive));
  const todayWAT = new Date(Date.parse(readTime) + 3600000).toISOString().slice(0, 10);
  return { ok:true, canManageClosure:permissions.canManageTimetables === true, ...classroomAttendanceDays(term, calendar, roster, scopedAcademicRows(saved, scope), todayWAT, ArmId) };
}

async function getIndividualPresence(env, user, input, directory) {
  const permissions = requireCapability(user, 'enabled');
  if (permissions.financeView) throw failure('Your role cannot view the class register.', 403);
  const scope = await academicScope(env, user, input, { requireSection: true });
  const SessionId = clean(input.SessionId), TermId = clean(input.TermId);
  if (!SessionId || !TermId) throw failure('Select an academic session and term.');
  const ref = clean(input.StudentRef);
  if (!directory && (!ref || ref.length > 200)) throw failure('Choose a pupil.');
  const filters = Object.entries({ BranchId: scope.branchId, SessionId, TermId })
    .map(([field, value]) => ({ field, op: '==', value }));
  const refFilter = { field: 'StudentRef', op: 'in', value: [...new Set([ref, lower(ref), ref.toUpperCase()])] };
  let memberships;
  const room = row => JSON.stringify([row.ClassId, row.ArmId]);
  if (permissions.teacherView) {
    const allocations = await loadScopedAcademicState(env, scope, ['teacherAllocations'], {
      ClassroomRegisterTeacher: actorUsername(user), SessionId, TermId
    });
    const rooms = new Set(allocations.teacherAllocations.filter(row => statusActive(row)
      && lower(row.TeacherUsername) === actorUsername(user) && ['form teacher','assistant teacher'].includes(lower(row.AllocationRole))).map(room));
    memberships = rooms.size ? scopedAcademicRows(await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.studentMemberships, {
      filters: directory ? filters : [...filters, refFilter], maxRows: 50000
    }), scope).filter(row => rooms.has(room(row))) : [];
  }
  if (directory) {
    const profiles = memberships ? await academicResultBatchRecipients(env, scope, memberships)
      : (await loadPeople(env, user, scope, { staff: false })).students;
    const pupils = new Map((memberships || []).map(row => [lower(row.StudentRef), { StudentRef: row.StudentRef, StudentName: row.StudentName || row.StudentRef }]));
    for (const { StudentName, StudentRef } of displayStudents(profiles)) {
      if (!memberships || pupils.has(lower(StudentRef))) pupils.set(lower(StudentRef), { StudentName, StudentRef });
    }
    return { ok: true, pupils: [...pupils.values()] };
  }
  const allowedRooms = memberships && new Set(memberships.filter(row => lower(row.StudentRef) === lower(ref)).map(room));
  const records = allowedRooms?.size === 0 ? [] : scopedAcademicRows(await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.studentAttendance, {
    filters: [...filters, refFilter, { field: 'Mode', op: '==', value: 'Daily' }]
  }), scope).filter(row => lower(row.StudentRef) === lower(ref) && (!allowedRooms || allowedRooms.has(room(row))));
  const labels = async (key, field) => {
    const ids = [...new Set(records.map(row => row[field]).filter(Boolean))];
    const pairs = await Promise.all(ids.map(async id => {
      const row = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS[key], id);
      return [id, row && row.BranchId === scope.branchId && effectiveAcademicSection(row, scope) === scope.section ? row.Name : ''];
    }));
    return new Map(pairs);
  };
  const [classes, arms] = await Promise.all([labels('classes','ClassId'), labels('arms','ArmId')]);
  return { ok: true, records: records.map(({StudentRef, AttendanceDate, Status, MinutesLate, Note, MarkedBy, ClassId, ArmId}) =>
    ({StudentRef, AttendanceDate, Status, MinutesLate, Note, MarkedBy, Classroom: [classes.get(ClassId) || ClassId, arms.get(ArmId) || ArmId].filter(Boolean).join(' / ')})) };
}

async function manageAcademicPeriod(env,user,input,save){
  if(save) requireWritableSubscription(user);
  requireCapability(user,'canManageStructure');
  const scope=await academicScope(env,user,input,{requireSection:true});
  const type=normalizedRecordType(input.RecordType);
  if(!['session','term'].includes(type)) throw failure('Choose a term or session.');
  const state=await loadScopedAcademicState(env,scope,['sessions','terms','classes','arms','subjects']);
  const record=findById(type==='term'?state.terms:state.sessions,input.RecordId);
  if(!record || record.BranchId!==scope.branchId || effectiveAcademicSection(record,scope)!==scope.section)
    throw failure('Calendar record not found in this section.',404);
  if(!input.RevisionToken || record.__updateTime!==input.RevisionToken) throw failure('Calendar changed. Refresh before continuing.',409);
  const now=nowIso(),closed=record.Status==='Closed';
  if(save && input.Operation==='exemptions'){
    const ids=input.ClassIds;
    if(type!=='term'||!['Active','Planned'].includes(record.Status)||input.Confirmed!==true||
      lower(user.assignedRole||user.role||user.Role)!=='super admin'||!clean(input.Reason)||
      !Array.isArray(ids)||ids.some(id=>!state.classes.some(c=>c.ClassId===id&&c.BranchId===scope.branchId&&effectiveAcademicSection(c,scope)===scope.section)))
      throw failure('A Super Admin must confirm this term’s classes and give a reason.',403);
    const after={...record,ClosureExemptClassIds:[...new Set(ids)].sort(),UpdatedAt:now,UpdatedBy:actorName(user)};
    const names=state.classes.filter(c=>ids.includes(c.ClassId)).map(c=>c.Name);
    const audit=auditWrite(user,'RESULT_EXEMPTIONS',type,after,'Missing calculation exemptions: '+(names.join(', ')||'None')+' · '+clean(input.Reason),'',{before:record,after,fields:['ClosureExemptClassIds']});
    await commitAcademicBatch(env,[{collectionPath:RECORD_TYPES.term.collection,documentId:recordId(record),data:withoutMetadata(after),updateTime:record.__updateTime},audit],'Refresh the term before retrying.');
    return {ok:true,message:'Result checklist exemptions saved. Review the updated checklist.'};
  }
  const cleanup=input.Operation==='cleanup';
  if(cleanup && (type!=='term'||!closed)) throw failure('Only closed terms can have CBT papers removed.',409);
  const checks=closed?{}:await readPeriodChecks(env,record,state,ACADEMIC_MANAGEMENT_COLLECTIONS,now);
  const next=nextPlannedTerm(record,state);
  const counts=Object.fromEntries(Object.entries(checks).map(([k,v])=>[k,v.count]));
  const override=lower(user.assignedRole||user.role||user.Role)==='super admin';
  if(!save){
    const history=await queryCollectionPages(env,ACADEMIC_MANAGEMENT_COLLECTIONS.audit,{
      filters:[{field:'RecordId',op:'==',value:recordId(record)}],
      select:['BranchId','SchoolSection','RecordType','Timestamp','Actor','Action','Details','Summary']});
    return {ok:true,checks,closed,override,counts,
      exemptions:record.ClosureExemptClassIds||[],
      classes:type==='term'?(state.classes||[]).map(c=>({id:c.ClassId,name:c.Name})):[],
      next:record.Status==='Active'&&next?{id:next.TermId,name:next.Name,start:next.StartDate,revision:next.__updateTime}:null,
      history:history.filter(r=>r.BranchId===scope.branchId && r.SchoolSection===scope.section && r.RecordType===type &&
        ['CLOSE','REOPEN','ACTIVATE','REQUEST_CBT_CLEANUP','RESULT_EXEMPTIONS'].includes(r.Action)).sort((a,b)=>b.Timestamp.localeCompare(a.Timestamp))};
  }
  if(input.Confirmed!==true || Object.keys(counts).some(key=>input.Counts?.[key]!==counts[key]))
    throw failure('Review the current checklist before confirming. Counts may have changed.',409);
  if(Object.values(counts).some(Boolean) && !(override && input.Override===true && clean(input.Reason)))
    throw failure('Complete the outstanding work or ask a Super Admin to record an exception.',409);
  const actor=actorName(user);
  const {changes,queue}=await periodPlan(record,state,input,actor,now);
  const writes=[...queue];
  for(const {before,after} of changes){
    const action=cleanup?'REQUEST_CBT_CLEANUP':after.Status==='Closed'?'CLOSE':closed?'REOPEN':'ACTIVATE';
    const details=[before.Status+' → '+after.Status,clean(input.Reason),input.Operation==='advance'?'CBT cleanup confirmed':''].filter(Boolean).join(' · ');
    const audit=auditWrite(user,action,type,after,cleanup?'Manual CBT paper cleanup requested. Term remains closed.':details,JSON.stringify(counts),{before,after,fields:cleanup?['CbtPaperCleanupStatus']:['Status']});
    audit.data.Checklist=counts;
    audit.data.Exception=Object.values(counts).some(Boolean);
    writes.push({collectionPath:RECORD_TYPES[type].collection,documentId:recordId(before),data:withoutMetadata(after),updateTime:before.__updateTime},audit);
  }
  await commitAcademicBatch(env,writes,'Calendar changed. Refresh and check the period before retrying.');
  return {ok:true,message:cleanup?'CBT paper cleanup queued for '+record.Name+'. The term remains closed.':changes.map(({after})=>after.Name+' is now '+lower(after.Status)).join('. ')+'.'};
}

export async function handleAcademicManagementAction(env, user = {}, input = {}) {
  const action = lower(input.action || input.Action).replace(/[^a-z]/g, '');
  if(['previewacademicperiodclosure','applyacademicperiodclosure'].includes(action))
    return manageAcademicPeriod(env,user,input,action==='applyacademicperiodclosure');
  if (['getresultcommentdefaults','saveresultcommentdefaults','applyresultcommentdefaults'].includes(action)) {
    return manageResultCommentDefaults(env, user, input, action);
  }
  if (['previewattendanceregisterclosure','saveattendanceregisterclosure'].includes(action)) {
    return manageAttendanceRegisterClosure(env, user, input, action === 'saveattendanceregisterclosure');
  }
  if (action === 'getdailyregisterpage') return getDailyRegisterPage(env,user,input);
  if (action === 'getclassattendancedays') return getClassAttendanceDays(env, user, input);
  if (['getpresencepupils','getpupilpresence'].includes(action)) {
    return getIndividualPresence(env, user, input, action === 'getpresencepupils');
  }
  if (['getacademicduplicatescorereview','resolveacademicduplicatescore'].includes(action)) {
    requireCapability(user, 'canManageScoreCorrections');
    const save = action === 'resolveacademicduplicatescore';
    if (save) requireWritableSubscription(user);
    const scope = await academicScope(env, user, input, { requireSection: true });
    return academicDuplicateScoreResolution(env, {...scope,legacySection:effectiveAcademicSection({},scope)},input,
      {name:actorName(user),username:actorUsername(user),role:clean(user.role||user.Role),timestamp:nowIso()},save);
  }
  if (action === 'getacademicreviewarmsummary') {
    requireCapability(user, 'canReviewScores');
    const scope = await academicScope(env, user, input, { requireSection: true });
    return loadAcademicReviewArmSummary(env, { ...scope, legacySection: effectiveAcademicSection({}, scope) }, input);
  }
  if (action === 'getacademicscorecorrectionhistory') {
    requireCapability(user, 'canReviewScores');
    const scope = await academicScope(env, user, input, { requireSection: true });
    const id = clean(input.SheetId);
    if (!id || /[/\\]/.test(id)) throw failure('Choose a score sheet.');
    const sheet = await getDocument(env, ACADEMIC_MANAGEMENT_COLLECTIONS.scoreSheets, id, {select:['BranchId','SchoolSection','AssessmentComponents','SessionId','TermId','SheetId','SubjectId','ClassId','ArmId','Status','ScoreEditingReactivated']});
    if (!sheet || sheet.BranchId !== scope.branchId || effectiveAcademicSection(sheet, scope) !== scope.section) {
      throw failure('Score sheet unavailable in this branch and section.', 404);
    }
    if(input.AllSubjects===true){
      const ref=clean(input.StudentRef);
      if((!ref&&input.BrowseCorrections!==true)||ref.length>150) throw failure('Choose all corrections or enter an admission number.');
      if(!sheet.TermId||!sheet.SessionId||sheet.TermId!==input.TermId||sheet.SessionId!==input.SessionId)
        throw failure('Select the session and term for this sheet and reopen history.');
      const base={BranchId:scope.branchId,SchoolSection:scope.section};
      const period={...base,SessionId:sheet.SessionId,TermId:sheet.TermId};
      const filters=obj=>Object.entries(obj).map(([field,value])=>({field,op:'==',value}));
      const db=ACADEMIC_MANAGEMENT_COLLECTIONS,readTime=nowIso();
      const [sheets,subjects]=await Promise.all([
        queryCollectionPages(env,db.scoreSheets,{readTime,filters:filters(period),select:[...Object.keys(period),'SheetId','SubjectId','SubjectName','AssessmentComponents','ClassId','ArmId','Status','ScoreEditingReactivated']}),
        queryCollectionPages(env,db.subjects,{readTime,filters:filters(base),select:['SubjectId','Name']})
      ]);
      const names=new Map(subjects.map(s=>[s.SubjectId,s.Name]));
      const corrections=[];
      const readBatch=async batch=>{
        const events=await queryCollectionPages(env,db.audit,{readTime,
          filters:[{field:'RecordId',op:'in',value:batch.map(s=>s.__id||s.SheetId)}],
          select:[...Object.keys(period),'AuditId','RecordId','RecordType','Action','Actor','ActorUsername','Details','Timestamp','ScoreCorrections','Changes']});
        return termCorrectionRows(period,batch,events,ref,names);
      };
      for(let i=0;i<sheets.length;i+=90){
        const batches=[0,30,60].map(offset=>sheets.slice(i+offset,i+offset+30)).filter(batch=>batch.length);
        for(const rows of await Promise.all(batches.map(readBatch))) corrections.push(...rows);
      }
      return {ok:true,sheetsChecked:sheets.length,corrections:corrections.sort((a,b)=>String(b.changedAt).localeCompare(String(a.changedAt)))};
    }
    const events = await queryCollectionPages(env, ACADEMIC_MANAGEMENT_COLLECTIONS.audit, {
      filters:[{field:'RecordId', op:'==', value:id}],
      select:['BranchId','SchoolSection','AuditId','RecordType','Action','Actor','ActorUsername','ActorRole','Details','Timestamp','ScoreCorrections','Changes']
    });
    const visible = scopedAcademicRows(events, scope).filter(row => row.BranchId === scope.branchId && row.RecordType === 'scoreSheet');
    return {ok:true, corrections:scoreCorrectionHistory(visible, sheet.AssessmentComponents,sheet)};
  }
  if (action === 'getacademicauditlog') {
    requireCapability(user, 'canReviewScores');
    const scope = await academicScope(env, user, input, { requireSection: true });
    return loadAcademicAuditLog(env, scope, input);
  }
  if (action === 'entrancecbt') {
    if (!['state', 'offlinePackage', 'offlineResults', 'post'].includes(input.Operation)) throw failure('Choose a valid entrance CBT operation.');
    const { createPortalCbtService } = await import('./portal-cbt.js');
    return createPortalCbtService(env, user)[input.Operation]({ ...input, Audience: 'applicant' });
  }
  if (['getacademicscorepardonchoices','grantacademicscorepardon','getacademicsubmissionstatus','getacademicsubmissiondescription','getacademicsubmissionsettings', 'saveacademicsubmissionsettings', 'listacademicsubmissions', 'deductacademicsubmission','pardonacademicsubmission','completerelievedsubmission','payacademicsubmission', 'verifyacademicsubmission'].includes(action)) {
    const writing = ['grantacademicscorepardon','saveacademicsubmissionsettings','deductacademicsubmission','pardonacademicsubmission','completerelievedsubmission', 'payacademicsubmission'].includes(action);
    if (writing) requireWritableSubscription(user);
    const permissions = requireCapability(user, 'canEnterScores');
    const scope = await academicScope(env, user, input, { requireSection: true });
    if (action === 'getacademicsubmissionsettings' && input.ScorebookButtonOnly === true) {
      return scorebookButtonCharge(env, scope, user, input);
    }
    const keys = ['sessions', 'terms',
      ...(['getacademicscorepardonchoices','grantacademicscorepardon','listacademicsubmissions','getacademicsubmissiondescription'].includes(action) ? ['classes','arms','subjects'] : action === 'getacademicsubmissionsettings' && input.IncludeChoices === true ? ['classes', 'subjects'] : [])];
    const state = submissionCalendarState(await loadAcademicState(env, scope.branchId, keys), scope);
    const session = findById(state.sessions, input.SessionId), term = findById(state.terms, input.TermId);
    if ((!session || !term || term.SessionId !== session.SessionId) && action === 'getacademicsubmissionsettings'
        && input.IncludeActiveDeadlines === true) {
      return { ok: true, periodRequired: true, recordTypes: SUBMISSION_TYPES,
        activeDeadlines: await listActiveSubmissionDeadlines(env, { BranchId: scope.branchId, SchoolSection: scope.section }, state, user) };
    }
    if (!session || !term || term.SessionId !== session.SessionId) throw failure('Choose a session and its term.');
    if (writing) {
      assertReference(session, 'Choose an active academic session.');
      assertReference(term, 'Choose an active academic term.');
    }
    const context = { permissions, scope, state, session, term };
    if (['getacademicscorepardonchoices','grantacademicscorepardon'].includes(action)) return scorePardonAction(env,context,user,input,writing);
    if (action.endsWith('settings')) return submissionSettings(env, context, user, input, action === 'saveacademicsubmissionsettings');
    return submissionPaymentAction(env, context, user, input, action);
  }
  if (['getacademicdiary', 'saveacademicdiaryscheme', 'saveacademicdiaryentry', 'submitacademicdiaryentry',
    'returnacademicdiaryentry', 'submitacademicdiary', 'approveacademicdiary', 'returnacademicdiary'].includes(action)) {
    const keys = ['sessions', 'terms', 'classes', 'arms', 'subjects', 'offerings', 'teacherAllocations'];
    let context;
    if (action === 'getacademicdiary') {
      const permissions = requireCapability(user, 'canEnterScores');
      const scope = await academicScope(env, user, input, { requireSection: true });
      const state = await loadScopedAcademicState(env, scope, keys);
      const session = findById(state.sessions, input.SessionId), term = findById(state.terms, input.TermId);
      if (!session || !term || term.SessionId !== session.SessionId) throw failure('Choose a session and its term.');
      context = { permissions, scope, state, session, term };
    } else context = await academicOperationalContext(env, user, input, 'canEnterScores', { stateKeys: keys });
    return handleDiary(context, env, user, input, action);
  }
  if (['getclassroomtestcodes','setclassroomtestcodes'].includes(action)) return classroomTestCodes(env,user,input,action==='setclassroomtestcodes');
  if (['bootstrap', 'list', 'getacademicmanagement'].includes(action)) return bootstrapAcademicManagement(env, user, input);
  if (['save', 'saverecord', 'saveacademicsession', 'saveacademicterm', 'saveacademicclass', 'saveacademicarmtemplate', 'saveacademicarm', 'saveacademicsubject', 'saveacademicdepartment', 'saveacademicoffering', 'saveacademicteacherallocation', 'saveacademicstudentmembership'].includes(action)) {
    const inferredType = ({
      saveacademicsession: 'session', saveacademicterm: 'term', saveacademicclass: 'class', saveacademicarm: 'arm',
      saveacademicarmtemplate: 'armTemplate',
      saveacademicsubject: 'subject', saveacademicdepartment: 'department', saveacademicoffering: 'offering', saveacademicteacherallocation: 'teacherAllocation',
      saveacademicstudentmembership: 'studentMembership'
    })[action];
    return saveAcademicManagementRecord(env, user, { ...input, RecordType: input.RecordType || inferredType });
  }
  if (['bulkcreateacademicclasses', 'bulkcreateclasses'].includes(action)) return bulkCreateAcademicClasses(env, user, input);
  if (['bulkcreateacademicarmtemplates', 'bulkcreatearmtemplates'].includes(action)) return bulkCreateAcademicArmTemplates(env, user, input);
  if (['bulkapplyacademicarmtemplates', 'bulkapplyarmtemplates'].includes(action)) return bulkApplyAcademicArmTemplates(env, user, input);
  if (['bulkassignacademicclassroomdepartments', 'bulkassignclassroomdepartments'].includes(action)) return bulkAssignAcademicClassroomDepartments(env, user, input);
  if (['bulkcreateacademicsubjects', 'bulkcreatesubjects'].includes(action)) return bulkCreateAcademicSubjects(env, user, input);
  if (['configureacademicseniorchoicesubjects', 'configureseniorchoicesubjects'].includes(action)) return configureAcademicSeniorChoiceSubjects(env, user, input);
  if (['bulkapplyacademicsubjects', 'bulkapplysubjects'].includes(action)) return bulkApplyAcademicSubjects(env, user, input);
  if (['bulkassignacademicclassteachers', 'bulkassignclassteachers'].includes(action)) return bulkAssignAcademicClassTeachers(env, user, input);
  if (['bulkassignacademicsubjectteacher', 'bulkassignsubjectteacher'].includes(action)) return bulkAssignAcademicSubjectTeacher(env, user, input);
  if (['updateacademicsubjectteacherallocation', 'updatesubjectteacherallocation'].includes(action)) return updateAcademicSubjectTeacherAllocation(env, user, input);
  if (['bulkallocateacademicstudents', 'bulkallocatestudents'].includes(action)) return bulkAllocateAcademicStudents(env, user, input);
  if (action === 'getclassprofileimportrows') return getClassProfileImportRows(env,user,input);
  if (['bulkimportacademicstudentmemberships', 'importacademicstudentmemberships'].includes(action)) return bulkImportAcademicStudentMemberships(env, user, input);
  if (['bulkassignacademicarmstudentsubjects', 'bulkassignarmstudentsubjects'].includes(action)) return bulkAssignAcademicArmStudentSubjects(env, user, input);
  if (action === 'batchapproveacademicsubjectchanges') return batchApproveAcademicSubjectChanges(env, user, input);
  if (action === 'reviewacademicsubjectchange') return reviewAcademicSubjectChange(env, user, input);
  if (['saveacademictimetablesettings', 'savetimetablesettings'].includes(action)) return saveAcademicTimetableSettings(env, user, input);
  if (['saveacademicschoolcalendar', 'saveschoolcalendar'].includes(action)) return saveAcademicSchoolCalendar(env, user, input);
  if (['saveacademictimetableconstraint', 'savetimetableconstraint'].includes(action)) return saveAcademicTimetableConstraint(env, user, input);
  if (['deleteacademictimetableconstraint', 'deletetimetableconstraint'].includes(action)) return deleteAcademicTimetableConstraint(env, user, input);
  if (['createacademictimetableversion', 'createtimetableversion'].includes(action)) return createAcademicTimetableVersion(env, user, input);
  if (action === 'saveacademictimetablegenerationrules') return saveAcademicTimetableGenerationRules(env, user, input);
  if (action === 'previewacademictimetablegeneration') return previewAcademicTimetableGeneration(env, user, input);
  if (action === 'saveacademictimetablegeneration') return saveAcademicTimetableGeneration(env, user, input);
  if (['updateacademictimetableversion', 'updatetimetableversion'].includes(action)) return updateAcademicTimetableVersion(env, user, input);
  if (['deleteacademictimetableversion', 'deletetimetableversion'].includes(action)) return deleteAcademicTimetableVersion(env, user, input);
  if (['copyacademictimetableversion', 'copytimetableversion'].includes(action)) return copyAcademicTimetableVersion(env, user, input);
  if (['previewacademictimetablecopy', 'previewtimetablecopy'].includes(action)) return previewAcademicTimetableCopy(env, user, input);
  if (['copyacademictimetableselection', 'copytimetableselection'].includes(action)) return copyAcademicTimetableSelection(env, user, input);
  if (['saveacademictimetableentry', 'savetimetableentry'].includes(action)) return saveAcademicTimetableEntry(env, user, input);
  if (action === 'bulksaveacademictimetableentries') return bulkSaveAcademicTimetableEntries(env, user, input);
  if (['deleteacademictimetableentry', 'deletetimetableentry'].includes(action)) return deleteAcademicTimetableEntry(env, user, input);
  if (['saveacademictimetablesubstitution', 'savetimetablesubstitution'].includes(action)) return saveAcademicTimetableSubstitution(env, user, input);
  if (['cancelacademictimetablesubstitution', 'canceltimetablesubstitution'].includes(action)) return cancelAcademicTimetableSubstitution(env, user, input);
  if (['changeacademictimetableversionstatus', 'changetimetableversionstatus'].includes(action)) return changeAcademicTimetableVersionStatus(env, user, input);
  if (['saveacademicstudentattendance', 'saveacademicattendance'].includes(action)) return saveAcademicStudentAttendance(env, user, input);
  if (['decideacademicattendancecorrection', 'decideattendancecorrection'].includes(action)) return decideAcademicAttendanceCorrection(env, user, input);
  if(action==='previewhistoryreversal')return saveAcademicScoreDraft(env,user,input,'historyPreview');
  if(action==='reversehistorymarks')return saveAcademicScoreDraft(env,user,input,'historyRestore');
  if(action==='previewscorereversals')return saveAcademicScoreDraft(env,user,input,'preview');
  if(action==='reversepublishedscorechange')return saveAcademicScoreDraft(env,user,input,'restore');
  if (['saveacademicscoredraft', 'saveacademicstudentscores'].includes(action)) return saveAcademicScoreDraft(env, user, input);
  if (action === 'lockacademicrecordedscores') return lockAcademicRecordedScores(env, user, input);
  if (action === 'submitacademicmidtermscores') return submitAcademicMidTermScores(env, user, input);
  if (action === 'getacademicclassroomlayoutstatuses') return getAcademicClassroomLayoutStatuses(env, user, input);
  if (['getacademicscorebookcontext', 'openscorebook'].includes(action)) return getAcademicScorebookContext(env, user, input);
  if (action === 'getacademicclassscoreregister') return getAcademicClassScoreRegister(env, user, input);
  if (action === 'getacademicclassroomscoreregister') return getAcademicClassroomScoreRegister(env, user, input);
  if (['previewacademicscorelayout','applyreviewedacademicscorelayout','previewacademicscorelayoutrecovery','restoreacademicscorelayout'].includes(action))
    return reviewedAcademicScoreLayout(env,user,input,['previewacademicscorelayoutrecovery','restoreacademicscorelayout'].includes(action),['applyreviewedacademicscorelayout','restoreacademicscorelayout'].includes(action));
  if (['applyactiveacademicscorelayout', 'applyactivescorelayout'].includes(action)) return applyActiveAcademicScoreLayout(env, user, input);
  if (['reactivateacademicscoreediting', 'reactivatescoreediting'].includes(action)) return reactivateAcademicScoreEditing(env, user, input);
  if (action === 'reactivateacademicclassscoreediting') return reactivateAcademicClassScoreEditing(env, user, input);
  if (action === 'reactivateselectedacademicscoreediting') return reactivateSelectedAcademicScoreEditing(env, user, input);
  if (['changeacademicscoresheetstatus', 'changescoresheetstatus'].includes(action)) return changeAcademicScoreSheetStatus(env, user, input);
  if (action === 'batchreviewacademicscores') return batchReviewAcademicScores(env, user, input);
  if (['previewacademicscoreimport', 'previewscoresheetimport'].includes(action)) return previewAcademicScoreImport(env, user, input);
  if (['importacademicscores', 'commitscoreimport'].includes(action)) return importAcademicScores(env, user, input);
  if (['rollbackacademicscoreimport', 'rollbackscoreimport'].includes(action)) return rollbackAcademicScoreImport(env, user, input);
  if (action === 'resolveacademiccbtscoreplacement') return resolveAcademicCbtScorePlacement(env, user, input);
  if (action === 'syncacademiccbtanswers') {
    const { localCbtAnswerCopies } = await import('./local-cbt-answer-copies.js');
    return localCbtAnswerCopies(env, user).upload(input);
  }
  if (['syncacademiccbtscores', 'synccbtresults'].includes(action)) return syncAcademicCbtScores(env, user, input);
  if (['synclocalcbtstudentpasswords', 'synccbtstudentpasswords'].includes(action)) return syncLocalCbtStudentPasswords(env, user, input);
  if (['calculateacademictermresults', 'calculatetermresults'].includes(action)) return calculateAcademicTermResults(env, user, input);
  if (['calculateacademicmidtermresults', 'calculatemidtermresults'].includes(action)) return calculateAcademicMidTermResults(env, user, input);
  if (['previewacademictermresultwithdrawal', 'previewtermresultwithdrawal'].includes(action)) return previewAcademicTermResultWithdrawal(env, user, input);
  if (['changeacademictermresultstatus', 'changetermresultstatus'].includes(action)) return changeAcademicTermResultStatus(env, user, input);
  if (action === 'batchchangeacademicresultstatus') return batchChangeAcademicResultStatus(env, user, input);
  if (['saveacademictermresultremarks', 'savetermresultremarks'].includes(action)) return saveAcademicTermResultRemarks(env, user, input);
  if (action === 'decidecumulativediscrepancies') return calculateAcademicCumulativeResults(env,user,{...input,View:'outcomes'},true);
  if (action === 'previewcumulativereadiness') return calculateAcademicCumulativeResults(env,user,{...input,View:'outcomes',ReadinessOnly:true});
  if (['calculateacademiccumulativeresults', 'calculatecumulativeresults'].includes(action)) return calculateAcademicCumulativeResults(env, user, input);
  if (['changeacademiccumulativestatus', 'changecumulativeresultstatus'].includes(action)) return changeAcademicCumulativeStatus(env, user, input);
  if (['saveacademiccumulativeresultremarks', 'savecumulativeresultremarks'].includes(action)) return saveAcademicCumulativeResultRemarks(env, user, input);
  if (['calculateacademicpromotiondecisions', 'calculatepromotions'].includes(action)) return calculateAcademicPromotionDecisions(env, user, input);
  if (['saveacademicpromotionoutcome', 'savepromotionoutcome'].includes(action)) return saveAcademicPromotionOutcome(env, user, input);
  if (['saveacademicprobationresit', 'saveprobationresit'].includes(action)) return saveAcademicProbationResit(env, user, input);
  if (['changeacademicpromotionstatus', 'changepromotionstatus'].includes(action)) return changeAcademicPromotionStatus(env, user, input);
  if (['createacademictranscriptdraft', 'createtranscript'].includes(action)) return createAcademicTranscriptDraft(env, user, input);
  if (['changeacademictranscriptstatus', 'changetranscriptstatus'].includes(action)) return changeAcademicTranscriptStatus(env, user, input);
  if (['rescheduleacademiccbttest', 'reschedulecbttest'].includes(action)) return rescheduleAcademicCbtTest(env, user, input);
  if (action === 'previewacademiccbtroster') return refreshAcademicCbtRoster(env, user, input, false);
  if (action === 'refreshacademiccbtroster') return refreshAcademicCbtRoster(env, user, input, true);
  if (action === 'previewacademiccbtrosteradditions') return addAcademicCbtRosterStudents(env,user,input,false);
  if (action === 'addacademiccbtrosterstudents') return addAcademicCbtRosterStudents(env,user,input,true);
  if (action === 'getacademiccbtrosteradditions') return getAcademicCbtRosterAdditions(env,user,input);
  if (action === 'previewacademiccbtlateentry') return createAcademicCbtLateEntry(env, user, input, false);
  if (action === 'createacademiccbtlateentry') return createAcademicCbtLateEntry(env, user, input, true);
  if (['deleteacademiccbttest', 'deletecbttest'].includes(action)) return deleteAcademicCbtTest(env, user, input);
  if (['removeacademiccbtcloudpapers', 'removecbtcloudpapers'].includes(action)) return removeAcademicCbtCloudPapers(env, user, input);
  if (['downloadacademiccbttestpackage', 'downloadcbttestpackage'].includes(action)) return downloadAcademicCbtTestPackage(env, user, input);
  if (['acknowledgeacademiccbtimport', 'acknowledgecbtimport'].includes(action)) return acknowledgeAcademicCbtImport(env, user, input);
  if (['preparelocalcbtidentitypackage', 'preparecbtidentitypackage'].includes(action)) return prepareLocalCbtIdentityPackage(env, user, input);
  if (['grantacademicresultclearance', 'grantresultclearance'].includes(action)) return grantAcademicResultClearance(env, user, input);
  if (['revokeacademicresultclearance', 'revokeresultclearance'].includes(action)) return revokeAcademicResultClearance(env, user, input);
  if (['manageacademicstudentmembership', 'moveacademicstudentmembership', 'withdrawacademicstudentmembership', 'reinstateacademicstudentmembership'].includes(action)) {
    const inferredOperation = ({
      withdrawacademicstudentmembership: 'withdraw',
      reinstateacademicstudentmembership: 'reinstate',
      moveacademicstudentmembership: 'transfer'
    })[action];
    return manageAcademicStudentMembership(env, user, { ...input, Operation: input.Operation || inferredOperation });
  }
  if (['archive', 'archiverecord', 'archiveacademicrecord'].includes(action)) return archiveAcademicManagementRecord(env, user, input);
  if (['delete', 'deleterecord', 'deleteacademicrecord'].includes(action)) return deleteAcademicManagementRecord(env, user, input);
  throw failure('Choose a valid Academic Management action.');
}
