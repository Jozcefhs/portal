import { readJsonBody } from '../lib/request-security.js';
import { recoverSchoolSetup } from '../lib/school-setup-recovery.js';

const reply = (result,status=200) => Response.json(result,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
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
    if ([400,409,413,428,429].includes(status)) return reply({ok:false,message:error.message},status);
    return reply({ok:false,message:'Recovery could not be confirmed. Check your email or try again later.'},503);
  }
}
