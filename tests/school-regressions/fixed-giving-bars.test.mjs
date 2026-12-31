import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Offering Batches overview keeps a single bar centred and the same width as multiple bars',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const render=admin.match(/function verticalBars\([\s\S]*?\n}/)[0];
 const chart=Function('escapeHtml',render+';return verticalBars')(String);
 const dir=mkdtempSync(join(tmpdir(),'giving-bars-'));
 const html=join(dir,'test.html');
 const cases=[320,768,1550].flatMap(width=>[1,5,16].map(count=>
  `<div class="church-dashboard-grid giving-source-chart" style="width:${width}px">${chart('Offering batches by giving type',Array.from({length:count},(_,i)=>({Name:'Offering '+i,Amount:12068700/(i+1)})),'Name','Amount','gold')}</div>`));
 writeFileSync(html,`<style>${read('css/style.css')}</style>${cases.join('')}<output></output><script>
 const charts=[...document.querySelectorAll('.vertical-bar-chart')];
 const pass=charts.length===9&&charts.every(chart=>{
   const bars=[...chart.querySelectorAll('i')];
   const box=chart.getBoundingClientRect(),first=bars[0].getBoundingClientRect();
   return bars.every(b=>b.offsetWidth===32&&b.offsetHeight>0)&&
    (bars.length===1?Math.abs(first.x+16-box.x-box.width/2)<1:first.height>bars[1].offsetHeight)
    &&(bars.length!==16||chart.scrollWidth>chart.clientWidth);
 });
 document.querySelector('output').textContent=pass?'PASS':'FAIL';
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:8000000,stdio:'pipe'});
 assert.equal(dom.match(/<output>(.*?)<\/output>/)?.[1],'PASS');
});
