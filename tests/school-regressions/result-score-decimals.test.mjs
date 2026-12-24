import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('Main branch staff preview and parents open and print results with one decimal per score', () => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../../js/academic-result-template.js',import.meta.url),'utf8'),context);
  const template = context.DynamaxAcademicResultTemplate;
  const record = {BranchId:'main', OverallAverage:78.85, Subjects:[{SubjectName:'Science', Total:78.85,
    WeightedComponents:[0,8.55,10,60.30].map((WeightedMark,i)=>({
      ComponentId:String(i),Name:i===3?'Exam':'CA'+(i+1),MaximumMark:i===3?70:10,WeightedMark
    }))}]};
  const original = structuredClone(record);
  for (const html of [template.weightedMarkup(record),template.render({},record)]) {
    assert.ok(html.includes('<td>0.0</td><td>8.6</td><td>10.0</td><td>60.3</td><td>78.9</td>'));
    assert.ok(html.includes('Exam (70)'));
  }
  assert.equal(template.formatAverage(record.OverallAverage),'78.9%');
  assert.deepEqual(record,original);
});
