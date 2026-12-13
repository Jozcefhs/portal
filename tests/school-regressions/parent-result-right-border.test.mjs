import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const read = path => readFileSync(new URL('../..' + path, import.meta.url),'utf8');
const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    .map(dir => join(dir,'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

// A parent opens their child's published Primary result in the Garden branch,
// clicks Download PDF and inspects both outer edges on every page, including verification.
test('parent result PDF keeps its right border across page breaks', async () => {
  const parent = read('/js/parent-dashboard.js');
  const extract = (start,end) => parent.slice(parent.indexOf(start),parent.indexOf(end,parent.indexOf(start)));
  const scripts = ['/js/academic-result-template.js','/js/academic-result-download.js',
    '/vendor/exam-documents/html2canvas.min.js','/vendor/result-download/pdf-lib.min.js'];
  const server = createServer((req,res) => {
    if (scripts.includes(req.url)) return res.writeHead(200,{'Content-Type':'text/javascript'}).end(read(req.url));
    if (req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(`<!doctype html>
      <button id="download">Download PDF</button><output>waiting</output>
      <script src="/js/academic-result-template.js"></script><script src="/js/academic-result-download.js"></script>
      <script>
        ${extract('function academicResultPrintMarkup(', 'async function printAcademicResult(')}
        ${extract('async function downloadAcademicResult(', 'function renderAcademicSchedule(')}
        const child={DisplayName:'Demo Pupil',AccountRef:'TEST/01',ClassName:'Nursery 2 / Blue'};
        const report={ResultId:'demo',ResultReference:'TEST-1',ResultType:'End of Term',SchoolStage:'primary',
          AcademicSession:'2026/2027',Term:'First Term',Status:'Published',Access:{Allowed:true},
          Subjects:Array.from({length:19},(_,i)=>({SubjectName:'Subject '+i,Total:75,Grade:'A',
            WeightedComponents:[{ComponentId:'ca1',Name:'CA1',WeightedMark:75,MaximumMark:100}]}))};
        const parentResultRequest=async()=>({academicResult:report,reportProfile:{SchoolName:'Garden Primary',DocumentStampUrl:''}});
        const academicResultPassportDataUrl=async()=>'',setActionLoading=(button,busy)=>button.disabled=busy;
        const show=text=>document.querySelector('output').textContent=text;
        window.DynamaxDialogs={alert:err=>show(err.message)};
        // Virtual time in headless Chrome can skip offscreen animation frames.
        window.requestAnimationFrame=callback=>setTimeout(callback,16);
        HTMLAnchorElement.prototype.click=async function(){
          try {
            const pdf=await PDFLib.PDFDocument.load(await (await fetch(this.href)).arrayBuffer());
            const name=PDFLib.PDFName.of;
            const edges=pdf.getPages().map(page=>{
              const objects=page.node.Resources().lookup(name('XObject'));
              const image=objects.lookup(objects.keys()[0]);
              const width=image.dict.lookup(name('Width')).asNumber(),height=image.dict.lookup(name('Height')).asNumber();
              const rgb=PDFLib.decodePDFRawStream(image).decode();
              const edge=x=>[0.15,0.5,0.85].every(f=>{
                const offset=(Math.floor(height*f)*width+x)*3;
                return rgb[offset]===66 && rgb[offset+1]===87 && rgb[offset+2]===107;
              });
              return [edge(1),edge(width-2)];
            });
            show(JSON.stringify(edges));
          } catch(e) {show(String(e));}
        };
        const button=document.querySelector('button');
        button.onclick=()=>downloadAcademicResult(child,report,button);
        button.click();
      </script>`);
  });
  const profile=mkdtempSync(join(tmpdir(),'parent-result-border-'));
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const {stdout}=await promisify(execFile)(chrome,['--headless','--disable-gpu','--no-first-run',
      '--disable-background-networking','--user-data-dir='+profile,'--virtual-time-budget=8000','--dump-dom',
      'http://127.0.0.1:'+server.address().port+'/'],{timeout:45000,windowsHide:true});
    const result=stdout.match(/<output>([^<]*)<\/output>/)?.[1];
    assert.equal(result,'[[true,true],[true,true]]','Expected left and right borders on both pages, got '+result);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    rmSync(profile,{recursive:true,force:true,maxRetries:4});
  }
});
