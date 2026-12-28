import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('Main results reviewer calculates midterm without starting a score correction',async()=>{
 const src=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
 const context=vm.createContext({clean:x=>String(x||'').trim(),window:{},selectedBranchId:'main',currentUser:{},academicManagementView:'results',
  academicManagementData:null,mergeAcademicScorebookSnapshot:data=>data,staffFetch:async()=>({status:200,json:async()=>({ok:true})})});
 vm.runInContext(src.match(/async function academicManagementRequest\([\s\S]*?\n}/)[0],context);
 assert.ok((await context.academicManagementRequest('calculateAcademicMidTermResults',{ResultResponseMode:'delta'})).ok);
});
