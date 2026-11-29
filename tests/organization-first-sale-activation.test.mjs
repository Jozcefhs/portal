import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { missingOrganizationAccountWrites } from '../functions/lib/standard-accounting-chart.js';
import { buildOrganizationCommerceJournal } from '../functions/lib/organization-commerce.js';
import { saleCostWrites } from '../functions/lib/store-cost.js';
import { summarizeProfit } from '../functions/lib/store-profit.js';

const source = readFileSync(new URL('../functions/api/complete-tenant-activation.js', import.meta.url), 'utf8');
const bootstrap = source.slice(source.indexOf('const clean ='), source.indexOf('export async function onRequestPost'));

function workspace(edition = 'organization', existing = []) {
  const documents = new Map(existing.map(row => ['chartOfAccounts/' + row.__id, row]));
  const commits = [];
  const activate = vm.runInNewContext(bootstrap + '\ncreateFirstAdministrator', {
    crypto, missingOrganizationAccountWrites,
    hashStaffPassword: async () => ({ PasswordHash: 'test-hash' }),
    getDocument: async (_, path, id) => documents.get(path + '/' + id),
    listCollection: async (_, path) => Array.from(documents).filter(([key]) => key.startsWith(path + '/')).map(([, row]) => row),
    batchCommitDocuments: async (_, writes) => {
      for (const write of writes) {
        if (write.exists === false) assert.ok(!documents.has(write.collectionPath + '/' + write.documentId));
      }
      for (const write of writes) documents.set(write.collectionPath + '/' + write.documentId, { ...write.data, __id: write.documentId });
      commits.push(writes);
    }
  });
  const identity = { workspaceId: 'test-workspace', edition };
  return { commits, documents, activate: () => activate({}, identity, { ...identity, organisationName: 'Test shop' },
    'test-activation', { username: 'owner', displayName: 'Demo owner', password: 'fixture' }) };
}

test('activation commits the edition chart with the first administrator and a retry creates nothing', async () => {
  const existing = { __id: 'custom-bank', Code: 1020, Name: 'My bank', Active: 'NO' };
  const db = workspace('organization', [existing]);
  assert.equal((await db.activate()).alreadyCreated, false);
  const size = db.documents.size;
  assert.equal((await db.activate()).alreadyCreated, true);
  assert.equal(db.commits.length, 1);
  assert.equal(db.documents.size, size);
  assert.equal(db.documents.get('chartOfAccounts/custom-bank'), existing);
  assert.ok(!db.documents.has('chartOfAccounts/1020'));
  for (const code of ['1010','1030','1110','1200','4120','6060']) {
    const write = db.commits[0].find(w => w.collectionPath === 'chartOfAccounts' && w.documentId === code);
    assert.equal(write.exists, false);
    assert.equal(write.data.Active, 'YES');
  }
  assert.ok(db.documents.has('staffUsers/owner'));
  assert.ok(!db.documents.has('chartOfAccounts/4000'));
  const school = workspace('school');
  await school.activate();
  assert.ok(school.commits[0].every(row => row.collectionPath !== 'chartOfAccounts'));
});

test('conflicting chart document blocks activation without a partial administrator or chart', async () => {
  const db = workspace('organization', [{ __id: '4120', Code: '9999' }]);
  await assert.rejects(db.activate(), /conflicts with an existing account/);
  assert.equal(db.commits.length, 0);
  assert.equal(db.documents.size, 1);
});

test('owner can report the first cash and online sales in freshly activated workspaces', async () => {
  for (const [method, fee] of [['Cash', 0], ['Paystack Online', 1.5]]) {
    const db = workspace();
    await db.activate();
    const chart = Array.from(db.documents).filter(([key]) => key.startsWith('chartOfAccounts/')).map(([, row]) => row);
    const sale = { SaleNo: 'first-sale', SaleType: 'organizationStore', BranchId: 'main', OrganisationEdition: 'organization',
      PaymentMethod: method, Amount: 100, Items: [{ InventoryDocumentId: 'clip', ItemName: 'Clip', Quantity: 1, Amount: 100 }] };
    const journal = buildOrganizationCommerceJournal(sale, { GatewayFee: fee });
    const [snapshot] = await saleCostWrites({}, sale, [{ __id: 'clip', InventoryUnitCost: 70 }]);
    const report = summarizeProfit([sale], [snapshot.data], [journal], chart);
    assert.deepEqual(report.issues, []);
    assert.equal(report.income, 100);
    assert.equal(report.items[0].gross, 30);
    assert.equal(report.expenses, fee);
    assert.equal(report.net, 30 - fee);
  }
});
