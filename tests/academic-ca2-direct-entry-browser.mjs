import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fixture, source, extractFunction, renderWorkspace} from './helpers/academic-register-fixture.mjs';
import {normalizeAcademicComponentScores} from '../functions/lib/academic-scorebook.js';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL || undefined});
const model = fixture();
const scheme = model.data.assessmentScheme;
scheme.Components = [
  {Id:'old-ca3',Name:'CA2',MaximumScore:10,WeightPercentage:50,SourceMode:'any'},
  {Id:'ca2',Name:'CA3',MaximumScore:10,WeightPercentage:50,SourceMode:'any'}
];
model.rows.scoreSheets = [{...model.data.scorebookContext,SheetId:'sheet',Status:'Draft'}];
const saved = (ref,cell,locked=[])=>({SheetId:'sheet',StudentRef:ref,ScoreId:ref,RevisionToken:'1',LockedScoreCellIds:locked,
  ComponentScores:[{ComponentId:'old-ca3',...cell},{ComponentId:'ca2',State:'Numeric',RawScore:9.6}]});
model.rows.studentScores = [
  saved('TEST/1',{State:'Missing',StateExplicit:true,RawScore:''}),
  saved('TEST/2',{State:'Missing',RawScore:null}),
  saved('TEST/3',{State:'Numeric',RawScore:0},['old-ca3']),
  saved('TEST/4',{State:'Absent',RawScore:''}),
  saved('TEST/8',{State:'Exempt',RawScore:''})
];
const start = source.indexOf("  scorebookForm?.querySelectorAll('[data-academic-score-student]')");
const end = source.indexOf("  panelEl.querySelector('[data-academic-batch-review]')",start);
assert.ok(start>=0 && end>start);
try {
  const page = await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<main id="panel">'+renderWorkspace('scorebook',model)+'</main>');
  await page.addScriptTag({content:[
    'const clean=v=>String(v??"").trim();const panelEl=document.querySelector("#panel"), scorebookForm=panelEl.querySelector("form[data-academic-scorebook]");',
    'const academicManagementData='+JSON.stringify({...model.data,...model.rows})+';',
    "const academicManagementFilters={section:'secondary'};",
    'const runButtonAction=async(_b,_label,act)=>act();const setStatus=(_el,message)=>{throw new Error(message);};',
    'const academicManagementRequest=async(_action,payload)=>{window.sent=payload;return {ok:true};};const renderAcademicManagement=()=>{};',
    ...['academicRecordId','academicFind','academicScorebookRowPayload','updateAcademicScorebookRow'].map(extractFunction),
    source.slice(start,end)
  ].join('\n')});
  const cell = (ref,id='old-ca3')=>page.locator('[data-academic-score-student="'+ref+'"] [data-academic-score-component="'+id+'"]');
  const input=cell('TEST/1').locator('input'),state=cell('TEST/1').locator('select');
  const save=page.getByRole('button',{name:'Save scores',exact:true});
  assert.equal(await state.inputValue(),'Missing');
  assert.ok(await input.isEnabled());
  assert.ok(await cell('TEST/3').locator('input').isDisabled());
  assert.ok(await cell('TEST/4').locator('input').isDisabled());
  assert.ok(await cell('TEST/8').locator('input').isDisabled());
  assert.equal(await cell('TEST/2').locator('select').inputValue(),'Missing');
  assert.equal(await cell('TEST/10').locator('select').inputValue(),'Missing');
  assert.equal(await cell('TEST/1','ca2').locator('input').inputValue(),'9.6');
  for(const mark of ['8.25','0','']) {
    await input.fill(mark);
    assert.equal(await state.inputValue(),mark===''?'Missing':'Numeric');
    assert.ok(await input.isEnabled());
    assert.deepEqual(await page.locator('[data-academic-scorebook] :invalid').evaluateAll(els=>els.map(el=>[el.name,el.getAttribute('aria-label'),el.validationMessage])),[]);
    await save.click();
    assert.deepEqual(errors,[]);
    const rows=await page.evaluate(()=>window.sent.Rows);
    const submitted=rows.find(r=>r.StudentRef==='TEST/1').ComponentScores;
    const scores=normalizeAcademicComponentScores(submitted,scheme,{partial:true,existing:model.rows.studentScores[0].ComponentScores});
    assert.equal(scores[0].State,mark===''?'Missing':'Numeric');
    assert.equal(scores[0].RawScore,mark===''?null:Number(mark));
    assert.equal(scores[1].RawScore,9.6);
    assert.ok(!rows.some(r=>r.StudentRef==='TEST/10'));
    assert.ok(!rows.find(r=>r.StudentRef==='TEST/2').ComponentScores.some(c=>c.ComponentId==='old-ca3'));
  }
  await input.fill('11');assert.ok(await input.evaluate(el=>el.validity.rangeOverflow));
  await state.selectOption('Absent'); assert.ok(await input.isDisabled());assert.equal(await input.inputValue(),'');
  await state.selectOption('Numeric'); assert.equal(await state.inputValue(),'Missing');assert.ok(await input.isEnabled());
  await input.fill('10');assert.equal(await state.inputValue(),'Numeric');assert.ok(await input.evaluate(el=>el.validity.valid));
  scheme.Components[0].SourceMode='built-in-cbt';
  await page.setContent(renderWorkspace('scorebook',model));
  assert.ok(await cell('TEST/1').locator('input').isDisabled());
  scheme.Components[0].SourceMode='any';model.rows.scoreSheets[0].Status='Submitted';
  await page.setContent(renderWorkspace('scorebook',model));
  assert.ok(await cell('TEST/1').locator('input').isDisabled());
  model.rows.scoreSheets[0].Status='Draft';
  Object.assign(scheme.Components[0],{ScoreEntryMode:'objective-theory',ScoreParts:[
    {Id:'objective',Name:'Objective',MaximumScore:5,SourceMode:'built-in-cbt'},
    {Id:'theory',Name:'Theory',MaximumScore:5,SourceMode:'manual'}]});
  await page.setContent(renderWorkspace('scorebook',model));
  const parts=page.locator('[data-academic-score-student="TEST/10"] [data-academic-score-component="old-ca3"]');
  assert.ok(await parts.locator('[data-academic-score-value]').first().isDisabled());
  assert.ok(await parts.locator('[data-academic-score-value]').last().isEnabled());
  assert.equal(await parts.locator('[data-academic-score-state]').last().inputValue(),'Missing');
  assert.deepEqual(errors,[]);
  console.log('Direct CA2 entry, zero, decimals, clearing, untouched blanks, source rules, locks and submission checks passed.');
} finally {await browser.close();}
