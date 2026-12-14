import { requiredDeploymentIdentity } from './deployment-identity.js';
import { signTenantControlRequest } from './tenant-control-plane.js';

export const demoWorkspace = 'dynamax-tenant-001';
export const demoHost = demoWorkspace+'.pages.dev';

export async function demoSetupMail(env, mail, send = fetch) {
  const central = new URL('/api/tenant-setup-code',env.CANONICAL_PORTAL_URL);
  const portal = new URL(env.PUBLIC_PORTAL_URL);
  if (central.protocol !== 'https:' || portal.protocol !== 'https:' || portal.hostname !== demoHost || central.origin === portal.origin) {
    throw Object.assign(new Error('Unavailable setup sender.'),{code:'EMAIL_SENDER_UNAVAILABLE',retrySafe:true});
  }
  const identity = requiredDeploymentIdentity(env);
  if (identity.workspaceId !== demoWorkspace || identity.edition !== 'school') throw new Error('Demo only.');
  const details = {...identity,portalHost:portal.hostname,
    ...(mail ? {action:'deliver-school-setup-code',recipient:mail.recipient,code:mail.code} : {action:'check-school-setup-sender'}),
    requestId:crypto.randomUUID(),issuedAt:new Date().toISOString()};
  const signature = await signTenantControlRequest(env.TENANT_CONTROL_PLANE_PRIVATE_KEY,details);
  const response = await send(central,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(25000),
    headers:{'Content-Type':'application/json','X-Dynamax-Tenant-Signature':signature},body:JSON.stringify(details)});
  if (!response.ok || (await response.json()).ok !== true) {
    throw Object.assign(new Error('Dynamax could not confirm setup email delivery.'),{code:'EMAIL_PLATFORM_UNCONFIRMED'});
  }
  return {provider:'brevo'};
}
