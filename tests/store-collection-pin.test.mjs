import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {collectionPin, deviceOrderId} from '../functions/lib/store-collection-pin.js';
import {readCollectionPass} from '../functions/api/store-collection-pass.js';
import {sendOrganizationCommerceReceiptEmail} from '../functions/lib/organization-commerce-email.js';
import {salesCounter} from '../functions/lib/sales-counter.js';

const token = '8b'.repeat(32);
const id = await deviceOrderId(token);
const staff = {username:'sales1',role:'Sales Personnel',edition:'organization',branchId:'main',allowedSections:['organizationStore']};
function fixture() {
  const sale = {__id:id,__updateTime:'v0',SaleNo:id,SaleType:'organizationStore',CheckoutSource:'Public Store',
    OrganisationEdition:'organization',BranchId:'main',Status:'Paid',PaymentStatus:'Paid',InventoryStatus:'Deducted',
    CustomerName:'Test buyer',CustomerEmail:'buyer@example.com',Amount:100,Items:[]};
  const secrets = new Map(), writes = [];
  const io = {
    async getDocument(_,path,key) {
      if (path === 'organizationStoreCollectionPins') return secrets.get(key);
      if (path === 'directTransferRequests') return null;
      assert.equal(path,'organizationCommerceSales');
      return key === id ? {...sale} : null;
    },
    async createDocumentIfAbsent(_,path,key,data) {
      assert.equal(path,'organizationStoreCollectionPins');
      if (!secrets.has(key)) secrets.set(key,data);
      return {document:secrets.get(key)};
    },
    collectionPin:(env,row)=>collectionPin(env,row,io),
    async batchCommitDocuments(_, [write]) {
      assert.equal(write.collectionPath,'organizationCommerceSales');
      assert.equal(write.documentId,id);
      if (write.updateTime !== sale.__updateTime) throw Object.assign(new Error('Write conflict'),{status:409});
      writes.push(write.data);
      Object.assign(sale,write.data,{__updateTime:'v'+writes.length});
    }
  };
  const act=(action, extra={})=>salesCounter({},staff,{action,section:'organizationStore',Reference:id,SaleNo:id,...extra},io);
  return {io,act,secrets,writes,sale};
}

test('only the checkout device can access its paid pass, and the email contains the identical four digits',async()=>{
  const {io,secrets,sale} = fixture();
  const pass = async t=>(await readCollectionPass({},t,io)).json();
  assert.equal((await pass(id)).pin,undefined);
  assert.equal((await pass('aa'.repeat(32))).pin,undefined);
  sale.PaymentStatus='Pending';
  assert.equal((await pass(token)).pin,undefined);
  assert.equal(secrets.size,0);
  sale.PaymentStatus='Paid';
  const [a,b]=await Promise.all([pass(token),pass(token)]);
  assert.match(a.pin,/^\d{4}$/);
  assert.deepEqual(a,b);
  assert.equal(secrets.size,1);
  secrets.set(id,{Code:'PIN-0017'});
  assert.equal((await pass(token)).pin,'0017');
  let delivered;
  const emailIo={...io,sendConfiguredEmail:async(_,mail)=>{delivered=mail;return {ok:true};}};
  await sendOrganizationCommerceReceiptEmail({},sale,emailIo);
  assert.match(delivered.htmlContent,/Collection PIN: 0017/);
  assert.match(delivered.textContent,/Collection PIN: 0017/);
  assert.equal(delivered.toEmail,'buyer@example.com');
  sale.CustomerEmail='';
  assert.ok((await sendOrganizationCommerceReceiptEmail({},sale,emailIo)).skipped);
  assert.equal((await pass(token)).pin,'0017');
  sale.VoidedAt='now';
  assert.equal((await pass(token)).pin,undefined);
});

test('select, confirm and repeat only one handover; reject name and wrong PIN, enforce cooldown',async()=>{
  const {io,secrets,sale,act,writes} = fixture();
  secrets.set(id,{Code:'PIN-0017'});
  const order=(await act('lookup')).sale;
  assert.equal(order.RequiresCollectionPin,true);
  assert.ok(!JSON.stringify(order).includes('0017'));
  await assert.rejects(act('issue',{BuyerConfirmation:sale.CustomerName}),/four-digit/);
  for (let i=0;i<5;i++) await assert.rejects(act('issue',{CollectionPin:'9999'}),/Incorrect/);
  await assert.rejects(act('issue',{CollectionPin:'0017'}),e=>e.status===429);
  sale.PinAttemptWindow=new Date(Date.now()-16*60000).toISOString();
  const outcomes=await Promise.allSettled([act('issue',{CollectionPin:'0017'}),act('issue',{CollectionPin:'0017'})]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled' && r.value.alreadyIssued===false).length,1);
  assert.equal(writes.filter(w=>w.IssuedAt).length,1);
  assert.equal(sale.IssuedBy,'sales1');
  assert.equal((await act('issue',{CollectionPin:'0017'})).alreadyIssued,true);
  assert.deepEqual(await (await readCollectionPass({},token,io)).json(),{status:'collected'});
  assert.equal(sale.Amount,100);
});

test('buyer confirmation displays the PIN on the checkout device for Paystack and approved bank transfers',async()=>{
  const script=await readFile(new URL('../js/payment-success.js',import.meta.url),'utf8');
  for (const transfer of [false,true]) {
    const elements=new Map();
    function element() { return {textContent:'',children:[],append(...c){this.children.push(...c);},
      prepend(c){this.children.unshift(c);},appendChild(c){this.children.push(c);},setAttribute(){}}; }
    const document={createElement:element,createTextNode:s=>({textContent:s}),getElementById(key) {
      if (!elements.has(key)) elements.set(key,element());
      return elements.get(key);
    }};
    const calls=[];
    let approved=!transfer;
    const payload={ok:true,amount:100,commerceSale:{SaleNo:id,Items:[]}};
    const fetch=async (path,options)=>{
      calls.push(path);
      if (path==='/api/store-collection-pass') {
        assert.deepEqual(JSON.parse(options.body),{token});
        return Response.json(approved ? {status:'paid',ready:true,pin:'0017'} : {status:'pending'});
      }
      assert.equal(path,'/api/verify-payment');
      return Response.json(payload);
    };
    const context={document,URLSearchParams,Intl,fetch,sessionStorage:{getItem(){},setItem(){},removeItem(){}},
      localStorage:{getItem:key=>key==='storePickup:'+id ? token : null},
      window:{setTimeout(){},clearTimeout(){},location:{search:'?commerce=1&source=public-store&reference=example&order='+id+(transfer?'&transfer=1':'')}}};
    await vm.runInNewContext(script,context);
    const panel=elements.get('confirmationBox').children[0];
    if (transfer) {
      assert.match(panel.children[0].textContent,/Awaiting payment confirmation/);
      assert.equal(panel.children[1].textContent,'');
      approved=true; await panel.children[2].onclick();
    }
    assert.equal(panel.children[1].textContent,'Collection PIN: 0017');
    assert.equal(calls.includes('/api/verify-payment'),!transfer);
  }
});

test('store checkout saves the private pass before redirect and allows a transfer without an email',async()=>{
  const script=await readFile(new URL('../js/store.js',import.meta.url),'utf8');
  for (const method of ['paystack','direct_bank_transfer']) {
    const nodes=new Map(), storage=new Map(), sent=[];
    function node(id) {
      if (!nodes.has(id)) nodes.set(id,{
        id,value:'',dataset:{},events:{},getBoundingClientRect:()=>({height:50}),
        addEventListener(event,fn){this.events[event]=fn;},setAttribute(){},querySelectorAll(){return [];},
        elements:{CustomerEmail:{value:method==='paystack'?'buyer@example.com':'',required:true}}
      });
      return nodes.get(id);
    }
    let destination;
    const window={crypto,location:{search:'?branch=main',assign:url=>{destination=url;}},
      addEventListener(){},siteProfileReady:Promise.resolve({}),
      DynamaxPaymentMethods:{choose:async()=>({paymentMethod:method})}};
    const context=vm.createContext({window,document:{getElementById:node,documentElement:{style:{setProperty(){}}}},
      URLSearchParams,Intl,crypto,TextEncoder,FormData:class{entries(){return [];}},
      localStorage:{setItem:(key,value)=>storage.set(key,value)},fetch:async(_,options)=>{
        if (options.method!=='POST') return Response.json({ok:true,collectionPinEnabled:true,items:[]});
        const body=JSON.parse(options.body), secret=options.headers['X-Store-Device'];
        assert.equal(body.SaleRequestId,await deviceOrderId(secret));
        assert.equal(storage.get('storePickup:'+body.SaleRequestId),secret);
        assert.ok(!options.body.includes(secret));
        sent.push(body);
        return Response.json(method==='paystack'?{ok:true,authorizationUrl:'https://checkout.paystack.com/example'}:
          {ok:true,directTransfer:true,reference:'DBT-'+body.SaleRequestId});
      }});
    await vm.runInContext(script,context);
    vm.runInContext("cart.set('wire',{item:{ItemCode:'wire',Price:100},quantity:1}); renderCart();",context);
    assert.equal(node('publicStoreCheckoutForm').elements.CustomerEmail.required,false);
    await node('publicStoreCheckoutForm').events.submit({preventDefault(){}});
    assert.equal(sent.length,1,node('publicStoreStatus').textContent);
    if (method==='paystack') assert.equal(destination,'https://checkout.paystack.com/example');
    else assert.ok(destination.includes('order='+sent[0].SaleRequestId) && destination.includes('transfer=1'));
  }
});
