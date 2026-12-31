import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ledgerCommand } from '../functions/api/staff-ledger.js';
import { register } from '../js/staff-ledger.js';
import { actions } from '../js/ledger-fields.js';
import { ORGANIZATION_EDITIONS } from '../functions/lib/organization-config.js';

const user={username:'books',role:'Accounts Officer',branchId:'east',allowedSections:['financeRequests']};
const post={branch:'east',action:'journals',Date:'2026-12-01',Description:'Sale',Status:'Posted',Reference:'sale-1',
 Lines:[{AccountCode:'1020',Debit:20,Credit:0},{AccountCode:'4090',Credit:20,Debit:0}]};
test('self service, subscription and branch boundaries survive forged finance payloads',()=>{
 for(const overrides of [{role:'Teacher',fullAccessModules:['financeRequests']},{allowedSections:[]},{subscriptionActive:false},{subscriptionReadOnly:true},{branchId:'west'},{branchId:''},{role:'Management'}]){
   assert.throws(()=>ledgerCommand({...user,...overrides},post));
 }
 assert.throws(()=>ledgerCommand(user,{action:'saveStaffUser'}));
 assert.throws(()=>ledgerCommand(user,{action:'__proto__'}));
 const {body}=ledgerCommand(user,{...post,UserRole:'Super Admin',BranchId:'west',RecordedBy:'fake',Source:'System',OrganisationEdition:'school'});
 assert.equal(body.UserRole,user.role);assert.equal(body.RecordedBy,user.username);assert.equal(body.BranchId,'east');
 assert.equal(body.Source,undefined);assert.equal(body.OrganisationEdition,undefined);
});
test('all branch reporting is read only and reconciliations must balance',()=>{
 assert.equal(ledgerCommand({...user,branchId:''},{action:'overview'}).body.BranchId,'all');
 assert.throws(()=>ledgerCommand(user,{branch:'east',action:'reconciliations',StatementDate:'2026-12-01',BankId:'1',StatementBalance:99,BookBalance:95,Status:'Completed'}),/difference/);
});

const url=new URL('../functions/api/backend.js',import.meta.url);
const src=await readFile(url,'utf8');
test('every form dispatches to an existing desktop command',()=>{
 for(const [,op] of Object.values(actions))assert.ok(src.includes("case '"+op+"':"),op);
});
// Run both actual dispatchers over the same synthetic database.
async function fixture(){
 const bindings={};
 for(const [,fields,path] of src.matchAll(/^import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"];?/gm)){
  const mod=await import(new URL(path,url));
  for(const field of fields.split(',').map(x=>x.trim()).filter(Boolean)){
   const [name,alias=name]=field.split(/\s+as\s+/);bindings[alias]=mod[name];
  }
 }
 const chart=[{Code:'1020',Name:'Cash',Type:'Asset'},{Code:'4090',Name:'Income',Type:'Revenue'}];
 const db={accountingJournals:[],accountingAudit:[],accountingPeriods:[],chartOfAccounts:chart};
 Object.assign(bindings,{
  getDocument:async(_,path,id)=>db[path]?.find(r=>r.__id===id),
  findOneByField:async(_,path,k,v)=>db[path]?.find(r=>r[k]===v),
  getAccountingChartRows:async()=>chart,accountingSettingRows:async(_,path)=>db[path]||[],
  getSchoolStructure:async()=>({Branches:[{Id:'east'}]}),listCollection:async()=>[],
  loadBranchFinanceRows:async(_,path)=>db[path]||[],
  batchCommitLiteralDocuments:async(_,writes)=>{for(const w of writes)db[w.collectionPath].push({...w.data,__updateTime:'1',__id:w.documentId});}
 });
 const code=src.replace(/^(?:import|export)\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"];?/gm,'').replace(/^export /gm,'');
 return new Function(...Object.keys(bindings),'db',code+'\nreturn {runLedgerOperation,routeAction,db}')( ...Object.values(bindings),db);
}
for(const edition of ORGANIZATION_EDITIONS)test(edition+' web posting reaches desktop books and desktop posting returns to web',async()=>{
 const {runLedgerOperation,routeAction,db}=await fixture(),env={ORGANISATION_EDITION:edition};
 const {body,operation}=ledgerCommand(user,post);
 await runLedgerOperation(env,operation,body);
 const desktop=await routeAction(env,'getAccountingOverview',{UserRole:user.role,BranchId:'east',UserBranchId:'east'});
 assert.equal(desktop.journals.length,1);
 assert.equal(desktop.journals[0].TotalCredit,20);
 assert.equal(desktop.audit[0].ActorUsername,'books');assert.equal(desktop.audit[0].SourcePlatform,'Web');
 await routeAction(env,operation,{...body,Reference:'sale-2'});
 const query=ledgerCommand(user,{action:'overview'});
 const web=await runLedgerOperation(env,query.operation,query.body);
 assert.equal(web.journals.length,2);assert.equal(web.audit[1].SourcePlatform,'Desktop');assert.equal(web.payrollProfiles,undefined);
 assert.equal(register({...web,filter:{}},'lines').length,4);
 assert.equal(web.reports.trialBalance.find(r=>r.AccountCode==='1020').Debit,40);
 await assert.rejects(runLedgerOperation(env,operation,{...body,Lines:body.Lines.slice(0,1)}),/balanced/);
 db.accountingPeriods.push({Status:'Closed',StartDate:'2026-12-01',EndDate:'2026-12-31'});
 await assert.rejects(runLedgerOperation(env,operation,body),/closed/);
 assert.equal(db.accountingJournals.length,2);
});
