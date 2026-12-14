import { listBranchCollection } from './branch-reads.js';
import { batchCommitDocuments, deleteDocument, getDocument, listCollection, queryCollection, upsertDocument } from './firestore.js';
import { readStudentPlacementGuards } from './academic-placement-guards.js';
import { normalizeClassKey } from './class-names.js';
import { withStudentProfileDefaults } from './student-profile-defaults.js';
import { withStudentDisplayName } from './student-display-name.js';
import { branchProfilesForRecords } from './branch-profile-settings.js';
import { recordBranchId } from './branch-scope.js';
import { saveStudentStatusWithMemberships, studentStatusChanged, studentProfileHasChanges } from './student-academic-status.js';

function clean(value) { return String(value ?? '').trim(); }

let cachedStructure = null;
let cachedStructureUntil = 0;
let cachedStructureKey = '';
const SCHOOL_STRUCTURE_CACHE_MS = 60 * 1000;

export function safeScopeId(value, fallback = 'main') {
  return clean(value || fallback).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || fallback;
}

export function canonicalSchoolBranchId(value, fallback = 'main') {
  const normalized = safeScopeId(value, fallback);
  // Desktop and legacy school records use "main" as the established branch
  // identifier.  Do not turn its display label into a parallel, empty
  // "main-branch" scope when the shared structure is read by the web app.
  return normalized === 'main-branch' ? 'main' : normalized;
}

export function newBranchId(name) {
  const id = canonicalSchoolBranchId(name, '');
  if (/[a-z0-9]/.test(id) || !/[\p{L}\p{N}]/u.test(name)) return id;
  // Stable ASCII identifier for names written entirely in other scripts.
  // The caller still checks collisions and can request an explicit code.
  return 'branch-' + Array.from(name.normalize('NFC')).slice(0,12).map(c=>c.codePointAt(0).toString(36)).join('-');
}

export function normalizeSchoolStructure(saved = {}) {
  const sourceBranches = Array.isArray(saved?.Branches) && saved.Branches.length
    ? saved.Branches
    : [{ Id: 'main', Name: 'Main Branch' }];
  const seenBranchIds = new Set();
  const branches = sourceBranches.map((row) => {
    const objectRow = row && typeof row === 'object' && !Array.isArray(row) ? row : null;
    const name = clean(objectRow ? objectRow.Name || objectRow.name || objectRow.Id || objectRow.id : row);
    const rawId = clean(objectRow ? objectRow.Id || objectRow.id || name : name);
    if (!rawId) return null;
    const mode = clean(objectRow?.SchoolSectionMode || objectRow?.schoolSectionMode).toLowerCase();
    return { Id: canonicalSchoolBranchId(rawId), Name: name || rawId,
      ...(objectRow?.RegionUnit ? { RegionUnit:objectRow.RegionUnit } : {}),
      ...(objectRow?.RegionalLocale ? { RegionalLocale:{...objectRow.RegionalLocale} } : {}),
      ...(['primary', 'secondary', 'mixed'].includes(mode) ? { SchoolSectionMode: mode } : {}) };
  }).filter(row => {
    if (!row?.Id || seenBranchIds.has(row.Id)) return false;
    seenBranchIds.add(row.Id);
    return true;
  });
  if (!branches.length) branches.push({ Id: 'main', Name: 'Main Branch' });

  const activeBranchId = canonicalSchoolBranchId(saved?.ActiveBranchId || branches[0]?.Id || 'main');
  if (!branches.some((row) => row.Id === activeBranchId)) {
    branches[0] = { ...branches[0], Id: activeBranchId };
  }
  const sections = Array.isArray(saved?.Sections) && saved.Sections.length
    ? saved.Sections.map((value) => safeScopeId(typeof value === 'string' ? value : value.Id || value.id)).filter((value) => ['primary', 'secondary'].includes(value))
    : ['primary', 'secondary'];
  return {
    Branches: branches,
    Sections: [...new Set(sections.length ? sections : ['primary', 'secondary'])],
    ActiveBranchId: activeBranchId
  };
}

export function schoolSectionFor(row = {}) {
  const explicit = clean(row.SchoolSection || row.schoolSection).toLowerCase();
  if (['primary', 'nursery', 'early years', 'early-years'].includes(explicit)) return 'primary';
  if (['secondary', 'junior secondary', 'senior secondary'].includes(explicit)) return 'secondary';
  const normalizedClass = normalizeClassKey(row.ClassApplyingFor || row.ClassName || row.Class || row.CurrentClass);
  if (/^(creche|prenursery|nursery[1-3]|primary[1-6])$/.test(normalizedClass)) return 'primary';
  if (/^(jss[1-3]|ss[1-3])$/.test(normalizedClass)) return 'secondary';
  const className = clean(row.ClassApplyingFor || row.ClassName || row.Class || row.CurrentClass).toLowerCase();
  return /(creche|crèche|pre[ -]?nursery|nursery|primary|grade\s*[1-6]\b)/i.test(className) ? 'primary' : 'secondary';
}

export async function getSchoolStructure(env) {
  const environmentKey = clean(env.FIREBASE_PROJECT_ID);
  if (cachedStructure && cachedStructureKey === environmentKey && Date.now() < cachedStructureUntil) return cachedStructure;
  const saved = await getDocument(env, 'settings', 'schoolStructure');
  cachedStructure = normalizeSchoolStructure(saved || {});
  cachedStructureKey = environmentKey;
  cachedStructureUntil = Date.now() + SCHOOL_STRUCTURE_CACHE_MS;
  return cachedStructure;
}

export function invalidateSchoolStructureCache() {
  cachedStructure = null;
  cachedStructureKey = '';
  cachedStructureUntil = 0;
}

export function scopedCollectionPath(collection, branchId, section) {
  return `schoolBranches/${safeScopeId(branchId)}/sections/${schoolSectionFor({ SchoolSection: section })}/${clean(collection)}`;
}

function accessScope(scope = {}) {
  const branchId = clean(scope.branchId || scope.BranchId);
  const rawSection = clean(scope.schoolSectionAccess || scope.SchoolSectionAccess || scope.section).toLowerCase();
  const section = ['primary', 'secondary'].includes(rawSection) ? rawSection : '';
  return {
    branchId: branchId && branchId.toLowerCase() !== 'all' ? safeScopeId(branchId) : '',
    section
  };
}

function legacyRowAllowed(row, scope) {
  if (scope.branchId && safeScopeId(row.BranchId || row.branchId || 'main') !== scope.branchId) return false;
  if (scope.section && schoolSectionFor(row) !== scope.section) return false;
  return true;
}

export async function listSchoolCollection(env, collection, requestedScope = null, select = undefined) {
  const scope = accessScope(requestedScope || {});
  const uniquePaths = await schoolCollectionPaths(env, collection, scope);
  const [groups, nameProfile] = await Promise.all([
    Promise.all(uniquePaths.map((path) => path === collection && scope.branchId
      ? listBranchCollection(env, path, scope.branchId, { select }) : listCollection(env, path, { select }))),
    collection === 'students' ? getDocument(env, 'settings', 'schoolProfile').catch(() => null) : null
  ]);
  const rows = groups.flatMap((rows, index) => rows
    .filter((row) => index !== 0 || legacyRowAllowed(row, scope))
    .map((row) => ({ ...row, __scopePath: uniquePaths[index] })));
  if (collection !== 'students') return rows;
  const profiles = await branchProfilesForRecords(env, nameProfile || {}, rows, getDocument);
  return rows.map((row) => withStudentDisplayName(row, profiles.get(recordBranchId(row)) || nameProfile || {}));
}

export async function schoolCollectionPaths(env, collection, requestedScope = null) {
  const structure = await getSchoolStructure(env);
  const scope = accessScope(requestedScope || {});
  const branches = scope.branchId
    ? [{ Id: scope.branchId, Name: scope.branchId }]
    : structure.Branches;
  const sections = scope.section ? [scope.section] : structure.Sections;
  const paths = [clean(collection)];
  branches.forEach((branch) => sections.forEach((section) => {
    paths.push(scopedCollectionPath(collection, branch.Id, section));
  }));
  return [...new Set(paths)];
}

export async function getSchoolDocumentsById(env, collection, documentId, requestedScope = null, options = {}) {
  const paths = await schoolCollectionPaths(env, collection, requestedScope);
  const [groups, nameProfile] = await Promise.all([
    Promise.all(paths.map(async (path) => {
      const row = await getDocument(env, path, documentId).catch((error) => {
        if (options.strictReads) throw error;
        return null;
      });
      return row ? { ...row, __scopePath: path } : null;
    })),
    collection === 'students' ? getDocument(env, 'settings', 'schoolProfile').catch(() => null) : null
  ]);
  const rows = groups.filter(Boolean);
  if (collection !== 'students') return rows;
  const profiles = await branchProfilesForRecords(env, nameProfile || {}, rows, getDocument);
  return rows.map((row) => withStudentDisplayName(row, profiles.get(recordBranchId(row)) || nameProfile || {}));
}

export async function getSchoolDocumentById(env, collection, documentId, requestedScope = null) {
  const matches = await getSchoolDocumentsById(env, collection, documentId, requestedScope);
  return matches[0] || null;
}

function validatedCollectionScopePath(value, collection) {
  const path = clean(value).replace(/^\/+|\/+$/g, '');
  const collectionName = clean(collection);
  if (!path) return '';
  if (path === collectionName) return path;
  const escapedCollection = collectionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `^schoolBranches/[a-z0-9._-]+/sections/(?:primary|secondary)/${escapedCollection}$`,
    'i'
  );
  return pattern.test(path) ? path : '';
}

export async function querySchoolCollection(env, collection, options = {}) {
  const requestedScopePath = clean(options.scopePath);
  const scopePath = validatedCollectionScopePath(requestedScopePath, collection);
  if (requestedScopePath && !scopePath) {
    throw new Error(`Invalid ${clean(collection)} collection scope.`);
  }
  const requestedScope = options.scope || {
    branchId: options.branchId,
    schoolSectionAccess: options.schoolSectionAccess || options.schoolSection || options.section
  };
  const paths = scopePath ? [scopePath] : await schoolCollectionPaths(env, collection, requestedScope);
  const queryOptions = { ...options };
  delete queryOptions.scopePath;
  delete queryOptions.scope;
  delete queryOptions.branchId;
  delete queryOptions.schoolSectionAccess;
  delete queryOptions.schoolSection;
  delete queryOptions.section;
  const groups = await Promise.all(paths.map(async (path) => {
    const rows = await queryCollection(env, path, queryOptions);
    return rows.map((row) => ({ ...row, __scopePath: path }));
  }));
  return groups.flat();
}

export async function upsertSchoolDocument(env, collection, documentId, data, options = {}) {
  const structure = await getSchoolStructure(env);
  const copy = collection === 'students' ? withStudentProfileDefaults(data || {}) : { ...(data || {}) };
  const existingPath = clean(copy.__scopePath);
  delete copy.__scopePath;
  delete copy.__name;
  const branchId = safeScopeId(copy.BranchId || copy.branchId || structure.ActiveBranchId);
  const section = schoolSectionFor(copy);
  copy.BranchId = branchId;
  copy.SchoolSection = section;
  const path = existingPath || scopedCollectionPath(collection, branchId, section);
  let placementGuards = [];
  if (collection === 'students') {
    const current = await getDocument(env, path, documentId);
    if (current) {
      if (options.exists === false) throw Object.assign(new Error('This student already exists. Refresh before saving.'), { status: 409 });
      const expected = options.updateTime || copy.__updateTime || current.__updateTime;
      if (!current.__updateTime || expected !== current.__updateTime) {
        throw Object.assign(new Error('This student changed after the screen was loaded. Refresh and retry; nothing was saved.'), { status: 409 });
      }
      options = { ...options, updateTime: expected };
      if (studentStatusChanged(current, copy) || options.applicationStatusUpdate || options.synchronizeStudentStatus) {
        placementGuards = await readStudentPlacementGuards(env, current, copy);
        return saveStudentStatusWithMemberships(env, current, copy, { collectionPath: path, documentId, updateTime: expected,
          applicationUpdate: options.applicationStatusUpdate, placementGuards, auditWrite:options.auditWrite,
          reconcileMemberships: Boolean(options.synchronizeStudentStatus || options.applicationStatusUpdate) });
      }
      if (!studentProfileHasChanges(current, copy)) return { ...current, __id: documentId, __scopePath: path, __statusUnchanged: true };
    } else {
      if (options.updateTime || copy.__updateTime) throw Object.assign(new Error('The original student profile no longer exists. Refresh before saving; no replacement was created.'), { status: 409 });
      options = { ...options, exists: false };
    }
    placementGuards = await readStudentPlacementGuards(env, current, copy);
  }
  if (collection === 'applications') {
    const current = await getDocument(env, path, documentId);
    if (current?.AdmissionDetailsRemovedAt) {
      throw Object.assign(new Error('This application is retained as admission history after verified cleanup. Restore from its backup before editing personal details.'), { status: 409 });
    }
    if (current && !current.__updateTime) throw Object.assign(new Error('The applicant revision could not be verified. Refresh and retry.'), { status: 409 });
    options = { ...options, ...(current
      ? { updateTime: options.updateTime || copy.__updateTime || current.__updateTime }
      : { exists: false }) };
  }
  if (options.auditWrite) placementGuards.push(options.auditWrite);
  const saved = placementGuards.length
    ? (await batchCommitDocuments(env, [...placementGuards, { collectionPath: path, documentId, literalDocumentId: true,
      data: Object.fromEntries(Object.entries(copy).filter(([key]) => !key.startsWith('__'))),
      ...(options.updateTime ? { updateTime: options.updateTime } : { exists: false }) }])).writeResults.at(-1)
    : await upsertDocument(env, path, documentId, copy, options);
  return { ...copy, ...(['applications', 'students'].includes(collection) && saved?.updateTime ? { __updateTime: saved.updateTime } : {}), __scopePath: path };
}

export async function deleteSchoolDocument(env, collection, documentId, row = {}) {
  const path = clean(row.__scopePath) || scopedCollectionPath(collection, row.BranchId, schoolSectionFor(row));
  return deleteDocument(env, path, documentId);
}
