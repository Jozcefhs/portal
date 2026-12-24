import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../../js/admin.js', import.meta.url),'utf8');
const loader = source.match(/async function loadAcademicManagement\([\s\S]*?\n}/)[0];

test('Branch admin opens Secondary Session Analysis, selects All classes and loads all six classes without a section-wide 503', async () => {
  const classes = Array.from({length:6}, (_,i)=>({ClassId:'grade'+(7+i)}));
  const calls = [], renders = [], retry = {};
  let failure = '';
  const context = vm.createContext({
    activeSection:'academics', selectedBranchId:'main', academicManagementView:'analysis',
    academicManagementLoadRequest:0, academicManagementData:{classes},
    academicManagementFilters:{section:'secondary', sessionId:'2026', termId:'first'},
    staffWorkspaceReadScope:()=>'main', clean:v=>String(v??'').trim(), escapeHtml:String, TRANSIENT_API_STATUS_CODES:new Set([503]),
    panelEl:{querySelector:()=>retry}, document:{getElementById:()=>null},
    renderAcademicManagement:data=>renders.push(data),
    academicManagementRequest:async (action,payload)=>{
      const id = payload.RecordClassId;
      calls.push(id);
      assert.equal(action,'bootstrap');
      assert.equal(payload.SessionId,'2026');
      assert.equal(payload.TermId,'first');
      assert.equal(payload.SchoolSection,'secondary');
      if (!id || id==='*' || id===failure) throw Object.assign(new Error('Unavailable'),{status:503});
      const row = {ClassId:id,StudentRef:'p-'+id};
      return {classes, workspaceRecordSelection:{ClassId:id}, arms:[row], students:[row], termResults:[row],
        cumulativeResults:[row], teacherAllocations:[row], studentMemberships:[row], promotionDecisions:[row]};
    }
  });
  const load = vm.runInContext(loader+';loadAcademicManagement',context);
  // The form converts the All classes option (*) to an empty classId.
  await load({records:true,classId:''});
  assert.equal(renders.length,1,context.panelEl.innerHTML);
  assert.deepEqual(calls,classes.map(c=>c.ClassId));
  assert.equal(renders[0].workspaceRecordSelection.ClassId,'');
  for (const key of ['classes','arms','students','termResults','cumulativeResults','teacherAllocations','studentMemberships','promotionDecisions'])
    assert.equal(renders[0][key].length,6,key);
  failure='grade9';
  await load({records:true,classId:''});
  assert.equal(renders.length,1);
  assert.match(context.panelEl.innerHTML,/Retry loading records/);
  failure='';
  retry.onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(renders[1].termResults.length,6);
  await load({records:true,classId:'grade8'});
  assert.equal(renders[2].termResults.length,1);
});
