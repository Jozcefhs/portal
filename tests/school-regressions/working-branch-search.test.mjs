import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const source = name => readFileSync(new URL('../../'+name,import.meta.url),'utf8');
const admin = source('js/admin.js');
const part = (start,end) => admin.slice(admin.indexOf(start),admin.indexOf(end,admin.indexOf(start)));
const control = source('admin.html').match(/<label id="staffBranchControl"[\s\S]*?<\/label>/)[0];
const chrome = process.env.CHROME_BIN || (process.platform==='win32'
  ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');

test('Super Admin opens Working branch, searches by name or code and switches only after choosing a result',()=>{
  const dir=mkdtempSync(join(tmpdir(),'working-branch-'));
  try {
    const path=join(dir,'search.html');
    writeFileSync(path,`<!doctype html><meta charset="utf-8"><body class="staff-page">
      <div class="staff-welcome branch-context-only">${control}</div><output></output>
      <script>
      ${part('function clean(value)', 'function lower(value)')}
      ${part('function escapeHtml(value)', 'async function copyTextToClipboard')}
      const branchControl=document.getElementById('staffBranchControl'), branchSelector=document.getElementById('staffBranchSelector');
      const requestedWorkspace='example',changes=[],dashboardStatus=null;
      let currentUser={username:'owner',role:'Super Admin',canSwitchBranches:true,activeBranchId:'main'};
      let selectedBranchId='main',branchSwitchInProgress=false;
      let availableBranches=[{id:'main',name:'Main Branch'},{id:'z',name:'Zulu'},{id:'a10',name:'Area 10'},
        {id:'b',name:'brook'},{id:'a2',name:'Area 2'},{id:'west',name:'Lakeside'},{id:'east',name:'Lakeside'}];
      const setStatus=()=>{},clearBranchScopedWorkspaceData=()=>{},loadDashboard=async()=>true;
      window.addEventListener('dynamax:staff-branch-changed',e=>changes.push(e.detail.branchId));
      ${part('function staffBranchStorageKey(', 'function paymentSettingsUrl()')}
      ${part('async function switchStaffBranch(', 'function showLogin(')}
      ${admin.match(/branchSelector\.addEventListener\('change'.*/)[0]}
      const output=document.querySelector('output'),result={};
      const snapshot=()=>[...document.querySelectorAll('[role="option"]')].map(option=>option.textContent);
      (async()=>{
        renderStaffBranchSelector();
        result.order=[...branchSelector.options].map(o=>o.textContent);
        result.initial=branchSelector.value;
        const search=branchControl.querySelector('input[role="combobox"]');
        if(!search)return;
        const open=()=>{search.focus();search.click();};
        const type=value=>{search.value=value;search.dispatchEvent(new Event('input',{bubbles:true}));};
        const key=key=>search.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
        open();
        type('LAKESIDE');
        result.duplicates=snapshot();
        type('no matching branch');
        key('Enter');
        result.empty=snapshot().length;
        key('Escape');
        result.cancelled=[search.value,search.getAttribute('aria-expanded'),changes.length];
        availableBranches.push(...Array.from({length:1200},(_,i)=>({id:'ng-'+i,name:'District '+i})));
        renderStaffBranchSelector();
        open();
        type('NG-1199');
        result.code=snapshot();
        result.before=[branchSelector.value,changes.length];
        key('ArrowDown');
        key('Enter');
        await Promise.resolve();
        result.after=[branchSelector.value,search.value,readStoredStaffBranch()];
        open();type('area');
        document.querySelector('[role="option"]').click();
        await Promise.resolve();
        result.clicked=[search.value,changes.slice()];
        open();type('district');
        // Headless --dump-dom does not have OS focus. Deliver the same blur event as an outside click.
        search.dispatchEvent(new FocusEvent('blur'));
        result.blurred=[search.value,changes.length];
        currentUser={activeBranchId:'z',canSwitchBranches:false};
        availableBranches=[{id:'z',name:'Zulu'}];
        renderStaffBranchSelector();
        result.restricted=[branchSelector.value,branchSelector.disabled,search.hidden,snapshot().length];
      })().then(()=>output.textContent=JSON.stringify(result)).catch(error=>output.textContent=error.message);
      </script>`);
    const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(path).href],
      {encoding:'utf8',windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']});
    const value=html.match(/<output>([^<]*)<\/output>/)?.[1];
    assert.ok(value?.startsWith('{'),value||'Branch control failed to render');
    const r=JSON.parse(value);
    assert.deepEqual(r.order,['Area 2','Area 10','brook','Lakeside [east]','Lakeside [west]','Main Branch','Zulu']);
    assert.equal(r.initial,'main');
    assert.deepEqual(r.duplicates,['Lakeside [east]','Lakeside [west]']);
    assert.equal(r.empty,0);
    assert.deepEqual(r.cancelled,['Main Branch','false',0]);
    assert.deepEqual(r.code,['District 1199']);
    assert.deepEqual(r.before,['main',0]);
    assert.deepEqual(r.after,['ng-1199','District 1199','ng-1199']);
    assert.deepEqual(r.clicked,['Area 2',['ng-1199','a2']]);
    assert.deepEqual(r.blurred,['Area 2',2]);
    assert.deepEqual(r.restricted,['z',true,true,0]);
  } finally {rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
