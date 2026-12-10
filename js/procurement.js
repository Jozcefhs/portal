/* Procurement uses authoritative, branch-scoped stock; vendor stock never enters this workflow. */
(function (global) {
  'use strict';
  const clean = value => String(value ?? '').trim();
  const esc = value => clean(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const number = value => new Intl.NumberFormat('en-NG', { maximumFractionDigits: 3 }).format(Number(value || 0));
  const money = value => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(Number(value || 0));
  const date = value => global.DynamaxTime?.formatDateTime(value) || clean(value).replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  const option = (value, label, chosen = '') => `<option value="${esc(value)}"${clean(value) === clean(chosen) ? ' selected' : ''}>${esc(label)}</option>`;
  const input = (name, label, value = '', type = 'text', extra = '') => `<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const state = value => `<span class="procurement-state">${esc(clean(value).replaceAll('_', ' ') || '—')}</span>`;
  const notes = (label = 'Reason / notes', required = true) => `<label class="procurement-full">${esc(label)}<textarea name="Notes" maxlength="2000" ${required ? 'required' : ''}></textarea></label>`;
  const isVendorItem = row => !!clean(row.VendorId) || /vendor/i.test(clean(row.OwnershipType || row.OwnerType));
  const key = row => clean(row.ItemId || row.ProcurementItemId || row.__id);
  const itemName = row => clean(row.ItemName || row.Name || row.Title || key(row));
  const requestKey = row => clean(row.RequisitionId || row.RequestId || row.__id);
  const transferKey = row => clean(row.TransferId || row.__id);
  const purchaseKey = row => clean(row.PurchaseId || row.__id);
  const statusKey = row => clean(row.Status).toUpperCase().replaceAll(' ', '_');
  function numeric(value, label, zero = false) {
    const result = Number(value);
    if (!clean(value) || !Number.isFinite(result) || (zero ? result < 0 : result <= 0) || result > 1000000000) throw new Error(`${label} must be ${zero ? 'zero or ' : ''}a positive number no greater than 1,000,000,000.`);
    return result;
  }
  function lineValues(rows, withCost = false, departmentTargets = false) {
    if (!rows.length) throw new Error('Add at least one item.');
    const seen = new Set();
    return rows.map(row => {
      const ItemId = clean(row.ItemId);
      if (!ItemId || seen.has(ItemId)) throw new Error('Choose each item once; combine repeated quantities into one line.');
      seen.add(ItemId);
      if (departmentTargets && !clean(row.InventoryId)) throw new Error('Choose the matching department stock record for every requested item.');
      return { ItemId, Quantity: numeric(row.Quantity, 'Quantity'), ...(departmentTargets ? { InventoryId: clean(row.InventoryId) } : {}), ...(withCost ? { UnitCost: numeric(row.UnitCost, 'Unit cost', true) } : {}) };
    });
  }
  function filterRows(rows, query) {
    const text = clean(query).toLowerCase();
    return !text ? rows : rows.filter(row => JSON.stringify(row).toLowerCase().includes(text));
  }
  function table(headers, rows, renderRow, empty) {
    if (!rows.length) return `<p class="procurement-empty">${esc(empty)}</p>`;
    const columns = headers.map(header => typeof header === 'string' ? { label: header } : header);
    return `<div class="procurement-table-wrap" tabindex="0" role="region" aria-label="${esc(columns.map(column => column.label).join(', '))}"><table class="procurement-table procurement-table-compact"><thead><tr>${columns.map(column => `<th scope="col"${column.numeric ? ` class="procurement-number${column.quantity ? ' procurement-quantity' : ''}"` : ''}>${esc(column.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(renderRow).join('')}</tbody></table></div>`;
  }
  let mounted;
  function mount(root, options) {
    mounted?.destroy();
    let data = {}, tab = 'requests', query = '', schoolSection = '', disposed = false, busy = false, dialog = null, notice = '';
    let branchData = { requests: [], items: [] };
    const stockSelection = new Set();
    // The API's atomic write limit is per request, not a selection limit.
    const assignmentBatchSize = 20;
    const controllers = new Set();
    const cap = () => data.capabilities || {};
    const isSchool = () => data.scope?.OrganisationEdition === 'school';
    const sectionSuffix = () => isSchool() ? ` · School section: ${esc(schoolSection || 'All')}` : '';
    const writable = () => !options.readOnly && data.readOnly !== true;
    const can = name => writable() && cap()[name] === true;
    const items = () => (data.items || []).filter(row => !isVendorItem(row));
    const departments = () => data.departments || [];
    const departmentId = row => clean(row.Key || row.Section || row.DepartmentId || row.key);
    const departmentName = value => clean(departments().find(row => departmentId(row) === value)?.Name || departments().find(row => departmentId(row) === value)?.Label || value);
    const feedback = (message, error = false) => {
      const target = root.querySelector('[data-proc-status]');
      if (target) { target.textContent = message; target.classList.toggle('error', error); }
    };
    function destroy() {
      disposed = true;
      controllers.forEach(controller => controller.abort());
      controllers.clear();
      dialog?.remove();
      dialog = null;
      root.removeEventListener('click', click);
      root.removeEventListener('input', search);
      root.removeEventListener('change', changeScope);
    }
    mounted = { destroy };
    async function call(action, payload = {}, form = null, state = form?.dataset) {
      if (busy || disposed) return null;
      const progress = form?.querySelector('[role="status"]');
      if (form && state === form.dataset && !form.reportValidity()) return null;
      const serialized = JSON.stringify(payload);
      if (state?.uncertain && state.payload !== serialized) {
        progress.textContent = 'The previous response was not received. Refresh this workspace and check its records before changing or resubmitting these entries.';
        return null;
      }
      const readOnlyAction = ['list', 'lookupinventory', 'records', 'recorddetail', 'previewitemimport', 'branchstocklist'].includes(action);
      if (!readOnlyAction) {
        const RequestId = state ? (state.requestId ||= global.crypto.randomUUID()) : global.crypto.randomUUID();
        payload = { ...payload, RequestId };
        if (state) state.payload = serialized;
      }
      busy = true;
      const controls = [...(form || root).querySelectorAll('button, input, select, textarea')].map(control => [control, control.disabled]);
      controls.forEach(([control]) => { control.disabled = true; });
      if (progress) progress.textContent = action === 'previewitemimport' ? (form?.dataset.savingMessage || 'Checking every row against existing records…') : readOnlyAction ? 'Finding records…' : form?.dataset.savingMessage || 'Saving…';
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(() => controller.abort(), 45000);
      try {
        const result = await options.request(action, payload, controller.signal);
        if (disposed) return null;
        if (state) { delete state.uncertain; delete state.requestId; }
        return result;
      } catch (error) {
        if (disposed) return null;
        const uncertain = !error.responseReceived && !readOnlyAction;
        if (state) {
          if (uncertain) state.uncertain = 'yes';
          else { delete state.requestId; delete state.uncertain; }
        }
        const message = `${error.name === 'AbortError' ? 'The request timed out.' : error.message || 'Procurement request failed.'}${uncertain ? ' The server may have saved it. Retry unchanged entries, or refresh and check the records first.' : ''}`;
        if (progress) progress.textContent = message; else feedback(message, true);
        return null;
      } finally {
        clearTimeout(timer); controllers.delete(controller); busy = false;
        controls.forEach(([control, disabled]) => { if (control.isConnected) control.disabled = disabled; });
      }
    }
    async function reload(requestedSchoolSection = schoolSection) {
      const result = await call('list', requestedSchoolSection ? { SchoolSection: requestedSchoolSection } : {});
      if (!result || disposed) return false;
      data = result;
      if (tab === 'branchstock' && !await loadBranchStock()) return false;
      schoolSection = clean(data.schoolSection || requestedSchoolSection || (data.schoolSections || [])[0]);
      stockSelection.clear();
      draw();
      return true;
    }
    const itemOptions = selected => option('', 'Choose an organisation-owned item', selected) + items().map(row => option(key(row), `${itemName(row)} · ${row.Unit || 'units'} · ${number(row.Quantity)} central`, selected)).join('');
    const departmentSelect = (value = '') => `<label>Receiving department<select name="Department" required>${option('', 'Choose department', value)}${departments().map(row => option(departmentId(row), row.Name || row.Label || departmentId(row), value)).join('')}</select></label>`;
    const overrideField = () => can('canOverride') ? input('OverrideReason', 'Exceptional self-approval / self-receipt reason (only if needed)', '', 'text', 'maxlength="1000"') : '';
    const lineSummary = row => (row.Lines || []).map(line => `${esc(line.ItemName || items().find(item => key(item) === line.ItemId)?.ItemName || line.ItemId)} × <span class="procurement-number">${number(line.Quantity)}</span>${line.DepartmentItemName ? `<small>Department item: ${esc(line.DepartmentItemName)}</small>` : ''}`).join('<br>');
    function actions(buttons) { return `<div class="procurement-actions">${buttons.join('')}</div>`; }
    const button = (action, id, label) => `<button type="button" data-proc-action="${esc(action)}" data-id="${esc(id)}">${esc(label)}</button>`;
    function syncStockSelection() {
      const count = root.querySelector('[data-proc-stock-selection-count]');
      if (count) count.textContent = `${stockSelection.size} items selected. Selections are kept while searching.`;
      root.querySelectorAll('[data-proc-stock-item]').forEach(input => {
        input.checked = stockSelection.has(input.dataset.procStockItem);
        input.disabled = busy || !can('canManage');
      });
      const assign = root.querySelector('[data-proc-action="assignitems"]'), clear = root.querySelector('[data-proc-action="clearstockselection"]');
      if (assign) assign.disabled = busy || !stockSelection.size || !departments().length;
      if (clear) clear.disabled = busy || !stockSelection.size;
    }
    async function loadBranchStock() {
      const response = await call('branchstocklist');
      if (response) branchData = response;
      return Boolean(response);
    }
    function drawBody() {
      let rows, html, headers;
      if (tab === 'branchstock') {
        const main = data.scope.BranchId === 'main';
        rows = filterRows(branchData.requests, query);
        html = (!main && can('canRequest') ? button('requestbranchstock', '', 'Request from Main Branch') : '') +
          table(['Branch', 'Item', 'Quantity', 'Status', 'Action'], rows, row => {
            const controls = [];
            if (can('canManage') && main && row.Status === 'PENDING') controls.push(button('dispatchbranchstock', row.RequisitionId, 'Approve & dispatch'), button('declinebranchstock', row.RequisitionId, 'Decline'));
            if (can('canManage') && !main && row.Status === 'DISPATCHED') controls.push(button('receivebranchstock', row.RequisitionId, 'Confirm receipt'));
            return `<tr><td>${esc(row.BranchId)}</td><td>${esc(row.ItemName)}<small>${esc(row.Notes)}</small></td><td>${number(row.Quantity)} ${esc(row.Unit)}</td><td>${state(row.Status)}</td><td>${actions(controls)}</td></tr>`;
          }, 'No branch requests match.');
      } else if (tab === 'settings') {
        root.querySelector('[data-proc-count]').textContent = '';
        root.querySelector('[data-proc-body]').innerHTML = `<h3>Central procurement control</h3><p class="procurement-section-note">${data.settings?.Enabled === true ? 'Enabled: organisation-owned stock additions must go through Procurement.' : 'Not enabled: existing department stock controls remain available.'} Existing quantities and historical records are preserved. Vendor-owned stock remains separate. Once an item is linked to Procurement, its direct quantity and unit edits remain protected even if this branch setting is later disabled.</p>${can('canConfigure') ? button('settings', '', 'Configure this branch') : ''}`;
        return;
      } else if (tab === 'stock') {
        rows = filterRows(items(), query);
        headers = [...(can('canManage') ? ['Select'] : []), 'Item', 'Unit', { label: 'Central stock', numeric: true, quantity: true }, ...(data.scope?.OrganisationEdition === 'organization' ? [{ label: 'Cost price', numeric: true }] : []), { label: 'Selling price', numeric: true }, { label: 'Reorder level', numeric: true, quantity: true }, 'Action'];
        html = (can('canManage') ? `<div class="procurement-bulk-toolbar"><span data-proc-stock-selection-count aria-live="polite">${stockSelection.size} items selected. Selections are kept while searching.</span><div class="procurement-actions">${button('selectstockmatches', '', 'Select all matches')}${button('clearstockselection', '', 'Clear selection')}${button('assignitems', '', 'Assign departments')}</div></div>` : '')
          + table(headers, rows, row => `<tr>${can('canManage') ? `<td class="procurement-select-cell"><label><input type="checkbox" data-proc-stock-item="${esc(key(row))}" aria-label="Select ${esc(itemName(row))}"${stockSelection.has(key(row)) ? ' checked' : ''}></label></td>` : ''}<td><strong>${esc(itemName(row))}</strong><small>${esc(row.ItemCode || key(row))}${row.Category ? ` · ${esc(row.Category)}` : ''}</small></td><td>${esc(row.Unit)}</td><td class="procurement-number procurement-quantity">${number(row.Quantity)}</td>${data.scope?.OrganisationEdition === 'organization' ? '<td class="procurement-number">' + ((row.InventoryUnitCost ?? row.OpeningUnitCost) == null ? '—' : money(row.InventoryUnitCost ?? row.OpeningUnitCost)) + '</td>' : ''}<td class="procurement-number">${row.SellingPrice == null ? '—' : money(row.SellingPrice)}</td><td class="procurement-number procurement-quantity">${number(row.ReorderLevel)}</td><td>${can('canManage') ? button('edititem', key(row), 'Edit item') : ''}</td></tr>`, 'No central items match. Procurement can add an organisation-owned item to begin.');
      } else if (tab === 'purchases') {
        rows = filterRows(data.purchases || [], query);
        headers = ['Purchase / supplier', 'Items', { label: 'Amount', numeric: true }, 'Status', 'Action'];
        html = table(headers, rows, row => `<tr><td><strong>${esc(row.SupplierName)}</strong><small>${esc(purchaseKey(row))} · ${esc(row.Reference || '')}</small><small>${esc(date(row.CreatedAt))}</small></td><td>${lineSummary(row)}</td><td class="procurement-number">${money(row.TotalAmount ?? row.Amount)}</td><td>${state(row.Status)}</td><td>${actions([button('viewpurchase', purchaseKey(row), 'Details'), ...(can('canApprove') && statusKey(row) === 'PENDING' ? [button('reviewpurchase', purchaseKey(row), 'Review')] : []), ...(can('canManage') && ['APPROVED', 'PARTIALLY_RECEIVED'].includes(statusKey(row)) ? [button('receivepurchase', purchaseKey(row), 'Receive stock')] : [])])}</td></tr>`, 'No purchases match these filters.');
      } else if (tab === 'transfers') {
        rows = filterRows(data.transfers || [], query);
        headers = ['Transfer / department', 'Items', 'Status', 'Action'];
        html = table(headers, rows, row => `<tr><td><strong>${esc(departmentName(row.Department))}</strong><small>${esc(transferKey(row))}${isSchool() && row.SchoolSection ? ' · ' + esc(row.SchoolSection) : ''}</small><small>${esc(date(row.CreatedAt))}</small></td><td>${lineSummary(row)}${(row.Lines || []).map(line => `<small>${esc(line.ItemName || line.ItemId)}: ${number(line.ReceivedQuantity)} received / ${number(line.Quantity)} issued${Number(line.ReturnedQuantity) ? ` / ${number(line.ReturnedQuantity)} returned centrally` : ''}</small>`).join('')}</td><td>${state(row.Status)}</td><td>${actions([button('viewtransfer', transferKey(row), 'Details'), ...(can('canReceive') && row.CanReceive === true && ['IN_TRANSIT', 'PARTIALLY_RECEIVED', 'DISCREPANCY'].includes(statusKey(row)) ? [button('confirmreceipt', transferKey(row), 'Confirm receipt')] : []), ...(can('canManage') && (row.Lines || []).some(line => Number(line.Quantity) > Number(line.ReceivedQuantity || 0) + Number(line.ReturnedQuantity || 0)) ? [button('returntransfer', transferKey(row), 'Receive back')] : [])])}</td></tr>`, 'No transfers match. Issued stock stays in transit until the receiving department confirms delivery.');
      } else if (tab === 'departments') {
        rows = filterRows((data.departmentInventory || []).filter(row => !isVendorItem(row)), query);
        headers = ['Department / item', 'Unit', { label: 'Available stock', numeric: true, quantity: true }, { label: 'Reorder level', numeric: true, quantity: true }];
        html = table(headers, rows, row => `<tr><td><strong>${esc(itemName(row))}</strong><small>${esc(departmentName(row.Department || row.Section))} · ${esc(row.InventoryId || row.__id)}</small></td><td>${esc(row.Unit)}</td><td class="procurement-number procurement-quantity">${number(row.Quantity)}</td><td class="procurement-number procurement-quantity">${number(row.ReorderLevel)}</td></tr>`, 'No organisation-owned department stock is listed. Existing vendor-owned products remain in their separate inventory.');
      } else {
        rows = filterRows(data.requests || [], query);
        headers = ['Request / department', 'Items', 'Status', 'Action'];
        html = table(headers, rows, row => `<tr><td><strong>${esc(departmentName(row.Department))}</strong><small>${esc(requestKey(row))} · ${esc(row.RequestedBy || row.CreatedBy)}</small><small>${esc(date(row.CreatedAt))}</small></td><td>${lineSummary(row)}</td><td>${state(row.Status)}</td><td>${actions([button('viewrequest', requestKey(row), 'Details'), ...(can('canReviewRequests') && statusKey(row) === 'PENDING' ? [button('reviewrequest', requestKey(row), 'Review')] : []), ...(can('canManage') && ['APPROVED', 'PARTIALLY_ISSUED'].includes(statusKey(row)) ? [button('issue', requestKey(row), 'Issue stock')] : [])])}</td></tr>`, 'No supply requests match. Departments can request replenishment from the central stock catalogue.');
      }
      const total = tab === 'branchstock' ? branchData.requests.length : tab === 'stock' ? items().length : tab === 'purchases' ? (data.purchases || []).length : tab === 'transfers' ? (data.transfers || []).length : tab === 'departments' ? (data.departmentInventory || []).filter(row => !isVendorItem(row)).length : (data.requests || []).length;
      const paging = data.paging?.[tab];
      root.querySelector('[data-proc-count]').textContent = paging
        ? `${rows.length} of ${total} loaded ${paging.mode === 'history' ? 'history' : 'active'} records shown. ${paging.hasMore ? 'More records are available.' : 'End of this record list.'} Search covers loaded records only.`
        : `${rows.length} of ${total} records shown`;
      root.querySelector('[data-proc-body]').innerHTML = `${html}${paging?.hasMore ? `<div class="procurement-pagination">${button('more', '', 'Load more records')}</div>` : ''}`;
      if (tab === 'stock') syncStockSelection();
    }
    function draw() {
      if (disposed) return;
      const tabs = [['requests', 'Supply requests'], ...((cap().canRequest || cap().canManage) ? [['branchstock', 'Branch stock requests']] : []), ['stock', 'Central stock'], ...(cap().canManage || cap().canApprove ? [['purchases', 'Purchases']] : []), ['transfers', 'Deliveries & receipts'], ['departments', 'Department balances'], ...(cap().canConfigure ? [['settings', 'Branch control']] : [])];
      if (!tabs.some(([id]) => id === tab)) tab = 'requests';
      const inTransit = (data.transfers || []).filter(row => ['IN_TRANSIT', 'PARTIALLY_RECEIVED', 'DISCREPANCY'].includes(statusKey(row))).length;
      root.innerHTML = `<section class="procurement-workspace"><header class="procurement-heading"><div><h2>Procurement</h2><p>Purchase centrally, issue supplies and confirm department receipts.</p></div>${options.openStorekeeping ? '<button type="button" data-proc-action="storekeeping">Storekeeping</button>' : ''}<button type="button" data-proc-action="refresh">Refresh</button></header>
        <p class="procurement-notice" data-proc-status role="status" aria-live="polite">${esc(notice)}</p>
        ${!writable() ? '<p class="procurement-notice">Read-only access: purchasing and stock changes are unavailable.</p>' : ''}
        ${isSchool() && (data.schoolSections || []).length > 1 ? `<div class="procurement-toolbar"><label>School section<select data-proc-school-section>${data.schoolSections.map(value => option(value, value, schoolSection)).join('')}</select></label></div>` : ''}
        <div class="procurement-metrics">${[['Central items', items().length], ['Pending requests loaded', (data.requests || []).filter(row => statusKey(row) === 'PENDING').length], ['Awaiting confirmation loaded', inTransit], ['Low central stock', items().filter(row => Number(row.ReorderLevel) > 0 && Number(row.Quantity || 0) <= Number(row.ReorderLevel)).length]].map(([label, value]) => `<div class="procurement-metric"><span>${esc(label)}</span><strong>${number(value)}</strong></div>`).join('')}</div>
        <nav class="procurement-tabs" role="tablist" aria-label="Procurement workspaces">${tabs.map(([id, label]) => `<button type="button" role="tab" id="proc-tab-${id}" data-proc-tab="${id}" aria-selected="${id === tab}" aria-controls="procurement-content">${esc(label)}</button>`).join('')}</nav>
        <div class="procurement-toolbar"><label>Search <input type="search" data-proc-search value="${esc(query)}" placeholder="Item, department, reference or status" autocomplete="off"></label><div class="procurement-actions">${['stock', 'departments'].includes(tab) && can('canManage') ? button('batchitems', '', 'Batch upload items') : ''}${tab === 'stock' && can('canManage') ? button('newitem', '', 'Add central item') : ''}${tab === 'requests' && can('canRequest') ? button('newrequest', '', 'Request supplies') : ''}${tab === 'purchases' && can('canManage') ? button('newpurchase', '', 'New purchase') : ''}${tab === 'departments' && (can('canRequest') || can('canManage')) ? button('lookupinventory', '', 'Find older department item') : ''}${tab === 'departments' && can('canManage') ? button('newdestination', '', 'Add department item') : ''}</div></div>
        ${['requests', 'purchases', 'transfers'].includes(tab) ? `<label class="procurement-record-view">Record view<select data-proc-record-mode>${option('active', 'Active work', data.paging?.[tab]?.mode || 'active')}${option('history', 'All records (history)', data.paging?.[tab]?.mode || 'active')}</select></label>` : ''}
        ${!departments().length ? '<p class="procurement-notice">No inventory department is enabled for this account and plan. Procurement covers central purchasing; enable the relevant inventory module and grant department access before requesting or receiving supplies.</p>' : ''}
        <p class="procurement-count" data-proc-count aria-live="polite"></p><div id="procurement-content" role="tabpanel" aria-labelledby="proc-tab-${esc(tab)}" data-proc-body></div>
        <p class="procurement-section-note">${tab === 'departments' ? 'These are the existing departmental balances. Older records without a branch tag are not listed until you find them by exact name or record ID. Sales, dispensing and other stock-out operations continue to reduce balances in their own modules. ' : ''}Vendor-owned stock is excluded. Confirming a receipt increases the department balance only; it does not deduct the central stock a second time.</p>
      </section>`;
      drawBody();
    }
    function search(event) {
      if (!event.target.matches('[data-proc-search]')) return;
      query = event.target.value;
      drawBody();
    }
    async function changeScope(event) {
      if (event.target.matches('[data-proc-stock-item]')) {
        const itemId = event.target.dataset.procStockItem;
        if (busy || !can('canManage') || !items().some(row => key(row) === itemId)) { syncStockSelection(); return; }
        if (!event.target.checked) stockSelection.delete(itemId);
        else stockSelection.add(itemId);
        syncStockSelection(); return;
      }
      if (event.target.matches('[data-proc-record-mode]')) {
        if (busy) return;
        const previous = data.paging?.[tab]?.mode || 'active';
        if (!await loadRecords(tab, event.target.value)) event.target.value = previous;
        return;
      }
      if (!event.target.matches('[data-proc-school-section]') || busy) return;
      const previousQuery = query;
      query = '';
      if (!await reload(event.target.value)) {
        // Keep the label, visible records and subsequent forms in the last
        // successfully loaded section if the new section could not be read.
        event.target.value = schoolSection;
        query = previousQuery;
      }
    }
    async function loadRecords(kind, mode, append = false) {
      const page = data.paging?.[kind];
      const result = await call('records', { Kind: kind, Mode: mode, SchoolSection: schoolSection || 'All',
        ...(append && page?.nextCursor ? { Cursor: page.nextCursor } : {}) });
      if (!result || disposed) return false;
      const identify = kind === 'requests' ? requestKey : kind === 'purchases' ? purchaseKey : transferKey;
      const merged = new Map((append ? data[kind] || [] : []).map(row => [identify(row), row]));
      (result.records || []).forEach(row => merged.set(identify(row), row));
      data = { ...data, [kind]: [...merged.values()], paging: { ...data.paging, [kind]: result.paging } };
      if (!append) query = '';
      draw();
      return true;
    }
    async function loadDetail(kind, recordId, title) {
      const result = await call('recorddetail', { Kind: kind, RecordId: recordId, SchoolSection: schoolSection || 'All' });
      if (result?.record) detailDialog(result.record, title);
    }
    function openDialog(title, contents, save, label = 'Save') {
      if (disposed || busy) return;
      dialog?.remove();
      const modal = document.createElement('dialog');
      dialog = modal;
      modal.className = 'procurement-dialog';
      modal.setAttribute('aria-labelledby', 'procurement-dialog-title');
      modal.innerHTML = `<header class="procurement-heading"><h3 id="procurement-dialog-title">${esc(title)}</h3><button type="button" data-proc-close aria-label="Close dialog">×</button></header><form class="procurement-form" autocomplete="off">${contents}<p class="procurement-notice procurement-full" role="status" aria-live="polite"></p><div class="procurement-actions procurement-full"><button type="button" class="secondary" data-proc-close>Close</button>${save ? `<button type="submit">${esc(label)}</button>` : ''}</div></form>`;
      document.body.append(modal);
      const close = () => { if (!busy) { modal.close(); modal.remove(); if (dialog === modal) dialog = null; } };
      modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
      modal.querySelectorAll('[data-proc-close]').forEach(element => element.addEventListener('click', close));
      modal.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!save || busy || !form.reportValidity()) return;
        try { await save(Object.fromEntries(new FormData(form)), form); }
        catch (error) { form.querySelector('[role="status"]').textContent = error.message; void global.DynamaxStaffActionFeedback?.report(error.message, 'bad'); }
      });
      modal.showModal();
      return modal.querySelector('form');
    }
    async function save(action, payload, form) {
      const result = await call(action, payload, form);
      if (!result) return;
      dialog?.close(); dialog?.remove(); dialog = null;
      notice = result.message || 'Procurement records updated.';
      await reload();
    }
    const matchingTargets = (central, department) => (data.departmentInventory || []).filter(row => !isVendorItem(row)
      && clean(row.Department || row.Section) === department
      && (!schoolSection || clean(row.SchoolSection || 'All') === schoolSection)
      && central && clean(row.Unit || 'pcs').toLowerCase() === clean(central.Unit || 'pcs').toLowerCase()
      && (!clean(row.ProcurementItemId) || clean(row.ProcurementItemId) === key(central)));
    const itemPickerFields = (withCost = false) => `<fieldset class="procurement-item-picker procurement-full"><legend>Choose items</legend><label>Find items<input type="search" data-proc-pick-search placeholder="Search by item name, code or unit" autocomplete="off"></label><div class="procurement-picker-tools"><span data-proc-pick-count aria-live="polite"></span><div class="procurement-actions"><button type="button" class="secondary" data-proc-pick-all>Select all matches</button><button type="button" class="secondary" data-proc-pick-clear>Clear selection</button></div></div><div class="procurement-item-choices" data-proc-choices></div><p class="procurement-section-note" data-proc-pick-status aria-live="polite"></p></fieldset>
      <h4 class="procurement-picked-heading procurement-full">Selected items — quantities and ${withCost ? 'unit costs' : 'destinations'}</h4><p class="procurement-section-note procurement-full" data-proc-pick-empty>Tick items above to add them to this ${withCost ? 'purchase' : 'request'}.</p><div class="procurement-lines procurement-full" data-proc-lines></div>`;
    function itemPicker(form, withCost = false) {
      const kind = withCost ? 'purchase' : 'request';
      form.className = 'procurement-form procurement-request-form';
      dialog.className = 'procurement-dialog procurement-request-dialog';
      const catalog = [...new Map(items().filter(row => key(row)).map(row => [key(row), row])).values()]
        .sort((a, b) => itemName(a).localeCompare(itemName(b), undefined, { sensitivity: 'base', numeric: true }));
      const selected = new Map(), drafts = new Map();
      const searchInput = form.querySelector('[data-proc-pick-search]'), choices = form.querySelector('[data-proc-choices]');
      const count = form.querySelector('[data-proc-pick-count]'), status = form.querySelector('[data-proc-pick-status]');
      const selectMatches = form.querySelector('[data-proc-pick-all]'), clearSelection = form.querySelector('[data-proc-pick-clear]');
      const holder = form.querySelector('[data-proc-lines]'), empty = form.querySelector('[data-proc-pick-empty]');
      const prepare = !withCost && form.querySelector('[data-prepare-destinations]');
      const setupStates = new Map();
      const unresolved = () => [...selected].filter(([, node]) => !node.querySelector('[data-line-inventory]').value);
      const matches = () => {
        const query = clean(searchInput.value).toLowerCase();
        return catalog.filter(row => !query || [itemName(row), row.ItemCode, row.Unit].map(clean).join(' ').toLowerCase().includes(query));
      };
      function sync() {
        const shown = matches();
        count.textContent = `${selected.size} items selected · ${shown.length} matching items`;
        choices.querySelectorAll('[data-proc-pick-item]').forEach(input => {
          input.checked = selected.has(input.dataset.procPickItem);
          input.disabled = false;
        });
        selectMatches.disabled = !shown.length || shown.every(row => selected.has(key(row)));
        clearSelection.disabled = !selected.size;
        empty.hidden = selected.size > 0;
        if (!withCost) {
          const missing = unresolved();
          if (prepare) prepare.hidden = !can('canManage') || !form.elements.Department.value || !missing.length;
          form.querySelector('button[type="submit"]').disabled = !!form.elements.Department.value && missing.some(([, node]) => node.querySelector('[data-line-inventory]').disabled);
        }
      }
      function showChoices() {
        const rows = matches();
        choices.innerHTML = rows.length ? rows.map(row => `<label class="procurement-pick-choice"><input type="checkbox" data-proc-pick-item="${esc(key(row))}" aria-label="Select ${esc(itemName(row))}"><span><strong>${esc(itemName(row))}</strong><small>${row.ItemCode ? `${esc(row.ItemCode)} · ` : ''}${esc(row.Unit || 'units')} · ${number(row.Quantity)} available centrally</small></span></label>`).join('')
          : '<p class="procurement-section-note">No matching organisation-owned items.</p>';
        sync();
      }
      function targets(node, item, chosen = '') {
        const target = node.querySelector('[data-line-inventory]'), department = form.elements.Department.value;
        const rows = matchingTargets(item, department);
        const linked = rows.filter(row => clean(row.ProcurementItemId) === key(item));
        const selectedId = rows.some(row => clean(row.InventoryId || row.__id) === chosen) ? chosen
          : linked.length === 1 ? clean(linked[0].InventoryId || linked[0].__id) : '';
        target.innerHTML = option('', !department ? 'Choose receiving department first' : rows.length ? 'Choose matching department item' : 'No matching department stock record')
          + rows.map(row => option(row.InventoryId || row.__id, `${itemName(row)} · ${number(row.Quantity)} ${row.Unit || 'pcs'} available`, selectedId)).join('');
        target.value = selectedId;
        target.disabled = !rows.length;
        node.querySelector('[data-destination-help]').textContent = department && !rows.length
          ? can('canManage') ? 'Use Set up department items below.' : 'Ask a procurement manager to assign this item to the receiving department.'
          : '';
      }
      function remove(itemId) {
        const node = selected.get(itemId);
        if (!node) return;
        drafts.set(itemId, { Quantity: node.querySelector('[data-line-quantity]').value,
          ...(withCost ? { UnitCost: node.querySelector('[data-line-cost]').value } : { InventoryId: node.querySelector('[data-line-inventory]').value }) });
        node.remove(); selected.delete(itemId);
      }
      function add(item) {
        const itemId = key(item);
        if (selected.has(itemId)) return;
        const draft = drafts.get(itemId) || {}, node = document.createElement('div');
        node.className = `procurement-line procurement-picked-line${withCost ? ' procurement-picked-purchase' : ''}`; node.dataset.procLine = 'yes';
        node.innerHTML = `<div class="procurement-line-info"><strong>${esc(itemName(item))}</strong><small>${esc(item.Unit || 'units')} · ${number(item.Quantity)} available centrally</small></div><label>Quantity<input type="number" data-line-quantity min="0.001" step="0.001" max="1000000000" value="${esc(draft.Quantity || '')}" aria-label="Quantity for ${esc(itemName(item))}" required></label>${withCost
          ? `<label class="procurement-picked-cost">Unit cost<input type="number" data-line-cost min="0" step="0.01" max="1000000000" value="${esc(draft.UnitCost ?? '')}" aria-label="Unit cost for ${esc(itemName(item))}" required></label>`
          : `<label class="procurement-picked-destination">Destination stock record<select data-line-inventory aria-label="Destination stock record for ${esc(itemName(item))}" required></select><small data-destination-help></small></label>`}<button type="button" class="secondary" data-remove-line aria-label="Remove ${esc(itemName(item))} from ${kind}">×</button>`;
        if (!withCost) {
          targets(node, item, draft.InventoryId);
          node.querySelector('[data-line-inventory]').addEventListener('change', sync);
        }
        node.querySelector('[data-remove-line]').addEventListener('click', () => {
          if (busy || disposed) return;
          remove(itemId); status.textContent = ''; sync(); searchInput.focus();
        });
        holder.append(node); selected.set(itemId, node);
      }
      searchInput.addEventListener('input', () => { if (!busy && !disposed) { status.textContent = ''; showChoices(); } });
      choices.addEventListener('change', event => {
        const input = event.target;
        if (!input.matches('[data-proc-pick-item]')) return;
        const itemId = input.dataset.procPickItem;
        if (busy || disposed) { input.checked = selected.has(itemId); return; }
        const item = catalog.find(row => key(row) === itemId);
        if (!item) return;
        status.textContent = '';
        if (!input.checked) remove(itemId);
        else add(item);
        sync();
      });
      selectMatches.addEventListener('click', () => {
        if (busy || disposed) return;
        const additions = matches().filter(row => !selected.has(key(row)));
        additions.forEach(add); status.textContent = ''; sync();
      });
      clearSelection.addEventListener('click', () => {
        if (busy || disposed) return;
        [...selected.keys()].forEach(remove); status.textContent = ''; sync();
      });
      if (!withCost) form.elements.Department.addEventListener('change', () => {
        drafts.forEach(draft => { draft.InventoryId = ''; });
        selected.forEach((node, itemId) => targets(node, catalog.find(item => key(item) === itemId)));
        status.textContent = selected.size ? 'Review the destinations for the new receiving department.' : '';
        sync();
      });
      if (prepare) prepare.addEventListener('click', async () => {
        if (disposed || busy || form.dataset.uncertain || !can('canManage')) return;
        const Department = form.elements.Department.value, SchoolSection = schoolSection || 'All';
        const pending = unresolved().map(([itemId]) => catalog.find(item => key(item) === itemId));
        for (let offset = 0; offset < pending.length; offset += assignmentBatchSize) {
          const batch = pending.slice(offset, offset + assignmentBatchSize);
          const payload = { Items: batch.map(item => ({ ItemId: key(item), ExpectedRevision: item.Revision })), SchoolSection, AssignedDepartments: [Department] };
          const signature = JSON.stringify(payload);
          if (!setupStates.has(signature)) setupStates.set(signature, {});
          const result = await call('assignitems', payload, form, setupStates.get(signature));
          if (!result || disposed) return;
          for (const assignment of result.ItemAssignments) {
            const item = batch.find(row => key(row) === assignment.ItemId);
            const record = assignment.Records.find(row => row.Department === Department);
            const existing = data.departmentInventory.find(row => row.Department === Department && row.InventoryId === record.InventoryId);
            if (existing) existing.ProcurementItemId = assignment.ItemId;
            else data.departmentInventory.push({ ...record, SchoolSection, ProcurementManaged: 'YES', ProcurementItemId: assignment.ItemId });
            item.AssignedDepartmentsBySection = { ...item.AssignedDepartmentsBySection, [SchoolSection]: assignment.Departments };
            item.Revision += 1;
            targets(selected.get(assignment.ItemId), item, record.InventoryId);
          }
          sync();
        }
        form.querySelector('[role="status"]').textContent = 'Department items are ready. Review the quantities and submit the supply request.';
      });
      showChoices();
      return () => {
        if (!selected.size) { status.textContent = `Select at least one item for this ${kind}.`; searchInput.focus(); throw new Error(status.textContent); }
        return lineValues([...selected].map(([ItemId, node]) => ({ ItemId, Quantity: node.querySelector('[data-line-quantity]').value,
          ...(withCost ? { UnitCost: node.querySelector('[data-line-cost]').value } : { InventoryId: node.querySelector('[data-line-inventory]').value }) })), withCost, !withCost);
      };
    }
    function assignmentDepartmentChoices(assigned = new Set()) {
      return departments().map(department => {
        const value = departmentId(department);
        return `<label class="procurement-pick-choice"><input type="checkbox" data-proc-assign-department value="${esc(value)}"${assigned.has(value) ? ' checked' : ''}><span>${esc(departmentName(value))}</span></label>`;
      }).join('');
    }
    function bulkAssignmentDialog(initialItem = null) {
      const catalog = [...new Map(items().map(row => [key(row), row])).values()].sort((a, b) => itemName(a).localeCompare(itemName(b), undefined, { sensitivity: 'base', numeric: true }));
      const selected = new Set(initialItem ? [key(initialItem)] : stockSelection);
      const section = schoolSection || 'All';
      let assignment = null;
      const form = openDialog('Assign selected items to departments', `<p class="procurement-section-note procurement-full">Current branch${sectionSuffix()}. Select all matching items, then add the checked departments to each. Existing saved assignments are kept. Item names, codes and stock are not edited here.</p>
        <details class="procurement-bulk-dropdown procurement-full"><summary data-proc-bulk-summary>Choose items</summary><div class="procurement-item-picker"><label>Find central items<input type="search" data-proc-bulk-search placeholder="Search by item name, code or unit" autocomplete="off"></label><div class="procurement-picker-tools"><span data-proc-bulk-count aria-live="polite"></span><div class="procurement-actions"><button type="button" class="secondary" data-proc-bulk-all>Select all matches</button><button type="button" class="secondary" data-proc-bulk-clear>Clear items</button></div></div><div class="procurement-item-choices" data-proc-bulk-choices></div><p class="procurement-section-note" data-proc-bulk-status aria-live="polite"></p></div></details>
        <ul class="procurement-bulk-items procurement-full" data-proc-bulk-preview></ul>
        <fieldset class="procurement-item-picker procurement-full"><legend>Choose departments — multiple selection</legend><div class="procurement-department-choices">${assignmentDepartmentChoices()}</div></fieldset>
        <p class="procurement-section-note procurement-full">Missing department items start at zero stock; existing items and prices are preserved. Stores require an item code. Large selections save in smaller batches. If a batch fails, completed batches remain saved; retry resumes from the unconfirmed batch. Keep this window open until finished. No stock is transferred.</p>`, async (_fields, form) => {
        if (!assignment) {
          const Items = catalog.filter(row => selected.has(key(row))).map(row => ({ ItemId: key(row), ExpectedRevision: row.Revision }));
          if (!Items.length) throw new Error('Select at least one central item.');
          const AssignedDepartments = [...form.querySelectorAll('[data-proc-assign-department]:checked')].map(input => input.value);
          if (!AssignedDepartments.length) throw new Error('Select at least one department.');
          assignment = { Items, AssignedDepartments, completed: 0, created: 0, reused: 0 };
          sync();
        }
        const progress = form.querySelector('[role="status"]'), submit = form.querySelector('button[type="submit"]');
        while (assignment.completed < assignment.Items.length) {
          const batch = assignment.Items.slice(assignment.completed, assignment.completed + assignmentBatchSize);
          form.dataset.savingMessage = `Assigning items ${assignment.completed + 1}–${assignment.completed + batch.length} of ${assignment.Items.length}… ${assignment.completed} confirmed. Keep this window open.`;
          // call retains this batch's request ID on an uncertain response, so a
          // retry replays its result instead of creating records a second time.
          const result = await call('assignitems', { Items: batch, SchoolSection: section, AssignedDepartments: assignment.AssignedDepartments }, form);
          if (disposed || !form.isConnected) return;
          if (!result) {
            notice = `Assignment paused: ${assignment.completed} of ${assignment.Items.length} items confirmed. Completed batches remain saved; the remaining items are not confirmed.`;
            progress.textContent = `${notice} ${progress.textContent} Retry remaining items, or close and refresh to review them before starting again.`;
            feedback(notice, true); submit.textContent = 'Retry remaining items';
            return;
          }
          assignment.completed += batch.length;
          assignment.created += Number(result.summary?.Created || 0);
          assignment.reused += Number(result.summary?.Reused || 0);
          batch.forEach(row => stockSelection.delete(row.ItemId));
          syncStockSelection();
          progress.textContent = `${assignment.completed} of ${assignment.Items.length} items confirmed.`;
        }
        notice = `${assignment.completed} central items assigned. ${assignment.created} department items created at zero stock; ${assignment.reused} existing items reused. Existing stock, prices and prior assignments are preserved.`;
        dialog?.close(); dialog?.remove(); dialog = null;
        if (!await reload() && !disposed) feedback(`${notice} Refresh to load the updated records.`, true);
      }, 'Assign selected items');
      if (!form) return;
      form.className = 'procurement-form procurement-request-form'; dialog.className = 'procurement-dialog procurement-request-dialog';
      const search = form.querySelector('[data-proc-bulk-search]'), choices = form.querySelector('[data-proc-bulk-choices]');
      const status = form.querySelector('[data-proc-bulk-status]');
      const matches = () => catalog.filter(row => [itemName(row), row.ItemCode, row.Unit].some(value => clean(value).toLowerCase().includes(clean(search.value).toLowerCase())));
      const sync = () => {
        form.querySelector('[data-proc-bulk-summary]').textContent = `${selected.size} item${selected.size === 1 ? '' : 's'} selected — choose items`;
        form.querySelector('[data-proc-bulk-count]').textContent = `${selected.size} selected · ${matches().length} matching items`;
        choices.querySelectorAll('[data-proc-bulk-choice]').forEach(input => {
          input.checked = selected.has(input.dataset.procBulkChoice);
          input.disabled = !!assignment;
        });
        search.disabled = !!assignment;
        form.querySelectorAll('[data-proc-assign-department]').forEach(input => { input.disabled = !!assignment; });
        form.querySelector('[data-proc-bulk-all]').disabled = !!assignment || !matches().length;
        form.querySelector('[data-proc-bulk-preview]').innerHTML = catalog.filter(row => selected.has(key(row)))
          .map(row => `<li><strong>${esc(itemName(row))}</strong> · ${esc(row.ItemCode || key(row))} · ${esc(row.Unit)}</li>`).join('') || '<li>No items selected yet.</li>';
        form.querySelector('[data-proc-bulk-clear]').disabled = !!assignment || !selected.size;
      };
      const drawChoices = () => {
        choices.innerHTML = matches().map(row => `<label class="procurement-pick-choice"><input type="checkbox" data-proc-bulk-choice="${esc(key(row))}" aria-label="Select ${esc(itemName(row))}"><span><strong>${esc(itemName(row))}</strong><small>${esc(row.ItemCode)} · ${esc(row.Unit)} · ${number(row.Quantity)} centrally</small></span></label>`).join('') || '<p>No matching central items.</p>';
        sync();
      };
      choices.addEventListener('change', event => {
        if (busy || disposed || assignment || !event.target.matches('[data-proc-bulk-choice]')) return;
        const itemId = event.target.dataset.procBulkChoice;
        if (!catalog.some(row => key(row) === itemId)) return;
        if (!event.target.checked) selected.delete(itemId);
        else selected.add(itemId);
        sync();
      });
      search.addEventListener('input', () => { if (!busy && !disposed && !assignment) drawChoices(); });
      form.querySelector('[data-proc-bulk-all]').addEventListener('click', () => {
        if (busy || disposed || assignment) return;
        matches().forEach(row => selected.add(key(row))); status.textContent = ''; sync();
      });
      form.querySelector('[data-proc-bulk-clear]').addEventListener('click', () => {
        if (busy || disposed || assignment) return;
        selected.clear(); status.textContent = ''; sync();
      });
      drawChoices();
    }
    function itemDialog(row = {}) {
      const section = schoolSection || 'All';
      const assigned = new Set(row.AssignedDepartmentsBySection?.[section] || (data.departmentInventory || [])
        .filter(target => !isVendorItem(target) && key(row) && target.ProcurementItemId === key(row)
          && clean(target.SchoolSection || 'All') === section).map(target => clean(target.Department)));
      const choices = assignmentDepartmentChoices(assigned);
      const form = openDialog(row.ItemId ? 'Edit central item' : 'Add central item', `${row.ItemId ? '<div class="procurement-bulk-toolbar procurement-full"><span>Assign several existing items together. Unsaved edits in this form will not be applied.</span><button type="button" class="secondary" data-proc-bulk-from-item>Assign multiple items</button></div>' : ''}${input('ItemName', 'Item name', row.ItemName, 'text', 'required maxlength="160"')}${input('ItemCode', 'Item code', row.ItemCode, 'text', 'maxlength="80"')}${input('Unit', 'Stock unit', row.Unit || 'pcs', 'text', 'required maxlength="40"')}${input('Category', 'Category', row.Category, 'text', 'maxlength="100"')}${data.scope?.OrganisationEdition === 'organization' ? input('CostPrice', 'Cost price per unit (NGN)', row.InventoryUnitCost ?? row.OpeningUnitCost ?? '', 'number', 'min="0" step="any"') + input('SellingPrice', 'Selling price per unit (NGN)', row.SellingPrice ?? '', 'number', 'min="0" step="0.01"') : ''}${input('ReorderLevel', 'Reorder level', row.ReorderLevel || 0, 'number', 'min="0" step="0.001" required')}
        <fieldset class="procurement-item-picker procurement-full"><legend>Assign to departments — multiple selection</legend><p class="procurement-section-note">Current branch${sectionSuffix()}. Selected departments receive a zero-stock item only when no matching item exists. Existing items are reused without changing their stock or price. An item code is required for stores.</p><div class="procurement-department-choices">${choices || '<p>No receiving departments are enabled for this account.</p>'}</div><p class="procurement-section-note">Unticking a department removes this selection only; its existing item, stock and history are kept. This does not transfer stock or change staff permissions.</p></fieldset>
        <p class="procurement-section-note procurement-full">Central stock starts at zero. Record actual purchases received to add stock. Existing department quantities are not moved or overwritten.</p>`, (fields, form) => save('saveitem', { ...fields, ItemId: key(row), ReorderLevel: numeric(fields.ReorderLevel, 'Reorder level', true), ExpectedRevision: row.Revision || '',
          SchoolSection: section, AssignedDepartments: [...form.querySelectorAll('[data-proc-assign-department]:checked')].map(input => input.value) }, form), 'Save item');
      if (form) {
        form.className = 'procurement-form procurement-request-form'; dialog.className = 'procurement-dialog procurement-request-dialog';
        if (row.ItemId) form.querySelector('[data-proc-bulk-from-item]').addEventListener('click', () => {
          if (!busy && !disposed && can('canManage')) bulkAssignmentDialog(row);
        });
      }
    }
    function requestDialog() {
      let read;
      const form = openDialog('Request supplies', `${departmentSelect(options.department)}${input('NeededBy', 'Needed by (optional)', '', 'date')}${notes()}<p class="procurement-section-note procurement-full">Current branch${sectionSuffix()}. Select items and enter the quantities needed. Linked department records are selected automatically.</p>${itemPickerFields()}${can('canManage') ? '<div class="procurement-full"><button type="button" data-prepare-destinations hidden>Set up department items</button><small> Setup links matching records and creates missing items at zero stock.</small></div>' : ''}`, (fields, form) => save('request', { ...fields, SchoolSection: schoolSection || 'All', Lines: read() }, form), 'Submit supply request');
      if (form) read = itemPicker(form);
    }
    function purchaseDialog() {
      let read;
      const form = openDialog('New purchase', `${input('SupplierName', 'Supplier name', '', 'text', 'required maxlength="160"')}${input('Reference', 'Supplier / approval reference', '', 'text', 'required maxlength="160"')}${input('FinanceReference', 'Finance / Accounts reference (optional)', '', 'text', 'maxlength="160"')}${notes('Purchase reason / supporting document reference')}<p class="procurement-section-note procurement-full">Select any matching items, or use Select all matches, then enter the quantity and unit cost for each. All selected items form one purchase with one approval total. Submit for approval before recording stock received. This does not record a supplier payment or duplicate an accounting journal. Process payment separately through Finance / Accounts and enter its reference above.</p>${itemPickerFields(true)}`, (fields, form) => save('createpurchase', { ...fields, Lines: read() }, form), 'Submit purchase for approval');
      if (form) read = itemPicker(form, true);
    }
    function reviewDialog(row, purchase = false) {
      const title = purchase ? 'Review purchase' : 'Review supply request';
      openDialog(title, `<div class="procurement-full">${lineSummary(row)}</div><label>Decision<select name="Decision" required><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select></label>${notes('Review / rejection notes')}${overrideField()}`, (fields, form) => save(purchase ? 'reviewpurchase' : 'reviewrequest', { ...fields, ...(purchase ? { PurchaseId: purchaseKey(row) } : { RequisitionId: requestKey(row) }), ExpectedRevision: row.Revision }, form), 'Save review');
    }
    function detailDialog(row, title) {
      openDialog(title, `<dl class="procurement-full">${[['Reference', row.Reference || requestKey(row) || transferKey(row) || purchaseKey(row)], ['Status', row.Status], ['Department', departmentName(row.Department)], ['Supplier', row.SupplierName], ['Requested / recorded by', row.RequestedBy || row.CreatedBy], ['Created', date(row.CreatedAt)], ['Reason / notes', row.Notes], ['Review notes', row.ReviewNotes]].filter(([, value]) => clean(value)).map(([label, value]) => `<dt><strong>${esc(label)}</strong></dt><dd>${esc(value)}</dd>`).join('')}</dl><div class="procurement-full">${lineSummary(row)}</div>${(row.Receipts || []).length ? `<h4 class="procurement-full">Receipt history</h4><ul class="procurement-history procurement-full">${row.Receipts.map(receipt => `<li>${esc(date(receipt.CreatedAt || receipt.ReceivedAt))} · ${esc(receipt.ReceivedBy || receipt.CreatedBy)}<br>${esc(receipt.Notes || '')}</li>`).join('')}</ul>` : ''}`, null);
    }
    function receiptDialog(row, purchase = false, returning = false) {
      const departmentReceipt = !purchase && !returning;
      const remaining = (row.Lines || []).map(line => {
        const outstanding = Number(line.Quantity || 0) - Number(line.ReceivedQuantity || 0) - Number(line.ReturnedQuantity || 0);
        return { ...line, Remaining: Math.round(outstanding * 1000) / 1000 };
      }).filter(line => line.Remaining > 0);
      let guidance = 'Enter only the additional quantity physically received now. Leave undelivered items at zero.';
      if (departmentReceipt) guidance = 'Received now starts with the outstanding issued quantity. Reduce it for a partial delivery or enter zero for an item that has not arrived.';
      if (returning) guidance = 'Record only stock physically returned from this delivery to the central store. This cannot return stock already confirmed by the department.';
      const form = openDialog(returning ? 'Receive undelivered stock back centrally' : purchase ? 'Receive purchased stock' : 'Confirm department receipt', `<p class="procurement-section-note procurement-full">${guidance}</p><div class="procurement-lines procurement-full">${remaining.map(line => `<div class="procurement-line procurement-line-receipt"><div class="procurement-line-info"><strong>${esc(line.ItemName || line.ItemId)}</strong><small>${number(line.Remaining)} outstanding · ${number(line.ReceivedQuantity)} previously received</small></div><label>${returning ? 'Returned now' : 'Received now'}<input type="number" data-receipt-item="${esc(line.ItemId)}" min="0" max="${line.Remaining}" step="0.001" value="${departmentReceipt ? line.Remaining : 0}" required></label></div>`).join('')}</div>${notes(returning ? 'Physical return reason / evidence' : 'Receipt / discrepancy notes')}${!purchase && !returning ? '<label class="procurement-check procurement-full"><input type="checkbox" name="Discrepancy">Flag a delivery discrepancy (explain above). This does not automatically return stock.</label>' : ''}${!purchase && !returning ? overrideField() : ''}<label class="procurement-check procurement-full"><input type="checkbox" name="Confirmed" required>I have checked the physical quantities and the notes above.</label>`, (fields, form) => {
        const Lines = [...form.querySelectorAll('[data-receipt-item]')].map(element => ({ ItemId: element.dataset.receiptItem, Quantity: numeric(element.value, 'Received quantity', true) })).filter(line => line.Quantity > 0);
        const Discrepancy = !purchase && !returning && form.elements.Discrepancy.checked;
        if (!Lines.length && !Discrepancy) throw new Error('Enter at least one physical quantity, or flag and explain a delivery discrepancy. Do not confirm stock that has not arrived.');
        return save(returning ? 'returntransfer' : purchase ? 'receivepurchase' : 'confirmreceipt', { Lines, Notes: fields.Notes, ReportDiscrepancy: Discrepancy, OverrideReason: fields.OverrideReason || '', ExpectedRevision: row.Revision, ...(purchase ? { PurchaseId: purchaseKey(row), DeliveryReference: fields.DeliveryReference } : { TransferId: transferKey(row) }) }, form);
      }, returning ? 'Confirm physical return' : purchase ? 'Record stock received' : 'Confirm receipt');
      if (purchase && form) form.insertAdjacentHTML('afterbegin', input('DeliveryReference', 'Unique supplier delivery reference', '', 'text', 'required maxlength="160"'));
      return form;
    }
    function issueDialog(row) {
      const stockById = new Map(items().map(item => [key(item), item]));
      const lines = (row.Lines || []).map(line => {
        const remaining = Math.round((Number(line.Quantity) - Number(line.IssuedQuantity || 0)) * 1000) / 1000;
        if (remaining <= 0) return '';
        const stock = stockById.get(line.ItemId);
        const issueNow = Math.max(0, Math.min(remaining, Number(stock?.Quantity || 0)));
        return `<div class="procurement-line procurement-line-receipt"><div class="procurement-line-info"><strong>${esc(line.ItemName || stock?.ItemName || line.ItemId)}</strong><small>${number(remaining)} left to issue / ${number(stock?.Quantity)} central stock</small></div><label>Issue now<input data-issue-item="${esc(line.ItemId)}" type="number" min="0" max="${issueNow}" step="0.001" value="${issueNow}" required></label></div>`;
      }).join('');
      openDialog('Issue department supplies', `<p class="procurement-section-note procurement-full">Review the quantities being handed over to ${esc(departmentName(row.Department))}. Reduce a quantity for a partial dispatch or enter zero to skip that item.</p><div class="procurement-lines procurement-full">${lines}</div>${notes('Dispatch / handover notes')}`, (fields, form) => {
        const Lines = [...form.querySelectorAll('[data-issue-item]')].map(element => ({ ItemId: element.dataset.issueItem, Quantity: numeric(element.value, 'Issue quantity', true) })).filter(line => line.Quantity > 0);
        if (!Lines.length) throw new Error('Enter at least one available quantity to issue.');
        return save('issue', { RequisitionId: requestKey(row), ExpectedRevision: row.Revision, Lines, Notes: fields.Notes }, form);
      }, 'Issue stock');
    }
    function settingsDialog() {
      openDialog('Central procurement control', `<label>Organisation-owned stock additions<select name="Enabled"><option value="YES"${data.settings?.Enabled === true ? ' selected' : ''}>Use central Procurement</option><option value="NO"${data.settings?.Enabled === true ? '' : ' selected'}>Keep legacy department controls</option></select></label><p class="procurement-section-note procurement-full">This applies to the current branch across its inventory departments. Existing balances stay exactly where they are: no quantities, historical sales or accounts are rewritten. Vendor-owned stock is excluded. Already-linked items remain protected.</p><label class="procurement-check procurement-full"><input type="checkbox" name="ConfirmExistingBalances" required>I have reviewed the existing department balances and want to preserve them without moving or duplicating stock.</label>${notes('Configuration reason')}`, (fields, form) => save('settings', { Enabled: fields.Enabled === 'YES', ConfirmExistingBalances: true, ExpectedRevision: data.settings?.Revision || 0, Notes: fields.Notes }, form), 'Save branch control');
    }
    function destinationDialog() {
      const form = openDialog('Add department item', `<label>Central item<select name="ItemId" required>${itemOptions()}</select></label>${departmentSelect(options.department)}${input('ItemCode', 'Department item code (required for stores)', '', 'text', 'maxlength="80"')}${input('Price', 'Selling price (if applicable)', 0, 'number', 'min="0" step="0.01" required')}${notes('Notes (optional)', false)}<p class="procurement-section-note procurement-full">Current branch${sectionSuffix()}. Creates a matching organisation-owned department item at zero stock, using the central item’s name and stock unit. This does not overwrite an existing item or move stock. Submit a supply request, issue it and confirm delivery to replenish.</p>`, (fields, form) => save('savedestination', { ...fields, Price: numeric(fields.Price, 'Selling price', true), SchoolSection: schoolSection || 'All' }, form), 'Create zero-stock department item');
      if (form) {
        const requiredCode = () => { form.elements.ItemCode.required = ['bookstore', 'uniformStore', 'organizationStore'].includes(form.elements.Department.value); };
        form.elements.Department.addEventListener('change', requiredCode);
        requiredCode();
      }
    }
    async function batchItemsDialog() {
      const requestedTab = tab;
      const mode = requestedTab === 'departments' ? 'department' : 'central';
      const scope = schoolSection || 'All';
      let importer;
      try { importer = await (options.loadItemImport ? options.loadItemImport() : import('./procurement-item-import.js?v=resumable-1000')); }
      catch { feedback('The CSV uploader could not be loaded. Refresh and try again.', true); return; }
      if (disposed || busy || tab !== requestedTab || !can('canManage') || scope !== (schoolSection || 'All')) return;
      const { PROCUREMENT_IMPORT_COLUMNS: columns, PROCUREMENT_IMPORT_LIMITS: limits, parseProcurementItemCsv, normalizeProcurementImportRow } = importer;
      const createLabel = mode === 'central' ? 'Apply reviewed import' : 'Create items with opening stock';
      let prepared = null, reading = 0;
      const form = openDialog(`Batch upload ${mode === 'department' ? 'department' : 'central'} items`, `
        <p class="procurement-section-note procurement-full">Branch: ${esc(options.branchId || 'current working branch')}${mode === 'department' ? sectionSuffix() : ' · Central catalogue shared within this branch'}. ${mode === 'department' ? 'Creates new organisation-owned department items with the <strong>opening available quantity</strong> entered in the CSV. Use this for stock already held by the department, not a new delivery. Central stock is not increased or deducted.' : 'Creates new organisation-owned central items with the <strong>opening available quantity</strong> entered in the CSV. Include only stock already held in the central store, not stock held by departments or a new delivery. Department balances are unchanged.'} Use approved purchases and confirmed deliveries for subsequent restocking. ${mode === 'department' ? 'Existing items and vendor-owned stock are never overwritten.' : 'Opening quantities apply only when an item is created.'}</p>
        ${mode === 'department' ? departmentSelect(options.department) : ''}
        ${mode === 'central' ? '<label class="procurement-check procurement-full"><input type="checkbox" name="PricesOnly" data-proc-import-source>Update existing prices only (includes opening costs)</label>' : ''}
        <div class="procurement-actions procurement-full"><button type="button" class="secondary" data-proc-import-template>Download CSV template</button></div>
        <label class="procurement-full">Choose CSV file<input type="file" accept=".csv,text/csv" data-proc-import-file data-proc-import-source></label>
        <label class="procurement-full">CSV contents (paste or edit)<textarea rows="7" spellcheck="false" data-proc-import-csv data-proc-import-source aria-describedby="procurement-import-help"></textarea></label>
        <p class="procurement-section-note procurement-full" id="procurement-import-help">Up to ${limits.fileRows} items, ${Math.round(limits.bytes / 1024)} KB. Columns: ${esc(columns[mode].join(', '))}. ItemName and Unit are required. QuantityAvailable is the opening balance in the item’s stock unit; blank means 0. Use non-negative numbers with up to 3 decimal places. ${mode === 'department' ? 'Price is not required; an optional Price column from older files is still accepted (Inventory &amp; Sales inherits the central selling price when blank, or defaults to 0). Matching central items are reused; missing central catalogue entries are created at zero stock. Store departments require an ItemCode.' : 'OpeningUnitCost is the opening cost per stock unit. Blank costs keep existing values. SellingPrice is the price per stock unit, with up to two decimal places. Leave it blank to keep the saved price. Inventory &amp; Sales receives the central price when it confirms delivery. Choose “Update existing prices only” to reject unknown items.'} Vendor ownership and branch fields cannot be imported.</p>
        <div class="procurement-actions procurement-full"><button type="button" data-proc-import-preview>Preview and validate</button></div>
        <div class="procurement-full" data-proc-import-results aria-live="polite"></div>
        <label class="procurement-check procurement-full"><input type="checkbox" data-proc-import-confirm required disabled>I have reviewed the changes shown. Opening quantities apply only to new items.</label>`, async (_fields, currentForm) => {
        if (!prepared || !currentForm.querySelector('[data-proc-import-confirm]').checked) throw new Error('Preview the CSV and confirm the reviewed changes before importing.');
        while (prepared.next < prepared.batches.length) {
          const batch = prepared.batches[prepared.next];
          currentForm.dataset.savingMessage = 'Saving batch ' + (prepared.next + 1) + ' of ' + prepared.batches.length + '…';
          const result = await call('importitems', batch, currentForm);
          if (disposed || !currentForm.isConnected) return;
          if (!result) {
            const detail = progress.textContent;
            if (currentForm.dataset.uncertain) {
              currentForm.querySelectorAll('[data-proc-import-source]').forEach(control => { control.disabled = true; });
              if (currentForm.elements.Department) currentForm.elements.Department.disabled = true;
              preview.disabled = true;
              submit.textContent = 'Resume import';
            } else invalidate(false);
            progress.textContent = detail + ' Confirmed batches are saved. Resume here or preview the same CSV again.';
            return;
          }
          prepared.next++;
        }
        dialog?.close(); dialog?.remove(); dialog = null;
        notice = 'Import complete. ' + prepared.count + ' reviewed changes saved.';
        await reload();
      }, createLabel);
      if (!form) return;
      const csv = form.querySelector('[data-proc-import-csv]');
      const results = form.querySelector('[data-proc-import-results]');
      const confirm = form.querySelector('[data-proc-import-confirm]');
      const submit = form.querySelector('button[type="submit"]');
      const preview = form.querySelector('[data-proc-import-preview]');
      const progress = form.querySelector('[role="status"]');
      function invalidate(clear = true) {
        if (form.dataset.uncertain) return;
        prepared = null; confirm.checked = false; confirm.disabled = true; submit.disabled = true;
        form.querySelectorAll('[data-proc-import-source]').forEach(control => { control.disabled = false; });
        if (form.elements.Department) form.elements.Department.disabled = false;
        preview.disabled = false; submit.textContent = createLabel;
        if (clear) { results.innerHTML = ''; progress.textContent = 'Preview again after changing the CSV or department.'; }
      }
      invalidate(false);
      csv.addEventListener('input', () => { reading += 1; invalidate(); });
      form.elements.Department?.addEventListener('change', () => invalidate());
      form.elements.PricesOnly?.addEventListener('change', () => invalidate());
      form.querySelector('[data-proc-import-file]').addEventListener('change', async event => {
        if (busy || form.dataset.uncertain) return;
        const sequence = ++reading;
        invalidate();
        const file = event.target.files?.[0];
        if (!file) return;
        if (!/\.csv$/i.test(file.name) || file.size > limits.bytes) {
          progress.textContent = `Choose a CSV file no larger than ${Math.round(limits.bytes / 1024)} KB. Existing draft contents have been kept.`; return;
        }
        try {
          const contents = await file.text();
          if (disposed || !form.isConnected || sequence !== reading || busy) return;
          csv.value = contents;
          progress.textContent = `${file.name} loaded. Preview to check each row before uploading.`;
        } catch { if (sequence === reading) progress.textContent = 'The selected file could not be read. Choose it again or paste its CSV contents.'; }
      });
      form.querySelector('[data-proc-import-template]').addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob(['\ufeff' + columns[mode].join(',') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = `procurement-${mode}-items.csv`;
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
      preview.addEventListener('click', async () => {
        if (busy || form.dataset.uncertain) return;
        reading += 1;
        invalidate(false); progress.textContent = ''; results.innerHTML = '';
        if (mode === 'department' && !form.elements.Department.reportValidity()) return;
        try {
          const rows = parseProcurementItemCsv(csv.value, mode);
          const invalid = rows.map(row => ({ ...row, errors: normalizeProcurementImportRow(row, mode).errors })).filter(row => row.errors.length);
          if (invalid.length) {
            results.innerHTML = `<ul class="procurement-import-errors">${invalid.map(row => `<li>Row ${esc(row.RowNumber)}: ${row.errors.map(esc).join('; ')}</li>`).join('')}</ul>`;
            progress.textContent = 'Correct the listed rows, then preview again. Nothing has been saved.'; return;
          }
          const payload = { ImportMode: mode, Rows: rows, ...(form.elements.PricesOnly?.checked ? { PricesOnly: true } : {}), ...(mode === 'department' ? { Department: form.elements.Department.value, SchoolSection: scope } : {}) };
          const result = {rows:[], summary:{}}, batches = [], uniqueRows = [], seen = new Map();
          const store = ['bookstore','uniformStore','organizationStore'].includes(payload.Department);
          const destinationKeys = new Map();
          for (const row of rows) {
            const normalized = normalizeProcurementImportRow(row, mode).row;
            const key = importer.procurementImportKey;
            const id = JSON.stringify([key(normalized.ItemCode || normalized.ItemName), key(normalized.Unit)]);
            const comparable = JSON.stringify({...normalized, RowNumber:0});
            if (seen.has(id)) {
              if (seen.get(id).value !== comparable) throw new Error('Row ' + row.RowNumber + ' conflicts with row ' + seen.get(id).row + '.');
              result.rows.push({...row, status:'skip', message:'Duplicate of row ' + seen.get(id).row});
              result.summary.skipped = (result.summary.skipped || 0) + 1;
              continue;
            }
            if (mode === 'department') {
              const destination = key(store ? row.ItemCode : row.ItemName);
              if (destinationKeys.has(destination)) throw new Error('Rows ' + destinationKeys.get(destination) + ' and ' + row.RowNumber + ' target the same department item.');
              destinationKeys.set(destination,row.RowNumber);
            }
            seen.set(id,{value:comparable,row:row.RowNumber});
            uniqueRows.push(row);
          }
          const size = mode === 'central' ? 20 : 5;
          for (let offset = 0; offset < uniqueRows.length; offset += size) {
            const batch = {...payload, Rows:uniqueRows.slice(offset,offset + size)};
            form.dataset.savingMessage = 'Checking items ' + (offset + 1) + '–' + (offset + batch.Rows.length) + ' of ' + uniqueRows.length + '…';
            const checked = await call('previewitemimport', batch, form);
            if (disposed || !form.isConnected || !checked) return;
            result.rows.push(...checked.rows);
            for (const [key,value] of Object.entries(checked.summary)) result.summary[key] = (result.summary[key] || 0) + value;
            if (checked.canImport && checked.summary.ready > 0) batches.push({...batch, PreviewFingerprint:checked.PreviewFingerprint});
          }
          result.rows.sort((left,right) => left.RowNumber - right.RowNumber);
          const summary = result.summary || {};
          const byRow = new Map(rows.map(row => [Number(row.RowNumber), row]));
          const priceColumn = mode === 'central' ? 'SellingPrice' : 'Price';
          const showPrice = rows.some(row => clean(row[priceColumn]));
          const headers = [{ label: 'CSV row', numeric: true }, 'Item / unit', { label: 'Reorder level', numeric: true }, { label: 'Available quantity', numeric: true }, ...(showPrice ? [{ label: mode === 'central' ? 'Selling price' : 'Price (optional)', numeric: true }] : []), ...(mode === 'central' ? ['Opening unit cost'] : []), 'Result'];
          results.innerHTML = `<p class="procurement-section-note">${number(summary.ready)} ready · ${number(summary.skipped)} skipped · ${number(summary.errors)} with errors. New central items: ${number(summary.newCentral)}${mode === 'central' ? ` · Price updates: ${number(summary.updatedPrices || 0)}` : ''}${mode === 'department' ? ` · New department items: ${number(summary.newDepartment)}` : ''}. Opening quantities below apply only to new ${mode === 'department' ? 'department' : 'central'} items; skipped balances remain unchanged. ${mode === 'department' ? 'New central stock balances: 0.' : 'Department stock remains unchanged.'}</p>` + table(headers, result.rows || [], row => {
            const raw = byRow.get(Number(row.RowNumber)) || {};
            return `<tr><td class="procurement-number">${esc(row.RowNumber)}</td><td><strong>${esc(row.ItemName)}</strong><small>${esc(row.ItemCode || 'No code')} · ${esc(row.Unit)}</small></td><td class="procurement-number">${number(raw.ReorderLevel)}</td><td class="procurement-number">${number(row.centralAction === 'price' ? 0 : row.QuantityAvailable ?? raw.QuantityAvailable)}</td>${showPrice ? `<td class="procurement-number">${row.centralAction === 'price' ? (row.PreviousSellingPrice == null ? 'Unset' : money(row.PreviousSellingPrice)) + ' → ' : ''}${clean(raw[priceColumn]) ? money(raw[priceColumn]) : '—'}</td>` : ''}${mode === 'central' ? '<td>' + (clean(raw.OpeningUnitCost) ? money(raw.OpeningUnitCost) : '—') + '</td>' : ''}<td><span class="procurement-state">${esc(row.status)}</span>${row.message ? `<small>${esc(row.message)}</small>` : ''}${(row.errors || []).map(error => `<small class="procurement-import-error">${esc(error)}</small>`).join('')}</td></tr>`;
          }, 'No item rows to import.');
          if (batches.length && !Number(summary.errors)) {
            prepared = { count: summary.ready, batches, next:0 };
            confirm.disabled = false; submit.disabled = false;
            progress.textContent = 'Review the preview and tick the confirmation to apply the changes. Existing stock quantities will not change.';
          } else progress.textContent = Number(summary.errors) ? 'Correct all errors and preview again. Nothing has been saved.' : 'All rows already exist or were skipped. There are no new items to upload.';
        } catch (error) { progress.textContent = error.message || 'The CSV could not be read. Check the template and preview again.'; void global.DynamaxStaffActionFeedback?.report(progress.textContent, 'bad'); }
      });
    }
    function lookupInventoryDialog() {
      openDialog('Find older department item', `${departmentSelect(options.department)}${input('ItemName', 'Exact item name', '', 'text', 'maxlength="160"')}${input('InventoryId', 'Exact record ID (optional alternative)', '', 'text', 'maxlength="160"')}<p class="procurement-section-note procurement-full">Current branch${sectionSuffix()}. Find an existing organisation-owned stock record by its exact name or ID. This does not create, adopt or change stock. Found records are available for this view until refreshed or switched to another section.</p>`, async (fields, form) => {
        if (!clean(fields.ItemName) && !clean(fields.InventoryId)) throw new Error('Enter the exact item name or record ID.');
        const result = await call('lookupinventory', { ...fields, SchoolSection: schoolSection || 'All' }, form);
        if (!result) return;
        const found = (result.departmentInventory || []).filter(row => !isVendorItem(row) && clean(row.Department) === clean(fields.Department)
          && clean(row.SchoolSection || 'All') === (schoolSection || 'All'));
        const merged = new Map((data.departmentInventory || []).map(row => [`${row.Department}:${row.InventoryId}`, row]));
        found.forEach(row => merged.set(`${row.Department}:${row.InventoryId}`, row));
        data = { ...data, departmentInventory: [...merged.values()] };
        dialog?.close(); dialog?.remove(); dialog = null;
        notice = found.length ? `${found.length} existing department item${found.length === 1 ? '' : 's'} found. You can now select ${found.length === 1 ? 'it' : 'them'} in a supply request. No stock was changed.` : 'No matching organisation-owned department items were found.';
        query = ''; tab = 'departments'; draw();
      }, 'Find existing item');
    }
    async function click(event) {
      const target = event.target.closest('[data-proc-action], [data-proc-tab]');
      if (!target || !root.contains(target) || busy) return;
      if (target.dataset.procTab) {
        if (target.dataset.procTab === 'branchstock' && !await loadBranchStock()) return;
        tab = target.dataset.procTab; query = ''; draw(); root.querySelector(`[data-proc-tab="${tab}"]`)?.focus(); return;
      }
      const id = target.dataset.id, action = target.dataset.procAction;
      if (action === 'requestbranchstock') {
        if (!branchData.items.length) return feedback('Main Branch has no central catalogue items available to request.');
        return openDialog('Request from Main Branch', `<label>Item<select name="ItemId" required>${option('', 'Choose item')}${branchData.items.map(row => option(row.ItemId, [row.ItemName, row.ItemCode, row.Unit].filter(Boolean).join(' · '))).join('')}</select></label>${input('Quantity', 'Quantity', '', 'number', 'min="0.001" step="0.001" required')}${notes('Request notes', false)}`, (fields, form) => save(action, fields, form), 'Send request');
      }
      if (['dispatchbranchstock','declinebranchstock','receivebranchstock'].includes(action)) {
        const row = branchData.requests.find(r => r.RequisitionId === id);
        if (!row) return;
        return openDialog(target.textContent, `<p>${esc(row.BranchId)} · ${esc(row.ItemName)} · ${number(row.Quantity)} ${esc(row.Unit)}</p>`,
          (_, form) => save(action, { RequisitionId: id, ExpectedRevision: row.Revision }, form), target.textContent);
      }
      if (action === 'storekeeping') return options.openStorekeeping?.();
      if (action === 'refresh') { notice = ''; await reload(); return; }
      if (action === 'more' && data.paging?.[tab]?.hasMore) return loadRecords(tab, data.paging[tab].mode, true);
      if (tab === 'stock' && can('canManage')) {
        if (action === 'selectstockmatches') {
          filterRows(items(), query).forEach(row => stockSelection.add(key(row))); feedback('');
          syncStockSelection(); return;
        }
        if (action === 'clearstockselection') { stockSelection.clear(); feedback(''); syncStockSelection(); return; }
        if (action === 'assignitems' && departments().length) return bulkAssignmentDialog();
      }
      if (action === 'newitem' && can('canManage')) return itemDialog();
      if (action === 'batchitems' && ['stock', 'departments'].includes(tab) && can('canManage')) return batchItemsDialog();
      if (action === 'edititem' && can('canManage')) return itemDialog(items().find(row => key(row) === id));
      if (action === 'newrequest' && can('canRequest')) return requestDialog();
      if (action === 'newpurchase' && can('canManage')) return purchaseDialog();
      if (action === 'settings' && can('canConfigure')) return settingsDialog();
      if (action === 'newdestination' && can('canManage')) return destinationDialog();
      if (action === 'lookupinventory' && (can('canRequest') || can('canManage'))) return lookupInventoryDialog();
      const request = (data.requests || []).find(row => requestKey(row) === id);
      const purchase = (data.purchases || []).find(row => purchaseKey(row) === id);
      const transfer = (data.transfers || []).find(row => transferKey(row) === id);
      if (action === 'viewrequest' && request) return loadDetail('requests', id, 'Supply request');
      if (action === 'viewpurchase' && purchase) return loadDetail('purchases', id, 'Purchase');
      if (action === 'viewtransfer' && transfer) return loadDetail('transfers', id, 'Delivery');
      if (action === 'reviewrequest' && request && can('canReviewRequests')) return reviewDialog(request);
      if (action === 'reviewpurchase' && purchase && can('canApprove')) return reviewDialog(purchase, true);
      if (action === 'issue' && request && can('canManage')) return issueDialog(request);
      if (action === 'receivepurchase' && purchase && can('canManage')) return receiptDialog(purchase, true);
      if (action === 'confirmreceipt' && transfer && can('canReceive') && transfer.CanReceive === true) return receiptDialog(transfer);
      if (action === 'returntransfer' && transfer && can('canManage')) return receiptDialog(transfer, false, true);
    }
    root.addEventListener('click', click);
    root.addEventListener('input', search);
    root.addEventListener('change', changeScope);
    root.innerHTML = '<p class="procurement-notice" data-proc-status role="status">Loading Procurement…</p>';
    reload();
    return { reload, destroy };
  }
  global.DynamaxProcurement = { mount, unmount() { mounted?.destroy(); mounted = null; }, lineValues, filterRows, isVendorItem };
})(window);
