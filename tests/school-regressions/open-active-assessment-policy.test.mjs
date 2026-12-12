import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {generateKeyPairSync} from 'node:crypto';
import {academicPolicyAssignmentId, academicPolicyScopeChain} from '../../functions/lib/academic-policy.js';
import {findOpeningPolicyChain} from '../../functions/lib/academic-policy-store.js';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
    .map(dir => join(dir, 'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

test('policy discovery reads direct active assignments only in the selected branch and period', async t => {
  const env = {FIREBASE_PROJECT_ID:'school-test',FIREBASE_CLIENT_EMAIL:'test@example.invalid',
    FIREBASE_PRIVATE_KEY:generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'})};
  const period = {Session:'2026/2027',Term:'First Term'};
  const chain = academicPolicyScopeChain({BranchId:'main',SectionId:'primary'});
  const activeIds = new Set([academicPolicyAssignmentId(chain.at(-1),period)]);
  t.mock.method(globalThis,'fetch',async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({access_token:'test'});
    assert.ok(url.endsWith(':batchGet'));
    return Response.json(JSON.parse(options.body).documents.map(name => activeIds.has(name.split('/').at(-1))
      ? {found:{name,fields:{ActiveRevisionId:{stringValue:'saved-revision'}}}} : {missing:name}));
  });
  const org = academicPolicyScopeChain();
  const branch = academicPolicyScopeChain({BranchId:'main'});
  assert.deepEqual(await findOpeningPolicyChain(env,org,'main',period),chain);
  assert.deepEqual(await findOpeningPolicyChain(env,branch,'main',period),chain);
  assert.deepEqual(await findOpeningPolicyChain(env,org,'another',period),org);
  assert.deepEqual(await findOpeningPolicyChain(env,branch,'main',{...period,Term:'Second Term'}),branch);
  activeIds.add(academicPolicyAssignmentId(branch.at(-1),period));
  assert.deepEqual(await findOpeningPolicyChain(env,org,'main',period),branch);
  activeIds.add(academicPolicyAssignmentId(org.at(-1),period));
  assert.deepEqual(await findOpeningPolicyChain(env,org,'main',period),org);
});

// A school admin opens Settings. One branch has an active Primary policy in First Term
// and Secondary in Second Term. Organisation and branch defaults are unconfigured.
async function mockFetch(url, options = {}) {
  const body = JSON.parse(options.body || '{}');
  let data = {ok:true};
  if (url.includes('unlockPolicy')) data.requireSetupPassword = false;
  else if (url === '/api/settings') {
    data.profile = {OrganisationEdition:'school', AvailableBranches:[{Id:'main',Name:'Main Branch'}],
      CurrentAcademicSession:'2026/2027', CurrentTerm:'First Term'};
    data.settingsAccess = {scope:'organisation'};
  } else if (url === '/api/academic-policy') {
    if (body.action !== 'load') throw Error('Unexpected policy write');
    const active = body.Term === 'First Term' ? 'primary' : 'secondary';
    const section = body.PreferActive && (body.DiscoveryBranchId === 'main' || body.BranchId === 'main') ? active : body.PolicySection;
    const scope = section ? {Type:'section',Id:section,BranchId:'main'} : {Type:body.SettingsScope,Id:body.BranchId || 'organisation'};
    data.view = {Scope:scope,Period:{Session:body.Session,Term:body.Term},ActiveRevisionId:section === active ? 'active' : '',
      Policy:{Assessment:{Components:section === active ? [{Id:'exam',Name:'Exams',MaximumScore:60}] : []}},RevisionToken:'token'};
    data.settingsAccess = {scope:body.SettingsScope,branchId:body.BranchId};
  }
  return {ok:true,json:async()=>data};
}

test('opening Settings and changing terms opens the active assessment without changing a manual selection or organisation scope', async () => {
  const dir = mkdtempSync(join(tmpdir(),'school-policy-'));
  try {
    const page = read('setup.html').replace(/<link\b[^>]*>/gi,'').replace(/<script src="([^"?]+)[^"]*"><\/script>/g,
      (_,file) => file.includes('preferences.js') ? '' : '<script>' + read(file).replace(/<\/script/gi,'<\\/script') + '</script>');
    const script = `<output id="observed"></output><script>
      (async()=>{
        const get=id=>document.getElementById(id), tick=()=>new Promise(r=>setTimeout(r,30));
        const target=get('academicPolicySection'), term=get('academicPolicyTerm');
        const results=[];
        for(let i=0;i<30 && get('setupForm').hidden;i++) await tick();
        const record=()=>results.push([target.value,get('academicPolicyStateTitle').textContent,get('settingsScope').value]);
        record();
        target.value='nursery'; target.dispatchEvent(new Event('change'));await tick();record();
        term.value='Second Term';term.dispatchEvent(new Event('change'));await tick();record();
        term.value='First Term';term.dispatchEvent(new Event('change'));await tick();record();
        get('observed').textContent=JSON.stringify(results);
      })();
    </script>`;
    const path = join(dir,'setup.html');
    writeFileSync(path,page.replace('<head>', '<head><script>window.fetch='+mockFetch.toString()+'</script>').replace('</body>',script+'</body>'));
    const {stdout} = await promisify(execFile)(chrome,['--headless','--disable-gpu','--no-first-run',
      '--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=4500',
      '--dump-dom',pathToFileURL(path).href],{timeout:45000,maxBuffer:4000000,windowsHide:true});
    const actual = JSON.parse(stdout.match(/<output id="observed">([^<]+)<\/output>/)?.[1] || '[]');
    assert.deepEqual(actual,[
      ['primary','Primary · Active section policy','organisation'],
      ['nursery','Nursery · Using Primary policy','organisation'],
      ['secondary','Secondary · Active section policy','organisation'],
      ['primary','Primary · Active section policy','organisation']
    ]);
  } finally { rmSync(dir,{recursive:true,force:true,maxRetries:4}); }
});
