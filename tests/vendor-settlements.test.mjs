import test from 'node:test';
import { accountingSettingRows } from '../functions/lib/accounting-reference-cache.js';
import { saleCostWrites } from '../functions/lib/store-cost.js';
import assert from 'node:assert/strict';
import vm from './helpers/module-policy-vm.mjs';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import * as rules from '../functions/lib/vendor-settlement-rules.js';
import { readVendorRows, readVendorInventory, readVendorRequests } from '../functions/lib/vendor-read-scope.js';
import { organisationSalesEnabled } from '../functions/lib/vendor-store-policy.js';
import { buildWalletPurchaseAccountingJournal } from '../functions/api/backend.js';
import { objectToFirestoreFields, firestoreDocumentToObject } from '../functions/lib/firestore.js';
import { inventoryQuantityNumber, procurementMovementBalance } from '../functions/lib/procurement-inventory-guard.js';

const withoutImports = source => source.replace(/^import[\s\S]*?from '[^']+';\r?\n/gm,'').replace(/export /g,'');
const staffLookupSource = withoutImports(await readFile(new URL('../functions/lib/staff-auth.js',import.meta.url),'utf8'));
const policySource = withoutImports(await readFile(new URL('../functions/lib/vendor-store-policy.js',import.meta.url),'utf8'));
const accessSource = withoutImports(await readFile(new URL('../functions/lib/vendor-sales-access.js',import.meta.url),'utf8'));
const historySource = withoutImports(await readFile(new URL('../functions/lib/vendor-sales-history.js',import.meta.url),'utf8'));
const posSource = withoutImports(await readFile(new URL('../functions/lib/vendor-sales.js',import.meta.url),'utf8'))
  .replace(/const \{getWalletCardAccount\} = await import\('[^']+'\);/g,'')
  .replace(/const \{recordWalletPurchase\} = await import\('[^']+'\);/g,'');
const backendSource = await readFile(new URL('../functions/api/backend.js',import.meta.url),'utf8');
const walletSource = backendSource.slice(backendSource.indexOf('export async function recordWalletPurchase('),backendSource.indexOf('export function buildCreditActionAccountingJournal('))
  .replace('export ','').replace(/const \{ assertVendorSaleReplay \} = await import\('[^']+'\);/g,'');
import { handleProductImport } from '../functions/lib/vendor-product-import.js';
import { handleCardRefundBatch, CARD_REFUND_CAMPAIGN } from '../functions/lib/card-refund-batch.js';
import * as productManagement from '../functions/lib/vendor-product-management.js';
import { checkRouteAmount, approvalDecisionFields, assertRequisitionTransition, withApprovalRoute, requisitionPendingTransition, approvalFlowLabel, requisitionCapabilities, hasPrincipalApprovalGrant } from '../functions/lib/requisition-workflow.js';
import { assertFinanceRoleLimit } from '../functions/lib/accounting-mutation-guards.js';
import { vendorRequestPrintReport } from '../functions/lib/vendor-request-print.js';
import { validateRequisitionPosting } from '../functions/lib/requisition-posting.js';
import { accountingChartChoicesForEdition } from '../functions/lib/accounting-edition-scope.js';
import { allowedSectionsFor } from '../functions/lib/staff-auth.js';
import { rolesForEdition } from '../functions/lib/role-module-access.js';

globalThis.crypto ||= webcrypto;
const source = (await readFile(new URL('../functions/lib/vendor-settlements.js', import.meta.url),'utf8'))
  .replace(/^import[\s\S]*?from '[^']+';\r?\n/gm,'').replace(/export /g,'');
const timestamp = '2026-10-08T09:00:00.000Z';
test('principal final approval respects earlier stages, grant limits and Accounts-only payment', async () => {
  const f=fixture(); await f.sale(); await f.request();
  const principal={...user,role:'Principal',username:'principal',approvalEnabled:true,approvalMaxAmount:100,approvalAccounts:['2000'],vendorSettlementApprovalOnly:true};
  let sequence=0;
  const decide=(actor=principal,extra={})=>{const r=f.get('vendorSettlementRequests','VREQ-claim1');return f.run('decision',{
    SettlementId:r.SettlementId,RequestId:`principal-${++sequence}`,Status:'Approved',RecordVersion:r.__updateTime,
    approvalPassword:'test-confirmation',...extra},actor);};
  const boot=await f.run('bootstrap',{},principal);
  assert.equal(boot.requests.length,1); assert.equal(boot.capabilities.approve,true);
  for(const cap of ['pay','confirm','review','operate','products','manage']) assert.equal(boot.capabilities[cap],false,cap);
  await assert.rejects(decide(),/Only Accounts Officer/);
  await f.decision('Accounts Confirmed','Accounts Officer'); await assert.rejects(decide(),/Only Admin/);
  await f.decision('Admin Reviewed','Admin'); const before=f.commits.length;
  for(const actor of [{...principal,approvalEnabled:false},{...principal,approvalMaxAmount:99},{...principal,approvalAccounts:['6090']}]) {
    await assert.rejects(decide(actor),e=>e.status===403);
  }
  await assert.rejects(decide(principal,{Status:'Cancelled'}),/final approval or rejection/);
  await assert.rejects(decide(principal,{RecordVersion:'stale'}),/changed/);
  await assert.rejects(f.run('pay',{},principal),/reviewing and approving/);
  await assert.rejects(f.run('saveProduct',{},principal),/reviewing and approving/);
  assert.equal(f.commits.length,before);
  const balances=structuredClone(f.get('vendorBalances','v1'));
  await decide(principal,{AmountCents:1,PayableAccount:'6090'});
  const saved=f.get('vendorSettlementRequests','VREQ-claim1');
  assert.equal(saved.Status,'Approved'); assert.equal(saved.FinalApprovedRole,'Principal'); assert.equal(saved.AmountCents,10000);
  assert.equal(saved.PaidCents,0); assert.equal(saved.History.at(-1).Username,'principal');
  assert.deepEqual(f.get('vendorBalances','v1'),balances);
  assert.equal(f.list('vendorSettlementPayments').length,0);
  assert.ok(!f.commits.at(-1).some(w=>['accountingJournals','payments','vendorBalances'].includes(w.collectionPath)));
});

test('principal vendor approval enforces saved role policy and all allocated payable accounts',async()=>{
  const f=fixture(); await f.sale(); await f.request(); await f.decision('Accounts Confirmed','Accounts Officer'); await f.decision('Admin Reviewed','Admin');
  const principal={...user,role:'Principal',username:'principal',approvalEnabled:true,approvalMaxAmount:200,approvalAccounts:['2000']};
  const decide=()=>{const r=f.get('vendorSettlementRequests','VREQ-claim1');return f.run('decision',{SettlementId:r.SettlementId,RequestId:'limited',Status:'Approved',RecordVersion:r.__updateTime,approvalPassword:'test-confirmation'},principal);};
  f.put('accountingApprovalLimits','principal',{Role:'Principal',TransactionType:'Vendor Payment Request',MaxAmount:50,Active:'YES'});
  await assert.rejects(decide(),/configured approval limit/);
  f.put('accountingApprovalLimits','principal',{Role:'Principal',TransactionType:'Vendor Payment Request',MaxAmount:200,Active:'YES'});
  const r=f.get('vendorSettlementRequests','VREQ-claim1');
  f.put('vendorSettlementRequests',r.SettlementId,{...r,Allocations:r.Allocations.map(a=>({...a,PayableAccount:'2100'}))});
  await assert.rejects(decide(),/account code/);
  assert.equal(f.get('vendorSettlementRequests',r.SettlementId).Status,'Admin Reviewed');
});
test('card refund routes enforce feature flags, subscription, role and branch before mutation', async () => {
  const c = CARD_REFUND_CAMPAIGN;
  for (const flag of ['vendorSettlements','accounting','approvals']) {
    const f=fixture([], {featureFlags:{[flag]:false}});
    await assert.rejects(f.run('previewCardRefundBatch',{VendorId:c.VendorId}),/must be enabled/);
    assert.equal(f.commits.length,0);
  }
  const f=fixture([['commerceVendors',c.VendorId,vendor(c.VendorId)]]);
  await assert.rejects(f.run('approveCardRefundBatch',{VendorId:c.VendorId},{...user,subscriptionReadOnly:true}),/read-only/);
  await assert.rejects(f.run('approveCardRefundBatch',{VendorId:c.VendorId},{...user,role:'Super Admin'}),/Accounts Officer/);
  await assert.rejects(f.run('postCardRefundBatch',{VendorId:c.VendorId},{...user,role:'Tuck Shop User'}),/Accounts Officer/);
  await assert.rejects(f.run('previewCardRefundBatch',{VendorId:c.VendorId},{...user,branchId:'other'}),/unavailable/);
  assert.equal(f.commits.length,0);
});
const matchesFilter = (row, f) => f.op === 'in' ? f.value.includes(row[f.field]) : f.op === '>=' ? row[f.field] >= f.value : f.op === '<=' ? row[f.field] <= f.value : row[f.field] === f.value;
const scope = { ScopeKey:'school--main', BranchId:'main', OrganisationEdition:'school', SchoolSection:'Secondary' };
const user = { username:'accounts', role:'Accounts Officer', branchId:'main', edition:'school', allowedSections:['vendorSettlements'], schoolSectionAccess:'All' };
const vendor = (id = 'v1', extra = {}) => ({ ...scope, VendorId:id, Name:`Vendor ${id}`, Active:'YES', BankName:'Test bank',
  BankAccountName:'Vendor name', BankAccountNumber:'1234567890', BankDetailsVersion:'bank1', RuleHistory:[], ...extra });
const settings = { ...scope, Enabled:true, AccountingConfirmed:true, PayableAccount:'2000', CommissionAccount:'4090', VendorReceivableAccount:'1110', BusinessTimezone:'Africa/Lagos', RuleHistory:[] };
test('large vendor requests reserve and pay all 2,000 sales atomically, with retry and conflict protection',async()=>{
  const f=fixture();
  for(let i=0;i<2000;i++) await f.sale(`large-${i}`,10);
  const before=JSON.stringify([...f.store]); f.conflict();
  await assert.rejects(f.request(20000),{code:'VENDOR_WRITE_CONFLICT'});
  assert.equal(JSON.stringify([...f.store]),before);
  await f.request(20000);
  const request=f.get('vendorSettlementRequests','VREQ-claim1');
  assert.equal(request.Allocations.length,2000); assert.equal(request.Snapshot.length,0);
  assert.equal(request.SnapshotCount,2000); assert.equal(request.SnapshotChunkIds.length,20);
  const detail = await f.run('requestReport',{SettlementId:request.SettlementId});
  assert.equal(detail.request.PrintReport.rows.length,2000); assert.equal(detail.request.PrintReport.total.Claimed,20000);
  const snapshotBefore = JSON.stringify(f.list('vendorSettlementSnapshots'));
  const assertAtomicSize = writes => {
    const encoded = writes.map(w => ({update:{name:`projects/test/databases/(default)/documents/${w.collectionPath}/${w.documentId}`,fields:objectToFirestoreFields(w.data)},currentDocument:w.updateTime?{updateTime:w.updateTime}:{exists:false}}));
    for(const item of encoded) assert.ok(Buffer.byteLength(JSON.stringify(item.update)) < 900 * 1024, 'Each document fits the guarded size limit');
    assert.ok(Buffer.byteLength(JSON.stringify({writes:encoded})) < 8 * 1024 * 1024, 'The complete reservation/payment fits one atomic commit');
  };
  assertAtomicSize(f.commits.at(-1));
  assert.equal(request.AmountCents,2000000); assert.equal(f.commits.at(-1).length,2024);
  assert.equal(f.get('vendorBalances','v1').ReservedCents,2000000);
  const reserved=JSON.stringify([...f.store]); await f.request(20000);
  assert.equal(JSON.stringify([...f.store]),reserved);
  await f.approve(); await f.pay(20000);
  assertAtomicSize(f.commits.at(-1));
  assert.equal(f.commits.at(-1).length,2006);
  assert.equal(f.get('vendorBalances','v1').ReservedCents,0);
  assert.equal(f.get('vendorBalances','v1').PaidCents,2000000);
  assert.equal(f.list('vendorClaimLots').reduce((sum,lot)=>sum+lot.PaidCents,0),2000000);
  const paid=JSON.stringify([...f.store]); await f.pay(20000);
  assert.equal(JSON.stringify([...f.store]),paid);
  assert.equal(JSON.stringify(f.list('vendorSettlementSnapshots')),snapshotBefore);
});

test('large vendor request cancellation releases every reservation without paying',async()=>{
  const f=fixture(); for(let i=0;i<2000;i++) await f.sale(`cancel-${i}`,1);
  await f.request(2000); f.queryReads.length=0;
  await f.decision('Cancelled','Accounts Officer');
  assert.equal(f.queryReads.filter(row=>row.collection==='vendorClaimLots').length,0,'a clean cancellation reads only its allocated lots');
  assert.equal(f.commits.at(-1).length,2004);
  assert.equal(f.get('vendorBalances','v1').ReservedCents,0);
  assert.equal(f.list('vendorClaimLots').reduce((sum,lot)=>sum+lot.ReservedCents,0),0);
  assert.equal(f.list('vendorSettlementPayments').length,0);
});
const chart = [['1010','Asset'],['1020','Asset'],['1030','Asset'],['1110','Asset'],['2000','Liability'],['2100','Liability'],['2200','Liability'],['4090','Revenue'],['4040','Revenue'],['4120','Revenue'],['4130','Revenue'],['6060','Expense'],['3000','Equity']].map(([Code,Type]) => ({Code,Name:Code,Type,Active:'YES'}));
function fixture(initial = [], options = {}) {
  const store = new Map(), commits = []; let version = 0, forcedConflict = false;
  let currentChart = options.chart || chart;
  let featureFlags = { vendorSettlements:true, accounting:true, approvals:true, ...options.featureFlags };
  const accessReads = [];
  const chartReads = [], queryReads = [], batchReads = [];
  const put = (collection,id,row) => store.set(`${collection}/${id}`, {
    ...(options.firestoreRoundTrip ? firestoreDocumentToObject({fields:objectToFirestoreFields(row)}) : structuredClone(row)),
    __id:id, __updateTime:`r${++version}` });
  put('settings','vendor-settlement-school--main',settings); put('commerceVendors','v1',vendor());
  for (const [collection,id,row] of initial) put(collection,id,row);
  const get = (collection,id) => store.get(`${collection}/${id}`);
  const list = collection => [...store.entries()].filter(([key]) => key.startsWith(`${collection}/`)).map(([,row]) => structuredClone(row));
  // Use the real canonical/sign-in lookup contract. A mock that accepts both
  // identities in findStaffUserRecord hides changed-login registration failures.
  const staffLookups = vm.runInNewContext(`${staffLookupSource}\n({ findStaffUserRecord, findStaffLoginRecord })`, {
    TextEncoder,
    getDocument:async (_env,c,id) => structuredClone(get(c,id) || null),
    listCollection:async (_env,c) => list(c),
    findOneByField:async (_env,c,field,value) => list(c).find(row => row[field] === value) || null,
    patchDocumentFields:async (_env,c,id,fields) => put(c,id,{...get(c,id),...fields})
  });
  const commit = async (_env,writes) => {
    if (forcedConflict) { forcedConflict = false; throw Object.assign(new Error('Conflict'),{status:409}); }
    assert.equal(new Set(writes.map(w => `${w.collectionPath}/${w.documentId}`)).size,writes.length,'No duplicate document mutations in a commit');
    for (const w of writes) {
      const previous = get(w.collectionPath,w.documentId);
      if (w.exists === false && previous || w.updateTime && previous?.__updateTime !== w.updateTime) throw Object.assign(new Error('Conflict'),{status:409});
    }
    commits.push(structuredClone(writes)); for (const w of writes) put(w.collectionPath,w.documentId,w.data);
  };
  const readDeps = {
    queryCollectionPages: async (_env,c,opts) => {
      const result = list(c).filter(row => opts.filters.every(f => matchesFilter(row,f)));
      queryReads.push({ collection:c, ...structuredClone(opts), returnedRows:result.length });
      return result;
    },
    listBranchCollection: async (_env,c,branch,opts = {}) => list(c).filter(row => (!row.BranchId || row.BranchId === branch)
      && (opts.filters || []).every(f => f.op === 'in' ? f.value.includes(row[f.field]) : row[f.field] === f.value))
  };
  const functions = vm.runInNewContext(`${source}\n({ handleVendorSettlementAction, prepareVendorSale, snapshotVendorCart, rows })`, {
    ...rules, ...readDeps,
    accountingSettingRows: (env, c, b) => accountingSettingRows(env, c, b, undefined, (_env, path) => list(path)),
    readVendorRows: (env,c,scope,ids) => readVendorRows(env,c,scope,ids,readDeps),
    readVendorRequests: (env,scope,ids,period) => readVendorRequests(env,scope,ids,period,readDeps),
    readVendorInventory: (env,c,branch,ids) => readVendorInventory(env,c,branch,ids,readDeps),
    organisationSalesEnabled, ...productManagement, handleProductImport, handleCardRefundBatch, commitWithReadChecks:commit, crypto:webcrypto, Intl, Date, TextEncoder, console, assertRequisitionTransition, validateRequisitionPosting, accountingChartChoicesForEdition,
    approvalDecisionFields, checkRouteAmount, withApprovalRoute, requisitionPendingTransition, approvalFlowLabel, vendorRequestPrintReport, requisitionCapabilities, hasPrincipalApprovalGrant, assertFinanceRoleLimit,
    approvalSnapshot: async () => options.route || ({ Version: 1, Kind: 'vendor', Stages: [...(options.approvalStages || ['accounts', 'admin-review', 'director'])] }),
    staffAccessFor:async (_env, actor) => { accessReads.push(actor); return { featureFlags }; },
    getDocument:async (_env,c,id) => structuredClone(get(c,id) || null), listCollection:async (_env,c) => c === 'accountingPeriods' ? list(c) : list(c),
    getDocuments:async (_env,c,ids) => { batchReads.push({collection:c,ids:[...ids]}); return ids.map(id => structuredClone(get(c,id) || null)); },
    getAccountingChartRows:async (_env, params) => { chartReads.push(params); return currentChart; }, verifyStaffApprovalPassword:async (_env,username,password) => password === 'test-confirmation',
    findStaffUserRecord:staffLookups.findStaffUserRecord, findStaffLoginRecord:staffLookups.findStaffLoginRecord,
    queryCollectionPages:async (_env,c,opts) => { const meter={collection:c,...structuredClone(opts)};queryReads.push(meter);
      if (options.periodQueryError && opts.cursorField === 'Date') throw options.periodQueryError;
      const result=list(c).filter(row => opts.filters.every(f => matchesFilter(row,f)));meter.returnedRows=result.length;return result; }, batchCommitDocuments:commit
  });
  const run = (action,body = {},actor = user,options = {}) => functions.handleVendorSettlementAction({},actor,{action,...body},options);
  async function sale(id = 'sale1', gross = 100, extra = {}, items = null) {
    const ownerItems = items || [{VendorId:'v1',ItemName:'Water',InventoryDocumentId:'stock1',Quantity:1,UnitPrice:gross,Amount:gross,SchoolSection:'Secondary'}];
    const snapshots = await functions.snapshotVendorCart({},ownerItems,user,timestamp);
    const row = { ...scope, SaleNo:id, Items:snapshots, SaleDate:timestamp, PaidAt:timestamp, PaymentMethod:'Cash', RecordedBy:'cashier', ...extra };
    const journal = { JournalNo:`SYS-COM-${id}`, Date:'2026-10-08', Status:'Posted', Lines:[{AccountCode:'1010',Debit:gross,Credit:0},{AccountCode:'4040',Debit:0,Credit:gross}] };
    const result = await functions.prepareVendorSale({},row,journal); await commit({},result.writes); return result;
  }
  const request = async (amount = 100, id = 'claim1', extra = {}) => run('requestSettlement',{RequestId:id,VendorId:'v1',From:'2026-10-01',To:'2026-10-31',Amount:amount,...extra});
  async function decision(status, assignedRole, requestId = 'claim1') {
    const row = get('vendorSettlementRequests',`VREQ-${requestId}`);
    return run('decision',{SettlementId:row.SettlementId,VendorId:'v1',RequestId:`decision-${status.replaceAll(' ','')}-${requestId}`,Status:status,
      RecordVersion:row.__updateTime,approvalPassword:'test-confirmation',Notes:'Reviewed'}, {...user,role:assignedRole,username:assignedRole});
  }
  const approve = async () => { await decision('Accounts Confirmed','Accounts Officer'); await decision('Admin Reviewed','Admin'); await decision('Approved','Director'); };
const pay = async (amount,id = 'pay1') => { const r = get('vendorSettlementRequests','VREQ-claim1'); return run('pay',{
    SettlementId:r.SettlementId,VendorId:'v1',RequestId:id,RecordVersion:r.__updateTime,Amount:amount,Date:'2026-10-08',
    Reference:'BANK-1',EvidenceReference:'Slip-1',approvalPassword:'test-confirmation'}); };
  const refund = async (value,id = 'refund1',entryId = 'sale1--v1') => run('refund',{VendorId:'v1',EntryId:entryId,Amount:value,RequestId:id,
    Date:'2026-10-08',Reference:'REFUND-1',EvidenceReference:'REFUND-SLIP',Notes:'Returned unopened',approvalPassword:'test-confirmation'});
  return { store,put,get,list,commits,commit,run,sale,request,decision,approve,pay,refund,functions, chartReads, accessReads, queryReads, batchReads,
    setFeatureFlags: flags => { featureFlags = flags; },
    setChart: rows => { currentChart = rows; }, conflict:() => { forcedConflict = true; } };
}

test('custom vendor route signs two levels before a separate Accounts payment',async()=>{
  const f=fixture([],{route:{Version:2,Scope:'main',Name:'Stock',Levels:[
    {number:1,name:'Check',mode:'any',officers:['admin']},
    {number:5,name:'Sign',mode:'any',officers:['director']}
  ]}});
  await f.sale(); await f.request();
  const row=()=>f.get('vendorSettlementRequests','VREQ-claim1');
  await assert.rejects(f.decision('Approved','Director'),e=>e.status===403);
  await f.decision('Submitted','Admin');
  assert.equal(row().Status,'Submitted');
  assert.equal(row().ApprovalDecisions[0].Username,'admin');
  assert.equal((await f.run('bootstrap',{}, {...user,username:'director',role:'Director'})).requests[0].PendingApproval.canAct,true);
  await assert.rejects(f.pay(100),e=>e.status===409);
  await f.decision('Approved','Director');
  assert.equal(row().PaidCents,0);
  assert.equal(row().PaymentStatus,'Awaiting payment');
  await f.pay(100);
  assert.equal(row().PaymentStatus,'Paid');
});

test('active bulk refund hold blocks other refunds, new vendor requests and payment recording', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.approve();
  const balance = f.get('vendorBalances','v1'); f.put('vendorBalances','v1',{...balance,ActiveRefundBatchId:'reviewed-batch'});
  const before = f.commits.length;
  await assert.rejects(f.refund(20),/bulk refund/);
  await assert.rejects(f.request(10,'another-request'),/requires review/);
  await assert.rejects(f.pay(10),/require review/);
  assert.equal(f.commits.length,before);
});
test('all configured vendor paths reach final approval without granting skipped offices authority', async () => {
  for (let mask = 1; mask < 8; mask++) {
    const stages = ['accounts','admin-review','director'].filter((_, i) => mask & (1 << i));
    const f = fixture([], { approvalStages: stages });
    await f.sale(); await f.request();
    for (const stage of stages) {
      const row = f.get('vendorSettlementRequests', 'VREQ-claim1');
      const next = requisitionPendingTransition(row);
      assert.equal(next.stage, stage);
      await assert.rejects(f.decision(next.nextStatus, 'Vendor User'), error => error.status === 403);
      await f.decision(next.nextStatus, (next.roles || [next.role])[0]);
    }
    assert.equal(f.get('vendorSettlementRequests','VREQ-claim1').FinalApprovedStage, stages.at(-1));
    await f.pay(50);
    assert.equal(f.get('vendorSettlementRequests','VREQ-claim1').PaidCents, 5000);
    const bootstrap = await f.run('bootstrap');
    assert.equal(bootstrap.requests[0].PrintReport.total.Claimed, 100);
  }
});

test('integer money, percent validation, full-payment override and prospective rules', () => {
  assert.equal(rules.cents(12.34),1234); assert.throws(() => rules.cents(Infinity));
  for (const value of [-1,101,10.111,NaN]) assert.throws(() => rules.normalizeRule({Mode:'Percentage',Rate:value},timestamp));
  const percent = rules.normalizeRule({Mode:'Percentage',Rate:5.1},timestamp);
  assert.equal(rules.chargeFor(percent,10001),510);
  const full = rules.normalizeRule({Mode:'Full payment'},timestamp,true);
  assert.equal(rules.effectiveRule({RuleHistory:[full]},{RuleHistory:[percent]},timestamp).Mode,'Full payment');
  assert.equal(rules.effectiveRule({RuleHistory:[{...full,EffectiveAt:'2026-11-01T00:00:00.000Z'}]},{RuleHistory:[percent]},timestamp).Mode,'Percentage');
  assert.throws(() => rules.normalizeRule({EffectiveDate:'2026-10-01'},timestamp),/backdated/);
  assert.throws(() => rules.dateOnly('2026-02-30'));
});
test('period boundaries use the business timezone, weekly Monday and fixed-charge cap', () => {
  assert.equal(rules.periodKey({Cycle:'Daily'},'2026-10-08T23:30:00Z'),'2026-10-09');
  assert.equal(rules.periodKey({Cycle:'Weekly'},'2026-10-08T00:00:00Z'),'2026-10-05');
  assert.equal(rules.chargeFor({Mode:'Fixed charge',FixedCents:10000},999),999);
});
test('vendor role is available in every edition and custom modules cannot expand it', () => {
  for (const edition of ['school','faith','organization']) {
    assert.ok(rolesForEdition(edition).includes('Vendor User'));
    assert.deepEqual(allowedSectionsFor({role:'Vendor User',tabAccess:['students','accounts','staffUsers']},null,{edition}),
      ['vendorSettlements',...(edition === 'school' ? ['tuckShop'] : ['organizationStore','restaurant'])]);
  }
});
test('school-owned carts use no vendor reads or extra mutations', async () => {
  const f = fixture([], {featureFlags:{vendorSettlements:false}});
  assert.deepEqual(await f.functions.snapshotVendorCart({},[{ItemName:'School'}],user,timestamp),[{ItemName:'School'}]);
  assert.equal(f.accessReads.length,0);
  const journal = {Lines:[]}; const result = await f.functions.prepareVendorSale({},{Items:[]},journal);
  assert.equal(result.journal,journal); assert.equal(result.writes.length,0);
});

test('new vendor carts require authoritative vendor entitlement and prerequisites for staff and public checkout', async () => {
  const items = [{VendorId:'v1',ItemName:'Water',Quantity:1,Amount:100,SchoolSection:'Secondary'}];
  for (const disabledFeature of ['vendorSettlements','accounting','approvals']) {
    const f = fixture([], {featureFlags:{[disabledFeature]:false}});
    for (const actor of [
      {...user,allowedSections:['tuckShop'],featureFlags:{vendorSettlements:true,accounting:true,approvals:true}},
      {edition:'school',branchId:'main',username:'public-store'}
    ]) {
      await assert.rejects(f.functions.snapshotVendorCart({},items,actor,timestamp), error => error.status === 403);
    }
    assert.equal(f.accessReads.length,2);
    assert.equal(f.commits.length,0);
  }
});

test('enabled vendor plans allow authorized store cashiers and public checkout without settlement management access', async () => {
  const f = fixture();
  const items = [{VendorId:'v1',ItemName:'Water',Quantity:1,Amount:100,SchoolSection:'Secondary'}];
  for (const actor of [
    {...user,allowedSections:['tuckShop']},
    {edition:'school',branchId:'main',username:'public-store'}
  ]) {
    const cart = await f.functions.snapshotVendorCart({},items,actor,timestamp);
    assert.ok(cart[0].VendorRule);
    assert.ok(cart[0].VendorSettings);
  }
  assert.equal(f.commits.length,0);
});

test('the new-cart gate does not recheck entitlement when refunding a paid vendor snapshot', async () => {
  const f = fixture();
  await f.sale();
  const reads = f.accessReads.length;
  f.setFeatureFlags({vendorSettlements:false,accounting:false,approvals:false});
  await f.refund(20);
  assert.equal(f.accessReads.length,reads);
  assert.equal(f.get('vendorBalances','v1').NetCents,8000);
  assert.equal(f.list('vendorEarnings').filter(row => row.Type === 'Sale').length,1);
});
test('confirmed sale creates immutable earnings and the payable, not another expense', async () => {
  const f = fixture(); const result = await f.sale();
  assert.equal(f.get('vendorBalances','v1').NetCents,10000);
  assert.equal(result.journal.Lines.find(l => l.AccountCode === '2000').Credit,100);
  assert.ok(!result.journal.Lines.some(l => l.AccountCode === '4040'));
  await assert.rejects(f.sale(),/Conflict/);
});
test('mixed basket separates vendors; exact stock and immutable ownership remain on each earning', async () => {
  const f = fixture([['commerceVendors','v2',vendor('v2')]]);
  const result = await f.sale('mixed',150,{},[{VendorId:'v1',ItemName:'Water',InventoryDocumentId:'stock1',Quantity:1,Amount:50},{VendorId:'v2',ItemName:'Water',InventoryDocumentId:'stock2',Quantity:2,Amount:100}]);
  assert.equal(result.settlements.length,2); assert.equal(f.get('vendorBalances','v2').NetCents,10000);
  f.put('commerceVendors','v1',vendor('v1',{Name:'New name'}));
  assert.equal(f.get('vendorEarnings','mixed--v1').VendorName,'Vendor v1');
  assert.equal(f.get('vendorEarnings','mixed--v2').Items[0].InventoryDocumentId,'stock2');
});
test('percentage deduction and full override produce balanced journals', async () => {
  const rule = rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp);
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rule]}]]);
  const result = await f.sale(); assert.equal(f.get('vendorBalances','v1').NetCents,9000);
  assert.equal(result.journal.Lines.find(l => l.AccountCode === '4090').Credit,10);
  f.put('commerceVendors','v1',vendor('v1',{RuleHistory:[rules.normalizeRule({Mode:'Full payment'},timestamp,true)]}));
  await f.sale('full'); assert.equal(f.get('vendorBalances','v1').NetCents,19000);
});
test('fixed period charge is taken once across sales and never deducted again on a request', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Fixed charge',FixedAmount:30,Basis:'Per period',Cycle:'Monthly'},timestamp)]}]]);
  await f.sale('sale1',20); await f.sale('sale2',100); await f.request(90);
  assert.equal(f.get('vendorBalances','v1').ChargeCents,3000); assert.equal(f.get('vendorBalances','v1').ReservedCents,9000);
  assert.equal(f.get('vendorClaimLots','sale2--v1').ChargeCents,1000);
});
test('vendor-collected money creates no school payable or fictitious cash receipt', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]}]]);
  const result = await f.sale('direct',100,{CollectionMode:'Vendor collected'});
  assert.equal(f.get('vendorBalances','v1').NetCents,0); assert.equal(f.get('vendorBalances','v1').DirectChargeCents,1000);
  assert.ok(result.journal.Lines.some(l => l.AccountCode === '1110' && l.Debit === 10));
  assert.ok(!result.journal.Lines.some(l => ['2000','1010','1020'].includes(l.AccountCode)));
  await assert.rejects(f.request(),/unavailable/);
});
test('direct full-payment sale requires no accounting journal; wallet/direct collection is forbidden', async () => {
  const f = fixture(); assert.equal((await f.sale('direct',100,{CollectionMode:'Vendor collected'})).journal,null);
  await assert.rejects(f.sale('bad',100,{CollectionMode:'Vendor collected',PaymentMethod:'Student Wallet'}),/Direct vendor/);
});
test('disabled setup and mismatched section/branch/edition fail closed', async () => {
  const f = fixture(); f.put('settings','vendor-settlement-school--main',{...settings,Enabled:false}); await assert.rejects(f.sale(),/Accounts must confirm/);
  for (const extra of [{BranchId:'annex',ScopeKey:'school--annex'},{SchoolSection:'Primary'},{OrganisationEdition:'faith',ScopeKey:'faith--main'}]) {
    const g = fixture([['commerceVendors','v1',vendor('v1',extra)]]); await assert.rejects(g.sale(),/unavailable|section differ/);
  }
});
test('claims reserve balances; overlaps and stale simultaneous claims cannot double claim', async () => {
  const f = fixture(); await f.sale();
  const results = await Promise.allSettled([f.request(80,'claim1'),f.request(80,'claim2')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length,1);
  assert.equal(f.get('vendorBalances','v1').ReservedCents,8000);
  await assert.rejects(f.request(30,'claim3'),/unavailable/);
});
test('claim retries replay without re-reserving and changed amounts cannot reuse the same reference', async () => {
  const f = fixture(); await f.sale(); await f.request(); assert.equal((await f.request()).replayed,true);
  await assert.rejects(f.request(90),/another operation/); assert.equal(f.get('vendorBalances','v1').ReservedCents,10000);
});
test('all approval stages and roles are enforced; approval alone remains unpaid', async () => {
  const f = fixture(); await f.sale(); await f.request();
  await assert.rejects(f.decision('Approved','Director'),/Only Accounts/);
  await assert.rejects(f.pay(100),/final-approved/);
  await f.approve(); assert.equal(f.get('vendorSettlementRequests','VREQ-claim1').PaymentStatus,'Awaiting payment');
  await assert.rejects(f.decision('Posted','Accounts Officer'),/Record payment/);
  assert.equal(f.get('vendorBalances','v1').PaidCents,0);
});
test('partial then full payment clears payable with no expense and no duplicate payment', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.approve();
  await f.pay(40); assert.equal(f.get('vendorSettlementRequests','VREQ-claim1').PaymentStatus,'Part-paid');
  assert.equal((await f.pay(40)).replayed,true);
  await f.pay(60,'pay2'); assert.equal(f.get('vendorBalances','v1').PaidCents,10000); assert.equal(f.get('vendorBalances','v1').ReservedCents,0);
  const journals = f.list('accountingJournals'); assert.ok(journals.every(j => j.Lines.some(l => l.AccountCode === '2000' && l.Debit > 0)));
  assert.equal(f.list('accountingExpenses').length,0); await assert.rejects(f.pay(1,'pay3'),/unpaid balance/);
});
test('rejection releases claims; revision resets all approvals without deleting old history', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.decision('Rejected','Accounts Officer');
  assert.equal(f.get('vendorBalances','v1').ReservedCents,0);
  const previous = f.get('vendorSettlementRequests','VREQ-claim1');
  await f.request(80,'revision',{ReplacesSettlementId:previous.SettlementId,RecordVersion:previous.__updateTime});
  assert.equal(f.get('vendorSettlementRequests','VREQ-revision').Revision,2);
  assert.equal(f.get('vendorSettlementRequests','VREQ-revision').Status,'Submitted');
  assert.equal(f.get('vendorSettlementRequests','VREQ-claim1').Status,'Rejected');
});
test('bank change blocks payment; reviewed withdrawal releases only unpaid remainder', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.approve(); await f.pay(40);
  f.put('commerceVendors','v1',vendor('v1',{BankDetailsVersion:'bank2'}));
  await assert.rejects(f.pay(60,'pay2'),/bank details changed/);
  await f.decision('Cancelled','Accounts Officer'); assert.equal(f.get('vendorBalances','v1').ReservedCents,0);
  assert.equal(f.get('vendorBalances','v1').PaidCents,4000);
});
test('refund uses original rule, preserves sale and flags reserved claims until withdrawal', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]}]]);
  await f.sale(); await f.request(90); await f.refund(50);
  assert.equal(f.get('vendorBalances','v1').NetCents,4500); assert.equal(f.get('vendorBalances','v1').ChargeCents,500);
  assert.equal(f.get('vendorEarnings','sale1--v1').GrossCents,10000); assert.equal(f.get('vendorBalances','v1').ReviewRequired,true);
  await assert.rejects(f.decision('Accounts Confirmed','Accounts Officer'),/reconcile/);
  await f.decision('Cancelled','Accounts Officer'); assert.equal(f.get('vendorBalances','v1').ReviewRequired,false);
});
test('period refund redistributes a capped charge and each affected lot reconciles', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Fixed charge',FixedAmount:30,Basis:'Per period',Cycle:'Monthly'},timestamp)]}]]);
  await f.sale('sale1',20); await f.sale('sale2',100); await f.refund(20);
  assert.equal(f.get('vendorBalances','v1').NetCents,7000);
  assert.equal(f.get('vendorClaimLots','sale1--v1').NetCents,0);
  assert.equal(f.get('vendorClaimLots','sale2--v1').ChargeCents,3000);
  assert.equal(f.list('vendorClaimLots').reduce((sum,l) => sum+l.NetCents,0),7000);
});
test('paid refund becomes a recoverable overpayment; receipt clears it with linked journal', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.approve(); await f.pay(100); await f.refund(25);
  assert.equal(f.get('vendorBalances','v1').ReviewRequired,true);
  await f.run('recordRecovery',{VendorId:'v1',Kind:'Overpayment recovery',Amount:25,Date:'2026-10-08',RequestId:'recover1',Reference:'REC1',EvidenceReference:'SLIP',approvalPassword:'test-confirmation'});
  assert.equal(f.get('vendorBalances','v1').PaidCents,7500); assert.equal(f.get('vendorBalances','v1').ReviewRequired,false);
  assert.equal(f.get('vendorSettlementRequests','VREQ-claim1').PaidCents,10000,'Original paid request remains historical evidence');
});
test('wallet refunds credit the original wallet, not a new payment or school fee', async () => {
  const f = fixture([['ledger','original-wallet',{BranchId:'main',AccountRef:'TEST/001',Debit:100,FeeCategory:'Wallet'}]]);
  await f.sale('sale1',100,{PaymentMethod:'Student Wallet',LedgerNo:'original-wallet'}); await f.refund(20);
  const row = f.get('ledger','WALLET-VREF-refund1'); assert.equal(row.Credit,20); assert.equal(row.AccountRef,'TEST/001'); assert.equal(row.FeeCategory,'Wallet');
});
test('payment conflict is atomic and closed accounting period prevents new payment', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.approve();
  f.conflict(); await assert.rejects(f.pay(50),/nothing was partially posted/);
  assert.equal(f.get('vendorBalances','v1').PaidCents,0); assert.equal(f.list('accountingJournals').length,0);
  f.put('accountingPeriods','closed',{StartDate:'2026-10-01',EndDate:'2026-10-31',Status:'Closed'});
  await assert.rejects(f.pay(50,'pay2'),/closed/i);
});
test('historical preview is non-mutating; confirmed opening is idempotent and never rewrites old records', async () => {
  const f = fixture([['accountingJournals','OLD',{Description:'Preserved'}]]);
  const body = {VendorId:'v1',OpeningReference:'PRE-OCT',Date:'2026-10-01',GrossSales:1000,Refunds:100,SchoolDeductions:50,PriorPayments:500,OffsetAccount:'4090',EvidenceReference:'Reviewed statement',Notes:'Reviewed ownership and receipts'};
  const p = await f.run('previewHistorical',body); assert.equal(p.Outstanding,350); assert.equal(f.commits.length,0);
  await assert.rejects(f.run('recordOpening',{...body,Confirmed:true,PreviewDigest:'bad',RequestId:'open1'}),/preview/);
  await f.run('recordOpening',{...body,Confirmed:true,PreviewDigest:p.PreviewDigest,RequestId:'open1',approvalPassword:'test-confirmation'});
  assert.equal(f.get('vendorBalances','v1').NetCents,85000); assert.equal(f.get('vendorBalances','v1').PaidCents,50000);
  assert.equal(f.get('accountingJournals','OLD').Description,'Preserved');
  assert.equal((await f.run('recordOpening',{...body,Confirmed:true,PreviewDigest:p.PreviewDigest,RequestId:'open1',approvalPassword:'test-confirmation'})).replayed,true);
  assert.equal(rules.balanceView(f.get('vendorBalances','v1')).ReconciliationDifference,0);
});

const reviewedOpening = {VendorId:'v1',OpeningReference:'VINCENT-HIST-20261008',Date:'2026-10-08',GrossSales:170900,
  Refunds:0,SchoolDeductions:0,PriorPayments:0,OffsetAccount:'4090',EvidenceReference:'Reviewed sales report',Notes:'Accounts reviewed earlier vendor sales'};
const schoolChoicesChart = chart.map(row => row.Code === '4040' ? {...row,Name:'Books and Uniform Revenue'} : row)
  .concat({Code:'4140',Name:'Offering Income',Type:'Revenue',Group:'Church Revenue',Active:'YES'});

test('vendor account dropdowns use school choices without changing saved accounts, balances or history', async () => {
  const f = fixture([['accountingJournals','OLD',{Lines:[{AccountCode:'4140',Credit:100}]}]],{chart:schoolChoicesChart});
  const before = structuredClone([...f.store]), beforeChart = structuredClone(schoolChoicesChart);
  const result = await f.run('bootstrap');
  assert.ok(!result.chart.some(row => row.Code === '4140'));
  assert.equal(result.chart.find(row => row.Code === '4040').Name,'Books, Uniforms and Tuck Shop Revenue');
  assert.deepEqual([...f.store],before); assert.deepEqual(schoolChoicesChart,beforeChart);
  assert.equal(f.commits.length,0);
});

test('school cannot forge a church-only new vendor mapping or historical offset', async () => {
  const f = fixture([],{chart:schoolChoicesChart});
  await assert.rejects(f.run('saveSettings',{...settings,CommissionAccount:'4140',
    RecordVersion:f.get('settings','vendor-settlement-school--main').__updateTime}),/active, distinct revenue/);
  const opening = {...reviewedOpening,OffsetAccount:'4140'};
  await assert.rejects(f.run('previewHistorical',opening),/active revenue or equity offset/);
  await assert.rejects(f.run('recordOpening',{...opening,Confirmed:true,PreviewDigest:'forged',
    RequestId:'church-offset',approvalPassword:'test-confirmation'}),/active revenue or equity offset/);
  assert.equal(f.commits.length,0); assert.equal(f.list('accountingJournals').length,0);
});

test('school Tuck Shop historical adjustment keeps code 4040 and original account names', async () => {
  const f = fixture([],{chart:schoolChoicesChart}), opening = {...reviewedOpening,OffsetAccount:'4040'};
  const preview = await f.run('previewHistorical',opening);
  await f.run('recordOpening',{...opening,Confirmed:true,PreviewDigest:preview.PreviewDigest,
    RequestId:'shop-opening',approvalPassword:'test-confirmation'});
  const journal = f.list('accountingJournals')[0];
  assert.equal(journal.Lines.find(row => row.AccountCode === '4040').Debit,170900);
  assert.equal(journal.Lines.find(row => row.AccountCode === '2000').Credit,170900);
  assert.equal(schoolChoicesChart.find(row => row.Code === '4040').Name,'Books and Uniform Revenue');
  assert.ok(!f.commits.flat().some(write => write.collectionPath === 'chartOfAccounts'));
});

test('old school commission snapshots remain refundable after church choices are hidden', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,CommissionAccount:'4140',
    RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]}]],{chart:schoolChoicesChart});
  await f.sale();
  f.put('settings','vendor-settlement-school--main',settings);
  await f.request(90); await f.approve(); await f.pay(90); await f.refund(20);
  const refund = f.get('accountingJournals','SYS-VREF-refund1');
  assert.equal(refund.Lines.find(row => row.AccountCode === '4140').Debit,2);
  assert.equal(refund.TotalDebit,refund.TotalCredit);
  assert.equal(f.get('vendorEarnings','sale1--v1').AccountsSnapshot.CommissionAccount,'4140');
});

test('faith and organisation vendor choices retain their existing church accounts and mappings', async () => {
  for (const edition of ['faith','organization']) {
    const editionScope = {...scope,ScopeKey:`${edition}--main`,OrganisationEdition:edition,SchoolSection:'All'};
    const f = fixture([['settings',`vendor-settlement-${edition}--main`,{...settings,...editionScope}],
      ['commerceVendors','v1',vendor('v1',editionScope)]],{chart:schoolChoicesChart});
    const actor = {...user,edition};
    assert.ok((await f.run('bootstrap',{},actor)).chart.some(row => row.Code === '4140'));
    await f.run('previewHistorical',{...reviewedOpening,OffsetAccount:'4140'},actor);
    assert.equal(f.commits.length,0);
  }
});

for (const edition of ['school','faith','organization']) {
  const actor = {...user,edition};
  const editionScope = {...scope,ScopeKey:`${edition}--main`,OrganisationEdition:edition,SchoolSection:edition === 'school' ? 'Secondary' : 'All'};
  const settingsId = `vendor-settlement-${edition}--main`;
  const initial = [['commerceVendors','v1',vendor('v1',editionScope)],['settings',settingsId,
    {...settings,...editionScope,PayableAccount:2000,CommissionAccount:4090,VendorReceivableAccount:1110}]];
  test(`${edition} legacy numeric mappings preview and post the exact opening without rewriting old records`, async () => {
    const f = fixture([...initial,['accountingJournals','OLD',{Description:'Preserved historical sale'}]]);
    const before = structuredClone([...f.store]);
    const bootstrap = await f.run('bootstrap',{},actor);
    for (const [key,code] of [['PayableAccount','2000'],['CommissionAccount','4090'],['VendorReceivableAccount','1110']]) assert.equal(bootstrap.settings[key],code);
    const preview = await f.run('previewHistorical',reviewedOpening,actor);
    assert.equal(preview.Outstanding,170900); assert.equal(preview.preview.PayableAccount,'2000');
    assert.deepEqual([...f.store],before); assert.equal(f.commits.length,0);
    const body = {...reviewedOpening,Confirmed:true,PreviewDigest:preview.PreviewDigest,RequestId:'open-numeric'};
    await assert.rejects(f.run('recordOpening',body,actor),/password|approval proof/);
    assert.equal(f.commits.length,0);
    await f.run('recordOpening',{...body,approvalPassword:'test-confirmation'},actor);
    const journal = f.list('accountingJournals').find(row => row.Source === 'Reviewed historical opening');
    assert.equal(journal.TotalDebit,170900); assert.equal(journal.TotalCredit,170900);
    assert.equal(journal.Lines.find(row => row.AccountCode === '2000').Credit,170900);
    assert.equal(journal.Lines.find(row => row.AccountCode === '4090').Debit,170900);
    assert.ok(!journal.Lines.some(row => ['1010','1020','1030','2200'].includes(row.AccountCode)));
    assert.equal(f.list('ledger').length,0); assert.equal(f.list('commerceSales').length,0);
    assert.deepEqual(f.get('accountingJournals','OLD'),before.find(([key]) => key === 'accountingJournals/OLD')[1]);
    assert.equal((await f.run('recordOpening',{...body,approvalPassword:'test-confirmation'},actor)).replayed,true);
    assert.equal(f.commits.length,1); assert.ok(f.chartReads.every(params => params?.branchId === editionScope.BranchId));
    assert.ok(f.chartReads.slice(1).every(params => params.fresh));
  });
  test(`${edition} historical preview rejects missing, wrong-type or inactive payable before any posting`, async () => {
    for (const replacement of [null,{Type:'Asset'},...['NO','false',false,0,'inactive','disabled'].map(Active => ({Active}))]) {
      const f = fixture(initial,{chart:chart.filter(row => row.Code !== '2000').concat(replacement ? [{...chart.find(row => row.Code === '2000'),...replacement}] : [])});
      await assert.rejects(f.run('previewHistorical',reviewedOpening,actor),/active liability.*Organisation default/i);
      assert.equal(f.commits.length,0); assert.equal(f.get('vendorBalances','v1'),undefined);
    }
  });
  test(`${edition} preview rejects inactive offset, closed periods and edition-excluded accounts`, async () => {
    const f = fixture(initial,{chart:chart.map(row => row.Code === '4090' ? {...row,Active:false} : row)});
    await assert.rejects(f.run('previewHistorical',reviewedOpening,actor),/active revenue or equity/);
    f.setChart(chart);
    f.put('accountingPeriods','closed',{StartDate:'2026-10-01',EndDate:'2026-10-31',Status:'Closed'});
    await assert.rejects(f.run('previewHistorical',reviewedOpening,actor),/period is closed/);
    assert.equal(f.commits.length,0);
    if (edition !== 'school') {
      const excluded = fixture(initial);
      await assert.rejects(excluded.run('previewHistorical',{...reviewedOpening,OffsetAccount:'3000'},actor),/active revenue or equity/);
      assert.equal(excluded.commits.length,0);
    }
  });
  test(`${edition} confirmation reloads mappings and chart rather than trusting a stale preview`, async () => {
    const f = fixture(initial);
    const p = await f.run('previewHistorical',reviewedOpening,actor);
    const body = {...reviewedOpening,Confirmed:true,PreviewDigest:p.PreviewDigest,RequestId:'stale-opening',approvalPassword:'test-confirmation'};
    f.setChart(chart.filter(row => row.Code !== '2000'));
    await assert.rejects(f.run('recordOpening',body,actor),/active liability/);
    f.setChart(chart);
    f.put('settings',settingsId,{...settings,...editionScope,PayableAccount:'2100'});
    await assert.rejects(f.run('recordOpening',body,actor),/unchanged historical preview/);
    assert.equal(f.commits.length,0); assert.equal(f.list('accountingJournals').length,0);
  });
}
test('vendor access returns only own data and masks other payment details', async () => {
  const f = fixture([['commerceVendors','v1',vendor('v1',{LoginUsername:'vendor-login'})],['commerceVendors','v2',vendor('v2')]]);
  const owner = {...user,role:'Vendor User',username:'vendor-login'};
  const data = await f.run('bootstrap',{},owner); assert.equal(data.vendors.length,1); assert.equal(data.vendors[0].BankAccountNumber,undefined);
  await assert.rejects(f.run('statement',{VendorId:'v2'},owner),/not linked/);
  await assert.rejects(f.run('saveSettings',{},owner),/role/);
  await assert.rejects(f.run('requestSettlement',{}, {...user,subscriptionReadOnly:true}),/read-only/);
  await assert.rejects(f.run('bootstrap',{}, {...user,role:'Teacher',allowedSections:[]}),/not available/);
});
test('configured roles can operate vendor workspace without gaining financial or vendor-administration powers', async () => {
  for (const assignedRole of ['Teacher','Principal','ICT','Church Administrator','Records Officer']) {
    const f = fixture();
    const actor = {...user,role:assignedRole,assignedRole,username:'delegated'};
    const data = await f.run('bootstrap',{},actor);
    assert.equal(data.capabilities.operate,true);
    assert.equal(data.capabilities.products,true);
    for (const key of ['manage','reviewProducts','configureApprovals','confirm','review','approve','pay']) assert.equal(data.capabilities[key],false,key);
    for (const action of ['saveSettings','saveVendor','pay','refund','recordOpening']) {
      await assert.rejects(f.run(action,{},actor),error=>error.status===403,action);
    }
    await assert.rejects(f.run('bootstrap',{}, {...actor,allowedSections:[]}),error=>error.status===403);
    await assert.rejects(f.run('saveProduct',{}, {...actor,subscriptionReadOnly:true}),/read-only/);
    await assert.rejects(f.run('statement',{VendorId:'v1'}, {...actor,branchId:'other'}),/unavailable/);
    assert.equal(f.commits.length,0);
  }
});

test('idempotency records and audit never capture credentials posted by desktop', async () => {
  const f = fixture(); await f.sale(); await f.request(100,'claim1',{ActorPassword:'sensitive',secret:'device-secret'});
  assert.ok(!JSON.stringify(f.list('vendorSettlementOperations')).includes('sensitive'));
  assert.ok(!JSON.stringify(f.list('accountingAudit')).includes('device-secret'));
});

test('a fixed period charge spans school and direct collections; refund moves its accounting mapping safely', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Fixed charge',FixedAmount:30,Basis:'Per period',Cycle:'Monthly'},timestamp)]}]]);
  await f.sale('sale1',100,{CollectionMode:'Vendor collected'}); await f.sale('sale2',100);
  assert.equal(f.list('vendorChargePeriods').length,1);
  assert.equal(f.get('vendorBalances','v1').DirectChargeCents,3000); assert.equal(f.get('vendorBalances','v1').ChargeCents,0);
  await f.refund(100);
  assert.equal(f.get('vendorBalances','v1').DirectChargeCents,0); assert.equal(f.get('vendorBalances','v1').ChargeCents,3000);
  assert.equal(f.get('vendorBalances','v1').NetCents,7000);
  const j = f.get('accountingJournals','SYS-VREF-refund1'); assert.equal(j.TotalDebit,j.TotalCredit);
  assert.ok(j.Lines.some(l => l.AccountCode === '1110' && l.Credit === 30));
  assert.ok(j.Lines.some(l => l.AccountCode === '2000' && l.Debit === 30));
  assert.equal(rules.balanceView(f.get('vendorBalances','v1')).ReconciliationDifference,0);
});
test('collected direct commission can be returned after a refund; limits and retries are enforced', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]}]]);
  await f.sale('sale1',100,{CollectionMode:'Vendor collected'});
  const receipt = {VendorId:'v1',Kind:'Commission received',Amount:10,Date:'2026-10-08',RequestId:'commission1',Reference:'COM-1',EvidenceReference:'Slip',approvalPassword:'test-confirmation'};
  await f.run('recordRecovery',receipt); await f.refund(50);
  const returned = {...receipt,Kind:'Commission returned',Amount:5,RequestId:'return1'};
  await assert.rejects(f.run('recordRecovery',{...returned,Amount:6}),/refundable/);
  await f.run('recordRecovery',returned); assert.equal((await f.run('recordRecovery',returned)).replayed,true);
  assert.equal(f.get('vendorBalances','v1').DirectChargePaidCents,500);
  const journal = f.get('accountingJournals','SYS-VREC-return1'); assert.equal(journal.TotalCredit,5);
  assert.ok(journal.Lines.some(l => l.AccountCode === '1020' && l.Credit === 5));
  await assert.rejects(f.run('recordRecovery',{...receipt,RequestId:'wrong-kind',Kind:'Made up'}),/valid vendor/);
});
for (const edition of ['school','faith','organization']) {
  test(`${edition} vendor registration requires a name and saves inherited-rule vendors without financial posting`, async () => {
    const f = fixture(), actor = {...user,edition};
    const body = {VendorId:`VND-fixture-${edition}`,Name:'',SchoolSection:'Secondary',BankAccountNumber:'0012345678',PosEnabled:true,
      Rule:{Mode:'Inherit default',EffectiveDate:new Date().toISOString().slice(0,10)}};
    await assert.rejects(f.run('saveVendor',body,actor),/Enter a vendor name/);
    assert.equal(f.commits.length,0);
    const result = await f.run('saveVendor',{...body,Name:'Fixture registered vendor'},actor);
    const saved = f.get('commerceVendors',result.VendorId);
    assert.equal(saved.Name,'Fixture registered vendor'); assert.equal(saved.OrganisationEdition,edition);
    assert.equal(saved.BankAccountNumber,'0012345678'); assert.equal(saved.RuleHistory[0].Mode,'Inherit default');
    assert.equal(saved.SchoolSection,edition === 'school' ? 'Secondary' : 'All');
    assert.equal(f.list('accountingJournals').length,0); assert.equal(f.list('ledger').length,0); assert.equal(f.list('vendorBalances').length,0);
    assert.ok((await f.run('bootstrap',{},actor)).vendors.some(v=>v.VendorId===result.VendorId));
  });
}

test('bank-only vendor updates preserve rule history and canonical vendor email usernames', async () => {
  const f = fixture([['staffUsers','staff-unique-id',{Username:'vendor-canonical',LoginUsername:'owner@example.test',Role:'Vendor User',Active:true,BranchId:'main',SchoolSectionAccess:'Secondary'}]]);
  const v = f.get('commerceVendors','v1');
  await f.run('saveVendor',{VendorId:'v1',RecordVersion:v.__updateTime,Name:v.Name,BankName:v.BankName,BankAccountName:v.BankAccountName,LoginUsername:'owner@example.test'});
  assert.equal(f.get('commerceVendors','v1').LoginUsername,'vendor-canonical');
  assert.equal(f.get('commerceVendors','v1').RuleHistory.length,0);
  assert.equal((await f.run('bootstrap',{}, {...user,role:'Vendor User',username:'vendor-canonical'})).vendors.length,1);
  f.put('staffUsers','staff-unique-id',{Username:'vendor-canonical',LoginUsername:'owner@example.test',Role:'Vendor User',Active:false});
  await assert.rejects(f.run('saveVendor',{VendorId:'new-vendor',Name:'New vendor',LoginUsername:'owner@example.test'}),/account is inactive/);
});

for (const edition of ['school','faith','organization']) {
  test(`${edition} registration resolves changed sign-in usernames and retains canonical vendor access`, async () => {
    const login = {Username:'stable-owner',UsernameKey:'stable-owner',LoginUsername:'owner@example.test',LoginUsernameKey:'owner@example.test',
      Role:'Vendor User',Active:true,BranchId:'main',SchoolSectionAccess:'Secondary'};
    const f = fixture([['staffUsers','stable-owner',login]]), actor = {...user,edition};
    const result = await f.run('saveVendor',{Name:'Changed login vendor',LoginUsername:' OWNER@EXAMPLE.TEST ',SchoolSection:'Secondary'},actor);
    assert.equal(f.get('commerceVendors',result.VendorId).LoginUsername,'stable-owner');
    const vendorActor = {...actor,role:'Vendor User',username:'stable-owner'};
    assert.ok((await f.run('bootstrap',{},vendorActor)).vendors.some(v=>v.VendorId === result.VendorId));
    const saved = f.get('commerceVendors',result.VendorId);
    await f.run('saveVendor',{VendorId:result.VendorId,RecordVersion:saved.__updateTime,Name:saved.Name,LoginUsername:'stable-owner'},actor);
    assert.equal(f.get('commerceVendors',result.VendorId).LoginUsername,'stable-owner','Editing a saved canonical link still works after a sign-in rename');
  });
  test(`${edition} registration explains invalid optional links without creating accounts or widening access`, async () => {
    for (const [extra,message] of [
      [null,/No existing staff login matches/],
      [{Role:'Tuck Shop User'},/does not have the Vendor User role/],
      [{AssignedRole:'Accounts Officer'},/does not have the Vendor User role/],
      [{Active:false},/account is inactive/],
      [{Active:'disabled'},/account is inactive/],
      [{BranchId:'another-branch'},/belongs to another branch/],
      ...(edition === 'school' ? [[{SchoolSectionAccess:'Primary'},/cannot access the selected school section/]] : [])
    ]) {
      const login = {Username:'owner',UsernameKey:'owner',LoginUsername:'owner@example.test',LoginUsernameKey:'owner@example.test',Role:'Vendor User',
        Active:true,BranchId:'main',SchoolSectionAccess:'Secondary',...extra};
      const f = fixture(extra ? [['staffUsers','owner',login]] : []), actor = {...user,edition};
      await assert.rejects(f.run('saveVendor',{Name:'Blocked link',LoginUsername:'owner@example.test',SchoolSection:'Secondary'},actor),message);
      assert.equal(f.commits.length,0); assert.equal(f.list('staffUsers').length,extra ? 1 : 0);
      if (extra) assert.deepEqual(rules.plain(f.get('staffUsers','owner')),login);
      // Explicitly leaving the link blank registers only a vendor, not an account.
      const result = await f.run('saveVendor',{Name:'Unlinked vendor',LoginUsername:'',SchoolSection:'Secondary'},actor);
      assert.equal(f.get('commerceVendors',result.VendorId).LoginUsername,'');
      assert.ok(f.commits.flat().every(write => ['commerceVendors','accountingAudit'].includes(write.collectionPath)));
    }
  });
}
test('a missing vendor balance has the same empty view as a new account', () => {
  assert.deepEqual(rules.balanceView(null), rules.balanceView());
  assert.equal(rules.balanceView(null).Available, 0);
  assert.equal(rules.balanceView(null).NeedsReview, false);
});

for (const assignedRole of ['Vendor User', 'Accounts Officer', 'Super Admin', 'Director']) {
  test(`${assignedRole} can load a statement before the vendor has any sales`, async () => {
    const f = fixture([['commerceVendors', 'v1', vendor('v1', { LoginUsername:'owner' })],
      ['tuckShopInventory', 'stock1', { BranchId:'main', SchoolSection:'Secondary', VendorId:'v1', ItemName:'Water', Quantity:73, Price:100 }]]);
    const actor = { ...user, role:assignedRole, username:assignedRole === 'Vendor User' ? 'owner' : user.username };
    const before = structuredClone([...f.store]);
    const result = await f.run('statement', { VendorId:'v1', From:'2026-10-01', To:'2026-10-10' }, actor);
    assert.equal(result.ok, true);
    assert.equal(result.vendor.VendorId, 'v1');
    assert.deepEqual(result.balance, rules.balanceView());
    for (const key of ['entries', 'requests', 'payments']) assert.equal(result[key].length, 0);
    for (const key of ['availableInPeriod', 'directSales', 'directChargeDue']) assert.equal(result[key], 0);
    assert.deepEqual([...f.store], before, 'Reading a statement must not create balances or alter stock/financial records');
    assert.equal(f.commits.length, 0);
    assert.equal(f.get('vendorBalances', 'v1'), undefined);
    await assert.rejects(f.request(1), /unavailable/, 'An empty statement must not permit payment requests');
    assert.equal(f.commits.length, 0);
  });
}

test('statement dates filter earnings and payment history without altering the full balance', async () => {
  const f = fixture(); await f.sale(); await f.request(); await f.approve(); await f.pay(100);
  const statement = await f.run('statement',{VendorId:'v1',From:'2026-09-01',To:'2026-09-30'});
  assert.equal(statement.entries.length,0); assert.equal(statement.payments.length,0); assert.equal(statement.balance.Paid,100);
});
test('claims against different payable mappings clear their original accounts after settings change', async () => {
  const f = fixture(); await f.sale('sale1',40);
  f.put('settings','vendor-settlement-school--main',{...settings,PayableAccount:'2100'}); await f.sale('sale2',60);
  await f.request(); await f.approve(); await f.pay(100);
  const lines = f.get('accountingJournals','SYS-VPAY-pay1').Lines;
  assert.ok(lines.some(l => l.AccountCode === '2000' && l.Debit === 40));
  assert.ok(lines.some(l => l.AccountCode === '2100' && l.Debit === 60));
});

test('numeric legacy claim/snapshot mappings retain the original payable on payments and refunds', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,PayableAccount:2100,CommissionAccount:4090,
    RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]}]]);
  await f.sale();
  const lot = f.get('vendorClaimLots','sale1--v1'); lot.PayableAccount = 2100;
  lot.AccountsSnapshot.PayableAccount = 2100; lot.AccountsSnapshot.CommissionAccount = 4090;
  const entry = f.get('vendorEarnings','sale1--v1'); entry.AccountsSnapshot.PayableAccount = 2100; entry.AccountsSnapshot.CommissionAccount = 4090;
  f.put('settings','vendor-settlement-school--main',settings);
  await f.request(90); await f.approve(); await f.pay(90); await f.refund(20);
  const payment = f.get('accountingJournals','SYS-VPAY-pay1');
  assert.equal(payment.Lines.find(line => line.AccountCode === '2100').Debit,90);
  const refund = f.get('accountingJournals','SYS-VREF-refund1');
  assert.equal(refund.Lines.find(line => line.AccountCode === '2100').Debit,18);
  assert.equal(refund.Lines.find(line => line.AccountCode === '4090').Debit,2);
  for (const journal of [payment,refund]) assert.ok(!journal.Lines.some(line => line.AccountCode === '2000'));
});

test('mixed numeric/text historical receivable mappings are one account, not a reason to remap old sales', async () => {
  const f = fixture([['settings','vendor-settlement-school--main',{...settings,RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]}]]);
  await f.sale('direct1',100,{CollectionMode:'Vendor collected'}); await f.sale('direct2',100,{CollectionMode:'Vendor collected'});
  f.get('vendorEarnings','direct1--v1').AccountsSnapshot.VendorReceivableAccount = 1110;
  f.put('settings','vendor-settlement-school--main',{...settings,VendorReceivableAccount:'1030'});
  await f.run('recordRecovery',{VendorId:'v1',Kind:'Commission received',Amount:20,Date:'2026-10-08',RequestId:'legacy-receivable',
    Reference:'RECEIPT',EvidenceReference:'Slip',approvalPassword:'test-confirmation'});
  const journal = f.get('accountingJournals','SYS-VREC-legacy-receivable');
  assert.equal(journal.Lines.find(line => line.AccountCode === '1110').Credit,20);
  assert.ok(!journal.Lines.some(line => line.AccountCode === '1030'));
});

test('explicit blank or inactive saved account mappings cannot be silently replaced with defaults', async () => {
  for (const patch of [{PayableAccount:''},{CommissionAccount:''},{VendorReceivableAccount:''}]) {
    const f = fixture();
    await assert.rejects(f.run('saveSettings',{...settings,...patch,RecordVersion:f.get('settings','vendor-settlement-school--main').__updateTime}));
    assert.equal(f.commits.length,0);
  }
  const f = fixture([],{chart:chart.map(row => row.Code === '2000' ? {...row,Active:false} : row)});
  await assert.rejects(f.run('saveSettings',{...settings,RecordVersion:f.get('settings','vendor-settlement-school--main').__updateTime}),/active, distinct liability/);
  assert.equal(f.commits.length,0);
});
test('pending / failed payments cannot earn a vendor balance', async () => {
  for (const PaymentStatus of ['Pending','Failed','Cancelled']) {
    const f = fixture(); await assert.rejects(f.sale('not-paid',100,{PaymentStatus}),/confirmed paid/); assert.equal(f.commits.length,0);
  }
});

const commerceSource = (await readFile(new URL('../functions/lib/organization-commerce.js',import.meta.url),'utf8'))
  .replace(/^import[\s\S]*?from '[^']+';\r?\n/gm,'').replace(/export /g,'');
function commerceFixture(edition = 'school', section = 'tuckShop', options = {}) {
  const commerceReads = { point: [], list: [], wallet: 0 };
  const scoped = {...scope,ScopeKey:`${edition}--main`,OrganisationEdition:edition,SchoolSection:edition === 'school' ? 'Secondary' : 'All'};
  const f = fixture([['commerceVendors','v1',vendor('v1',scoped)],['settings',`vendor-settlement-${edition}--main`,{...settings,...scoped}]],options);
  const collection = ({tuckShop:'tuckShopInventory',organizationStore:'storeItems',restaurant:'restaurantInventory'})[section];
  for (const stockId of ['stock1','stock2']) f.put(collection,stockId,{...scoped,ItemCode:stockId,StoreType:'Organisation Store',ItemName:'Water',VendorId:'v1',Price:50,Quantity:5,Active:'YES'});
  const access = vm.runInNewContext(`${accessSource}\n({linkedSalesVendors,restrictVendorInventory,restrictVendorInventoryRows,assertVendorSaleReplay,vendorCustomerScope,isVendorSeller})`,{
    ...rules,queryCollectionPages:async (_env,c,opts) => f.list(c).filter(row => opts.filters.every(q => row[q.field] === q.value))});
  const policy = vm.runInNewContext(`${policySource}\n({withVendorStorePolicy})`,{...rules,getDocuments:async(_env,c,ids)=>ids.map(id=>structuredClone(f.get(c,id)||null))});
  const context = {saleCostWrites, ...f.functions,...access,...policy,inventoryQuantityNumber,procurementMovementBalance,crypto:webcrypto,Date,console,URL,URLSearchParams,
    batchUpsertDocuments:f.commit,getDocument:async (_env,c,id) => { commerceReads.point.push({collection:c,id}); return structuredClone(f.get(c,id) || null); },listCollection:async (_env,c) => f.list(c),
    upsertDocument:async (_env,c,id,row) => f.put(c,id,row),patchDocumentFields:async (_env,c,id,row) => f.put(c,id,{...f.get(c,id),...row}),
    createDocumentIfAbsent:async (_env,c,id,row) => { const previous = f.get(c,id); if (!previous) f.put(c,id,row); return {created:!previous,document:previous || f.get(c,id)}; },
    branchPaymentConfiguration:async () => ({online:{enabled:true},paystack:{}}),withPaystackBranchRouting:body => body,
    sendOrganizationCommercePaymentLinkEmail:async () => ({ok:true}),sendOrganizationCommerceReceiptEmail:async () => ({ok:true}),
    fetch:async (_url,options) => { const body = JSON.parse(options.body); return {ok:true,json:async () => ({status:true,data:{authorization_url:'https://payment.example.test',reference:body.reference}})}; }
  };
  context.listBranchCollection = (_env,c,branch,opts = {}) => { commerceReads.list.push(c); return Promise.resolve(f.list(c).filter(row => (!row.BranchId || row.BranchId === branch)
    && (opts.filters || []).every(q => q.op === 'in' ? q.value.includes(row[q.field]) : row[q.field] === q.value))); };
  context.readVendorInventory = (env,c,branch,ids) => readVendorInventory(env,c,branch,ids,context);
  const commerce = vm.runInNewContext(`${commerceSource}\n({COMMERCE_CONFIG,recordManualOrganizationCommerceSale,initializeOnlineOrganizationCommerceSale,finalizeOnlineOrganizationCommerceSale,previewOrganizationCommerceSale,preparePaidCommerceInventoryCompletion,prepareTuckShopWalletCart,listPublicOrganizationStoreItems})`,context);
  const sha256Hex = async value => [...new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(v => v.toString(16).padStart(2,'0')).join('');
  const findStudent = async () => structuredClone(f.get('students','child') || null);
  const walletAccountPayload = async (_env,student) => { commerceReads.wallet++; return {...student,WalletBalance:Number(student.OpeningWallet || 0)-f.list('ledger').reduce((sum,r) => sum+Number(r.Debit || 0),0),WalletSpentToday:f.list('ledger').reduce((sum,r) => sum+Number(r.Debit || 0),0)}; };
  const wallet = vm.runInNewContext(`${walletSource}\nrecordWalletPurchase`,{...context,...rules,...commerce,
    normalizeMatchText:rules.lower,asMoneyNumber:v => Math.round(Number(v || 0)*100)/100,
    requestedStudentScope:b => ({branchId:b.UserBranchId,schoolSection:b.UserSchoolSectionAccess}),
    findStudentByWalletCard:findStudent,findStudentByAccountRef:findStudent,walletAccountPayload,
    safeDocumentId:v => String(v).replace(/[^a-zA-Z0-9_-]/g,'_'),schoolSectionFor:r => r.SchoolSection,
    nowIso:() => timestamp,sha256Hex,requireConfiguredDesktopSecret:() => 'fixture-secret',
    buildWalletPurchaseAccountingJournal,batchCommitDocuments:f.commit});
  const history = vm.runInNewContext(`${historySource}\n({recentVendorSales,recentVendorHistoricalOpenings})`,{...context,...rules,...commerce,
    queryCollection:async (_env,c,opts) => f.list(c).filter(row => opts.filters.every(q => q.op === 'in' ? q.value.includes(row[q.field]) : row[q.field] === q.value))
      .sort((a,b) => String(b.Date).localeCompare(String(a.Date)) || b.__id.localeCompare(a.__id)).slice(0,opts.limit)});
  const pos = vm.runInNewContext(`${posSource}\nhandleVendorSalesAction`,{...context,...rules,...commerce,...history,TextEncoder,
    recordWalletPurchase:wallet,getWalletCardAccount:async () => ({account:await walletAccountPayload({},await findStudent())})});
  return {...f,commerceReads,commerce,pos,wallet,sha256Hex,section,collection,actor:{...user,edition},body:{SaleRequestId:'sale1',PaymentMethod:'Cash',Items:[{Reference:'stock1',Quantity:2}]}};
}
for (const [edition,section] of [['school','tuckShop'],['faith','restaurant'],['organization','organizationStore']]) {
  test(`${edition} actual confirmed opening round trips into read-only POS history without changing balances or past receipts`,async()=>{
    const f=commerceFixture(edition,section,{firestoreRoundTrip:true});
    const owner=f.get('commerceVendors','v1');f.put('commerceVendors','v1',{...owner,LoginUsername:'seller',PosEnabled:true});
    f.put('organizationCommerceSales','OLD',{SaleNo:'OLD',Amount:170900,PaymentStatus:'Paid',Items:[{ItemName:'Organisation item'}]});
    const preview=await f.run('previewHistorical',reviewedOpening,f.actor);
    await f.run('recordOpening',{...reviewedOpening,PreviewDigest:preview.PreviewDigest,Confirmed:true,RequestId:'opening-history',approvalPassword:'test-confirmation'},f.actor);
    await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor);
    const before=JSON.stringify([...f.store]),commits=f.commits.length;
    const seller={...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements',section]};
    const result=await f.pos({},seller,{action:'recentVendorSales',Section:section});
    assert.equal(result.sales.length,1);assert.equal(result.sales[0].Amount,100);
    assert.equal(result.historicalOpenings.length,1);assert.equal(result.historicalOpenings[0].HistoricalSales,170900);
    assert.equal(result.historicalOpenings[0].OpeningAmountOwed,170900);
    assert.equal(result.historicalOpenings[0].Reference,reviewedOpening.OpeningReference);
    assert.equal(JSON.stringify([...f.store]),before);assert.equal(f.commits.length,commits);
  });
  test(`${edition} real database round trips retain a fixed period charge once across sales and refunds`, async () => {
    const f = commerceFixture(edition,section,{firestoreRoundTrip:true});
    const settingsId = `vendor-settlement-${edition}--main`;
    await f.run('saveSettings',{RecordVersion:f.get('settings',settingsId).__updateTime,Enabled:true,AccountingConfirmed:true,
      PayableAccount:'2000',CommissionAccount:'4090',VendorReceivableAccount:'1110',
      Rule:{Mode:'Fixed charge',FixedAmount:30,Basis:'Per period',Cycle:'Monthly'}},f.actor);
    const first = await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor);
    await f.commerce.recordManualOrganizationCommerceSale({},section,{...f.body,SaleRequestId:'second-period-sale'},f.actor);
    assert.equal(f.get('settings',settingsId).RuleHistory.at(-1).FixedCents,3000);
    assert.equal(f.list('vendorChargePeriods').length,1);
    assert.equal(f.get('vendorBalances','v1').ChargeCents,3000);
    assert.equal(f.get('vendorBalances','v1').NetCents,17000);
    await f.run('refund',{VendorId:'v1',EntryId:`${first.sale.SaleNo}--v1`,Amount:100,RequestId:'period-roundtrip-refund',Date:'2026-10-10',
      Reference:'RETURN',EvidenceReference:'Refund slip',Notes:'Returned unopened',approvalPassword:'test-confirmation'},f.actor);
    const balance = f.get('vendorBalances','v1');
    assert.equal(balance.ChargeCents,3000); assert.equal(balance.NetCents,7000);
    assert.equal(f.list('vendorClaimLots').reduce((sum,lot) => sum+lot.NetCents,0),7000);
    assert.equal(rules.balanceView(balance).ReconciliationDifference,0);
    for (const journal of f.list('accountingJournals')) assert.equal(journal.TotalDebit,journal.TotalCredit);
  });
  test(`${edition} real database round trips preserve mappings and reconcile sale, partial/full payment, refund and recovery`, async () => {
    const f = commerceFixture(edition,section,{firestoreRoundTrip:true});
    const settingsId = `vendor-settlement-${edition}--main`;
    await f.run('saveSettings',{RecordVersion:f.get('settings',settingsId).__updateTime,Enabled:true,AccountingConfirmed:true,
      PayableAccount:'2000',CommissionAccount:'4090',VendorReceivableAccount:'1110',Rule:{Mode:'Percentage',Rate:10}},f.actor);
    const saved = f.get('settings',settingsId);
    assert.equal(saved.PayableAccount,'2000'); assert.equal(saved.CommissionAccount,'4090'); assert.equal(saved.VendorReceivableAccount,'1110');
    const sale = await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor);
    const claim = {VendorId:'v1',RequestId:'roundtrip-claim',From:'1970-01-01',To:'2099-12-31',Amount:90};
    await f.run('requestSettlement',claim,f.actor);
    for (const [Status,role] of [['Accounts Confirmed','Accounts Officer'],['Admin Reviewed','Admin'],['Approved','Director']]) {
      const r = f.get('vendorSettlementRequests','VREQ-roundtrip-claim');
      await f.run('decision',{VendorId:'v1',SettlementId:r.SettlementId,RequestId:`roundtrip-${Status.replaceAll(' ','')}`,
        RecordVersion:r.__updateTime,Status,Notes:'Reviewed',approvalPassword:'test-confirmation'},{...f.actor,role,username:role});
    }
    for (const [Amount,RequestId] of [[40,'roundtrip-pay1'],[50,'roundtrip-pay2']]) {
      const r = f.get('vendorSettlementRequests','VREQ-roundtrip-claim');
      const body = {VendorId:'v1',SettlementId:r.SettlementId,RequestId,RecordVersion:r.__updateTime,Amount,
        Date:'2026-10-10',Reference:RequestId,EvidenceReference:'Reviewed slip',approvalPassword:'test-confirmation'};
      await f.run('pay',body,f.actor); assert.equal((await f.run('pay',body,f.actor)).replayed,true);
    }
    let balance = f.get('vendorBalances','v1');
    assert.equal(balance.PaidCents,9000); assert.equal(balance.ReservedCents,0); assert.equal(balance.NetCents,9000);
    const lot = f.list('vendorClaimLots')[0];
    assert.equal(lot.PayableAccount,'2000'); assert.equal(lot.PaidCents,9000); assert.equal(lot.ReservedCents,0);
    await f.run('refund',{VendorId:'v1',EntryId:lot.LotId,Amount:20,RequestId:'roundtrip-refund',Date:'2026-10-10',
      Reference:'RETURN',EvidenceReference:'Refund slip',Notes:'Returned unopened',approvalPassword:'test-confirmation'},f.actor);
    await f.run('recordRecovery',{VendorId:'v1',Kind:'Overpayment recovery',Amount:18,RequestId:'roundtrip-recovery',Date:'2026-10-10',
      Reference:'RECOVERY',EvidenceReference:'Recovery slip',approvalPassword:'test-confirmation'},f.actor);
    balance = f.get('vendorBalances','v1');
    assert.equal(balance.NetCents,7200); assert.equal(balance.PaidCents,7200); assert.equal(balance.ChargeCents,800);
    assert.equal(balance.ReviewRequired,false); assert.equal(rules.balanceView(balance).ReconciliationDifference,0);
    assert.equal(f.get(f.collection,'stock1').Quantity,3,'Refund does not automatically restock physical goods');
    assert.equal(f.list('accountingExpenses').length,0); assert.equal(f.list('ledger').length,0);
    assert.equal(f.list('vendorEarnings').find(e => e.Type === 'Sale').GrossCents,10000);
    assert.equal(sale.sale.Amount,100);
    for (const journal of f.list('accountingJournals')) {
      assert.equal(journal.TotalDebit,journal.TotalCredit);
      assert.ok(journal.Lines.every(line => typeof line.AccountCode === 'string' && typeof line.Debit === 'number' && typeof line.Credit === 'number'));
    }
  });
  test(`${edition} direct vendor checkout needs no preview request but still reprices and prevents double posting`,async () => {
    const f = commerceFixture(edition,section);
    f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
    const actor = {...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements',section]};
    const body = {action:'recordVendorSale',Section:section,Items:[{Reference:'stock1',Quantity:2}],
      SaleRequestId:'direct-checkout-001',PaymentMethod:'Cash',ExpectedAmount:100,Confirmed:true};
    await assert.rejects(f.pos({},actor,{...body,ExpectedAmount:1}),/changed|total|amount/i);
    assert.equal(f.commits.length,0);
    const result = await f.pos({},actor,body);
    assert.equal(result.sale.Amount,100);
    assert.equal(f.get(f.collection,'stock1').Quantity,3);
    assert.equal(f.get('vendorBalances','v1').NetCents,10000);
    const journal = f.list('accountingJournals')[0];
    assert.equal(journal.TotalDebit,journal.TotalCredit);
    assert.equal((await f.pos({},actor,body)).replayed,true);
    assert.equal(f.list('vendorEarnings').length,1);
  });

  test(`${edition} checkout refuses unversioned stock without any financial or stock mutation`, async () => {
    const f = commerceFixture(edition,section);
    f.get(f.collection,'stock1').__updateTime = '';
    await assert.rejects(f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor),/stock version/);
    assert.equal(f.get(f.collection,'stock1').Quantity,5);
    assert.equal(f.list('vendorEarnings').length,0);
    assert.equal(f.list('accountingJournals').length,0);
  });
}

for (const [edition,section] of [['school','tuckShop'],['faith','restaurant'],['organization','organizationStore']]) {
  test(`${edition} restricted vendor POS scopes stock and posts/retries the same balanced sale only once`,async () => {
    const f = commerceFixture(edition,section);
    f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
    f.put(f.collection,'stock2',{...f.get(f.collection,'stock2'),VendorId:''});
    const actor = {...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements',section]};
    const run = (action,body={}) => f.pos({},actor,{action,Section:section,...body});
    const boot = await run('salesBootstrap');
    assert.equal(boot.products.length,1); assert.equal(boot.sellingEnabled,true);
    await assert.rejects(run('previewVendorSale',{Items:[{Reference:'stock2',Quantity:1}]}),/available|stock|found/i);
    await assert.rejects(run('previewVendorSale',{Items:[{Reference:'stock1',Quantity:1.5}]}),/whole-number/);
    const body = {Items:[{Reference:'stock1',Quantity:2}],SaleRequestId:'same-checkout-001',PaymentMethod:'Cash',ExpectedAmount:100,Confirmed:true};
    const preview = await run('previewVendorSale',body); assert.equal(preview.Amount,100);
    const result = await run('recordVendorSale',body);
    assert.equal(f.get(f.collection,'stock1').Quantity,3);
    assert.equal(f.get('vendorBalances','v1').NetCents,10000);
    const journal = f.list('accountingJournals')[0];
    assert.equal(journal.TotalDebit,journal.TotalCredit);
    assert.ok(journal.Lines.some(l => l.AccountCode === '2000' && l.Credit === 100));
    assert.equal((await run('recordVendorSale',body)).replayed,true);
    assert.equal(f.list('vendorEarnings').length,1);
    await assert.rejects(run('recordVendorSale',{...body,Items:[{Reference:'stock1',Quantity:1}],ExpectedAmount:50}),/different cart/);
    assert.equal(f.get(f.collection,'stock1').Quantity,3);
    assert.equal(result.sale.RecordedByUsername,undefined); assert.equal(result.sale.Items[0].VendorRule,undefined);
    f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),PosEnabled:false});
    assert.equal((await run('salesBootstrap')).sellingEnabled,false);
    await assert.rejects(run('recordVendorSale',{...body,SaleRequestId:'disabled-checkout'}),/No active/);
  });
}

test('vendor selling fails closed for another login, section, subscription and wallet limits',async () => {
  const f = commerceFixture();
  f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
  const actor = {...f.actor,role:'Vendor User',username:'seller',schoolSectionAccess:'Secondary',allowedSections:['vendorSettlements','tuckShop']};
  const body = {action:'recordVendorWalletPurchase',Section:'tuckShop',Items:[{Reference:'stock1',Quantity:2}],SaleRequestId:'wallet-limit-checkout',
    PaymentMethod:'Student Wallet',AccountRef:'CHILD/001',ExpectedAmount:100,Confirmed:true};
  for (const changed of [{username:'other'},{allowedSections:['vendorSettlements']},{subscriptionReadOnly:true},{branchId:'other'},{schoolSectionAccess:'Primary'}])
    await assert.rejects(f.pos({}, {...actor,...changed},body));
  for (const [limits,message] of [[{OpeningWallet:50},/Insufficient/],[{WalletTxnLimit:50},/transaction limit/],
    [{WalletDailyLimit:50},/daily wallet limit/],[{WalletCardStatus:'Blocked'},/blocked/]]) {
    f.put('students','child',{AccountRef:'CHILD/001',DisplayName:'Fixture child',BranchId:'main',SchoolSection:'Secondary',
      WalletCardStatus:'Active',OpeningWallet:1000,__scopePath:'students',...limits});
    await assert.rejects(f.pos({},actor,body),message);
  }
  assert.equal(f.list('ledger').length,0); assert.equal(f.list('vendorEarnings').length,0);
  assert.equal(f.get(f.collection,'stock1').Quantity,5);
});

test('vendor wallet checkout atomically links stock, wallet liability, commission, payable and approved settlement',async () => {
  const f = commerceFixture();
  f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller',RuleHistory:[rules.normalizeRule({Mode:'Percentage',Rate:10},timestamp)]});
  f.put('students','child',{AccountRef:'CHILD/001',DisplayName:'Fixture child',BranchId:'main',SchoolSection:'Secondary',
    WalletCardId:'CARD-1',WalletCardStatus:'Active',OpeningWallet:1000,WalletPinThreshold:10,
    WalletPinHash:await f.sha256Hex('fixture-secret:1234'),__scopePath:'students'});
  const actor = {...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements','tuckShop']};
  const run = (action,body={}) => f.pos({},actor,{action,Section:'tuckShop',...body});
  const lookup = await run('vendorWalletLookup',{AccountRef:'CHILD/001'});
  assert.equal(lookup.account.WalletBalance,1000); assert.equal(lookup.account.WalletSpentToday,0);
  for (const field of ['WalletPinHash','OpeningWallet','__scopePath','WalletCardId','WalletPinThreshold']) assert.equal(lookup.account[field],undefined);
  const body = {Items:[{Reference:'stock1',Quantity:2}],SaleRequestId:'wallet-checkout-001',PaymentMethod:'Student Wallet',
    AccountRef:'CHILD/001',ExpectedAmount:100,Confirmed:true,WalletPin:'1234'};
  await assert.rejects(run('recordVendorWalletPurchase',{...body,WalletPin:'bad'}),/Invalid wallet PIN/);
  assert.equal(f.list('ledger').length,0); assert.equal(f.get(f.collection,'stock1').Quantity,5);
  f.conflict(); await assert.rejects(run('recordVendorWalletPurchase',body),/changed during checkout/);
  assert.equal(f.list('ledger').length,0); assert.equal(f.list('vendorEarnings').length,0);
  f.commerceReads.wallet=0;f.commerceReads.point.length=0;f.commerceReads.list.length=0;
  const result = await run('recordVendorWalletPurchase',body);
  assert.equal(f.commerceReads.wallet,1,'checkout reads authoritative wallet history only once');
  assert.deepEqual(f.commerceReads.point.filter(row=>row.collection===f.collection),[{collection:f.collection,id:'stock1'}]);
  assert.equal(f.commerceReads.list.includes(f.collection),false,'checkout does not reread the stock catalogue');
  assert.equal(result.account,undefined); assert.equal(result.balance,undefined);
  assert.equal(f.get(f.collection,'stock1').Quantity,3); assert.equal(f.list('ledger')[0].Debit,100);
  assert.equal(f.get('vendorBalances','v1').NetCents,9000);
  const journal = f.list('accountingJournals')[0];
  assert.equal(journal.TotalDebit,100); assert.equal(journal.TotalCredit,100);
  assert.ok(journal.Lines.some(l => l.AccountCode === '2200' && l.Debit === 100));
  assert.ok(journal.Lines.some(l => l.AccountCode === '2000' && l.Credit === 90));
  assert.ok(journal.Lines.some(l => l.AccountCode === '4090' && l.Credit === 10));
  assert.equal((await run('recordVendorWalletPurchase',body)).replayed,true);
  assert.equal(f.commerceReads.wallet,2,'a replay checks the current wallet once and does not post another sale');
  assert.equal(f.list('ledger').length,1); assert.equal(f.list('vendorEarnings').length,1);
  const refreshed = await run('vendorWalletLookup',{AccountRef:'CHILD/001'});
  assert.equal(refreshed.account.WalletBalance,900); assert.equal(refreshed.account.WalletSpentToday,100);
  assert.equal(f.list('ledger').length,1,'Reading the checkout balance never posts another payment');
  await f.run('requestSettlement',{VendorId:'v1',RequestId:'wallet-claim',From:'1970-01-01',To:'2099-12-31',Amount:90},actor);
  for (const [status,role] of [['Accounts Confirmed','Accounts Officer'],['Admin Reviewed','Admin'],['Approved','Director']]) await f.decision(status,role,'wallet-claim');
  const request = f.get('vendorSettlementRequests','VREQ-wallet-claim');
  await f.run('pay',{VendorId:'v1',SettlementId:request.SettlementId,RecordVersion:request.__updateTime,RequestId:'wallet-settle',
    Amount:90,Date:'2026-10-08',Reference:'BANK-SETTLE',EvidenceReference:'SLIP',approvalPassword:'test-confirmation'});
  assert.equal(f.get('vendorBalances','v1').PaidCents,9000); assert.equal(f.get('vendorBalances','v1').ReservedCents,0);
  assert.equal(f.list('ledger').length,1,'Paying vendor never debits the child wallet again');
});

test('web shell caches vendor assets and printable requisitions retain the complete rule label', async () => {
  const [shell,client,admin] = await Promise.all([
    readFile(new URL('../sw.js',import.meta.url),'utf8'),
    readFile(new URL('../js/vendor-settlements.js',import.meta.url),'utf8'),
    readFile(new URL('../js/admin.js',import.meta.url),'utf8')
  ]);
  assert.match(shell,/\/css\/vendor-settlements\.css/);
  assert.match(shell,/\/js\/vendor-settlements\.js/);
  assert.match(client,/s\.RuleLabel \|\| JSON\.stringify\(s\.RuleSnapshot/);
  assert.match(client,/mounted\?\.destroy\(\)/);
  assert.match(client,/generation === statementGeneration && vendorId === selected/);
  assert.match(client,/filter\.onchange[\s\S]{0,180}statement = null; statementGeneration\+\+/);
  assert.match(client,/if \(!replaced && !currentStatement\)/);
  assert.match(admin,/active === 'vendorSettlements'\)[\s\S]{0,180}summaryEl\.replaceChildren\(\)/);
});

for (const [edition,section] of [['school','tuckShop'],['faith','restaurant'],['organization','organizationStore']]) {
  test(`${edition} actual checkout, approvals and partial payment use shared vendor accounting`, async () => {
    const f = commerceFixture(edition,section);
    const result = await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor);
    assert.equal(result.sale.Amount,100); assert.equal(f.get(f.collection,'stock1').Quantity,3); assert.equal(f.get('vendorBalances','v1').NetCents,10000);
    assert.ok(result.journal.Lines.some(l => l.AccountCode === '2000' && l.Credit === 100));
    const claim = {VendorId:'v1',RequestId:'claim1',From:'1970-01-01',To:'2099-12-31',Amount:100}; await f.run('requestSettlement',claim,f.actor);
    for (const [Status,role] of [['Accounts Confirmed','Accounts Officer'],['Admin Reviewed','Admin'],['Approved','Director']]) {
      const r = f.get('vendorSettlementRequests','VREQ-claim1'); await f.run('decision',{VendorId:'v1',SettlementId:r.SettlementId,RequestId:`decision-${Status.replaceAll(' ','')}`,
        RecordVersion:r.__updateTime,Status,Notes:'Reviewed',approvalPassword:'test-confirmation'}, {...f.actor,role,username:role});
    }
    const r = f.get('vendorSettlementRequests','VREQ-claim1'); await f.run('pay',{VendorId:'v1',SettlementId:r.SettlementId,RequestId:'pay1',RecordVersion:r.__updateTime,
      Amount:40,Date:'2026-10-08',Reference:'PAY-1',EvidenceReference:'SLIP',approvalPassword:'test-confirmation'},f.actor);
    assert.equal(f.get('vendorBalances','v1').PaidCents,4000); assert.equal(f.get('vendorBalances','v1').ReservedCents,6000);
    assert.equal((await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor)).replayed,true);
    assert.equal(f.get(f.collection,'stock1').Quantity,3); assert.equal(f.list('vendorEarnings').length,1);
  });
}
test('checkout conflict rolls back stock, earnings and journal together; exact restaurant IDs disambiguate names', async () => {
  const f = commerceFixture('faith','restaurant');
  await assert.rejects(f.commerce.previewOrganizationCommerceSale({},'restaurant',{Items:[{Reference:'Water',Quantity:1}]},f.actor),/exact stock/);
  f.conflict(); await assert.rejects(f.commerce.recordManualOrganizationCommerceSale({},f.section,f.body,f.actor),/Conflict/);
  assert.equal(f.get(f.collection,'stock1').Quantity,5); assert.equal(f.list('vendorEarnings').length,0); assert.equal(f.list('accountingJournals').length,0);
});
test('online initialization earns nothing; verified payment posts vendor earning once', async () => {
  const f = commerceFixture('organization','organizationStore'), env = {PAYSTACK_SECRET_KEY:'fixture-only'};
  await assert.rejects(f.commerce.initializeOnlineOrganizationCommerceSale(env,{url:'https://store.example.test'},f.section,{...f.body,CollectionMode:'Vendor collected'},f.actor),/organisation/);
  await f.commerce.initializeOnlineOrganizationCommerceSale(env,{url:'https://store.example.test'},f.section,{...f.body,CustomerEmail:'fixture@example.test'},f.actor);
  assert.equal(f.list('vendorEarnings').length,0); assert.equal(f.get(f.collection,'stock1').Quantity,5);
  const accessReads = f.accessReads.length;
  f.setFeatureFlags({vendorSettlements:false,accounting:false,approvals:false});
  const intent = {SaleId:'sale1',SaleType:f.section};
  const posted = await f.commerce.finalizeOnlineOrganizationCommerceSale(env,intent,{GrossAmount:100,GatewayFee:2,NetAmount:98,Reference:'ONLINE-1',PaidAt:timestamp});
  assert.equal(posted.journal.TotalDebit,100); assert.equal(f.get('vendorBalances','v1').NetCents,10000); assert.equal(f.get(f.collection,'stock1').Quantity,3);
  const replay = await f.commerce.finalizeOnlineOrganizationCommerceSale(env,intent,{GrossAmount:100,GatewayFee:2,NetAmount:98,Reference:'ONLINE-1',PaidAt:timestamp});
  assert.equal(replay.replayed,true); assert.equal(f.list('vendorEarnings').length,1);
  assert.equal(f.accessReads.length,accessReads);
});

test('paid online stock shortage holds claims; completing the original issue releases the hold without new earnings', async () => {
  const f = commerceFixture('organization','organizationStore'), env = {PAYSTACK_SECRET_KEY:'fixture-only'};
  await f.commerce.initializeOnlineOrganizationCommerceSale(env,{url:'https://store.example.test'},f.section,{...f.body,CustomerEmail:'fixture@example.test'},f.actor);
  f.put(f.collection,'stock1',{...f.get(f.collection,'stock1'),Quantity:0});
  const result = await f.commerce.finalizeOnlineOrganizationCommerceSale(env,{SaleId:'sale1',SaleType:f.section},{GrossAmount:100,GatewayFee:2,NetAmount:98,Reference:'PAID',PaidAt:timestamp});
  assert.equal(result.sale.InventoryStatus,'Review Required'); assert.equal(f.get('vendorClaimLots','sale1--v1').SettlementHold,true);
  await assert.rejects(f.run('requestSettlement',{VendorId:'v1',RequestId:'claim1',From:'1970-01-01',To:'2099-12-31',Amount:100},f.actor),/review/);
  assert.equal((await f.run('statement',{VendorId:'v1'},f.actor)).balance.Available,0);
  f.put(f.collection,'stock1',{...f.get(f.collection,'stock1'),Quantity:5});
  const body = {VendorId:'v1',EntryId:'sale1--v1',RequestId:'issue1',EvidenceReference:'Delivery slip',Notes:'Stock received and physical order issued',approvalPassword:'test-confirmation'};
  await f.run('completeInventoryReview',body,f.actor,{commerce:f.commerce});
  assert.equal(f.get(f.collection,'stock1').Quantity,3); assert.equal(f.get('vendorClaimLots','sale1--v1').SettlementHold,false);
  assert.equal(f.get('vendorBalances','v1').NetCents,10000); assert.equal(f.get('vendorBalances','v1').ReviewRequired,false);
  assert.equal(f.list('accountingJournals').length,1);
  assert.equal((await f.run('completeInventoryReview',body,f.actor,{commerce:f.commerce})).replayed,true);
  assert.equal(f.get(f.collection,'stock1').Quantity,3);
});

const stock = (extra = {}) => ({ BranchId:'main',OrganisationEdition:'school',SchoolSection:'Secondary',ItemCode:'WATER',ItemName:'Water',
  Quantity:37,Price:100,SalePrice:100,Category:'Drinks',Unit:'bottle',Active:'YES',VendorId:'',Barcode:'keep-barcode',...extra });
const createRow = (extra = {}) => ({RowNumber:2,ItemCode:'WATER',ItemName:'Water',Owner:'v1',Store:'tuckShop',Quantity:'5',Price:'100',...extra});
async function importPreview(f, Mode, Rows, actor = user, RequestId = 'import1') {
  const preview = await f.run('previewProductImport',{Mode,Rows},actor);
  return {preview,body:{Mode,Rows,RequestId,Confirmed:true,PreviewDigest:preview.PreviewDigest}};
}
test('ownership batch previews are read-only and assign existing stock without changing any other fields', async () => {
  const f = fixture([['tuckShopInventory','stock1',stock()]]);
  const original = structuredClone(f.get('tuckShopInventory','stock1'));
  const {preview,body} = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'Vendor v1',Quantity:'0',Price:'1',Category:'do not use',RowNumber:2}]);
  assert.equal(preview.valid,true); assert.equal(preview.rows[0].Status,'Assign owner'); assert.equal(preview.rows[0].Quantity,37);
  assert.equal(f.commits.length,0);
  const result = await f.run('importProducts',body);
  assert.equal(result.assigned,1);
  const saved = f.get('tuckShopInventory','stock1');
  for (const key of ['ItemName','ItemCode','Quantity','Price','SalePrice','Category','Unit','Active','Barcode','SchoolSection']) assert.equal(saved[key],original[key]);
  assert.equal(saved.VendorId,'v1');
  assert.ok(f.commits[0].every(w=>['tuckShopInventory','accountingAudit','vendorSettlementOperations'].includes(w.collectionPath)));
  assert.equal(f.list('accountingJournals').length,0); assert.equal(f.list('vendorBalances').length,0);
});
test('reassigning a product preserves earlier vendor earnings and allows explicit organisation ownership', async () => {
  const f = fixture([['commerceVendors','v2',vendor('v2')],['tuckShopInventory','stock1',stock({VendorId:'v1'})]]);
  await f.sale(); const earnings = structuredClone(f.get('vendorEarnings','sale1--v1'));
  const first = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'v2'}]);
  await f.run('importProducts',first.body);
  assert.equal(f.get('tuckShopInventory','stock1').VendorId,'v2'); assert.deepEqual(f.get('vendorEarnings','sale1--v1'),earnings);
  const second = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'ORGANISATION'}],user,'import2');
  await f.run('importProducts',second.body); assert.equal(f.get('tuckShopInventory','stock1').VendorId,'');
  assert.deepEqual(f.get('vendorEarnings','sale1--v1'),earnings);
});
test('ownership batch retries replay even after stock changes; changed rows cannot reuse the request', async () => {
  const f = fixture([['tuckShopInventory','stock1',stock()]]);
  const {body} = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'v1'}]);
  await f.run('importProducts',body); f.put('tuckShopInventory','stock1',{...f.get('tuckShopInventory','stock1'),Quantity:36});
  assert.equal((await f.run('importProducts',body)).replayed,true); assert.equal(f.commits.length,1);
  assert.equal(f.get('tuckShopInventory','stock1').Quantity,36);
  await assert.rejects(f.run('importProducts',{...body,Rows:[{InventoryId:'stock1',Owner:'School'}]}),/another operation/);
});
test('stale stock or vendor previews stop the entire batch before any write', async () => {
  for (const change of ['stock','vendor']) {
    const f = fixture([['tuckShopInventory','stock1',stock()],['tuckShopInventory','stock2',stock({ItemCode:'PEN',ItemName:'Pen'})]]);
    const {body} = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'v1'},{InventoryId:'stock2',Owner:'v1'}]);
    if (change === 'stock') f.put('tuckShopInventory','stock1',{...f.get('tuckShopInventory','stock1'),Quantity:36});
    else f.put('commerceVendors','v1',vendor('v1',{Name:'Updated owner'}));
    await assert.rejects(f.run('importProducts',body),/changed/); assert.equal(f.commits.length,0); assert.equal(f.get('tuckShopInventory','stock2').VendorId,'');
  }
});
test('atomic commit conflict leaves every stock record and operation unchanged', async () => {
  const f = fixture([['tuckShopInventory','stock1',stock()]]);
  const {body} = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'v1'}]);
  f.conflict(); await assert.rejects(f.run('importProducts',body),/nothing was partially/);
  assert.equal(f.get('tuckShopInventory','stock1').VendorId,''); assert.equal(f.list('vendorSettlementOperations').length,0);
  assert.equal((await f.run('importProducts',body)).assigned,1);
});
test('invalid owner, ambiguous name, inactive vendor, missing stock and duplicate rows block import', async () => {
  const f = fixture([['commerceVendors','v2',vendor('v2',{Name:'Vendor v1'})],['commerceVendors','inactive',vendor('inactive',{Active:'NO'})],['tuckShopInventory','stock1',stock()]]);
  for (const Rows of [[{InventoryId:'stock1',Owner:'missing'}],[{InventoryId:'stock1',Owner:'Vendor v1'}],
    [{InventoryId:'stock1',Owner:'inactive'}],[{InventoryId:'missing',Owner:'v1'}],[{InventoryId:'stock1',Owner:''}],
    [{InventoryId:'stock1',Owner:'v1'},{InventoryId:'stock1',Owner:'v2'}]]) {
    const {preview,body} = await importPreview(f,'assign',Rows); assert.equal(preview.valid,false);
    await assert.rejects(f.run('importProducts',body),/invalid/);
  }
  assert.equal(f.commits.length,0);
  assert.equal((await f.run('previewProductImport',{Mode:'assign',Rows:[{InventoryId:'stock1',Owner:'v1'}]})).valid,true);
});
test('CSV cannot move stock across branches, editions or school sections', async () => {
  const f = fixture([['commerceVendors','primary',vendor('primary',{SchoolSection:'Primary'})],
    ['commerceVendors','other',vendor('other',{ScopeKey:'school--other',BranchId:'other'})],
    ['tuckShopInventory','stock1',stock()],['tuckShopInventory','foreign',stock({BranchId:'other'})],
    ['tuckShopInventory','faith',stock({OrganisationEdition:'faith'})]]);
  for (const row of [{InventoryId:'stock1',Owner:'primary'},{InventoryId:'stock1',Owner:'other'},
    {InventoryId:'foreign',Owner:'v1'},{InventoryId:'faith',Owner:'v1'},{InventoryId:'stock1',Owner:'v1',SchoolSection:'Primary'}]) {
    assert.equal((await f.run('previewProductImport',{Mode:'assign',Rows:[row]})).valid,false);
  }
  assert.equal((await f.run('previewProductImport',{Mode:'assign',Rows:[{InventoryId:'stock1',Owner:'v1'}]}, {...user,schoolSectionAccess:'Primary'})).valid,false);
  assert.equal(f.commits.length,0);
});
test('an out-of-scope stock ID does not disclose its product, quantity, price or owner in a preview', async () => {
  const f = fixture([['tuckShopInventory','foreign',stock({BranchId:'other',ItemName:'Private item',Quantity:1234,Price:9876,VendorId:'private-owner'})]]);
  const preview = await f.run('previewProductImport',{Mode:'assign',Rows:[{InventoryId:'foreign',Owner:'v1'}]});
  assert.equal(preview.valid,false);
  assert.ok(!JSON.stringify(preview).includes('Private item')); assert.ok(!JSON.stringify(preview).includes('private-owner'));
  assert.notEqual(preview.rows[0].Quantity,1234); assert.notEqual(preview.rows[0].Price,9876);
});
test('invalid owners still show permitted existing product details for correction without any writes', async () => {
  const f = fixture([['tuckShopInventory','stock1',stock()]]);
  const preview = await f.run('previewProductImport',{Mode:'assign',Rows:[{InventoryId:'stock1',Owner:'Unknown vendor'}]});
  assert.equal(preview.valid,false); assert.equal(preview.rows[0].ItemName,'Water'); assert.equal(preview.rows[0].Owner,'Unknown vendor');
  assert.equal(preview.rows[0].Quantity,37); assert.equal(f.commits.length,0);
});
test('batch action enforces staff permission, read-only subscription and explicit confirmation', async () => {
  const f = fixture(); const Rows = [createRow()];
  for (const actor of [{...user,allowedSections:[]},{...user,role:'Vendor User'},{...user,username:''}]) {
    await assert.rejects(f.run('previewProductImport',{Mode:'create',Rows},actor));
  }
  const readOnly = {...user,subscriptionReadOnly:true};
  const {preview,body} = await importPreview(f,'create',Rows,readOnly);
  assert.equal(preview.valid,true);
  await assert.rejects(f.run('importProducts',body,readOnly),/read-only/);
  await assert.rejects(f.run('importProducts',{...body,Confirmed:false}),/confirm/);
  assert.equal(f.commits.length,0);
});
test('create-only import skips existing stock; identical product codes for different owners remain separate', async () => {
  const f = fixture([['commerceVendors','v2',vendor('v2')],['tuckShopInventory','old',stock({VendorId:'v1'})]]);
  const old = structuredClone(f.get('tuckShopInventory','old'));
  const {preview,body} = await importPreview(f,'create',[createRow(),createRow({Owner:'v2',RowNumber:3})]);
  assert.equal(preview.rows[0].Status,'Skip existing'); assert.equal(preview.rows[1].Status,'Create');
  const result = await f.run('importProducts',body); assert.equal(result.created,1); assert.equal(result.skipped,1);
  assert.deepEqual(f.get('tuckShopInventory','old'),old); assert.equal(f.list('tuckShopInventory').length,2);
  const replayPreview = await importPreview(f,'create',[createRow({Owner:'v2'})],user,'new-upload');
  assert.equal(replayPreview.preview.rows[0].Status,'Skip existing');
  await f.run('importProducts',replayPreview.body); assert.equal(f.list('tuckShopInventory').length,2);
});
test('preview rejects mismatched item identity and ambiguous legacy SKU instead of overwriting stock', async () => {
  const f = fixture([['tuckShopInventory','stock1',stock({VendorId:'v1'})],['tuckShopInventory','stock2',stock({VendorId:'v1'})]]);
  for (const [Mode,Rows] of [['create',[createRow()]],['assign',[{InventoryId:'stock1',Owner:'v1',ItemName:'Other'}]],
    ['assign',[{InventoryId:'stock1',Owner:'v1',ItemCode:'Other'}]]]) {
    assert.equal((await f.run('previewProductImport',{Mode,Rows})).valid,false);
  }
  assert.equal(f.commits.length,0);
});
test('batch bounds are enforced and audit / operation fingerprints never capture arbitrary credentials', async () => {
  const f = fixture();
  await assert.rejects(f.run('previewProductImport',{Mode:'create',Rows:Array.from({length:21},()=>createRow())}),/20/);
  await assert.rejects(f.run('previewProductImport',{Mode:'create',Rows:[createRow({ItemName:'a'.repeat(62000)})]}),/60 KB/);
  const {body} = await importPreview(f,'create',[createRow({approvalPassword:'secret-row-value',Secret:'secret-row-value'})]);
  await f.run('importProducts',{...body,approvalPassword:'secret-top-level'});
  assert.ok(!JSON.stringify(f.commits).includes('secret-row-value')); assert.ok(!JSON.stringify(f.commits).includes('secret-top-level'));
});
for (const edition of ['school','faith','organization']) test(`${edition} existing-owner assignment and new-product import use the same safe backend`, async () => {
  const Section = edition === 'school' ? 'tuckShop' : 'organizationStore';
  const collection = edition === 'school' ? 'tuckShopInventory' : 'storeItems';
  const f = fixture([['commerceVendors','v1',vendor('v1',{OrganisationEdition:edition,ScopeKey:`${edition}--main`,SchoolSection:edition === 'school' ? 'Secondary' : 'All'})],
    [collection,'stock1',stock({OrganisationEdition:edition,SchoolSection:edition === 'school' ? 'Secondary' : 'All'})]]);
  const actor = {...user,edition};
  const assign = await importPreview(f,'assign',[{InventoryId:'stock1',Owner:'v1',Store:Section}],actor);
  assert.equal((await f.run('importProducts',assign.body,actor)).assigned,1);
  const add = await importPreview(f,'create',[createRow({ItemCode:'PEN',ItemName:'Pen',Store:Section})],actor,'add');
  assert.equal((await f.run('importProducts',add.body,actor)).created,1);
  assert.equal(f.get(collection,'stock1').Quantity,37); assert.equal(f.list('accountingJournals').length,0);
});
test('faith restaurant imports are supported and school users cannot select non-school stores', async () => {
  const f = fixture([['commerceVendors','v1',vendor('v1',{OrganisationEdition:'faith',ScopeKey:'faith--main',SchoolSection:'All'})]]);
  const {body} = await importPreview(f,'create',[createRow({Store:'Restaurant'})],{...user,edition:'faith'});
  await f.run('importProducts',body,{...user,edition:'faith'}); assert.equal(f.list('restaurantInventory').length,1);
  assert.equal((await f.run('previewProductImport',{Mode:'create',Rows:[createRow({Store:'Restaurant',Owner:'School'})]})).valid,false);
});

const vendorActor = { ...user,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements','tuckShop'] };
const productBody = (extra = {}) => ({RequestId:'new-product',VendorId:'v1',Section:'tuckShop',InventoryId:'new-stock',
  ItemName:'Sample bread',Price:50,Quantity:10,Category:'Bakery',Unit:'loaf',Active:'YES',...extra});
function productFixture(immediate = false) {
  return fixture([['commerceVendors','v1',vendor('v1',{LoginUsername:'seller'})],
    ['settings','vendor-settlement-school--main',{...settings,ProductPolicy:{RequireNewApproval:!immediate,RequireEditApproval:!immediate,RequireStockApproval:!immediate}}]]);
}
async function reviewProduct(f,result,Decision = 'Approved',actor = user) {
  const row = f.get('vendorProductChanges',result.ChangeId);
  const body = {ChangeId:row.ChangeId,RecordVersion:row.__updateTime,Decision,Notes:'Checked delivery and ownership',RequestId:`review-${row.ChangeId}`};
  return {body,result:await f.run('reviewProductChange',body,actor)};
}
test('vendor products are enabled without granting ownership transfers and count only linked stock',async () => {
  const f = productFixture();
  for (const [id,vendorId] of [['mine','v1'],['school',''],['other','v2']]) f.put('tuckShopInventory',id,stock({VendorId:vendorId}));
  f.put('commerceVendors','v2',vendor('v2',{LoginUsername:'another'}));
  const boot = await f.run('bootstrap',{},vendorActor);
  assert.equal(boot.capabilities.products,true); assert.equal(boot.capabilities.operate,false); assert.equal(boot.capabilities.reviewProducts,false);
  assert.equal(boot.productCount,1); assert.equal(boot.products[0].InventoryId,'mine');
  assert.deepEqual(boot.productPolicy,{RequireNewApproval:true,RequireEditApproval:true,RequireStockApproval:true});
  assert.equal((await f.run('bootstrap')).productCount,3);
});
test('new vendor product defaults to pending; staff approval creates stock once without financial entries',async () => {
  const f = productFixture();
  const result = await f.run('saveProduct',productBody(),vendorActor);
  assert.equal(result.pending,true); assert.equal(f.get('tuckShopInventory','new-stock'),undefined);
  assert.equal((await f.run('bootstrap',{},vendorActor)).productChanges.length,1);
  assert.equal((await f.run('saveProduct',productBody(),vendorActor)).replayed,true);
  assert.equal(f.list('vendorProductChanges').length,1);
  const {body} = await reviewProduct(f,result);
  assert.equal(f.get('tuckShopInventory','new-stock').Quantity,10); assert.equal(f.list('tuckShopMovements').length,1);
  assert.equal((await f.run('reviewProductChange',body)).replayed,true); assert.equal(f.list('tuckShopMovements').length,1);
  for (const c of ['ledger','accountingJournals','vendorEarnings','vendorBalances']) assert.equal(f.list(c).length,0);
});
test('vendor approval and other-owner / branch / section / organisation edits fail closed',async () => {
  const f = productFixture(true);
  const other = stock({VendorId:'v2'}); f.put('tuckShopInventory','other',other);
  for (const extra of [{VendorId:'v2'},{VendorId:'ORGANISATION'},{Section:'restaurant'},
    {InventoryId:'other',RecordVersion:f.get('tuckShopInventory','other').__updateTime}])
    await assert.rejects(f.run('saveProduct',productBody(extra),vendorActor));
  for (const change of [{branchId:'another'},{schoolSectionAccess:'Primary'},{username:'another'},{role:'Teacher'},{subscriptionReadOnly:true}])
    await assert.rejects(f.run('saveProduct',productBody(),{...vendorActor,...change}));
  assert.equal(f.commits.length,0);
  const pending = productFixture(), result = await pending.run('saveProduct',productBody(),vendorActor);
  await assert.rejects(reviewProduct(pending,result,'Approved',vendorActor),/role/);
  assert.equal(pending.get('tuckShopInventory','new-stock'),undefined);
});
test('vendor cannot overwrite stock or transfer ownership on an existing product',async () => {
  const f = productFixture(true); await f.run('saveProduct',productBody(),vendorActor);
  const row = f.get('tuckShopInventory','new-stock'), before = f.commits.length;
  await assert.rejects(f.run('saveProduct',productBody({RequestId:'wrong-stock',RecordVersion:row.__updateTime,Quantity:1000}),vendorActor),/delivery/);
  await assert.rejects(f.run('saveProduct',productBody({RequestId:'missing-version'}),vendorActor),/current version/);
  assert.equal(f.commits.length,before); assert.equal(f.get('tuckShopInventory','new-stock').Quantity,10);
});
test('pending edit and delivery merge fresh stock after intervening sales; approval cannot apply twice',async () => {
  const f = productFixture(); f.put('tuckShopInventory','new-stock',stock({VendorId:'v1',Quantity:10}));
  const base = f.get('tuckShopInventory','new-stock');
  const edit = await f.run('saveProduct',productBody({RequestId:'edit',RecordVersion:base.__updateTime,Quantity:10,Price:75}),vendorActor);
  const delivery = await f.run('recordProductDelivery',productBody({RequestId:'delivery',RecordVersion:base.__updateTime,Quantity:6,Reference:'DEL-1',Notes:'New delivery'}),vendorActor);
  f.put('tuckShopInventory','new-stock',{...base,Quantity:4}); // Six units sold while school reviews requests.
  await reviewProduct(f,edit); assert.equal(f.get('tuckShopInventory','new-stock').Quantity,4); assert.equal(f.get('tuckShopInventory','new-stock').Price,75);
  const {body} = await reviewProduct(f,delivery);
  assert.equal(f.get('tuckShopInventory','new-stock').Quantity,10);
  assert.equal(f.list('tuckShopMovements')[0].QuantityBefore,4); assert.equal(f.list('tuckShopMovements')[0].Quantity,6);
  await f.run('reviewProductChange',body); assert.equal(f.get('tuckShopInventory','new-stock').Quantity,10);
});
test('conflicting product details and revoked vendor links cannot be approved, but requests can be rejected',async () => {
  for (const revoke of [false,true]) {
    const f = productFixture(); f.put('tuckShopInventory','new-stock',stock({VendorId:'v1',Quantity:10}));
    const original = f.get('tuckShopInventory','new-stock');
    const result = await f.run('saveProduct',productBody({RecordVersion:original.__updateTime,Price:75}),vendorActor);
    if (revoke) f.put('commerceVendors','v1',vendor('v1',{LoginUsername:'new-login'}));
    else f.put('tuckShopInventory','new-stock',{...original,Price:175});
    await assert.rejects(reviewProduct(f,result),/fresh|linked/);
    await reviewProduct(f,result,'Rejected'); assert.equal(f.get('vendorProductChanges',result.ChangeId).Status,'Rejected');
  }
});
test('immediate product edit / delivery retries are idempotent and stock changes are atomic',async () => {
  const f = productFixture(true); await f.run('saveProduct',productBody(),vendorActor);
  let row = f.get('tuckShopInventory','new-stock');
  const edit = productBody({RequestId:'edit',RecordVersion:row.__updateTime,Price:80}); delete edit.Quantity;
  await f.run('saveProduct',edit,vendorActor); await f.run('saveProduct',edit,vendorActor);
  row = f.get('tuckShopInventory','new-stock');
  const delivery = productBody({RequestId:'delivery',RecordVersion:row.__updateTime,Quantity:5,Reference:'DEL-1',Notes:'Five delivered'});
  f.conflict(); await assert.rejects(f.run('recordProductDelivery',delivery,vendorActor),/changed/);
  assert.equal(f.get('tuckShopInventory','new-stock').Quantity,10);
  await f.run('recordProductDelivery',delivery,vendorActor);
  assert.equal((await f.run('recordProductDelivery',delivery,vendorActor)).replayed,true);
  assert.equal(f.get('tuckShopInventory','new-stock').Quantity,15); assert.equal(f.list('tuckShopMovements').length,2);
  await assert.rejects(f.run('recordProductDelivery',{...delivery,Quantity:6},vendorActor),/another operation/);
  for (const Quantity of [-1,0,1.5,NaN,Number.MAX_SAFE_INTEGER]) {
    row = f.get('tuckShopInventory','new-stock');
    await assert.rejects(f.run('recordProductDelivery',{...delivery,RequestId:`invalid-${String(Quantity).replace('.','-')}`,RecordVersion:row.__updateTime,Quantity},vendorActor));
  }
});
test('school approval controls are separately authorized and never overwrite settlement settings',async () => {
  const f = productFixture(); const before = structuredClone(f.get('settings','vendor-settlement-school--main'));
  const body = {RecordVersion:before.__updateTime,RequireNewApproval:false,RequireEditApproval:true,RequireStockApproval:false};
  await assert.rejects(f.run('saveProductPolicy',body,vendorActor));
  await assert.rejects(f.run('saveProductPolicy',body,{...user,schoolSectionAccess:'Secondary'}),/branch-wide/);
  await assert.rejects(f.run('saveProductPolicy',{...body,RequireNewApproval:'false'}),/approval setting/);
  await f.run('saveProductPolicy',body);
  const after = f.get('settings','vendor-settlement-school--main');
  for (const key of ['Enabled','AccountingConfirmed','PayableAccount','CommissionAccount','VendorReceivableAccount','RuleHistory']) assert.deepEqual(after[key],before[key]);
  assert.deepEqual(after.ProductPolicy,{RequireNewApproval:false,RequireEditApproval:true,RequireStockApproval:false});
  await assert.rejects(f.run('saveProductPolicy',body),/changed/);
});

for (const [edition,section] of [['school','tuckShop'],['faith','organizationStore'],['faith','restaurant'],['organization','organizationStore'],['organization','restaurant']]) {
  test(`${edition} ${section}: Accounts independently controls new-item and restock approval`,async () => {
    for (const RequireNewApproval of [true,false]) for (const RequireStockApproval of [true,false]) {
      const f = commerceFixture(edition,section,{firestoreRoundTrip:true});
      f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
      const actor = {...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements',section]};
      const settingsId = `vendor-settlement-${edition}--main`;
      await f.run('saveProductPolicy',{RecordVersion:f.get('settings',settingsId).__updateTime,
        RequireNewApproval,RequireStockApproval,RequireEditApproval:true},f.actor);
      const saved = f.get('settings',settingsId);
      assert.equal(saved.ProductPolicyUpdatedBy,f.actor.username);
      assert.equal(saved.Enabled,true); assert.equal(saved.PayableAccount,'2000');
      const created = await f.run('saveProduct',productBody({Section:section}),actor);
      assert.equal(created.pending,RequireNewApproval);
      assert.equal(!!f.get(f.collection,'new-stock'),!RequireNewApproval);
      const deliveryBody = {RequestId:'restock-policy',Section:section,InventoryId:'stock1',VendorId:'v1',
        RecordVersion:f.get(f.collection,'stock1').__updateTime,Quantity:6,Reference:'DELIVERY',Notes:'Checked delivery'};
      const delivery = await f.run('recordProductDelivery',deliveryBody,actor);
      assert.equal(delivery.pending,RequireStockApproval);
      assert.equal(f.get(f.collection,'stock1').Quantity,RequireStockApproval ? 5 : 11);
      await f.run('recordProductDelivery',deliveryBody,actor);
      assert.equal(f.get(f.collection,'stock1').Quantity,RequireStockApproval ? 5 : 11);
      // Toggling the policy never auto-applies previously pending requests.
      await f.run('saveProductPolicy',{RecordVersion:saved.__updateTime,
        RequireNewApproval:false,RequireStockApproval:false,RequireEditApproval:true},f.actor);
      if (created.pending) assert.equal(f.get('vendorProductChanges',created.ChangeId).Status,'Pending');
      if (delivery.pending) assert.equal(f.get(f.collection,'stock1').Quantity,5);
      for (const c of ['ledger','accountingJournals','vendorEarnings','vendorBalances']) assert.equal(f.list(c).length,0);
    }
  });

  test(`${edition} ${section}: revoke blocks stale carts, preserves records, and Accounts can restore`,async () => {
    const f = commerceFixture(edition,section,{firestoreRoundTrip:true});
    f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
    const actor = {...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements',section]};
    const before = structuredClone(f.get(f.collection,'stock1'));
    await f.commerce.previewOrganizationCommerceSale({},section,f.body,f.actor);
    const body = {RequestId:'revoke-stock',Section:section,InventoryId:'stock1',RecordVersion:before.__updateTime,
      Revoked:true,Notes:'Not approved for sale'};
    await f.run('setProductAvailability',body,f.actor);
    assert.equal((await f.run('setProductAvailability',body,f.actor)).replayed,true);
    const revoked = f.get(f.collection,'stock1');
    assert.equal(revoked.Active,'NO'); assert.equal(revoked.VendorSaleRevoked,true);
    for (const key of ['Quantity','Price','VendorId','ItemCode','SchoolSection']) assert.equal(revoked[key],before[key]);
    const boot = await f.run('bootstrap',{},actor);
    assert.equal(boot.products.find(p=>p.InventoryId==='stock1').VendorSaleRevoked,true);
    assert.equal((await f.pos({},actor,{action:'salesBootstrap',Section:section})).products.find(p=>p.InventoryId==='stock1').Active,'NO');
    await assert.rejects(f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor),/not available for sale/);
    await assert.rejects(f.run('saveProduct',productBody({Section:section,InventoryId:'stock1',RequestId:'vendor-restore',
      RecordVersion:revoked.__updateTime,Quantity:5}),actor),/revoked/);
    await assert.rejects(f.run('setProductAvailability',{...body,Revoked:false,RequestId:'vendor-restore'},actor),/role/);
    // Even a stale client that resets Active must not bypass the revocation marker at checkout.
    f.put(f.collection,'stock1',{...revoked,Active:'YES'});
    await assert.rejects(f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor),/not available for sale/);
    await f.run('setProductAvailability',{...body,RequestId:'restore-stock',Revoked:false,Notes:'Approved after review',
      RecordVersion:f.get(f.collection,'stock1').__updateTime},f.actor);
    assert.equal(f.get(f.collection,'stock1').Active,'YES'); assert.equal(f.get(f.collection,'stock1').VendorSaleRevoked,false);
    assert.equal(f.get(f.collection,'stock1').Quantity,5);
    assert.deepEqual(f.list('accountingAudit').map(r=>r.Action),['VENDOR PRODUCT REVOKED','VENDOR PRODUCT RESTORED']);
    for (const c of ['ledger','accountingJournals','vendorEarnings','vendorBalances','commerceSales']) assert.equal(f.list(c).length,0);
    await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor);
    assert.equal(f.get(f.collection,'stock1').Quantity,3);
  });
}

test('revoke validates permission, scope, reasons, versions and atomic conflicts before changing stock',async () => {
  const f = productFixture(true); await f.run('saveProduct',productBody(),vendorActor);
  const row = f.get('tuckShopInventory','new-stock');
  const body = {RequestId:'revoke',InventoryId:'new-stock',Section:'tuckShop',RecordVersion:row.__updateTime,Revoked:true,Notes:'Accounts review'};
  const before = f.commits.length;
  for (const patch of [{Notes:''},{Notes:'x'.repeat(2001)},{Revoked:'true'},{RecordVersion:'stale'},{Section:'restaurant'}])
    await assert.rejects(f.run('setProductAvailability',{...body,...patch}));
  for (const patch of [{role:'Vendor User'},{role:'Tuck Shop User'},{role:'Admin'},{subscriptionReadOnly:true},
    {branchId:'other'},{schoolSectionAccess:'Primary'}]) await assert.rejects(f.run('setProductAvailability',body,{...user,...patch}));
  f.put('tuckShopInventory','school-stock',stock({VendorId:''}));
  await assert.rejects(f.run('setProductAvailability',{...body,InventoryId:'school-stock'}),/vendor-owned/);
  f.conflict(); await assert.rejects(f.run('setProductAvailability',body),/changed/);
  assert.equal(f.commits.length,before); assert.equal(f.get('tuckShopInventory','new-stock').Active,'YES');
  await f.run('setProductAvailability',body);
  await assert.rejects(f.run('setProductAvailability',{...body,Notes:'Different reason'}),/another operation/);
  const revoked = f.get('tuckShopInventory','new-stock');
  await f.run('recordProductDelivery',productBody({RequestId:'revoked-restock',RecordVersion:revoked.__updateTime,
    Quantity:4,Reference:'DELIVERY',Notes:'Four received'}),vendorActor);
  assert.equal(f.get('tuckShopInventory','new-stock').Quantity,14);
  assert.equal(f.get('tuckShopInventory','new-stock').Active,'NO');
  assert.equal(f.get('tuckShopInventory','new-stock').VendorSaleRevoked,true);
});

test('revoking a product blocks earlier pending edits from reactivating it and prevents wallet deductions',async () => {
  const f = commerceFixture();
  f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
  const actor = {...vendorActor};
  const row = f.get(f.collection,'stock1');
  const edit = await f.run('saveProduct',productBody({InventoryId:'stock1',RecordVersion:row.__updateTime,Quantity:5}),actor);
  await f.run('setProductAvailability',{RequestId:'revoke',InventoryId:'stock1',Section:'tuckShop',RecordVersion:row.__updateTime,Revoked:true,Notes:'Review'},f.actor);
  await assert.rejects(reviewProduct(f,edit),/revoked/);
  f.put('students','child',{AccountRef:'child',BranchId:'main',SchoolSection:'Secondary',OpeningWallet:500});
  await assert.rejects(f.commerce.prepareTuckShopWalletCart({}, {Items:[{Reference:'stock1',Quantity:1}]},f.actor),/not available for sale/);
  assert.equal(f.list('ledger').length,0);
  assert.equal(f.get(f.collection,'stock1').Quantity,5);
});
test('vendor CSV auto-assigns only own linked owners and submits read-only previews for approval',async () => {
  const f = productFixture();
  const {preview,body} = await importPreview(f,'create',[createRow({Owner:''})],vendorActor);
  assert.equal(preview.valid,true); assert.equal(preview.approvalRequired,true); assert.equal(preview.rows[0].VendorId,'v1'); assert.equal(f.commits.length,0);
  const saved = await f.run('importProducts',body,vendorActor); assert.equal(saved.pending,1); assert.equal(saved.created,0);
  assert.equal(f.list('tuckShopInventory').length,0);
  await f.run('importProducts',body,vendorActor); assert.equal(f.list('vendorProductChanges').length,1);
  const change = f.list('vendorProductChanges')[0]; await reviewProduct(f,change);
  assert.equal(f.get('tuckShopInventory',preview.rows[0].InventoryId).Quantity,5);
});
test('vendor CSV cannot assign existing owners, import organisation stock or select unrelated vendors',async () => {
  const f = productFixture();
  for (const Owner of ['ORGANISATION','v2','Another vendor']) await assert.rejects(importPreview(f,'create',[createRow({Owner})],vendorActor),/linked vendor/);
  await assert.rejects(importPreview(f,'assign',[{InventoryId:'foreign-secret',Owner:'v1'}],vendorActor),/Ownership transfers/);
  f.put('commerceVendors','v2',vendor('v2',{LoginUsername:'seller'}));
  await assert.rejects(importPreview(f,'create',[createRow({Owner:''})],vendorActor),/linked vendor/);
  assert.equal((await importPreview(f,'create',[createRow({Owner:'v2'})],vendorActor)).preview.valid,true);
  assert.equal(f.commits.length,0);
});
test('vendor CSV rechecks approval policy; immediate imports preserve stock and retry only once',async () => {
  const f = productFixture(); const initial = await importPreview(f,'create',[createRow()],vendorActor);
  f.put('settings','vendor-settlement-school--main',{...settings,ProductPolicy:{RequireNewApproval:false}});
  await assert.rejects(f.run('importProducts',initial.body,vendorActor),/changed/); assert.equal(f.commits.length,0);
  const {body,preview} = await importPreview(f,'create',[createRow()],vendorActor,'direct-csv');
  assert.equal((await f.run('importProducts',body,vendorActor)).created,1);
  await f.run('importProducts',body,vendorActor); assert.equal(f.list('tuckShopInventory').length,1); assert.equal(f.list('tuckShopMovements').length,1);
  const item = f.get('tuckShopInventory',preview.rows[0].InventoryId); f.put('tuckShopInventory',item.__id,{...item,Quantity:2});
  const again = await importPreview(f,'create',[createRow({Quantity:999})],vendorActor,'new-file');
  assert.equal((await f.run('importProducts',again.body,vendorActor)).skipped,1); assert.equal(f.get('tuckShopInventory',item.__id).Quantity,2);
});
for (const [edition,section] of [['school','tuckShop'],['faith','restaurant'],['organization','organizationStore']]) {
  test(`${edition} newly registered vendor product sells with a single stock decrement and balanced earnings`,async () => {
    const f = commerceFixture(edition,section,{firestoreRoundTrip:true});
    f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller'});
    const actor = {...f.actor,username:'seller',role:'Vendor User',allowedSections:['vendorSettlements',section]};
    const created = await f.run('saveProduct',productBody({Section:section}),actor);
    await reviewProduct(f,created,'Approved',f.actor);
    const saleBody = {action:'recordVendorSale',Section:section,SaleRequestId:'added-product-sale',Items:[{Reference:'new-stock',Quantity:2}],PaymentMethod:'Cash',CollectionMode:'School collected',ExpectedAmount:100,Confirmed:true};
    if (edition === 'school') { saleBody.CustomerType='Staff'; saleBody.CustomerRef='staff-1'; f.put('staffUsers','staff-1',{Username:'staff-1',DisplayName:'Sample staff',BranchId:'main',SchoolSectionAccess:'All',Active:'YES'}); }
    await f.pos({},actor,saleBody); assert.equal(f.get(f.collection,'new-stock').Quantity,8);
    assert.equal((await f.pos({},actor,saleBody)).replayed,true); assert.equal(f.get(f.collection,'new-stock').Quantity,8);
    assert.equal(f.list('vendorEarnings').length,1); assert.equal(f.get('vendorBalances','v1').NetCents,10000);
    for (const journal of f.list('accountingJournals')) assert.equal(journal.TotalDebit,journal.TotalCredit);
    await assert.rejects(f.pos({},actor,{...saleBody,SaleRequestId:'too-many',Items:[{Reference:'new-stock',Quantity:9}],ExpectedAmount:450}),/stock|available/i);
    assert.equal(f.get(f.collection,'new-stock').Quantity,8); assert.equal(f.list('vendorEarnings').length,1);
  });
}
for (const [edition, section] of [['faith','organizationStore'], ['faith','restaurant'], ['organization','organizationStore'], ['school','tuckShop']]) {
  test(`${edition}/${section}: organisation-sales toggle preserves records, blocks stale carts, and keeps the vendor counter available`, async () => {
    const f = commerceFixture(edition, section);
    f.put('commerceVendors','v1',{...f.get('commerceVendors','v1'),LoginUsername:'seller',PosEnabled:true});
    const seller={...f.actor,role:'Vendor User',username:'seller',allowedSections:['vendorSettlements',section]};
    const change=Enabled=>f.run('setOrganisationSales',{VendorId:'v1',Enabled,RecordVersion:f.get('commerceVendors','v1').__updateTime},f.actor);
    const before=JSON.stringify([...f.store].filter(([key])=>!key.startsWith('commerceVendors/')));
    await change(false);
    assert.equal(JSON.stringify([...f.store].filter(([key])=>!key.startsWith('commerceVendors/')&&!key.startsWith('accountingAudit/'))),before);
    assert.equal(f.get('commerceVendors','v1').PosEnabled,true);
    await assert.rejects(f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor));
    assert.equal(f.get(f.collection,'stock1').Quantity,5);assert.equal(f.list('vendorEarnings').length,0);
    if(section==='organizationStore')assert.equal((await f.commerce.listPublicOrganizationStoreItems({},'main',edition)).length,0);
    const result=await f.commerce.recordManualOrganizationCommerceSale({},section,{...f.body,SaleRequestId:'vendor-sale'},seller);
    assert.equal(result.ok,true);assert.equal(f.get(f.collection,'stock1').Quantity,3);
    await change(true);
    if(section==='organizationStore')assert.equal((await f.commerce.listPublicOrganizationStoreItems({},'main',edition))[0].VendorName,'Vendor v1');
    await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor);
    assert.equal(f.get(f.collection,'stock1').Quantity,1);
    const saved=JSON.stringify(f.list('organizationCommerceSales'));
    await change(false);
    assert.equal((await f.commerce.recordManualOrganizationCommerceSale({},section,f.body,f.actor)).replayed,true);
    assert.equal(JSON.stringify(f.list('organizationCommerceSales')),saved);
    assert.equal(f.get(f.collection,'stock1').Quantity,1);
    const body={VendorId:'v1',Enabled:true,RecordVersion:f.get('commerceVendors','v1').__updateTime};
    for(const actor of [seller,{...f.actor,branchId:'other'},{...f.actor,subscriptionReadOnly:true}])await assert.rejects(f.run('setOrganisationSales',body,actor));
    await assert.rejects(f.run('setOrganisationSales',{...body,RecordVersion:'stale'},f.actor));
    await assert.rejects(f.run('setOrganisationSales',{...body,Enabled:'false'},f.actor));
    assert.equal(f.get('commerceVendors','v1').OrganisationSalesEnabled,false);
  });
}
test('disabling organisation selling preserves already-issued online payments and stock-review completion',async()=>{
  const f=commerceFixture('faith','organizationStore'),env={PAYSTACK_SECRET_KEY:'fixture-only'};
  await f.commerce.initializeOnlineOrganizationCommerceSale(env,{url:'https://store.example.test'},f.section,{...f.body,CustomerEmail:'fixture@example.test'},f.actor);
  await f.run('setOrganisationSales',{VendorId:'v1',Enabled:false,RecordVersion:f.get('commerceVendors','v1').__updateTime},f.actor);
  f.put(f.collection,'stock1',{...f.get(f.collection,'stock1'),Quantity:0});
  const payment={GrossAmount:100,GatewayFee:2,NetAmount:98,Reference:'ONLINE-1',PaidAt:timestamp};
  const intent={SaleId:'sale1',SaleType:f.section};
  assert.equal((await f.commerce.finalizeOnlineOrganizationCommerceSale(env,intent,payment)).sale.InventoryStatus,'Review Required');
  f.put(f.collection,'stock1',{...f.get(f.collection,'stock1'),Quantity:5});
  await f.run('completeInventoryReview',{VendorId:'v1',EntryId:'sale1--v1',RequestId:'issue-after-toggle',EvidenceReference:'Delivery slip',Notes:'Issued paid order',approvalPassword:'test-confirmation'},f.actor,{commerce:f.commerce});
  assert.equal(f.get(f.collection,'stock1').Quantity,3);
  assert.equal((await f.commerce.finalizeOnlineOrganizationCommerceSale(env,intent,payment)).replayed,true);
  assert.equal(f.list('vendorEarnings').filter(row=>row.Type==='Sale').length,1);
  assert.equal(f.list('vendorEarnings').filter(row=>row.Type==='Stock issue reviewed').length,1);
  assert.equal(f.list('accountingJournals').length,1);
});

test('request allocation limit rejects more than 2,000 sales without silently truncating the amount', () => {
  const lots = Array.from({length:2001}, (_, i) => ({LotId:`lot-${i}`,NetCents:100,PaidCents:0,ReservedCents:0}));
  assert.equal(rules.allocateClaim(lots,200000).length,2000);
  assert.throws(() => rules.allocateClaim(lots,200100), /up to 2,000 sales/);
});

test('vendor period reads filter the database by scope, vendor and whole inclusive date range',async()=>{
  const f=fixture();
  for (const collection of ['vendorEarnings','vendorClaimLots','vendorSettlementPayments']) {
    for (const [id,Date,patch] of [
      ['before','2026-09-30T23:59:59Z',{}],['first','2026-10-01',{}],['last','2026-10-31T23:59:59.999Z',{}],
      ['after','2026-11-01',{}],['foreign','2026-10-15',{ScopeKey:'school--other',BranchId:'other'}],
      ['other-vendor','2026-10-15',{VendorId:'v2'}]]) f.put(collection,id,{...scope,VendorId:'v1',Date,...patch});
    const rows=await f.functions.rows({},collection,scope,'v1',{from:'2026-10-01',to:'2026-10-31'});
    assert.deepEqual(Array.from(rows,row=>row.__id),['first','last']);
    const query=f.queryReads.at(-1);
    assert.equal(query.cursorField,'Date');assert.equal(query.pageSize,250);
    assert.deepEqual(query.filters.map(row=>row.field),['ScopeKey','VendorId','Date','Date']);
  }
  assert.equal(f.queryReads.length,3);assert.equal(f.commits.length,0);
});

test('a missing date-range index is visible and never falls back to lifetime history',async()=>{
  const f=fixture([],{periodQueryError:Object.assign(new Error('Query requires an index'),{upstreamCode:'FAILED_PRECONDITION',status:400})});
  await assert.rejects(f.functions.rows({},'vendorClaimLots',scope,'v1',{from:'2026-10-01',to:'2026-10-31'}),
    {status:409,code:'VENDOR_PERIOD_INDEX_NOT_READY'});
  assert.equal(f.queryReads.length,1);assert.equal(f.commits.length,0);
});

test('statement and payment request read only selected-period sales while open requests remain visible',async()=>{
  const f=fixture();
  await f.sale('old-sale',50,{SaleDate:'2026-09-15T10:00:00Z',PaidAt:'2026-09-15T10:00:00Z'});
  await f.sale('current-sale',100);
  await f.request(50,'old-request',{From:'2026-09-01',To:'2026-09-30'});
  f.put('vendorSettlementPayments','old-payment',{...scope,VendorId:'v1',Date:'2026-09-15',Amount:1});
  f.put('vendorSettlementPayments','current-payment',{...scope,VendorId:'v1',Date:'2026-10-31T22:00:00Z',Amount:2});
  f.queryReads.length=0;
  const statement=await f.run('statement',{VendorId:'v1',From:'2026-10-01',To:'2026-10-31'});
  assert.deepEqual(Array.from(statement.entries,row=>row.SaleNo),['current-sale']);
  assert.equal(statement.payments.length,1);assert.equal(statement.payments[0].Amount,2);
  assert.equal(statement.requests[0].SettlementId,'VREQ-old-request','an older open request is not hidden by the sales range');
  for(const collection of ['vendorEarnings','vendorClaimLots','vendorSettlementPayments']) {
    const query=f.queryReads.find(row=>row.collection===collection);
    assert.equal(query.cursorField,'Date');assert.equal(query.returnedRows,1);
  }
  f.queryReads.length=0;
  await f.request(100,'current-request');
  const query=f.queryReads.find(row=>row.collection==='vendorClaimLots');
  assert.equal(query.cursorField,'Date');assert.equal(query.returnedRows,1);
  const request=f.get('vendorSettlementRequests','VREQ-current-request');
  assert.deepEqual(Array.from(request.Allocations,row=>row.LotId),['current-sale--v1']);
  assert.equal(f.get('vendorClaimLots','old-sale--v1').ReservedCents,5000);
});

test('full request report fails closed for a missing or foreign snapshot and cannot expose another vendor', async () => {
  const f=fixture(); for(let i=0;i<201;i++) await f.sale(`report-${i}`,1);
  await f.request(201);
  const request=f.get('vendorSettlementRequests','VREQ-claim1');
  const id=request.SnapshotChunkIds[0], original=structuredClone(f.get('vendorSettlementSnapshots',id));
  f.put('vendorSettlementSnapshots',id,{...original,BranchId:'other',ScopeKey:'school--other'});
  await assert.rejects(f.run('requestReport',{SettlementId:request.SettlementId}),/missing or has a conflicting scope/);
  f.put('vendorSettlementSnapshots',id,original);
  const stranger={...user,role:'Vendor User',username:'another-vendor'};
  await assert.rejects(f.run('requestReport',{SettlementId:request.SettlementId},stranger),/not linked/);
  const result=await f.run('requestReport',{SettlementId:request.SettlementId});
  assert.equal(result.request.PrintReport.rows.length,201);
});

test('partial vendor payments read only their allocated lots and preserve all other reservations', async () => {
  const f=fixture();
  for(let i=0;i<5;i++) await f.sale(`period-${i}`,10);
  await f.sale('earlier',10,{SaleDate:'2026-09-01T12:00:00Z',PaidAt:'2026-09-01T12:00:00Z'});
  const report=await f.run('statement',{VendorId:'v1',From:'2026-10-01',To:'2026-10-31'});
  assert.equal(report.entries.length,5);
  await f.request(50); await f.approve(); await f.pay(10);
  const reads=f.batchReads.filter(row=>row.collection==='vendorClaimLots');
  assert.equal(reads.at(-1).ids.length,1);
  assert.equal(f.get('vendorBalances','v1').ReservedCents,4000);
});

test('all edition indexes cover bounded vendor statement dates', async () => {
  for(const edition of ['school','church','organization']) {
    const config=JSON.parse(await readFile(new URL(`../firestore.${edition}.indexes.json`,import.meta.url),'utf8'));
    for(const collection of ['vendorEarnings','vendorClaimLots','vendorSettlementPayments'])
      assert.ok(config.indexes.some(index=>index.collectionGroup===collection && index.fields.map(f=>f.fieldPath).join(',')==='ScopeKey,VendorId,Date'),`${edition}: ${collection}`);
    assert.ok(config.fieldOverrides.some(field=>field.collectionGroup==='vendorSettlementSnapshots' && field.fieldPath==='Rows'
      && field.indexes.length===0),`${edition}: immutable report rows are not indexed`);
    for (const fields of ['ScopeKey,PaymentStatus','ScopeKey,VendorId,PaymentStatus','ScopeKey,VendorId,PaymentStatus,RequestedAt'])
      assert.ok(config.indexes.some(index=>index.collectionGroup==='vendorSettlementRequests' && index.fields.map(f=>f.fieldPath).join(',')===fields), `${edition}: ${fields}`);
  }
});

test('vendor bootstrap reads four actionable requests with either 2 or 2,000 completed records and writes nothing', async()=>{
  for (const historyCount of [2,2000]) {
    const f=fixture();
    for(const [index,PaymentStatus] of ['Awaiting approval','Awaiting payment','Part-paid','Unpaid'].entries())
      f.put('vendorSettlementRequests',`pending-${index}`,{...scope,VendorId:'v1',SettlementId:`pending-${index}`,PaymentStatus,Status:'Submitted',RequestedAt:'2025-01-01',AmountCents:10000});
    for(let i=0;i<historyCount;i++) f.put('vendorSettlementRequests',`paid-${i}`,{...scope,VendorId:'v1',SettlementId:`paid-${i}`,PaymentStatus:'Paid',Status:'Approved',RequestedAt:'2025-01-01'});
    f.put('vendorSettlementRequests','foreign',{...scope,ScopeKey:'school--other',VendorId:'v1',PaymentStatus:'Awaiting approval'});
    const before=JSON.stringify([...f.store]);
    const result=await f.run('bootstrap');
    assert.equal(result.requests.length,4);
    const reads=f.queryReads.filter(row=>row.collection==='vendorSettlementRequests');
    assert.equal(reads.length,1);assert.equal(reads[0].returnedRows,4);
    assert.equal(reads[0].filters.find(row=>row.field==='PaymentStatus').op,'in');
    const old=await readVendorRows({},'vendorSettlementRequests',scope,null,{queryCollectionPages:async(_env,c,options)=>f.list(c).filter(row=>options.filters.every(filter=>matchesFilter(row,filter)))});
    assert.equal(old.length,historyCount+4,'the former register query also returned every completed request');
    assert.equal(f.commits.length,0);assert.equal(JSON.stringify([...f.store]),before);
  }
});

test('completed request history is date/vendor/branch scoped while older pending requests stay in bootstrap',async()=>{
  const f=fixture();
  for(const [id,PaymentStatus,RequestedAt,patch] of [
    ['paid','Paid','2026-10-01',{}],['rejected','Rejected','2026-10-31T23:59:59.999Z',{}],
    ['cancelled','Cancelled','2026-10-15',{}],['old-paid','Paid','2026-09-30',{}],
    ['next-paid','Paid','2026-11-01',{}],['pending','Awaiting approval','2025-01-01',{}],
    ['other-vendor','Paid','2026-10-15',{VendorId:'v2'}],['foreign','Paid','2026-10-15',{ScopeKey:'school--other'}]])
    f.put('vendorSettlementRequests',id,{...scope,VendorId:'v1',SettlementId:id,Status:PaymentStatus,PaymentStatus,RequestedAt,...patch});
  const history=await f.run('requestHistory',{VendorId:'v1',From:'2026-10-01',To:'2026-10-31'});
  assert.deepEqual(Array.from(history.requests,row=>row.SettlementId),['paid','rejected','cancelled']);
  const query=f.queryReads.find(row=>row.collection==='vendorSettlementRequests');
  assert.equal(query.cursorField,'RequestedAt');assert.equal(query.returnedRows,3);
  assert.equal((await f.run('bootstrap')).requests[0].SettlementId,'pending');
  await assert.rejects(f.run('requestHistory',{VendorId:'v1',From:'',To:''}),/date/i);
  await assert.rejects(f.run('requestHistory',{VendorId:'v1',From:'2026-11-01',To:'2026-10-01'}),/date|before|after/i);
  const stranger={...user,role:'Vendor User',username:'another-vendor'};
  await assert.rejects(f.run('requestHistory',{VendorId:'v1',From:'2026-10-01',To:'2026-10-31'},stranger),/not linked/);
  assert.equal(f.commits.length,0);
});

test('pending request owner chunks respect the combined IN limit and missing index never triggers a history scan',async()=>{
  const calls=[];
  await readVendorRequests({},scope,Array.from({length:15},(_,i)=>`v${i}`),null,{queryCollectionPages:async(_env,c,options)=>{calls.push(options);return[];}});
  assert.equal(calls.length,3);
  assert.deepEqual(calls.map(row=>row.filters.find(f=>f.field==='VendorId').value.length),[7,7,1]);
  let reads=0;
  await assert.rejects(readVendorRequests({},scope,['v1'],null,{queryCollectionPages:async()=>{reads++;throw Object.assign(new Error('requires an index'),{upstreamCode:'FAILED_PRECONDITION'});}}),{status:409,code:'VENDOR_REQUEST_INDEX_NOT_READY'});
  assert.equal(reads,1);
});
