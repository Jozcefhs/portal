import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
import { academicCbtPaperDigest } from '../functions/lib/academic-cbt-papers.js';
import { getStoredDocument, parseStoredDocumentReference } from '../functions/lib/document-storage.js';
import { safeStoredDocument } from '../functions/lib/document-files.js';

const backend = await readFile(new URL('../functions/lib/academic-management.js', import.meta.url), 'utf8');
const admin = await readFile(new URL('../js/admin.js', import.meta.url), 'utf8');
const clean = value => String(value ?? '').trim();
const lower = value => clean(value).toLowerCase();
const extract = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end)).replace(/^export /gm, '');
const input = { CbtTestId: 'exam', BranchId: 'main', SchoolSection: 'secondary', Paper: 'objective', Page: 1, Revision: '2' };
const paper = part => 'r2://dynamax-documents/v1/school/school/academic-cbt/main/secondary/exam/' + part + '/file.pdf';
async function fixture() {
  const raw = Buffer.from('%PDF-1.4\nfixture\n%%EOF');
  const digest = await academicCbtPaperDigest(raw.toString('base64'));
  const record = { CbtTestId: 'exam', BranchId: 'main', SchoolSection: 'secondary', TeacherUsername: 'agric',
    PackageRevision: 2, PaperUrl: paper('objective-paper'), PaperFileName: 'objective.pdf', PaperDigest: digest,
    TheoryPaperFiles: [{ Url: paper('theory-paper'), FileName: 'theory.pdf', Digest: digest }] };
  const reads = [];
  const env = { ORGANISATION_EDITION: 'school', DYNAMAX_WORKSPACE_ID: 'school', DYNAMAX_DOCUMENTS: {
    put() { assert.fail('Preview wrote a file'); }, delete() { assert.fail('Preview deleted a file'); },
    async get(key) { reads.push(key); return { customMetadata: { fileName: 'paper.pdf' }, arrayBuffer: () => raw }; }
  } };
  const ctx = vm.createContext({ clean, lower, getStoredDocument, parseStoredDocumentReference, safeStoredDocument,
    academicCbtPaperDigest, btoa, Uint8Array, actorUsername: u => u.username,
    failure: (message, status) => Object.assign(new Error(message), { status }),
    requireCapability: (user, name) => { assert.equal(name, 'canCreateCbt'); return { teacherView: true }; },
    academicScope: async (_env, _user, req, options) => {
      assert.equal(options.requireSection, true); return { branchId: req.BranchId, section: req.SchoolSection };
    },
    effectiveAcademicSection: row => row.SchoolSection, ACADEMIC_MANAGEMENT_COLLECTIONS: { cbtTests: 'academicCbtTests' },
    getDocument: async (_env, collection, id) => { assert.equal(collection, 'academicCbtTests'); return record.CbtTestId === id ? record : null; }
  });
  vm.runInContext(extract(backend,'function academicCbtAuthority(', 'async function academicCbtClassContext(')
    + extract(backend, 'function academicCbtPaperFiles(', 'function validateAcademicCbtPaperFiles(')
    + extract(backend, 'async function loadAcademicCbtPaperFile(', 'async function loadAcademicCbtPapers('), ctx);
  return { record, reads, raw, preview: (patch = {}, user = 'agric') => ctx.previewAcademicCbtPaper(env, { username: user }, { ...input, ...patch }) };
}

test('preview reads the stored objective and theory, including legacy metadata, without issuing the package', async () => {
  const f = await fixture(), before = structuredClone(f.record);
  for (const type of ['objective', 'theory']) {
    const file = await f.preview({ Paper: type });
    assert.equal(file.fileName, type + '.pdf');
    assert.equal(file.mimeType, 'application/pdf');
    assert.deepEqual(Buffer.from(file.bytes), f.raw);
    assert.ok(f.reads.at(-1).includes('/' + type + '-paper/'));
  }
  assert.deepEqual(f.record, before);
});

test('another teacher, branch, section, package revision, unrelated file or invalid page cannot open the paper', async () => {
  const f = await fixture();
  await assert.rejects(f.preview({}, 'english'), { status: 403 });
  for (const [patch, status] of [[{ BranchId: 'other' },404], [{ SchoolSection: 'primary' },404],
    [{ Revision: '1' },409], [{ Paper: 'other' },400], [{ Page: 0 },400], [{ Page: 2 },404]]) {
    await assert.rejects(f.preview(patch), { status });
  }
  f.record.PaperUrl = paper('objective-paper').replace('/exam/', '/other/');
  await assert.rejects(f.preview(), { status: 409 });
  f.record.CloudPaperRemovedAt = '2026-12-01';
  await assert.rejects(f.preview(), { status: 410 });
  assert.equal(f.reads.length, 0);
});

test('a changed file fails its original digest check', async () => {
  const f = await fixture();
  f.record.PaperDigest = '0'.repeat(64);
  await assert.rejects(f.preview(), /no longer matches/);
});

test('saved files have distinct preview controls per paper and page and selecting a replacement takes precedence', () => {
  const ctx = vm.createContext({ clean, escapeHtml: s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;'),
    URLSearchParams, URL: { createObjectURL: () => 'blob:local' }, academicCbtDraft: { previewUrls: [] },
    clearAcademicCbtPreviewUrls: () => {} });
  vm.runInContext(extract(admin, 'function academicCbtPaperPreviewMarkup(', 'async function showAcademicCbtSavedPaper('), ctx);
  const record = { CbtTestId:'exam', BranchId:'main', SchoolSection:'secondary', PackageRevision:2, PaperMode:'split',
    PaperUrl:paper('objective-paper'), PaperFileName:'agric.pdf',
    TheoryPaperFiles:[{Url:'private-page-1', FileName:'p1.png'}, {Url:'private-page-2', FileName:'p2.png'}] };
  const saved = ctx.academicCbtPaperPreviewMarkup([], { record });
  assert.match(saved, /Preview saved paper/);
  assert.match(saved, /paper=objective&amp;page=1/);
  assert.doesNotMatch(saved, /r2:\/\//);
  const list = ctx.academicCbtSavedPaperOptions(record,'theory');
  assert.match(list, /paper=theory&amp;page=1[\s\S]*paper=theory&amp;page=2/);
  assert.match(list, /data-protected-file/);
  const replacement = ctx.academicCbtPaperPreviewMarkup([{name:'new.pdf',type:'application/pdf'}], {record});
  assert.match(replacement, /blob:local/);
  assert.doesNotMatch(replacement, /agric\.pdf/);
  assert.equal(ctx.academicCbtPaperPreviewMarkup([],{}),'');
});
