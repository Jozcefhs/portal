import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('Main branch teacher opening scorebook reads marks without starting a correction workflow',async()=>{
 const src=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
 const start=src.indexOf('async function academicManagementRequest(');
 const context=vm.createContext({clean:x=>String(x||'').trim(),selectedBranchId:'main',currentUser:{},academicManagementView:'scorebook',
  academicManagementData:null,mergeAcademicScorebookSnapshot:data=>data,staffFetch:async()=>({status:200,json:async()=>({ok:true,scorebookSnapshot:{scores:[{RawScore:0}]}})})});
 vm.runInContext(src.slice(start,src.indexOf('\nfunction mergeAcademicScorebookSnapshot',start)),context);
 const data=await context.academicManagementRequest('bootstrap',{SessionId:'s',TermId:'t'});
 assert.equal(data.scorebookSnapshot.scores[0].RawScore,0);
});
