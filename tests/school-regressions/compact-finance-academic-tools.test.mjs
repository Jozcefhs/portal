import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Finance and academic shortcuts wrap as text without changing submission controls',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const giving=admin.match(/<span class="compact-row-actions">.*?syncChurchDonationAccounting.*?<\/span>/)[0].replace(/\$\{.*?\? '(.*?)' : ''\}/g,'$1');
 const offering=admin.match(/<button [^>]*id="refreshChurchOfferings".*?<\/button>/)[0];
 const classroom=admin.match(/<button [^>]*data-academic-open-classroom=.*?<\/button>/)[0];
 const toolbar=`<section id="adminPanel" class="staff-panel">
 <div class="workflow-intro"><div>Church Donations</div>${giving}</div>
 <div class="workflow-intro"><div>Offering Batches</div>${offering}</div>
 <div class="academic-homework-actions academic-toolbar-actions"><button data-academic-open-score-register>Classroom score register</button><button>Allocate pupils</button><a class="btn secondary" href="#">Entrance / remote exams</a><button>Teaching diaries</button><button>Homework / parent message</button><button>Staff meetings</button><button>Submission deadlines &amp; surcharges</button></div>
 <table><tr><td>${classroom}</td></tr></table>
 <div class="staff-ledger"><div class="ledger-bar"><button data-export>Export CSV</button><button data-print>Print preview</button></div></div>
 <div class="workflow-intro"><div class="workflow-primary-actions"><button data-open-dialog="requisitionDialog">+ Request</button></div></div>
 <form><button type="submit">Approve</button></form></section>`;
 const dir=mkdtempSync(join(tmpdir(),'finance-tools-'));
 const html=join(dir,'test.html');
 const cases=[320,390,768,1440].map(w=>{
   const page=`<meta charset="utf-8"><style>${read('css/style.css')}${read('css/teacher-homework.css')}${read('css/staff-ledger.css')}</style><div class="staff-page" style="width:${w-60}px"><div>Income Analytics</div>${toolbar}</div>`;
   return `<iframe width="${w}" height="320" srcdoc="${page.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></iframe>`;
 });
 writeFileSync(html,`${cases.join('')}<output></output><script>
 window.onload=()=>{
 const pass=[...document.querySelectorAll('iframe')].map(frame=>{
   const row=frame.contentDocument.querySelector('#adminPanel');
   const style=e=>frame.contentWindow.getComputedStyle(e);
   const safe=style(row.querySelector('[type=submit]')).textDecorationLine!=='underline';
   const buttons=[...row.querySelectorAll('button:not([type=submit]),a')];
   return [buttons.length,row.scrollWidth-row.clientWidth,row.querySelector(".academic-toolbar-actions").offsetHeight,safe&&buttons.every(b=>{
     const s=frame.contentWindow.getComputedStyle(b);
     return b.tabIndex===0&&b.offsetHeight>=32&&s.textDecorationLine==='underline'&&s.backgroundColor==='rgba(0, 0, 0, 0)';
   })];
 });
 document.querySelector('output').textContent=JSON.stringify(pass);
 };
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:24000000,stdio:'pipe'});
 const rows=JSON.parse(dom.match(/<output>(.*?)<\/output>/)[1]);
 assert.equal(rows.length,4);
 rows.forEach(([count,overflow,height,links],i)=>assert.ok(count===14&&overflow<=0&&height<=(i===3?72:300)&&links,JSON.stringify(rows)));
});
