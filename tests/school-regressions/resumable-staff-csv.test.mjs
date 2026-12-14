import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {harness, actor, admin} from '../helpers/staff-account-harness.mjs';
import {ORGANIZATION_EDITIONS} from '../../functions/lib/organization-config.js';

const source=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const client=part('function parseCsv(','async function academicUnzipEntries(')
  +part('async function sha256Hex(','async function academicCbtScorePayloadDigest(')
  +part('const STAFF_IMPORT_REQUIRED_COLUMNS','function renderStaffSecurityActivity(');
const csv=n=>'Username,FirstName,Surname,Password\n'+Array.from({length:n},(_,i)=>'user'+i+',Test,Person,'+(i===0?'SyntheticPass01':'')).join('\n');

function screen(user, request, storage = new Map()) {
  const status={},button={textContent:'Upload Staff CSV',isConnected:true};
  const context=vm.createContext({
    currentUser:user,selectedBranchId:'main',resolveDashboardEdition:u=>u.edition,
    crypto,TextEncoder,clean:v=>String(v??'').trim(),
    sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    document:{getElementById:id=>id==='uploadStaffCsv'?button:status},
    setButtonLoading:(b,on)=>b.disabled=on,setStatus:(s,message)=>s.message=message,
    staffUserRequest:request,loadStaffUsers:async()=>{}
  });
  vm.runInContext(client,context);
  return async text=>{
    const input={files:[{text:async()=>text}],dataset:{},isConnected:true};
    await context.importStaffCsv({currentTarget:input});
    assert.equal(input.value,'');
    assert.equal(button.disabled,false);
    return status.message;
  };
}

// Main branch Super Admin selects Upload Staff CSV, loses the response after a
// committed batch, reloads Staff accounts and selects the identical file again.
for(const edition of ORGANIZATION_EDITIONS) test(edition+': resume 1,000 staff without repeating account or password writes',async()=>{
  const h=harness([admin('owner',edition)]),user={...actor(edition),branchId:'main'},storage=new Map();
  let drop=true, replayed=0;
  const request=async(action,body)=>{
    assert.equal(action,'import');
    const result=await h.context.importUsers({},user,body);
    if(result.replayed) replayed++;
    if(drop && h.batches.length===2) {drop=false;throw Error('Connection lost');}
    return result;
  };
  const file=csv(1000);
  const interrupted=await screen(user,request,storage)(file);
  assert.match(interrupted,/same CSV.*resume/i);
  assert.doesNotMatch(JSON.stringify([...storage]),/SyntheticPass01|user0|Person/);
  const result=await screen(user,request,storage)(file);
  assert.match(result,/1,?000 staff account/);
  assert.ok(replayed>=1);
  const writes=h.batches.flat().filter(w=>w.collectionPath==='staffUsers');
  assert.equal(writes.length,1000);
  assert.equal(new Set(writes.map(w=>w.documentId)).size,1000);
  assert.ok(h.batches.every(batch=>batch.filter(w=>w.collectionPath==='staffUsers').length<=25));
  assert.equal(storage.size,0);
});

test('staff CSV checks the complete file before writing any staff account',async()=>{
  let calls=0;
  const upload=screen(actor(),async()=>{calls++;return {imported:0};});
  assert.match(await upload(csv(1001)),/1,000/);
  assert.match(await upload(csv(30)+'\nUSER0,Duplicate,Name,'),/duplicate username/i);
  assert.equal(calls,0);
});

test('the staff service rejects oversized batches instead of silently dropping rows',async()=>{
  const h=harness([admin('owner')]);
  await assert.rejects(h.context.importUsers({},actor(),{users:Array(501).fill({})}),/batch/i);
  assert.equal(h.batches.length,0);
});

test('retries are scoped to the importing admin, branch, edition and batch',async()=>{
  const h=harness([admin('owner')]),user={...actor(),branchId:'main'};
  const payload={importId:crypto.randomUUID(),offset:0,total:1,users:[{Username:'demo',FirstName:'First',Surname:'Last'}]};
  const run=(who=user,body=payload)=>h.context.importUsers({},who,body);
  assert.equal((await run()).imported,1);
  for(const other of [{username:'someone'},{branchId:'east'},{edition:'faith'}])
    await assert.rejects(run({...user,...other}),e=>e.status===409);
  await assert.rejects(run(user,{...payload,total:1001}),e=>e.status===400);
  await assert.rejects(run(user,{...payload,users:[{...payload.users[0],Username:'different'}]}),e=>e.status===409);
  assert.equal((await run()).replayed,true);
  assert.equal(h.batches.length,1);
});

test('password-heavy files use small batches and an intentional later import is a new operation',async()=>{
  const batches=[];
  const select=screen(actor(),async(action,body)=>{
    batches.push(body);
    return {imported:body.users.length};
  });
  const file='Username,FirstName,Surname,Password\n'+Array.from({length:11},(_,i)=>'demo'+i+',Test,Person,Example01').join('\n');
  await select(file);
  await select(file);
  assert.deepEqual(batches.map(b=>b.users.length),[5,5,1,5,5,1]);
  assert.notEqual(batches[0].importId,batches[3].importId);
});
