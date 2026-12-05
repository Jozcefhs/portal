import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL || undefined});
try {
  const page = await browser.newPage();
  const module = await readFile(new URL('../js/academic-layout-review.js',import.meta.url),'utf8');
  await page.route('https://school.test/**',route=>route.fulfill(route.request().url().endsWith('/review.js')
    ? {contentType:'text/javascript',body:module} : {contentType:'text/html',body:'<!doctype html><title>Score review</title>'}));
  await page.goto('https://school.test/');
  const open = (eligible,restore=false)=>page.evaluate(async ({eligible,restore})=>{
    const {openLayoutReview} = await import('/review.js');
    window.calls=[];
    await openLayoutReview({restore,archives:restore?['copy']:[],current:()=>true,pupilName:ref=>ref,saved:()=>{},
      request:async(action,options)=>{
        window.calls.push({action,options});
        const rows=Array.from({length:25},(_,i)=>({StudentRef:'pupil-'+i,canChooseMissing:i<eligible,
          ca3Verified:true,keptMissing:i>=eligible || options.MissingStudentRefs.includes('pupil-'+i)}));
        return {layoutReview:{rows,token:'preview-token',room:'Grade 8 / Merit',subject:'Mathematics'}};
      }});
  },{eligible,restore});
  await open(11);
  const master=page.getByRole('checkbox',{name:'Select all eligible pupils'});
  const pupils=page.locator('tbody input[type=checkbox]');
  const calls=()=>page.evaluate(()=>window.calls);
  const verifyCount = async n=>{
    assert.equal(await pupils.count(),11);
    assert.equal(await page.locator('tbody input:checked').count(),n);
    assert.equal(await page.locator('[data-selection-count]').innerText(),n+' of 11 selected');
    assert.equal(await master.isChecked(),n===11);
    assert.equal(await master.evaluate(box=>box.indeterminate),n>0 && n<11);
  };
  await verifyCount(0);
  await master.check(); await verifyCount(11);
  assert.equal((await calls()).length,2);
  assert.deepEqual((await calls()).at(-1).options.MissingStudentRefs,Array.from({length:11},(_,i)=>'pupil-'+i));
  await pupils.nth(4).uncheck(); await verifyCount(10);
  assert.ok(!(await calls()).at(-1).options.MissingStudentRefs.includes('pupil-4'));
  await page.getByRole('button',{name:'Refresh comparison'}).click(); await verifyCount(10);
  await master.click(); await verifyCount(11);
  await master.uncheck(); await verifyCount(0);
  assert.equal((await calls()).length,6);
  assert.ok((await calls()).every(c=>c.action==='previewAcademicScoreLayout'));
  assert.ok(await page.getByRole('button',{name:'Apply reviewed layout'}).isDisabled());
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await open(0);
  assert.ok(await master.isHidden());
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await open(11,true);
  assert.ok(await master.isHidden());assert.equal(await pupils.count(),0);
  console.log('Select all, partial selection, clear all, refresh, ineligible pupils and recovery view passed.');
} finally {await browser.close();}
