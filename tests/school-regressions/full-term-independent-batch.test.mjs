import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome=process.env.CHROME_BIN || (process.platform==='win32'
  ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
const read=name=>readFileSync(new URL('../../js/'+name+'.js',import.meta.url),'utf8');

test('Main branch reviewer calculates the full term after viewing a published mid-term, batch publishes only the full term and reopens both reports',()=>{
  const dir=mkdtempSync(join(tmpdir(),'term-reports-'));
  try {
    const admin=read('admin');
    const start=admin.indexOf("  resultCalculator?.addEventListener('submit', async (event) => {");
    const end=admin.indexOf("  panelEl.querySelector('[data-academic-result-batch-classroom]')",start);
    assert.ok(start>0 && end>start);
    const file=join(dir,'index.html');
    writeFileSync(file,`<!doctype html><body><output></output><form>
      <input name="ArmId" value="a"><input name="AttendanceMode" value="Daily">
      <button type="submit">Calculate end of term</button></form>
      <script>${read('academic-workflow-status')}</script>
      <script>${read('academic-result-batch').replace('export ','')}</script>
      <script>
      const resultCalculator=document.querySelector('form'),selectedBranchId='main',currentUser={username:'reviewer'};
      const activeSection='academics',academicManagementView='results';
      const academicManagementFilters={section:'secondary',sessionId:'s',termId:'t'};
      const academicResultDraft={armId:'a',workflowFilters:{type:'Mid-Term',status:'Published'}};
      const scope={BranchId:'main',SchoolSection:'secondary',SessionId:'s',TermId:'t',ClassId:'c',ArmId:'a'};
      const mid={...scope,StudentRef:'TEST/1',ResultId:'mid',ResultType:'Mid-Term',Status:'Published',RevisionToken:'v1'};
      const full={...mid,ResultId:'full',ResultType:'End of Term',Status:'Calculated Draft'};
      const academicManagementData={arms:[scope],termResults:[mid]};
      const clean=value=>String(value||'').trim(),academicFind=(rows,id)=>rows.find(row=>row.ArmId===id);
      const runButtonAction=(_button,_label,fn)=>fn();
      const requests=[];
      const academicManagementRequest=async(name,payload)=>{
        requests.push(name);
        return {termResults:[mid,full]};
      };
      let filters;
      function renderAcademicManagement(data){
        filters={...academicResultDraft.workflowFilters};
        academicManagementData.termResults=data.termResults;
      }
      ${admin.slice(start,end)}
      (async()=>{
        resultCalculator.querySelector('button').click();
        await new Promise(resolve=>setTimeout(resolve,0));
        const options={results:academicManagementData.termResults,memberships:[mid],scope,title:'Grade 7 / Brilliance',
          label:r=>r.StudentRef,permissions:{canReviewResults:true,canPublishResults:true},
          request:async(name,payload)=>{
            requests.push([name,payload.ResultType,payload.Status,payload.Items.map(r=>r.ResultId)]);
            return {batchResults:payload.Items.map(({ResultId})=>({ResultId,Outcome:'Updated',
              result:{...full,Status:'Published',RevisionToken:'v2'}}))};
          }};
        const dialog=openAcademicResultBatch(options);
        const initial=dialog.querySelector('[data-type]').value;
        const action=dialog.querySelector('[data-action]');
        action.value='ReviewApprovePublish';
        action.dispatchEvent(new Event('change'));
        dialog.querySelector('[data-select]').click();
        dialog.querySelector('[data-apply]').click();
        await new Promise(resolve=>setTimeout(resolve,0));
        dialog.querySelector('[data-close]').click();
        const reopen=reportType=>{
          const modal=openAcademicResultBatch({...options,reportType});
          const row=modal.querySelector('[data-result]');
          const result=[row?.dataset.result,row?.closest('tr').textContent.includes('Published')];
          modal.querySelector('[data-close]').click();
          return result;
        };
        document.querySelector('output').textContent=JSON.stringify({filters,initial,requests,
          full:reopen('End of Term'),mid:reopen('Mid-Term'),unchanged:options.results[0]===mid});
      })().catch(e=>document.querySelector('output').textContent=e.message);
      </script>`);
    const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=3000','--dump-dom',pathToFileURL(file).href],
      {encoding:'utf8',windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']});
    const answer=html.match(/<output>([^<]*)<\/output>/)?.[1];
    assert.ok(answer?.startsWith('{'),answer||'Report workflow did not render');
    assert.deepEqual(JSON.parse(answer),{filters:{type:'End of Term',status:'All'},initial:'End of Term',
      requests:['calculateAcademicTermResults',['batchChangeAcademicResultStatus','End of Term','ReviewApprovePublish',['full']]],
      full:['full',true],mid:['mid',true],unchanged:true});
  }finally{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
