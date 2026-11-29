import test from 'node:test';
import assert from 'node:assert/strict';
import { salesCounter } from '../functions/lib/sales-counter.js';

test('cash handover counts only own paid counter receipts and cannot remit the same receipts twice',async()=>{
  const user={username:'sales1',role:'Sales Personnel',edition:'organization',branchId:'main',allowedSections:['organizationStore']};
  const body={action:'cashSummary',section:'organizationStore',from:'2026-11-23',to:'2026-11-29'};
  const sale={BranchId:'main',SaleType:body.section,OrganisationEdition:'organization',Amount:100,Status:'Paid',PaymentStatus:'Paid',PaymentMethod:'Cash',RecordedByUsername:'sales1'};
  const rows=[{}, {RecordedByUsername:null,CounterSale:true,RecordedBy:'sales1',Amount:10.25},{CashHandoverId:'old'},
    {BranchId:'other'},{RecordedByUsername:'sales2'},{PaymentMethod:'Bank Transfer'},{PaymentMethod:'POS / Card'},
    {CheckoutSource:'Public Store'},{VoidedAt:'today'},{PaymentStatus:'Pending'}]
    .map((extra,index)=>({...sale,...extra,__id:String(index),__updateTime:'1'}));
  let batches=0;
  const io={queryCollectionPages:async(env,collection,options)=>{
    assert.equal(options.filters[0].value,'2026-11-22T23:00:00.000Z');
    assert.equal(options.filters[1].value,'2026-11-29T23:00:00.000Z');
    return rows;
  },batchCommitDocuments:async(env,writes)=>{
    assert.equal(writes.length,3);
    assert.equal(writes[0].data.Amount,110.25);
    for (const w of writes.slice(1)) {
      assert.equal(w.updateTime,'1');
      assert.deepEqual(w.updateMask,['CashHandoverId']);
      Object.assign(rows[Number(w.documentId)],w.data);
    }
    batches++;
  }};
  const run=(extra={},staff=user)=>salesCounter({},staff,{...body,...extra},io);
  const view=await run();
  assert.equal(view.collected,210.25);
  assert.equal(view.remitted,100);
  const submit={action:'remitCash',amount:110.25,recipient:'Cash office',snapshot:view.snapshot};
  await assert.rejects(run(submit,{...user,subscriptionReadOnly:true}));
  await assert.rejects(run({...submit,amount:111}));
  await assert.rejects(run({...submit,snapshot:'stale'}));
  assert.equal((await run(submit)).outstanding,0);
  await assert.rejects(run(submit));
  assert.equal((await run()).remitted,210.25);
  assert.equal(batches,1);
});
