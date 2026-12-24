import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../../js/admin.js', import.meta.url),'utf8');
const loader = source.match(/async function loadAcademicManagement\([\s\S]*?\n}/)[0];

test('Staff opening the scorebook before any class list loads still get the class register', async () => {
  let task;
  const load = vm.runInNewContext(loader+';loadAcademicManagement',{
    activeSection:'academics', academicManagementView:'scorebook', academicManagementLoadRequest:0,
    academicManagementTaskViews:{}, academicManagementFilters:{section:'secondary'}, clean:String,
    academicManagementRequest:async (_,payload)=>{task=payload.ScorebookTask; return {};},
    renderAcademicManagement:()=>{}
  });
  await load();
  assert.equal(task,'classRegister');
});
