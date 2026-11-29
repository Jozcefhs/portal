function unitSize(item,unit) {
  if (unit === 'yard') return 0.9144;
  if (unit === 'coil') return Number(item.CoilMetres);
  return 1;
}

export function remainingSaleLimit(item,line,unit) {
  const reserved = line ? line.Quantity * unitSize(item,line.Unit) : 0;
  const remaining = Math.max(0, Math.round((Number(item.AvailableQuantity || 0) - reserved) * 1e6));
  const size = unitSize(item,unit);
  const scaledSize = Math.round(size * 1e6);
  let limit = scaledSize > 0 ? remaining / scaledSize : 0;
  if (unit === 'piece' || unit === 'coil') limit = Math.floor(limit);
  return { remaining: remaining / 1e6, limit };
}

export async function mountSalesCounter(host,section,request,escape,money,print) {
  host.innerHTML=`<h2>${section==='restaurant'?'Catering sales':'Sales counter'}</h2>
    <div class="commerce-pos-layout sales-counter-layout"><section class="commerce-catalog" aria-label="Items for sale">
      <label class="commerce-search-label">Search items<input type="search" data-search placeholder="Item name or store location"></label>
      <div class="commerce-product-list" data-products></div><p data-catalogue-status role="status"></p>
      <button type="button" data-refresh>Refresh catalogue</button></section>
    <form data-sale class="commerce-cart workflow-form"><h3>Current sale</h3><ul data-cart></ul>
      <label>Customer<input name="customer" placeholder="Walk-in customer"></label><label>Payment method<select name="method"><option>Cash</option><option>Bank Transfer</option><option>POS / Card</option></select></label>
      <label data-payment-reference hidden>Bank or POS reference<input name="reference" maxlength="140" disabled></label>
      <button type="submit">Complete sale</button>
    </form></div><div data-receipt></div>
    ${section==='organizationStore'?`<details class="counter-drawer" aria-label="QR collections"><summary>Paid QR purchases awaiting collection <span data-order-count></span></summary>
      <label>Find buyer or receipt in loaded orders<input type="search" data-order-search></label>
      <button type="button" data-refresh-orders>Refresh purchases</button>
      <ul data-orders></ul><p data-orders-status role="status"></p>
      <button type="button" data-more-orders hidden>Load more purchases</button>
      <details><summary>Look up a receipt or payment reference</summary>
      <form data-lookup class="workflow-form"><label>Customer receipt number or payment reference<input name="reference" required></label><button>Find paid purchase</button></form></details>
      <div data-order></div></details>`:''}
    <details class="counter-drawer" data-cash><summary>My cash sales and remittance</summary>
      <form data-cash-form class="workflow-form"><label>From (WAT)<input name="from" type="date" required></label>
      <label>Through (WAT)<input name="to" type="date" required></label><button type="button" data-cash-refresh>Show cash totals</button>
      <output data-cash-totals aria-live="polite"></output><label>Cash handed to or deposit reference<input name="recipient" maxlength="120" required></label>
      <label>Amount handed over<input name="amount" type="number" min="0.01" step="0.01" required></label>
      <button data-remit disabled>Record cash handover</button></form></details>
    <p data-sale-status role="status" aria-live="polite"></p>`;
  const form=host.querySelector('[data-sale]'), fields=form.elements, cart=[], status=host.querySelector('[data-sale-status]');
  let stock=[], requestId=crypto.randomUUID(), lastSale, purchase, lookup='';
  const cashForm = host.querySelector('[data-cash-form]'), cash = cashForm.elements;
  const today = new Date(Date.now()+3600000).toISOString().slice(0,10);
  cash.from.value = cash.to.value = today;
  const remitButton = cashForm.querySelector('[data-remit]');
  let cashSnapshot;
  function clearCash() {
    cashSnapshot = null;
    remitButton.disabled = true;
    cashForm.querySelector('output').textContent = '';
    cash.amount.value = '';
  }
  cash.from.onchange = cash.to.onchange = clearCash;
  async function cashAction(action) {
    const from = cash.from.value, to = cash.to.value;
    const amount = Number(cash.amount.value);
    const snapshot = cashSnapshot;
    clearCash();
    const result = await request({action,from,to,amount,snapshot,recipient:cash.recipient.value.trim()});
    if (cash.from.value !== from || cash.to.value !== to) return;
    cashForm.querySelector('output').textContent = 'Cash sales ' + money(result.collected) + ' · Remitted ' + money(result.remitted) + ' · To remit ' + money(result.outstanding);
    cashSnapshot = result.snapshot;
    remitButton.disabled = !(result.outstanding > 0);
    if (result.handover) status.textContent = 'Cash handover recorded.';
  }
  host.querySelector('[data-cash]').ontoggle = event => {
    if (event.target.open) run(()=>cashAction('cashSummary'));
  };
  const locationText = item => item.StoreLocation ? ' · ' + escape(item.StoreLocation) : '';
  const products = host.querySelector('[data-products]'), search = host.querySelector('[data-search]');
  const catalogueStatus = host.querySelector('[data-catalogue-status]');
  function filterCards() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const card of products.children) {
      const item = stock[Number(card.dataset.product)];
      card.hidden = ![item.ItemName,item.StoreLocation].some(value => String(value || '').toLowerCase().includes(query));
      if (!card.hidden) matches++;
    }
    catalogueStatus.textContent = !stock.length ? 'No in-stock items with a selling price are available at this counter.'
      : matches ? '' : 'No items match your search.';
  }
  function productCard(item,index) {
    const name = escape(item.ItemName), cable = item.TradeMode === 'cable', serial = item.TradeMode === 'serial';
    return `<article class="commerce-product" data-product="${index}"><div><strong>${name}</strong>
      <small>${money(item.Price)} / ${cable ? 'metre' : escape(item.Unit)}</small>
      ${item.StoreLocation ? '<span>'+escape(item.StoreLocation)+'</span>' : ''}</div>
      <small data-remaining></small><label>Quantity<input data-quantity aria-label="Quantity for ${name}" type="number" min="${cable ? '0' : '1'}" step="${cable ? 'any' : '1'}" value="1"></label>
      ${cable ? '<label>Unit<select data-unit><option>metre</option><option>yard</option><option>coil</option></select></label>' : ''}
      ${serial ? '<label>Serial numbers<input data-serials placeholder="Separate with commas"></label>' : ''}
      <button type="button" data-add aria-label="Add ${name} to cart">Add to cart</button></article>`;
  }
  function updateLimit(card) {
    const item = stock[Number(card.dataset.product)];
    const line = cart.find(row => row.InventoryDocumentId === item.InventoryDocumentId);
    const unit = card.querySelector('[data-unit]')?.value || 'piece';
    const {remaining,limit} = remainingSaleLimit(item,line,unit);
    const input = card.querySelector('[data-quantity]');
    if (input.max === '0' && limit > 0 && input.value === '0') input.value = String(Math.min(1,limit));
    input.max = String(limit);
    if (Number(input.value) > limit) input.value = String(limit);
    card.querySelector('[data-add]').disabled = !(limit > 0);
    card.querySelector('[data-remaining]').textContent = remaining + ' ' + (item.TradeMode === 'cable' ? 'metre' : item.Unit) + ' remaining';
    return limit;
  }
  const updateLimits = () => { for (const card of products.children) updateLimit(card); };
  products.oninput = event => {
    if (event.target.matches('[data-quantity], [data-unit]')) updateLimit(event.target.closest('[data-product]'));
  };
  const loadStock=async()=>{
    catalogueStatus.textContent='Loading items…';
    try {
      stock=(await request({action:'catalogue'})).items;
      products.innerHTML=stock.map(productCard).join('');
      updateLimits();
      filterCards();
    } catch(error) {
      stock=[];products.replaceChildren();
      catalogueStatus.textContent='Could not load items. '+error.message;
    }
  };
  const drawCart=()=>{host.querySelector('[data-cart]').innerHTML=cart.map((l,i)=>'<li>'+escape(l.ItemName)+' × '+escape(l.Quantity)+' '+escape(l.Unit)+' <button type="button" data-remove="'+i+'">Remove</button></li>').join('');};
  const info=s=>'<p>'+escape(s.CustomerName)+' · '+escape(s.SaleNo)+' · '+money(s.Amount)+'</p><ul>'+s.Items.map(i=>'<li>'+escape(i.ItemName)+' × '+escape(i.SaleQuantity ?? i.Quantity)+' '+escape(i.SaleUnit || i.Unit || '')+locationText(i)+'</li>').join('')+'</ul>';
  const pendingOrders = new Map();
  let nextCursor = '';
  const orderSearch = host.querySelector('[data-order-search]');
  function drawOrders() {
    const query = orderSearch.value.trim().toLowerCase();
    host.querySelector('[data-order-count]').textContent = '(' + pendingOrders.size + (nextCursor ? '+' : '') + ')';
    const matches = [...pendingOrders.values()].filter(order =>
      [order.CustomerName,order.SaleNo].some(value => String(value || '').toLowerCase().includes(query)));
    host.querySelector('[data-orders]').innerHTML = matches.map(order => `<li>
      <strong>${escape(order.CustomerName)}</strong> · ${money(order.Amount)} · ${escape(String(order.PaidAt || '').slice(0,10))}
      · Receipt ending ${escape(order.SaleNo.slice(-6))}
      <button type="button" data-select-order="${escape(order.SaleNo)}">Select purchase</button></li>`).join('');
    host.querySelector('[data-orders-status]').textContent = matches.length ? '' : query ? 'No matching purchases on the loaded pages.'
      : nextCursor ? 'No purchases awaiting collection on the loaded pages.' : 'No paid QR purchases awaiting collection.';
    host.querySelector('[data-more-orders]').hidden = !nextCursor;
  }
  async function loadOrders(cursor = '') {
    const message = host.querySelector('[data-orders-status]');
    message.textContent = 'Loading paid purchases…';
    try {
      const result = await request({action:'listCollections',cursor});
      if (!cursor) pendingOrders.clear();
      result.orders.forEach(order => pendingOrders.set(order.SaleNo,order));
      nextCursor = result.nextCursor;
      drawOrders();
    } catch(error) { message.textContent = 'Could not load paid purchases. '+error.message; }
  }
  async function selectPurchase(reference) {
    purchase=null;lookup=reference;
    host.querySelector('[data-order]').replaceChildren();
    purchase=(await request({action:'lookup',Reference:reference})).sale;
    showPurchase();
    status.textContent=purchase.IssuedAt?'This order was already handed over.':'';
    host.querySelector('[data-buyer-confirmation]')?.focus();
  }
  function showPurchase() {
    host.querySelector('[data-order]').innerHTML = info(purchase)+(purchase.IssuedAt
      ? '<p>Already issued by '+escape(purchase.IssuedBy)+' · '+escape(purchase.IssuedAt)+'</p>'
      : purchase.RequiresCollectionPin ? `<form class="workflow-form" data-handover><label>Buyer’s four-digit collection PIN
          <input data-buyer-confirmation name="pin" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" required autocomplete="off"></label>
          <button>Confirm items handed over</button></form>`
      : `<form class="workflow-form" data-handover><label>Confirm the buyer
          <input data-buyer-confirmation name="buyer" required maxlength="240" autocomplete="off" aria-describedby="buyer-check-help"></label>
          <small id="buyer-check-help">Ask for the name on the order, customer ID if recorded, or the last six characters of the receipt or payment reference. For buyers with the same name, check the receipt.</small>
          <button>Confirm items handed over</button></form>`);
    if(purchase.IssuedAt) {pendingOrders.delete(purchase.SaleNo);drawOrders();}
  }
  async function run(task) {
    if(host.dataset.busy) return;
    host.dataset.busy='1';
    try {await task();} catch(e) {status.textContent=e.message;} finally {delete host.dataset.busy;}
  }
  search.oninput=filterCards;
  if(orderSearch) orderSearch.oninput=drawOrders;
  fields.method.onchange=()=>{
    const needsReference=fields.method.value!=='Cash';
    host.querySelector('[data-payment-reference]').hidden=!needsReference;
    fields.reference.required=needsReference;
    fields.reference.disabled=!needsReference;
  };
  host.querySelector('[data-lookup] input')?.addEventListener('input',()=>{purchase=null;host.querySelector('[data-order]').replaceChildren();});
  host.onclick=e=>{
    const b=e.target.closest('button');if(!b || b.type==='submit' && b.closest('form')) return;
    run(async()=>{
      if(b.hasAttribute('data-add')) {
        const card=b.closest('[data-product]'), item=stock[Number(card.dataset.product)];
        const quantity=card.querySelector('[data-quantity]'), qty=Number(quantity.value);
        if(item && qty > updateLimit(card)) throw Error('The quantity exceeds the remaining stock.');
        if(!item || !quantity.checkValidity() || !(qty>0)) throw Error('Enter a valid quantity.');
        const unit=card.querySelector('[data-unit]')?.value || 'piece';
        if(unit==='coil' && !Number.isSafeInteger(qty)) throw Error('Enter a whole number of coils.');
        const serials=(card.querySelector('[data-serials]')?.value || '').split(',').map(s=>s.trim()).filter(Boolean);
        if(item.TradeMode==='serial' && serials.length!==qty) throw Error('Enter one serial number per piece.');
        const line=cart.find(l=>l.InventoryDocumentId===item.InventoryDocumentId);
        if(line && line.Unit!==unit) throw Error('Remove the existing line before changing its unit.');
        const allSerials=[...(line?.Serials || []),...serials];
        if(new Set(allSerials.map(s=>s.toUpperCase())).size!==allSerials.length) throw Error('Each piece needs a distinct serial number.');
        if(line) {line.Quantity+=qty;line.Serials=allSerials;}
        else cart.push({...item,Quantity:qty,Unit:unit,Serials:serials});
        status.textContent='';drawCart();updateLimits();
      } else if(b.hasAttribute('data-remove')) {cart.splice(Number(b.dataset.remove),1);drawCart();updateLimits();}
      else if(b.hasAttribute('data-refresh')) await loadStock();
      else if(b.hasAttribute('data-print')) print(lastSale,b.dataset.print);
      else if(b.hasAttribute('data-cash-refresh')) await cashAction('cashSummary');
      else if(b.hasAttribute('data-refresh-orders')) await loadOrders();
      else if(b.hasAttribute('data-more-orders') && nextCursor) await loadOrders(nextCursor);
      else if(b.hasAttribute('data-select-order')) await selectPurchase(b.dataset.selectOrder);
    });
  };
  host.onsubmit=e=>{
    e.preventDefault();
    run(async()=>{
      if(e.target===form) {
        if(!cart.length) throw Error('Add an item first.');
        for (const line of cart) {
          const item = stock.find(row => row.InventoryDocumentId === line.InventoryDocumentId);
          if (!item || Math.round(line.Quantity * unitSize(item,line.Unit) * 1e6) > Math.round(item.AvailableQuantity * 1e6))
            throw Error('Stock has changed for ' + line.ItemName + '. Remove the line and select the available quantity.');
        }
        const r=await request({action:'sell',RequestId:requestId,Method:fields.method.value,CustomerName:fields.customer.value,Reference:fields.reference.disabled?'':fields.reference.value.trim(),
          Items:cart.map(({InventoryDocumentId,Quantity,Unit})=>({InventoryDocumentId,Quantity,Unit})),
          Serials:cart.map(l=>l.Serials),SpecialItems:cart.some(l=>l.TradeMode==='cable' || l.TradeMode==='serial')});
        lastSale=r.sale;requestId=crypto.randomUUID();cart.length=0;form.reset();fields.method.onchange();drawCart();
        host.querySelector('[data-receipt]').innerHTML='<details class="counter-drawer"><summary>Last receipt · '+money(lastSale.Amount)+'</summary>'+info(lastSale)+'<button type="button" data-print="standard">Print full receipt</button> <button type="button" data-print="pos">Print POS receipt (80 mm)</button></details>';
        clearCash();status.textContent='Sale recorded.';await loadStock();
      } else if(e.target===cashForm) {
        await cashAction('remitCash');
      } else if(e.target.hasAttribute('data-handover') && purchase) {
        const confirmation = purchase.RequiresCollectionPin ? {CollectionPin:e.target.elements.pin.value} : {BuyerConfirmation:e.target.elements.buyer.value.trim()};
        const r=await request({action:'issue',Reference:lookup,SaleNo:purchase.SaleNo,...confirmation});
        purchase=r.sale;showPurchase();status.textContent=r.alreadyIssued?'This order was already handed over.':'Handover recorded.';
      } else if(e.target.hasAttribute('data-lookup')) {
        await selectPurchase(e.target.elements.reference.value.trim());
      }
    });
  };
  await Promise.all([loadStock(), ...(orderSearch ? [loadOrders()] : [])]);
}
