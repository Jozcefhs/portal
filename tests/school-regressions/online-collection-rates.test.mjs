import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGatewayCollectionsReport} from '../../functions/api/backend.js';
import {allocateCurrencySettlement} from '../../functions/lib/church-donation-management.js';

test('Online collections leaves USD pending until manual bank settlement, then shows the allocated gross naira amount',()=>{
 const receipts=['A','B'].map((DonationId,i)=>Object.freeze({DonationId,Amount:i?50:100,Currency:'USD',Status:'Paid',PaymentMethod:'Card',ConversionStatus:'Awaiting Rate'}));
 const report=donations=>buildGatewayCollectionsReport([],[],{},[],donations);
 const before=report(receipts);
 assert.equal(before.onlineTransactions.length,2);
 for(const row of before.onlineTransactions){
  assert.equal(row.ExchangeRate,undefined);
  assert.equal(row.NairaEquivalent,undefined);
 }
 const batch=allocateCurrencySettlement(receipts,240000,3000);
 const after=report(receipts.map((r,i)=>({...r,...batch.allocations[i],ConversionMode:'BATCH_SETTLEMENT',ExchangeRate:batch.rate,BaseCurrency:'NGN',ConversionStatus:'Converted'})));
 assert.deepEqual(after.summary,before.summary);
 assert.deepEqual(after.onlineTransactions.map(r=>[r.GrossCollection,r.ExchangeRate,r.NairaEquivalent]),[[100,1600,160000],[50,1600,80000]]);
 const record={...receipts[0],Amount:400,BaseAmount:544000,ExchangeRate:1360,ConversionStatus:'Converted'};
 assert.equal(report([record]).onlineTransactions[0].NairaEquivalent,544000);
 for(const patch of [{Currency:'NGN'},{BaseCurrency:'EUR'},{BaseAmount:null},{ConversionStatus:'Awaiting Rate'},{ExchangeRate:0}]){
  assert.equal(report([{...record,...patch}]).onlineTransactions[0].NairaEquivalent,undefined);
 }
});
