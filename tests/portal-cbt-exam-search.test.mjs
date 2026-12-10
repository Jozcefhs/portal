import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('typing and clearing an examination search keeps register, copy and edit actions on the matching paper', async () => {
  const script = await readFile(new URL('../js/portal-cbt-manager.js', import.meta.url),'utf8');
  const render = script.slice(script.indexOf('  function renderTestList()'),script.indexOf('  function catalogueSelect('));
  const search = {value:''}, opened = [], actions = [];
  let buttons;
  const list = {
    set innerHTML(html) {
      this.html = html;
      buttons = Array.from(html.matchAll(/data-open="([^"]+)"/g), ([,id]) => ({
        dataset:{open:id},parentElement:{id},after(copy){ this.copy = copy; }
      }));
    },
    querySelectorAll:() => buttons
  };
  const tests = [{TestId:'english',Title:'English · Grade 7',Status:'Draft'},
    {TestId:'civic',Title:'Civic Education · Grade 12 · Objective',Status:'Scheduled'}];
  const ctx = vm.createContext({state:{tests},sourceTest:'', $:id => id === 'testList' ? list : search,
    document:{createElement:()=>({dataset:{}})},escape:String,time:()=>'',run:fn=>fn(),
    openRegister:id=>opened.push(id),wireCopyLinks(){},addTestActions:(cell,test)=>actions.push([cell.id,test.TestId])});
  vm.runInContext(render + script.slice(script.indexOf("  $('examSearch').oninput"),script.indexOf("  $('loadTests').onclick")),ctx);
  search.value='  OBJECTIVE civic  ';
  search.oninput();
  assert.deepEqual(buttons.map(b=>b.dataset.open),['civic']);
  buttons[0].onclick();
  assert.deepEqual(opened,['civic']);
  assert.equal(buttons[0].copy.dataset.copyTest,'civic');
  assert.deepEqual(actions,[['civic','civic']]);
  search.value='no matching exam';
  search.oninput();
  assert.match(list.html,/No examinations match/);
  search.value='';
  search.oninput();
  assert.deepEqual(buttons.map(b=>b.dataset.open),['english','civic']);
});
