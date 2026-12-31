import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Foreign gifts by currency labels original holdings without conversion and keeps attendance numeric',()=>{
 const source=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
 const chart=Function('escapeHtml',source.match(/function chartMoney\([\s\S]*?\n}/)[0]+'\n'+source.match(/function verticalBars\([\s\S]*?\n}/)[0]+';return verticalBars')(String);
 const rows=['EUR','GBP','GHS','KES','USD'].map((Currency,i)=>({Currency,PaidAmount:[8700,1700,5000,1000,4700][i]}));
 const html=chart('Foreign gifts by currency',rows,'Currency','PaidAmount','teal');
 for(const {Currency,PaidAmount} of rows){
  const label=new Intl.NumberFormat('en-NG',{style:'currency',currency:Currency}).format(PaidAmount);
  assert.ok(html.includes('<strong>'+label+'</strong>'),label);
 }
 assert.match(chart('Attendance',[{Attendance:25}],'Name','Attendance'),/<strong>25<\/strong>/);
});
