export async function mountSalesCounter(host,section,request,escape,money,print) {
  host.innerHTML=`<h2>${section==='restaurant'?'Catering sales':'Sales counter'}</h2>
    <div class="commerce-pos-layout sales-counter-layout"><section class="commerce-catalog" aria-label="Items for sale">
      <label class="commerce-search-label">Search items<input type="search" data-search placeholder="Item name or store location"></label>
      <div class="commerce-product-list" data-products></div><p data-catalogue-status role="status"></p>
      <button type="button" data-refresh>Refresh catalogue</button></section>
    <form data-sale class="commerce-cart workflow-form"><h3>Current sale</h3><ul data-cart></ul>
      <label>Customer<input name="customer" placeholder="Walk-in customer"></label><label>Payment method<select name="method"><option>Cash</option><option>Bank Transfer</option></select></label>
      <label data-bank hidden>Bank payment reference<input name="reference"></label>
      <button type="submit">Complete sale</button>
    </form></div><div data-receipt></div>
    ${section==='organizationStore'?'<h3>Issue a paid QR order</h3><form data-lookup class="workflow-form"><label>Customer receipt number or payment reference<input name="reference" required></label><button>Find paid purchase</button></form><div data-order></div>':''}
    <p data-sale-status role="status" aria-live="polite"></p>`;
  const form=host.querySelector('[data-sale]'), fields=form.elements, cart=[], status=host.querySelector('[data-sale-status]');
  let stock=[], requestId=crypto.randomUUID(), lastSale, purchase, lookup='';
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
      <label>Quantity<input data-quantity aria-label="Quantity for ${name}" type="number" min="${cable ? '0' : '1'}" step="${cable ? 'any' : '1'}" value="1"></label>
      ${cable ? '<label>Unit<select data-unit><option>metre</option><option>yard</option><option>coil</option></select></label>' : ''}
      ${serial ? '<label>Serial numbers<input data-serials placeholder="Separate with commas"></label>' : ''}
      <button type="button" data-add aria-label="Add ${name} to cart">Add to cart</button></article>`;
  }
  const loadStock=async()=>{
    catalogueStatus.textContent='Loading items…';
    try {
      stock=(await request({action:'catalogue'})).items;
      products.innerHTML=stock.map(productCard).join('');
      filterCards();
    } catch(error) {
      stock=[];products.replaceChildren();
      catalogueStatus.textContent='Could not load items. '+error.message;
    }
  };
  const drawCart=()=>{host.querySelector('[data-cart]').innerHTML=cart.map((l,i)=>'<li>'+escape(l.ItemName)+' × '+escape(l.Quantity)+' '+escape(l.Unit)+' <button type="button" data-remove="'+i+'">Remove</button></li>').join('');};
  const info=s=>'<p>'+escape(s.CustomerName)+' · '+escape(s.SaleNo)+' · '+money(s.Amount)+'</p><ul>'+s.Items.map(i=>'<li>'+escape(i.ItemName)+' × '+escape(i.SaleQuantity ?? i.Quantity)+' '+escape(i.SaleUnit || i.Unit || '')+locationText(i)+'</li>').join('')+'</ul>';
  const showPurchase=()=>{host.querySelector('[data-order]').innerHTML=info(purchase)+(purchase.IssuedAt?'<p>Already issued by '+escape(purchase.IssuedBy)+' · '+escape(purchase.IssuedAt)+'</p>':'<button type="button" data-issue>Confirm items handed over</button>');};
  async function run(task) {
    if(host.dataset.busy) return;
    host.dataset.busy='1';
    try {await task();} catch(e) {status.textContent=e.message;} finally {delete host.dataset.busy;}
  }
  search.oninput=filterCards;
  fields.method.onchange=()=>{const bank=fields.method.value==='Bank Transfer';host.querySelector('[data-bank]').hidden=!bank;fields.reference.required=bank;};
  host.querySelector('[data-lookup] input')?.addEventListener('input',()=>{purchase=null;host.querySelector('[data-order]').replaceChildren();});
  host.onclick=e=>{
    const b=e.target.closest('button');if(!b || b.type==='submit' && b.closest('form')) return;
    run(async()=>{
      if(b.hasAttribute('data-add')) {
        const card=b.closest('[data-product]'), item=stock[Number(card.dataset.product)];
        const quantity=card.querySelector('[data-quantity]'), qty=Number(quantity.value);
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
        status.textContent='';drawCart();
      } else if(b.hasAttribute('data-remove')) {cart.splice(Number(b.dataset.remove),1);drawCart();}
      else if(b.hasAttribute('data-refresh')) await loadStock();
      else if(b.hasAttribute('data-print')) print(lastSale);
      else if(b.hasAttribute('data-issue') && purchase) {
        const r=await request({action:'issue',Reference:lookup,SaleNo:purchase.SaleNo});
        purchase=r.sale;showPurchase();status.textContent=r.alreadyIssued?'This order was already handed over.':'Handover recorded.';
      }
    });
  };
  host.onsubmit=e=>{
    e.preventDefault();
    run(async()=>{
      if(e.target===form) {
        if(!cart.length) throw Error('Add an item first.');
        const r=await request({action:'sell',RequestId:requestId,Method:fields.method.value,CustomerName:fields.customer.value,Reference:fields.reference.value,
          Items:cart.map(({InventoryDocumentId,Quantity,Unit})=>({InventoryDocumentId,Quantity,Unit})),
          Serials:cart.map(l=>l.Serials),SpecialItems:cart.some(l=>l.TradeMode==='cable' || l.TradeMode==='serial')});
        lastSale=r.sale;requestId=crypto.randomUUID();cart.length=0;form.reset();fields.method.onchange();drawCart();
        host.querySelector('[data-receipt]').innerHTML=info(lastSale)+'<button type="button" data-print>Print receipt</button>';
        status.textContent='Sale recorded.';await loadStock();
      } else {
        lookup=e.target.elements.reference.value.trim();purchase=null;host.querySelector('[data-order]').replaceChildren();
        const r=await request({action:'lookup',Reference:lookup});purchase=r.sale;showPurchase();
        status.textContent=purchase.IssuedAt?'This order was already handed over.':'Check the items against the customer’s receipt before handing them over.';
      }
    });
  };
  await loadStock();
}
