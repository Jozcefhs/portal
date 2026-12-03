import {hospitalBrowserAssets} from './helpers/hospital-browser-assets.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {ordersFixture,actors,medicine,rx} from '../tests/helpers/hospital-orders-fixture.mjs';
import {env} from '../tests/helpers/hospital-fixture.mjs';
import {createHospitalService} from '../functions/lib/hospital-service.js';

const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=resolve(import.meta.dirname,'..'),output=resolve(root,'tmp/hospital-orders-ui');await mkdir(output,{recursive:true});
const f=await ordersFixture();let role='doctor',expire=false;
const demoActors={...actors,owner:{...actors.doctor,role:'Super Admin',username:'catalog-owner',allowedSections:['hospitalPatients','hospitalReception','hospitalLaboratory','hospitalImaging','hospitalPharmacy']}};
const assets = hospitalBrowserAssets();
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname,user={...demoActors[role],assignedBranchIds:['main','north'],activeBranchId:req.headers['x-dynamax-branch']||'main'};
    if(path==='/api/staff-session'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,authenticated:true,user,session:{id:'orders-fixture',lastActivityAt:Date.now(),expiresAt:Date.now()+7200000,serverNow:Date.now()}}));return;}
    if(path==='/api/staff-hospital'){
      if(expire)throw Object.assign(Error('Staff session expired'),{status:401});
      let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
      const data=await createHospitalService(env,user,f.db)[body.action](body);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
    }
    if(!assets.has(path)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');res.end(await readFile(resolve(root,'.'+path)));
  }catch(error){res.writeHead(error.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:false,message:error.message}));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try{
  browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',headless:true});const page=await browser.newPage({viewport:{width:1366,height:960}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const done=async text=>{try{await page.locator('#status').filter({hasText:text}).waitFor();await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);}catch(error){console.error('UI status:',await page.locator('#status').textContent(),'Invalid fields:',await page.locator('input:invalid,textarea:invalid').evaluateAll(items=>items.map(el=>el.name||el.id)));await page.screenshot({path:resolve(output,'failure.png')});throw error;}};
  const login=async(user,task)=>{role=user;const count=f.queries.length;await page.goto(`http://127.0.0.1:${server.address().port}/hospital.html?task=${task}`);await done('Hospital reception ready');assert.equal(f.queries.length,count,'opening a workspace must not load history');};
  const expand=async id=>{if(!await page.locator('#'+id).evaluate(el=>el.open))await page.locator('#'+id+' summary').click();};
  const fill=async(form,data)=>{for(const [key,value] of Object.entries(data))await page.locator(`#${form} [name="${key}"]`).fill(String(value));};
  const period=async prefix=>{await page.locator(`#${prefix}From`).fill('2026-10-26');await page.locator(`#${prefix}To`).fill('2026-10-26');};
  const openList=async()=>{await period('orders');await page.locator('#ordersFilter button').click();await done('Selected order period loaded');await page.locator('[data-open-order]').first().click();await done('Order loaded');};
  const issueContext=async()=>{await page.locator('#hospitalTask').selectOption('reception');await page.locator('#visitFrom').fill('2026-10-26');await page.locator('#visitTo').fill('2026-10-26');await page.locator('#visitForm button').click();await done('Selected visit period loaded');await page.locator('[data-issue-order]').click();await done('Prescribing context loaded');};
  for(const task of ['laboratory','imaging']){
    await login('owner',task);assert.equal(await page.locator('#investigationCatalogPanel').isVisible(),true);
    assert.equal(await page.locator('#investigationCatalogPanel').evaluate(el=>el.open),true);
    assert.equal(await page.locator('#catalogKind').inputValue(),task==='laboratory'?'Laboratory':'Imaging');
    assert.equal(await page.locator('#ordersFilter').isVisible(),false);assert.equal(await page.locator('#newCatalogItem').isVisible(),true);
  }
  await login('laboratory','laboratory');await expand('investigationCatalogPanel');await page.locator('#newCatalogItem').click();
  await fill('catalogItemForm',{Code:'LAB-DEMO',Name:'Synthetic laboratory investigation',Specimen:'Labelled specimen',Preparation:'Local preparation instructions',Instructions:'Local handling instructions'});
  await page.locator('#catalogItemForm button:not([type=button])').click();await done('Catalogue service saved');assert.equal(f.rows('InvestigationCatalogVersions').length,1);
  await page.locator('#catalogFilter button:not([type=button])').click();await done('Catalogue loaded');const catalogueQueries=f.queries.length;
  await page.locator('#catalogFilter button:not([type=button])').click();await done('Loaded catalogue restored');assert.equal(f.queries.length,catalogueQueries);
  await page.locator('[data-catalog-edit]').click();const catalogueWrites=f.commits.length;
  await page.locator('#catalogItemForm button:not([type=button])').click();await done('No catalogue changes');assert.equal(f.commits.length,catalogueWrites);
  await page.locator('#catalogHistoryFrom').fill('2026-10-26');await page.locator('#catalogHistoryTo').fill('2026-10-26');await page.locator('#loadCatalogHistory').click();await done('Saved catalogue versions loaded');
  assert.equal(await page.locator('#catalogHistoryRows article').count(),1);
  await page.screenshot({path:resolve(output,'catalogue-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(output,'catalogue-phone.png'),fullPage:true});await page.setViewportSize({width:1366,height:960});
  await login('owner','pharmacy');assert.equal(await page.locator('#medicineCatalogPanel').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#ordersFilter').isVisible(),false);assert.equal(await page.locator('#stockWorkspace').isVisible(),false);
  await page.locator('#newMedicine').click();await fill('medicineItemForm',{Code:'MED-UI',...medicine,HandlingNotes:'Synthetic storage notes'});
  await page.locator('#medicineItemForm button:not([type=button])').click();await done('Medicine saved');assert.equal(f.rows('MedicineCatalogVersions').length,1);
  await page.locator('#medicineCatalogFilter button:not([type=button])').click();await done('Medicine catalogue loaded');const medicineQueries=f.queries.length;
  await page.locator('#medicineCatalogFilter button:not([type=button])').click();await done('Loaded medicines restored');assert.equal(f.queries.length,medicineQueries);
  await page.locator('[data-medicine-edit]').click();const medicineWrites=f.commits.length;
  assert.equal(await page.locator('#medicineItemForm [name=Unit]').getAttribute('readonly'),'');
  await page.locator('#medicineItemForm button:not([type=button])').click();await done('No medicine changes');assert.equal(f.commits.length,medicineWrites);
  await period('medicineHistory');await page.locator('#loadMedicineHistory').click();await done('Saved medicine versions loaded');assert.equal(await page.locator('#medicineHistoryRows article').count(),1);
  await page.screenshot({path:resolve(output,'medicine-catalogue-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(output,'medicine-catalogue-phone.png'),fullPage:true});await page.setViewportSize({width:1366,height:960});
  await login('doctor','reception');await issueContext();await fill('issueOrderForm',{...rx,Instructions:'Synthetic staff instructions'});
  await page.locator('#issueOrderFormChooseMedicine').click();await done('Medicine catalogue loaded');await page.locator('[data-medicine-use]').click();
  assert.match(await page.locator('#issueOrderFormMedicineChoice').textContent(),/MED-UI/);assert.equal(await page.locator('#newMedicine').isVisible(),false);
  await page.locator('#branch').selectOption('north');await page.locator('dialog[open]').waitFor();await page.locator('dialog footer [data-app-dialog-cancel]').click();
  await page.waitForFunction(()=>!document.querySelector('#refresh').disabled);assert.equal(await page.locator('#branch').inputValue(),'main');assert.equal(await page.locator('#issueOrderForm [name=Medicine]').inputValue(),medicine.Medicine);
  await page.locator('#confirmIssue').check();await page.locator('#issueOrderForm button:not([type=button])').click();await done('Order signed and issued');
  const rxOrder=f.rows('Orders')[0];assert.equal(rxOrder.Kind,'Prescription');assert.equal(await page.locator('#reviewRx').isVisible(),false);
  await login('pharmacist','pharmacy');await openList();assert.equal(await page.locator('[data-tab=care]').evaluate(option=>option.hidden && option.disabled),true);
  await expand('reviewRx');await page.locator('#reviewRxForm [name=Reason]').fill('Prescription and allergies reviewed');await page.locator('#confirmOrder').check();await page.locator('#reviewRxForm button').click();await done('Pharmacy review recorded');
  const reviewWrites=f.commits.length;await page.locator('#reviewRxForm [name=Reason]').fill('Prescription and allergies reviewed');await page.locator('#confirmOrder').check();await page.locator('#reviewRxForm button').click();await done('No changes to save');assert.equal(f.commits.length,reviewWrites,'unchanged review must not write or trigger another details-read audit');
  await page.locator('#stockWorkspace summary').filter({hasText:'Receive a medicine batch'}).click();
  await fill('receiveStockForm',{...medicine,BatchNumber:'UI-BATCH',ExpiryDate:'2027-12-31',Quantity:20,UnitPrice:'12.50',Supplier:'Synthetic supplier',ReceiptReference:'UI-INVOICE',LineReference:'1'});
  await page.locator('#receiveStockFormChooseMedicine').click();await done('Medicine catalogue loaded');await page.locator('[data-medicine-use]').click();
  await page.locator('#receiveStockForm button:not([type=button])').click();await done('Medicine batch received');
  assert.equal(f.rows('StockReceipts')[0].MedicineCatalogSnapshot.Code,'MED-UI');assert.equal(f.rows('Orders')[0].MedicineCatalogSnapshot.Code,'MED-UI');
  await expand('dispenseRx');await page.locator('#matchingStock').click();await done('Matching batches loaded');await page.locator('#dispenseRxForm [name=Quantity]').fill('4');
  await page.locator('#confirmOrder').check();await page.locator('#dispenseRxForm button').click();await done('Dispensing recorded');
  assert.equal(f.rows('MedicineBatches')[0].OnHand,16);assert.equal(f.rows('Dispenses').length,1);assert.equal(f.rows('ChargeEvents').length,1);
  assert.match(await page.locator('#ordersRows tbody tr td').nth(3).textContent(),/Partially dispensed/,'loaded order row reflects the saved action');
  await expand('returnRx');await period('dispensing');await page.locator('#dispensingFilter button').click();await done('Dated dispensing entries loaded');
  await fill('returnRxForm',{Quantity:1,Reason:'Synthetic returned quantity'});await page.locator('#confirmOrder').check();await page.locator('#returnRxForm button').click();await done('Return recorded in quarantine');
  assert.equal(f.rows('MedicineBatches')[0].OnHand,16);assert.equal(f.rows('MedicineBatches')[0].Quarantined,1);assert.equal(f.rows('Orders')[0].Fields.Quantity,10);
  await page.locator('#stockWorkspace summary').filter({hasText:'Find medicine batches'}).click();await fill('stockSearchForm',medicine);await page.locator('#stockSearchForm button:not([type=button])').click();await done('Matching batches loaded');
  await fill('quarantineStockForm',{Quantity:1,Reason:'Synthetic damaged stock'});await page.locator('#quarantineStockForm button').click();await done('Stock moved to quarantine');
  assert.equal(f.rows('MedicineBatches')[0].OnHand,15);assert.equal(f.rows('MedicineBatches')[0].Quarantined,2);
  await page.locator('#stockSearchForm button:not([type=button])').click();await done('Matching batches loaded');await period('stockHistory');await page.locator('#stockHistoryFilter button').click();await done('Dated stock movements loaded');assert.equal(await page.locator('#stockHistoryRows article').count(),4);
  const usageReads=f.queries.length, usageWrites=f.commits.length;
  await expand('medicineUsage');await period('usage');
  assert.equal(f.queries.length,usageReads);
  await page.locator('#usageFilter button').first().click();await done('Medicine usage report loaded');
  assert.deepEqual(await page.locator('#usagePreview tbody tr td').allTextContents(),[medicine.Medicine,medicine.Strength,medicine.Form,medicine.Unit,'4','1','3']);
  await page.evaluate(()=>{window.print=()=>{window.usagePrinted=document.querySelector('#cardPrint').textContent;}});
  await page.locator('#usagePrint').click();assert.match(await page.evaluate(()=>window.usagePrinted),/Net issued/);
  await page.locator('#usageFilter button').first().click();
  assert.equal(f.queries.length,usageReads+1);assert.equal(f.commits.length,usageWrites);
  const readCount=f.reads.length;await page.locator('#hospitalTask').selectOption('patients');await page.locator('#hospitalTask').selectOption('orders');assert.equal(f.reads.length,readCount,'task switching uses already loaded data');
  await page.screenshot({path:resolve(output,'pharmacy-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'phone layout fits viewport');await page.screenshot({path:resolve(output,'pharmacy-phone.png'),fullPage:true});
  await page.setViewportSize({width:1366,height:960});await login('doctor','reception');await issueContext();await page.locator('#issueKind').selectOption('Laboratory');
  await page.locator('#loadIssueCatalog').click();await done('Catalogue loaded');await page.locator('[data-catalog-use]').click();
  assert.equal(await page.locator('#issueOrderForm [name=Service]').inputValue(),'Synthetic laboratory investigation');
  await fill('issueOrderForm',{Indication:'Clinician recorded indication'});

  await page.locator('#confirmIssue').check();await page.locator('#issueOrderForm button:not([type=button])').click();await done('Order signed and issued');
  const labOrder=f.rows('Orders').find(o=>o.Kind==='Laboratory');
  await expand('outstandingInvestigations');
  await period('outstanding');
  await page.locator('#outstandingFilter button').first().click();
  await done('Outstanding investigations report loaded');
  const preview=page.locator('#outstandingPreview');
  assert.ok((await preview.textContent()).includes(labOrder.OrderNumber));
  const reportReads=f.queries.length;
  await page.evaluate(()=>{window.print=()=>{window.reportPrinted=document.querySelector('#cardPrint').textContent;};});
  await page.locator('#outstandingPrint').click();
  assert.match(await page.evaluate(()=>window.reportPrinted),/Full selected period/);
  await page.locator('#outstandingFilter button').first().click();
  assert.equal(f.queries.length,reportReads,'printing and reopening a loaded report use memory');

  await page.locator('#outstandingPeriod').selectOption('all');
  assert.equal(await page.locator('#outstandingFrom').isVisible(),false);
  assert.equal(f.queries.length,reportReads,'switching report scope must not read orders');
  await page.locator('#outstandingFilter button').first().click();
  await page.waitForFunction(()=>document.querySelector('#outstandingPreview').textContent.includes('Full report'));
  assert.match(await preview.textContent(),/All order dates/);
  assert.equal(f.queries.length,reportReads+1);
  await page.locator('#outstandingPrint').click();
  assert.match(await page.evaluate(()=>window.reportPrinted),/All order dates/);
  assert.equal(f.queries.length,reportReads+1);

  await login('laboratory','laboratory');await openList();assert.equal(await page.locator('#stockWorkspace').isVisible(),false);
  await page.evaluate(()=>{window.print=()=>{window.printedLabel=document.querySelector('#cardPrint').textContent;};});await page.locator('#printSpecimen').click();assert.match(await page.evaluate(()=>window.printedLabel),new RegExp(labOrder.OrderNumber));
  await expand('specimenWork');await fill('specimenForm',{SpecimenLabel:labOrder.OrderNumber+'-S01',Note:'Patient identity and specimen label checked'});await page.locator('#confirmOrder').check();await page.locator('#specimenForm button').click();await done('Specimen handling recorded');
  const firstLabel=labOrder.OrderNumber+'-S01', replacementLabel=labOrder.OrderNumber+'-S02';
  async function recordHandling(Decision,SpecimenLabel,Note){
    await page.locator('#specimenForm [name=Decision]').selectOption(Decision);
    await fill('specimenForm',{SpecimenLabel,Note});
    await page.locator('#confirmOrder').check();
    await page.locator('#specimenForm button').click();await done('Specimen handling recorded');
  }
  await recordHandling('Rejected',firstLabel,'Synthetic rejection: container damaged');
  await recordHandling('Collected',replacementLabel,'Checked new collection label');
  await page.locator('#labReference').fill(firstLabel);
  await page.locator('#labLookupForm button').click();await done('Specimen found.');
  const originalHistory=page.getByRole('region',{name:'Specimen handling history'});
  assert.deepEqual(await originalHistory.locator('li strong').allTextContents(),['Collected','Rejected']);
  assert.match(await originalHistory.innerText(),/Synthetic rejection: container damaged/);
  await page.locator('#specimenForm [name=Decision]').selectOption('Dispatched');
  assert.ok(await page.locator('#specimenDispatch').isVisible());
  await fill('specimenForm',{SpecimenLabel:replacementLabel,Courier:'Demo porter',Destination:'Main laboratory',Note:'Handed over for transport'});
  await page.locator('#confirmOrder').check();await page.locator('#specimenForm button').click();await done('Specimen handling recorded');
  assert.match(await page.locator('#specimenSummary').textContent(),/Demo porter for Main laboratory/);
  assert.ok(await page.locator('#specimenDispatch').isHidden());
  await fill('specimenForm',{SpecimenLabel:replacementLabel,Note:'Received and checked in laboratory'});await page.locator('#specimenForm [name=Decision]').selectOption('Received');await page.locator('#confirmOrder').check();await page.locator('#specimenForm button').click();await done('Specimen handling recorded');
  const accession=f.rows('SpecimenAccessions')[0].AccessionNumber;
  assert.ok((await page.locator('#orderIdentity').textContent()).includes(accession));
  await page.locator('#printSpecimen').click();
  assert.ok((await page.evaluate(()=>window.printedLabel)).includes(accession));
  await expand('reportWork');await fill('reportForm',{Text:'Synthetic critical laboratory result'});await page.locator('#reportForm [name=Critical]').check();await page.locator('#confirmOrder').check();await page.locator('#reportForm button').click();await done('Report saved for independent verification');
  assert.equal(await page.locator('#verifyReport').isEnabled(),false);
  const reportWrites=f.commits.length;await page.locator('#confirmOrder').check();await page.locator('#reportForm button').click();await done('No changes to save');assert.equal(f.commits.length,reportWrites,'unchanged report must not create another version or read audit');
  await login('doctor','orders');await page.locator('#ordersKind').selectOption('Laboratory');await openList();assert.equal(await page.locator('#draftReport').textContent(),'');assert.equal(await page.locator('#releasedReport').textContent(),'');
  await login('verifier','laboratory');await openList();await page.locator('#confirmOrder').check();await page.locator('#verifyReport').click();await done('Report independently verified');
  await expand('releaseWork');await fill('releaseForm',{Communication:'Attending clinician contacted by telephone at 13:00 WAT'});await page.locator('#confirmOrder').check();await page.locator('#releaseForm button').click();await done('Verified report released');
  await login('doctor','orders');await page.locator('#ordersKind').selectOption('Laboratory');await openList();assert.match(await page.locator('#releasedReport').textContent(),/Synthetic critical laboratory result/);
  assert.ok((await page.locator('#releasedReport').textContent()).includes(accession));
  for(const reference of [accession,replacementLabel]){
    await page.locator('#labReference').fill(reference.toLowerCase());
    assert.equal(await page.locator('#labLookupResult').textContent(),'');
    await page.locator('#labLookupForm button').click();await done('Specimen found.');
    const result=page.locator('#labLookupResult');
    for(const value of [labOrder.OrderNumber,accession,'Released report','Synthetic critical laboratory result']){
      assert.ok((await result.textContent()).includes(value));
    }
    assert.equal(await result.getByRole('button',{name:'Open linked order'}).count(),1);
    const history=result.getByRole('region',{name:'Specimen handling history'});
    assert.deepEqual(await history.locator('li strong').allTextContents(),['Collected','Dispatched','Received']);
    const handoff=await history.locator('li').nth(1).innerText();
    for(const detail of ['WAT','lab-author','Demo porter','Main laboratory'])assert.ok(handoff.includes(detail));
  }
  await page.locator('#labLookupResult button').click();await done('Order loaded.');
  await expand('ackWork');await page.locator('#loadCriticalAlerts').click();await done('Pending critical results loaded');await fill('ackForm',{Note:'Result reviewed; clinical follow-up recorded'});await page.locator('#confirmOrder').check();await page.locator('#ackForm button').click();await done('Critical result acknowledged');
  assert.equal(f.rows('Orders').find(o=>o.OrderId===labOrder.OrderId).CriticalNeedsAcknowledgement,false);
  assert.ok(!(await page.locator('#ordersRows').textContent()).includes('Critical acknowledgement due'),'loaded list clears the acknowledged flag');
  await page.locator('#orderHistoryFilter').locator('..').locator('summary').click();
  const historyReads=f.queries.length;await page.locator('#loadReleasedHistory').click();await done('Choose valid From and To dates');assert.equal(f.queries.length,historyReads);
  await period('orderHistory');await page.locator('#loadReleasedHistory').click();await done('Released report history loaded');assert.equal(await page.locator('#releasedHistoryRows article').count(),1);
  await page.screenshot({path:resolve(output,'released-result-desktop.png'),fullPage:true});
  await page.locator('#branch').selectOption('north');await done('Branch changed');assert.equal(await page.locator('#orderIdentity').textContent(),'');assert.equal(await page.locator('#releasedReport').textContent(),'');
  expire=true;await page.locator('#refresh').click();await done('Staff session expired');assert.equal(await page.locator('#workspace').isVisible(),false);
  assert.equal(f.rows('Patients').length,1);assert.equal(f.rows('Orders').length,2);assert.deepEqual(errors,[]);
  console.log('PASS: prescription issue, review, batch receiving, partial dispensing, quarantine return, dated lists, retained navigation, specimen label/collection, report verification/release/acknowledgement, branch/session clearing and responsive layouts.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
