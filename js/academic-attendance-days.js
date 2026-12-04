const dateLabel = new Intl.DateTimeFormat('en-GB', { weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });

export function openAttendanceDays({ classroom, load, hasDraft, openDate, isCurrent }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'academic-test-review-dialog academic-attendance-days';
  dialog.setAttribute('aria-labelledby', 'attendance-days-title');
  dialog.innerHTML = '<header><div><h2 id="attendance-days-title">Attendance days</h2><p data-room></p></div><button type="button" data-close>Close</button></header><p role="status"></p><div data-filters></div><ul data-days></ul>';
  dialog.querySelector('[data-room]').textContent = classroom;
  const message = dialog.querySelector('[role=status]');
  const filters = dialog.querySelector('[data-filters]');
  const list = dialog.querySelector('[data-days]');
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
      const select = button(row, action, async () => {
        if (!current()) return;
        filters.inert = true;
        list.inert = true;
        message.textContent = 'Opening the register for ' + label + '…';
        try {
          await openDate(day.date, controller.signal);
          if (dialog.open) dialog.close();
        } catch (error) {
          if (current()) { message.textContent = error.message || 'Could not open this day. Try again.'; select.focus(); }
        } finally { filters.inert = false; list.inert = false; }
      });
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
      if (current()) show();
    } catch (error) {
      if (!current()) return;
      message.textContent = error.message || 'Could not check the online register.';
      button(filters, 'Retry', refresh);
    }
  }
  refresh();
}
