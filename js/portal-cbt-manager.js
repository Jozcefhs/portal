(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const params = new URLSearchParams(location.search);
  let branch = params.get('branch') || 'main', locations;
  $('section').value = params.get('section') === 'primary' ? 'primary' : 'secondary';
  $('audience').value = params.get('audience') === 'student' ? 'student' : 'applicant';
  let sourceTest = params.get('source') || '';
  // Older Online CBT buttons and bookmarks must reach the new local-answer
  // page too. Remote review remains an explicit, separate destination.
  if (sourceTest && params.get('remote') !== '1') {
    location.replace(`/cbt-answers.html?${new URLSearchParams({ branch, section: $('section').value, source: sourceTest })}`);
    return;
  }

  let state = {}, options = {}, selected = null, editing = '', revision = '', busy = false;
  let postingFilter = 'all';
  let uploadedPaper = null, savedPaper = null;
  let theoryPaper = null, splitRequestId = '';
  let uploadedOptions = null, remoteSource = null, remoteExisting = null;
  let previewVersion = 0, preparedPart = null;
  const uploadedCache = new Map();
  const status = (message, bad = false) => { $('managerStatus').textContent = message; $('managerStatus').className = bad ? 'bad' : 'good'; };
  let sessionActive = false;
  async function request(url, body, headers = {}) {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), body?.Paper || body?.TheoryWindow ? 120000 : 30000);
    try {
      const response = await fetch(url, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        ...(body ? { headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) } : {}) });
      return { response, data: await response.json() };
    } finally { clearTimeout(timeout); }
  }
  const idle = window.DynamaxStaffIdleSession.create({
    renew: async activityAgeMs => {
      const { response, data } = await request('/api/staff-session', { action: 'activity', activityAgeMs });
      return { ...data, ok: response.ok && data.ok, status: response.status };
    }, onToken: () => {}, onExpire: message => { sessionActive = false; status(`${message} Sign in through the staff workspace, then retry here. Your open draft has been kept on this page.`, true); }
  });
  ['pointerdown', 'keydown', 'input', 'change', 'wheel', 'touchstart'].forEach(name => document.addEventListener(name, event => idle.activity(event), { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => idle.check()); window.addEventListener('online', () => idle.check());
  async function staffSession() {
    const { response, data } = await request('/api/staff-session');
    if (!response.ok || !data.authenticated) throw new Error('Sign in through the staff workspace, then retry here.');
    idle.start({ username: data.user.username, session: data.session }); sessionActive = true;
  }
  const scope = () => ({ BranchId: branch, SchoolSection: $('section').value, Audience: $('audience').value });
  async function api(action, extra = {}) {
    const { response, data } = await request('/api/portal-cbt-manage', { ...scope(), action, ...extra },
      action === 'examLocations' ? {} : { 'X-Dynamax-Branch': branch });
    if (response.status === 401) { sessionActive = false; idle.stop(); }
    if (!response.ok || data.ok === false) throw new Error(data.message || 'The server did not confirm this operation.'); return data;
  }
  async function run(task) {
    if (busy) return; busy = true;
    const enabled = [...document.querySelectorAll('button,input,select,textarea')].filter(el => !el.disabled && !el.closest('dialog')); enabled.forEach(el => { el.disabled = true; });
    try { if (!sessionActive) await staffSession(); await task(); } catch (error) { status(error.message, true); }
    finally { busy = false; enabled.filter(el => el.isConnected).forEach(el => { el.disabled = false; }); }
  }
  const time = value => value ? new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' }) + ' WAT' : '—';
  const examUrl = id => new URL('/exam.html?test=' + encodeURIComponent(id), location.origin).href;
  function wireCopyLinks(container) {
    for (const button of container.querySelectorAll('[data-copy-test]')) button.onclick = async () => {
      const url = examUrl(button.dataset.copyTest);
      try {
        await navigator.clipboard.writeText(url);
        status('Test link copied.'); button.textContent = 'Copied';
      } catch {
        let link = button.nextElementSibling;
        if (!link?.matches('input[data-copy-fallback]')) {
          link = document.createElement('input'); link.dataset.copyFallback = ''; link.readOnly = true; link.value = url;
          link.setAttribute('aria-label', 'Test link to copy'); button.after(link);
        }
        link.focus(); link.select();
        try {
          if (document.execCommand('copy')) { link.remove(); status('Test link copied.'); button.textContent = 'Copied'; return; }
        } catch { /* The selected link remains available for manual copying. */ }
        status('The test link is selected. Copy it to share.');
      }
    };
  }
  const selectOptions = (id, rows, key, label, chosen = '') => { $(id).innerHTML = rows.map(row => `<option value="${escape(row[key])}"${row[key] === chosen ? ' selected' : ''}>${escape(label(row))}</option>`).join(''); };
  const sectionLabel = value => value === 'primary' ? 'Primary' : 'Secondary';
  function setSection(preferred) {
    const available = locations.sections;
    const mode = locations.branches.find(row => row.Id === branch)?.SchoolSectionMode;
    const value = [preferred, mode, 'secondary', ...available].find(section => available.includes(section));
    selectOptions('section', available.map(Id => ({ Id })), 'Id', row => sectionLabel(row.Id), value);
  }
  function rememberLocation() {
    const url = new URL(location.href);
    url.searchParams.set('branch', branch);
    url.searchParams.set('section', $('section').value);
    url.searchParams.set('audience', $('audience').value);
    if (!sourceTest) { url.searchParams.delete('source'); url.searchParams.delete('remote'); }
    history.replaceState(null, '', url);
  }
  async function load() {
    $('postingReport').hidden = true;
    selected = null; $('testDetails').hidden = $('resultReview').hidden = $('accessCards').hidden = true;
    const sourceState = sourceTest ? await api('uploadedResults', { CbtTestId: sourceTest }) : null;
    if (!locations) {
      const data = sourceState?.locations || await api('examLocations');
      if (!data.branches.length || !data.sections.length) throw new Error('Your staff account has no available examination branch or section. Contact your school administrator.');
      locations = data;
      branch = [params.get('branch'), data.defaultBranchId, data.branches[0].Id].find(id => data.branches.some(row => row.Id === id));
      selectOptions('examBranch', data.branches, 'Id', row => row.Name, branch);
      setSection(params.get('section'));
      rememberLocation();
    }
    $('useUploaded').hidden = $('audience').value !== 'student';
    state = sourceState || await api('state'); renderTestList();
    const unavailable = !sourceTest && $('audience').value === 'student' && state.tests.some(t => !t.ScorePosting);
    status(unavailable ? 'Some score counts are unavailable. Reload examinations or open a register to check.' : 'Examinations loaded.', unavailable);
  }
  function scoreStatus(test) {
    const p = test.ScorePosting;
    if (test.Status === 'Draft') return { label:'Draft', kind:'idle', counts:[] };
    if (!p) return { label:'Status unavailable', kind:'idle', counts:[] };
    const ready = p.manual ? 0 : p.ready.length;
    const review = p.marking + p.approval;
    const complete = p.posted && !ready && !review && !p.active;
    const counts = [[p.posted,'posted'], [ready,'ready'], [p.manualApproved,'approved'],
      [p.marking,'to mark'], [p.approval,'to approve'], [p.active,'in progress']]
      .filter(([n]) => n).map(([n, text]) => n + ' ' + text);
    if (p.manual) return { label:'Manual entry', kind:'manual', counts, review };
    if (complete) return { label:'Posted', kind:'posted', counts };
    const label = p.posted ? 'Partly posted' : ready ? 'Ready to post' : p.marking ? 'Needs marking'
      : p.approval ? 'Needs approval' : p.active ? 'In progress' : 'No submissions';
    return { label, kind:ready ? 'ready' : review ? 'review' : 'idle', counts, ready, review };
  }
  function postingCell(test, info) {
    const checkbox = info.ready ? `<input type="checkbox" data-post-paper="${escape(test.TestId)}" aria-label="Select ${escape(test.Title)} for posting">` : '';
    return `<td class="posting-cell"><div>${checkbox}<span class="posting-badge posting-${info.kind}">${info.label}</span></div>
      <small>${info.counts.join(' · ')}</small></td>`;
  }
  function bindScoreTools(matches, summaries) {
    const tools = $('scoreTools');
    const filters = [
      ['all', 'All papers', () => true], ['ready', 'Ready to post', s => s.ready],
      ['posted', 'Posted', s => s.kind === 'posted'], ['review', 'Needs review', s => s.review],
      ['manual', 'Manual entry', s => s.kind === 'manual']
    ];
    const within = (test, filter) => filter[2](summaries.get(test));
    const current = filters.find(f => f[0] === postingFilter);
    tools.hidden = false;
    tools.innerHTML = `<div class="posting-filters" role="group" aria-label="Filter papers by score posting">
      ${filters.map(f => `<button type="button" data-post-filter="${f[0]}" aria-pressed="${f === current}">${f[1]} · ${matches.filter(t => within(t,f)).length}</button>`).join('')}
      </div><div class="posting-actions">
        <label><input type="checkbox" id="selectReady"> Select all ready papers shown</label>
        <button id="batchPost" type="button" disabled>Post selected scores</button>
        <span id="postingCount" aria-live="polite"></span>
      </div>`;
    for (const button of tools.querySelectorAll('[data-post-filter]')) {
      button.onclick = () => { postingFilter = button.dataset.postFilter; renderTestList(); };
    }
    return matches.filter(test => within(test, current));
  }
  function bindScoreSelection(visible) {
    const checks = [...$('testList').querySelectorAll('[data-post-paper]')];
    const all = $('selectReady'), post = $('batchPost');
    const papers = () => {
      const ids = new Set(checks.filter(box => box.checked).map(box => box.dataset.postPaper));
      return visible.filter(t => ids.has(t.TestId));
    };
    function update() {
      const list = papers();
      all.disabled = !checks.length;
      all.checked = list.length > 0 && list.length === checks.length;
      all.indeterminate = list.length > 0 && list.length < checks.length;
      post.disabled = !list.length;
      $('postingCount').textContent = list.length ? selectionText(list) : 'Only approved, unposted scores can be selected.';
    }
    all.onchange = () => { for (const box of checks) box.checked = all.checked; update(); };
    for (const box of checks) box.onchange = update;
    post.onclick = () => run(() => postPapers(papers()));
    update();
  }
  function selectionText(papers) {
    const count = papers.reduce((n,t) => n + t.ScorePosting.ready.length, 0);
    return count + ' score' + (count === 1 ? '' : 's') + ' across ' + papers.length + ' paper' + (papers.length === 1 ? '' : 's');
  }
  async function postPapers(papers) {
    if (!papers.length) return;
    const confirmed = await window.DynamaxDialogs.confirm({
      title:'Post selected scores?', confirmText:'Post scores',
      message:`${selectionText(papers)} will be checked against the scorebook. Existing scores will be preserved. Unapproved and manual marks will be skipped.`,
      items:papers.map(t => `${t.Title} · ${t.AcademicSession} · ${t.Term} · ${t.ScorePosting.ready.length} ready`)
    });
    if (!confirmed) return;
    const report = $('postingReport');
    report.hidden = false;
    const queue = papers.flatMap(t => t.ScorePosting.ready.map(id => ({test:t, id})));
    const problems = new Map();
    let posted = 0, skipped = 0, attempted = 0;
    for (const {test, id} of queue) {
      report.textContent = `Posting ${++attempted} of ${queue.length} · ${test.Title}`;
      try {
        const result = await api('post', { TestId:test.TestId, CandidateId:id, OnlyUnposted:true });
        if (result.skipped) skipped++; else posted++;
      } catch (error) {
        const reason = `${test.Title} — ${error.message}`;
        problems.set(reason, (problems.get(reason) || 0) + 1);
        if (!sessionActive || error.name === 'AbortError' || error instanceof TypeError) break;
      }
    }
    const message = [`${posted} confirmed`, `${skipped} already posted`,
      `${attempted - posted - skipped} unconfirmed`, `${queue.length - attempted} unattempted`].join(' · ');
    report.textContent = 'Last batch · ' + message;
    for (const [reason, count] of problems) {
      const line = document.createElement('div');
      line.className = 'bad'; line.textContent = count + ' × ' + reason; report.appendChild(line);
    }
    // Read back the actual receipts, including a possible success after a lost response.
    try {
      state = await api('state');
      renderTestList();
      if (selected && papers.some(t => t.TestId === selected.test.TestId)) await details(selected.test.TestId);
      status(message, problems.size > 0);
    } catch (error) {
      $('scoreTools').hidden = true;
      $('testList').replaceChildren();
      state = {};
      $('testDetails').hidden = true;
      status('Load examinations to verify the latest scores before retrying. ' + error.message, true);
    }
  }
  function renderTestList() {
    const posting = $('audience').value === 'student' && !sourceTest;
    const summaries = new Map();
    const words = $('examSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = state.tests.filter(test => {
      if (posting) summaries.set(test, scoreStatus(test));
      const text = [test.Title, test.Academic?.SubjectName, test.Academic?.ClassName, test.AcademicSession, test.Term, test.Status, summaries.get(test)?.label]
        .filter(Boolean).join(' ').toLowerCase();
      // A grade number must not match the last digit of a session or Grade 17.
      return words.every(word => /^\d+$/.test(word) ? text.split(/\D+/).includes(word) : text.includes(word));
    });
    const visible = posting ? bindScoreTools(matches, summaries) : matches;
    $('testList').innerHTML = `${state.source ? `<h2>Answers / print: ${escape(state.source.Title)}</h2><p>Open a remote test below, choose a submitted student’s Answers / print, then Preview / print answers.</p><p>Tests taken on a local CBT server keep their detailed answers there. Uploaded score totals do not include those answers. On that server, use Local CBT Server → Mark / Review. The Preview / print answers button requires an updated desktop installer.</p>` : ''}
      <table><thead><tr><th>Examination</th>${posting ? '<th>Score posting</th>' : ''}<th>Period</th><th>Window (WAT)</th><th>Status</th><th>Access</th><th></th></tr></thead><tbody>
        ${visible.map(test => `<tr><td>${escape(test.Title)}</td>${posting ? postingCell(test, summaries.get(test)) : ''}
        <td>${escape(test.AcademicSession)} · ${escape(test.Term)}</td><td>${escape(time(test.StartsAt))}<br>${escape(time(test.EndsAt))}</td><td>${escape(test.Status)}</td><td>${test.AccessMode === 'eligible-students' ? 'All eligible students' : test.CandidateCount}</td><td><button data-open="${test.TestId}" type="button">Open register</button></td></tr>`).join('') || `<tr><td colspan="${posting ? 7 : 6}">${posting && state.tests.length && postingFilter !== 'all' ? 'No examinations match this filter.' : words.length && state.tests.length ? 'No examinations match your search.' : state.source ? 'No remote attempts are available for this uploaded test. For a test taken on the school network, review it on the original local CBT server.' : 'No examinations in this branch and section. Use an uploaded CBT test or create an examination.'}</td></tr>`}</tbody></table>`;
    $('testList').querySelectorAll('[data-open]').forEach(button => { button.onclick = () => run(() => openRegister(button.dataset.open)); });
    for (const [index, button] of $('testList').querySelectorAll('[data-open]').entries()) {
      const copy = document.createElement('button'); copy.type = 'button'; copy.dataset.copyTest = button.dataset.open;
      copy.textContent = 'Copy test link'; button.after(copy);
      const test = visible[index];
      if (['Draft', 'Scheduled'].includes(test.Status) && !sourceTest) addTestActions(button.parentElement, test, false);
    }
    wireCopyLinks($('testList'));
    if (posting) bindScoreSelection(visible);
  }
  function catalogueSelect(id, records, key, chosen, empty) {
    const preferred = records.some(row => row[key] === chosen) ? chosen : records.find(row => row.Status === 'Active')?.[key];
    selectOptions(id, records.length ? records : [{ [key]: '', Name: empty }], key, row => row.Name, preferred);
  }
  function uploadedTerms(chosen = '') {
    const terms = (uploadedOptions?.terms || []).filter(row => row.SessionId === $('uploadedSession').value);
    catalogueSelect('uploadedTerm', terms, 'TermId', chosen, 'No terms for this session');
  }
  function pickerStatus() {
    const ready = ['uploadedSession','uploadedTerm','uploadedClass'].every(id => $(id).value);
    $('loadUploaded').hidden = !ready;
    $('uploadedStatus').textContent = ready ? 'Choose a session, term and class, then load tests.'
      : 'No complete academic session, term and class selection is available here. Check the branch and school section above, or refresh after updating Academic Management.';
    return ready;
  }
  async function uploadedPicker(refresh = false) {
    const session = $('uploadedSession').value, term = $('uploadedTerm').value, schoolClass = $('uploadedClass').value;
    const showLocation = () => { $('uploadedLocation').textContent = $('examBranch').selectedOptions[0].textContent + ' · ' + sectionLabel($('section').value); };
    showLocation();
    $('testEditor').hidden = $('remoteSchedule').hidden = true; $('uploadedPicker').hidden = false;
    $('uploadedList').replaceChildren();
    $('uploadedStatus').textContent = 'Loading academic sessions, terms and classes…';
    try {
      if (refresh || !uploadedOptions) uploadedOptions = await api('uploadOptions');
      const alternate = uploadedOptions.availableSections?.find(section => locations.sections.includes(section));
      if (alternate && !uploadedOptions.sessions.length && !uploadedOptions.terms.length && !uploadedOptions.classes.length && alternate !== $('section').value) {
        sourceTest = ''; $('section').value = alternate; rememberLocation(); showLocation();
        uploadedOptions = null; state = {}; postingFilter = 'all'; $('scoreTools').hidden = true; $('testList').replaceChildren();
        await load();
        uploadedOptions = await api('uploadOptions');
      }
      catalogueSelect('uploadedSession', uploadedOptions.sessions, 'SessionId', session, 'No academic sessions in this section');
      catalogueSelect('uploadedClass', uploadedOptions.classes, 'ClassId', schoolClass, 'No classes in this section');
      uploadedTerms(term); pickerStatus();
    } catch (error) {
      uploadedOptions = null;
      for (const id of ['uploadedSession', 'uploadedTerm', 'uploadedClass']) $(id).replaceChildren();
      $('loadUploaded').hidden = true;
      $('uploadedStatus').textContent = error.message + ' Use Refresh uploaded tests to try again.';
      throw error;
    }
    $('uploadedPicker').scrollIntoView({ behavior: 'smooth' });
  }
  async function loadUploaded(refresh = false) {
    if (!pickerStatus()) return;
    const filter = { SessionId: $('uploadedSession').value, TermId: $('uploadedTerm').value, ClassId: $('uploadedClass').value };
    const key = JSON.stringify([scope(), filter]);
    if (refresh || !uploadedCache.has(key)) uploadedCache.set(key, await api('uploadedTests', filter));
    const rows = uploadedCache.get(key).tests;
    $('uploadedStatus').textContent = `${rows.length} uploaded tests. Loaded data is retained while you switch classes; use Refresh for newer uploads.`;
    $('uploadedList').innerHTML = `<table><thead><tr><th>Uploaded test</th><th>Subject</th><th>Local status</th><th></th></tr></thead><tbody>${rows.map((row, index) => `<tr><td>${escape(row.Title)}</td><td>${escape(row.SubjectName)}</td><td>${escape(row.Status)}</td><td><button type="button" data-use-upload="${index}">Use for remote test</button></td></tr>`).join('') || '<tr><td colspan="4">No uploaded papers are available for this class and period.</td></tr>'}</tbody></table>`;
    $('uploadedList').querySelectorAll('[data-use-upload]').forEach(button => {
      const test = rows[Number(button.dataset.useUpload)];
      button.onclick = () => remoteSchedule(test);
      const preview = document.createElement('button'); preview.type = 'button'; preview.textContent = 'Preview paper';
      preview.onclick = () => { remoteSchedule(test); previewRemote(); };
      button.after(' ', preview);
    });
  }
  function remoteSchedule(source, existing = null) {
    remoteSource = source; remoteExisting = existing; $('remoteTitle').textContent = existing?.Title || source.Title;
    $('remoteContext').textContent = existing ? [existing.ClassName, existing.SubjectName].filter(Boolean).join(' · ')
      : [$('uploadedClass').selectedOptions[0]?.textContent, source.SubjectName, source.AssessmentComponentName].filter(Boolean).join(' · ');
    const parts = source?.Parts || [];
    const hasBoth = ['objective', 'theory'].every(id => parts.some(part => part.Id === id));
    const savedPart = existing?.Academic?.AssessmentPartId || '';
    const choices = existing ? [{ Id: savedPart, Name: savedPart === 'theory' ? 'Theory' : savedPart === 'objective' ? 'Objective' : 'Complete paper' }] : parts;
    $('remotePartLabel').hidden = false;
    selectOptions('remotePart', hasBoth ? [{ Id: 'both', Name: 'Split · Objective and Theory' }, ...choices] : choices, 'Id', row => row.Name, existing ? savedPart : hasBoth ? 'both' : choices[0]?.Id);
    $('remoteStart').value = existing ? new Date(Date.parse(existing.StartsAt) + 3600000).toISOString().slice(0, 16) : '';
    $('remoteEnd').value = existing ? new Date(Date.parse(existing.EndsAt) + 3600000).toISOString().slice(0, 16) : '';
    $('remoteDuration').value = existing?.DurationMinutes || source.Parts[0].DurationMinutes;
    $('remoteInstructions').value = existing?.Instructions || ''; remotePartChanged();
    $('remoteSchedule').hidden = false; $('testEditor').hidden = true; $('remoteSchedule').scrollIntoView({ behavior: 'smooth' });
  }
  function remotePartChanged() {
    resetRemotePreview();
    const both = $('remotePart').value === 'both';
    showWindow('uploadedTheory', both);
    $('remoteDurationLabel').textContent = both ? 'Objective duration (minutes)' : 'Duration (minutes)';
    if (both) {
      const theory = remoteSource.Parts.find(row => row.Id === 'theory');
      $('uploadedTheoryDuration').value = theory.DurationMinutes;
      $('uploadedTheoryStart').value = theory.StartsAt ? watInput(Date.parse(theory.StartsAt)) : '';
      $('uploadedTheoryEnd').value = theory.StartsAt ? watInput(Date.parse(theory.StartsAt) + theory.DurationMinutes * 60000) : '';
    }
    if (!remoteExisting) {
      const part = remoteSource?.Parts.find(row => row.Id === (both ? 'objective' : $('remotePart').value));
      $('remoteDuration').value = part?.DurationMinutes || 30;
      if (part?.StartsAt) {
        const localStart = Date.parse(part.StartsAt) + 3600000; // The form displays WAT.
        $('remoteStart').value = new Date(localStart).toISOString().slice(0, 16);
        $('remoteEnd').value = new Date(localStart + part.DurationMinutes * 60000).toISOString().slice(0, 16);
      }
    }
    $('remotePartNote').textContent = both ? 'Set the Objective window above and the Theory window below it. Opening the examination opens both papers for their scheduled times.' : $('remotePart').value === 'theory' ? 'Students type their written answers, labelled by question number. Staff review and mark the theory paper.' : 'The saved paper and answer key are reused without another upload.';
  }
  const watInput = ms => new Date(ms + 3600000).toISOString().slice(0, 16);
  function resetRemotePreview() {
    previewVersion++; preparedPart = null;
    $('remoteSave').disabled = true; $('remoteRetry').hidden = true;
    $('remotePreviewGrid').replaceChildren(); $('remoteDetailsStep').hidden = false; $('remotePaperStep').hidden = true;
  }
  function sourceReference() {
    return { CbtTestId: remoteSource.CbtTestId, Revision: remoteSource.Revision, PackageDigest: remoteSource.PackageDigest };
  }
  async function previewRemote() {
    const part = $('remotePart').value;
    $('remoteDetailsStep').hidden = true; $('remotePaperStep').hidden = false;
    if (preparedPart === part) return;
    const version = ++previewVersion, grid = $('remotePreviewGrid');
    const current = () => version === previewVersion && !$('remoteSchedule').hidden;
    $('remotePreviewStatus').textContent = 'Loading saved papers…'; $('remoteRetry').hidden = true; $('remoteSave').disabled = true;
    grid.replaceChildren();
    try {
      const existing = remoteExisting;
      const ref = remoteSource ? sourceReference() : null;
      const info = existing ? { Parts: [{ Id: existing.Academic?.AssessmentPartId || '', Files: Array.from({ length: existing.Paper?.PageCount || 0 }, () => existing.Paper.FileName), MaximumScore: existing.MaximumScore }],
        AnswerKey: existing.Questions.map(q => q.Options?.find(o => o.Id === q.AnswerKey)?.Text), Options: existing.Questions[0]?.Options.map(o => o.Text) || [] }
        : await api('previewUploaded', ref);
      if (existing && part === 'both') info.Parts.push(remoteSource.Parts.find(p => p.Id === 'theory'));
      if (!current()) return;
      const parts = info.Parts.filter(p => !part || part === 'both' || p.Id === part);
      if (!parts.length) throw new Error('The selected paper is unavailable. Reload the uploaded test list.');
      const savedUploadKeys = info.AnswerKey || [];
      if (part !== 'theory' && info.Options.length) {
        const key = document.createElement('section'); key.className = 'remote-answer-key';
        key.innerHTML = '<h4>Correct answer key</h4><div>' + savedUploadKeys.map((answer, i) =>
          '<fieldset><legend>Question ' + (i + 1) + '</legend><b aria-hidden="true">' + (i + 1) + '</b>' + info.Options.map((opt,j) =>
            '<label><input type="radio" name="remoteKey' + i + '" value="' + j + '"' + (opt === answer ? ' checked' : '') + (existing ? ' disabled' : '') + '><span>' + escape(opt) + '</span></label>').join('') + '</fieldset>').join('') + '</div>';
        grid.append(key);
      }
      const papers = document.createElement('div'); papers.className = 'remote-paper-stack'; grid.append(papers);
      for (const p of parts) {
        const title = p.Id === 'theory' ? 'Paper 2 · Theory' : p.Id === 'objective' ? 'Paper 1 · Objective' : 'Question paper';
        const panel = document.createElement('section'); panel.className = 'remote-paper-well'; panel.dataset.part = p.Id;
        const summary = [existing?.SubjectName || remoteSource?.SubjectName, p.Id !== 'theory' && info.NumberOfQuestions ? info.NumberOfQuestions + ' questions' : '', p.MaximumScore + ' marks'].filter(Boolean);
        panel.innerHTML = '<h4>' + title + '</h4><p>' + escape(summary.join(' · ')) + '</p><div class="exam-paper-preview"></div>';
        papers.append(panel);
        for (const [i, name] of p.Files.entries()) {
          const result = existing && p.Id === (existing.Academic?.AssessmentPartId || '') ? await api('paperPage', { TestId: existing.TestId, PageIndex: i })
            : await api('previewUploaded', { ...ref, AssessmentPartId: p.Id, PageIndex: i });
          if (!current()) return;
          const figure = document.createElement('figure'), caption = document.createElement('figcaption');
          caption.textContent = result.page.FileName || name; figure.append(caption);
          panel.querySelector('.exam-paper-preview').append(figure);
          await window.DynamaxExamPaperViewer.append(figure, result.page, title);
          if (!current()) return;
        }
      }
      preparedPart = part; $('remoteSave').disabled = false; $('remotePreviewStatus').textContent = '';
    } catch (error) {
      if (current()) { $('remotePreviewStatus').textContent = error.message; $('remoteRetry').hidden = false; }
    }
  }
  function showWindow(prefix, visible) {
    $(prefix + 'Fields').hidden = !visible;
    for (const field of $(prefix + 'Fields').querySelectorAll('input')) field.required = visible;
  }
  function theoryWindow(prefix) {
    return { StartsAt: $(prefix + 'Start').value + ':00+01:00', EndsAt: $(prefix + 'End').value + ':00+01:00', DurationMinutes: Number($(prefix + 'Duration').value) };
  }
  async function saveRemoteSchedule() {
    if (preparedPart === null || $('remotePaperStep').hidden) return;
    const window = { StartsAt: `${$('remoteStart').value}:00+01:00`, EndsAt: `${$('remoteEnd').value}:00+01:00`, DurationMinutes: Number($('remoteDuration').value), Instructions: $('remoteInstructions').value };
    const choices = [...$('remotePreviewGrid').querySelectorAll('.remote-answer-key fieldset')];
    if (!remoteExisting && choices.some(row => row.querySelector(':checked')?.defaultChecked === false)) {
      window.AnswerKey = choices.map(row => {
        const answer = row.querySelector(':checked');
        if (!answer) throw new Error('Choose a correct answer for every Objective question.');
        return answer.nextElementSibling.textContent;
      });
    }
    const both = $('remotePart').value === 'both';
    if (both) window.TheoryWindow = theoryWindow('uploadedTheory');
    let saved;
    if (remoteExisting && !both) {
      saved = await api('updateSchedule', { ...window, TestId: remoteExisting.TestId, Revision: remoteExisting.Revision });
    } else {
      saved = await api('useUploadedTest', { ...window, ...sourceReference(), AssessmentPartId: $('remotePart').value,
        ...(remoteExisting ? { ExistingDraftId: remoteExisting.TestId, ExistingDraftRevision: remoteExisting.Revision } : {}) });
    }
    $('remoteSchedule').hidden = $('uploadedPicker').hidden = true; await load(); await details(saved.TestId); status(saved.message);
  }
  function academicChoices() {
    const session = $('academicSession').value, term = $('academicTerm').value, classId = $('academicClass').value;
    const allocations = (options.allocations || []).filter(row => row.SessionId === session && row.TermId === term && row.ClassId === classId && row.SubjectId && row.TeacherUsername && !['Archived', 'Inactive'].includes(row.Status));
    selectOptions('academicAllocation', allocations.map((row, i) => ({ ...row, key: String(i) })), 'key', row => `${(options.subjects || []).find(s => s.SubjectId === row.SubjectId)?.Name || row.SubjectId} · ${row.TeacherUsername}`);
    $('academicAllocation')._rows = allocations;
    total();
  }
  function componentChoices(rows) {
    options.componentChoices = rows.filter(row => ['any', 'built-in-cbt'].includes(row.SourceMode)).flatMap(row => row.ScoreEntryMode === 'objective-theory'
      ? ['objective', 'theory'].filter(part => {
        const source = (row.ScoreParts || []).find(value => value.Id === part)?.SourceMode || row.SourceMode;
        return ['any', 'built-in-cbt'].includes(source) || (part === 'theory' && source === 'manual');
      }).map(part => ({
        ...row, key: `${row.Id}:${part}`, part, maximum: part === 'theory' ? row.TheoryMaximumScore : row.ObjectiveMaximumScore,
        label: `${row.Name} — ${part === 'theory' ? 'Theory' : 'Objective'}` }))
      : [{ ...row, key: row.Id, part: '', maximum: row.MaximumScore, label: row.Name }]);
    selectOptions('academicComponent', options.componentChoices, 'key', row => `${row.label} (${row.maximum} marks)`); total();
  }
  async function refreshAssessment() {
    const allocation = $('academicAllocation')._rows?.[Number($('academicAllocation').value)];
    if (!allocation) { componentChoices([]); return; }
    const data = await api('assessment', { SessionId: $('academicSession').value, TermId: $('academicTerm').value,
      ClassId: $('academicClass').value, SubjectId: allocation.SubjectId, TeacherUsername: allocation.TeacherUsername });
    componentChoices(data.components || []);
  }
  function academicTerms() {
    selectOptions('academicTerm', (options.terms || []).filter(row => row.SessionId === $('academicSession').value), 'TermId', row => row.Name);
    academicChoices();
  }
  async function editor(existing = null) {
    options = await api('options', $('academicSession').value ? { SessionId: $('academicSession').value, TermId: $('academicTerm').value } : {});
    editing = existing?.TestId || ''; revision = existing?.Revision || '';
    splitRequestId = crypto.randomUUID(); theoryPaper = null;
    $('paperSetup').value = 'single'; $('newTheoryStart').value = $('newTheoryEnd').value = '';
    $('newTheoryDuration').value = 40; $('theoryFile').value = ''; $('theoryPrompt').value = '';
    $('theoryPreview').replaceChildren(); $('theoryFileStatus').textContent = ''; $('confirmTheoryLabel').hidden = true; $('confirmTheory').checked = false;
    const applicant = $('audience').value === 'applicant';
    $('entranceFields').hidden = !applicant; $('academicFields').hidden = applicant;
    selectOptions('entranceSubject', state.subjects || [], 'id', row => `${row.name} (${row.maxScore} marks)`);
    $('admissionSessions').innerHTML = [...new Set((options.periods || []).map(row => row.AcademicSession))].map(value => `<option value="${escape(value)}"></option>`).join('');
    $('applyingClasses').innerHTML = [...new Set((options.periods || []).map(row => row.ClassName))].map(value => `<option value="${escape(value)}"></option>`).join('');
    if (!applicant) {
      selectOptions('academicSession', options.sessions || [], 'SessionId', row => row.Name, options.selection?.SessionId);
      selectOptions('academicClass', (options.classes || []).filter(row => !['Archived', 'Inactive'].includes(row.Status)), 'ClassId', row => row.Name);
      academicTerms();
      await refreshAssessment();
    }
    $('questionEditors').replaceChildren();
    uploadedPaper = null; savedPaper = existing?.Paper || null;
    $('contentMode').value = existing?.ContentMode || 'native';
    $('paperFile').value = ''; $('paperConfirmed').checked = false; $('paperPreview').replaceChildren();
    $('paperStatus').textContent = savedPaper ? `Saved paper: ${savedPaper.FileName} · ${savedPaper.PageCount} pages` : '';
    $('documentCount').value = existing?.Questions?.length || 20;
    $('documentOptions').value = existing?.Questions?.[0]?.Options?.length || 4;
    $('documentKeys').value = savedPaper ? existing.Questions.map(q => q.AnswerKey).join(' ') : '';
    modeChanged();
    $('testTitle').value = existing?.Title || ''; $('duration').value = existing?.DurationMinutes || 30; $('testInstructions').value = existing?.Instructions || '';
    if (existing) {
      if (!applicant && existing.Academic) {
        $('academicSession').value = existing.Academic.SessionId; academicTerms();
        $('academicTerm').value = existing.Academic.TermId; $('academicClass').value = existing.Academic.ClassId; academicChoices();
        const index = $('academicAllocation')._rows.findIndex(row => row.SubjectId === existing.Academic.SubjectId && row.TeacherUsername === existing.Academic.TeacherUsername);
        $('academicAllocation').value = String(index); await refreshAssessment();
        $('academicComponent').value = `${existing.Academic.AssessmentComponentId}${existing.Academic.AssessmentPartId ? ':' + existing.Academic.AssessmentPartId : ''}`;
      }
      $('admissionSession').value = existing.AcademicSession; $('admissionTerm').value = existing.Term; $('applyingClass').value = existing.ClassName;
      $('entranceSubject').value = (state.subjects || []).find(row => row.name === existing.SubjectName)?.id || '';
      $('startsAt').value = new Date(Date.parse(existing.StartsAt) + 3600000).toISOString().slice(0, 16); $('endsAt').value = new Date(Date.parse(existing.EndsAt) + 3600000).toISOString().slice(0, 16);
      (existing.Questions || []).forEach(row => question(row));
    } else question();
    modeChanged();
    $('testEditor').hidden = false; $('testEditor').scrollIntoView({ behavior: 'smooth' }); total();
    if (savedPaper) await showSavedPaper(existing.TestId, savedPaper.PageCount, $('paperPreview'));
  }
  function modeChanged() {
    const documentMode = $('contentMode').value === 'document';
    $('documentEditor').hidden = !documentMode; $('questionEditors').hidden = documentMode; $('addQuestion').hidden = documentMode;
    $('questionEditors').querySelectorAll('[data-prompt], [data-marks]').forEach(el => { el.required = !documentMode; }); total();
  }
  async function showSavedPaper(id, count, holder) {
    holder.replaceChildren();
    for (let index = 0; index < count; index++) {
      const data = await api('paperPage', { TestId: id, PageIndex: index });
      await window.DynamaxExamPaperViewer.append(holder, data.page, `Question paper ${index + 1}`);
    }
  }
  function question(row = {}, holder = $('questionEditors')) {
    const card = document.createElement('div'); card.className = 'question-editor';
    card.innerHTML = `<div class="exam-grid"><label>Answer type<select data-type><option value="single">Multiple choice</option><option value="extended">Written answer</option></select></label><label>Marks<input data-marks type="number" min="0.01" max="100" step="0.01" value="${escape(row.MaximumScore || 1)}" required></label></div><label>Question<textarea data-prompt required maxlength="8000">${escape(row.Prompt?.Text || '')}</textarea></label><div data-choice-fields><label>Options — one per line (2–6)<textarea data-options>${escape(row.Options?.map(option => option.Text).join('\n') || '')}</textarea></label><label>Correct answer<select data-key>${['A', 'B', 'C', 'D', 'E', 'F'].map(value => `<option${value === row.AnswerKey ? ' selected' : ''}>${value}</option>`).join('')}</select></label></div><button type="button" data-remove>Remove question</button>`;
    card.querySelector('[data-type]').value = row.QuestionType || 'single';
    const toggle = () => { card.querySelector('[data-choice-fields]').hidden = card.querySelector('[data-type]').value !== 'single'; };
    card.querySelector('[data-type]').onchange = toggle; toggle();
    card.dataset.questionId = row.QuestionId || 'Q-' + crypto.randomUUID();
    if (holder === $('questionEditors')) card.querySelector('[data-marks]').oninput = total;
    else { card.querySelector('[data-marks]').step = 'any'; card.querySelector('[data-marks]').min = '0'; }
    card.querySelector('[data-remove]').onclick = () => { card.remove(); if (holder === $('questionEditors')) total(); };
    holder.append(card); if (holder === $('questionEditors')) total();
  }
  function readQuestion(row, questionId, original) {
    const options = row.querySelector('[data-options]').value;
    return { QuestionId: questionId, QuestionType: row.querySelector('[data-type]').value,
      Prompt: row.querySelector('[data-prompt]').value, MaximumScore: Number(row.querySelector('[data-marks]').value),
      Options: original?.Options?.map(o => o.Text).join('\n') === options ? original.Options : options.split('\n').map(value => value.trim()).filter(Boolean),
      AnswerKey: row.querySelector('[data-key]').value };
  }
  function total() {
    const cards = [...$('questionEditors').children], sum = cards.reduce((value, row) => value + Number(row.querySelector('[data-marks]').value || 0), 0);
    const subject = (state.subjects || []).find(row => row.id === $('entranceSubject').value), component = (options.componentChoices || []).find(row => row.key === $('academicComponent').value);
    const target = $('audience').value === 'applicant' ? subject?.maxScore : component?.maximum;
    const documentMode = $('contentMode').value === 'document';
    const hasBoth = $('audience').value === 'student' && !editing && component?.part && ['objective', 'theory'].every(part =>
      options.componentChoices.some(row => row.Id === component.Id && row.part === part));
    $('paperSetup').querySelector('[value="split"]').disabled = !hasBoth;
    if (!hasBoth) $('paperSetup').value = 'single';
    const split = $('paperSetup').value === 'split';
    $('splitAvailability').textContent = $('audience').value !== 'student' || hasBoth || editing ? '' : 'Split setup is available for assessments configured with both Objective and Theory CBT marks.';
    $('theoryEditor').hidden = !split; showWindow('newTheory', split); $('theoryPrompt').required = split;
    $('durationLabel').textContent = split ? 'Objective duration (minutes)' : 'Duration (minutes)';
    $('questionTotal').textContent = documentMode ? `${$('documentCount').value} questions · ${target ?? 'Choose subject'} marks, shared equally` : `${cards.length} questions · Total ${Number(sum.toFixed(4))} / ${target ?? 'choose subject'} marks`;
  }
  async function saveDraft() {
    const allocation = $('academicAllocation')._rows?.[Number($('academicAllocation').value)] || {};
    const component = (options.componentChoices || []).find(row => row.key === $('academicComponent').value);
    const body = { Title: $('testTitle').value, AcademicSession: $('admissionSession').value, Term: $('admissionTerm').value, ClassName: $('applyingClass').value,
      SubjectId: $('audience').value === 'applicant' ? $('entranceSubject').value : allocation.SubjectId,
      SessionId: $('academicSession').value, TermId: $('academicTerm').value, ClassId: $('academicClass').value, TeacherUsername: allocation.TeacherUsername,
      AssessmentComponentId: component?.Id || '', AssessmentPartId: component?.part || '', StartsAt: `${$('startsAt').value}:00+01:00`, EndsAt: `${$('endsAt').value}:00+01:00`,
      DurationMinutes: Number($('duration').value), Instructions: $('testInstructions').value, TestId: editing, Revision: revision,
      Questions: [...$('questionEditors').children].map((row, index) => readQuestion(row, `Q${index + 1}`)) };
    body.ContentMode = $('contentMode').value;
    if (body.ContentMode === 'document') {
      if (!uploadedPaper && !savedPaper) throw new Error('Upload the Word or PDF paper first.');
      if (!$('paperConfirmed').checked) throw new Error('Check every preview page and confirm the paper is readable.');
      body.MaximumScore = $('audience').value === 'applicant' ? state.subjects.find(row => row.id === body.SubjectId)?.maxScore : component?.maximum;
      body.NumberOfQuestions = Number($('documentCount').value); body.OptionCount = Number($('documentOptions').value); body.AnswerKey = $('documentKeys').value;
      delete body.Questions;
      if (uploadedPaper) body.Paper = { ...uploadedPaper, PreviewConfirmed: true };
    }
    if (!editing && $('paperSetup').value === 'split') {
      const theory = options.componentChoices.find(row => row.Id === component.Id && row.part === 'theory');
      if ($('theoryFile').files.length && (!theoryPaper || !$('confirmTheory').checked)) throw new Error('Check and confirm the theory paper preview.');
      body.SplitRequestId = splitRequestId;
      body.TheoryWindow = { ...theoryWindow('newTheory'), MaximumScore: theory.maximum, Prompt: $('theoryPrompt').value,
        ...(theoryPaper ? { Paper: { ...theoryPaper, PreviewConfirmed: true } } : {}) };
    }
    const saved = await api('create', body); $('testEditor').hidden = true; await load(); await details(saved.TestId); status(saved.message);
  }
  async function editDraft(test) {
    if (!test.UsesUploadedPaper) return editor(test);
    let source = null, note = '';
    if (test.SplitSource) {
      try {
        const manifest = await api('previewUploaded', test.SplitSource);
        source = { ...test.SplitSource, Parts: manifest.Parts };
        if (!source.Parts.some(p => p.Id === 'theory')) note = 'The upload contains no Theory paper.';
      } catch (error) { note = 'Theory could not be loaded. ' + error.message; }
    } else if (test.CompanionTestId) note = 'Objective and Theory are already linked. Each paper has its own schedule in its register.';
    remoteSchedule(source, test);
    if (note) $('remotePartNote').textContent = note;
  }
  function addTestActions(holder, test, inRegister) {
    const draft = test.Status === 'Draft';
    const label = draft ? 'draft' : 'scheduled test';
    for (const action of draft && inRegister ? ['Delete'] : ['Edit', 'Delete']) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = action + ' ' + label;
      button.disabled = Boolean(test.ScheduledChangeBlock); holder.append(' ', button);
      if (button.disabled) { button.title = test.ScheduledChangeBlock; continue; }
      button.onclick = async () => {
        if (busy) return;
        let current = inRegister ? test : null;
        if (!inRegister) await run(async () => { await details(test.TestId); current = selected.test; });
        if (!current || current.TestId !== test.TestId) return;
        if (current.Status !== test.Status) { status('The examination status changed. Choose an action from the updated register.', true); return; }
        if (current.ScheduledChangeBlock) { status(current.ScheduledChangeBlock, true); return; }
        if (action === 'Edit') {
          if (draft) await run(() => editDraft(current)); else scheduledEditor(current);
          return;
        }
        const confirmed = await window.DynamaxDialogs.confirm({ title: 'Delete ' + label + '?', tone: 'danger', confirmText: draft ? 'Delete draft' : 'Delete test',
          message: current.Title + ' will be removed from the online register and its link will close.' + (current.CompanionTestId ? ' The other paper will remain in the register.' : '') });
        if (confirmed) run(async () => {
          const result = await api(draft ? 'deleteDraft' : 'deleteScheduled', { TestId: current.TestId, Revision: current.Revision });
          $('remoteSchedule').hidden = $('testEditor').hidden = true;
          await load(); status(result.message);
        });
      };
    }
    if (inRegister && test.ScheduledChangeBlock) {
      const note = document.createElement('p'); note.textContent = test.ScheduledChangeBlock; holder.append(note);
    }
  }
  function scheduledEditor(test) {
    const holder = $('testDetails');
    if (holder.querySelector('[data-scheduled-editor]')) { holder.scrollIntoView(); return; }
    $('testEditor').hidden = $('remoteSchedule').hidden = $('uploadedPicker').hidden = true;
    const form = document.createElement('form'); form.dataset.scheduledEditor = '';
    form.innerHTML = `<h2>Edit scheduled test</h2><p>${escape(test.ClassName)} · ${escape(test.SubjectName)} · ${escape(test.MaximumScore)} marks</p>
      <label>Test title<input name="Title" required maxlength="180"></label><div class="exam-grid"><label>Opens (WAT)<input name="StartsAt" type="datetime-local" step="1" required></label><label>Closes (WAT)<input name="EndsAt" type="datetime-local" step="1" required></label><label>Duration (minutes)<input name="DurationMinutes" type="number" min="1" max="480" required></label></div>
      <label>Instructions<textarea name="Instructions" maxlength="8000"></textarea></label>
      <details><summary>Question paper and answer key</summary><p>${escape(test.Paper?.FileName || 'Questions entered in the portal')}</p>
      <label>Upload replacement paper (.docx or .pdf)<input name="file" type="file" accept=".docx,.pdf"></label><p data-file-status></p><div data-preview class="exam-paper-preview"></div>
      <label class="row-check" data-confirm hidden><input name="checkedPaper" type="checkbox">I checked the replacement paper preview.</label>
      <div data-questions></div><button type="button" data-add>Add question</button></details>
      <div class="exam-actions"><button type="submit">Save scheduled test</button><button type="button" data-cancel>Cancel</button></div>`;
    const fields = form.elements, questions = form.querySelector('[data-questions]');
    for (const key of ['Title', 'DurationMinutes', 'Instructions']) fields[key].value = test[key];
    for (const key of ['StartsAt', 'EndsAt']) fields[key].value = new Date(Date.parse(test[key]) + 3600000).toISOString().slice(0, 19);
    const originals = new Map(test.Questions.map(q => [q.QuestionId, q]));
    test.Questions.forEach(q => question(q, questions));
    form.querySelector('[data-add]').onclick = () => question({}, questions);
    form.querySelector('[data-cancel]').onclick = () => form.remove();
    let replacement = null;
    fields.file.onchange = () => run(async () => {
      replacement = null; fields.checkedPaper.checked = false; form.querySelector('[data-confirm]').hidden = true;
      const preview = form.querySelector('[data-preview]'), note = form.querySelector('[data-file-status]');
      preview.replaceChildren(); note.textContent = '';
      if (!fields.file.files.length) return;
      const paper = await window.DynamaxExamDocumentUpload.convert(fields.file.files[0], msg => { note.textContent = msg; });
      for (const [i, page] of paper.Pages.entries()) await window.DynamaxExamPaperViewer.append(preview, { ...page, MimeType: 'image/png' }, 'Replacement page ' + (i + 1));
      replacement = paper; note.textContent = paper.Source.FileName; form.querySelector('[data-confirm]').hidden = false;
    });
    form.onsubmit = event => { event.preventDefault(); run(async () => {
      if (fields.file.files.length && !(replacement && fields.checkedPaper.checked)) throw new Error('Check and confirm the replacement paper preview.');
      const result = await api('editScheduled', { TestId: test.TestId, Revision: test.Revision, Title: fields.Title.value,
        StartsAt: fields.StartsAt.value + '+01:00', EndsAt: fields.EndsAt.value + '+01:00', DurationMinutes: Number(fields.DurationMinutes.value),
        Instructions: fields.Instructions.value, Questions: [...questions.children].map(row => readQuestion(row, row.dataset.questionId, originals.get(row.dataset.questionId))),
        ...(replacement ? { Paper: { ...replacement, PreviewConfirmed: true } } : {}) });
      await details(test.TestId); status(result.message);
    }); };
    holder.prepend(form); form.scrollIntoView(); fields.Title.focus({ preventScroll: true });
  }
  function extendCandidateTime(test, row) {
    const holder = $('testDetails');
    holder.querySelector('[data-time-extension]')?.remove();
    const form = document.createElement('form');
    form.dataset.timeExtension = '';
    form.innerHTML = `<h3>Extend time for ${escape(row.DisplayName)} · ${escape(row.Reference)}</h3>
      <p>${escape(test.Title)} · Current deadline: ${escape(time(row.ExpiresAt))}</p>
      <label>New deadline (WAT)<input type="datetime-local" name="deadline" step="1" required></label>
      <div class="exam-actions"><button type="submit">Save new deadline</button><button type="button" data-cancel>Cancel</button></div>`;
    const deadline = form.elements.deadline;
    const fullDuration = Date.parse(row.StartedAt) + test.DurationMinutes * 60000;
    const suggested = Math.max(Date.parse(row.ExpiresAt), Date.now(), fullDuration);
    deadline.value = new Date(Math.ceil(suggested / 1000) * 1000 + 3600000).toISOString().slice(0, 19);
    form.querySelector('[data-cancel]').onclick = () => form.remove();
    form.onsubmit = event => {
      event.preventDefault();
      run(async () => {
        const result = await api('extendTime', { TestId: test.TestId, CandidateId: row.CandidateId,
          PreviousExpiresAt: row.ExpiresAt, ExpiresAt: deadline.value + '+01:00' });
        await details(test.TestId); status(result.message);
      });
    };
    holder.querySelector('.exam-table').before(form); deadline.focus();
  }
  async function openRegister(id) {
    await details(id);
    $('testEditor').hidden = $('remoteSchedule').hidden = $('uploadedPicker').hidden = true;
    const heading = $('testDetails').querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
    status('Register opened for ' + selected.test.Title + '.');
  }
  async function details(id) {
    const data = await api('details', { TestId: id }); selected = data;
    state.tests = state.tests.map(row => row.TestId === id ? { ...row, ...data.test, CandidateCount: data.candidates.length } : row);
    renderTestList();
    const registered = new Set(data.candidates.map(row => row.Reference.toLowerCase())), available = data.available.filter(row => !registered.has(row.Reference.toLowerCase()));
    const automatic = data.test.AccessMode === 'eligible-students';
    const manual = data.test.Academic?.ManualScoreEntry === true;
    $('testDetails').hidden = false; $('resultReview').hidden = $('accessCards').hidden = true;
    $('testDetails').innerHTML = `<h2>${escape(data.test.Title)}</h2><p>${escape(data.test.Status)} · ${escape(time(data.test.StartsAt))} to ${escape(time(data.test.EndsAt))}</p><p class="test-link">Remote candidate link: <a href="/exam.html?test=${id}" target="_blank" rel="noopener">${escape(location.origin)}/exam.html?test=${id}</a></p>
      ${automatic ? `<p>All eligible active students in this class and subject have access automatically. Share the link above. Students sign in with their admission number and existing student password; no separate registration or examination password is needed.</p>${data.test.Status === 'Draft' ? '<div class="exam-actions"><button type="button" data-edit>Edit draft</button><button type="button" data-schedule>Open examination</button></div>' : ''}` : data.test.Status === 'Draft' ? `<p>Register candidates, then open the examination. Opening freezes its questions, candidates and delivery assignments.</p><div class="exam-actions"><button type="button" data-edit>Edit draft</button><button type="button" data-select-all>Select all unregistered</button><select aria-label="Delivery mode" data-delivery>${data.test.Audience === 'applicant' ? '<option value="offline">School network (offline)</option>' : ''}<option value="online">Remote over internet</option></select><button type="button" data-enroll>Register selected candidates</button><button type="button" data-schedule>Open examination</button></div><div class="exam-options">${available.map(row => `<label class="row-check"><input type="checkbox" value="${escape(row.Reference)}" data-candidate-check>${escape(row.DisplayName)} · ${escape(row.Reference)}</label>`).join('') || '<p>No unregistered candidates in this class and period.</p>'}</div>` : '<p>Offline applicants: open Local CBT Server → Entrance exams, then pull this examination before disconnecting the internet. Each offline exam is reserved to one CBT server.</p>'}
      <div class="exam-actions"><button type="button" data-cards>Preview / print access cards</button><button type="button" data-refresh>Refresh results</button>${manual ? '' : '<button type="button" data-post-all>Post approved results</button>'}</div>
      ${manual ? '<p>Enter approved Theory marks manually in the scorebook.</p>' : ''}
      <div class="exam-table"><table><thead><tr><th>Candidate</th><th>Reference</th><th>Delivery</th><th>Attempt</th><th>Score</th><th>Online result</th><th></th></tr></thead><tbody>${data.candidates.map(row => `<tr><td>${escape(row.DisplayName)}</td><td>${escape(row.Reference)}</td><td>${escape(row.Delivery)}</td><td>${escape(row.Status)}${row.CanExtendTime ? `<br>${escape(time(row.ExpiresAt))}` : ''}</td><td>${row.Status === 'Ready' || row.Status === 'In progress' ? '—' : row.NeedsMarking ? 'Needs marking' : escape(row.RawScore)}</td><td>${escape(row.PostMessage || (manual ? 'Manual entry' : 'Not posted'))}</td><td>${['Submitted', 'Approved', 'In progress'].includes(row.Status) ? `<button type="button" data-review="${row.CandidateId}">${row.Status === 'In progress' ? 'Review' : 'Answers / print'}</button>` : ''}${row.CanExtendTime ? `<button type="button" data-extend="${escape(row.CandidateId)}">Extend time</button>` : ''}${row.Status === 'Approved' && !manual ? `<button type="button" data-post="${row.CandidateId}">Post result</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7">No candidates registered.</td></tr>'}</tbody></table></div>`;
    if (data.test.Paper) {
      const button = document.createElement('button'); button.textContent = 'Preview question paper'; button.type = 'button';
      const preview = document.createElement('div'); preview.className = 'exam-paper-preview'; preview.hidden = true;
      button.onclick = () => run(async () => { preview.hidden = !preview.hidden; if (!preview.hidden && !preview.children.length) await showSavedPaper(id, data.test.Paper.PageCount, preview); });
      $('testDetails').append(button, preview);
    }
    const find = selector => $('testDetails').querySelector(selector);
    const link = find('.test-link'), copy = document.createElement('button'); copy.type = 'button';
    copy.textContent = 'Copy test link'; copy.dataset.copyTest = id; link.append(' ', copy); wireCopyLinks(link);
    if (['Draft', 'Scheduled'].includes(data.test.Status) && !sourceTest) addTestActions(link, data.test, true);
    if (data.test.CompanionTestId) {
      const sibling = document.createElement('button'); sibling.type = 'button';
      sibling.textContent = data.test.PaperPart === 'objective' ? 'Open Theory register' : 'Open Objective register';
      sibling.onclick = () => run(() => openRegister(data.test.CompanionTestId)); link.after(sibling);
      const open = find('[data-schedule]'); if (open) open.textContent = 'Open both papers';
    }
    if (find('[data-edit]')) find('[data-edit]').onclick = () => run(() => editDraft(data.test));
    if (automatic) { find('[data-cards]').textContent = 'View / print access instructions';
      if (!data.candidates.length) $('testDetails').querySelector('tbody').innerHTML = '<tr><td colspan="7">No students have signed in yet. Eligible students appear here when they access the test.</td></tr>'; }
    if (find('[data-select-all]')) find('[data-select-all]').onclick = () => { $('testDetails').querySelectorAll('[data-candidate-check]').forEach(check => { check.checked = true; }); };
    if (find('[data-enroll]')) find('[data-enroll]').onclick = () => run(async () => {
      const refs = [...$('testDetails').querySelectorAll('[data-candidate-check]:checked')].map(el => el.value), delivery = find('[data-delivery]').value;
      if (!refs.length) throw new Error('Select at least one candidate.');
      for (let i = 0; i < refs.length; i += 25) { status(`Registering candidates ${i + 1}–${Math.min(i + 25, refs.length)} of ${refs.length}…`); await api('enroll', { TestId: id, References: refs.slice(i, i + 25), Delivery: delivery }); }
      await details(id); status('Selected candidates registered.');
    });
    if (find('[data-schedule]')) find('[data-schedule]').onclick = () => run(async () => { const result = await api('schedule', { TestId: id }); await details(id); status(result.message); });
    find('[data-refresh]').onclick = () => run(() => details(id)); find('[data-cards]').onclick = () => run(() => cards(id));
    for (const button of $('testDetails').querySelectorAll('[data-extend]')) {
      button.onclick = () => extendCandidateTime(data.test, data.candidates.find(row => row.CandidateId === button.dataset.extend));
    }
    $('testDetails').querySelectorAll('[data-review]').forEach(button => { button.onclick = () => run(() => review(id, button.dataset.review)); });
    $('testDetails').querySelectorAll('[data-post]').forEach(button => { button.onclick = () => run(async () => { const result = await api('post', { TestId: id, CandidateId: button.dataset.post }); await details(id); status(result.message); }); });
    if (!manual) find('[data-post-all]').onclick = () => run(async () => {
      const approved = data.candidates.filter(row => row.Status === 'Approved' && !row.PostedAt), issues = []; let posted = 0;
      for (const row of approved) { status(`Posting ${posted + issues.length + 1} of ${approved.length} approved results…`); try { await api('post', { TestId: id, CandidateId: row.CandidateId }); posted++; } catch (error) { issues.push(`${row.Reference}: ${error.message}`); } }
      await details(id); status(`${posted} results confirmed. ${issues.join(' ') || 'Existing scores were preserved.'}`, Boolean(issues.length));
    });
  }
  async function cards(id) {
    const data = await api('cards', { TestId: id }); $('accessCards').hidden = false;
    $('accessCards').innerHTML = `<h2>Examination access cards</h2><p>Give each candidate only their own card. Keep this list private.</p><div class="exam-actions"><button type="button" data-print>Print cards</button><button type="button" data-close>Close cards</button></div>${data.cards.map(row => `<article class="access-card"><h3>${escape(data.test.Title)}</h3><p>${escape(row.DisplayName)} · ${escape(row.Reference)}</p><p>${escape(row.Delivery === 'online' ? 'Remote examination — internet required' : 'School-network examination — use the CBT server address / QR supplied by staff')}</p>${row.Delivery === 'online' ? `<p>${escape(location.origin)}/exam.html?test=${id}</p>` : ''}<p>Login: <strong>${escape(row.Delivery === 'offline' ? row.LoginId : row.Reference)}</strong><br>Examination password: <strong>${escape(row.Password)}</strong></p><p>${escape(time(data.test.StartsAt))} · ${data.test.DurationMinutes} minutes</p></article>`).join('')}`;
    if (data.automaticAccess) $('accessCards').innerHTML = `<h2>${escape(data.test.Title)}</h2><p>All eligible students: open <strong>${escape(location.origin)}/exam.html?test=${id}</strong> and sign in with your admission number and existing student password.</p><p>${escape(time(data.test.StartsAt))} to ${escape(time(data.test.EndsAt))} · ${data.test.DurationMinutes} minutes</p><div class="exam-actions"><button type="button" data-print>Print instructions</button><button type="button" data-close>Close</button></div>`;
    $('accessCards').querySelector('[data-print]').onclick = () => window.print(); $('accessCards').querySelector('[data-close]').onclick = () => { $('accessCards').hidden = true; $('accessCards').replaceChildren(); };
    $('accessCards').scrollIntoView({ behavior: 'smooth' });
  }
  async function review(id, candidate) {
    const data = await api('review', { TestId: id, CandidateId: candidate }); $('resultReview').hidden = false;
    $('resultReview').innerHTML = `<h2>Review: ${escape(data.candidate.DisplayName)}</h2><div class="exam-actions"><button type="button" data-preview-answers>Preview / print answers</button></div>${data.Questions.map(q => `<article class="exam-question"><h3>${q.Ordinal}. ${escape(q.Prompt.Text)}</h3><p>Candidate answer:</p><pre>${escape(data.Answers[q.QuestionId] || 'No answer')}</pre>${q.QuestionType === 'single' ? `<p>Correct answer: ${escape(q.AnswerKey)} · Mark: ${data.QuestionMarks[q.QuestionId] ?? 0} / ${q.MaximumScore}</p>` : `<label>Mark / ${q.MaximumScore}<input data-mark="${q.QuestionId}" type="number" min="0" max="${q.MaximumScore}" step="0.01" value="${escape(data.QuestionMarks[q.QuestionId] ?? '')}"${data.candidate.Status === 'Approved' ? ' disabled' : ''}></label>`}</article>`).join('')}<div class="exam-actions">${data.candidate.Status !== 'Approved' ? '<button type="button" data-approve>Approve result</button>' : ''}<button type="button" data-close-review>Close review</button></div>`;
    $('resultReview').querySelector('[data-preview-answers]').onclick = () => {
      try { window.DynamaxCbtAnswerComparison.open(data); } catch (error) { status(error.message, true); }
    };
    $('resultReview').querySelector('[data-close-review]').onclick = () => { $('resultReview').hidden = true; };
    const approve = $('resultReview').querySelector('[data-approve]'); if (approve) approve.onclick = () => run(async () => {
      const Marks = Object.fromEntries([...$('resultReview').querySelectorAll('[data-mark]')].map(el => [el.dataset.mark, el.value]));
      const result = await api('approve', { TestId: id, CandidateId: candidate, Revision: data.candidate.Revision, Marks }); await details(id); status(result.message);
    }); $('resultReview').scrollIntoView({ behavior: 'smooth' });
  }
  $('examSearch').oninput = () => { if (state.tests) renderTestList(); };
  $('loadTests').onclick = () => run(load); $('newTest').onclick = () => run(() => editor()); $('addQuestion').onclick = () => question();
  $('useUploaded').onclick = () => run(uploadedPicker);
  $('loadUploaded').onclick = () => run(() => loadUploaded()); $('refreshUploaded').onclick = () => run(async () => { await uploadedPicker(true); await loadUploaded(true); });
  $('uploadedSession').onchange = () => { uploadedTerms(); $('uploadedList').replaceChildren(); pickerStatus(); };
  for (const id of ['uploadedTerm', 'uploadedClass']) $(id).onchange = () => { $('uploadedList').replaceChildren(); pickerStatus(); };
  $('closeUploaded').onclick = () => { $('uploadedPicker').hidden = true; };
  $('remotePart').onchange = remotePartChanged;
  $('remoteSchedule').noValidate = true;
  $('remoteNext').onclick = $('remoteRetry').onclick = previewRemote;
  $('remoteBack').onclick = () => { previewVersion++; $('remoteDetailsStep').hidden = false; $('remotePaperStep').hidden = true; };
  for (const button of document.querySelectorAll('[data-cancel-remote]')) button.onclick = () => { resetRemotePreview(); $('remoteSchedule').hidden = true; };
  $('remoteSchedule').onsubmit = event => {
    event.preventDefault();
    if ($('remotePaperStep').hidden) { previewRemote(); return; }
    if (!$('remoteSchedule').checkValidity()) {
      $('remoteDetailsStep').hidden = false; $('remotePaperStep').hidden = true;
      $('remoteSchedule').reportValidity(); return;
    }
    run(saveRemoteSchedule);
  };
  $('contentMode').onchange = modeChanged; $('documentCount').oninput = total;
  $('paperSetup').onchange = () => {
    if ($('paperSetup').value === 'split') {
      const component = options.componentChoices.find(row => row.key === $('academicComponent').value);
      $('academicComponent').value = component.Id + ':objective';
    }
    total();
  };
  $('theoryFile').onchange = () => run(async () => {
    theoryPaper = null; $('confirmTheory').checked = false; $('confirmTheoryLabel').hidden = true;
    $('theoryPreview').replaceChildren(); $('theoryFileStatus').textContent = '';
    if (!$('theoryFile').files.length) return;
    theoryPaper = await window.DynamaxExamDocumentUpload.convert($('theoryFile').files[0], msg => { $('theoryFileStatus').textContent = msg; });
    for (const [index, page] of theoryPaper.Pages.entries()) await window.DynamaxExamPaperViewer.append($('theoryPreview'), { ...page, MimeType: 'image/png' }, 'Theory page ' + (index + 1));
    $('theoryFileStatus').textContent = theoryPaper.Source.FileName; $('confirmTheoryLabel').hidden = false;
    if (!$('theoryPrompt').value.trim()) $('theoryPrompt').value = 'Answer the questions in the theory paper. Label each answer with its question number.';
  });
  $('paperFile').onchange = () => run(async () => {
    uploadedPaper = null; savedPaper = null; $('paperConfirmed').checked = false; $('paperPreview').replaceChildren();
    $('paperStatus').textContent = 'Preparing question-paper preview…';
    try {
      uploadedPaper = await window.DynamaxExamDocumentUpload.convert($('paperFile').files[0], message => { $('paperStatus').textContent = message; });
      for (const [index, page] of uploadedPaper.Pages.entries()) {
        const image = document.createElement('img'); image.src = `data:image/png;base64,${page.FileBase64}`; image.alt = `Question paper page ${index + 1}`; $('paperPreview').append(image);
      }
      $('paperStatus').textContent = `${uploadedPaper.Source.FileName}: ${uploadedPaper.Pages.length} pages ready. Check every page below.`;
    } catch (error) { $('paperStatus').textContent = error.message; throw error; }
  });
  $('cancelEditor').onclick = () => { $('testEditor').hidden = true; }; $('testEditor').onsubmit = event => { event.preventDefault(); run(saveDraft); };
  $('academicSession').onchange = () => { academicTerms(); run(refreshAssessment); };
  $('academicTerm').onchange = $('academicClass').onchange = () => { academicChoices(); run(refreshAssessment); };
  $('academicAllocation').onchange = () => run(refreshAssessment);
  $('academicComponent').onchange = () => { $('paperSetup').value = 'single'; total(); }; $('entranceSubject').onchange = total;
  for (const id of ['audience', 'section', 'examBranch']) $(id).onchange = () => run(async () => {
    const reopen = !$('uploadedPicker').hidden && $('audience').value === 'student';
    if (id === 'examBranch') { branch = $('examBranch').value; setSection(); }
    sourceTest = ''; state = {}; $('examSearch').value = ''; uploadedOptions = null; uploadedCache.clear(); rememberLocation();
    postingFilter = 'all'; $('scoreTools').hidden = $('postingReport').hidden = true;
    $('testEditor').hidden = $('uploadedPicker').hidden = $('remoteSchedule').hidden = true;
    $('testList').replaceChildren(); $('uploadedList').replaceChildren();
    await load();
    if (reopen) await uploadedPicker();
  });
  run(load);
})();
