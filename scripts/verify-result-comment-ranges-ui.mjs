import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge', headless: true });
const assets = new Map(await Promise.all([
  'js/academic-default-comments.js', 'js/academic-comment-ranges.js', 'css/style.css', 'css/app-dialogs.css'
].map(async path => ['/' + path, await readFile(new URL('../' + path, import.meta.url), 'utf8')])));

try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.route('https://fixture.invalid/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({ contentType:'text/html', body:'<link rel="stylesheet" href="/css/style.css"><body></body>' });
      if (!assets.has(path)) return route.fulfill({ status:404, body:'' });
      return route.fulfill({ contentType:path.endsWith('.css') ? 'text/css' : 'text/javascript', body:assets.get(path) });
    });
    await page.goto('https://fixture.invalid/');
    await page.evaluate(async () => {
      const { openDefaultResultComments } = await import('/js/academic-default-comments.js');
      const initial = {
        templates:{ TeacherRemark:'Original form wording', PrincipalRemark:'{standardComment}' },
        version:'initial', useScoreRanges:false, scoreRanges:[
          { MinimumPercentage:70, TeacherRemark:'High {average}%.', PrincipalRemark:'High principal.' },
          { MinimumPercentage:0, TeacherRemark:'Lower {average}%.', PrincipalRemark:'Lower principal.' }
        ]
      };
      const branches = { garden:structuredClone(initial), main:structuredClone(initial) };
      window.calls = [];
      window.openEditor = async (branchId) => {
        window.activeBranch = branchId;
        const request = async (action, payload) => {
          window.calls.push({ action, payload });
          const current = branches[branchId];
          if (action === 'saveResultCommentDefaults') {
            current.scoreRanges = payload.ScoreRanges || current.scoreRanges;
            current.useScoreRanges = payload.UseScoreRanges;
            current.version = 'saved';
          }
          return { BranchId:branchId, BranchName:branchId, ...current, checked:1, updated:1,
            nextCursor:action === 'applyResultCommentDefaults' && payload.Kind === 'term' && !payload.Cursor ? 'next' : '' };
        };
        await openDefaultResultComments({ branchId, branchName:branchId, isCurrent:() => branchId === window.activeBranch, request,
          refresh:() => { window.refreshed = true; } });
      };
      await window.openEditor('garden');
    });
    const useRanges = page.getByRole('checkbox', { name:'Use score-range comments for this branch' });
    const firstRole = page.getByRole('textbox', { name:'Form Teacher comment from 70%' });
    const sample = page.getByLabel('Preview at overall average (%)');
    const formPreview = page.locator('[data-output="TeacherRemark"]');
    assert.equal(await useRanges.isChecked(), false);
    assert.equal(await firstRole.isDisabled(), true);
    await page.getByText('Current wording for all score ranges').click();
    assert.equal(await page.getByRole('textbox', { name:'Form Teacher comment', exact:true }).inputValue(), 'Original form wording');
    await useRanges.check();
    await firstRole.fill('Keep up the effort at {average}%.');
    await sample.fill('69.99');
    assert.equal(await formPreview.textContent(), 'Lower 69.99%.');
    await page.getByRole('button', { name:'Preview comments from 70%' }).click();
    assert.equal(await sample.inputValue(), '70');
    assert.equal(await formPreview.textContent(), 'Keep up the effort at 70%.');
    assert.equal(await page.locator('[data-output="PrincipalRemark"]').textContent(), 'High principal.');
    assert.equal(await page.getByRole('button', { name:'Remove range from 0%' }).isDisabled(), true);
    await page.getByRole('button', { name:'Add score range' }).click();
    await page.getByRole('spinbutton', { name:'Minimum percentage for the new range' }).fill('80');
    await page.getByRole('textbox', { name:'Form Teacher comment from 80%' }).fill('Top range {average}%.');
    await page.getByRole('textbox', { name:'Head Teacher / Principal comment from 80%' }).fill('Top range principal.');
    await sample.fill('90');
    assert.equal(await formPreview.textContent(), 'Top range 90%.');
    assert.ok(await page.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.getByRole('button', { name:'Save defaults' }).click();
    await page.getByText('Defaults saved for new results in garden.').waitFor();
    let calls = await page.evaluate(() => window.calls);
    assert.deepEqual(calls.map(c => c.action), ['getResultCommentDefaults', 'saveResultCommentDefaults']);
    assert.equal(calls[1].payload.UseScoreRanges,true);
    assert.deepEqual(calls[1].payload.ScoreRanges.map(r => r.MinimumPercentage),[80,70,0]);
    assert.equal(calls[1].payload.TeacherRemark, 'Original form wording');
    await page.getByRole('checkbox', { name:/also apply to existing calculated drafts/i }).check();
    await page.getByRole('button', { name:'Save and apply to drafts' }).click();
    await page.getByText(/Updated 3 of 3 drafts/).waitFor();
    calls = await page.evaluate(() => window.calls);
    assert.ok(calls.every(c => c.payload.BranchId === 'garden'));
    assert.deepEqual(calls.slice(-3).map(c => [c.payload.Kind, c.payload.Cursor]), [['term',''], ['term','next'], ['cumulative','']]);
    await page.getByRole('button', { name:'Close', exact:true }).click();
    await page.evaluate(() => window.openEditor('main'));
    assert.equal(await useRanges.isChecked(), false);
    assert.equal(await firstRole.inputValue(), 'High {average}%.');
    const count = await page.evaluate(() => { window.activeBranch = 'garden'; return window.calls.length; });
    await page.getByRole('button', { name:'Save defaults' }).click();
    await page.getByText('Reopen Default result comments in the selected branch.').waitFor();
    assert.equal(await page.evaluate(() => window.calls.length), count);
    await page.close();
    console.log('Score-range editor passed at width', width);
  }
} finally { await browser.close(); }
