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

export function openBranchManager(staffFetch, signal, branches, onSave, onSwitch, edition, canRetire = true) {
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
        <button type="button" data-manage aria-pressed="false">Archive, restore or delete</button>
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
      <div data-lifecycle hidden>
        <div data-picker>
          <div class="branch-actions">
            <button type="button" data-active aria-pressed="true">Active</button>
            <button type="button" data-archived aria-pressed="false">Archived</button>
          </div>
          <p data-hint></p>
          <input type="search" data-filter aria-label="Find branch by name or code" placeholder="Search by branch name or code">
          <div class="branch-actions">
            <button type="button" data-select-page>Select this page</button>
            <button type="button" data-clear>Clear selection</button>
            <strong data-selected></strong>
          </div>
          <ul data-list aria-label="Choose branches"></ul>
          <div class="branch-actions">
            <button type="button" data-back>Previous</button><span data-range></span>
            <button type="button" data-forward>Next</button>
          </div>
          <div class="branch-actions">
            <button type="button" data-action="archive">Archive selected</button>
            <button type="button" data-action="restore" hidden>Restore selected</button>
            <button type="button" data-action="delete" class="branch-danger">Delete selected</button>
          </div>
        </div>
        <div data-check hidden>
          <h3 data-title></h3>
          <p data-description></p>
          <ul data-summary-list></ul>
          <p data-effects></p>
          <label data-warning hidden>Type DELETE to confirm permanent removal
            <input data-phrase autocomplete="off" spellcheck="false">
          </label>
          <div class="branch-actions">
            <button type="button" data-cancel>Back to selection</button>
            <button type="button" data-confirm disabled>Confirm</button>
          </div>
        </div>
      </div>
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
  const panel = find('[data-lifecycle]');
  const picker = find('[data-picker]');
  const check = find('[data-check]');
  const filter = find('[data-filter]');
  const confirm = find('[data-confirm]');
  const phrase = find('[data-phrase]');
  const actions = panel.querySelectorAll('[data-action]');
  const selected = new Set();
  let directory, archived = false, offset = 0, reviewed = null;
  function clearReview() {
    reviewed = null;
    phrase.value = '';
    confirm.disabled = true;
    check.hidden = true;
    picker.hidden = false;
  }
  function selectionCount() {
    find('[data-selected]').textContent = selected.size + ' of 20 selected';
    find('[data-clear]').disabled = !selected.size;
    actions.forEach(button => {
      button.hidden = archived !== (button.dataset.action === 'restore');
      button.disabled = !selected.size;
    });
  }
  function showPage() {
    const query = filter.value.trim().toLowerCase();
    const rows = (archived ? directory.archived : directory.branches)
      .filter(b=>(b.name+' '+b.id).toLowerCase().includes(query));
    const visible = rows.slice(offset,offset+size);
    const protectedIds = new Set(['main',...(directory.protectedIds || [])]);
    find('[data-active]').textContent = 'Active ('+directory.branches.length+')';
    find('[data-archived]').textContent = 'Archived ('+directory.archived.length+')';
    find('[data-active]').setAttribute('aria-pressed',String(!archived));
    find('[data-archived]').setAttribute('aria-pressed',String(archived));
    find('[data-hint]').textContent = archived
      ? 'Restore a branch to make it available again with its original records and settings.'
      : 'Delete is permanent. Activity logs and automatic settings are kept and do not block deletion. Archive branches with records instead. Main, default and working branches are protected.';
    find('[data-list]').replaceChildren(...visible.map(row=>{
      const li = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.dataset.branchId = row.id;
      box.checked = selected.has(row.id);
      box.disabled = protectedIds.has(row.id);
      box.onchange = () => {
        if (box.checked && selected.size === size) {
          box.checked = false;
          status.textContent = 'Review up to 20 branches at a time.';
          return;
        }
        if (box.checked) selected.add(row.id);
        else selected.delete(row.id);
        selectionCount();
      };
      const detail = box.disabled ? ' · Protected' : archived && row.by ? ' · Archived by '+row.by+' on '+String(row.at).slice(0,10) : '';
      label.append(box,document.createTextNode(row.name+' ('+row.id+')'+detail));
      li.append(label);
      return li;
    }));
    find('[data-range]').textContent = rows.length ? (offset+1)+'–'+(offset+visible.length)+' of '+rows.length : 'No matching branches';
    find('[data-back]').disabled = offset===0;
    find('[data-forward]').disabled = offset+size>=rows.length;
    find('[data-select-page]').disabled = !visible.some(b=>!protectedIds.has(b.id));
    selectionCount();
  }
  function showDirectory(inactive) {
    archived = inactive;
    offset = 0;
    filter.value = '';
    selected.clear();
    clearReview();
    showPage();
  }
  function manage() {
    run('Loading branches…',async()=>{
      directory = await request({action:'directory'});
      resetPreview();
      form.hidden = find('[data-import]').hidden = find('fieldset').hidden = true;
      find('[data-single]').setAttribute('aria-pressed','false');
      find('[data-batch]').setAttribute('aria-pressed','false');
      find('[data-manage]').setAttribute('aria-pressed','true');
      panel.hidden = false;
      showDirectory(false);
    });
  }
  find('[data-manage]').hidden = !canRetire;
  find('[data-manage]').onclick = manage;
  find('[data-active]').onclick = () => showDirectory(false);
  find('[data-archived]').onclick = () => showDirectory(true);
  find('[data-clear]').onclick = () => {selected.clear();showPage();};
  find('[data-select-page]').onclick = () => {
    const boxes = Array.from(panel.querySelectorAll('[data-branch-id]:enabled'));
    const union = new Set([...selected,...boxes.map(box=>box.dataset.branchId)]);
    if (union.size>size) {status.textContent = 'Clear some selections first. The limit is 20 branches.';return;}
    for(const box of boxes) selected.add(box.dataset.branchId);
    showPage();
  };
  filter.oninput = () => {offset = 0;showPage();};
  find('[data-back]').onclick = () => {offset-=size;showPage();};
  find('[data-forward]').onclick = () => {offset+=size;showPage();};
  const descriptions = {
    archive:'These branches will leave active lists on the portal and on the next desktop profile load. Records and settings will be kept. Staff assigned only to these branches will lose access until restored or reassigned.',
    restore:'These branches will be available again with their original IDs. Previous staff assignments will apply again.',
    delete:'These branch entries cannot be restored. Audit history will be kept. Their codes and names will stay reserved to prevent an older desktop from adding them back.'
  };
  actions.forEach(button => button.onclick = () => {
    const action = button.dataset.action, ids = [...selected];
    run('Checking selected branches…',async()=>{
      const result = await request({action,ids,preview:true});
      const blocked = result.items.some(b=>b.issue);
      const title = action[0].toUpperCase()+action.slice(1)+' '+ids.length+(ids.length===1?' branch':' branches');
      find('[data-title]').textContent = title+'?';
      find('[data-description]').textContent = blocked ? 'Nothing will change. Remove the blocked branches from your selection and review again.' : descriptions[action];
      find('[data-summary-list]').replaceChildren(...result.items.map(b=>{
        const li=document.createElement('li');
        li.textContent = b.name+' ('+b.id+')'+(b.issue?' — '+b.issue:'');
        if(b.issue) li.dataset.issue = '';
        return li;
      }));
      find('[data-effects]').textContent = (result.effects || []).map(e=>e.name+' · '+e.before+' → '+e.after+' managed branches').join(' · ');
      find('[data-warning]').hidden = blocked || action!=='delete';
      phrase.value = '';
      reviewed = blocked ? null : {action,ids,version:result.version};
      confirm.hidden = blocked;
      confirm.disabled = blocked || action==='delete';
      confirm.textContent = title;
      confirm.classList.toggle('branch-danger',action==='delete');
      picker.hidden = true;
      check.hidden = false;
      status.textContent = '';
    });
  });
  phrase.oninput = () => {confirm.disabled = reviewed?.action!=='delete' || phrase.value!=='DELETE';};
  find('[data-cancel]').onclick = () => {clearReview();status.textContent='';};
  confirm.onclick = () => {
    if (!reviewed || confirm.disabled) return;
    const {action,ids,version} = reviewed;
    run('Saving branch changes…',async()=>{
      directory = await request({action,ids,version,preview:false,confirmation:action==='delete'?phrase.value:action.toUpperCase()});
      update(directory.branches);
      showDirectory(archived);
      status.textContent = ids.length+(ids.length===1?' branch ':' branches ')+({archive:'archived',restore:'restored',delete:'deleted'})[action]+'. Reload the profile on connected desktops.';
    });
  };
  function mode(batch) {
    panel.hidden = true;
    find('fieldset').hidden = false;
    find('[data-manage]').setAttribute('aria-pressed','false');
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
    panel.inert = true;
    const controls = dialog.querySelectorAll('form input, form button, section input, textarea, select, [data-preview], [data-batch], [data-single], [data-manage], [data-close]');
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
      panel.inert = false;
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
  if (edition==='school' && canRetire) {
    find('[data-single]').hidden = find('[data-batch]').hidden = form.hidden = true;
    manage();
  }
}
