import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Staff toolbar and newly loaded table actions preserve Save, Submit and Delete',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const watcher=admin.slice(admin.indexOf('function watchWorkspaceActions'),admin.indexOf('if (panelEl && typeof MutationObserver'));
 const toolbar=`<section id="adminPanel"><div class="workflow-intro"><div class="workflow-primary-actions"><button>View staff</button><button>Refresh</button><button data-open-dialog="save">Save</button><button>Submit for approval</button></div></div>
 <table><tbody></tbody></table></section>
 <script>${watcher}
 watchWorkspaceActions(document.querySelector('section'));
 document.querySelector('tbody').innerHTML='<tr><td><button>Open</button><button>Edit</button><button>Delete</button><button>View</button></td></tr>';
 document.querySelector('td button:last-child').textContent='Save changes';
 </script>`;
 const dir=mkdtempSync(join(tmpdir(),'staff-tools-'));
 const html=join(dir,'test.html');
 const cases=[320,390,768,1440].map(w=>{
   const page=`<meta charset="utf-8"><style>${read('css/style.css')}</style><div class="staff-page" style="width:${w-60}px">${toolbar}</div>`;
   return `<iframe width="${w}" height="320" srcdoc="${page.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></iframe>`;
 });
 writeFileSync(html,`${cases.join('')}<output></output><script>
 window.onload=()=>{
 const pass=[...document.querySelectorAll('iframe')].map(frame=>{
   const row=frame.contentDocument.querySelector('#adminPanel');
   const buttons=[...row.querySelectorAll('[data-compact-tool]')];
   return [buttons.length,row.scrollWidth-row.clientWidth,row.offsetHeight,buttons.every(b=>{
     const s=frame.contentWindow.getComputedStyle(b);
     return [...row.querySelectorAll('button:not([data-compact-tool])')].every(x=>/^(Save|Submit|Delete)/.test(x.textContent)&&frame.contentWindow.getComputedStyle(x).textDecorationLine!=='underline')&&b.tabIndex===0&&b.offsetHeight>=32&&s.textDecorationLine==='underline'&&s.backgroundColor==='rgba(0, 0, 0, 0)';
   })];
 });
 document.querySelector('output').textContent=JSON.stringify(pass);
 };
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:24000000,stdio:'pipe'});
 const rows=JSON.parse(dom.match(/<output>(.*?)<\/output>/)[1]);
 assert.equal(rows.length,4);
 rows.forEach(([count,overflow,height,links],i)=>assert.ok(count===4&&overflow===0&&links,JSON.stringify(rows)));
});
