import test from 'node:test';
import assert from 'node:assert/strict';
import { storeLocationFields, storeLocationLabel } from '../functions/lib/store-location.js';
import { salesCounter } from '../functions/lib/sales-counter.js';
import { rolesForEdition, withRequiredRoleModules, explicitModulesForUser } from '../functions/lib/role-module-access.js';
import { sectionAccessFor } from '../functions/lib/staff-auth.js';
const user={role:'Sales Personnel',username:'staff',edition:'organization',branchId:'main',allowedSections:['organizationStore','restaurant']};
const paid={__id:'Q1',__updateTime:'v1',SaleNo:'Q1',BranchId:'main',OrganisationEdition:'organization',SaleType:'organizationStore',
  CheckoutSource:'Public Store',PaymentStatus:'Paid',Status:'Paid',InventoryStatus:'Deducted',PaymentReference:'PAY1',CustomerName:'Demo Buyer',Items:[{ItemName:'Wire',Quantity:2}],Amount:100};
function fixture(row={...paid}) {
  const writes=[];
  const io={getDocument:async(_,p,id)=>id===row.__id?{...row}:null,queryCollection:async(_,p,q)=>q.filters[0].value===row.PaymentReference?[{...row}]:[],
    batchCommitDocuments:async(_,batch)=>{assert.equal(batch.length,1);const w=batch[0];assert.equal(w.collectionPath,'organizationCommerceSales');assert.equal(w.updateTime,row.__updateTime);
      assert.deepEqual(w.updateMask,['IssuedAt','IssuedBy']);Object.assign(row,w.data,{__updateTime:'v2'});writes.push(w);}};
  const act=(action,extra={},staff=user)=>salesCounter({},staff,{section:'organizationStore',action,Reference:'PAY1',SaleNo:'Q1',...extra},io);
  return {act,writes,io};
}
test('Sales Personnel is a fixed Other Organisation role limited to subscribed counters',()=>{
  assert.ok(rolesForEdition('organization').includes(user.role));
  assert.ok(!rolesForEdition('school').includes(user.role));assert.ok(!rolesForEdition('faith').includes(user.role));
  assert.deepEqual(withRequiredRoleModules(user.role,['staffUsers','procurement'],'organization'),user.allowedSections);
  assert.deepEqual(explicitModulesForUser(null,{...user,tabAccess:['restaurant','staffUsers']},'organization'),[]);
  const access=sectionAccessFor({...user,approvalEnabled:true,tabAccess:['staffUsers','procurement']},{Edition:'organization',FeatureFlags:{organizationStore:true,restaurant:false}});
  assert.ok(!access.allowedSections.some(s=>['financeRequests','staffUsers','vendorSettlements','restaurant'].includes(s)));
});
test('paid QR lookup and handover use the existing receipt without another sale, charge or stock movement',async()=>{
  const f=fixture();
  assert.equal((await f.act('lookup')).sale.Items[0].Quantity,2);assert.equal(f.writes.length,0);
  assert.equal((await f.act('issue',{Reference:'Q1',BuyerConfirmation:'  Demo   BUYER '})).sale.IssuedBy,'staff');
  assert.equal((await f.act('issue')).alreadyIssued,true);assert.equal(f.writes.length,1);
});
test('retail collection list scopes reads, pages past collected orders, and returns only pickup details',async()=>{
  const f=fixture();
  const rows=Array.from({length:51},(_,i)=>({...paid,__id:'id'+i,SaleNo:'id'+i,IssuedAt:'already collected'}));
  rows[0]={...paid,CustomerEmail:'private@example.test',CustomerPhone:'private',PaidAt:'2026-11-29'};
  rows[1]={...paid,BranchId:'other'};
  rows[2]={...paid,RefundedAt:'today'};
  rows[3]={...paid,CheckoutSource:'Staff Point of Sale'};
  rows[4]={...paid,InventoryStatus:'Pending Payment'};
  rows[5]={...paid,PaymentStatus:'Pending'};
  rows[50]={...paid,__id:'id50',SaleNo:'id50'};
  f.io.queryCollection=async(_,collection,options)=>{
    assert.equal(collection,'organizationCommerceSales');
    assert.equal(options.filters.find(v=>v.field==='BranchId').value,'main');
    assert.equal(options.limit,51);
    if(options.startAfterName) {assert.ok(options.startAfterName.endsWith('/id49')); return rows.slice(50);}
    return rows;
  };
  const page=await f.act('listCollections',{}, {...user,subscriptionReadOnly:true});
  assert.deepEqual(page.orders,[{SaleNo:'Q1',CustomerName:'Demo Buyer',PaidAt:'2026-11-29',Amount:100}]);
  assert.equal(page.nextCursor,'id49');
  const last=await f.act('listCollections',{cursor:page.nextCursor});
  assert.equal(last.orders[0].SaleNo,'id50');assert.equal(last.nextCursor,'');
  await assert.rejects(f.act('listCollections',{section:'restaurant'}),{status:403});
  await assert.rejects(f.act('listCollections',{cursor:'other/path'}),{status:400});
  assert.equal(f.writes.length,0);
});
test('handover accepts the recorded buyer ID or short receipt confirmation and rejects a mismatch',async()=>{
  for(const proof of ['member-29','ABC123','998877']) {
    const f=fixture({...paid,__id:'order-abc123',SaleNo:'order-abc123',CustomerRef:'MEMBER-29',PaymentReference:'PAY-998877'});
    const args={Reference:'order-abc123',SaleNo:'order-abc123'};
    for(const BuyerConfirmation of ['', 'different buyer']) await assert.rejects(f.act('issue',{...args,BuyerConfirmation}),{status:400});
    assert.equal(f.writes.length,0);
    await f.act('issue',{...args,BuyerConfirmation:proof});
    assert.equal(f.writes.length,1);
    assert.equal((await f.act('lookup',args)).alreadyIssued,true);
  }
});
test('only verified paid public orders with deducted stock in the current branch can be issued',async()=>{
  for(const fields of [{BranchId:'west'},{PaymentStatus:'Pending'},{InventoryStatus:'Review Required'},{CheckoutSource:'Staff Point of Sale'},{Status:'Refunded'},{OrganisationEdition:'faith'},{SaleType:'restaurant'}]) {
    const f=fixture({...paid,...fields});await assert.rejects(f.act('issue'));assert.equal(f.writes.length,0);
  }
  const f=fixture();await assert.rejects(f.act('issue',{SaleNo:'different'}));await assert.rejects(f.act('issue',{},{...user,subscriptionReadOnly:true}));
  for(const action of ['saveitem','updateorder','quote','replace','payment','approvetransfer']) await assert.rejects(f.act(action));
  assert.equal(f.writes.length,0);
});
test('ordinary counter sale uses server pricing and strips management or payment-status fields',async()=>{
  const f=fixture();
  f.io.recordManualOrganizationCommerceSale=async(_,section,payload)=>{
    assert.equal(section,'organizationStore');assert.equal(payload.PaymentMethod,'Cash');
    for(const field of ['CheckoutSource','PaymentStatus','CollectionMode','ExpectedAmount','SaleDate'])assert.ok(!(field in payload));
    return {sale:{...paid,SaleNo:payload.SaleRequestId}};
  };
  const payload={RequestId:crypto.randomUUID(),Method:'Cash',Items:[{InventoryDocumentId:'wire',Quantity:1}],CheckoutSource:'Public Store',PaymentStatus:'Paid'};
  assert.match((await f.act('sell',payload)).sale.SaleNo,/^POS-/);
  await assert.rejects(f.act('sell',{...payload,Method:'Credit'}));
});

test('POS sales require a terminal reference and keep the method and reference on both receipt paths', async () => {
  const f=fixture();
  const Method='POS / Card', Reference='TERM-0042';
  const payload={RequestId:crypto.randomUUID(),Method,Reference,Items:[{InventoryDocumentId:'wire',Quantity:1}]};
  const receiptFields={PaymentMethod:Method,PaymentReference:Reference};
  f.io.recordManualOrganizationCommerceSale=async(_,section,sale)=>{
    assert.equal(sale.PaymentMethod,Method);
    assert.equal(sale.PaymentReference,Reference);
    return {sale:{...paid,...receiptFields}};
  };
  f.io.tradeCounter=async(_,staff,sale)=>{
    assert.equal(sale.Method,Method);
    assert.equal(sale.Reference,Reference);
    return {quote:{...paid,...receiptFields}};
  };
  for(const SpecialItems of [false,true]) {
    await assert.rejects(f.act('sell',{...payload,SpecialItems,Reference:' '}),{status:400});
    const {sale}=await f.act('sell',{...payload,SpecialItems});
    assert.equal(sale.PaymentMethod,Method);
    assert.equal(sale.PaymentReference,Reference);
  }
});

test('optional locations can be entered, moved, independently cleared or omitted by an older client', () => {
  const item = { ...storeLocationFields({ StoreArea: ' Cable aisle ', ShelfBin: ' Rack 3 ' }) };
  assert.equal(storeLocationLabel(item), 'Cable aisle / Rack 3');
  Object.assign(item, storeLocationFields({ Price: 75 }));
  assert.equal(storeLocationLabel(item), 'Cable aisle / Rack 3');
  Object.assign(item, storeLocationFields({ StoreArea: '', ShelfBin: 'Shelf 4' }));
  assert.equal(storeLocationLabel(item), 'Shelf 4');
  assert.equal(storeLocationLabel({}), '');
  assert.throws(() => storeLocationFields({ StoreArea: 'x'.repeat(81) }), { status: 400 });
});

test('QR lookup shows current branch locations even after sell-out and never copies them onto the sale', async () => {
  const references = ['wire', 'wire', 'retired', 'elsewhere', 'other-edition'];
  const order = { ...paid, Items: references.map(id => ({ ItemName: 'Wire', InventoryDocumentId: id })) };
  const original = structuredClone(order);
  const f = fixture(order);
  let reads = 0;
  f.io.getDocuments = async (_, path, ids) => {
    reads++;
    assert.equal(path, 'storeItems');
    assert.deepEqual(ids, [...new Set(references)]);
    return [ { __id: 'wire', BranchId: 'main', StoreType: 'Organisation Store', ShelfBin: 'B4', Quantity: 0 }, null,
      { __id: 'elsewhere', BranchId: 'west', StoreType: 'Organisation Store', ShelfBin: 'Hidden' },
      { __id: 'other-edition', BranchId: 'main', StoreType: 'Organisation Store', OrganisationEdition: 'faith', ShelfBin: 'Hidden' }];
  };
  const result = await f.act('lookup');
  assert.deepEqual(result.sale.Items.map(line => line.StoreLocation), ['B4', 'B4', '', '', '']);
  assert.deepEqual(order, original);
  assert.equal(f.writes.length, 0);
  await f.act('issue',{BuyerConfirmation:'Demo Buyer'});
  await f.act('lookup');
  assert.equal(reads, 1);
});

test('quantity limits use received stock less the cart in equivalent units', async () => {
  const {remainingSaleLimit} = await import('../js/sales-counter.js');
  const item = {AvailableQuantity:5, CoilMetres:2};
  assert.equal(remainingSaleLimit(item,null,'piece').limit,5);
  assert.equal(remainingSaleLimit(item,{Quantity:3,Unit:'piece'},'piece').limit,2);
  assert.equal(remainingSaleLimit(item,{Quantity:5,Unit:'piece'},'piece').limit,0);
  assert.equal(remainingSaleLimit(item,{Quantity:2,Unit:'yard'},'metre').limit,3.1712);
  assert.equal(remainingSaleLimit(item,{Quantity:1,Unit:'coil'},'coil').limit,1);
});
