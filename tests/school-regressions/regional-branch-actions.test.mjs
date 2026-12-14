import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = process.env.CHROME_BIN || (process.platform === 'win32'
  ? [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    .map(base => join(base,'Google/Chrome/Application/chrome.exe')).find(existsSync)
  : process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');

test('Faith Super Admin searches the regional list, edits the matching location and opens its branch using separate underlined actions', () => {
  const dir = mkdtempSync(join(tmpdir(),'regional-actions-'));
  try {
    const module = readFileSync(new URL('../../js/regional-management.js',import.meta.url),'utf8').replaceAll('export ','');
    const css = new URL('../../css/style.css',import.meta.url).href;
    const page = join(dir,'actions.html');
    writeFileSync(page,`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}">
      <body class="staff-page"><output></output><script>
      ${module}
      (async () => {
        let switched = '', owner = true;
        const branches = [{id:'nz-01',name:'Harbour',timeZone:'Pacific/Auckland',currency:'NZD'},
          {id:'jp-01',name:'Garden Centre',timeZone:'Asia/Tokyo',currency:'JPY'}];
        const fetcher = async (_,init) => {
          const {query,action} = JSON.parse(init.body);
          if (action !== 'get') throw Error('Unexpected write');
          const found = query ? branches.filter(b => b.name.includes(query)) : branches;
          return {ok:true,json:async()=>({ok:true,version:'1',owner,levels:['Region'],units:[],
            managed:[],staff:[],notices:[],branches:found,total:found.length})};
        };
        const open = () => openRegionalManagement(fetcher,new AbortController().signal,{edition:'faith'},id=>switched=id);
        const find = selector => document.querySelector('dialog[open] '+selector);
        await open();
        find('[type=search]').value='Garden';
        find('[data-find]').click();
        await new Promise(resolve=>setTimeout(resolve,20));
        const launch=find('[data-switch]'), edit=find('[data-location]');
        launch.scrollIntoView({block:'center'});
        const a=launch.getBoundingClientRect(), b=edit.getBoundingClientRect();
        const styles=[launch,edit].map(el=>{
          const style=getComputedStyle(el);
          return [el.textContent,style.textDecorationLine,style.backgroundColor,style.borderWidth];
        });
        const separate = b.left >= a.right + 8 && Math.abs(a.top - b.top)<1;
        const visible = [a,b].every(r=>r.width>0 && r.height>=28 && r.left>=0 && r.right<=innerWidth);
        edit.click();
        const locationState = [find('[data-locale]').hidden,find('[data-location-name]').textContent,find('[data-zone]').value,switched];
        launch.click();
        const closed = !find('[data-list]');
        owner=false;
        await open();
        const readOnly = !!find('[data-switch]') && !find('[data-location]');
        return {styles,separate,visible,locationState,switched,closed,readOnly};
      })().then(r=>document.querySelector('output').textContent=JSON.stringify(r))
        .catch(e=>document.querySelector('output').textContent=e.message);
      </script>`);
    for (const width of [1140,375]) {
      const html = execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
        '--user-data-dir='+join(dir,'profile'),'--window-size='+width+',850','--virtual-time-budget=1500','--dump-dom',pathToFileURL(page).href],
        {encoding:'utf8',windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']});
      const output = html.match(/<output>([^<]*)<\/output>/)?.[1];
      assert.ok(output?.startsWith('{'),output || 'Regional list did not render');
      const result=JSON.parse(output);
      assert.deepEqual(result.styles,['Open','Edit location'].map(label=>[label,'underline','rgba(0, 0, 0, 0)','0px']));
      assert.ok(result.separate && result.visible,'Branch actions must be side by side and visible at '+width+'px');
      assert.deepEqual(result.locationState,[false,'Garden Centre [jp-01]','Asia/Tokyo','']);
      assert.equal(result.switched,'jp-01');
      assert.ok(result.closed && result.readOnly);
    }
  } finally { rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150}); }
});
