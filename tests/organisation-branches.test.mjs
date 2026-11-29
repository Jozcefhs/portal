import test from 'node:test';
import assert from 'node:assert/strict';
import { createBranch, requireBranchOwner } from '../functions/api/organisation-branches.js';
import { normalizeSchoolStructure } from '../functions/lib/school-scope.js';
import { applyStaffBranchContext } from '../functions/lib/staff-branch-context.js';

for (const edition of ['faith', 'organization']) {
  test(edition + ' branch creation requires an active organisation-wide Super Admin', () => {
    const owner = { edition, role: 'Super Admin', branchAccess: 'all', canSwitchBranches: true, subscriptionActive: true, branchId: 'main' };
    requireBranchOwner(owner);
    for (const override of [{ role: 'Admin' }, { edition: 'school' }, { edition: 'hospital' }, { branchAccess: 'selected' },
      { assignedBranchIds: ['main', 'west'] }, { assignedBranchId: 'main' }, { canSwitchBranches: false },
      { subscriptionActive: false }, { subscriptionReadOnly: true }]) {
      assert.throws(() => requireBranchOwner({ ...owner, ...override }), { status: 403 });
    }
  });
}

function fixture(initial) {
  let structure = initial;
  let revision = 0;
  const writes = [];
  const read = async () => structuredClone(structure);
  const commit = async (_env, [write]) => {
    if (structure ? structure.__updateTime !== write.updateTime : write.exists !== false) {
      throw Object.assign(new Error('Concurrent change'), { code: 'FIRESTORE_WRITE_CONFLICT' });
    }
    assert.deepEqual(write.updateMask, ['UpdatedBy', 'UpdatedAt']);
    assert.equal(write.appendToArray.fieldPath, 'Branches');
    writes.push(write);
    structure = { ...structure, ...write.data, Branches: [...(structure?.Branches || []), ...write.appendToArray.values], __updateTime: String(++revision) };
  };
  return { add: name => createBranch({}, 'owner', name, read, commit), writes, read };
}

test('concurrent creation in an empty demo keeps Main Branch and creates each name once', async () => {
  const f = fixture(null);
  const results = await Promise.all([f.add('East End'), f.add('  EAST   END '), f.add('West End')]);
  assert.equal(results.filter(row => row.created).length, 2);
  assert.deepEqual((await f.read()).Branches.map(x => x.Id), ['main', 'east-end', 'west-end']);
  assert.equal((await f.add('east end')).created, false);
  assert.equal(f.writes.length, 2);
});

test('creating a branch preserves legacy rows, metadata, active branch and staff scope', async () => {
  const existing = ['Main Branch', { Id: 'north', Name: 'North Centre', extra: '0007' }];
  const f = fixture({ Branches: existing, ActiveBranchId: 'north', __updateTime: 'start' });
  const result = await f.add('South Centre');
  assert.deepEqual(result.branch, { id: 'south-centre', name: 'South Centre' });
  const saved = await f.read();
  assert.deepEqual(saved.Branches.slice(0, 2), existing);
  assert.equal(saved.ActiveBranchId, 'north');
  const structure = normalizeSchoolStructure(saved);
  assert.equal(applyStaffBranchContext({ branchAccess: 'all' }, 'south-centre', structure).branchId, 'south-centre');
  assert.throws(() => applyStaffBranchContext({ branchAccess: 'selected', assignedBranchIds: ['north'] }, 'south-centre', structure), { status: 403 });
  await assert.rejects(f.add('North'), { status: 409 });
  await assert.rejects(f.add('South-Centre'), { status: 409 });
  for (const invalid of ['', '   ', 'All', '..', '__reserved__', 'a'.repeat(161), {}]) await assert.rejects(f.add(invalid), { status: 400 });
  assert.equal(f.writes.length, 1);
});
