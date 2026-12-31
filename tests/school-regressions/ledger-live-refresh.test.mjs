import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('DIGC Main Branch Super Admin opens and refreshes live accounting without a save dialog or invalidating the current view',async()=>{
  const window={};
  for(const file of ['staff-workspace-cache','staff-action-feedback']){
    vm.runInNewContext(readFileSync(new URL('../../js/'+file+'.js',import.meta.url),'utf8'),{window,Response,TextEncoder,DOMException});
  }
  const cache=window.DynamaxWorkspaceCache.create({context:()=>({scope:'main|Super Admin'})});
  const url=new URL('https://example.test/api/staff-ledger');
  const version=cache.version();
  let requests=0;
  for(const expected of [1,2]){
    const init={method:'POST',body:JSON.stringify({action:'overview',view:'dashboard'})};
    assert.equal(window.DynamaxStaffActionFeedback.isMutation(url,init),false);
    const response=await cache.fetch(url,init,async()=>Response.json({ok:true,count:++requests}));
    assert.equal((await response.json()).count,expected);
    assert.equal(cache.version(),version);
  }
  assert.equal(window.DynamaxWorkspaceCache.requestPolicy(url,{method:'POST',body:'{"action":"journals"}'}).mutation,true);
});
