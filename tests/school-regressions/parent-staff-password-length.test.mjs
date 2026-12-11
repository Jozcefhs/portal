import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fixture} from '../parent-recovery-fixture.mjs';

for (const kind of ['parent', 'staff']) {
  test(kind + ' recovery shows the 6–128 range on both new password fields', async () => {
    const html = await readFile(new URL('../../' + kind + '-password-recovery.html', import.meta.url), 'utf8');
    assert.match(html, /New password \(6–128 characters\)/);
    for (const field of ['newPassword', 'confirmPassword']) {
      const input = html.match(new RegExp('<input id="' + field + '"[^>]*>'))?.[0];
      assert.match(input, /minlength="6"/);
      assert.match(input, /maxlength="128"/);
    }
  });
}

for (const length of [6, 128]) {
  test('parent receives a code, resets to ' + length + ' characters and authenticates with the new password', async () => {
    const f = await fixture();
    const email = 'parent@example.com';
    const request = await f.post({action:'request', email});
    const {scope} = await request.json();
    await Promise.all(f.pending);
    const reset = password => f.post({action:'reset', scope, code:f.code(), password});
    for (const invalid of ['a'.repeat(5), 'a'.repeat(129)]) {
      assert.equal((await reset(invalid)).status, 400);
    }
    const password = 'a'.repeat(length);
    assert.equal((await reset(password)).status, 200);
    assert.equal((await f.auth.verifyStoredParentPassword(f.env, email, password)).valid, true);
    assert.equal((await f.auth.verifyStoredParentPassword(f.env, email, 'OldParentPass9')).valid, false);
  });
}
