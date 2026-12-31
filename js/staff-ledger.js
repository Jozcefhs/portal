import {actions,choices,amounts,identity} from './ledger-fields.js';
const titles={
 dashboard:'Financial dashboard',trialBalance:'Trial balance',income:'Income statement',balance:'Balance sheet',
 journals:'Journal entries',lines:'General ledger',chart:'Chart of accounts',expenses:'Expenses & requisitions',
 vendors:'Suppliers',supplierBills:'Supplier bills',supplierPayments:'Supplier payments',payablesAgeing:'Payables ageing',
 receivablesAgeing:'Receivables ageing',imprests:'Imprest & petty cash',budgets:'Budgets',budgetVsActual:'Budget vs actual',
 banks:'Bank accounts',bankStatementItems:'Bank statements',reconciliations:'Bank reconciliation',
 online:'Online collections',assets:'Fixed assets',adjustments:'Adjustments',periods:'Accounting periods',
 closeChecklist:'Closing checklist',approvalLimits:'Approval limits',audit:'Accounting audit'
};
const human=k=>k.replace(/([a-z])([A-Z])/g,'$1 $2');
const ledgerFields='AccountCode AccountName Type Group Debit Credit Balance';
const columns={
 trialBalance:ledgerFields,income:ledgerFields,balance:ledgerFields,
 journals:'Date JournalNo Description Reference TotalDebit TotalCredit Status Source',
 lines:'Date AccountCode AccountName Description JournalNo Debit Credit Department',
 chart:'Code Name Type Group NormalBalance Active',
 expenses:'Date ExpenseNo Department Description Amount Status',vendors:'Name ContactPerson Phone Email Active',
 supplierBills:'Date BillNo VendorName Amount PaidAmount Status',supplierPayments:'Date BillNo Amount Reference PaymentAccount',
 imprests:'Date ImprestNo Department Purpose AmountRequested AmountIssued Status',budgets:'FinancialYear Department AccountCode Amount Status',
 budgetVsActual:'FinancialYear Department AccountCode Amount Actual Variance',banks:'Name BankName AccountCode AccountNumber OpeningBalance Active',
 bankStatementItems:'Date Reference Description Amount Status MatchedJournalNo',reconciliations:'StatementDate BankId StatementBalance BookBalance Difference Status',
 assets:'Name Category Cost AccumulatedDepreciation NetBookValue Status',adjustments:'Date Type AccountRef Reason Amount Status',
 periods:'Name StartDate EndDate Status',closeChecklist:'PeriodId Item Status CompletedBy CompletedAt',
 approvalLimits:'Role TransactionType MaxAmount Active',audit:'Timestamp Action EntityType EntityId UserName SourcePlatform Details',
 online:'Date Reference GrossCollection PaystackCharge NetSettlement',
};
const writeKeys={supplierBills:['postBill'],dashboard:['sync'],journals:['journals','opening','reverse'],assets:['assets','depreciation'],bankStatementItems:['bankStatementItems','match']};
const safeFields=row=>Object.entries(row).filter(([k,v])=>!k.startsWith('_')&&v!=null&&typeof v!=='object'&&!/password|secret|proof|token|attachment|signature|base64/i.test(k));
// Explicit monetary fields only. Numeric identifiers, durations and rates stay untouched.
const monetaryFields=new Set(`Debit Credit Balance TotalDebit TotalCredit Amount PaidAmount AmountRequested AmountApproved
 AmountIssued ExpenseTotal ReturnedAmount OutstandingAmount Actual Variance OpeningBalance StatementBalance BookBalance
 OutstandingDeposits UnpresentedPayments ChargesAndAdjustments AdjustedBookBalance AdjustedStatementBalance Difference
 Cost ResidualValue AccumulatedDepreciation MonthlyDepreciation NetBookValue MaxAmount GrossCollection PaystackCharge
 NetSettlement NetRevenue GrossAmount NetAmount OriginalAmount BalanceAmount BaseAmount RecognizedAmount`.split(/\s+/));
// Only the desktop trial balance grid uses unsigned magnitudes. Preserve signed source rows for CSV.

export function ledgerDisplay(view,field,value,money){
 if(!monetaryFields.has(field)||!['number','string'].includes(typeof value)||!String(value).trim()||!Number.isFinite(Number(value)))return value;
 return money(view==='trialBalance'&&field==='Balance'?Math.abs(Number(value)):value);
}
export function register(data,key){
 const report=data.reports;
 switch(key){
 case 'income':return [...report.incomeStatement.revenue,...report.incomeStatement.expenses];
 case 'balance':return Object.values(report.balanceSheet).flat();
 case 'online':return data.gatewayReport.onlineTransactions;
 case 'lines':return data.journals.filter(j=>String(j.Status).toLowerCase()==='posted'&&(!data.filter.DateFrom||j.Date>=data.filter.DateFrom)&&(!data.filter.DateTo||j.Date<=data.filter.DateTo))
 .flatMap(j=>j.Lines.map(line=>({...line,Date:j.Date,JournalNo:j.JournalNo,BranchId:j.BranchId})));
 default:return data[key]||report[key]||[];
 }
}
export function mountLedger(root,{staffFetch,escapeHtml:e,money,moneyInCurrency=money,newIdempotencyKey,active}){
 root.classList.add('staff-ledger');
 const find=s=>root.querySelector(s);
 root.innerHTML=`<form class="ledger-bar"><label>Accounting view<select name="view">${Object.entries(titles).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
 <label>Report from<input type="date" name="DateFrom"></label><label>Through<input type="date" name="DateTo"></label>
 <button>Refresh ledger</button></form><p role="status"></p><div class="ledger-content"></div><dialog></dialog>`;
 const form=find('form'),status=find('[role=status]'),content=find('.ledger-content'),dialog=find('dialog');
 let data,key='dashboard',busy=false,showConversion=false;
 async function request(payload,token){
   if(!active())throw Error('Working context changed. Reopen Finance.');
   const response=await staffFetch('/api/staff-ledger',{method:'POST',cache:'no-store',
    headers:{'Content-Type':'application/json',...(token?{'Idempotency-Key':token}:{})},body:JSON.stringify(payload)});
   const result=await response.json().catch(()=>null);
   if(!result?.ok||!response.ok)throw Error(result?.message||'Could not confirm the operation. Refresh before retrying.');
   if(!active())throw Error('Working context changed. Reopen Finance.');
   return result;
 }
 async function refresh(message=''){
   if(busy)return;
   busy=true;data=null;content.replaceChildren();status.textContent=message+' Loading ledger…';
   const filter=Object.fromEntries(new FormData(form));
   try{
    data=await request({action:'overview',...filter});data.filter=filter;
    status.textContent=message+' '+(data.branchId==='all'?'All branches · read-only':'Branch · '+data.branchId)+' · Updated '+new Date().toLocaleTimeString();
    render();
   }catch(err){status.textContent=message+' '+err.message;}
   finally{busy=false;}
 }
 form.onsubmit=event=>{event.preventDefault();refresh();};
 form.elements.view.onchange=()=>{key=form.elements.view.value;if(data)render();};
 const cards=values=>`<div class="ledger-cards">${Object.entries(values).map(([name,value])=>`<div>${e(human(name))}<strong>${e(money(value))}</strong></div>`).join('')}</div>`;
 function render(){
  const allowed=k=>!data.readOnly&&(k!=='approvalLimits'||data.role==='Super Admin')&&data.branchId!=='all'&&(data.role!=='Management'||['budgets','closeChecklist','adjustments'].includes(k));
  const tools=(writeKeys[key]||(Object.hasOwn(actions,key)?[key]:[])).filter(allowed);
  const report=['dashboard','trialBalance','income','balance','lines','budgetVsActual','online','receivablesAgeing','payablesAgeing'].includes(key);
  content.innerHTML=`<h3>${titles[key]}</h3><p>${report?'Report dates · '+(data.filter.DateFrom||'Beginning')+' to '+(data.filter.DateTo||'latest')+' · Balances use the end date.':'Full register · Report dates apply to financial reports only.'}</p>
  <div class="ledger-buttons">${tools.map(k=>`<button data-op="${k}">${actions[k][0]}</button>`).join('')}</div>`;
  content.querySelectorAll('[data-op]').forEach(btn=>btn.onclick=()=>edit(btn.dataset.op));
  if(key==='dashboard'){content.insertAdjacentHTML('beforeend',cards(data.reports.dashboard));return;}
  if(key==='online')content.insertAdjacentHTML('beforeend',cards(data.gatewayReport.summary));
  const rows=register(data,key),fields=(columns[key]||'Reference Party Date Amount PaidAmount Balance Bucket').split(' ');
  if(data.branchId==='all'&&rows.some(row=>row.BranchId))fields.unshift('BranchId');
  content.insertAdjacentHTML('beforeend',`<div class="ledger-bar"><label>Search ${titles[key]}<input type="search"></label><button data-prev>Previous</button><span aria-live="polite"></span><button data-next>Next</button><button data-export>Export CSV</button><button data-print>Print preview</button></div>
  <div class="ledger-grid" role="region" aria-label="Accounting records" tabindex="0"><table><thead><tr><th>Record</th>${fields.map(f=>`<th>${human(f)}</th>`).join('')}</tr></thead><tbody></tbody></table></div>`);
  const conversionFields=['ExchangeRate','NairaEquivalent'];
  const toggleConversion=key==='online'&&rows.some(row=>row.Currency&&row.Currency!=='NGN');
  if(toggleConversion){
   find('[data-print]').insertAdjacentHTML('afterend','<button type="button" data-conversion></button>');
   find('.ledger-grid').insertAdjacentHTML('beforebegin','<p data-conversion-note hidden>Rate in NGN per foreign unit. Naira equivalent is the saved gross amount before bank charges. Pending means no completed conversion is recorded.</p>');
   find('[data-conversion]').onclick=()=>{showConversion=!showConversion;paint();};
  }
  let page=0,matches=rows;
  const prev=find('[data-prev]'),next=find('[data-next]');
  const display=(row,field)=>{
   if(key==='online'&&conversionFields.includes(field)){
    if(!row.Currency||row.Currency==='NGN')return '—';
    if(row.ExchangeRate==null||row.NairaEquivalent==null)return 'Pending';
    return field==='NairaEquivalent'?money(row.NairaEquivalent):Number(row.ExchangeRate).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:12});
   }
   const value=key==='online'&&field==='NetSettlement' ? row.NetSettlement??row.NetRevenue : row[field];
   return ledgerDisplay(key,field,value,row.Currency ? n=>moneyInCurrency(n,row.Currency) : money);
  };
  function paint(){
   if(toggleConversion){
    const toggle=find('[data-conversion]');
    toggle.textContent=(showConversion?'Hide':'Show')+' exchange rate and naira equivalent';
    toggle.setAttribute('aria-expanded',String(showConversion));
    find('[data-conversion-note]').hidden=!showConversion;
    fields.splice(fields.indexOf('NetSettlement')+1,2,...(showConversion?conversionFields:[]));
    find('thead tr').innerHTML='<th>Record</th>'+fields.map(f=>'<th>'+human(f)+'</th>').join('');
   }
   const start=page*30,visible=matches.slice(start,start+30);
   prev.disabled=!page;next.disabled=start+30>=matches.length;
   find('[aria-live]').textContent=matches.length?`${start+1}–${start+visible.length} of ${matches.length}`:'No matching records';
   find('tbody').innerHTML=visible.map((r,i)=>`<tr><td><button data-row="${i}">View</button></td>${fields.map(k=>`<td>${e(String(display(r,k)??'—'))}</td>`).join('')}</tr>`).join('');
   find('.ledger-grid').scrollTop=0;
   content.querySelectorAll('[data-row]').forEach(btn=>btn.onclick=()=>{
    const r=visible[btn.dataset.row];
    const editable=allowed(key)&&actions[key]&&!['supplierPayments'].includes(key)&&!(key==='journals'&&(r.Status!=='Draft'||!r.__updateTime))&&!(key==='adjustments'&&r.Status==='Posted')&&key!=='bankStatementItems';
    dialog.innerHTML=`<h3>${titles[key]}</h3><dl>${safeFields(r).filter(([k])=>key!=='online'||showConversion||!conversionFields.includes(k)).map(([k,v])=>`<dt>${e(human(k))}</dt><dd>${e(String(display(r,k)))}</dd>`).join('')}</dl>
    ${(r.Lines||[]).map(l=>`<p>${e(l.AccountCode)} · ${e(l.Description)} · Debit ${e(money(l.Debit))} · Credit ${e(money(l.Credit))}</p>`).join('')}
    ${editable?'<button data-edit>Edit</button>':''} <button data-close>Close</button>`;
    find('[data-close]').onclick=()=>dialog.close();
    if(editable)find('[data-edit]').onclick=()=>{dialog.close();edit(key,r);};
    dialog.showModal();
   });
  }
  find('[type=search]').oninput=event=>{const q=event.target.value.trim().toLowerCase();matches=rows.filter(r=>safeFields(r).some(([k,v])=>String(v).toLowerCase().includes(q)||(monetaryFields.has(k)&&String(display(r,k)).toLowerCase().includes(q))));page=0;paint();};
  prev.onclick=()=>{page--;paint();};next.onclick=()=>{page++;paint();};
  find('[data-print]').onclick=()=>{
   const preview=window.open('','_blank');
   if(!preview){status.textContent='Allow pop-ups to preview this report.';return;}
   preview.opener=null;
   const doc=preview.document;
   doc.title=titles[key];
   doc.body.innerHTML=`<style>body{font:13px system-ui;color:#123654}table{width:100%;border-collapse:collapse}th,td{padding:5px;border:1px solid #bbcdda;text-align:left;overflow-wrap:anywhere}tr{break-inside:avoid}@page{size:landscape;margin:12mm}@media print{button{display:none}}</style>
    <button>Print / Save PDF</button><h1>${titles[key]}</h1><p>${e(data.branchId)} · ${matches.length} records · ${e(content.querySelector('p').textContent)}</p>
    <table><thead><tr>${fields.map(f=>'<th>'+human(f)+'</th>').join('')}</tr></thead><tbody>${matches.map(r=>'<tr>'+fields.map(f=>'<td>'+e(String(display(r,f)??''))+'</td>').join('')+'</tr>').join('')}</tbody></table>`;
   doc.querySelector('button').onclick=()=>preview.print();
  };
  find('[data-export]').onclick=()=>{
   const cell=v=>'"'+String(v??'').replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
   const csv=[fields,...matches.map(r=>fields.map(k=>key==='online'&&k==='NetSettlement'?r[k]??r.NetRevenue:r[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=key+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  paint();
 }
 function edit(op,row={}){
  const [label,,fields]=actions[op],id=identity[op];
  const lookups={BillNo:['supplierBills','BillNo','VendorName'],BankId:['banks','BankId','Name'],AssetId:['assets','AssetId','Name'],ChecklistId:['closeChecklist','ChecklistId','Item'],StatementItemId:['bankStatementItems','StatementItemId','Reference'],ReversalOf:['journals','JournalNo','Description'],JournalNo:['journals','JournalNo','Description']};
  function field(token,source=row){
    const k=token.replace('?',''),required=token.endsWith('?')?'':'required';
    const type=k.endsWith('Date')?'date':amounts.includes(k)||['Debit','Credit'].includes(k)?'number':'text';
    const current=source[k]??'';
    const opts=choices[op+'.'+k]||choices[k];
    const lookup=lookups[k]||(/Account$/.test(k)||k==='AccountCode'?['chart','Code','Name']:null);
    let input;
    if(opts||lookup){
      const options=opts?opts.map(v=>[v,v]):data[lookup[0]].filter(r=>k==='BillNo'?(op==='postBill'?r.Status==='Approved'&&r.AccountsReviewStatus==='Reviewed':['Posted','Part Paid'].includes(r.Status)):lookup[0]!=='journals'||r.Status==='Posted').map(r=>[r[lookup[1]],r[lookup[1]]+' · '+(r[lookup[2]]||'')+(k==='BillNo'?' · '+money(r.Amount-Number(r.PaidAmount||0)):'')]);
      input=`<select name="${k}" ${required}>${opts?'':'<option value="">Choose…</option>'}${options.map(([v,t])=>`<option value="${e(v)}" ${v===current?'selected':''}>${e(t)}</option>`).join('')}</select>`;
    }else input=`<input name="${k}" type="${type}" step="${type==='date'?1:0.01}" maxlength="500" ${required} value="${e(String(current))}">`;
    return `<label>${human(k)}${required?' *':''}${input}</label>`;
  }
  const parts=fields.split(' ').filter(Boolean);
  dialog.innerHTML=`<form><h3>${label} · ${e(data.branchId)}</h3>
    <div class="ledger-fields">${parts.filter(k=>!['Lines','Rows'].includes(k)).map(k=>field(k)).join('')}</div>
    ${parts.includes('Lines')?'<div data-lines></div><button type="button" data-add>Add line</button>':''}
    ${parts.includes('Rows')?'<label>Paste up to 500 rows from a spreadsheet, without headings. Use five tab-separated columns in this order — Date (YYYY-MM-DD), Reference, Description, Debit, Credit.<textarea rows="6" required name="Rows"></textarea></label>':''}
    ${op==='sync'?'<p>Check source transactions and post missing revenue entries to this branch.</p>':''}
    <p role="alert"></p><div class="ledger-buttons"><button>Review</button><button type="button" data-cancel>Cancel</button></div></form>`;
  const f=dialog.querySelector('form'),alert=f.querySelector('[role=alert]'),submit=f.querySelector('button:not([type])');
  const cancel=find('[data-cancel]');
  cancel.onclick=()=>dialog.close();
  dialog.oncancel=event=>{if(busy)event.preventDefault();};
  let reviewed='',last='',token='';
  function add(line={}){
   const item=document.createElement('div');item.className='ledger-line';
   item.innerHTML=field('AccountCode',line)+field('Description?',line)+field('Debit?',line)+field('Credit?',line)+'<button type="button" aria-label="Remove journal line">×</button>';
   item.querySelectorAll('[name]').forEach(el=>{el.name='line'+el.name;});
   item.querySelector('button').onclick=()=>item.remove();find('[data-lines]').append(item);
  }
  if(parts.includes('Lines')){
   (row.Lines||[{},{}]).forEach(add);find('[data-add]').onclick=()=>add();
  }
  f.oninput=()=>{reviewed='';submit.textContent='Review';alert.textContent='';};
  f.onsubmit=async event=>{
   event.preventDefault();if(busy)return;
   const payload={action:op,branch:data.branchId};
   if(id&&row[id])payload[id]=row[id];
   if(op==='journals'&&row.__updateTime)payload.RecordVersion=row.__updateTime;
   for(const k of parts)if(k!=='Lines')payload[k.replace('?','')]=f.elements.namedItem(k.replace('?','')).value.trim();
   if(parts.includes('Lines')){
    payload.Lines=[...f.querySelectorAll('.ledger-line')].map(item=>Object.fromEntries([...item.querySelectorAll('input,select')].map(el=>[el.name.slice(4),el.value||(['lineDebit','lineCredit'].includes(el.name)?'0':'')])));
    if(payload.Lines.length<2){alert.textContent='Add at least two journal lines.';return;}
   }
   if(payload.Rows){
    const rows=f.elements.Rows.value.split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split('\t'));
    if(rows.some(r=>r.length!==5)){alert.textContent='Each row needs five tab-separated columns.';return;}
    payload.Rows=rows.map(([Date,Reference,Description,Debit,Credit])=>({Date,Reference,Description,Debit:Debit||'0',Credit:Credit||'0'}));
   }
   const signature=JSON.stringify(payload);
   if(reviewed!==signature){
    reviewed=signature;submit.textContent='Confirm · '+label;
    alert.textContent='Check the details above before confirming for '+data.branchId+'.';return;
   }
   busy=true;f.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=true);
   try{
    if(signature!==last){last=signature;token=newIdempotencyKey();}
    let result;
    do{
     result=await request(payload,token);
     if(result.progress&&!result.progress.complete)payload.Cursor=result.progress.nextCursor;
     else if(op==='sync'&&result.complete===false){payload.Step=result.step;payload.RunId=result.runId;}
     else break;
     alert.textContent='Processed '+(payload.Cursor||result.processed)+' records…';
     token=newIdempotencyKey();
    }while(active());
    dialog.close();busy=false;await refresh(result.message||'Saved.');
   }catch(error){
    alert.textContent=error.message;busy=false;f.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=false);
   }
  };
  dialog.showModal();
 }
 refresh();
}
