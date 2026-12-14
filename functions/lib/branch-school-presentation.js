import { getDocument, patchDocumentFields } from './firestore.js';
import { canonicalSchoolBranchId, invalidateSchoolStructureCache, normalizeSchoolStructure } from './school-scope.js';

const clean = (value) => String(value ?? '').trim();
export function normalizeSchoolSectionMode(value) {
  const mode = clean(value).toLowerCase();
  return ['primary', 'secondary', 'mixed'].includes(mode) ? mode : '';
}

// Names are editable labels. Never reconstruct a known branch's identity from
// its name, and never let an older profile save erase its presentation setting.
export function mergeSchoolBranchMetadata(incoming, existing = []) {
  const previous = normalizeSchoolStructure({ Branches: existing }).Branches;
  if (!Array.isArray(incoming)) return previous;
  const byId = new Map(previous.map(row=>[row.Id,row]));
  const byName = new Map(previous.slice().reverse().map(row=>[clean(row.Name).toLowerCase(),row]));
  const rows = incoming.map((value) => {
    const object = value && typeof value === 'object' ? value : null;
    const name = clean(object ? object.Name || object.name : value);
    const id = clean(object?.Id || object?.id);
    const saved = id ? byId.get(canonicalSchoolBranchId(id)) : byName.get(name.toLowerCase());
    const row = { ...(saved || {}), Id: saved?.Id || canonicalSchoolBranchId(id || name), Name: name || saved?.Name || id };
    if (object && Object.hasOwn(object, 'SchoolSectionMode')) {
      const mode = clean(object.SchoolSectionMode).toLowerCase();
      if (mode && !normalizeSchoolSectionMode(mode)) throw Object.assign(new Error('Choose Primary/Nursery, Secondary or Mixed.'), { status: 400 });
      if (mode !== clean(saved?.SchoolSectionMode).toLowerCase()) {
        throw Object.assign(new Error('Branch terminology changed or was submitted through a profile save. Reload the online profile and use Save branch terminology.'), { status: 409 });
      }
      row.SchoolSectionMode = mode;
    }
    return row;
  }).filter((row) => row.Name);
  if (new Set(rows.map((row) => row.Id)).size !== rows.length) {
    throw Object.assign(new Error('Branch IDs must be unique.'), { status: 400 });
  }
  const kept = new Set(rows.map(row=>row.Id));
  if (previous.some(row=>row.RegionUnit && !kept.has(row.Id))) {
    throw Object.assign(new Error('Move regional branches out of their units before removing them.'),{status:409});
  }
  if (incoming.some((value) => typeof value === 'string') && existing.length
    && rows.some((row) => !byId.has(row.Id))
    && previous.some((saved) => !kept.has(saved.Id))) {
    throw Object.assign(new Error('Renaming branches requires their saved branch IDs. Load the online profile and edit branch names by ID, rather than replacing the comma-separated list.'), { status: 400 });
  }
  return rows;
}

// Installed desktop clients split SchoolBranches on commas, then resolve
// AvailableBranches by case-insensitive name. Only the wire labels change.
export function desktopBranchRows(branches) {
  const counts = new Map();
  for (const {Name} of branches) {
    const name = clean(Name).toLowerCase();
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  const used = new Set(counts.keys());
  return branches.map(({Id, Name, SchoolSectionMode}) => {
    let name = clean(Name);
    if (name.includes(',') || counts.get(name.toLowerCase()) > 1) {
      name = name.replace(/,/g, '，') + ' [' + Id + ']';
      while (used.has(name.toLowerCase())) name += ' [' + Id + ']';
      used.add(name.toLowerCase());
    }
    return {Id, Name:name, ...(SchoolSectionMode ? {SchoolSectionMode} : {})};
  });
}

export function mergeDesktopBranches(incoming, existing = [], activeId = '') {
  const previous = existing.length ? normalizeSchoolStructure({Branches:existing,ActiveBranchId:''}).Branches : [];
  const stale = () => {
    throw Object.assign(new Error('Branch settings have changed. Reload the online organisation profile before saving. Manage regional branches in Regional management.'), {status:409});
  };
  if (previous.length !== existing.length) stale();
  const labels = new Map(desktopBranchRows(previous).map((b,i)=>[b.Name.toLowerCase(),previous[i]]));
  const byId = new Map(previous.map(b=>[b.Id,b]));
  const values = incoming?.map(item=>{
    const row = typeof item === 'string' ? {Name:item} : item;
    const name = clean(row?.Name || row?.name);
    const id = clean(row?.Id || row?.id);
    const match = labels.get(name.toLowerCase());
    if (match) {
      if (id && canonicalSchoolBranchId(id) !== match.Id) stale();
      return {...row,Id:match.Id,Name:match.Name};
    }
    const saved = id && byId.get(canonicalSchoolBranchId(id));
    if (saved && (saved.RegionUnit || saved.RegionalLocale || saved.Name.includes(','))) stale();
    if (!saved && previous.length && (!name || !canonicalSchoolBranchId(id || name,''))) stale();
    return row;
  });
  const merged = mergeSchoolBranchMetadata(values,previous);
  const ids = new Set(merged.map(b=>b.Id));
  // A stale desktop cannot remove branches added by another client or
  // cause legacy active-ID repair to re-key a different branch.
  if (previous.some(b=>!ids.has(b.Id)) || (previous.length && activeId && !ids.has(canonicalSchoolBranchId(activeId)))) stale();
  return merged;
}

export function withBranchSchoolSection(structure, update = {}) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) throw Object.assign(new Error('Choose a configured branch and school section type.'), { status: 400 });
  // A terminology update must not repair/reassign even a legacy active ID.
  const normalized = normalizeSchoolStructure({ ...structure, ActiveBranchId: '' });
  normalized.ActiveBranchId = canonicalSchoolBranchId(structure?.ActiveBranchId || normalized.ActiveBranchId);
  const id = canonicalSchoolBranchId(update.Id || update.id || '');
  const mode = clean(update.SchoolSectionMode).toLowerCase();
  if (!clean(update.Id || update.id) || !normalized.Branches.some((row) => row.Id === id)) {
    throw Object.assign(new Error('Choose a configured branch.'), { status: 400 });
  }
  if (mode && !normalizeSchoolSectionMode(mode)) {
    throw Object.assign(new Error('Choose Primary/Nursery, Secondary or Mixed.'), { status: 400 });
  }
  normalized.Branches = normalized.Branches.map((row) => row.Id === id ? { ...row, SchoolSectionMode: mode } : row);
  return normalized;
}

export async function saveBranchSchoolSection(env, update, updatedBy = '') {
  const existing = await getDocument(env, 'settings', 'schoolStructure');
  const structure = withBranchSchoolSection(existing || {}, update);
  await patchDocumentFields(env, 'settings', 'schoolStructure', {
    Branches: structure.Branches, UpdatedAt: new Date().toISOString(), UpdatedBy: clean(updatedBy)
  }, existing?.__updateTime ? { updateTime: existing.__updateTime } : { exists: false });
  invalidateSchoolStructureCache();
  return structure;
}
