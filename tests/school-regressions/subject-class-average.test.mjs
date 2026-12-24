import test from 'node:test';
import assert from 'node:assert/strict';
import {withAcademicSubjectRanges,publicAcademicResult} from '../../functions/lib/academic-result-access.js';
import '../../js/academic-result-template.js';

test('Main Primary staff preview and parent print show four CAs, exam and same-arm subject average for each report type',()=>{
  const components=['CA1','CA2','CA3','CA4','Exam'].map(Name=>({ComponentId:Name,Name,WeightedMark:10,MaximumMark:Name==='Exam'?60:10}));
  const row=(Total,extra={})=>({BranchId:'main',SchoolSection:'primary',SessionId:'s',TermId:'t',
    ClassId:'grade4',ArmId:'gold',Status:'Published',Subjects:[{SubjectId:'art',SubjectName:'Art',Total,WeightedComponents:components}],...extra});
  const cohort=[row(90),row(80),row(0),row(null),row(100,{ArmId:'blue'}),row(100,{ResultType:'Mid-Term'})];
  const [report]=withAcademicSubjectRanges(cohort);
  const template=globalThis.DynamaxAcademicResultTemplate;
  for(const result of [report,publicAcademicResult(report,{Allowed:true})]){
    const html=template.render({},result);
    assert.match(html,/End of Term Result/);
    assert.ok(html.includes('<th>Lowest</th><th>Class average</th><th>Grade</th>'));
    assert.ok(html.includes('<td>90.0</td><td>0.0</td><td>56.7</td>'));
  }
  assert.match(template.render({},cohort.at(-1)),/Progressive Report/);
  assert.match(template.weightedMarkup(report),/CA4 \(10\).*Exam \(60\)/);
});
