import { getDocument, createDocumentIfAbsent } from '../lib/firestore.js';
import { requirePlatformFirestoreEnv } from '../lib/platform-firestore.js';
import { consumeRequestAllowance, readJsonBody } from '../lib/request-security.js';
import { assertFreshTenantControlRequest, verifyTenantControlRequest } from '../lib/tenant-control-plane.js';
import { sendConfiguredEmail } from '../lib/email-service.js';
import { demoWorkspace, demoHost } from '../lib/demo-setup-mail.js';

const service = { getDocument, createDocumentIfAbsent, consumeRequestAllowance, sendConfiguredEmail };
const deny = () => { throw Object.assign(new Error('Setup mail unavailable.'),{status:403}); };

// The platform accepts only a signed, fixed-purpose request from the demo.
// The verification code and recipient are never written to the platform receipt.
export async function deliverDemoSetupCode(env, details, signature, db = service) {
  const check = details?.action === 'check-school-setup-sender';
  if (!signature || (!check && details?.action !== 'deliver-school-setup-code') ||
      details.edition !== 'school' || details.workspaceId !== demoWorkspace || details.portalHost !== demoHost ||
      (!check && (typeof details.code !== 'string' || !/^\d{6}$/.test(details.code) ||
        typeof details.recipient !== 'string' || details.recipient.length > 254 ||
        !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(details.recipient)))) deny();
  assertFreshTenantControlRequest(details);
  const platform = requirePlatformFirestoreEnv(env);
  const slot = await db.getDocument(platform,'tenantProjectPool',demoWorkspace);
  if (slot?.WorkspaceId !== demoWorkspace || slot.Edition !== 'school' || slot.CloudflareProject !== demoWorkspace ||
      slot.Status !== 'Assigned' || !slot.AssignedRegistrationReference ||
      !await verifyTenantControlRequest(slot.TenantControlPublicKey, details, signature)) deny();
  const sender = env.DYNAMAX_SENDER_EMAIL || env.BREVO_SENDER_EMAIL;
  if (!env.BREVO_API_KEY || !sender) throw new Error('Sender not configured.');
  if (check) return;
  const allowance = await db.consumeRequestAllowance(platform,new Request('https://'+demoHost),{
    scope:'demo-setup-email',maximum:10,windowSeconds:900
  });
  if (!allowance.allowed) deny();
  const receipt = await db.createDocumentIfAbsent(platform,'tenantControlRequests',details.requestId,{
    WorkspaceId:demoWorkspace,Action:details.action,IssuedAt:details.issuedAt,
    ExpiresAt:new Date(Date.now()+86400000).toISOString()
  });
  if (!receipt.created) deny();
  const title = 'Reset the school setup password on '+demoHost;
  const help = 'Enter this code only in School Settings within 10 minutes. Do not share it. If you did not request this change, ignore this email.';
  await db.sendConfiguredEmail(platform,{
    toEmail:details.recipient,subject:'Dynamax demo school setup code',providerOverride:'brevo',
    senderOverride:{email:sender,name:env.DYNAMAX_SENDER_NAME || 'Dynamax'},
    textContent:title+'\n\n'+details.code+'\n\n'+help,
    htmlContent:'<p>'+title+'</p><p><strong>'+details.code+'</strong></p><p>'+help+'</p>'
  });
}

export async function onRequestPost({env,request}) {
  const headers = {'Cache-Control':'no-store'};
  try {
    const details = await readJsonBody(request,{maxBytes:2048});
    await deliverDemoSetupCode(env,details,request.headers.get('X-Dynamax-Tenant-Signature'));
    return Response.json({ok:true},{headers});
  } catch (error) {
    return Response.json({ok:false},{headers,status:error.status===403 ? 403 : 503});
  }
}
