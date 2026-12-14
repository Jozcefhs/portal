import * as staffBranchAccess from '../../functions/lib/staff-branch-access.js';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { normalizeRecoveryEmail } from '../../functions/lib/staff-password-recovery.js';
import { resolveStaffAssignmentBranch, staffAssignmentActor } from '../../functions/lib/staff-branch-context.js';
import { actorBranchScope, branchRecordVisible } from '../../functions/lib/branch-scope.js';
import { staffRoleAllowedForEdition, normalizeOrganizationEdition } from '../../functions/lib/organization-config.js';

const read = (path) => fs.readFile(new URL(`../../${path}`, import.meta.url), 'utf8');
const unmodule = (source) => source.replace(/^import[\s\S]*?from ['"][^'"]+['"];\r?$/gm, '').replace(/^export /gm, '');
const integrity = await read('functions/lib/staff-account-integrity.js');
const staff = await read('functions/api/staff-users.js');
function harness(users = []) {
  let revision = 0;
  const docs = new Map(users.map((row) => [`staffUsers/${row.__id || row.Username}`, { ...row, __updateTime: `v${++revision}` }]));
  const clone = (value) => value == null ? value : structuredClone(value);
  const batches = [];
  const database = {
    getDocument: async (_env, path, id) => clone(docs.get(`${path}/${id}`) || null),
    listCollection: async (_env, path) => [...docs].filter(([key]) => key.startsWith(`${path}/`))
      .map(([key, row]) => ({ ...clone(row), __id: key.slice(path.length + 1) })),
    batchCommitLiteralDocuments: async (_env, writes) => {
      for (const write of writes) {
        const stored = docs.get(`${write.collectionPath}/${write.documentId}`);
        if ((write.exists === false && stored) || (write.updateTime && stored?.__updateTime !== write.updateTime)) {
          throw Object.assign(new Error('Synthetic concurrent write'), { status: 412 });
        }
      }
      batches.push(clone(writes));
      for (const write of writes) {
        const key = `${write.collectionPath}/${write.documentId}`;
        if (write.operation === 'delete') docs.delete(key);
        else docs.set(key, { ...clone(write.data), __updateTime: `v${++revision}` });
      }
    },
    upsertDocument: async (env, collectionPath, documentId, data, options = {}) => {
      if (collectionPath !== 'staffUsers') return;
      await database.batchCommitLiteralDocuments(env, [{ collectionPath, documentId, data, ...options }]);
    },
  };
  const common = { crypto, Date, console, normalizeRecoveryEmail, ...database };
  const core = vm.createContext(common);
  vm.runInContext(unmodule(integrity), core);
  const context = vm.createContext({
    ...common, ...staffBranchAccess,
    ...Object.fromEntries(['assertStaffAccountFinalState', 'beginStaffAccountChange', 'commitStaffAccountChanges',
      'resolveStaffAccountTarget', 'staffAccountCondition', 'staffAccountWrite'].map((name) => [name, core[name]])),
    WEB_SECTION_KEYS: [], EXTERNAL_AUDITOR_ROLE: 'External Auditor', resolveStaffAssignmentBranch,
    staffAssignmentActor, actorBranchScope, branchRecordVisible, staffRoleAllowedForEdition, normalizeOrganizationEdition,
    staffRecordMatchesEdition: (row, actor) => !row.OrganisationEdition || row.OrganisationEdition === actor.edition,
    filterSectionsForFeatures: value => value, accountingCodeAllowedForEdition: () => true,
    canEditRequisitions: () => false, requisitionEditGrant: () => false,
    requisitionEditPermissionAuditWrite: () => null,
    formatPersonName: row => row.DisplayName || row.Username || 'Fixture User',
    staffAccountsForSubscription: value => value,
    enforceSubscriptionUserLimit: async () => {}, assertSubscriptionSeatAvailable: () => {},
    loadSubscriptionUserLimit: async () => 1000,
    hashStaffPassword: async () => ({ PasswordHash: 'synthetic-hash' }),
    getSchoolStructure: async () => ({ Branches: [{ Id: 'main' }, { Id: 'east' }] }),
    loadOrganizationNameProfile: async () => ({}),
  });
  vm.runInContext(unmodule(staff), context);
  return { core, context, docs, batches, database };
}
const admin = (username, edition = 'school') => ({ __id: username, Username: username, Role: 'Super Admin', Active: true, OrganisationEdition: edition });
const actor = (edition = 'school') => ({ username: 'owner', role: 'Super Admin', edition, canSwitchBranches: true });

export { harness, admin, actor };
