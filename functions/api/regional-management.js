import { requireStaffSession } from '../lib/staff-auth.js';
import { readJsonBody } from '../lib/request-security.js';
import { regionalAction } from '../lib/regional-management.js';

export async function onRequestPost({request,env}){
  const headers={'Cache-Control':'no-store'};
  try {
    if(request.headers.get('Origin')!==new URL(request.url).origin || !request.headers.get('Content-Type')?.includes('application/json')) {
      return Response.json({ok:false,message:'Open Regional management on your portal.'},{status:403,headers});
    }
    const user=await requireStaffSession(env,request);
    const body=await readJsonBody(request,{maxBytes:2*1024*1024});
    return Response.json({ok:true,...await regionalAction(env,user,body)},{headers});
  } catch(error){
    const conflict=error.code==='FIRESTORE_WRITE_CONFLICT';
    return Response.json({ok:false,message:conflict?'Settings changed. Reload and review the regional directory.':
      error.status && error.status<500?error.message:'Could not confirm the regional request. Reload before retrying.'},
      {status:conflict?409:error.status||500,headers});
  }
}
