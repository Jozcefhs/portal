import { readJsonBody } from '../lib/request-security.js';
import { recoverSchoolSetup } from '../lib/school-setup-recovery.js';
import { demoSetupMail, demoWorkspace } from '../lib/demo-setup-mail.js';

const reply = (result,status=200) => Response.json(result,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
// A sender readiness check has no recipient, code or side effects.
let senderCheck;
export async function onRequestGet({env,request}) {
  if (env.DYNAMAX_WORKSPACE_ID !== demoWorkspace || new URL(request.url).searchParams.get('checkSender') !== '1') {
    return reply({ok:false},404);
  }
  if (!senderCheck || Date.now() >= senderCheck.until) {
    senderCheck = {until:Date.now()+60000, ready:demoSetupMail(env,null).then(()=>true,()=>false)};
  }
  return reply({ready:await senderCheck.ready});
}

export async function onRequestPost({env,request}) {
  try {
    if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
      return reply({ok:false,message:'Use the recovery form in School Settings.'},415);
    }
    const body = await readJsonBody(request,{maxBytes:4096});
    return reply(await recoverSchoolSetup(env,request,body));
  } catch (error) {
    const status = Number(error.status);
    if (status === 401) return reply({ok:false,message:'Sign in to Web admin as an organisation-wide Super Admin, then request a code here.'},401);
    if (status === 403) return reply({ok:false,message:'Only a Super Admin with access to all branches and school sections can reset the setup password.'},403);
    if (status === 502) return reply({ok:false,message:'Your recovery email is saved. Delivery could not be confirmed. Check your inbox and spam folder before requesting another code.'},502);
    if ([400,409,413,428,429].includes(status)) return reply({ok:false,message:error.message},status);
    return reply({ok:false,message:'Recovery could not be confirmed. Check your email or try again later.'},503);
  }
}
