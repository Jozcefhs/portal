import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import vm from './helpers/module-policy-vm.mjs';
import * as management from '../functions/lib/academic-management.js';
import { academicAutomaticResultComments, applyResultCommentDefaults, editedResultCommentOrigins } from '../functions/lib/academic-term-results.js';

const source = await readFile(new URL('../functions/lib/academic-management.js', import.meta.url), 'utf8');
const admin = { username: 'principal', role: 'Super Admin', edition: 'school', allowedSections: ['academics'], branchAccess: 'all', schoolSectionAccess: 'All' };
const original = { StudentRef: 'pupil', Status: 'Calculated Draft', PolicySnapshot: {}, OverallAverage: 76,
  Subjects: [{SubjectName: 'Science', Total: 76}], Recommendation: 'Existing recommendation' };
Object.assign(original, academicAutomaticResultComments(original, original.PolicySnapshot));

function fixture(rows = {}) {
  let settings = null, revision = 0;
  const writes = [];
  const context = vm.createContext({ ...management, applyResultCommentDefaults, TextEncoder, TextDecoder, crypto: webcrypto,
    getDocument: async () => structuredClone(settings),
    queryCollection: async (_env, collection, options) => {
      assert.equal(options.filters[0].field, 'Status');
      assert.equal(options.filters[0].value, 'Calculated Draft');
      assert.equal(options.orderBy[0].field, '__name__');
      const list = (rows[collection] || []).filter(r => r.Status === 'Calculated Draft');
      const start = options.startAfterName ? list.findIndex(r => r.__name === options.startAfterName) + 1 : 0;
      return structuredClone(list.slice(start, start + options.limit));
    },
    batchCommitDocuments: async (_env, changes) => {
      const saved = changes.find(w => w.collectionPath === 'settings');
      if (settings) assert.equal(saved.updateTime, settings.__updateTime);
      else assert.equal(saved.exists, false);
      for (const change of changes) {
        const row = rows[change.collectionPath]?.find(r => r.__id === change.documentId);
        if (row) {
          assert.equal(change.updateTime, row.__updateTime);
          assert.ok(change.updateMask.includes('AutomaticComments'));
          assert.ok(!change.updateMask.includes('Status'));
          Object.assign(row, structuredClone(change.data), {__updateTime: String(++revision)});
        }
      }
      settings = {...settings, ...structuredClone(saved.data), __updateTime: String(++revision)};
      writes.push(...changes);
    }
  });
  vm.runInContext(source.replace(/^import[\s\S]*?;\r?\n/gm, '').replace(/^export /gm, ''), context);
  return { writes, request: (action, input = {}, user = admin) => context.handleAcademicManagementAction({}, user, { action, ...input }) };
}

test('school-wide default wording requires publication access to all branches and sections', async () => {
  const f = fixture();
  for (const user of [{...admin, role: 'Teacher'}, {...admin, branchAccess: 'selected'}, {...admin, schoolSectionAccess: 'Primary'}]) {
    await assert.rejects(f.request('getResultCommentDefaults', {}, user), {status: 403});
    await assert.rejects(f.request('applyResultCommentDefaults', {Kind: 'term'}, user), {status: 403});
  }
  const template = {TeacherRemark: 'Good progress.', PrincipalRemark: '{average}% overall.'};
  await assert.rejects(f.request('saveResultCommentDefaults', template, {...admin, subscriptionReadOnly: true}), {status: 403});
  await assert.rejects(f.request('saveResultCommentDefaults', {...template, TeacherRemark: '{invalid}'}));
  const saved = await f.request('saveResultCommentDefaults', template);
  assert.equal((await f.request('getResultCommentDefaults')).templates.TeacherRemark, template.TeacherRemark);
  await assert.rejects(f.request('saveResultCommentDefaults', template), {status: 409});
  await assert.rejects(f.request('applyResultCommentDefaults', {Kind: 'term', Version: 'stale'}), {status: 409});
  assert.ok(saved.version);
});

test('applying across pages preserves personal wording, recommendations, and non-drafts, and is repeatable', async () => {
  const rows = Array.from({length: 28}, (_, i) => ({...structuredClone(original), ResultId: String(i), __id: String(i),
    __name: 'documents/academicResults/' + i, __updateTime: 'v1'}));
  rows[0].TeacherRemark = 'I was impressed by your project.';
  rows[1].Status = 'Published';
  rows[2].TeacherRemark = '';
  rows[3].PolicySnapshot = undefined; // Historical comments of unknown origin.
  const f = fixture({academicResults: rows});
  const saved = await f.request('saveResultCommentDefaults', {TeacherRemark: 'Well done.', PrincipalRemark: 'Average {average}%.'});
  const input = {Version: saved.version, Kind: 'term'};
  const first = await f.request('applyResultCommentDefaults', input);
  const second = await f.request('applyResultCommentDefaults', {...input, Cursor:first.nextCursor});
  assert.equal(first.checked, 25);
  assert.equal(second.checked, 2);
  assert.equal(second.nextCursor, '');
  assert.equal(first.updated + second.updated, 26);
  assert.equal(rows[0].TeacherRemark, 'I was impressed by your project.');
  assert.equal(rows[0].PrincipalRemark, 'Average 76%.');
  assert.equal(rows[1].TeacherRemark, original.TeacherRemark);
  assert.equal(rows[2].TeacherRemark, '');
  assert.equal(rows[3].PrincipalRemark, original.PrincipalRemark);
  assert.equal(rows[4].TeacherRemark, 'Well done.');
  assert.ok(rows.every(r => r.Recommendation === original.Recommendation));
  assert.equal((await f.request('applyResultCommentDefaults', input)).updated, 0);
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
