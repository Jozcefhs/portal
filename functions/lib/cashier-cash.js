const sales = 'organizationCommerceSales';
function reject(message, status = 400) {
  throw Object.assign(new Error(message), {status});
}
function midnight(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) reject('Choose valid handover dates.');
  const utc = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0,10) !== value) reject('Choose valid handover dates.');
  return utc - 3600000;
}

async function cashReceipts(env,user,body,io) {
  const start = midnight(body.from), end = midnight(body.to) + 86400000;
  if (end <= start || end - start > 366 * 86400000) reject('Choose a period of up to one year.');
  const username = String(user.username || '').trim();
  if (!username) reject('Sign in again to view your cash.',403);
  const records = await io.queryCollectionPages(env,sales,{
    filters:[{field:'SaleDate',op:'>=',value:new Date(start).toISOString()},
      {field:'SaleDate',op:'<',value:new Date(end).toISOString()}],
    cursorField:'SaleDate',
    select:['BranchId','OrganisationEdition','SaleType','RecordedByUsername','CounterSale','RecordedBy','PaymentMethod',
      'Status','PaymentStatus','RefundedAt','VoidedAt','CheckoutSource','Amount','CashHandoverId','SaleDate']
  });
  return records.filter(row => row.BranchId === user.branchId && row.OrganisationEdition === user.edition &&
    (body.section ? row.SaleType === body.section : ['organizationStore','restaurant'].includes(row.SaleType)) && row.PaymentMethod === 'Cash' && row.PaymentStatus === 'Paid' &&
    row.Status === 'Paid' && !row.RefundedAt && !row.VoidedAt && row.CheckoutSource !== 'Public Store' &&
    (row.RecordedByUsername || (row.CounterSale && row.RecordedBy)));
}

function seller(row) { return row.RecordedByUsername || row.RecordedBy; }

export async function cashierCash(env,user,body,io) {
  const own = (await cashReceipts(env,user,body,io)).filter(row=>seller(row) === user.username);
  const pending = own.filter(row => !row.CashHandoverId);
  function total(rows) {
    return rows.reduce((sum,row) => {
      const cents = Math.round(Number(row.Amount) * 100);
      if (!Number.isSafeInteger(cents) || cents <= 0) reject('A cash receipt needs review before remittance.',409);
      return sum + cents;
    },0) / 100;
  }
  const collected = total(own), outstanding = total(pending);
  const signature = JSON.stringify(pending.map(row => [row.__id,row.__updateTime]).sort((a,b)=>a[0].localeCompare(b[0])));
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature));
  const snapshot = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  const result = {collected,outstanding,snapshot,remitted:Math.round((collected-outstanding)*100)/100};
  if (body.action === 'cashSummary') return result;
  const recipient = String(body.recipient || '').trim();
  if (!recipient || recipient.length > 120) reject('Enter the person or deposit reference for this handover.');
  if (!pending.length || body.amount !== outstanding || body.snapshot !== snapshot) reject('Refresh your cash totals and confirm the amount in hand.',409);
  if (pending.some(row => !row.__updateTime)) reject('Refresh your cash totals before recording the handover.',409);
  const id = crypto.randomUUID();
  await io.batchCommitDocuments(env,[{collectionPath:'salesCashHandovers',documentId:id,exists:false,data:{
    BranchId:user.branchId,Section:body.section,RecordedByUsername:user.username,Recipient:recipient,PeriodFrom:body.from,
    PeriodTo:body.to,Amount:outstanding,ReceiptCount:pending.length,RecordedAt:new Date().toISOString()
  }},...pending.map(row => ({collectionPath:sales,documentId:row.__id,literalDocumentId:true,updateTime:row.__updateTime,
    updateMask:['CashHandoverId'],data:{CashHandoverId:id}}))],{allowLargeAtomicBatch:true});
  return {collected,outstanding:0,remitted:collected,handover:id};
}

export async function cashOffice(env,user,body,io) {
  const owner = ['Super Admin','Director','Executive Director'].includes(user.role);
  const receiver = ['Accounts Officer','Finance Officer','Treasurer','Accountant'].includes(user.role);
  const modules = user.allowedSections || [];
  if (user.edition !== 'organization' || !user.username || user.subscriptionActive === false ||
      !(owner || receiver) || !modules.some(key=>['organizationStore','financeRequests','accounts'].includes(key)))
    reject('Cash office or owner access is required.',403);
  if (!user.branchId || ['all','*','global'].includes(user.branchId.toLowerCase())) reject('Select a working branch.');
  if (body.action === 'confirmReceipt') {
    if (user.subscriptionReadOnly || !/^[a-f0-9-]{36}$/i.test(body.id)) reject('Receipt confirmation is unavailable.',403);
    const row = await io.getDocument(env,'salesCashHandovers',body.id);
    if (!row || row.BranchId !== user.branchId) reject('Handover unavailable in this branch.',404);
    if (String(row.RecordedByUsername).toLowerCase() === user.username.toLowerCase()) reject('Another staff member must receive this handover.',403);
    if (!row.ReceivedAt) {
      if (!row.__updateTime) reject('Reload the handover before confirming.',409);
      const data = {ReceivedBy:user.username,ReceivedAt:new Date().toISOString()};
      await io.batchCommitDocuments(env,[{collectionPath:'salesCashHandovers',documentId:body.id,updateTime:row.__updateTime,updateMask:Object.keys(data),data}]);
    }
    return {confirmed:true};
  }
  if (body.action !== 'cashOfficeReport') reject('Unknown cash office action.');
  const rows = await cashReceipts(env,user,{from:body.from,to:body.to},io);
  const handovers = await io.queryCollectionPages(env,'salesCashHandovers',{cursorField:'RecordedAt',filters:[
    {field:'RecordedAt',op:'>=',value:new Date(midnight(body.from)).toISOString()},
    {field:'RecordedAt',op:'<',value:new Date(midnight(body.to)+86400000).toISOString()}]});
  const totals = new Map();
  for (const row of rows) {
    const name = seller(row), cents = Math.round(Number(row.Amount)*100);
    if (!Number.isSafeInteger(cents) || cents <= 0) reject('A cash receipt requires review.',409);
    const entry = totals.get(name) || {name,sales:0,remitted:0};
    entry.sales += cents;
    if (row.CashHandoverId) entry.remitted += cents;
    totals.set(name,entry);
  }
  return {totals:[...totals.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(row=>({...row,sales:row.sales/100,
    remitted:row.remitted/100,balance:(row.sales-row.remitted)/100})),handovers:handovers.filter(row=>row.BranchId === user.branchId)
    .map(row=>({id:row.__id,seller:row.RecordedByUsername,recipient:row.Recipient,amount:row.Amount,date:row.RecordedAt,
      receivedBy:row.ReceivedBy,receivedAt:row.ReceivedAt,canConfirm:!user.subscriptionReadOnly && !row.ReceivedAt &&
      String(row.RecordedByUsername).toLowerCase() !== user.username.toLowerCase()})).reverse()};
}
