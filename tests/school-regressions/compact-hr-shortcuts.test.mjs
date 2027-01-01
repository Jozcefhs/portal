import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('HR shortcuts wrap without overlap and keep the pay grade dialog controls separate',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const launcher=read('js/hr-pay-grades.js').match(/<button [^>]*class="hr-pay-grade-launcher".*?<\/button>/)[0];
 const build=admin.slice(admin.indexOf('const hrShortcuts ='),admin.indexOf('if (hasEmploymentTools) window.DynamaxHrEmployment?.mount'));
 assert.match(build,/hrShortcuts.append\(payGradeToolsPanel\)/);
 const toolbar=`<section id="adminPanel"><div class="workflow-intro"><div><h2>Human Resources</h2></div></div></section>
 <script>
 const panelEl=document.querySelector('#adminPanel'),capabilities={canViewDepartures:true,canManagePostings:true,canManageSalaryStructure:true};
 const openOfficeDepartures=()=>{},bindHrWorkspaceSearch=()=>{},directory=[],payGradeToolsPanel=document.createElement('div');
 payGradeToolsPanel.innerHTML='${launcher}<dialog><button>Save</button></dialog>';
 ${build}
 <\/script>`;
 const dir=mkdtempSync(join(tmpdir(),'hr-actions-'));
 const html=join(dir,'test.html');
 const cases=[320,390,768,1440].map(w=>{
   const page=`<meta charset="utf-8"><style>${read('css/style.css')}</style><div class="staff-page" style="width:${w-60}px">${toolbar}</div>`;
   return `<iframe width="${w}" height="320" srcdoc="${page.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></iframe>`;
 });
 writeFileSync(html,`${cases.join('')}<output></output><script>
 window.onload=()=>{
 const pass=[...document.querySelectorAll('iframe')].map(frame=>{
   const row=frame.contentDocument.querySelector('.hr-shortcuts');
   const buttons=[...row.querySelectorAll(':scope > button, .hr-pay-grade-launcher')];
   return [buttons.length,row.scrollWidth-row.clientWidth,row.offsetHeight,buttons.every(b=>{
     const s=frame.contentWindow.getComputedStyle(b);
     const rect=b.getBoundingClientRect();
     return buttons.every(other=>other===b||other.getBoundingClientRect().bottom<=rect.top||other.getBoundingClientRect().top>=rect.bottom||other.getBoundingClientRect().right<=rect.left||other.getBoundingClientRect().left>=rect.right)&&frame.contentWindow.getComputedStyle(row.querySelector('dialog button')).textDecorationLine!=='underline'&&b.tabIndex===0&&b.offsetHeight>=32&&s.textDecorationLine==='underline'&&s.backgroundColor==='rgba(0, 0, 0, 0)';
   })];
 });
 document.querySelector('output').textContent=JSON.stringify(pass);
 };
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:24000000,stdio:'pipe'});
 const rows=JSON.parse(dom.match(/<output>(.*?)<\/output>/)[1]);
 assert.equal(rows.length,4);
 rows.forEach(([count,overflow,height,links],i)=>assert.ok(count===3&&overflow===0&&height<=(i<2?108:36)&&links,JSON.stringify(rows)));
});
