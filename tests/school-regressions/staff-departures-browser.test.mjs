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


test('HR assigns an HOD, staff step out and return, then HOD reviews departures and separate missed checks on mobile and desktop',()=>{
  const dir=mkdtempSync(join(tmpdir(),'departures-'));
  try {
    const admin=readFileSync(new URL('../../js/admin.js',import.meta.url),'utf8');
    assert.match(admin,/DynamaxDepartures\.open/);
    const assets=new URL('../../',import.meta.url);
    const file=join(dir,'index.html');
    writeFileSync(file,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <link rel="stylesheet" href="${assets}css/style.css"><link rel="stylesheet" href="${assets}css/staff-departures.css">
      <body class="staff-page"><output></output><div id="clock"></div><script src="${assets}js/staff-departures.js"></script><script>
      (async()=>{
        const ui=window.DynamaxDepartures, q=s=>(document.querySelector('dialog[open]')||document).querySelector(s);
        const signal=new AbortController().signal, calls=[], daily={FirstClockIn:'2026-12-15T08:00:00Z'};
        const record={name:'Example Staff',username:'staff',department:'Music',date:'2026-12-15',zone:'UTC',closing:'17:00'};
        let admin=true,assigned=false,proofs=0,reloads=0;
        const request=async(action,body={})=>{
          calls.push(action);
          if(action==='listdepartures') return {scope:admin?'Branch':'My departments',branch:'main',from:body.FromDate||'2026-12-14',to:'2026-12-15',zone:'UTC',
            departments:['Music'],canAssign:admin,assignments:assigned?[{Username:'head',Department:'Music'}]:[],revision:'r1',
            officers:[{username:'head',name:'Example Head'}],
            departures:[{...record,kind:'early',at:'2026-12-15T16:45:00Z',minutes:15}],
            missed:[{...record,name:'Another Staff',count:2,status:'Missed'}]};
          if(action==='saveattendancehod') assigned=body.Username==='head'&&body.Department==='Music'&&body.Revision==='r1';
          if(action==='stepout'&&body.Reason==='Break'&&body.AttendanceProof==='proof') daily.OfficeOutings=[{LeftAt:'2026-12-15T10:00:00Z'}];
          if(action==='returnoffice') daily.OfficeOutings[0].ReturnedAt='2026-12-15T10:15:00Z';
          return {ok:true,message:'Saved'};
        };
        const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
        const click=async s=>{q(s).click();await tick()};
        ui.open({request,signal}); await tick();
        await click('[data-view="assign"]');
        q('[name="Department"]').value='Music';
        q('[name="Department"]').dispatchEvent(new Event('change'));
        q('[name="Username"]').value='head';
        q('[name="Username"]').dispatchEvent(new Event('change'));
        await click('[data-save-head]');
        if(q('[data-confirm-head]')) await click('[data-confirm-head]');
        await click('[data-close-departures]');
        const root=q('#clock');
        function render(){
          root.innerHTML=ui.controls(daily);
          ui.bind(root,{request,signal,policy:{},site:()=>'office',verify:async(p,id,direction)=>{
            if(direction==='CHECK'&&id==='office')proofs++;
            return {attendanceProof:'proof',location:{}};
          },reload:()=>{reloads++;render()}});
        }
        render();
        q('[data-outing-reason]').value='Break';
        await click('[data-outing]');
        await click('[data-outing]');
        admin=false;
        ui.open({request,signal}); await tick();
        const dialog=document.querySelector('dialog[open]');
        const scoped=!q('[data-view="assign"]')&&dialog.innerText.includes('Example Staff')&&!dialog.innerText.includes('Another Staff');
        const fits=dialog.scrollWidth<=dialog.clientWidth+1&&dialog.getBoundingClientRect().right<=innerWidth;
        await click('[data-view="missed"]');
        await click('[data-refresh-departures]');
        const separate=dialog.innerText.includes('Another Staff')&&!dialog.innerText.includes('Example Staff')&&calls.filter(x=>x==='listdepartures').length>=4;
        await click('[data-close-departures]');
        ui.open({request,signal,initialView:'missed',shiftDate:'2026-12-15'}); await tick();
        const notice=q('[name="FromDate"]').value==='2026-12-15'&&q('[data-view="missed"]').getAttribute('aria-pressed')==='true';
        return {assigned,proofs,reloads,scoped,fits,returned:!!daily.OfficeOutings[0].ReturnedAt,separate,notice};
      })().then(r=>document.querySelector('output').textContent=JSON.stringify(r)).catch(e=>document.querySelector('output').textContent=e.stack);
      </script>`);
    for(const width of [375,1080]){
      const html=execFileSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--window-size='+width+',820',
        '--user-data-dir='+join(dir,'profile'),'--virtual-time-budget=1800','--dump-dom',pathToFileURL(file).href],
        {encoding:'utf8',windowsHide:true,timeout:45000,stdio:['ignore','pipe','pipe']});
      const answer=html.match(/<output>([^<]*)<\/output>/)?.[1];
      assert.ok(answer?.startsWith('{'),answer||'Departures screen did not render');
      assert.deepEqual(JSON.parse(answer),{assigned:true,proofs:2,reloads:2,scoped:true,fits:true,returned:true,separate:true,notice:true});
    }
  }finally{rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});}
});
