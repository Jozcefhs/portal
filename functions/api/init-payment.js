// Cloudflare Pages Function: /api/init-payment
// Initializes Paystack checkout from the backend so the secret key stays private.

import { getPayableFees, getSchoolCode, SCHOOL_FEES_TOTAL_CODE } from './backend.js';
import { auditVerifiedParent, readParentSession, verifyStoredParentPassword } from '../lib/parent-auth.js';
import { createDocumentIfAbsent, findOneByField, getDocument, requireFirestoreEnv } from '../lib/firestore.js';
import { normalizeClassKey } from '../lib/class-names.js';
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  failIdempotentRequest,
  readJsonBody,
  verifyTurnstile
} from '../lib/request-security.js';
import {
  branchPaymentConfiguration,
  createDirectTransferRequest,
  normalizePublicPaymentMethod,
  withPaystackBranchRouting
} from '../lib/direct-bank-transfer.js';
import { requireGuestFeePaymentToken } from '../lib/guest-fee-payment.js';
import { resolveSchoolStoreStock } from '../lib/school-store-stock.js';
import { quoteSchoolFeePaymentPlan } from '../lib/school-fee-payment-plans.js';
import { SCHOOL_FEES_ADVANCE_CODE, SCHOOL_FEES_ADVANCE_TYPE, schoolFeeAdvanceItem } from '../lib/school-fee-advance.js';

const PAYSTACK_INIT_URL = 'https://api.paystack.co/transaction/initialize';
function cleanReference(value) {
  return String(value || '').replace(/[^A-Za-z0-9_.=-]/g, '-');
}

function safeDocumentId(value) {
  return String(value || '').replace(/[\/\\?#\[\]]/g, '-').replace(/\s+/g, '_').slice(0, 140);
}

function toAmount(value) {
  const amount = Number(String(value || '0').replace(/,/g, ''));
  return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) / 100 : 0;
}

function allScope(value) {
  return !String(value || '').trim() || ['all', '*'].includes(String(value).trim().toLowerCase());
}

export function normalizeStoreGender(value) {
  const text = String(value || '').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (['m', 'male', 'boy', 'boys', 'malestudent'].includes(text)) return 'male';
  if (['f', 'female', 'girl', 'girls', 'femalestudent'].includes(text)) return 'female';
  return text;
}

export function storeGenderMatches(configured, actual) {
  if (allScope(configured)) return true;
  const wanted = normalizeStoreGender(actual);
  if (!wanted) return false;
  return String(configured).split(/[,;|]+/).map(normalizeStoreGender).filter(Boolean).includes(wanted);
}

function normalizedStoreSection(record = {}) {
  const classKey = normalizeClassKey(record.ClassName || record.ClassAdmitted || '');
  if (/^(creche|prenursery|nursery[1-3]|primary[1-6])$/.test(classKey)) return 'primary';
  if (/^(jss[1-3]|ss[1-3])$/.test(classKey)) return 'secondary';
  return String(record.SchoolSection || '').trim().toLowerCase();
}

function normalizedStoreBranch(value) {
  const key = String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return ['mainbranch', 'default'].includes(key) ? 'main' : key;
}

export function storeItemIsPurchasable(item = {}, account = {}) {
  const itemSection = normalizedStoreSection(item);
  const accountSection = normalizedStoreSection(account);
  const sectionMatches = allScope(item.SchoolSection) || !accountSection || itemSection === accountSection;
  const itemBranch = normalizedStoreBranch(item.BranchId);
  const accountBranch = normalizedStoreBranch(account.BranchId);
  const branchMatches = allScope(item.BranchId) || !accountBranch || itemBranch === accountBranch;
  return branchMatches && sectionMatches;
}

function isWalletFee(fee) {
  return fee && (String(fee.FeeCode || '').trim() === 'WALLET_TOPUP' || String(fee.FeeCategory || '').trim().toLowerCase() === 'wallet');
}

function isSchoolFee(fee) {
  return fee && !isWalletFee(fee) && String(fee.FeeCategory || 'School Fee').trim().toLowerCase() === 'school fee';
}

function isYes(value) {
  return ['yes', 'y', 'true', '1'].includes(String(value || '').trim().toLowerCase());
}

function schoolFeeInstallmentRules(components) {
  return quoteSchoolFeePaymentPlan({ components,
    originalTotal: toAmount((components || []).reduce((sum, item) => sum + toAmount(item.OriginalAmount ?? item.Amount), 0)),
    balance: toAmount((components || []).reduce((sum, item) => sum + toAmount(item.Amount), 0))
  });
}

export function allocateSchoolFeePayment(components, amount, aggregatePlan = false) {
  let remaining = toAmount(amount);
  const allocations = [];
  const totalMode = aggregatePlan || (components || []).some((item) => isYes(item.AllowInstallment) && ['total', 'both'].includes(String(item.PartPaymentMode || '').toLowerCase()));
  const ordered = totalMode ? [...(components || [])] : [
    ...(components || []).filter((item) => !isYes(item.AllowInstallment)),
    ...(components || []).filter((item) => isYes(item.AllowInstallment))
  ];
  ordered.forEach((item) => {
    const componentAmount = toAmount(item.Amount);
    if (componentAmount <= 0) return;
    let payAmount = 0;
    if (!totalMode && !isYes(item.AllowInstallment)) {
      payAmount = componentAmount;
    } else if (remaining > 0) {
      payAmount = Math.min(componentAmount, remaining);
    }
    remaining = toAmount(remaining - payAmount);
    if (payAmount > 0) {
      allocations.push({
        FeeCode: item.FeeCode,
        FeeName: item.FeeName,
        FeeCategory: item.FeeCategory || 'School Fee',
        Amount: payAmount,
        OriginalAmount: componentAmount,
        Currency: item.Currency || 'NGN',
        AcademicSession: item.AcademicSession || '',
        Term: item.Term || '',
        AllowInstallment: item.AllowInstallment || '',
        MinAmount: item.MinAmount || '',
        MaxAmount: item.MaxAmount || ''
      });
    }
  });
  return allocations;
}

export async function onRequestPost(context) {
  let idempotency = null;
  try {
    const { request, env } = context;
    const body = await readJsonBody(request, { maxBytes: 768 * 1024 });
    const session = await readParentSession(env, request);
    const guestToken = String(body.guestPaymentToken || body.GuestPaymentToken || '').trim();
    const guestAccess = guestToken ? await requireGuestFeePaymentToken(env, guestToken) : null;
    const email = String(guestAccess?.parentEmail || session?.email || body.email || '').trim().toLowerCase();
    const code = guestAccess ? '' : String(body.code || '').trim();
    const feeCode = String(body.feeCode || '').trim();
    const accountRef = String(guestAccess?.accountRef || body.accountRef || body.AccountRef || '').trim();
    const sourceType = String(guestAccess?.sourceType || body.sourceType || body.SourceType || '').trim();
    const scopePath = String(guestAccess?.scopePath || body.scopePath || body.ScopePath || '').trim();
    const requestedAmount = Number(String(body.amount || '0').replace(/,/g, ''));
    const paymentMethod = normalizePublicPaymentMethod(body.paymentMethod || body.PaymentMethod);
    const isAdvance = feeCode === SCHOOL_FEES_ADVANCE_CODE;

    if (!email || (!session && !guestAccess && !code) || !feeCode) {
      return Response.json({ ok: false, message: 'Email, password or verification code, and fee are required.' }, { status: 400 });
    }
    if (guestAccess && ['WALLET_TOPUP', 'STORE_CART'].includes(feeCode.toUpperCase())) {
      return Response.json({ ok: false, message: 'This parent-approved link can pay school fees only.' }, { status: 403 });
    }
    if (isAdvance && (guestAccess || !accountRef || !scopePath || sourceType.toLowerCase() !== 'student')) {
      return Response.json({ ok: false, message: 'Sign in to the parent dashboard and select an enrolled student before paying fees in advance.' }, { status: 403 });
    }
    await verifyTurnstile(env, request, body, 'init_payment');

    const storedPassword = session || guestAccess
      ? { configured: false, valid: false }
      : await verifyStoredParentPassword(env, email, code);
    if (storedPassword.configured && !storedPassword.valid) {
      return Response.json({ ok: false, message: 'Invalid parent email or password.' }, { status: 401 });
    }
    const authenticatedParentEmail = guestAccess?.parentEmail || session?.email || (storedPassword.valid ? email : '');

    let feeData = null;
    try {
      requireFirestoreEnv(env);
      feeData = await getPayableFees(env, {
        Email: email,
        VerificationCode: code,
        AuthenticatedParentEmail: authenticatedParentEmail,
        AccountRef: accountRef,
        SourceType: sourceType,
        ScopePath: scopePath,
        AccountOnly: isAdvance,
        IncludeSchoolFeePaymentPlan: feeCode === SCHOOL_FEES_TOTAL_CODE
      });
    } catch (firestoreErr) {
      return Response.json({ ok: false, message: firestoreErr.message || String(firestoreErr) }, { status: firestoreErr.status || 500 });
    }
    if (!feeData.ok) {
      return Response.json(feeData, { status: 400 });
    }
    const payableAccount = feeData.account || {};
    if (!guestAccess) auditVerifiedParent(context, email, payableAccount.BranchId);
    const claimCheckout = async () => {
      const { turnstileToken: _turnstileToken, turnstileAction: _turnstileAction,
        idempotencyKey: _idempotencyKey, ...idempotencyPayload } = body;
      idempotency = await beginIdempotentRequest(env, request, body, {
        scope: 'init-payment', actor: `${email}:${payableAccount.AccountRef || accountRef}`,
        ttlMinutes: 2 * 24 * 60, fingerprintPayload: idempotencyPayload
      });
      return idempotency.replay ? Response.json(idempotency.response, {
        status: idempotency.status || (idempotency.response?.ok === false ? 409 : 200),
        headers: { 'Cache-Control': 'no-store', 'Idempotency-Replayed': 'true' }
      }) : null;
    };
    // The payable lookup has authenticated ownership and branch. Return an already
    // accepted total checkout before applying a newer plan to that same request.
    if (feeCode === SCHOOL_FEES_TOTAL_CODE || isAdvance) {
      const replay = await claimCheckout();
      if (replay) return replay;
    }
    const rejectCheckout = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

    let storeCart = [];
    let fee = (feeData.fees || []).find((item) => String(item.FeeCode || '').trim() === feeCode);
    if (isAdvance) {
      if (payableAccount.BillingSource !== 'Students' || !payableAccount.StudentDocumentId || !payableAccount.ScopePath) {
        rejectCheckout('Select an enrolled student before paying fees in advance.', 403);
      }
      fee = schoolFeeAdvanceItem(body.amount);
    }
    if (feeCode === 'STORE_CART') {
      const requestedCart = Array.isArray(body.storeCart) ? body.storeCart.slice(0, 25) : [];
      storeCart = await Promise.all(requestedCart.map(async (entry) => {
        const itemCode = String(entry.itemCode || '').trim();
        const storeType = String(entry.storeType || '').trim();
        const fallback = await resolveSchoolStoreStock(env, { ItemCode: itemCode, StoreType: storeType }, payableAccount);
        const item = fallback && String(fallback.StoreType || '').trim() === storeType && storeItemIsPurchasable(fallback, payableAccount) ? fallback : null;
        if (!item || !isYes(item.Active === undefined ? 'YES' : item.Active)) throw new Error('A selected store item is no longer available.');
        const quantity = Math.max(1, Math.floor(toAmount(entry.quantity || 1)));
        if (quantity > toAmount(item.Quantity)) throw new Error(`${item.ItemName} does not have enough stock.`);
        return { InventoryDocumentId: item.__id, ItemCode: item.ItemCode, ItemName: item.ItemName, StoreType: item.StoreType, CategoryId: item.CategoryId || '', Category: item.Category || '', Size: item.Size || '', Gender: item.Gender || 'All', BranchId: item.BranchId || 'main', SchoolSection: item.SchoolSection || '', Quantity: quantity, UnitPrice: toAmount(item.Price), Amount: toAmount(item.Price) * quantity };
      }));
      if (!storeCart.length) throw new Error('Choose at least one store item.');
      const cartTotal = storeCart.reduce((sum, item) => sum + item.Amount, 0);
      fee = { FeeCode: 'STORE_CART', FeeName: 'School Store Purchase', FeeCategory: 'Store', Amount: cartTotal, Currency: 'NGN', AllowInstallment: 'NO', StoreCart: storeCart };
    }
    const schoolFeeComponents = (feeData.schoolFeeBreakdown || []).filter(isSchoolFee);
    if (feeCode === SCHOOL_FEES_TOTAL_CODE && schoolFeeComponents.length) {
      const rules = feeData.schoolFeePaymentPlan || schoolFeeInstallmentRules(schoolFeeComponents);
      fee = {
        FeeCode: SCHOOL_FEES_TOTAL_CODE,
        FeeName: 'School Fees Total',
        FeeCategory: 'School Fee',
        Amount: rules.total,
        Currency: schoolFeeComponents[0].Currency || 'NGN',
        AllowInstallment: rules.allowInstallment ? 'YES' : 'NO',
        MinAmount: rules.allowInstallment ? rules.minAmount : '',
        MaxAmount: rules.total,
        PaymentType: 'SchoolFeesTotal',
        SchoolFeePaymentPlan: rules,
        AcademicSession: schoolFeeComponents[0].AcademicSession || '',
        Term: schoolFeeComponents[0].Term || '',
        Components: schoolFeeComponents.map((item) => ({
          FeeCode: item.FeeCode,
          FeeName: item.FeeName,
          FeeCategory: item.FeeCategory || 'School Fee',
          Amount: toAmount(item.Amount),
          OriginalAmount: toAmount(item.OriginalAmount || item.Amount),
          PaidAmount: toAmount(item.PaidAmount),
          BalanceAmount: toAmount(item.BalanceAmount || item.Amount),
          Currency: item.Currency || schoolFeeComponents[0].Currency || 'NGN',
          AcademicSession: item.AcademicSession || '',
          Term: item.Term || '',
          AllowInstallment: item.AllowInstallment || '',
          PartPaymentMode: item.PartPaymentMode || 'Item',
          MinAmount: item.MinAmount || '',
          MaxAmount: item.MaxAmount || ''
        }))
      };
    }
    if (!fee && feeCode === 'WALLET_TOPUP') {
      fee = {
        FeeCode: 'WALLET_TOPUP',
        FeeName: 'Student Wallet Top-up',
        FeeCategory: 'Wallet',
        Amount: 0,
        Currency: 'NGN',
        AllowInstallment: 'YES',
        MinAmount: 500,
        MaxAmount: '',
        PaymentType: 'Wallet',
        AcademicSession: feeData.account?.AcademicSession || '',
        Term: feeData.account?.Term || ''
      };
    }
    if (!fee) {
      rejectCheckout('That fee is not currently payable.');
    }

    const guestFeeCategory = String(fee.FeeCategory || '').trim().toLowerCase();
    if (guestAccess && ['wallet', 'store'].includes(guestFeeCategory)) {
      return Response.json({ ok: false, message: 'This parent-approved link can pay school fees only.' }, { status: 403 });
    }

    const isWallet = isWalletFee(fee);
    const isSchoolFeesTotal = feeCode === SCHOOL_FEES_TOTAL_CODE;
    const configuredAmount = toAmount(fee.Amount);
    const schoolFeeRules = isSchoolFeesTotal ? fee.SchoolFeePaymentPlan : null;
    const canPartPaySchoolFees = Boolean(schoolFeeRules && schoolFeeRules.allowInstallment);
    const partMode = String(fee.PartPaymentMode || 'Item').trim().toLowerCase();
    const canPartPayItem = !isSchoolFeesTotal && isYes(fee.AllowInstallment) && ['item', 'both'].includes(partMode);
    const totalAmountProvided = body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '';
    const amount = isSchoolFeesTotal
      ? (totalAmountProvided ? requestedAmount : configuredAmount)
      : (isWallet || canPartPayItem) ? requestedAmount : configuredAmount;
    if (!Number.isFinite(amount) || amount <= 0) {
      rejectCheckout((isWallet || canPartPaySchoolFees || canPartPayItem) ? 'Enter an amount greater than zero.' : 'This fee amount has not been configured.');
    }
    const minAmount = toAmount(fee.MinAmount);
    const maxAmount = toAmount(fee.MaxAmount);
    if (isWallet && String(fee.WalletLimitReached || '').trim().toUpperCase() === 'YES') {
      return Response.json({ ok: false, message: 'This wallet has reached the maximum balance allowed for this class.' }, { status: 400 });
    }
    if (isWallet && minAmount > 0 && amount < minAmount) {
      return Response.json({ ok: false, message: `Minimum wallet top-up is ${minAmount}.` }, { status: 400 });
    }
    if (isWallet && maxAmount > 0 && amount > maxAmount) {
      return Response.json({ ok: false, message: `Maximum wallet top-up is ${maxAmount}.` }, { status: 400 });
    }
    if (canPartPayItem && minAmount > 0 && amount < minAmount) {
      return Response.json({ ok: false, message: `Minimum part payment is ${minAmount}.` }, { status: 400 });
    }
    if (canPartPayItem && amount > configuredAmount) {
      return Response.json({ ok: false, message: `Payment cannot exceed ${configuredAmount}.` }, { status: 400 });
    }
    if (isSchoolFeesTotal && !canPartPaySchoolFees && toAmount(amount) !== configuredAmount) {
      rejectCheckout('Part payment is not enabled for this school fee.');
    }
    if (canPartPaySchoolFees && schoolFeeRules.minAmount > 0 && amount < schoolFeeRules.minAmount) {
      rejectCheckout(`Minimum school fee payment is ${schoolFeeRules.minAmount}.`);
    }
    if (canPartPaySchoolFees && schoolFeeRules.maxAmount > 0 && amount > schoolFeeRules.maxAmount) {
      rejectCheckout(`Maximum school fee payment is ${schoolFeeRules.maxAmount}.`);
    }
    const schoolFeeItems = isSchoolFeesTotal
      ? allocateSchoolFeePayment(fee.Components || [], amount, schoolFeeRules.planMode !== 'Existing fee-item rules')
      : undefined;
    if (isSchoolFeesTotal && (toAmount(amount) !== amount || toAmount(schoolFeeItems.reduce((sum, item) => sum + item.Amount, 0)) !== amount)) {
      rejectCheckout('Enter an amount with at most two decimal places within the outstanding school-fee balance.');
    }

    const account = payableAccount;
    if (!idempotency) {
      const replay = await claimCheckout();
      if (replay) return replay;
    }
    const origin = new URL(request.url).origin;
    const paymentBranchId = String(account.BranchId || 'main').trim().toLowerCase() || 'main';
    const schoolCode = await getSchoolCode(env, paymentBranchId);
    const reference = isAdvance
      ? cleanReference(`${schoolCode.slice(0, 24)}-${SCHOOL_FEES_ADVANCE_CODE}-${crypto.randomUUID()}`)
      : cleanReference(`${schoolCode}-${feeCode}-${account.ApplicationReference || account.AccountRef}-${Date.now()}`);
    const callbackUrl = `${origin}/payment-success.html?reference=${encodeURIComponent(reference)}`;
    let paymentConfiguration = null;
    if (paymentMethod === 'paystack') {
      if (!env.PAYSTACK_SECRET_KEY) {
        const error = new Error('Online payment is not configured yet.');
        error.status = 503;
        throw error;
      }
      paymentConfiguration = await branchPaymentConfiguration(env, paymentBranchId);
      if (!paymentConfiguration.online.enabled) {
        const error = new Error('Automated online payment is disabled for this branch.');
        error.status = 503;
        throw error;
      }
    }
    await createDocumentIfAbsent(env, 'paymentIntents', safeDocumentId(reference), {
      Reference: reference,
      PortalCheckoutOrigin: origin,
      PaymentType: isAdvance ? SCHOOL_FEES_ADVANCE_TYPE : isWallet ? 'Wallet' : (isSchoolFeesTotal ? 'SchoolFeesTotal' : 'Fee'),
      AccountRef: account.AccountRef,
      AccountRefNormalized: safeDocumentId(account.AccountRef).toLowerCase(),
      ApplicationReference: account.ApplicationReference || '',
      AdmissionNo: account.AdmissionNo || '',
      BranchId: paymentBranchId,
      ...(isAdvance ? { SchoolSection: account.SchoolSection, StudentScopePath: account.ScopePath,
        StudentDocumentId: account.StudentDocumentId, DisplayName: account.DisplayName || '',
        ClassName: account.ClassName || '', StudentType: account.StudentType || '', ParentEmail: email,
        AcademicSession: account.AcademicSession || '', Term: account.Term || '' } : {}),
      FeeCode: feeCode,
      FeeName: fee.FeeName,
      FeeCategory: fee.FeeCategory || '',
      Amount: amount,
      ...(isSchoolFeesTotal ? { SchoolFeePaymentPlan: schoolFeeRules } : {}),
      Currency: String(fee.Currency || 'NGN'),
      PaymentMethod: paymentMethod === 'direct_bank_transfer' ? 'Direct Bank Transfer' : 'Paystack',
      PaystackSubaccountCode: paymentConfiguration?.paystack?.subaccountCode || '',
      PaystackSettlementMode: paymentConfiguration?.paystack?.settlementMode || '',
      AuthorizationMode: guestAccess ? 'Parent OTP Guest Payment' : (session ? 'Parent Session' : 'Parent Credential'),
      Status: paymentMethod === 'direct_bank_transfer' ? 'Awaiting Verification' : 'Pending',
      CreatedAt: new Date().toISOString()
    });

    if (paymentMethod === 'direct_bank_transfer') {
      const result = await createDirectTransferRequest(env, {
        reference,
        context: 'school-payment',
        branchId: paymentBranchId,
        amount,
        currency: String(fee.Currency || 'NGN'),
        payerName: account.DisplayName,
        payerEmail: email,
        payerPhone: account.ParentPhone || '',
        evidence: body,
        payload: {
          AccountRef: account.AccountRef,
          ApplicationReference: account.ApplicationReference || '',
          AdmissionNo: account.AdmissionNo || '',
          BranchId: account.BranchId || 'main',
          SchoolSection: account.SchoolSection || '',
          DisplayName: account.DisplayName || '',
          ParentEmail: email,
          ClassName: account.ClassName || '',
          StudentType: account.StudentType || '',
          AcademicSession: account.AcademicSession || fee.AcademicSession || '',
          Term: account.Term || fee.Term || '',
          FeeCode: feeCode,
          FeeName: fee.FeeName,
          FeeCategory: fee.FeeCategory || '',
          ...(isAdvance ? { PaymentType: SCHOOL_FEES_ADVANCE_TYPE, StudentScopePath: account.ScopePath,
            StudentDocumentId: account.StudentDocumentId } : {}),
          Amount: amount,
          Currency: String(fee.Currency || 'NGN'),
          AuthorizationMode: guestAccess ? 'Parent OTP Guest Payment' : (session ? 'Parent Session' : 'Parent Credential'),
          FeeItems: schoolFeeItems || [],
          ...(isSchoolFeesTotal ? { SchoolFeePaymentPlan: schoolFeeRules } : {}),
          StoreCart: storeCart
        }
      });
      await completeIdempotentRequest(env, idempotency, result, 200);
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    }
    const paystackRes = await fetch(PAYSTACK_INIT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(withPaystackBranchRouting({
        email,
        amount: Math.round(amount * 100),
        currency: String(fee.Currency || 'NGN'),
        reference,
        callback_url: callbackUrl,
        metadata: {
          feeCode,
          feeName: fee.FeeName,
          feeCategory: fee.FeeCategory || '',
          paymentType: isAdvance ? SCHOOL_FEES_ADVANCE_TYPE : isWallet ? 'Wallet' : (isSchoolFeesTotal ? 'SchoolFeesTotal' : 'Fee'),
          feeItems: schoolFeeItems,
          schoolFeePaymentPlan: isSchoolFeesTotal ? schoolFeeRules : undefined,
          fullSchoolFeeAmount: isSchoolFeesTotal ? configuredAmount : undefined,
          partPayment: isSchoolFeesTotal && amount < configuredAmount,
          accountRef: account.AccountRef,
          applicationReference: account.ApplicationReference,
          admissionNo: account.AdmissionNo,
          displayName: account.DisplayName,
          className: account.ClassName,
          studentType: account.StudentType,
          academicSession: account.AcademicSession,
          term: account.Term,
          branchId: paymentBranchId,
          verificationEmail: email,
          authorizationMode: guestAccess ? 'parent_otp_guest_payment' : (session ? 'parent_session' : 'parent_credential'),
          storeCart: storeCart.length ? storeCart : undefined
        }
      }, paymentConfiguration))
    });
    const paystackData = await paystackRes.json();
    if (!paystackData.status) {
      const error = new Error(paystackData.message || 'Could not start Paystack payment.');
      error.status = 400;
      throw error;
    }

    const result = {
      ok: true,
      message: 'Payment initialized.',
      authorizationUrl: paystackData.data.authorization_url,
      reference: paystackData.data.reference
    };
    await completeIdempotentRequest(env, idempotency, result, 200);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (idempotency?.owner) await failIdempotentRequest(context.env, idempotency, err);
    return Response.json({ ok: false, message: err.message || String(err) }, {
      status: err.status || 500,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
}
