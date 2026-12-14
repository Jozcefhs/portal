import { getDocument, listCollection } from './firestore.js';
import { canonicalSchoolBranchId, normalizeSchoolStructure } from './school-scope.js';

const key = name => String(name || '').normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
const conflict = message => { throw Object.assign(new Error(message),{status:409}); };

export async function retiredBranches(env, root, list = listCollection) {
  const ids = root?.InactiveBranchIds ?? [];
  if (!Array.isArray(ids)) conflict('The inactive branch directory could not be verified.');
  if (!ids.length) return [];
  const records = await list(env,'branchRetirements');
  const reserved = new Set(ids.map(String));
  if (ids.length !== records.length || records.some(row => !row.__updateTime || !reserved.delete(row.__id)
      || !['archived','deleted'].includes(row.State) || !row.Name || (row.State==='archived' && !row.Branch))) {
    conflict('The inactive branch directory has changed. Reload before continuing.');
  }
  return records;
}

// Check the small reservation field directly for scoped requests. Cached menus
// may still show an old branch on another worker for a short time.
export async function inactiveBranchIds(env, candidates, read=getDocument) {
  if (!candidates.some(id=>id && !['main','all'].includes(canonicalSchoolBranchId(id)))) return [];
  const root=await read(env,'settings','schoolStructure',{select:['InactiveBranchIds']});
  return (root?.InactiveBranchIds || []).map(String);
}

export async function checkDesktopBranches(env, action, body, read=getDocument) {
  // An unrestricted computer needs to be able to refresh a stale profile.
  const ids=new Set();
  function collect(row) {
    if (!row || typeof row!=='object') return;
    if (Array.isArray(row)) return row.forEach(collect);
    for (const [field,value] of Object.entries(row)) {
      if (/branchid$/i.test(field) && typeof value==='string') ids.add(value);
      else if (/scopepath$/i.test(field) && typeof value==='string') {
        const match=value.match(/^\/?(?:organisationBranches|schoolBranches)\/([^/]+)/i);
        if (match) ids.add(match[1]);
      } else collect(value);
    }
  }
  if(action==='getSchoolProfile') ids.add(body.DeviceBranchId);
  else collect(body);
  const inactive=new Set(await inactiveBranchIds(env,[...ids],read));
  if([...ids].some(id=>id && inactive.has(canonicalSchoolBranchId(id)))) {
    conflict('This branch is inactive. Reload the online profile or contact your organisation administrator.');
  }
}

// All writers, including old desktop clients, must respect retired IDs and wire aliases.
// Do not conflate existing branches with the same display name in different regions.
export async function checkBranchAdditions(env, root, next, list = listCollection) {
  if (!root?.InactiveBranchIds?.length) return;
  const previous = new Map(normalizeSchoolStructure(root).Branches.map(b=>[b.Id,key(b.Name)]));
  const changes = next.filter(b=>previous.get(b.Id)!==key(b.Name));
  if (!changes.length) return;
  const records = await retiredBranches(env,root,list);
  const names = new Set(records.flatMap(row=>[key(row.Name),key(row.DesktopName)]));
  const ids = new Set(root.InactiveBranchIds.map(String));
  if (changes.some(b=>ids.has(canonicalSchoolBranchId(b.Id)) || names.has(key(b.Name)))) {
    conflict('This branch was archived or retired. Reload the online profile. Restore archived branches in Manage branches or use a different name and code.');
  }
}
