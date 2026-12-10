import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import vm from './helpers/module-policy-vm.mjs';
import { enforceActorBranch } from '../functions/lib/branch-scope.js';
import * as branchAccess from '../functions/lib/staff-branch-access.js';
import { safeScopeId } from '../functions/lib/school-scope.js';
import * as management from '../functions/lib/academic-management.js';
import { academicAutomaticResultComments, applyResultCommentDefaults, editedResultCommentOrigins } from '../functions/lib/academic-term-results.js';

const source = await readFile(new URL('../functions/lib/academic-management.js', import.meta.url), 'utf8');
const admin = { username: 'principal', role: 'Super Admin', edition: 'school', allowedSections: ['academics'], branchAccess: 'all', schoolSectionAccess: 'All' };
const original = { StudentRef: 'pupil', Status: 'Calculated Draft', PolicySnapshot: {}, OverallAverage: 76,
  Subjects: [{SubjectName: 'Science', Total: 76}], Recommendation: 'Existing recommendation' };
Object.assign(original, academicAutomaticResultComments(original, original.PolicySnapshot));

const template = {TeacherRemark: 'Good progress.', PrincipalRemark: '{average}% overall.'};
const branchAdmin = {...admin, branchId: 'main', branchAccess:'selected', assignedBranchIds:['main']};
const legacyId = 'academicResultCommentDefaults';
const settingsId = branch => legacyId + '-' + branch;

function fixture(rows = {}, injectRow = null) {
  const settings = new Map([[legacyId, {...template, TeacherRemark:'Legacy school wording', Version:'old', __updateTime:'v1'}]]);
  let revision = 0;
  const writes = [], reads = [];
  const context = vm.createContext({ ...management, ...branchAccess, applyResultCommentDefaults, enforceActorBranch, safeScopeId,
    TextEncoder, TextDecoder, crypto: webcrypto,
    getSchoolStructure: async () => ({ ActiveBranchId:'main', Branches:[{Id:'main',Name:'Main Branch'},{Id:'garden',Name:'Garden'}] }),
    getDocument: async (_env, collection, id) => {
      assert.equal(collection, 'settings');
      reads.push(id);
      return structuredClone(settings.get(id) || null);
    },
    queryCollection: async (_env, collection, options) => {
      assert.equal(options.orderBy[0].field, '__name__');
      const filters = Object.fromEntries(options.filters.map(({field, value}) => [field, value]));
      assert.equal(filters.Status, 'Calculated Draft');
      assert.ok(['main','garden'].includes(filters.BranchId), 'Only read drafts in one branch');
      const list = (rows[collection] || []).filter(row => options.filters.every(f => row[f.field] === f.value));
      const start = options.startAfterName ? list.findIndex(r => r.__name === options.startAfterName) + 1 : 0;
      const page = structuredClone(list.slice(start, start + options.limit));
      if (injectRow) page.push(injectRow);
      return page;
    },
    batchCommitDocuments: async (_env, changes) => {
      const saved = changes.find(w => w.collectionPath === 'settings');
      assert.ok(saved);
      const previous = settings.get(saved.documentId);
      if (previous) assert.equal(saved.updateTime, previous.__updateTime);
      else assert.equal(saved.exists, false);
      for (const change of changes) {
        const row = rows[change.collectionPath]?.find(r => r.__id === change.documentId);
        if (row) {
          assert.equal(saved.documentId, settingsId(row.BranchId));
          assert.equal(change.updateTime, row.__updateTime);
          assert.ok(change.updateMask.includes('AutomaticComments'));
          assert.ok(!change.updateMask.includes('Status'));
          Object.assign(row, structuredClone(change.data), {__updateTime: String(++revision)});
        }
      }
      settings.set(saved.documentId, {...previous, ...structuredClone(saved.data), __updateTime: String(++revision)});
      writes.push(...changes);
    }
  });
  vm.runInContext(source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, ''), context);
  return { writes, reads, settings, request: (action, input = {}, user = admin) =>
    context.handleAcademicManagementAction({}, user, { action, ...input }) };
}

test('one selected branch and publication access to its sections are required for default comments', async () => {
  const f = fixture(), get = 'getResultCommentDefaults', save = 'saveResultCommentDefaults', apply = 'applyResultCommentDefaults';
  for (const action of [get, save, apply]) {
    for (const BranchId of ['', 'all']) {
      await assert.rejects(f.request(action, {BranchId}, branchAdmin), {status: 400});
    }
    for (const [BranchId,user] of [
      ['main',{...admin, role:'Teacher'}], ['main',{...admin, schoolSectionAccess:'Primary'}],
      ['unknown',admin], ['garden',branchAdmin], ['garden',{...branchAdmin, branchId:''}],
      ['main',{...branchAdmin, branchId:'', assignedBranchIds:[]}]
    ]) {
      await assert.rejects(f.request(action, {BranchId}, user), {status: 403});
    }
  }
  assert.equal(f.reads.length,0);
  const main = {BranchId:'main'};
  assert.equal((await f.request(get, main, branchAdmin)).templates.TeacherRemark,'');
  await assert.rejects(f.request(save, {...main, ...template}, {...branchAdmin,subscriptionReadOnly:true}), {status:403});
  await assert.rejects(f.request(save, {...main, ...template, TeacherRemark: '{invalid}'}, branchAdmin));
  const saved = await f.request(save, {...main,...template}, branchAdmin);
  assert.equal((await f.request(get, main, branchAdmin)).templates.TeacherRemark, template.TeacherRemark);
  assert.equal((await f.request(get, {BranchId:'garden'})).templates.TeacherRemark, '');
  await assert.rejects(f.request(save,{...main,...template}), {status:409});
  await assert.rejects(f.request(apply, {...main,Kind:'term',Version:'stale'}), {status:409});
  assert.ok(saved.version);
  assert.ok(!f.reads.includes(legacyId));
  assert.equal(f.settings.get(legacyId).TeacherRemark,'Legacy school wording');
});

test('two branches can save independently and overlapping paged applications preserve personal and published results', async () => {
  const draft = (BranchId, i) => ({...structuredClone(original), BranchId, StudentRef:'PUPIL/'+i, ResultId:BranchId+i,
    __id:BranchId+i, __name:'documents/academicResults/'+BranchId+i, __updateTime:'same-time'});
  const main = Array.from({length:28},(_,i)=>draft('main',i));
  const garden = [draft('garden',0), draft('garden',1)];
  main[0].TeacherRemark = 'I was impressed by your project.';
  main[1].Status = 'Published';
  main[2].TeacherRemark = '';
  main[3].PolicySnapshot = undefined;
  const legacy = draft('',1);
  delete legacy.BranchId;
  const f = fixture({academicResults:[...main,...garden,legacy]});
  const gardenBefore = structuredClone(garden);
  const mainSaved = await f.request('saveResultCommentDefaults', {BranchId:'main',...template});
  const gardenSaved = await f.request('saveResultCommentDefaults', {BranchId:'garden',...template,TeacherRemark:'Garden wording.'});
  const input = {BranchId:'main',Version:mainSaved.version,Kind:'term'};
  const first = await f.request('applyResultCommentDefaults',input,branchAdmin);
  assert.deepEqual(garden,gardenBefore);
  const gardenPage = await f.request('applyResultCommentDefaults',{BranchId:'garden',Version:gardenSaved.version,Kind:'term'});
  const gardenAfter = structuredClone(garden);
  const second = await f.request('applyResultCommentDefaults',{...input, Cursor:first.nextCursor},branchAdmin);
  assert.equal(first.checked,25);
  assert.equal(second.checked,2);
  assert.equal(second.nextCursor,'');
  assert.equal(first.updated + second.updated,26);
  assert.equal(gardenPage.updated,2);
  assert.equal(garden[0].TeacherRemark,'Garden wording.');
  assert.deepEqual(garden,gardenAfter);
  assert.equal(legacy.TeacherRemark,original.TeacherRemark);
  assert.equal(main[0].TeacherRemark,'I was impressed by your project.');
  assert.equal(main[0].PrincipalRemark,'76% overall.');
  assert.equal(main[1].TeacherRemark,original.TeacherRemark);
  assert.equal(main[2].TeacherRemark,'');
  assert.equal(main[3].PrincipalRemark,original.PrincipalRemark);
  assert.equal(main[4].TeacherRemark,template.TeacherRemark);
  assert.ok(main.every(row=>row.Recommendation === original.Recommendation));
  assert.equal((await f.request('applyResultCommentDefaults',input)).updated,0);
});

test('annual drafts and settings are isolated even when two branches have identical version metadata', async () => {
  const annual = ['main','garden'].map(BranchId => ({...structuredClone(original), BranchId,
    Subjects:[{SubjectName:'Science', AnnualTotal:76}], CumulativeResultId:BranchId, __id:BranchId,
    __name:'documents/academicCumulativeResults/'+BranchId, __updateTime:'same-time'}));
  const f = fixture({academicCumulativeResults:annual});
  for (const branch of ['main','garden']) {
    f.settings.set(settingsId(branch), {...template, TeacherRemark:branch+' wording', Version:'shared-version', __updateTime:'same-time',BranchId:branch});
  }
  const before = structuredClone(annual[1]);
  const applied = await f.request('applyResultCommentDefaults',{BranchId:'main',Kind:'cumulative',Version:'shared-version'},branchAdmin);
  assert.equal(applied.updated,1);
  assert.equal(annual[0].TeacherRemark,'main wording');
  assert.deepEqual(annual[1],before);
  assert.equal(f.settings.get(settingsId('garden')).__updateTime,'same-time');
});

test('a mismatched draft or status in the fetched page aborts the whole batch', async () => {
  const valid = {...original, BranchId:'main', ResultId:'p1', __id:'p1', __updateTime:'v1'};
  for (const other of [{BranchId:'garden'}, {Status:'Approved'}]) {
    const f = fixture({academicResults:[structuredClone(valid)]}, {...valid, ...other, ResultId:'p2', __id:'p2'});
    const {version} = await f.request('saveResultCommentDefaults',{BranchId:'main',...template});
    const before = f.writes.length;
    await assert.rejects(f.request('applyResultCommentDefaults',{BranchId:'main',Kind:'term',Version:version}));
    assert.equal(f.writes.length,before);
  }
});

test('cumulative legacy wording is recognised using annual totals, and subsequent personal edits survive', () => {
  const annual = {...original, CumulativeResultId:'annual', Subjects: [{SubjectName:'Science', AnnualTotal:76}]};
  const changed = applyResultCommentDefaults(annual, annual, {TeacherRemark:'Average {average}%.'}, true);
  assert.equal(changed.TeacherRemark, 'Average 76%.');
  const previous = {...annual, ...changed};
  const edited = {...previous, PrincipalRemark:''};
  edited.AutomaticComments = editedResultCommentOrigins(previous, edited);
  const next = applyResultCommentDefaults(annual, edited, {TeacherRemark:'Another default', PrincipalRemark:'Principal default'}, true);
  assert.equal(next.TeacherRemark,'Another default');
  assert.equal(next.PrincipalRemark,'');
  assert.deepEqual(Object.keys(next.AutomaticComments), ['TeacherRemark']);
});
