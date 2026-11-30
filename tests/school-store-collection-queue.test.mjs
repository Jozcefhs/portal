import assert from 'node:assert/strict';
import test from 'node:test';
import { schoolOrderInCollectionView } from '../functions/api/staff-stores.js';

test('an old purchase stays visible until collected, even with a later range selected', () => {
  const order = { CreatedAt: '2026-09-01T08:00:00Z' };
  const november = { fromDate: '2026-11-01', toDate: '2026-11-30' };
  for (const Status of [undefined, 'Paid - Awaiting Collection', 'Ready for Collection']) {
    assert.equal(schoolOrderInCollectionView({ ...order, Status }), true);
    assert.equal(schoolOrderInCollectionView({ ...order, Status }, november), true);
  }
  order.Status = 'Collected';
  assert.equal(schoolOrderInCollectionView(order), false);
  assert.equal(schoolOrderInCollectionView(order, november), false);
  assert.equal(schoolOrderInCollectionView(order, { fromDate: '2026-09-01', toDate: '2026-09-01' }), true);
});
