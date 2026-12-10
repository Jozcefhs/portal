import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {fixture, source, extractFunction, renderWorkspace} from './helpers/academic-register-fixture.mjs';
import {normalizeAcademicComponentScores} from '../functions/lib/academic-scorebook.js';

const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL || undefined});
const model = fixture();
const scheme = model.data.assessmentScheme;
scheme.Components = [
  {Id:'old-ca3',Name:'CA2',MaximumScore:10,WeightPercentage:10,SourceMode:'any'},
  {Id:'ca2',Name:'CA3',MaximumScore:10,WeightPercentage:10,SourceMode:'any'},
  {Id:'project',Name:'Practical test',MaximumScore:20,WeightPercentage:20,SourceMode:'manual'},
  {Id:'final',Name:'Exam',MaximumScore:60,WeightPercentage:60,ScoreEntryMode:'objective-theory',ScoreParts:[
    {Id:'objective',Name:'Objective',MaximumScore:25,SourceMode:'any'},
    {Id:'theory',Name:'Theory',MaximumScore:35,SourceMode:'manual'}
  ]}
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
model.rows.studentScores[0].ComponentScores[1].RawScore=9.6429;
model.rows.studentScores[0].ComponentScores.push({ComponentId:'final',Parts:[{PartId:'objective',State:'Numeric',RawScore:21.4286}]});
model.rows.studentScores[0].ConfirmedCbtCellIds=['final:objective'];
const start = source.indexOf("  scorebookForm?.querySelectorAll('[data-academic-score-student]')");
const end = source.indexOf("  panelEl.querySelector('[data-academic-batch-review]')",start);
assert.ok(start>=0 && end>start);
try {
  const page = await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<main id="panel">'+renderWorkspace('scorebook',model)+'</main>');
  const bindScorebook = () => page.addScriptTag({content:[
    '(() => {',
    'const clean=v=>String(v??"").trim();const panelEl=document.querySelector("#panel"), scorebookForm=panelEl.querySelector("form[data-academic-scorebook]");',
    'const academicManagementData='+JSON.stringify({...model.data,...model.rows})+';',
    "const academicManagementFilters={section:'secondary'};",
    'const runButtonAction=async(_b,_label,act)=>act();const setStatus=(_el,message)=>{throw new Error(message);};',
    'const academicManagementRequest=async(_action,payload)=>{window.sent=payload;return {ok:true};};const renderAcademicManagement=()=>{};',
    ...['academicRecordId','academicFind','academicScorebookRowPayload','updateAcademicScorebookRow'].map(extractFunction),
    source.slice(start,end), '})();'
  ].join('\n')});
  await bindScorebook();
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
  const protectedInput=cell('TEST/1','final').and(page.locator('[data-academic-score-part="objective"]')).locator('input');
  assert.equal(await protectedInput.inputValue(),'21.43');
  assert.ok(await protectedInput.isDisabled());
  const editableInput=cell('TEST/1','ca2').locator('input');
  assert.equal(await editableInput.inputValue(),'9.64');
  await input.fill('1');
  await save.click();
  const sentFirst=await page.evaluate(()=>window.sent.Rows.find(r=>r.StudentRef==='TEST/1').ComponentScores);
  assert.equal(Number(sentFirst.find(c=>c.ComponentId==='ca2').RawScore),9.6429);
  assert.ok(!sentFirst.some(c=>c.ComponentId==='final' && c.Parts?.some(p=>p.PartId==='objective')));
  await editableInput.fill('9.63');
  await save.click();
  assert.equal(await page.evaluate(()=>Number(window.sent.Rows.find(r=>r.StudentRef==='TEST/1').ComponentScores.find(c=>c.ComponentId==='ca2').RawScore)),9.63);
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
    assert.equal(scores[1].RawScore,9.63);
    assert.ok(!rows.some(r=>r.StudentRef==='TEST/10'));
    assert.ok(!rows.find(r=>r.StudentRef==='TEST/2').ComponentScores.some(c=>c.ComponentId==='old-ca3'));
  }
  const pupil = 'TEST/10';
  const practical = cell(pupil, 'project');
  const exam = cell(pupil, 'final');
  const objective = exam.and(page.locator('[data-academic-score-part="objective"]'));
  const theory = exam.and(page.locator('[data-academic-score-part="theory"]'));
  for (const [field, mark] of [[practical, '12.5'], [objective, '0'], [theory, '32.25']]) {
    assert.equal(await field.locator('select').inputValue(), 'Missing');
    await field.locator('input').fill(mark);
    assert.equal(await field.locator('select').inputValue(), 'Numeric');
  }
  async function savePupilMarks() {
    await save.click();
    assert.deepEqual(errors, []);
    const rows = await page.evaluate(() => window.sent.Rows);
    const supplied = rows.find(row => row.StudentRef === pupil).ComponentScores;
    return normalizeAcademicComponentScores(supplied, scheme, { partial: true });
  }
  let savedMarks = await savePupilMarks();
  assert.equal(savedMarks.find(c => c.ComponentId === 'project').RawScore, 12.5);
  assert.deepEqual(savedMarks.find(c => c.ComponentId === 'final').Parts.map(p => p.RawScore), [0, 32.25]);
  for (const field of [practical, theory]) {
    await field.locator('input').fill('');
    assert.equal(await field.locator('select').inputValue(), 'Missing');
  }
  savedMarks = await savePupilMarks();
  const cleared = savedMarks.find(c => c.ComponentId === 'project');
  assert.deepEqual([cleared.State, cleared.RawScore, cleared.StateExplicit], ['Missing', null, true]);
  assert.deepEqual(savedMarks.find(c => c.ComponentId === 'final').Parts.map(p => [p.State, p.RawScore]),
    [['Numeric', 0], ['Missing', null]]);
  const previousMark = cell('TEST/1', 'ca2');
  await previousMark.locator('input').fill('');
  assert.equal(await previousMark.locator('select').inputValue(), 'Missing');
  await save.click();
  const clearedRow = (await page.evaluate(() => window.sent.Rows)).find(row => row.StudentRef === 'TEST/1');
  const merged = normalizeAcademicComponentScores(clearedRow.ComponentScores, scheme, {
    partial: true, existing: model.rows.studentScores[0].ComponentScores
  });
  assert.equal(merged.find(c => c.ComponentId === 'ca2').State, 'Missing');
  await input.fill('11');assert.ok(await input.evaluate(el=>el.validity.rangeOverflow));
  await state.selectOption('Absent'); assert.ok(await input.isDisabled());assert.equal(await input.inputValue(),'');
  await state.selectOption('Incomplete'); assert.ok(await input.isDisabled());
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
  model.rows.scoreSheets[0].ScoreEditingReactivated = true;
  model.data.permissions.canManageScoreCorrections = false;
  const savedObjective = {PartId:'objective',State:'Numeric',RawScore:0};
  model.rows.studentScores[0].CbtScoreSources = [{CellId:'old-ca3:objective',SourceTestId:'test',AttemptId:'attempt-1'}];
  model.rows.studentScores[0].ComponentScores[0] = {ComponentId:'old-ca3',Parts:[savedObjective]};
  await page.setContent(renderWorkspace('scorebook',model));
  const recorded = cell('TEST/1','old-ca3').first();
  assert.ok(await recorded.locator('input').isDisabled());
  assert.ok(await recorded.locator('select').isDisabled());
  assert.equal(await recorded.locator('input').inputValue(),'0');
  assert.ok(await parts.locator('input').first().isEnabled());
  assert.equal(await page.locator('[data-correct-recorded-cbt]').count(),0);
  model.rows.studentScores[1].ComponentScores[0] = {ComponentId:'old-ca3',Parts:[{...savedObjective,RawScore:4}]};
  await page.setContent(renderWorkspace('scorebook',model));
  assert.ok(await cell('TEST/2','old-ca3').first().locator('input').isEnabled());
  model.data.permissions.canManageScoreCorrections = true;
  model.rows.studentScores[1].ManualScoreCorrections = [{CellId:'old-ca3:objective', Kind:'PaperEntry'}];
  model.rows.studentScores[1].ComponentScores[0] = {ComponentId:'old-ca3',Parts:[{...savedObjective,RawScore:4}]};
  await page.setContent('<main id="panel">'+renderWorkspace('scorebook',model)+'</main>');
  await bindScorebook();
  assert.ok(await recorded.getByRole('button',{name:'Correct recorded CBT mark'}).isVisible());
  await page.evaluate(() => document.body.classList.add('staff-page'));
  for (const name of ['style.css','academic-class-score-register.css']) {
    await page.addStyleTag({path:fileURLToPath(new URL('../css/' + name, import.meta.url))});
  }
  for (const width of [1366,768,390]) {
    await page.setViewportSize({width,height:768});
    const layout = await recorded.evaluate(component => {
      const button = component.querySelector('[data-correct-recorded-cbt]');
      const row = component.closest('tr');
      const mark = component.querySelector('input').getBoundingClientRect();
      const status = component.querySelector('select').getBoundingClientRect();
      const action = button.getBoundingClientRect();
      const height = row.getBoundingClientRect().height;
      const labelFits = button.scrollWidth <= button.clientWidth && action.right <= component.closest('td').getBoundingClientRect().right;
      button.style.display = 'none';
      const previousHeight = row.getBoundingClientRect().height;
      button.style.removeProperty('display');
      return {height,previousHeight,labelFits,sameLine:action.left >= status.right && action.top < mark.bottom && action.bottom > mark.top};
    });
    assert.equal(layout.sameLine,true,'Correction button follows the status on the same line');
    assert.equal(layout.height,layout.previousHeight,'Correction button preserves the original row height');
    assert.equal(layout.labelFits,true,'Full correction label fits inside its column');
    console.log(`Correction row at ${width}px: ${layout.height}px with and without the action`);
  }
  assert.ok(await recorded.locator('input').isDisabled());
  assert.match(await cell('TEST/2','old-ca3').first().innerText(),/Paper entry/);
  await page.evaluate(() => {
    const replies = ['3','Reviewed original script'];
    window.DynamaxDialogs = {prompt: async () => replies.shift()};
  });
  await recorded.getByRole('button',{name:'Correct recorded CBT mark'}).click();
  assert.deepEqual(await page.evaluate(()=>window.sent.RecordedCbtCorrection),{CellId:'old-ca3:objective',Reason:'Reviewed original script'});
  assert.equal(await page.evaluate(()=>window.sent.Rows.length),1);
  assert.equal(await page.evaluate(()=>window.sent.Rows[0].StudentRef),'TEST/1');
  await parts.locator('input').first().fill('0');
  assert.equal(await parts.locator('select').first().inputValue(),'Numeric');
  await parts.locator('input').first().fill('');
  assert.equal(await parts.locator('select').first().inputValue(),'Missing');
  assert.deepEqual(errors,[]);
  console.log('Direct CA, practical test and split exam entry passed, including save, clearing, zero, untouched blanks, source restrictions and locks.');
} finally {await browser.close();}
