import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerDisplay,register} from '../../js/staff-ledger.js';

test('Main Branch trial balance shows desktop magnitudes without changing signed report rows',()=>{
 const format=n=>Number(n).toFixed(2);
 for(const [Type,Debit,Credit] of [['Revenue',0,12237700],['Asset',19162100,20052000],['Expense',26119.12,0],['Asset',20000,20000]]){
  const Balance=Debit-Credit;
  const input=Object.freeze({Type,Debit,Credit,Balance});
  const [row]=register({reports:{trialBalance:[input]}},'trialBalance');
  for(const field of ['Debit','Credit','Balance']){
   assert.equal(ledgerDisplay('trialBalance',field,row[field],format),format(field==='Balance'?Math.abs(Balance):input[field]));
  }
  assert.equal(row.Balance,Balance);
  assert.equal(ledgerDisplay('income','Balance',Balance,format),format(Balance));
 }
});
