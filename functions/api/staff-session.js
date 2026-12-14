import {
  authenticateStaff,
  clearLegacyStaffSessionCookie,
  clearStaffApprovalProofCookie,
  clearStaffSessionCookie,
  createStaffSession,
  finalizeStaffAuthentication,
  findStaffUserRecord,
  readStaffSession,
  staffSessionCookie,
  staffSessionTiming,
  STAFF_SESSION_IDLE_SECONDS,
  staffAccessFor,
  staffUserForAccess,
  staffUserForRequest,
  verifyStaffApprovalPassword
} from '../lib/staff-auth.js';
import { batchCommitLiteralDocuments, requireFirestoreEnv, upsertDocument } from '../lib/firestore.js';
import { beginStaffAccountChange, commitStaffAccountChanges, staffAccountCondition, staffAccountWrite } from '../lib/staff-account-integrity.js';
import { hashStaffPassword } from '../lib/staff-auth.js';
import {
  checkStaffLoginAllowed,
  clearStaffLoginFailures,
  recordStaffLoginFailure
} from '../lib/login-protection.js';
import { beginStaffMfaLogin } from '../lib/staff-mfa.js';
import { readJsonBody } from '../lib/request-security.js';
import { loadOrganizationNameProfile } from '../lib/organization-name-format.js';
import { formatPersonName } from '../lib/person-name-format.js';
import { loadStaffProfileImage } from '../lib/staff-profile-image.js';
import { externalAuditAccessExpired } from '../lib/external-audit.js';
import { withStaffEmployment } from '../lib/staff-employment.js';
import { normalizeRecoveryEmail } from '../lib/staff-password-recovery.js';
export { staffProfileImageIds } from '../lib/staff-profile-image.js';

function response(data, status = 200, cookies = [], extraHeaders = {}) {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  Object.entries(extraHeaders || {}).forEach(([key, value]) => headers.set(key, String(value)));
  const values = Array.isArray(cookies) ? cookies : [cookies];
  values.filter(Boolean).forEach((cookie) => headers.append('Set-Cookie', cookie));
  return Response.json(data, { status, headers });
}

function profilePhoto(value) {
  const photo = String(value || '').trim();
  if (!photo) return '';
  if (photo.length > 350000 || !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(photo)) {
    const err = new Error('Choose a valid PNG, JPG or WebP profile picture.');
    err.status = 400;
    throw err;
  }
  return photo;
}

function clean(value) {
  return String(value ?? '').trim();
}

function lower(value) {
  return clean(value).toLowerCase();
}

export function sessionStaffDisplayName(record = {}, profile = {}, fallback = '') {
  return formatPersonName(record, profile, fallback);
}

function publicSessionError(error) {
  if (clean(error?.code) === 'FIRESTORE_QUOTA_EXHAUSTED'
    || clean(error?.upstreamCode).toUpperCase() === 'RESOURCE_EXHAUSTED'
    || /quota|resource exhausted/i.test(clean(error?.message))) {
    return 'The database temporarily refused this request because a resource limit was reached. This is not necessarily the daily read quota. Please try again shortly.';
  }
  return error?.message || String(error);
}

function safeStaffId(value) {
  return lower(value).replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
}

function environmentAdminProfile(env, sessionUser) {
  const configuredUsername = clean(env.ADMIN_WEB_USERNAME || 'admin');
  if (sessionUser.role !== 'Super Admin' || lower(sessionUser.username) !== lower(configuredUsername)) return null;
  const createdAt = new Date().toISOString();
  return {
    __id: safeStaffId(configuredUsername),
    Username: configuredUsername,
    UsernameKey: lower(configuredUsername),
    LoginUsername: configuredUsername,
    LoginUsernameKey: lower(configuredUsername),
    DisplayName: clean(sessionUser.displayName || env.ADMIN_WEB_DISPLAY_NAME || 'Super Admin'),
    Role: 'Super Admin',
    Department: clean(sessionUser.department),
    BranchId: clean(sessionUser.branchId),
    SchoolSectionAccess: clean(sessionUser.schoolSectionAccess || 'All'),
    ApprovalEnabled: true,
    Active: true,
    MustChangePassword: false,
    CreatedAt: createdAt,
    CreatedBy: 'Cloudflare Environment Admin'
  };
}

function isActiveStaffRecord(record) {
  return !['no', 'false', '0', 'inactive', 'disabled'].includes(lower(record?.Active ?? true));
}

function authoritativeSessionUser(record, sessionUser, profilePhotoUrl = '', schoolProfile = {}) {
  const role = clean(record.Role || sessionUser.role) || 'Front Desk';
  const inferredDepartment = {
    'Tuck Shop User': 'Tuck Shop',
    'Clinic User': 'Clinic',
    'Kitchen User': 'Kitchen',
    'Store User': 'Organisation Store',
    'Restaurant User': 'Restaurant'
  }[role] || '';
  const list = (value) => Array.isArray(value)
    ? value.map(clean).filter(Boolean)
    : clean(value).split(',').map(clean).filter(Boolean);
  return {
    authEpoch: clean(sessionUser.authEpoch ?? record.PasswordRecoveryEpoch),
    username: clean(record.Username || record.__id || sessionUser.username),
    loginUsername: clean(record.LoginUsername || sessionUser.loginUsername || record.Username || sessionUser.username),
    recoveryEmail: clean(record.RecoveryEmail),
    displayName: sessionStaffDisplayName(
      record,
      schoolProfile,
      record.DisplayName || sessionUser.displayName || record.Username || sessionUser.username
    ),
    firstName: clean(record.FirstName || record.firstName),
    middleName: clean(record.MiddleName || record.middleName),
    surname: clean(record.Surname || record.surname || record.LastName || record.lastName),
    nameFormat: clean(schoolProfile.NameFormat || schoolProfile.nameFormat) || 'Surname, first name, middle name',
    profilePhotoUrl: clean(profilePhotoUrl || record.ProfilePhotoDataUrl || sessionUser.profilePhotoUrl),
    role,
    department: clean(record.Department || sessionUser.department || inferredDepartment),
    branchId: clean(record.BranchId ?? sessionUser.branchId),
    ...(Array.isArray(record.BranchIds) ? {assignedBranchIds:record.BranchIds,branchAccess:record.BranchAccess || 'selected'} : {}),
    auditDateFrom: clean(record.AuditDateFrom),
    auditDateTo: clean(record.AuditDateTo),
    auditExpiresAt: clean(record.AuditExpiresAt),
    schoolSectionAccess: clean(record.SchoolSectionAccess || sessionUser.schoolSectionAccess) || 'All',
    approvalEnabled: !['no', 'false', '0', ''].includes(lower(record.ApprovalEnabled ?? sessionUser.approvalEnabled ?? false)),
    approvalMaxAmount: Number(record.ApprovalMaxAmount || sessionUser.approvalMaxAmount || 0) || 0,
    approvalAccounts: list(record.ApprovalAccounts ?? sessionUser.approvalAccounts),
    biometricLookupEnabled: !['no', 'false', '0', ''].includes(
      lower(record.BiometricLookupEnabled ?? sessionUser.biometricLookupEnabled ?? false)
    ),
    tabAccess: list(record.TabAccess ?? sessionUser.tabAccess),
    mustChangePassword: record.MustChangePassword === undefined
      ? Boolean(sessionUser.mustChangePassword)
      : !['no', 'false', '0'].includes(lower(record.MustChangePassword))
  };
}

export async function onRequestGet(context) {
  try {
    const sessionUser = await readStaffSession(context.env, context.request);
    if (!sessionUser) {
      return response({ ok: true, authenticated: false, user: null });
    }
    const stored = await findStaffUserRecord(context.env, sessionUser.username);
    const authoritativeRecord = stored || environmentAdminProfile(context.env, sessionUser);
    if (!authoritativeRecord || !isActiveStaffRecord(authoritativeRecord)) {
      const error = new Error('This staff account has been disabled or deleted.');
      error.status = 401;
      throw error;
    }
    if (clean(authoritativeRecord.Role) === 'External Auditor' && externalAuditAccessExpired(authoritativeRecord)) {
      const error = new Error('This external auditor access has expired. Contact an administrator.');
      error.status = 401;
      throw error;
    }
    const [profileImage, schoolProfile] = await Promise.all([
      loadStaffProfileImage(context.env, authoritativeRecord, sessionUser),
      loadOrganizationNameProfile(context.env)
    ]);
    const user = authoritativeSessionUser(
      authoritativeRecord,
      sessionUser,
      profileImage?.ProfilePhotoDataUrl,
      schoolProfile || {}
    );
    const scopedUser = user ? await staffUserForRequest(context.env, user, context.request) : null;
    // Employment is display-only. Do not feed HR department/status back into
    // authorization, login identity, branch or approval permissions.
    if (scopedUser && stored && new URL(context.request.url).searchParams.get('employment') === '1') {
      const [linked] = await withStaffEmployment(context.env, [stored]);
      scopedUser.employment = linked.Employment;
      scopedUser.position = linked.Position;
    }
    return response({
      ok: true,
      authenticated: Boolean(user),
      user: scopedUser,
      session: staffSessionTiming(sessionUser)
    });
  } catch (err) {
    const status = err.status || 500;
    const cookies = status === 401
      ? [clearStaffSessionCookie(), clearLegacyStaffSessionCookie(), clearStaffApprovalProofCookie()]
      : [];
    return response({ ok: false, authenticated: false, message: publicSessionError(err) }, status, cookies);
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await readJsonBody(request, { maxBytes: 512 * 1024 });
    const action = String(body.action || body.Action || 'login').trim().toLowerCase();
    if (action === 'logout') {
      return response(
        { ok: true, authenticated: false, message: 'Signed out. You can sign in again at any time.' },
        200,
        [clearStaffSessionCookie(), clearLegacyStaffSessionCookie(), clearStaffApprovalProofCookie()]
      );
    }
    requireFirestoreEnv(env);
    if (action === 'activity') {
      // Only explicit user interaction calls this endpoint. Ordinary reads,
      // polling and session restoration must never extend an idle session.
      const sessionUser = await readStaffSession(env, request);
      if (!sessionUser) return response({ ok: false, message: 'Your staff session has expired. Please sign in again.' }, 401);
      const age = body.activityAgeMs;
      if (typeof age !== 'number' || !Number.isFinite(age) || age < 0 || age >= STAFF_SESSION_IDLE_SECONDS * 1000) {
        return response({ ok: false, message: 'A recent user interaction is required to renew this session.' }, 400);
      }
      const existing = await findStaffUserRecord(env, sessionUser.username) || environmentAdminProfile(env, sessionUser);
      if (!existing || !isActiveStaffRecord(existing) || externalAuditAccessExpired(existing)) {
        return response({ ok: false, message: 'This staff account is no longer available. Please sign in again.' }, 401);
      }
      const now = Date.now();
      const activityAt = Math.floor(Math.min(now, Math.max(now - age, sessionUser.sessionLastActivityAt)) / 1000);
      const user = authoritativeSessionUser(existing, sessionUser);
      const sessionId = sessionUser.sessionId || crypto.randomUUID();
      const token = await createStaffSession(env, user, { activityAt, sessionId });
      return response({ ok: true, authenticated: true, sessionToken: token,
        session: { id: sessionId, expiresAt: (activityAt + STAFF_SESSION_IDLE_SECONDS) * 1000,
          lastActivityAt: activityAt * 1000, serverNow: Date.now(), idleSeconds: STAFF_SESSION_IDLE_SECONDS }
      }, 200, staffSessionCookie(token));
    }
    if (action === 'updateprofile') {
      const sessionUser = await readStaffSession(env, request);
      if (!sessionUser) return response({ ok: false, message: 'Your staff session has expired.' }, 401);
      const existing = await findStaffUserRecord(env, sessionUser.username)
        || environmentAdminProfile(env, sessionUser);
      if (!existing) return response({ ok: false, message: 'The database staff account was not found.' }, 404);
      if (['no', 'false', '0', 'inactive', 'disabled'].includes(String(existing.Active ?? 'YES').trim().toLowerCase())) {
        return response(
          { ok: false, message: 'This staff account has been disabled.' },
          401,
          [clearStaffSessionCookie(), clearLegacyStaffSessionCookie()]
        );
      }
      const firstName = clean(body.firstName ?? body.FirstName ?? existing.FirstName ?? existing.firstName);
      const middleName = clean(body.middleName ?? body.MiddleName ?? existing.MiddleName ?? existing.middleName);
      const surname = clean(body.surname ?? body.Surname ?? existing.Surname ?? existing.surname ?? existing.LastName ?? existing.lastName);
      if (!firstName || !surname) {
        return response({ ok: false, message: 'First name and surname are required. They are stored as identity fields and only their display order changes.' }, 400);
      }
      const schoolProfile = await loadOrganizationNameProfile(env);
      const displayName = sessionStaffDisplayName(
        { FirstName: firstName, MiddleName: middleName, Surname: surname },
        schoolProfile || {}
      );
      const updatedAt = new Date().toISOString();
      const photo = profilePhoto(body.profilePhotoDataUrl);
      const staffDocumentId = clean(existing.__id || safeStaffId(existing.Username || sessionUser.username));
      if (!staffDocumentId) return response({ ok: false, message: 'The staff profile identifier is invalid.' }, 400);
      const updated = {
        ...existing,
        DisplayName: displayName,
        FirstName: firstName,
        MiddleName: middleName,
        Surname: surname,
        ProfilePhotoDataUrl: '',
        UpdatedAt: updatedAt,
        UpdatedBy: sessionUser.username
      };
      delete updated.__id;
      delete updated.__name;
      await batchCommitLiteralDocuments(env, [
        {
          collectionPath: 'staffUsers',
          documentId: staffDocumentId,
          data: updated,
          ...staffAccountCondition(existing.__updateTime ? existing : null)
        },
        {
          collectionPath: 'staffProfileImages',
          documentId: staffDocumentId,
          data: {
            Username: clean(existing.Username || sessionUser.username),
            ProfilePhotoDataUrl: photo,
            UpdatedAt: updatedAt
          }
        }
      ]);
      const refreshedUser = authoritativeSessionUser(
        updated,
        { ...sessionUser, mustChangePassword: Boolean(sessionUser.mustChangePassword) },
        photo,
        schoolProfile || {}
      );
      const refreshedToken = await createStaffSession(env, refreshedUser);
      const access = await staffAccessFor(env, refreshedUser);
      return response({
        ok: true,
        authenticated: true,
        message: 'Profile updated.',
        sessionToken: refreshedToken,
        user: staffUserForAccess(refreshedUser, access)
      }, 200, staffSessionCookie(refreshedToken));
    }
    if (action === 'changepassword') {
      const sessionUser = await readStaffSession(env, request);
      if (!sessionUser) return response({ ok: false, message: 'Your staff session has expired.' }, 401);
      if (!sessionUser.mustChangePassword) {
        return response({ ok: false, message: 'Use Edit Profile to change your login details.' }, 403);
      }
      const password = String(body.password || '');
      if (password !== String(body.confirmPassword || '')) return response({ ok: false, message: 'Passwords do not match.' }, 400);
      if (password.length < 6) return response({ ok: false, message: 'Password must contain at least 6 characters.' }, 400);
      const existing = await findStaffUserRecord(env, sessionUser.username)
        || environmentAdminProfile(env, sessionUser);
      if (!existing) return response({ ok: false, message: 'The database staff account was not found.' }, 404);
      if (['no', 'false', '0', 'inactive', 'disabled'].includes(String(existing.Active ?? 'YES').trim().toLowerCase())) {
        return response(
          { ok: false, message: 'This staff account has been disabled.' },
          401,
          [clearStaffSessionCookie(), clearLegacyStaffSessionCookie()]
        );
      }
      const passwordFields = await hashStaffPassword(password);
      const [profileImage, schoolProfile] = await Promise.all([
        loadStaffProfileImage(env, existing, sessionUser),
        loadOrganizationNameProfile(env)
      ]);
      const updated = {
        ...existing,
        ...passwordFields,
        MustChangePassword: false,
        PasswordChangedAt: new Date().toISOString(),
        UpdatedAt: new Date().toISOString(),
        UpdatedBy: sessionUser.displayName || sessionUser.username
      };
      delete updated.__id;
      delete updated.__name;
      await upsertDocument(env, 'staffUsers', existing.__id, updated, staffAccountCondition(existing.__updateTime ? existing : null));
      const refreshedUser = authoritativeSessionUser(
        updated,
        { ...sessionUser, mustChangePassword: false },
        profileImage?.ProfilePhotoDataUrl,
        schoolProfile || {}
      );
      const refreshedToken = await createStaffSession(env, refreshedUser);
      const access = await staffAccessFor(env, refreshedUser);
      return response(
        { ok: true, authenticated: true, message: 'Password changed successfully.', sessionToken: refreshedToken, user: staffUserForAccess(refreshedUser, access) },
        200,
        staffSessionCookie(refreshedToken)
      );
    }
    if (action === 'updatelogindetails') {
      const sessionUser = await readStaffSession(env, request);
      if (!sessionUser) return response({ ok: false, message: 'Your staff session has expired.' }, 401);
      const state = await beginStaffAccountChange(env);
      const existing = await findStaffUserRecord(env, sessionUser.username)
        || environmentAdminProfile(env, sessionUser);
      if (!existing) return response({ ok: false, message: 'The database staff account was not found.' }, 404);
      if (!isActiveStaffRecord(existing)) {
        return response(
          { ok: false, message: 'This staff account has been disabled.' },
          401,
          [clearStaffSessionCookie(), clearLegacyStaffSessionCookie(), clearStaffApprovalProofCookie()]
        );
      }
      const currentPassword = String(body.currentPassword || '');
      if (!currentPassword || !(await verifyStaffApprovalPassword(env, sessionUser.username, currentPassword))) {
        return response({ ok: false, message: 'The current password is incorrect.' }, 401);
      }
      const loginUsername = clean(body.loginUsername);
      if (!/^[a-z0-9][a-z0-9._@-]{2,79}$/i.test(loginUsername)) {
        return response({
          ok: false,
          message: 'Login username must be 3 to 80 characters and use only letters, numbers, dots, underscores, @ or hyphens.'
        }, 400);
      }
      const users = state.rows;
      const existingId = lower(existing.__id);
      const conflict = users.find((row) =>
        lower(row.__id) !== existingId &&
        [row.LoginUsernameKey, row.LoginUsername, row.Username, row.__id]
          .some((value) => lower(value) === lower(loginUsername)));
      if (conflict) return response({ ok: false, message: 'That login username is already in use.' }, 409);

      const newPassword = String(body.newPassword || '');
      const confirmPassword = String(body.confirmPassword || '');
      if (newPassword !== confirmPassword) return response({ ok: false, message: 'New passwords do not match.' }, 400);
      if (newPassword && newPassword.length < 6) {
        return response({ ok: false, message: 'New password must contain at least 6 characters.' }, 400);
      }
      const passwordFields = newPassword ? await hashStaffPassword(newPassword) : {};
      // Only this password-confirmed account-security action may change the
      // recovery destination. Profile/HR edits must never become reset authority.
      const recoveryEmail = normalizeRecoveryEmail(body.recoveryEmail ?? existing.RecoveryEmail);
      const changedAt = new Date().toISOString();
      const canonicalUsername = clean(existing.Username || existing.__id || sessionUser.username);
      const priorLoginUsername = clean(existing.LoginUsername || canonicalUsername);
      const updated = {
        ...existing,
        LoginUsername: loginUsername,
        LoginUsernameKey: lower(loginUsername),
        RecoveryEmail: recoveryEmail,
        RecoveryEmailChangedAt: lower(existing.RecoveryEmail) === recoveryEmail
          ? clean(existing.RecoveryEmailChangedAt) : changedAt,
        ...passwordFields,
        ...(newPassword ? { MustChangePassword: false, PasswordChangedAt: changedAt } : {}),
        LoginUsernameChangedAt: lower(priorLoginUsername) === lower(loginUsername)
          ? clean(existing.LoginUsernameChangedAt)
          : changedAt,
        UpdatedAt: changedAt,
        UpdatedBy: sessionUser.displayName || sessionUser.username
      };
      delete updated.__id;
      delete updated.__name;
      const auditId = `STAFF-LOGIN-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      await commitStaffAccountChanges(env, state, [
        staffAccountWrite(existing.__updateTime ? existing : null, canonicalUsername, updated),
        {
          collectionPath: 'staffSecurityAudit',
          documentId: auditId,
          data: {
            AuditId: auditId,
            Timestamp: changedAt,
            Action: 'UPDATE OWN LOGIN DETAILS',
            Username: canonicalUsername,
            Actor: sessionUser.displayName || sessionUser.username,
            ActorUsername: sessionUser.username,
            SourcePlatform: 'Web',
            Details: [
              lower(priorLoginUsername) === lower(loginUsername) ? '' : 'Login username changed',
              lower(existing.RecoveryEmail) === recoveryEmail ? '' : 'Login-account email changed after current-password verification',
              newPassword ? 'Password changed' : ''
            ].filter(Boolean).join(' | ') || 'Login details confirmed'
          }
        }
      ]);
      const [profileImage, schoolProfile] = await Promise.all([
        loadStaffProfileImage(env, existing, sessionUser),
        loadOrganizationNameProfile(env)
      ]);
      const refreshedUser = authoritativeSessionUser(
        updated,
        { ...sessionUser, loginUsername, mustChangePassword: false },
        profileImage?.ProfilePhotoDataUrl,
        schoolProfile || {}
      );
      const refreshedToken = await createStaffSession(env, refreshedUser);
      const access = await staffAccessFor(env, refreshedUser);
      return response({
        ok: true,
        authenticated: true,
        message: newPassword
          ? 'Login details and password updated successfully.'
          : 'Login details updated successfully.',
        sessionToken: refreshedToken,
        user: staffUserForAccess(refreshedUser, access)
      }, 200, staffSessionCookie(refreshedToken));
    }
    const attempt = await checkStaffLoginAllowed(env, body.username, request);
    if (!attempt.allowed) {
      return response(
        { ok: false, message: 'Too many sign-in attempts. Please wait and try again.' },
        429,
        [],
        { 'Retry-After': attempt.retryAfter }
      );
    }
    const passwordUser = await authenticateStaff(env, body.username, body.password, { recordLogin: false });
    if (!passwordUser) {
      const failure = await recordStaffLoginFailure(env, body.username, request, attempt);
      if (failure.locked) {
        return response(
          { ok: false, message: 'Too many sign-in attempts. Please wait and try again.' },
          429,
          [],
          { 'Retry-After': failure.retryAfter }
        );
      }
      return response({ ok: false, message: 'Invalid username/password or inactive account.' }, 401);
    }
    await clearStaffLoginFailures(env, body.username, request, attempt);
    const mfa = await beginStaffMfaLogin(env, passwordUser);
    if (mfa.required) {
      return response({ ok: true, ...mfa });
    }
    const user = await finalizeStaffAuthentication(env, passwordUser.username, 'Web Password', passwordUser.authEpoch || '');
    if (!user) return response({ ok: false, message: 'This staff account is inactive or no longer exists.' }, 401);
    const staffRecord = await findStaffUserRecord(env, user.username).catch(() => null);
    const schoolProfile = await loadOrganizationNameProfile(env);
    const refreshedUser = authoritativeSessionUser(
      staffRecord || environmentAdminProfile(env, user) || user,
      user,
      user.profilePhotoUrl,
      schoolProfile || {}
    );
    const token = await createStaffSession(env, refreshedUser);
    const access = await staffAccessFor(env, refreshedUser);
    return response({
      ok: true,
      authenticated: true,
      message: 'Signed in.',
      mfaEnrollmentDueAt: clean(mfa.requirement?.dueAt),
      sessionToken: token,
      user: staffUserForAccess(refreshedUser, access)
    }, 200, staffSessionCookie(token));
  } catch (err) {
    return response({ ok: false, message: publicSessionError(err) }, err.status || 500);
  }
}
