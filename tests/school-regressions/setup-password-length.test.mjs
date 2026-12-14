import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture,loginPassword,setupKey} from '../helpers/school-setup-fixture.mjs';
import {enrollSchoolSetupPassword} from '../../functions/lib/school-setup-password.js';
import {verifyDesktopPassword} from '../../functions/lib/staff-auth.js';

test('school Super Admin can set and recover a 6 to 256 character setup password',async()=>{
  const page=readFileSync(new URL('../../setup.html',import.meta.url),'utf8');
  for(const id of ['setupRecoveryNew','setupRecoveryConfirm','enrollSetupPassword','confirmSetupPassword']){
    const field=page.match(new RegExp('<input id="'+id+'"[^>]*>'))[0];
    assert.match(field,/minlength="6"/);
    assert.match(field,/maxlength="256"/);
  }
  for (const length of [5,6,256,257]) {
    const f=fixture(), pass='a'.repeat(length);
    const db={getDocument:async()=>null,createDocumentIfAbsent:async(_,path,id,data)=>{
      assert.equal(await verifyDesktopPassword(data,pass),true);
      return {created:true};
    }};
    const auth={requireStaffSession:f.db.requireStaffSession,checkStaffLoginAllowed:async()=>({allowed:true}),
      verifyStaffApprovalPassword:async(_,user,pw)=>user===f.actor.username && pw===loginPassword};
    const enroll=()=>enrollSchoolSetupPassword(f.env,f.request,{staffPassword:loginPassword,newPassword:pass},db,auth);
    await f.send();
    const reset=()=>f.reset(f.code(),pass);
    if (length===5 || length===257) {
      await assert.rejects(enroll(),{status:400});
      await assert.rejects(reset(),{status:400});
    } else {
      await enroll();
      assert.ok((await reset()).ok);
      assert.equal(await verifyDesktopPassword(f.docs.get(setupKey),pass),true);
    }
  }
});
