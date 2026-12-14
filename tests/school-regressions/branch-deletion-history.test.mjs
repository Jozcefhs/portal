import test from 'node:test';
import assert from 'node:assert/strict';
import { branchLifecycle, branchesInUse } from '../../functions/lib/branch-lifecycle.js';
import { ORGANIZATION_INCOME_DEFAULTS } from '../../functions/lib/organization-income-labels.js';

const branch='east', org='organisationBranches/east', school='schoolBranches/east';
const defaults=edition=>ORGANIZATION_INCOME_DEFAULTS.map(([id,code,faithName,orgName])=>{
  const name=edition==='organization'?orgName:faithName;
  return {__id:id,BranchId:branch,Name:name,RevenueAccountCode:code,RevenueAccountName:name+' Income',
    GivingTypeId:id,Active:'YES',AllowOnline:'YES',CreatedBy:'System',UpdatedBy:'System'};
});

// A full-access Super Admin opens Manage branches, selects East and previews Delete.
// The branch has only sign-in history and initial configuration unless a test adds a record.
function fixture(edition) {
  const owner={username:'owner',role:'Super Admin',edition,branchAccess:'all',canSwitchBranches:true,subscriptionActive:true};
  const saved={Branches:[{Id:'main',Name:'Main Branch'},{Id:branch,Name:'East'}],ActiveBranchId:'main',__updateTime:'initial'};
  const data={
    settings:[{__id:'schoolStructure',...saved}],
    platformSecurityAudit:[{__id:'sign-in',BranchId:branch}],staffSecurityAudit:[{__id:'open',BranchName:'East'}],
    staffUsers:[],schoolBranches:[],organisationBranches:[]
  };
  if (edition==='school') {
    data.schoolBranches.push({__id:branch});
    data[school+'/sections']=[{__id:'primary'}];
    data[school+'/sections/primary/academicManagementAudit']=[{__id:'read',BranchId:branch}];
  } else {
    data.organisationBranches.push({__id:branch});
    data[org+'/churchGivingTypes']=defaults(edition);
  }
  const writes=[];
  const roots=async()=>Object.keys(data).filter(path=>!path.includes('/'));
  const children=async(_,path)=>Object.keys(data).filter(k=>k.startsWith(path+'/')&&!k.slice(path.length+1).includes('/'))
    .map(k=>k.slice(path.length+1));
  const page=async(_,path,{select})=>({documents:(data[path]||[]).map(row=>Object.fromEntries(
    Object.entries(row).filter(([key])=>!select?.length||key.startsWith('__')||select.includes(key))))});
  const io={
    get:async(_,c,id)=>id==='schoolStructure'?saved:null,list:async()=>[],
    used:(_,targets,options)=>branchesInUse({},targets,roots,page,{...options,children}),
    commit:async(_,batch)=>writes.push(...batch)
  };
  const run=opts=>branchLifecycle({},owner,{action:'delete',ids:[branch],...opts},io);
  return {data,writes,io,preview:()=>run({preview:true}),confirm:p=>run({preview:false,confirmation:'DELETE',version:p.version})};
}

for(const edition of ['faith','organization','school']) {
  test(edition+' owner can delete an otherwise unused branch with generated settings and audit history, retaining every original audit entry',async()=>{
    const f=fixture(edition), before=structuredClone(f.data);
    const review=await f.preview();
    assert.equal(review.items[0].issue,'','Audit history and automatic setup alone must not block deletion');
    assert.equal(f.writes.length,0);
    const result=await f.confirm(review);
    assert.deepEqual(result.branches.map(b=>b.id),['main']);
    assert.equal(f.writes.find(w=>w.collectionPath==='branchRetirements').data.State,'deleted');
    const audits=f.writes.filter(w=>w.collectionPath.endsWith('Audit'));
    assert.equal(audits.length,1);
    assert.equal(audits[0].exists,false);
    assert.equal(audits[0].data.Action,'DELETE BRANCHES');
    assert.equal(JSON.parse(audits[0].data.Details).items[0].id,branch);
    assert.ok(f.writes.every(w=>['settings','staffSecurityAudit','branchRetirements','regionalBranches'].includes(w.collectionPath)));
    assert.deepEqual(f.data,before);
  });
}

test('Super Admin sees active assignment, retries after reassignment and cannot confirm if a real record appears',async()=>{
  const f=fixture('faith');
  f.data.staffUsers.push({__id:'example',Active:true,BranchIds:[branch]});
  assert.match((await f.preview()).items[0].issue,/active staff/i);
  f.data.staffUsers[0].BranchIds=['main'];
  const p=await f.preview();
  assert.equal(p.items[0].issue,'');
  f.data[org+'/churchDonations']=[{__id:'one',CreatedBy:'System'}];
  await assert.rejects(f.confirm(p),{status:409});
  assert.equal(f.writes.length,0);
});

test('An inactive login and system settings are retained, but active users and edited defaults still block deletion',async()=>{
  const f=fixture('school');
  const setup={__id:'auto',BranchId:branch,CreatedBy:'System',UpdatedBy:'System'};
  f.data.settings.push(setup);
  f.data.staffUsers.push({__id:'old',Active:'NO',BranchId:branch});
  for (let i=0;i<350;i++) f.data.settings.push({...setup,__id:'other-'+i,BranchId:'other'});
  const clean=await f.preview();
  assert.equal(clean.items[0].issue,'');
  setup.UpdatedBy='administrator';
  assert.ok((await f.preview()).items[0].issue);
  setup.UpdatedBy='System';
  f.data.staffUsers[0].Active='YES';
  await assert.rejects(f.confirm(clean),{status:409});
  assert.equal(f.writes.length,0);
});

test('Unknown data, customised settings, nested records and incomplete verification protect branches',async()=>{
  for(const change of [
    d=>{d[org+'/churchGivingTypes'][0].UpdatedBy='treasurer';},
    d=>{d[org+'/churchGivingTypes'][0].RevenueAccountCode='0000';},
    d=>{d[org+'/churchGivingTypes/OFFERING/entries']=[{__id:'one'}];},
    d=>{d.organisationBranches[0].__updateTime='real parent';},
    d=>{d[org+'/unknown']=[{__id:'one'}];},
    d=>{d['journals']=[{__id:'posting',BranchId:branch,System:'YES'}];},
    d=>{d['financialAuditEvidence']=[{__id:'case',BranchId:branch}];},
    d=>{d.settings.push({__id:'custom',BranchId:branch,UpdatedBy:'admin'});}
  ]) {
    const f=fixture('organization');
    change(f.data);
    assert.ok((await f.preview()).items[0].issue,String(change));
    assert.equal(f.writes.length,0);
  }
  const f=fixture('school');
  f.data[school+'/sections/primary/students']=[{__id:'pupil'}];
  assert.ok((await f.preview()).items[0].issue);
  delete f.data[school+'/sections/primary/students'];
  f.io.used=(_,targets)=>branchesInUse({},targets,async()=>['settings'],async(_,path)=>({documents:f.data[path]||[]}),
    {children:async()=>{throw Error('timeout');}});
  await assert.rejects(f.preview(),/could not verify/i);
  assert.equal(f.writes.length,0);
});
