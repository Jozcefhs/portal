import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const read = path => readFileSync(new URL('../../' + path, import.meta.url),'utf8');
const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    .map(dir => join(dir,'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
for (const [kind,page,field,login] of [
  ['staff','admin.html','staffUsername','test.teacher'],
  ['parent','parent-dashboard.html','parentEmail','parent@example.test']
]) {
  test(kind + ' clicks Forgot password on sign-in and resets with the emailed four-digit code', async () => {
    const requests = [];
    const scope = 'a'.repeat(64), resetPage = kind + '-password-recovery.html';
    const server = createServer(async (req,res) => {
      const path = new URL(req.url,'http://localhost').pathname.slice(1);
      if (path === 'api/' + kind + '-password-recovery') {
        let body = '';
        for await (const chunk of req) body += chunk;
        requests.push(JSON.parse(body));
        res.setHeader('Content-Type','application/json');
        return res.end(JSON.stringify({ok:true,scope,message:'Completed'}));
      }
      if (path === page || path === resetPage) {
        // Exercise the shipped controls and recovery scripts with a synthetic inbox.
        const html = read(path).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,
          script => script.includes('js/sign-in-recovery.js') || script.includes('js/' + kind + '-password-recovery.js') ? script : '')
          .replace(/<link\b[^>]*>/gi,'');
        res.setHeader('Content-Type','text/html; charset=utf-8');
        return res.end(html);
      }
      if (['js/sign-in-recovery.js','js/' + kind + '-password-recovery.js'].includes(path)) {
        res.setHeader('Content-Type','application/javascript'); return res.end(read(path));
      }
      if (path !== 'test') {res.writeHead(404);return res.end();}
      res.setHeader('Content-Type','text/html');
      res.end(`<output id="result"></output><iframe src="/${page}"></iframe><script>
        const frame=document.querySelector('iframe');
        let started=false;
        frame.onload=()=>{
          const doc=frame.contentDocument;
          if (doc.getElementById('${field}') && !started) {
            started=true;
            const link=[...doc.links].find(a=>a.textContent==='Forgot password?');
            link.click();
            if(doc.activeElement.id!=='${field}') return;
            doc.getElementById('${field}').value='${login}';
            link.click();link.click();
          } else if(doc.getElementById('resetPasswordForm')){
            const code=doc.getElementById('recoveryCode');
            if(!doc.getElementById('requestRecoveryForm').closest('section').hidden ||
              code.inputMode!=='numeric' || code.maxLength!==4) return;
            code.value='0007';
            doc.getElementById('newPassword').value=doc.getElementById('confirmPassword').value='FixturePass123';
            doc.getElementById('resetPasswordForm').requestSubmit();
            document.querySelector('output').textContent='reset entered';
          }
        };
      </script>`);
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    const profile=mkdtempSync(join(tmpdir(),'school-recovery-'));
    try {
      const {stdout} = await promisify(execFile)(chrome,['--headless','--disable-gpu','--no-first-run',
        '--disable-background-networking','--user-data-dir='+profile,'--virtual-time-budget=5000','--dump-dom',
        'http://127.0.0.1:'+server.address().port+'/test'],{timeout:45000,windowsHide:true});
      assert.deepEqual(requests,[{action:'request',[kind==='parent'?'email':'username']:login},
        {code:'0007',password:'FixturePass123',action:'reset',scope}]);
      assert.match(stdout,/<output id="result">reset entered<\/output>/);
    } finally {
      server.closeAllConnections();
      await new Promise(resolve=>server.close(resolve));
      rmSync(profile,{recursive:true,force:true,maxRetries:3});
    }
  });
}

