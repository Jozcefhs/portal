import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreCorrectionHistory,termCorrectionRows} from '../../functions/lib/academic-audit-log.js';
import {historyReversalPlan} from '../../functions/lib/academic-management.js';
import {reversalGroups} from '../../js/academic-audit-log.js';
const scope={BranchId:'garden',SchoolSection:'primary',SessionId:'s',TermId:'t'};
const sheet={...scope,SheetId:'sheet',ClassId:'c',ArmId:'a',SubjectId:'math',Status:'Draft',ScoreEditingReactivated:true,
  __updateTime:'revision',AssessmentComponents:[{Id:'exam',Name:'Exam',ScoreParts:[{Id:'objective'}]}]};
const event={...scope,RecordType:'scoreSheet',RecordId:'sheet',Action:'ENTER_SCORE_CHANGES',AuditId:'first',Timestamp:'2027-01-01',
 Changes:[{StudentRef:'one',Field:'Exam / objective',Before:0,After:19}]};
test('filter term history, exclude older edits even when the score returns to the same number, and keep zero',()=>{
 const events=[event,{...event,Timestamp:'2027-01-02',AuditId:'second',Changes:[{...event.Changes[0],Before:19,After:0}]},
 {...event,Timestamp:'2027-01-03',AuditId:'third'}];
 const rows=termCorrectionRows(scope,[sheet],events,'',new Map());
 const [group]=reversalGroups(rows);
 assert.equal(group.Selection.length,1);
 assert.equal(group.Selection[0].AuditId,'third');
 const scores=[{SheetId:'sheet',StudentRef:'one',__updateTime:'v1',ComponentScores:[{ComponentId:'exam',Parts:[{PartId:'objective',RawScore:19,MaximumScore:25,State:'Numeric'}]}]}];
 assert.equal(historyReversalPlan(sheet,events,scores,group.Selection).rows[0].ComponentScores[0].Parts[0].RawScore,0);
 scores[0].ComponentScores[0].Parts[0].RawScore=17;
 assert.throws(()=>historyReversalPlan(sheet,events,scores,group.Selection),/changed/);
 assert.equal(reversalGroups(scoreCorrectionHistory(events,sheet.AssessmentComponents,{...sheet,Status:'Approved'})).length,0);
});

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
test('open history, filter across sheets, preview all 101 eligible marks, cancel, then confirm and report partial failure',()=>{
 const directory=mkdtempSync(join(tmpdir(),'history-reversal-'));
 try{
    const path=join(directory,'sample.html');
    const source=readFileSync(new URL('../../js/academic-audit-log.js',import.meta.url),'utf8').replaceAll('export ','');
    writeFileSync(path,'<!doctype html><body><output id="observed"></output><script>'+source+';('+ (async function(){
      const result=document.querySelector('output');
      try{
        const writes=[];
        const corrections=Array.from({length:103},(_,i)=>({studentRef:'P'+i,assessment:'CA1',before:0,after:19,subject:i===102?'French':'Maths',
          reversal:i===101?null:{SheetId:i<90?'A':'B',StudentRef:'P'+i,Before:0,After:19}}));
        await openScoreCorrectionHistory({pupilName:x=>x,request:async()=>({corrections}),reverse:async(action,g)=>{
          if(action==='previewHistoryReversal')return {targets:g.Selection};
          writes.push([g.SheetId,g.Selection.length,g.Reason]);
          if(g.SheetId==='B')throw Error('Stale revision');
          return {reversed:g.Selection.length};
        }});
        const root=document.querySelector('dialog'),filter=root.querySelector('input[type=search]');
        const scope=root.querySelector('select');
        scope.value='term';scope.onchange();
        root.querySelector('form').requestSubmit();
        await Promise.resolve();await Promise.resolve();
        filter.value='Maths';filter.oninput();
        const button=name=>[...root.querySelectorAll('button')].find(b=>b.textContent===name);
        button('Select all eligible').click();
        const review=button('Reverse selected changes');
        const preview=async()=>{
          const pending=review.onclick();
          await Promise.resolve();await Promise.resolve();await Promise.resolve();
          return {pending,modal:document.querySelector('dialog:last-of-type')};
        };
        let first=await preview();
        const n=first.modal.querySelectorAll('tbody tr').length;
        first.modal.querySelector('button').click();
        await first.pending;
        const cancelled=writes.length===0;
        const second=await preview();
        second.modal.querySelector('textarea').value='Verified scripts';
        second.modal.querySelector('form').requestSubmit();
        await second.pending;
        result.textContent=JSON.stringify({n,cancelled,writes,status:root.querySelector('[role=status]').textContent});
      }catch(e){result.textContent=String(e);}
    }).toString()+')();</script>');
    const chrome=process.env.CHROME_BIN || (process.platform==='win32'
      ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
        .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
      : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
    const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+join(directory,'profile'),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(path).href],
      {encoding:'utf8',timeout:45000,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const value=html.match(/<output id="observed">([^<]*)<\/output>/)?.[1];
    assert.ok(value?.startsWith('{'),value||'No browser result');
    const result=JSON.parse(value);
    assert.equal(result.n,101);
    assert.equal(result.cancelled,true);
    assert.deepEqual(result.writes,[['A',90,'Verified scripts'],['B',11,'Verified scripts']]);
    assert.match(result.status,/90 of 101 reversals confirmed/);
 }finally{rmSync(directory,{recursive:true,force:true,maxRetries:3});}
});
