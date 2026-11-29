import { getDocuments, listCollection, queryCollectionPages } from './firestore.js';
import { historyDateRange, historyQueryOptions } from './history-date-range.js';

const cents = value => Math.round(100 * Number(value || 0));
const day = value => String(value || '').slice(0, 10);
const recognitionDate = sale => day(sale.PaidAt || sale.SaleDate);
const inBranch = (row, branch) => (row.BranchId || 'main') === branch && (!row.OrganisationEdition || row.OrganisationEdition === 'organization');

export function summarizeProfit(sales, snapshots, journals, chart) {
  const snapshotsBySale = new Map(snapshots.filter(Boolean).map(row => [row.SaleNo, row]));
  const items = new Map(), issues = new Set(), postedSales = new Set();
  const accounts = new Map(chart.map(row => [String(row.Code || row.__id), row]));
  let income = 0, expenses = 0, postedStockCost = 0, hasPostedStockCost = false, costTotal = 0;
  for (const journal of journals) {
    if (String(journal.Status || '').toLowerCase() !== 'posted') continue;
    postedSales.add(journal.SourceId || journal.JournalNo);
    const lines = typeof journal.Lines === 'string' ? JSON.parse(journal.Lines) : journal.Lines;
    if (!Array.isArray(lines)) { issues.add('A posted journal has no readable lines.'); continue; }
    for (const line of lines) {
      const account = accounts.get(String(line.AccountCode));
      if (!account) { issues.add('A posted journal uses an account missing from the chart.'); continue; }
      const debit = cents(line.Debit) - cents(line.Credit);
      if (String(account.Type).toLowerCase() === 'revenue') income -= debit;
      if (String(account.Type).toLowerCase() !== 'expense') continue;
      if ([account.Name, account.Group].some(v => /^(cost of goods sold|cost of sales)$/i.test(String(v || '').trim()))) {
        postedStockCost += debit;
        hasPostedStockCost = true;
      } else expenses += debit;
    }
  }
  for (const sale of sales) {
    const lines = (sale.Items || []).filter(line => !line.VendorId);
    if (!lines.length) continue;
    if (!postedSales.has(sale.SaleNo)) issues.add('A store sale has no matching posted journal in this period.');
    const snapshot = snapshotsBySale.get(sale.SaleNo);
    for (const [i, line] of lines.entries()) {
      const key = line.InventoryDocumentId || line.ItemCode || line.ItemName;
      const item = items.get(key) || { name:line.ItemName, code:line.ItemCode || '', sales:0, cost:0, missing:0 };
      item.sales += cents(line.Amount);
      const saved = snapshot?.Lines?.[i];
      if (!saved || saved.InventoryDocumentId !== line.InventoryDocumentId || saved.Cost == null || saved.Cost === '' || Number(saved.Quantity) !== Number(line.Quantity)) item.missing++;
      else { item.cost += cents(saved.Cost); costTotal += cents(saved.Cost); }
      items.set(key, item);
    }
  }
  if ([...items.values()].some(item => item.missing)) issues.add('Some sale lines have no recorded cost at issue.');
  if (hasPostedStockCost && postedStockCost !== costTotal) issues.add('Posted cost of sales differs from the item cost records. Reconcile the period.');
  return { income:income/100, expenses:expenses/100, net:issues.size ? null : (income-expenses-costTotal)/100,
    issues:[...issues], items:[...items.values()].map(row => ({ ...row, sales:row.sales/100,
      cost:row.missing ? null : row.cost/100, gross:row.missing ? null : (row.sales-row.cost)/100 })).sort((a,b)=>a.name.localeCompare(b.name)) };
}

export async function loadStoreProfit(env, user, input) {
  if (user.edition !== 'organization' || !['Super Admin','Director','Executive Director'].includes(user.role) || !user.allowedSections?.includes('organizationStore'))
    throw Object.assign(new Error('Owner or director access is required.'), {status:403});
  const branch = String(user.branchId || '').trim();
  if (!branch || ['all','global','*'].includes(branch.toLowerCase())) throw Object.assign(new Error('Select a working branch to view profit.'), {status:400});
  const range = historyDateRange(input);
  const read = (collection, field) => queryCollectionPages(env, collection, historyQueryOptions(range, field));
  const [bySale, byPaid, journals, chart] = await Promise.all([read('organizationCommerceSales','SaleDate'),
    read('organizationCommerceSales','PaidAt'), read('accountingJournals','Date'), listCollection(env, 'chartOfAccounts')]);
  const sales = [...new Map([...bySale,...byPaid].map(row=>[row.__id,row])).values()].filter(row =>
    inBranch(row,branch) && row.SaleType === 'organizationStore' && recognitionDate(row) >= range.fromDate && recognitionDate(row) <= range.toDate &&
    (row.InventoryStatus === 'Deducted' || String(row.PaymentStatus).toLowerCase() === 'paid'));
  const costs = await getDocuments(env,'organizationStoreSaleCosts', sales.map(row=>row.SaleNo));
  return summarizeProfit(sales,costs.filter(row=>row && inBranch(row,branch)),journals.filter(row=>inBranch(row,branch)),chart);
}
