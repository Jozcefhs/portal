import { batchCommitLiteralDocuments, getDocument } from '../lib/firestore.js';
import { requireStaffSession } from '../lib/staff-auth.js';
import { canonicalSchoolBranchId, invalidateSchoolStructureCache, normalizeSchoolStructure } from '../lib/school-scope.js';
import { configuredStaffBranches } from '../lib/staff-branch-context.js';
import { readJsonBody } from '../lib/request-security.js';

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

export async function createBranch(env, username, input, read = getDocument, commit = batchCommitLiteralDocuments) {
  if (typeof input !== 'string') fail('Enter a branch name.', 400);
  const Name = cleanName(input);
  const Id = canonicalSchoolBranchId(Name, '');
  if (!Name || Name.length > 160 || !Id || !/[a-z0-9]/.test(Id) || Id === 'all' || /^__.*__$/.test(Id)) {
    fail('Choose a unique branch name of up to 160 characters containing a letter or number.', 400);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const structure = await read(env, 'settings', 'schoolStructure');
    if (structure && (!structure.__updateTime || (structure.Branches != null && !Array.isArray(structure.Branches)))) {
      fail('The saved branch list could not be verified. Reopen branch settings.', 409);
    }
    const current = normalizeSchoolStructure(structure || {});
    const branches = configuredStaffBranches(current);
    const matchingName = branches.find(row => cleanName(row.name).toLowerCase() === Name.toLowerCase());
    if (matchingName) return { created: false, branch: matchingName, branches };
    if (branches.some(row => row.id === Id)) fail('That name would reuse an existing branch ID. Choose a different name.', 409);
    const branch = { Id, Name };
    const seed = structure?.Branches?.length ? [] : current.Branches;
    const write = {
      collectionPath: 'settings', documentId: 'schoolStructure',
      data: { UpdatedBy: username, UpdatedAt: new Date().toISOString() }, updateMask: ['UpdatedBy', 'UpdatedAt'],
      appendToArray: { fieldPath: 'Branches', values: [...seed, branch] },
      ...(structure ? { updateTime: structure.__updateTime } : { exists: false })
    };
    try {
      await commit(env, [write]);
      invalidateSchoolStructureCache();
      return { created: true, branch: { id: Id, name: Name }, branches: [...branches, { id: Id, name: Name }] };
    } catch (error) {
      if (error.code !== 'FIRESTORE_WRITE_CONFLICT') throw error;
    }
  }
  fail('Another administrator just updated the branch list. Try adding the branch again.', 409);
}

export async function onRequestPost({ env, request }) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const user = await requireStaffSession(env, request);
    requireBranchOwner(user);
    if (request.headers.get('Origin') !== new URL(request.url).origin || !request.headers.get('Content-Type')?.includes('application/json')) {
      fail('Open Manage branches on your organisation portal.', 403);
    }
    const input = await readJsonBody(request, { maxBytes: 2048 });
    const result = await createBranch(env, user.username, input?.name);
    return Response.json({ ok: true, ...result }, { headers });
  } catch (error) {
    return Response.json({ ok: false, message: error.message }, { status: error.status || 500, headers });
  }
}
