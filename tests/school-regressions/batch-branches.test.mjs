import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as api from '../../functions/api/organisation-branches.js';
import { normalizeSchoolStructure } from '../../functions/lib/school-scope.js';
import { applyStaffBranchContext } from '../../functions/lib/staff-branch-context.js';
import * as manager from '../../js/organisation-branches.js';

function fixture() {
  const original = { Id:'hill', Name:'Hill, West', extra:'0007' };
  let saved = { Branches:['Main Branch', original], ActiveBranchId:'hill', __updateTime:'0' };
  let writes = 0;
  const read = async () => structuredClone(saved);
  async function commit(env, [write]) {
    if (write.updateTime !== saved.__updateTime) throw Object.assign(new Error('Concurrent update'), {code:'FIRESTORE_WRITE_CONFLICT'});
    assert.deepEqual(write.updateMask,['UpdatedBy','UpdatedAt']);
    assert.equal(write.appendToArray.fieldPath,'Branches');
    saved = { ...saved, ...write.data, Branches:[...saved.Branches, ...write.appendToArray.values], __updateTime:String(++writes) };
  }
  return { read, original, count:()=>writes, run:(names, preview=false)=>api.createBranches({}, 'owner', names, preview, read, commit) };
}

test('faith Super Admin previews 2,000 names, saves once, retries after a lost response and switches to the last branch', async()=>{
  const owner = { edition:'faith', role:'Super Admin', branchAccess:'all', canSwitchBranches:true, subscriptionActive:true };
  api.requireBranchOwner(owner);
  const f = fixture();
  const names = Array.from({length:1998},(_,i)=>'District '+(i+1)).concat(' DISTRICT  2 ',' main BRANCH ');
  const preview = await f.run(names,true);
  assert.equal(preview.items.filter(row=>row.state==='new').length,1998);
  assert.equal(f.count(),0);
  assert.equal((await f.run(names)).createdCount,1998);
  const retry = await f.run(names);
  assert.equal(retry.createdCount,0);
  assert.equal(retry.branches.length,2000);
  assert.equal(f.count(),1);
  const saved = await f.read();
  assert.deepEqual(saved.Branches[1],f.original);
  assert.equal(saved.ActiveBranchId,'hill');
  const structure = normalizeSchoolStructure(saved);
  assert.equal(applyStaffBranchContext(owner,'district-1998',structure).branchId,'district-1998');
  assert.throws(()=>applyStaffBranchContext({branchAccess:'selected',assignedBranchIds:['hill']},'district-1998',structure),{status:403});
});

test('2,000 new branches fit in one write and an oversized directory is rejected before writing',async()=>{
  const f = fixture();
  const names = Array.from({length:2000},(_,i)=>'Office '+i);
  const saved = await f.run(names);
  assert.equal(saved.createdCount,2000);
  assert.equal(saved.branches.length,2002);
  assert.equal(f.count(),1);
  const large = names.map(name=>name+' extension '+'界'.repeat(135));
  await assert.rejects(f.run(large,true),{status:413});
  await assert.rejects(f.run(large),{status:413});
  assert.equal(f.count(),1);
});

test('bad names, reused IDs and too many names block the whole batch; concurrent saves preserve other additions', async()=>{
  const f = fixture();
  for (const names of [['North','North!'],['East','Hill'],['East','all'],['East',{}],Array(2001).fill('South')]) {
    await assert.rejects(f.run(names),e=>[400,409,413].includes(e.status));
  }
  assert.equal(f.count(),0);
  await Promise.all([f.run(['North','East']), f.run(['East','West'])]);
  assert.deepEqual((await f.read()).Branches.slice(2).map(b=>b.Id),['north','east','west']);
});

test('single-column CSV keeps commas and quotes inside a branch and rejects extra columns',()=>{
  assert.deepEqual(manager.readBranchCsv('\uFEFFBranch name\r\n"Central, ""East"""\r\n\r\nRiver'),['Central, "East"','River']);
  assert.throws(()=>manager.readBranchCsv('Branch name,City\nNorth,Park'));
  assert.throws(()=>manager.readBranchCsv('"North'));
});

test('organisation owner opens Manage branches, pastes comma-separated names, previews, saves and finds the final branch',()=>{
  const editor=readFileSync(new URL('../../js/organisation-branches.js',import.meta.url),'utf8').replaceAll('export ','');
  const directory=mkdtempSync(join(tmpdir(),'batch-branches-'));
  try {
    const path=join(directory,'sample.html');
    writeFileSync(path,`<!doctype html><body><output id="observed"></output><script>
    ${editor}
    (async()=>{
      const initial=[{id:'main',name:'Main Branch'},{id:'old',name:'Old, Combined'}];
      let saved=initial, calls=[];
      const fetcher=async (url,options)=>{
        const {names,preview}=JSON.parse(options.body);
        calls.push({names,preview});
        const items=names.map(name=>({name,state:name==='Main Branch'?'existing':'new'}));
        const additions=items.filter(row=>row.state==='new').map(({name})=>({name,id:name.toLowerCase()}));
        return {ok:true,json:async()=>preview?{ok:true,items}:{ok:true,branches:[...initial,...additions],createdCount:additions.length}};
      };
      openBranchManager(fetcher,new AbortController().signal,initial,rows=>saved=rows);
      const find=s=>document.querySelector('dialog '+s),wait=()=>new Promise(r=>setTimeout(r,10));
      const enter=(s,value)=>{const el=find(s);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};
      if(!find('[data-batch]'))throw Error('No batch creation option in Manage branches');
      find('[data-batch]').click();
      enter('textarea','North, East, Main Branch, South');
      find('[data-preview]').click();await wait();
      const before=saved.length, label=find('[data-save]').textContent;
      enter('textarea','North, East, Main Branch, West');
      if(!find('[data-save]').disabled)throw Error('Stale preview still accepted');
      find('[data-preview]').click();await wait();
      find('[data-save]').click();await wait();
      enter('[type=search]','west');
      const first={calls:calls.slice(),before,label,saved,visible:find('ul').textContent};
      const file=find('[type=file]'), transfer=new DataTransfer();
      const csv=['Branch name',...Array.from({length:2000},(_,i)=>'"Area, '+(i+1)+'"')].join('\\n');
      transfer.items.add(new File([csv],'branches.csv',{type:'text/csv'}));
      file.files=transfer.files;
      file.dispatchEvent(new Event('change'));
      for(let i=0;i<30 && !find('textarea').value;i++)await wait();
      find('[data-preview]').click();await wait();
      first.fileLabel=find('[data-save]').textContent;
      find('[data-save]').click();await wait();
      first.pageSize=find('ul').children.length;
      enter('[type=search]','Area, 2000');
      first.last=find('ul').textContent;
      document.querySelector('output').textContent=JSON.stringify(first);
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
    const {calls,before,label,saved,visible,fileLabel,pageSize,last}=JSON.parse(value);
    assert.match(fileLabel,/Create 2000 branches/i);
    assert.equal(pageSize,20);
    assert.equal(last,'Area, 2000');
    assert.equal(before,2);
    assert.match(label,/Create 3 branches/i);
    assert.deepEqual(calls.map(c=>c.preview),[true,true,false]);
    assert.deepEqual(saved.map(b=>b.name),['Main Branch','Old, Combined','North','East','West']);
    assert.equal(visible,'West');
  } finally { rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:150}); }
});
