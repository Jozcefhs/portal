import test from 'node:test';
import { checkBranchAdditions } from '../../functions/lib/branch-retirements.js';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {directoryWrites,hydrateDirectory,objectToFirestoreFields,firestoreDocumentToObject} from '../../functions/lib/firestore.js';
import * as desktop from '../../functions/lib/branch-school-presentation.js';
import {normalizeSchoolStructure} from '../../functions/lib/school-scope.js';
import {regionalAction,journalComparison} from '../../functions/lib/regional-management.js';
import * as ui from '../../js/regional-management.js';

function portal(edition='faith'){
  const owner={username:'head',role:'Super Admin',edition,branchAccess:'all',canSwitchBranches:true,subscriptionActive:true};
  const docs=new Map([['settings/schoolStructure',{Branches:[{Id:'main',Name:'Headquarters',SchoolSectionMode:'mixed'}],ActiveBranchId:'main',__updateTime:'1'}],
    ['staffUsers/sam',{Username:'sam',OrganisationEdition:edition,Role:'Management',BranchAccess:'selected',BranchIds:['main'],BranchId:'main',__id:'sam',__updateTime:'1'}]]);
  let rev=1;
  const db={get:async(_,c,id)=>structuredClone(docs.get(c+'/'+id)||null),
    list:async()=>[structuredClone(docs.get('staffUsers/sam'))],
    commit:async(_,writes)=>{for(const w of writes){
      const k=w.collectionPath+'/'+w.documentId;
      docs.set(k,{...docs.get(k),...structuredClone(w.data),__updateTime:String(++rev)});
    }}};
  const call=body=>regionalAction({},owner,body,db);
  const read=(query='')=>call({action:'get',query});
  const save=async changes=>call({action:'save',version:(await read()).version,...changes});
  return {read,save,docs,call,db};
}

const levels=['Continent','Country','Region','Area'];
const csv='Branch name,Continent,Country,Region,Area,Branch code,Time zone,Local currency\n'+
  '"Dutse, Mbararaba, Kaduna",Africa,Nigeria,,,ng-1,Africa/Lagos,NGN\n'+
  'Central,Europe,United Kingdom,,,uk-1,Europe/London,GBP\n'+
  'Central,North America,Canada,,,ca-1,America/Toronto,cad\n'+
  '東京,Asia,Japan,,,,Asia/Tokyo,JPY';

for(const edition of ['school','organization','faith'])test(edition+' HQ previews, imports and retries a worldwide directory, assigns Canada and updates one location',async()=>{
  const {read,save,docs,call}=portal(edition);
  const initial=await read();
  assert.deepEqual(initial.levels,levels);
  const rows=ui.parseRegionalCsv(csv,levels);
  assert.equal((await call({action:'preview',rows,version:initial.version})).created,4);
  assert.equal((await read()).total,1);
  await save({rows});
  assert.equal((await save({rows})).created,0);
  const matches=await read('Canada');
  assert.equal(matches.total,1);
  const canada=matches.branches[0];
  assert.equal(canada.id,'ca-1');
  assert.equal(canada.currency,'CAD');
  assert.equal(canada.timeZone,'America/Toronto');
  await save({assignment:{id:canada.unit,manager:'sam',permissions:['people']}});
  await save({locale:{id:'ca-1',currency:'CAD',timeZone:'America/Vancouver'}});
  assert.equal((await read('Canada')).branches[0].timeZone,'America/Vancouver');
  assert.deepEqual(docs.get('staffUsers/sam').BranchIds,['ca-1']);
  assert.equal((await read('uk-1')).branches[0].timeZone,'Europe/London');
  assert.equal((await read()).total,5);
  await assert.rejects(save({rows}),{status:409});
  await assert.rejects(save({locale:{id:'ca-1',timeZone:'Nowhere/Something'}}),{status:400});
  await assert.rejects(save({locale:{id:'uk-1',currency:'123'}}),{status:400});
  await assert.rejects(save({rows:ui.parseRegionalCsv(csv.replace('uk-1','ca-1'),levels)}),{status:409});
  await assert.rejects(save({rows:ui.parseRegionalCsv(csv.replace('ca-1','ca-2'),levels)}),{status:409});
  assert.throws(()=>ui.parseRegionalCsv(csv.replace('Local currency','Time zone'),levels));
});

function registry(branches,manager,names=branches.map(b=>b.Name).join(', ')){
  const root=process.env.DYNAMAX_DESKTOP_ROOT;
  if(root&&existsSync(join(root,'modules','school_branch_presentation.py'))){
    const script=`import sys,json
sys.path.insert(0,sys.argv[1])
from modules.school_branch_presentation import branch_registry
from modules.staff_branch_access import branch_permitted
names,saved,user=json.loads(sys.stdin.buffer.read())
rows=branch_registry(names,saved,"main")
print(json.dumps([rows,[r["Id"] for r in rows if branch_permitted(user,r["Id"])]]))`;
    return JSON.parse(execFileSync(process.platform==='win32'?'python':'python3',['-B','-c',script,root],{input:JSON.stringify([names,branches,manager])}));
  }
  // Portable copy of the desktop comma-separated profile contract for web-only CI.
  const rows=names.split(',').map(n=>branches.find(b=>b.Name.toLowerCase()===n.trim().toLowerCase()));
  return [rows,rows.filter(b=>manager.BranchIds.includes(b.Id)).map(b=>b.Id)];
}

test('desktop admin loads a comma name and two Central branches, saves the profile and reloads without losing regional settings',()=>{
  const branches=[{Id:'main',Name:'Headquarters',SchoolSectionMode:'mixed'},
    {Id:'ng-1',Name:'Dutse, Mbararaba, Kaduna',RegionUnit:'north'},
    {Id:'ca-1',Name:'Central',RegionUnit:'canada',RegionalLocale:{timeZone:'America/Toronto',currency:'CAD'}},
    {Id:'uk-1',Name:'Central',RegionUnit:'uk',SchoolSectionMode:'primary'}];
  const [incoming,allowed]=registry(desktop.desktopBranchRows(branches),{BranchAccess:'selected',BranchIds:['ca-1']});
  assert.deepEqual(allowed,['ca-1']);
  assert.deepEqual(incoming.map(b=>b.Id),branches.map(b=>b.Id));
  incoming[2].RegionUnit='uk';
  const saved=desktop.mergeDesktopBranches(incoming,branches,'main');
  assert.deepEqual(normalizeSchoolStructure({Branches:saved}).Branches,branches);
  assert.deepEqual(desktop.mergeDesktopBranches(incoming.map(b=>b.Name),branches,'main'),branches);
  assert.deepEqual(desktop.withBranchSchoolSection({Branches:saved},{Id:'main',SchoolSectionMode:'primary'}).Branches.slice(1),branches.slice(1));
  assert.throws(()=>desktop.mergeDesktopBranches(incoming,[...branches,{Id:'new',Name:'New'}],'main'),{status:409});
  assert.throws(()=>desktop.mergeDesktopBranches(incoming,branches,'ghost'),{status:409});
  assert.throws(()=>desktop.mergeDesktopBranches(incoming.map(b=>b.Id==='ca-1'?{...b,Name:'Stale'}:b),branches,'main'),{status:409});
});

test('faith HQ loads the online profile into desktop settings, saves 1,206 branches, reloads the last page and keeps manager coverage',async()=>{
  const {save,read,docs}=portal();
  const rows=ui.parseRegionalCsv(csv+'\n'+Array.from({length:1201},(_,i)=>
    'City '+i+',North America,Canada,,,city-'+i+',America/Toronto,CAD').join('\n'),levels);
  await save({rows});
  const canada=(await read('ca-1')).branches[0].unit;
  await save({assignment:{id:canada,manager:'sam',permissions:['people']}});
  const manager=docs.get('staffUsers/sam');
  const expected=docs.get('settings/schoolStructure').Branches;
  const pages=new Map();
  function store(data){
    for(const w of directoryWrites({collectionPath:'settings',documentId:'schoolStructure',data})){
      pages.set(w.documentId,firestoreDocumentToObject({name:'settings/'+w.documentId,fields:objectToFirestoreFields(w.data)}));
    }
  }
  store(docs.get('settings/schoolStructure'));
  const hydrate=()=>hydrateDirectory(pages.get('schoolStructure'),id=>pages.get(id));
  // Exercise the desktop API functions with synthetic storage and no credentials.
  const backend=readFileSync(new URL('../../functions/api/backend.js',import.meta.url),'utf8');
  const source=backend.slice(backend.indexOf('function normalizedOrganisationStructure('),backend.indexOf('// Inspection only: classifications'));
  const retired=[];
  const io={...desktop,normalizeSchoolStructure,
    checkBranchAdditions:(env,root,next)=>checkBranchAdditions(env,root,next,async()=>retired),clean:v=>String(v??'').trim(),PUBLIC_PORTAL_CONTENT_DOCUMENT:'test',
    getDocument:async(_,c,id)=>id==='schoolStructure'?hydrate():null,getWebBranding:async()=>null,
    applyPublicPortalContent:p=>p,resolveOrganizationConfig:()=>({Edition:'faith'}),resolveBranchEmailEnvironment:async()=>({env:{}}),
    normalizeEntranceSubjects:()=>[],documentStorageConfigured:()=>false,normalizeSchoolCode:()=>'',effectiveBranchProfile:async(_,profile)=>profile,
    withoutFirestoreMetadata:row=>row,nowIso:()=>new Date().toISOString(),invalidateSchoolStructureCache:()=>{},
    upsertDocument:async(_,c,id,data)=>{assert.equal(c+'/'+id,'settings/schoolStructure');store(data);}};
  const api=Function(...Object.keys(io),source+'\nreturn {getSchoolProfile,saveOrganisationStructure}')( ...Object.values(io));
  const {profile}=await api.getSchoolProfile({});
  const [payload,allowed]=registry(profile.AvailableBranches,manager,profile.SchoolBranches);
  assert.equal(payload.length,1206);
  assert.equal(allowed.length,1202);
  assert.equal(allowed.at(-1),'city-1200');
  assert.ok(!allowed.includes('uk-1'));
  const response=await api.saveOrganisationStructure({},{SchoolBranches:payload,ActiveBranchId:'city-1200'});
  assert.deepEqual(response.structure.Branches,profile.AvailableBranches);
  assert.deepEqual((await hydrate()).Branches,expected);
  const reloaded=(await api.getSchoolProfile({})).profile;
  assert.equal(reloaded.ActiveBranchId,'city-1200');
  assert.deepEqual(reloaded.AvailableBranches,profile.AvailableBranches);
  assert.equal(reloaded.SchoolBranches,profile.SchoolBranches);
  await assert.rejects(api.saveOrganisationStructure({},{SchoolBranches:payload.slice(0,1000)}),{status:409});
  assert.deepEqual((await hydrate()).Branches,expected);

  // A second session archives City 1199 while this desktop still holds 1,206 entries.
  const id='city-1199';
  const before=await hydrate();
  retired.push({__id:id,__updateTime:'1',State:'archived',Name:'City 1199',Branch:before.Branches.find(b=>b.Id===id)});
  store({...before,InactiveBranchIds:[id],Branches:before.Branches.filter(b=>b.Id!==id)});
  await assert.rejects(api.saveOrganisationStructure({},{SchoolBranches:payload}),/archived|retired/i);
  const active=(await api.getSchoolProfile({})).profile;
  const [fresh,permitted]=registry(active.AvailableBranches,manager,active.SchoolBranches);
  assert.equal(fresh.length,1205);
  assert.ok(!permitted.includes(id));
  await api.saveOrganisationStructure({},{SchoolBranches:fresh});
  assert.deepEqual((await hydrate()).InactiveBranchIds,[id]);
  assert.equal((await hydrate()).Branches.length,1205);
});

test('regional finance compares a local day across midnight and totals actual journal currencies separately',()=>{
  const branches=[{Id:'ca',Name:'Canada',RegionalLocale:{timeZone:'America/Toronto',currency:'CAD'}},
    {Id:'jp',Name:'Japan',RegionalLocale:{timeZone:'Asia/Tokyo',currency:'JPY'}}];
  const entry=(BranchId,Date,Currency,value)=>({BranchId,Date,Status:'Posted',Currency,Lines:[{Debit:value},{Credit:value}]});
  const rows=journalComparison([entry('ca','2026-07-02T01:00:00Z','CAD',150),entry('jp','2026-07-02T01:00:00Z','JPY',99),
    entry('jp','2026-06-30T21:00:00Z','JPY',500),entry('ca','2026-07-01','USD',4),
    entry('jp','2026-07-01','USD',3),entry('jp','2026-07-01','',2)],branches,'faith','2026-07-01');
  assert.deepEqual(rows.map(r=>[r.currency,r.debits]),[['CAD',150],['USD',4],['JPY',500],['USD',3],['Unspecified',2]]);
  assert.deepEqual(ui.regionalTotals(rows).map(r=>[r.currency,r.credits]),[['CAD',150],['USD',7],['JPY',500]]);
});
