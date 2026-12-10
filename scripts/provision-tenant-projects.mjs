import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureCloudflareR2Storage } from './cloudflare-r2.mjs';
import { provisioningFailure } from '../functions/lib/provisioning-failures.js';

const clean = (value) => String(value ?? '').trim();
const lower = (value) => clean(value).toLowerCase();
const applyChanges = lower(process.env.TENANT_PROVISION_APPLY) === 'true';
const platformUrl = clean(process.env.DYNAMAX_PLATFORM_URL || 'https://dynamax.cc').replace(/\/$/, '');
const platformPassword = clean(process.env.DYNAMAX_TENANT_PROVISIONER_SECRET);
const cloudflareAccountId = clean(process.env.CLOUDFLARE_ACCOUNT_ID);
const cloudflareToken = clean(process.env.CLOUDFLARE_API_TOKEN);
const billingAccount = clean(process.env.DYNAMAX_GCP_BILLING_ACCOUNT);
const billingRequired = lower(process.env.DYNAMAX_GCP_BILLING_REQUIRED || 'true') !== 'false';
const projectParent = clean(process.env.DYNAMAX_GCP_PARENT);
const region = clean(process.env.DYNAMAX_TENANT_REGION || 'africa-south1');
const projectPrefix = (slug(process.env.DYNAMAX_TENANT_PROJECT_PREFIX || 'dynamax-tenant') || 'dynamax-tenant').slice(0, 17);
const encodedRequest = clean(process.env.TENANT_PROVISIONING_REQUEST_BASE64);
const request = JSON.parse(encodedRequest
  ? Buffer.from(encodedRequest, 'base64').toString('utf8')
  : clean(process.env.TENANT_PROVISIONING_REQUEST_JSON) || '{}');
const requestReference = clean(request.Reference);
const edition = normalizeEdition(request.Edition);
const mode = lower(request.Mode) === 'branded' ? 'branded' : 'pool';
const count = Number.isInteger(Number(request.EffectiveCount)) && Number(request.EffectiveCount) >= 0
  ? Math.min(20, Number(request.EffectiveCount))
  : mode === 'branded' ? 1 : boundedInteger(request.Count, 1, 20);
const precreatedProjectIds = clean(process.env.DYNAMAX_PRECREATED_PROJECT_IDS)
  .split(',')
  .map((value) => lower(value))
  .filter(Boolean);
const precreatedProjectSet = new Set(precreatedProjectIds);
const npxCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const deployDirectory = resolve('.tenant-pages-deploy');
const createdProjects = [];
let canLinkBilling = false;

function boundedInteger(value, fallback, maximum) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? Math.min(maximum, number) : fallback;
}

function slug(value) {
  return lower(value)
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function normalizeEdition(value) {
  const normalized = lower(value);
  if (normalized === 'church') return 'faith';
  if (['school', 'faith', 'organization'].includes(normalized)) return normalized;
  throw new Error('Provisioning edition must be school, faith or organization.');
}

function editionCode(value) {
  return value === 'school' ? 'sch' : value === 'faith' ? 'chr' : 'org';
}

function editionLabel(value) {
  return value === 'school' ? 'School' : value === 'faith' ? 'Church' : 'Other Organisation';
}

function randomSecret(bytes = 32) {
  return randomBytes(bytes).toString('base64url');
}

export function tenantControlKeyPair() {
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  return { publicKey: clean(pair.publicKey), privateKey: clean(pair.privateKey) };
}

function generatedProjectId(sequence) {
  if (mode === 'branded') {
    const requested = slug(request.RequestedProjectId);
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(requested)) {
      throw new Error('The branded project ID must be 6-30 lowercase letters, numbers or internal hyphens, and start with a letter.');
    }
    return requested;
  }
  const unique = createHash('sha256').update(`${requestReference}:${sequence}`).digest('hex').slice(0, 10);
  return `${projectPrefix}-${editionCode(edition)}-${unique}`.slice(0, 30).replace(/-$/, '0');
}

function requireConfiguration() {
  const missing = [];
  if (!requestReference) missing.push('TENANT_PROVISIONING_REQUEST_JSON.Reference');
  if (!platformPassword) missing.push('DYNAMAX_TENANT_PROVISIONER_SECRET');
  if (!cloudflareAccountId) missing.push('CLOUDFLARE_ACCOUNT_ID');
  if (!cloudflareToken) missing.push('CLOUDFLARE_API_TOKEN');
  if (applyChanges && billingRequired && !billingAccount) missing.push('DYNAMAX_GCP_BILLING_ACCOUNT');
  if (precreatedProjectIds.some((projectId) => !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))) {
    missing.push('valid DYNAMAX_PRECREATED_PROJECT_IDS');
  }
  if (precreatedProjectIds.length && precreatedProjectIds.length < count) {
    missing.push(`${count} pre-created project IDs`);
  }
  if (missing.length) throw new Error(`Missing provisioning configuration: ${missing.join(', ')}.`);
}

function command(program, args, options = {}) {
  const printable = `${program} ${args.map((item) => JSON.stringify(String(item))).join(' ')}`;
  if (!options.quiet) process.stdout.write(`$ ${printable}\n`);
  if (!applyChanges && options.allowDuringDryRun !== true) return '';
  try {
    return execFileSync(program, args, {
      cwd: options.cwd || process.cwd(),
      env: { ...process.env, ...(options.env || {}) },
      encoding: 'utf8',
      stdio: options.captureErrors ? ['ignore', 'inherit', 'pipe']
        : options.capture ? ['ignore', 'pipe', options.quiet ? 'ignore' : 'inherit'] : 'inherit'
    }) || '';
  } catch (error) {
    if (options.captureErrors && error.stderr) process.stderr.write(String(error.stderr));
    if (options.allowFailure) return '';
    throw error;
  }
}

function commandWithRetry(program, args, options = {}) {
  const attempts = Math.max(1, Number(options.attempts || 5));
  const initialDelayMs = Math.max(250, Number(options.initialDelayMs || 1500));
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return command(program, args, options);
    } catch (error) {
      if (provisioningFailure(error).blocked) throw error;
      if (attempt === attempts) throw error;
      const delayMs = Math.min(12000, initialDelayMs * (2 ** (attempt - 1)));
      process.stdout.write(`Command failed on attempt ${attempt}; retrying in ${delayMs}ms.\n`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delayMs);
    }
  }
  return '';
}

function accessToken() {
  return clean(command('gcloud', ['auth', 'print-access-token'], { capture: true, quiet: true }));
}

async function jsonRequest(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.message || data?.errors?.[0]?.message || `${options.method || 'GET'} ${url} failed (${response.status}).`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

async function googleRequest(url, options = {}) {
  return jsonRequest(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken()}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
}

async function verifyBillingAccess() {
  if (!billingAccount) return false;
  let result;
  try {
    result = await googleRequest(`https://cloudbilling.googleapis.com/v1/billingAccounts/${encodeURIComponent(billingAccount)}:testIamPermissions`, {
      method: 'POST',
      body: JSON.stringify({ permissions: ['billing.resourceAssociations.create'] })
    });
  } catch (error) {
    if (billingRequired) {
      throw new Error(`The Google provisioner could not verify access to billing account ${billingAccount}. Check that the account ID is correct and grant Billing Account User to the provisioner service account.`, { cause: error });
    }
    process.stdout.write(`Billing account ${billingAccount} is optional and cannot be verified; continuing without billing linkage.\n`);
    return false;
  }
  if (!(result.permissions || []).includes('billing.resourceAssociations.create')) {
    if (billingRequired) {
      throw new Error(`The Google provisioner cannot link billing account ${billingAccount}. Grant Billing Account User to the provisioner service account on that billing account before provisioning tenants.`);
    }
    process.stdout.write(`Billing account ${billingAccount} is optional and the provisioner cannot link it; continuing without billing linkage.\n`);
    return false;
  }
  return true;
}

async function verifyProjectBilling(projectId) {
  if (!billingAccount) return false;
  const expectedAccount = `billingAccounts/${billingAccount}`;
  for (let attempt = 1; attempt <= 12; attempt += 1) {
    try {
      const info = await googleRequest(`https://cloudbilling.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/billingInfo`);
      if (info.billingEnabled === true && clean(info.billingAccountName) === expectedAccount) return true;
    } catch (error) {
      if (attempt === 12 && billingRequired) {
        throw new Error(`Google Cloud could not verify active billing for ${projectId} on ${expectedAccount}. The tenant was not registered as Ready.`, { cause: error });
      }
    }
    if (attempt < 12) await new Promise((resolvePromise) => setTimeout(resolvePromise, 5000));
  }
  if (billingRequired) {
    throw new Error(`Google Cloud does not report active billing for ${projectId} on ${expectedAccount}. The tenant was not registered as Ready.`);
  }
  return false;
}

async function waitForGoogleOperation(operation, serviceBase, timeoutMs = 240000) {
  if (!operation?.name || operation.done) {
    if (operation?.error) throw new Error(operation.error.message || 'Google Cloud operation failed.');
    return operation;
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 4000));
    const current = await googleRequest(`${serviceBase}/${operation.name}`);
    if (!current.done) continue;
    if (current.error) throw new Error(current.error.message || 'Google Cloud operation failed.');
    return current;
  }
  throw new Error(`Google Cloud operation ${operation.name} did not finish within ${Math.round(timeoutMs / 1000)} seconds.`);
}

async function addFirebase(projectId) {
  try {
    const operation = await googleRequest(`https://firebase.googleapis.com/v1beta1/projects/${projectId}:addFirebase`, {
      method: 'POST',
      body: '{}'
    });
    await waitForGoogleOperation(operation, 'https://firebase.googleapis.com/v1beta1');
  } catch (error) {
    if (Number(error.status) !== 409) throw error;
    process.stdout.write(`Firebase is already enabled for ${projectId}; resuming provisioning.\n`);
  }
}

async function createFirestoreDatabase(projectId) {
  const databaseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent('(default)')}`;
  for (let attempt = 1; attempt <= 18; attempt += 1) {
    try {
      await googleRequest(databaseUrl);
      process.stdout.write(`Using existing Firestore database for ${projectId}.\n`);
      return;
    } catch (error) {
      if (Number(error.status) === 404) break;
      if (Number(error.status) !== 403) throw error;
      if (attempt === 18) {
        throw new Error(`Firestore access remained denied for ${projectId} after IAM propagation checks. The provisioner needs datastore.databases.getMetadata and datastore.databases.create on this project or its parent folder.`, { cause: error });
      }
      process.stdout.write(`Waiting for Firestore IAM access to ${projectId} (attempt ${attempt}/18).\n`);
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 10000));
    }
  }
  try {
    const operation = await googleRequest(`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=${encodeURIComponent('(default)')}`, {
      method: 'POST',
      body: JSON.stringify({ type: 'FIRESTORE_NATIVE', locationId: region })
    });
    await waitForGoogleOperation(operation, 'https://firestore.googleapis.com/v1');
  } catch (error) {
    if (Number(error.status) !== 409) throw error;
  }
}

async function createFirebaseWebApp(projectId) {
  const displayName = 'Dynamax tenant web app';
  let applications = await googleRequest(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps?pageSize=100`);
  let application = (applications.apps || []).find((item) => clean(item.displayName) === displayName) || applications.apps?.[0];
  if (!application) {
    const operation = await googleRequest(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps`, {
      method: 'POST',
      body: JSON.stringify({ displayName })
    });
    await waitForGoogleOperation(operation, 'https://firebase.googleapis.com/v1beta1');
    applications = await googleRequest(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps?pageSize=100`);
    application = (applications.apps || []).find((item) => clean(item.displayName) === displayName) || applications.apps?.[0];
  }
  const appId = clean(application?.appId);
  if (!appId) throw new Error(`Firebase did not return a web application for ${projectId}.`);
  return googleRequest(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps/${encodeURIComponent(appId)}/config`);
}

export function deploymentVariables(projectId, serviceAccount, webConfig, privateKey, tenantControlPrivateKey) {
  const portalUrl = `https://${projectId}.pages.dev`;
  const plain = (value) => ({ type: 'plain_text', value: clean(value) });
  const secret = (value) => ({ type: 'secret_text', value: clean(value) });
  return {
    FIREBASE_PROJECT_ID: plain(projectId),
    FIREBASE_CLIENT_EMAIL: plain(serviceAccount),
    FIREBASE_PRIVATE_KEY: secret(privateKey),
    FIREBASE_WEB_API_KEY: plain(webConfig.apiKey),
    FIREBASE_APP_ID: plain(webConfig.appId),
    FIREBASE_MESSAGING_SENDER_ID: plain(webConfig.messagingSenderId),
    DYNAMAX_WORKSPACE_ID: plain(projectId),
    ORGANISATION_EDITION: plain(edition),
    ORGANISATION_NAME: plain(`Dynamax ${editionLabel(edition)} Workspace`),
    ORGANISATION_CODE: plain(projectId),
    ALLOW_CANONICAL_API_PROXY: plain('true'),
    CANONICAL_API_PROXY_SCOPE: plain('platform-subscriptions'),
    CANONICAL_PORTAL_URL: plain(platformUrl),
    PUBLIC_PORTAL_URL: plain(portalUrl),
    PORTAL_BASE_URL: plain(portalUrl),
    WEBAUTHN_ORIGIN: plain(portalUrl),
    WEBAUTHN_RP_ID: plain(`${projectId}.pages.dev`),
    BACKEND_SHARED_SECRET: secret(randomSecret()),
    STAFF_SESSION_SECRET: secret(randomSecret()),
    MFA_ENCRYPTION_SECRET: secret(randomSecret()),
    PARENT_SESSION_SECRET: secret(randomSecret()),
    NOTIFICATION_SCHEDULER_SECRET: secret(randomSecret()),
    FACE_TEMPLATE_ENCRYPTION_KEY: secret(randomSecret()),
    STUDENT_FACE_LOOKUP_ENABLED: plain(edition === 'school' ? 'true' : 'false'),
    TENANT_CONTROL_PLANE_PRIVATE_KEY: secret(tenantControlPrivateKey)
  };
}

export async function configureCloudflareProject(projectId, variables) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}/pages/projects`;
  const headers = { Authorization: `Bearer ${cloudflareToken}`, 'Content-Type': 'application/json' };
  const deploymentConfig = {
    compatibility_date: new Date().toISOString().slice(0, 10),
    env_vars: variables
  };
  const existingResponse = await fetch(`${endpoint}/${encodeURIComponent(projectId)}`, { headers });
  if (existingResponse.ok) {
    await jsonRequest(`${endpoint}/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ deployment_configs: { preview: deploymentConfig, production: deploymentConfig } })
    });
  } else if (existingResponse.status !== 404) {
    const data = await existingResponse.json().catch(() => ({}));
    throw new Error(data?.errors?.[0]?.message || `Cloudflare could not inspect ${projectId} (${existingResponse.status}).`);
  } else {
    await jsonRequest(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: projectId,
        production_branch: 'main',
        deployment_configs: { preview: deploymentConfig, production: deploymentConfig }
      })
    });
  }
  await ensureCloudflareR2Storage({
    accountId: cloudflareAccountId,
    token: cloudflareToken,
    projectName: projectId
  });
}

export function preparePagesDeployment() {
  const resolvedRoot = resolve(process.cwd());
  if (!deployDirectory.startsWith(`${resolvedRoot}\\`) && !deployDirectory.startsWith(`${resolvedRoot}/`)) {
    throw new Error('Refusing to prepare a deployment directory outside the repository.');
  }
  rmSync(deployDirectory, { recursive: true, force: true });
  mkdirSync(deployDirectory, { recursive: true });
  for (const directory of ['css', 'functions', 'images', 'js', 'vendor']) {
    if (existsSync(directory)) cpSync(directory, resolve(deployDirectory, directory), { recursive: true });
  }
  for (const file of ['_headers', '_routes.json', 'app-icon.svg', 'manifest.webmanifest', 'sw.js', 'version.json']) {
    if (existsSync(file)) cpSync(file, resolve(deployDirectory, file));
  }
  for (const file of command(process.execPath, ['-e', "const fs=require('node:fs');process.stdout.write(fs.readdirSync('.').filter(x=>x.endsWith('.html')).join('\\n'))"], {
    capture: true,
    quiet: true,
    allowDuringDryRun: true
  }).split(/\r?\n/).filter(Boolean)) {
    cpSync(file, resolve(deployDirectory, file));
  }
}

export async function platformApi(payload) {
  return jsonRequest(`${platformUrl}/api/tenant-project-pool`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: platformPassword, ...payload })
  });
}

export async function provisionProject(projectId, options = {}) {
  const displayName = `Dynamax ${editionLabel(edition)} ${projectId.slice(-8)}`.slice(0, 30);
  const existingProject = clean(command('gcloud', ['projects', 'describe', projectId, '--format=value(projectId)'], {
    capture: true,
    quiet: true,
    allowFailure: true
  })) === projectId;
  if (!existingProject) {
    if (precreatedProjectSet.has(projectId)) {
      throw new Error(`Pre-created Google Cloud project ${projectId} is no longer accessible. The queued request was not assigned to a different project.`);
    }
    const createArgs = ['projects', 'create', projectId, `--name=${displayName}`, '--quiet'];
    if (projectParent.startsWith('folders/')) createArgs.push(`--folder=${projectParent.slice('folders/'.length)}`);
    if (projectParent.startsWith('organizations/')) createArgs.push(`--organization=${projectParent.slice('organizations/'.length)}`);
    command('gcloud', createArgs);
  } else {
    process.stdout.write(`Using pre-created Google Cloud project ${projectId}.\n`);
  }
  let billingVerified = false;
  if (canLinkBilling) {
    try {
      commandWithRetry('gcloud', ['billing', 'projects', 'link', projectId, `--billing-account=${billingAccount}`, '--quiet'], { captureErrors: true });
      billingVerified = await verifyProjectBilling(projectId);
    } catch (error) {
      if (billingRequired) throw error;
      process.stdout.write(`Optional billing linkage failed for ${projectId}; continuing with Firebase free-tier setup.\n`);
    }
  } else {
    process.stdout.write('Continuing with Firebase free-tier setup without billing linkage.\n');
  }
  command('gcloud', [
    'services', 'enable',
    'firebase.googleapis.com',
    'firestore.googleapis.com',
    'identitytoolkit.googleapis.com',
    'fcm.googleapis.com',
    'iam.googleapis.com',
    'serviceusage.googleapis.com',
    '--project', projectId,
    '--quiet'
  ]);
  await addFirebase(projectId);
  await createFirestoreDatabase(projectId);

  const runtimeAccountName = 'dynamax-runtime';
  const runtimeEmail = `${runtimeAccountName}@${projectId}.iam.gserviceaccount.com`;
  const existingRuntimeAccount = clean(command('gcloud', ['iam', 'service-accounts', 'describe', runtimeEmail, '--project', projectId, '--format=value(email)'], {
    capture: true,
    quiet: true,
    allowFailure: true
  })) === runtimeEmail;
  if (!existingRuntimeAccount) {
    command('gcloud', ['iam', 'service-accounts', 'create', runtimeAccountName, '--display-name=Dynamax tenant runtime', '--project', projectId, '--quiet']);
  } else {
    process.stdout.write(`Using existing tenant runtime account ${runtimeEmail}.\n`);
  }
  for (const role of ['roles/datastore.user', 'roles/firebasecloudmessaging.admin']) {
    commandWithRetry('gcloud', ['projects', 'add-iam-policy-binding', projectId, `--member=serviceAccount:${runtimeEmail}`, `--role=${role}`, '--quiet']);
  }

  const keyFile = resolve(`.tenant-runtime-${projectId}.json`);
  try {
    command('gcloud', ['iam', 'service-accounts', 'keys', 'create', keyFile, `--iam-account=${runtimeEmail}`, '--project', projectId, '--quiet']);
    const serviceAccountKey = JSON.parse(readFileSync(keyFile, 'utf8'));
    const webConfig = await createFirebaseWebApp(projectId);
    const tenantControl = tenantControlKeyPair();
    const variables = deploymentVariables(projectId, runtimeEmail, webConfig, serviceAccountKey.private_key, tenantControl.privateKey);
    await configureCloudflareProject(projectId, variables);

    const firebaseConfig = edition === 'school'
      ? 'firebase.school.json'
      : edition === 'faith'
        ? 'firebase.church.json'
        : 'firebase.organization.json';
    command(npxCommand, ['--yes', 'firebase-tools@15.24.0', 'deploy', '--only', 'firestore:indexes', '--project', projectId, '--config', firebaseConfig, '--force', '--non-interactive']);
    command(npxCommand, [
      '--yes', 'wrangler@4.61.0', 'pages', 'deploy', deployDirectory,
      `--project-name=${projectId}`,
      '--branch=main',
      `--commit-hash=${clean(process.env.GITHUB_SHA || 'tenant-pool')}`,
      '--commit-dirty=false'
    ], { env: { CLOUDFLARE_ACCOUNT_ID: cloudflareAccountId, CLOUDFLARE_API_TOKEN: cloudflareToken } });

    const slot = {
      Edition: edition,
      FirebaseProjectId: projectId,
      CloudflareProject: projectId,
      WorkspaceId: projectId,
      PortalUrl: `https://${projectId}.pages.dev`,
      Region: region,
      Status: clean(options.status || 'Ready'),
      SanitizedAt: clean(options.sanitizedAt),
      ProvisioningBatchId: requestReference,
      BillingAccountId: billingVerified ? billingAccount : '',
      BillingVerifiedAt: billingVerified ? new Date().toISOString() : '',
      TenantControlPublicKey: tenantControl.publicKey
    };
    await platformApi({ action: 'register', slot });
    return slot;
  } finally {
    rmSync(keyFile, { force: true });
  }
}

async function main() {
  let preparedDeployment = false;
  try {
    requireConfiguration();
    const poolState = applyChanges ? await platformApi({ action: 'load' }) : {};
    const existingSlots = (poolState.slots || []).filter((slot) => slot.ProvisioningBatchId === requestReference
      && ['ready', 'assigned', 'reserved'].includes(lower(slot.Status)));
    const existingIds = new Set(existingSlots.map((slot) => clean(slot.FirebaseProjectId)));
    const candidateIds = precreatedProjectIds.length
      ? precreatedProjectIds
      : Array.from({ length: boundedInteger(request.Count, count, 20) }, (_, index) => generatedProjectId(index + 1));
    const plannedIds = candidateIds.filter((projectId) => !existingIds.has(projectId)).slice(0, count);
    if (plannedIds.length < count) throw new Error(`Only ${plannedIds.length} unregistered project IDs are available for the ${count} remaining project(s) in request ${requestReference}.`);
    process.stdout.write(`${applyChanges ? 'Provisioning' : 'Dry run for'} ${plannedIds.length} ${editionLabel(edition)} project(s): ${plannedIds.join(', ')}\n`);
    if (!applyChanges) {
      writeFileSync('tenant-provision-result.json', JSON.stringify({ dryRun: true, requestReference, plannedIds }, null, 2));
      return;
    }
    createdProjects.push(...existingSlots);
    if (plannedIds.length) {
      if (edition === 'school') {
        if (process.platform === 'win32') command('cmd.exe', ['/d', '/c', 'npm run test:school-deployment']);
        else command('npm', ['run', 'test:school-deployment']);
      }
      canLinkBilling = await verifyBillingAccess();
      preparedDeployment = true;
      preparePagesDeployment();
    }
    for (const projectId of plannedIds) {
      createdProjects.push(await provisionProject(projectId));
    }
    await platformApi({
      action: 'finish-request',
      request: {
        Reference: requestReference,
        Status: 'Completed',
        ProvisionedProjectIds: createdProjects.map((slot) => slot.FirebaseProjectId)
      }
    });
    writeFileSync('tenant-provision-result.json', JSON.stringify({ dryRun: false, requestReference, projects: createdProjects }, null, 2));
  } catch (error) {
    const failure = provisioningFailure(error);
    if (applyChanges && requestReference && platformPassword) {
      const attempt = Math.max(1, Number(request.Attempts) || 1);
      const retryMinutes = Math.min(360, 15 * (2 ** Math.min(5, attempt - 1)));
      await platformApi({
        action: 'finish-request',
        request: {
          Reference: requestReference,
          Status: failure.blocked ? 'Blocked' : 'Pending',
          BlockedCode: failure.code,
          NextAttemptAt: failure.blocked ? '' : new Date(Date.now() + retryMinutes * 60000).toISOString(),
          LastError: failure.message,
          ProvisionedProjectIds: createdProjects.map((slot) => slot.FirebaseProjectId)
        }
      });
      if (failure.blocked) {
        writeFileSync('tenant-provision-result.json', JSON.stringify({ dryRun: false, requestReference,
          status: 'Blocked', blockedCode: failure.code, message: failure.message,
          projects: createdProjects }, null, 2));
        process.stderr.write(`${failure.message}\n`);
      }
    }
    throw error;
  } finally {
    if (preparedDeployment) rmSync(deployDirectory, { recursive: true, force: true });
  }
}

const invokedDirectly = process.argv[1]
  && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invokedDirectly) {
  main().catch((error) => {
    process.stderr.write(`${error?.stack || error}\n`);
    process.exitCode = 1;
  });
}
