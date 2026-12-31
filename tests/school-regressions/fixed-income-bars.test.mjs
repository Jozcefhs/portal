import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';

test('Income Analytics keeps a single bar centred and the same width as multiple bars',()=>{
 const read=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const admin=read('js/admin.js');
 const formatter=admin.match(/function chartMoney\([\s\S]*?\n}/)[0];
 const render=admin.match(/function renderIncomeBars\([\s\S]*?\n}/)[0];
 const chart=Function('escapeHtml','money',formatter+'\n'+render+';return renderIncomeBars')(String,String);
 const dir=mkdtempSync(join(tmpdir(),'income-bars-'));
 const html=join(dir,'test.html');
 const cases=[320,768,1550].flatMap(width=>[1,5,31].map(count=>
  `<div class="income-chart-card" style="width:${width}px">${chart(Array.from({length:count},(_,i)=>({label:'Sep '+(i+1),value:12068700/(i+1)})))}</div>`));
 writeFileSync(html,`<style>${read('css/style.css')}</style>${cases.join('')}<output></output><script>
 const charts=[...document.querySelectorAll('.income-bar-chart')];
 const pass=charts.length===9&&charts.every(chart=>{
   const bars=[...chart.querySelectorAll('i')];
   const labels=bars.map(b=>b.querySelector('strong'));
   if(labels[0].textContent!=='₦12,068,700.00'||labels.some((l,i)=>{
     const rect=l.getBoundingClientRect();
     return rect.top<chart.getBoundingClientRect().top-1||rect.bottom>bars[i].getBoundingClientRect().top||
       getComputedStyle(l).transform==='none'||(i&&rect.left<labels[i-1].getBoundingClientRect().right);
   }))return false;
   const box=chart.getBoundingClientRect(),first=bars[0].getBoundingClientRect();
   return [...chart.querySelectorAll('small,strong')].every(label=>label.scrollWidth<=label.clientWidth)&&bars.every(b=>b.offsetWidth===32&&b.offsetHeight>0)&&
    (bars.length===1?Math.abs(first.x+16-box.x-box.width/2)<1:first.height>bars[1].offsetHeight)
    &&(bars.length!==31||chart.scrollWidth>chart.clientWidth);
 });
 document.querySelector('output').textContent=pass?'PASS':'FAIL';
 </script>`);
 const chrome=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome');
 const dom=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',windowsHide:true,timeout:40000,maxBuffer:8000000,stdio:'pipe'});
 assert.equal(dom.match(/<output>(.*?)<\/output>/)?.[1],'PASS');
});
