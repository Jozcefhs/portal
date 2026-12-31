// Shared form and API contract. A trailing ? marks an optional field.
export const actions = {
 chart:['Save account','saveChartAccount','Code Name Type Group? NormalBalance Active'],
 journals:['New journal','saveAccountingJournal','Date Reference Description Department? Status Lines'],
 opening:['Post opening balance','saveAccountingOpeningBalance','Date Reference Description Lines'],
 reverse:['Reverse posted journal','saveAccountingJournal','ReversalOf Date Description'],
 budgets:['Save budget','saveAccountingBudget','FinancialYear Department AccountCode Amount AcademicSession? Term? Notes? Status'],
 postBill:['Post approved bill','saveAccountingSupplierBill','BillNo'],
 supplierPayments:['Record supplier payment','payAccountingSupplierBill','BillNo Date Amount Reference Method PaymentAccount'],
 vendors:['Save supplier','saveAccountingVendor','Name ContactPerson? Phone? Email? Address? BankName? AccountNumber? TaxId? PaymentTermsDays? Active'],
 banks:['Save bank account','saveAccountingBank','AccountCode Name BankName AccountNumber OpeningBalance Active'],
 reconciliations:['Reconcile bank','saveAccountingReconciliation','BankId StatementDate StatementBalance BookBalance OutstandingDeposits? UnpresentedPayments? ChargesAndAdjustments? Status Notes?'],
 bankStatementItems:['Import statement','importAccountingBankStatement','BankId Rows'],
 match:['Match statement entry','matchAccountingBankStatement','StatementItemId JournalNo'],
 assets:['Save fixed asset','saveAccountingAsset','Name Category AcquisitionDate Cost ResidualValue UsefulLifeMonths Location? Custodian? SerialNumber? AssetAccount AccumulatedDepreciationAccount DepreciationExpenseAccount PostAcquisition PaymentAccount Notes?'],
 depreciation:['Post depreciation','postAccountingDepreciation','AssetId Date Amount?'],
 adjustments:['Save adjustment','saveAccountingAdjustment','Date Type AccountRef DisplayName? Amount Reason Reference? PaymentAccount Status'],
 periods:['Save period','saveAccountingPeriod','Name StartDate EndDate Status'],
 closeChecklist:['Update checklist','saveAccountingCloseChecklist','ChecklistId Status Notes?'],
 approvalLimits:['Save approval limit','saveAccountingApprovalLimit','Role TransactionType MaxAmount Active'],
 sync:['Synchronize revenue','syncAccountingRevenue','']
};
export const choices = {
 'chart.Type':['Asset','Liability','Equity','Revenue','Expense'],
 'adjustments.Type':['Discount','Refund','Write-off'],
 NormalBalance:['Debit','Credit'], Active:['YES','NO'],PostAcquisition:['NO','YES'],
 'periods.Status':['Open','Closed'], 'journals.Status':['Draft','Posted'],
 'adjustments.Status':['Draft','Submitted','Approved','Rejected','Posted'],
 'budgets.Status':['Draft','Approved'], 'reconciliations.Status':['Draft','Completed'],
 'closeChecklist.Status':['Pending','Completed'],
 Role:['Accounts Officer','Management','Super Admin'],TransactionType:['Expense','Supplier Bill','Imprest','Concession']
};
export const identity={vendors:'VendorId',assets:'AssetId',adjustments:'AdjustmentNo',periods:'PeriodId',budgets:'BudgetId',banks:'BankId',journals:'JournalNo',reconciliations:'ReconciliationNo'};
export const amounts='Amount MaxAmount OpeningBalance StatementBalance BookBalance OutstandingDeposits UnpresentedPayments ChargesAndAdjustments Cost ResidualValue UsefulLifeMonths PaymentTermsDays'.split(' ');
