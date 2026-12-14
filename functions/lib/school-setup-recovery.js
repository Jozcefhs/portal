import { requiredDeploymentIdentity } from './deployment-identity.js';
import { getDocument, batchCommitLiteralDocuments } from './firestore.js';
import { requireStaffSession, findStaffUserRecord, verifyDesktopPassword, hashStaffPassword } from './staff-auth.js';
import { assertSchoolPasswordOwner } from './school-setup-password.js';
import { normalizeRecoveryEmail } from './staff-password-recovery.js';
import { recoveryScope, recoveryPinId, reserveRecoveryGuess } from './recovery-pin.js';
import { deliverPasswordRecovery } from './password-recovery-delivery.js';
import { sendConfiguredEmail } from './email-service.js';
import { demoSetupMail, demoWorkspace } from './demo-setup-mail.js';
import { clearStaffLoginFailures } from './login-protection.js';

const kind = 'schoolSetup';
const limits = 'schoolSetupPasswordRecoveryLimits';
const tokens = 'schoolSetupPasswordRecovery';
const credentials = 'schoolSetupCredentials';
const dependencies = { getDocument, batchCommitLiteralDocuments, requireStaffSession,
  findStaffUserRecord, deliverPasswordRecovery, sendConfiguredEmail, clearStaffLoginFailures };
const clean = value => String(value ?? '').trim();
const fail = (message, status) => { throw Object.assign(new Error(message), {status}); };
const invalid = () => fail('The code is incorrect, expired or already used. Check the latest email or request a new code.', 400);
const conflict = error => [409,412].includes(error.status) || error.code === 'FIRESTORE_WRITE_CONFLICT';
function version(row) {
  if (!row?.__updateTime) throw new Error('Missing record version.');
  return {updateTime:row.__updateTime};
}

function newSetupCode() {
  const n = new Uint32Array(1);
  do { crypto.getRandomValues(n); } while (n[0] >= 4294000000);
  return String(n[0] % 1000000).padStart(6,'0');
}

// A missing sender is detected before any provider request. Never retry a
// timeout, rejected address or uncertain provider receipt through another sender.
async function sendSetupCode(env, message, code, db) {
  try {
    return await db.sendConfiguredEmail(env, message);
  } catch (error) {
    if (error.retrySafe !== true || !['BREVO_CONFIGURATION_MISSING','EMAIL_SENDER_UNAVAILABLE'].includes(error.code)) throw error;
    if (requiredDeploymentIdentity(env).workspaceId !== demoWorkspace || !env.TENANT_CONTROL_PLANE_PRIVATE_KEY || !env.PUBLIC_PORTAL_URL || !env.CANONICAL_PORTAL_URL) throw error;
  }
  return demoSetupMail(env,{recipient:message.toEmail,code},db.fetch);
}

export async function recoverSchoolSetup(env, request, body, db = dependencies) {
  const {edition,workspaceId} = requiredDeploymentIdentity(env);
  if (edition !== 'school' || request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site') fail('Open recovery from School Settings.',403);
  if (!['request','reset'].includes(body?.action)) fail('Choose a recovery action.',400);
  const actor = await db.requireStaffSession(env,request);
  assertSchoolPasswordOwner(actor);
  if (clean(env.ADMIN_WEB_PASSWORD)) {
    fail('The deployment administrator manages this school’s setup password. Contact them to reset it.',409);
  }
  const [staff,setup] = await Promise.all([
    db.findStaffUserRecord(env,actor.username,{allowListFallback:false}),
    db.getDocument(env,credentials,workspaceId)
  ]);
  if (!setup) fail('Set the first school setup password in Settings.',409);
  const setupVersion = version(setup);
  if (!staff?.__id || clean(staff.Username || staff.username || staff.__id).toLowerCase() !== clean(actor.username).toLowerCase() ||
      clean(staff.OrganisationEdition || staff.OrganizationEdition || staff.Edition || 'school').toLowerCase() !== 'school' ||
      ['no','false','0','inactive','disabled'].includes(clean(staff.Active).toLowerCase()) ||
      !staff.PasswordHash || !staff.Salt) fail('Sign in with an active Super Admin account.',403);
  assertSchoolPasswordOwner({...staff,role:staff.AssignedRole || staff.assignedRole || staff.Role || staff.role,
    schoolSectionAccess:staff.SchoolSectionAccess || staff.schoolSectionAccess});
  const email = normalizeRecoveryEmail(staff.RecoveryEmail ?? staff.recoveryEmail);
  if (!email) fail('In Web admin, open Edit Profile and save your Password recovery email. Then try again.',409);
  const scope = await recoveryScope(env,actor.username);
  const binding = await recoveryScope(env,JSON.stringify([staff.__id,email,staff.RecoveryEmailChangedAt,
    staff.PasswordHash,staff.PasswordRecoveryEpoch,setup.__updateTime]));
  if (body.action === 'request') {
    const rate = await db.getDocument(env,limits,scope);
    const now = Date.now(), current = rate?.WindowUntil > now;
    if (current && rate.Count >= 3) fail('Wait 15 minutes before requesting another code.',429);
    if (rate && now - rate.LastRequestedAt < 60000) fail('Check your inbox or wait one minute before requesting another code.',429);
    const code = newSetupCode(), generation = crypto.randomUUID();
    const id = await recoveryPinId(env,kind,scope,generation,code);
    const expires = now + 600000;
    try {
      await db.batchCommitLiteralDocuments(env,[
        {collectionPath:limits,documentId:scope,...(rate ? version(rate) : {exists:false}),
          data:{Generation:generation,Attempts:0,PinExpiresAt:expires,Count:current ? Number(rate.Count)+1 : 1,
            WindowUntil:current ? rate.WindowUntil : now+900000,LastRequestedAt:now}},
        {collectionPath:tokens,documentId:id,exists:false,
          data:{Binding:binding,ExpiresAt:expires,UsedAt:'',DeliveryStatus:'Pending'}}
      ]);
    } catch (error) {
      if (conflict(error)) fail('A code was just requested. Check your inbox.',429);
      throw error;
    }
    const help = 'Use this code in School Settings within 10 minutes. Do not share it. If you did not request it, ignore this email and notify your administrator.';
    try {
      await db.deliverPasswordRecovery(env,tokens,id,{
        toEmail:email,toName:clean(staff.DisplayName || staff.Username),branchId:clean(staff.BranchId),
        subject:'Reset your school setup password',
        textContent:'School setup password recovery code\n\n'+code+'\n\n'+help,
        htmlContent:'<p>School setup password recovery code</p><p><strong>'+code+'</strong></p><p>'+help+'</p>'
      },{sendConfiguredEmail:(env,message)=>sendSetupCode(env,message,code,db)});
    } catch (error) {
      if (['BREVO_CONFIGURATION_MISSING','EMAIL_SENDER_UNAVAILABLE'].includes(error.code)) {
        fail('Your recovery email is saved. The school has no available email sender. Contact the portal administrator.',409);
      }
      fail('Your recovery email is saved. Delivery could not be confirmed. Check your inbox and spam folder before requesting another code.',502);
    }
    return {ok:true,message:'Check your staff recovery email for a six-digit code. It expires in 10 minutes.'};
  }

  const {code,newPassword} = body;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) invalid();
  if (typeof newPassword !== 'string' || newPassword.trim().length < 6 || newPassword.length > 256) {
    fail('Choose a setup password of 6–256 characters.',400);
  }
  const guess = await reserveRecoveryGuess(env,kind,scope,code,db.getDocument,db.batchCommitLiteralDocuments);
  const proof = await db.getDocument(env,tokens,guess.id);
  if (!proof || proof.Binding !== binding || proof.UsedAt || !(proof.ExpiresAt > Date.now())) invalid();
  if (await verifyDesktopPassword(staff,newPassword) ||
      (newPassword !== newPassword.trim() && await verifyDesktopPassword(staff,newPassword.trim()))) {
    fail('Choose a setup password different from your staff sign-in password.',400);
  }
  const at = new Date().toISOString(), auditId = 'SCHOOL-SETUP-RESET-'+crypto.randomUUID();
  const fields = {...await hashStaffPassword(newPassword),UpdatedAt:at,UpdatedBy:actor.username};
  if (!(proof.ExpiresAt > Date.now())) invalid();
  try {
    await db.batchCommitLiteralDocuments(env,[
      guess.consume,
      {collectionPath:tokens,documentId:guess.id,...version(proof),data:{UsedAt:at},updateMask:['UsedAt']},
      {collectionPath:credentials,documentId:workspaceId,...setupVersion,data:fields,updateMask:Object.keys(fields)},
      {collectionPath:'staffSecurityAudit',documentId:auditId,exists:false,data:{
        AuditId:auditId,Timestamp:at,Action:'SCHOOL SETUP PASSWORD RECOVERED',ActorUsername:actor.username,
        Username:actor.username,Actor:clean(staff.DisplayName || staff.Username),Role:actor.role,BranchId:'all',
        SourcePlatform:'Web',Details:'School setup password reset by email verification.'}}
    ]);
  } catch (error) {
    if (conflict(error)) invalid();
    throw error;
  }
  await db.clearStaffLoginFailures(env,'school-setup:'+workspaceId,request);
  return {ok:true,message:'School setup password reset. Unlock Settings with your new password. Your staff password is unchanged.'};
}
