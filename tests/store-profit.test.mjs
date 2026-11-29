import test from 'node:test';
import assert from 'node:assert/strict';
import { receivedCost, saleCostWrites } from '../functions/lib/store-cost.js';
import { summarizeProfit, loadStoreProfit } from '../functions/lib/store-profit.js';

const sale = {SaleNo:'S1',OrganisationEdition:'organization',BranchId:'main',SaleType:'organizationStore',
  Items:[{InventoryDocumentId:'a',ItemName:'Cable',ItemCode:'A',Quantity:2.5,Amount:250}]};
const chart = [{Code:'4120',Type:'Revenue'},{Code:'6060',Type:'Expense'},{Code:'1110',Type:'Asset'}];
const journals=[{Status:'Posted',SourceId:'S1',Lines:[{AccountCode:'4120',Credit:250},{AccountCode:'1110',Debit:250}]},
  {Status:'Posted',Lines:[{AccountCode:'6060',Debit:10}]},{Status:'Draft',Lines:[{AccountCode:'6060',Debit:30}]}];

test('supplier receipt, existing stock and transfers blend costs by the stock unit',()=>{
  assert.equal(receivedCost(10,20,2,80),30);
  assert.equal(receivedCost(0,null,10,0),0);
  assert.equal(receivedCost(10,null,2,80),null);
});
test('trade issue freezes cost once and later collections do not count as revenue',async()=>{
  const item={__id:'a',InventoryUnitCost:60};
  const [write]=await saleCostWrites({},sale,[item]);
  item.InventoryUnitCost=200;
  assert.equal(write.exists,false);
  assert.equal(write.documentId,'S1');
  const report=summarizeProfit([sale],[write.data],[...journals,{Status:'Posted',Lines:[{AccountCode:'1110',Credit:250}]}],chart);
  assert.equal(report.items[0].gross,100);
  assert.equal(report.net,90);
  assert.equal(sale.Items[0].UnitCost,undefined);
  const cogs={Code:'5050',Name:'Cost of goods sold',Type:'Expense'};
  const result = amount=>summarizeProfit([sale],[write.data],[...journals,{Status:'Posted',Lines:[{AccountCode:'5050',Debit:amount}]}],[...chart,cogs]);
  assert.equal(result(150).net,90);
  assert.equal(result(100).net,null);
});
test('legacy transfer can use its opening cost only within the same branch; missing is distinct from zero',async()=>{
  const item={__id:'a',ProcurementItemId:'p'};
  for(const [branch,cost,expected] of [['main',0,240],['other',10,null],['main','',null]]) {
    const [w]=await saleCostWrites({},sale,[item],async()=>[{__id:'p',BranchId:branch,OrganisationEdition:'organization',OpeningUnitCost:cost}]);
    assert.equal(summarizeProfit([sale],[w.data],journals,chart).net,expected);
  }
  assert.equal(summarizeProfit([sale],[],journals,chart).items[0].gross,null);
  assert.equal(summarizeProfit([sale],[{SaleNo:'S1',Lines:[{...sale.Items[0],Cost:''}]}],journals,chart).net,null);
});
test('profit reporting rejects sales personnel before loading financial data',async()=>{
  await assert.rejects(loadStoreProfit({}, {role:'Sales Personnel',edition:'organization',allowedSections:['organizationStore']},{}),{status:403});
});
