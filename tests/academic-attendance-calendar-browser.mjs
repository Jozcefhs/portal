import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const file = path => readFile(new URL('../'+path, import.meta.url), 'utf8');
const admin = await file('js/admin.js');
const binding = admin.slice(admin.indexOf("  const daysButton = attendanceForm?.querySelector('[data-academic-attendance-days]')"),
  admin.indexOf("  attendanceForm?.querySelector('[data-academic-attendance-classroom]')"));
assert.ok(binding.includes('openAttendanceDays'));
const module = await file('js/academic-attendance-days.js');
const css = await file('css/academic-class-score-register.css') + await file('css/academic-test-review.css');
const browser = await chromium.launch({headless:true, ...(process.env.BROWSER_CHANNEL ? {channel:process.env.BROWSER_CHANNEL} : {})});
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport:{width,height:770} });
    const fixture = `<style>${css}</style><form data-academic-attendance-register>
      <input name="SchoolSection" value="primary"><input name="SessionId" value="session">
      <input name="TermId" value="term"><input name="AttendanceDate" type="date" value="2026-12-04">
      <select name="ClassroomId"><option value="arm">Nursery 2 / Merit</option></select>
      <button type="button" data-academic-attendance-days>Attendance days</button></form>
      <p id="academicManagementStatus"></p><script type="module" src="/fixture.js"></script>`;
    const script = `const attendanceForm=document.querySelector('form'),panelEl=document.body,selectedBranchId='main';
      const academicAttendanceDraft={classId:'class',armId:'arm'},academicManagementData={studentAttendance:[]};
      const academicCurrentRows=()=>academicManagementData,academicAttendanceLocalDraftKey=(_,date)=>date;
      const setStatus=(el,msg)=>{el.textContent=msg};
      localStorage.setItem('2026-12-03','draft');
      window.reads=[]; window.submits=0;attendanceForm.onsubmit=e=>{window.submits++;e.preventDefault()};
      let failed=false;
      async function academicManagementRequest(action,payload,{signal}) {
        if(action!=='getClassAttendanceDays'||payload.ArmId!=='arm'||payload.ClassId!=='class')throw Error('Incorrect scope');
        window.reads.push(payload.AttendanceDate || 'list');
        if(!failed){ failed=true; throw Error('Could not reach school server');}
        if(payload.AttendanceDate)return {records:[{AttendanceDate:payload.AttendanceDate,StudentRef:'P1',Status:'Absent'}]};
        return {termStart:'2026-11-30',termEnd:'2027-01-08',asOf:'2026-12-04',upcoming:['2027-01-07'],pupilCount:2,calendarConfigured:true,days:[{date:'2026-12-04',marked:0},{date:'2026-12-03',marked:1},{date:'2026-12-02',marked:2}]};
      }
      attendanceForm.elements.AttendanceDate.onchange=()=>{window.day=attendanceForm.elements.AttendanceDate.value;window.saved=academicManagementData.studentAttendance};
      ${binding}`;
    await page.route('http://attendance.test/**', route => {
      const path=new URL(route.request().url()).pathname;
      return route.fulfill({body:path==='/'?fixture:path==='/fixture.js'?script:module, contentType:path==='/'?'text/html':'text/javascript'});
    });
    await page.goto('http://attendance.test/');
    await page.getByRole('button',{name:'Attendance days'}).click();
    await page.getByRole('button',{name:'Retry'}).click();
    await page.getByRole('button',{name:'Needs marking (2)'}).waitFor();
    assert.ok((await page.locator('dialog li').allTextContents()).some(t=>t.includes('1 of 2 marked online · Draft on this device')));
    await page.getByRole('button',{name:'Synced online (1)'}).click();
    assert.equal(await page.locator('dialog li').count(),1);
    await page.getByRole('button',{name:/View register for Wed/}).waitFor();
    const size=await page.locator('dialog').boundingBox();
    assert.ok(size.width<=width);
    const calendar=page.getByRole('complementary',{name:'Term attendance calendar'});
    assert.equal(await calendar.locator('[data-kind=synced]').first().textContent(),'2');
    assert.equal(await calendar.locator('button[data-kind=partial]').count(),1);
    assert.equal(await calendar.locator('button[data-kind=needed]').count(),1);
    await calendar.getByRole('button',{name:'Next month'}).click();
    await calendar.getByText('January 2027').waitFor();
    assert.equal(await calendar.locator('.attendance-month-grid [data-kind=upcoming]').textContent(),'7');
    assert.equal(await calendar.getByRole('button',{name:'Next month'}).isDisabled(),true);
    await calendar.getByRole('button',{name:'Previous month'}).click();
    await page.getByRole('button',{name:'Needs marking (2)'}).click();
    await calendar.locator('button[data-kind=partial]').click();
    await page.waitForFunction(()=>window.day==='2026-12-03'&&!document.querySelector('dialog[open]'));
    assert.deepEqual(await page.evaluate(()=>[window.saved[0].Status,window.submits,...window.reads]),['Absent',0,'list','list','2026-12-03']);
    await page.getByRole('button',{name:'Attendance days'}).click();
    await page.getByRole('button',{name:/Mark day for Fri/}).click();
    await page.waitForFunction(()=>window.day==='2026-12-04');
    await page.getByRole('button',{name:'Attendance days'}).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>window.submits),0);
    await page.route('http://attendance.test/side', route => route.fulfill({contentType:'text/html',
      body:fixture.replace('<form','<section data-academic-task-workspace="presence"><aside class="academic-task-menu"></aside><form').replace('</form>','</form></section>')}));
    await page.goto('http://attendance.test/side');
    await page.evaluate(()=>window.showAcademicManagementTask=(view,key)=>{window.selectedTask=[view,key];});
    const rail = page.locator('.academic-task-menu details');
    if(width<701) await rail.locator('summary').click();
    await rail.getByRole('status').getByText('Could not reach school server').waitFor();
    await rail.locator('summary').click(); await rail.locator('summary').click();
    await rail.locator('button[data-kind="partial"]').click();
    await page.waitForFunction(()=>window.day==='2026-12-03');
    assert.deepEqual(await page.evaluate(()=>[window.selectedTask,window.submits,...window.reads]),[['presence','mark'],0,'list','list','2026-12-03']);
    await page.route('http://attendance.test/closure',route=>route.fulfill({body:'<main></main>',contentType:'text/html'}));
    await page.goto('http://attendance.test/closure');
    await page.evaluate(async()=>{
      const {openAttendanceDays}=await import('/module.js');
      let cutoff='';
      openAttendanceDays({
        classroom:'Grade 1 / A',rooms:[{id:'a',name:'Grade 1 / A',selected:true}],isCurrent:()=>true,hasDraft:()=>false,
        load:async()=>({termStart:'2026-12-01',termEnd:'2026-12-11',asOf:'2026-12-09',cutoff,calendarConfigured:true,
          pupilCount:1,days:[{date:'2026-12-04',marked:1}],upcoming:[],registerClosed:cutoff?['2026-12-07']:[],canManageClosure:true}),
        closureRequest:async(save,payload)=>{
          if(save){
            if(payload.PreviewToken!=='reviewed'||!payload.Reason)throw Error('Invalid confirmation');
            window.successfulRegisterActions=(window.successfulRegisterActions||0)+1;
            return {closure:payload.Operation==='close'?payload.LastDay:''};
          }
          return {changed:true,token:'reviewed',summary:[{classroom:'Grade 1 / A',lastDay:payload.LastDay,missing:['2026-12-01'],
            comparisons:[{student:'Pilot pupil',reference:'P1',status:'Published',before:75,after:100,attended:4,expected:4}]}]};
        },saved:lastDay=>{cutoff=lastDay;}
      });
    });
    for(const op of ['close','reopen']) {
      await page.getByText('Close or reopen attendance register',{exact:true}).click();
      await page.getByLabel('Action',{exact:true}).selectOption(op);
      if(op==='close')await page.getByLabel('Last attendance day (inclusive)').fill('2026-12-04');
      await page.getByRole('button',{name:'Preview attendance changes'}).click();
      await page.getByRole('cell',{name:'100%',exact:true}).waitFor();
      await page.getByRole('cell',{name:'75%',exact:true}).waitFor();
      await page.getByText('Needs marking: 2026-12-01').waitFor();
      await page.getByLabel('Reason',{exact:true}).fill('Term exams complete');
      await page.getByRole('button',{name:op==='close'?'Confirm register closure':'Confirm reopening'}).click();
      if(op==='close') await page.locator('.attendance-month-grid [data-kind=register-closed]').waitFor();
    }
    assert.equal(await page.evaluate(()=>window.successfulRegisterActions),2);
    await page.close();
    console.log('Passed attendance dialog and sidebar calendar, selecting a day, online retry and draft preservation at width',width);
  }
} finally { await browser.close(); }


