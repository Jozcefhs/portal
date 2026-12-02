import test from 'node:test';
import assert from 'node:assert/strict';
import vm from './helpers/module-policy-vm.mjs';
import {readFile} from 'node:fs/promises';
import {webcrypto,createHash} from 'node:crypto';

import { academicManagementCapabilities, academicWebActor } from '../functions/lib/academic-management.js';

test('classroom assistants and web ICT can view scoped codes while only Super Admin manages them', async ()=>{
  const source=await readFile(new URL('../functions/lib/academic-management.js',import.meta.url),'utf8');
  const section=source.slice(source.indexOf('const classCodeCollection'),source.indexOf('export async function prepareLocalCbtIdentityPackage'));
  const arm={ArmId:'a',ClassId:'g7'}, allocation={...arm,SessionId:'s',TermId:'t',AllocationRole:'Form Teacher',TeacherUsername:'teacher'};
  const state={arms:[arm],teacherAllocations:[allocation],studentMemberships:[{...allocation,StudentRef:'DC/01'},{...allocation,ArmId:'b',StudentRef:'DC/02'}]};
  let setting=null;
  const ctx=vm.createContext({displayStudents:rows=>rows,academicResultBatchRecipients:async()=>[{StudentRef:'DC/01',StudentName:'Ada'}],Date,TextEncoder,Uint8Array,crypto:webcrypto,
    clean:v=>String(v??'').trim(),lower:v=>String(v??'').toLowerCase(),statusActive:row=>row.Status !== 'Inactive',
    generationDigest:async v=>JSON.stringify(v),writePrecondition:()=>({}),auditWrite:()=>({}),
    getDocument:async()=>setting,commitAcademicBatch:async(_,writes)=>{setting=writes[0].data;},
    assertReference:x=>x,actorUsername:u=>u.username,findById:r=>r[0],failure:(s,status)=>Object.assign(new Error(s),{status}),
    academicOperationalContext:async(_,user)=>({state,permissions:academicManagementCapabilities(user),scope:{branchId:'main',section:'secondary'}})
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
  const assistant = {role:'Teacher',username:'assistant'};
  const assignment = {...allocation,AllocationRole:'Assistant Teacher',TeacherUsername:'assistant'};
  for (const change of [{ArmId:'b'}, {ClassId:'g8'}, {TermId:'previous'}, {SessionId:'other'},
    {Status:'Inactive'}, {AllocationRole:'Subject Teacher'}]) {
    state.teacherAllocations.push({...assignment,...change});
    await assert.rejects(call(assistant),{status:403});
    state.teacherAllocations.pop();
  }
  state.teacherAllocations.push(assignment);
  const ict = {role:'ICT',username:'ict',edition:'school',allowedSections:['academics']};
  await assert.rejects(call(ict),{status:403});
  for (const viewer of [assistant,academicWebActor(ict)]) {
    const result = await call(viewer);
    assert.deepEqual(result.codes,list.codes);
    assert.equal(result.canManage,false);
    await assert.rejects(call(viewer,true,false),{status:403});
  }
  await call(admin,true,false);
  assert.equal((await call(teacher)).codes.length,0);
});
