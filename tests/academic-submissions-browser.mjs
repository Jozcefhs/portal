// Isolated browser QA: every request is intercepted; no real checkout or school data.
// Run: SUBMISSION_PLAYWRIGHT_MODULE=<playwright/index.mjs> node tests/academic-submissions-browser.mjs
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { chromium } = await import(pathToFileURL(process.env.SUBMISSION_PLAYWRIGHT_MODULE).href);
const source = await fs.readFile('js/academic-submissions.js', 'utf8');
const harness = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:15px Arial}label{display:flex;flex-direction:column}input,select{width:100%;padding:8px;box-sizing:border-box}button{padding:10px;margin:0}th,td{text-align:left;padding:8px}</style></head><body>
<button id="settings">Open settings</button><button id="payment">Open payment</button><script type="module">
import {openSubmissionSettings,openSurchargeCheckout} from '/module.js';
let saved={Enabled:false,Rules:[],RevisionToken:''}; window.calls=[]; window.complete=false;
const scope={BranchId:'main',SchoolSection:'secondary',SessionId:'s',TermId:'t'};
const submission={...scope,Reference:'ACS-'+ 'a'.repeat(64),Actor:'sample.teacher',Description:'Weekly subject work',RecordType:'diary-entry',AmountKobo:350000,Deadline:'2026-10-01T08:00:00Z',Status:'Awaiting payment'};
async function request(action,input){window.calls.push({action,input});
 if(action==='getAcademicSubmissionSettings')return {ok:true,settings:saved,canManage:true,classes:[{ClassId:'g7',Name:'Grade 7'}],subjects:[{SubjectId:'math',Name:'Mathematics'}],recordTypes:{cbt:'CBT test upload','diary-entry':'Weekly subject work'}};
 if(action==='saveAcademicSubmissionSettings'){saved={...input,RevisionToken:'saved'};window.saved=saved;return {ok:true,settings:saved};}
 if(action==='listAcademicSubmissions')return {ok:true,submissions:[]};
 if(action==='getAcademicScorePardonChoices')return {ok:true,choices:[{Teacher:'sample.teacher',SheetId:'sheet1',Label:'Grade 5 / Distinction / Agriculture Science',AmountKobo:350000}]};
 if(action==='grantAcademicScorePardon')return {ok:true,message:'Pardon saved.'};
 if(action==='deductAcademicSubmission')return {ok:true,submission:{...submission,Status:'Submitted',Message:'Salary deduction pending.'}};
 if(action==='payAcademicSubmission')return {ok:true,submission,checkoutUrl:'https://checkout.paystack.com/test'};
 if(action==='verifyAcademicSubmission')return {ok:true,submission:{...submission,Status:'Submitted',Message:'Verified and submitted.'}};
 throw new Error(action);
}
document.querySelector('#settings').onclick=()=>openSubmissionSettings({request,context:scope});
document.querySelector('#payment').onclick=()=>openSurchargeCheckout({request,submission}).then(()=>window.complete=true).catch(error=>window.failure=error.message);
</script></body></html>`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  // Keep the teacher's sheet open in a separate staff session while the reviewer acts.
  const reviewer = await browser.newContext(), teacher = await browser.newContext();
  let rules = [{RuleId:'rule-1', RecordType: 'scorebook', Enabled: true, Deadline: '2020-12-01T11:00:00Z', AmountKobo: 1000000 }], waived = false;
  const requests = [];
  const sheet = `<input aria-label="Draft score"><button id="submit">Submit full-term sheet</button><button id="rules">Deadlines</button>
    <script type="module">
    import {watchScorebookDeadline,openSubmissionSettings} from '/module.js';
    const request = async (action, input) => (await fetch('/api', {method:'POST',body:JSON.stringify({action,...input})})).json();
    watchScorebookDeadline(document.querySelector('#submit'),()=>request('getAcademicSubmissionSettings',{ScorebookButtonOnly:true}));
    document.querySelector('#rules').onclick=()=>openSubmissionSettings({request,context:{}});
    </script>`;
  for (const session of [reviewer, teacher]) await session.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost:4198') return route.abort();
    if (url.pathname === '/module.js') return route.fulfill({ contentType:'text/javascript', body:source });
    if (url.pathname !== '/api') return route.fulfill({ contentType:'text/html', body:sheet });
    const input = route.request().postDataJSON();
    requests.push(input.action);
    let result = {};
    if (input.ScorebookButtonOnly) result = {chargeKobo:rules.length && (session === reviewer || !waived) ? 1000000 : 0};
    else if (input.action === 'pardonAcademicSubmission') waived = true;
    else if (input.action === 'listAcademicSubmissions') result = {submissions:[{Status:waived?'Waived':'Awaiting payment',Reference:'test',Actor:'teacher',Description:'Scorebook submission',AmountKobo:1000000}]};
    else {
      if (input.action === 'saveAcademicSubmissionSettings') rules = input.PardonRule ? [] : input.Rules;
      result = {waivedCount:1,settings:{Enabled:true, Rules:rules}, recordTypes:{scorebook:'Scorebook submission'}, canManage:session === reviewer};
    }
    return route.fulfill({json:result});
  });
  const teacherTab = await teacher.newPage(), reviewerTab = await reviewer.newPage();
  await teacherTab.clock.install();
  await Promise.all([teacherTab, reviewerTab].map(page=>page.goto('http://localhost:4198/')));
  const submit = (page, label) => page.locator('#submit').filter({hasText:label}).waitFor();
  const charged = 'Pay charges — NGN 10,000.00', normal = 'Submit full-term sheet';
  await submit(teacherTab, charged);
  await teacherTab.getByRole('textbox',{name:'Draft score'}).fill('23.5');
  await reviewerTab.getByRole('button',{name:'Deadlines'}).click();
  reviewerTab.on('dialog', () => { throw new Error('Unexpected system dialog'); });
  await reviewerTab.getByRole('button',{name:'Pardon',exact:true}).click();
  await reviewerTab.getByLabel('Reason',{exact:true}).fill('Excused');
  await reviewerTab.getByRole('button',{name:'Confirm pardon'}).click();
  await reviewerTab.getByText('Individual surcharge waived.').waitFor();
  await teacherTab.clock.fastForward(31000);
  await submit(teacherTab, normal);
  await submit(reviewerTab, charged);
  // Start a different outstanding submission, then remove the rule in the reviewer session.
  waived = false;
  await teacherTab.clock.fastForward(31000);
  await submit(teacherTab, charged);
  await reviewerTab.getByRole('button',{name:'Pardon everyone',exact:true}).click();
  const group=reviewerTab.getByRole('dialog',{name:'Pardon everyone covered by this rule'});
  await group.getByLabel('Reason').fill('Excused for the term');
  await group.getByRole('button',{name:'Pardon everyone'}).click();
  await reviewerTab.getByText('Rule disabled.',{exact:false}).waitFor();
  await submit(reviewerTab, normal);
  await teacherTab.clock.fastForward(31000);
  await submit(teacherTab, normal);
  assert.equal(await teacherTab.getByRole('textbox',{name:'Draft score'}).inputValue(),'23.5');
  assert.deepEqual([...new Set(requests)].sort(),['getAcademicSubmissionSettings','listAcademicSubmissions','pardonAcademicSubmission','saveAcademicSubmissionSettings']);
  await reviewer.close(); await teacher.close();
  console.log('PASS: separate teacher and reviewer sessions, individual pardon, rule removal and unsaved mark preserved.');
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === 'http://localhost:4198') return route.fulfill({ contentType: url.pathname === '/module.js' ? 'application/javascript' : 'text/html', body: url.pathname === '/module.js' ? source : harness });
      if (url.origin === 'https://checkout.paystack.com') return route.fulfill({ contentType: 'text/html', body: '<h1>Simulated checkout — no payment</h1>' });
      return route.abort();
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://localhost:4198/');
    await page.locator('#settings').click();
    await page.getByRole('button',{name:'Pardon a score sheet'}).click();
    await page.getByLabel('Teacher',{exact:true}).selectOption('sample.teacher');
    await page.getByLabel('Full-term score sheet',{exact:true}).selectOption('sheet1');
    await page.getByLabel('Reason',{exact:true}).fill('Excused');
    await page.getByRole('button',{name:'Confirm pardon'}).click();
    await page.getByText('Pardon saved.').waitFor();
    await page.getByRole('button', { name: 'Add deadline', exact: true }).click();
    assert.equal(await page.evaluate(() => window.calls[0].input.IncludeChoices), true);
    const layout = await page.evaluate(() => {
      const checkbox = document.querySelector('[name=Enabled]').getBoundingClientRect();
      const label = document.querySelector('.submission-master-switch span').getBoundingClientRect();
      const add = document.querySelector('[data-add]').getBoundingClientRect();
      const save = document.querySelector('[type=submit]').getBoundingClientRect();
      return { checkboxWidth: checkbox.width, aligned: checkbox.right <= label.left && checkbox.top < label.bottom && checkbox.bottom > label.top,
        gap: save.top >= add.bottom ? save.top - add.bottom : save.left - add.right };
    });
    assert.equal(layout.checkboxWidth, 18); assert.equal(layout.aligned, true); assert.ok(layout.gap >= 12);
    await page.locator('[data-class]').selectOption('g7');
    await page.locator('[data-subject]').selectOption('math');
    await page.locator('[data-deadline]').fill('2026-10-23T09:30');
    await page.locator('[data-amount]').fill('3500.25');
    await page.locator('[name="Enabled"]').check();
    await page.getByRole('button', { name: 'Save settings', exact: true }).click();
    await page.waitForFunction(() => !!window.saved);
    assert.equal((await page.evaluate(() => window.saved)).Rules[0].AmountKobo, 350025);
    assert.equal((await page.evaluate(() => window.saved)).Rules[0].Deadline, '2026-10-23T09:30:00+01:00');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: `tmp/submission-settings-${viewport.width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.locator('#payment').click();
    page.on('dialog', () => { throw new Error('Unexpected system dialog'); });
    await page.getByRole('button',{name:'Deduct from my next salary'}).click();
    await page.getByRole('dialog',{name:'Confirm salary deduction'}).getByRole('button',{name:'Cancel'}).click();
    assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.action==='deductAcademicSubmission').length),0);

    await page.getByRole('button',{name:'Deduct from my next salary'}).click();
    await page.getByRole('button',{name:'Confirm deduction',exact:true}).click();
    await page.waitForFunction(()=>window.complete);
    assert.equal(await page.evaluate(()=>window.calls.find(c=>c.action==='deductAcademicSubmission').input.AmountKobo),350000);
    await page.evaluate(()=>window.complete=false); await page.locator('#payment').click();
    await page.getByRole('button', { name: 'Pay with Paystack', exact: true }).click();
    await page.getByRole('button', { name: 'Check payment / submission', exact: true }).click();
    await page.waitForFunction(() => window.complete);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('PASS: desktop/mobile settings, WAT deadlines, amounts, checkout and verified automatic completion; no live requests.');
} finally { await browser.close(); }
