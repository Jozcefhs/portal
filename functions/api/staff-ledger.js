import {requireStaffSession} from '../lib/staff-auth.js';
import {readJsonBody,beginIdempotentRequest,completeIdempotentRequest} from '../lib/request-security.js';

import {actions,choices,identity,amounts} from '../../js/ledger-fields.js';
import {runLedgerOperation} from './backend.js';

function check(condition,message,status=400){
  if(!condition) throw Object.assign(new Error(message),{status});
}
export function ledgerCommand(user,input){
  const role=user.assignedRole||user.role;
  check(user.subscriptionActive!==false && user.allowedSections?.includes('financeRequests') &&
    ['Super Admin','Accounts Officer','Management'].includes(role),'Accounting access required.',403);
  const branch=user.branchId || 'all';
  const body={BranchId:branch,UserBranchId:user.branchId||'',UserRole:role,
    UserAssignedRole:user.assignedRole||user.role,UserUsername:user.username,RecordedBy:user.fullName||user.username};
  const key=input.action;
  if(key==='overview'){
    for(const field of ['DateFrom','DateTo']) if(input[field]){
      check(/^\d{4}-\d{2}-\d{2}$/.test(input[field]),'Invalid report date.');
      body[field]=input[field];
    }
    check(!body.DateFrom||!body.DateTo||body.DateFrom<=body.DateTo,'Check the date range.');
    return {operation:'getAccountingOverview',body};
  }
  check(!user.subscriptionReadOnly,'This subscription is read-only.',403);
  check(typeof key==='string' && Object.hasOwn(actions,key),'Unknown operation.');
  check(branch!=='all' && input.branch===branch,'Select a single working branch and reload the ledger.',409);
  check(role!=='Management'||['budgets','closeChecklist','adjustments'].includes(key),'Accounts permission required.',403);
  const [,operation,fields]=actions[key];
  const id=identity[key];
  if(id && input[id]){
    check(typeof input[id]==='string' && !input[id].includes('/'),'Invalid record.');
    body[id]=input[id];
  }
  for(const token of fields.split(' ').filter(Boolean)){
    const name=token.replace('?','');
    const value=input[name];
    if(name==='Lines'||name==='Rows'){
      const lines=name==='Lines';
      check(Array.isArray(value)&&value.length>=(lines?2:1)&&value.length<=(lines?100:500),'Check the number of entries.');
      body[name]=value.map(row=>Object.fromEntries((lines?['AccountCode','Description','Debit','Credit']:['Date','Reference','Description','Debit','Credit']).map(k=>{
        check(['string','number'].includes(typeof (row[k]??'')),'Invalid entry.');
        return [k,row[k]??''];
      })));
      continue;
    }
    if(token.endsWith('?') && (value==null||value==='')) continue;
    check(['string','number'].includes(typeof value)&&String(value).trim(),'Required field: '+name);
    const allowed=choices[key+'.'+name]||choices[name];
    check(!allowed||allowed.includes(value),'Invalid '+name);
    if(amounts.includes(name)){
      const signed=['OpeningBalance','StatementBalance','BookBalance','ChargesAndAdjustments'].includes(name);
      check((signed?/^-?\d+(?:\.\d{1,2})?$/:/^\d+(?:\.\d{1,2})?$/).test(String(value)) &&
        Number.isSafeInteger(Math.round(Number(value)*100)),'Invalid '+name);
    }
    body[name]=String(value).trim();
  }
  if(key==='reconciliations'&&body.Status==='Completed'){
    const cents=k=>Math.round(Number(body[k]||0)*100);
    check(cents('StatementBalance')+cents('OutstandingDeposits')-cents('UnpresentedPayments')===
      cents('BookBalance')-cents('ChargesAndAdjustments'),'Resolve the difference before completing reconciliation.');
  }
  if(key==='approvalLimits') check(role==='Super Admin','Only a Super Admin may change web approval limits.',403);
  if(key==='sync') Object.assign(body,{SyncVersion:1,RunId:String(input.RunId||''),Step:input.Step??0});
  if(key==='bankStatementItems') body.Cursor=input.Cursor??0;
  if(key==='journals' && id && body[id]) {
    check(input.RecordVersion && typeof input.RecordVersion==='string','Reload the draft before editing.');
    body.RecordVersion=input.RecordVersion;
  }
  return {operation,body};
}

export async function onRequestPost({env,request}){
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  try {
    check(request.headers.get('Content-Type')?.startsWith('application/json') &&
      (!request.headers.get('Origin')||request.headers.get('Origin')===new URL(request.url).origin),'Same-origin JSON required.',403);
    const user=await requireStaffSession(env,request);
    const input=await readJsonBody(request);
    const {operation,body}=ledgerCommand(user,input);
    if(input.action==='overview'){
      const snapshot=await runLedgerOperation(env,operation,body);
      return reply({...snapshot,role:body.UserRole,readOnly:Boolean(user.subscriptionReadOnly)});
    }
    check(request.headers.get('Idempotency-Key'),'Missing transaction reference.');
    const guard=await beginIdempotentRequest(env,request,body,{scope:'web-ledger-'+operation,actor:user.username});
    if(guard.replay) return reply(guard.response,guard.status);
    // Leave uncertain writes reserved. Do not automatically repeat a financial transaction.
    const result=await runLedgerOperation(env,operation,body);
    const {message,progress,complete,runId,step,processed,created}=result;
    const response={ok:true,message,progress,complete,runId,step,processed,created};
    await completeIdempotentRequest(env,guard,response,200);
    return reply(response);
  }catch(error){
    const status=error.status||500;
    return reply({ok:false,message:status>=500?'Unable to confirm the operation. Refresh and verify the ledger before retrying.':error.message},status);
  }
}
