import test from 'node:test';
import assert from 'node:assert/strict';
import * as access from '../../functions/lib/academic-result-access.js';
import '../../js/academic-result-template.js';

test('Staff open class results and parents print subject highs and lows for the same arm, period and report',()=>{
  const result=(Total,extra={})=>({BranchId:'west',SchoolSection:'secondary',SessionId:'s',TermId:'t',
    ClassId:'grade7',ArmId:'gold',ResultType:'End of Term',Status:'Published',
    Subjects:[{SubjectId:'math',SubjectName:'Math',Total},{SubjectId:'art',Total:0}],...extra});
  const rows=[result(76),result(45.35),result(88.84),result(null),result(''),result(100,{ArmId:'red'}),
    result(99,{TermId:'other'}),result(1,{ResultType:'Mid-Term'}),result(2,{BranchId:'east'}),
    result(3,{Status:'Withdrawn'}),result(4,{CalculationPending:true})];
  const [staff]=access.withAcademicSubjectRanges(rows);
  const parent=access.publicAcademicResult(staff,{Allowed:true});
  for(const record of [staff,parent]){
    const html=globalThis.DynamaxAcademicResultTemplate.render({},record);
    assert.ok(html.includes('<th>Highest</th><th>Lowest</th>'));
    assert.ok(html.includes('<td>88.8</td><td>45.4</td>'));
    assert.ok(html.includes('<td>0.0</td><td>0.0</td>'));
  }
  assert.equal(rows[0].Subjects[0].Highest,undefined);
  assert.equal(access.publicAcademicResult(staff,{Allowed:false}).Subjects,undefined);
});
