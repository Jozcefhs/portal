import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('Main branch teacher opens full-term submission, cancels, then confirms Submit before seeing Submitted', async()=>{
  const src=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
  const start=src.indexOf("panelEl.querySelectorAll('[data-academic-score-status]')");
  const sheet={BranchId:'main',SheetId:'science',Status:'Draft'};
  let click,dialog,confirmed=false,requests=0,visible=sheet.Status;
  const button={dataset:{academicId:sheet.SheetId,academicScoreStatus:'Submitted'},
    addEventListener:(_,fn)=>{click=fn;}};
  vm.runInNewContext(src.slice(start,src.indexOf('panelEl.querySelectorAll(',start+1)),{
    panelEl:{querySelectorAll:()=>[button]},academicManagementData:{scoreSheets:[sheet]},
    academicFind:(rows,id)=>rows.find(row=>row.SheetId===id),
    window:{DynamaxDialogs:{confirm:async options=>{dialog=options;return confirmed;}}},
    document:{getElementById:()=>null},runButtonAction:(_,label,fn)=>fn(),
    academicScoreSheetRequestPayload:(row,change)=>({...row,...change}),
    academicManagementRequest:async(action,payload)=>{
      assert.equal(action,'changeAcademicScoreSheetStatus');
      assert.equal(payload.Status,'Submitted');
      assert.equal(visible,'Draft');
      requests++;
      return payload;
    },renderAcademicManagement:data=>{visible=data.Status;}
  });
  await click();
  assert.equal(dialog.title,'Submit score sheet');
  assert.equal(dialog.confirmText,'Submit');
  assert.equal(dialog.message,'Submit this score sheet for review?');
  assert.equal(requests,0);
  assert.equal(visible,'Draft');
  confirmed=true;
  await click();
  assert.equal(requests,1);
  assert.equal(visible,'Submitted');
});
