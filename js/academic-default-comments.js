export async function openDefaultResultComments({ branchId, branchName, isCurrent, request, refresh }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'workflow-dialog';
  dialog.setAttribute('aria-labelledby', 'defaultResultCommentTitle');
  dialog.innerHTML = `<div class="workflow-dialog-header"><h2 id="defaultResultCommentTitle">Default result comments</h2>
    <button type="button" data-close aria-label="Close">&times;</button></div>
    <form class="workflow-form config-dialog-form"><fieldset disabled>
      <p>These defaults apply to new results in all classes and sections of <strong data-branch></strong>.</p>
      <div class="config-grid"><label>Form Teacher comment<textarea name="TeacherRemark" rows="4" maxlength="1000"></textarea></label>
      <label>Head Teacher / Principal comment<textarea name="PrincipalRemark" rows="4" maxlength="1000"></textarea></label></div>
      <p>Write your own wording. Use {average} for the pupil’s average or {standardComment} for the system’s performance-based comment. A blank uses the system wording.</p>
      <label><input type="checkbox" name="ApplyDrafts"> Also apply to existing calculated drafts in this branch, across all classes and terms. Keep personalised comments.</label>
      <div class="config-dialog-actions"><button type="submit">Save defaults</button></div>
    </fieldset><p role="status" aria-live="polite"></p></form>`;
  const form = dialog.querySelector('form'), fields = form.querySelector('fieldset'), status = form.querySelector('[role=status]');
  const button = form.querySelector('button'), close = dialog.querySelector('[data-close]');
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
  let version, busy = false, changedDrafts = false;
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
    status.textContent = '';
    fields.disabled = false;
  } catch (error) { status.textContent = error.message; return; }
  const apply = form.elements.ApplyDrafts;
  apply.onchange = () => { button.textContent = apply.checked ? 'Save and apply to drafts' : 'Save defaults'; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    fields.disabled = close.disabled = true;
    let checked = 0, updated = 0, savedDefaults = false;
    status.textContent = 'Saving default comments…';
    try {
      const saved = await branchRequest('saveResultCommentDefaults', {
        Version: version, TeacherRemark: form.elements.TeacherRemark.value, PrincipalRemark: form.elements.PrincipalRemark.value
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
