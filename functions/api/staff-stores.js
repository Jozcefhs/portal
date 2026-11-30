import { unitCost as priceInCents } from '../lib/procurement-rules.js';
import { loadStoreProfit } from '../lib/store-profit.js';
import { historyDateRange, loadDatedHistory } from '../lib/history-date-range.js';
import { listBranchCollection } from '../lib/branch-reads.js';
import { withVendorStorePolicy } from '../lib/vendor-store-policy.js';
import { batchCommitDocuments, listCollection, requireFirestoreEnv, upsertDocument } from '../lib/firestore.js';
import { requireStaffSession } from '../lib/staff-auth.js';
import { listSchoolCollection, schoolSectionFor } from '../lib/school-scope.js';
import { canonicalCatalogueClassName } from '../lib/class-names.js';
import { getBranchClassCatalogue } from '../lib/branch-class-catalogue.js';
import { categoryApplies, deleteStoreCategory, ensureStoreCategories, resolveStoreCategory, saveStoreCategory } from '../lib/store-categories.js';
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  failIdempotentRequest,
  readJsonBody
} from '../lib/request-security.js';
import {
  initializeOnlineOrganizationCommerceSale,
  listOrganizationCommerceSales,
  normalizeCommercePaymentMethod,
  recordManualOrganizationCommerceSale
} from '../lib/organization-commerce.js';
import { storeLocationFields } from '../lib/store-location.js';
import { tradeCounter, tradeItemSetup } from '../lib/trade-counter.js';
import QRCode from 'qrcode';
import { assertProcurementInventoryEdit, loadProcurementInventoryControl } from '../lib/procurement-inventory-guard.js';
import { listOrganizationCommerceSalesPage } from '../lib/organization-commerce.js';

function clean(value) { return String(value ?? '').trim(); }
function lower(value) { return clean(value).toLowerCase(); }
function safeId(value) { return clean(value).replace(/[\/\\?#\[\]]/g, '-').replace(/\s+/g, '_').slice(0, 140); }
function yes(value) { return ['yes', 'true', '1', 'active'].includes(lower(value)); }
function referenceKey(value) { return lower(value).split(/[^a-z0-9]+/).filter(Boolean).map((part) => /^\d+$/.test(part) ? String(Number(part)) : part).join('|'); }

function storeQrSvg(value = '') {
  const qr = QRCode.create(clean(value), { errorCorrectionLevel: 'M' });
  const margin = 3;
  const size = qr.modules.size + (margin * 2);
  const modules = [];
  for (let row = 0; row < qr.modules.size; row += 1) {
    for (let column = 0; column < qr.modules.size; column += 1) {
      if (qr.modules.get(row, column)) modules.push(`M${column + margin} ${row + margin}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Public organisation store QR code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#071b2c" d="${modules.join('')}"/></svg>`;
}

function storeForSection(section) {
  if (section === 'uniformStore') return 'Uniform Store';
  if (section === 'organizationStore') return 'Organisation Store';
  return 'Bookstore';
}

function visible(rows, user) {
  const section = lower(user.schoolSectionAccess || 'All');
  const branch = lower(user.branchId || '');
  const edition = lower(user.edition || user.OrganisationEdition || 'school');
  return rows.filter((row) => (section === 'all' || schoolSectionFor(row) === section) && (!branch || lower(row.BranchId || 'main') === branch)
    && (!clean(row.OrganisationEdition) || lower(row.OrganisationEdition) === edition));
}

async function loadCollectionQueue(env, user, section, storeType, body) {
  if (section === 'organizationStore') {
    return loadDatedHistory(env, 'storeOrders', body, 'CreatedAt', user.branchId);
  }
  const rows = await listBranchCollection(env, 'storeOrders', user.branchId, {
    compatibleFilters: [{ field: 'StoreType', value: storeType, knownValues: ['Bookstore', 'Uniform Store', 'Organisation Store'] }]
  });
  return rows.filter(row => schoolOrderInCollectionView(row, body.HistoryDateRange));
}

export function schoolOrderInCollectionView(row, range = {}) {
  if (lower(row.Status) !== 'collected') return true;
  const date = clean(row.CreatedAt || row.PaidAt).slice(0, 10);
  return Boolean(range.fromDate && range.toDate && date >= range.fromDate && date <= range.toDate);
}

export async function onRequestPost(context) {
  let idempotency = null;
  try {
    const { request, env } = context;
    requireFirestoreEnv(env);
    const user = await requireStaffSession(env, request);
    const body = await readJsonBody(request, { maxBytes: 512 * 1024 });
    const section = clean(body.section || body.Section);
    if (!['bookstore', 'uniformStore', 'organizationStore'].includes(section) || !(user.allowedSections || []).includes(section)) {
      const err = new Error('This staff account is not allowed to manage that store.'); err.status = 403; throw err;
    }
    const storeType = storeForSection(section);
    const action = lower(body.action || 'list');
    if (action === 'profitreport' && section === 'organizationStore') {
      const report = await loadStoreProfit(env, user, body.HistoryDateRange || {});
      return Response.json({ok:true, report}, {headers:{'Cache-Control':'no-store'}});
    }
    if (action === 'tradecounter') {
      if (section !== 'organizationStore') throw Object.assign(new Error('Choose Inventory & Sales.'), { status:403 });
      const result = await tradeCounter(env,user,body);
      return Response.json({ok:true,...result},{headers:{'Cache-Control':'no-store'}});
    }
    body.HistoryDateRange ||= {};
    if (body.HistoryDateRange.fromDate || body.HistoryDateRange.toDate) historyDateRange(body.HistoryDateRange);
    if (action === 'list' && body.historyKind) {
      let page;
      if (body.historyKind === 'sales' && section === 'organizationStore') page = await listOrganizationCommerceSalesPage(env, section, user, body.cursor ?? null);
      else if (body.historyKind === 'orders') page = { rows: visible(await loadDatedHistory(env, 'storeOrders', body, 'CreatedAt', user.branchId), user).filter(row => clean(row.StoreType) === storeType), nextCursor: null };
      else throw Object.assign(new Error('Choose a valid store history.'), { status: 400 });
      return Response.json({ ok: true, ...page }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'saveitem' && (user.subscriptionReadOnly === true || user.subscriptionActive === false)) {
      const err = new Error('Inventory is read-only until the subscription is renewed.'); err.status = 403; throw err;
    }
    if (action === 'genericqr') {
      if (section !== 'organizationStore') {
        const err = new Error('The public store QR code is available only in the Organisation Store workspace.');
        err.status = 403;
        throw err;
      }
      const origin = new URL(request.url).origin.replace(/\/+$/, '');
      const branchId = clean(user.branchId).toLowerCase() || 'main';
      const storeUrl = `${origin}/store.html?branch=${encodeURIComponent(branchId)}`;
      if (!/^https:\/\/[A-Za-z0-9.-]+(?:\/|$)/.test(storeUrl)) {
        const err = new Error('The public store address is unavailable on this deployment.');
        err.status = 503;
        throw err;
      }
      return Response.json({
        ok: true,
        generic: true,
        message: 'Reusable public store QR code generated.',
        branchId,
        storeUrl,
        paymentLink: storeUrl,
        qrSvg: storeQrSvg(storeUrl)
      }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'savecategory' || action === 'deactivatecategory') {
      const category = await saveStoreCategory(env, { ...body, StoreType: storeType, Active: action === 'deactivatecategory' ? 'NO' : body.Active }, user.displayName || user.username);
      return Response.json({ ok: true, message: action === 'deactivatecategory' ? 'Category deactivated. Existing references were preserved.' : 'Category saved.', category });
    }
    if (action === 'deletecategory') {
      const category = await deleteStoreCategory(env, { ...body, StoreType: storeType });
      return Response.json({ ok: true, message: `Category "${category.Name}" deleted.`, category });
    }
    if (action === 'saveitem') {
      const itemId = clean(body.ItemId || body.itemId);
      const itemCode = clean(body.ItemCode);
      const itemName = clean(body.ItemName);
      if (!itemCode || !itemName) { const err = new Error('Item code and item name are required.'); err.status = 400; throw err; }
      const category = await resolveStoreCategory(env, body, storeType);
      const scopedItems = visible(await listBranchCollection(env, 'storeItems', user.branchId, { compatibleFilters: [{ field: 'StoreType', value: storeType, knownValues: ['Bookstore', 'Uniform Store', 'Organisation Store'] }] }), user)
        .filter((row) => clean(row.StoreType) === storeType);
      const existing = itemId ? scopedItems.find((row) => clean(row.__id) === itemId) : null;
      if (itemId && !existing) { const err = new Error('Store item not found or is outside your permitted workspace.'); err.status = 404; throw err; }
      if (existing && body.ExpectedUpdateTime && body.ExpectedUpdateTime !== existing.__updateTime)
        throw Object.assign(new Error('The item changed while you were editing. Refresh and review the current stock and prices.'), {status:409});
      const duplicate = scopedItems.find((row) => lower(row.ItemCode) === lower(itemCode) && clean(row.__id) !== clean(existing?.__id));
      if (duplicate) { const err = new Error(`Item code ${itemCode} is already in use. Edit that item instead.`); err.status = 409; throw err; }
      const itemBranch = clean(existing?.BranchId || user.branchId) || 'main';
      const itemSection = clean(existing?.SchoolSection) || (lower(user.schoolSectionAccess) === 'all' ? 'Secondary' : clean(user.schoolSectionAccess || 'Secondary'));
      const configuredClasses = section !== 'organizationStore' && lower(user.edition || user.OrganisationEdition || 'school') === 'school'
        ? (await getBranchClassCatalogue(env, { branchId: itemBranch, section: lower(itemSection), includeArms: false, includeInactive: false })).classes
        : [];
      const procurementControlled = await loadProcurementInventoryControl(env, user);
      const payload = {
        ...(existing || {}),
        StoreType: storeType, ItemCode: itemCode, ItemName: itemName,
        CategoryId: category.CategoryId, Category: category.Name, Size: clean(body.Size), Gender: section === 'organizationStore' ? 'All' : (clean(body.Gender) || 'All'),
        ClassName: section === 'organizationStore' ? 'All' : canonicalCatalogueClassName(clean(body.ClassName) || 'All', configuredClasses), Price: Math.max(0, Number(body.Price || 0) || 0),
        Quantity: Math.max(0, Number(body.Quantity ?? existing?.Quantity ?? 0) || 0), Active: yes(body.Active ?? true) ? 'YES' : 'NO',
        BranchId: itemBranch,
        OrganisationEdition: clean(existing?.OrganisationEdition || user.edition || user.OrganisationEdition) || 'school',
        SchoolSection: itemSection,
        UpdatedAt: new Date().toISOString(), UpdatedBy: user.displayName || user.username
      };
      if (section === 'organizationStore' && user.edition === 'organization') {
        if (clean(body.InventoryUnitCost)) {
          if (!['Super Admin', 'Director', 'Executive Director'].includes(user.role) || existing?.VendorId || lower(existing?.OwnershipType || existing?.OwnerType) === 'vendor')
            throw Object.assign(new Error('Only owners and directors may set costs on organisation-owned items.'), { status: 403 });
          if (Number(body.InventoryUnitCost) !== (existing?.InventoryUnitCost ?? existing?.OpeningUnitCost))
            payload.InventoryUnitCost = priceInCents(body.InventoryUnitCost) / 100;
        }
        Object.assign(payload, tradeItemSetup(body, existing), storeLocationFields(body));
        if (existing?.TradeMode && existing.TradeMode !== 'standard' && lower(itemCode) !== lower(existing.ItemCode))
          throw Object.assign(new Error('Keep the item code linked to existing trade documents.'),{status:409});
      }
      delete payload.__id;
      delete payload.__name;
      delete payload.__updateTime;
      delete payload.__createTime;
      assertProcurementInventoryEdit(existing || {}, payload, { controlled: procurementControlled });
      if (existing && !existing.__updateTime) { const err = new Error('Stock version is unavailable. Refresh and try again.'); err.status = 409; throw err; }
      const desiredDocumentId = encodeURIComponent(safeId(`${storeType}-${itemCode}-${payload.BranchId}-${payload.SchoolSection}`));
      const codeChanged = Boolean(existing) && lower(existing.ItemCode) !== lower(itemCode);
      const targetConflict = codeChanged && scopedItems.find((row) => clean(row.__id) === desiredDocumentId && clean(row.__id) !== clean(existing.__id));
      if (targetConflict) { const err = new Error('The updated item code conflicts with another stored item identity. Choose a different code.'); err.status = 409; throw err; }
      const documentId = codeChanged ? desiredDocumentId : (clean(existing?.__id) || desiredDocumentId);
      if (codeChanged) {
        await batchCommitDocuments(env, [
          { collectionPath: 'storeItems', documentId, data: payload, exists: false },
          { collectionPath: 'storeItems', documentId: existing.__id, operation: 'delete', updateTime: existing.__updateTime }
        ], { literalDocumentIds: true });
      } else {
        await batchCommitDocuments(env, [{ collectionPath: 'storeItems', documentId, data: payload,
          ...(existing ? { updateTime: existing.__updateTime } : { exists: false }) }], { literalDocumentIds: true });
      }
      return Response.json({ ok: true, message: existing ? 'Store item updated.' : 'Store item saved.', item: { ...payload, __id: documentId } });
    }
    if (action === 'recordsale') {
      body.CheckoutSource = 'Staff Point of Sale';
      if (section !== 'organizationStore') {
        const err = new Error('Walk-in commerce payments are available only in the Organisation Store workspace.');
        err.status = 403;
        throw err;
      }
      idempotency = await beginIdempotentRequest(env, request, body, {
        scope: 'organisation-store-record-sale',
        actor: user.username,
        ttlMinutes: 30 * 24 * 60
      });
      if (idempotency.replay) {
        return Response.json(idempotency.response, {
          status: idempotency.status || (idempotency.response?.ok === false ? 409 : 200),
          headers: { 'Cache-Control': 'no-store', 'Idempotency-Replayed': 'true' }
        });
      }
      const method = normalizeCommercePaymentMethod(body.PaymentMethod);
      const emailOptions = typeof context.waitUntil === 'function'
        ? { waitUntil: (task) => context.waitUntil(task) }
        : {};
      const result = method === 'Paystack Online'
        ? await initializeOnlineOrganizationCommerceSale(env, request, section, body, user, emailOptions)
        : await recordManualOrganizationCommerceSale(env, section, body, user, emailOptions);
      await completeIdempotentRequest(env, idempotency, result, 200);
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'updateorder') {
      const orderNo = clean(body.OrderNo);
      const status = clean(body.Status);
      if (!orderNo || !['Paid - Awaiting Collection', 'Ready for Collection', 'Collected'].includes(status)) { const err = new Error('Choose a valid order and collection status.'); err.status = 400; throw err; }
      const order = visible(await listBranchCollection(env, 'storeOrders', user.branchId, { compatibleFilters: [{ field: 'StoreType', value: storeType, knownValues: ['Bookstore', 'Uniform Store', 'Organisation Store'] }] }), user).find((row) => clean(row.StoreType) === storeType && (clean(row.OrderNo) === orderNo || clean(row.__id) === orderNo));
      if (!order) { const err = new Error('Store order not found.'); err.status = 404; throw err; }
      let verifiedReference = '';
      if (status === 'Collected') {
        verifiedReference = clean(body.CollectionReference);
        if (!verifiedReference) { const err = new Error(section === 'organizationStore' ? 'Order number or customer collection reference is required.' : 'Student card ID, admission number, or parent verification code is required.'); err.status = 400; throw err; }
        let allowed;
        if (section === 'organizationStore') {
          allowed = [order.OrderNo, order.Reference, order.CustomerReference, order.Email, order.Phone].map(referenceKey).filter(Boolean);
        } else {
          const students = await listSchoolCollection(env, 'students', {
            branchId: user.branchId,
            schoolSectionAccess: user.schoolSectionAccess
          });
          const student = students.find((row) => [row.AccountRef, row.AdmissionNo, row.ApplicationReference].map(referenceKey).filter(Boolean).includes(referenceKey(order.AccountRef || order.AdmissionNo)));
          allowed = [order.AccountRef, order.AdmissionNo, student?.AccountRef, student?.AdmissionNo, student?.WalletCardId, student?.VerificationCode, student?.ParentLoginCode].map(referenceKey).filter(Boolean);
        }
        if (!allowed.includes(referenceKey(verifiedReference))) { const err = new Error('The collection reference does not match this order. Nothing was marked collected.'); err.status = 409; throw err; }
      }
      const payload = { ...order, Status: status, UpdatedAt: new Date().toISOString(), UpdatedBy: user.displayName || user.username };
      if (status === 'Collected') { payload.CollectedAt = new Date().toISOString(); payload.CollectedBy = user.displayName || user.username; payload.CollectionReferenceVerified = verifiedReference; }
      delete payload.__id; delete payload.__name;
      await upsertDocument(env, 'storeOrders', order.__id || safeId(orderNo), payload);
      return Response.json({ ok: true, message: 'Order collection status updated.', order: payload });
    }
    const [{ categories, items }, orders, sales, procurementControlled] = await Promise.all([
      ensureStoreCategories(env, { readOnly: true, branchId: user.branchId, storeType }),
      loadCollectionQueue(env, user, section, storeType, body),
      section === 'organizationStore'
        ? listOrganizationCommerceSales(env, section, user)
        : Promise.resolve([]),
      loadProcurementInventoryControl(env, user)
    ]);
    return Response.json({
      ok: true,
      procurementControlled,
      categories: categories.filter((row) => categoryApplies(row, storeType)),
      items: await withVendorStorePolicy(env, user, visible(items, user).filter((row) => clean(row.StoreType) === storeType)),
      orders: visible(orders, user).filter((row) => clean(row.StoreType) === storeType),
      sales
    });
  } catch (err) {
    if (idempotency?.owner) await failIdempotentRequest(context.env, idempotency, err);
    return Response.json({ ok: false, message: err.message || String(err) }, { status: err.status || 500 });
  }
}
