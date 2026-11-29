export function openBranchManager(staffFetch, signal, branches, onSave) {
  if (signal.aborted || document.querySelector('[data-organisation-branches]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'workflow-dialog';
  dialog.dataset.organisationBranches = '';
  dialog.setAttribute('aria-labelledby', 'organisationBranchesTitle');
  dialog.innerHTML = `<header class="workflow-dialog-header"><h2 id="organisationBranchesTitle">Manage branches</h2>
    <button type="button" data-close aria-label="Close branch settings">×</button></header>
    <form class="workflow-form"><fieldset><legend>Existing branches</legend><ul></ul></fieldset>
    <label>New branch name<input name="name" required maxlength="160" autocomplete="off"></label>
    <button type="submit">Create branch</button><p role="status" aria-live="polite"></p></form>`;
  const form = dialog.querySelector('form');
  const list = dialog.querySelector('ul');
  const status = dialog.querySelector('[role=status]');
  const submit = dialog.querySelector('[type=submit]');
  const render = rows => list.replaceChildren(...rows.map(row => {
    const entry = document.createElement('li');
    entry.textContent = row.name;
    return entry;
  }));
  render(branches);
  const close = () => dialog.close();
  dialog.querySelector('[data-close]').onclick = close;
  dialog.addEventListener('close', () => { signal.removeEventListener('abort', close); dialog.remove(); }, { once: true });
  signal.addEventListener('abort', close, { once: true });
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const input = form.elements.namedItem('name');
    submit.disabled = true;
    input.readOnly = true;
    status.textContent = 'Saving branch…';
    try {
      const response = await staffFetch('/api/organisation-branches', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: input.value })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || 'Could not save the branch.');
      if (signal.aborted) return;
      onSave(result.branches);
      render(result.branches);
      input.value = '';
      status.textContent = result.branch.name + (result.created ? ' created.' : ' already exists.');
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message || 'Could not confirm the save. Retry with the same branch name.';
    } finally {
      submit.disabled = false;
      input.readOnly = false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}
