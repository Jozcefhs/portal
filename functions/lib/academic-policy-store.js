import { createDocumentIfAbsent, getDocument, getDocuments, upsertDocument } from './firestore.js';
import {
  academicPolicyAssignmentId,
  academicPolicyScopeChain,
  academicPolicyIssues,
  academicPolicyRevisionInheritanceMode,
  applyAcademicPolicyOverrides,
  assertAcademicPolicyActivatable,
  defaultAcademicPolicy,
  deriveAcademicPolicyOverrides,
  normalizeAcademicPolicy,
  normalizeAcademicPolicyPeriod,
  normalizeAcademicPolicyScope,
  resolveAcademicPolicyChain
} from './academic-policy.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();

export const ACADEMIC_POLICY_ASSIGNMENTS_COLLECTION = 'academicPolicyAssignments';
export const ACADEMIC_POLICY_REVISIONS_COLLECTION = 'academicPolicyRevisions';

function sameScope(left = {}, right = {}) {
  const a = normalizeAcademicPolicyScope(left);
  const b = normalizeAcademicPolicyScope(right);
  return a.Type === b.Type && a.Id === b.Id && a.BranchId === b.BranchId;
}

function actorName(actor = {}) {
  return clean(actor.displayName || actor.DisplayName || actor.username || actor.Username || actor.UpdatedBy) || 'Administrator';
}

function requestedInheritanceMode(scope = {}, requested = '', fallback = 'inherit') {
  if (normalizeAcademicPolicyScope(scope).Type === 'organisation') return 'independent';
  const mode = lower(requested);
  if (mode === 'independent' || mode === 'inherit') return mode;
  return fallback === 'independent' ? 'independent' : 'inherit';
}

export async function loadAcademicPolicyAssignment(env, scopeValue = {}, periodValue = {}) {
  const id = academicPolicyAssignmentId(scopeValue, periodValue);
  return getDocument(env, ACADEMIC_POLICY_ASSIGNMENTS_COLLECTION, id);
}

// Look only at direct assignments in this branch and period. Nursery can inherit
// Primary's policy without having an active assignment of its own.
export async function findOpeningPolicyChain(env, defaultChain, branchId, period) {
  const branch = academicPolicyScopeChain({ BranchId: branchId });
  const chains = defaultChain.at(-1).Type === 'organisation' ? [defaultChain, branch] : [branch];
  for (const SectionId of ['primary', 'secondary', 'nursery']) {
    chains.push(academicPolicyScopeChain({ BranchId: branchId, SectionId }));
  }
  const ids = chains.map(chain => academicPolicyAssignmentId(chain.at(-1), period));
  const assignments = await getDocuments(env, ACADEMIC_POLICY_ASSIGNMENTS_COLLECTION, ids);
  const active = assignments.findIndex(row => row?.ActiveRevisionId);
  return active >= 0 ? chains[active] : defaultChain;
}

export async function loadAcademicPolicyRevision(env, revisionId) {
  const id = clean(revisionId);
  if (!id) return null;
  return getDocument(env, ACADEMIC_POLICY_REVISIONS_COLLECTION, id);
}

async function activeScopeEntry(env, scope, period) {
  const assignment = await loadAcademicPolicyAssignment(env, scope, period);
  const revision = await loadAcademicPolicyRevision(env, assignment?.ActiveRevisionId);
  return { scope, assignment, revision };
}

// One classroom can share every ancestor policy while retaining subject overrides.
export async function loadActivePolicyEntries(env, scopes, period) {
  const byId = new Map(scopes.map(scope => [academicPolicyAssignmentId(scope, period), scope]));
  const ids = [...byId.keys()];
  const assignments = await getDocuments(env, ACADEMIC_POLICY_ASSIGNMENTS_COLLECTION, ids);
  const revisionIds = [...new Set(assignments.map(row => row?.ActiveRevisionId).filter(Boolean))];
  const revisions = await getDocuments(env, ACADEMIC_POLICY_REVISIONS_COLLECTION, revisionIds);
  const byRevision = new Map(revisionIds.map((id, index) => [id, revisions[index]]));
  return new Map(ids.map((id, index) => {
    const assignment = assignments[index], revision = byRevision.get(assignment?.ActiveRevisionId);
    if (assignment?.ActiveRevisionId && !revision) throw new Error('An active assessment policy revision is unavailable.');
    return [id, {scope: byId.get(id), assignment, revision}];
  }));
}

export async function loadAcademicPolicyView(env, {
  scope: scopeValue = {},
  scopeChain = [],
  period: periodValue = {},
  activeEntries: prefetchedEntries
} = {}) {
  const scope = normalizeAcademicPolicyScope(scopeValue);
  const period = normalizeAcademicPolicyPeriod(periodValue);
  const chain = (Array.isArray(scopeChain) && scopeChain.length ? scopeChain : [scope])
    .map(normalizeAcademicPolicyScope);
  if (!chain.some((candidate) => sameScope(candidate, scope))) {
    const error = new Error('The selected academic policy scope is outside the requested inheritance chain.');
    error.status = 400;
    throw error;
  }
  const targetIndex = chain.findIndex((candidate) => sameScope(candidate, scope));
  const applicableChain = chain.slice(0, targetIndex + 1);
  const entries = [];
  for (const candidate of applicableChain) {
    entries.push(prefetchedEntries ? prefetchedEntries.get(academicPolicyAssignmentId(candidate, period)) : await activeScopeEntry(env, candidate, period));
  }
  const targetEntry = entries.at(-1);
  const draftRevision = prefetchedEntries ? null : await loadAcademicPolicyRevision(env, targetEntry?.assignment?.DraftRevisionId);
  const inheritedEntries = entries.slice(0, -1).filter((entry) => entry.revision);
  const inheritedRevisions = inheritedEntries.map((entry) => entry.revision);
  const inheritedPolicy = resolveAcademicPolicyChain(inheritedRevisions);
  const activeInheritanceMode = requestedInheritanceMode(
    scope,
    academicPolicyRevisionInheritanceMode(targetEntry?.revision || {}),
    'inherit'
  );
  const activeBasePolicy = activeInheritanceMode === 'independent'
    ? defaultAcademicPolicy()
    : inheritedPolicy;
  const activePolicy = targetEntry?.revision
    ? applyAcademicPolicyOverrides(activeBasePolicy, targetEntry.revision.Overrides || {})
    : inheritedPolicy;
  const draftInheritanceMode = draftRevision
    ? requestedInheritanceMode(scope, academicPolicyRevisionInheritanceMode(draftRevision), activeInheritanceMode)
    : activeInheritanceMode;
  const draftBasePolicy = draftInheritanceMode === 'independent'
    ? defaultAcademicPolicy()
    : inheritedPolicy;
  const draftPolicy = draftRevision
    ? applyAcademicPolicyOverrides(draftBasePolicy, draftRevision.Overrides || {})
    : activePolicy;
  const draftIssues = academicPolicyIssues(draftPolicy, { forActivation: true });
  const activeEntries = entries.filter((entry) => entry.revision);
  const lastIndependentIndex = activeEntries.findLastIndex((entry) => (
    academicPolicyRevisionInheritanceMode(entry.revision) === 'independent'
  ));
  const effectiveSourceEntries = lastIndependentIndex >= 0
    ? activeEntries.slice(lastIndependentIndex)
    : activeEntries;
  return {
    Scope: scope,
    Period: period,
    AssignmentId: academicPolicyAssignmentId(scope, period),
    RevisionToken: targetEntry?.assignment ? clean(targetEntry.assignment.__updateTime) : 'absent',
    InheritedPolicy: inheritedPolicy,
    ActivePolicy: activePolicy,
    Policy: draftPolicy,
    DraftOverrides: draftRevision?.Overrides || {},
    InheritanceMode: draftInheritanceMode,
    ActiveInheritanceMode: activeInheritanceMode,
    ActiveRevisionId: clean(targetEntry?.assignment?.ActiveRevisionId),
    DraftRevisionId: clean(targetEntry?.assignment?.DraftRevisionId),
    ActiveRevision: targetEntry?.revision || null,
    DraftRevision: draftRevision || null,
    ActivationIssues: draftIssues,
    CanActivate: Boolean(draftRevision) && draftIssues.length === 0,
    Sources: effectiveSourceEntries.map((entry) => ({
      Scope: entry.scope,
      RevisionId: clean(entry.revision?.RevisionId || entry.assignment?.ActiveRevisionId),
      InheritanceMode: academicPolicyRevisionInheritanceMode(entry.revision)
    }))
  };
}

function revisionId(assignmentId) {
  const suffix = globalThis.crypto.randomUUID();
  return `${assignmentId}__revision__${suffix}`;
}

function assertPolicyRevision(view, expectedRevision, expectedDraftRevisionId) {
  if (!clean(expectedRevision) || !view.RevisionToken) {
    throw Object.assign(new Error('Load the academic policy before saving or changing it.'), { status: 428, code: 'ACADEMIC_POLICY_REVISION_REQUIRED' });
  }
  if (expectedRevision !== view.RevisionToken
      || (expectedDraftRevisionId !== undefined && expectedDraftRevisionId !== view.DraftRevisionId)) {
    throw Object.assign(new Error('This academic policy changed. Reload and review it before trying again.'), { status: 409, code: 'ACADEMIC_POLICY_CONFLICT' });
  }
}

async function writePolicyAssignment(env, view, data) {
  const condition = view.RevisionToken === 'absent' ? { exists: false } : { updateTime: view.RevisionToken };
  try {
    await upsertDocument(env, ACADEMIC_POLICY_ASSIGNMENTS_COLLECTION, view.AssignmentId, data, condition);
  } catch (error) {
    if ([409, 412].includes(Number(error?.status))) {
      throw Object.assign(new Error('This academic policy changed. Reload and review it before trying again.'), { status: 409, code: 'ACADEMIC_POLICY_CONFLICT' });
    }
    throw error;
  }
}

export async function saveAcademicPolicyDraft(env, {
  scope,
  scopeChain,
  period,
  policy,
  sectionRuleChanges,
  inheritanceMode = '',
  expectedRevision,
  actor = {}
} = {}) {
  const view = await loadAcademicPolicyView(env, { scope, scopeChain, period });
  assertPolicyRevision(view, expectedRevision);
  const submitted = normalizeAcademicPolicy(policy);
  const section = view.Scope.Type === 'section';
  const mode = section ? 'inherit' : requestedInheritanceMode(view.Scope, inheritanceMode, view.InheritanceMode);
  const basePolicy = mode === 'independent' ? defaultAcademicPolicy() : view.InheritedPolicy;
  const differences = deriveAcademicPolicyOverrides(basePolicy, submitted);
  let overrides = differences;
  if (section) {
    // Earlier editors submit assessment fields only. Keep any saved section rules on those edits.
    const currentRevision = view.DraftRevision || view.ActiveRevision;
    overrides = { ...currentRevision?.Overrides, Assessment: submitted.Assessment, MidTerm: submitted.MidTerm };
    for (const group of ['ResultAccess', 'Position', 'Promotion', 'Cumulative']) {
      if (!Array.isArray(sectionRuleChanges) || !sectionRuleChanges.includes(group)) continue;
      if (differences[group]) overrides[group] = differences[group];
      else delete overrides[group];
    }
  }
  const issues = academicPolicyIssues(applyAcademicPolicyOverrides(basePolicy, overrides), { forActivation: true });
  const id = revisionId(view.AssignmentId);
  const now = new Date().toISOString();
  const revision = {
    RevisionId: id,
    AssignmentId: view.AssignmentId,
    Scope: view.Scope,
    Period: view.Period,
    InheritanceMode: mode,
    Overrides: overrides,
    ActivationIssues: issues,
    CreatedAt: now,
    CreatedBy: actorName(actor)
  };
  const created = await createDocumentIfAbsent(env, ACADEMIC_POLICY_REVISIONS_COLLECTION, id, revision);
  if (!created.created) {
    const error = new Error('Could not allocate a unique academic policy revision. Try saving again.');
    error.status = 409;
    throw error;
  }
  await writePolicyAssignment(env, view, {
    AssignmentId: view.AssignmentId,
    Scope: view.Scope,
    Period: view.Period,
    ActiveRevisionId: view.ActiveRevisionId,
    DraftRevisionId: id,
    UpdatedAt: now,
    UpdatedBy: actorName(actor)
  });
  return loadAcademicPolicyView(env, { scope, scopeChain, period });
}

export async function activateAcademicPolicyDraft(env, {
  scope,
  scopeChain,
  period,
  expectedRevision,
  expectedDraftRevisionId,
  actor = {}
} = {}) {
  const view = await loadAcademicPolicyView(env, { scope, scopeChain, period });
  assertPolicyRevision(view, expectedRevision, expectedDraftRevisionId);
  if (!clean(expectedDraftRevisionId)) {
    throw Object.assign(new Error('Reload and review the saved draft before activating it.'), { status: 428, code: 'ACADEMIC_POLICY_REVISION_REQUIRED' });
  }
  if (!view.DraftRevision) {
    const error = new Error('Save an academic policy draft before activating it.');
    error.status = 409;
    throw error;
  }
  assertAcademicPolicyActivatable(view.Policy);
  const now = new Date().toISOString();
  await writePolicyAssignment(env, view, {
    AssignmentId: view.AssignmentId,
    Scope: view.Scope,
    Period: view.Period,
    ActiveRevisionId: view.DraftRevisionId,
    DraftRevisionId: '',
    ActiveAt: now,
    ActiveBy: actorName(actor),
    UpdatedAt: now,
    UpdatedBy: actorName(actor)
  });
  return loadAcademicPolicyView(env, { scope, scopeChain, period });
}

export async function inheritAcademicPolicyAtScope(env, {
  scope,
  scopeChain,
  period,
  expectedRevision,
  actor = {}
} = {}) {
  const view = await loadAcademicPolicyView(env, { scope, scopeChain, period });
  assertPolicyRevision(view, expectedRevision);
  if (view.Scope.Type === 'organisation') {
    const error = new Error('The organisation academic policy cannot inherit from a higher scope.');
    error.status = 400;
    throw error;
  }
  const now = new Date().toISOString();
  await writePolicyAssignment(env, view, {
    AssignmentId: view.AssignmentId,
    Scope: view.Scope,
    Period: view.Period,
    ActiveRevisionId: '',
    DraftRevisionId: '',
    ResetAt: now,
    ResetBy: actorName(actor),
    UpdatedAt: now,
    UpdatedBy: actorName(actor)
  });
  return loadAcademicPolicyView(env, { scope, scopeChain, period });
}
