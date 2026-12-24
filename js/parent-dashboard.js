const loginForm = document.getElementById('parentLoginForm');
const loadDashboardBtn = document.getElementById('loadDashboardBtn');
const statusEl = document.getElementById('parentStatus');
const dashboardContent = document.getElementById('dashboardContent');
const childrenList = document.getElementById('childrenList');
const walletSummary = document.getElementById('walletSummary');
const walletLedger = document.getElementById('walletLedger');
const dueNotifications = document.getElementById('dueNotifications');
const payableItems = document.getElementById('payableItems');
const optionalPayments = document.getElementById('optionalPayments');
const accountCreditSummary = document.getElementById('accountCreditSummary');
const schoolFeeAdvance = document.getElementById('schoolFeeAdvance');
const paymentRecords = document.getElementById('paymentRecords');
const parentTransferHistory = document.getElementById('parentTransferHistory');
const parentTransferRecords = document.getElementById('parentTransferRecords');
const entranceResultPanel = document.getElementById('entranceResultPanel');
const academicTermResults = document.getElementById('academicTermResults');
const refreshAcademicResultsBtn = document.getElementById('refreshAcademicResultsBtn');
const academicResultsStatus = document.getElementById('academicResultsStatus');
const entranceResults = document.getElementById('entranceResults');
const parentAcademicSchedule = document.getElementById('parentAcademicSchedule');
const parentAcademicAttendance = document.getElementById('parentAcademicAttendance');
const clinicRecords = document.getElementById('clinicRecords');
const parentLibraryLoans = document.getElementById('parentLibraryLoans');
const schoolStores = document.getElementById('schoolStores');
const storeSearch = document.getElementById('storeSearch');
const storeSearchSummary = document.getElementById('storeSearchSummary');
const storeTypeFilter = document.getElementById('storeTypeFilter');
const storeCategoryFilter = document.getElementById('storeCategoryFilter');
const storeSort = document.getElementById('storeSort');
const storePagination = document.getElementById('storePagination');
const storePreviousPage = document.getElementById('storePreviousPage');
const storeNextPage = document.getElementById('storeNextPage');
const storePageStatus = document.getElementById('storePageStatus');
const storeCartPanel = document.getElementById('storeCartPanel');
const storeCartShortcut = document.getElementById('storeCartShortcut');
const storeCartCount = document.getElementById('storeCartCount');
const storeCartSummaryCount = document.getElementById('storeCartSummaryCount');
const storeCartTotal = document.getElementById('storeCartTotal');
const storeOrders = document.getElementById('storeOrders');
const storeCartEl = document.getElementById('storeCart');
const checkoutStoreCartBtn = document.getElementById('checkoutStoreCartBtn');
const storeCheckoutStatus = document.getElementById('storeCheckoutStatus');
const restrictionForm = document.getElementById('restrictionForm');
const walletStatus = document.getElementById('walletStatus');
const txnLimit = document.getElementById('txnLimit');
const dailyLimit = document.getElementById('dailyLimit');
const pinThreshold = document.getElementById('pinThreshold');
const refreshDashboardBtn = document.getElementById('refreshDashboardBtn');
const signOutDashboardBtn = document.getElementById('signOutDashboardBtn');
const changeParentPasswordBtn = document.getElementById('changeParentPasswordBtn');
const changeParentPasswordDialog = document.getElementById('changeParentPasswordDialog');
const changeParentPasswordForm = document.getElementById('changeParentPasswordForm');
const changeParentPasswordStatus = document.getElementById('changeParentPasswordStatus');
const requiredParentPasswordDialog = document.getElementById('requiredParentPasswordDialog');
const requiredParentPasswordForm = document.getElementById('requiredParentPasswordForm');
const requiredParentPasswordStatus = document.getElementById('requiredParentPasswordStatus');
const parentOnboardingPanel = document.getElementById('parentOnboardingPanel');
const parentOnboardingAccessForm = document.getElementById('parentOnboardingAccessForm');
const parentOnboardingProfileForm = document.getElementById('parentOnboardingProfileForm');
const parentOnboardingAccessStatus = document.getElementById('parentOnboardingAccessStatus');
const parentOnboardingProfileStatus = document.getElementById('parentOnboardingProfileStatus');
const dashboardNav = document.getElementById('dashboardNav');
const dashboardViewPanels = Array.from(document.querySelectorAll('[data-dashboard-view]'));
const parentDocumentUploadForm = document.getElementById('parentDocumentUploadForm');
const parentDocumentTarget = document.getElementById('parentDocumentTarget');
const parentUploadDocumentsBtn = document.getElementById('parentUploadDocumentsBtn');
const parentReplaceExistingDocument = document.getElementById('parentReplaceExistingDocument');
const parentDocumentUploadStatus = document.getElementById('parentDocumentUploadStatus');
const parentDocumentUploadResults = document.getElementById('parentDocumentUploadResults');
const parentDocumentUploadProgress = document.getElementById('parentDocumentUploadProgress');
const parentDocumentUploadProgressFill = document.getElementById('parentDocumentUploadProgressFill');
const parentDocumentUploadProgressText = document.getElementById('parentDocumentUploadProgressText');
const parentNotificationsBtn = document.getElementById('parentNotificationsBtn');
const parentNotificationBadge = document.getElementById('parentNotificationBadge');
const parentNotificationPanel = document.getElementById('parentNotificationPanel');
const parentNotificationList = document.getElementById('parentNotificationList');
const parentNotificationStatus = document.getElementById('parentNotificationStatus');
const markAllParentNotificationsReadBtn = document.getElementById('markAllParentNotificationsReadBtn');
const manageParentNotificationsBtn = document.getElementById('manageParentNotificationsBtn');
const parentNotificationDialog = document.getElementById('parentNotificationDialog');
const parentNotificationHistory = document.getElementById('parentNotificationHistory');
const parentTutorialButton = document.getElementById('parentTutorialButton');

let dashboard = null;
let selectedChildKey = '';
let activeDashboardView = 'overview';
const notificationLinkedView = new URLSearchParams(window.location.search).get('tab') || new URLSearchParams(window.location.search).get('view');
if (['overview', 'payments', 'optional', 'results', 'academics', 'documents', 'wallet', 'clinic', 'stores'].includes(notificationLinkedView)) {
  activeDashboardView = notificationLinkedView;
}
const loadedPayables = new Set();
const passportPhotoCache = new Map();
const storeCart = new Map();
const storePageSize = 12;
let storePage = 1;
let storeCatalogIdentity = '';
const parentDocumentIdempotencyKeys = new Map();
const schoolFeeAdvanceDrafts = new Map();
let selectedChildLoadController = null;
let academicResultsRequest = null;
const academicResultsVersions = new Map();
let dashboardLoadController = null;
let parentNotifications = [];
let parentNotificationMeta = {};
let parentNotificationHistoryRows = [];
const onboardingHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
const parentOnboardingRequested = onboardingHash.has('onboarding') || onboardingHash.has('onboard');
const parentOnboardingAdmission = onboardingHash.get('admission') || '';
const parentOnboardingAccess = onboardingHash.get('access') || '';
const branchParentInviteToken = onboardingHash.get('branchAccess') || '';
const branchParentOnboardingRequested = Boolean(branchParentInviteToken) || onboardingHash.get('branchSetup') === '1';
let branchParentClaimToken = '';
let branchParentPasswordStep = null;
let parentOnboardingRequestVersion = 0;

function personalOnboardingToken() {
  const value = document.getElementById('onboardingTemporaryPassword').value.trim();
  if (value.includes('#')) {
    return new URLSearchParams(value.slice(value.indexOf('#') + 1)).get('access') || '';
  }
  return value;
}
let parentPasswordSetupToken = '';
if (window.location.hash && !parentOnboardingRequested) {
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
}
const PARENT_DOCUMENT_MAX_FILE_SIZE = 8 * 1024 * 1024;
const parentTutorialContexts = Object.freeze({
  signIn: { storageKey: 'Parent Portal - Sign In', label: 'parent sign in' },
  profileSetup: { storageKey: 'Parent Portal - Student Profile Setup', label: 'student profile setup' },
  overview: { storageKey: 'Parent Portal - Overview', label: 'dashboard overview' },
  payments: { storageKey: 'Parent Portal - Payments', label: 'fee payment' },
  optional: { storageKey: 'Parent Portal - Optional Payments', label: 'optional payments' },
  results: { storageKey: 'Parent Portal - Results', label: 'academic results' },
  academics: { storageKey: 'Parent Portal - Schedule & Attendance', label: 'schedule and attendance' },
  documents: { storageKey: 'Parent Portal - Documents', label: 'document upload' },
  wallet: { storageKey: 'Parent Portal - Wallet', label: 'wallet and spending controls' },
  clinic: { storageKey: 'Parent Portal - Clinic', label: 'clinic records' },
  library: { storageKey: 'Parent Portal - Library', label: 'library loans' },
  stores: { storageKey: 'Parent Portal - School Store', label: 'school store' },
  notifications: { storageKey: 'Parent Portal - Notifications', label: 'notifications' },
  password: { storageKey: 'Parent Portal - Change Password', label: 'password change' }
});

function newIdempotencyKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  const random = window.crypto?.getRandomValues
    ? Array.from(window.crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16)).join('')
    : Math.random().toString(36).slice(2);
  return `${Date.now().toString(36)}-${random}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function safeYouTubeTutorialUrl(value) {
  const candidate = String(value || '').trim();
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    const hosts = new Set([
      'youtube.com', 'www.youtube.com', 'm.youtube.com',
      'youtu.be', 'www.youtu.be',
      'youtube-nocookie.com', 'www.youtube-nocookie.com'
    ]);
    return parsed.protocol === 'https:' && hosts.has(parsed.hostname.toLowerCase()) && parsed.pathname !== '/'
      ? parsed.href
      : '';
  } catch (_error) {
    return '';
  }
}

function parentTutorialLinks(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_error) {
    return {};
  }
}

function currentParentTutorialContext() {
  if (requiredParentPasswordDialog?.open || changeParentPasswordDialog?.open) return parentTutorialContexts.password;
  if (parentNotificationDialog?.open || (parentNotificationPanel && !parentNotificationPanel.hidden)) {
    return parentTutorialContexts.notifications;
  }
  if (parentOnboardingPanel && !parentOnboardingPanel.hidden) return parentTutorialContexts.profileSetup;
  if (dashboardContent && !dashboardContent.hidden) {
    return parentTutorialContexts[activeDashboardView] || parentTutorialContexts.overview;
  }
  return parentTutorialContexts.signIn;
}

function parentTutorialDestination(context = currentParentTutorialContext()) {
  const publicProfile = window.SCHOOL_PROFILE || {};
  const authenticatedTutorials = dashboard?.tutorials || {};
  const links = {
    ...parentTutorialLinks(publicProfile.TutorialLinks || publicProfile.tutorialLinks),
    ...parentTutorialLinks(authenticatedTutorials.links)
  };
  const operationUrl = [context.storageKey, context.label]
    .map((key) => safeYouTubeTutorialUrl(links[key]))
    .find(Boolean) || '';
  return {
    operationUrl,
    channelUrl: safeYouTubeTutorialUrl(
      authenticatedTutorials.channelUrl || publicProfile.TutorialChannelUrl || publicProfile.tutorialChannelUrl
    ),
    label: context.label
  };
}

function updateParentTutorialControl() {
  if (!parentTutorialButton) return;
  const destination = parentTutorialDestination();
  const title = destination.operationUrl
    ? `Open the ${destination.label} tutorial`
    : destination.channelUrl
      ? `Open the tutorial channel (no ${destination.label} video is assigned yet)`
      : `No ${destination.label} tutorial is published yet`;
  parentTutorialButton.title = title;
  parentTutorialButton.setAttribute('aria-label', title);
  parentTutorialButton.classList.toggle('is-unconfigured', !destination.operationUrl && !destination.channelUrl);
}

async function openParentTutorial(event) {
  const explicitContext = event?.currentTarget?.dataset?.parentTutorialContext;
  const context = parentTutorialContexts[explicitContext] || currentParentTutorialContext();
  let destination = parentTutorialDestination(context);
  if (!destination.operationUrl && !destination.channelUrl && window.siteProfileReady) {
    try {
      await window.siteProfileReady;
      destination = parentTutorialDestination(context);
    } catch (_error) {
      // The unavailable message below remains useful if the public profile cannot load.
    }
  }
  const target = destination.operationUrl || destination.channelUrl;
  if (target) {
    window.open(target, '_blank', 'noopener,noreferrer');
    return;
  }
  if (window.DynamaxDialogs?.alert) {
    await window.DynamaxDialogs.alert({
      title: 'Tutorial not published yet',
      message: `The YouTube tutorial for ${destination.label} has not been published yet.`,
      confirmText: 'Close'
    });
  } else {
    setStatus(`The YouTube tutorial for ${destination.label} has not been published yet.`, 'bad');
  }
}

function childInitials(child) {
  return String(child.DisplayName || 'Student').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'ST';
}

function childCardHue(index) {
  return Math.round((207 + index * 137.508) % 360);
}

function childIdentity(child) {
  const scopePath = String(child?.__scopePath || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
  const accountRef = String(child?.AccountRef || '').trim().toLowerCase();
  return `${scopePath}|${accountRef}`;
}

function childResult(map, child, fallback) {
  const value = map?.[childIdentity(child)];
  return value === undefined ? fallback : value;
}

function setChildResult(map, child, value) {
  map[childIdentity(child)] = value;
  return value;
}

function normalizeChildResultMaps(data) {
  const children = Array.isArray(data?.children) ? data.children : [];
  const referenceCounts = new Map();
  children.forEach((child) => {
    const reference = String(child?.AccountRef || '').trim().toLowerCase();
    referenceCounts.set(reference, (referenceCounts.get(reference) || 0) + 1);
  });

  const fields = [
    'walletActivity',
    'paymentRecords',
    'transferRequests',
    'accountSummaries',
    'payableItems',
    'payableErrors',
    'dueNotifications',
    'clinicVisits',
    'libraryLoans',
    'academicResults',
    'entranceResults',
    'academicSchedules',
    'academicAttendanceSummaries'
  ];
  fields.forEach((field) => {
    const source = data?.[field] && typeof data[field] === 'object' ? data[field] : {};
    const scoped = {};
    children.forEach((child) => {
      const identity = childIdentity(child);
      if (Object.prototype.hasOwnProperty.call(source, identity)) {
        scoped[identity] = source[identity];
        return;
      }
      const accountRef = String(child?.AccountRef || '').trim();
      if (
        referenceCounts.get(accountRef.toLowerCase()) === 1
        && Object.prototype.hasOwnProperty.call(source, accountRef)
      ) {
        scoped[identity] = source[accountRef];
      }
    });
    data[field] = scoped;
  });

  data.storeCatalogByChild = data.storeCatalogByChild || {};
  data.storeOrdersByChild = data.storeOrdersByChild || {};
  data.resultSettingsByChild = data.resultSettingsByChild || {};
  children.forEach((child) => {
    const identity = childIdentity(child);
    const reference = String(child?.AccountRef || '').trim().toLowerCase();
    const uniqueReference = referenceCounts.get(reference) === 1;
    if (uniqueReference && !Object.prototype.hasOwnProperty.call(data.storeCatalogByChild, identity)) {
      data.storeCatalogByChild[identity] = Array.isArray(data.storeCatalog) ? data.storeCatalog : [];
    }
    if (uniqueReference && !Object.prototype.hasOwnProperty.call(data.storeOrdersByChild, identity)) {
      data.storeOrdersByChild[identity] = (Array.isArray(data.storeOrders) ? data.storeOrders : [])
        .filter((order) => String(order.AccountRef || order.AdmissionNo || '').trim().toLowerCase() === reference);
    }
    if (uniqueReference && !Object.prototype.hasOwnProperty.call(data.resultSettingsByChild, identity)) {
      data.resultSettingsByChild[identity] = {
        showResultsOnline: data.showResultsOnline,
        resultDisplayMode: data.resultDisplayMode
      };
    }
  });
}

function passportPhotoCacheKey(child, reference) {
  return `${childIdentity(child)}|${String(reference || '').trim().toLowerCase()}`;
}

async function loadPassportPhoto(child, image) {
  const reference = child.PassportPhotoApplicationReference || child.ApplicationReference || child.AccountRef;
  if (!child.PassportPhotoAvailable || !reference || !image) return;
  const cacheKey = passportPhotoCacheKey(child, reference);
  if (passportPhotoCache.has(cacheKey)) {
    image.src = passportPhotoCache.get(cacheKey);
    image.hidden = false;
    return;
  }
  try {
    const response = await fetch('/api/passport-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        ...authPayload(),
        applicationReference: reference,
        scopePath: child.PassportPhotoScopePath || child.__scopePath || ''
      })
    });
    if (!response.ok) return;
    const objectUrl = URL.createObjectURL(await response.blob());
    passportPhotoCache.set(cacheKey, objectUrl);
    image.src = objectUrl;
    image.hidden = false;
  } catch (_error) {
    // The initials placeholder remains visible when an image cannot be previewed.
  }
}

function schedulePassportPhoto(child, image) {
  if (!child.PassportPhotoAvailable || !image) return;
  const start = () => loadPassportPhoto(child, image);
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(start, { timeout: 1500 });
  } else {
    window.setTimeout(start, 100);
  }
}

function freshBody(payload) {
  return JSON.stringify({
    ...payload,
    _ts: Date.now()
  });
}

function setStatus(message, type) {
  statusEl.textContent = message || '';
  statusEl.className = 'status ' + (type || '');
}

function setLoginLoading(loading) {
  if (!loadDashboardBtn) return;
  loadDashboardBtn.disabled = loading;
  loadDashboardBtn.classList.toggle('is-loading', loading);
  loadDashboardBtn.setAttribute('aria-busy', loading ? 'true' : 'false');
  loadDashboardBtn.textContent = loading ? 'Opening dashboard...' : 'Open Dashboard';
}

function setActionLoading(button, loading, loadingText = 'Working...', normalText = '') {
  if (!button) return;
  const restingText = normalText || button.dataset.normalText || button.textContent;
  if (loading) button.dataset.normalText = restingText;
  button.disabled = loading;
  button.classList.toggle('is-loading', loading);
  button.setAttribute('aria-busy', loading ? 'true' : 'false');
  button.textContent = loading ? loadingText : restingText;
  if (!loading) delete button.dataset.normalText;
}

function setInlineStatus(element, message, type = '') {
  if (!element) return;
  element.textContent = message || '';
  element.className = `status ${type}`;
}

function openParentOnboarding() {
  parentOnboardingRequestVersion += 1;
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#onboarding=1${branchParentOnboardingRequested ? '&branchSetup=1' : ''}`);
  dashboardContent.hidden = true;
  loginForm.hidden = true;
  parentOnboardingPanel.hidden = false;
  parentOnboardingAccessForm.hidden = false;
  parentOnboardingProfileForm.hidden = true;
  const admissionInput = document.getElementById('onboardingAdmissionNo');
  if (admissionInput && parentOnboardingAdmission) admissionInput.value = parentOnboardingAdmission;
  if (parentOnboardingAccess && !branchParentOnboardingRequested) document.getElementById('onboardingTemporaryPassword').value = parentOnboardingAccess;
  document.getElementById('onboardingAccessLabel').textContent = branchParentOnboardingRequested ? 'Branch setup code' : 'Personal access code or link';
  document.getElementById('onboardingBranchSectionField').hidden = !branchParentOnboardingRequested;
  document.getElementById('parentOnboardingInstructions').textContent = branchParentOnboardingRequested
    ? 'Use the link and setup code shared by your child\'s branch. Enter your child\'s admission number below. Setup is available once for each learner; afterwards, sign in with your email and private password.'
    : 'Open the personal link issued by your child\'s school. Each link belongs to one learner in one branch and expires after 7 days.';
  document.getElementById('verifyParentOnboardingBtn').hidden = Boolean(branchParentPasswordStep);
  document.getElementById('resumeBranchParentPasswordBtn').hidden = !branchParentPasswordStep;
  setInlineStatus(
    parentOnboardingAccessStatus,
    branchParentOnboardingRequested && !branchParentInviteToken ? 'Reopen the full branch link shared by your school to continue. A setup code alone cannot select your branch.' : '',
    ''
  );
  updateParentTutorialControl();
}

function closeParentOnboarding() {
  parentOnboardingRequestVersion += 1;
  branchParentClaimToken = '';
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
  parentOnboardingAccessForm?.reset();
  parentOnboardingProfileForm?.reset();
  parentOnboardingPanel.hidden = true;
  loginForm.hidden = false;
  setInlineStatus(parentOnboardingAccessStatus, '');
  setInlineStatus(parentOnboardingProfileStatus, '');
  updateParentTutorialControl();
}

function populateParentOnboardingProfile(student = {}) {
  document.getElementById('onboardingStudentName').textContent = student.studentName || 'Student';
  document.getElementById('onboardingStudentAdmission').textContent = student.admissionNo || '';
  document.getElementById('onboardingStudentClass').textContent = student.className || '';
  document.getElementById('onboardingStudentBranch').textContent = [student.branchName, student.schoolSection].filter(Boolean).join(' / ');
  const values = {
    onboardingFirstName: student.firstName,
    onboardingMiddleName: student.middleName,
    onboardingSurname: student.surname,
    onboardingGender: student.gender,
    onboardingDateOfBirth: student.dateOfBirth,
    onboardingStudentType: student.studentType,
    onboardingStudentNin: student.studentNin,
    onboardingPreviousSchool: student.previousSchool,
    onboardingParentName: student.parentName,
    onboardingParentEmail: student.parentEmail,
    onboardingConfirmParentEmail: student.parentEmail,
    onboardingParentPhone: student.parentPhone,
    onboardingResidentialAddress: student.residentialAddress,
    onboardingCityArea: student.cityArea,
    onboardingState: student.stateOfResidence,
    onboardingEmergencyName: student.emergencyContactName,
    onboardingEmergencyPhone: student.emergencyContactPhone,
    onboardingBloodGroup: student.bloodGroup,
    onboardingGenotype: student.genotype,
    onboardingMedicalCondition: student.medicalCondition
  };
  Object.entries(values).forEach(([id, value]) => {
    const input = document.getElementById(id);
    if (input) input.value = value || '';
  });
  parentOnboardingAccessForm.hidden = true;
  parentOnboardingProfileForm.hidden = false;
  setInlineStatus(parentOnboardingProfileStatus, '');
}

function openRequiredParentPassword(data) {
  parentPasswordSetupToken = data.passwordSetupToken || '';
  document.getElementById('requiredParentEmail').value = data.parentEmail || '';
  requiredParentPasswordForm?.reset();
  document.getElementById('requiredParentEmail').value = data.parentEmail || '';
  setInlineStatus(requiredParentPasswordStatus, data.message || 'Create a private password to continue.');
  if (requiredParentPasswordDialog && !requiredParentPasswordDialog.open) requiredParentPasswordDialog.showModal();
  updateParentTutorialControl();
}

document.getElementById('openParentOnboardingBtn')?.addEventListener('click', openParentOnboarding);
document.getElementById('closeParentOnboardingBtn')?.addEventListener('click', closeParentOnboarding);

parentOnboardingAccessForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (branchParentPasswordStep) { openRequiredParentPassword(branchParentPasswordStep); return; }
  const button = event.submitter || document.getElementById('verifyParentOnboardingBtn');
  if (button?.disabled) return;
  const requestVersion = parentOnboardingRequestVersion;
  const normalText = button?.textContent || 'Continue';
  setActionLoading(button, true, 'Checking...', normalText);
  setInlineStatus(parentOnboardingAccessStatus, 'Confirming the student record...');
  try {
    const onboardingToken = branchParentOnboardingRequested ? '' : personalOnboardingToken();
    if (branchParentOnboardingRequested && !branchParentInviteToken) {
      throw new Error('Reopen the full branch link shared by your school. The setup code cannot be used without its branch link.');
    }
    if (!branchParentOnboardingRequested && (!onboardingToken || onboardingToken === '12345678')) {
      throw new Error('The old shared link and temporary password no longer provide access. Ask your school to open Students in your child\'s branch and copy the personal parent link from your child\'s row. Open that full link, or paste it here.');
    }
    const access = branchParentOnboardingRequested ? {
      action: 'beginBranchParentOnboarding', branchInviteToken: branchParentInviteToken,
      setupCode: document.getElementById('onboardingTemporaryPassword').value.trim(),
      schoolSection: document.getElementById('onboardingBranchSection').value
    } : { action: 'beginParentOnboarding', onboardingToken };
    branchParentClaimToken = '';
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        ...access,
        admissionNo: document.getElementById('onboardingAdmissionNo').value.trim(),
      })
    });
    const data = await response.json();
    if (requestVersion !== parentOnboardingRequestVersion) return;
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not confirm the student record.');
    if (branchParentOnboardingRequested) {
      if (!data.branchClaimToken) throw new Error('Could not confirm access for this learner. Reopen your branch link and retry.');
      branchParentClaimToken = data.branchClaimToken;
    }
    if (data.passwordChangeRequired) { openRequiredParentPassword(data); return; }
    populateParentOnboardingProfile(data.student);
  } catch (error) {
    if (requestVersion === parentOnboardingRequestVersion) setInlineStatus(parentOnboardingAccessStatus, error.message, 'bad');
  } finally {
    setActionLoading(button, false, '', normalText);
  }
});

parentOnboardingProfileForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter || document.getElementById('submitParentOnboardingBtn');
  if (button?.disabled) return;
  const requestVersion = parentOnboardingRequestVersion;
  const normalText = button?.textContent || 'Submit completed profile';
  setActionLoading(button, true, 'Submitting...', normalText);
  setInlineStatus(parentOnboardingProfileStatus, 'Saving the completed student profile...');
  try {
    if (branchParentOnboardingRequested && !branchParentClaimToken) throw new Error('Reopen the branch link and confirm your child\'s admission number before submitting.');
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        action: 'completeParentOnboardingProfile',
        admissionNo: document.getElementById('onboardingAdmissionNo').value.trim(),
        ...(branchParentOnboardingRequested ? { branchClaimToken: branchParentClaimToken } : { onboardingToken: personalOnboardingToken() }),
        profile: {
          firstName: document.getElementById('onboardingFirstName').value,
          middleName: document.getElementById('onboardingMiddleName').value,
          surname: document.getElementById('onboardingSurname').value,
          gender: document.getElementById('onboardingGender').value,
          dateOfBirth: document.getElementById('onboardingDateOfBirth').value,
          studentType: document.getElementById('onboardingStudentType').value,
          studentNin: document.getElementById('onboardingStudentNin').value,
          previousSchool: document.getElementById('onboardingPreviousSchool').value,
          parentName: document.getElementById('onboardingParentName').value,
          parentEmail: document.getElementById('onboardingParentEmail').value,
          confirmParentEmail: document.getElementById('onboardingConfirmParentEmail').value,
          parentPhone: document.getElementById('onboardingParentPhone').value,
          residentialAddress: document.getElementById('onboardingResidentialAddress').value,
          cityArea: document.getElementById('onboardingCityArea').value,
          stateOfResidence: document.getElementById('onboardingState').value,
          emergencyContactName: document.getElementById('onboardingEmergencyName').value,
          emergencyContactPhone: document.getElementById('onboardingEmergencyPhone').value,
          bloodGroup: document.getElementById('onboardingBloodGroup').value,
          genotype: document.getElementById('onboardingGenotype').value,
          medicalCondition: document.getElementById('onboardingMedicalCondition').value
        }
      })
    });
    const data = await response.json();
    if (requestVersion !== parentOnboardingRequestVersion) return;
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not complete the student profile.');
    if (data.passwordChangeRequired) {
      if (branchParentOnboardingRequested) {
        branchParentClaimToken = '';
        branchParentPasswordStep = data;
        document.getElementById('verifyParentOnboardingBtn').hidden = true;
        document.getElementById('resumeBranchParentPasswordBtn').hidden = false;
        document.getElementById('onboardingTemporaryPassword').value = '';
      }
      parentOnboardingProfileForm.hidden = true;
      parentOnboardingAccessForm.hidden = false;
      openRequiredParentPassword(data);
      return;
    }
    parentOnboardingProfileForm.reset();
    parentOnboardingAccessForm.reset();
    branchParentClaimToken = '';
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    parentOnboardingPanel.hidden = true;
    loginForm.hidden = false;
    updateParentTutorialControl();
    document.getElementById('parentEmail').value = data.parentEmail || '';
    document.getElementById('verificationCode').value = '';
    setStatus(data.message, 'ok');
    document.getElementById('verificationCode').focus();
  } catch (error) {
    if (requestVersion === parentOnboardingRequestVersion) setInlineStatus(parentOnboardingProfileStatus, error.message, 'bad');
  } finally {
    setActionLoading(button, false, '', normalText);
  }
});

document.getElementById('cancelRequiredParentPassword')?.addEventListener('click', () => {
  if (!branchParentPasswordStep) parentPasswordSetupToken = '';
  requiredParentPasswordForm?.reset();
  requiredParentPasswordDialog?.close();
  if (branchParentPasswordStep) {
    setInlineStatus(parentOnboardingAccessStatus, 'Your profile is saved. Choose Create your private password to finish setup on this page. If you close this page, ask the school for a personal link to finish securely.');
  } else {
    setStatus('Reopen your personal school link, or click Continue, when you are ready to create your private password.', '');
  }
});

document.getElementById('resumeBranchParentPasswordBtn')?.addEventListener('click', () => {
  if (branchParentPasswordStep) openRequiredParentPassword(branchParentPasswordStep);
});

requiredParentPasswordForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter || document.getElementById('completeParentPasswordBtn');
  const newPassword = document.getElementById('requiredNewParentPassword').value;
  const confirmPassword = document.getElementById('requiredConfirmParentPassword').value;
  if (newPassword !== confirmPassword) {
    setInlineStatus(requiredParentPasswordStatus, 'The new password and confirmation do not match.', 'bad');
    return;
  }
  const normalText = button?.textContent || 'Save and open dashboard';
  setActionLoading(button, true, 'Saving...', normalText);
  setInlineStatus(requiredParentPasswordStatus, 'Saving your private password...');
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        action: 'completeParentPasswordSetup',
        passwordSetupToken: parentPasswordSetupToken,
        newPassword,
        confirmPassword
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not save the private password.');
    parentPasswordSetupToken = '';
    branchParentPasswordStep = null;
    closeParentOnboarding();
    requiredParentPasswordDialog.close();
    document.getElementById('verificationCode').value = '';
    await loadDashboard({ sessionOnly: true });
  } catch (error) {
    setInlineStatus(requiredParentPasswordStatus, error.message, 'bad');
  } finally {
    setActionLoading(button, false, '', normalText);
  }
});

function money(value) {
  const amount = Number(String(value || '0').replace(/,/g, ''));
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN'
  }).format(Number.isFinite(amount) ? amount : 0);
}

function authPayload() {
  return {
    email: document.getElementById('parentEmail').value.trim().toLowerCase(),
    code: document.getElementById('verificationCode').value.trim()
  };
}

function selectedChild() {
  return (dashboard?.children || []).find((child) => childIdentity(child) === selectedChildKey) || null;
}

function parentDocumentApplicationReference(child) {
  return String(child?.ApplicationReference || child?.PassportPhotoApplicationReference || child?.AccountRef || '').trim();
}

function resetParentDocumentSelection() {
  parentDocumentUploadForm?.reset();
  if (parentDocumentUploadResults) parentDocumentUploadResults.innerHTML = '';
  if (parentDocumentUploadStatus) {
    parentDocumentUploadStatus.textContent = '';
    parentDocumentUploadStatus.className = 'status';
  }
  if (parentDocumentUploadProgress) parentDocumentUploadProgress.hidden = true;
  if (parentDocumentUploadProgressFill) parentDocumentUploadProgressFill.style.width = '0%';
  if (parentDocumentUploadProgressText) parentDocumentUploadProgressText.textContent = 'Preparing upload...';
}

function renderParentDocumentTarget(child) {
  if (!parentDocumentTarget) return;
  const reference = parentDocumentApplicationReference(child);
  parentDocumentTarget.textContent = child
    ? `Uploading for: ${child.DisplayName || 'Selected student'}${reference ? ` (${reference})` : ''}`
    : 'Select a student before uploading documents.';
}

function parentNotificationId(notification) {
  return String(
    notification?.NotificationId
    || notification?.notificationId
    || notification?.Id
    || notification?.id
    || notification?.__id
    || ''
  ).trim();
}

function parentNotificationIsRead(notification) {
  const value = notification?.Read ?? notification?.read ?? notification?.IsRead ?? notification?.isRead;
  return value === true || ['yes', 'true', '1', 'read'].includes(String(value || '').trim().toLowerCase());
}

function setParentNotificationStatus(message, type = '') {
  if (!parentNotificationStatus) return;
  parentNotificationStatus.textContent = message || '';
  parentNotificationStatus.className = `status ${type}`.trim();
}

function openParentNotificationAction(actionUrl) {
  if (!actionUrl) return;
  try {
    const target = new URL(actionUrl, window.location.href);
    if (target.origin === window.location.origin) {
      const view = target.searchParams.get('tab') || target.searchParams.get('view');
      if (view) showDashboardView(view, true);
      parentNotificationPanel.hidden = true;
      parentNotificationsBtn?.setAttribute('aria-expanded', 'false');
      parentNotificationDialog?.close();
      updateParentTutorialControl();
      return;
    }
    if (target.protocol === 'https:') window.open(target.href, '_blank', 'noopener,noreferrer');
  } catch {}
}

function renderParentNotifications() {
  if (!parentNotificationList) return;
  const unreadCount = parentNotifications.filter((item) => !parentNotificationIsRead(item)).length;
  if (parentNotificationBadge) {
    parentNotificationBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    parentNotificationBadge.hidden = unreadCount === 0;
  }
  parentNotificationList.innerHTML = parentNotifications.length
    ? ''
    : '<p class="muted">You have no notifications at the moment.</p>';
  parentNotifications.forEach((notification) => {
    const isRead = parentNotificationIsRead(notification);
    const item = document.createElement('article');
    item.className = 'parent-notification-row';
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `parent-notification-item${isRead ? '' : ' unread'}`;
    const title = notification.Title || notification.title || notification.Type || notification.type || 'School notification';
    const message = notification.Message || notification.message || notification.Body || notification.body || '';
    const dateValue = notification.DisplayDate || notification.displayDate || notification.CreatedAt || notification.createdAt || notification.Date || notification.date || '';
    const date = DynamaxTime.formatDateTime(dateValue);
    row.innerHTML = `
      <span>
        <strong>${escapeHtml(title)}</strong>
        <span>${escapeHtml(message)}</span>
      </span>
      <small>${escapeHtml(date)}</small>
    `;
    row.setAttribute('aria-label', isRead ? title : `${title}. Mark as read`);
    row.addEventListener('click', async () => {
      if (!isRead) await markParentNotificationRead(parentNotificationId(notification), false, row);
      openParentNotificationAction(notification.ActionUrl || notification.actionUrl);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'parent-notification-delete';
    remove.textContent = '\u00d7';
    remove.title = 'Delete from tray';
    remove.setAttribute('aria-label', `Delete ${title} from tray`);
    remove.addEventListener('click', async () => {
      try {
        await runParentNotificationArchive(parentNotificationId(notification), remove, 'archiveNotification', (data) => {
          parentNotifications = data.notifications || [];
          renderParentNotifications();
          setParentNotificationStatus('Notification removed from the tray.', 'good');
        });
      } catch (error) { setParentNotificationStatus(error.message, 'bad'); }
    });
    item.append(row, remove);
    parentNotificationList.appendChild(item);
  });
  if (markAllParentNotificationsReadBtn) {
    markAllParentNotificationsReadBtn.disabled = unreadCount === 0;
  }
  renderParentPushPrompt();
}

function renderParentPushPrompt() {
  const prompt = document.getElementById('parentPushPrompt');
  const button = document.getElementById('enableParentPushPrompt');
  const copy = document.getElementById('parentPushPromptCopy');
  if (!prompt || !button || !copy) return;
  const permission = window.DynamaxWebPush?.permission?.() || 'unsupported';
  const thisDevice = (parentNotificationMeta.subscriptions || []).find((row) => row.DeviceId === window.DynamaxWebPush?.deviceId?.());
  prompt.hidden = Boolean(thisDevice) || parentNotificationMeta.messaging?.enabled !== true;
  button.hidden = permission === 'denied' || permission === 'unsupported';
  copy.textContent = permission === 'denied'
    ? 'Notifications are blocked. Allow them for this site in browser settings, then reload.'
    : permission === 'granted'
      ? 'Permission is allowed, but this device is not connected. Tap to reconnect it.'
      : permission === 'unsupported'
        ? 'This browser cannot receive push. On iPhone or iPad, add this site to the Home Screen and open it there.'
        : 'Tap once to receive alerts even when this page is closed.';
}

function parentNotificationErrorMessage(error) {
  const message = String(error?.message || error || '').trim();
  if (/too many subrequests|workers\/wrangler\/configuration\/#limits/i.test(message)) {
    return 'The notification service is temporarily busy. Please wait a moment and try again.';
  }
  return message || 'Could not update notifications.';
}

async function loadParentNotifications() {
  if (!dashboard || !parentNotificationList) return;
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        action: 'getNotifications',
        limit: 30,
        ...authPayload(),
        accountRefs: (dashboard.children || []).map((child) => child.AccountRef).filter(Boolean)
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not load notifications.');
    parentNotificationMeta = data;
    parentNotifications = data.notifications || [];
    renderParentNotifications();
    setParentNotificationStatus('', '');
  } catch (error) {
    parentNotifications = [];
    renderParentNotifications();
    setParentNotificationStatus(parentNotificationErrorMessage(error), 'bad');
  }
}

const pendingParentArchiveActions = new Set();

async function runParentNotificationArchive(notificationId, button, action, afterChange) {
  if (!notificationId || pendingParentArchiveActions.has(notificationId)) return;
  pendingParentArchiveActions.add(notificationId);
  button.disabled = true;
  try {
    const data = await parentNotificationRequest(action, { notificationId });
    await afterChange(data);
  } finally {
    pendingParentArchiveActions.delete(notificationId);
    button.disabled = false;
  }
}

async function parentNotificationRequest(action, extra = {}) {
  const response = await fetch('/api/parent-dashboard', {
    method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
    body: freshBody({ action, ...authPayload(), ...extra })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(parentNotificationErrorMessage(data.message || 'Could not update notifications.'));
  parentNotificationMeta = { ...parentNotificationMeta, ...data };
  return parentNotificationMeta;
}

function parentHistoryMarkup(row) {
  const id = parentNotificationId(row);
  return `<article class="notification-item${parentNotificationIsRead(row) ? ' is-read' : ''}" data-parent-notification-id="${escapeHtml(id)}">
    <button type="button" class="notification-open"><span class="notification-item-dot"></span><span class="notification-item-copy"><small>${escapeHtml(row.Category || row.Type || 'System')}</small><strong>${escapeHtml(row.Title || 'Notification')}</strong><span>${escapeHtml(row.Message || '')}</span><time>${escapeHtml(row.CreatedAt ? DynamaxTime.formatDateTime(row.CreatedAt) : '')}</time></span></button>
    <button type="button" class="notification-archive-action" data-parent-archive>${row.Archived ? 'Restore' : 'Archive'}</button>
  </article>`;
}

async function loadParentNotificationHistory(append = false) {
  const cursor = append ? parentNotificationMeta.nextCursor : '';
  const data = await parentNotificationRequest('getNotifications', {
    limit: 30,
    before: cursor,
    category: document.getElementById('parentNotificationCategory').value,
    unread: document.getElementById('parentNotificationUnread').checked,
    archived: document.getElementById('parentNotificationArchived').checked
  });
  parentNotificationHistoryRows = append ? [...parentNotificationHistoryRows, ...(data.notifications || [])] : (data.notifications || []);
  parentNotificationHistory.innerHTML = parentNotificationHistoryRows.length ? parentNotificationHistoryRows.map(parentHistoryMarkup).join('') : '<p class="notification-empty">No notifications match these filters.</p>';
  document.getElementById('loadMoreParentNotifications').hidden = !data.hasMore;
}

async function markParentNotificationRead(notificationId, all = false, button = null) {
  if (!all && !notificationId) return;
  const restingText = button?.textContent || '';
  setActionLoading(button, true, 'Updating...', restingText);
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        action: 'markNotificationRead',
        ...authPayload(),
        notificationId,
        all
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not update the notification.');
    await loadParentNotifications();
  } catch (error) {
    setParentNotificationStatus(error.message, 'bad');
  } finally {
    if (button?.isConnected) setActionLoading(button, false, '', restingText);
  }
}

function showDashboardView(view, scrollToContent = false) {
  activeDashboardView = view || 'overview';
  dashboardViewPanels.forEach((panel) => {
    panel.hidden = panel.dataset.dashboardView !== activeDashboardView;
  });
  dashboardNav?.querySelectorAll('[data-dashboard-target]').forEach((button) => {
    const selected = button.dataset.dashboardTarget === activeDashboardView;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
    if (selected && window.matchMedia('(max-width: 680px)').matches) {
      window.requestAnimationFrame(() => button.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }));
    }
  });
  if (scrollToContent && window.matchMedia('(max-width: 680px)').matches) {
    const targetPanel = dashboardViewPanels.find((panel) => panel.dataset.dashboardView === activeDashboardView);
    if (targetPanel) {
      window.requestAnimationFrame(() => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        targetPanel.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'start'
        });
      });
    }
  }
  updateParentTutorialControl();
}

function renderChildren() {
  childrenList.innerHTML = '';
  const children = dashboard?.children || [];
  children.forEach((child, index) => {
    const identity = childIdentity(child);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'child-card' + (identity === selectedChildKey ? ' selected' : '');
    button.style.setProperty('--child-hue', String(childCardHue(index)));
    button.innerHTML = `
      <span class="child-card-layout">
        <span class="child-passport" aria-hidden="true">
          <span class="child-passport-initials">${escapeHtml(childInitials(child))}</span>
          <img alt="" loading="lazy" decoding="async" hidden>
        </span>
        <span class="child-card-copy">
          <strong>${escapeHtml(child.DisplayName || 'Student')}</strong>
          <span>${escapeHtml(child.AccountRef || '')}</span>
          <span>${escapeHtml([child.ClassName, child.ClassArm, child.StudentType].filter(Boolean).join(' | '))}</span>
          <span>Status: ${escapeHtml(child.Status || 'Active')}</span>
        </span>
      </span>
    `;
    button.addEventListener('click', () => {
      if (selectedChildKey === identity) return;
      storeCart.clear();
      resetParentDocumentSelection();
      selectedChildKey = identity;
      renderDashboard();
      loadPayablesForSelected();
    });
    childrenList.appendChild(button);
    schedulePassportPhoto(child, button.querySelector('.child-passport img'));
  });
}

function renderWallet(child) {
  walletSummary.innerHTML = `
    <div><strong>${money(child.WalletBalance)}</strong><span>Wallet Balance</span></div>
    <div><strong>${child.WalletCardStatus || 'Active'}</strong><span>Card Status</span></div>
    <div><strong>${money(child.WalletTxnLimit)}</strong><span>Per Purchase Limit</span></div>
    <div><strong>${money(child.WalletDailyLimit)}</strong><span>Daily Limit</span></div>
  `;

  walletStatus.value = child.WalletCardStatus || 'Active';
  txnLimit.value = child.WalletTxnLimit || '';
  dailyLimit.value = child.WalletDailyLimit || '';
  pinThreshold.value = child.WalletPinThreshold || '';

  const entries = childResult(dashboard.walletActivity, child, []);
  walletLedger.innerHTML = entries.length ? '' : '<p class="muted">No wallet activity found.</p>';
  if (entries.length > 5) {
    const details = document.createElement('details');
    details.className = 'collapsible-activity';
    const summary = document.createElement('summary');
    summary.textContent = `Show ${entries.length} wallet purchase / top-up activities`;
    details.appendChild(summary);
    walletLedger.appendChild(details);
    entries.slice(0, 100).forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'activity-item';
      item.innerHTML = `
        <strong>${entry.Description || entry.EntryType || 'Wallet activity'}</strong>
        <span>${entry.Date || ''} | ${entry.Debit ? '-' + money(entry.Debit) : '+' + money(entry.Credit)}</span>
        <small>${entry.RecordedBy || entry.Source || ''}</small>
      `;
      details.appendChild(item);
    });
    return;
  }
  entries.slice(0, 20).forEach((entry) => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    item.innerHTML = `
      <strong>${entry.Description || entry.EntryType || 'Wallet activity'}</strong>
      <span>${entry.Date || ''} | ${entry.Debit ? '-' + money(entry.Debit) : '+' + money(entry.Credit)}</span>
      <small>${entry.RecordedBy || entry.Source || ''}</small>
    `;
    walletLedger.appendChild(item);
  });
}

function accountSummaryFor(child) {
  const summary = childResult(dashboard.accountSummaries, child, child || {});
  const totalDebit = Number(String(summary.TotalDebit || '0').replace(/,/g, ''));
  const totalCredit = Number(String(summary.TotalCredit || '0').replace(/,/g, ''));
  const outstanding = Number(String(summary.OutstandingBalance || '0').replace(/,/g, ''));
  const creditBalance = Number(String(summary.CreditBalance || '0').replace(/,/g, ''));
  const pendingCredit = Number(String(summary.PendingSchoolFeeCredit ?? '').replace(/,/g, ''));
  const managedCredit = summary.SchoolFeeCreditManaged === true && summary.PendingSchoolFeeCredit !== undefined
    && Number.isFinite(pendingCredit) && pendingCredit >= 0;
  return {
    TotalDebit: Number.isFinite(totalDebit) ? totalDebit : 0,
    TotalCredit: Number.isFinite(totalCredit) ? totalCredit : 0,
    OutstandingBalance: Number.isFinite(outstanding) ? outstanding : 0,
    CreditBalance: Number.isFinite(creditBalance) ? creditBalance : 0,
    SchoolFeeCreditManaged: managedCredit,
    PendingSchoolFeeCredit: managedCredit ? pendingCredit : 0,
    BillingReview: summary.BillingReview || null
  };
}

function renderAccountCredit(child) {
  if (!accountCreditSummary) return;
  const summary = accountSummaryFor(child);
  const provisional = summary.CreditBalance > 0 && summary.BillingReview?.status !== 'matched';
  const reviewNote = summary.BillingReview?.message || 'The fee bill has not been fully verified. This recorded credit is provisional, not confirmed excess money. Please contact the Accounts Office before requesting a transfer or refund.';
  const creditNote = summary.CreditBalance > 0
    ? `<p class="credit-note${provisional ? ' credit-review-needed' : ''}" role="status">${escapeHtml(reviewNote)}</p>`
    : '';
  accountCreditSummary.innerHTML = `
    <div><strong>${money(summary.TotalDebit)}</strong><span>Total Fee Charges</span></div>
    <div><strong>${money(summary.TotalCredit)}</strong><span>Total Fee Payments</span></div>
    <div><strong>${money(summary.OutstandingBalance)}</strong><span>${provisional ? 'Outstanding on Posted Charges' : 'Outstanding Balance'}</span></div>
    <div class="${provisional ? 'credit-review-needed' : summary.CreditBalance > 0 ? 'credit-good' : ''}"><strong>${money(summary.CreditBalance)}</strong><span>${provisional ? 'Provisional Fee Credit — Review Needed' : 'Recorded Fee Credit'}</span></div>
    ${summary.SchoolFeeCreditManaged ? `<div class="${summary.PendingSchoolFeeCredit > 0 ? 'credit-good' : ''}"><strong>${money(summary.PendingSchoolFeeCredit)}</strong><span>School-fee credit available</span></div><p class="credit-note">This is the unapplied balance from confirmed school-fee payments. It covers fees when they become due, including future terms. It is separate from the spending wallet and from credit already assigned to invoices.</p>` : ''}
    ${creditNote}
  `;
}

function isYes(value) {
  return ['yes', 'y', 'true', '1'].includes(String(value || '').trim().toLowerCase());
}

function appendSchoolFeePlanDetails(container, fee) {
  const plan = fee.SchoolFeePaymentPlan;
  if (!plan || String(fee.FeeCode || '').trim() !== 'SCHOOL_FEES_TOTAL') return;
  const format = value => new Intl.NumberFormat('en-NG', { style:'currency', currency:fee.Currency || 'NGN' }).format(Number(value) || 0);
  const summary = document.createElement('small');
  summary.textContent = `${plan.description || plan.planMode || 'School-fee payment plan'} Minimum now: ${format(plan.minAmount)}. Outstanding: ${format(plan.total)}. ${Number(plan.minAmount) >= Number(plan.total) ? 'The remaining balance is payable in full.' : 'You may pay more, up to the outstanding balance.'}`;
  container.appendChild(summary);
  if (!Array.isArray(plan.schedule) || !plan.schedule.length) return;
  const wrapper = document.createElement('div'); wrapper.style.cssText = 'max-width:100%;overflow:auto;margin:10px 0';
  const table = document.createElement('table');table.style.cssText = 'width:100%;font-size:12px';table.setAttribute('aria-label','School-fee installment schedule');
  const header = document.createElement('tr');
  for (const label of ['Installment','Due date','Amount','Remaining']) { const cell=document.createElement('th');cell.textContent=label;header.appendChild(cell); }
  const head=document.createElement('thead');head.appendChild(header);table.appendChild(head);
  const body=document.createElement('tbody');
  for (const row of plan.schedule) {
    const line=document.createElement('tr');
    for (const value of [row.number,row.dueDate || 'Not scheduled',format(row.amount),format(row.remainingAmount)]) { const cell=document.createElement('td');cell.textContent=String(value);line.appendChild(cell); }
    body.appendChild(line);
  }
  table.appendChild(body);wrapper.appendChild(table);container.appendChild(wrapper);
}

function isWalletFee(fee) {
  return String(fee.FeeCode || '').trim() === 'WALLET_TOPUP' || String(fee.FeeCategory || '').trim().toLowerCase() === 'wallet';
}

function allowsItemPartPayment(fee) {
  if (String(fee.FeeCode || '').trim() === 'SCHOOL_FEES_TOTAL') return isYes(fee.AllowInstallment);
  const mode = String(fee.PartPaymentMode || 'Item').trim().toLowerCase();
  return isYes(fee.AllowInstallment) && (mode === 'item' || mode === 'both');
}

function feeCategory(fee) {
  return String(fee.FeeCategory || '').trim().toLowerCase();
}

function isBusFee(fee) {
  return feeCategory(fee) === 'bus service' || feeCategory(fee) === 'transport';
}

function isClubFee(fee) {
  return feeCategory(fee) === 'club';
}

function isOtherOptionalFee(fee) {
  return ['optional', 'others'].includes(feeCategory(fee));
}

function busModeFor(fee) {
  const text = `${fee.FeeName || ''} ${fee.FeeCode || ''}`.toLowerCase();
  if (text.includes('one way') || text.includes('one-way') || text.includes('single')) return 'One Way';
  if (text.includes('two way') || text.includes('two-way') || text.includes('return')) return 'Two Way';
  return 'General';
}

function busRouteFor(fee) {
  let name = String(fee.FeeName || fee.FeeCode || 'Bus Route').trim();
  name = name
    .replace(/bus\s*route/ig, '')
    .replace(/bus\s*service/ig, '')
    .replace(/transport/ig, '')
    .replace(/one[-\s]*way/ig, '')
    .replace(/two[-\s]*way/ig, '')
    .replace(/return/ig, '')
    .replace(/single/ig, '')
    .replace(/^[\s:|/-]+|[\s:|/-]+$/g, '')
    .trim();
  return name || 'Route';
}

function clubNameFor(fee) {
  return String(fee.FeeName || fee.FeeCode || 'Club').replace(/paid\s*club|club\s*subscription/ig, '').replace(/^[\s:|/-]+|[\s:|/-]+$/g, '').trim() || String(fee.FeeName || fee.FeeCode || 'Club');
}

function optionalNameFor(fee) {
  return String(fee.FeeName || fee.FeeCode || 'Optional Service').replace(/optional\s*service|others/ig, '').replace(/^[\s:|/-]+|[\s:|/-]+$/g, '').trim() || String(fee.FeeName || fee.FeeCode || 'Optional Service');
}

function renderComponents(parent, components) {
  const groups = {};
  (components || []).forEach((component) => {
    const category = component.FeeCategory || component.Department || 'School Fee';
    groups[category] = groups[category] || [];
    groups[category].push(component);
  });
  Object.entries(groups).forEach(([category, rows]) => {
    const heading = document.createElement('small');
    heading.className = 'component-heading';
    heading.textContent = category;
    parent.appendChild(heading);
    const list = document.createElement('ul');
    list.className = 'component-list';
    rows.forEach((component) => {
      const line = document.createElement('li');
      const originalAmount = component.OriginalAmount || component.Amount;
      line.textContent = `${component.FeeName || component.FeeCode}: ${money(originalAmount)}`;
      list.appendChild(line);
    });
    parent.appendChild(list);
  });
}

function renderSubscriptionSelector(child, title, fees, options = {}) {
  if (!fees.length) return null;
  const box = document.createElement('div');
  box.className = 'activity-item payment-action subscription-selector';
  const selectedFee = { current: null };
  const status = document.createElement('small');
  status.className = 'payment-status status';
  const amountLine = document.createElement('span');
  amountLine.className = 'subscription-amount muted';

  const heading = document.createElement('strong');
  heading.textContent = title;
  box.appendChild(heading);

  const routeSelect = document.createElement('select');
  const modeSelect = document.createElement('select');
  const clubSelect = document.createElement('select');

  if (options.kind === 'bus') {
    const routes = [...new Set(fees.map(busRouteFor))].sort();
    routes.forEach((route) => {
      const opt = document.createElement('option');
      opt.value = route;
      opt.textContent = route;
      routeSelect.appendChild(opt);
    });
    ['One Way', 'Two Way', 'General'].forEach((mode) => {
      if (!fees.some((fee) => busModeFor(fee) === mode)) return;
      const opt = document.createElement('option');
      opt.value = mode;
      opt.textContent = mode;
      modeSelect.appendChild(opt);
    });
    box.appendChild(document.createTextNode('Route'));
    box.appendChild(routeSelect);
    box.appendChild(document.createTextNode('Mode'));
    box.appendChild(modeSelect);
  } else {
    fees.forEach((fee, index) => {
      const opt = document.createElement('option');
      opt.value = String(index);
      const label = options.kind === 'club' ? clubNameFor(fee) : optionalNameFor(fee);
      opt.textContent = `${label} - ${money(fee.Amount)}`;
      clubSelect.appendChild(opt);
    });
    box.appendChild(document.createTextNode(options.kind === 'club' ? 'Club' : 'Item'));
    box.appendChild(clubSelect);
  }

  function chooseFee() {
        if (payButton) delete payButton.dataset.idempotencyKey;
    if (options.kind === 'bus') {
      selectedFee.current = fees.find((fee) => busRouteFor(fee) === routeSelect.value && busModeFor(fee) === modeSelect.value) || null;
    } else {
      selectedFee.current = fees[Number(clubSelect.value || 0)] || null;
    }
    amountLine.textContent = selectedFee.current
      ? `Amount: ${money(selectedFee.current.Amount)}${selectedFee.current.Term ? ' | ' + selectedFee.current.Term : ''}`
      : 'No price has been set for this selection.';
    status.textContent = '';
    status.className = 'payment-status status';
    payButton.disabled = !selectedFee.current;
  }

  routeSelect.addEventListener('change', chooseFee);
  modeSelect.addEventListener('change', chooseFee);
  clubSelect.addEventListener('change', chooseFee);

  const payButton = document.createElement('button');
  payButton.type = 'button';
  payButton.textContent = 'Pay Selected';
  payButton.disabled = true;
  payButton.addEventListener('click', () => {
    chooseFee();
    if (!selectedFee.current) {
      status.textContent = 'No matching amount was found for this selection.';
      status.className = 'payment-status status bad';
      payButton.disabled = true;
      return;
    }
    payItem(child, selectedFee.current, box);
  });
  box.appendChild(amountLine);
  box.appendChild(payButton);
  box.appendChild(status);
  chooseFee();
  return box;
}

function activityTarget(container, records, label) {
  container.innerHTML = '';
  if ((records || []).length <= 5) return container;
  const details = document.createElement('details');
  details.className = 'collapsible-activity';
  const summary = document.createElement('summary');
  summary.textContent = `Show ${records.length} ${label}`;
  details.appendChild(summary);
  container.appendChild(details);
  return details;
}

function renderDueNotifications(child) {
  const records = childResult(dashboard.dueNotifications, child, []);
  dueNotifications.innerHTML = records.length ? '' : '<p class="muted">No payment due date notifications at the moment.</p>';
  records.forEach((record) => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    const displayAmount = record.OriginalAmount || record.Amount;
    item.innerHTML = `
      <strong>${record.FeeName || record.FeeCode || 'Payment due'}</strong>
      <span>${record.DueStatus || 'Due date set'} | ${record.DueDate || ''} | ${money(displayAmount)}</span>
      <small>${[record.AcademicSession, record.Term].filter(Boolean).join(' | ')}</small>
    `;
    if (record.Components?.length) {
      renderComponents(item, record.Components);
    }
    dueNotifications.appendChild(item);
  });
}

async function loadPayablesForSelected(force = false) {
  const child = selectedChild();
  if (!child) return;
  const identity = childIdentity(child);
  selectedChildLoadController?.abort();
  if (!force && loadedPayables.has(identity)) return;
  const controller = new AbortController();
  const resultVersion = (academicResultsVersions.get(identity) || 0) + 1;
  academicResultsVersions.set(identity, resultVersion);
  selectedChildLoadController = controller;
  loadedPayables.delete(identity);
  dashboard.payableItems = dashboard.payableItems || {};
  dashboard.payableErrors = dashboard.payableErrors || {};
  dashboard.dueNotifications = dashboard.dueNotifications || {};
  dashboard.accountSummaries = dashboard.accountSummaries || {};
  dashboard.walletActivity = dashboard.walletActivity || {};
  dashboard.paymentRecords = dashboard.paymentRecords || {};
  dashboard.transferRequests = dashboard.transferRequests || {};
  dashboard.clinicVisits = dashboard.clinicVisits || {};
  dashboard.libraryLoans = dashboard.libraryLoans || {};
  dashboard.academicResults = dashboard.academicResults || {};
  dashboard.entranceResults = dashboard.entranceResults || {};
  dashboard.academicSchedules = dashboard.academicSchedules || {};
  dashboard.academicAttendanceSummaries = dashboard.academicAttendanceSummaries || {};
  dashboard.storeCatalogByChild = dashboard.storeCatalogByChild || {};
  dashboard.storeOrdersByChild = dashboard.storeOrdersByChild || {};
  dashboard.resultSettingsByChild = dashboard.resultSettingsByChild || {};
  setChildResult(dashboard.payableItems, child, []);
  setChildResult(dashboard.payableErrors, child, '');
  renderPayableItems(child);
  renderDueNotifications(child);
  renderWallet(child);
  renderPayments(child);
  renderClinic(child);
  renderLibraryLoans(child);
  renderAcademicResults(child);
  renderEntranceResults(child);
  renderAcademicSchedule(child);
  renderAcademicAttendance(child);
  try {
    const baseBody = {
      ...authPayload(),
      accountRef: child.AccountRef,
      sourceType: child.SourceType || 'Student',
      scopePath: child.__scopePath || '',
      branchId: child.BranchId || 'main',
      schoolSection: child.SchoolSection || 'secondary'
    };
    const payableRequest = fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: freshBody({
        action: 'getChildPayable',
        ...baseBody
      })
    });
    const activityRequest = fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: freshBody({
        action: 'getChildActivity',
        ...baseBody
      })
    });
    const [payableResponse, activityResponse] = await Promise.all([payableRequest, activityRequest]);
    const payableData = await payableResponse.json();
    const activityData = await activityResponse.json();
    if (controller.signal.aborted) return;
    if (!payableResponse.ok || !payableData.ok) {
      setChildResult(dashboard.payableErrors, child, payableData.message || 'Could not load payable items.');
    } else {
      setChildResult(dashboard.payableItems, child, payableData.payableItems || []);
      setChildResult(dashboard.dueNotifications, child, payableData.dueNotifications || []);
    }
    if (activityResponse.ok && activityData.ok) {
      const payableNotices = childResult(dashboard.dueNotifications, child, []);
      const activityNotices = activityData.dueNotifications || [];
      setChildResult(dashboard.dueNotifications, child, [...new Map(
        [...payableNotices, ...activityNotices].map((notice) => [[
          notice.FeeCode,
          notice.FeeName,
          notice.DueDate,
          notice.AcademicSession,
          notice.Term
        ].map((value) => String(value || '').trim().toLowerCase()).join('|'), notice])
      ).values()]);
      dashboard.resultSettingsByChild[identity] = {
        showResultsOnline: activityData.showResultsOnline,
        resultDisplayMode: activityData.resultDisplayMode
      };
      setChildResult(dashboard.walletActivity, child, activityData.walletActivity || []);
      if (activityData.accountSummary) {
        setChildResult(dashboard.accountSummaries, child, activityData.accountSummary);
        Object.assign(child, activityData.accountSummary);
      }
      setChildResult(dashboard.paymentRecords, child, activityData.paymentRecords || []);
      setChildResult(dashboard.transferRequests, child, activityData.transferRequests || []);
      setChildResult(dashboard.clinicVisits, child, activityData.clinicVisits || []);
      setChildResult(dashboard.libraryLoans, child, activityData.libraryLoans || []);
      if (academicResultsVersions.get(identity) === resultVersion) {
        setChildResult(dashboard.academicResults, child, activityData.academicResults || []);
        dashboard.academicResultsCheckedAt ||= {};
        setChildResult(dashboard.academicResultsCheckedAt, child, Date.now());
      }
      setChildResult(dashboard.entranceResults, child, activityData.entranceResults || []);
      setChildResult(dashboard.academicSchedules, child, activityData.academicSchedule || []);
      setChildResult(dashboard.academicAttendanceSummaries, child, activityData.academicAttendanceSummary || {});
      dashboard.storeCatalogByChild[identity] = activityData.storeCatalog || [];
      dashboard.storeOrdersByChild[identity] = activityData.storeOrders || [];
      child.WalletBalance = activityData.walletBalance ?? child.WalletBalance;
    } else {
      setChildResult(
        dashboard.payableErrors,
        child,
        childResult(dashboard.payableErrors, child, '') || activityData.message || 'Could not load child activity.'
      );
    }
    if (payableResponse.ok && payableData.ok && activityResponse.ok && activityData.ok) {
      loadedPayables.add(identity);
    }
  } catch (error) {
    if (error?.name === 'AbortError') return;
    setChildResult(dashboard.payableItems, child, []);
    setChildResult(dashboard.dueNotifications, child, []);
    setChildResult(dashboard.payableErrors, child, error.message);
  } finally {
    if (selectedChildLoadController === controller) selectedChildLoadController = null;
  }
  if (selectedChildKey !== identity) return;
  renderPayableItems(child);
  renderDueNotifications(child);
  renderAccountCredit(child);
  renderWallet(child);
  renderPayments(child);
  renderClinic(child);
  renderLibraryLoans(child);
  renderAcademicResults(child);
  renderEntranceResults(child);
  renderAcademicSchedule(child);
  renderAcademicAttendance(child);
  renderStores(child);
}

function amountInputId(fee) {
  return `amount-${String(fee.FeeCode || 'fee').replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

function setPaymentStatus(container, message, type) {
  const target = container && container.querySelector('.payment-status');
  if (!target) {
    setStatus(message, type);
    return;
  }
  target.textContent = message || '';
  target.className = 'payment-status status ' + (type || '');
}

function paymentAmountFor(fee, container) {
  const input = document.getElementById(amountInputId(fee));
  const amount = Number(String(fee.Amount || '0').replace(/,/g, ''));
  const max = Number(String(fee.MaxAmount || '0').replace(/,/g, ''));
  if (isWalletFee(fee) && isYes(fee.WalletLimitReached)) {
    setPaymentStatus(container, 'This wallet has reached the maximum balance allowed for this class.', 'bad');
    return null;
  }
  if (!isWalletFee(fee) && !isYes(fee.AllowInstallment)) return amount;
  const min = Number(String(fee.MinAmount || '0').replace(/,/g, ''));
  const entered = input ? input.value : '';
  const value = Number(String(entered || '0').replace(/,/g, ''));
  if (!Number.isFinite(value) || value <= 0) {
    setPaymentStatus(container, 'Enter a valid amount.', 'bad');
    return null;
  }
  if (Number.isFinite(min) && min > 0 && value < min) {
    setPaymentStatus(container, `Minimum amount is ${money(min)}.`, 'bad');
    return null;
  }
  const limit = isWalletFee(fee) && Number.isFinite(max) && max > 0 ? max : amount;
  if (Number.isFinite(limit) && limit > 0 && value > limit) {
    setPaymentStatus(container, `Maximum amount is ${money(limit)}.`, 'bad');
    return null;
  }
  setPaymentStatus(container, '', '');
  return value;
}

async function payItem(child, fee, container) {
  const amount = paymentAmountFor(fee, container);
  if (amount === null) return;
  const payButton = container?.querySelector('button');
  if (payButton?.disabled) return;
  let paymentChoice;
  try {
    paymentChoice = await window.DynamaxPaymentMethods.choose({ branchId: child.BranchId || 'main', currency: fee.Currency || 'NGN', amount });
    if (!paymentChoice) return;
  } catch (error) {
    setPaymentStatus(container, error.message || String(error), 'bad');
    return;
  }
  const idempotencyKey = payButton?.dataset.idempotencyKey || newIdempotencyKey();
  if (payButton) {
    payButton.dataset.idempotencyKey = idempotencyKey;
    setActionLoading(payButton, true, paymentChoice.paymentMethod === 'direct_bank_transfer' ? 'Submitting transfer...' : 'Opening checkout...');
  }
  let responseReceived = false;
  try {
    setPaymentStatus(container, 'Starting secure checkout...', '');
    const turnstile = window.DynamaxPublicApi?.getTurnstileToken
      ? await window.DynamaxPublicApi.getTurnstileToken('init_payment')
      : {};
    const response = await fetch('/api/init-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify({
        ...authPayload(),
        accountRef: child.AccountRef,
        sourceType: child.SourceType || 'Student',
        scopePath: child.__scopePath || '',
        feeCode: fee.FeeCode,
        components: fee.Components || undefined,
        amount: (isWalletFee(fee) || isYes(fee.AllowInstallment)) ? amount : undefined,
        ...paymentChoice,
        idempotencyKey,
        ...turnstile
      })
    });
    responseReceived = true;
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.message || 'Could not initialize payment.');
    }
    if (data.directTransfer) {
      delete payButton.dataset.idempotencyKey;
      setPaymentStatus(container, window.DynamaxPaymentMethods.directTransferMessage(data), 'ok');
      setActionLoading(payButton, false);
      return;
    }
    window.location.href = data.authorizationUrl;
  } catch (error) {
    if (responseReceived && payButton) delete payButton.dataset.idempotencyKey;
    setPaymentStatus(container, error.message, 'bad');
    setActionLoading(payButton, false);
  }
}

function schoolFeeAdvanceAmount(value) {
  const text = String(value || '').trim().replace(/,/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(minor) && minor > 0 ? minor / 100 : null;
}

function schoolFeeAdvanceDraft(child) {
  const identity = childIdentity(child);
  if (!schoolFeeAdvanceDrafts.has(identity)) schoolFeeAdvanceDrafts.set(identity, { amount: '', busy: false, completed: false, message: '', type: '' });
  return schoolFeeAdvanceDrafts.get(identity);
}

function renderSchoolFeeAdvance(child) {
  if (!schoolFeeAdvance) return;
  schoolFeeAdvance.hidden = !child || String(child.SourceType || 'Student').toLowerCase() !== 'student';
  if (schoolFeeAdvance.hidden) { schoolFeeAdvance.replaceChildren(); return; }
  const draft = schoolFeeAdvanceDraft(child);
  schoolFeeAdvance.innerHTML = `<section class="parent-fee-advance" aria-labelledby="schoolFeeAdvanceHeading">
    <h3 id="schoolFeeAdvanceHeading">Pay fees in advance</h3>
    <p>Pay any amount towards this child's school fees, even when no fees are due. Confirmed payments cover fees already due first. The remaining credit is kept for this child and automatically applied to future fee invoices when they become due.</p>
    <p class="muted">This is school-fee credit, separate from the spending wallet. Credit is added only after payment is confirmed. Your bank or payment provider may have transaction limits.</p>
    <div class="parent-fee-advance-controls">
      <div><label for="schoolFeeAdvanceAmount">Amount to pay in advance (NGN)</label><input id="schoolFeeAdvanceAmount" type="text" min="0.01" step="0.01" inputmode="decimal" autocomplete="off" placeholder="Enter amount" data-finance-input value="${escapeHtml(draft.amount)}" ${draft.busy || draft.requestStarted || draft.completed ? 'disabled' : ''}></div>
      <button type="button" data-pay-fee-advance ${draft.busy || draft.completed ? 'disabled' : ''} aria-busy="${draft.busy ? 'true' : 'false'}">${draft.busy ? 'Preparing payment...' : draft.completed ? 'Submitted for verification' : draft.requestStarted ? 'Retry payment request' : 'Pay fees in advance'}</button>
    </div>
    <p class="payment-status status ${escapeHtml(draft.type)}" role="status" aria-live="polite">${escapeHtml(draft.message)}</p>
    ${draft.completed ? '<button type="button" class="secondary" data-new-fee-advance>Make another advance payment</button>' : ''}
  </section>`;
  const amountInput = schoolFeeAdvance.querySelector('#schoolFeeAdvanceAmount');
  window.DynamaxFinancialValues?.refresh(amountInput);
  amountInput.addEventListener('input', () => {
    draft.amount = amountInput.value;
    if (!draft.requestStarted) { delete draft.choice; delete draft.idempotencyKey; }
  });
  schoolFeeAdvance.querySelector('[data-pay-fee-advance]').addEventListener('click', () => paySchoolFeeAdvance(child));
  schoolFeeAdvance.querySelector('[data-new-fee-advance]')?.addEventListener('click', () => {
    schoolFeeAdvanceDrafts.delete(childIdentity(child));
    renderSchoolFeeAdvance(child);
    schoolFeeAdvance.querySelector('#schoolFeeAdvanceAmount')?.focus();
  });
}

async function paySchoolFeeAdvance(child) {
  if (!child || String(child.SourceType || 'Student').toLowerCase() !== 'student' || childIdentity(child) !== selectedChildKey) return;
  const draft = schoolFeeAdvanceDraft(child);
  if (draft.busy || draft.completed) return;
  const amount = schoolFeeAdvanceAmount(draft.amount);
  if (amount === null) {
    draft.message = 'Enter an amount greater than zero, with at most two decimal places.';
    draft.type = 'bad'; renderSchoolFeeAdvance(child); return;
  }
  draft.busy = true; draft.message = ''; draft.type = '';
  renderSchoolFeeAdvance(child);
  const renderCurrent = () => { if (selectedChildKey === childIdentity(child)) renderSchoolFeeAdvance(child); };
  try {
    // Retain the exact request after an uncertain response so a retry cannot post twice.
    draft.choice ||= await window.DynamaxPaymentMethods.choose({ branchId: child.BranchId || 'main', currency: 'NGN', amount });
    if (!draft.choice || selectedChildKey !== childIdentity(child)) {
      if (!draft.requestStarted) delete draft.choice;
      return;
    }
    draft.idempotencyKey ||= newIdempotencyKey();
    const turnstile = window.DynamaxPublicApi?.getTurnstileToken ? await window.DynamaxPublicApi.getTurnstileToken('init_payment') : {};
    draft.requestStarted = true;
    const response = await fetch('/api/init-payment', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': draft.idempotencyKey },
      body: JSON.stringify({ ...authPayload(), accountRef: child.AccountRef, sourceType: child.SourceType || 'Student',
        scopePath: child.__scopePath || '', feeCode: 'SCHOOL_FEES_ADVANCE', amount, ...draft.choice,
        idempotencyKey: draft.idempotencyKey, ...turnstile })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      if (response.status >= 400 && response.status < 500 && ![408, 409, 429].includes(response.status)) {
        delete draft.idempotencyKey; delete draft.choice; draft.requestStarted = false;
      }
      throw new Error(data.message || 'Could not start the advance payment.');
    }
    if (data.directTransfer) {
      draft.completed = true; draft.type = 'ok';
      draft.message = `${window.DynamaxPaymentMethods.directTransferMessage(data)} Your school-fee credit will be added after the Accounts Office confirms this transfer.`;
      return;
    }
    if (!data.authorizationUrl) throw new Error('The payment provider did not return a checkout link.');
    draft.message = 'Opening secure checkout. Credit is added only after successful payment.';
    draft.type = '';
    window.location.assign(data.authorizationUrl);
  } catch (error) {
    draft.type = 'bad';
    draft.message = String(error?.message || error || 'Could not start the advance payment.');
    if (draft.requestStarted) draft.message += ' The outcome is not yet confirmed. Use Retry payment request before starting another payment.';
  } finally {
    draft.busy = false; renderCurrent();
  }
}

function renderPayableItems(child) {
  renderSchoolFeeAdvance(child);
  const identity = childIdentity(child);
  const records = childResult(dashboard.payableItems, child, []);
  const busFees = records.filter(isBusFee);
  const clubFees = records.filter(isClubFee);
  const otherFees = records.filter(isOtherOptionalFee);
  const directRecords = records.filter((fee) => !isBusFee(fee) && !isClubFee(fee) && !isOtherOptionalFee(fee));
  const optionalRecords = [...busFees, ...clubFees, ...otherFees];
  const payableError = childResult(dashboard.payableErrors, child, '');
  const loading = !loadedPayables.has(identity);
  payableItems.innerHTML = directRecords.length ? '' : `<p class="${payableError ? 'status bad' : 'muted'}">${payableError || (loading ? 'Loading payable items...' : 'There are no regular payment items due at the moment.')}</p>`;
  optionalPayments.innerHTML = optionalRecords.length ? '' : `<p class="${payableError ? 'status bad' : 'muted'}">${payableError || (loading ? 'Loading optional payments...' : 'There are no optional payment items available at the moment.')}</p>`;
  if (optionalRecords.length) {
    const optionalBox = document.createElement('div');
    optionalBox.className = 'activity-item optional-payments';
    const optionalHeading = document.createElement('strong');
    optionalHeading.textContent = 'Other Optional Payments';
    optionalBox.appendChild(optionalHeading);
    const busSelector = renderSubscriptionSelector(child, 'Bus Service Subscription', busFees, { kind: 'bus' });
    if (busSelector) optionalBox.appendChild(busSelector);
    const clubSelector = renderSubscriptionSelector(child, 'Paid Club Subscription', clubFees, { kind: 'club' });
    if (clubSelector) optionalBox.appendChild(clubSelector);
    const otherSelector = renderSubscriptionSelector(child, 'Other Optional Item', otherFees, { kind: 'others' });
    if (otherSelector) optionalBox.appendChild(otherSelector);
    optionalPayments.appendChild(optionalBox);
  }
  directRecords.forEach((fee) => {
    const item = document.createElement('div');
    item.className = 'activity-item payment-action';
    const period = [fee.AcademicSession, fee.Term].filter(Boolean).join(' | ');
    const allowAmountEntry = isWalletFee(fee) || allowsItemPartPayment(fee);
    const defaultAmount = Number(fee.MinAmount || 0) > 0 ? fee.MinAmount : (isWalletFee(fee) ? '' : fee.Amount);
    const displayAmount = fee.OriginalAmount || fee.Amount;
    const creditValue = (field) => Number(String(fee[field] || '0').replace(/,/g, '')) || 0;
    const creditApplied = creditValue('CreditApplied');
    const creditSources = [];
    const acceptanceCredit = creditValue('AcceptanceCreditApplied');
    const schoolFeePayment = creditValue('SchoolFeesTotalCreditApplied');
    const generalCredit = creditValue('GeneralFeeCreditApplied');
    const previousPayment = Math.max(creditValue('PreviousFeePaymentApplied'), creditApplied - acceptanceCredit - schoolFeePayment - generalCredit);
    if (schoolFeePayment > 0) creditSources.push(`an earlier school-fee payment of ${money(schoolFeePayment)}`);
    if (generalCredit > 0) creditSources.push(`account credit of ${money(generalCredit)}`);
    if (acceptanceCredit > 0) creditSources.push(`acceptance-fee credit of ${money(acceptanceCredit)}`);
    if (previousPayment > 0) creditSources.push(`previous component payments of ${money(previousPayment)}`);
    const balanceNote = creditApplied > 0
      ? `<small>Amount to pay is ${money(fee.Amount)} because ${creditSources.join(', ') || `previous payments or credits of ${money(creditApplied)}`} ${creditSources.length === 1 ? 'has' : 'have'} already been applied.</small>`
      : '';
    item.innerHTML = `
      <strong>${fee.FeeName || fee.FeeCode}</strong>
      <span>${money(displayAmount)}${period ? ' | ' + period : ''}${fee.DueDate ? ' | Due: ' + fee.DueDate : ''}</span>
      <small>${fee.FeeCategory || ''}${allowAmountEntry && !isWalletFee(fee) ? ' | Part payment allowed' : ''}</small>
      ${balanceNote}
    `;
    if (isWalletFee(fee) && Number(fee.WalletLimit || 0) > 0) {
      const walletNote = document.createElement('small');
      walletNote.textContent = `Wallet balance: ${money(fee.WalletBalance)} | Class wallet limit: ${money(fee.WalletLimit)} | Maximum top-up now: ${money(fee.MaxAmount || fee.Amount)}`;
      item.appendChild(walletNote);
    }
    if (fee.Components?.length) {
      renderComponents(item, fee.Components);
    }
    if (fee.SchoolFeePaymentPlan) appendSchoolFeePlanDetails(item, fee);
    if (allowAmountEntry) {
      const label = document.createElement('label');
      label.setAttribute('for', amountInputId(fee));
      label.textContent = isWalletFee(fee) ? 'Wallet top-up amount' : 'Amount to pay now';
      const input = document.createElement('input');
      input.id = amountInputId(fee);
      input.type = 'number';
      input.dataset.financeInput = '';
      input.min = fee.MinAmount || '1';
      if (fee.MaxAmount) input.max = fee.MaxAmount;
      input.step = '0.01';
      input.value = defaultAmount;
      input.inputMode = 'decimal';
      input.addEventListener('input', () => {
        delete button.dataset.idempotencyKey;
      });
      if (isWalletFee(fee) && isYes(fee.WalletLimitReached)) {
        input.disabled = true;
        input.value = '';
      }
      item.appendChild(label);
      item.appendChild(input);
      window.DynamaxFinancialValues?.refresh(input);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Pay Now';
    if (isWalletFee(fee) && isYes(fee.WalletLimitReached)) {
      button.disabled = true;
    }
    button.addEventListener('click', () => payItem(child, fee, item));
    item.appendChild(button);
    const inlineStatus = document.createElement('small');
    inlineStatus.className = 'payment-status status';
    item.appendChild(inlineStatus);
    payableItems.appendChild(item);
  });
}

function renderClinic(child) {
  const records = childResult(dashboard.clinicVisits, child, []);
  if (!records.length) {
    clinicRecords.innerHTML = '<p class="muted">No clinic visits found.</p>';
    return;
  }
  const target = activityTarget(clinicRecords, records, 'clinic visits');
  records.slice(0, 100).forEach((record) => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    item.innerHTML = `
      <strong>${record.Complaint || 'Clinic visit'}</strong>
      <span>${record.Date || ''} | ${record.Disposition || ''}</span>
      <small>${record.Treatment || ''}</small>
    `;
    target.appendChild(item);
  });
}

function renderTransferRequests(child) {
  if (!parentTransferHistory || !parentTransferRecords) return;
  const records = childResult(dashboard.transferRequests, child, []);
  parentTransferHistory.hidden = !records.length;
  parentTransferRecords.replaceChildren();
  const target = activityTarget(parentTransferRecords, records, 'bank transfer submissions');
  records.slice(0, 100).forEach(record => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    const rejected = record.Status === 'Rejected';
    const title = document.createElement('strong');
    title.textContent = `${record.FeeName || 'Payment'} · ${money(record.Amount)}`;
    const status = document.createElement('span');
    status.className = rejected ? 'status bad' : '';
    status.textContent = `Status: ${record.Status || 'Awaiting Verification'}`;
    const detail = document.createElement('small');
    detail.textContent = `Submitted: ${record.SubmittedAt ? DynamaxTime.formatDateTime(record.SubmittedAt) : '—'} | Ref: ${record.Reference || '—'}`;
    item.append(title, status, detail);
    if (rejected) {
      const reason = document.createElement('p');
      reason.className = 'status bad';
      reason.textContent = `Reason: ${record.RejectionReason || 'Please contact the Accounts Office.'}`;
      const note = document.createElement('small');
      note.textContent = 'No payment or wallet credit was added for this rejected submission.';
      item.append(reason, note);
    }
    target.appendChild(item);
  });
}

function renderPayments(child) {
  renderTransferRequests(child);
  const records = childResult(dashboard.paymentRecords, child, []);
  if (!records.length) {
    paymentRecords.innerHTML = '<p class="muted">No payment records found.</p>';
    return;
  }
  const target = activityTarget(paymentRecords, records, 'payment records');
  records.slice(0, 100).forEach((record) => {
    const isCredit = Number(record.Credit || record.Amount || 0) > 0 && Number(record.Debit || 0) === 0;
    const amount = record.Amount || record.Credit || record.Debit || 0;
    const period = [record.AcademicSession, record.Term].filter(Boolean).join(' | ');
    const title = record.Description || record.FeeCategory || record.Department || record.RecordType || 'Payment record';
    const item = document.createElement('div');
    item.className = 'activity-item';
    item.innerHTML = `
      <strong>${escapeHtml(title)}</strong>
      <span>${escapeHtml(record.Date || '')}${period ? ' | ' + escapeHtml(period) : ''} | ${isCredit ? '+' : '−'}${money(amount)}</span>
      <small>${escapeHtml(record.RecordType || '')}${record.Status ? ' | Status: ' + escapeHtml(record.Status) : ''}${record.Reference ? ' | Ref: ' + escapeHtml(record.Reference) : ''}</small>
    `;
    if (Number(record.CorrectionTotal) > 0) {
      const correction = document.createElement('small');
      correction.textContent = `Original receipt retained. Corrected by ${money(record.CorrectionTotal)}; remaining credited amount ${money(Math.max(0, Number(amount) - Number(record.CorrectionTotal)))}.`;
      item.appendChild(correction);
    }
    target.appendChild(item);
  });
}

function renderLibraryLoans(child) {
  if (!parentLibraryLoans) return;
  const records = childResult(dashboard.libraryLoans, child, []);
  if (!records.length) {
    parentLibraryLoans.innerHTML = '<p class="muted">No library loans found for this child.</p>';
    return;
  }
  const target = activityTarget(parentLibraryLoans, records, 'library loans');
  records.slice(0, 100).forEach((record) => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    const overdue = record.Status === 'On Loan' && record.DueDate < new Date().toISOString().slice(0, 10);
    item.innerHTML = `<strong>${escapeHtml(record.Title || 'Library book')}</strong>
      <span>${escapeHtml(record.Barcode || '')} · ${escapeHtml(record.Status || '')}${overdue ? ' · Overdue' : ''}</span>
      <small>Borrowed ${escapeHtml(record.CheckedOutDate || '—')} · Due ${escapeHtml(record.DueDate || '—')}${record.ReturnedDate ? ` · Returned ${escapeHtml(record.ReturnedDate)}` : ''}</small>`;
    target.appendChild(item);
  });
}

function fileAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read the passport photograph.'));
    reader.readAsDataURL(blob);
  });
}

async function academicResultPassportDataUrl(child = {}) {
  if (!child.PassportPhotoAvailable) return '';
  const reference = child.PassportPhotoApplicationReference || child.ApplicationReference || child.AccountRef;
  if (!reference) return '';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch('/api/passport-photo', {
      signal: controller.signal,
      method: 'POST', credentials: 'same-origin', cache: 'force-cache', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...authPayload(), applicationReference: reference,
        scopePath: child.PassportPhotoScopePath || child.__scopePath || ''
      })
    });
    if (!response.ok) return '';
    return await fileAsDataUrl(await response.blob());
  } catch (_error) {
    return '';
  } finally {
    clearTimeout(timeout);
  }
}

async function parentResultRequest(body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      signal: controller.signal, body: freshBody({ ...authPayload(), ...body })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not check result access.');
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The result check took too long. Please try again.');
    throw error;
  } finally { clearTimeout(timer); }
}

async function refreshParentAcademicResults() {
  const child = selectedChild();
  if (!child || academicResultsRequest) return;
  const snapshot = dashboard, identity = childIdentity(child);
  const version = (academicResultsVersions.get(identity) || 0) + 1;
  academicResultsVersions.set(identity, version);
  academicResultsRequest = identity;
  setActionLoading(refreshAcademicResultsBtn, true, 'Checking results...', 'Refresh results');
  if (academicResultsStatus) academicResultsStatus.textContent = 'Checking current publication and access...';
  try {
    const data = await parentResultRequest({ action: 'getChildAcademicResults', accountRef: child.AccountRef,
      sourceType: child.SourceType || 'Student', scopePath: child.__scopePath || '' });
    if (dashboard !== snapshot || academicResultsVersions.get(identity) !== version) return;
    if (!Array.isArray(data.academicResults)) throw new Error('The server did not confirm the results. Please try again.');
    dashboard.academicResults ||= {}; dashboard.academicResultsCheckedAt ||= {};
    setChildResult(dashboard.academicResults, child, data.academicResults);
    setChildResult(dashboard.academicResultsCheckedAt, child, Date.now());
    if (selectedChildKey === identity) renderAcademicResults(child);
  } catch (error) {
    if (dashboard === snapshot && selectedChildKey === identity && academicResultsStatus) {
      academicResultsStatus.textContent = `${error.message} The earlier view has been retained; print access is checked again.`;
    }
  } finally {
    academicResultsRequest = null;
    setActionLoading(refreshAcademicResultsBtn, false, '', 'Refresh results');
  }
}

function academicResultPrintMarkup(child, record, options = {}) {
  return window.DynamaxAcademicResultTemplate.render(child, record, {
    ...options, profile: options.profile || window.SCHOOL_PROFILE || {}, origin: location.origin
  });
}

async function printAcademicResult(child, record, button) {
  if (button.disabled) return;
  const originalLabel = button.textContent;
  const printWindow = window.open('', '_blank', 'width=980,height=760');
  if (printWindow) {
    printWindow.opener = null;
    printWindow.document.write('<p style="font:16px Arial;padding:24px">Rechecking result access...</p>');
    printWindow.document.close();
  }
  setActionLoading(button, true, 'Preparing...', originalLabel);
  try {
    if (!printWindow) throw new Error('Allow pop-ups for this site, then try printing again.');
    const data = await parentResultRequest({
        action: 'getAcademicResultForPrint',
        accountRef: child.AccountRef,
        sourceType: child.SourceType || 'Student',
        scopePath: child.__scopePath || '',
        resultId: record.ResultId
    });
    if (!data.academicResult || data.academicResult.Access?.Allowed !== true) throw new Error('This result is not currently available for printing. Refresh results and try again.');
    if (printWindow.closed) return;
    const passportDataUrl = await academicResultPassportDataUrl(child);
    if (printWindow.closed) return;
    printWindow.document.open();
    printWindow.document.write(academicResultPrintMarkup(child, data.academicResult, {
      profile: data.reportProfile || {}, passportDataUrl
    }));
    printWindow.document.close();
    printWindow.focus();
    // Keep the logo, passport and endorsement in the printed copy, including on
    // slower connections. A missing image must not block printing indefinitely.
    await Promise.all([...printWindow.document.images].map(image => new Promise(resolve => {
      if (image.complete) return resolve();
      const done = () => {
        clearTimeout(timer);
        image.removeEventListener('load', done);
        image.removeEventListener('error', done);
        resolve();
      };
      const timer = setTimeout(done, 8000);
      image.addEventListener('load', done, {once: true});
      image.addEventListener('error', done, {once: true});
    })));
    // Native print dialogs can block JavaScript until dismissed. The result
    // has finished preparing, so restore the parent button before opening it.
    if (button.isConnected) setActionLoading(button, false, '', originalLabel);
    if (!printWindow.closed) printWindow.print();
  } catch (error) {
    printWindow?.close();
    setStatus(error.message || String(error), 'bad');
  } finally {
    if (button.isConnected) setActionLoading(button, false, '', originalLabel);
  }
}

function renderAcademicResults(child) {
  if (!academicTermResults) return;
  const checkedAt = childResult(dashboard.academicResultsCheckedAt, child, 0);
  if (academicResultsStatus) academicResultsStatus.textContent = checkedAt
    ? `Last checked ${new Date(checkedAt).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos' })} WAT. Use Refresh results after the school publishes or updates a result.`
    : 'Use Refresh results to check current publication and access.';
  const records = childResult(dashboard.academicResults, child, []);
  academicTermResults.innerHTML = records.length ? '' : '<p class="muted">No published academic result is currently available.</p>';
  const permitted = records.filter((record) => record.Access?.Allowed === true);
  if (permitted.length) {
    const current = permitted[0];
    const previous = permitted[1];
    const change = previous && Number.isFinite(Number(current.OverallAverage)) && Number.isFinite(Number(previous.OverallAverage))
      ? Math.round((Number(current.OverallAverage) - Number(previous.OverallAverage)) * 10) / 10 : null;
    const focusSubjects = [...(current.Subjects || [])]
      .filter((subject) => Number.isFinite(Number(subject.Total)))
      .sort((left, right) => Number(left.Total) - Number(right.Total)).slice(0, 3);
    const overview = document.createElement('section');
    overview.className = 'academic-progress-overview';
    overview.innerHTML = `<header><div><small>Current approved progress</small><strong>${escapeHtml([current.Term, current.AcademicSession].filter(Boolean).join(' · '))}</strong></div><span>${escapeHtml(current.ClassName || '')}</span></header><div class="academic-progress-metrics"><div><small>Current average</small><strong>${escapeHtml(window.DynamaxAcademicResultTemplate.formatAverage(current.OverallAverage))}</strong></div><div><small>Previous permitted term</small><strong>${previous ? escapeHtml(window.DynamaxAcademicResultTemplate.formatAverage(previous.OverallAverage)) : 'Not available'}</strong></div><div><small>Change</small><strong>${change === null ? '—' : `${change > 0 ? '+' : ''}${escapeHtml(change)} points`}</strong></div><div><small>Attendance</small><strong>${escapeHtml(current.Attendance?.AttendancePercentage ?? 0)}%</strong></div></div>${focusSubjects.length ? `<p><strong>Subjects to watch:</strong> ${focusSubjects.map((subject) => `${escapeHtml(subject.SubjectName || subject.SubjectId)} (${window.DynamaxAcademicResultTemplate.formatAverage(subject.Total)})`).join(' · ')}</p>` : ''}${current.Recommendation ? `<p><strong>Approved recommendation:</strong> ${escapeHtml(current.Recommendation)}</p>` : ''}`;
    academicTermResults.appendChild(overview);
  }
  records.forEach((record) => {
    const item = document.createElement('article');
    item.className = `activity-item academic-result-card${record.Access?.Allowed ? '' : ' academic-result-restricted'}`;
    item.innerHTML = `<header><div><strong>${escapeHtml([record.ResultType || 'End of Term', record.Term, record.AcademicSession].filter(Boolean).join(' · ') || 'Academic result')}</strong><span>${escapeHtml(record.ClassName || '')}</span></div><span>${record.Access?.Allowed ? 'Available' : 'Restricted'}</span></header>`;
    if (!record.Access?.Allowed) {
      const message = document.createElement('p');
      message.className = 'academic-result-access-message';
      message.textContent = record.Access?.Message || 'This result is not currently available.';
      item.appendChild(message);
      academicTermResults.appendChild(item);
      return;
    }
    const summary = document.createElement('div');
    summary.className = 'academic-result-summary';
    [
      ['Average', window.DynamaxAcademicResultTemplate.formatAverage(record.OverallAverage)],
      ['Grade', record.OverallGrade],
      ['Position', record.OverallPosition],
      ['Band', record.PerformanceBand],
      ['Assessed', record.AssessedStudentCount],
      ['Next term begins', window.DynamaxAcademicResultTemplate.nextTermLabel(record)]
    ].filter(([, value]) => value !== '' && value !== undefined).forEach(([label, value]) => {
      summary.insertAdjacentHTML('beforeend', `<span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(label)}</small></span>`);
    });
    item.appendChild(summary);
    if ((record.Subjects || []).length) {
      const table = document.createElement('div');
      table.className = 'admin-table-wrap academic-result-subject-table';
      table.innerHTML = window.DynamaxAcademicResultTemplate.weightedMarkup(record);
      item.appendChild(table);
    }
    const actions = document.createElement('div');
    actions.className = 'academic-result-actions';
    const printButton = document.createElement('button');
    printButton.type = 'button';
    printButton.textContent = 'Print result';
    printButton.addEventListener('click', () => printAcademicResult(child, record, printButton));
    actions.appendChild(printButton);
    const downloadButton=document.createElement('button');
    downloadButton.type='button';downloadButton.textContent='Download PDF';
    downloadButton.addEventListener('click',()=>downloadAcademicResult(child,record,downloadButton));
    actions.appendChild(downloadButton);
    item.appendChild(actions);
    academicTermResults.appendChild(item);
  });
}

async function downloadAcademicResult(child,record,button){
  if(button.disabled)return;const label=button.textContent;setActionLoading(button,true,'Preparing PDF...',label);
  try{
    const data=await parentResultRequest({action:'getAcademicResultForPrint',accountRef:child.AccountRef,sourceType:child.SourceType||'Student',scopePath:child.__scopePath||'',resultId:record.ResultId});
    if(!data.academicResult||data.academicResult.Access?.Allowed!==true)throw Error('This result is not currently available. Refresh results and try again.');
    const passportDataUrl=await academicResultPassportDataUrl(child),markup=academicResultPrintMarkup(child,data.academicResult,{profile:data.reportProfile||{},passportDataUrl});
    const filename=[child.DisplayName||child.AccountRef||'Student',data.academicResult.AcademicSession,data.academicResult.Term,data.academicResult.ResultType||'Result'].filter(Boolean).join(' - ')+'.pdf';
    await window.DynamaxAcademicResultDownload.download(markup,filename);
  }catch(error){await window.DynamaxDialogs.alert({title:'Result download not completed',tone:'danger',message:error.message||'The result could not be downloaded. Please try again.'});}
  finally{setActionLoading(button,false,label,label);}
}

function renderAcademicSchedule(child) {
  if (!parentAcademicSchedule) return;
  const records = childResult(dashboard.academicSchedules, child, []);
  parentAcademicSchedule.innerHTML = records.length ? '' : '<p class="muted">No published class timetable is currently available.</p>';
  const grouped = new Map();
  records.forEach((row) => {
    const day = row.DayName || row.DayCode;
    if (!grouped.has(day)) grouped.set(day, []);
    grouped.get(day).push(row);
  });
  grouped.forEach((lessons, day) => {
    const card = document.createElement('article');
    card.className = 'activity-item parent-academic-schedule-day';
    card.innerHTML = `<strong>${escapeHtml(day)}</strong><div>${lessons.map((lesson) => `<span><b>${escapeHtml(lesson.StartTime || lesson.PeriodCodes?.join(' + '))}${lesson.EndTime ? `–${escapeHtml(lesson.EndTime)}` : ''}</b><em>${escapeHtml(lesson.Subject)}</em><small>${escapeHtml([lesson.Room, lesson.LessonType].filter(Boolean).join(' · '))}</small></span>`).join('')}</div>`;
    parentAcademicSchedule.appendChild(card);
  });
}

function renderAcademicAttendance(child) {
  if (!parentAcademicAttendance) return;
  const summary = childResult(dashboard.academicAttendanceSummaries, child, {});
  const total = Number(summary.Total || 0);
  parentAcademicAttendance.innerHTML = total || summary.SchoolDaysOpen !== null && summary.SchoolDaysOpen !== undefined ? [
    ['Attendance', `${summary.AttendancePercentage || 0}%`],
    ...(summary.SchoolDaysOpen === null || summary.SchoolDaysOpen === undefined ? [] : [['School open days', summary.SchoolDaysOpen]]),
    ['Present', summary.Present || 0],
    ['Late', summary.Late || 0],
    ['Absent', summary.Absent || 0],
    ['Excused', summary.Excused || 0],
    ['Left early', summary.LeftEarly || 0],
    ['Registers', total]
  ].map(([label, value]) => `<div><strong>${escapeHtml(value)}</strong><small>${escapeHtml(label)}</small></div>`).join('')
    : '<p class="muted">No student attendance has been recorded for the current academic period.</p>';
}

function resultDisplayMode(child) {
  return dashboard?.resultSettingsByChild?.[childIdentity(child)]?.resultDisplayMode
    || window.SCHOOL_PROFILE?.ResultDisplayMode
    || 'subjects';
}

function resultsOnlineEnabled(child) {
  const value = dashboard?.resultSettingsByChild?.[childIdentity(child)]?.showResultsOnline;
  if (typeof value === 'boolean') {
    return value;
  }
  const profileValue = String(window.SCHOOL_PROFILE?.ShowResultsOnline || '').trim().toUpperCase();
  return profileValue === 'YES';
}

function renderEntranceResults(child) {
  const records = childResult(dashboard.entranceResults, child, []);
  if (!resultsOnlineEnabled(child) && records.length === 0) {
    entranceResults.innerHTML = '<p class="muted">Entrance results are not currently enabled for online viewing.</p>';
    if (entranceResultPanel) entranceResultPanel.hidden = activeDashboardView !== 'results';
    return;
  }
  entranceResults.innerHTML = records.length ? '' : '<p class="muted">Entrance result is not available yet.</p>';
  records.forEach((record) => {
    const item = document.createElement('div');
    item.className = 'activity-item';
    const percentage = record.ResultPercentage ? `${record.ResultPercentage}%` : '';
    const status = record.ResultStatus || 'Pending';
    const date = DynamaxTime.formatDateTime(record.ResultUpdatedAt || record.ResultSentAt);
    const probationResult = record.ProbationResult || '';
    const probationPercentage = record.ProbationResitPercentage ? `${String(record.ProbationResitPercentage).replace(/%$/, '')}%` : '';
    const probationSummary = [
      probationResult ? `Probation re-sit: ${probationResult}` : '',
      probationPercentage,
      record.ProbationResitDate ? `Sat ${record.ProbationResitDate}` : '',
      record.ProbationResultUpdatedAt ? `Recorded ${DynamaxTime.formatDateTime(record.ProbationResultUpdatedAt)}` : ''
    ].filter(Boolean).join(' | ');
    if (resultDisplayMode(child) === 'percentage') {
      item.innerHTML = `
        <strong>${status}</strong>
        <span>${[percentage || 'Percentage not recorded', date].filter(Boolean).join(' | ')}</span>
        ${probationSummary ? `<span><b>${escapeHtml(probationSummary)}</b></span>` : ''}
        <small>${[record.ResultNotes, record.ResultNextStep].filter(Boolean).join(' | ')}</small>
        ${record.ProbationResultNotes ? `<small>${escapeHtml(record.ProbationResultNotes)}</small>` : ''}
      `;
    } else {
      item.innerHTML = `
        <strong>${status}${percentage ? ' | ' + percentage : ''}</strong>
        <span>${date || ''}</span>
        <div class="result-scores">
          ${(record.EntranceSubjectScores || []).map((subject) => `<span>${escapeHtml(subject.name)}: <strong>${escapeHtml(subject.score === '' || subject.score == null ? '-' : subject.score)} / ${escapeHtml(subject.maxScore)}</strong></span>`).join('')}
          <span>Total: <strong>${record.TotalScore || '-'}</strong></span>
        </div>
        ${probationSummary ? `<div class="result-scores"><span><b>${escapeHtml(probationSummary)}</b></span>${record.ProbationResitScore ? `<span>Re-sit score: <strong>${escapeHtml(record.ProbationResitScore)}</strong></span>` : ''}</div>` : ''}
        <small>${[record.ResultNotes, record.ResultNextStep].filter(Boolean).join(' | ')}</small>
        ${record.ProbationResultNotes ? `<small>${escapeHtml(record.ProbationResultNotes)}</small>` : ''}
      `;
    }
    entranceResults.appendChild(item);
    const documentFlow = document.createElement('div');
    documentFlow.className = 'admission-document-flow';
    const documents = [
      { type: 'result', label: 'Entrance Result', buttonLabel: 'Download Result', sent: isYes(record.ResultSent), available: Boolean(record.EntranceResultPdfAvailable), enabled: true },
      { type: 'offer', label: 'Offer of Admission', buttonLabel: 'Download Offer', sent: isYes(record.OfferSent), available: Boolean(record.OfferPdfAvailable), enabled: String(record.ResultStatus || '').toLowerCase() === 'admitted' && isYes(record.ResultSent) },
      { type: 'admission', label: 'Admission Letter', buttonLabel: 'Download Admission Letter', sent: isYes(record.AdmissionLetterSent), available: Boolean(record.AdmissionLetterPdfAvailable), enabled: isYes(record.OfferSent) && isYes(record.AcceptanceFeePaid) }
    ];
    documents.forEach((documentInfo) => {
      const card = document.createElement('div'); card.className = 'activity-item';
      card.dataset.admissionDocumentType = documentInfo.type;
      card.innerHTML = `<strong>${escapeHtml(documentInfo.label)}</strong><span>${documentInfo.sent ? 'Sent / downloaded by parent' : 'Not downloaded'}</span>`;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = documentInfo.buttonLabel;
      button.dataset.documentMode = 'download';
      button.disabled = !documentInfo.enabled;
      button.addEventListener('click', () => downloadAdmissionDocument(child, documentInfo.type, button));
      card.appendChild(button);
      const actionStatus = document.createElement('small');
      actionStatus.className = 'document-download-status';
      actionStatus.setAttribute('aria-live', 'polite');
      if (documentInfo.enabled && !documentInfo.available) {
        actionStatus.textContent = 'The authorized customized PDF has not been archived yet. Generate it from the Applications or Bulk Email tab first.';
      }
      card.appendChild(actionStatus);
      if (!documentInfo.enabled) {
        const note = document.createElement('small');
        note.textContent = documentInfo.type === 'offer' ? 'Download the entrance result first.' : 'Download the offer and complete acceptance payment first.';
        card.appendChild(note);
      }
      documentFlow.appendChild(card);
    });
    entranceResults.appendChild(documentFlow);
  });
  if (entranceResultPanel) entranceResultPanel.hidden = activeDashboardView !== 'results';
}

async function downloadAdmissionDocument(child, documentType, button) {
  const originalLabel = button.textContent;
  const card = button.closest('.activity-item');
  const actionStatus = card?.querySelector('.document-download-status');
  setActionLoading(button, true, 'Preparing download...', originalLabel);
  if (actionStatus) {
    actionStatus.textContent = 'Preparing the original customized PDF...';
    actionStatus.classList.remove('bad', 'good');
  }
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        action: 'getAdmissionDocument',
        ...authPayload(),
        accountRef: child.AccountRef,
        sourceType: child.SourceType || 'Student',
        scopePath: child.__scopePath || '',
        documentType
      })
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || 'Could not download that document.');
    }
    const disposition = response.headers.get('Content-Disposition') || '';
    const fileNameMatch = disposition.match(/filename="?([^";]+)"?/i);
    const fileName = fileNameMatch?.[1] || `${documentType || 'admission-document'}.pdf`;
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    if (actionStatus) {
      actionStatus.textContent = 'Download started.';
      actionStatus.classList.add('good');
    }
    window.setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(url);
    }, 1000);
    loadedPayables.delete(childIdentity(child));
    await loadPayablesForSelected(true);
  } catch (error) {
    const message = error.message || String(error);
    setStatus(message, 'bad');
    if (actionStatus) {
      actionStatus.textContent = message;
      actionStatus.classList.add('bad');
    }
  } finally {
    if (button.isConnected) setActionLoading(button, false, '', originalLabel);
  }
}

function renderDashboard() {
  const children = dashboard?.children || [];
  if (!selectedChildKey && children.length) {
    selectedChildKey = childIdentity(children[0]);
  }
  renderChildren();
  const child = selectedChild();
  if (!child) return;
  renderParentDocumentTarget(child);
  renderDueNotifications(child);
  renderPayableItems(child);
  renderAccountCredit(child);
  renderAcademicResults(child);
  renderEntranceResults(child);
  renderWallet(child);
  renderPayments(child);
  renderClinic(child);
  renderLibraryLoans(child);
  renderStores(child);
}

function parentDocumentFileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

async function parentPassportThumbnail(file, documentType) {
  if (documentType !== 'PassportPhotograph' || !String(file.type || '').toLowerCase().startsWith('image/')) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 240 / bitmap.width, 280 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return {
      mimeType: 'image/jpeg',
      base64: canvas.toDataURL('image/jpeg', 0.82).split(',')[1] || ''
    };
  } catch (_error) {
    return null;
  }
}

function selectedParentDocumentUploads() {
  return Array.from(document.querySelectorAll('input[type="file"][data-parent-document-type]'))
    .map((input) => ({
      documentType: input.dataset.parentDocumentType,
      label: input.closest('.document-upload-row')?.querySelector('label')?.textContent.trim() || 'Document',
      input,
      file: input.files?.[0] || null
    }))
    .filter((upload) => upload.file);
}

function parentDocumentUploadIdentity(upload, child, replaceExisting) {
  return [
    authPayload().email,
    childIdentity(child),
    parentDocumentApplicationReference(child),
    upload.documentType,
    upload.file.name,
    upload.file.size,
    upload.file.lastModified,
    replaceExisting ? 'replace' : 'new'
  ].join('|');
}

function parentDocumentResult(message, type = '') {
  const row = document.createElement('div');
  row.className = `upload-result ${type}`.trim();
  row.textContent = message;
  parentDocumentUploadResults?.appendChild(row);
  return row;
}

function updateParentDocumentResult(row, message, type = '') {
  if (!row) return;
  row.className = `upload-result ${type}`.trim();
  row.textContent = message;
}

function setParentDocumentProgress(done, total, message = '') {
  if (!parentDocumentUploadProgress) return;
  parentDocumentUploadProgress.hidden = false;
  if (parentDocumentUploadProgressFill) {
    parentDocumentUploadProgressFill.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
  }
  if (parentDocumentUploadProgressText) {
    parentDocumentUploadProgressText.textContent = message || `${done} of ${total} document(s) processed`;
  }
}

function setParentDocumentStatus(message, type = '') {
  if (!parentDocumentUploadStatus) return;
  parentDocumentUploadStatus.textContent = message || '';
  parentDocumentUploadStatus.className = `status ${type}`.trim();
}

function releaseParentDocumentIdempotencyKey(response, data) {
  const status = Number(response?.status || 0);
  if (response?.ok && data?.ok) return true;
  if (status < 400 || status >= 500 || [408, 425, 429].includes(status)) return false;
  if (status === 409 && /IDEMPOTENCY_(IN_PROGRESS|LOCKED|OWNERSHIP_LOST|OUTCOME_UNCERTAIN)|already being processed|outcome.+uncertain|unresolved request|no longer owned/i.test(
    `${data?.code || ''} ${data?.message || ''}`
  )) return false;
  return true;
}

async function loadParentDocumentSettings() {
  if (!parentDocumentUploadForm) return;
  try {
    const data = window.DynamaxPublicApi?.getJson
      ? await window.DynamaxPublicApi.getJson('/api/admission-document-settings', {
          cacheKey: 'parent-admission-document-settings',
          force: true,
          cache: false,
          fetchCache: 'no-store',
          errorMessage: 'Could not load the school document requirements.',
          invalidMessage: 'The school document requirements returned an invalid response.'
        })
      : await fetch('/api/admission-document-settings', {
          credentials: 'same-origin',
          cache: 'no-store'
        }).then(async (response) => {
          const payload = await response.json().catch(() => null);
          if (!response.ok || !payload?.ok) {
            throw new Error(payload?.message || 'Could not load the school document requirements.');
          }
          return payload;
        });
    if (!data?.ok) throw new Error(data?.message || 'Could not load the school document requirements.');
    const enabled = new Set((data.documents || []).map((item) => item.key));
    document.querySelectorAll('[data-parent-document-row]').forEach((row) => {
      const active = enabled.has(row.dataset.parentDocumentRow);
      row.hidden = !active;
      row.querySelector('input[type="file"]')?.toggleAttribute('disabled', !active);
    });
    if (parentUploadDocumentsBtn) parentUploadDocumentsBtn.disabled = false;
    if (parentDocumentUploadStatus?.dataset.settingsError === 'true') {
      setParentDocumentStatus('', '');
      delete parentDocumentUploadStatus.dataset.settingsError;
    }
  } catch (error) {
    document.querySelectorAll('[data-parent-document-row]').forEach((row) => {
      row.hidden = false;
      row.querySelector('input[type="file"]')?.toggleAttribute('disabled', true);
    });
    if (parentUploadDocumentsBtn) parentUploadDocumentsBtn.disabled = true;
    if (parentDocumentUploadStatus) parentDocumentUploadStatus.dataset.settingsError = 'true';
    setParentDocumentStatus(`${error.message || 'Could not load the school document requirements.'} Refresh this page and try again.`, 'bad');
  }
}

parentDocumentUploadForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const child = selectedChild();
  const applicationReference = parentDocumentApplicationReference(child);
  const uploads = selectedParentDocumentUploads();
  const replaceExisting = Boolean(parentReplaceExistingDocument?.checked);
  parentDocumentUploadResults.innerHTML = '';
  setParentDocumentStatus('', '');

  if (!child || !applicationReference) {
    setParentDocumentStatus('Select a student with an admission application before uploading.', 'bad');
    return;
  }
  if (!uploads.length) {
    setParentDocumentStatus('Choose at least one document to upload.', 'bad');
    return;
  }
  const tooLarge = uploads.find((upload) => upload.file.size > PARENT_DOCUMENT_MAX_FILE_SIZE);
  if (tooLarge) {
    setParentDocumentStatus(`${tooLarge.label} is too large. Maximum allowed size is 8 MB.`, 'bad');
    return;
  }

  const buttonLabel = parentUploadDocumentsBtn.textContent;
  setActionLoading(parentUploadDocumentsBtn, true, 'Uploading documents...', buttonLabel);
  setParentDocumentStatus(`Uploading ${uploads.length} document(s) for ${child.DisplayName || 'the selected student'}...`);
  setParentDocumentProgress(0, uploads.length);
  let uploaded = 0;
  let skipped = 0;
  let failed = 0;

  for (let index = 0; index < uploads.length; index += 1) {
    const upload = uploads[index];
    const result = parentDocumentResult(`${upload.label}: uploading...`, 'pending');
    const identity = parentDocumentUploadIdentity(upload, child, replaceExisting);
    const idempotencyKey = parentDocumentIdempotencyKeys.get(identity) || newIdempotencyKey();
    parentDocumentIdempotencyKeys.set(identity, idempotencyKey);
    try {
      setParentDocumentProgress(index, uploads.length, `Uploading ${upload.label}...`);
      const thumbnail = await parentPassportThumbnail(upload.file, upload.documentType);
      const turnstile = window.DynamaxPublicApi?.getTurnstileToken
        ? await window.DynamaxPublicApi.getTurnstileToken('upload_document')
        : {};
      const response = await fetch('/api/upload-document', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          ...authPayload(),
          applicationReference,
          accountRef: child.AccountRef,
          sourceType: child.SourceType || 'Student',
          scopePath: child.__scopePath || '',
          documentType: upload.documentType,
          fileName: upload.file.name,
          mimeType: upload.file.type || 'application/octet-stream',
          fileBase64: await parentDocumentFileToBase64(upload.file),
          thumbnailBase64: thumbnail?.base64 || '',
          thumbnailMimeType: thumbnail?.mimeType || '',
          replaceExisting,
          idempotencyKey,
          ...turnstile
        })
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        if (data?.code === 'DOCUMENT_ALREADY_UPLOADED') {
          skipped += 1;
          parentDocumentIdempotencyKeys.delete(identity);
          updateParentDocumentResult(result, `${upload.label}: already uploaded. Tick replace if Admissions requested a newer copy.`, 'bad');
          continue;
        }
        if (releaseParentDocumentIdempotencyKey(response, data)) parentDocumentIdempotencyKeys.delete(identity);
        throw new Error(data?.message || 'Document upload failed.');
      }
      uploaded += 1;
      parentDocumentIdempotencyKeys.delete(identity);
      upload.input.value = '';
      updateParentDocumentResult(result, `${upload.label}: ${data.message || 'Uploaded successfully.'}`, 'ok');
      if (upload.documentType === 'PassportPhotograph') {
        const photoReference = child.PassportPhotoApplicationReference || applicationReference;
        const cacheKey = passportPhotoCacheKey(child, photoReference);
        const cachedPhoto = passportPhotoCache.get(cacheKey);
        if (cachedPhoto) URL.revokeObjectURL(cachedPhoto);
        passportPhotoCache.delete(cacheKey);
        child.PassportPhotoAvailable = true;
        child.PassportPhotoApplicationReference = applicationReference;
        child.PassportPhotoScopePath = data.targetScopePath || child.PassportPhotoScopePath || child.__scopePath || '';
      }
    } catch (error) {
      failed += 1;
      updateParentDocumentResult(result, `${upload.label}: ${error.message}`, 'bad');
    } finally {
      setParentDocumentProgress(index + 1, uploads.length);
    }
  }

  setParentDocumentStatus(
    `Completed with ${uploaded} uploaded, ${skipped} skipped and ${failed} failed.`,
    failed ? 'bad' : 'ok'
  );
  setActionLoading(parentUploadDocumentsBtn, false, '', buttonLabel);
  if (uploaded) renderChildren();
});

function storeItemMatchesChild(item, child) {
  const all = (value) => !value || ['all', '*'].includes(String(value).trim().toLowerCase());
  const same = (left, right) => String(left || '').trim().toLowerCase() === String(right || '').trim().toLowerCase();
  const sectionFor = (record) => {
    const className = normalizePortalClass(record.ClassName || record.ClassAdmitted || '');
    if (/^(creche|prenursery|nursery[1-3]|primary[1-6])$/.test(className)) return 'primary';
    if (/^(jss[1-3]|ss[1-3])$/.test(className)) return 'secondary';
    return String(record.SchoolSection || '').trim().toLowerCase();
  };
  const branchFor = (value) => {
    const key = String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    return ['mainbranch', 'default'].includes(key) ? 'main' : key;
  };
  const branchMatches = all(item.BranchId) || !child.BranchId || branchFor(item.BranchId) === branchFor(child.BranchId);
  const sectionMatches = all(item.SchoolSection) || !sectionFor(child) || same(sectionFor(item), sectionFor(child));
  return branchMatches && sectionMatches;
}

function normalizePortalClass(value) {
  let text = String(value || '').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const numbers = { one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9 };
  text = text.replace(/\b(one|first|two|second|three|third|four|fourth|five|fifth|six|sixth|seven|seventh|eight|eighth|nine|ninth)\b/g, (word) => numbers[word]);
  text = text.replace(/[._/\\-]+/g, ' ').replace(/\bclass\b/g, ' ').replace(/\s+/g, ' ').trim();
  // Match the complete class number, as checkout does: Grade 12 is not Grade 1.
  let match = text.match(/\b(?:primary|grade|basic)\s*([1-6])\b/); if (match) return `primary${match[1]}`;
  match = text.match(/\bbasic\s*([7-9])\b/); if (match) return `jss${Number(match[1]) - 6}`;
  match = text.match(/\b(?:jss|junior\s*secondary)\s*([1-3])\b/); if (match) return `jss${match[1]}`;
  match = text.match(/\b(?:ss|sss|senior\s*secondary)\s*([1-3])\b/); if (match) return `ss${match[1]}`;
  match = text.match(/\b(?:nursery|kg)\s*([1-3])\b/); if (match) return `nursery${match[1]}`;
  if (/pre\s*nursery|prenursery/.test(text)) return 'prenursery';
  if (/creche|daycare|playgroup/.test(text)) return 'creche';
  return text.replace(/[^a-z0-9]/g, '');
}

function parentStoreCatalogView(eligibleCatalog, { query = '', storeType = '', category = '', sort = 'name', page = 1, pageSize = 12 } = {}) {
  query = String(query).trim().toLowerCase();
  const terms = query.split(/\s+/).filter(Boolean);
  const catalog = eligibleCatalog.filter((item) => {
      if ((storeType && item.StoreType !== storeType) || (category && item.Category !== category)) return false;
      const searchable = [
        item.ItemName,
        item.ItemCode,
        item.Barcode,
        item.SKU,
        item.Category,
        item.Size,
        item.Unit,
        item.Gender,
        item.ClassName,
        item.StoreType
      ].filter(Boolean).join(' ').toLowerCase();
      return terms.every((term) => searchable.includes(term));
    }).sort((left, right) => {
      const priceDifference = Number(left.Price || 0) - Number(right.Price || 0);
      if (sort === 'price-low' && priceDifference) return priceDifference;
      if (sort === 'price-high' && priceDifference) return -priceDifference;
      return String(left.ItemName || '').localeCompare(String(right.ItemName || ''), undefined, { numeric: true, sensitivity: 'base' })
        || String(left.ItemCode || '').localeCompare(String(right.ItemCode || ''));
    });
  const size = Math.max(1, Math.floor(Number(pageSize) || 12));
  const pageCount = Math.max(1, Math.ceil(catalog.length / size));
  const currentPage = Math.min(pageCount, Math.max(1, Math.floor(Number(page) || 1)));
  const start = (currentPage - 1) * size;
  return { items: catalog.slice(start, start + size), total: catalog.length, page: currentPage, pageCount,
    first: catalog.length ? start + 1 : 0, last: Math.min(start + size, catalog.length) };
}

function renderStores(child) {
  if (!schoolStores || !storeOrders) return;
  const identity = childIdentity(child);
  if (identity !== storeCatalogIdentity) {
    storePage = 1;
    storeCatalogIdentity = identity;
    if (storeSearch) storeSearch.value = '';
    if (storeTypeFilter) storeTypeFilter.value = '';
    if (storeCategoryFilter) storeCategoryFilter.value = '';
  }
  const eligibleCatalog = (dashboard.storeCatalogByChild?.[identity] || []).filter((item) => storeItemMatchesChild(item, child));
  const query = String(storeSearch?.value || '').trim().toLowerCase();
  const selectedType = storeTypeFilter?.value || '';
  if (storeCategoryFilter) {
    const selectedCategory = storeCategoryFilter.value;
    const categories = [...new Set(eligibleCatalog.filter((item) => !selectedType || item.StoreType === selectedType)
      .map((item) => item.Category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    storeCategoryFilter.innerHTML = '<option value="">All categories</option>'
      + categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('');
    storeCategoryFilter.value = categories.includes(selectedCategory) ? selectedCategory : '';
  }
  const view = parentStoreCatalogView(eligibleCatalog, { query, storeType: selectedType,
    category: storeCategoryFilter?.value || '', sort: storeSort?.value || 'name', page: storePage, pageSize: storePageSize });
  storePage = view.page;
  if (storeSearchSummary) {
    storeSearchSummary.textContent = view.total
      ? `Showing ${view.first}–${view.last} of ${view.total} item${view.total === 1 ? '' : 's'}`
      : '0 items found';
  }
  schoolStores.innerHTML = view.total
    ? ''
    : `<div class="parent-store-empty"><strong>${query ? `No store items match “${escapeHtml(query)}”.` : 'No items in this selection.'}</strong><p>Try another search or category.</p></div>`;
  view.items.forEach((item) => {
      const row = document.createElement('article');
      row.className = `parent-store-product ${item.StoreType === 'Uniform Store' ? 'is-clothing' : 'is-books'}`;
      const details = [item.Size, item.Gender, item.ClassName].filter((value) => value && !['all', '*'].includes(String(value).trim().toLowerCase())).join(' · ');
      row.innerHTML = `<span class="parent-store-product-category">${escapeHtml(item.Category || (item.StoreType === 'Bookstore' ? 'Books & supplies' : 'Clothing & supplies'))}</span><h3>${escapeHtml(item.ItemName)}</h3><p class="parent-store-product-details">${escapeHtml(details || item.Unit || 'School essentials')}</p><strong class="parent-store-product-price">${money(item.Price)}</strong><small class="parent-store-product-stock">${escapeHtml(item.Quantity)} available</small>`;
      const stock = Number(item.Quantity);
      const available = Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0;
      const qty = document.createElement('select');
      for (let quantity = 1; quantity <= available; quantity += 1) {
        const option = document.createElement('option');
        option.value = String(quantity);
        option.textContent = String(quantity);
        qty.appendChild(option);
      }
      if (!available) {
        const option = document.createElement('option');
        option.value = '0';
        option.textContent = '0';
        qty.appendChild(option);
      }
      qty.value = available ? '1' : '0';
      qty.className = 'store-quantity';
      qty.setAttribute('aria-label', `Quantity for ${item.ItemName}`);
      const buy = document.createElement('button');
      buy.type = 'button';
      buy.className = 'store-cart-action';
      buy.setAttribute('aria-label', `Add ${item.ItemName} to cart`);
      buy.title = 'Add to cart';
      buy.innerHTML = '<span aria-hidden="true">+</span> Add';
      const key = `${item.StoreType}|${item.ItemCode}`;
      const markAdded = () => {
        qty.classList.add('is-locked');
        qty.disabled = true;
        qty.setAttribute('aria-disabled', 'true');
        qty.tabIndex = -1;
        buy.disabled = true;
        buy.classList.add('is-added');
        buy.setAttribute('aria-label', `${item.ItemName} added to cart`);
        buy.title = 'Added to cart';
        buy.innerHTML = '<span aria-hidden="true">&#10003;</span> Added';
      };
      const existingCartItem = storeCart.get(key);
      if (existingCartItem) {
        qty.value = String(Math.min(available, existingCartItem.quantity));
        markAdded();
      }
      if (!available) {
        qty.disabled = true;
        buy.disabled = true;
        buy.textContent = 'Sold out';
      }
      buy.addEventListener('click', () => {
        if (!available || buy.disabled) return;
        const quantity = Math.max(1, Math.min(available, Math.floor(Number(qty.value) || 1)));
        storeCart.set(key, { item, quantity });
        markAdded();
        renderStoreCart(child);
      });
      const purchaseControls = document.createElement('div');
      purchaseControls.className = 'store-purchase-controls';
      purchaseControls.append(qty, buy);
      row.appendChild(purchaseControls);
      schoolStores.appendChild(row);
  });
  if (storePagination) storePagination.hidden = view.pageCount <= 1;
  if (storePreviousPage) storePreviousPage.disabled = view.page <= 1;
  if (storeNextPage) storeNextPage.disabled = view.page >= view.pageCount;
  if (storePageStatus) storePageStatus.textContent = `Page ${view.page} of ${view.pageCount}`;
  renderStoreCart(child);
  const orders = dashboard.storeOrdersByChild?.[identity] || [];
  storeOrders.innerHTML = orders.length ? '' : '<p class="muted">No store orders recorded for this student.</p>';
  orders.forEach((order) => {
    const row = document.createElement('div'); row.className = 'activity-item';
    row.innerHTML = `<strong>${escapeHtml(order.StoreType || 'School Store')} - ${escapeHtml(order.OrderNo)}</strong><span>${escapeHtml(order.Status || 'Paid - Awaiting Collection')}</span><small>${money(order.Amount)} | ${escapeHtml(DynamaxTime.formatDateTime(order.PaidAt || order.CreatedAt))}</small>`;
    storeOrders.appendChild(row);
  });
}

storeSearch?.addEventListener('input', () => {
  storePage = 1;
  const child = selectedChild();
  if (child) renderStores(child);
});

[storeTypeFilter, storeCategoryFilter, storeSort].forEach((control) => control?.addEventListener('change', () => {
  storePage = 1;
  const child = selectedChild();
  if (child) renderStores(child);
}));

function changeStorePage(direction) {
  storePage += direction;
  const child = selectedChild();
  if (child) renderStores(child);
  schoolStores?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
storePreviousPage?.addEventListener('click', () => changeStorePage(-1));
storeNextPage?.addEventListener('click', () => changeStorePage(1));
if (storeCartPanel && window.matchMedia('(max-width: 900px)').matches) storeCartPanel.open = false;
storeCartShortcut?.addEventListener('click', () => {
  if (!storeCartPanel) return;
  storeCartPanel.open = true;
  storeCartPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function renderStoreCart(child) {
  if (!storeCartEl || !checkoutStoreCartBtn) return;
  const entries = [...storeCart.entries()];
  storeCartEl.innerHTML = entries.length ? '' : '<p class="muted">Your cart is empty.</p>';
  let total = 0;
  entries.forEach(([key, entry]) => {
    total += Number(entry.item.Price || 0) * entry.quantity;
    const row = document.createElement('div'); row.className = 'activity-item store-item-row';
    row.innerHTML = `<strong>${escapeHtml(entry.item.ItemName)}</strong><span>${escapeHtml(entry.item.StoreType)} × ${entry.quantity}</span><small>${money(Number(entry.item.Price || 0) * entry.quantity)}</small>`;
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'compact-icon-action compact-delete-action'; remove.setAttribute('aria-label', `Delete ${entry.item.ItemName} from cart`); remove.title = 'Delete from cart'; remove.innerHTML = '<span aria-hidden="true">&#128465;&#65038;</span>';
    remove.addEventListener('click', () => { storeCart.delete(key); renderStores(child); });
    row.appendChild(remove); storeCartEl.appendChild(row);
  });
  const itemCount = entries.reduce((sum, [, entry]) => sum + entry.quantity, 0);
  if (storeCartCount) storeCartCount.textContent = String(itemCount);
  if (storeCartSummaryCount) storeCartSummaryCount.textContent = String(itemCount);
  if (storeCartTotal) storeCartTotal.textContent = money(total);
  if (storeCartShortcut) storeCartShortcut.setAttribute('aria-label', `View cart: ${itemCount} item${itemCount === 1 ? '' : 's'}, ${money(total)}`);
  checkoutStoreCartBtn.disabled = !entries.length;
  checkoutStoreCartBtn.textContent = entries.length ? `Checkout ${money(total)}` : 'Checkout Cart';
  const cartFingerprint = entries.map(([key, entry]) => `${key}:${entry.quantity}`).join('|');
  if (checkoutStoreCartBtn.dataset.cartFingerprint !== cartFingerprint) {
    checkoutStoreCartBtn.dataset.cartFingerprint = cartFingerprint;
    delete checkoutStoreCartBtn.dataset.idempotencyKey;
  }
  checkoutStoreCartBtn.onclick = async () => {
    if (checkoutStoreCartBtn.disabled) return;
    const normalText = checkoutStoreCartBtn.textContent;
    let paymentChoice;
    try {
      paymentChoice = await window.DynamaxPaymentMethods.choose({ branchId: child.BranchId || 'main', currency: 'NGN', amount: total });
      if (!paymentChoice) return;
    } catch (error) {
      if (storeCheckoutStatus) { storeCheckoutStatus.textContent = error.message || String(error); storeCheckoutStatus.className = 'status bad'; }
      return;
    }
    setActionLoading(checkoutStoreCartBtn, true, paymentChoice.paymentMethod === 'direct_bank_transfer' ? 'Submitting transfer...' : 'Connecting to Paystack...', normalText);
    if (storeCheckoutStatus) { storeCheckoutStatus.textContent = paymentChoice.paymentMethod === 'direct_bank_transfer' ? 'Submitting transfer for verification...' : 'Connecting to Paystack...'; storeCheckoutStatus.className = 'status'; }
    let responseReceived = false;
    try {
      const cart = entries.map(([, entry]) => ({ itemCode: entry.item.ItemCode, storeType: entry.item.StoreType, quantity: entry.quantity }));
      const idempotencyKey = checkoutStoreCartBtn.dataset.idempotencyKey || newIdempotencyKey();
      checkoutStoreCartBtn.dataset.idempotencyKey = idempotencyKey;
      const turnstile = window.DynamaxPublicApi?.getTurnstileToken
        ? await window.DynamaxPublicApi.getTurnstileToken('init_payment')
        : {};
      const response = await fetch('/api/init-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          ...authPayload(),
          accountRef: child.AccountRef,
          sourceType: child.SourceType || 'Student',
          scopePath: child.__scopePath || '',
          feeCode: 'STORE_CART',
          amount: total,
          storeCart: cart,
          ...paymentChoice,
          idempotencyKey,
          ...turnstile
        })
      });
      responseReceived = true;
      const responseText = await response.text();
      let data = {};
      try { data = JSON.parse(responseText); } catch (_error) { throw new Error(`Checkout service returned an invalid response (HTTP ${response.status}). Please try again.`); }
      if (!response.ok || !data.ok) throw new Error(data.message || 'Could not start store checkout.');
      if (data.directTransfer) {
        delete checkoutStoreCartBtn.dataset.idempotencyKey;
        if (storeCheckoutStatus) { storeCheckoutStatus.textContent = window.DynamaxPaymentMethods.directTransferMessage(data); storeCheckoutStatus.className = 'status ok'; }
        storeCart.clear();
        renderStores(child);
        setActionLoading(checkoutStoreCartBtn, false, '', normalText);
        return;
      }
      if (!data.authorizationUrl) throw new Error('Paystack did not return a checkout link. Please contact the school accounts office.');
      if (storeCheckoutStatus) { storeCheckoutStatus.textContent = 'Opening Paystack secure checkout...'; storeCheckoutStatus.className = 'status ok'; }
      window.location.assign(data.authorizationUrl);
    } catch (error) {
      if (responseReceived) delete checkoutStoreCartBtn.dataset.idempotencyKey;
      const message = String(error?.message || error || 'Could not start checkout.').replace(/^Error:\s*/, '');
      if (storeCheckoutStatus) { storeCheckoutStatus.textContent = message; storeCheckoutStatus.className = 'status bad'; }
      setStatus(message, 'bad');
      setActionLoading(checkoutStoreCartBtn, false, '', normalText);
    }
  };
}

async function loadDashboard({ sessionOnly = false, silent = false } = {}) {
  const previousChildKey = selectedChildKey;
  const payload = sessionOnly ? {} : authPayload();
  if (!sessionOnly && (!payload.email || !payload.code)) {
    throw new Error('Email and password or verification code are required.');
  }
  dashboardLoadController?.abort();
  selectedChildLoadController?.abort();
  const controller = new AbortController();
  dashboardLoadController = controller;
  if (!silent) setStatus(sessionOnly ? 'Restoring dashboard...' : 'Loading dashboard...', '');
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: freshBody({ action: 'getDashboard', ...payload })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.message || 'Could not load parent dashboard.');
    }
    if (controller.signal.aborted) return;
    if (data.passwordChangeRequired) {
      dashboardContent.hidden = true;
      loginForm.hidden = false;
      document.getElementById('verificationCode').value = '';
      openRequiredParentPassword(data);
      setStatus(data.message, '');
      return false;
    }
    if (String(dashboard?.parentEmail || '').toLowerCase() !== String(data.parentEmail || '').toLowerCase()) schoolFeeAdvanceDrafts.clear();
    dashboard = data;
    if (data.parentEmail) document.getElementById('parentEmail').value = data.parentEmail;
    document.getElementById('verificationCode').value = '';
    normalizeChildResultMaps(dashboard);
    loadedPayables.clear();
    selectedChildKey = data.children?.some((child) => childIdentity(child) === previousChildKey)
      ? previousChildKey
      : (data.children?.[0] ? childIdentity(data.children[0]) : '');
    dashboardContent.hidden = false;
    loginForm.hidden = true;
    renderDashboard();
    showDashboardView(activeDashboardView);
    await loadPayablesForSelected();
    void loadParentNotifications();
    if (controller.signal.aborted) return;
    setStatus('Dashboard loaded.', 'ok');
    return true;
  } catch (error) {
    if (error?.name === 'AbortError') return;
    throw error;
  } finally {
    if (dashboardLoadController === controller) dashboardLoadController = null;
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (loadDashboardBtn?.disabled) return;
  setLoginLoading(true);
  try {
    await loadDashboard();
  } catch (error) {
    dashboardContent.hidden = true;
    setStatus(error.message, 'bad');
  } finally {
    setLoginLoading(false);
  }
});

restrictionForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter || restrictionForm.querySelector('button[type="submit"]');
  if (button?.disabled) return;
  const child = selectedChild();
  if (!child) {
    setStatus('Select a child first.', 'bad');
    return;
  }
  const normalText = button?.textContent || 'Save wallet restrictions';
  setActionLoading(button, true, 'Saving...', normalText);
  try {
    setStatus('Saving wallet restrictions...', '');
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({
        action: 'updateWalletRestrictions',
        ...authPayload(),
        accountRef: child.AccountRef,
        sourceType: child.SourceType || 'Student',
        scopePath: child.__scopePath || '',
        branchId: child.BranchId || 'main',
        schoolSection: child.SchoolSection || 'secondary',
        walletCardStatus: walletStatus.value,
        walletTxnLimit: txnLimit.value,
        walletDailyLimit: dailyLimit.value,
        walletPinThreshold: pinThreshold.value
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.message || 'Could not save wallet restrictions.');
    }
    Object.assign(child, {
      WalletCardStatus: walletStatus.value,
      WalletTxnLimit: txnLimit.value,
      WalletDailyLimit: dailyLimit.value,
      WalletPinThreshold: pinThreshold.value
    });
    renderWallet(child);
    setStatus('Wallet restrictions saved.', 'ok');
  } catch (error) {
    setStatus(error.message, 'bad');
  } finally {
    setActionLoading(button, false, '', normalText);
  }
});

refreshAcademicResultsBtn?.addEventListener('click', refreshParentAcademicResults);

if (refreshDashboardBtn) {
  refreshDashboardBtn.addEventListener('click', async () => {
    if (refreshDashboardBtn.disabled) return;
    const normalText = refreshDashboardBtn.textContent;
    setActionLoading(refreshDashboardBtn, true, 'Refreshing...', normalText);
    try {
      await loadDashboard({ sessionOnly: true });
    } catch (error) {
      setStatus(error.message, 'bad');
    } finally {
      setActionLoading(refreshDashboardBtn, false, '', normalText);
    }
  });
}

if (signOutDashboardBtn) {
  signOutDashboardBtn.addEventListener('click', async () => {
    const normalText = signOutDashboardBtn.textContent;
    setActionLoading(signOutDashboardBtn, true, 'Signing out...', normalText);
    try {
      await fetch('/api/parent-dashboard', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: freshBody({ action: 'signOut' })
      });
    } catch (_error) {
      // Local cleanup still completes if the network is temporarily unavailable.
    }
    dashboardLoadController?.abort();
    selectedChildLoadController?.abort();
    passportPhotoCache.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
    passportPhotoCache.clear();
    loadedPayables.clear();
    parentDocumentIdempotencyKeys.clear();
    schoolFeeAdvanceDrafts.clear();
    parentNotifications = [];
    renderParentNotifications();
    if (parentNotificationPanel) parentNotificationPanel.hidden = true;
    parentNotificationsBtn?.setAttribute('aria-expanded', 'false');
    dashboard = null;
    selectedChildKey = '';
    storeCart.clear();
    activeDashboardView = 'overview';
    dashboardContent.hidden = true;
    loginForm.hidden = false;
    loginForm.reset();
    setLoginLoading(false);
    window.location.replace('index.html');
  });
}

changeParentPasswordBtn?.addEventListener('click', () => {
  changeParentPasswordForm?.reset();
  const emailInput = document.getElementById('changeParentEmail');
  if (emailInput) emailInput.value = dashboard?.parentEmail || document.getElementById('parentEmail').value;
  if (changeParentPasswordStatus) {
    changeParentPasswordStatus.textContent = '';
    changeParentPasswordStatus.className = 'status';
  }
  changeParentPasswordDialog?.showModal();
  updateParentTutorialControl();
});

function closeParentPasswordDialog() {
  changeParentPasswordForm?.reset();
  changeParentPasswordDialog?.close();
  updateParentTutorialControl();
}

document.getElementById('closeChangeParentPasswordDialog')?.addEventListener('click', closeParentPasswordDialog);
document.getElementById('cancelChangeParentPassword')?.addEventListener('click', closeParentPasswordDialog);

changeParentPasswordForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter || document.getElementById('saveParentPasswordBtn');
  if (button?.disabled) return;
  const currentPassword = document.getElementById('currentParentPassword').value;
  const newPassword = document.getElementById('newParentPassword').value;
  const confirmPassword = document.getElementById('confirmParentPassword').value;
  if (newPassword !== confirmPassword) {
    changeParentPasswordStatus.textContent = 'The new password and confirmation do not match.';
    changeParentPasswordStatus.className = 'status bad';
    return;
  }
  const normalText = button?.textContent || 'Save Password';
  setActionLoading(button, true, 'Saving...', normalText);
  changeParentPasswordStatus.textContent = 'Changing password...';
  changeParentPasswordStatus.className = 'status';
  try {
    const response = await fetch('/api/parent-dashboard', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: freshBody({ action: 'changeParentPassword', currentPassword, newPassword, confirmPassword })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || 'Could not change the password.');
    changeParentPasswordStatus.textContent = data.message || 'Password changed.';
    changeParentPasswordStatus.className = 'status ok';
    window.setTimeout(closeParentPasswordDialog, 900);
  } catch (error) {
    changeParentPasswordStatus.textContent = error.message;
    changeParentPasswordStatus.className = 'status bad';
  } finally {
    setActionLoading(button, false, '', normalText);
  }
});

parentNotificationsBtn?.addEventListener('click', () => {
  const opening = Boolean(parentNotificationPanel?.hidden);
  if (parentNotificationPanel) parentNotificationPanel.hidden = !opening;
  parentNotificationsBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
  if (opening) void loadParentNotifications();
  updateParentTutorialControl();
});

markAllParentNotificationsReadBtn?.addEventListener('click', () => {
  if (!markAllParentNotificationsReadBtn.disabled) {
    void markParentNotificationRead('', true, markAllParentNotificationsReadBtn);
  }
});

manageParentNotificationsBtn?.addEventListener('click', async () => {
  parentNotificationDialog?.showModal();
  updateParentTutorialControl();
  try { await loadParentNotificationHistory(false); } catch (error) { setParentNotificationStatus(error.message, 'bad'); }
});
document.getElementById('closeParentNotificationDialog')?.addEventListener('click', () => {
  parentNotificationDialog?.close();
  updateParentTutorialControl();
});
['parentNotificationCategory', 'parentNotificationUnread', 'parentNotificationArchived'].forEach((id) => document.getElementById(id)?.addEventListener('change', () => loadParentNotificationHistory(false).catch((error) => setParentNotificationStatus(error.message, 'bad'))));
document.getElementById('refreshParentNotificationHistory')?.addEventListener('click', () => loadParentNotificationHistory(false).catch((error) => setParentNotificationStatus(error.message, 'bad')));
document.getElementById('loadMoreParentNotifications')?.addEventListener('click', () => loadParentNotificationHistory(true).catch((error) => setParentNotificationStatus(error.message, 'bad')));
parentNotificationHistory?.addEventListener('click', async (event) => {
  const item = event.target.closest('[data-parent-notification-id]');
  if (!item) return;
  const row = parentNotificationHistoryRows.find((record) => parentNotificationId(record) === item.dataset.parentNotificationId);
  try {
    const archiveButton = event.target.closest('[data-parent-archive]');
    if (archiveButton) {
      await runParentNotificationArchive(item.dataset.parentNotificationId, archiveButton,
        row?.Archived ? 'unarchiveNotification' : 'archiveNotification', () => loadParentNotificationHistory(false));
    } else {
      if (row && !parentNotificationIsRead(row)) await parentNotificationRequest('markNotificationRead', { notificationId: item.dataset.parentNotificationId });
      openParentNotificationAction(row?.ActionUrl || row?.actionUrl);
    }
  } catch (error) { setParentNotificationStatus(error.message, 'bad'); }
});
async function enableParentPushOnThisDevice() {
  try {
    await window.DynamaxWebPush.enable(parentNotificationMeta.messaging, (subscription) => parentNotificationRequest('subscribePush', { subscription }));
    setParentNotificationStatus('Push notifications are enabled on this device.', 'ok');
    renderParentPushPrompt();
  } catch (error) {
    const message = parentNotificationErrorMessage(error);
    setParentNotificationStatus(message, 'bad');
    const copy = document.getElementById('parentPushPromptCopy');
    if (copy) copy.textContent = message;
  }
}
document.getElementById('enableParentPushPrompt')?.addEventListener('click', enableParentPushOnThisDevice);
window.addEventListener('dynamax:foreground-notification', () => { if (dashboard) void loadParentNotifications(); });
parentTutorialButton?.addEventListener('click', openParentTutorial);
document.querySelectorAll('[data-parent-tutorial-context]').forEach((button) => {
  button.addEventListener('click', openParentTutorial);
});
[changeParentPasswordDialog, requiredParentPasswordDialog, parentNotificationDialog].filter(Boolean).forEach((dialog) => {
  dialog.addEventListener('close', updateParentTutorialControl);
});

if (dashboardNav) {
  dashboardNav.addEventListener('click', (event) => {
    const button = event.target.closest('[data-dashboard-target]');
    if (!button) return;
    showDashboardView(button.dataset.dashboardTarget, true);
    const child = selectedChild();
    if (child && button.dataset.dashboardTarget === 'results') {
      renderAcademicResults(child);
      renderEntranceResults(child);
    }
    if (button.dataset.dashboardTarget === 'documents') {
      void loadParentDocumentSettings();
    }
  });
}

loadParentDocumentSettings();

(async function restoreParentSession() {
  if (parentOnboardingRequested) {
    openParentOnboarding();
    return;
  }
  setLoginLoading(true);
  try {
    await loadDashboard({ sessionOnly: true, silent: true });
  } catch (_error) {
    dashboardContent.hidden = true;
    loginForm.hidden = false;
    setStatus('', '');
  } finally {
    setLoginLoading(false);
  }
}());

window.addEventListener('school-profile-ready', () => {
  updateParentTutorialControl();
  const child = selectedChild();
  if (child) {
    renderAcademicResults(child);
    renderEntranceResults(child);
  }
});

updateParentTutorialControl();
