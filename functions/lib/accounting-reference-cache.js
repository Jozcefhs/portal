import { listCollection } from './firestore.js';

const REFERENCE_CACHE_MS = 60 * 1000;
let chartCache = null;

function clean(value) {
  return String(value ?? '').trim();
}

function environmentKey(env = {}) {
  return [
    clean(env.FIREBASE_PROJECT_ID),
    clean(env.DYNAMAX_WORKSPACE_ID),
    clean(env.ORGANISATION_EDITION || env.ORGANIZATION_EDITION)
  ].join('|');
}

const settingKeys = {
  chartOfAccounts: row => row.Code || row.__id,
  accountingPeriods: row => row.PeriodId || row.__id,
  accountingApprovalLimits: row => [row.Role, row.TransactionType].join('|'),
  accountingCloseChecklist: row => row.ChecklistId || row.__id
};

export function accountingSettingPath(collection, branchId) {
  if (!Object.hasOwn(settingKeys, collection)) throw new Error('Unknown accounting setting.');
  const branch = clean(branchId).toLowerCase();
  if (!branch || branch === 'all') return collection;
  const key = Array.from(new TextEncoder().encode(branch), byte => byte.toString(16).padStart(2, '0')).join('');
  return 'accountingBranchSettings/' + key + '/' + collection;
}

export async function accountingSettingRows(env, collection, branchId, options, read = listCollection) {
  const path = accountingSettingPath(collection, branchId);
  if (path === collection) return read(env, collection, options);
  const [defaults, overrides] = await Promise.all([read(env, collection, options), read(env, path, options)]);
  const key = row => clean(settingKeys[collection](row)).toLowerCase();
  const replaced = new Set(overrides.map(key));
  return defaults.filter(row => !replaced.has(key(row))).map(row => {
    if (collection !== 'accountingCloseChecklist') return row;
    // A completion records work performed for one set of books.
    return { ...row, Status: 'Pending', CompletedBy: '', CompletedAt: '', Notes: '' };
  }).concat(overrides);
}

export async function getAccountingChartRows(env, options = {}) {
  const key = environmentKey(env) + "|" + clean(options.branchId).toLowerCase();
  const now = Date.now();
  if (!options.fresh && chartCache?.key === key && chartCache.expiresAt > now) {
    return chartCache.rows;
  }
  const rows = await accountingSettingRows(env, 'chartOfAccounts', options.branchId);
  chartCache = { key, rows, expiresAt: now + REFERENCE_CACHE_MS };
  return rows;
}

export function primeAccountingChartRows(env, rows) {
  chartCache = {
    key: environmentKey(env) + "|",
    rows: Array.isArray(rows) ? rows : [],
    expiresAt: Date.now() + REFERENCE_CACHE_MS
  };
}

export function invalidateAccountingChartRows() {
  chartCache = null;
}

export { REFERENCE_CACHE_MS };
