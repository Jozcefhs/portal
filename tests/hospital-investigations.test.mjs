import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ordersFixture,actors} from './helpers/hospital-orders-fixture.mjs';
import {request,env,actor} from './helpers/hospital-fixture.mjs';
import {createHospitalService} from '../functions/lib/hospital-service.js';
import {hospitalCollectionPath} from '../functions/lib/hospital-storage.js';
const Item={Code:'LAB-TEST',Name:'Synthetic panel',Specimen:'Labelled sample',Preparation:'Recorded local preparation',Instructions:'Recorded local handling',Active:true};
const range={fromDate:'2026-10-26',toDate:'2026-10-26'};
async function catalog(f,changes={},Kind='Laboratory'){
  const worker=Kind==='Laboratory'?f.laboratory:f.imaging;
  const saved=await worker.saveInvestigationCatalogItem(request({Kind,Item:{...Item,...changes}}));
  return (await worker.investigationCatalog(request({Kind,IncludeInactive:true}))).items.find(row=>row.CatalogId===saved.CatalogId);
}
async function ordered(f,item){
  const c=await f.doctor.orderVisitContext(request(f.scope));
  return f.doctor.createOrder(request({...f.scope,Kind:item.Kind,VisitRevision:c.visit.Revision,CareRevision:c.care.Revision,ConfirmPatient:true,
    CatalogId:item.CatalogId,CatalogRevision:item.Revision,Investigation:{Service:item.Name,Specimen:item.Specimen,Indication:'Clinician entered indication',Priority:'Routine'}}));
}
async function handle(f,order,Decision,extra={}){
  const c=await f.laboratory.orderDetails(request(order));
  return f.laboratory.recordSpecimen(request({...order,Revision:c.order.Revision,ConfirmPatient:true,SpecimenLabel:c.order.LabelToPrint,Decision,Note:'Identity and specimen checked',...extra}));
}

test('catalogue permissions separate configuration from patient and clinical access',async()=>{
  const f=await ordersFixture();await catalog(f);
  await assert.rejects(f.imaging.investigationCatalog(request({Kind:'Laboratory'})),{status:403});
  await assert.rejects(f.pharmacist.investigationCatalog(request({Kind:'Laboratory'})),{status:403});
  await assert.rejects(f.doctor.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item})),{status:403});
  assert.equal((await f.doctor.investigationCatalog(request({Kind:'Laboratory'}))).items.length,1);
  const admin=createHospitalService(env,{...actor,role:'Super Admin',allowedSections:['hospitalLaboratory']},f.db);
  await admin.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item:{...Item,Code:'ADMIN'}}));
  await assert.rejects(admin.investigationCatalog(request({Kind:'Imaging'})),{status:403});
  await assert.rejects(admin.orderDetails(request(await f.create('Laboratory'))),{status:403});
  await assert.rejects(admin.clinicalContext(request(f.scope)),{status:403});
  await assert.rejects(f.laboratory.investigationCatalog(request({Kind:'Laboratory',BranchId:'north'})),{status:403});
  const foreign=createHospitalService({...env,DYNAMAX_WORKSPACE_ID:'another-hospital'},actors.laboratory,f.db);
  assert.equal((await foreign.investigationCatalog(request({Kind:'Laboratory'}))).items.length,0);
});

test('catalogue creation, edits and inactive services retain permanent codes and all versions',async()=>{
  const f=await ordersFixture(),item=await catalog(f);
  await assert.rejects(f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item})),{status:409});
  await assert.rejects(f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',CatalogId:item.CatalogId,Revision:item.Revision,Item:{...Item,Code:'OTHER'},Reason:'Different code'})),/cannot change/);
  await assert.rejects(f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',CatalogId:item.CatalogId,Revision:item.Revision,Item:{...Item,Active:false}})),/Reason/);
  await f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',CatalogId:item.CatalogId,Revision:item.Revision,Item:{...Item,Name:'Renamed panel',Active:false},Reason:'Temporarily unavailable'}));
  assert.equal((await f.doctor.investigationCatalog(request({Kind:'Laboratory'}))).items.length,0);
  assert.equal((await f.doctor.investigationCatalog(request({Kind:'Laboratory',IncludeInactive:true}))).items[0].Code,Item.Code);
  assert.equal(f.rows('InvestigationCatalogVersions').length,2);
  assert.equal(f.rows('InvestigationCatalogVersions')[0].Name,Item.Name);
});

test('catalogue retries and unchanged saves have bounded reads and no duplicate writes',async()=>{
  const f=await ordersFixture(),body=request({Kind:'Laboratory',Item});let reads=f.reads.length,writes=f.commits.length;
  const saved=await f.laboratory.saveInvestigationCatalogItem(body);
  assert.equal(f.reads.length-reads,2);assert.equal(f.commits.length-writes,1);assert.equal(f.commits.at(-1).length,4);
  reads=f.reads.length;writes=f.commits.length;assert.equal((await f.laboratory.saveInvestigationCatalogItem(body)).replayed,true);
  assert.equal(f.reads.length-reads,1);assert.equal(f.commits.length,writes);
  const item=(await f.doctor.investigationCatalog(request({Kind:'Laboratory'}))).items[0];reads=f.reads.length;
  assert.equal((await f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item,CatalogId:saved.CatalogId,Revision:item.Revision}))).Unchanged,true);
  assert.equal(f.reads.length-reads,2);assert.equal(f.commits.length,writes);
  await assert.rejects(f.laboratory.saveInvestigationCatalogItem({...body,Item:{...Item,Name:'Changed retry'}}),{status:409});
});

test('concurrent catalogue creation and edits accept only one version atomically',async()=>{
  const f=await ordersFixture();const create=await Promise.allSettled([1,2].map(()=>f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item}))));
  assert.equal(create.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.rows('InvestigationCatalogVersions').length,1);
  const item=(await f.doctor.investigationCatalog(request({Kind:'Laboratory'}))).items[0];
  const results=await Promise.allSettled(['First','Second'].map(Name=>f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item:{...Item,Name},CatalogId:item.CatalogId,Revision:item.Revision,Reason:'Reviewed change'}))));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.rows('InvestigationCatalogVersions').length,2);
});

test('lost catalogue-save response can be replayed without another version',async()=>{
  const f=await ordersFixture(),body=request({Kind:'Laboratory',Item});let fail=true;
  const service=createHospitalService(env,actors.laboratory,{...f.db,batchCommitLiteralDocuments:async(...args)=>{await f.db.batchCommitLiteralDocuments(...args);if(fail){fail=false;throw Error('Lost response');}}});
  await assert.rejects(service.saveInvestigationCatalogItem(body),/Lost response/);const count=f.commits.length;
  assert.equal((await service.saveInvestigationCatalogItem(body)).replayed,true);assert.equal(f.commits.length,count);
  assert.equal(f.rows('InvestigationCatalogVersions').length,1);
});

test('signed orders snapshot catalogue instructions and survive renaming or deactivation',async()=>{
  const f=await ordersFixture(),item=await catalog(f),order=await ordered(f,item),before=structuredClone(f.rows('Orders')[0]);
  await f.laboratory.saveInvestigationCatalogItem(request({Kind:'Laboratory',CatalogId:item.CatalogId,Revision:item.Revision,Item:{...Item,Name:'Replacement name',Instructions:'New instructions',Active:false},Reason:'Changed service availability'}));
  const after=(await f.doctor.orderDetails(request(order))).order;
  assert.deepEqual(after.CatalogSnapshot,before.CatalogSnapshot);assert.equal(after.Fields.Service,Item.Name);
  await assert.rejects(ordered(f,item),/unavailable/);
  assert.equal(f.rows('Patients').length,1);assert.equal(f.rows('Invoices').length,0);assert.equal(f.rows('ChargeEvents').length,0);
});

test('new catalogue orders reject stale versions and altered service or specimen fields',async()=>{
  const f=await ordersFixture(),item=await catalog(f);
  await assert.rejects(ordered(f,{...item,Revision:'outdated'}),/changed/);
  await assert.rejects(ordered(f,{...item,Name:'Changed service'}),/changed/);
  await assert.rejects(ordered(f,{...item,Specimen:'Changed specimen'}),/changed/);
  await assert.rejects(ordered(f,{...item,Kind:'Imaging'}),/unavailable/);
  assert.equal(f.rows('Orders').length,0);
});

test('catalogue paging reads only one bounded branch/type query and requires no audit writes',async()=>{
  const f=await ordersFixture();for(let i=0;i<33;i++)await catalog(f,{Code:`TEST-${i}`});
  let reads=f.reads.length,queries=f.queries.length,commits=f.commits.length;
  const first=await f.doctor.investigationCatalog(request({Kind:'Laboratory',Query:'synthetic'}));
  assert.equal(first.items.length,30);assert.ok(first.next);assert.equal(f.reads.length,reads);assert.equal(f.queries.length-queries,1);assert.equal(f.commits.length,commits);
  assert.equal(f.queries.at(-1).limit,31);assert.ok(f.queries.at(-1).filters.some(f=>f.field==='BranchId'&&f.value==='main'));
  const next=await f.doctor.investigationCatalog(request({Kind:'Laboratory',Query:'synthetic',Cursor:first.next}));
  assert.equal(next.items.length,3);assert.equal(new Set([...first.items,...next.items].map(row=>row.CatalogId)).size,33);
});

test('catalogue history requires dates and preserves saved versions in backups and indexes',async()=>{
  const f=await ordersFixture(),item=await catalog(f),queries=f.queries.length;
  await assert.rejects(f.laboratory.investigationCatalogHistory(request({CatalogId:item.CatalogId})),/dates/);assert.equal(f.queries.length,queries);
  const history=await f.laboratory.investigationCatalogHistory(request({CatalogId:item.CatalogId,DateRange:range}));assert.equal(history.versions.length,1);
  for(const name of ['InvestigationCatalog','InvestigationCatalogVersions'])assert.match(hospitalCollectionPath(env,name),/test-hospital/);
  const indexes=JSON.parse(await readFile(new URL('../firestore.hospital.indexes.json',import.meta.url),'utf8'));
  for(const name of ['hospitalInvestigationCatalog','hospitalInvestigationCatalogVersions'])assert.ok(indexes.indexes.some(row=>row.collectionGroup===name));
});

test('new laboratory orders require receipt and retain each rejected/recollected specimen',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');await handle(f,order,'Collected');
  const first=structuredClone(f.rows('Orders')[0].CurrentSpecimen);assert.match(first.Label,/-S01$/);
  await assert.rejects(f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Unreceived result'},f.laboratory)),/receive/);
  await handle(f,order,'Rejected');await handle(f,order,'Collected');const second=f.rows('Orders')[0].CurrentSpecimen;
  assert.match(second.Label,/-S02$/);assert.notEqual(first.Label,second.Label);
  await assert.rejects(handle(f,order,'Received',{SpecimenLabel:first.Label}),/label/);
  await handle(f,order,'Received');const r=await f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Verified specimen findings'},f.laboratory));
  assert.equal(f.rows('InvestigationReports').find(row=>row.ReportId===r.ReportId).SpecimenSnapshot.Label,second.Label);
  assert.equal(f.rows('OrderEvents').filter(row=>row.Specimen?.Label===first.Label).length,2);
  assert.equal(f.rows('ChargeEvents').length,0);assert.equal(f.rows('StockMovements').length,0);
});

test('dispatch preserves the collection label, is replay safe and remains visible through receipt',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  const handoff={Courier:'Demo porter',Destination:'Main laboratory',OccurredAt:'2026-10-26T12:05:00Z'};
  f.db.now=()=>new Date('2026-10-26T12:08:00Z');
  await assert.rejects(handle(f,order,'Dispatched',handoff),/collected specimen/);
  await handle(f,order,'Collected',{OccurredAt:'2026-10-26T12:01:00Z'});
  await assert.rejects(handle(f,order,'Dispatched',{...handoff,Courier:''}),/Courier/);
  await assert.rejects(handle(f,order,'Dispatched',{...handoff,Destination:''}),/Destination/);
  const c=await f.laboratory.orderDetails(request(order));
  const body=request({...order,...handoff,Decision:'Dispatched',Note:'Handed over',Revision:c.order.Revision,ConfirmPatient:true,SpecimenLabel:c.order.LabelToPrint});
  await f.laboratory.recordSpecimen(body);
  const commits=f.commits.length;
  assert.ok((await f.laboratory.recordSpecimen(body)).replayed);
  assert.equal(f.commits.length,commits);
  assert.equal((await f.laboratory.orderDetails(request(order))).order.LabelToPrint,body.SpecimenLabel);
  await assert.rejects(handle(f,order,'Dispatched',handoff),/collected specimen/);
  await assert.rejects(handle(f,order,'Received',{OccurredAt:'2026-10-26T12:04:00Z'}),/handling time/);
  await assert.rejects(f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Demo'},f.laboratory)),/receive/);
  const worklist=await f.laboratory.getOutstandingInvestigations(request({Kind:'Laboratory',AllOrderDates:true}));
  assert.equal(worklist.orders.find(row=>row.id===order.OrderId).stage,'In transit');
  await handle(f,order,'Received');
  const specimen=f.rows('Orders')[0].CurrentSpecimen;
  assert.equal(specimen.Label,body.SpecimenLabel);assert.equal(specimen.Courier,handoff.Courier);
  assert.equal(specimen.Destination,handoff.Destination);assert.equal(specimen.DispatchedBy,actors.laboratory.username);
  assert.equal(f.rows('OrderEvents').filter(e=>e.Decision==='Dispatched').length,1);
});

test('rejecting a transported specimen preserves the handoff only on its original collection attempt',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  await handle(f,order,'Collected');
  await handle(f,order,'Dispatched',{Courier:'Demo porter',Destination:'Main laboratory'});
  await handle(f,order,'Rejected');await handle(f,order,'Collected');
  const specimen=f.rows('Orders')[0].CurrentSpecimen;
  assert.equal(specimen.Courier,undefined);assert.match(specimen.Label,/-S02$/);
  assert.equal(f.rows('OrderEvents').find(e=>e.Decision==='Rejected').Specimen.Courier,'Demo porter');
});

test('specimen states prevent fresh duplicate clicks as well as exact retries',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');await assert.rejects(handle(f,order,'Received'),/collection/);
  await handle(f,order,'Collected');await assert.rejects(handle(f,order,'Collected'),/already recorded/);
  const c=await f.laboratory.orderDetails(request(order)),body=request({...order,Revision:c.order.Revision,ConfirmPatient:true,SpecimenLabel:c.order.LabelToPrint,Decision:'Received',Note:'Received intact'});
  let reads=f.reads.length,commits=f.commits.length;
  const receipt=await f.laboratory.recordSpecimen(body);assert.equal(f.reads.length-reads,6);assert.equal(f.commits.length-commits,1);assert.equal(f.commits.at(-1).length,5);
  reads=f.reads.length;commits=f.commits.length;const replay=await f.laboratory.recordSpecimen(body);assert.equal(replay.replayed,true);assert.equal(replay.AccessionNumber,receipt.AccessionNumber);assert.equal(f.reads.length-reads,1);assert.equal(f.commits.length,commits);
  await assert.rejects(handle(f,order,'Received'),/twice/);assert.equal(f.commits.length,commits+1,'only explicit details access audit was added');
});

test('accession is unique per received attempt, including concurrent receipt and recollection',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  await handle(f,order,'Collected');
  assert.equal(f.rows('SpecimenAccessions').length,0);
  const c=await f.laboratory.orderDetails(request(order));
  const body={...order,Revision:c.order.Revision,SpecimenLabel:c.order.LabelToPrint,ConfirmPatient:true,Decision:'Received',Note:'Intact'};
  const results=await Promise.allSettled([request(body),request(body)].map(b=>f.laboratory.recordSpecimen(b)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const [first]=f.rows('SpecimenAccessions');
  assert.equal(f.rows('SpecimenAccessions').length,1);
  assert.equal(first.PatientId,order.PatientId);assert.equal(first.SpecimenLabel,c.order.LabelToPrint);
  assert.equal(first.OrderId,order.OrderId);assert.equal(first.BranchId,'main');
  assert.match(first.AccessionNumber,/^LAB-[0-9A-F]{12}-01$/);
  await handle(f,order,'Rejected');await handle(f,order,'Collected');
  assert.equal(f.rows('Orders')[0].CurrentSpecimen.AccessionNumber,undefined);
  await handle(f,order,'Received');
  const second=f.rows('Orders')[0].CurrentSpecimen;
  assert.notEqual(second.AccessionNumber,first.AccessionNumber);
  assert.notEqual(second.Label,first.SpecimenLabel);
  const other=await f.create('Laboratory');await handle(f,other,'Collected');await handle(f,other,'Received');
  assert.equal(new Set(f.rows('SpecimenAccessions').map(s=>s.AccessionNumber)).size,3);
  const history=await f.laboratory.orderHistory(request({...order,DateRange:range}));
  assert.equal(history.events.find(e=>e.Decision==='Rejected').Specimen.AccessionNumber,first.AccessionNumber);
});

test('a reserved accession prefix cannot overwrite another specimen',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');await handle(f,order,'Collected');
  const occupied='LAB-'+order.OrderId.slice(0,12).toUpperCase()+'-01';
  const path=hospitalCollectionPath(env,'SpecimenAccessions')+'/'+occupied;
  f.store.set(path,{OrderId:'unrelated-order',AccessionNumber:occupied});
  const receipt=await handle(f,order,'Received');
  assert.match(receipt.AccessionNumber,/^LAB-[0-9A-F]{16}-01$/);
  assert.equal(f.store.get(path).OrderId,'unrelated-order');
});

test('historical receipt and report show the same stable accession without rewriting signed records',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');await handle(f,order,'Collected');await handle(f,order,'Received');
  const row=f.store.get(hospitalCollectionPath(env,'Orders')+'/'+order.OrderId);
  delete row.CurrentSpecimen.AccessionNumber;
  const saved=await f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Historical report'},f.laboratory));
  const report=f.store.get(hospitalCollectionPath(env,'InvestigationReports')+'/'+saved.ReportId);
  const before=structuredClone(report);
  for(let i=0;i<2;i++){
    const view=await f.laboratory.orderDetails(request(order));
    assert.equal(view.order.CurrentSpecimen.AccessionNumber,'LAB-H-'+order.OrderId+'-1');
    assert.equal(view.latestReport.SpecimenSnapshot.AccessionNumber,view.order.CurrentSpecimen.AccessionNumber);
  }
  assert.deepEqual(report,before);
  assert.equal(row.CurrentSpecimen.AccessionNumber,undefined);
});

test('concurrent specimen receipt and rejection cannot overwrite one another',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');await handle(f,order,'Collected');const c=await f.laboratory.orderDetails(request(order));
  const results=await Promise.allSettled(['Received','Rejected'].map(Decision=>f.laboratory.recordSpecimen(request({...order,Revision:c.order.Revision,ConfirmPatient:true,SpecimenLabel:c.order.LabelToPrint,Decision,Note:'Reviewed specimen'}))));
  assert.equal(results.filter(row=>row.status==='fulfilled').length,1);assert.equal(f.rows('OrderEvents').filter(row=>row.Specimen).length,2);
});

test('exact label and accession find one patient and receipt, and preserve report visibility',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  const find=(reference,user=f.laboratory)=>user.searchLabSpecimen(request({Reference:reference}));
  const label=f.rows('Orders')[0].OrderNumber+'-S01';
  assert.equal((await find(label)).specimen.Status,'Awaiting collection');
  await handle(f,order,'Collected');
  const receipt=await handle(f,order,'Received');
  const draft=await f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Synthetic findings'},f.laboratory));
  assert.equal((await find(receipt.AccessionNumber)).pendingReport.ReportId,draft.ReportId);
  assert.equal((await find(label,f.doctor)).pendingReport,null);
  await f.verifier.verifyInvestigationReport(await f.body(order,{ReportId:draft.ReportId},f.verifier));
  await f.verifier.releaseInvestigationReport(await f.body(order,{ReportId:draft.ReportId},f.verifier));
  const input=request({Reference:receipt.AccessionNumber.toLowerCase()});
  const a=await f.doctor.searchLabSpecimen(input);
  const commits=f.commits.length;
  assert.deepEqual(await f.doctor.searchLabSpecimen(input),a);
  assert.equal(f.commits.length,commits);
  assert.equal(a.order.OrderId,order.OrderId);assert.equal(a.patient.PatientId,order.PatientId);
  assert.equal(a.releasedReport.ReportId,draft.ReportId);assert.equal(a.pendingReport,null);
  assert.deepEqual(await find(' '+label.toLowerCase()+' ',f.doctor),a);
  assert.equal(f.rows('SpecimenAccessions').length,1);
  await assert.rejects(find('LAB-H-'+order.OrderId+'-1'),{status:404});
  await assert.rejects(find(label,f.pharmacist),{status:403});
  const north=createHospitalService(env,{...actors.laboratory,assignedBranchIds:['north']},f.db);
  for(const Reference of [receipt.AccessionNumber,label]){
    await assert.rejects(north.searchLabSpecimen(request({BranchId:'north',Reference})),{status:404});
  }
});

test('recollection search keeps prior labels and historical accessions separate from the replacement report',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  const find=Reference=>f.laboratory.searchLabSpecimen(request({Reference}));
  await handle(f,order,'Collected');await handle(f,order,'Received');
  const stored=f.store.get(hospitalCollectionPath(env,'Orders')+'/'+order.OrderId);
  delete stored.CurrentSpecimen.AccessionNumber;
  const first=stored.CurrentSpecimen.Label,historical='LAB-H-'+order.OrderId+'-1';
  assert.equal((await find(historical)).specimen.Label,first);
  await handle(f,order,'Rejected');await handle(f,order,'Collected');await handle(f,order,'Received');
  await f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Replacement specimen only'},f.laboratory));
  for(const reference of [first,historical]){
    const result=await find(reference);
    assert.equal(result.specimen.Status,'Rejected');assert.equal(result.specimen.AccessionNumber,historical);
    assert.ok(result.specimen.RejectedAt);
    assert.equal(result.specimen.RejectedBy,actors.laboratory.username);
    assert.equal(result.pendingReport,null);assert.equal(result.releasedReport,null);
  }
  const replacement=await find(stored.OrderNumber+'-S02');
  assert.equal(replacement.specimen.RejectedAt,undefined);
  assert.ok(replacement.specimen.ReceivedAt);
  await assert.rejects(find(first.replace('S01','S99')),{status:404});
  await assert.rejects(find('partial'),{status:400});
  const collision={...stored,OrderId:'second-order',__id:'second-order'};
  f.store.set(hospitalCollectionPath(env,'Orders')+'/second-order',collision);
  await assert.rejects(find(first),{status:409});
});

test('specimen handling checks patient confirmation, branch, permissions and actual time',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  await assert.rejects(handle(f,order,'Collected',{ConfirmPatient:false}),/Confirm/);
  await assert.rejects(handle(f,order,'Collected',{OccurredAt:'2027-01-01T12:00:00Z'}),/handling time/);
  await assert.rejects(handle(f,order,'Collected',{OccurredAt:'2026-01-01T12:00:00Z'}),/handling time/);
  await assert.rejects(handle(f,order,'Collected',{Note:''}),/Note/);
  await assert.rejects(f.doctor.recordSpecimen(request(order)),{status:403});
  assert.equal(f.rows('Orders')[0].SpecimenSequence,0);
});

test('recollection cannot be recorded before the previous specimen was rejected',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory');
  f.db.now=()=>new Date('2026-10-26T12:03:00Z');
  await handle(f,order,'Collected',{OccurredAt:'2026-10-26T12:01:00Z'});
  await handle(f,order,'Rejected',{OccurredAt:'2026-10-26T12:02:00Z'});
  await assert.rejects(handle(f,order,'Collected',{OccurredAt:'2026-10-26T12:01:30Z'}),/handling time/);
  assert.equal(f.rows('Orders')[0].CurrentSpecimen.Status,'Rejected');
  await handle(f,order,'Collected',{OccurredAt:'2026-10-26T12:02:30Z'});
  assert.equal(f.rows('Orders')[0].CurrentSpecimen.Sequence,2);
});

test('earlier laboratory orders retain their original collection and report workflow',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory'),path=`${hospitalCollectionPath(env,'Orders')}/${order.OrderId}`;
  const old=f.store.get(path);delete old.SpecimenWorkflow;delete old.SpecimenSequence;
  await handle(f,order,'Collected');assert.equal(f.rows('Orders')[0].SpecimenLabel,old.OrderNumber);
  await f.laboratory.recordInvestigationReport(await f.body(order,{Text:'Earlier workflow report'},f.laboratory));
  assert.equal(f.rows('InvestigationReports')[0].Text,'Earlier workflow report');assert.equal(f.rows('Orders')[0].SpecimenWorkflow,undefined);
  const match=await f.laboratory.searchLabSpecimen(request({Reference:old.OrderNumber}));
  assert.equal(match.pendingReport.Text,'Earlier workflow report');assert.equal(match.specimen.Label,old.OrderNumber);
  assert.equal(match.specimen.LastHandledBy,actors.laboratory.username);
  assert.equal(match.specimen.LastHandledAt,f.rows('Orders')[0].SpecimenHandledAt);
  assert.equal(match.specimen.ReceivedAt,undefined);
});

test('read-only subscriptions cannot save catalogues or specimen handling',async()=>{
  const f=await ordersFixture(),order=await f.create('Laboratory'),readonly=createHospitalService(env,{...actors.laboratory,subscriptionReadOnly:true},f.db);
  await assert.rejects(readonly.saveInvestigationCatalogItem(request({Kind:'Laboratory',Item})),{status:403});
  await assert.rejects(readonly.recordSpecimen(request({...order,ConfirmPatient:true,Note:'Read only',Decision:'Collected'})),{status:403});
  assert.equal(f.rows('InvestigationCatalog').length,0);
});
