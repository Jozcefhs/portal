import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE+'/index.mjs').href:'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(4000);
  await page.setContent('<main></main>');
  await page.addScriptTag({path:'js/app-dialogs.js'});
  const src=readFileSync('js/admin.js','utf8');
  await page.addScriptTag({content:src.slice(src.indexOf('async function openPeriodChecklist('),src.indexOf('function academicFormPayload('))});
  await page.evaluate(()=>{
    window.calls=[];
    Object.assign(window,{academicManagementFilters:{section:'primary'},staffWorkspaceReadScope:()=>1,
      academicFind:()=>({Name:'First Term'}),academicRecordRows:()=>[],academicRecordId:()=>'t',escapeHtml:String,
      loadAcademicManagement:async()=>{},academicManagementRequest:async(action,input)=>{
        if(action==='applyAcademicPeriodClosure'){calls.push(input);return {message:'ok'};}
        return {closed:!!calls.length,next:calls.length?null:{id:'n',name:'Second Term'},checks:{},counts:{},history:[]};
      }});
    window.review=()=>openPeriodChecklist({dataset:{periodChecklist:'term',academicId:'t'}});
    return review();
  });
  await page.click('[value=advance]');
  await page.click('[data-app-dialog-cancel]');
  assert.equal(await page.evaluate(()=>calls.length),0);
  await page.click('[value=advance]');
  await page.click('.app-decision-confirm');
  await page.waitForFunction(()=>calls.length===1);
  assert.equal(await page.evaluate(()=>calls[0].ConfirmCleanup && calls[0].NextTermId),'n');
  await page.evaluate(()=>review());
  await page.click('[value=reopen]');
  await page.click('.app-decision-confirm');
  assert.equal(await page.evaluate(()=>calls.length),1);
  await page.fill('textarea[name=reason]','Correct attendance');
  await page.click('[value=reopen]');
  await page.click('.app-decision-confirm');
  await page.waitForFunction(()=>calls.length===2);
  assert.equal(await page.evaluate(()=>calls[1].Reason),'Correct attendance');
  await page.addScriptTag({content:src.match(/function academicActionButtons\([\s\S]*?\n}/)[0]+
    '\n'+src.match(/async function requestPaperCleanup\([\s\S]*?\n}/)[0]});
  await page.evaluate(()=>{
    const row={Name:'Training Term',Status:'Closed',RevisionToken:'v1'};
    window.academicFind=()=>row;
    const render=()=>{
      document.querySelector('main').innerHTML=academicActionButtons('term',row,true);
      const button=document.querySelector('[data-request-paper-cleanup]');
      if(button) button.onclick=()=>requestPaperCleanup(button);
    };
    window.loadAcademicManagement=()=>{row.CbtPaperCleanupStatus='Pending';render();};
    render();
  });
  await page.click('[data-request-paper-cleanup]');
  assert.match(await page.innerText('.app-decision-dialog'),/permanently deletes/);
  await page.click('[data-app-dialog-cancel]');
  assert.equal(await page.evaluate(()=>calls.length),2);
  await page.click('[data-request-paper-cleanup]');
  await page.click('.app-decision-confirm');
  await page.waitForFunction(()=>calls.length===3 && !document.querySelector('[data-request-paper-cleanup]'));
  assert.equal(await page.evaluate(()=>calls[2].Operation),'cleanup');
  await page.evaluate(()=>{
    window.academicFind=()=>({Name:'Training Term',Status:'Active'});
    window.academicManagementRequest=async(action,input)=>{
      if(action==='applyAcademicPeriodClosure'){calls.push(input);return {message:'ok'};}
      return {checks:{results:{label:'Uncalculated',count:1,details:['Reception TEST/1']}},counts:{results:1},history:[],override:true,classes:[{id:'c',name:'Reception'}]};
    };
    return review();
  });
  await page.click('summary:has-text("Uncalculated")');
  assert.ok(await page.isVisible('text=Reception TEST/1'));
  await page.click('summary:has-text("Manage class exemptions")');
  await page.check('[name=classes]');
  await page.fill('[data-exemptions] textarea','No reports for this class');
  await page.click('[data-exemptions] button');
  await page.click('.app-decision-confirm');
  await page.waitForFunction(()=>calls.length===4);
  assert.equal(await page.evaluate(()=>calls[3].Operation),'exemptions');
  assert.deepEqual(await page.evaluate(()=>calls[3].ClassIds),['c']);
  console.log('Calendar dialogs passed');
} finally {await browser.close();}
