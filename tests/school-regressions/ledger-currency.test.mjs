import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerDisplay} from '../../js/staff-ledger.js';

test('Finance reports and register details format money while retaining signs, IDs, durations and blanks',()=>{
 const fmt=new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format;
 const fields={
  income:'Balance Debit Credit',balance:'Balance',lines:'Debit Credit',journals:'TotalDebit TotalCredit',
  expenses:'Amount',supplierBills:'Amount PaidAmount',supplierPayments:'Amount',payablesAgeing:'Balance',receivablesAgeing:'PaidAmount',
  imprests:'AmountApproved AmountRequested AmountIssued ReturnedAmount ExpenseTotal OutstandingAmount',
  budgets:'Amount',budgetVsActual:'Actual Variance',banks:'OpeningBalance',bankStatementItems:'Amount',
  reconciliations:'Difference BookBalance StatementBalance',assets:'Cost NetBookValue AccumulatedDepreciation ResidualValue',
  online:'GrossCollection NetRevenue NetSettlement PaystackCharge',adjustments:'Amount',approvalLimits:'MaxAmount'
 };
 for(const [view,list] of Object.entries(fields))for(const key of list.split(' ')){
  for(const n of [0,-1234.5,'1234.567'])assert.equal(ledgerDisplay(view,key,n,fmt),fmt(n),view+' '+key);
  for(const blank of [undefined,null,'',' ','unknown'])assert.equal(ledgerDisplay(view,key,blank,fmt),blank);
 }
 for(const key of ['AccountNumber','AccountCode','Reference','Phone','FinancialYear','UsefulLifeMonths','DaysOutstanding','PaymentTermsDays','NormalBalance']){
  assert.equal(ledgerDisplay('banks',key,'00123',fmt),'00123');
 }
});
