import { MAX_SCORE_COMMENT_RANGES, renderScoreRangeComment, scoreRangeForAverage, validatedScoreRanges } from './academic-comment-ranges.js';

const roleNames = { TeacherRemark: 'Form Teacher', PrincipalRemark: 'Head Teacher / Principal' };

function setUpRangeTable(form, scoreRanges) {
  const body = form.querySelector('tbody');
  const useRanges = form.elements.UseScoreRanges;
  const sample = form.elements.PreviewAverage;
  const preview = form.querySelector('[data-preview]');
  const add = form.querySelector('[data-add-range]');
  const legacy = form.querySelector('[data-legacy]');

  function rows() { return Array.from(body.rows); }
  function values(row) {
    return {
      MinimumPercentage: row.querySelector('input').valueAsNumber,
      TeacherRemark: row.querySelector('[data-field="TeacherRemark"]').value,
      PrincipalRemark: row.querySelector('[data-field="PrincipalRemark"]').value
    };
  }
  function update() {
    const tableRows = rows();
    const ranges = tableRows.map(values);
    const minimums = ranges.map(range => range.MinimumPercentage).filter(Number.isFinite).sort((a,b) => a-b);
    tableRows.forEach((row, index) => {
      const minimum = ranges[index].MinimumPercentage;
      const upper = minimums.find(value => value > minimum);
      const rangeName = Number.isFinite(minimum) ? `from ${minimum}%` : 'for the new range';
      row.querySelector('small').textContent = !Number.isFinite(minimum) ? '' : upper === undefined ? 'Up to 100%' : `Below ${upper}%`;
      for (const [field, role] of Object.entries(roleNames)) {
        row.querySelector(`[data-field="${field}"]`).setAttribute('aria-label', `${role} comment ${rangeName}`);
      }
      row.querySelector('input').setAttribute('aria-label', `Minimum percentage ${rangeName}`);
      row.querySelector('[data-example]').setAttribute('aria-label', `Preview comments ${rangeName}`);
      row.querySelector('[data-example]').disabled = !Number.isFinite(minimum);
      row.querySelector('[data-remove]').setAttribute('aria-label', `Remove range ${rangeName}`);
      row.querySelector('[data-remove]').disabled = !useRanges.checked || minimum === 0;
      for (const input of row.querySelectorAll('textarea, input')) input.disabled = !useRanges.checked;
    });
    add.disabled = !useRanges.checked || tableRows.length >= MAX_SCORE_COMMENT_RANGES;
    legacy.hidden = useRanges.checked;
    for (const input of legacy.querySelectorAll('textarea')) input.disabled = useRanges.checked;
    const average = Number(sample.value);
    const example = sample.value.trim() && Number.isFinite(average) && average >= 0 && average <= 100
      ? scoreRangeForAverage(ranges.filter(range => Number.isFinite(range.MinimumPercentage)), average) : null;
    for (const field of Object.keys(roleNames)) {
      preview.querySelector(`[data-output="${field}"]`).textContent = example
        ? renderScoreRangeComment(example[field], average) : '—';
    }
  }
  function append(range) {
    const row = body.insertRow();
    row.innerHTML = `<th scope="row"><label><span class="comment-mobile-label">Minimum average (%)</span><input type="number" min="0" max="100" step="0.01" required></label><small></small></th>
      <td><span class="comment-mobile-label">Form Teacher</span><textarea data-field="TeacherRemark" rows="3" maxlength="1000" required></textarea></td>
      <td><span class="comment-mobile-label">Head Teacher / Principal</span><textarea data-field="PrincipalRemark" rows="3" maxlength="1000" required></textarea></td>
      <td><div class="comment-range-actions"><button type="button" data-example>Preview</button><button type="button" data-remove>Remove</button></div></td>`;
    const minimum = row.querySelector('input');
    minimum.value = range.MinimumPercentage ?? '';
    for (const field of Object.keys(roleNames)) row.querySelector(`[data-field="${field}"]`).value = range[field] || '';
    return minimum;
  }
  for (const range of scoreRanges) append(range);
  useRanges.addEventListener('change', update);
  sample.addEventListener('input', update);
  body.addEventListener('input', update);
  body.addEventListener('click', event => {
    const row = event.target.closest('tr');
    if (!row) return;
    if (event.target.closest('[data-remove]')) {
      row.remove();
      update();
      add.focus();
    } else if (event.target.closest('[data-example]')) {
      sample.value = row.querySelector('input').value;
      update();
      sample.focus();
    }
  });
  add.addEventListener('click', () => { const minimum = append({}); update(); minimum.focus(); });
  update();
  return () => validatedScoreRanges(rows().map(values));
}

export async function openDefaultResultComments({ branchId, branchName, isCurrent, request, refresh }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'workflow-dialog result-comment-dialog';
  dialog.setAttribute('aria-labelledby', 'defaultResultCommentTitle');
  dialog.innerHTML = `<div class="workflow-dialog-header"><h2 id="defaultResultCommentTitle">Default result comments</h2>
    <button type="button" data-close aria-label="Close">&times;</button></div>
    <form class="workflow-form config-dialog-form"><fieldset disabled>
      <p>These defaults apply to new results in all classes and sections of <strong data-branch></strong>.</p>
      <label class="check-row"><input type="checkbox" name="UseScoreRanges"> Use score-range comments for this branch</label>
      <details data-legacy><summary>Current wording for all score ranges</summary>
        <div class="config-grid"><label>Form Teacher comment<textarea name="TeacherRemark" rows="3" maxlength="1000"></textarea></label>
        <label>Head Teacher / Principal comment<textarea name="PrincipalRemark" rows="3" maxlength="1000"></textarea></label></div>
        <p>Use {standardComment} for the system’s performance-based wording or {average} for the pupil’s overall average.</p>
      </details>
      <section class="comment-preview" data-preview aria-label="Score-range preview">
        <label>Preview at overall average (%)<input type="text" inputmode="decimal" name="PreviewAverage" value="75"></label>
        <div class="config-grid"><div><strong>Form Teacher preview</strong><p data-output="TeacherRemark"></p></div>
        <div><strong>Head Teacher / Principal preview</strong><p data-output="PrincipalRemark"></p></div></div>
      </section>
      <p>Enable score-range comments to edit the table. Each range starts at its minimum average. Write {average}% to include the pupil’s overall percentage.</p>
      <table class="comment-ranges" aria-label="Comments by overall average"><thead><tr><th scope="col">Minimum average (%)</th>
        <th scope="col">Form Teacher comment</th><th scope="col">Head Teacher / Principal comment</th><th scope="col">Actions</th></tr></thead><tbody></tbody></table>
      <button type="button" data-add-range>Add score range</button>
      <label class="check-row"><input type="checkbox" name="ApplyDrafts"> Also apply to existing calculated drafts in this branch, across all classes and terms. Keep personalised comments.</label>
      <div class="config-dialog-actions"><button type="submit">Save defaults</button></div>
    </fieldset><p role="status" aria-live="polite"></p></form>`;
  const form = dialog.querySelector('form'), fields = form.querySelector('fieldset'), status = form.querySelector('[role=status]');
  const button = form.querySelector('button[type="submit"]'), close = dialog.querySelector('[data-close]');
  const branchLabel = form.querySelector('[data-branch]');
  branchLabel.textContent = branchName || branchId;
  async function branchRequest(action, payload = {}) {
    if (!branchId || branchId.toLowerCase() === 'all' || !isCurrent()) throw new Error('Reopen Default result comments in the selected branch.');
    const data = await request(action, { ...payload, BranchId: branchId });
    if (!isCurrent() || String(data.BranchId || '').toLowerCase() !== branchId.toLowerCase()) {
      throw new Error('The branch could not be confirmed. Reopen Default result comments in the selected branch.');
    }
    return data;
  }
  let version, readRanges, busy = false, changedDrafts = false;
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  close.onclick = () => dialog.close();
  dialog.onclose = () => { dialog.remove(); if (changedDrafts && isCurrent()) refresh(); };
  document.body.appendChild(dialog);
  dialog.showModal();
  status.textContent = 'Loading default comments…';
  try {
    const saved = await branchRequest('getResultCommentDefaults');
    branchLabel.textContent = saved.BranchName || branchName || branchId;
    version = saved.version;
    for (const field of ['TeacherRemark', 'PrincipalRemark']) form.elements[field].value = saved.templates[field] || '{standardComment}';
    form.elements.UseScoreRanges.checked = saved.useScoreRanges === true;
    readRanges = setUpRangeTable(form, saved.scoreRanges);
    status.textContent = '';
    fields.disabled = false;
  } catch (error) { status.textContent = error.message; return; }
  const apply = form.elements.ApplyDrafts;
  apply.onchange = () => { button.textContent = apply.checked ? 'Save and apply to drafts' : 'Save defaults'; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    const useScoreRanges = form.elements.UseScoreRanges.checked;
    let ranges;
    try { if (useScoreRanges) ranges = readRanges(); }
    catch (error) { status.textContent = error.message; return; }
    busy = true;
    fields.disabled = close.disabled = true;
    let checked = 0, updated = 0, savedDefaults = false;
    status.textContent = 'Saving default comments…';
    try {
      const saved = await branchRequest('saveResultCommentDefaults', {
        Version: version, TeacherRemark: form.elements.TeacherRemark.value, PrincipalRemark: form.elements.PrincipalRemark.value,
        UseScoreRanges: useScoreRanges, ...(useScoreRanges ? { ScoreRanges: ranges } : {})
      });
      version = saved.version;
      savedDefaults = true;
      if (apply.checked) {
        for (const Kind of ['term', 'cumulative']) {
          let cursor = '';
          do {
            const page = await branchRequest('applyResultCommentDefaults', { Version: version, Kind, Cursor: cursor });
            if (page.nextCursor && page.nextCursor === cursor) throw new Error('The draft list could not advance.');
            cursor = page.nextCursor;
            checked += page.checked;
            updated += page.updated;
            changedDrafts ||= page.updated > 0;
            status.textContent = `Checked ${checked} drafts. Updated ${updated}.`;
          } while (cursor);
        }
      }
      status.textContent = apply.checked ? `Defaults saved for ${branchLabel.textContent}. Updated ${updated} of ${checked} drafts. Personalised comments were kept.` : `Defaults saved for new results in ${branchLabel.textContent}.`;
    } catch (error) {
      status.textContent = (savedDefaults ? `Defaults saved. ${updated} draft updates confirmed. You can run the update again. ` : '') + error.message;
    } finally {
      busy = false;
      fields.disabled = close.disabled = false;
    }
  };
}
