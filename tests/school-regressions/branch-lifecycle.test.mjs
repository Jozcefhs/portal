import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { branchesInUse } from '../../functions/lib/branch-lifecycle.js';
import { checkDesktopBranches, checkBranchAdditions } from '../../functions/lib/branch-retirements.js';
import * as api from '../../functions/api/organisation-branches.js';
import { desktopBranchRows, mergeDesktopBranches } from '../../functions/lib/branch-school-presentation.js';
import { applyStaffBranchContext } from '../../functions/lib/staff-branch-context.js';
import { normalizeSchoolStructure } from '../../functions/lib/school-scope.js';
import { directoryWrites, hydrateDirectory } from '../../functions/lib/firestore.js';

const owner={username:'owner',role:'Super Admin',edition:'faith',branchAccess:'all',canSwitchBranches:true,subscriptionActive:true};
const main={Id:'main',Name:'Main Branch'}, west={Id:'west',Name:'West, UK',RegionalLocale:{Currency:'GBP'},Extra:'001'};
function fixture(rows=[main,west,{Id:'new',Name:'New'},{Id:'south',Name:'South'}]) {
  const saved={Branches:structuredClone(rows),ActiveBranchId:'main',__updateTime:'v1'};
  const retired=new Map(), commits=[], used=new Set(['west']);
  const io={
    get:async(_,c,id)=>id==='schoolStructure'?structuredClone(saved):null,
    list:async(env,collection)=>collection==='branchRetirements'?[...retired.values()]:[],
    used:async()=>new Set(used),
    commit:async(env,writes)=>{
      const root=writes.find(w=>w.documentId==='schoolStructure');
      assert.equal(root.updateTime,saved.__updateTime);
      assert.ok(writes.some(w=>w.collectionPath==='staffSecurityAudit'&&w.data.Username==='owner'));
      commits.push(writes);
      Object.assign(saved,root.data,{__updateTime:'v'+(commits.length+1)});
      for(const w of writes.filter(w=>w.collectionPath==='branchRetirements')){
        if(w.operation==='delete') retired.delete(w.documentId);
        else retired.set(w.documentId,{...w.data,__id:w.documentId,__updateTime:saved.__updateTime});
      }
    }
  };
  const run=(body,user=owner)=>api.branchLifecycle({},user,body,io);
  async function review(action,ids,user=owner) {
    const preview=await run({action,ids,preview:true},user);
    return {preview,confirm:()=>run({action,ids,preview:false,version:preview.version,confirmation:action.toUpperCase()},user)};
  }
  return {saved,retired,io,commits,used,run,review};
}

test('Organisation-wide Super Admin reviews branches, archives a used branch, reloads the desktop profile and restores the original ID',async()=>{
  assert.equal(typeof api.branchLifecycle,'function','Manage branches has no archive or restore action');
  for(const edition of ['faith','school','organization']){
    const f=fixture(), user={...owner,edition};
    const original=desktopBranchRows(f.saved.Branches);
    const {confirm}=await f.review('archive',['west'],user);
    assert.equal(f.commits.length,0);
    const result=await confirm();
    assert.deepEqual(result.branches.map(b=>b.id),['main','new','south']);
    const active=normalizeSchoolStructure(f.saved);
    assert.ok(!desktopBranchRows(active.Branches).some(b=>b.Id==='west'));
    assert.throws(()=>applyStaffBranchContext({branchId:'west'},'',active),/no longer|archived/);
    const stale=mergeDesktopBranches(original,active.Branches,'main');
    await assert.rejects(checkBranchAdditions({},f.saved,stale,f.io.list),/archived|retired/i);
    await assert.rejects(checkBranchAdditions({},f.saved,[{Id:'another',Name:original[1].Name}],f.io.list),{status:409});
    assert.deepEqual((await f.run({action:'directory'},user)).archived.map(b=>b.id),['west']);
    await (await f.review('restore',['west'],user)).confirm();
    assert.deepEqual(f.saved.Branches.find(b=>b.Id==='west'),west);
    assert.ok(desktopBranchRows(f.saved.Branches).some(b=>b.Id==='west'));
    assert.equal(f.retired.size,0);
    assert.equal(f.used.has('west'),true);
  }
});

test('Delete checks Main, working branch, permissions, existing activity, typed confirmation and concurrent changes before one batch commit',async()=>{
  assert.ok(api.branchLifecycle,'Branch deletion is missing');
  const f=fixture();
  for(const override of [{role:'Admin'},{assignedRole:'Manager'},{assignedBranchIds:['new']},{branchAccess:'selected'},{subscriptionReadOnly:true}]){
    await assert.rejects(f.run({action:'directory'},{...owner,...override}),{status:403});
  }
  for(const id of ['main','west','unknown']){
    const {preview,confirm}=await f.review('delete',['new',id]);
    assert.ok(preview.items.find(row=>row.id===id).issue);
    await assert.rejects(confirm);
  }
  assert.ok((await f.review('archive',['new'],{...owner,branchId:'new'})).preview.items[0].issue);
  const p=await f.review('delete',['new','south']);
  await assert.rejects(f.run({action:'delete',ids:['new','south'],version:p.preview.version,preview:false}));
  f.used.add('south');
  await assert.rejects(p.confirm);
  f.used.delete('south');
  f.saved.__updateTime='concurrent';
  await assert.rejects(p.confirm,{status:409});
  assert.equal(f.commits.length,0);
  await (await f.review('delete',['new','south'])).confirm();
  assert.equal(f.commits.length,1);
  assert.deepEqual(f.saved.Branches,[main,west]);
  assert.deepEqual((await f.run({action:'directory'})).archived,[]);
  await assert.rejects((await f.review('restore',['new'])).confirm);
  assert.ok(!f.commits.flat().some(w=>w.collectionPath==='payments'));
});

test('Batch archive across a desktop directory page boundary never leaves a stale page pointer',async()=>{
  assert.ok(api.branchLifecycle);
  const f=fixture([main,...Array.from({length:1000},(_,i)=>({Id:'unit-'+i,Name:'Unit '+i}))]);
  f.saved.BranchPages={Revision:'old',Total:1001,Count:1};
  await (await f.review('archive',['unit-999','unit-998'])).confirm();
  const [write]=directoryWrites(f.commits[0].find(w=>w.documentId==='schoolStructure'));
  assert.ok(write.updateMask.includes('BranchPages'));
  assert.ok(f.commits[0].some(w=>w.documentId==='branch-directory-0'&&w.operation==='delete'));
  assert.equal((await hydrateDirectory(write.data,()=>assert.fail('stale page'))).Branches.length,999);
});

test('Used branch detection covers nested records, staff, devices, transfers and later pages, failing closed on an incomplete read',async()=>{
  const targets=['school','church','officer','device','payment','transfer','empty'].map(id=>({id,name:id+' branch'}));
  const collections={
    settings:[{__id:'schoolStructure',Branches:[{Id:'empty'}]},{__id:'branch-directory-0',Branches:['empty']}],
    staffUsers:[{__id:'staff',BranchIds:['officer']}],
    desktopDevices:[{__id:'device-12',DeviceBranchId:'device'}],
    ledger:[{__id:'pay',branchId:'payment'},{__id:'tx',DestinationBranchId:'transfer'}],
    schoolBranches:[{__id:'school'}],organisationBranches:[{__id:'church'}],
    regionalBranches:[{__id:'empty',BranchId:'empty'}]
  };
  const roots=async()=>Object.keys(collections);
  const page=async(env,collection,options)=>{
    assert.ok(options.select.includes('BranchId'));
    assert.equal(new URLSearchParams(options.query).get('showMissing'),'true');
    assert.ok(new URLSearchParams(options.query).get('readTime'));
    if(collection==='ledger'&&!options.pageToken)return {documents:[{__id:'old'}],nextPageToken:'more'};
    if(collection==='ledger')assert.equal(options.pageToken,'more');
    return {documents:collections[collection]};
  };
  const used=await branchesInUse({},targets,roots,page,{
    children:async(_,path)=>path==='schoolBranches/school'?['attendance']:['churchDonations']
  });
  assert.deepEqual([...used].sort(),['church','device','officer','payment','school','transfer']);
  const f=fixture();
  f.io.used=()=>branchesInUse({},targets,roots,async()=>{throw new Error('partial');});
  await assert.rejects(f.review('delete',['new']),/could not verify/i);
  assert.equal(f.commits.length,0);
});

test('An archived branch is excluded from staff and desktop work while remaining assignments still work',async()=>{
  const user={branchId:'west',branchAccess:'selected',assignedBranchIds:['west','south']};
  const directory={Branches:[main,west,{Id:'south',Name:'South'}],InactiveBranchIds:['west']};
  const active=applyStaffBranchContext(user,'',directory);
  assert.deepEqual(active.assignedBranchIds,['south']);
  assert.equal(active.branchId,'south');
  assert.throws(()=>applyStaffBranchContext(user,'west',directory),{status:403});
  assert.throws(()=>applyStaffBranchContext({branchId:'west'},'',directory),{status:403});
  const read=async()=>directory;
  await assert.rejects(checkDesktopBranches({},'saveSchoolProfile',{BranchId:'west'},read),{status:409});
  await assert.rejects(checkDesktopBranches({},'getSchoolProfile',{DeviceBranchId:'west'},read),{status:409});
  await checkDesktopBranches({},'getSchoolProfile',{BranchId:'west'},read);
  await assert.rejects(checkDesktopBranches({},'sync',{rows:[{branchId:'west'}]},read),{status:409});
  await assert.rejects(checkDesktopBranches({},'sync',{record:{ScopePath:'organisationBranches/west/attendance'}},read),{status:409});
  await checkDesktopBranches({},'saveSchoolProfile',{BranchId:'south'},read);
});

test('The regional manager retains coverage of active branches, with the last managed branch protected',async()=>{
  const f=fixture([main,{...west,RegionUnit:'north'},{Id:'south',Name:'South',RegionUnit:'north'}]);
  const staff={Username:'alex',OrganisationEdition:'faith',Role:'Management',RegionalManager:true,RegionalOriginalBranches:['south'],
    BranchAccess:'selected',BranchId:'west',BranchIds:['west','south'],__id:'alex',__updateTime:'v1'};
  const {get,list}=f.io;
  f.io.get=async(e,c,id)=>id==='regionalManagement'?{Units:[{id:'north',name:'North',manager:'alex',parent:''}],__updateTime:'t1'}:get(e,c,id);
  f.io.list=async(e,c)=>c==='staffUsers'?[staff]:list(e,c);
  const {preview,confirm}=await f.review('archive',['west']);
  assert.equal(preview.effects[0].removed,1);
  await confirm();
  const change=f.commits[0].find(w=>w.collectionPath==='staffUsers');
  assert.deepEqual(change.data.BranchIds,['south']);
  Object.assign(staff,change.data);
  await assert.rejects(f.review('archive',['south']),/every manager/i);
  await (await f.review('restore',['west'])).confirm();
  assert.deepEqual(f.commits[1].find(w=>w.collectionPath==='staffUsers').data.BranchIds,['south','west']);
  assert.equal(f.commits[1].find(w=>w.collectionPath==='regionalBranches').data.UnitId,'north');
});

test('Manage branches offers a reviewed batch action, protects Main and refreshes the selector after archive and restore',()=>{
  const editor=readFileSync(new URL('../../js/organisation-branches.js',import.meta.url),'utf8').replaceAll('export ','');
  const directory=mkdtempSync(join(tmpdir(),'lifecycle-'));
  try {
    const path=join(directory,'sample.html');
    writeFileSync(path,`<!doctype html><body><output id="observed"></output><script>
    ${editor}
    (async()=>{
      let rows=[{id:'main',name:'Main Branch'},{id:'a',name:'Test A'},{id:'b',name:'Test B'}],archived=[],saved=[],calls=[];
      const fetcher=async(url,options)=>{
        const {action,ids,preview,confirmation}=JSON.parse(options.body);
        calls.push([action,preview,confirmation]);
        const items=(ids||[]).map(id=>({id,name:'Test '+id}));
        if(preview===false){
          if(action==='archive'){archived=rows.slice(1);rows=rows.slice(0,1);}
          if(action==='restore'){rows=rows.concat(archived);archived=[];}
          if(action==='delete') rows=rows.slice(0,1);
        }
        return {ok:true,json:async()=>({ok:true,branches:rows,archived,items,version:'v1',changed:items.length})};
      };
      openBranchManager(fetcher,new AbortController().signal,rows,next=>saved.push(next.length));
      const find=s=>document.querySelector('dialog '+s), click=async s=>{find(s).click();await new Promise(r=>setTimeout(r,10));};
      if(!find('[data-manage]'))throw Error('No lifecycle controls in Manage branches');
      await click('[data-manage]');
      if(!find('[data-branch-id="main"]').disabled)throw Error('Main is selectable');
      await click('[data-select-page]');
      await click('[data-action="archive"]');
      if(saved.length)throw Error('Preview changed the directory');
      await click('[data-confirm]');
      await click('[data-archived]');
      await click('[data-select-page]');
      await click('[data-action="restore"]');
      await click('[data-confirm]');
      await click('[data-active]');
      await click('[data-select-page]');
      await click('[data-action="delete"]');
      if(!find('[data-confirm]').disabled)throw Error('Delete did not require confirmation');
      const input=find('[data-phrase]');
      input.value='DELETE';input.dispatchEvent(new Event('input'));
      await click('[data-confirm]');
      document.querySelector('output').textContent=JSON.stringify({calls,saved});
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
    const {calls,saved}=JSON.parse(value);
    assert.deepEqual(saved,[1,3,1]);
    assert.deepEqual(calls.filter(row=>row[1]===false).map(row=>row[2]),['ARCHIVE','RESTORE','DELETE']);
  } finally {rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
