import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

test('select a class, remove Music, add Art and save; the class and its saved subjects stay selected', () => runSave(false));
test('Junior administrator sees the protected marks, cancels a blank subject removal and then confirms it', () => runSave(true));

function runSave(junior) {
  const source = readFileSync(new URL('../../js/admin.js', import.meta.url), 'utf8');
  const names = ['academicIsActive', 'academicSavedClassSubjectIds', 'bindAcademicClassSubjectSelection',
    'academicCheckedValues', 'setAcademicCheckedValues', 'academicCheckboxInputs', 'updateAcademicCheckboxCount',
    'updateAcademicCheckboxGroups', 'academicWorkflowPayload', 'validateAcademicCheckboxFields'];
  // The old version had no restoration helper. Run its actual submit path as-is when replaying the bug.
  if (source.includes('function restoreAcademicCurriculumClasses(')) names.push('restoreAcademicCurriculumClasses');
  const helpers = names.map(name => {
    const start = source.indexOf('function ' + name + '(');
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n}', start) + 2);
  }).join('\n');
  const start = source.indexOf("panelEl.querySelectorAll('[data-academic-workflow]').forEach((form) => form.addEventListener('submit'");
  const end = source.indexOf('  const movementForm =', start);
  assert.ok(start >= 0 && end > start);
  const fixture = `<!doctype html><main></main><output id="observed"></output>
    <template id="curriculum"><form data-academic-workflow="bulkApplyAcademicSubjects" data-academic-class-subject-selection>
      <input name="SessionId" value="Session"><input name="TermId" value="First">
      <fieldset data-academic-checkbox-field data-academic-checkbox-name="ClassIds">
        <input type="checkbox" name="ClassIds" value="Pre-nursery"></fieldset>
      <fieldset data-academic-checkbox-field data-academic-checkbox-name="SubjectIds">
        ${['Math','Music','Art'].map(s => '<input type="checkbox" name="SubjectIds" value="' + s + '">').join('')}
      </fieldset><p data-academic-curriculum-summary></p><button type="submit">Save</button>
    </form></template><script>
    const panelEl = document.querySelector('main'), clean = v => String(v ?? '').trim();
    const activeSection = 'academics', academicManagementLoadRequest = 1, staffWorkspaceReadScope = () => 'fixture';
    const runButtonAction = (_button, _text, save) => save();
    const showAcademicSubjectWorkflowFeedback = () => {};
    const setStatus = (_el, message) => { document.querySelector('output').textContent = message; };
    const row = SubjectId => ({ClassId:'Pre-nursery', SessionId:'Session', TermId:'First', SubjectId,
      OfferingId:SubjectId, RevisionToken:'v1', Status:'Active'});
    let saved, attempts=0;
    const dialogs=[];
    window.DynamaxDialogs={
      alert:async options=>dialogs.push(options.items.join(' ')),
      confirm:async options=>{dialogs.push(options.items.join(' '));return dialogs.length===3;}
    };
    async function academicManagementRequest(action, payload) {
      if (${junior}) {
        attempts++;
        if(payload.RemoveOfferings.some(r=>r.OfferingId==='Science'))
          throw Object.assign(new Error('Saved marks'),{code:'ACADEMIC_OFFERING_SCORES_PROTECTED',issues:['JSS 3 / Gold / Science · P1 · CA1 0'],issueCount:1});
        if(!payload.ConfirmSubjectRemoval)
          throw Object.assign(new Error('Review changes'),{code:'ACADEMIC_CONFIRM_SUBJECT_REMOVAL',issues:['JSS 3 / Music · 5 active pupils']});
      }
      saved = {action, removed:payload.RemoveOfferings.map(x => x.OfferingId), subjects:payload.SubjectIds};
      return {offerings:payload.SubjectIds.map(row)};
    }
    ${helpers}
    function renderAcademicManagement(data) {
      panelEl.replaceChildren(document.querySelector('template').content.cloneNode(true));
      bindAcademicClassSubjectSelection(panelEl.querySelector('form'), data.offerings);
      ${source.slice(start,end)}
    }
    if (${junior}) {
      renderAcademicManagement({offerings:[row('Math'),row('Music'),row('Science')]});
      const toggle=v=>panelEl.querySelector('[value="'+v+'"]').click();
      const submit=()=>panelEl.querySelector('button').click();
      toggle('JSS 3');toggle('Science');submit();
      setTimeout(()=>{
        if(saved)throw Error('Protected subject saved');
        toggle('Science');toggle('Music');submit();
        setTimeout(()=>{
          if(saved)throw Error('Cancellation saved');
          submit();
          setTimeout(()=>document.querySelector('output').textContent=JSON.stringify({attempts,dialogs,saved}),0);
        },0);
      },0);
    } else {
    renderAcademicManagement({offerings:[row('Math'),row('Music')]});
    for (const value of ['Pre-nursery','Music','Art']) panelEl.querySelector('[value="'+value+'"]').click();
    panelEl.querySelector('button').click();
    setTimeout(() => {
      const observed = document.querySelector('output');
      if (!observed.textContent) observed.textContent = JSON.stringify({saved,
        selected:[...panelEl.querySelectorAll(':checked')].map(x => x.value)});
    }, 0);
    }
    </script>`;

  const directory = mkdtempSync(join(tmpdir(), 'school-curriculum-'));
  try {
    const path = join(directory, 'test.html');
    writeFileSync(path, junior ? fixture.replaceAll('Pre-nursery','JSS 3').replaceAll('Art','Science') : fixture);
    const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
      ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
        .map(base => join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
      : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
    assert.ok(chrome, 'Install Chrome or set CHROME_BIN to run the browser regression.');
    const html = execFileSync(chrome, ['--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
      '--user-data-dir=' + join(directory, 'profile'), '--virtual-time-budget=1500', '--dump-dom', pathToFileURL(path).href],
      {encoding:'utf8', timeout:45000, windowsHide:true, stdio:['ignore','pipe','pipe']});
    const value = html.match(/<output id="observed">([^<]*)<\/output>/)?.[1];
    assert.ok(value?.startsWith('{'), value || 'The browser did not complete the save.');
    if(junior)assert.deepEqual(JSON.parse(value),{attempts:4,dialogs:['JSS 3 / Gold / Science · P1 · CA1 0',
      'JSS 3 / Music · 5 active pupils','JSS 3 / Music · 5 active pupils'],
      saved:{action:'bulkApplyAcademicSubjects',removed:['Music'],subjects:['Math','Science']}});
    else assert.deepEqual(JSON.parse(value), {saved:{action:'bulkApplyAcademicSubjects',removed:['Music'],subjects:['Math','Art']},
      selected:['Pre-nursery','Math','Art']});
  } finally {
    rmSync(directory, {recursive:true, force:true, maxRetries:5, retryDelay:150});
  }
}
