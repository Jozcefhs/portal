import { clean, lower, id, fail, version, units, quantity, sameScope, vendorOwned, requireCapability } from './procurement-rules.js';
import { procurementItemId } from './procurement-item-import.js';
import { procurementImportKey } from '../../js/procurement-item-import.js';
import { receivedCost, stockCost } from './store-cost.js';

const collection = 'procurementBranchRequests';
const main = { BranchId: 'main', OrganisationEdition: 'organization', ScopeKey: 'organization--main' };
const isStock = (row, scope) => sameScope(row, scope) && !vendorOwned(row);
const queryBy = (field, value) => ({ filters: [{ field, op: '==', value }], pageSize: 250, maxRows: 5000 });

export async function branchStockWorkspace(env, db, scope, cap) {
  if (scope.OrganisationEdition !== 'organization' || !(cap.canRequest || cap.canManage)) fail('Branch supply access is required.', 403);
  const atMain = scope.BranchId === 'main';
  const [records, items] = await Promise.all([
    db.query(env, collection, queryBy(atMain ? 'SourceScope' : 'ScopeKey', atMain ? main.ScopeKey : scope.ScopeKey)),
    atMain ? [] : db.query(env, 'procurementItems', queryBy('ScopeKey', main.ScopeKey))
  ]);
  return { ok: true, requests: records.filter(row => row.SourceScope === main.ScopeKey && row.OrganisationEdition === 'organization'
    && (atMain || sameScope(row, scope))).map(({ RequisitionId, BranchId, ItemName, Unit, Quantity, Status, Revision, CreatedAt, Notes }) =>
    ({ RequisitionId, BranchId, ItemName, Unit, Quantity, Status, Revision, CreatedAt, Notes })).sort((a,b) => b.CreatedAt.localeCompare(a.CreatedAt)),
    items: items.filter(row => isStock(row, main)).map(({ ItemId, ItemName, ItemCode, Unit }) => ({ ItemId, ItemName, ItemCode, Unit }))
      .sort((a,b) => a.ItemName.localeCompare(b.ItemName)) };
}

export async function changeBranchStock(ctx) {
  const { env, db, scope, cap, base, body, action, result, next, stage, stockChange, claimIdentity, now } = ctx;
  if (scope.OrganisationEdition !== 'organization') fail('Branch supply requests are available in Other Organisation.', 403);
  const atMain = scope.BranchId === 'main';
  if (action === 'requestbranchstock') {
    requireCapability(cap, 'canRequest');
    if (atMain) fail('Choose the receiving branch to request stock.');
    const item = await db.get(env, 'procurementItems', id(body.ItemId));
    if (!isStock(item, main)) fail('Choose an organisation-owned Main Branch item.', 404);
    const RequisitionId = 'BR-' + crypto.randomUUID();
    stage(collection, RequisitionId, { ...base, SourceScope: main.ScopeKey, RequisitionId, ItemId: item.ItemId,
      ItemName: item.ItemName, ItemCode: item.ItemCode || '', Unit: item.Unit, Quantity: quantity(units(body.Quantity)),
      Notes: clean(body.Notes).slice(0,2000), Status: 'PENDING' }, null);
    Object.assign(result, { RequisitionId, message: 'Request sent to Main Branch.' });
    return;
  }
  requireCapability(cap, 'canManage');
  const row = await db.get(env, collection, id(body.RequisitionId));
  if (!row || row.SourceScope !== main.ScopeKey || row.OrganisationEdition !== 'organization' || row.BranchId === 'main'
    || (action === 'receivebranchstock' ? !sameScope(row, scope) : !atMain)) fail('This branch cannot perform that action on this request.', 403);
  version(body, row);
  const updated = next(row);
  if (action === 'receivebranchstock') {
    if (row.Status !== 'DISPATCHED') fail('Only dispatched stock can be received.', 409);
    const localItems = await db.query(env, 'procurementItems', queryBy('ScopeKey', scope.ScopeKey));
    const matches = localItems.filter(item => isStock(item, scope)
      && procurementImportKey(item.ItemCode || item.ItemName) === procurementImportKey(row.ItemCode || row.ItemName)
      && procurementImportKey(item.Unit) === procurementImportKey(row.Unit));
    if (matches.length > 1) fail('Multiple receiving catalogue items match. Review the branch catalogue.', 409);
    const target = matches[0], ItemId = target?.ItemId || await procurementItemId(scope, row);
    await claimIdentity('central', { ...row, ItemId });
    if (target) {
      stockChange('procurementItems', ItemId, target, units(row.Quantity), { Revision: Number(target.Revision || 0) + 1,
        InventoryUnitCost: receivedCost(target.Quantity, stockCost(target), row.Quantity, row.DispatchUnitCost) });
    } else {
      stage('procurementItems', ItemId, { ...base, ItemId, ItemName: row.ItemName, ItemCode: row.ItemCode, Unit: row.Unit,
        Quantity: row.Quantity, ReorderLevel: 0, Category: row.Category, OwnershipType: 'Organisation',
        InventoryUnitCost: row.DispatchUnitCost, ...(row.SellingPrice != null ? { SellingPrice: row.SellingPrice } : {}) }, null);
      ctx.movements.push({ Collection: 'procurementItems', InventoryId: ItemId, ItemName: row.ItemName, Unit: row.Unit, Quantity: row.Quantity, Direction: 'IN', Before: 0, After: row.Quantity });
    }
    Object.assign(updated, { Status: 'RECEIVED', ReceivedAt: now, ReceivedBy: base.CreatedByUsername, DestinationItemId: ItemId });
  } else {
    if (row.Status !== 'PENDING') fail('Only a pending request can be reviewed.', 409);
    if (action === 'declinebranchstock') updated.Status = 'DECLINED';
    else {
      const item = await db.get(env, 'procurementItems', row.ItemId);
      if (!isStock(item, main) || lower(row.Unit) !== lower(item.Unit) || lower(row.ItemCode || row.ItemName) !== lower(item.ItemCode || item.ItemName))
        fail('The requested item has changed. Review the branch request.', 409);
      stockChange('procurementItems', item.ItemId, item, -units(row.Quantity), { Revision: Number(item.Revision || 0) + 1 });
      Object.assign(updated, { Status: 'DISPATCHED', DispatchUnitCost: stockCost(item), SellingPrice: item.SellingPrice ?? null,
        Category: item.Category || 'General Item', DispatchedAt: now, DispatchedBy: base.CreatedByUsername });
    }
  }
  stage(collection, row.RequisitionId, updated, row);
  Object.assign(result, { RequisitionId: row.RequisitionId, message: 'Branch request ' + updated.Status.toLowerCase() + '.' });
}
