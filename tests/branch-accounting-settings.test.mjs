import assert from 'node:assert/strict';
import test from 'node:test';
import { accountingSettingPath, accountingSettingRows } from '../functions/lib/accounting-reference-cache.js';
import { assertFinanceRoleLimit } from '../functions/lib/accounting-mutation-guards.js';
import { accountingRequestBranch } from '../functions/lib/accounting-branch-scope.js';

for (const edition of ['school', 'faith', 'organization', 'hospital']) {
  test(edition + ' branch settings override only their own books', async () => {
    const env = { ORGANISATION_EDITION: edition };
    const rows = new Map();
    const read = async (_env, path) => rows.get(path) || [];
    const load = (name, branch) => accountingSettingRows(env, name, branch, undefined, read);
    for (const [collection, base, override] of [
      ['chartOfAccounts', { Code: '1020', Name: 'Bank' }, { Code: '1020', Name: 'Branch bank' }],
      ['accountingPeriods', { PeriodId: 'Dec', Status: 'Open' }, { PeriodId: 'Dec', Status: 'Closed' }],
      ['accountingApprovalLimits', { Role: 'Management', TransactionType: 'Imprest', MaxAmount: 100 }, { Role: 'Management', TransactionType: 'Imprest', MaxAmount: 10 }]
    ]) {
      rows.set(collection, [base]);
      rows.set(accountingSettingPath(collection, 'north'), [override]);
      assert.deepEqual(await load(collection, 'north'), [override]);
      assert.deepEqual(await load(collection, 'south'), [base]);
      assert.deepEqual(await load(collection, 'all'), [base]);
    }
    const north = await load('accountingApprovalLimits', 'north');
    assert.throws(() => assertFinanceRoleLimit(north, 'Management', 'Imprest', 20));
    assertFinanceRoleLimit(await load('accountingApprovalLimits', 'south'), 'Management', 'Imprest', 20);
    const item = { ChecklistId: 'Dec-1', Status: 'Completed', CompletedBy: 'Finance', Notes: 'Reviewed' };
    rows.set('accountingCloseChecklist', [item]);
    rows.set(accountingSettingPath('accountingCloseChecklist', 'north'), [item]);
    assert.equal((await load('accountingCloseChecklist', 'north'))[0].Status, 'Completed');
    assert.equal((await load('accountingCloseChecklist', 'south'))[0].Status, 'Pending');
    assert.throws(() => accountingRequestBranch({ UserBranchId: 'north', BranchId: 'south' }));
  });
}
