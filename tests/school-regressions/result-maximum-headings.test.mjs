import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import '../../js/academic-result-template.js';

const read=name=>readFileSync(new URL('../../js/'+name+'.js',import.meta.url),'utf8');
const template=globalThis.DynamaxAcademicResultTemplate;
const child={DisplayName:'Sample Student',StudentRef:'TEST/001'};
const subject=SubjectName=>({SubjectName,Total:86.5,Grade:'A',
  WeightedComponents:['CA1','CA2','CA3','Exam'].map((Name,i)=>({Name,ComponentId:Name.toLowerCase(),
    State:'Numeric',WeightedMark:[8.5,10,9,59][i],MaximumMark:i===3?70:10}))});

test('Main Grade 7 Brilliance staff open View / Print and a parent views and prints the same published report with maxima only in headings',()=>{
  const record={BranchId:'main',ClassName:'Grade 7',ArmName:'Brilliance',ResultType:'End of Term',
    StudentRef:child.StudentRef,Status:'Published',Access:{Allowed:true},Subjects:Array.from({length:17},(_,i)=>subject('Subject '+(i+1)))};
  const before=structuredClone(record);
  let staffHtml;
  const context={window:{DynamaxAcademicResultTemplate:template,open:()=>({document:{write:s=>staffHtml=s,close(){}}})},
    academicManagementData:{students:[child]},location:{origin:'https://school.example'}};
  for(const [file,method] of [['admin','printAcademicWeightedResult'],['parent-dashboard','academicResultPrintMarkup']]){
    vm.runInNewContext(read(file).match(new RegExp(`function ${method}\\([\\s\\S]*?\\n}`))[0],context);
  }
  context.printAcademicWeightedResult(record);
  const table=template.weightedMarkup(record);
  for(const html of [staffHtml,context.academicResultPrintMarkup(child,record),table]){
    assert.ok(html.includes(table));
    assert.equal(table.match(/<thead>.*?<\/thead>/s)[0],
      '<thead><tr><th>Subject</th><th>CA1 (10)</th><th>CA2 (10)</th><th>CA3 (10)</th><th>Exam (70)</th><th>Total</th><th>Highest</th><th>Lowest</th><th>Class average</th><th>Grade</th></tr></thead>');
    assert.equal(html.split('<td>8.5</td><td>10.0</td><td>9.0</td><td>59.0</td><td>86.5</td><td>—</td><td>—</td><td>—</td><td>A</td>').length-1,17);
    assert.doesNotMatch(table,/ \/ (10|70)</);
  }
  assert.deepEqual(record,before);
});

test('a parent checking adjusted or exempt subjects sees the correct maximum reference, zero and missing marks',()=>{
  const adjusted=subject('Science & Technology');
  adjusted.WeightedComponents[0].MaximumMark=11.11;
  adjusted.WeightedComponents[1]={...adjusted.WeightedComponents[1],State:'Exempt',MaximumMark:null,WeightedMark:null};
  adjusted.WeightedComponents[2].WeightedMark=0;
  adjusted.WeightedComponents[2].MaximumMark=11.11;
  adjusted.WeightedComponents[3].MaximumMark=77.78;
  const unavailable=subject('Legacy');
  unavailable.WeightedComponents.forEach(c=>Object.assign(c,{State:'Unavailable',WeightedMark:null,MaximumMark:null}));
  const html=template.weightedMarkup({Subjects:[adjusted,subject('Maths'),subject('Language'),unavailable]});
  assert.match(html,/<th>CA2 \(10\)<\/th>/);
  assert.match(html,/Science &amp; Technology[^<]*CA1 \(11.11\).*CA3 \(11.11\).*Exam \(77.78\)/);
  assert.match(html,/<td>8.5<\/td><td>Exempt<\/td><td>0\.0<\/td><td>59\.0<\/td>/);
  assert.match(html,/<td>Legacy<\/td><td>—<\/td>/);
  assert.doesNotMatch(html,/null|undefined/);
});
