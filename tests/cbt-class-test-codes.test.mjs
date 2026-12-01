import test from 'node:test';
import assert from 'node:assert/strict';
import vm from './helpers/module-policy-vm.mjs';
import {readFile} from 'node:fs/promises';
import {webcrypto,createHash} from 'node:crypto';

test('admin enables codes and each form teacher can see only their assigned arm', async ()=>{
  const source=await readFile(new URL('../functions/lib/academic-management.js',import.meta.url),'utf8');
  const section=source.slice(source.indexOf('const classCodeCollection'),source.indexOf('export async function prepareLocalCbtIdentityPackage'));
  const arm={ArmId:'a',ClassId:'g7'}, allocation={...arm,SessionId:'s',TermId:'t',AllocationRole:'Form Teacher',TeacherUsername:'teacher'};
  const state={arms:[arm],teacherAllocations:[allocation],studentMemberships:[{...allocation,StudentRef:'DC/01'},{...allocation,ArmId:'b',StudentRef:'DC/02'}]};
  let setting=null;
  const ctx=vm.createContext({displayStudents:rows=>rows,academicResultBatchRecipients:async()=>[{StudentRef:'DC/01',StudentName:'Ada'}],Date,TextEncoder,Uint8Array,crypto:webcrypto,
    clean:v=>String(v??'').trim(),lower:v=>String(v??'').toLowerCase(),statusActive:()=>true,
    generationDigest:async v=>JSON.stringify(v),writePrecondition:()=>({}),auditWrite:()=>({}),
    getDocument:async()=>setting,commitAcademicBatch:async(_,writes)=>{setting=writes[0].data;},
    assertReference:x=>x,actorUsername:u=>u.username,findById:r=>r[0],failure:(s,status)=>Object.assign(new Error(s),{status}),
    academicOperationalContext:async()=>({state,scope:{branchId:'main',section:'secondary'}})
  });
  vm.runInContext(section,ctx);
  const call=(user,save=false,Enabled)=>ctx.classroomTestCodes({},user,{ArmId:'a',TermId:'t',SessionId:'s',Enabled},save);
  const teacher={role:'Teacher',username:'teacher'},admin={role:'Super Admin'};
  assert.equal((await call(teacher)).enabled,false);
  await assert.rejects(call(teacher,true,true),{status:403});
  const active=await call(admin,true,true);
  const list=await call(teacher);
  assert.equal(list.codes.length,1);
  assert.equal(list.codes[0].StudentRef,'DC/01');
  assert.equal(list.codes[0].Code,active.codes[0].Code);
  assert.match(list.codes[0].Code,/^[0-9]{4}$/);
  assert.equal(await ctx.classCodeDigest(list.codes[0].Code),createHash('sha256').update(list.codes[0].Code).digest('hex'));
  await assert.rejects(call({role:'Teacher',username:'another'}),{status:403});
  await call(admin,true,false);
  assert.equal((await call(teacher)).codes.length,0);
});
