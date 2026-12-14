import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPortalCbtService, CBT } from '../../functions/lib/portal-cbt.js';
import { buildStructuredQuery } from '../../functions/lib/firestore.js';

const scope = { BranchId:'main', SchoolSection:'secondary', WorkspaceId:'school-a' };
const subject = (key, Title, extra={}) => ({TestId:key.repeat(64), Title, Audience:'student', Scope:scope,
  AcademicSession:'2026/2027', Term:'First Term', Status:'Scheduled', ...extra});
const tests = [subject('a','Civic Grade 7'), subject('b','Music Grade 7'), subject('c','Agric Grade 7'),
  subject('d','Civic Theory Grade 7',{Academic:{ManualScoreEntry:true}}), subject('e','Maths Grade 8'),
  subject('f','Biology Grade 7'), subject('1','Another branch',{Scope:{...scope,BranchId:'west'}})];
const candidate = (test, key, Status, extra={}) => ({TestId:tests[test].TestId,CandidateId:key.repeat(64),
  Status,RawScore:0,AnswersJson:'{}',...extra});
const rows = [candidate(0,'1','Approved',{PostedAt:'2026-12-13'}),candidate(0,'2','Approved'),
  candidate(0,'3','Submitted'),candidate(0,'4','In progress'),candidate(1,'5','Approved'),
  candidate(2,'6','Approved',{PostedAt:'2026-12-13'}),candidate(3,'7','Approved'),
  candidate(4,'8','Approved'),candidate(5,'9','Submitted',{NeedsMarking:true}),candidate(6,'a','Approved')];
const env = {ORGANISATION_EDITION:'school',DYNAMAX_WORKSPACE_ID:scope.WorkspaceId};
const actor = {username:'reviewer', role:'ICT', edition:'school',allowedSections:['academics'],schoolSectionAccess:'All'};
const service = createPortalCbtService(env,actor,{
  get:async (_,path,id)=>path===CBT.tests ? tests.find(t=>t.TestId===id) : path===CBT.candidates ? rows.find(c=>c.CandidateId===id) : null,
  query:async (_,path,options)=>{
    buildStructuredQuery(path,options);
    const matching = (path===CBT.tests ? tests : rows).filter(row=>options.filters.every(f=>{
      const value=f.field.split('.').reduce((v,k)=>v?.[k],row);
      return f.op==='in'?f.value.includes(value):value===f.value;
    }));
    if (!options.select) return matching;
    return matching.map(row=>Object.fromEntries(options.select.map(k=>[k,row[k]])));
  },
  sync:async()=>assert.fail('Do not resync a posted mark'),
  resolvePlacement:async()=>assert.fail('Do not prepare a posted mark')
});
const state = () => service.state({...scope,Audience:'student'});

test('Main Branch ICT sees actual posting counts and a stale batch skips previously confirmed scores',async()=>{
  const list = (await state()).tests;
  assert.equal(list.length,6);
  assert.equal(list[0].ScorePosting?.posted,1);
  assert.deepEqual(list[0].ScorePosting.ready,[rows[1].CandidateId]);
  assert.equal(list[0].ScorePosting.approval,1);
  assert.equal(list[0].ScorePosting.active,1);
  assert.equal(list[5].ScorePosting.marking,1);
  assert.equal(list[3].ScorePosting.manual,true);
  assert.deepEqual(list[3].ScorePosting.ready,[]);
  assert.doesNotMatch(JSON.stringify(list),/AnswersJson|RawScore|Another branch/);
  const batch={...scope,Audience:'student',OnlyUnposted:true};
  assert.equal((await service.post({...batch,...rows[0]})).skipped,true);
  await assert.rejects(service.post({...batch,...rows[2]}),/Approve/);
  await assert.rejects(service.post({...batch,...rows[6]}),/manually/);
  await assert.rejects(service.post({...batch,...rows[1],BranchId:'west'}),/branch/i);
});

test('ICT loads remote papers, searches Grade 7, selects ready papers, cancels then posts and retries only the failure',async()=>{
  const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  const page=read('exams-admin.html').split('<script')[0].replace(/<link[^>]*>/g,'');
  const fixture=page+`<output id="observed"></output><script>
    const data=${JSON.stringify(await state())}, calls=[];
    window.DynamaxStaffIdleSession={create:()=>({start(){},stop(){}})};
    window.fetch=async (url,options)=>{
      let result={authenticated:true,user:{username:'reviewer'}};
      if (options.body) {
        const q=JSON.parse(options.body);
        if(q.action==='examLocations') result={branches:[{Id:'main',Name:'Main Branch'}],sections:['secondary']};
        else if(q.action==='state') result=data;
        else if(q.action==='post'){
          calls.push([q.TestId[0],q.CandidateId[0],q.OnlyUnposted]);
          if(calls.length===2) result={ok:false,message:'Placement needs review'};
          else {const p=data.tests.find(t=>t.TestId===q.TestId).ScorePosting;p.posted++;p.ready=[];result={ok:true};}
        } else throw Error(q.action);
      }
      return {ok:true,json:async()=>structuredClone(result)};
    };
    </script><script>${read('js/app-dialogs.js')}</script><script>${read('js/portal-cbt-manager.js')}</script>
    <script>
    const one=s=>document.querySelector(s), tick=()=>new Promise(r=>setTimeout(r,15));
    (async()=>{
      await tick();
      const text=one('#testList').innerText;
      if(!text.includes('Partly posted')) throw Error('Missing posting status on the examination list');
      const click=s=>one(s).click();
      click('[data-post-filter="posted"]');
      if(one('#testList tbody').rows.length!==1 || !one('#testList').innerText.includes('Agric') || !one('#batchPost').disabled)
        throw Error('The posted filter must exclude partly posted papers');
      click('[data-post-filter="review"]');
      if(one('#testList tbody').rows.length!==2) throw Error('Both marking and approval must appear under review');
      click('[data-post-filter="ready"]');
      click('#selectReady');
      one('#examSearch').value='Grade 7';one('#examSearch').dispatchEvent(new Event('input'));
      if(!one('#batchPost').disabled || one('#testList tbody').rows.length!==2) throw Error('Search must clear hidden selections');
      click('#selectReady');click('#batchPost');await tick();
      const summary=one('dialog[open]').innerText;
      click('dialog[open] footer [data-app-dialog-cancel]');await tick();
      if(calls.length) throw Error('Posted after cancellation');
      click('#batchPost');await tick();click('dialog[open] .app-decision-confirm');await tick();
      const report=one('#postingReport').innerText;
      const remaining=document.querySelectorAll('[data-post-paper]').length;
      click('#selectReady');click('#batchPost');await tick();click('dialog[open] .app-decision-confirm');await tick();
      click('[data-post-filter="all"]');
      one('#observed').textContent=JSON.stringify({text,summary,report,remaining,calls,after:one('#testList').innerText});
    })().catch(e=>one('#observed').textContent=e.message);
    </script></main></body></html>`;
  const dir=mkdtempSync(join(tmpdir(),'remote-post-'));
  try {
    const path=join(dir,'exams-admin.html');
    writeFileSync(path,fixture);
    const chrome=process.env.CHROME_BIN || (process.platform==='win32' ?
      [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
        .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
      : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
    const html=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking',
      '--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=2000','--dump-dom',pathToFileURL(path).href+'?audience=student'],
      {encoding:'utf8',timeout:45000,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const value=html.match(/<output id="observed">([^<]*)<\/output>/)?.[1];
    assert.ok(value?.startsWith('{'),value||'No browser report');
    const got=JSON.parse(value);
    assert.match(got.text,/Manual entry/);assert.match(got.text,/Needs marking/);
    assert.match(got.summary,/Civic Grade 7/);assert.match(got.summary,/Music Grade 7/);
    assert.doesNotMatch(got.summary,/Maths|Theory|Agric|Biology/);
    assert.match(got.report,/Music Grade 7/);assert.match(got.report,/Placement needs review/);
    assert.equal(got.remaining,1);
    assert.deepEqual(got.calls,[['a','2',true],['b','5',true],['b','5',true]]);
    assert.doesNotMatch(got.after,/Ready to post/);
  } finally {rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
