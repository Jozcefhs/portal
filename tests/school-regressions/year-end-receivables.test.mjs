import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAccountingReport } from '../../functions/api/backend.js';
import { financeStoredCreditAsOf } from '../../functions/lib/accounting-report-scope.js';

test('year-end receivables retain dated credits when the cutoff becomes historical', () => {
  const cutoff = '2026-12-31';
  const invoice = { InvoiceId: 'INV-1', AccountRef: 'A1', FeeCode: 'TUITION',
    Date: '2026-09-01', Debit: 100000, Credit: 30000, Balance: 70000 };
  const balance = (row) => buildAccountingReport([], [], [], [], {
    DateFrom: '2026-01-01', DateTo: cutoff, FinancialYear: '2026'
  }, [row]).dashboard.Receivables;
  const dated = { ...invoice, CreditUpdatedAt: cutoff };
  assert.equal(balance(dated), 70000);
  assert.equal(balance({ ...dated, Credit: 100000, Balance: 0 }), 0);
  assert.equal(balance({ ...dated, Credit: 120000, Balance: 0 }), 0);
  assert.equal(financeStoredCreditAsOf(invoice, cutoff, invoice.Credit, cutoff), 30000);
  const nextDay = '2027-01-01';
  assert.equal(financeStoredCreditAsOf(dated, cutoff, invoice.Credit, nextDay), 30000);
  assert.equal(financeStoredCreditAsOf(invoice, cutoff, invoice.Credit, nextDay), 0);
  assert.equal(financeStoredCreditAsOf({ ...invoice, CreditUpdatedAt: nextDay }, cutoff, invoice.Credit, nextDay), 0);
});
