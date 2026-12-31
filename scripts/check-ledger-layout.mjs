// Local standalone browser test. No portal credentials or live services.
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
const dir=mkdtempSync(join(tmpdir(),'ledger-ui-'));
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const modules=['js/ledger-fields.js','js/staff-ledger.js'].map(path=>read(path).replace(/^import .+$/gm,'').replace(/^export /gm,'')).join('\n');
const html=join(dir,'ledger.html');
writeFileSync(html,`<!doctype html><meta charset="utf-8"><style>${read('css/style.css')}\n${read('css/staff-ledger.css')}</style>
<div id="fixture"></div><output></output><script type="module">
${read('js/staff-workspace-cache.js')}
${read('js/staff-action-feedback.js')}
${modules}
const result=document.querySelector('output');
try {
 const root=document.querySelector('#fixture'),writes=[];
 const data={ok:true,branchId:'east',role:'Accounts Officer',reports:{dashboard:{NetRevenue:2255},trialBalance:[{AccountCode:'4140',Type:'Revenue',Debit:0,Credit:12237700,Balance:-12237700}],incomeStatement:{revenue:[],expenses:[]},balanceSheet:{assets:[]}},gatewayReport:{summary:{},onlineTransactions:[{Currency:'USD',NetRevenue:1234.5,GrossCollection:1250,PaystackCharge:15.5,ExchangeRate:1360,NairaEquivalent:1700000},{Currency:'USD',GrossCollection:400},{Currency:'NGN',GrossCollection:500}]},chart:[{Code:'1020',Name:'Bank'},{Code:'4090',Name:'Income'}],journals:[],assets:[],banks:[],bankStatementItems:[],closeChecklist:[],supplierBills:[],audit:Array.from({length:48},(_,i)=>({Action:'Journal '+i}))};
 const cache=window.DynamaxWorkspaceCache.create({context:()=>({scope:'main|superadmin'})});
 let reads=0;
 const notices=[];
 const ledger=root,staffSessionAbortController=new AbortController(),staffWorkspaceReadScope=()=> 'main|superadmin';
 const activeSection='financeRequests',financeWorkflowScope=()=>cache.version();
 ${read('js/admin.js').split("const ledger = document.createElement('section');")[1].split('ledgerTabs.push')[0]}
 mountLedger(root,{active:${read('js/admin.js').split('mountLedger(ledger,{')[1].split('active:')[1].split('});')[0]},newIdempotencyKey:()=>crypto.randomUUID(),escapeHtml:s=>String(s??''),money:String,moneyInCurrency:(v,c)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:c}).format(v),staffFetch:async(_,opts)=>{
   const url=new URL('https://example.test/api/staff-ledger');
   if(window.DynamaxStaffActionFeedback.isMutation(url,opts))notices.push(opts);
   return cache.fetch(url,opts,async()=>{
   const input=JSON.parse(opts.body);
   if(input.action==='overview')reads++;
   if(input.action!=='overview')writes.push(input);
   return Response.json(data); });
 }});
 const check=(value,msg)=>{if(!value)throw Error(msg);};
 const wait=()=>new Promise(r=>setTimeout(r,10));
 await wait();
 const find=s=>root.querySelector(s);
 check(find('h3')?.textContent===titles.dashboard,'open: '+find('[role=status]').textContent);
 find('form').requestSubmit();await wait();
 check(reads===2&&!notices.length&&find('h3'),'refresh ledger');
 const version=cache.version();
 const view=find('select');
 const select=k=>{view.value=k;view.onchange();};
 select('trialBalance');
 check(find('tbody tr').lastElementChild.textContent==='12237700','credit balance display');
 find('[data-row]').click();
 check(find('dialog').textContent.includes('12237700')&&!find('dialog').textContent.includes('-12237700'),'detail');
 find('[data-close]').click();
 select('online');
 const net=find('tbody tr').lastElementChild.textContent;
 check(net.includes('1,234.50')&&net.includes('$'),'online currency '+net);
 find('[data-row]').click();
 check(find('dialog').textContent.includes(net),'formatted details');
 find('[data-close]').click();
 const open=window.open,preview=document.implementation.createHTMLDocument();
 window.open=()=>({document:preview});
 find('[data-print]').click();window.open=open;
 check(preview.querySelector('tbody tr').lastElementChild.textContent===net,'formatted print preview');
 const toggle=find('[data-conversion]');
 check(toggle&&!find('thead').textContent.includes('Exchange Rate'),'optional conversion');
 toggle.click();
 const receipts=find('tbody').rows;
 check(receipts[0].cells[6].textContent==='1,360.00'&&receipts[0].cells[7].textContent==='1700000','saved rate and equivalent');
 check(receipts[1].cells[7].textContent==='Pending'&&receipts[2].cells[7].textContent==='—','pending and domestic');
 window.open=()=>({document:preview});
 find('[data-print]').click();window.open=open;
 check(preview.body.textContent.includes('Naira Equivalent')&&preview.body.textContent.includes('Pending'),'conversion preview');
 toggle.click();
 check(!find('thead').textContent.includes('Exchange Rate')&&reads===2&&!writes.length,'hide without write');
 for(const k of Object.keys(titles)){
   select(k);
   check(find('h3')?.textContent===titles[k],k);
   check(root.scrollWidth<=root.clientWidth+1,'Overflow '+k);
   for(const button of root.querySelectorAll('[data-op]')){
     button.click();
     const dialog=find('dialog');
     check(dialog.open&&dialog.scrollWidth<=dialog.clientWidth+1,'Dialog '+button.dataset.op);
     find('[data-cancel]').click();
   }
 }
 select('audit');find('[data-next]').click();
 check(find('tbody').rows.length===18,'Paging');
 select('journals');find('[data-op=journals]').click();
 const f=find('dialog form');
 for(const [name,value] of Object.entries({Date:'2026-12-01',Description:'Test',Reference:'one',Status:'Posted'}))f.elements[name].value=value;
 const lines=f.querySelectorAll('.ledger-line');
 lines[0].querySelector('select').value='1020';lines[1].querySelector('select').value='4090';
 lines[0].querySelector('[name=lineDebit]').value=25;lines[1].querySelector('[name=lineCredit]').value=25;
 check(f.checkValidity(),'invalid '+f.querySelector(':invalid')?.name);
 f.requestSubmit();check(!writes.length,'review');
 f.requestSubmit();await wait();
 check(writes.length===1&&writes[0].Lines.length===2&&writes[0].branch==='east','submit '+find('[role=alert]')?.textContent);
 check(cache.version()>version&&reads===3&&find('h3')&&notices.length===1,'post and refresh');
 result.textContent='PASS '+window.innerWidth;
} catch(err){result.textContent='FAIL '+err.message}
parent.postMessage(result.textContent,'*');
</script>`);
for(const width of [360,768,1366]){
 const frame=join(dir,'frame'+width+'.html');
 writeFileSync(frame,'<iframe width="'+width+'" height="780" src="ledger.html"></iframe><output></output><script>onmessage=event=>document.querySelector("output").textContent=event.data</script>');
 const dom=execFileSync(chrome,['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--disable-gpu','--user-data-dir='+join(dir,'chrome'+width),'--window-size='+width+',800','--virtual-time-budget=3000','--dump-dom',pathToFileURL(frame).href],{windowsHide:true,encoding:'utf8',timeout:40000,stdio:['ignore','pipe','pipe'],maxBuffer:8000000});
 const outcome=dom.match(/<output>(.*?)<\/output>/)?.[1];
 console.log(width,outcome);assert.equal(outcome,'PASS '+width);
}
