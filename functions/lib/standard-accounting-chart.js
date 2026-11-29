import { accountingChartForEdition } from './accounting-edition-scope.js';

export const DEFAULT_CHART_OF_ACCOUNTS = [
  ['1010', 'Cash on Hand', 'Asset', 'Cash and Bank', 'Debit'],
  ['1020', 'Main Bank Account', 'Asset', 'Cash and Bank', 'Debit'],
  ['1030', 'Online Payment Clearing', 'Asset', 'Cash and Bank', 'Debit'],
  ['1080', 'Staff Imprest and Cash Advances', 'Asset', 'Current Assets', 'Debit'],
  ['1100', 'Student Accounts Receivable', 'Asset', 'Receivables', 'Debit'],
  ['1110', 'Trade and Other Receivables', 'Asset', 'Receivables', 'Debit'],
  ['1200', 'Inventory', 'Asset', 'Current Assets', 'Debit'],
  ['1500', 'Property and Equipment', 'Asset', 'Fixed Assets', 'Debit'],
  ['1600', 'Accumulated Depreciation', 'Asset', 'Fixed Assets', 'Credit'],
  ['2000', 'Accounts Payable', 'Liability', 'Payables', 'Credit'],
  ['2100', 'Taxes and Statutory Deductions', 'Liability', 'Statutory', 'Credit'],
  ['2110', 'Customer Deposits', 'Liability', 'Customer Deposits', 'Credit'],
  ['2200', 'Student Wallet Liability', 'Liability', 'Student Wallets', 'Credit'],
  ['2300', 'Salaries Payable', 'Liability', 'Payroll', 'Credit'],
  ['2310', 'Student Overpayment Liability', 'Liability', 'Student Overpayments', 'Credit'],
  ['3000', 'Accumulated School Fund', 'Equity', 'School Fund', 'Credit'],
  ['4000', 'Tuition and School Fee Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4010', 'Admission Form Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4020', 'Boarding Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4030', 'Transport Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4040', 'Books and Uniform Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4050', 'Clinic Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4060', 'Kitchen and Feeding Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4070', 'Club and Activity Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4080', 'Grants and Donations', 'Revenue', 'Other Income', 'Credit'],
  ['4090', 'Other Income', 'Revenue', 'Other Income', 'Credit'],
  ['4100', 'Discounts, Scholarships and Refunds', 'Revenue', 'Contra Revenue', 'Debit'],
  ['4110', 'Acceptance Fee Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4120', 'Organisation Store Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4130', 'Restaurant and Catering Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4140', 'Offering Income', 'Revenue', 'Church Revenue', 'Credit'],
  ['4150', 'Hotel Services Revenue', 'Revenue', 'Operating Revenue', 'Credit'],
  ['4160', 'Revenue Reductions and Refunds', 'Revenue', 'Contra Revenue', 'Debit'],
  ['5000', 'Academic Direct Costs', 'Expense', 'Direct Cost', 'Debit'],
  ['5010', 'Boarding Direct Costs', 'Expense', 'Direct Cost', 'Debit'],
  ['5020', 'Transport Direct Costs', 'Expense', 'Direct Cost', 'Debit'],
  ['5030', 'Kitchen and Feeding Direct Costs', 'Expense', 'Direct Cost', 'Debit'],
  ['6000', 'Salaries and Staff Costs', 'Expense', 'Operating Expense', 'Debit'],
  ['6010', 'Utilities', 'Expense', 'Operating Expense', 'Debit'],
  ['6020', 'Repairs and Maintenance', 'Expense', 'Operating Expense', 'Debit'],
  ['6030', 'Administrative Expenses', 'Expense', 'Operating Expense', 'Debit'],
  ['6040', 'Marketing and Admissions', 'Expense', 'Operating Expense', 'Debit'],
  ['6050', 'Professional Fees', 'Expense', 'Operating Expense', 'Debit'],
  ['6060', 'Bank and Payment Charges', 'Expense', 'Finance Cost', 'Debit'],
  ['6070', 'Depreciation Expense', 'Expense', 'Non-cash Expense', 'Debit'],
  ['6090', 'Other Expenses', 'Expense', 'Operating Expense', 'Debit']
];

export function missingOrganizationAccountWrites(existing, now) {
  const codes = new Set(existing.map(row => String(row.Code || row.code || row.__id).trim()));
  const ids = new Set(existing.map(row => row.__id));
  const standard = DEFAULT_CHART_OF_ACCOUNTS.map(([Code, Name, Type, Group, NormalBalance]) =>
    ({ Code, Name, Type, Group, NormalBalance }));
  return accountingChartForEdition(standard, 'organization').filter(row => !codes.has(row.Code)).map(row => {
    if (ids.has(row.Code)) {
      throw new Error(`Standard account ${row.Code} conflicts with an existing account document. Review the chart before activation.`);
    }
    return {
      collectionPath: 'chartOfAccounts', documentId: row.Code, exists: false,
      data: { ...row, Active: 'YES', System: 'YES', CreatedAt: now, UpdatedAt: now }
    };
  });
}
