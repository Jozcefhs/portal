import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/staff-action-feedback.js', import.meta.url), 'utf8');
function harness() {
  const alerts = [], listeners = {};
  const window = { DynamaxDialogs: { alert: async options => alerts.push(options) } };
  vm.runInNewContext(source, { window, document: { addEventListener: (name, fn) => { listeners[name] = fn; } }, queueMicrotask });
  return { api: window.DynamaxStaffActionFeedback, alerts, listeners };
}

test('staff mutations across modules get results; reads, previews and authentication challenges stay quiet', () => {
  const { api } = harness();
  const check = (path, action, method = 'POST') => api.isMutation(new URL(path, 'https://school.example'), { method, body: JSON.stringify({ action }) });
  for (const [path, action] of [['/api/staff-academics', 'saveAcademicStudentAttendance'], ['/api/staff-academics', 'moveAcademicStudentMembership'],
    ['/api/staff-library', 'lend'], ['/api/staff-procurement', 'createpurchase'], ['/api/staff-vendor-settlements', 'approve'],
    ['/api/finance-workflow', 'submit'], ['/api/staff-homework', 'sendHomework'], ['/api/staff-users', 'save'], ['/api/staff-cbt-paper', '']]) {
    assert.equal(check(path, action), true, `${path}: ${action}`);
  }
  for (const action of ['bootstrap', 'list', 'getAcademicScorebookContext', 'previewAcademicTermResults', 'lookup', 'search', 'prepareScoreSync', 'records', 'downloadAcademicCbtTestPackage']) {
    assert.equal(check('/api/staff-academics', action), false, action);
  }
  assert.equal(check('/api/staff-mfa', 'enroll'), false);
  assert.equal(check('/api/staff-users', 'list-security-audit'), false, 'audit paging never opens mutation-result popups');
  assert.equal(check('/api/staff-academics', 'list', 'GET'), false);
  for (const action of ['catalogue','lookup']) assert.equal(check('/api/staff-sales-counter', action), false);
  for (const action of ['sell','issue']) assert.equal(check('/api/staff-sales-counter', action), true);
  for (const action of ['previewCardRefundBatch','approveCardRefundBatch','postCardRefundBatch'])
    assert.equal(check('/api/staff-vendor-settlements',action),false,'reviewed bulk refunds own a single completion/error dialogue');
});

test('opening Storekeeping and browsing its registers stay quiet while stock changes report their outcome', () => {
  const { api } = harness();
  const endpoint = new URL('https://school.example/api/staff-storekeeping');
  const reportsOutcome = action => api.isMutation(endpoint, { method: 'POST', body: JSON.stringify({ action, BranchId: 'main' }) });
  for (const action of ['access', 'stock', 'purchases', 'handovers', 'mine', 'sent', 'card', 'requests']) {
    assert.equal(reportsOutcome(action), false, action);
  }
  for (const action of ['issue', 'issueRequest', 'accept', 'cancel', 'return', 'replace']) {
    assert.equal(reportsOutcome(action), true, action);
  }
});

test('only explicit server success is reported as success, with exact details and no consumed response body', async () => {
  const { api, alerts } = harness();
  const response = Response.json({ ok: true, message: 'Transfer request saved; approval is still required.' });
  await api.response(response);
  assert.equal(alerts[0].message, 'Transfer request saved; approval is still required.');
  assert.equal((await response.json()).ok, true);
  await api.response(Response.json({ ok: false, message: 'Core subject required.', issues: ['Choose a Core subject.'] }, { status: 409 }));
  assert.equal(alerts[1].tone, 'danger');
  assert.deepEqual(alerts[1].items, ['Choose a Core subject.']);
  await api.response(new Response('<html>Temporary outage</html>', { status: 502 }));
  assert.match(alerts[2].message, /may have saved/);
  assert.equal(alerts[2].title, 'Check the outcome before retrying');
});

test('client validation errors are visible and background success messages do not open dialogs', () => {
  const { api, alerts } = harness();
  api.inline('Records loaded', 'ok');
  assert.equal(alerts.length, 0);
  api.inline('Select a Trade subject', 'bad');
  assert.equal(alerts[0].message, 'Select a Trade subject');
  api.begin(); api.inline('Offline draft saved', 'ok'); api.end();
  assert.equal(alerts[1].message, 'Offline draft saved');
});

test('staff feedback leaves form validation to the shared dialogue component', () => {
  assert.equal(harness().listeners.invalid, undefined);
});

test('reusable QR previews stay quiet without silencing payment mutations', () => {
  const { api } = harness();
  const check = (path, action) => api.isMutation(new URL(path, 'https://school.example'), { method: 'POST', body: JSON.stringify({ action }) });
  for (const path of ['/api/staff-admission-forms', '/api/staff-stores', '/api/staff-church-payments']) {
    assert.equal(check(path, 'genericQr'), false, path);
  }
  assert.equal(check('/api/staff-admission-forms', ''), false, 'default action is the reusable QR');
  assert.equal(check('/api/staff-stores', 'recordSale'), true);
  assert.equal(check('/api/staff-church-payments', 'initpayment'), true);
  assert.equal(check('/api/staff-direct-transfers', 'approve'), true);
  assert.equal(check('/api/staff-unrecognised', 'genericQr'), true, 'exception is route scoped');
});

test('staged transfer approval shows one final outcome and preserves response bodies', async () => {
  const { api, alerts } = harness();
  api.begin();
  for (const stage of ['record-payment', 'deliver-receipt', 'finish-verification']) {
    const response = Response.json({ ok: true, continueApproval: true, stage, message: `Continuing: ${stage}` }, { status: 202 });
    await api.response(response);
    api.inline(`Continuing: ${stage}`, '');
    assert.equal(alerts.length, 0, stage);
    assert.equal((await response.json()).continueApproval, true);
  }
  await api.response(Response.json({ ok: true, message: 'Transfer verified and receipt issued.' }));
  api.inline('Transfer verified and receipt issued.', 'ok');
  api.end();
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].message, 'Transfer verified and receipt issued.');
});

test('continuation never suppresses failure, uncertain outcomes or explicit completion', async () => {
  const { api, alerts } = harness();
  await api.response(Response.json({ ok: false, continueApproval: true, message: 'Transfer could not be verified.' }, { status: 409 }));
  assert.equal(alerts[0].tone, 'danger');
  await api.response(Response.json({ ok: false, continueApproval: true, message: 'Temporary outage.' }, { status: 503 }));
  assert.equal(alerts[1].title, 'Check the outcome before retrying');
  await api.response(Response.json({ ok: true, continueApproval: false, message: 'Complete.' }));
  assert.equal(alerts[2].title, 'Action completed');
});

test('attendance preparation never announces completion; only the recorded clock action does', async () => {
  const { api, alerts } = harness();
  const cacheWindow = {};
  const cacheSource = await readFile(new URL('../js/staff-workspace-cache.js', import.meta.url), 'utf8');
  vm.runInNewContext(cacheSource, { window: cacheWindow, Response, TextEncoder, DOMException });
  const cache = cacheWindow.DynamaxWorkspaceCache;
  const url = path => new URL('/api/' + path, 'https://school.example');
  const post = (action, Direction) => ({ method: 'POST', body: JSON.stringify({ action, Direction }) });
  for (const direction of ['IN', 'OUT']) {
    alerts.length = 0;
    for (const [route, action] of [
      ['staff-attendance', 'quick'], ['staff-attendance', 'presencequick'], ['staff-attendance', 'list'],
      ['staff-attendance-face', 'status'], ['staff-attendance-face', 'challenge'], ['staff-attendance-face', 'verify']
    ]) {
      const endpoint = url(route), request = post(action, direction);
      if (api.isMutation(endpoint, request)) await api.response(Response.json({ ok: true }));
      assert.equal(alerts.length, 0, route + '/' + action);
      const policy = cache.requestPolicy(endpoint, request);
      assert.equal(policy.cacheable, false, action);
      assert.equal(policy.mutation, false, action);
    }
    const action = post('clock', direction);
    assert.ok(api.isMutation(url('staff-attendance'), action));
    const message = direction === 'IN' ? 'Clock-in recorded.' : 'Clock-out recorded.';
    await api.response(Response.json({ ok: true, message }));
    assert.deepEqual(alerts.map(alert => alert.message), [message]);
    alerts.length = 0;
    await api.response(Response.json({ ok: false, message: 'Outside the attendance location.' }, { status: 403 }));
    assert.deepEqual(alerts.map(alert => alert.title), ['Action not completed']);
  }
  for (const action of ['enroll', 'revoke']) assert.ok(api.isMutation(url('staff-attendance-face'), post(action)));
  assert.ok(api.isMutation(url('staff-attendance'), post('presence')));
});
