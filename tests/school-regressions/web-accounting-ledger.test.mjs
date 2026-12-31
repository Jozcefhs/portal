import test from 'node:test';
import '../staff-ledger.test.mjs';

test('Accounts opens all ledger views, pages audit and reviews a balanced journal before a single submission on phone, tablet and desktop',async()=>{
  await import('../../scripts/check-ledger-layout.mjs');
});
