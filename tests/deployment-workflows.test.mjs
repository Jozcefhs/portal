import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSchoolReleaseOrder } from '../scripts/check-school-release-order.mjs';
import { access, readFile } from 'node:fs/promises';
import {
  buildDeploymentMatrix,
  validateOrganisationRegistry
} from '../scripts/organisation-deployment-matrix.mjs';
import { buildManagedOrganisationDeploymentMatrix } from '../scripts/managed-organisation-deployment-matrix.mjs';
import {
  validateDeploymentPayload,
  validateSubscriptionBridgePayload
} from '../scripts/verify-organisation-deployment.mjs';

const reusable = await readFile(
  new URL('../.github/workflows/deploy-organisation.yml', import.meta.url),
  'utf8'
);
const coordinator = await readFile(
  new URL('../.github/workflows/deploy-organisations.yml', import.meta.url),
  'utf8'
);
const registry = JSON.parse(await readFile(new URL('../deploy/organisations.json', import.meta.url), 'utf8'));
const schoolConfig = JSON.parse(await readFile(new URL('../firebase.school.json', import.meta.url), 'utf8'));
const churchConfig = JSON.parse(await readFile(new URL('../firebase.church.json', import.meta.url), 'utf8'));
const organizationConfig = JSON.parse(await readFile(new URL('../firebase.organization.json', import.meta.url), 'utf8'));
const platformConfig = JSON.parse(await readFile(new URL('../firebase.platform.json', import.meta.url), 'utf8'));
const schoolIndexes = JSON.parse(await readFile(new URL('../firestore.school.indexes.json', import.meta.url), 'utf8'));
const churchIndexes = JSON.parse(await readFile(new URL('../firestore.church.indexes.json', import.meta.url), 'utf8'));
const organizationIndexes = JSON.parse(await readFile(new URL('../firestore.organization.indexes.json', import.meta.url), 'utf8'));
const platformIndexes = JSON.parse(await readFile(new URL('../firestore.platform.indexes.json', import.meta.url), 'utf8'));
const tenantProvisioner = await readFile(new URL('../.github/workflows/provision-tenant-pool.yml', import.meta.url), 'utf8');
const tenantFleet = await readFile(new URL('../.github/workflows/deploy-tenant-pool.yml', import.meta.url), 'utf8');

test('both school deployment paths require academic tests before writes and a release-order check before publication', () => {
  for (const workflow of [reusable, tenantFleet]) {
    const checks = workflow.indexOf('run: npm run test:school-deployment');
    const indexes = workflow.indexOf('firebase-tools@');
    const order = workflow.indexOf('run: node scripts/check-school-release-order.mjs');
    const publish = workflow.indexOf('command: pages deploy');
    assert.ok(checks > 0 && checks < indexes && indexes < order && order < publish);
  }
});

test('school publication rejects stale main, a newer live portal and conflicting release names', () => {
  const main = 'a'.repeat(40);
  const worker = name => `const CACHE = 'dynamax-v${name}';`;
  const inputs = {checkout:main, main, candidateWorker:worker('663-form-refresh'), liveWorker:worker('662-curriculum')};
  checkSchoolReleaseOrder(inputs);
  checkSchoolReleaseOrder({...inputs, liveWorker:inputs.candidateWorker});
  checkSchoolReleaseOrder({...inputs, liveWorker:null});
  assert.throws(() => checkSchoolReleaseOrder({...inputs, checkout:'b'.repeat(40)}), /current main/);
  for (const live of ['664-next', '663-different']) {
    assert.throws(() => checkSchoolReleaseOrder({...inputs, liveWorker:worker(live)}), /Refusing/);
  }
  assert.throws(() => checkSchoolReleaseOrder({...inputs, liveWorker:'unexpected page'}), /identify/);
});
const tenantProvisionerScript = await readFile(new URL('../scripts/provision-tenant-projects.mjs', import.meta.url), 'utf8');
const tenantMaintenance = await readFile(new URL('../.github/workflows/maintain-unassigned-tenant-projects.yml', import.meta.url), 'utf8');

function indexFields(index) {
  return (index.fields || []).map((field) => field.fieldPath).join('|');
}

test('the organisation registry validates and builds an edition-aware deployment matrix', () => {
  const organisations = validateOrganisationRegistry(registry);
  assert.equal(organisations.length, 2);
  assert.deepEqual(organisations.map((row) => row.id), ['destinychristianacademy', 'digc-suite']);
  assert.equal(organisations[0].firebaseConfig, 'firebase.school.json');
  assert.equal(organisations[1].firebaseConfig, 'firebase.church.json');
  assert.equal(organisations[1].cloudflareAccountId, 'a5aa57ffa1fd00e4fd98e78ee7d32f01');
  assert.deepEqual(buildDeploymentMatrix(registry, { target: 'digc-suite' }).map((row) => row.id), ['digc-suite']);
  assert.equal(buildDeploymentMatrix(registry, { target: 'all' }).length, 2);
});

test('the registry rejects duplicate deployment boundaries and invalid edition profiles', () => {
  const duplicate = structuredClone(registry);
  duplicate.organisations[1].cloudflareProject = duplicate.organisations[0].cloudflareProject;
  assert.throws(() => validateOrganisationRegistry(duplicate), /Cloudflare Pages project/);

  const mismatched = structuredClone(registry);
  mismatched.organisations[0].indexProfile = 'church';
  assert.throws(() => validateOrganisationRegistry(mismatched), /must use the school index profile/);
});

test('the reusable workflow deploys indexes and Pages with short-lived, environment-scoped credentials', () => {
  assert.match(reusable, /workflow_call:/);
  assert.match(reusable, /environment:[\s\S]*inputs\.github_environment/);
  assert.match(reusable, /google-github-actions\/auth@v3/);
  assert.match(reusable, /id-token: write/);
  assert.match(reusable, /vars\.FIREBASE_PROJECT_ID/);
  assert.match(reusable, /vars\.GCP_WIF_PROVIDER/);
  assert.match(reusable, /vars\.GCP_INDEX_SERVICE_ACCOUNT/);
  assert.match(reusable, /fetch-depth: 0/);
  assert.match(reusable, /Detect required Firestore index deployment/);
  assert.match(reusable, /git diff --quiet "\$\{BEFORE_SHA\}" "\$\{GITHUB_SHA\}"/);
  assert.match(reusable, /steps\.firestore_indexes\.outputs\.should_deploy == 'true'/);
  assert.match(reusable, /firebase-tools@15\.30\.2 deploy/);
  assert.match(reusable, /--only firestore:indexes/);
  assert.match(reusable, /--config "\$\{FIREBASE_CONFIG\}"/);
  assert.match(reusable, /cloudflare\/wrangler-action@v3/);
  assert.match(reusable, /wranglerVersion: "4\.125\.0"/);
  assert.match(reusable, /pages secret bulk/);
  assert.match(reusable, /NOTIFICATION_SCHEDULER_SECRET/);
  assert.match(reusable, /notification scheduler secret/);
  assert.match(reusable, /inputs\.cloudflare_account_id/);
  assert.match(reusable, /--project-name=\$\{\{ inputs\.cloudflare_project \}\}/);
  assert.match(reusable, /verify-organisation-deployment\.mjs/);
  assert.doesNotMatch(reusable, /FIREBASE_TOKEN|credentials_json|private[_ -]?key/i);
});

test('the coordinator can deploy one or all organisations without cancelling unaffected tenants', () => {
  assert.match(coordinator, /workflow_dispatch:/);
  assert.match(coordinator, /vars\.MULTI_ORG_DEPLOY_ENABLED == 'true'/);
  assert.match(coordinator, /organisation-deployment-matrix\.mjs --target/);
  assert.match(coordinator, /fail-fast: false/);
  assert.match(coordinator, /max-parallel: 3/);
  assert.match(coordinator, /fromJSON\(needs\.validate\.outputs\.organisations\)/);
  assert.match(coordinator, /matrix\.organisation\.cloudflareAccountId/);
  assert.match(coordinator, /uses: \.\/\.github\/workflows\/deploy-organisation\.yml/);
  assert.match(coordinator, /secrets: inherit/);
  assert.match(coordinator, /cron: '\*\/5 \* \* \* \*'/);
  assert.match(coordinator, /managed-organisation-deployment-matrix\.mjs/);
  assert.match(reusable, /complete-managed-paystack-deployment/);
  assert.match(reusable, /complete-managed-email-deployment/);
});

test('scheduled managed-organisation deployments include only pending registered projects', () => {
  const matrix = buildManagedOrganisationDeploymentMatrix(registry, [
    {
      CloudflareProject: 'destinychristianacademy',
      PaystackDeploymentPending: true,
      PaystackDeploymentRequestedAt: '2026-09-14T02:30:00.000Z',
      EmailDeploymentPending: false,
      EmailDeploymentRequestedAt: ''
    },
    {
      CloudflareProject: 'digc-suite',
      PaystackDeploymentPending: false,
      PaystackDeploymentRequestedAt: '',
      EmailDeploymentPending: true,
      EmailDeploymentRequestedAt: '2026-09-17T10:00:00.000Z',
      EmailDeploymentProvider: 'inherit',
      EmailDeploymentBranchId: 'area-1-primary'
    }
  ], { target: 'all', pendingOnly: true });
  assert.equal(matrix.length, 2);
  assert.equal(matrix[0].id, 'destinychristianacademy');
  assert.equal(matrix[0].paystackDeploymentPending, true);
  assert.equal(matrix[0].paystackDeploymentRequestedAt, '2026-09-14T02:30:00.000Z');
  assert.equal(matrix[0].emailDeploymentPending, false);
  assert.equal(matrix[0].emailDeploymentBranchId, '');
  assert.equal(matrix[1].id, 'digc-suite');
  assert.equal(matrix[1].emailDeploymentPending, true);
  assert.equal(matrix[1].emailDeploymentRequestedAt, '2026-09-17T10:00:00.000Z');
  assert.equal(matrix[1].emailDeploymentBranchId, 'area-1-primary');
  assert.equal(matrix[1].emailDeploymentProvider, 'inherit');
});

test('deployed organisation identity must match its registry boundary', () => {
  assert.deepEqual(validateDeploymentPayload({
    ok: true,
    profile: { WorkspaceId: 'digc-suite', OrganisationEdition: 'faith' }
  }, { workspaceId: 'DIGC-SUITE', edition: 'faith' }), {
    workspaceId: 'digc-suite',
    edition: 'faith'
  });
  assert.throws(() => validateDeploymentPayload({
    ok: true,
    profile: { WorkspaceId: 'another-school', OrganisationEdition: 'school' }
  }, { workspaceId: 'digc-suite', edition: 'faith' }), /workspace mismatch/);
});

test('other organisations have an independent deployment profile', () => {
  const withOtherOrganisation = structuredClone(registry);
  withOtherOrganisation.organisations.push({
    id: 'example-civic-office',
    name: 'Example Civic Office',
    edition: 'organization',
    indexProfile: 'organization',
    githubEnvironment: 'production-example-civic-office',
    cloudflareAccountId: 'b5aa57ffa1fd00e4fd98e78ee7d32f02',
    cloudflareProject: 'example-civic-office',
    workspaceId: 'example-civic-office',
    enabled: true,
    rolloutOrder: 30
  });
  const rows = validateOrganisationRegistry(withOtherOrganisation);
  assert.equal(rows[2].firebaseConfig, 'firebase.organization.json');
  const mismatched = structuredClone(withOtherOrganisation);
  mismatched.organisations[2].indexProfile = 'church';
  assert.throws(() => validateOrganisationRegistry(mismatched), /must use the organization index profile/);
});

test('deployment verification requires the central subscription bridge', async () => {
  const catalog = { Currency: 'NGN', Plans: {} };
  assert.equal(validateSubscriptionBridgePayload({ ok: true, catalog }), catalog);
  assert.throws(
    () => validateSubscriptionBridgePayload({ ok: false, message: 'not configured' }),
    /three subscription bridge variables/i
  );
  assert.match(reusable, /verify-organisation-deployment\.mjs/);
  assert.match(await readFile(new URL('../scripts/verify-organisation-deployment.mjs', import.meta.url), 'utf8'), /api\/plan-catalog/);
});

test('school, church, other organisations and the Dynamax control plane use separate Firebase configurations', async () => {
  assert.equal(schoolConfig.firestore.indexes, 'firestore.school.indexes.json');
  assert.equal(churchConfig.firestore.indexes, 'firestore.church.indexes.json');
  assert.equal(organizationConfig.firestore.indexes, 'firestore.organization.indexes.json');
  assert.equal(platformConfig.firestore.indexes, 'firestore.platform.indexes.json');
  assert.equal(schoolIndexes.indexes.length, 72);
  assert.ok(schoolIndexes.indexes.some(index=>index.collectionGroup==='academicStudentMemberships'
    && index.fields.map(field=>field.fieldPath).join(',')==='BranchId,SessionId,TermId,StudentRef'));
  assert.equal(churchIndexes.indexes.length, 48);
  assert.equal(organizationIndexes.indexes.length, 48);
  for (const manifest of [schoolIndexes, churchIndexes, organizationIndexes]) {
    for (const collection of ['vendorEarnings', 'vendorClaimLots', 'vendorSettlementPayments']) {
      assert.ok(manifest.indexes.some(index => index.collectionGroup === collection && index.queryScope === 'COLLECTION'
        && index.fields.map(field => `${field.fieldPath}:${field.order}`).join(',') === 'ScopeKey:ASCENDING,VendorId:ASCENDING,Date:ASCENDING'),
      `${collection} must retain bounded vendor date-range reads`);
    }
  }
  assert.deepEqual(platformIndexes, { indexes: [], fieldOverrides: [] });
  await assert.rejects(access(new URL('../firebase.json', import.meta.url)));
  await assert.rejects(access(new URL('../firestore.indexes.json', import.meta.url)));
});

test('the tenant pool provisioner is opt-in, uses WIF and creates isolated deployments without platform database keys', () => {
  assert.match(tenantProvisioner, /workflow_dispatch:/);
  assert.match(tenantProvisioner, /TENANT_POOL_AUTOMATION_ENABLED == 'true'/);
  assert.match(tenantProvisioner, /google-github-actions\/auth@v3/);
  assert.match(tenantProvisioner, /DYNAMAX_PROVISION_SERVICE_ACCOUNT/);
  assert.match(tenantProvisioner, /Inspect next provisioning request/);
  assert.match(tenantProvisioner, /action:\"load\"/);
  assert.match(tenantProvisioner, /No tenant project request is due; no infrastructure validation or provisioning was needed/);
  assert.match(tenantProvisioner, /Blocked—Google quota increase required/);
  assert.match(tenantProvisioner, /This run does not confirm successful provisioning/);
  assert.ok(
    tenantProvisioner.indexOf('Inspect next provisioning request') < tenantProvisioner.indexOf('Authenticate to Google Cloud'),
    'the workflow must inspect the queue before starting Google Cloud authentication'
  );
  assert.ok(
    tenantProvisioner.indexOf('Resolve Google Cloud project parent') < tenantProvisioner.indexOf('Claim next provisioning request'),
    'the workflow must validate infrastructure before claiming and mutating a queued request'
  );
  assert.match(tenantProvisioner, /sort_by\(\.RequestedAt\)/);
  assert.match(tenantProvisioner, /\.ActionRequired == true/);
  assert.match(tenantProvisioner, /\.EffectiveCount \/\/ \.Count/);
  assert.match(tenantProvisioner, /steps\.inspect\.outputs\.has_request == 'true' && env\.APPLY_CHANGES == 'true'/);
  assert.match(tenantProvisioner, /Resolve Google Cloud project parent/);
  assert.match(tenantProvisioner, /Using pre-created Google Cloud project/);
  assert.match(tenantProvisioner, /gcloud projects describe "\$\{TARGET_TENANT_PROJECT_ID\}"/);
  assert.match(tenantProvisioner, /gcloud projects describe/);
  assert.match(tenantProvisioner, /gcloud organizations list --format='value\(name\)'/);
  assert.match(tenantProvisioner, /Automatically discovered Google Cloud parent/);
  assert.match(tenantProvisioner, /PRECREATED_IDS_BASE64/);
  assert.match(tenantProvisioner, /REGISTERED_IDS_BASE64/);
  assert.match(tenantProvisioner, /Using .* explicitly approved, pre-created Google Cloud project/);
  assert.match(tenantProvisioner, /index\(\$project_id\) != null/);
  assert.match(tenantProvisioner, /DYNAMAX_GCP_PARENT=.*GITHUB_ENV/);
  assert.match(tenantProvisioner, /claim-next/);
  assert.match(tenantProvisioner, /--arg reference "\$\{INSPECTED_REFERENCE\}"/);
  assert.match(tenantProvisioner, /MANUAL_TENANT_PROJECT_ID/);
  assert.match(tenantProvisioner, /GitHub exact-project provisioner/);
  assert.match(tenantProvisionerScript, /projects', 'create'/);
  assert.match(tenantProvisionerScript, /projects\/\$\{projectId\}:addFirebase/);
  assert.match(tenantProvisionerScript, /firebase\.organization\.json/);
  assert.match(tenantProvisionerScript, /secret_text/);
  assert.match(tenantProvisionerScript, /MFA_ENCRYPTION_SECRET: secret\(randomSecret\(\)\)/);
  assert.match(tenantProvisionerScript, /wrangler@4\.61\.0/);
  assert.doesNotMatch(tenantProvisionerScript, /DYNAMAX_PLATFORM_FIREBASE_(?:PRIVATE_KEY|CLIENT_EMAIL)/);
  assert.match(tenantFleet, /TENANT_POOL_FLEET_DEPLOY_ENABLED == 'true'/);
  assert.match(tenantFleet, /EmailDeploymentPending/);
  assert.match(tenantFleet, /complete-email-deployment/);
  assert.match(tenantFleet, /fromJSON\(needs\.inventory\.outputs\.projects\)/);
  assert.match(tenantFleet, /firebase\.organization\.json/);
  assert.match(tenantFleet, /max-parallel: 3/);
  assert.match(tenantFleet, /wranglerVersion: "4\.125\.0"/);
  assert.match(tenantFleet, /Detect required Firestore index deployment/);
  assert.match(tenantFleet, /firebase-tools@15\.30\.2 deploy/);
  assert.match(tenantFleet, /steps\.firestore_indexes\.outputs\.should_deploy == 'true'/);
});

test('destructive tenant maintenance is manual, exact and evidence-producing', () => {
  assert.match(tenantMaintenance, /workflow_dispatch:/);
  assert.match(tenantMaintenance, /SANITIZE \$\{PRESERVE_TENANT_PROJECT_ID\} DELETE \$\{DELETE_TENANT_PROJECT_ID\}/);
  assert.match(tenantMaintenance, /google-github-actions\/auth@v3/);
  assert.match(tenantMaintenance, /DYNAMAX_PROVISION_SERVICE_ACCOUNT/);
  assert.match(tenantMaintenance, /TENANT_POOL_MAINTENANCE_APPLY/);
  assert.match(tenantMaintenance, /sanitize-tenant-pool-projects\.mjs/);
  assert.match(tenantMaintenance, /tenant-pool-maintenance-result\.json/);
  assert.match(tenantMaintenance, /group: dynamax-tenant-pool-provisioner/);
});

test('church indexes cover member notifications without carrying school-only composites', () => {
  const churchFields = churchIndexes.indexes.map(indexFields);
  const churchCollections = new Set(churchIndexes.indexes.map((index) => index.collectionGroup));
  assert.ok(churchFields.includes('TargetEmails|BranchId|CreatedAt'));
  assert.equal(churchFields.some((fields) => fields.includes('SchoolSection')), false);
  assert.equal(churchFields.some((fields) => fields.includes('TargetAccountRefs')), false);
  assert.equal(churchCollections.has('invoices'), false);
  assert.deepEqual(churchIndexes.indexes.filter(index => index.collectionGroup === 'payments').map(indexFields),
    ['Gateway|PaidAt', 'BranchId|Gateway|PaidAt']); // Shared online receipts; no school-fee history composites.
  assert.equal(churchCollections.has('storeOrders'), true);
});

test('school indexes retain school finance and section-scoped notification queries', () => {
  const schoolFields = schoolIndexes.indexes.map(indexFields);
  const schoolCollections = new Set(schoolIndexes.indexes.map((index) => index.collectionGroup));
  assert.ok(schoolFields.some((fields) => fields.includes('SchoolSection')));
  assert.ok(schoolFields.some((fields) => fields.includes('TargetAccountRefs')));
  assert.equal(schoolCollections.has('invoices'), true);
  assert.equal(schoolCollections.has('payments'), true);
  assert.equal(schoolCollections.has('storeOrders'), true);
});
