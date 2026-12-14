import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from '../helpers/school-setup-fixture.mjs';
import {generateKeyPairSync} from 'node:crypto';
import {deliverPasswordRecovery} from '../../functions/lib/password-recovery-delivery.js';
const keys=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});

function demo(failure) {
  const f=fixture();
  f.docs.set('schoolSetupCredentials/dynamax-tenant-001',f.docs.get('schoolSetupCredentials/school-demo'));
  Object.assign(f.env,{DYNAMAX_WORKSPACE_ID:'dynamax-tenant-001',CANONICAL_PORTAL_URL:'https://platform.example.test',PUBLIC_PORTAL_URL:'https://dynamax-tenant-001.pages.dev',
    TENANT_CONTROL_PLANE_PRIVATE_KEY:keys.privateKey});
  const requests=[];
  f.db.deliverPasswordRecovery=(env,path,id,message,options={})=>deliverPasswordRecovery(env,path,id,message,{
    batchCommitLiteralDocuments:f.db.batchCommitLiteralDocuments,
    sendConfiguredEmail:options.sendConfiguredEmail || f.db.sendConfiguredEmail
  });
  f.db.sendConfiguredEmail=async()=>{throw failure};
  f.db.fetch=async(url,opts)=>{
    requests.push({url,opts,details:JSON.parse(opts.body)});
    return Response.json({ok:true});
  };
  return {...f,requests};
}

test('Main Branch Super Admin clicks Forgot setup password with a saved email and no school sender',async()=>{
  const f=demo(Object.assign(new Error('No sender'),{code:'BREVO_CONFIGURATION_MISSING',retrySafe:true}));
  assert.equal((await f.send()).ok,true);
  assert.equal(f.requests.length,1);
  const {details}=f.requests[0];
  assert.equal(details.recipient,f.staff.RecoveryEmail);
  assert.match(details.code,/^\d{6}$/);
  assert.equal(f.row('schoolSetupPasswordRecovery').DeliveryStatus,'Accepted');
  assert.ok((await f.reset(details.code)).ok);
});

import {deliverDemoSetupCode} from '../../functions/api/tenant-setup-code.js';
import {demoSetupMail,demoWorkspace} from '../../functions/lib/demo-setup-mail.js';
import {signTenantControlRequest} from '../../functions/lib/tenant-control-plane.js';

const unavailable=()=>Object.assign(new Error('No sender'),{code:'EMAIL_SENDER_UNAVAILABLE',retrySafe:true});
function platform(){
  const env={DYNAMAX_PLATFORM_FIREBASE_PROJECT_ID:'platform',DYNAMAX_PLATFORM_FIREBASE_CLIENT_EMAIL:'test@example.test',
    DYNAMAX_PLATFORM_FIREBASE_PRIVATE_KEY:'fixture',DYNAMAX_SENDER_EMAIL:'sender@example.test',BREVO_API_KEY:'test-only-in-platform'};
  const slot={WorkspaceId:demoWorkspace,Edition:'school',CloudflareProject:demoWorkspace,
    Status:'Assigned',AssignedRegistrationReference:'fixture',TenantControlPublicKey:keys.publicKey};
  const receipts=new Map(),sent=[];
  const db={
    getDocument:async(_,path,id)=>path==='tenantProjectPool' && id===demoWorkspace ? slot : null,
    consumeRequestAllowance:async()=>({allowed:true}),
    createDocumentIfAbsent:async(_,path,id,data)=>{
      if(receipts.has(id))return {created:false};
      receipts.set(id,data);
      return {created:true};
    },
    sendConfiguredEmail:async(e,message)=>{assert.equal(e.BREVO_API_KEY,env.BREVO_API_KEY);sent.push(message);}
  };
  const submit=async(details,signature)=>deliverDemoSetupCode(env,details,signature,db);
  return {submit,slot,receipts,sent,db,env};
}

test('Dynamax verifies the demo, recipient and code, sends only its template and refuses replays',async()=>{
  const f=demo(unavailable()),central=platform();
  await f.send();
  const {url,opts,details}=f.requests[0],signature=opts.headers['X-Dynamax-Tenant-Signature'];
  assert.equal(url.href,'https://platform.example.test/api/tenant-setup-code');
  assert.equal(opts.redirect,'manual');
  assert.ok(!opts.body.includes(central.env.BREVO_API_KEY));
  for(const change of [{recipient:'other@example.test'},{code:details.code==='000000'?'000001':'000000'},
    {workspaceId:'another-school'},{portalHost:'other.pages.dev'},{edition:'faith'},{issuedAt:'2000-01-01'}]){
    await assert.rejects(central.submit({...details,...change},signature));
  }
  central.slot.Status='Retired';
  await assert.rejects(central.submit(details,signature));
  central.slot.Status='Assigned';
  await assert.rejects(central.submit({...details,action:'check-school-setup-sender'},signature));
  assert.equal(central.sent.length,0);
  await central.submit({...details,subject:'Ignored message'},signature);
  await assert.rejects(central.submit(details,signature));
  assert.equal(central.sent.length,1);
  const [message]=central.sent;
  assert.equal(message.toEmail,f.staff.RecoveryEmail);
  assert.equal(message.providerOverride,'brevo');
  assert.equal(message.senderOverride.email,central.env.DYNAMAX_SENDER_EMAIL);
  assert.ok(message.textContent.includes(details.code));
  assert.ok(!message.subject.includes('Ignored'));
  const receipt=central.receipts.get(details.requestId);
  assert.equal(receipt.code,undefined);
  assert.equal(receipt.recipient,undefined);
  const request={...details,requestId:crypto.randomUUID()};
  central.db.consumeRequestAllowance=async()=>({allowed:false});
  await assert.rejects(central.submit(request,await signTenantControlRequest(keys.privateKey,request)));
  assert.equal(central.sent.length,1);
});

test('demo sender check does not issue a recovery code or send mail',async()=>{
  const f=demo(unavailable()),central=platform();
  await demoSetupMail(f.env,null,f.db.fetch);
  const {details,opts}=f.requests[0];
  assert.equal(details.code,undefined);
  assert.equal(details.recipient,undefined);
  await central.submit(details,opts.headers['X-Dynamax-Tenant-Signature']);
  assert.equal(central.sent.length,0);
  assert.equal(central.receipts.size,0);
  assert.equal(f.row('schoolSetupPasswordRecovery'),undefined);
});

test('no fallback on uncertain delivery, working local sender or a different school',async()=>{
  const uncertain=demo(Object.assign(new Error('Timeout'),{retrySafe:false}));
  await assert.rejects(uncertain.send(),{status:502});
  assert.equal(uncertain.requests.length,0);
  const working=demo();
  working.db.sendConfiguredEmail=async()=>({provider:'gmail'});
  await working.send();
  assert.equal(working.requests.length,0);
  const other=demo(unavailable());
  other.env.DYNAMAX_WORKSPACE_ID='school-demo';
  await assert.rejects(other.send(),/no available email sender/);
  assert.equal(other.requests.length,0);
});
