import test from 'node:test';
import assert from 'node:assert/strict';
import { accountsOverviewResponse } from '../functions/lib/accounts-overview-response.js';

test('large desktop register streams the complete original JSON, including ledger metadata', async () => {
  const accounts = Array.from({ length: 1057 }, (_, id) => ({ AccountRef: 'DEMO/' + id, Balance: id * 0.5 }));
  const ledger = Array.from({ length: 20594 }, (_, id) => ({
    AccountRef: accounts[id % accounts.length].AccountRef, Reference: 'REF-' + id,
    Description: '₦ / "fee"\n', Metadata: { Amount: id, received: true }
  }));
  const data = { ok: true, accounts, invoices: [], payments: [], ledger, message: 'Loaded' };
  const response = accountsOverviewResponse(data);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('content-type'), 'application/json');
  const chunks = [];
  for await (const chunk of response.body) chunks.push(chunk);
  assert.ok(chunks.length > 10);
  assert.equal(Buffer.concat(chunks).toString(), JSON.stringify(data));
});
