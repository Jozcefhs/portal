const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
const monthLabel = new Intl.DateTimeFormat('en-GB', { month:'long', year:'numeric', timeZone:'UTC' });

function renderTermCalendar(panel, data, selectDate, hasDraft) {
  if (!data.termStart || !data.termEnd) return;
  const first = data.termStart.slice(0, 7), last = data.termEnd.slice(0, 7);
  const current = data.asOf.slice(0, 7);
  let month = current < first ? first : current > last ? last : current;
  const marks = new Map(data.days.map(day => [day.date, day]));
  const upcoming = new Set(data.upcoming);
  panel.innerHTML = '<h3>Term calendar</h3><div class="attendance-month-nav"><button type="button" aria-label="Previous month">‹</button><strong aria-live="polite"></strong><button type="button" aria-label="Next month">›</button></div><div class="attendance-month-grid"></div><p class="attendance-calendar-key"><span data-kind="synced">✓ Synced</span><span data-kind="needed">○ Needs marking</span><span data-kind="partial">◐ Partly marked</span><span data-kind="upcoming">· Upcoming</span></p>';
  const [previous, next] = panel.querySelectorAll('button');
  const grid = panel.querySelector('.attendance-month-grid');
  function draw() {
    const start = new Date(month + '-01T00:00:00Z');
    panel.querySelector('strong').textContent = monthLabel.format(start);
    previous.disabled = month === first;
    next.disabled = month === last;
    grid.replaceChildren();
    for (const name of ['Mo','Tu','We','Th','Fr','Sa','Su']) {
      const heading = document.createElement('span'); heading.textContent = name; grid.append(heading);
    }
    for (let date = new Date(start); date.getUTCMonth() === start.getUTCMonth(); date.setUTCDate(date.getUTCDate() + 1)) {
      const key = date.toISOString().slice(0, 10);
      const day = marks.get(key);
      const kind = day && data.pupilCount ? (day.marked >= data.pupilCount ? 'synced' : day.marked ? 'partial' : 'needed')
        : upcoming.has(key) ? 'upcoming' : 'closed';
      const interactive = Boolean(day && data.pupilCount);
      const cell = document.createElement(interactive ? 'button' : 'span');
      if (interactive) {
        cell.type = 'button';
        cell.onclick = () => selectDate(day, cell);
      }
      const info = interactive ? day.marked + ' of ' + data.pupilCount + ' marked online'
        : kind === 'upcoming' ? 'Upcoming school day' : day ? 'No pupils on roster' : 'Outside school days';
      cell.title = dateLabel.format(date) + ' · ' + info + (interactive && hasDraft(key) ? ' · Draft on this device' : '');
      cell.setAttribute('aria-label', cell.title);
      cell.dataset.kind = kind;
      cell.textContent = String(date.getUTCDate());
      if (date.getUTCDate() === 1) cell.style.gridColumnStart = String((date.getUTCDay() + 6) % 7 + 1);
      if (key === data.asOf) cell.setAttribute('aria-current', 'date');
      grid.append(cell);
    }
  }
  function changeMonth(delta) {
    const date = new Date(month + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + delta);
    month = date.toISOString().slice(0, 7); draw();
  }
  previous.onclick = () => changeMonth(-1);
  next.onclick = () => changeMonth(1);
  draw();
}

const sidebarSummaries = new WeakMap();

export function bindAttendanceSidebar(menu, options, workspace, scope, showRegister) {
  const details = document.createElement('details');
  details.className = 'attendance-sidebar-calendar';
  details.innerHTML = '<summary>Term calendar</summary><div data-calendar></div><small role="status"></small>';
  menu.append(details);
  const panel = details.querySelector('[data-calendar]');
  const status = details.querySelector('[role=status]');
  const read = options.load;
  let pending;
  async function choose(day) {
    if (!options.isCurrent() || panel.inert) return;
    panel.inert = true;
    status.textContent = 'Opening register…';
    try {
      showRegister();
      await options.openDate(day.date, new AbortController().signal);
      status.textContent = '';
    } catch (error) { status.textContent = error.message || 'Could not open this day.'; }
    finally { panel.inert = false; }
  }
  function draw(data) {
    if (!options.isCurrent()) return;
    status.textContent = '';
    renderTermCalendar(panel, data, choose, options.hasDraft);
  }
  function refresh() {
    if (!pending) pending = read(new AbortController().signal).then(data => {
      if (options.isCurrent()) {
        sidebarSummaries.set(workspace, {scope, data, time:Date.now()});
        draw(data);
      }
      return data;
    }).finally(() => { pending = null; });
    return pending;
  }
  options.load = refresh;
  details.ontoggle = async () => {
    if (!details.open || !options.isCurrent()) return;
    const saved = sidebarSummaries.get(workspace);
    if (saved?.scope === scope && Date.now() - saved.time < 60000) { draw(saved.data); return; }
    status.textContent = 'Checking attendance…';
    try { await refresh(); }
    catch (error) { status.textContent = error.message || 'Could not check attendance. Reopen the calendar to retry.'; }
  };
  details.open = window.matchMedia('(min-width: 701px)').matches;
}

export function openAttendanceDays({ classroom, load, hasDraft, openDate, isCurrent }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'academic-test-review-dialog academic-attendance-days';
  dialog.setAttribute('aria-labelledby', 'attendance-days-title');
  dialog.innerHTML = '<header><div><h2 id="attendance-days-title">Attendance days</h2><p data-room></p></div><button type="button" data-close>Close</button></header><p role="status"></p><div class="attendance-days-body"><aside aria-label="Term attendance calendar"></aside><div><div data-filters></div><ul data-days></ul></div></div>';
  dialog.querySelector('[data-room]').textContent = classroom;
  const message = dialog.querySelector('[role=status]');
  const filters = dialog.querySelector('[data-filters]');
  const list = dialog.querySelector('[data-days]');
  const body = dialog.querySelector('.attendance-days-body');
  const controller = new AbortController();
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { controller.abort(); dialog.remove(); }, { once:true });
  document.body.append(dialog);
  dialog.showModal();

  function button(parent, label, action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.onclick = action;
    parent.append(control);
    return control;
  }
  let data;
  let pending = true;
  function current() {
    if (!dialog.open) return false;
    if (isCurrent()) return true;
    dialog.close();
    return false;
  }
  async function selectDate(day, select) {
    if (!current() || body.inert) return;
    body.inert = true;
    message.textContent = 'Opening the register for ' + dateLabel.format(new Date(day.date + 'T00:00:00Z')) + '…';
    try {
      await openDate(day.date, controller.signal);
      if (dialog.open) dialog.close();
    } catch (error) {
      if (current()) { body.inert = false; message.textContent = error.message || 'Could not open this day. Try again.'; select.focus(); }
    } finally { body.inert = false; }
  }
  function show() {
    filters.replaceChildren();
    list.replaceChildren();
    if (!data.pupilCount || !data.days.length) {
      message.textContent = data.pupilCount ? 'No school days are due in this term yet.' : 'No pupils are on this classroom roster.';
      return;
    }
    const needs = data.days.filter(day => day.marked < data.pupilCount);
    const synced = data.days.filter(day => day.marked >= data.pupilCount);
    message.textContent = 'Daily marks are checked online against the current classroom roster.' +
      (data.calendarConfigured ? '' : ' This term uses the default Monday to Friday calendar.');
    for (const [label, group, showPending] of [['Needs marking', needs, true], ['Synced online', synced, false]]) {
      const control = button(filters, label + ' (' + group.length + ')', () => { pending = showPending; show(); filters.children[showPending ? 0 : 1].focus(); });
      control.setAttribute('aria-pressed', String(pending === showPending));
    }
    for (const day of pending ? needs : synced) {
      const row = document.createElement('li');
      const caption = document.createElement('span');
      const label = dateLabel.format(new Date(day.date + 'T00:00:00Z'));
      caption.textContent = label;
      const detail = document.createElement('small');
      detail.textContent = day.marked + ' of ' + data.pupilCount + ' marked online' + (hasDraft(day.date) ? ' · Draft on this device' : '');
      caption.append(detail);
      row.append(caption);
      const action = pending ? (day.marked ? 'Continue marking' : 'Mark day') : 'View register';
      const select = button(row, action, () => selectDate(day, select));
      select.setAttribute('aria-label', action + ' for ' + label);
      list.append(row);
    }
    if (!list.childElementCount) message.textContent += pending ? ' All school days to date are synced.' : 'No days have a complete online register yet.';
  }
  async function refresh() {
    filters.replaceChildren();
    message.textContent = 'Checking the online register…';
    try {
      data = await load(controller.signal);
      if (current()) { renderTermCalendar(dialog.querySelector('aside'), data, selectDate, hasDraft); show(); }
    } catch (error) {
      if (!current()) return;
      message.textContent = error.message || 'Could not check the online register.';
      button(filters, 'Retry', refresh);
    }
  }
  refresh();
}
