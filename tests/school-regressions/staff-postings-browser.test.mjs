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

test('Faith HQ opens Staff transfers, searches 1,201 branches, reviews and authorises, then reopens Posting history by staff ID',()=>{
  const dir=mkdtempSync(join(tmpdir(),'posting-'));
  try{
    const admin=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
    assert.match(admin,/Staff transfers & posting history/);
    const editor=readFileSync(new URL('../../js/staff-postings.js',import.meta.url),'utf8').replaceAll('export ','');
    const file=join(dir,'index.html'),css=new URL('../../css/style.css',import.meta.url).href;
    writeFileSync(file,`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><body class="staff-page"><output></output><script>
    ${editor}
    (async()=>{
      let postings=[],calls=[],refresh=0;
      const branches=[{id:'main',name:'Main',zone:'Africa/Lagos'},...Array.from({length:1200},(_,i)=>({id:'br-'+i,name:'Office '+i,zone:'Asia/Tokyo'}))];
      const request=async(action,input={})=>{
        calls.push(action);
        if(action==='postinglist')return {staff:[{name:'Test Person',id:'person',branch:'main'}],branches,postings,actor:'hq',canApprove:true};
        if(action==='postingoptions')return {managers:[{name:'Lee',id:'lee'}],substitutes:[],approvers:[{name:'HQ',id:'hq'}]};
        const summary={...input,FromBranch:'Main',ToBranch:'Office 1199',DisplayName:'Test Person',EmployeeId:'007',
          TimeZone:'Asia/Tokyo',HandoverReports:[],HandoverDocuments:[],ApprovedLeave:0,PendingDeductions:0};
        if(action==='postingpreview')return {summary,reviewKey:'reviewed'};
        if(action==='postingrequest' && input.reviewKey==='reviewed' && input.ManagerUsername==='lee' && input.ToBranchId==='br-1199'){
          postings=[{...summary,PostingId:'demo',Status:'Pending',RequestedBy:'hq',CreatedAt:new Date().toISOString()}];return {};
        }
        if(action==='postingapprove' && input.id==='demo'){postings[0].Status='Completed';return {status:'Completed'};}
        throw Error('Unexpected request '+action);
      };
      const open=()=>openStaffPostings(request,new AbortController().signal,()=>refresh++);
      const find=s=>document.querySelector('dialog[open] '+s);
      const wait=()=>new Promise(r=>setTimeout(r,25));
      const enter=(s,value,kind='input')=>{const el=find(s);el.value=value;el.dispatchEvent(new Event(kind,{bubbles:true}));};
      await open();
      enter('[data-staff-search]','person');enter('[name=Username]','person','change');
      enter('[data-branch-search]','br-1199');enter('[name=ToBranchId]','br-1199','change');await wait();
      enter('[name=Position]','Coordinator');enter('[name=ManagerUsername]','lee');enter('[name=Approver]','hq');enter('[name=Reason]','New office');
      find('[type=submit]').click();await wait();
      const preview=find('[data-review]').textContent.includes('Asia/Tokyo') && !postings.length;
      enter('[name=Reason]','Reviewed posting');
      if(!find('[data-review]').hidden)throw Error('Stale preview');
      find('[type=submit]').click();await wait();find('[data-request]').click();await wait();
      find('summary').click();find('[data-do=approve]').click();await wait();
      if(postings[0].Status!=='Pending')throw Error('Approval did not wait for confirmation');
      find('[data-confirm]').click();await wait();
      find('[data-close]').click();await wait();
      await open();find('[data-tab=history]').click();enter('[data-filter]','007');
      return {preview,refresh,approved:calls.filter(c=>c==='postingapprove').length,visible:find('summary').textContent.includes('Completed'),
        fits:find('main').scrollWidth<=find('main').clientWidth+1};
    })().then(r=>document.querySelector('output').textContent=JSON.stringify(r)).catch(e=>document.querySelector('output').textContent=e.message+' '+e.stack);
    </script>`);
    for(const width of [1080,375]){
      const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--window-size='+width+',820',
        '--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=1800','--dump-dom',pathToFileURL(file).href],
        {encoding:'utf8',windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']});
      const answer=html.match(/<output>([^<]*)<\/output>/)?.[1];
      assert.ok(answer?.startsWith('{'),answer||'Posting screen did not render');
      assert.deepEqual(JSON.parse(answer),{preview:true,refresh:1,approved:1,visible:true,fits:true});
    }
  }finally{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
