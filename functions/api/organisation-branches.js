import { batchCommitLiteralDocuments, getDocument } from '../lib/firestore.js';
import { requireStaffSession } from '../lib/staff-auth.js';
import { newBranchId, invalidateSchoolStructureCache, normalizeSchoolStructure } from '../lib/school-scope.js';
import { configuredStaffBranches } from '../lib/staff-branch-context.js';
import { branchLifecycle } from '../lib/branch-lifecycle.js';
import { checkBranchAdditions } from '../lib/branch-retirements.js';
import { readJsonBody } from '../lib/request-security.js';

export { branchLifecycle };

const fail = (message, status) => { throw Object.assign(new Error(message), { status }); };
const cleanName = name => name.trim().replace(/\s+/gu, ' ');

export function requireBranchOwner(user) {
  if (!['faith', 'organization'].includes(user.edition) || user.role !== 'Super Admin'
    || user.branchAccess !== 'all' || user.canSwitchBranches !== true
    || user.assignedBranchId || user.assignedBranchIds?.length) {
    fail('An organisation-wide Super Admin must create branches.', 403);
  }
  if (!user.subscriptionActive || user.subscriptionReadOnly) fail('An active subscription with write access is required.', 403);
}

function planBranches(branches, names) {
  const existing = new Map(branches.map(row => [cleanName(row.name).toLowerCase(), row]));
  const byId = new Map(branches.map(row => [row.id, row.name]));
  const seen = new Set();
  return names.map(input => {
    const name = cleanName(input);
    const id = newBranchId(name);
    const key = name.toLowerCase();
    if (!name || name.length > 160 || !id || !/[a-z0-9]/.test(id) || id === 'all' || /^__.*__$/.test(id) || /[\u0000-\u001f\u007f]/u.test(name)) {
      return { name, state:'invalid', issue:'Use up to 160 characters with a letter or number. Reserved names are unavailable.' };
    }
    if (existing.has(key)) return { ...existing.get(key), state:'existing' };
    if (seen.has(key)) return { name, state:'duplicate' };
    seen.add(key);
    if (byId.has(id)) return { name, state:'conflict', issue:'Shares a branch ID with “' + byId.get(id) + '”. Choose a different name.' };
    byId.set(id, name);
    return { id, name, state:'new' };
  });
}

export async function createBranches(env, username, names, preview = false, read = getDocument, commit = batchCommitLiteralDocuments) {
  if (!Array.isArray(names) || !names.length || names.length > 2000 || names.some(name => typeof name !== 'string')) {
    fail('Provide between 1 and 2,000 branch names.', 400);
  }
  if (typeof preview !== 'boolean') fail('Choose preview or save.', 400);
  for (let attempt = 0; attempt < 3; attempt++) {
    const structure = await read(env, 'settings', 'schoolStructure');
    if (structure && (!structure.__updateTime || (structure.Branches != null && !Array.isArray(structure.Branches)))) {
      fail('The saved branch list could not be verified. Reopen branch settings.', 409);
    }
    const current = normalizeSchoolStructure(structure || {});
    const branches = configuredStaffBranches(current);
    const items = planBranches(branches, names);
    const invalid = items.find(item => item.issue);
    if (invalid) {
      if (preview) return { items };
      fail(invalid.issue, invalid.state === 'conflict' ? 409 : 400);
    }
    const additions = items.filter(item => item.state === 'new').map(({ id, name }) => ({ id, name }));
    if (additions.length) await checkBranchAdditions(env,structure,additions.map(b=>({Id:b.id,Name:b.name})));
    const seed = structure?.Branches?.length ? [] : current.Branches;
    const values = [...seed, ...additions.map(({ id, name }) => ({ Id:id, Name:name }))];
    // Leave headroom below Firestore's 1 MiB document limit for metadata and field encoding.
    const projected = { ...structure, Branches:[...(structure?.Branches || []), ...values] };
    if (additions.length && !structure?.BranchPages && new TextEncoder().encode(JSON.stringify(projected)).length > 900 * 1024) {
      fail('This would exceed the branch directory storage budget. Shorten the names or import fewer branches.', 413);
    }
    if (preview) return { items };
    const result = { createdCount:additions.length, branches:[...branches, ...additions] };
    if (names.length === 1) result.branch = additions[0] || branches.find(row => row.id === items[0].id);
    if (!additions.length) return result;
    // One conditional append for the entire batch. Re-plan after a concurrent change.
    const write = {
      collectionPath: 'settings', documentId: 'schoolStructure',
      data: { UpdatedBy: username, UpdatedAt: new Date().toISOString() }, updateMask: ['UpdatedBy', 'UpdatedAt'],
      appendToArray: { fieldPath:'Branches', values },
      ...(structure ? { updateTime: structure.__updateTime } : { exists:false })
    };
    try {
      if (structure?.BranchPages || branches.length > 2000) {
        delete write.appendToArray;
        write.data.Branches = projected.Branches;
        write.updateMask.push('Branches');
        write.restoreJsonTypes = true;
      }
      await commit(env, [write]);
      invalidateSchoolStructureCache();
      return result;
    } catch (error) {
      if (error.code !== 'FIRESTORE_WRITE_CONFLICT') throw error;
    }
  }
  fail('Another administrator updated the branch list. Please try again.', 409);
}

export async function createBranch(env, username, input, read = getDocument, commit = batchCommitLiteralDocuments) {
  const { createdCount, branch, branches } = await createBranches(env, username, [input], false, read, commit);
  return { created:createdCount === 1, branch, branches };
}

export async function onRequestPost({ env, request }) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const user = await requireStaffSession(env, request);
    if (request.headers.get('Origin') !== new URL(request.url).origin || !request.headers.get('Content-Type')?.includes('application/json')) {
      fail('Open Manage branches on your organisation portal.', 403);
    }
    const input = await readJsonBody(request, { maxBytes: 1024 * 1024 });
    if (input?.action) {
      const result = await branchLifecycle(env,user,input);
      return Response.json({ ok:true, ...result }, { headers });
    }
    requireBranchOwner(user);
    const result = Array.isArray(input?.names)
      ? await createBranches(env, user.username, input.names, input.preview ?? fail('Choose preview or save.', 400))
      : await createBranch(env, user.username, input?.name);
    return Response.json({ ok: true, ...result }, { headers });
  } catch (error) {
    return Response.json({ ok: false, message: error.message }, { status: error.status || 500, headers });
  }
}
