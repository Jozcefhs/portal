// Cloudflare Pages Function: /api/upload-document
// Lets parents upload missing admission documents using their verification email/code.

import {
  createDocumentIfAbsent,
  getDocument,
  patchDocumentFields,
  requireFirestoreEnv,
  upsertDocument
} from '../lib/firestore.js';
import {
  querySchoolCollection,
  upsertSchoolDocument
} from '../lib/school-scope.js';
import {
  admissionApplicationScopePath,
  admissionStudentScopePath,
  admissionThumbnailDocumentId,
  validateAdmissionDocumentFile,
  validateAdmissionThumbnail
} from '../lib/document-files.js';
import {
  deleteStoredDocument,
  putStoredDocument,
  resolveDocumentStorage
} from '../lib/document-storage.js';
import { auditVerifiedParent, readParentSession, verifyStoredParentPassword } from '../lib/parent-auth.js';
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  failIdempotentRequest,
  readJsonBody,
  releaseIdempotentRequest,
  verifyTurnstile
} from '../lib/request-security.js';

const UPLOAD_OPERATION_COLLECTION = 'documentUploadOperations';

function clean(value) {
  return String(value || '').trim();
}

function lower(value) {
  return clean(value).toLowerCase();
}

function pick(row, names, fallback = '') {
  for (const name of names) {
    if (row && row[name] !== undefined && row[name] !== null && String(row[name]).trim() !== '') {
      return row[name];
    }
  }
  return fallback;
}

function identityValues(row, names, fallback = '') {
  const values = names
    .map((name) => row && row[name])
    .concat(fallback)
    .map(clean)
    .filter(Boolean);
  return [...new Set(values)];
}

function identityReference(value) {
  return lower(value).replace(/[^a-z0-9]/g, '');
}

function uniqueIdentityRows(rows = []) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = [
      clean(row?.__scopePath),
      clean(row?.__id || row?.__name),
      clean(row?.ApplicationReference || row?.applicationReference || row?.AdmissionNo)
    ].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function applicationUploadIdentityMatches(row, email, code) {
  if (!applicationUploadEmailMatches(row, email)) return false;
  const codes = identityValues(row, ['VerificationCode', 'verificationCode'])
    .map((value) => value.toUpperCase());
  return codes.includes(clean(code).toUpperCase());
}

export function applicationUploadEmailMatches(row, email) {
  const parent = row?.parent && typeof row.parent === 'object' ? row.parent : {};
  const emails = identityValues(row, [
    'VerificationEmail', 'verificationEmail',
    'ParentEmail', 'parentEmail',
    'Email', 'email',
    'FatherEmail', 'fatherEmail',
    'MotherEmail', 'motherEmail',
    'GuardianEmail', 'guardianEmail'
  ], [parent.email, parent.Email]);
  return emails.map(lower).includes(lower(email));
}

export function studentUploadIdentityMatches(row, email, code) {
  const parent = row?.parent && typeof row.parent === 'object' ? row.parent : {};
  const emails = identityValues(row, [
    'ParentEmail', 'parentEmail',
    'VerificationEmail', 'verificationEmail',
    'Email', 'email',
    'FatherEmail', 'fatherEmail',
    'MotherEmail', 'motherEmail',
    'GuardianEmail', 'guardianEmail'
  ], [parent.email, parent.Email]);
  const codes = identityValues(row, [
    'ParentLoginCode', 'parentLoginCode',
    'VerificationCode', 'verificationCode',
    'LoginCode', 'loginCode'
  ]).map((value) => value.toUpperCase());
  return emails.map(lower).includes(lower(email)) && codes.includes(clean(code).toUpperCase());
}

export function linkedUploadApplication(applications, student, options = {}) {
  const studentReferences = identityValues(student, [
    'ApplicationReference', 'applicationReference',
    'ApplicationID', 'applicationId',
    'AdmissionNo', 'admissionNo', 'AdmissionNumber',
    'AccountRef', 'accountRef'
  ]).map(identityReference).filter(Boolean);
  if (!studentReferences.length) return null;
  const matches = (applications || []).filter((row) => {
    const applicationReferences = identityValues(row, [
      'ApplicationReference', 'applicationReference',
      'ApplicationID', 'applicationId',
      'AdmissionNo', 'admissionNo', 'AdmissionNumber',
      'AccountRef', 'accountRef',
      '__id'
    ]).map(identityReference).filter(Boolean);
    return applicationReferences.some((value) => studentReferences.includes(value))
      && applicationUploadScopeMatches(row, options.scopePath)
      && (!clean(options.email) || applicationUploadEmailMatches(row, options.email));
  });
  return matches.length === 1 ? matches[0] : null;
}

export function importedStudentUploadTarget(student = {}) {
  return { ...student, __uploadCollection: 'students' };
}

export function uploadTargetCollection(row = {}) {
  return lower(row.__uploadCollection) === 'students' ? 'students' : 'applications';
}

export function applicationUploadReferenceMatches(row, reference) {
  const wanted = identityReference(reference);
  if (!wanted) return true;
  return identityValues(row, [
    'ApplicationReference', 'applicationReference',
    'ApplicationID', 'applicationId',
    'AdmissionNo', 'admissionNo', 'AdmissionNumber',
    'AccountRef', 'accountRef',
    '__id'
  ]).map(identityReference).includes(wanted);
}

function applicationUploadScopeMatches(row, scopePath) {
  const wanted = admissionApplicationScopePath(scopePath);
  if (!wanted) return true;
  const rowScope = admissionApplicationScopePath(row?.__scopePath) || 'applications';
  return lower(rowScope) === lower(wanted);
}

function safeDocumentId(value) {
  return clean(value)
    .replace(/[\/\\?#\[\]]/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/-+/g, '-')
    .slice(0, 140);
}

function uploadError(message, status = 500, code = '', options = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  Object.assign(error, options);
  return error;
}

async function sha256(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const DOCUMENT_FIELDS = [
  { key: 'BirthCertificate', label: 'Birth Certificate' },
  { key: 'PreviousSchoolReport', label: 'Previous School Report' },
  { key: 'PassportPhotograph', label: 'Passport Photograph' },
  { key: 'MedicalReport', label: 'Medical Report' },
  { key: 'TransferCertificateDoc', label: 'Transfer Certificate' },
  { key: 'AcceptanceForm', label: 'Acceptance Form' }
];

function documentDefinition(documentType) {
  return DOCUMENT_FIELDS.find((item) => item.key === documentType || lower(item.label) === lower(documentType)) || null;
}

function documentEntry(app, documentType) {
  const documents = app.documents && typeof app.documents === 'object' ? app.documents : {};
  return documents[documentType] && typeof documents[documentType] === 'object' ? documents[documentType] : {};
}

function documentUrl(app, documentType) {
  const nested = documentEntry(app, documentType);
  return clean(nested.url || app[`Doc${documentType}Url`] || app[`${documentType}Url`] || app[`${documentType}Link`]);
}

function documentUploaded(app, documentType) {
  const nested = documentEntry(app, documentType);
  const flag = lower(nested.status || app[`Doc${documentType}`] || app[documentType] || app[`${documentType}Submitted`]);
  return ['yes', 'true', '1', 'uploaded', 'replaced'].includes(flag) || Boolean(documentUrl(app, documentType));
}

function uploadOperationState(operation = {}) {
  return lower(operation.Status || 'prepared');
}

export function canResumeSavedUploadOperation(operation = {}, application = {}, documentType = '') {
  if (uploadOperationState(operation) !== 'metadataconflict') return false;
  const savedUrl = clean(operation.DocumentUrl);
  if (!savedUrl) return false;
  const operationId = clean(operation.OperationId || operation.IdempotencyDocumentId);
  const currentEntry = documentEntry(application, documentType);
  const currentUrl = documentUrl(application, documentType);
  if (!currentUrl) return true;
  return Boolean(
    operationId
    && clean(currentEntry.uploadOperationId) === operationId
    && clean(currentEntry.url) === savedUrl
  );
}

async function loadUploadOperation(env, operationId, expected = {}) {
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const claimed = await createDocumentIfAbsent(env, UPLOAD_OPERATION_COLLECTION, operationId, {
    OperationId: operationId,
    IdempotencyDocumentId: operationId,
    RequestFingerprint: clean(expected.RequestFingerprint),
    ApplicationReference: clean(expected.ApplicationReference),
    ApplicationScopePath: clean(expected.ApplicationScopePath),
    TargetCollection: clean(expected.TargetCollection) || 'applications',
    DocumentType: clean(expected.DocumentType),
    FileDigest: clean(expected.FileDigest),
    FileName: clean(expected.FileName),
    MimeType: clean(expected.MimeType),
    ReplaceExisting: Boolean(expected.ReplaceExisting),
    Status: 'Prepared',
    StorageState: 'NotStarted',
    MetadataState: 'Pending',
    Attempt: 0,
    CreatedAt: now,
    UpdatedAt: now,
    ExpiresAt: new Date(nowDate.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
  });
  const operation = claimed.document || {};
  const immutableFields = [
    'RequestFingerprint',
    'ApplicationReference',
    'ApplicationScopePath',
    'DocumentType',
    'FileDigest'
  ];
  const mismatch = immutableFields.find((field) => clean(operation[field]) !== clean(expected[field]));
  const targetCollectionMismatch = clean(operation.TargetCollection)
    && clean(expected.TargetCollection)
    && clean(operation.TargetCollection) !== clean(expected.TargetCollection);
  if (mismatch || targetCollectionMismatch) {
    throw uploadError(
      'This upload operation is already bound to a different file or application.',
      409,
      'UPLOAD_OPERATION_CONFLICT'
    );
  }
  return operation;
}

async function updateUploadOperation(env, operationId, fields = {}) {
  return patchDocumentFields(env, UPLOAD_OPERATION_COLLECTION, operationId, {
    ...fields,
    UpdatedAt: new Date().toISOString()
  });
}

function completedUploadResult(operation, definition, applicationReference) {
  if (operation.Result && typeof operation.Result === 'object') return operation.Result;
  const documentUrlValue = clean(operation.DocumentUrl);
  if (!documentUrlValue) return null;
  const previousDocumentUrl = clean(operation.PreviousDocumentUrl);
  const replaced = Boolean(operation.ReplaceExisting && previousDocumentUrl);
  return {
    ok: true,
    code: replaced ? 'DOCUMENT_REPLACED' : 'DOCUMENT_UPLOADED',
    message: `${definition.label}${replaced ? ' replaced successfully.' : ' uploaded successfully.'}`,
    documentUrl: documentUrlValue,
    previousDocumentUrl,
    applicationReference,
    backend: 'firestore'
  };
}

export async function findFirestoreApplication(env, email, code, options = {}) {
  const requireEnv = options.requireFirestoreEnv || requireFirestoreEnv;
  const queryRows = options.querySchoolCollection || querySchoolCollection;
  const targetReference = clean(options.targetReference);
  const requestedTargetScopePath = clean(options.targetScopePath);
  const targetApplicationScopePath = admissionApplicationScopePath(requestedTargetScopePath);
  const targetStudentScopePath = admissionStudentScopePath(requestedTargetScopePath);
  requireEnv(env);
  if (requestedTargetScopePath && !targetApplicationScopePath && !targetStudentScopePath) return null;

  const queryByFields = async (collection, fields, wantedValues, limit = 20, scopePath = '') => {
    const distinctValues = [...new Set((wantedValues || []).map(clean).filter(Boolean))];
    if (!distinctValues.length || !fields.length) return [];
    const maxValuesPerQuery = Math.max(1, Math.floor(30 / fields.length));
    const rows = [];
    for (let index = 0; index < distinctValues.length; index += maxValuesPerQuery) {
      const values = distinctValues.slice(index, index + maxValuesPerQuery);
      const filters = fields.map((field) => values.length === 1
        ? { field, op: '==', value: values[0] }
        : { field, op: 'in', value: values });
      rows.push(...await queryRows(env, collection, {
        filters,
        filterJoin: 'OR',
        limit,
        ...(scopePath ? { scopePath } : {})
      }));
    }
    return uniqueIdentityRows(rows);
  };

  const applicationReferenceFields = [
    'ApplicationReference', 'applicationReference',
    'ApplicationID', 'applicationId',
    'AdmissionNo', 'admissionNo', 'AdmissionNumber',
    'AccountRef', 'accountRef'
  ];
  const findTargetApplication = async () => {
    if (!targetReference) return null;
    const targetCandidates = await queryByFields(
      'applications',
      applicationReferenceFields,
      [targetReference, targetReference.toUpperCase(), targetReference.toLowerCase()],
      20,
      targetApplicationScopePath
    );
    const matches = targetCandidates.filter((row) => (
      applicationUploadReferenceMatches(row, targetReference) &&
      applicationUploadEmailMatches(row, email) &&
      applicationUploadScopeMatches(row, targetApplicationScopePath)
    ));
    if (!targetApplicationScopePath && matches.length !== 1) return null;
    return matches[0] || null;
  };
  const studentReferenceFields = [
    'ApplicationReference', 'applicationReference',
    'ApplicationID', 'applicationId',
    'AdmissionNo', 'admissionNo', 'AdmissionNumber',
    'AccountRef', 'accountRef'
  ];
  const findTargetStudent = async () => {
    if (!targetReference) return null;
    const candidates = await queryByFields(
      'students',
      studentReferenceFields,
      [targetReference, targetReference.toUpperCase(), targetReference.toLowerCase()],
      20,
      targetStudentScopePath
    );
    const matches = candidates.filter((row) => (
      applicationUploadReferenceMatches(row, targetReference) &&
      applicationUploadEmailMatches(row, email)
    ));
    if (!targetStudentScopePath && matches.length !== 1) return null;
    return matches[0] || null;
  };
  const uploadTargetForStudent = async (student) => {
    if (!student) return null;
    const applicationScopePath = admissionApplicationScopePath(student.__scopePath);
    const studentScopePath = admissionStudentScopePath(student.__scopePath);
    if (clean(student.__scopePath) && (!applicationScopePath || !studentScopePath)) return null;
    const studentReferences = identityValues(student, studentReferenceFields);
    const linkedApplications = await queryByFields(
      'applications',
      applicationReferenceFields,
      studentReferences.flatMap((reference) => [reference, reference.toUpperCase(), reference.toLowerCase()]),
      20,
      applicationScopePath
    );
    return linkedUploadApplication(linkedApplications, student, {
      email,
      scopePath: applicationScopePath
    }) || importedStudentUploadTarget(student);
  };
  if (options.authenticated === true) {
    if (targetReference) {
      const targetApplication = await findTargetApplication();
      if (targetApplication) return targetApplication;
      return uploadTargetForStudent(await findTargetStudent());
    }
    const authenticatedApplications = await queryByFields('applications', [
      'VerificationEmail', 'verificationEmail',
      'ParentEmail', 'parentEmail',
      'Email', 'email'
    ], [email, email.toUpperCase()], 20);
    const ownedApplications = uniqueIdentityRows(authenticatedApplications)
      .filter((row) => applicationUploadEmailMatches(row, email));
    if (ownedApplications.length > 1) {
      throw uploadError(
        'This parent account is linked to more than one child. Open the parent dashboard, select the child, and upload the document there.',
        409,
        'UPLOAD_CHILD_SELECTION_REQUIRED'
      );
    }
    if (ownedApplications[0]) return ownedApplications[0];
    const authenticatedStudents = await queryByFields('students', [
      'ParentEmail', 'parentEmail',
      'VerificationEmail', 'verificationEmail',
      'Email', 'email',
      'FatherEmail', 'fatherEmail',
      'MotherEmail', 'motherEmail',
      'GuardianEmail', 'guardianEmail'
    ], [email, email.toUpperCase()], 20);
    const ownedStudents = uniqueIdentityRows(authenticatedStudents)
      .filter((row) => applicationUploadEmailMatches(row, email));
    if (ownedStudents.length > 1) {
      throw uploadError(
        'This parent account is linked to more than one child. Open the parent dashboard, select the child, and upload the document there.',
        409,
        'UPLOAD_CHILD_SELECTION_REQUIRED'
      );
    }
    return uploadTargetForStudent(ownedStudents[0]);
  }

  const normalizedCode = clean(code).toUpperCase();
  const queriedApplications = await queryByFields(
    'applications',
    ['VerificationCode', 'verificationCode'],
    [normalizedCode, normalizedCode.toLowerCase()]
  );
  const authenticatedApplications = queriedApplications
    .filter((row) => applicationUploadIdentityMatches(row, email, code));
  if (!targetReference && authenticatedApplications.length > 1) {
    throw uploadError(
      'These credentials are linked to more than one child. Open the parent dashboard, select the child, and upload the document there.',
      409,
      'UPLOAD_CHILD_SELECTION_REQUIRED'
    );
  }
  const authenticatedApplication = authenticatedApplications[0] || null;

  if (authenticatedApplication && !targetReference) return authenticatedApplication;
  let student = null;
  if (!authenticatedApplication) {
    const queriedStudents = await queryByFields('students', [
      'ParentLoginCode', 'parentLoginCode',
      'VerificationCode', 'verificationCode',
      'LoginCode', 'loginCode'
    ], [normalizedCode, normalizedCode.toLowerCase()]);
    const authenticatedStudents = queriedStudents
      .filter((row) => studentUploadIdentityMatches(row, email, code));
    if (!targetReference && authenticatedStudents.length > 1) {
      throw uploadError(
        'These credentials are linked to more than one child. Open the parent dashboard, select the child, and upload the document there.',
        409,
        'UPLOAD_CHILD_SELECTION_REQUIRED'
      );
    }
    student = authenticatedStudents[0] || null;
  }
  if (targetReference && (authenticatedApplication || student)) {
    if (targetApplicationScopePath && authenticatedApplication &&
      applicationUploadReferenceMatches(authenticatedApplication, targetReference)
      && applicationUploadScopeMatches(authenticatedApplication, targetApplicationScopePath)) {
      return authenticatedApplication;
    }
    if (authenticatedApplication) return findTargetApplication();
    if (applicationUploadReferenceMatches(student, targetReference)) {
      return uploadTargetForStudent(student);
    }
    return null;
  }
  if (!student) return null;
  return uploadTargetForStudent(student);
}

async function enabledDocumentFields(env) {
  const settings = await getDocument(env, 'settings', 'admissionDocuments').catch(() => null);
  const enabled = settings && settings.Enabled && typeof settings.Enabled === 'object' ? settings.Enabled : {};
  return DOCUMENT_FIELDS.filter((item) => enabled[item.key] !== false);
}

async function saveFirestoreDocumentMetadata(env, app, definition, file, url, replaceExisting, operationId) {
  const now = new Date().toISOString();
  const targetCollection = uploadTargetCollection(app);
  const reference = clean(pick(app, [
    'ApplicationReference', 'applicationReference',
    'ApplicationID', 'applicationId',
    'AdmissionNo', 'admissionNo', 'AdmissionNumber',
    'AccountRef', 'accountRef', '__id'
  ]));
  if (!reference) throw new Error('The student or application record has no stable reference.');
  const previousUrl = documentUrl(app, definition.key);
  const documents = app.documents && typeof app.documents === 'object' ? { ...app.documents } : {};
  const currentEntry = documentEntry(app, definition.key);
  if (clean(currentEntry.uploadOperationId) === clean(operationId) && clean(currentEntry.url) === clean(url)) {
    return {
      application: app,
      previousUrl: clean(currentEntry.previousUrl),
      alreadySaved: true
    };
  }
  documents[definition.key] = {
    type: definition.key,
    label: definition.label,
    status: replaceExisting && previousUrl ? 'Replaced' : 'Uploaded',
    fileName: file.fileName,
    mimeType: file.mimeType,
    url,
    previousUrl,
    uploadedAt: now,
    uploadedBy: 'Parent',
    storage: 'Cloudflare R2',
    uploadOperationId: clean(operationId)
  };
  const next = {
    ...app,
    documents,
    [`Doc${definition.key}`]: 'YES',
    [`Doc${definition.key}Url`]: url,
    IntelligenceUpdatedBy: 'Parent Upload',
    IntelligenceUpdatedAt: now,
    UpdatedAt: now
  };
  delete next.__uploadCollection;
  const enabledFields = await enabledDocumentFields(env);
  const completed = enabledFields.filter((item) => documentUploaded(next, item.key)).length;
  next.DocumentsCompletion = `${enabledFields.length ? Math.round((completed / enabledFields.length) * 100) : 100}%`;
  next.MissingDocuments = enabledFields.filter((item) => !documentUploaded(next, item.key)).map((item) => item.label).join(', ');
  const historyLine = [now, definition.label, replaceExisting && previousUrl ? 'Replaced' : 'Uploaded', file.fileName, url,
    previousUrl ? `Previous: ${previousUrl}` : ''].filter(Boolean).join(' | ');
  next.DocumentUploadHistory = clean(app.DocumentUploadHistory) ? `${clean(app.DocumentUploadHistory)}\n${historyLine}` : historyLine;
  delete next.__id;
  delete next.__name;
  await upsertSchoolDocument(env, targetCollection, safeDocumentId(reference), next);
  return { application: next, previousUrl };
}

export async function onRequestPost(context) {
  let idempotency = null;
  let storageAttemptStarted = false;
  let storageOutcomeRecorded = false;
  try {
    const { request, env } = context;
    const body = await readJsonBody(request, { maxBytes: 12 * 1024 * 1024 });

    const session = await readParentSession(env, request);
    const email = String(session?.email || body.email || '').trim().toLowerCase();
    const code = String(body.code || '').trim();
    const targetApplicationReference = clean(
      body.applicationReference
      || body.targetApplicationReference
      || body.accountRef
    );
    const documentType = String(body.documentType || '').trim();
    let fileName = String(body.fileName || '').trim();
    let mimeType = String(body.mimeType || 'application/octet-stream').trim();
    const fileBase64 = String(body.fileBase64 || '').trim();
    const thumbnailBase64 = String(body.thumbnailBase64 || '').trim();
    let thumbnailMimeType = String(body.thumbnailMimeType || 'image/jpeg').trim();
    const replaceExisting = Boolean(body.replaceExisting);

    if (!email || (!session && !code)) {
      return Response.json({ ok: false, message: 'Email and password or verification code are required.' }, { status: 400 });
    }
    if (!documentType) {
      return Response.json({ ok: false, message: 'Select the document you are uploading.' }, { status: 400 });
    }
    if (!fileName || !fileBase64) {
      return Response.json({ ok: false, message: 'Choose a file to upload.' }, { status: 400 });
    }
    const base64Limit = Math.ceil((8 * 1024 * 1024) / 3) * 4 + 4;
    if (fileBase64.length > base64Limit) {
      return Response.json({ ok: false, message: 'The selected file exceeds the 8 MB upload limit.' }, {
        status: 413,
        headers: { 'Cache-Control': 'no-store' }
      });
    }
    if (thumbnailBase64.length > 400000) {
      return Response.json({ ok: false, message: 'The image preview is too large.' }, {
        status: 413,
        headers: { 'Cache-Control': 'no-store' }
      });
    }
    await verifyTurnstile(env, request, body, 'upload_document');
    requireFirestoreEnv(env);
    const definition = documentDefinition(documentType);
    if (!definition) {
      return Response.json({ ok: false, message: `Invalid document type: ${documentType}` }, { status: 400 });
    }
    const enabledFields = await enabledDocumentFields(env);
    if (!enabledFields.some((item) => item.key === definition.key)) {
      return Response.json({ ok: false, message: `${definition.label} is not currently requested by the school.` }, { status: 409 });
    }
    try {
      const validatedFile = validateAdmissionDocumentFile({
        fileName,
        fileBase64,
        documentType: definition.key
      });
      fileName = validatedFile.fileName;
      mimeType = validatedFile.mimeType;
      if (thumbnailBase64) {
        if (definition.key !== 'PassportPhotograph') {
          throw new Error('Image previews are accepted only with passport photographs.');
        }
        thumbnailMimeType = validateAdmissionThumbnail(thumbnailBase64).mimeType;
      }
    } catch (error) {
      throw uploadError(error?.message || 'The uploaded file is invalid.', 400, 'INVALID_DOCUMENT_FILE');
    }
    const storedPassword = session
      ? { configured: false, valid: false }
      : await verifyStoredParentPassword(env, email, code);
    // This public form deliberately accepts either the admission verification
    // code or the newer parent-dashboard password.  A parent who has already
    // configured a password must not lose the ability to use the verification
    // code printed for a specific application.  Only a valid stored password
    // widens lookup to the parent's authenticated records; otherwise the
    // application/student identity matcher still verifies the supplied code.
    const firestoreApp = await findFirestoreApplication(env, email, code, {
      targetReference: targetApplicationReference,
      targetScopePath: body.scopePath || body.ScopePath,
      authenticated: Boolean(session || storedPassword.valid)
    });
    if (!firestoreApp) {
      return Response.json({
        ok: false,
        message: 'No student or application matched that email and verification code, parent login code, or password.'
      }, { status: 404 });
    }
    auditVerifiedParent(context, email, firestoreApp.BranchId);
    const targetCollection = uploadTargetCollection(firestoreApp);
    if (targetCollection === 'applications' && firestoreApp.AdmissionDetailsRemovedAt) {
      throw uploadError('This application is retained as admission history. Contact the school before uploading replacement documents.', 409, 'ADMISSION_HISTORY_READ_ONLY');
    }
    const applicationReference = clean(pick(firestoreApp, [
      'ApplicationReference', 'applicationReference',
      'ApplicationID', 'applicationId',
      'AdmissionNo', 'admissionNo', 'AdmissionNumber',
      'AccountRef', 'accountRef', '__id'
    ]));
    if (!applicationReference) {
      throw uploadError('The student or application record has no stable reference.', 500, 'APPLICATION_REFERENCE_MISSING');
    }
    const applicationScopePath = targetCollection === 'students'
      ? (admissionStudentScopePath(firestoreApp.__scopePath) || 'students')
      : (admissionApplicationScopePath(firestoreApp.__scopePath) || 'applications');
    const [fileDigest, thumbnailDigest, applicationScopeDigest] = await Promise.all([
      sha256(fileBase64),
      thumbnailBase64 ? sha256(thumbnailBase64) : Promise.resolve(''),
      sha256(applicationScopePath)
    ]);
    idempotency = await beginIdempotentRequest(env, request, body, {
      scope: `upload-${definition.key}`,
      actor: `${email}:${applicationReference}:${applicationScopeDigest.slice(0, 32)}`,
      ttlMinutes: 7 * 24 * 60,
      leaseMinutes: 15,
      fingerprintPayload: {
        email,
        applicationReference,
        applicationScopePath,
        targetCollection,
        documentType: definition.key,
        fileName,
        mimeType,
        fileDigest,
        thumbnailDigest,
        replaceExisting
      }
    });
    if (idempotency.replay) {
      if (idempotency.uncertain && idempotency.documentId) {
        const durableOperation = await getDocument(
          env,
          UPLOAD_OPERATION_COLLECTION,
          idempotency.documentId
        ).catch(() => null);
        const operationMatches = durableOperation
          && clean(durableOperation.ApplicationReference) === applicationReference
          && lower(durableOperation.ApplicationScopePath) === lower(applicationScopePath)
          && clean(durableOperation.DocumentType) === definition.key
          && clean(durableOperation.FileDigest) === fileDigest;
        if (operationMatches && ['completed', 'metadatasaved'].includes(uploadOperationState(durableOperation))) {
          const reconciledResult = completedUploadResult(durableOperation, definition, applicationReference);
          if (reconciledResult) {
            return Response.json(reconciledResult, {
              headers: {
                'Cache-Control': 'no-store',
                'Idempotency-Replayed': 'true',
                'Idempotency-Reconciled': 'true'
              }
            });
          }
        }
      }
      return Response.json(idempotency.response, {
        status: idempotency.status || (idempotency.response?.ok === false ? 409 : 200),
        headers: { 'Cache-Control': 'no-store', 'Idempotency-Replayed': 'true' }
      });
    }
    if (!idempotency.enabled) {
      throw uploadError(
        'An Idempotency-Key header is required for document uploads.',
        400,
        'IDEMPOTENCY_KEY_REQUIRED'
      );
    }

    const operationId = idempotency.documentId;
    let operation = await loadUploadOperation(env, operationId, {
      RequestFingerprint: idempotency.fingerprint,
      ApplicationReference: applicationReference,
      ApplicationScopePath: applicationScopePath,
      TargetCollection: targetCollection,
      DocumentType: definition.key,
      FileDigest: fileDigest,
      FileName: fileName,
      MimeType: mimeType,
      ReplaceExisting: replaceExisting
    });
    let operationState = uploadOperationState(operation);
    if (['completed', 'metadatasaved'].includes(operationState)) {
      const replayResult = completedUploadResult(operation, definition, applicationReference);
      if (!replayResult) {
        throw uploadError(
          'The upload metadata is marked as saved, but its durable result is incomplete. Admissions must reconcile this operation.',
          503,
          'UPLOAD_RECONCILIATION_REQUIRED',
          { outcomeUncertain: true }
        );
      }
      try {
        await completeIdempotentRequest(env, idempotency, replayResult, 200);
        await updateUploadOperation(env, operationId, {
          Status: 'Completed',
          IdempotencyState: 'Completed',
          CompletedAt: new Date().toISOString()
        }).catch(() => null);
      } catch {
        await updateUploadOperation(env, operationId, {
          IdempotencyState: 'FinalizationPending'
        }).catch(() => null);
        await releaseIdempotentRequest(env, idempotency);
      }
      return Response.json(replayResult, {
        headers: { 'Cache-Control': 'no-store', 'Idempotency-Replayed': 'true' }
      });
    }
    if (canResumeSavedUploadOperation(operation, firestoreApp, definition.key)) {
      operation = await updateUploadOperation(env, operationId, {
        Status: 'StorageSaved',
        StorageState: 'Saved',
        MetadataState: 'Pending',
        ManualReconciliationRequired: false,
        MetadataConflictReason: '',
        RecoveredAt: new Date().toISOString()
      });
      operationState = uploadOperationState(operation);
    }
    if (operationState === 'uploading' && clean(operation.StorageState)) {
      operation = await updateUploadOperation(env, operationId, {
        Status: 'Prepared',
        StorageState: 'Retryable',
        OutcomeUncertain: false,
        RecoveredAt: new Date().toISOString()
      });
      operationState = uploadOperationState(operation);
    }
    if (['uploading', 'uploaduncertain', 'uncertain', 'metadataconflict'].includes(operationState)) {
      throw uploadError(
        'A retired document-storage operation is incomplete and requires Admissions reconciliation before it can continue.',
        503,
        'DOCUMENT_UPLOAD_OUTCOME_UNCERTAIN',
        {
          outcomeUncertain: true,
          uncertaintyReason: clean(operation.UncertaintyReason || operation.MetadataConflictReason)
        }
      );
    }
    if (!['prepared', 'storagesaved', 'drivesaved'].includes(operationState)) {
      throw uploadError(
        `The durable upload operation is in the unresolved "${clean(operation.Status) || 'unknown'}" state. Automatic re-upload is suppressed.`,
        503,
        'UPLOAD_OPERATION_UNRESOLVED',
        {
          outcomeUncertain: true,
          uncertaintyReason: clean(operation.UncertaintyReason || operation.MetadataConflictReason)
        }
      );
    }

    let savedDocumentUrl = '';
    const existingUrl = documentUrl(firestoreApp, definition.key);
    if (['storagesaved', 'drivesaved'].includes(operationState)) {
      savedDocumentUrl = clean(operation.DocumentUrl);
      if (!savedDocumentUrl) {
        throw uploadError(
          'Document storage is marked as saved, but no durable R2 reference is available. Admissions must reconcile this operation.',
          503,
          'DOCUMENT_UPLOAD_RECONCILIATION_REQUIRED',
          { outcomeUncertain: true }
        );
      }
      storageOutcomeRecorded = true;
    } else {
      if ((existingUrl || documentUploaded(firestoreApp, definition.key)) && !replaceExisting) {
        throw uploadError(
          `${definition.label} has already been uploaded. Choose replace if Admissions Office asked you to send a newer copy.`,
          409,
          'DOCUMENT_ALREADY_UPLOADED'
        );
      }
      const storage = await resolveDocumentStorage(env);
      if (!storage.configured) {
        throw uploadError(
          'Database student/application lookup succeeded, but Cloudflare R2 document storage is not connected.',
          503,
          'DOCUMENT_STORAGE_NOT_CONFIGURED'
        );
      }
      const attemptId = crypto.randomUUID();
      const attempt = Math.max(0, Number(operation.Attempt || 0)) + 1;
      operation = await updateUploadOperation(env, operationId, {
        Status: 'Uploading',
        StorageState: 'RequestStarted',
        Attempt: attempt,
        AttemptId: attemptId,
        UploadStartedAt: new Date().toISOString(),
        OutcomeUncertain: false
      });
      operationState = uploadOperationState(operation);

      storageAttemptStarted = true;
      try {
        const scopeMatch = /^schoolBranches\/([^/]+)\/sections\/(primary|secondary)\//i.exec(applicationScopePath);
        const stored = await putStoredDocument(env, {
          category: 'admissions',
          branchId: scopeMatch?.[1] || firestoreApp.BranchId || 'main',
          schoolSection: scopeMatch?.[2] || firestoreApp.SchoolSection || 'all',
          ownerId: applicationReference,
          documentType: definition.key,
          fileName,
          mimeType,
          fileBase64,
          operationId,
          customMetadata: {
            requestFingerprint: idempotency.fingerprint,
            uploadedBy: 'parent'
          }
        });
        savedDocumentUrl = stored.documentUrl;
        operation = await updateUploadOperation(env, operationId, {
          Status: 'StorageSaved',
          StorageState: 'Saved',
          DocumentUrl: savedDocumentUrl,
          StorageEtag: stored.etag,
          StorageSize: stored.size,
          StorageSavedAt: stored.uploadedAt,
          OutcomeUncertain: false
        });
        operationState = uploadOperationState(operation);
        storageOutcomeRecorded = true;
      } catch (error) {
        const storageMessage = clean(error?.message || error).slice(0, 500);
        await updateUploadOperation(env, operationId, {
          Status: 'Prepared',
          StorageState: 'Retryable',
          OutcomeUncertain: false,
          LastStorageError: storageMessage,
          LastRejectedAt: new Date().toISOString()
        }).catch(() => null);
        storageOutcomeRecorded = true;
        throw error;
      }
    }

    const latestApplication = await findFirestoreApplication(env, email, code, {
      targetReference: applicationReference,
      targetScopePath: applicationScopePath,
      authenticated: true
    });
    if (!latestApplication) {
      throw uploadError(
        'The student or application record disappeared after R2 saved the file. Admissions must reconcile the saved file.',
        503,
        'UPLOAD_METADATA_TARGET_MISSING'
      );
    }
    const latestEntry = documentEntry(latestApplication, definition.key);
    const latestUrl = documentUrl(latestApplication, definition.key);
    const metadataAlreadySaved = clean(latestEntry.uploadOperationId) === operationId
      && clean(latestEntry.url) === savedDocumentUrl;
    if (!metadataAlreadySaved && !replaceExisting && latestUrl && latestUrl !== savedDocumentUrl) {
      const conflictReason = `${definition.label} was updated by another upload before this R2 result could be attached.`;
      await updateUploadOperation(env, operationId, {
        Status: 'MetadataConflict',
        StorageState: 'Saved',
        MetadataState: 'Conflict',
        DocumentUrl: savedDocumentUrl,
        ManualReconciliationRequired: true,
        MetadataConflictReason: conflictReason
      }).catch(() => null);
      throw uploadError(
        `${conflictReason} Automatic overwrite is suppressed; Admissions must reconcile the saved R2 object.`,
        503,
        'UPLOAD_METADATA_CONFLICT'
      );
    }

    const saved = await saveFirestoreDocumentMetadata(
      env,
      latestApplication,
      definition,
      { fileName, mimeType },
      savedDocumentUrl,
      replaceExisting,
      operationId
    );
    if (replaceExisting && saved.previousUrl && saved.previousUrl !== savedDocumentUrl) {
      await deleteStoredDocument(env, saved.previousUrl).catch(() => null);
    }
    if (definition.key === 'PassportPhotograph' && thumbnailBase64 && thumbnailBase64.length <= 400000) {
      const thumbnailDocumentId = await admissionThumbnailDocumentId(
        applicationReference,
        applicationScopePath
      );
      await upsertDocument(env, 'applicationPassportThumbnails', thumbnailDocumentId, {
        ApplicationReference: applicationReference,
        ApplicationScopePath: admissionApplicationScopePath(applicationScopePath) || 'applications',
        TargetCollection: targetCollection,
        TargetScopePath: applicationScopePath,
        MimeType: thumbnailMimeType.toLowerCase().startsWith('image/') ? thumbnailMimeType : 'image/jpeg',
        FileBase64: thumbnailBase64,
        UploadOperationId: operationId,
        UpdatedAt: new Date().toISOString()
      }).catch(() => null);
    }
    const result = {
      ok: true,
      code: replaceExisting && saved.previousUrl ? 'DOCUMENT_REPLACED' : 'DOCUMENT_UPLOADED',
      message: `${definition.label}${replaceExisting && saved.previousUrl ? ' replaced successfully.' : ' uploaded successfully.'}`,
      documentUrl: savedDocumentUrl,
      previousDocumentUrl: saved.previousUrl,
      applicationReference,
      targetCollection,
      targetScopePath: applicationScopePath,
      backend: 'firestore'
    };
    await updateUploadOperation(env, operationId, {
      Status: 'MetadataSaved',
      StorageState: 'Saved',
      MetadataState: 'Saved',
      DocumentUrl: savedDocumentUrl,
      PreviousDocumentUrl: clean(saved.previousUrl),
      Result: result,
      MetadataSavedAt: new Date().toISOString(),
      OutcomeUncertain: false
    });
    try {
      await completeIdempotentRequest(env, idempotency, result, 200);
      await updateUploadOperation(env, operationId, {
        Status: 'Completed',
        IdempotencyState: 'Completed',
        CompletedAt: new Date().toISOString()
      }).catch(() => null);
    } catch {
      await updateUploadOperation(env, operationId, {
        IdempotencyState: 'FinalizationPending'
      }).catch(() => null);
      await releaseIdempotentRequest(env, idempotency);
    }
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (caught) {
    const err = caught instanceof Error ? caught : uploadError(clean(caught) || 'The document upload failed.');
    if (idempotency?.owner) {
      if (err?.outcomeUncertain === true || (storageAttemptStarted && !storageOutcomeRecorded)) {
        err.outcomeUncertain = true;
        await failIdempotentRequest(context.env, idempotency, err);
      } else {
        await releaseIdempotentRequest(context.env, idempotency);
      }
    }
    return Response.json({
      ok: false,
      code: clean(err?.code),
      message: err.message || String(err),
      outcomeUncertain: err?.outcomeUncertain === true,
      uploadOperationId: clean(idempotency?.documentId)
    }, {
      status: err.status || 500,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
}
