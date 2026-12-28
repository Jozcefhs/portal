import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE+'/index.mjs').href:'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(4000);
  await page.setContent('<main></main>');
  await page.addScriptTag({content:readFileSync('js/academic-audit-log.js','utf8').replaceAll('export ','')});
  await page.evaluate(()=>{
    window.calls=[];
    return openScoreCorrectionHistory({period:'First Term',pupilName:ref=>ref,request:async input=>{
      calls.push(input);
      return {corrections:input.AllSubjects?['Math','Art','English'].slice(0,calls.length-1).map(subject=>({subject,studentRef:subject==='English'?'S/10':'S/1',changedBy:subject==='English'?'Officer':'Teacher',assessment:'CA1',before:0,after:4})):[]};
    }});
  });
  assert.match(await page.innerText('[role=status]'),/No detailed/);
  await page.fill('input','S/1');
  await page.selectOption('select','term');
  await page.click('button:text-is("Search")');
  assert.match(await page.innerText('tbody'),/Math/);
  await page.click('button:text-is("Refresh history")');
  assert.match(await page.innerText('tbody'),/Art/);
  assert.deepEqual(await page.evaluate(()=>calls.slice(1)),Array(2).fill({AllSubjects:true,BrowseCorrections:true}));
  await page.fill('input','');
  await page.press('input','Enter');
  assert.equal(await page.locator('tbody tr').count(),3);
  await page.fill('input','Officer');
  assert.match(await page.innerText('tbody'),/English/);
  assert.equal(await page.locator('tbody tr').count(),1);
  await page.fill('input','S/1');
  assert.equal(await page.locator('tbody tr').count(),2);
  await page.fill('input','math');
  assert.equal(await page.locator('tbody tr').count(),1);
  await page.click('button:text-is("Close")');
  await page.evaluate(()=>openScoreCorrectionHistory({period:'First Term',pupilName:ref=>ref,request:async()=>({
    corrections:Array.from({length:120},(_,i)=>({studentRef:'P'+i,assessment:i===0?'Exam':'CA1',reason:'Checked script',before:0,after:4}))
  })}));
  assert.equal(await page.locator('tbody tr').count(),100);
  for(const [filter,count] of [['',120],['Exam',1]]){
    await page.fill('input',filter);
    const popup=page.waitForEvent('popup');
    await page.click('[data-preview]');
    const preview=await popup;
    await preview.waitForSelector('tbody tr');
    assert.equal(await preview.locator('tbody tr').count(),count);
    assert.match(await preview.innerText('tbody'),/Checked script/);
    assert.ok((await preview.pdf({preferCSSPageSize:true})).length>1000);
    await preview.close();
  }
  await page.click('button:text-is("Close")');
  await page.evaluate(()=>{window.pending=collectPupilReasons(['A','B'],ref=>ref);});
  await page.locator('textarea').first().fill('Verified page one');
  await page.click('button:text-is("Save with reasons")');
  assert.equal(await page.locator('dialog[open]').count(),1);
  await page.locator('textarea').last().fill('Verified page two');
  await page.click('button:text-is("Save with reasons")');
  assert.equal((await page.evaluate(()=>pending))[1].Reason,'Verified page two');
  console.log('Correction history, PDF, filters and individual reasons passed');
} finally {await browser.close();}
