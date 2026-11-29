import { getDocuments } from './firestore.js';
import { createRow } from './commerce-documents.js';

export function unitCost(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) return null;
  return Number(value);
}

export const stockCost = item => unitCost(Object.hasOwn(item, 'InventoryUnitCost') ? item.InventoryUnitCost : item.OpeningUnitCost);

export function receivedCost(existingQuantity, existingCost, quantity, incomingCost) {
  const old = Number(existingQuantity || 0), incoming = unitCost(incomingCost);
  if (!old) return incoming;
  if (incoming === null || unitCost(existingCost) === null) return null;
  return Math.round(1e6 * (old * existingCost + quantity * incoming) / (old + quantity)) / 1e6;
}

// A private, immutable cost record shares the stock issue's atomic commit.
// Legacy transfers without a cost snapshot can use an explicitly assigned opening unit cost.
export async function saleCostWrites(env, sale, inventory, readMany = getDocuments) {
  if (sale.OrganisationEdition !== 'organization' || sale.SaleType !== 'organizationStore') return [];
  const byId = new Map(inventory.map(item => [item.__id, item]));
  const lines = sale.Items.filter(line => !line.VendorId);
  const items = lines.map(line => byId.get(line.InventoryDocumentId));
  const ids = [...new Set(items.filter(item => item?.ProcurementItemId && !Object.hasOwn(item, 'InventoryUnitCost')).map(item => item.ProcurementItemId))];
  const central = ids.length ? await readMany(env, 'procurementItems', ids) : [];
  const costs = new Map(central.filter(row => row && row.BranchId === sale.BranchId && row.OrganisationEdition === sale.OrganisationEdition)
    .map(row => [row.__id, unitCost(row.OpeningUnitCost)]));
  return [createRow('organizationStoreSaleCosts', sale.SaleNo, {
    SaleNo: sale.SaleNo, BranchId: sale.BranchId, OrganisationEdition: sale.OrganisationEdition,
    Lines: lines.map((line, index) => {
      const item = items[index];
      const cost = item && Object.hasOwn(item, 'InventoryUnitCost') ? stockCost(item) : costs.get(item?.ProcurementItemId) ?? null;
      return { InventoryDocumentId: String(line.InventoryDocumentId || ''), Quantity: line.Quantity, UnitCost: cost,
        Cost: cost === null ? null : Math.round(cost * line.Quantity * 100) / 100 };
    })
  })];
}
