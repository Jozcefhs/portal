(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const logo = document.querySelector('.exam-logo');
  logo.onerror = () => { logo.hidden = true; };
  if (logo.complete && !logo.naturalWidth) logo.hidden = true;
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, '0')).join('');
  let client, candidateId = '', attempt = null, answers = {}, version = 0, acknowledged = 0, offset = 0, busy = false, submissionPending = false, timer, lastContact = 0;
  let flags = new Set(), current = '', questionViews = new Map();
  let checkingDeadline = false;
  const status = text => { $('examStatus').textContent = text; };
  const testId = new URLSearchParams(location.search).get('test') || '';
  $('testId').value = testId;
  if (/^[a-f0-9]{64}$/.test(testId)) $('testId').closest('label').hidden = true;
  let storageReady = true;
  try {
    client = sessionStorage.getItem('exam-client') || random(); sessionStorage.setItem('exam-client', client);
    candidateId = sessionStorage.getItem(`exam-candidate:${testId}`) || '';
  } catch (_) { storageReady = false; status('Enable site storage so this browser can safely save and resume your answers.'); }
  const pendingKey = () => `exam-answers:${attempt.TestId}:${attempt.CandidateId}:${attempt.AttemptId}`;
  const recoveryKey = () => `${pendingKey()}:recovery`;
  $('closeRecovery').onclick = () => { $('examRecovery').hidden = true; };
  let restoreFocus, dialogResolve;
  function closeDialog(value = false) {
    $('examDialog').hidden = true; restoreFocus?.focus();
    if (dialogResolve) { const resolve = dialogResolve; dialogResolve = null; resolve(value); }
  }
  function notice(message, confirm = false) {
    closeDialog(false); restoreFocus = document.activeElement;
    $('dialogText').textContent = message; $('dialogConfirm').hidden = !confirm;
    $('dialogClose').textContent = confirm ? 'Cancel' : 'Close'; $('examDialog').hidden = false; $('dialogClose').focus();
    return new Promise(resolve => { dialogResolve = resolve; });
  }
  $('dialogClose').onclick = () => closeDialog(false);
  $('dialogConfirm').onclick = () => closeDialog(true);
  $('examDialog').addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeDialog(false); }
    if (event.key === 'Tab') { const controls = [$('dialogConfirm'), $('dialogClose')].filter(el => !el.hidden); const i = controls.indexOf(document.activeElement); event.preventDefault(); controls[(i + (event.shiftKey ? controls.length - 1 : 1)) % controls.length].focus(); }
  });
  async function request(action, extra = {}) {
    const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch('/api/portal-cbt', { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, CandidateId: candidateId, ClientId: client, ...extra }) });
      const data = await response.json(); if (!response.ok || data.ok === false) throw Object.assign(new Error(data.message || 'The server did not confirm this request.'), { status: response.status });
      if (action !== 'paperPage') lastContact = Date.now(); // Paper reads do not renew the active-browser lease.
      return data;
    } finally { clearTimeout(timeout); }
  }
  function persist() {
    try { sessionStorage.setItem(pendingKey(), JSON.stringify({ Answers: answers, SaveVersion: version, BaseVersion: acknowledged, submissionPending, ExpiresAt: attempt.ExpiresAt, flags: [...flags], current })); }
    catch (_) { status('This browser could not keep a recovery copy. Keep this page open while answers save to the server.'); }
  }
  function updateTimer() {
    if (!attempt || attempt.Status !== 'In progress') return;
    const seconds = Math.max(0, Math.ceil((Date.parse(attempt.ExpiresAt) - (Date.now() + offset)) / 1000));
    $('examTimer').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    if (!seconds && !checkingDeadline) {
      checkingDeadline = true; setAnswersDisabled(true); persist(); flush();
    }
  }
  function setAnswersDisabled(disabled) {
    $('questions').querySelectorAll('fieldset').forEach(field => { field.disabled = disabled; });
    $('answerPad').querySelectorAll('button').forEach(button => { button.disabled = disabled; });
    $('submitExam').disabled = disabled;
  }
  function done(next) {
    attempt = next; clearInterval(timer); submissionPending = checkingDeadline = false;
    document.body.classList.remove('active-sitting');
    $('examLogin').hidden = $('examLobby').hidden = $('examWork').hidden = true; $('examDone').hidden = false;
    $('examReceipt').textContent = `Reference: ${next.Reference} · Submitted: ${new Date(next.SubmittedAt).toLocaleString()} · Receipt: ${next.AttemptId}`;
    $('saveState').textContent = ''; status(next.TimedOut ? 'Time expired. Your saved answers were submitted. Keep this page open if you are waiting for extra time.' : 'Submission confirmed by the school server.');
    try { sessionStorage.removeItem(pendingKey()); sessionStorage.removeItem(recoveryKey()); } catch (_) {}
  }
  function displayQuestion(id, focus = false) {
    const view = questionViews.get(id);
    if (!view) return;
    questionViews.get(current)?.jump.removeAttribute('aria-current');
    current = id; view.jump.setAttribute('aria-current', 'true');
    if (focus) {
      view.field.scrollIntoView({ block: 'nearest' });
      view.field.focus({ preventScroll: true });
    }
  }
  function updateQuestion(q) {
    const view = questionViews.get(q.QuestionId), answer = answers[q.QuestionId];
    const answered = Boolean(answer?.trim()), flagged = flags.has(q.QuestionId);
    view.jump.classList.toggle('answered', answered);
    view.jump.classList.toggle('flagged', flagged);
    view.jump.setAttribute('aria-label', `Question ${q.Ordinal}, ${answered ? 'answered' : 'unanswered'}${flagged ? ', flagged' : ''}`);
    view.flag.setAttribute('aria-pressed', String(flagged));
    view.flag.textContent = flagged ? 'Flagged' : 'Flag';
    for (const [value, button] of view.choices) button.setAttribute('aria-pressed', String(answer === value));
    view.field.querySelectorAll('input[type=radio]').forEach(radio => { radio.checked = radio.value === answer; });
  }
  function updateProgress() {
    const count = attempt.Questions.filter(q => answers[q.QuestionId]?.trim()).length;
    $('examProgress').textContent = `${count} of ${attempt.Questions.length} answered`;
    $('reviewCount').textContent = `${attempt.Questions.length - count} unanswered · ${flags.size} flagged`;
  }
  function control(label, action, accessibleName) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = label; button.onclick = action;
    if (accessibleName) button.setAttribute('aria-label', accessibleName);
    return button;
  }
  $('togglePad').onclick = () => {
    const collapse = !$('answerPad').hidden;
    $('answerPad').hidden = collapse; $('togglePad').textContent = collapse ? 'Show' : 'Hide';
    $('togglePad').setAttribute('aria-expanded', String(!collapse));
    $('sittingLayout').classList.toggle('pad-collapsed', collapse);
  };
  $('examFullscreen').hidden = !document.fullscreenEnabled;
  $('examFullscreen').onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { status('Fullscreen is unavailable in this browser. You can continue your test.'); }
  };
  document.addEventListener('fullscreenchange', () => { $('examFullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'; });
  function render(next) {
    attempt = next; offset = Date.parse(next.ServerTime) - Date.now();
    $('examTitle').textContent = next.Title; $('examSchool').textContent = next.SchoolName;
    $('candidateName').textContent = next.DisplayName; $('examLogin').hidden = true;
    $('examSchedule').textContent = `${next.SubjectName} · ${next.DurationMinutes} minutes · Opens ${new Date(next.StartsAt).toLocaleString()} · Closes ${new Date(next.EndsAt).toLocaleString()}`;
    $('examInstructions').textContent = next.Instructions || 'Read each question carefully. Answers save automatically while connected. The timer continues if you disconnect.';
    for (const link of [$('nextPaper'), $('lobbyOtherPaper')]) {
      link.hidden = !next.CompanionTestId;
      if (next.CompanionTestId) {
        link.href = '/exam.html?test=' + encodeURIComponent(next.CompanionTestId);
        link.textContent = next.PaperPart === 'objective' ? 'Go to Paper 2 · Theory' : 'Go to Paper 1 · Objective';
      }
    }
    if (['Submitted', 'Approved'].includes(next.Status)) return done(next);
    if (next.Status !== 'In progress') { $('examLobby').hidden = false; return; }
    $('examDone').hidden = $('examLobby').hidden = true; $('examWork').hidden = false;
    submissionPending = checkingDeadline = false;
    document.body.classList.add('active-sitting');
    $('sittingTitle').textContent = next.Title; $('sittingSubject').textContent = next.SubjectName;
    $('sittingCandidate').textContent = next.DisplayName + ' · ' + next.Reference;
    $('saveState').textContent = 'All answers saved online';
    const paperHolder = $('candidatePaper'); paperHolder.hidden = !next.HasPaper;
    if (next.HasPaper) loadPaper(next.PaperPageCount);
    answers = { ...next.Answers }; version = acknowledged = next.SaveVersion || 0;
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingKey()) || 'null');
      flags = new Set(next.Questions.filter(q => saved?.flags?.includes(q.QuestionId)).map(q => q.QuestionId));
      current = saved?.current || '';
      const sameAnswers = saved && JSON.stringify(saved.Answers) === JSON.stringify(answers);
      if (saved && saved.SaveVersion > saved.BaseVersion && (saved.submissionPending || !sameAnswers)) {
        if (saved.BaseVersion === acknowledged || (saved.submissionPending && sameAnswers)) { answers = saved.Answers; version = Math.max(saved.SaveVersion, acknowledged + 1); submissionPending = saved.submissionPending === true && (!next.TimeExtended || saved.ExpiresAt === next.ExpiresAt); }
        else {
          sessionStorage.setItem(recoveryKey(), JSON.stringify(saved.Answers));
          notice('Saved answers changed. Your unconfirmed answers are kept in the recovery copy on this page. Close duplicate tabs and compare the answers before continuing.');
        }
      }
      const recovery = JSON.parse(sessionStorage.getItem(recoveryKey()) || 'null');
      if (recovery) {
        $('examRecovery').hidden = false;
        $('recoveryAnswers').value = next.Questions.map(q => `${q.Ordinal}. ${q.Prompt.Text}\n${q.QuestionType === 'single' ? (q.Options.find(option => option.Id === recovery[q.QuestionId])?.Text || 'No answer') : (recovery[q.QuestionId] || 'No answer')}`).join('\n\n');
      }
    } catch (_) {}
    $('questions').replaceChildren(); $('questionMap').replaceChildren(); $('answerPad').replaceChildren(); questionViews = new Map();
    next.Questions.forEach(q => {
      const field = document.createElement('fieldset'); field.className = 'exam-question'; field.tabIndex = -1;
      const title = document.createElement('legend'); title.textContent = `Question ${q.Ordinal} · ${Number(q.MaximumScore.toFixed(2))} marks`; field.append(title);
      const prompt = document.createElement('p'); prompt.textContent = q.Prompt.Text; field.append(prompt);
      const id = q.QuestionId, jump = control(String(q.Ordinal), () => { displayQuestion(id, true); persist(); });
      $('questionMap').append(jump);
      const row = document.createElement('div'); row.className = 'pad-row'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Question ' + q.Ordinal);
      const number = control(String(q.Ordinal), () => displayQuestion(id, true), 'Go to question ' + q.Ordinal);
      row.append(number);
      const flag = control('Flag', () => {
        if (flags.has(id)) flags.delete(id); else flags.add(id);
        updateQuestion(q); updateProgress(); persist();
      }, 'Flag question ' + q.Ordinal);
      const view = { field, jump, flag, choices: new Map() }; questionViews.set(id, view);
      const changed = value => {
        if (submissionPending) return;
        displayQuestion(id); answers[id] = value; version++; updateQuestion(q); updateProgress();
        persist(); $('saveState').textContent = 'Saving answers…'; flush();
      };
      if (q.QuestionType === 'single') q.Options.forEach(option => {
        const label = document.createElement('label'), radio = document.createElement('input'), text = document.createElement('span');
        radio.type = 'radio'; radio.name = q.QuestionId; radio.value = option.Id; radio.checked = answers[q.QuestionId] === option.Id;
        radio.onchange = () => changed(radio.value); text.textContent = option.Id === option.Text ? option.Id : `${option.Id}. ${option.Text}`; label.append(radio, text); field.append(label);
        const pick = control(option.Id, () => changed(option.Id), `Question ${q.Ordinal}, answer ${option.Id}`);
        view.choices.set(option.Id, pick); row.append(pick);
      });
      else { const area = document.createElement('textarea'); area.maxLength = 12000; area.value = answers[q.QuestionId] || ''; area.setAttribute('aria-label', `Answer question ${q.Ordinal}`); area.oninput = () => changed(area.value); field.append(area);
        row.append(control('Write', () => { displayQuestion(id, true); area.focus(); }, 'Write answer ' + q.Ordinal));
      }
      field.onfocusin = () => displayQuestion(id);
      row.append(flag); $('answerPad').append(row); updateQuestion(q);
      $('questions').append(field);
    });
    displayQuestion(questionViews.has(current) ? current : next.Questions[0]?.QuestionId); updateProgress();
    setAnswersDisabled(submissionPending);
    clearInterval(timer); timer = setInterval(updateTimer, 1000); updateTimer(); flush();
  }
  async function loadPaper(count) {
    const holder = $('candidatePaper'); holder.replaceChildren();
    const message = document.createElement('p'); message.textContent = 'Loading question paper…'; holder.append(message);
    const controls = document.createElement('div'), viewport = document.createElement('div'), pages = document.createElement('div');
    controls.className = 'exam-actions'; viewport.className = 'exam-paper-viewport'; pages.className = 'exam-paper-pages';
    viewport.tabIndex = 0; viewport.setAttribute('aria-label', 'Question paper — scroll to read each page');
    viewport.append(pages); holder.append(controls, viewport);
    let zoom = 100;
    const zoomLabel = document.createElement('span'); zoomLabel.setAttribute('aria-live', 'polite');
    let page = 0;
    const pageLabel = document.createElement('span'); pageLabel.setAttribute('aria-live', 'polite');
    const prev = control('Previous', () => showPage(page - 1), 'Previous paper page');
    const next = control('Next', () => showPage(page + 1), 'Next paper page');
    function showPage(index) {
      const images = pages.children;
      page = Math.max(0, Math.min(index, images.length - 1));
      for (let i = 0; i < images.length; i++) images[i].hidden = i !== page;
      prev.disabled = page === 0; next.disabled = page + 1 >= images.length;
      pageLabel.textContent = images.length ? `Page ${page + 1} of ${images.length}` : '';
    }
    controls.append(prev, pageLabel, next); showPage(0);
    const resize = value => { zoom = Math.max(100, Math.min(300, value)); pages.style.width = `${zoom}%`; zoomLabel.textContent = `${zoom}%`; };
    for (const [label, change] of [['Zoom out', () => resize(zoom - 50)], ['Zoom in', () => resize(zoom + 50)], ['Fit width', () => resize(100)]]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = label; button.onclick = change; controls.append(button);
    }
    controls.append(zoomLabel); resize(100);
    try {
      for (let index = 0; index < count; index++) {
        const data = await request('paperPage', { PageIndex: index });
        if (attempt.Status !== 'In progress') return;
        await window.DynamaxExamPaperViewer.append(pages, data.page, `Question paper ${index + 1}`);
        showPage(page);
      }
      message.remove();
    } catch (error) {
      message.textContent = `The complete paper has not loaded: ${error.message}`;
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Retry loading paper'; retry.onclick = () => loadPaper(count); message.append(retry);
    }
  }
  async function flush() {
    if (!busy && attempt?.Status === 'Submitted' && attempt.TimedOut) {
      busy = true;
      try {
        const { attempt: latest } = await request('session');
        if (latest.Status !== 'Submitted') {
          render(latest);
          if (latest.Status === 'In progress') status('Your time has been extended. Continue from your saved answers.');
        }
      } catch (error) {
        if (error.status === 401) { attempt = null; status('Sign in again to check for extra time.'); $('examLogin').hidden = false; }
      } finally { busy = false; }
      return;
    }
    if (busy || !attempt || attempt.Status !== 'In progress') return;
    if (!checkingDeadline && !submissionPending && version <= acknowledged && Date.now() - lastContact < 10000) return;
    busy = true;
    const sendingVersion = Math.max(version, submissionPending ? acknowledged + 1 : 0);
    const sending = submissionPending ? 'submit' : sendingVersion > acknowledged ? 'save' : 'session';
    let confirmed = false;
    try {
      const data = await request(sending, sending === 'session' ? {} : { Answers: { ...answers }, SaveVersion: sendingVersion, BaseVersion: acknowledged, ExpectedExpiresAt: attempt.ExpiresAt });
      offset = Date.parse(data.attempt.ServerTime) - Date.now();
      acknowledged = Math.max(acknowledged, data.attempt.SaveVersion || 0);
      if (data.attempt.Status !== 'In progress') { done(data.attempt); return; }
      const extended = attempt.ExpiresAt !== data.attempt.ExpiresAt;
      if (extended || checkingDeadline) {
        if (extended) submissionPending = false;
        attempt.ExpiresAt = data.attempt.ExpiresAt;
        checkingDeadline = false;
        setAnswersDisabled(submissionPending);
        updateTimer();
      }
      persist();
      $('saveState').textContent = version > acknowledged ? 'Saving answers…' : 'All answers saved online';
      status(extended ? 'Your time has been extended.' : ''); confirmed = true;
    } catch (error) {
      $('saveState').textContent = 'Not yet saved online — retrying';
      status(`${error.message} Keep this page open. The timer continues; reconnect as soon as possible.`);
    } finally { busy = false; }
    if (confirmed && (version > acknowledged || submissionPending)) setTimeout(flush, 0);
  }
  $('showPassword').onclick = () => {
    const show = $('examPassword').type === 'password'; $('examPassword').type = show ? 'text' : 'password';
    $('showPassword').setAttribute('aria-pressed', String(show)); $('showPassword').setAttribute('aria-label', show ? 'Hide password' : 'Show password'); $('eyeSlash').hidden = !show;
  };
  $('examLogin').onsubmit = async event => {
    event.preventDefault(); if (!storageReady) return notice('Enable site storage and reload this page before starting.');
    const button = event.submitter || $('examLogin').querySelector('button[type=submit]'); button.disabled = true;
    try { const data = await request('login', { TestId: $('testId').value.trim(), Reference: $('examReference').value.trim(), Password: $('examPassword').value });
      candidateId = data.CandidateId; sessionStorage.setItem(`exam-candidate:${$('testId').value.trim()}`, candidateId); $('examPassword').value = '';
      const current = await request('session'); render(current.attempt);
    } catch (error) { notice(error.message); } finally { button.disabled = false; }
  };
  $('startExam').onclick = async () => {
    if (!await notice('Start this test now? The timer will keep counting even if this page closes or the internet disconnects.', true)) return;
    $('startExam').disabled = true;
    try { render((await request('start')).attempt); } catch (error) { notice(error.message); } finally { $('startExam').disabled = false; }
  };
  $('submitExam').onclick = async () => {
    if (!await notice(`${$('examProgress').textContent}. ${$('reviewCount').textContent}. Submit this paper now?`, true)) return;
    submissionPending = true; version = Math.max(version, acknowledged + 1); setAnswersDisabled(true); persist(); flush();
  };
  window.addEventListener('online', flush);
  window.addEventListener('beforeunload', event => { if (attempt?.Status === 'In progress') { persist(); event.preventDefault(); event.returnValue = ''; } });
  setInterval(flush, 15000);
  if (candidateId && storageReady) request('session').then(data => render(data.attempt)).catch(() => { candidateId = ''; status('Sign in with your examination card to resume.'); });
})();
