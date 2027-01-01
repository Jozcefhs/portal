import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Donations QR above the panel stays compact before and after loading history and both giving summaries use readable separators',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const header=admin.match(/function churchGivingQrHeader\(\) \{[\s\S]*?\n}/)[0];
 const summaries=admin.match(/<p class="muted">Branch [^\n<]*? (?:entries|batches) [^\n<]*?<\/p>/g);
 const markup=summaries.filter(s=>s.includes('summary.count')).map(s=>Function('data','summary','escapeHtml','return `'+s+'`')({branchId:'main'},{count:42,paid:32,pending:10,reconciled:2},String)).join('');
 const dir=mkdtempSync(join(tmpdir(),'giving-header-'));
 const html=join(dir,'test.html');
 const cases=[320,390,768,1440].map(w=>{
   const page=`<!doctype html><meta charset="utf-8"><style>${read('css/style.css')}</style><body class="staff-page"><section id="adminPanel">${markup}</section><script>
   ${read('js/history-date-range.js')}
   ${header}
   const panel=document.querySelector('#adminPanel');
   const historyUI=window.DynamaxHistoryDates.createHistoryDateWorkspace({panel,scope:()=> 'main',header:churchGivingQrHeader,title:()=> 'Donations',load:()=>historyUI.show('donations')});
   historyUI.show('donations');
   function check(){
    const button=document.querySelector('#genericChurchGivingQr'),style=getComputedStyle(button);
    return button.form.nextElementSibling===panel&&button.type==='button'&&button.tabIndex===0&&style.textDecorationLine==='underline'&&style.backgroundColor==='rgba(0, 0, 0, 0)'&&button.getBoundingClientRect().right<=innerWidth&&button.offsetHeight>=32;
   }
   const before=check();
   const form=document.querySelector('.history-date-range');
   form.querySelector('summary').click();
   form.elements.fromDate.value='2026-01-01';
   form.elements.toDate.value='2026-12-31';
   form.requestSubmit();
   document.body.dataset.result=JSON.stringify([before,check(),historyUI.range('donations').fromDate,...Array.from(panel.querySelectorAll('p'),p=>p.textContent)]);
   <\/script>`;
   return `<iframe width="${w}" height="700" srcdoc="${page.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></iframe>`;
 });
 writeFileSync(html,`<meta charset="utf-8">${cases.join('')}<output></output><script>
 window.onload=()=>document.querySelector('output').textContent=JSON.stringify([...document.querySelectorAll('iframe')].map(f=>JSON.parse(f.contentDocument.body.dataset.result||'null')));
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:24000000,stdio:'pipe'});
 const rows=JSON.parse(dom.match(/<output>(.*?)<\/output>/)[1]);
 assert.equal(rows.length,4);
 for(const row of rows)assert.deepEqual(row,[true,true,'2026-01-01','Branch main · 42 entries · 32 paid · 10 pending','Branch main · 42 batches · 2 reconciled']);
});
