import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { directoryWrites, hydrateDirectory, backupJsonValue, firestoreDocumentToObject } from '../../functions/lib/firestore.js';
import { resolveManagerLevels } from '../../functions/lib/approval-settings.js';
import { regionalAction, journalComparison } from '../../functions/lib/regional-management.js';
import { applyStaffBranchContext } from '../../functions/lib/staff-branch-context.js';
import { resolveStaffBranchAssignment } from '../../functions/lib/staff-branch-access.js';
import { parseRegionalCsv } from '../../js/regional-management.js';

function fixture(edition) {
  const owner={username:'hq',role:'Super Admin',edition,branchAccess:'all',canSwitchBranches:true,subscriptionActive:true};
  const docs=new Map([['settings/schoolStructure',{Branches:[{Id:'main',Name:'Main'},{Id:'west',Name:'West'}],ActiveBranchId:'main',__updateTime:'1'}],
    ['staffUsers/alex',{Username:'alex',OrganisationEdition:edition,Role:'Management',BranchAccess:'selected',BranchIds:['west'],BranchId:'west',__id:'alex',__updateTime:'1'}]]);
  let revision=1;
  const db={
    get:async(_,c,id)=>{
      const root=structuredClone(docs.get(c+'/'+id)||null);
      return id==='schoolStructure'?hydrateDirectory(root,key=>structuredClone(docs.get(c+'/'+key))):root;
    },
    list:async()=>[structuredClone(docs.get('staffUsers/alex'))],
    commit:async(_,writes)=>{
      writes=writes.flatMap(directoryWrites);
      for(const w of writes){
        const row=docs.get(w.collectionPath+'/'+w.documentId);
        if(w.updateTime) assert.equal(w.updateTime,row?.__updateTime);
        if(w.exists===false) assert.ok(!row);
      }
      for(const w of writes){
        const k=w.collectionPath+'/'+w.documentId;
        docs.set(k,{...docs.get(k),...structuredClone(w.data),__updateTime:String(++revision)});
      }
    }
  };
  const run=(body,user=owner)=>regionalAction({},user,body,db);
  const save=async body=>run({...body,action:'save',version:(await run({action:'get'})).version});
  return {run,save,docs,owner};
}
const levels=['Region','State','Area'];
const rows=[['West','North','Alpha','Capital'],['River','North','Alpha','Suburbs'],['Park','South','Beta','Market']];
for(const edition of ['faith','organization','school']) test(edition+' HQ imports paths, assigns a regional manager and moves a branch without granting unrelated branches',async()=>{
  const {run,save,docs,owner}=fixture(edition);
  const input={levels,rows};
  const initial=await run({action:'get'});
  const preview=await run({...input,action:'preview',version:initial.version});
  assert.equal(preview.created,2);
  assert.equal(docs.size,2);
  const state=await save(input);
  const north=state.units.find(u=>u.name==='North');
  const south=state.units.find(u=>u.name==='South');
  await assert.rejects(run({...input,action:'save',version:initial.version}),{status:409});
  await save({assignment:{id:north.id,manager:'alex',permissions:['notices']}});
  const staff=()=>docs.get('staffUsers/alex');
  assert.deepEqual(staff().BranchIds.sort(),['river','west']);
  assert.throws(()=>applyStaffBranchContext(staff(),'park',docs.get('settings/schoolStructure')),{status:403});
  assert.throws(()=>resolveStaffBranchAssignment(owner,{BranchAccess:'all'},staff(),docs.get('settings/schoolStructure')),{status:403});
  const manager={...owner,username:'alex',role:'Management',branchAccess:'selected',assignedBranchIds:['river','west'],branchId:'west'};
  const view=await run({action:'get'},manager);
  assert.equal(view.units.some(u=>u.id===south.id),false);
  await assert.rejects(run({action:'save',levels},manager),{status:403});
  await assert.rejects(run({action:'notice',id:south.id,message:'Wrong scope'},manager),{status:403});
  await run({action:'notice',id:north.id,message:'Monday meeting'},manager);
  await assert.rejects(save({rows:[['River','South','Beta','Market']]}),{status:409});
  await save({move:{ids:['river'],unit:south.id}});
  assert.deepEqual(staff().BranchIds,['west']);
  await save({assignment:{id:north.id,manager:'',permissions:[]}});
  assert.deepEqual(staff().BranchIds,['west']);
  assert.equal(docs.get('settings/schoolStructure').ActiveBranchId,'main');
});
test('owner imports 10,000 independent branch records in five batches, retries and searches the last page',async()=>{
  const {save,run,docs}=fixture('faith');
  for(let i=0;i<5;i++){
    const batch=Array.from({length:2000},(_,j)=>['District '+(i*2000+j),'North','Alpha','Capital']);
    await save({levels,rows:batch});
    if(i===4)await save({levels,rows:batch});
  }
  assert.equal([...docs.keys()].filter(k=>k.startsWith('regionalBranches/')).length,10000);
  assert.equal(docs.get('settings/schoolStructure').BranchPages.Total,10002);
  assert.equal(docs.get('settings/schoolStructure').Branches.length,1000);
  const page=await run({action:'get',query:'District 9999'});
  assert.equal(page.total,1);
  assert.equal(page.branches[0].name,'District 9999');
  assert.ok((await run({action:'get'})).branches.length<=50);
  const last=await run({action:'get',offset:10000});
  assert.equal(last.branches.length,2);
  docs.delete('settings/branch-directory-0');
  await assert.rejects(run({action:'get'}),{status:409});
});
test('CSV matches configured levels, preserves commas and rejects missing parents',()=>{
  assert.deepEqual(parseRegionalCsv('Branch name,Area,State,Region\n"Market, Centre",City,Alpha,North',levels),[['Market, Centre','North','Alpha','City']]);
  assert.throws(()=>parseRegionalCsv('Branch name,Region,State,Area\nPark,North,,City',levels));
});

test('manager levels resolve against the branch path in all four approval workflows and stop for unavailable managers',()=>{
  const tree={Levels:levels,Units:[{id:'a',parent:'',manager:'regional'},{id:'b',parent:'a',manager:'state'}]};
  const route={levels:[{officers:['@unit-manager:1']},{officers:['@unit-manager:0']},{officers:['hq']}]};
  for(const kind of ['staff','vendor','imprest','bill']){
    const officers=['regional','state'].map(username=>({username,kinds:[kind]}));
    const result=resolveManagerLevels(route,tree,{UnitId:'b'},officers,kind);
    assert.deepEqual(result.map(l=>l.officers[0]),['state','regional','hq']);
    assert.throws(()=>resolveManagerLevels(route,tree,{UnitId:'a'},officers,kind),{status:409});
    assert.throws(()=>resolveManagerLevels(route,tree,{UnitId:'b'},officers.slice(1),kind),{status:409});
  }
});

test('journal comparison excludes other regions and drafts and keeps both sides of each posting',()=>{
  const posted={BranchId:'west',Status:'Posted',Lines:[{Debit:1.25},{Credit:1.25}]};
  assert.deepEqual(journalComparison([posted,{...posted,Status:'Draft'},{...posted,BranchId:'north'}],
    [{Id:'west',Name:'West'}],'faith'),[{branch:'West',currency:'Unspecified',postings:1,debits:1.25,credits:1.25}]);
});

test('an administrator cannot grant a whole-organisation or unrelated account regional rights, and notices follow branches',async()=>{
  const {run,save,docs,owner}=fixture('faith');
  const state=await save({rows,levels});
  const north=state.units.find(u=>u.name==='North');
  const viewer=id=>({...owner,username:'resident',role:'Staff',branchAccess:'selected',assignedBranchIds:[id],branchId:id,canSwitchBranches:false});
  const staff=docs.get('staffUsers/alex');
  const assignment={id:north.id,manager:'alex',permissions:['notices']};
  staff.BranchAccess='all';
  await assert.rejects(save({assignment}),{status:403});
  staff.BranchAccess='selected';
  staff.OrganisationEdition='school';
  await assert.rejects(save({assignment}),{status:409});
  assert.ok(!(await run({action:'get'})).staff.length);
  await run({action:'notice',id:north.id,message:'Regional meeting'});
  assert.equal((await run({action:'get'},viewer('river'))).notices[0].message,'Regional meeting');
  assert.deepEqual((await run({action:'get'},viewer('park'))).notices,[]);
  await assert.rejects(run({action:'notice',id:north.id,message:'Unauthorised'},viewer('west')),{status:403});
  await assert.rejects(run({action:'report',id:north.id,metric:'finance'},viewer('west')),{status:403});
  await assert.rejects(run({action:'save',rows,levels},{...owner,subscriptionReadOnly:true}),{status:403});
});


test('ten thousand IDs survive database encoding, including leading zeros and unit assignments',async()=>{
  const rows=Array.from({length:10000},(_,i)=>({Id:String(i).padStart(5,'0'),Name:'Branch '+i,RegionUnit:'unit'}));
  const docs=new Map(directoryWrites({collectionPath:'settings',documentId:'schoolStructure',data:{Branches:rows}}).map(w=>{
    const value=backupJsonValue(w.data);
    assert.ok(JSON.stringify(value).length<900*1024);
    return [w.documentId,firestoreDocumentToObject(value.mapValue)];
  }));
  assert.deepEqual((await hydrateDirectory(docs.get('schoolStructure'),k=>docs.get(k))).Branches,rows);
});

test('faith administrator opens the regional dialog, previews a unit, confirms once, reopens and searches',()=>{
  const editor=readFileSync(new URL('../../js/regional-management.js',import.meta.url),'utf8').replaceAll('export ','');
  const folder=mkdtempSync(join(tmpdir(),'regions-'));
  try{
    const file=join(folder,'index.html');
    writeFileSync(file,`<!doctype html><body><output></output><script>
    ${editor}
    (async()=>{
      let units=[],saves=0,location={};
      const fetcher=async(url,init)=>{
        const b=JSON.parse(init.body);
        if(b.action==='save'){
          saves++;
          if(b.add)units=[{id:'r1',name:b.add.name,parent:'',manager:'',permissions:[]}];
          if(b.locale)location=b.locale;
        }
        return {ok:true,json:async()=>({ok:true,version:'1',owner:true,levels:['Region','Area'],units,staff:[],managed:[],notices:[],
          created:0,addedUnits:1,changed:0,skipped:0,sample:[],effects:[],total:1,branches:[{id:'west',name:'West',unit:'r1',...location}]})};
      };
      const open=()=>openRegionalManagement(fetcher,new AbortController().signal,{edition:'faith'},()=>{},()=>{});
      const find=s=>document.querySelector('dialog[open] '+s),wait=()=>new Promise(r=>setTimeout(r,20));
      await open();if(!find('[data-name]'))throw Error('first '+find('footer')?.textContent);find('[data-name]').value='North';find('[data-add]').click();await wait();
      if(saves||find('[data-confirm]').hidden)throw Error('Missing review');
      find('[data-save]').click();await wait();find('[data-close]').click();await wait();
      await open();if(!find('[type=search]'))throw Error('reopen '+find('footer')?.textContent);find('[type=search]').value='west';find('[data-find]').click();await wait();
      const before=[saves,find('[data-list] tbody').textContent].join(' ');
      if(!decodeURIComponent(find('a[download]').href).includes('Branch name,Region,Area,Branch code,Time zone,Local currency'))throw Error('Wrong template');
      find('[data-location]').click();
      find('[data-zone]').value='Asia/Tokyo';find('[data-currency]').value='jpy';
      find('[data-review-location]').click();await wait();
      if(saves!==1||find('[data-confirm]').hidden||!find('[data-confirm]').textContent.includes('Asia/Tokyo'))throw Error('Missing location review');
      find('[data-save]').click();await wait();find('[data-close]').click();await wait();
      await open();find('[data-location]').click();
      document.querySelector('output').textContent=[before,saves,find('[data-zone]').value,find('[data-currency]').value].join(' ');
    })().catch(e=>document.querySelector('output').textContent=e.message);
    </script>`);
    const chrome=process.env.CHROME_BIN || (process.platform==='win32'
      ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
        .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
      : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
    const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+join(folder,'profile'),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(file).href],
      {encoding:'utf8',windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']});
    assert.match(html.match(/<output>([^<]*)<\/output>/)?.[1]||'',/^1 WestNorth.* 2 Asia\/Tokyo JPY$/s);
  } finally {rmSync(folder,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
