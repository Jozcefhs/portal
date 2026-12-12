import { requiredDeploymentIdentity } from '../lib/deployment-identity.js';
import { requireFirestoreEnv } from '../lib/firestore.js';
import {
  academicPolicyScopeChain,
  normalizeAcademicPolicyPeriod,
  normalizeAcademicPolicyScope
} from '../lib/academic-policy.js';
import {
  activateAcademicPolicyDraft,
  findOpeningPolicyChain,
  inheritAcademicPolicyAtScope,
  loadAcademicPolicyView,
  saveAcademicPolicyDraft
} from '../lib/academic-policy-store.js';
import { assertConfiguredProfileBranch } from '../lib/branch-profile-settings.js';
import { finishRequestMetric, startRequestMetric } from '../lib/request-metrics.js';
import { readJsonBody } from '../lib/request-security.js';
import { requireSetupAdministrator, resolveSetupSettingsAccess } from '../lib/setup-auth.js';

const clean = (value) => String(value ?? '').trim();

function schoolOnly(env) {
  const deployment = requiredDeploymentIdentity(env);
  if (deployment.edition !== 'school') {
    const error = new Error('Academic policy settings are available only in the School edition.');
    error.status = 404;
    throw error;
  }
  return deployment;
}

async function requestScope(env, body = {}) {
  const settingsScope = clean(body.SettingsScope || body.settingsScope || body.Scope?.Type).toLowerCase();
  if (!['', 'organisation', 'organization', 'branch'].includes(settingsScope)) {
    const error = new Error('The first academic-policy release supports organisation and branch scopes.');
    error.status = 400;
    throw error;
  }
  const section = clean(body.PolicySection).toLowerCase();
  if (section && (settingsScope !== 'branch' || !['nursery', 'primary', 'secondary'].includes(section))) {
    throw Object.assign(new Error('Select a branch and choose Nursery, Primary or Secondary.'), { status: 400 });
  }
  if (settingsScope === 'branch') {
    const branch = await assertConfiguredProfileBranch(env, body.BranchId || body.branchId || body.Scope?.Id);
    const scopeChain = academicPolicyScopeChain({ BranchId: branch.id, SectionId: section });
    return { scope: scopeChain.at(-1), scopeChain };
  }
  return {
    scope: normalizeAcademicPolicyScope({ Type: 'organisation' }),
    scopeChain: academicPolicyScopeChain()
  };
}

function responseView(view = {}) {
  return {
    Scope: view.Scope,
    Period: view.Period,
    AssignmentId: view.AssignmentId,
    RevisionToken: view.RevisionToken,
    InheritedPolicy: view.InheritedPolicy,
    ActivePolicy: view.ActivePolicy,
    Policy: view.Policy,
    ActiveRevisionId: view.ActiveRevisionId,
    DraftRevisionId: view.DraftRevisionId,
    InheritanceMode: view.InheritanceMode,
    ActiveInheritanceMode: view.ActiveInheritanceMode,
    ActivationIssues: view.ActivationIssues,
    CanActivate: view.CanActivate,
    Sources: view.Sources
  };
}

export async function onRequestPost(context) {
  const metric = startRequestMetric(context.request, '/api/academic-policy');
  let action = 'load';
  try {
    const { request, env } = context;
    schoolOnly(env);
    const body = await readJsonBody(request, { maxBytes: 512 * 1024 });
    const actor = await requireSetupAdministrator(env, request, body.password, 'academics');
    const settingsAccess = resolveSetupSettingsAccess(
      actor,
      body.SettingsScope || body.settingsScope || body.Scope?.Type,
      body.BranchId || body.branchId || body.Scope?.Id
    );
    requireFirestoreEnv(env);
    action = clean(body.action || body.Action || 'load').toLowerCase();
    const { scope, scopeChain } = await requestScope(env, {
      ...body,
      SettingsScope: settingsAccess.scope,
      BranchId: settingsAccess.branchId
    });
    const period = normalizeAcademicPolicyPeriod({
      Session: body.Session || body.AcademicSession,
      Term: body.Term
    });
    let view;
    let message = 'Academic policy loaded.';
    if (action === 'save' || action === 'savedraft') {
      view = await saveAcademicPolicyDraft(env, {
        scope,
        scopeChain,
        period,
        policy: body.policy || body.Policy,
        sectionRuleChanges: body.SectionRuleChanges,
        inheritanceMode: body.InheritanceMode || body.inheritanceMode,
        expectedRevision: body.RevisionToken,
        actor
      });
      message = view.CanActivate
        ? 'Academic policy draft saved and ready for activation.'
        : 'Academic policy draft saved. Resolve the listed requirements before activation.';
    } else if (action === 'activate') {
      view = await activateAcademicPolicyDraft(env, { scope, scopeChain, period, actor,
        expectedRevision: body.RevisionToken, expectedDraftRevisionId: body.DraftRevisionId });
      message = 'Academic policy activated for the selected scope, session and term.';
    } else if (action === 'inherit' || action === 'reset') {
      view = await inheritAcademicPolicyAtScope(env, { scope, scopeChain, period, actor, expectedRevision: body.RevisionToken });
      message = scope.Type === 'section' && scope.Id === 'nursery' ? 'Nursery now uses the Primary assessment policy for this period.'
        : scope.Type === 'section' ? 'This section now uses the branch default for this period.'
        : 'This branch now inherits the organisation academic policy for the selected period.';
    } else if (action === 'load') {
      let openingChain = scopeChain;
      if (body.PreferActive === true && scope.Type !== 'section') {
        const branchId = scope.Type === 'branch' ? scope.Id : clean(body.DiscoveryBranchId);
        if (branchId) {
          const branch = scope.Type === 'branch' ? branchId : (await assertConfiguredProfileBranch(env, branchId)).id;
          openingChain = await findOpeningPolicyChain(env, scopeChain, branch, period);
        }
      }
      view = await loadAcademicPolicyView(env, { scope: openingChain.at(-1), scopeChain: openingChain, period });
    } else {
      const error = new Error('Unsupported academic policy action.');
      error.status = 400;
      throw error;
    }
    finishRequestMetric(metric, { status: 200, action: `academic-policy-${action}` });
    return Response.json({ ok: true, message, view: responseView(view), settingsAccess }, {
      headers: { 'Cache-Control': 'no-store' }
    });
  } catch (error) {
    const status = Number(error?.status || 500);
    finishRequestMetric(metric, { status, action: `academic-policy-${action}`, outcome: error?.code || 'error' });
    return Response.json({
      ok: false,
      message: clean(error?.message) || 'Academic policy request failed.',
      issues: Array.isArray(error?.issues) ? error.issues : []
    }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
