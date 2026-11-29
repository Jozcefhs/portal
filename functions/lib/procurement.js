import { branchStockWorkspace, changeBranchStock } from './procurement-branch-stock.js';
import { stockCost, receivedCost } from './store-cost.js';
import { getDocument, getDocuments, queryCollectionPages, batchCommitLiteralDocuments, objectToFirestoreFields } from './firestore.js';
import { schoolSectionFor } from './school-scope.js';
import { procurementRecordPage, procurementRecordDetail } from './procurement-history.js';
import { planDepartmentAssignments } from './procurement-department-assignments.js';
import { planProcurementItemImport, procurementImportWrites, procurementItemId, procurementDestinationId, procurementIdentityClaim } from './procurement-item-import.js';
import { DEPARTMENTS, clean, lower, plain, fail, actor, vendorOwned, scopeFor, capabilitiesFor, schoolSectionsFor, sectionFor,
  sameScope, visibleRecord, inventoryAllowed, id, units, unitCost, quantity, linesFor, version, requireCapability, separatedActor } from './procurement-rules.js';

export const PROCUREMENT_COLLECTIONS = Object.freeze({ items: 'procurementItems', requests: 'procurementRequests', purchases: 'procurementPurchases',
  transfers: 'procurementTransfers', movements: 'procurementMovements', operations: 'procurementOperations', settings: 'procurementSettings' });
const defaults = { get: getDocument, query: queryCollectionPages, commit: batchCommitLiteralDocuments };
const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value;
async function hash(value) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join(''); }
function text(value, label, required = true, length = 2000) {
  const result = clean(value);
  if (result.length > length || (required && !result)) fail(`${label} is required and must be at most ${length} characters.`);
  return result;
}
function write(collectionPath, documentId, data, previous) {
  if (previous && !clean(previous.__updateTime)) fail('Refresh this record before saving.', 409);
  return { collectionPath, documentId, data: plain(data), ...(previous ? { updateTime: previous.__updateTime } : { exists: false }) };
}
const stockUnits = row => {
  const saved = Number(row.Quantity ?? 0), rounded = Math.round(saved * 1000) / 1000;
  // Old stock-out code may have persisted 0.3 - 0.1 as 0.19999999999999998.
  // Accept only binary floating-point residue, not genuinely finer stock units.
  if (!Number.isFinite(saved) || Math.abs(saved - rounded) > 0.0000001) fail('Saved stock quantity needs review; supported precision is three decimal places.', 409);
  return units(rounded, 'Saved stock quantity', true);
};
const tally = (row, field) => units(row[field] ?? 0, field, true);
const totalCost = lines => {
  const cents = lines.reduce((sum, line) => sum + Math.round(units(line.Quantity) * Math.round(line.UnitCost * 100) / 1000), 0);
  if (!Number.isSafeInteger(cents) || cents > 100000000000000) fail('The purchase total exceeds the permitted amount.');
  return cents / 100;
};
function publicInventory(row, department, scope) {
  const config = DEPARTMENTS[department];
  // Inventory metadata only: never forward arbitrary fields from older import records.
  return { InventoryId: row.__id, Department: department, SchoolSection: scope.OrganisationEdition === 'school'
    ? (schoolSectionFor(row) === 'primary' ? 'Primary' : 'Secondary') : 'All', ItemName: row.ItemName, ItemCode: row.ItemCode || '',
    Unit: row.Unit || config.Unit, Quantity: row.Quantity || 0, ReorderLevel: row.ReorderLevel || 0,
    ProcurementManaged: row.ProcurementManaged || '', ProcurementItemId: row.ProcurementItemId || '' };
}

export async function handleProcurementAction(env, user, body = {}, dependencies = {}, workspace = 'procurement') {
  const db = { ...defaults, ...dependencies }, scope = scopeFor(user, workspace), cap = capabilitiesFor(user, scope, workspace === 'storekeeping');
  if (workspace === 'storekeeping' && !(body.action === 'issue' || (body.action === 'records' && body.Kind === 'requests')))
    fail('Choose a Storekeeping requisition action.',403);
  const action = lower(body.action || 'list'), C = PROCUREMENT_COLLECTIONS;
  if (action === 'branchstocklist') return branchStockWorkspace(env, db, scope, cap);
  const branchActions = ['requestbranchstock', 'dispatchbranchstock', 'declinebranchstock', 'receivebranchstock'];
  const readOnly = user.subscriptionActive === false || user.subscriptionReadOnly === true;
  if (!['list', 'lookupinventory', 'records', 'recorddetail'].includes(action) && readOnly) fail('This workspace is read-only. Stock and Procurement records cannot be changed.', 403);
  const now = new Date().toISOString();
  const base = { ...scope, CreatedAt: now, CreatedBy: clean(user.displayName || user.username), CreatedByUsername: actor(user), Revision: 1 };
  const next = row => ({ ...plain(row), Revision: Number(row.Revision || 0) + 1, UpdatedAt: now, UpdatedBy: actor(user) });
  // Request-local snapshots avoid one network round trip per selected item.
  // Stock updates still use each document's updateTime in the atomic commit.
  const snapshots = new Map(), getMany = dependencies.getMany || (!dependencies.get ? getDocuments : null);
  db.getMany = getMany;
  const read = (collection, recordId) => snapshots.has(`${collection}/${recordId}`)
    ? snapshots.get(`${collection}/${recordId}`) : db.get(env, collection, recordId);
  async function preload(lines, Department = '', savedTargets = false) {
    if (!getMany || !lines.length) return;
    const groups = [[C.items, lines.map(line => id(line.ItemId))]];
    if (Department) groups.push([DEPARTMENTS[Department].Collection, lines.map(line => id(savedTargets ? line.saved.InventoryId : line.InventoryId, 'department stock record'))]);
    for (const [collection, ids] of groups) {
      const unique = [...new Set(ids)], records = await getMany(env, collection, unique);
      if (!Array.isArray(records) || records.length !== unique.length) fail('Could not load every selected item. Nothing was saved; please retry.', 503);
      unique.forEach((recordId, index) => snapshots.set(`${collection}/${recordId}`, records[index]));
    }
  }
  async function scoped(collection, recordId, departmental = false) {
    const row = await read(collection, id(recordId));
    if (!(departmental ? visibleRecord(row, user, scope, cap) : sameScope(row, scope))) fail('This record is not available in your branch, edition or department.', 404);
    return row;
  }
  async function central(itemId) {
    const row = await scoped(C.items, itemId);
    if (vendorOwned(row)) fail('Vendor-owned stock cannot enter Procurement.', 409);
    return row;
  }
  async function inventory(department, inventoryId, schoolSection, centralItem = null) {
    if (!cap.departments.includes(department)) fail('This department is not assigned or enabled.', 403);
    const config = DEPARTMENTS[department], row = await read(config.Collection, id(inventoryId, 'department stock record'));
    if (!inventoryAllowed(row, department, user, scope)) fail('Choose organisation-owned stock in this branch and department; vendor stock is kept separate.', 403);
    if (scope.OrganisationEdition === 'school' && schoolSectionFor(row) !== lower(schoolSection)) fail('The department stock belongs to another school section.', 403);
    if (centralItem && lower(row.Unit || config.Unit) !== lower(centralItem.Unit)) fail('Central and department stock units must match. Use separate catalogue items for different units.');
    if (centralItem && clean(row.ProcurementItemId) && row.ProcurementItemId !== centralItem.ItemId) fail('This department stock is already linked to another central item.', 409);
    return row;
  }
  async function rows(collection) {
    return (await db.query(env, collection, { filters: [{ field: 'ScopeKey', op: '==', value: scope.ScopeKey }], pageSize: 250, maxRows: 5000 }))
      .filter(row => sameScope(row, scope));
  }
  const receiptAllowed = row => cap.receiveDepartments.includes(row.Department) && visibleRecord(row, user, scope, cap);
  const receiveFlags = values => values.map(row => ({ ...row, CanReceive: receiptAllowed(row) }));
  if (action === 'records') {
    const page = await procurementRecordPage(env, user, scope, cap, body, dependencies);
    return { ok: true, kind: body.Kind, records: body.Kind === 'transfers' ? receiveFlags(page.rows) : page.rows, paging: page.paging };
  }
  if (action === 'recorddetail') {
    return { ok: true, record: await procurementRecordDetail(env, user, scope, cap, body, dependencies) };
  }
  if (action === 'previewitemimport') {
    return (await planProcurementItemImport(env, user, body, scope, cap, db)).preview;
  }
  if (action === 'lookupinventory') {
    const Department = clean(body.Department), SchoolSection = sectionFor(user, scope, body.SchoolSection);
    if (!cap.departments.includes(Department)) fail('This department is not assigned or enabled.', 403);
    const config = DEPARTMENTS[Department], InventoryId = clean(body.InventoryId);
    // Explicit lookup retains access to genuinely old, unscoped school inventory
    // without making every branch scan every other branch on each dashboard load.
    const found = InventoryId ? [await db.get(env, config.Collection, id(InventoryId, 'inventory record'))]
      : await db.query(env, config.Collection, { filters: [{ field: 'ItemName', op: '==', value: text(body.ItemName, 'Exact item name', true, 160) }], pageSize: 100, maxRows: 100 });
    const departmentInventory = found.filter(row => inventoryAllowed(row, Department, { ...user, schoolSectionAccess: SchoolSection }, scope)).map(row => publicInventory(row, Department, scope));
    if (!departmentInventory.length) fail('No organisation-owned item matches in this department and school section. Check the exact name or inventory ID.', 404);
    return { ok: true, departmentInventory, message: 'Existing inventory found. No stock or ownership was changed.' };
  }
  if (action === 'list') {
    const schoolSection = sectionFor(user, scope, body.SchoolSection || schoolSectionsFor(user, scope).at(-1));
    const viewUser = { ...user, schoolSectionAccess: schoolSection };
    const collections = [...new Set(cap.departments.map(key => DEPARTMENTS[key].Collection))];
    const emptyPage = { rows: [], paging: { mode: 'active', hasMore: false, nextCursor: null } };
    const recordPage = Kind => procurementRecordPage(env, user, scope, cap, { Kind, Mode: 'active', SchoolSection: schoolSection }, dependencies);
    const [items, requests, purchases, transfers, settings, groups] = await Promise.all([
      rows(C.items), recordPage('requests'), cap.canManage || cap.canApprove ? recordPage('purchases') : emptyPage, recordPage('transfers'),
      db.get(env, C.settings, scope.ScopeKey),
      Promise.all(collections.map(async collection => [collection, await db.query(env, collection, { filters: [{ field: 'BranchId', op: '==', value: scope.BranchId }], pageSize: 250, maxRows: 5000 })]))
    ]);
    const inventories = new Map(groups);
    const departmentInventory = cap.departments.flatMap(department => (inventories.get(DEPARTMENTS[department].Collection) || [])
      .filter(row => inventoryAllowed(row, department, viewUser, scope)).map(row => publicInventory(row, department, scope)));
    return { ok: true, scope, schoolSection, readOnly, capabilities: cap, schoolSections: schoolSectionsFor(user, scope),
      departments: cap.departments.map(Key => ({ Key, Name: scope.OrganisationEdition === 'organization'
        ? ({ organizationStore: 'Inventory & Sales', restaurant: 'Catering Operations' }[Key] || DEPARTMENTS[Key].Name)
        : DEPARTMENTS[Key].Name })), departmentInventory,
      settings: settings ? plain(settings) : { ...scope, Enabled: false, Revision: 0 },
      items: items.filter(row => !vendorOwned(row)).map(plain).sort((a, b) => a.ItemName.localeCompare(b.ItemName)),
      requests: requests.rows, purchases: purchases.rows, transfers: receiveFlags(transfers.rows),
      paging: { requests: requests.paging, purchases: purchases.paging, transfers: transfers.paging } };
  }
  const actions = new Set([...branchActions, 'settings', 'saveitem', 'assignitems', 'savedestination', 'importitems', 'request', 'reviewrequest', 'createpurchase', 'reviewpurchase', 'receivepurchase', 'issue', 'confirmreceipt', 'returntransfer']);
  if (!actions.has(action)) fail('Unknown Procurement action.');
  const requestId = id(body.RequestId, 'operation reference');
  if (requestId.length < 8) fail('The operation reference is too short.');
  const operationId = await hash(`${scope.ScopeKey}|${actor(user)}|${requestId}`);
  const fingerprint = await hash(JSON.stringify(sorted({ ...body, RequestId: undefined })));
  async function replay() {
    const saved = await db.get(env, C.operations, operationId);
    if (!saved) return null;
    if (saved.Fingerprint !== fingerprint || saved.Action !== action) fail('This operation reference was already used for different entries. Refresh before proceeding.', 409);
    return { ...saved.Result, replayed: true };
  }
  const previousResult = await replay();
  if (previousResult) return previousResult;
  const writes = [], movements = [];
  const result = { ok: true, message: 'Procurement records updated.' };
  function stage(collection, documentId, data, previous) { writes.push(write(collection, documentId, data, previous)); }
  async function claimIdentity(kind, row, Department = '', SchoolSection = '') {
    const claim = await procurementIdentityClaim(scope, kind, row, Department, SchoolSection);
    const previous = await db.get(env, C.operations, claim.documentId);
    if (previous) {
      if (previous.ItemId !== row.ItemId || clean(previous.InventoryId) !== clean(row.InventoryId))
        fail('This item identity has already been registered. Find and review the existing item instead.', 409);
      return;
    }
    stage(C.operations, claim.documentId, { ...base, ...claim.data }, null);
  }
  function stockChange(collection, documentId, row, delta, extra = {}) {
    const before = stockUnits(row), after = before + delta;
    if (after < 0) fail(`Insufficient stock for ${row.ItemName || documentId}. Refresh and reduce the quantity.`, 409);
    if (!Number.isSafeInteger(after) || after > 1000000000000) fail('The resulting stock balance is too large.');
    const data = { ...plain(row), ...extra, Quantity: quantity(after), UpdatedAt: now, LastUpdated: now, UpdatedBy: actor(user) };
    stage(collection, documentId, data, row);
    movements.push({ Collection: collection, InventoryId: documentId, ItemName: row.ItemName, Unit: row.Unit || 'pcs',
      Quantity: quantity(Math.abs(delta)), Direction: delta < 0 ? 'OUT' : 'IN', Before: quantity(before), After: quantity(after) });
  }
  function checkLines(record, submitted) {
    const savedLines = new Map(record.Lines.map(line => [line.ItemId, line]));
    return submitted.map(line => {
      const saved = savedLines.get(line.ItemId);
      if (!saved) fail('The selected item is not part of this document.');
      return { ...line, saved };
    });
  }
  try {
  if (branchActions.includes(action)) {
    await changeBranchStock({ env, db, scope, cap, base, body, action, result, next, stage, stockChange, claimIdentity, movements, now });
  } else if (action === 'importitems') {
    requireCapability(cap, 'canManage');
    const plan = await planProcurementItemImport(env, user, body, scope, cap, db);
    if (!plan.preview.canImport) fail('No items were imported. Preview the CSV and resolve conflicting or invalid rows before importing.', 409, 'PROCUREMENT_IMPORT_REVIEW');
    if (!clean(body.PreviewFingerprint) || body.PreviewFingerprint !== plan.preview.PreviewFingerprint)
      fail('The item preview has changed. Nothing was imported; preview the CSV again before continuing.', 409, 'PROCUREMENT_IMPORT_CHANGED');
    for (const row of procurementImportWrites(plan, base, user, operationId)) stage(row.collectionPath, row.documentId, row.data, row.previous);
    movements.push(...plan.openingMovements);
    const departmentMovements = DEPARTMENTS[plan.Department]?.Movements;
    for (const [index, movement] of plan.openingMovements.entries()) {
      if (!departmentMovements) continue;
      const MovementNo = `PROC-OPEN-${operationId}-${index + 1}`;
      const reason = `Opening stock from Procurement item import, CSV row ${movement.RowNumber}. Existing stock was not changed.`;
      stage(departmentMovements, MovementNo, { ...scope, SchoolSection: plan.SchoolSection, Date: now, Timestamp: now,
        ItemName: movement.ItemName, InventoryId: movement.InventoryId, ItemId: movement.ItemId,
        Type: 'IN', MovementType: 'IN', MovementNo, Quantity: movement.Quantity, Unit: movement.Unit,
        Before: 0, After: movement.Quantity, Reason: reason, Notes: reason, RecordedBy: base.CreatedBy,
        Source: 'Procurement', PostingKind: 'OpeningBalance', ImportOperationId: operationId }, null);
    }
    result.summary = plan.preview.summary;
    result.importedItems = plan.preview.rows.filter(row => row.status === 'ready').map(row => ({ RowNumber: row.RowNumber,
      ItemId: row.ItemId, OpeningQuantity: row.OpeningQuantity,
      ...(row.centralAction === 'price' ? { PreviousSellingPrice: row.PreviousSellingPrice, SellingPrice: row.SellingPrice, PreviousOpeningUnitCost: row.PreviousOpeningUnitCost, OpeningUnitCost: row.OpeningUnitCost } : {}),
      ...(row.InventoryId ? { InventoryId: row.InventoryId, Department: plan.Department, SchoolSection: plan.SchoolSection } : {}) }));
    if (plan.mode === 'department') { result.Department = plan.Department; result.SchoolSection = plan.SchoolSection; }
    result.message = `${result.summary.newCentral} central catalogue and ${result.summary.newDepartment} department items created; ${result.summary.skipped} duplicate rows skipped. `
      + (result.summary.updatedPrices ? `${result.summary.updatedPrices} item pricing records updated. ` : '')
      + `${plan.openingMovements.length} new ${plan.mode === 'department' ? 'department' : 'central'} items received the opening quantities shown in the preview. Existing balances were unchanged. `
      + (plan.mode === 'department' ? 'Central stock remains unchanged. ' : 'Department stock remains unchanged. ')
      + 'Use purchase receipts and confirmed deliveries for subsequent restocking.';
  } else if (action === 'settings') {
    requireCapability(cap, 'canConfigure');
    if (typeof body.Enabled !== 'boolean' || body.ConfirmExistingBalances !== true) fail('Review existing department balances and explicitly confirm the Procurement control change.');
    const existing = await db.get(env, C.settings, scope.ScopeKey);
    version(body, existing || { Revision: 0 });
    const Notes = text(body.Notes, 'Reason for changing Procurement control');
    stage(C.settings, scope.ScopeKey, { ...(existing ? next(existing) : base), Enabled: body.Enabled, Notes,
      ExistingBalancesPreserved: true, UpdatedAt: now, UpdatedBy: actor(user) }, existing);
    result.message = body.Enabled ? 'Procurement control enabled. Existing balances are unchanged; future organisation-owned replenishment must use Procurement.'
      : 'Branch-wide Procurement control disabled. Individually linked Procurement stock remains protected.';
  } else if (action === 'saveitem') {
    requireCapability(cap, 'canManage');
    const ItemName = text(body.ItemName, 'Item name', true, 160), Unit = text(body.Unit, 'Stock unit', true, 40), ItemCode = text(body.ItemCode, 'Item code', false, 80);
    const ItemId = clean(body.ItemId) || await procurementItemId(scope, { ItemCode, ItemName, Unit });
    const existing = clean(body.ItemId) ? await central(ItemId) : await db.get(env, C.items, ItemId);
    if (existing && !body.ItemId) fail('This central catalogue item already exists. Edit it instead of adding a duplicate.', 409);
    if (existing) { version(body, existing); if (lower(existing.Unit) !== lower(Unit)) fail('A central itemâ€™s stock unit cannot change. Create a separate item for the new unit.'); }
    if (vendorOwned(body) || (body.Quantity !== undefined && Number(body.Quantity) !== 0)) fail('Central stock starts at zero. Use approved purchase receipts; vendor stock is not supported.');
    await claimIdentity('central', { ItemId, ItemCode, ItemName, Unit });
    const item = { ...(existing ? next(existing) : base), ItemId, ItemName, ItemCode, Unit,
      Category: text(body.Category, 'Category', false, 100), ReorderLevel: quantity(units(body.ReorderLevel ?? 0, 'Reorder level', true)),
      Quantity: existing?.Quantity || 0, OwnershipType: 'Organisation' };
    if (scope.OrganisationEdition === 'organization') {
      if (clean(body.SellingPrice)) item.SellingPrice = unitCost(body.SellingPrice) / 100;
      if (clean(body.CostPrice) && (!existing || stockCost(existing) !== Number(body.CostPrice))) {
        const cost = unitCost(body.CostPrice) / 100;
        item.InventoryUnitCost = cost;
        if (item.OpeningUnitCost == null) item.OpeningUnitCost = cost;
        result.CostChange = { Previous: existing ? stockCost(existing) : null, Current: cost };
      }
    }
    if (body.AssignedDepartments !== undefined) {
      const plan = await planDepartmentAssignments(env, user, scope, cap, body, item, existing, db, now);
      item.AssignedDepartmentsBySection = plan.assignments;
      for (const entry of plan.writes) stage(entry.collectionPath, entry.documentId, entry.data, entry.previous);
      result.DepartmentAssignments = plan.summary;
      result.message = `Item saved. ${plan.summary.Created} department items created at zero stock; ${plan.summary.Reused} existing items reused. Existing stock and prices are unchanged. Unticked departments retain their existing records and stock.`;
    }
    stage(C.items, ItemId, item, existing);
    result.ItemId = ItemId;
  } else if (action === 'assignitems') {
    requireCapability(cap, 'canManage');
    if (!Array.isArray(body.Items) || !body.Items.length || body.Items.length > 20) fail('Select between 1 and 20 central items.');
    if (!Array.isArray(body.AssignedDepartments) || !body.AssignedDepartments.length) fail('Select at least one department.');
    const SchoolSection = sectionFor(user, scope, body.SchoolSection), seen = new Set();
    const selected = body.Items.map(row => {
      const ItemId = id(row?.ItemId, 'central item');
      if (seen.has(ItemId)) fail('Select each central item only once.');
      seen.add(ItemId); return { ItemId, ExpectedRevision: row.ExpectedRevision };
    });
    const plans = new Array(selected.length), cache = {}; let cursor = 0;
    // Share request-local reads and bound concurrency. Every plan is checked
    // before a single atomic commit; no per-item saves or partial success.
    const prepare = async () => {
      while (cursor < selected.length) {
        const index = cursor++, row = selected[index], existing = await central(row.ItemId);
        try {
          version(row, existing);
          const plan = await planDepartmentAssignments(env, user, scope, cap, body, existing, existing, db, now, cache);
          const configured = [...new Set([...(existing.AssignedDepartmentsBySection?.[SchoolSection] || []), ...plan.assignments[SchoolSection]])].sort();
          plan.assignments[SchoolSection] = configured;
          plan.summary.Departments = configured;
          plans[index] = { existing, plan };
        } catch (error) { error.message = `${existing.ItemName}: ${error.message}`; throw error; }
      }
    };
    // allSettled also drains in-flight reads if another item is invalid.
    const outcomes = await Promise.allSettled(Array.from({ length: Math.min(4, selected.length) }, prepare));
    const failure = outcomes.find(row => row.status === 'rejected');
    if (failure) throw failure.reason;
    const paths = new Set();
    for (const { existing, plan } of plans) {
      for (const entry of plan.writes) {
        const path = `${entry.collectionPath}/${entry.documentId}`;
        if (paths.has(path)) fail('Two selected items match the same department record or identity. Review them separately; nothing was saved.', 409);
        paths.add(path); stage(entry.collectionPath, entry.documentId, entry.data, entry.previous);
      }
      stage(C.items, existing.ItemId, { ...next(existing), AssignedDepartmentsBySection: plan.assignments }, existing);
    }
    if (writes.length > 450) fail('This selection needs too many updates. Assign fewer items at once; nothing was saved.');
    result.ItemAssignments = plans.map(({ existing, plan }) => ({ ItemId: existing.ItemId, ItemName: existing.ItemName, ...plan.summary }));
    result.summary = { Items: plans.length, Created: plans.reduce((sum, row) => sum + row.plan.summary.Created, 0), Reused: plans.reduce((sum, row) => sum + row.plan.summary.Reused, 0) };
    result.message = `${result.summary.Items} central items assigned. ${result.summary.Created} department items created at zero stock; ${result.summary.Reused} existing items reused. Existing assignments, stock and prices are unchanged.`;
  } else if (action === 'savedestination') {
    requireCapability(cap, 'canManage');
    const Department = clean(body.Department), SchoolSection = sectionFor(user, scope, body.SchoolSection);
    if (!cap.departments.includes(Department)) fail('Choose an enabled receiving department.', 403);
    const item = await central(body.ItemId), config = DEPARTMENTS[Department];
    const ItemCode = text(body.ItemCode || item.ItemCode, 'Department item code', !!config.StoreType, 80);
    const inventoryId = procurementDestinationId(scope, config, SchoolSection, { ItemCode, ItemName: item.ItemName });
    if (await db.get(env, config.Collection, inventoryId)) fail('This department item already exists. Select its existing stock record when requesting supplies.', 409);
    const matching = await db.query(env, config.Collection, { filters: [{ field: config.StoreType ? 'ItemCode' : 'ItemName', op: '==', value: config.StoreType ? ItemCode : item.ItemName }], pageSize: 100, maxRows: 100 });
    if (matching.some(row => inventoryAllowed(row, Department, { ...user, schoolSectionAccess: SchoolSection }, scope))) {
      fail('A matching department item already exists, including legacy inventory. Find and select that existing record; do not duplicate its balance.', 409);
    }
    const Price = unitCost(body.Price ?? 0) / 100;
    await claimIdentity('department', { ItemId: item.ItemId, InventoryId: inventoryId, ItemName: item.ItemName, ItemCode }, Department, SchoolSection);
    stage(config.Collection, inventoryId, { ...scope, SchoolSection, ItemName: item.ItemName, Unit: item.Unit, ItemCode,
      ...(config.StoreType ? { StoreType: config.StoreType } : {}), Category: item.Category || 'General Item', Quantity: 0, Price,
      ReorderLevel: item.ReorderLevel || 0, Active: 'YES', LastUpdated: now, UpdatedAt: now, UpdatedBy: actor(user),
      ProcurementManaged: 'YES', ProcurementItemId: item.ItemId, OwnershipType: 'Organisation', Notes: text(body.Notes, 'Notes', false) }, null);
    result.InventoryId = inventoryId;
    result.message = 'Department item created at zero stock. Request supplies and confirm its delivery to receive stock.';
  } else if (action === 'request') {
    requireCapability(cap, 'canRequest');
    const Department = clean(body.Department), SchoolSection = sectionFor(user, scope, body.SchoolSection);
    if (!cap.departments.includes(Department) || (!cap.canManage && !cap.receiveDepartments.includes(Department))) fail('You cannot request supplies for this department.', 403);
    const submitted = linesFor(body.Lines), Lines = [], targets = new Set();
    await preload(submitted, Department);
    for (const line of submitted) {
      const item = await central(line.ItemId), target = await inventory(Department, line.InventoryId, SchoolSection, item);
      if (targets.has(target.__id)) fail('Choose each department inventory record only once.');
      targets.add(target.__id);
      Lines.push({ ...line, InventoryId: target.__id, DepartmentItemName: target.ItemName, ItemName: item.ItemName, Unit: item.Unit, IssuedQuantity: 0, ReceivedQuantity: 0 });
      // A pending/rejected request must not permanently adopt a mistaken mapping.
      // Validate now; revalidate and lock the approved link at dispatch. Do not
      // rewrite inventory just to submit a request, regardless of selection size.
    }
    const RequisitionId = `REQ-${crypto.randomUUID()}`;
    const NeededBy = text(body.NeededBy, 'Needed-by date', false, 10);
    if (NeededBy && (!/^\d{4}-\d{2}-\d{2}$/.test(NeededBy) || !Number.isFinite(Date.parse(NeededBy)))) fail('Choose a valid needed-by date.');
    stage(C.requests, RequisitionId, { ...base, RequisitionId, Department, SchoolSection, Lines, Status: 'PENDING', NeededBy,
      Notes: text(body.Notes, 'Supply request reason'), RequestedBy: base.CreatedBy }, null);
    result.RequisitionId = RequisitionId;
  } else if (action === 'createpurchase') {
    requireCapability(cap, 'canManage');
    const submitted = linesFor(body.Lines, { costs: true }), Lines = [];
    await preload(submitted);
    for (const line of submitted) { const item = await central(line.ItemId); Lines.push({ ItemId: line.ItemId, Quantity: line.Quantity, UnitCost: line.UnitCost, ItemName: item.ItemName, Unit: item.Unit, ReceivedQuantity: 0 }); }
    const SupplierName = text(body.SupplierName, 'Supplier name', true, 160), Reference = text(body.Reference, 'Supplier / purchase reference', true, 160);
    const PurchaseId = `PUR-${(await hash(`${scope.ScopeKey}|${lower(SupplierName)}|${lower(Reference)}`)).slice(0, 40)}`;
    if (await db.get(env, C.purchases, PurchaseId)) fail('A purchase with this supplier and reference already exists. Open that record instead.', 409);
    stage(C.purchases, PurchaseId, { ...base, PurchaseId, SupplierName, Reference, Lines, TotalAmount: totalCost(Lines), Status: 'PENDING',
      FinanceReference: text(body.FinanceReference, 'Finance reference', false, 160), Notes: text(body.Notes, 'Purchase reason') }, null);
    result.PurchaseId = PurchaseId;
  } else if (action === 'reviewrequest' || action === 'reviewpurchase') {
    const purchase = action === 'reviewpurchase';
    requireCapability(cap, purchase ? 'canApprove' : 'canReviewRequests');
    const collection = purchase ? C.purchases : C.requests, recordId = purchase ? body.PurchaseId : body.RequisitionId;
    const row = await scoped(collection, recordId, !purchase); version(body, row);
    if (row.Status !== 'PENDING') fail('Only pending records can be reviewed.', 409);
    const Decision = clean(body.Decision);
    if (!['APPROVED', 'REJECTED'].includes(Decision)) fail('Choose Approve or Reject.');
    const OverrideReason = purchase && Decision === 'APPROVED' ? separatedActor(user, cap, row, body, 'A purchase creator cannot approve their own purchase.') : '';
    if (purchase && Decision === 'APPROVED' && !cap.canOverride) {
      const maximum = Number(user.approvalMaxAmount ?? user.ApprovalMaxAmount);
      if (!Number.isFinite(maximum) || maximum <= 0 || row.TotalAmount > maximum) fail('This purchase exceeds your approval limit. A positive approval limit must be configured for your account.', 403);
    }
    stage(collection, recordId, { ...next(row), Status: Decision, ReviewedAt: now, ReviewedBy: actor(user), ReviewNotes: text(body.Notes, 'Review notes'), OverrideReason }, row);
    result[purchase ? 'PurchaseId' : 'RequisitionId'] = recordId;
  } else if (action === 'receivepurchase') {
    requireCapability(cap, 'canManage');
    const row = await scoped(C.purchases, body.PurchaseId); version(body, row);
    if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(row.Status)) fail('Approve the purchase before receiving stock.', 409);
    const DeliveryReference = text(body.DeliveryReference, 'Supplier delivery reference', true, 160);
    const deliveryId = `DEL-${await hash(`${scope.ScopeKey}|${row.PurchaseId}|${lower(DeliveryReference)}`)}`;
    if (await db.get(env, C.operations, deliveryId)) fail('This supplier delivery reference has already been received for this purchase.', 409);
    const Lines = row.Lines.map(line => ({ ...line })), submitted = checkLines(row, linesFor(body.Lines));
    await preload(submitted);
    for (const line of submitted) {
      const incoming = units(line.Quantity), outstanding = units(line.saved.Quantity) - tally(line.saved, 'ReceivedQuantity');
      if (incoming > outstanding) fail('Received quantity exceeds the outstanding approved purchase.', 409);
      const item = await central(line.ItemId);
      stockChange(C.items, item.ItemId, item, incoming, { Revision: item.Revision + 1, InventoryUnitCost: receivedCost(item.Quantity, stockCost(item), line.Quantity, line.saved.UnitCost) });
      Lines.find(saved => saved.ItemId === line.ItemId).ReceivedQuantity = quantity(tally(line.saved, 'ReceivedQuantity') + incoming);
    }
    const receipt = { CreatedAt: now, ReceivedBy: actor(user), DeliveryReference, Lines: linesFor(body.Lines), Notes: text(body.Notes, 'Receipt notes') };
    if ((row.Receipts || []).length >= 100) fail('This purchase has reached its receipt limit. Close outstanding quantities with support before adding more.', 409);
    stage(C.purchases, row.PurchaseId, { ...next(row), Lines, Status: Lines.every(line => tally(line, 'ReceivedQuantity') === units(line.Quantity)) ? 'RECEIVED' : 'PARTIALLY_RECEIVED', Receipts: [...(row.Receipts || []), receipt] }, row);
    stage(C.operations, deliveryId, { ...base, Action: 'supplier-delivery', PurchaseId: row.PurchaseId, DeliveryReference }, null);
    result.PurchaseId = row.PurchaseId;
  } else if (action === 'issue') {
    requireCapability(cap, 'canManage');
    const row = await scoped(C.requests, body.RequisitionId, true); version(body, row);
    if (!['APPROVED', 'PARTIALLY_ISSUED'].includes(row.Status)) fail('Approve this supply request before issuing stock.', 409);
    const Lines = row.Lines.map(line => ({ ...line })), transferLines = [];
    const submitted = checkLines(row, linesFor(body.Lines));
    await preload(submitted, row.Department, true);
    for (const line of submitted) {
      const outgoing = units(line.Quantity), outstanding = units(line.saved.Quantity) - tally(line.saved, 'IssuedQuantity');
      if (outgoing > outstanding) fail('Issued quantity exceeds the unissued approved request.', 409);
      const item = await central(line.ItemId);
      const target = await inventory(row.Department, line.saved.InventoryId, row.SchoolSection, item);
      // Adopt this approved link without changing its balance during dispatch.
      stage(DEPARTMENTS[row.Department].Collection, target.__id, { ...plain(target), ...scope, SchoolSection: row.SchoolSection,
        Unit: target.Unit || DEPARTMENTS[row.Department].Unit, ProcurementManaged: 'YES', ProcurementItemId: item.ItemId }, target);
      stockChange(C.items, item.ItemId, item, -outgoing, { Revision: item.Revision + 1 });
      Lines.find(saved => saved.ItemId === line.ItemId).IssuedQuantity = quantity(tally(line.saved, 'IssuedQuantity') + outgoing);
      transferLines.push({ ItemId: line.ItemId, InventoryId: line.saved.InventoryId, DepartmentItemName: target.ItemName,
        ItemName: item.ItemName, Unit: item.Unit, DispatchUnitCost: stockCost(item), Quantity: line.Quantity, ReceivedQuantity: 0, ReturnedQuantity: 0 });
    }
    const TransferId = `TRF-${crypto.randomUUID()}`;
    stage(C.transfers, TransferId, { ...base, TransferId, RequisitionId: row.RequisitionId, Department: row.Department, SchoolSection: row.SchoolSection,
      Lines: transferLines, Status: 'IN_TRANSIT', Notes: text(body.Notes, 'Dispatch notes'), Receipts: [] }, null);
    stage(C.requests, row.RequisitionId, { ...next(row), Lines, Status: Lines.every(line => tally(line, 'IssuedQuantity') === units(line.Quantity)) ? 'ISSUED' : 'PARTIALLY_ISSUED' }, row);
    result.TransferId = TransferId;
  } else if (action === 'confirmreceipt' || action === 'returntransfer') {
    const returning = action === 'returntransfer';
    const row = await scoped(C.transfers, body.TransferId, true); version(body, row);
    if (!['IN_TRANSIT', 'PARTIALLY_RECEIVED', 'DISCREPANCY'].includes(row.Status)) fail('This transfer has no outstanding stock.', 409);
    if (returning) requireCapability(cap, 'canManage');
    else if (!receiptAllowed(row)) fail('Only staff assigned to the receiving department may confirm this delivery.', 403);
    const OverrideReason = returning ? '' : separatedActor(user, cap, row, body, 'The issuing officer cannot confirm their own delivery.');
    const Notes = text(body.Notes, returning ? 'Physical return reason' : 'Receipt / discrepancy notes');
    const discrepancy = !returning && body.ReportDiscrepancy === true;
    const submitted = linesFor(body.Lines, { empty: discrepancy });
    const Lines = row.Lines.map(line => ({ ...line }));
    const requisition = await scoped(C.requests, row.RequisitionId, true), requestLines = requisition.Lines.map(line => ({ ...line }));
    const checked = checkLines(row, submitted);
    await preload(checked, returning ? '' : row.Department, true);
    for (const line of checked) {
      const amount = units(line.Quantity), outstanding = units(line.saved.Quantity) - tally(line.saved, 'ReceivedQuantity') - tally(line.saved, 'ReturnedQuantity');
      if (amount > outstanding) fail('The quantity exceeds the outstanding delivery. Already received stock cannot be received or returned again.', 409);
      const item = await central(line.ItemId), dest = Lines.find(saved => saved.ItemId === line.ItemId), reqLine = requestLines.find(saved => saved.ItemId === line.ItemId);
      if (!reqLine) fail('The source request is inconsistent. No stock was changed.', 409);
      const dispatchCost = Object.hasOwn(line.saved, 'DispatchUnitCost') ? line.saved.DispatchUnitCost : item.OpeningUnitCost;
      if (returning) {
        stockChange(C.items, item.ItemId, item, amount, { Revision: item.Revision + 1, InventoryUnitCost: receivedCost(item.Quantity, stockCost(item), line.Quantity, dispatchCost) });
        dest.ReturnedQuantity = quantity(tally(dest, 'ReturnedQuantity') + amount);
        reqLine.IssuedQuantity = quantity(tally(reqLine, 'IssuedQuantity') - amount);
        if (reqLine.IssuedQuantity < 0) fail('The returned quantity exceeds this requestâ€™s issued stock.', 409);
      } else {
        const target = await inventory(row.Department, line.saved.InventoryId, row.SchoolSection, item), config = DEPARTMENTS[row.Department];
        stockChange(config.Collection, target.__id, target, amount, { ...scope, SchoolSection: row.SchoolSection, Unit: target.Unit || config.Unit,
          ...(row.Department === 'organizationStore' ? {InventoryUnitCost: receivedCost(target.Quantity,
            Object.hasOwn(target, 'InventoryUnitCost') ? target.InventoryUnitCost : item.OpeningUnitCost, line.Quantity, dispatchCost)} : {}),
          ...(row.Department === 'organizationStore' && item.SellingPrice != null ? { Price: item.SellingPrice } : {}),
          ProcurementManaged: 'YES', ProcurementItemId: item.ItemId });
        dest.ReceivedQuantity = quantity(tally(dest, 'ReceivedQuantity') + amount);
        reqLine.ReceivedQuantity = quantity(tally(reqLine, 'ReceivedQuantity') + amount);
        if (config.Movements) stage(config.Movements, `PROC-${operationId}-${line.ItemId}`, { ...scope, SchoolSection: row.SchoolSection,
          Date: now, Timestamp: now, ItemName: target.ItemName, InventoryId: target.__id, Type: 'IN', MovementType: 'IN', MovementNo: `PROC-${operationId}-${line.ItemId}`,
          Quantity: line.Quantity, Unit: target.Unit || config.Unit, Reason: `Procurement receipt ${row.TransferId}: ${Notes}`,
          Notes: `Procurement receipt ${row.TransferId}: ${Notes}`, RecordedBy: base.CreatedBy, Source: 'Procurement', TransferId: row.TransferId }, null);
      }
    }
    const complete = Lines.every(line => tally(line, 'ReceivedQuantity') + tally(line, 'ReturnedQuantity') === units(line.Quantity));
    const anyReceived = Lines.some(line => tally(line, 'ReceivedQuantity') > 0), anyReturned = Lines.some(line => tally(line, 'ReturnedQuantity') > 0);
    const Status = complete ? (anyReturned ? (anyReceived ? 'COMPLETED_WITH_RETURNS' : 'RETURNED') : 'RECEIVED')
      : discrepancy ? 'DISCREPANCY' : anyReceived ? 'PARTIALLY_RECEIVED' : 'IN_TRANSIT';
    if ((row.Receipts || []).length >= 100) fail('This transfer has reached its receipt limit. Contact support before adding more.', 409);
    const receipt = { CreatedAt: now, ReceivedBy: actor(user), Kind: returning ? 'RETURN' : 'RECEIPT', Notes, Lines: submitted, ReportDiscrepancy: discrepancy, OverrideReason };
    stage(C.transfers, row.TransferId, { ...next(row), Lines, Status, Receipts: [...(row.Receipts || []), receipt] }, row);
    stage(C.requests, requisition.RequisitionId, { ...next(requisition), Lines: requestLines,
      Status: requestLines.every(line => tally(line, 'IssuedQuantity') === units(line.Quantity)) ? 'ISSUED' : requestLines.some(line => tally(line, 'IssuedQuantity') > 0) ? 'PARTIALLY_ISSUED' : 'APPROVED' }, requisition);
    result.TransferId = row.TransferId;
  }
  // Stock, workflow state, audit and the replay result are committed together.
  // A timeout after commit can be retried with the same RequestId without moving stock twice.
  stage(C.movements, operationId, { ...base, Action: action, RequestId: requestId, Lines: movements, EntityId: result.TransferId || result.PurchaseId || result.RequisitionId || result.InventoryId || result.ItemId || scope.ScopeKey,
    Notes: clean(body.Notes), OverrideReason: clean(body.OverrideReason),
    ...(result.CostChange ? { CostChange: result.CostChange } : {}),
    ...(result.DepartmentAssignments ? { DepartmentAssignments: result.DepartmentAssignments } : {}),
    ...(result.ItemAssignments ? { ItemAssignments: result.ItemAssignments, AssignmentSummary: result.summary } : {}),
    ...(result.importedItems ? { ImportedItems: result.importedItems, ImportSummary: result.summary,
      ...(result.Department ? { Department: result.Department, SchoolSection: result.SchoolSection } : {}) } : {}) }, null);
  stage(C.operations, operationId, { ...base, Action: action, Fingerprint: fingerprint, Result: result }, null);
  // Never split an approval document or partially commit stock movements. Very
  // large physical deliveries can use the existing partial-receipt workflow.
  if (writes.length > 500) fail('Nothing was posted. This stock operation is too large for one atomic save. Enter quantities for fewer items (leave the rest at zero), then process the remaining items separately.', 413, 'PROCUREMENT_POSTING_TOO_LARGE');
  for (const entry of writes) {
    if ([C.requests, C.purchases, C.transfers, C.movements, C.operations].includes(entry.collectionPath)
      && new TextEncoder().encode(JSON.stringify(objectToFirestoreFields(entry.data))).byteLength > 900 * 1024)
      fail('Nothing was posted. This document exceeds the safe storage size. Reduce its item count or contact support if it already has receipts.', 413, 'PROCUREMENT_DOCUMENT_TOO_LARGE');
  }
  await db.commit(env, writes);
  return result;
  }
  catch (error) {
    // Covers both concurrent retries and an upstream response lost after a successful commit.
    const saved = await replay().catch(() => null);
    if (saved) return saved;
    if ([409, 412].includes(Number(error.status)) && !clean(error.code).startsWith('PROCUREMENT_')) fail('Stock or a Procurement record changed. Nothing was partially posted. Refresh and review before retrying.', 409, 'PROCUREMENT_WRITE_CONFLICT');
    throw error;
  }
}
