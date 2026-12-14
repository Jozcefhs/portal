import test from 'node:test';
import assert from 'node:assert/strict';
import vm from '../helpers/module-policy-vm.mjs';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as workflow from '../../functions/lib/requisition-workflow.js';
import { resolveOrganizationConfig } from '../../functions/lib/organization-config.js';
import { assignedStaffBranches } from '../../functions/lib/staff-branch-access.js';
import { sectionAccessFor } from '../../functions/lib/staff-auth.js';
import { normalizeSchoolStructure } from '../../functions/lib/school-scope.js';
import { buildRequisitionResubmission } from '../../functions/api/finance-workflow.js';
import { staffRequisitionEventNotification } from '../../functions/lib/notifications.js';

const source = readFileSync(new URL('../../functions/lib/approval-settings.js', import.meta.url),'utf8')
  .replace(/^import .*;\r?\n/gm,'').replaceAll('export ','');
const manager = {username:'owner', assignedRole:'Super Admin',branchAccess:'all'};
const local = { ...manager,username:'local',branchAccess:'selected',assignedBranchIds:['east'],branchId:'east' };
const policies = {staff:['director'],vendor:['accounts']};
const route = {name:'Purchases',minimum:0,levels:[
  {number:30,name:'Release',mode:'any',officers:['chief']},
  {number:10,name:'Review',mode:'all',officers:['alice','ben']}
]};
function sample(edition) {
  const db = new Map([['schoolStructure',{Branches:[{Id:'east',Name:'East'},{Id:'west',Name:'West'}]}]]);
  const users = ['alice','ben','chief','east-only','inactive'].map(Username=>({Username,Role:'Director',TabAccess:['financeRequests','vendorSettlements'],
    Active: Username!=='inactive',BranchId:Username==='east-only'?'east':''}));
  const api=vm.runInNewContext(source+'\n({handleApprovalSettings,approvalSnapshot})',{
    ...workflow,crypto:webcrypto,assignedStaffBranches,normalizeSchoolStructure,resolveOrganizationConfig,
    sectionAccessFor,
    listCollection:async()=>users,getDocument:async(_env,_c,key)=>structuredClone(db.get(key)||null),
    batchCommitDocuments:async(_env,writes)=>{for (const w of writes) db.set(w.documentId,{...structuredClone(w.data),__updateTime:webcrypto.randomUUID()});}
  });
  const env={ORGANISATION_EDITION:edition};
  return {run:(body,user=manager)=>api.handleApprovalSettings(env,user,body),
    snapshot:(kind,branch,value=500,username)=>api.approvalSnapshot(env,kind,branch,value,username)};
}

for (const edition of ['school','faith','organization']) test(edition+' finance manager saves numbered routes, East overrides staff only, officers must sign in order',async()=>{
  const f=sample(edition);
  await f.run({action:'save',scope:'',policies,routes:{staff:[route,{...route,name:'Large',minimum:1000}],vendor:[route]}});
  const original=await f.snapshot('staff','east');
  assert.equal(original.Name,'Purchases');
  await assert.rejects(f.snapshot('staff','east',500,'alice'),e=>e.status===409);
  assert.equal((await f.snapshot('staff','west',1000)).Name,'Large');
  const override={...route,name:'East supplies',levels:[{number:3,name:'East review',mode:'any',officers:['east-only']}]};
  const save={action:'save',scope:'east',policies,routes:{staff:[override],vendor:[]}};
  await f.run(save,local);
  assert.equal((await f.snapshot('staff','east')).Name,'East supplies');
  assert.equal((await f.snapshot('vendor','east')).Name,'Purchases');
  assert.equal((await f.snapshot('staff','west')).Name,'Purchases');
  await assert.rejects(f.run({...save,scope:'west'},local), e=>e.status===403);
  await assert.rejects(f.run({...save,scope:''},local), e=>e.status===403);
  await assert.rejects(f.run(save,local), e=>e.status===409);
  const east=await f.run({action:'get',scope:'east'},local);
  assert.equal(east.routes.staff[0].name,'East supplies');
  await f.run({...save,recordVersion:east.recordVersion,routes:{staff:[],vendor:[]}},local);
  assert.equal((await f.snapshot('staff','east')).Name,'Purchases');
  for (const kind of ['staff','vendor']) {
    const r={BranchId:'east',ExpenseNo:'REQ',RequestedByUsername:'staff',Amount:500,Date:'2026-12-14',Status:'Submitted',
      ApprovalFlow:kind==='staff'?original:await f.snapshot(kind,'east'),...(kind==='vendor'?{SettlementId:'VR',AmountCents:50000}:{})};
    const decide=(username,status,extra={})=>workflow.assertRequisitionTransition(r,{username,role:'Super Admin',branchId:'east',...extra},status);
    assert.throws(()=>decide('chief','Approved'), e=>e.status===403);
    assert.throws(()=>decide('alice','Submitted',{branchId:'west'}),e=>e.status===403);
    assert.throws(()=>decide('alice','Approved'),e=>e.status===409);
    assert.equal(decide('alice','Rejected').event,'Rejected');
    let partial;
    for (const username of ['alice','ben','chief']) {
      const pending=workflow.requisitionPendingTransition(r);
      assert.equal(pending.level,username==='chief'?30:10);
      const t=decide(username,pending.nextStatus);
      Object.assign(r,workflow.approvalDecisionFields(r,t,{username},'now','Password','OK'),{Status:t.nextStatus});
      if(username==='alice') {
        partial=structuredClone(r);
        assert.throws(()=>decide('alice','Submitted'), e=>e.status===403);
        assert.deepEqual(staffRequisitionEventNotification(r,'Reviewed').TargetUsernames,['ben']);
      }
    }
    assert.equal(r.Status,'Approved');
    assert.equal(r.ApprovalDecisions.length,3);
    assert.equal(workflow.requisitionPendingTransition(r).stage,'posting');
    if(kind==='staff') {
      const revise=amount=>buildRequisitionResubmission(partial,{date:r.Date,amount,description:'Updated'},{username:'editor'}).payload;
      assert.equal(workflow.requisitionPendingTransition(revise(600)).level,10);
      assert.throws(()=>revise(1000),e=>e.status===409);
    }
  }
});
test('settings reject duplicate levels, unavailable officers and ambiguous routes',async()=>{
  const f=sample('school');
  for(const levels of [[],[route.levels[0],route.levels[0]],...['inactive','east-only','unknown'].map(id=>[{...route.levels[0],officers:[id]}])]) {
    await assert.rejects(f.run({action:'save',scope:'',policies,routes:{staff:[{...route,levels}],vendor:[]}}),e=>e.status===400);
  }
  await assert.rejects(f.run({action:'save',scope:'',policies,routes:{staff:[route,route],vendor:[]}}),e=>e.status===400);
});

test('administrator switches to East, adds a level and officer, saves, reopens and verifies organisation defaults',()=>{
  const editor=readFileSync(new URL('../../js/requisition-approval-settings.js',import.meta.url),'utf8').replace('export async','async');
  const directory=mkdtempSync(join(tmpdir(),'approval-routes-'));
  try {
    const path=join(directory,'sample.html');
    writeFileSync(path,`<!doctype html><body><output id="observed"></output><script>
    ${editor}
    (async()=>{
      const records={};
      const call=async body=>{
        if(body.action==='save'){records[body.scope]=structuredClone(body.routes);return {message:'Saved'};}
        return {edition:'school',scope:body.scope||'',organisation:true,branches:[{Id:'east',Name:'East'}],
          officers:[{name:'Alex',username:'alex',role:'Admin',kinds:['staff','imprest','bill']}],stages:[{id:'director',label:'Director'}],
          policies:{staff:['director'],vendor:['director']},routes:structuredClone(records[body.scope]||{staff:[],vendor:[]})};
      };
      const find=s=>document.querySelector('dialog[open] '+s),wait=()=>new Promise(r=>setTimeout(r,10));
      const enter=(s,value)=>{const el=find(s);el.value=value;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));};
      await openRequisitionApprovalSettings(call);
      enter('[name=scope]','east');await wait();
      find('[data-add-route]').click();
      enter('[data-route] [data-field=name]','Branch supplies');
      enter('[data-level] [data-field=name]','Branch review');
      enter('[data-field=number]','7');
      enter('[data-officer]','alex');
      for(const kind of ['imprest','bill']){
        const prefix='[data-kind='+kind+'] ';
        find(prefix+'[data-add-route]').click();
        enter(prefix+'[data-route] [data-field=name]',kind+' route');
        enter(prefix+'[data-level] [data-field=name]','Accounts signoff');
        enter(prefix+'[data-officer]','alex');
      }
      find('[type=submit]').click();await wait();
      find('form [data-close]').click();await wait();
      await openRequisitionApprovalSettings(call);
      const inherited=find('[data-path=staff]').textContent;
      enter('[name=scope]','east');await wait();
      document.querySelector('output').textContent=JSON.stringify({inherited,preview:find('[data-path=staff]').textContent,records,
        bill:find('[data-path=bill]').textContent,imprest:find('[data-path=imprest]').textContent});
    })().catch(e=>document.querySelector('output').textContent=e.message);
    </script>`);
    const chrome=process.env.CHROME_BIN || (process.platform==='win32'
      ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
        .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
      : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
    const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+join(directory,'profile'),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(path).href],
      {encoding:'utf8',timeout:45000,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const value=html.match(/<output id="observed">([^<]*)<\/output>/)?.[1];
    assert.ok(value?.startsWith('{'),value||'Save did not complete');
    const {inherited,preview,records,bill,imprest}=JSON.parse(value);
    assert.match(bill,/bill route.*Accounts signoff.*alex/);
    assert.match(imprest,/imprest route.*Accounts signoff.*alex/);
    assert.match(inherited,/Director/);
    assert.match(preview,/Branch supplies.*7. Branch review.*alex/);
    assert.deepEqual(Object.keys(records),['east']);
    assert.deepEqual(records.east.vendor,[]);
  } finally { rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:150}); }
});
