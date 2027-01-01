import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Income Analytics shows five keyboard-accessible text actions on narrow phones',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const toolbar=admin.match(/<div class="income-report-actions">.*?<\/div>/)[0].replace(/\$\{.*?\? '(.*?)' : ''\}/g,'$1');
 const dir=mkdtempSync(join(tmpdir(),'income-actions-'));
 const html=join(dir,'test.html');
 const cases=[320,390,768,1440].map(w=>{
   const page=`<meta charset="utf-8"><style>${read('css/style.css')}</style><div class="workflow-intro income-report-heading" style="width:${w-60}px"><div>Income Analytics</div>${toolbar}</div>`;
   return `<iframe width="${w}" height="320" srcdoc="${page.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></iframe>`;
 });
 writeFileSync(html,`${cases.join('')}<output></output><script>
 window.onload=()=>{
 const pass=[...document.querySelectorAll('iframe')].map(frame=>{
   const row=frame.contentDocument.querySelector('.income-report-actions');
   const buttons=[...row.querySelectorAll('button')];
   return [buttons.length,row.scrollWidth-row.clientWidth,row.offsetHeight,buttons.every(b=>{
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
 rows.forEach(([count,overflow,height,links],i)=>assert.ok(count===5&&overflow===0&&height<=(i===0?108:72)&&links,JSON.stringify(rows)));
});
