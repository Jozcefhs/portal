export function readBranchCsv(text) {
  const names = [];
  for (const line of text.split(/\r\n?|\n/)) {
    const field = line.trim();
    if (!field) continue;
    if (!/^(?:"(?:[^"]|"")*"|[^",\t;]+)$/.test(field)) {
      throw new Error('Use a single CSV column. Enclose a name containing commas in double quotes.');
    }
    const name = field.startsWith('"') ? field.slice(1,-1).replaceAll('""','"').trim() : field;
    if (name) names.push(name);
  }
  if (/^branch[ _-]?name$/i.test(names[0])) names.shift();
  if (!names.length || names.length > 2000) throw new Error('Choose a CSV with 1 to 2,000 branch names.');
  return names;
}

export function openBranchManager(staffFetch, signal, branches, onSave, onSwitch) {
  if (signal.aborted || document.querySelector('[data-organisation-branches]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'workflow-dialog';
  dialog.dataset.organisationBranches = '';
  dialog.setAttribute('aria-labelledby', 'organisationBranchesTitle');
  dialog.innerHTML = `<header class="workflow-dialog-header"><h2 id="organisationBranchesTitle">Manage branches</h2>
    <button type="button" data-close aria-label="Close branch settings">×</button></header>
    <div class="workflow-form">
      <div class="branch-actions">
        <button type="button" data-single aria-pressed="true">One branch</button>
        <button type="button" data-batch aria-pressed="false">Batch create branches</button>
      </div>
      <form>
        <label>New branch name<input name="name" required maxlength="160" autocomplete="off"></label>
        <small>Commas stay in this name. Use Batch create branches to add several at once.</small>
        <button type="submit">Create branch</button>
      </form>
      <section data-import hidden>
        <p>Add up to 2,000 names at once. Existing branches and repeated names will be skipped.</p>
        <div class="branch-actions">
          <label>One-column CSV<input type="file" accept=".csv,text/csv"></label>
          <a download="branches.csv" href="data:text/csv;charset=utf-8,%EF%BB%BFBranch%20name%0D%0A">Download template</a>
        </div>
        <label>Branch names<textarea rows="4" placeholder="Dutse, Mbararaba, Kaduna"></textarea></label>
        <label>Separate names by<select>
          <option value="comma">Commas or new lines</option>
          <option value="lines">New lines only (keep commas in names)</option>
        </select></label>
        <button type="button" data-preview>Preview branches</button>
        <div data-review hidden>
          <strong data-summary></strong>
          <ol aria-label="Branch preview"></ol>
          <button type="button" data-save disabled>Create branches</button>
        </div>
      </section>
      <p role="status" aria-live="polite"></p>
      <fieldset>
        <legend>Existing branches</legend>
        <input type="search" aria-label="Search existing branches" placeholder="Search existing branches">
        <small>Choose a name to switch your working branch.</small>
        <ul></ul>
        <div class="branch-actions">
          <button type="button" data-prev>Previous</button>
          <span data-count></span>
          <button type="button" data-next>Next</button>
        </div>
      </fieldset>
    </div>`;
  const find = selector => dialog.querySelector(selector);
  const form = find('form');
  const input = form.elements.namedItem('name');
  const status = find('[role=status]');
  const search = find('[type=search]');
  const area = find('textarea');
  const file = find('[type=file]');
  const separator = find('select');
  const save = find('[data-save]');
  const review = find('[data-review]');
  const close = () => dialog.close();
  let pending = [];
  let busy = false;
  let page = 0;
  const size = 20;

  function render() {
    const query = search.value.trim().toLowerCase();
    const rows = branches.filter(row => row.name.toLowerCase().includes(query));
    const start = page * size;
    find('ul').replaceChildren(...rows.slice(start,start + size).map(row => {
      const entry = document.createElement('li');
      if (onSwitch) {
        const link = document.createElement('button');
        link.type = 'button';
        link.textContent = row.name;
        link.title = 'Switch to ' + row.name;
        link.setAttribute('aria-label',link.title);
        link.onclick = () => { if (!busy) { close(); onSwitch(row.id); } };
        entry.append(link);
      } else entry.textContent = row.name;
      return entry;
    }));
    find('[data-count]').textContent = rows.length
      ? (start + 1) + '–' + Math.min(rows.length,start+size) + ' of ' + rows.length
      : 'No matching branches';
    find('[data-prev]').disabled = !page;
    find('[data-next]').disabled = start + size >= rows.length;
    find('legend').textContent = 'Existing branches (' + branches.length + ')';
  }
  search.oninput = () => { page = 0; render(); };
  find('[data-prev]').onclick = () => { page--; render(); };
  find('[data-next]').onclick = () => { page++; render(); };
  function update(rows) {
    branches = rows;
    search.value = '';
    page = 0;
    render();
    onSave(rows);
  }
  function resetPreview() {
    pending = [];
    review.hidden = true;
    save.disabled = true;
    status.textContent = '';
  }
  function mode(batch) {
    form.hidden = batch;
    find('[data-import]').hidden = !batch;
    find('[data-single]').setAttribute('aria-pressed',String(!batch));
    find('[data-batch]').setAttribute('aria-pressed',String(batch));
    resetPreview();
    (batch ? area : input).focus();
  }
  find('[data-single]').onclick = () => mode(false);
  find('[data-batch]').onclick = () => mode(true);
  area.oninput = () => { file.value = ''; resetPreview(); };
  separator.onchange = resetPreview;
  async function run(message, action) {
    if (busy) return;
    busy = true;
    const controls = dialog.querySelectorAll('form input, form button, section input, textarea, select, [data-preview], [data-batch], [data-single], [data-close]');
    controls.forEach(el => { el.disabled = true; });
    save.disabled = true;
    status.textContent = message;
    try {
      await action();
    } catch (error) {
      if (!signal.aborted) status.textContent = (error.message || 'Could not complete the request.') +
        (pending.length ? ' Retry the same batch safely. Existing branches will be skipped.' : '');
    } finally {
      busy = false;
      controls.forEach(el => { el.disabled = false; });
      save.disabled = !pending.length;
    }
  }
  async function request(body) {
    const response = await staffFetch('/api/organisation-branches', {
      method:'POST', signal, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.message || 'Could not confirm the branch list.');
    signal.throwIfAborted();
    return result;
  }
  form.onsubmit = event => {
    event.preventDefault();
    run('Saving branch…', async () => {
      const result = await request({name:input.value});
      update(result.branches);
      input.value = '';
      status.textContent = result.branch.name + (result.created ? ' created.' : ' already exists.');
    });
  };
  file.onchange = () => {
    const selected = file.files[0];
    if (!selected) return;
    resetPreview();
    area.value = '';
    run('Reading names…', async () => {
      if (selected.size > 1024*1024) throw new Error('Select a CSV up to 1 MB.');
      area.value = readBranchCsv(new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer())).join('\n');
      separator.value = 'lines';
      status.textContent = 'File loaded. Preview the names before saving.';
    });
  };
  find('[data-preview]').onclick = () => {
    resetPreview();
    run('Checking names…', async () => {
      const names = area.value.split(separator.value === 'comma' ? /[,\n]/ : /\n/).map(name=>name.trim()).filter(Boolean);
      if (!names.length || names.length > 2000) throw new Error('Enter 1 to 2,000 branch names.');
      const { items } = await request({names,preview:true});
      const additions = items.filter(row=>row.state === 'new');
      const errors = items.filter(row=>row.issue);
      const skipped = items.length - additions.length - errors.length;
      const labels = {new:'New',existing:'Already exists',duplicate:'Repeated'};
      const list = find('ol');
      list.replaceChildren(...items.map(row => {
        const li = document.createElement('li');
        li.textContent = row.name + ' — ' + (row.issue || labels[row.state]);
        if (row.issue) li.dataset.issue = '';
        return li;
      }));
      find('[data-summary]').textContent = additions.length + ' new · ' + skipped + ' skipped · ' + errors.length + ' to fix';
      review.hidden = false;
      list.scrollTop = 0;
      if (errors.length) list.querySelector('[data-issue]').scrollIntoView({block:'nearest'});
      else pending = additions.map(row=>row.name);
      save.textContent = 'Create ' + additions.length + (additions.length === 1 ? ' branch' : ' branches');
      status.textContent = errors.length ? 'Correct the flagged names and preview again.' : pending.length ? '' : 'No new branches to create.';
    });
  };
  save.onclick = () => {
    if (!pending.length) return;
    run('Saving branches…', async () => {
      const result = await request({names:pending,preview:false});
      update(result.branches);
      resetPreview();
      area.value = file.value = '';
      status.textContent = result.createdCount + (result.createdCount === 1 ? ' branch created. ' : ' branches created. ') +
        branches.length + ' branches in total.';
    });
  };
  render();
  find('[data-close]').onclick = close;
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.addEventListener('close', () => { signal.removeEventListener('abort', close); dialog.remove(); }, { once:true });
  signal.addEventListener('abort', close, { once:true });
  document.body.append(dialog);
  dialog.showModal();
}
