import { modulePermissionRole } from '../lib/module-authority.js';
import { securityAuditDisplayLabels } from '../lib/security-audit-labels.js';
import { requireFirestoreEnv } from '../lib/firestore.js';
import { branchRecordVisible } from '../lib/branch-scope.js';
import { requireStaffSession } from '../lib/staff-auth.js';
import { loadAggregatedSecurityAudit } from '../lib/security-audit.js';
import { readJsonBody } from '../lib/request-security.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();

function ensureAuditAccess(user) {
  if (modulePermissionRole(user, 'securityAudit') === 'Super Admin' || (user.allowedSections || []).includes('securityAudit')) return;
  const error = new Error('Your role is not permitted to view the security audit log.');
  error.status = 403;
  throw error;
}

export function securityAuditDateRange(body = {}) {
  const fromDate = clean(body.fromDate), toDate = clean(body.toDate);
  const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T00:00:00Z'))
    && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
  if (!valid(fromDate) || !valid(toDate) || fromDate > toDate) {
    throw Object.assign(new Error('Choose a valid audit date range before loading records.'), { status: 400 });
  }
  return { fromDate, toDate };
}

function uniqueOptions(rows, getter) {
  return [...new Set(rows.map(getter).map(clean).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function includesValue(rowValue, wanted) {
  return !clean(wanted) || lower(rowValue) === lower(wanted);
}

function matchesUser(row, wanted) {
  if (!clean(wanted)) return true;
  const value = lower(wanted);
  return [row.ActorUsername, row.Actor, row.Subject, row.SubjectDisplay].some((entry) => lower(entry) === value);
}

function filterRows(rows, body) {
  const search = lower(body.search);
  return rows.filter((row) => includesValue(row.Action, body.actionFilter)
    && (!clean(body.actorAccount) || lower(row.ActorUsername) === lower(body.actorAccount))
    && matchesUser(row, body.user)
    && includesValue(row.Module, body.module)
    && includesValue(row.Outcome, body.outcome)
    && includesValue(row.SourcePlatform, body.source)
    && includesValue(row.BranchId, body.branchId)
    && (!search || [
      row.Action, row.Module, row.Actor, row.ActorUsername, row.Subject,
      row.EntityType, row.EntityId, row.BranchId, row.Summary, row.Details, row.Route,
      row.SubjectDisplay, row.EntityDisplay, row.BranchDisplay, row.DetailsDisplay,
      row.RequestId, ...(row.Changes || []).map(change => change.StudentRef)
    ].some((value) => lower(value).includes(search))));
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    requireFirestoreEnv(env);
    const user = await requireStaffSession(env, request);
    const body = await readJsonBody(request, { maxBytes: 24 * 1024 });
    const action = lower(body.action || 'list');
    ensureAuditAccess(user);
    if (action === 'print') {
      return Response.json({ ok: true, message: 'Security audit print view prepared.' }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action !== 'list') {
      const error = new Error('Unknown security-audit action.');
      error.status = 400;
      throw error;
    }
    return Response.json(await securityAuditList(env, user, body), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ ok: false, message: error.message || String(error) }, {
      status: error.status || 500,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
}

export async function securityAuditList(env, user, body) {
  ensureAuditAccess(user);
    const { fromDate, toDate } = securityAuditDateRange(body);
    const paged = body.paged === true;
    const aggregate = await loadAggregatedSecurityAudit(env, { fromDate, toDate, perSourceLimit: 300,
      paged, batchCursor: body.batchCursor });
    const visible = await securityAuditDisplayLabels(env, aggregate.rows.filter((row) => branchRecordVisible(row, user)
      && (!row.SchoolSection && !['academicManagementAudit','portalCbtAudit'].includes(row.SourceCollection) || !user.schoolSectionAccess
        || lower(user.schoolSectionAccess) === 'all' || lower(user.schoolSectionAccess) === lower(row.SchoolSection))));
    const facets = {
      actions: uniqueOptions(visible, (row) => row.Action),
      users: uniqueOptions(visible.flatMap((row) => [
        { value: row.ActorUsername || row.Actor },
        { value: row.SubjectDisplay || row.Subject }
      ]), (row) => row.value),
      modules: uniqueOptions(visible, (row) => row.Module),
      outcomes: uniqueOptions(visible, (row) => row.Outcome),
      sources: uniqueOptions(visible, (row) => row.SourcePlatform),
      branches: uniqueOptions(visible, (row) => row.BranchId)
    };
    const filtered = filterRows(visible, body);
    const limit = Math.min(1500, Math.max(50, Number(body.limit || 1000) || 1000));
    return {
      ok: true,
      fromDate,
      toDate,
      rows: paged ? filtered : filtered.slice(0, limit),
      totalMatches: filtered.length,
      truncated: paged ? !aggregate.done : filtered.length > limit,
      ...(paged ? { paged: true, done: aggregate.done, nextCursor: aggregate.nextCursor,
        readTime: aggregate.readTime, scanned: aggregate.scanned } : {}),
      warnings: aggregate.warnings,
      facets
    };
}
