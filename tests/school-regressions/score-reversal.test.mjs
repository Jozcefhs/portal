import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedScoreReversals,reversalInput} from '../../functions/lib/academic-management.js';
test('compare split exam marks and exclude ambiguous, withdrawn, mid-term and out-of-scope reports',()=>{
 const sheet={BranchId:'garden',SchoolSection:'primary',SessionId:'2027',ClassId:'grade',ArmId:'A',TermId:'first',
   SubjectId:'math',SheetId:'s',ScoreEditingReactivated:true,Status:'Draft'};
 const score=RawScore=>({StudentRef:'one',SheetId:'s',__updateTime:'a',SubjectId:'math',
   ComponentScores:[{ComponentId:'exam',Parts:[{PartId:'objective',MaximumScore:25,State:'Numeric',RawScore}]}]});
 const report={...sheet,ResultId:'r',__updateTime:'r1',StudentRef:'one',Subjects:[score(0)],Status:'Locked'};
 const preview=(reports)=>publishedScoreReversals(sheet,reports,[score(20)]);
 for(const patch of [{BranchId:'other'},{Status:'Withdrawn'},{ResultType:'Mid-Term'},{ArmId:'B'}])
   assert.equal(preview([{...report,...patch}]).length,0);
 assert.equal(preview([report,report]).length,0);
 const options=preview([report]);
 const input=reversalInput(options,{Reversal:options[0],Reason:'Original paper checked'});
 assert.deepEqual(input.row.ComponentScores,[{ComponentId:'exam',Parts:[{PartId:'objective',State:'Numeric',RawScore:0}]}]);
});

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
test('readiness preview aligns small selectors with pupil rows at desktop and phone widths',()=>{
 const directory=mkdtempSync(join(tmpdir(),'readiness-'));
 try{
    const path=join(directory,'sample.html');
    const source=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
    const preview=source.slice(source.indexOf('  async function previewCumulative(arm)'),source.indexOf('  const checkButton=cumulativeCalculator'));
    const css=['style','academic-class-score-register'].map(file=>'<link rel="stylesheet" href="'+new URL('../../css/'+file+'.css',import.meta.url).href+'">').join('');
    writeFileSync(path,css+'<output id="observed"></output><form class="academic-management-editor academic-management-editor-wide" data-academic-cumulative-calculator><input name="ArmId" value="A"><section data-cumulative-check style="grid-column:1/-1;min-width:0"></section></form><script>'+
      'const cumulativeCalculator=document.querySelector("form"),selectedBranchId="garden",academicManagementFilters={},academicManagementData={permissions:{canPublishResults:true}},academicLabel=(_,ref)=>ref;'+
      'const academicManagementRequest=async()=>({readiness:{ready:[],total:2,issues:["P1","P2"].map(StudentRef=>({StudentRef,DecisionId:StudentRef,Term:"First Term",Subject:"Quantitative Reasoning",Saved:51,Current:53,Reason:"Recalculation required"}))}});'+preview+
      'previewCumulative({ArmId:"A"}).then(()=>{document.querySelector("output").textContent=JSON.stringify([340,1150].map(w=>{cumulativeCalculator.style.width=w+"px";return [...document.querySelectorAll("tbody tr")].map(r=>{const cb=r.querySelector("input"),b=cb.getBoundingClientRect(),c=r.cells[1].getBoundingClientRect();return [b.width,b.height,Math.abs(b.y+b.height/2-c.y-c.height/2),getComputedStyle(r.cells[1]).fontSize,cb.closest("td").cellIndex]})}))});</script>');
    const chrome=process.env.CHROME_BIN || (process.platform==='win32'
      ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
        .map(base=>join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
      : process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
    const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
      '--user-data-dir='+join(directory,'profile'),'--virtual-time-budget=1500','--dump-dom',pathToFileURL(path).href],
      {encoding:'utf8',timeout:45000,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const value=html.match(/<output id="observed">([^<]*)<\/output>/)?.[1];
    const layouts=JSON.parse(value);
    for(const rows of layouts){
      assert.equal(rows.length,2);
      for(const [width,height,offset,font,col] of rows){
        assert.deepEqual([width,height,font,col],[15,15,'12px',0]);
        assert.ok(offset<4);
      }
    }
 }finally{rmSync(directory,{recursive:true,force:true,maxRetries:3});}
});
