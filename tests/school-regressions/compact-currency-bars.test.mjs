import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Giving by source groups nine bars closely without cutting off labels',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const formatter=admin.match(/function chartMoney\([\s\S]*?\n}/)[0];
 const render=admin.match(/function verticalBars\([\s\S]*?\n}/)[0];
 const chart=Function('escapeHtml',formatter+'\n'+render+';return verticalBars')(String);
 const dir=mkdtempSync(join(tmpdir(),'giving-bars-'));
 const html=join(dir,'test.html');

 const data=['Prophetess Offering','Thanksgiving','Tithe','Donation','Seed','Building Fund','Prophet Offering','Offering','Other Giving']
   .map((Name,i)=>({Name,Amount:[10530000,5367800,4900000,3435050,3120000,1652000,671360,109000,100000][i]}));
 const cases=[320,768,1550].map(width=>
   `<div class="church-dashboard-grid giving-source-chart" style="width:${width}px">${chart('Giving by source',data,'Name','Amount','teal')}</div>`);
 writeFileSync(html,`<style>${read('css/style.css')}</style>${cases.join('')}<output></output><script>
 const charts=[...document.querySelectorAll('.vertical-bar-chart')];

 const pass=charts.length===3&&charts.every((chart,index)=>{
   const bars=[...chart.querySelectorAll('i')].map(b=>b.getBoundingClientRect());
   const box=chart.getBoundingClientRect();
   const amounts=[...chart.querySelectorAll('strong')].map(l=>l.getBoundingClientRect());
   return bars.length===9&&amounts.length===9&&bars.every((b,i)=>!i||(
     b.left-bars[i-1].right<=52&&b.left>bars[i-1].right&&amounts[i].left>=amounts[i-1].right))&&
     [...chart.querySelectorAll('small')].every(l=>l.scrollWidth<=l.clientWidth&&l.scrollHeight<=l.clientHeight)&&
     (index===2?Math.abs(bars[0].left+bars[8].right-box.left-box.right)<2:
       bars[0].left>=box.left&&amounts[8].right-box.left<=chart.scrollWidth);
 });
 document.querySelector('output').textContent=pass?'PASS':'FAIL';
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:8000000,stdio:'pipe'});
 assert.equal(dom.match(/<output>(.*?)<\/output>/)?.[1],'PASS');
});
