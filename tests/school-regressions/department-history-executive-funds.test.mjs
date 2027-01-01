import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fundDeletionWrites} from '../../functions/lib/church-funds.js';
const source = name => readFileSync(new URL('../../js/'+name+'.js', import.meta.url),'utf8');
const admin = source('admin');
test('saved meeting and offering date is loaded for this branch only',()=>{
  const window = {};
  const form = {setAttribute(){},querySelector(){return {}},elements:{fromDate:{},toDate:{}},addEventListener(){},remove(){}};
  Function('window','document',source('history-date-range'))(window,{createElement:()=>form});
  let branch = 'main';
  const history = window.DynamaxHistoryDates.createHistoryDateWorkspace({scope:()=>branch,panel:{before(){}},title:String});
  history.show('members');
  assert.match(form.innerHTML,/data-history-options open/);
  assert.deepEqual(history.range('members'),{});
  history.includeDate('members','2027-01-01');
  assert.deepEqual(history.range('members'),{fromDate:'2027-01-01',toDate:'2027-01-01'});
  history.includeDate('members','2027-01-02');
  assert.equal(form.elements.toDate.value,'2027-01-02');
  branch='other';
  assert.deepEqual(history.range('members'),{});
  assert.match(admin,/\['saveMeeting', 'saveOffering'\].*includeDate\('members', payload.Date\)/);
  assert.match(admin,/capabilities.canConfirmRemittance .*Confirm remittance.*Awaiting Accounts/);
});
test('executive selected series have narrow bars with money and count labels',()=>{
  const functions=['chartMoney','verticalBars','executiveMetricCharts'].map(name=>admin.split('function '+name+'(')[1].split('\n}')[0]).map((body,i)=>'function '+['chartMoney','verticalBars','executiveMetricCharts'][i]+'('+body+'\n}').join('\n');
  const charts=Function('executiveSelectedMetricIds','executiveMetricCatalog','clean','escapeHtml',functions+';return executiveMetricCharts()')(()=>[1,2],()=>[1,2].map(id=>({id,format:id===1?'money':'count',series:[{label:'Jan',value:1234}]})),String,String);
  for(const chart of charts) assert.match(chart,/vertical-bar-chart currency-bars/);
  assert.match(charts[0],/₦1,234.00/);
  assert.match(charts[1],/<strong>1,234<\/strong>/);
});
test('fund and giving type removal is permission checked, versioned and audited without deleting financial records',()=>{
  for (const giving of [true,false]){
    const row={BranchId:'main',__updateTime:'version',[giving?'GivingTypeId':'FundId']:'TEST'};
    const writes=(role='Super Admin',record=row)=>fundDeletionWrites({role},'main',giving,'TEST',record);
    assert.throws(()=>writes('Staff'));
    assert.throws(()=>writes('Super Admin',{...row,BranchId:'other'}));
    assert.throws(()=>writes('Super Admin',{...row,DeletedAt:'yesterday'}));
    const [item,audit]=writes();
    assert.equal(item.data.Active,'NO');
    assert.equal(item.data.AllowOnline,'NO');
    assert.equal(item.updateTime,'version');
    assert.equal(audit.data.Action,'DELETE');
    assert.equal(audit.data.EntityId,'TEST');
  }
});
