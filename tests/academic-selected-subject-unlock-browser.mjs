import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fixture, source } from './helpers/academic-register-fixture.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_CHANNEL ? {channel: process.env.BROWSER_CHANNEL} : {}) });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  const { data, rows } = fixture();
  const context = data.scorebookContext;
  data.permissions.canManageScoreCorrections = true;
  data.permissions.canApplyScoreLayout = true;
  for (const [id, name] of [['science','Science'], ['music','Music'], ['art','Art']]) {
    rows.subjects.push({ SubjectId: id, Name: name });
    rows.teacherAllocations.push({ ...rows.teacherAllocations[0], SubjectId: id });
  }
  rows.scoreSheets = rows.subjects.map(({ SubjectId }) => ({
    ...context, SubjectId, SheetId: 'sheet-' + SubjectId, RevisionToken: 'rev-1', Status: 'Draft', ScoreEditingReactivated: SubjectId === 'art'
  }));
  rows.scoreSheets.push({ ...rows.scoreSheets[0], ArmId: 'other-arm', SheetId: 'other-arm-maths' });
  rows.studentScores.push({SheetId: 'sheet-math', StudentRef: 'TEST/1', LockedScoreCellIds: ['exam'],
    ComponentScores: [{ComponentId: 'exam', State: 'Numeric', RawScore: 48}]});
  await page.setContent('<main id="panel"></main><p id="academicManagementStatus"></p>');
  await page.addScriptTag({content: await readFile(new URL('../js/app-dialogs.js', import.meta.url), 'utf8')});
  const functions = ['clean', 'lower', 'escapeHtml', 'academicRecordId', 'academicFind', 'academicLabel', 'academicIsActive',
    'academicCheckboxChoices', 'academicCheckboxField', 'academicSelectOptions', 'academicScoreStateOptions',
    'academicCbtUploadStatus', 'academicScoreActionState', 'academicScorebookWorkspace', 'bindAcademicSubjectUnlock',
    'bindAcademicSubjectLayouts', 'academicScoreSheetRequestPayload', 'academicManagementRequest', 'mergeAcademicScorebookSnapshot'];
  const appFunctions = functions.map(name => {
    const match = source.match(new RegExp('^(?:async )?function ' + name + '\\([\\s\\S]*?^}', 'm'));
    assert.ok(match, name);
    return match[0];
  });
  await page.addScriptTag({content:appFunctions.join('\n')});
  await page.evaluate(initial => {
    Object.assign(window, { panelEl: document.querySelector('#panel'), calls: [], table: () => '',
      selectedBranchId:'main', currentUser:{username:'manager'}, activeSection:'academics',
      academicManagementView:'scorebook', academicManagementTaskViews:{scorebook:'entry'}, academicScorebookDraft:{},
      academicManagementFilters:{section:'secondary',sessionId:'session',termId:'term'},
      runButtonAction: (_button,_text,fn)=>fn(), setStatus:(element,text)=>{element.textContent=text;},
      renderAcademicManagement: (result, message) => {
        window.academicManagementData = result;
        panelEl.innerHTML = academicScorebookWorkspace(result,result);
        bindAcademicSubjectUnlock(panelEl.querySelector('[data-academic-scorebook]'));
        bindAcademicSubjectLayouts(panelEl.querySelector('[data-academic-scorebook]'));
        document.getElementById('academicManagementStatus').textContent=message || '';
      }
    });
    const sheets = structuredClone(initial.scoreSheets);
    window.staffFetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      calls.push(body);
      let reply;
      if (body.action === 'reactivateSelectedAcademicScoreEditing') {
        const selected = body.Items.map(item => sheets.find(sheet => sheet.SheetId === item.SheetId));
        selected.forEach(sheet => Object.assign(sheet, { ScoreEditingReactivated: true, RevisionToken:'rev-2' }));
        reply = { reactivatedSheets: selected, message: '2 reopened' };
      } else if (body.action === 'getAcademicClassroomLayoutStatuses') {
        if (body.ClassId !== 'class' || body.ArmId !== 'arm') throw Error('Wrong classroom');
        if (calls.filter(call=>call.action===body.action).length === 1) throw Error('Could not load layouts');
        reply = {layoutStatuses:sheets.filter(s=>s.ArmId===body.ArmId).map(s=>({SheetId:s.SheetId,
          status:s.SubjectId==='art'?'current':s.SubjectId==='music'?'unavailable':'required'}))};
      } else if (body.action === 'applyActiveAcademicScoreLayout') {
        if (body.SheetId === 'sheet-science') throw Error('Incomplete A/B scores');
        const sheet = sheets.find(s => s.SheetId === body.SheetId);
        sheet.AssessmentRevisionId = 'test';
        reply = {refreshAcademicManagement:true,message:'Layout applied.'};
      } else if (body.action === 'getAcademicScorebookContext') {
        const sheet = sheets.find(s => s.SheetId === body.SheetId);
        reply = { scorebookContext: sheet, scorebookSnapshot: { SheetId:sheet.SheetId, sheet, scores:initial.studentScores } };
      } else throw new Error('Unexpected request ' + body.action);
      return {status:200,json:async()=>({ok:true,partialAcademicManagement:true,...reply})};
    };
    renderAcademicManagement(initial);
  }, {...data,...rows,workspaceRecordSelection:{ClassId:'class'}});
  const form = page.locator('[data-academic-scorebook]');
  const picker = form.locator('[data-score-subject-unlock]');
  const mark = form.locator('[data-academic-score-student="TEST/1"] [data-academic-score-value]');
  assert.equal(await mark.isDisabled(),true);
  await picker.locator('summary').click();
  const proceed = picker.getByRole('button',{name:'Enter correction reason'});
  assert.equal(await proceed.isDisabled(),true);
  assert.equal(await picker.getByRole('checkbox').count(),4);
  assert.equal(await picker.getByLabel('Art (already open)').isDisabled(),true);
  await picker.getByLabel('Mathematics',{exact:true}).check();
  await picker.getByLabel('Science',{exact:true}).check();
  await proceed.click();
  const dialog = page.getByRole('dialog');
  assert.match(await dialog.innerText(), /Grade 10 \/ Brilliance.*Mathematics, Science/);
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await page.evaluate(()=>calls.length),0);
  await proceed.click();
  await dialog.getByRole('textbox').fill('Correct a transcription error');
  await dialog.getByRole('button',{name:'Reactivate selected subjects'}).click();
  await page.waitForFunction(()=>document.querySelector('#academicManagementStatus').textContent === '2 reopened');
  assert.equal(await form.locator('[name=ArmId]').inputValue(),'arm');
  assert.equal(await form.locator('[name=AllocationId]').inputValue(),'math::teacher');
  assert.equal(await mark.isEnabled(),true);
  assert.equal(await mark.inputValue(),'48');
  const result = await page.evaluate(()=>({calls, sheets:academicManagementData.scoreSheets}));
  assert.deepEqual(result.calls.map(r=>r.action),['reactivateSelectedAcademicScoreEditing','getAcademicScorebookContext']);
  assert.deepEqual(result.calls[0].Items.map(row=>row.SheetId),['sheet-math','sheet-science']);
  assert.equal(result.calls[0].Reason,'Correct a transcription error');
  assert.deepEqual(result.sheets.filter(s=>s.RevisionToken==='rev-2').map(s=>s.SheetId).sort(),['sheet-math','sheet-science']);
  const layouts = form.locator('[data-score-subject-layout]');
  await layouts.locator('summary').click();
  await layouts.getByText('Could not load layouts').waitFor();
  assert.equal(await layouts.locator('input:enabled').count(),0);
  await layouts.getByRole('button',{name:'Check again'}).click();
  await layouts.getByText('2 of 4 subjects require the new layout.', {exact:false}).waitFor();
  assert.equal(await layouts.getByLabel(/Art.*Up to date/).isDisabled(),true);
  assert.equal(await layouts.getByLabel(/Music.*Needs review/).isDisabled(),true);
  assert.equal(await layouts.getByRole('checkbox').count(),4);
  for (const name of ['Mathematics','Science']) await layouts.getByLabel(new RegExp(name+'.*New layout required')).check();
  await layouts.getByRole('button',{name:'Apply to selected subjects'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Apply selected layouts'}).click();
  await page.waitForFunction(()=>document.querySelector('#academicManagementStatus').textContent.includes('Incomplete A/B scores'));
  assert.match(await page.locator('#academicManagementStatus').textContent(),/Mathematics — applied/);
  assert.deepEqual(await page.evaluate(()=>calls.filter(r=>r.action==='applyActiveAcademicScoreLayout').map(r=>r.SheetId)),['sheet-math','sheet-science']);
  assert.equal(await form.locator('[name=AllocationId]').inputValue(),'math::teacher');
  assert.deepEqual(errors,[]);
  console.log('Browser passed: selected subjects, one reason, cancellation, locked marks, same classroom and subject after confirmation.');
} finally { await browser.close(); }
