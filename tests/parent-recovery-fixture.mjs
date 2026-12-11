import { recoveryScope, newRecoveryPin, recoveryPinId, reserveRecoveryGuess } from '../functions/lib/recovery-pin.js';
import vm from 'node:vm';import {readFile} from 'node:fs/promises';
import {hashParentPassword} from '../functions/lib/parent-auth.js';
import {requiredDeploymentIdentity} from '../functions/lib/deployment-identity.js';
import {deliverPasswordRecovery} from '../functions/lib/password-recovery-delivery.js';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8'),unmodule=s=>s.replace(/^import[\s\S]*?from ['"][^'"]+['"];\r?$/gm,'').replace(/^export /gm,'');
const [authSource,recoverySource,apiSource]=await Promise.all(['functions/lib/parent-auth.js','functions/lib/parent-password-recovery.js','functions/api/parent-password-recovery.js'].map(read));
export async function fixture(){
  const env={FIREBASE_PROJECT_ID:'test-project',DYNAMAX_WORKSPACE_ID:'test-school',ORGANISATION_EDITION:'school',PARENT_SESSION_SECRET:'test-only-parent-session-secret'},docs=new Map(),emails=[],reads=[],batches=[],pending=[];let revision=0;
  const clone=v=>v==null?null:structuredClone(v),put=(path,id,row)=>docs.set(path+'/'+id,{...clone(row),__id:id,__updateTime:`r${++revision}`});
  const getDocument=async(_env,path,id)=>{reads.push(path+'/'+id);return clone(docs.get(path+'/'+id));};
  const batchCommitLiteralDocuments=async(_env,writes)=>{for(const w of writes){const row=docs.get(w.collectionPath+'/'+w.documentId);if(w.exists===false&&row||w.updateTime&&w.updateTime!==row?.__updateTime)throw Object.assign(Error('Conflict'),{status:412});}batches.push(clone(writes));for(const w of writes)put(w.collectionPath,w.documentId,w.updateMask?{...docs.get(w.collectionPath+'/'+w.documentId),...w.data}:w.data);};
  put('parentCredentials','parent@example.com',{Email:'parent@example.com',...await hashParentPassword('OldParentPass9'),CreatedAt:'2026-01-01',CustomField:'preserve'});put('students','example',{ParentEmail:'parent@example.com',Scores:['unchanged'],BranchId:'main'});
  const common={crypto,Date,TextEncoder,TextDecoder,Uint8Array,btoa,atob,console,getDocument,batchCommitLiteralDocuments};const auth=vm.createContext(common);vm.runInContext(unmodule(authSource),auth);
  const recovery=vm.createContext({...common,newRecoveryPin,recoveryPinId,reserveRecoveryGuess:(...args)=>reserveRecoveryGuess(...args,getDocument,batchCommitLiteralDocuments),getParentCredential:auth.getParentCredential,hashParentPassword,parentCredentialId:auth.parentCredentialId,requiredDeploymentIdentity,deliverPasswordRecovery:(env,path,id,message)=>deliverPasswordRecovery(env,path,id,message,{batchCommitLiteralDocuments,sendConfiguredEmail:async(_env,message)=>{emails.push(message);return {provider:'brevo',providerMessageId:'test-receipt'};}}),escapeEmailHtml:v=>v});vm.runInContext(unmodule(recoverySource),recovery);
  const api=vm.createContext({...common,recoveryScope,Response,URL,requireFirestoreEnv:()=>{},consumeRequestAllowance:async()=>({allowed:true}),readJsonBody:(r)=>r.json(),requestParentPasswordRecovery:recovery.requestParentPasswordRecovery,resetParentPassword:recovery.resetParentPassword,parentRecoveryEmail:recovery.parentRecoveryEmail,PARENT_RECOVERY_MESSAGE:'Generic recovery acknowledgement',clearParentSessionCookie:auth.clearParentSessionCookie});vm.runInContext(unmodule(apiSource),api);
  const request=(body,headers={})=>new Request('https://school.test/api/parent-password-recovery',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://school.test',...headers},body:JSON.stringify(body)});
  const scope=await recoveryScope(env,'parent@example.com'),reset=recovery.resetParentPassword;
  recovery.resetParentPassword=(env,code,password,selectedScope=scope)=>reset(env,code,password,selectedScope);
  const post=body=>api.onRequestPost({env,request:request({scope,...body}),waitUntil:p=>pending.push(p)}),code=()=>emails.at(-1)?.textContent.match(/code is:\s*(\d{4})\b/)?.[1];
  return {env,docs,put,emails,reads,batches,pending,auth,recovery,api,request,post,code,batchCommitLiteralDocuments};
}
