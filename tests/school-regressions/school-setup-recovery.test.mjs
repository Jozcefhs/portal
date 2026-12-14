import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const read = file => readFileSync(new URL('../../' + file, import.meta.url),'utf8');
const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
    .map(dir => join(dir,'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

// A signed-in, school-wide Super Admin opens Main Branch payment settings.
// Their staff password fails. Recover by email, then unlock with the new
// setup password. The branch must stay selected and staff sign-in is unchanged.
async function fakeFetch(url,opts={}) {
  const body = JSON.parse(opts.body || '{}');
  let data = {ok:true};
  if (url.includes('unlockPolicy')) data = {edition:'school',requireSetupPassword:true,enrollmentRequired:false};
  if (url === '/api/settings' && opts.method === 'POST') {
    window.actions.push(body.action+'-'+body.BranchId);
    if (body.password !== 'new-demo-setup-password') data={ok:false,message:'Enter the correct school setup password to unlock Settings.'};
    else data={ok:true,profile:{OrganisationEdition:'school',AvailableBranches:[{Id:'main',Name:'Main Branch'}]},
      settingsAccess:{scope:'branch',branchId:'main'}};
  } else if (url === '/api/school-setup-recovery') {
    window.actions.push(body.action);
    if (body.action==='request') data.message='Code sent to your recovery email.';
    if (body.action==='reset') data.ok=body.code==='012345' && body.newPassword==='new-demo-setup-password';
  }
  return {ok:data.ok!==false,json:async()=>data};
}

test('recover school settings after a rejected staff password and reopen the same branch',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'school-setup-recovery-'));
  try {
    const page=read('setup.html').replace(/<link\b[^>]*>/gi,'').replace(/<script src="([^"?]+)[^"]*"><\/script>/g,
      (_,file)=>file.includes('preferences.js')?'':'<script>'+read(file).replace(/<\/script/gi,'<\\/script')+'</script>');
    const script=`<output id="observed"></output><script>
      (async()=>{
        const get=id=>document.getElementById(id), tick=()=>new Promise(r=>setTimeout(r,60));
        await tick();
        get('setupPassword').value='demo-staff-password';
        get('setupLoginForm').requestSubmit();await tick();
        const rejected=get('setupLoginStatus').textContent.includes('correct school setup password');
        const link=get('forgotSetupPassword');
        if (!link || link.hidden) {get('observed').textContent='Missing Forgot setup password';return;}
        link.click();await tick();
        get('setupRecoveryCode').value='012345';
        get('setupRecoveryNew').value='new-demo-setup-password';
        get('setupRecoveryConfirm').value='new-demo-setup-password';
        get('setupRecoveryForm').requestSubmit();await tick();
        const cleared=!get('setupRecoveryCode').value && !get('setupRecoveryNew').value && !get('setupPassword').value;
        get('setupPassword').value='new-demo-setup-password';
        get('setupLoginForm').requestSubmit();await tick();
        get('observed').textContent=JSON.stringify([rejected,cleared,!get('setupForm').hidden,window.actions]);
      })();
    </script>`;
    const file=join(dir,'setup.html');
    writeFileSync(file,page.replace('<head>','<head><script>window.actions=[];window.fetch='+fakeFetch.toString()+'</script>').replace('</body>',script+'</body>'));
    const {stdout}=await promisify(execFile)(chrome,['--headless','--disable-gpu','--no-first-run',
      '--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=4500',
      '--dump-dom',pathToFileURL(file).href+'?scope=branch&branch=main#payment-settings'],{timeout:45000,maxBuffer:4000000,windowsHide:true});
    assert.equal(stdout.match(/<output id="observed">([^<]*)<\/output>/)?.[1],
      JSON.stringify([true,true,true,['load-main','request','reset','load-main']]));
  } finally {rmSync(dir,{recursive:true,force:true,maxRetries:4});}
});

import {recoverSchoolSetup} from '../../functions/lib/school-setup-recovery.js';
import {onRequestPost} from '../../functions/api/school-setup-recovery.js';
import {hashStaffPassword,verifyDesktopPassword} from '../../functions/lib/staff-auth.js';
import {wholeRestorePathAllowed,isOrganizationResetProtectedPath} from '../../functions/lib/organization-backup.js';

const origin='https://school.example';
const setupKey='schoolSetupCredentials/school-demo';
const loginPassword='fixture staff password';
const nextPassword='replacement setup secret';
const initialStaff=await hashStaffPassword(loginPassword);
const initialSetup=await hashStaffPassword('original school password');
function fixture() {
  const env={DYNAMAX_WORKSPACE_ID:'school-demo',ORGANISATION_EDITION:'school',STAFF_SESSION_SECRET:'fixture-secret'};
  const actor={role:'Super Admin',username:'owner',branchAccess:'all',schoolSectionAccess:'All'};
  const staff={__id:'owner',Username:'owner',Role:'Super Admin',BranchAccess:'all',SchoolSectionAccess:'All',
    Active:true,RecoveryEmail:'owner@example.test',...initialStaff};
  const request=new Request(origin+'/api/school-setup-recovery',{method:'POST',headers:{Origin:origin}});
  const docs=new Map([[setupKey,{...initialSetup,CreatedBy:'original',__updateTime:'v0'}]]);
  const emails=[],cleared=[];
  let v=0;
  const db={
    requireStaffSession:async()=>structuredClone(actor),
    findStaffUserRecord:async()=>structuredClone(staff),
    getDocument:async(_,path,id)=>structuredClone(docs.get(path+'/'+id)),
    batchCommitLiteralDocuments:async(_,writes)=>{
      for (const w of writes) {
        const row=docs.get(w.collectionPath+'/'+w.documentId);
        if ((w.exists===false && row) || (w.updateTime && row?.__updateTime!==w.updateTime)) {
          throw Object.assign(new Error('Record changed'),{status:412});
        }
      }
      for (const w of writes) {
        const key=w.collectionPath+'/'+w.documentId;
        docs.set(key,{...(w.updateMask?docs.get(key):{}),...structuredClone(w.data),__updateTime:'v'+(++v)});
      }
    },
    deliverPasswordRecovery:async(_,path,id,message)=>emails.push(message),
    clearStaffLoginFailures:async(_,id)=>cleared.push(id)
  };
  const send=()=>recoverSchoolSetup(env,request,{action:'request',email:'ignored@example.test'},db);
  const code=()=>emails.at(-1).textContent.match(/\b\d{6}\b/)[0];
  const reset=(pin=code(),newPassword=nextPassword)=>recoverSchoolSetup(env,request,{action:'reset',code:pin,newPassword},db);
  const row=path=>[...docs.entries()].find(([key])=>key.startsWith(path+'/'))?.[1];
  return {env,actor,staff,docs,request,send,reset,code,emails,cleared,row,db};
}

test('only the saved staff recovery email receives a code and one reset replaces only the school password',async()=>{
  const f=fixture();
  const before=structuredClone(f.staff);
  const result=await f.send();
  assert.equal(f.emails[0].toEmail,before.RecoveryEmail);
  assert.equal(result.code,undefined);
  await assert.rejects(f.send(),{status:429});
  await assert.rejects(f.reset(f.code(),'short'),{status:400});
  await assert.rejects(f.reset(f.code(),loginPassword),/different/);
  const outcomes=await Promise.allSettled([f.reset(),f.reset()]);
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  await assert.rejects(f.reset(),{status:400});
  assert.equal(f.docs.get(setupKey).CreatedBy,'original');
  assert.equal(await verifyDesktopPassword(f.docs.get(setupKey),nextPassword),true);
  assert.equal(await verifyDesktopPassword(f.docs.get(setupKey),'original school password'),false);
  assert.deepEqual(f.staff,before);
  assert.deepEqual(f.cleared,['school-setup:school-demo']);
  assert.equal([...f.docs.keys()].filter(k=>k.startsWith('staffSecurityAudit/')).length,1);
  assert.equal(f.row('staffSecurityAudit').ActorUsername,'owner');
  assert.ok(f.row('schoolSetupPasswordRecovery').UsedAt);
  for (const doc of f.docs.values()) {
    assert.ok(!Object.values(doc).includes(f.code()));
    assert.ok(!JSON.stringify(doc).includes(nextPassword));
  }
});

test('school-only recovery checks sign-in, origin and current authority on request and reset',async()=>{
  const f=fixture();
  const post=from=>onRequestPost({env:f.env,request:new Request(f.request.url,{method:'POST',
    headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify({action:'request'})})});
  assert.equal((await post('https://external.example')).status,403);
  assert.equal((await post(origin)).status,401);
  for(const props of [{Role:'Teacher'},{BranchAccess:'selected',BranchIds:['main']},
    {SchoolSectionAccess:'Primary'},{AssignedRole:'Director'},{Active:false}]) {
    const g=fixture();
    await g.send();
    Object.assign(g.staff,props);
    await assert.rejects(g.reset(),{status:403});
    await assert.rejects(g.send(),{status:403});
    assert.equal(g.emails.length,1);
    assert.equal(g.docs.get(setupKey).__updateTime,'v0');
  }
  f.actor.branchAccess='selected';
  await assert.rejects(f.send(),{status:403});
  f.actor.branchAccess='all';
  f.env.ADMIN_WEB_PASSWORD='managed setup credential';
  await assert.rejects(f.send(),{status:409});
  delete f.env.ADMIN_WEB_PASSWORD;
  f.staff.RecoveryEmail='';
  await assert.rejects(f.send(),/Edit Profile/);
  f.docs.delete(setupKey);
  await assert.rejects(f.send(),/first school setup/);
  f.env.ORGANISATION_EDITION='organization';
  await assert.rejects(f.send(),{status:403});
  assert.equal(f.emails.length,0);
});

test('expired, superseded and exhausted codes cannot reset a school password',async()=>{
  for(const change of [
    f=>{f.row('schoolSetupPasswordRecovery').ExpiresAt=Date.now()-1;},
    f=>{f.staff.RecoveryEmail='changed@example.test';},
    f=>{f.docs.get(setupKey).__updateTime='changed';},
    f=>{f.row('schoolSetupPasswordRecoveryLimits').Generation='replaced';},
    async f=>{
      const wrong=f.code()==='000000'?'000001':'000000';
      for(let i=0;i<5;i++) await assert.rejects(f.reset(wrong),{status:400});
    }
  ]) {
    const f=fixture();
    await f.send();
    await change(f);
    await assert.rejects(f.reset(),{status:400});
    assert.equal(f.docs.get(setupKey).PasswordHash,initialSetup.PasswordHash);
    assert.equal(f.row('staffSecurityAudit'),undefined);
  }
  for(const path of ['schoolSetupPasswordRecovery','schoolSetupPasswordRecoveryLimits']) {
    assert.equal(wholeRestorePathAllowed(path,{edition:'school'}),false);
    assert.equal(isOrganizationResetProtectedPath(path),true);
  }
});
