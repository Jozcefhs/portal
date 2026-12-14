const setupLoginForm = document.getElementById('setupLoginForm');
const setupForm = document.getElementById('setupForm');
const setupLoginStatus = document.getElementById('setupLoginStatus');
const setupStatus = document.getElementById('setupStatus');
const saveSetupButton = document.getElementById('saveSetupButton');
const settingsScopeField = document.getElementById('settingsScope');
const settingsBranchField = document.getElementById('settingsBranch');
const settingsScopeSummary = document.getElementById('settingsScopeSummary');
const settingsSaveScopeLabel = document.getElementById('settingsSaveScopeLabel');
const resetBranchSettingsButton = document.getElementById('resetBranchSettings');
const paystackConnectionPanel = document.getElementById('paystackConnectionPanel');
const paystackSecretKeyField = document.getElementById('paystackSecretKey');
const confirmPaystackReplacement = document.getElementById('confirmPaystackReplacement');
const connectPaystackButton = document.getElementById('connectPaystackButton');
const paystackConnectionStatus = document.getElementById('paystackConnectionStatus');
const checkPaystackActivationButton = document.getElementById('checkPaystackActivation');
const emailProviderPanel = document.getElementById('emailProviderPanel');
const connectGoogleEmailButton = document.getElementById('connectGoogleEmail');
const useBrevoEmailButton = document.getElementById('useBrevoEmail');
const inheritEmailProviderButton = document.getElementById('inheritEmailProvider');
const branchBrevoApiKey = document.getElementById('branchBrevoApiKey');
const connectBranchBrevoButton = document.getElementById('connectBranchBrevo');
const testEmailProviderButton = document.getElementById('testEmailProvider');
const emailProviderTestRecipient = document.getElementById('emailProviderTestRecipient');
const emailProviderStatus = document.getElementById('emailProviderStatus');
const academicPolicySection = document.getElementById('academic-policy-settings');
const academicPolicyIssues = document.getElementById('academicPolicyIssues');
const academicPolicyScopeMode = document.getElementById('academicPolicyScopeMode');
const academicPolicyInheritanceMode = document.getElementById('academicPolicyInheritanceMode');
const academicPolicyInheritanceHelp = document.getElementById('academicPolicyInheritanceHelp');
const activateAcademicPolicyButton = document.getElementById('activateAcademicPolicyButton');
const inheritAcademicPolicyButton = document.getElementById('inheritAcademicPolicyButton');
const requestedSettingsParams = new URLSearchParams(window.location.search);
const requestedSettingsBranch = (requestedSettingsParams.get('branch') || '').trim();
const requestedSettingsScope = requestedSettingsParams.get('scope') === 'branch' && requestedSettingsBranch
  ? 'branch'
  : 'organisation';
const requestedEmailConnection = String(
  requestedSettingsParams.get('emailConnection') || requestedSettingsParams.get('emailStatus') || ''
).trim().toLowerCase();
const requestedEmailMessage = String(
  requestedSettingsParams.get('emailMessage') || requestedSettingsParams.get('emailCode') || ''
).trim().slice(0, 240);
let unlockedPassword = '';
let settingsUnlocked = false;
let unlockingSettings = false;
let terminologyBranches = [];
const terminologyBranchField = document.getElementById('terminologyBranch');
const branchSchoolSectionModeField = document.getElementById('branchSchoolSectionMode');
function populateBranchTerminology(profile = {}) {
  terminologyBranches = Array.isArray(profile.AvailableBranches) ? profile.AvailableBranches : [];
  const previous = terminologyBranchField.value;
  terminologyBranchField.replaceChildren(...terminologyBranches.map((branch) => new Option(branch.Name || branch.Id, branch.Id)));
  if (terminologyBranches.some((branch) => branch.Id === previous)) terminologyBranchField.value = previous;
  updateBranchTerminologySelection();
}
function updateBranchTerminologySelection() {
  const branch = terminologyBranches.find((row) => row.Id === terminologyBranchField.value);
  branchSchoolSectionModeField.value = branch?.SchoolSectionMode || '';
  document.getElementById('terminologyBranchId').textContent = branch ? `Branch ID: ${branch.Id}` : '';
}
terminologyBranchField.addEventListener('change', updateBranchTerminologySelection);
document.getElementById('saveBranchSchoolSection').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (!window.DynamaxActionFeedback.begin(button, 'Saving terminology...')) return;
  const status = document.getElementById('branchSchoolSectionStatus');
  try {
    const response = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      action: 'saveBranchSchoolSection', password: unlockedPassword, SettingsScope: settingsScopeField.value,
      BranchId: settingsScopeField.value === 'branch' ? settingsBranchField.value : '',
      BranchSchoolSectionUpdate: { Id: terminologyBranchField.value, SchoolSectionMode: branchSchoolSectionModeField.value }
    }) });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not save branch terminology.');
    populateBranchTerminology(data.profile);
    status.textContent = `${data.message} Return to the staff portal and refresh its dashboard to load the new setting.`;
    status.className = 'status ok';
  } catch (error) {
    status.textContent = error.message;
    status.className = 'status bad';
  } finally { if (button.isConnected) window.DynamaxActionFeedback.end(button); }
});
let webLogoDataUrl = '';
let webLogoChanged = false;
let activeSettingsEdition = 'school';
let loadedAcademicPolicyView = null;
let academicPolicyRequestSequence = 0;
let settingsProfileRequestSequence = 0;
const policySectionSelector = document.getElementById('academicPolicySection');
const inheritedPolicyLabel = section => section === 'nursery' ? 'Primary policy' : section ? 'branch default' : 'organisation policy';
const policySettingsScope = () => settingsScopeField.value === 'branch' ||
  (settingsBranchField.options.length === 1 && policySectionSelector.value) ? 'branch' : 'organisation';
const selectedPolicySection = () => policySettingsScope() === 'branch' && policySectionSelector.value !== 'branch-default'
  ? policySectionSelector.value : '';
function policyTargetValue(scope) {
  if (scope?.Type === 'section') return scope.Id;
  return scope?.Type === 'branch' && settingsScopeField.value === 'organisation' ? 'branch-default' : '';
}
let loadedAcademicPolicyFormSnapshot = '';
let activeSettingsAccess = { scope: requestedSettingsScope, branchId: requestedSettingsBranch, scopeLocked: false };
let paystackConnectionMode = 'not-configured';
let paystackSelfServiceAvailable = false;
let paystackWorkspaceId = '';
let paystackActivationTracker = null;
let activeEmailProvider = 'brevo';
let emailProviderConnectionReady = false;
let emailProviderSelfServiceAvailable = false;
let emailConnectionCallbackHandled = false;
let emailProviderMode = 'inherit';
const organisationOnlyControlIds = [
  'organisationEdition', 'webLogoFile', 'removeWebLogo',
  'googleDocumentsUrl', 'subscriptionPlan', 'userLimit'
];
let academicPolicyTutorialUrl = '';
let academicPolicyTutorialLoaded = false;

function academicPolicyTutorialDestination(profile = {}) {
  let links = profile.TutorialLinks || {};
  if (typeof links === 'string') {
    try { links = JSON.parse(links); } catch (_error) { links = {}; }
  }
  const candidates = [links?.['Academic Policies'], links?.academicPolicies,
    links?.['Academic Management'], links?.academics, links?.Settings, profile.TutorialChannelUrl];
  for (const candidate of candidates) {
    try {
      const url = new URL(String(candidate || '').trim());
      if (url.protocol === 'https:' && [
        'youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be',
        'youtube-nocookie.com', 'www.youtube-nocookie.com'
      ].includes(url.hostname.toLowerCase()) && url.pathname !== '/') return url.href;
    } catch (_error) { /* Skip an unconfigured or invalid destination. */ }
  }
  return '';
}

async function preloadAcademicPolicyTutorial() {
  try {
    // The public profile overlays the published owner catalogue. Private
    // settings responses may still contain legacy organisation tutorial links.
    const response = await fetch('/api/settings');
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Tutorial links could not be loaded.');
    academicPolicyTutorialUrl = academicPolicyTutorialDestination(data.profile);
    academicPolicyTutorialLoaded = true;
  } catch (_error) {
    // Tutorials are optional; their availability must never prevent setup login.
    academicPolicyTutorialLoaded = false;
  }
}

async function openAcademicPolicyTutorial(event) {
  if (academicPolicyTutorialUrl) {
    // Keep this before the first await so mobile browsers retain the click's
    // user activation when opening the YouTube tab.
    window.open(academicPolicyTutorialUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  const button = event.currentTarget;
  if (!window.DynamaxActionFeedback.begin(button, 'Loading tutorial...')) return;
  try {
    if (!academicPolicyTutorialLoaded) await preloadAcademicPolicyTutorial();
    if (academicPolicyTutorialUrl) {
      // A retry required a network round trip. Let the next click perform the
      // open synchronously instead of creating a popup after the fetch.
      await window.DynamaxDialogs.alert({ title: 'Tutorial ready',
        message: 'The tutorial is ready. Select Tutorial again to open the video.', confirmText: 'Close' });
    } else if (academicPolicyTutorialLoaded) await window.DynamaxDialogs.alert({ title: 'Tutorial not published yet',
      message: 'The YouTube tutorial for academic policies has not been published yet.', confirmText: 'Close' });
    else await window.DynamaxDialogs.alert({ title: 'Tutorial unavailable',
      message: 'Tutorial links could not be loaded. Please try again.', confirmText: 'Close' });
  } finally {
    window.DynamaxActionFeedback.end(button);
  }
}

function installAcademicPolicyTutorial() {
  const heading = academicPolicySection?.querySelector('.settings-section-heading > div:last-child');
  if (!heading) return;
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'settings-text-button'; button.textContent = '▶ Tutorial';
  button.setAttribute('aria-label', 'Open the academic policies tutorial');
  button.addEventListener('click', openAcademicPolicyTutorial);
  heading.append(button);
}

const settingsTerminology = {
  school: {
    'settings-description': 'Manage your school identity, documents and portal experience.',
    'unlock-title': 'Unlock school settings',
    'sidebar-title': 'School settings',
    'profile-eyebrow': 'School profile',
    'name-label': 'School name',
    'code-label': 'School code',
    'email-label': 'School email',
    'phone-label': 'School phone',
    'address-label': 'School address',
    'name-format-label': 'Student and applicant name format',
    'documents-description': 'Set the default signatory and optional school-document alternatives.',
    'default-signatory-help': 'Used when a document-specific name is blank.',
    'web-logo-label': 'School web logo',
    'signatory-name': 'Example: Principal name',
    'signatory-title': 'Example: Principal',
    'portal-notice': 'Example: Admission into JSS 1 closes on Friday.'
  },
  faith: {
    'settings-description': 'Manage your church identity, documents and public portal experience.',
    'unlock-title': 'Unlock church settings',
    'sidebar-title': 'Church settings',
    'profile-eyebrow': 'Church profile',
    'name-label': 'Church name',
    'code-label': 'Church code',
    'email-label': 'Church email',
    'phone-label': 'Church phone',
    'address-label': 'Church address',
    'name-format-label': 'Member and personnel name format',
    'documents-description': 'Set the default signatory used on church documents and correspondence.',
    'default-signatory-help': 'Used as the standard signatory on generated church documents.',
    'web-logo-label': 'Church web logo',
    'signatory-name': 'Example: Senior Pastor name',
    'signatory-title': 'Example: Senior Pastor',
    'portal-notice': 'Example: Sunday service begins at 8:00 a.m.'
  },
  organization: {
    'settings-description': 'Manage your organisation identity, documents and public portal experience.',
    'unlock-title': 'Unlock organisation settings',
    'sidebar-title': 'Organisation settings',
    'profile-eyebrow': 'Organisation profile',
    'name-label': 'Organisation name',
    'code-label': 'Organisation code',
    'email-label': 'Organisation email',
    'phone-label': 'Organisation phone',
    'address-label': 'Organisation address',
    'name-format-label': 'Personnel and contact name format',
    'documents-description': 'Set the default signatory used on organisation documents and correspondence.',
    'default-signatory-help': 'Used as the standard signatory on generated organisation documents.',
    'web-logo-label': 'Organisation web logo',
    'signatory-name': 'Example: Director name',
    'signatory-title': 'Example: Director',
    'portal-notice': 'Example: Add an important public announcement.'
  }
};

function normalizeSettingsEdition(value) {
  const edition = String(value || '').trim().toLowerCase();
  if (['faith', 'church', 'religious', 'religious body', 'religious organisation', 'religious organization'].includes(edition)) return 'faith';
  if (['organization', 'organisation', 'other'].includes(edition)) return 'organization';
  return 'school';
}

function applyEditionTerminology(profile = {}) {
  const edition = normalizeSettingsEdition(profile.OrganisationEdition);
  activeSettingsEdition = edition;
  const copy = settingsTerminology[edition];
  document.querySelectorAll('[data-edition-copy]').forEach((node) => {
    const value = copy[node.dataset.editionCopy];
    if (value) node.textContent = value;
  });
  document.querySelectorAll('[data-edition-placeholder]').forEach((node) => {
    const value = copy[node.dataset.editionPlaceholder];
    if (value) node.placeholder = value;
  });
  document.querySelectorAll('[data-school-settings-only]').forEach((node) => {
    node.hidden = edition !== 'school';
  });
  const editionField = document.getElementById('organisationEdition');
  if (editionField) {
    const labels = { school: 'School', faith: 'Church', organization: 'Other organisation' };
    editionField.innerHTML = `<option value="${edition}">${labels[edition]}</option>`;
    editionField.value = edition;
    editionField.disabled = true;
  }
  const visibleLinks = [...document.querySelectorAll('.settings-nav-link:not([hidden])')];
  visibleLinks.forEach((link, index) => {
    const number = link.querySelector(':scope > span');
    if (number) number.textContent = String(index + 1).padStart(2, '0');
  });
  const activeLink = document.querySelector('.settings-nav-link.active');
  if (activeLink?.hidden) {
    activeLink.classList.remove('active');
    visibleLinks[0]?.classList.add('active');
  }
}

function setStatus(message, type) {
  setupStatus.textContent = message || '';
  setupStatus.className = 'status ' + (type || '');
}

function setLoginStatus(message, type) {
  setupLoginStatus.textContent = message || '';
  setupLoginStatus.className = 'status ' + (type || '');
}

function paystackConfigured() {
  return paystackConnectionMode !== 'not-configured' || Boolean(paystackActivationTracker?.pending());
}

function setPaystackConnectionStatus(message, type = '') {
  if (!paystackConnectionStatus) return;
  paystackConnectionStatus.textContent = message || '';
  paystackConnectionStatus.className = `status paystack-connection-status ${type}`.trim();
}

function updatePaystackConnectionUI(profile = {}) {
  const workspaceId = String(profile.WorkspaceId || paystackWorkspaceId || window.location.host);
  if (!paystackActivationTracker || workspaceId !== paystackWorkspaceId) {
    paystackWorkspaceId = workspaceId;
    let storage;
    try { storage = window.sessionStorage; } catch (_error) { /* Private browsing may block storage. */ }
    paystackActivationTracker = window.DynamaxPaystackConnectionStatus.createTracker(storage, workspaceId);
  }
  const pending = paystackActivationTracker.reconcile(profile);
  paystackConnectionMode = String(profile.PaystackConnectionMode || paystackConnectionMode || 'not-configured').trim().toLowerCase();
  paystackSelfServiceAvailable = profile.PaystackSelfServiceAvailable === true;
  const configured = paystackConfigured();
  const display = window.DynamaxPaystackConnectionStatus.presentation(paystackConnectionMode, pending);
  const state = document.getElementById('paystackConnectionState');
  const badge = document.getElementById('paystackConnectionBadge');
  const confirmation = document.getElementById('paystackReplaceConfirmation');
  const webhook = document.getElementById('paystackWebhookUrl');
  if (state) state.textContent = display.title;
  if (badge) {
    badge.textContent = display.badge;
    badge.classList.toggle('is-connected', configured);
    badge.classList.toggle('is-live', display.live);
  }
  if (checkPaystackActivationButton) checkPaystackActivationButton.hidden = !configured;
  if (confirmation) confirmation.hidden = !configured;
  if (confirmPaystackReplacement && !configured) confirmPaystackReplacement.checked = false;
  if (connectPaystackButton) connectPaystackButton.textContent = configured ? 'Replace Paystack account' : 'Connect Paystack';
  if (webhook) webhook.textContent = `${window.location.origin}/api/paystack-webhook`;
  if (!paystackSelfServiceAvailable) {
    setPaystackConnectionStatus('This tenant still needs the one-time secure onboarding upgrade before it can connect Paystack.', 'bad');
  } else {
    setPaystackConnectionStatus(display.message, pending || !configured ? '' : 'ok');
  }
}

function setEmailProviderStatus(message, type = '') {
  if (!emailProviderStatus) return;
  emailProviderStatus.textContent = message || '';
  emailProviderStatus.className = `status email-provider-status ${type}`.trim();
}

function updateEmailProviderUI(profile = {}) {
  emailProviderMode = profile.EmailProviderMode === 'independent' ? 'independent' : 'inherit';
  if (branchBrevoApiKey) branchBrevoApiKey.value = '';
  const configuredProvider = String(profile.EmailProvider || activeEmailProvider || 'brevo').trim().toLowerCase();
  activeEmailProvider = ['brevo', 'gmail'].includes(configuredProvider) ? configuredProvider : 'unsupported';
  emailProviderConnectionReady = profile.EmailProviderConnectionReady === true;
  emailProviderSelfServiceAvailable = profile.EmailProviderSelfServiceAvailable === true;
  const connectedEmail = String(profile.GmailConnectedEmail || '').trim();
  const isGoogle = activeEmailProvider === 'gmail';
  const isUnsupported = activeEmailProvider === 'unsupported';
  const state = document.getElementById('emailProviderState');
  const account = document.getElementById('emailProviderAccount');
  const badge = document.getElementById('emailProviderBadge');
  if (state) state.textContent = isGoogle
    ? 'Google Workspace / Gmail'
    : isUnsupported ? 'Unsupported provider configuration' : 'Brevo';
  if (account) {
    account.textContent = isUnsupported
      ? 'Online email is disabled until the deployment provider is corrected.'
      : isGoogle
      ? connectedEmail ? `Connected mailbox: ${connectedEmail}` : 'No connected Google mailbox reported.'
      : emailProviderConnectionReady
        ? 'The existing encrypted Brevo credential is active.'
        : 'Brevo is selected but its secure credential is not ready.';
  }
  if (badge) {
    badge.textContent = emailProviderConnectionReady ? 'Ready' : 'Setup required';
    badge.classList.toggle('is-ready', emailProviderConnectionReady);
    badge.classList.toggle('is-google', isGoogle);
  }
  if (connectGoogleEmailButton) {
    connectGoogleEmailButton.textContent = isGoogle ? 'Reconnect Google account' : 'Connect Google account';
  }
  if (useBrevoEmailButton) useBrevoEmailButton.hidden = !isGoogle && !isUnsupported;
  if (emailProviderTestRecipient && !emailProviderTestRecipient.value) {
    emailProviderTestRecipient.value = String(profile.SchoolEmail || '').trim();
  }
  if (isUnsupported) {
    setEmailProviderStatus('The deployed EMAIL_PROVIDER value is unsupported. Choose Brevo or reconnect Google before sending email.', 'bad');
  } else if (!emailProviderSelfServiceAvailable) {
    setEmailProviderStatus(emailProviderConnectionReady
      ? 'Email delivery is ready. Provider changes require the secure self-service deployment upgrade.'
      : 'Secure email-provider self-service is not available for this deployment.', emailProviderConnectionReady ? '' : 'bad');
  } else if (emailProviderConnectionReady) {
    setEmailProviderStatus(`${isGoogle ? 'Google' : 'Brevo'} email delivery is ready.`, 'ok');
  } else {
    setEmailProviderStatus(isGoogle
      ? 'Reconnect the Google account to complete email delivery setup.'
      : 'Connect Google, or ask the platform administrator to configure Brevo.', 'bad');
  }
}

function handleEmailConnectionCallback() {
  if (!requestedEmailConnection || emailConnectionCallbackHandled) return;
  emailConnectionCallbackHandled = true;
  const succeeded = ['connected', 'success', 'ready'].includes(requestedEmailConnection);
  const message = requestedEmailMessage || (succeeded
    ? 'Google email connected successfully.'
    : 'Google email could not be connected. Please try again.');
  setEmailProviderStatus(message, succeeded ? 'ok' : 'bad');
  setStatus(message, succeeded ? 'ok' : 'bad');
  const cleanUrl = new URL(window.location.href);
  ['emailConnection', 'emailMessage', 'emailProvider', 'emailStatus', 'emailCode'].forEach((key) => cleanUrl.searchParams.delete(key));
  cleanUrl.hash = 'document-settings';
  window.history.replaceState({}, '', cleanUrl);
}

async function requestEmailProviderAction(action, extra = {}) {
  const response = await fetch('/api/email-provider-connection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      password: unlockedPassword,
      SettingsScope: settingsScopeField.value,
      BranchId: settingsScopeField.value === 'branch' ? settingsBranchField.value : '',
      ...extra
    })
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.message || 'The email-provider request could not be completed.');
  return data;
}

function announceSettingsChange() {
  try {
    [...Array(sessionStorage.length).keys()]
      .map((index) => sessionStorage.key(index))
      .filter((key) => key && key.startsWith('dynamax-public-api:settings'))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch (_error) {
    // Storage may be unavailable in private browsing; the server save still succeeds.
  }
  try {
    localStorage.setItem('dynamax:settings-revision', `${Date.now()}`);
  } catch (_error) {
    // Cross-tab refresh is an enhancement; navigation and manual refresh also reload settings.
  }
}

function setField(id, value) {
  const node = document.getElementById(id);
  if (node) node.value = value || '';
}

function policyField(id) {
  return document.getElementById(id);
}

function policyNumber(id, fallback = null) {
  const value = policyField(id)?.value?.trim();
  if (value === '' || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function policyList(id) {
  const seen = new Set();
  return String(policyField(id)?.value || '').split(',').map((item) => item.trim()).filter((item) => {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function createPolicySelect(options, value, label) {
  const select = document.createElement('select');
  select.setAttribute('aria-label', label);
  options.forEach(([optionValue, optionLabel]) => {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = optionLabel;
    select.appendChild(option);
  });
  select.value = value || options[0][0];
  return select;
}

function createPolicyInput(type, value, label, attributes = {}) {
  const input = document.createElement('input');
  input.type = type;
  input.value = value ?? '';
  input.setAttribute('aria-label', label);
  Object.entries(attributes).forEach(([key, attributeValue]) => input.setAttribute(key, attributeValue));
  return input;
}

function createAcademicComponentRow(component = {}, index = 0) {
  const row = document.createElement('div');
  row.className = 'academic-policy-row academic-component-grid';
  row.dataset.policyId = component.Id || '';
  const name = createPolicyInput('text', component.Name, 'Assessment component name');
  const maximum = createPolicyInput('number', component.MaximumScore, 'Maximum score', { min: '0', step: '0.01' });
  const weight = createPolicyInput('number', component.WeightPercentage, 'Weight percentage', { min: '0', max: '100', step: '0.01' });
  const source = createPolicySelect([
    ['any', 'Any approved source'],
    ['manual', 'Manual scorebook'],
    ['spreadsheet', 'Spreadsheet import'],
    ['built-in-cbt', 'Built-in CBT'],
    ['external-cbt', 'External CBT']
  ], component.SourceMode || 'any', 'Allowed score source');
  const required = createPolicyInput('checkbox', '', 'Required assessment component');
  required.checked = component.Required !== false;
  const split = createPolicyInput('checkbox', '', 'Separate this component into Objective (A) and Theory (B) scorebook fields');
  split.checked = component.ScoreEntryMode === 'objective-theory';
  const configuredMaximum = Number(component.MaximumScore || 0);
  const objective = createPolicyInput(
    'number',
    component.ObjectiveMaximumScore ?? (split.checked ? configuredMaximum / 2 : configuredMaximum),
    'Objective (A) maximum score',
    { min: '0', step: '0.01' }
  );
  const theory = createPolicyInput(
    'number',
    component.TheoryMaximumScore ?? (split.checked ? configuredMaximum / 2 : 0),
    'Theory (B) maximum score',
    { min: '0', step: '0.01' }
  );
  const midTerm = createPolicyInput('checkbox', '', 'Include in mid-term result');
  midTerm.checked = Boolean(component.MidTermIncluded);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'academic-remove-row';
  remove.setAttribute('aria-label', `Remove assessment component ${index + 1}`);
  remove.textContent = '×';
  remove.addEventListener('click', () => row.remove());
  const syncSplitFields = () => {
    const enabled = split.checked;
    objective.disabled = !enabled;
    theory.disabled = !enabled;
    maximum.readOnly = enabled;
    source.disabled = enabled;
    if (enabled) {
      source.value = 'built-in-cbt';
      if (Number(objective.value || 0) <= 0 || Number(theory.value || 0) <= 0) {
        const current = Number(maximum.value || 0);
        const a = current > 0 ? Math.floor(current / 2) : 0;
        objective.value = a;
        theory.value = Math.max(0, current - a);
      }
      maximum.value = Number(objective.value || 0) + Number(theory.value || 0);
    }
  };
  split.addEventListener('change', syncSplitFields);
  objective.addEventListener('input', syncSplitFields);
  theory.addEventListener('input', syncSplitFields);
  row.append(name, maximum, weight, source, split, objective, theory, required, midTerm, remove);
  syncSplitFields();
  return row;
}

function createAcademicGradeRow(band = {}, index = 0) {
  const row = document.createElement('div');
  row.className = 'academic-policy-row academic-grade-grid';
  row.dataset.policyId = band.Id || '';
  const grade = createPolicyInput('text', band.Grade, 'Grade');
  const minimum = createPolicyInput('number', band.MinimumPercentage, 'Minimum percentage', { min: '0', max: '100', step: '0.01' });
  const maximum = createPolicyInput('number', band.MaximumPercentage, 'Maximum percentage', { min: '0', max: '100', step: '0.01' });
  const point = createPolicyInput('number', band.GradePoint, 'Grade point', { min: '0', step: '0.01' });
  const classification = createPolicySelect([['pass', 'Pass'], ['probation', 'Probation'], ['fail', 'Fail']], band.Classification || 'pass', 'Pass, probation or fail classification');
  const remark = createPolicyInput('text', band.Remark, 'Grade remark');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'academic-remove-row';
  remove.setAttribute('aria-label', `Remove grade band ${index + 1}`);
  remove.textContent = '×';
  remove.addEventListener('click', () => row.remove());
  row.append(grade, minimum, maximum, point, classification, remark, remove);
  return row;
}

function createAcademicCumulativeTermRow(term = {}, index = 0) {
  const row = document.createElement('div');
  row.className = 'academic-policy-row academic-cumulative-grid';
  row.dataset.policyId = term.Id || '';
  row.dataset.termId = term.TermId || '';
  const name = createPolicyInput('text', term.TermName, 'Academic term name', { placeholder: 'First Term' });
  const weight = createPolicyInput('number', term.WeightPercentage, 'Cumulative weight percentage', { min: '0', max: '100', step: '0.01' });
  const required = createPolicyInput('checkbox', '', 'Required for cumulative result');
  required.checked = term.Required !== false;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'academic-remove-row';
  remove.setAttribute('aria-label', `Remove cumulative term ${index + 1}`);
  remove.textContent = '×';
  remove.addEventListener('click', () => row.remove());
  row.append(name, weight, required, remove);
  return row;
}

function renderAcademicComponents(components = []) {
  const container = policyField('academicComponents');
  container.replaceChildren(...components.map(createAcademicComponentRow));
}

function renderAcademicGradeBands(bands = []) {
  const container = policyField('academicGradeBands');
  container.replaceChildren(...bands.map(createAcademicGradeRow));
}

function renderAcademicCumulativeTerms(terms = []) {
  const container = policyField('academicCumulativeTerms');
  container.replaceChildren(...terms.map(createAcademicCumulativeTermRow));
}

function updateAcademicPolicyConditionalFields() {
  const feeMode = policyField('academicFeeClearanceMode')?.value || 'unconfigured';
  document.querySelectorAll('[data-fee-policy-field]').forEach((field) => {
    field.hidden = field.dataset.feePolicyField !== feeMode;
  });
  const promotionSelect = policyField('academicPromotionMode');
  const promotionMode = promotionSelect?.value || 'unconfigured';
  const secondaryRules = promotionSelect?.querySelector('option[value="division-rules"]');
  if (secondaryRules) {
    const lowerSchool = ['primary', 'nursery'].includes(selectedPolicySection());
    secondaryRules.hidden = lowerSchool && promotionMode !== 'division-rules';
  }
  document.querySelectorAll('[data-promotion-policy-field]').forEach((group) => {
    const active = group.dataset.promotionPolicyField === promotionMode;
    group.hidden = !active;
    group.querySelectorAll('input, select, textarea, button').forEach((field) => { field.disabled = !active; });
  });
  document.querySelectorAll('[data-promotion-shared-fields]').forEach((group) => {
    const active = ['criteria', 'division-rules'].includes(promotionMode);
    group.hidden = !active;
    group.querySelectorAll('input, select, textarea').forEach((field) => { field.disabled = !active; });
  });
  const probationResitPass = policyField('academicProbationResitPassPercentage');
  if (probationResitPass) {
    probationResitPass.disabled = !['criteria', 'division-rules'].includes(promotionMode)
      || policyField('academicProbationResitEnabled')?.value !== 'YES';
  }
}

function renderAcademicPolicy(policy = {}) {
  const result = policy.ResultAccess || {};
  const clearance = result.FinancialClearance || {};
  const position = policy.Position || {};
  const assessment = policy.Assessment || {};
  const midTerm = policy.MidTerm || {};
  const cumulative = policy.Cumulative || {};
  const promotion = policy.Promotion || {};
  const probationResit = promotion.ProbationResit || {};
  const juniorPromotion = promotion.JuniorSecondary || {};
  const seniorPromotion = promotion.SeniorSecondary || {};
  setField('academicResultVisibility', result.VisibilityMode || 'unconfigured');
  setField('academicFeeClearanceMode', clearance.Mode || 'unconfigured');
  setField('academicMinimumPaidPercentage', clearance.MinimumPaidPercentage ?? 100);
  setField('academicMaximumOutstanding', clearance.MaximumOutstanding ?? 0);
  setField('academicFeeCategoryIds', (clearance.FeeCategoryIds || []).join(', '));
  policyField('academicAllowManualExemptions').checked = clearance.AllowManualExemptions !== false;
  setField('academicPositionMode', position.Mode || 'unconfigured');
  setField('academicTieMode', position.TieMode || 'competition');
  setField('academicMinimumAssessedSubjects', position.MinimumAssessedSubjects || 1);
  const midTermIds = new Set(midTerm.ComponentIds || []);
  renderAcademicComponents((assessment.Components || []).map((component) => ({
    ...component,
    MidTermIncluded: midTermIds.has(component.Id)
  })));
  policyField('academicMidTermEnabled').checked = midTerm.Enabled === true;
  renderAcademicGradeBands(assessment.GradeBands || []);
  renderAcademicCumulativeTerms(cumulative.Terms || []);
  setField('academicMissingTermMode', cumulative.MissingTermMode || 'block');
  setField('academicMissingSubjectMode', cumulative.MissingSubjectMode || 'block');
  policyField('academicIncludeTransferredResults').checked = cumulative.IncludeTransferredResults !== false;
  setField('academicPromotionMode', promotion.Mode || 'unconfigured');
  setField('academicProbationResitEnabled', probationResit.Enabled === true ? 'YES' : 'NO');
  setField('academicProbationResitPassPercentage', probationResit.PassPercentage ?? 50);
  setField('academicMinimumOverallAverage', promotion.MinimumOverallAverage ?? '');
  setField('academicRequiredCoreSubjects', (promotion.RequiredCoreSubjectIds || []).join(', '));
  setField('academicMaximumFailedSubjects', promotion.MaximumFailedSubjects ?? '');
  setField('academicMinimumAttendance', promotion.MinimumAttendancePercentage ?? '');
  setField('academicRequireAllTerms', promotion.RequireAllTerms === false ? 'NO' : 'YES');
  setField('academicManualReviewMinimum', promotion.ManualReviewMinimum ?? '');
  setField('academicManualReviewMaximum', promotion.ManualReviewMaximum ?? '');
  setField('academicJuniorPromotedMinimum', juniorPromotion.PromotedMinimumAverage ?? '');
  setField('academicJuniorProbationMinimum', juniorPromotion.ProbationMinimumAverage ?? '');
  setField('academicSeniorCreditMinimum', seniorPromotion.CreditMinimumPercentage ?? '');
  setField('academicSeniorCoreSubjectCount', seniorPromotion.ExpectedCoreSubjectCount ?? '');
  setField('academicSeniorPromotedCredits', seniorPromotion.PromotedMinimumCredits ?? '');
  setField('academicSeniorPromotedRequiredSubjects', (seniorPromotion.PromotedRequiredSubjectIds || []).join(', '));
  setField('academicSeniorPromotedRequiredMode', seniorPromotion.PromotedRequiredSubjectMode || 'all');
  setField('academicSeniorProbationCredits', seniorPromotion.ProbationCreditCount ?? '');
  setField('academicSeniorProbationCreditMode', seniorPromotion.ProbationCreditCountMode || 'exactly');
  setField('academicSeniorProbationRequiredSubjects', (seniorPromotion.ProbationRequiredSubjectIds || []).join(', '));
  setField('academicSeniorProbationRequiredMode', seniorPromotion.ProbationRequiredSubjectMode || 'any');
  updateAcademicPolicyConditionalFields();
}

function academicPolicyFromForm() {
  const components = [...policyField('academicComponents').children].map((row, index) => {
    const [name, maximum, weight, source, split, objective, theory, required] = row.children;
    return {
      Id: row.dataset.policyId,
      Name: name.value,
      MaximumScore: Number(maximum.value || 0),
      WeightPercentage: Number(weight.value || 0),
      SourceMode: source.value,
      ScoreEntryMode: split.checked ? 'objective-theory' : 'single',
      ObjectiveMaximumScore: split.checked ? Number(objective.value || 0) : Number(maximum.value || 0),
      TheoryMaximumScore: split.checked ? Number(theory.value || 0) : 0,
      Required: required.checked,
      Order: index + 1
    };
  });
  const midTermComponentIds = [...policyField('academicComponents').children]
    .map((row, index) => row.children[8]?.checked
      ? row.dataset.policyId || components[index]?.Id || String(components[index]?.Name || '')
        .trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
      : '')
    .filter(Boolean);
  const gradeBands = [...policyField('academicGradeBands').children].map((row, index) => {
    const [grade, minimum, maximum, point, classification, remark] = row.children;
    return {
      Id: row.dataset.policyId,
      Grade: grade.value,
      MinimumPercentage: Number(minimum.value || 0),
      MaximumPercentage: Number(maximum.value || 0),
      GradePoint: Number(point.value || 0),
      Classification: classification.value,
      Remark: remark.value,
      Order: index + 1
    };
  });
  const cumulativeTerms = [...policyField('academicCumulativeTerms').children].map((row, index) => {
    const [name, weight, required] = row.children;
    return {
      Id: row.dataset.policyId,
      TermId: row.dataset.termId,
      TermName: name.value,
      WeightPercentage: Number(weight.value || 0),
      Required: required.checked,
      Order: index + 1
    };
  });
  return {
    ResultAccess: {
      VisibilityMode: policyField('academicResultVisibility').value,
      FinancialClearance: {
        Mode: policyField('academicFeeClearanceMode').value,
        MinimumPaidPercentage: policyNumber('academicMinimumPaidPercentage', 100),
        MaximumOutstanding: policyNumber('academicMaximumOutstanding', 0),
        FeeCategoryIds: policyList('academicFeeCategoryIds'),
        // Preserve legacy fields without presenting unsupported access switches.
        RecognizeScholarships: loadedAcademicPolicyView?.Policy?.ResultAccess?.FinancialClearance?.RecognizeScholarships !== false,
        RecognizePaymentPlans: loadedAcademicPolicyView?.Policy?.ResultAccess?.FinancialClearance?.RecognizePaymentPlans !== false,
        AllowManualExemptions: policyField('academicAllowManualExemptions').checked
      }
    },
    Position: {
      Mode: policyField('academicPositionMode').value,
      TieMode: policyField('academicTieMode').value,
      MinimumAssessedSubjects: policyNumber('academicMinimumAssessedSubjects', 1)
    },
    Assessment: { Components: components, GradeBands: gradeBands },
    MidTerm: {
      Enabled: policyField('academicMidTermEnabled').checked,
      ComponentIds: midTermComponentIds
    },
    Cumulative: {
      Terms: cumulativeTerms,
      MissingTermMode: policyField('academicMissingTermMode').value,
      MissingSubjectMode: policyField('academicMissingSubjectMode').value,
      IncludeTransferredResults: policyField('academicIncludeTransferredResults').checked
    },
    Promotion: {
      Mode: policyField('academicPromotionMode').value,
      ProbationResit: {
        Enabled: policyField('academicProbationResitEnabled').value === 'YES',
        PassPercentage: policyNumber('academicProbationResitPassPercentage', 50)
      },
      MinimumOverallAverage: policyNumber('academicMinimumOverallAverage'),
      RequiredCoreSubjectIds: policyList('academicRequiredCoreSubjects'),
      MaximumFailedSubjects: policyNumber('academicMaximumFailedSubjects'),
      MinimumAttendancePercentage: policyNumber('academicMinimumAttendance'),
      RequireAllTerms: policyField('academicRequireAllTerms').value === 'YES',
      ManualReviewMinimum: policyNumber('academicManualReviewMinimum'),
      ManualReviewMaximum: policyNumber('academicManualReviewMaximum'),
      JuniorSecondary: {
        PromotedMinimumAverage: policyNumber('academicJuniorPromotedMinimum'),
        ProbationMinimumAverage: policyNumber('academicJuniorProbationMinimum')
      },
      SeniorSecondary: {
        CreditMinimumPercentage: policyNumber('academicSeniorCreditMinimum'),
        ExpectedCoreSubjectCount: policyNumber('academicSeniorCoreSubjectCount'),
        PromotedMinimumCredits: policyNumber('academicSeniorPromotedCredits'),
        PromotedRequiredSubjectIds: policyList('academicSeniorPromotedRequiredSubjects'),
        PromotedRequiredSubjectMode: policyField('academicSeniorPromotedRequiredMode').value,
        ProbationCreditCount: policyNumber('academicSeniorProbationCredits'),
        ProbationCreditCountMode: policyField('academicSeniorProbationCreditMode').value,
        ProbationRequiredSubjectIds: policyList('academicSeniorProbationRequiredSubjects'),
        ProbationRequiredSubjectMode: policyField('academicSeniorProbationRequiredMode').value
      }
    }
  };
}

function renderAcademicPolicyIssues(issues = [], hasDraft = false) {
  const validation = academicPolicyIssues.closest('.academic-policy-validation');
  academicPolicyIssues.replaceChildren();
  if (!issues.length && hasDraft) {
    const item = document.createElement('li');
    item.textContent = 'The draft is complete and ready for activation.';
    academicPolicyIssues.appendChild(item);
    validation.classList.add('ready');
    return;
  }
  validation.classList.remove('ready');
  const controls = {
    RESULT_VISIBILITY_REQUIRED: 'academicResultVisibility',
    FEE_CLEARANCE_REQUIRED: 'academicFeeClearanceMode',
    POSITION_POLICY_REQUIRED: 'academicPositionMode',
    PROMOTION_POLICY_REQUIRED: 'academicPromotionMode'
  };
  const entries = issues.length ? issues : [{ message: 'Save a draft to validate this policy.' }];
  entries.forEach(({ code, message }) => {
    const item = document.createElement('li');
    if (controls[code]) {
      const link = document.createElement('a');
      link.href = '#' + controls[code];
      link.textContent = message;
      item.appendChild(link);
    } else {
      item.textContent = message;
    }
    academicPolicyIssues.appendChild(item);
  });
}

function renderAcademicPolicyView(view = {}, message = '') {
  loadedAcademicPolicyView = view;
  renderAcademicPolicy(view.Policy || {});
  const hasDraft = Boolean(view.DraftRevisionId);
  const branchMode = policySettingsScope() === 'branch';
  const section = view.Scope?.Type === 'section' ? view.Scope.Id : '';
  const active = Boolean(view.ActiveRevisionId);
  const effectiveActive = active || (Array.isArray(view.Sources) && view.Sources.length > 0);
  const inheritanceMode = branchMode && view.InheritanceMode === 'independent' ? 'independent' : 'inherit';
  if (academicPolicyScopeMode) academicPolicyScopeMode.hidden = !branchMode || Boolean(section);
  if (academicPolicyInheritanceMode) academicPolicyInheritanceMode.value = inheritanceMode;
  if (academicPolicyInheritanceHelp) {
    academicPolicyInheritanceHelp.textContent = inheritanceMode === 'independent'
      ? 'Independent mode is active for this draft or policy. Its complete academic rules and test components are isolated from later organisation changes.'
      : 'Organisation policy changes continue to flow into this branch except where an activated branch override differs.';
  }
  policyField('academicPolicyStateTitle').textContent = hasDraft && view.DraftRevisionId !== view.ActiveRevisionId
    ? 'Draft saved; activation pending'
    : branchMode && !active && effectiveActive
      ? 'Inheriting organisation academic policy'
      : active
        ? branchMode ? 'Active branch academic policy' : 'Active academic policy'
        : 'No active academic policy';
  const sourceSummary = branchMode
    ? inheritanceMode === 'independent'
      ? 'This branch is isolated from organisation academic-policy and test-component changes.'
      : 'This branch currently follows the organisation policy plus any activated branch differences.'
    : '';
  const stateSummary = message || (hasDraft
    ? `${view.Period?.Session || ''} / ${view.Period?.Term || ''} · ${view.Scope?.Type || 'organisation'} scope`
    : 'Complete and save a draft before activation.');
  policyField('academicPolicyStateSummary').textContent = [stateSummary, sourceSummary].filter(Boolean).join(' ');
  renderAcademicPolicyIssues(view.ActivationIssues || [], hasDraft);
  activateAcademicPolicyButton.disabled = !view.CanActivate;
  inheritAcademicPolicyButton.hidden = !branchMode;
  inheritAcademicPolicyButton.textContent = 'Use ' + inheritedPolicyLabel(section);
  if (section) {
    const label = { nursery: 'Nursery', primary: 'Primary', secondary: 'Secondary' }[section];
    policyField('academicPolicyStateTitle').textContent = label + (hasDraft ? ' · Draft awaiting activation' : active ? ' · Active section policy' : ' · Using ' + inheritedPolicyLabel(section));
    policyField('academicPolicyStateSummary').textContent = [view.Period.Session, view.Period.Term, settingsBranchField.selectedOptions[0]?.textContent].join(' · ');
  }
  loadedAcademicPolicyFormSnapshot = JSON.stringify(academicPolicyFromForm());
}

function academicPolicyRequestBody(action, extra = {}) {
  const session = policyField('academicPolicySession').value.trim();
  const term = policyField('academicPolicyTerm').value.trim();
  if (!session || !term) throw new Error('Enter the academic session and term before loading or saving a policy.');
  const section = selectedPolicySection();
  const scope = policySettingsScope();
  if (action === 'activate' && (loadedAcademicPolicyFormSnapshot !== JSON.stringify(academicPolicyFromForm())
      || (!section && scope === 'branch' && loadedAcademicPolicyView?.InheritanceMode !== academicPolicyInheritanceMode?.value))) {
    throw new Error('Save the changed academic policy as a draft before activating it.');
  }
  if (action !== 'load' && (!loadedAcademicPolicyView?.RevisionToken
      || loadedAcademicPolicyView.Period?.Session !== session || loadedAcademicPolicyView.Period?.Term !== term
      || loadedAcademicPolicyView.Scope?.Type !== (section ? 'section' : scope)
      || (section && loadedAcademicPolicyView.Scope.Id !== section)
      || (scope === 'branch' && (section ? loadedAcademicPolicyView.Scope.BranchId : loadedAcademicPolicyView.Scope.Id) !== settingsBranchField.value))) {
    throw new Error('Load and review the academic policy for this scope, session and term before changing it.');
  }
  let sectionRuleChanges;
  if (action === 'saveDraft' && section) {
    const previous = JSON.parse(loadedAcademicPolicyFormSnapshot);
    sectionRuleChanges = ['ResultAccess', 'Position', 'Promotion', 'Cumulative'].filter(group =>
      JSON.stringify(previous[group]) !== JSON.stringify(extra.policy[group]));
  }
  return {
    action,
    SectionRuleChanges: sectionRuleChanges,
    RevisionToken: loadedAcademicPolicyView?.RevisionToken,
    DraftRevisionId: loadedAcademicPolicyView?.DraftRevisionId,
    password: unlockedPassword,
    SettingsScope: scope,
    PolicySection: section,
    BranchId: scope === 'branch' ? settingsBranchField.value : '',
    InheritanceMode: scope === 'branch'
      ? academicPolicyInheritanceMode?.value || 'inherit'
      : 'independent',
    Session: session,
    Term: term,
    ...extra
  };
}

async function requestAcademicPolicy(action, extra = {}) {
  if (activeSettingsEdition !== 'school') return null;
  const body = academicPolicyRequestBody(action, extra);
  const pageScope = settingsScopeField.value;
  const branch = settingsBranchField.value;
  const target = policySectionSelector.value;
  const sequence = ++academicPolicyRequestSequence;
  const response = await fetch('/api/academic-policy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (sequence !== academicPolicyRequestSequence || pageScope !== settingsScopeField.value
      || target !== policySectionSelector.value || branch !== settingsBranchField.value
      || body.Session !== policyField('academicPolicySession').value.trim() || body.Term !== policyField('academicPolicyTerm').value.trim()) return null;
  if (!response.ok || !data.ok) {
    const error = new Error(data.message || 'Academic policy request failed.');
    error.issues = data.issues || [];
    throw error;
  }
  if (body.PreferActive) policySectionSelector.value = policyTargetValue(data.view?.Scope);
  renderAcademicPolicyView(data.view || {}, data.message);
  return data.view || {};
}

async function loadAcademicPolicy({ silent = false, preferActive = false } = {}) {
  if (!settingsUnlocked || activeSettingsEdition !== 'school') return null;
  const session = policyField('academicPolicySession')?.value.trim();
  const term = policyField('academicPolicyTerm')?.value.trim();
  if (!session || !term) {
    loadedAcademicPolicyView = null;
    policyField('academicPolicyStateTitle').textContent = 'Academic period required';
    policyField('academicPolicyStateSummary').textContent = 'Enter a session and term, then load the policy.';
    activateAcademicPolicyButton.disabled = true;
    return null;
  }
  try {
    return await requestAcademicPolicy('load', preferActive ? {
      PreferActive: true, PolicySection: '', SettingsScope: settingsScopeField.value,
      BranchId: settingsScopeField.value === 'branch' ? settingsBranchField.value : '',
      DiscoveryBranchId: settingsBranchField.options.length === 1 ? settingsBranchField.value : ''
    } : {});
  } catch (error) {
    if (!silent) throw error;
    loadedAcademicPolicyView = null;
    policyField('academicPolicyStateTitle').textContent = 'Policy could not be loaded';
    policyField('academicPolicyStateSummary').textContent = error.message;
    activateAcademicPolicyButton.disabled = true;
    return null;
  }
}

function revealRequestedSettingsSection() {
  const sectionId = requestedEmailConnection ? 'document-settings' : window.location.hash.slice(1);
  const section = sectionId ? document.getElementById(sectionId) : null;
  if (!section || section.hidden) return;
  document.querySelectorAll('.settings-nav-link').forEach((link) => {
    link.classList.toggle('active', link.getAttribute('href') === `#${sectionId}`);
  });
  window.requestAnimationFrame(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

function profileFromForm() {
  const data = new FormData(setupForm);
  const senderProfile = activeSettingsEdition === 'school'
    ? {
        BrevoSenderName: document.getElementById('senderName').value,
        BrevoSenderEmail: document.getElementById('senderEmail').value,
        BrevoReplyToName: document.getElementById('replyToName').value,
        BrevoReplyToEmail: document.getElementById('replyToEmail').value,
        ExecutiveSenderName: document.getElementById('executiveSenderName').value,
        ExecutiveSenderEmail: document.getElementById('executiveSenderEmail').value,
        ExecutiveReplyToName: document.getElementById('executiveReplyToName').value,
        ExecutiveReplyToEmail: document.getElementById('executiveReplyToEmail').value
      }
    : {
        OrganisationSenderName: document.getElementById('senderName').value,
        OrganisationSenderEmail: document.getElementById('senderEmail').value,
        OrganisationReplyToName: document.getElementById('replyToName').value,
        OrganisationReplyToEmail: document.getElementById('replyToEmail').value,
        OrganisationExecutiveSenderName: document.getElementById('executiveSenderName').value,
        OrganisationExecutiveSenderEmail: document.getElementById('executiveSenderEmail').value,
        OrganisationExecutiveReplyToName: document.getElementById('executiveReplyToName').value,
        OrganisationExecutiveReplyToEmail: document.getElementById('executiveReplyToEmail').value
      };
  const profile = {
    SchoolName: data.get('SchoolName'),
    SchoolCode: data.get('SchoolCode'),
    SchoolAddress: data.get('SchoolAddress'),
    SchoolEmail: data.get('SchoolEmail'),
    SchoolPhone: data.get('SchoolPhone'),
    SchoolSignatoryName: data.get('SchoolSignatoryName'),
    SchoolSignatoryTitle: data.get('SchoolSignatoryTitle'),
    ResultSignatoryName: data.get('ResultSignatoryName'),
    ResultSignatoryTitle: data.get('ResultSignatoryTitle'),
    OfferSignatoryName: data.get('OfferSignatoryName'),
    OfferSignatoryTitle: data.get('OfferSignatoryTitle'),
    AdmissionSignatoryName: data.get('AdmissionSignatoryName'),
    AdmissionSignatoryTitle: data.get('AdmissionSignatoryTitle'),
    EmailGreetingTemplate: data.get('EmailGreetingTemplate'),
    ...(document.getElementById('edit-homepage').hidden ? {
      PortalHeadline: data.get('PortalHeadline'),
      PortalSubheading: data.get('PortalSubheading'),
      PortalNotice: data.get('PortalNotice')
    } : {}),
    ResultDisplayMode: data.get('ResultDisplayMode'),
    ShowResultsOnline: data.get('ShowResultsOnline'),
    OrganisationEdition: document.getElementById('organisationEdition').value,
    OnlinePaymentEnabled: data.get('OnlinePaymentEnabled'),
    DirectBankTransferEnabled: data.get('DirectBankTransferEnabled'),
    PaymentBankName: data.get('PaymentBankName'),
    PaymentAccountName: data.get('PaymentAccountName'),
    PaymentAccountNumber: data.get('PaymentAccountNumber'),
    PaymentBankCurrency: data.get('PaymentBankCurrency'),
    PaymentTransferInstructions: data.get('PaymentTransferInstructions'),
    CurrentAcademicSession: data.get('CurrentAcademicSession'),
    CurrentTerm: data.get('CurrentTerm'),
    ...senderProfile
  };
  if (settingsScopeField.value === 'branch') {
    if (activeSettingsEdition === 'school') {
      profile.ResultAddress = data.get('ResultAddress');
      profile.ResultEmail = data.get('ResultEmail');
    }
    profile.NameFormat = data.get('NameFormat');
    profile.PaystackSubaccountCode = data.get('PaystackSubaccountCode');
    if (activeSettingsEdition === 'school') profile.EntranceExamSubjects = data.get('EntranceExamSubjects');
  }
  if (webLogoChanged) profile.WebLogoDataUrl = webLogoDataUrl;
  return profile;
}

function populateBranchOptions(profile = {}) {
  const current = settingsBranchField.value;
  const branches = Array.isArray(profile.AvailableBranches) ? profile.AvailableBranches : [];
  settingsBranchField.innerHTML = '';
  branches.forEach((branch) => {
    const option = document.createElement('option');
    option.value = String(branch.Id || '').trim();
    option.textContent = String(branch.Name || branch.Id || '').trim();
    if (option.value) settingsBranchField.appendChild(option);
  });
  const preferred = profile.EffectiveBranchId || current || profile.ActiveBranchId;
  if (preferred && [...settingsBranchField.options].some((option) => option.value === preferred)) {
    settingsBranchField.value = preferred;
  }
}

function applySettingsAccess(access = null) {
  if (!access || typeof access !== 'object') return;
  activeSettingsAccess = {
    scope: access.scope === 'branch' ? 'branch' : 'organisation',
    branchId: String(access.branchId || '').trim(),
    scopeLocked: access.scopeLocked === true
  };
  settingsScopeField.value = activeSettingsAccess.scope;
  if (activeSettingsAccess.branchId) {
    let option = [...settingsBranchField.options].find((row) => row.value === activeSettingsAccess.branchId);
    if (!option) {
      option = document.createElement('option');
      option.value = activeSettingsAccess.branchId;
      option.textContent = activeSettingsAccess.branchId;
      settingsBranchField.appendChild(option);
    }
    settingsBranchField.value = activeSettingsAccess.branchId;
  }
}

function applyProfile(profile = {}, settingsAccess = null) {
  populateBranchOptions(profile);
  populateBranchTerminology(profile);
  applySettingsAccess(settingsAccess);
  setField('schoolName', profile.SchoolName);
  setField('schoolCode', profile.SchoolCode || '');
  setField('schoolAddress', profile.SchoolAddress);
  setField('organisationEdition', profile.OrganisationEdition || 'school');
  setField('schoolEmail', profile.SchoolEmail);
  setField('schoolPhone', profile.SchoolPhone);
  setField('schoolSignatoryName', profile.SchoolSignatoryName);
  setField('schoolSignatoryTitle', profile.SchoolSignatoryTitle);
  setField('branchResultAddress', profile.ResultAddress);
  setField('branchResultEmail', profile.ResultEmail);
  setField('resultSignatoryName', profile.ResultSignatoryName);
  setField('resultSignatoryTitle', profile.ResultSignatoryTitle);
  setField('offerSignatoryName', profile.OfferSignatoryName);
  setField('offerSignatoryTitle', profile.OfferSignatoryTitle);
  setField('admissionSignatoryName', profile.AdmissionSignatoryName);
  setField('admissionSignatoryTitle', profile.AdmissionSignatoryTitle);
  setField('emailGreetingTemplate', profile.EmailGreetingTemplate || 'Dear Parent/Guardian,');
  const schoolSender = normalizeSettingsEdition(profile.OrganisationEdition) === 'school';
  setField('senderName', schoolSender ? profile.BrevoSenderName : profile.OrganisationSenderName);
  setField('senderEmail', schoolSender ? profile.BrevoSenderEmail : profile.OrganisationSenderEmail);
  setField('replyToName', schoolSender ? profile.BrevoReplyToName : profile.OrganisationReplyToName);
  setField('replyToEmail', schoolSender ? profile.BrevoReplyToEmail : profile.OrganisationReplyToEmail);
  setField('executiveSenderName', schoolSender ? profile.ExecutiveSenderName : profile.OrganisationExecutiveSenderName);
  setField('executiveSenderEmail', schoolSender ? profile.ExecutiveSenderEmail : profile.OrganisationExecutiveSenderEmail);
  setField('executiveReplyToName', schoolSender ? profile.ExecutiveReplyToName : profile.OrganisationExecutiveReplyToName);
  setField('executiveReplyToEmail', schoolSender ? profile.ExecutiveReplyToEmail : profile.OrganisationExecutiveReplyToEmail);
  updateEmailProviderUI(profile);
  setField('nameFormat', profile.NameFormat || 'Surname, first name, middle name');
  setField('portalHeadline', profile.PortalHeadline);
  setField('portalSubheading', profile.PortalSubheading);
  setField('portalNotice', profile.PortalNotice);
  webLogoDataUrl = '';
  webLogoChanged = false;
  document.getElementById('webLogoPreview').src = profile.WebLogoUrl || 'images/Logo.png';
  setField('resultDisplayMode', profile.ResultDisplayMode || 'subjects');
  setField('showResultsOnline', profile.ShowResultsOnline || 'NO');
  setField('entranceExamSubjects', (profile.EntranceExamSubjects || []).map((subject) => `${subject.name} | ${subject.maxScore}`).join('\n'));
  const storageStatus = document.getElementById('r2StorageStatus');
  if (storageStatus) {
    storageStatus.textContent = profile.DocumentStorageConfigured
      ? 'Connected — Cloudflare R2 is ready.'
      : 'Not connected — bind the deployment bucket as DYNAMAX_DOCUMENTS.';
  }
  setField('subscriptionPlan', profile.SubscriptionPlan || 'Starter');
  setField('userLimit', profile.UserLimit || 5);
  setField('onlinePaymentEnabled', profile.OnlinePaymentEnabled || 'YES');
  updatePaystackConnectionUI(profile);
  setField('paystackSubaccountCode', profile.PaystackSubaccountCode);
  setField('directBankTransferEnabled', profile.DirectBankTransferEnabled || 'NO');
  setField('paymentBankName', profile.PaymentBankName);
  setField('paymentAccountName', profile.PaymentAccountName);
  setField('paymentAccountNumber', profile.PaymentAccountNumber);
  setField('paymentBankCurrency', profile.PaymentBankCurrency || 'NGN');
  setField('paymentTransferInstructions', profile.PaymentTransferInstructions);
  setField('academicPolicySession', profile.CurrentAcademicSession);
  setField('academicPolicyTerm', profile.CurrentTerm || 'First Term');
  applyEditionTerminology(profile);
  updateSettingsScopeUI(profile);
}

function updateSettingsScopeUI(profile = {}) {
  const scopeLocked = activeSettingsAccess.scopeLocked === true;
  if (scopeLocked) {
    settingsScopeField.value = 'branch';
    if (activeSettingsAccess.branchId) settingsBranchField.value = activeSettingsAccess.branchId;
  }
  const branchMode = settingsScopeField.value === 'branch';
  const signatureBox = document.getElementById('branchResultSignature');
  signatureBox.hidden = !branchMode || activeSettingsEdition !== 'school';
  const preview = document.getElementById('resultSignaturePreview');
  preview.hidden = !profile.ResultSignaturePreview;
  if (profile.ResultSignaturePreview) preview.src = profile.ResultSignaturePreview;
  else preview.removeAttribute('src');
  document.getElementById('resultSignatureFile').value = '';
  document.getElementById('branch-school-terminology').hidden = activeSettingsEdition !== 'school' || branchMode || scopeLocked;
  window.HomepageEditor.configure(profile, !branchMode && !scopeLocked && profile.OrganisationEdition === 'school',
    () => unlockedPassword);
  document.getElementById('entranceExamSubjects').disabled = !branchMode;
  const soleBranch = settingsBranchField.options.length === 1;
  policyField('academicPolicyTarget').hidden = !branchMode && !soleBranch;
  policySectionSelector.options[0].textContent = branchMode ? 'Branch default' : 'Organisation default';
  policySectionSelector.querySelector('[value="branch-default"]').hidden = branchMode || !soleBranch;
  if (policyField('academicPolicyTarget').hidden || (branchMode && policySectionSelector.value === 'branch-default')) {
    policySectionSelector.value = '';
  }
  if (academicPolicyScopeMode) academicPolicyScopeMode.hidden = !branchMode || Boolean(selectedPolicySection());
  settingsScopeField.disabled = scopeLocked;
  settingsBranchField.disabled = !branchMode || scopeLocked;
  resetBranchSettingsButton.hidden = !branchMode;
  const branchName = settingsBranchField.selectedOptions[0]?.textContent || 'Selected branch';
  const overrideCount = Array.isArray(profile.BranchOverrideFields) ? profile.BranchOverrideFields.length : 0;
  settingsScopeSummary.textContent = branchMode
    ? scopeLocked
      ? `Branch administrator access is locked to ${branchName}. You may change its ${overrideCount} current override${overrideCount === 1 ? '' : 's'} and other branch-level fields; organisation settings remain locked.`
      : `${branchName} currently overrides ${overrideCount} field${overrideCount === 1 ? '' : 's'}; every other value is inherited automatically.`
    : 'Edit the defaults inherited automatically by every branch.';
  settingsSaveScopeLabel.textContent = branchMode ? `${branchName} overrides` : 'Organisation settings';
  organisationOnlyControlIds.forEach((id) => {
    const control = document.getElementById(id);
    if (!control) return;
    control.disabled = branchMode || id === 'organisationEdition';
    control.closest('.settings-section, .settings-field, .settings-logo-card')?.classList.toggle('settings-scope-locked', branchMode);
  });
  const nameFormat = document.getElementById('nameFormat');
  if (nameFormat) nameFormat.disabled = !branchMode;
  const nameFormatHelp = document.getElementById('nameFormatHelp');
  if (nameFormatHelp) nameFormatHelp.textContent = branchMode
    ? `Controls name display in ${branchName}. Saved first, middle and surnames are unchanged. Other branches keep their own format.`
    : 'Select a branch above to choose its name format. The existing format remains the fallback for branches that have not saved a preference.';
  const paystackSubaccountCode = document.getElementById('paystackSubaccountCode');
  const paystackSubaccountField = document.getElementById('paystackSubaccountField');
  const paystackSubaccountHelp = document.getElementById('paystackSubaccountHelp');
  if (paystackSubaccountCode) paystackSubaccountCode.disabled = !branchMode;
  paystackSubaccountField?.classList.toggle('settings-scope-locked', !branchMode);
  if (paystackSubaccountHelp) {
    paystackSubaccountHelp.textContent = branchMode
      ? 'Payments for this branch settle to this Paystack subaccount, and the branch bears the Paystack fee. Leave blank to use the organisation Paystack account.'
      : 'Select a branch override to configure its Paystack subaccount. The organisation payment gateway remains protected in Cloudflare.';
  }
  const connectionLocked = branchMode || !paystackSelfServiceAvailable;
  [paystackSecretKeyField, confirmPaystackReplacement, connectPaystackButton].forEach((control) => {
    if (control) control.disabled = connectionLocked;
  });
  paystackConnectionPanel?.classList.toggle('settings-scope-locked', branchMode);
  const providerChangeLocked = !emailProviderSelfServiceAvailable;
  [connectGoogleEmailButton, useBrevoEmailButton, inheritEmailProviderButton, connectBranchBrevoButton, branchBrevoApiKey].forEach((control) => {
    if (control) control.disabled = providerChangeLocked;
  });
  if (emailProviderTestRecipient) emailProviderTestRecipient.disabled = !emailProviderConnectionReady;
  if (testEmailProviderButton) testEmailProviderButton.disabled = !emailProviderConnectionReady;
  emailProviderPanel?.classList.toggle('settings-scope-locked', false);
  if (useBrevoEmailButton) useBrevoEmailButton.hidden = branchMode || !['gmail', 'unsupported'].includes(activeEmailProvider);
  if (inheritEmailProviderButton) inheritEmailProviderButton.hidden = !branchMode || emailProviderMode === 'inherit';
  document.getElementById('branchBrevoConnection').hidden = !branchMode;
  document.getElementById('emailProviderScopeTitle').textContent = branchMode
    ? `${branchName} — ${emailProviderMode === 'inherit' ? 'Inherit organisation provider' : 'Independent provider'}`
    : 'Organisation delivery';
  const emailProviderScopeHelp = document.getElementById('emailProviderScopeHelp');
  if (emailProviderScopeHelp) {
    emailProviderScopeHelp.textContent = branchMode
      ? `${branchName} can inherit the organisation provider or connect its own Google or Brevo account. Changes here affect only this branch. Set its sender and reply-to identities below.`
      : 'This is the default sending account for branches that inherit it. Branches with an independent provider keep their own connection.';
  }
  if (branchMode) {
    webLogoDataUrl = '';
    webLogoChanged = false;
  }
}

async function loadProfile(password = '', { scope = settingsScopeField.value, branchId = settingsBranchField.value } = {}) {
  const sequence = ++settingsProfileRequestSequence;
  ++academicPolicyRequestSequence;
  try {
    const response = await fetch('/api/settings', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'load', password, SettingsScope: scope, BranchId: scope === 'branch' ? branchId : '' })
    });
    const data = await response.json();
    if (sequence !== settingsProfileRequestSequence) return null;
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not load setup.');
    applyProfile(data.profile || {}, data.settingsAccess);
    settingsUnlocked = true;
    if (activeSettingsEdition === 'school') {
      void preloadAcademicPolicyTutorial();
      await loadAcademicPolicy({ silent: true, preferActive: true });
    }
    return data.profile || {};
  } catch (error) {
    setStatus(error.message, 'bad');
    throw error;
  }
}

const staffSessionButton = document.getElementById('useStaffSession');
const enrollmentForm = document.getElementById('schoolPasswordEnrollment');
let requireSetupPassword = true;
const passwordUnlockButton = setupLoginForm.querySelector('button[type="submit"]');

async function unlockSettings(password, { automatic = false } = {}) {
  if (unlockingSettings || settingsUnlocked) return;
  if (requireSetupPassword && !password) return;
  const button = password ? passwordUnlockButton : staffSessionButton;
  if (!automatic && !window.DynamaxActionFeedback.begin(button, 'Unlocking settings...')) return;
  unlockingSettings = true;
  staffSessionButton.disabled = passwordUnlockButton.disabled = true;
  try {
    unlockedPassword = password;
    if (!automatic) setLoginStatus(password ? 'Checking password...' : 'Checking staff session...', '');
    settingsScopeField.value = requestedSettingsScope;
    await loadProfile(password, { scope: requestedSettingsScope, branchId: requestedSettingsBranch });
    document.getElementById('setupPassword').value = '';
    setupLoginForm.hidden = true;
    enrollmentForm.hidden = true;
    setupForm.hidden = false;
    setStatus('Settings loaded and ready to edit.', 'ok');
    handleEmailConnectionCallback();
    revealRequestedSettingsSection();
  } catch (error) {
    settingsUnlocked = false;
    unlockedPassword = '';
    if (!automatic) setLoginStatus(password ? error.message : 'Sign in as a Super Administrator in the staff portal, then continue here.', 'bad');
  } finally {
    if (!automatic) window.DynamaxActionFeedback.end(button);
    unlockingSettings = false;
    staffSessionButton.disabled = passwordUnlockButton.disabled = false;
  }
}

setupLoginForm.addEventListener('submit', event => {
  event.preventDefault();
  void unlockSettings(document.getElementById('setupPassword').value);
});
staffSessionButton.addEventListener('click', () => unlockSettings(''));

document.getElementById('webLogoFile').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    webLogoDataUrl = await resizeLogo(file);
    webLogoChanged = true;
    document.getElementById('webLogoPreview').src = webLogoDataUrl;
    setStatus('Web logo selected. Save Setup to publish it.', 'ok');
  } catch (error) {
    event.target.value = '';
    setStatus(error.message, 'bad');
  }
});

document.getElementById('removeWebLogo').addEventListener('click', () => {
  webLogoDataUrl = '';
  webLogoChanged = true;
  document.getElementById('webLogoFile').value = '';
  document.getElementById('webLogoPreview').src = 'images/Logo.png';
  setStatus('Default web logo selected. Save Setup to publish it.', 'ok');
});

function resizeLogo(file) {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Choose a PNG, JPG, or WebP image.'));
  return new Promise((resolve, reject) => {
    const image = new Image();
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The selected logo could not be read.'));
    reader.onload = () => { image.src = reader.result; };
    image.onerror = () => reject(new Error('The selected file is not a valid image.'));
    image.onload = () => {
      const scale = Math.min(1, 360 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/png');
      if (result.length > 750000) reject(new Error('The logo is still too large after resizing. Choose a simpler image.'));
      else resolve(result);
    };
    reader.readAsDataURL(file);
  });
}

async function changeResultSignature(remove) {
  const branchId = settingsBranchField.value;
  if (settingsScopeField.value !== 'branch' || !branchId) return;
  try {
    const file = document.getElementById('resultSignatureFile').files[0];
    if (!remove && (!file || !['image/png','image/jpeg'].includes(file.type) || file.size > 262144)) throw new Error('Choose a PNG or JPEG signature up to 256 KB.');
    const image = remove ? '' : await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read the signature file.'));
      reader.readAsDataURL(file);
    });
    const response = await fetch('/api/settings', {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'saveResultSignature', password:unlockedPassword, SettingsScope:'branch', BranchId:branchId,
        Image:image, Signer:document.getElementById('resultSignatoryName').value || document.getElementById('schoolSignatoryName').value})});
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not save the branch signature.');
    if (branchId !== settingsBranchField.value || settingsScopeField.value !== 'branch') return;
    const preview = document.getElementById('resultSignaturePreview');
    preview.hidden = !image;
    if (image) preview.src = image; else preview.removeAttribute('src');
    document.getElementById('resultSignatureFile').value = '';
    setStatus(remove ? 'Branch result signature removed.' : 'Branch result signature saved.', 'ok');
  } catch (error) { setStatus(error.message, 'bad'); }
}
document.getElementById('saveResultSignature').addEventListener('click', () => changeResultSignature(false));
document.getElementById('removeResultSignature').addEventListener('click', () => changeResultSignature(true));

setupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!window.DynamaxActionFeedback.begin(saveSetupButton, 'Saving changes...')) return;
  try {
    setStatus('Saving setup...', '');
    const response = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password: unlockedPassword,
        SettingsScope: settingsScopeField.value,
        BranchId: settingsScopeField.value === 'branch' ? settingsBranchField.value : '',
        profile: profileFromForm()
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Setup could not be saved.');
    applyProfile(data.profile || {}, data.settingsAccess);
    announceSettingsChange();
    setStatus(data.message || 'All changes saved.', 'ok');
  } catch (error) {
    setStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(saveSetupButton);
  }
});

setupForm.addEventListener('input', (event) => {
  if (academicPolicySection?.contains(event.target)) return;
  setStatus('You have unsaved changes.', '');
});

connectPaystackButton?.addEventListener('click', async () => {
  const secret = String(paystackSecretKeyField?.value || '').trim();
  if (!secret) {
    setPaystackConnectionStatus('Paste the Paystack secret key first.', 'bad');
    paystackSecretKeyField?.focus();
    return;
  }
  if (paystackConfigured() && !confirmPaystackReplacement?.checked) {
    setPaystackConnectionStatus('Confirm the replacement after reconciling payments created with the current account.', 'bad');
    return;
  }
  if (!window.DynamaxActionFeedback.begin(connectPaystackButton, 'Validating and connecting…')) return;
  try {
    setPaystackConnectionStatus('Validating the key with Paystack and installing the encrypted Cloudflare secret…');
    const response = await fetch('/api/paystack-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        password: unlockedPassword,
        SettingsScope: 'organisation',
        paystackSecretKey: secret,
        confirmReplacement: confirmPaystackReplacement?.checked === true
      })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw new Error(data?.message || 'Paystack could not be connected.');
    paystackActivationTracker.remember({ mode: data.mode, fingerprint: data.credentialFingerprint });
    if (confirmPaystackReplacement) confirmPaystackReplacement.checked = false;
    updatePaystackConnectionUI({ PaystackConnectionMode: data.activeMode || paystackConnectionMode, PaystackSelfServiceAvailable: true });
    setStatus('Paystack key saved securely. Activation is pending deployment. Add the webhook URL shown above in Paystack API Keys & Webhooks.', 'ok');
  } catch (error) {
    setPaystackConnectionStatus(error.message, 'bad');
  } finally {
    if (paystackSecretKeyField) paystackSecretKeyField.value = '';
    window.DynamaxActionFeedback.end(connectPaystackButton);
    connectPaystackButton.textContent = paystackConfigured() ? 'Replace Paystack account' : 'Connect Paystack';
  }
});

checkPaystackActivationButton?.addEventListener('click', async () => {
  if (!window.DynamaxActionFeedback.begin(checkPaystackActivationButton, 'Checking…')) return;
  try {
    const response = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'load', password: unlockedPassword,
        SettingsScope: settingsScopeField.value,
        BranchId: settingsScopeField.value === 'branch' ? settingsBranchField.value : ''
      })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw new Error(data?.message || 'Could not check payment activation. Try again.');
    // Do not reload the form: unrelated, unsaved settings must remain intact.
    updatePaystackConnectionUI(data.profile || {});
  } catch (error) {
    setPaystackConnectionStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(checkPaystackActivationButton);
  }
});

document.getElementById('copyPaystackWebhook')?.addEventListener('click', async () => {
  const value = document.getElementById('paystackWebhookUrl')?.textContent || '';
  try {
    await navigator.clipboard.writeText(value);
    setPaystackConnectionStatus('Webhook URL copied.', 'ok');
  } catch (_error) {
    setPaystackConnectionStatus('Copy the webhook URL manually from the field above.', 'bad');
  }
});

connectGoogleEmailButton?.addEventListener('click', async () => {
  if (!emailProviderSelfServiceAvailable) {
    setEmailProviderStatus('This deployment still needs the secure provider self-service upgrade.', 'bad');
    return;
  }
  if (!window.DynamaxActionFeedback.begin(connectGoogleEmailButton, 'Preparing Google sign-in…')) return;
  let navigating = false;
  try {
    setEmailProviderStatus('Preparing a secure Google OAuth connection…');
    const data = await requestEmailProviderAction('connect-google');
    const authorizationUrl = new URL(String(data.authorizationUrl || ''));
    if (authorizationUrl.protocol !== 'https:' || authorizationUrl.hostname !== 'accounts.google.com') {
      throw new Error('The email service returned an invalid Google authorisation address.');
    }
    window.location.assign(authorizationUrl.href);
    navigating = true;
  } catch (error) {
    setEmailProviderStatus(error.message, 'bad');
  } finally {
    if (!navigating && connectGoogleEmailButton.isConnected) window.DynamaxActionFeedback.end(connectGoogleEmailButton);
  }
});

useBrevoEmailButton?.addEventListener('click', async () => {
  if (!await window.DynamaxDialogs.confirm({
    title: 'Use Brevo for email delivery',
    message: 'Disconnect Google as the active provider and return this organisation to its existing Brevo configuration?',
    confirmText: 'Use Brevo'
  })) return;
  if (!window.DynamaxActionFeedback.begin(useBrevoEmailButton, 'Switching provider…')) return;
  let deploymentQueued = false;
  try {
    setEmailProviderStatus('Requesting the secure provider change…');
    const data = await requestEmailProviderAction('use-brevo');
    const state = document.getElementById('emailProviderState');
    const badge = document.getElementById('emailProviderBadge');
    if (state) state.textContent = 'Switching to Brevo';
    if (badge) {
      badge.textContent = 'Updating';
      badge.classList.remove('is-ready', 'is-google');
    }
    deploymentQueued = true;
    setEmailProviderStatus(data.message || 'The switch to Brevo is being applied securely.', 'ok');
    setStatus('Email-provider update submitted. Reload after the deployment finishes to verify the active provider.', 'ok');
  } catch (error) {
    setEmailProviderStatus(error.message, 'bad');
  } finally {
    if (useBrevoEmailButton.isConnected) window.DynamaxActionFeedback.end(useBrevoEmailButton);
    if (deploymentQueued) {
      [connectGoogleEmailButton, useBrevoEmailButton, testEmailProviderButton, emailProviderTestRecipient].forEach((control) => {
        if (control) control.disabled = true;
      });
    }
  }
});

async function changeBranchEmailProvider(button, action) {
  if (settingsScopeField.value !== 'branch' || !emailProviderSelfServiceAvailable) return;
  const brevoApiKey = String(branchBrevoApiKey?.value || '').trim();
  if (action === 'use-brevo' && !brevoApiKey) {
    setEmailProviderStatus('Enter this branch’s Brevo API key.', 'bad');
    branchBrevoApiKey?.focus();
    return;
  }
  if (!window.DynamaxActionFeedback.begin(button, 'Updating branch delivery…')) return;
  let queued = false;
  try {
    const data = await requestEmailProviderAction(action, action === 'use-brevo' ? { brevoApiKey } : {});
    queued = data.deploymentQueued === true;
    if (branchBrevoApiKey) branchBrevoApiKey.value = '';
    setEmailProviderStatus(data.message || 'Branch provider change queued. Reload Settings after deployment.', 'ok');
  } catch (error) {
    setEmailProviderStatus(error.message, 'bad');
  } finally {
    if (button.isConnected) window.DynamaxActionFeedback.end(button);
    if (queued) [connectGoogleEmailButton, useBrevoEmailButton, inheritEmailProviderButton,
      connectBranchBrevoButton, branchBrevoApiKey, testEmailProviderButton].forEach(control => {
      if (control) control.disabled = true;
    });
  }
}
connectBranchBrevoButton?.addEventListener('click', () => changeBranchEmailProvider(connectBranchBrevoButton, 'use-brevo'));
inheritEmailProviderButton?.addEventListener('click', () => changeBranchEmailProvider(inheritEmailProviderButton, 'inherit-email'));

testEmailProviderButton?.addEventListener('click', async () => {
  const recipientEmail = String(emailProviderTestRecipient?.value || '').trim();
  if (!recipientEmail || !emailProviderTestRecipient.checkValidity()) {
    emailProviderTestRecipient?.reportValidity();
    setEmailProviderStatus('Enter a valid recipient email address for the test.', 'bad');
    return;
  }
  if (!window.DynamaxActionFeedback.begin(testEmailProviderButton, 'Sending test email…')) return;
  try {
    setEmailProviderStatus(`Sending a test through ${activeEmailProvider === 'gmail' ? 'Google' : 'Brevo'}…`);
    const data = await requestEmailProviderAction('test', { recipientEmail });
    setEmailProviderStatus(data.message || `Test email sent to ${recipientEmail}.`, 'ok');
  } catch (error) {
    setEmailProviderStatus(error.message, 'bad');
  } finally {
    if (testEmailProviderButton.isConnected) window.DynamaxActionFeedback.end(testEmailProviderButton);
  }
});

policyField('addAcademicComponent')?.addEventListener('click', () => {
  policyField('academicComponents').appendChild(createAcademicComponentRow({}, policyField('academicComponents').children.length));
});

policyField('addAcademicGradeBand')?.addEventListener('click', () => {
  policyField('academicGradeBands').appendChild(createAcademicGradeRow({}, policyField('academicGradeBands').children.length));
});

policyField('addAcademicCumulativeTerm')?.addEventListener('click', () => {
  policyField('academicCumulativeTerms').appendChild(createAcademicCumulativeTermRow({}, policyField('academicCumulativeTerms').children.length));
});

policyField('academicFeeClearanceMode')?.addEventListener('change', updateAcademicPolicyConditionalFields);
policyField('academicPromotionMode')?.addEventListener('change', updateAcademicPolicyConditionalFields);
policyField('academicProbationResitEnabled')?.addEventListener('change', updateAcademicPolicyConditionalFields);
async function switchAcademicPolicy(event) {
  if (loadedAcademicPolicyView && (loadedAcademicPolicyFormSnapshot !== JSON.stringify(academicPolicyFromForm())
      || (loadedAcademicPolicyView.Scope.Type === 'branch' && loadedAcademicPolicyView.InheritanceMode !== academicPolicyInheritanceMode.value))) {
    if (!await window.DynamaxDialogs.confirm({ title:'Switch assessment policy?', message:'Discard the unsaved edits to this policy?', confirmText:'Discard and switch' })) {
      policySectionSelector.value = policyTargetValue(loadedAcademicPolicyView.Scope);
      setField('academicPolicySession', loadedAcademicPolicyView.Period.Session);
      setField('academicPolicyTerm', loadedAcademicPolicyView.Period.Term);
      return;
    }
  }
  loadedAcademicPolicyView = null;
  activateAcademicPolicyButton.disabled = true;
  await loadAcademicPolicy({ silent: true, preferActive: event.target !== policySectionSelector });
}
for (const control of [policySectionSelector, policyField('academicPolicySession'), policyField('academicPolicyTerm')]) {
  control.addEventListener('change', switchAcademicPolicy);
}

academicPolicyInheritanceMode?.addEventListener('change', () => {
  if (academicPolicyInheritanceHelp) {
    academicPolicyInheritanceHelp.textContent = academicPolicyInheritanceMode.value === 'independent'
      ? 'Save and activate the draft to isolate this branch’s complete academic policy and test components from organisation changes.'
      : 'Save and activate the draft to keep only this branch’s differences while inheriting every other organisation rule.';
  }
  setStatus('The branch academic-policy source has changed. Save the policy draft, then activate it.', '');
});

policyField('loadAcademicPolicyButton')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (!window.DynamaxActionFeedback.begin(button, 'Loading policy...')) return;
  try {
    await loadAcademicPolicy();
    setStatus('Academic policy loaded for the selected period.', 'ok');
  } catch (error) {
    setStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(button);
  }
});

policyField('saveAcademicPolicyButton')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (!window.DynamaxActionFeedback.begin(button, 'Saving draft...')) return;
  try {
    await requestAcademicPolicy('saveDraft', { policy: academicPolicyFromForm() });
    setStatus('Academic policy draft saved. It is not active until validation passes and you activate it.', 'ok');
  } catch (error) {
    renderAcademicPolicyIssues(error.issues || [], false);
    setStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(button);
  }
});

activateAcademicPolicyButton?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  if (!await window.DynamaxDialogs.confirm({
    title: 'Activate academic policy',
    message: 'Activate this policy for the selected scope, session and term? New academic records will use this effective policy.',
    confirmText: 'Activate policy'
  })) return;
  if (!window.DynamaxActionFeedback.begin(button, 'Activating...')) return;
  try {
    await requestAcademicPolicy('activate');
    announceSettingsChange();
    setStatus('Academic policy activated successfully.', 'ok');
  } catch (error) {
    renderAcademicPolicyIssues(error.issues || [], Boolean(loadedAcademicPolicyView?.DraftRevisionId));
    setStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(button);
  }
});

inheritAcademicPolicyButton?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const branchName = settingsBranchField.selectedOptions[0]?.textContent || 'this branch';
  const section = selectedPolicySection();
  const parentName = inheritedPolicyLabel(section);
  if (!await window.DynamaxDialogs.confirm({
    title: 'Use ' + parentName,
    message: `Remove the active and draft academic-policy overrides for ${[branchName, section].filter(Boolean).join(' / ')} in this session and term?`,
    tone: 'danger',
    confirmText: 'Use ' + parentName
  })) return;
  if (!window.DynamaxActionFeedback.begin(button, 'Resetting policy...')) return;
  try {
    await requestAcademicPolicy('inherit');
    announceSettingsChange();
    setStatus(`${[branchName, section].filter(Boolean).join(' / ')} now uses the ${parentName} for this period.`, 'ok');
  } catch (error) {
    setStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(button);
  }
});

async function reloadSelectedSettingsScope() {
  if (!settingsUnlocked) return;
  try {
    setStatus('Loading the selected settings scope...', '');
    await loadProfile(unlockedPassword);
    setStatus(settingsScopeField.value === 'branch'
      ? 'Branch-effective settings loaded. Change only the values this branch needs to override.'
      : 'Organisation defaults loaded.', 'ok');
  } catch (error) {
    setStatus(error.message, 'bad');
  }
}

settingsScopeField?.addEventListener('change', reloadSelectedSettingsScope);
settingsBranchField?.addEventListener('change', reloadSelectedSettingsScope);

resetBranchSettingsButton?.addEventListener('click', async () => {
  const branchName = settingsBranchField.selectedOptions[0]?.textContent || 'this branch';
  if (!await window.DynamaxDialogs.confirm({ title: 'Reset branch settings', message: `Reset ${branchName} so every setting inherits the organisation defaults?`, tone: 'danger', confirmText: 'Reset branch' })) return;
  if (!window.DynamaxActionFeedback.begin(resetBranchSettingsButton, 'Resetting...')) return;
  try {
    const response = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'resetBranchOverrides',
        password: unlockedPassword,
        SettingsScope: 'branch',
        BranchId: settingsBranchField.value
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Branch overrides could not be reset.');
    applyProfile(data.profile || {}, data.settingsAccess);
    announceSettingsChange();
    setStatus(data.message, 'ok');
  } catch (error) {
    setStatus(error.message, 'bad');
  } finally {
    window.DynamaxActionFeedback.end(resetBranchSettingsButton);
  }
});

const settingsNavLinks = [...document.querySelectorAll('.settings-nav-link')];
settingsNavLinks.forEach((link) => link.addEventListener('click', () => {
  settingsNavLinks.forEach((item) => item.classList.toggle('active', item === link));
}));

if (requestedEmailConnection) {
  const succeeded = ['connected', 'success', 'ready'].includes(requestedEmailConnection);
  const message = requestedEmailMessage || (succeeded
    ? 'Google email connection completed.'
    : 'Google email connection was not completed.');
  setLoginStatus(`${message} Unlock settings to review email delivery.`, succeeded ? 'ok' : 'bad');
}

if ('IntersectionObserver' in window) {
  const sectionObserver = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    settingsNavLinks.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${visible.target.id}`));
  }, { rootMargin: '-15% 0px -65% 0px', threshold: [0, .2, .5] });
  document.querySelectorAll('.settings-section').forEach((section) => sectionObserver.observe(section));
}

// Public pages can read the school profile, but setup editing stays locked until password entry.
installAcademicPolicyTutorial();

const portalDomainPanel = document.getElementById('portalDomainPanel');
if (portalDomainPanel) {
  const domainField = id => document.getElementById('portalDomain' + id);
  const buttons = ['Attach', 'Check', 'Activate', 'Review', 'Import', 'Prepare'].map(domainField);
  let currentStep = '';
  const statusLabels = {
    'not-configured': 'No custom address configured',
    'not-attached': 'Ready to connect the address to your portal',
    'awaiting-ownership': 'Add the ownership record at your current DNS provider',
    'review-dns': 'Review DNS before moving your nameservers',
    'awaiting-nameservers': 'Waiting for Cloudflare to activate the DNS zone',
    initializing: 'Waiting for DNS', pending: 'Waiting for DNS or certificate verification',
    active: 'DNS and HTTPS active', deactivated: 'Domain deactivated',
    blocked: 'Domain blocked by Cloudflare', error: 'Domain verification failed'
  };

  function updateDomainKind() {
    const root = domainField('Kind').value === 'root';
    domainField('RootIntro').hidden = !root;
    domainField('Host').placeholder = root ? 'sampleacademy.com' : 'portal.sampleacademy.com';
  }

  function showDomainState(data) {
    currentStep = data.status;
    domainField('ReviewPanel').hidden = currentStep !== 'review-dns';
    domainField('Reviewed').checked = false;
    domainField('Records').hidden = !Array.isArray(data.records);
    domainField('Records').textContent = data.records?.map(r => [r.type, r.name, r.priority, r.content || JSON.stringify(r.data)].filter(x => x != null).join('  ')).join('\n') || 'No records found in the new zone.';
    domainField('Check').textContent = currentStep === 'awaiting-ownership' ? 'Verify TXT record' : 'Check status';
    domainField('Status').textContent = statusLabels[data.status] || 'Verification pending';
    domainField('Details').hidden = !data.hostname;
    domainField('Host').value = data.hostname || domainField('Host').value;
    domainField('Host').readOnly = Boolean(data.hostname && currentStep !== 'awaiting-ownership');
    if (data.hostname) domainField('Kind').value = data.domainKind;
    domainField('Kind').disabled = Boolean(data.hostname);
    updateDomainKind();
    domainField('Attach').hidden = Boolean(data.hostname && data.status !== 'not-attached');
    domainField('Attach').textContent = data.hostname ? 'Connect address to portal' : 'Start domain setup';
    if (!data.hostname) return;
    const root = data.domainKind === 'root';
    const steps = domainField('RootSteps');
    steps.hidden = !root;
    steps.replaceChildren();
    if (root) {
      const guidance = document.createElement('p');
      guidance.textContent = data.proof
        ? 'Create this TXT record with your current DNS provider, then choose Verify TXT record. If your provider appends the domain, enter _dynamax-verify as the name.'
        : currentStep === 'review-dns' ? 'Compare the preview with your existing provider. Include mail, DKIM, verification and subdomains. Import any missing records before preparing the connection. If DNSSEC is enabled, remove the old DS record at the registrar before moving nameservers.'
        : data.nameservers.length
        ? data.zoneStatus === 'active'
          ? 'Cloudflare has verified the nameservers for this DNS zone.'
          : 'After confirming your website and email records have been copied, sign in to your domain registrar and replace its nameservers with the values below. Then select Check status.'
        : 'Select Check status to continue.';
      steps.append(guidance);
      if (data.proof) {
        const record = document.createElement('code');
        record.textContent = [data.proof.type, data.proof.name, data.proof.value].join('  ');
        steps.append(record);
      }
      if (data.nameservers.length) {
        const nameservers = document.createElement('ul');
        data.nameservers.forEach(value => {
          const item = document.createElement('li');
          item.textContent = value;
          nameservers.append(item);
        });
        steps.append(nameservers);
      }
    }
    domainField('DnsHelp').textContent = data.dns
      ? root ? 'Cloudflare manages this root DNS record when the address is connected. Connecting the root domain directs its website traffic to Dynamax.'
        : 'Copy this record to your DNS provider.'
      : '';
    domainField('Dns').textContent = data.dns ? [data.dns.type, data.dns.name, data.dns.target].join('  ') : '';
    const certificate = domainField('Certificate');
    certificate.hidden = !data.certificateRecord;
    certificate.textContent = data.certificateRecord
      ? [data.certificateRecord.type, data.certificateRecord.name, data.certificateRecord.target].join('  ') : '';
    domainField('Primary').textContent = 'Primary portal address ' + data.primaryUrl;
    const origin = 'https://' + data.hostname;
    const ready = data.status === 'active' && data.primaryUrl !== origin;
    const here = location.origin === origin;
    const link = domainField('SignIn');
    link.href = origin + '/admin.html';
    link.hidden = !ready || here;
    const instructions = domainField('Instructions');
    instructions.hidden = !ready;
    instructions.textContent = !here
      ? 'Sign in on the new address, then open Application Settings there and check status.'
      : data.paymentRequired
        ? 'Complete a supported checkout on this address, then enter its payment reference. Use an authorised payment or your existing Paystack test environment.'
        : 'Your staff session on this address will be checked when you make it primary.';
    domainField('PaymentLabel').hidden = !ready || !here || !data.paymentRequired;
    domainField('Activate').hidden = !ready || !here;
  }

  async function runDomainAction(action) {
    if (activeSettingsAccess.scope !== 'organisation' || activeSettingsAccess.scopeLocked) {
      domainField('Status').textContent = 'Switch to organisation settings to manage the portal address.';
      return;
    }
    buttons.forEach(button => { button.disabled = true; });
    try {
      if (action === 'prepare' && (!domainField('Reviewed').checked || domainField('Records').hidden)) throw new Error('Preview the DNS records and confirm your review first.');
      const file = action === 'import' && domainField('File').files[0];
      if (action === 'import' && (!file || file.size > 120000)) throw new Error('Choose a DNS zone export of up to 120 KB. Larger exports can be imported in sections.');
      const response = await fetch('/api/portal-domain', {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, password: unlockedPassword,
          hostname: domainField('Host').value, domainKind: domainField('Kind').value, paymentReference: domainField('Payment').value,
          ...(file ? { zoneFile: await file.text() } : {}) })
      });
      const data = await response.json();
      if (!response.ok || data.ok !== true) throw new Error(data.message || 'Domain setup could not be completed.');
      showDomainState(data);
    } catch (error) {
      domainField('Status').textContent = error.message;
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  domainField('Kind').addEventListener('change', updateDomainKind);
  domainField('Attach').addEventListener('click', () => runDomainAction('attach'));
  domainField('Check').addEventListener('click', () => runDomainAction(currentStep === 'awaiting-ownership' ? 'verify' : 'status'));
  for (const name of ['Review', 'Import', 'Prepare']) domainField(name).addEventListener('click', () => runDomainAction(name.toLowerCase()));
  domainField('Activate').addEventListener('click', () => runDomainAction('activate'));
}

const forgotSetupPassword = document.getElementById('forgotSetupPassword');
const recoveryForm = document.getElementById('setupRecoveryForm');
const recoveryStatus = document.getElementById('setupRecoveryStatus');
const recoveryCode = document.getElementById('setupRecoveryCode');
const recoveryNew = document.getElementById('setupRecoveryNew');
let recoveryPending = false;

function leaveSetupRecovery(message = '') {
  recoveryForm.reset();
  recoveryForm.hidden = true;
  setupLoginForm.hidden = false;
  setLoginStatus(message, message ? 'ok' : '');
  document.getElementById('setupPassword').focus();
}

async function setupRecovery(action) {
  if (recoveryPending || settingsUnlocked || unlockingSettings || forgotSetupPassword.hidden) return;
  const resetting = action === 'reset';
  recoveryStatus.className = '';
  if (resetting && recoveryNew.value !== document.getElementById('setupRecoveryConfirm').value) {
    recoveryStatus.className = 'bad';
    recoveryStatus.textContent = 'The two setup passwords must match.';
    return;
  }
  recoveryPending = true;
  recoveryStatus.textContent = resetting ? 'Resetting the school setup password…' : 'Requesting an email code…';
  const controls = recoveryForm.querySelectorAll('button,input');
  controls.forEach(control => { control.disabled = true; });
  try {
    const response = await fetch('/api/school-setup-recovery', {
      method:'POST', credentials:'same-origin', cache:'no-store', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(resetting ? {action,code:recoveryCode.value,newPassword:recoveryNew.value} : {action})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      recoveryStatus.className = 'bad';
      recoveryStatus.textContent = data.message || 'Recovery could not be confirmed. Try again later.';
    } else if (resetting) {
      leaveSetupRecovery(data.message);
    } else {
      recoveryCode.value = '';
      recoveryStatus.textContent = data.message;
    }
  } catch {
    recoveryStatus.className = 'bad';
    recoveryStatus.textContent = resetting ? 'Connection interrupted. Try unlocking with the new password before requesting another code.'
      : 'Connection interrupted. Check your inbox before requesting another code.';
  } finally {
    recoveryPending = false;
    controls.forEach(control => { control.disabled = false; });
    if (!recoveryForm.hidden) recoveryCode.focus();
  }
}

forgotSetupPassword.addEventListener('click', () => {
  if (unlockingSettings || settingsUnlocked || forgotSetupPassword.hidden) return;
  setupLoginForm.reset();
  setupLoginForm.hidden = true;
  recoveryForm.hidden = false;
  void setupRecovery('request');
});
document.getElementById('cancelSetupRecovery').addEventListener('click', () => leaveSetupRecovery());
document.getElementById('resendSetupCode').addEventListener('click', () => void setupRecovery('request'));
recoveryForm.addEventListener('submit', event => {
  event.preventDefault();
  void setupRecovery('reset');
});

async function initializeSetupAccess() {
  try {
    const response = await fetch('/api/settings?unlockPolicy=1', { cache: 'no-store' });
    if (!response.ok) return;
    const policy = await response.json();
    requireSetupPassword = policy.requireSetupPassword !== false;
    forgotSetupPassword.hidden = !(policy.edition === 'school' && requireSetupPassword && policy.enrollmentRequired === false);
    if (!settingsUnlocked && policy.enrollmentRequired === true) {
      enrollmentForm.hidden = false;
      setupLoginForm.hidden = true;
    }
    if (policy.edition) applyEditionTerminology({ OrganisationEdition: policy.edition });
    if (!requireSetupPassword) {
      document.getElementById('setupPasswordHelp').hidden = true;
      document.getElementById('setupSessionHelp').hidden = false;
      staffSessionButton.hidden = false;
      await unlockSettings('', { automatic: true });
    }
  } catch { /* Password entry remains available if the public policy cannot load. */ }
}

enrollmentForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = enrollmentForm.querySelector('button[type="submit"]');
  if (button.disabled) return;
  const status = document.getElementById('enrollmentStatus');
  const newPassword = document.getElementById('enrollSetupPassword').value;
  if (newPassword !== document.getElementById('confirmSetupPassword').value) {
    status.textContent = 'The two setup passwords must match.';
    return;
  }
  button.disabled = true;
  try {
    const response = await fetch('/api/settings', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enrollSchoolSetupPassword', newPassword,
        staffPassword: document.getElementById('enrollStaffPassword').value }) });
    const data = await response.json();
    if (!response.ok && response.status !== 409) throw new Error(data.message || 'Could not set the school setup password.');
    enrollmentForm.reset();
    enrollmentForm.hidden = true;
    setupLoginForm.hidden = false;
    setLoginStatus(response.ok ? 'School setup password created. Enter it to unlock Settings.' : data.message, response.ok ? 'ok' : 'bad');
    document.getElementById('setupPassword').focus();
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});

window.addEventListener('pagehide', () => {
  if (!requireSetupPassword) return;
  unlockedPassword = '';
  settingsUnlocked = false;
  enrollmentForm.reset();
  enrollmentForm.hidden = true;
  recoveryForm.reset();
  recoveryForm.hidden = true;
  document.getElementById('setupPassword').value = '';
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  setupForm.hidden = true;
  setupLoginForm.hidden = false;
});
window.addEventListener('pageshow', event => {
  if (event.persisted && requireSetupPassword) window.location.reload();
});
void initializeSetupAccess();
