const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function changeHistoryTable(changes = []) {
  if (!changes.length) return '';
  return `<details><summary>View ${changes.length} field change${changes.length === 1 ? '' : 's'}</summary>
    <table class="admin-table"><thead><tr><th>Pupil or record</th><th>Field</th><th>Earlier saved value</th><th>New saved value</th></tr></thead>
    <tbody>${changes.map(c => `<tr><td>${escape(c.StudentRef || c.Record)}</td><td>${escape(c.Field)}</td><td>${escape(c.Before ?? 'Missing')}</td><td>${escape(c.After ?? 'Missing')}</td></tr>`).join('')}</tbody></table></details>`;
}

const snapshots = new Map();
const time = value => { const date = new Date(value); return Number.isFinite(date.getTime())
  ? `${new Intl.DateTimeFormat('en-GB', {timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'medium'}).format(date)} WAT` : String(value || ''); };

export function mountAcademicAuditLog(root, {scopeKey, request, isCurrent = () => root.isConnected}) {
  let state = snapshots.get(scopeKey) || {from:'',to:'',pages:[],page:0};
  let loading = false;
  function remember() {
    snapshots.delete(scopeKey); snapshots.set(scopeKey, state);
    while (snapshots.size > 8) snapshots.delete(snapshots.keys().next().value);
  }
  function render(message = '') {
    if (!isCurrent()) return;
    const page = state.pages[state.page];
    root.innerHTML = `<section class="security-audit-workspace module-audit-workspace">
      <div class="workflow-intro security-audit-heading"><div><p class="eyebrow">Governance &amp; accountability</p><h2>Academic audit log</h2>
      <p class="muted">Saved academic changes for this branch and school section. Choose dates to load history. Dates use West Africa Time.</p></div></div>
      <form data-audit-range class="security-audit-filters">
        <label>From<input type="date" name="FromDate" required value="${escape(state.from)}"></label>
        <label>To<input type="date" name="ToDate" required value="${escape(state.to)}"></label>
        <div class="security-audit-filter-actions"><button type="submit"${loading ? ' disabled' : ''}>${loading ? 'Loading…' : page ? 'Refresh selected dates' : 'Load academic history'}</button></div>
      </form><p class="muted security-audit-snapshot" role="status">${escape(message || (page ? `Page ${state.page+1}: ${page.rows.length} academic changes. Loaded pages are retained while you navigate.` : 'No academic history has been requested.'))}</p>
      ${page ? `<div class="security-audit-filters"><label class="security-audit-search">Find on loaded page<input type="search" data-audit-search placeholder="Student, admission number, action or officer"></label></div>
      <div class="security-audit-result-bar"><strong data-audit-count>${page.rows.length} actions on this page</strong><span>Read-only history. Searching this page makes no additional requests.</span></div>
      <div class="admin-table-wrap security-audit-table-wrap module-audit-table-wrap"><table class="admin-table security-audit-table module-audit-table"><thead><tr><th scope="col">Date &amp; time</th><th scope="col">Action</th><th scope="col">Student / record</th><th scope="col">Officer</th><th scope="col">Details</th></tr></thead><tbody>
        ${page.rows.map(row => `<tr data-audit-row><td>${escape(time(row.Timestamp))}</td><td class="security-audit-description"><strong>${escape(String(row.Action || '').replace(/_/g,' '))}</strong></td>
          <td>${escape(row.SubjectDisplay || 'Academic record')}${row.StudentRef ? `<small>${escape(row.StudentRef)}</small>` : ''}</td>
          <td>${escape(row.Actor || 'System')}</td><td class="module-audit-details">${escape(row.SummaryDisplay || row.DetailsDisplay || '')}
          ${changeHistoryTable(row.Changes)}${row.SummaryDisplay && row.DetailsDisplay ? `<details><summary>More details</summary><p>${escape(row.DetailsDisplay)}</p></details>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">No matching changes on this page. If available, use Next page to continue within the selected dates.</td></tr>'}
      </tbody></table></div>
      <div class="security-audit-actions security-audit-pagination"><button type="button" class="secondary" data-audit-prev${loading || state.page===0 ? ' disabled' : ''}>Previous page</button>
      <span>Page ${state.page+1}</span><button type="button" class="secondary" data-audit-next${loading || !page.nextCursor ? ' disabled' : ''}>Next page</button></div>` : ''}</section>`;
    root.querySelector('[data-audit-range]').addEventListener('submit', event => {
      event.preventDefault(); if (loading) return;
      const form = new FormData(event.currentTarget);
      const from = String(form.get('FromDate') || ''), to = String(form.get('ToDate') || '');
      if (!from || !to || from > to) { render('Choose a valid date range.'); return; }
      void load({from,to,pages:[],page:0}, null);
    });
    root.querySelector('[data-audit-search]')?.addEventListener('input', event => {
      const value = event.target.value.trim().toLowerCase();
      root.querySelectorAll('[data-audit-row]').forEach(row => { row.hidden = !row.textContent.toLowerCase().includes(value); });
      root.querySelector('[data-audit-count]').textContent = `${root.querySelectorAll('[data-audit-row]:not([hidden])').length} matching actions on this page`;
    });
    root.querySelector('[data-audit-prev]')?.addEventListener('click', () => { if (!loading && state.page > 0) { state.page--; remember(); render(); } });
    root.querySelector('[data-audit-next]')?.addEventListener('click', () => {
      if (loading || !page.nextCursor) return;
      if (state.pages[state.page+1]) { state.page++; remember(); render(); }
      else void load({...state,page:state.page+1},page.nextCursor);
    });
  }
  async function load(next, cursor) {
    loading = true; render('Loading one page of academic history…');
    try {
      const result = await request({FromDate:next.from,ToDate:next.to,...(cursor ? {Cursor:cursor} : {})});
      if (!isCurrent()) return;
      next.pages = [...next.pages]; next.pages[next.page] = result.academicAudit;
      state = next; remember(); loading = false; render();
    } catch (error) { loading = false; if (isCurrent()) render(error.message || 'Academic history could not be loaded.'); }
  }
  render();
}

export function collectPupilReasons(refs,pupilName,previous=[],message=''){
  const dialog=document.createElement('dialog');
  dialog.className='score-layout-review';
  dialog.innerHTML=`<form><h2>Reasons for changes after publication</h2><p>${escape(message)}</p>
    <div style="max-height:55vh;overflow:auto">${refs.map(ref=>`<label style="display:block;margin:10px 0">${escape(pupilName(ref))} · ${escape(ref)}
    <textarea style="width:100%" required minlength="5" maxlength="500" placeholder="Explain this pupil’s correction">${escape(previous.find(r=>r.StudentRef===ref)?.Reason)}</textarea></label>`).join('')}</div>
    <p role="status"></p><button type="button">Cancel</button> <button type="submit">Save with reasons</button></form>`;
  document.body.append(dialog);
  return new Promise(resolve=>{
    let result=null;
    dialog.onclose=()=>{dialog.remove();resolve(result);};
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      const inputs=[...dialog.querySelectorAll('textarea')];
      const invalid=inputs.find(t=>t.value.trim().length<5);
      if(invalid){invalid.focus();dialog.querySelector('[role=status]').textContent='Enter at least five characters per pupil.';return;}
      result=previous.filter(r=>!refs.includes(r.StudentRef)).concat(inputs.map((t,i)=>({StudentRef:refs[i],Reason:t.value.trim()})));
      dialog.close();
    };
    dialog.showModal();
  });
}

export function reversalGroups(rows){
  const groups=new Map();
  for(const row of rows){
    if(!row.reversal)continue;
    const {SheetId,ClassId,ArmId,SubjectId,SheetRevisionToken}=row.reversal;
    if(!groups.has(SheetId))groups.set(SheetId,{SheetId,ClassId,ArmId,SubjectId,SheetRevisionToken,Selection:[]});
    groups.get(SheetId).Selection.push(row.reversal);
  }
  return [...groups.values()];
}

export async function openScoreCorrectionHistory({request, pupilName,period='',branch='',initialSearch='',reverse,refreshSheet}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'score-layout-review';
  dialog.setAttribute('aria-labelledby','score-history-title');
  dialog.innerHTML = `<header><h2 id="score-history-title">Score correction history</h2><button type="button">Close</button></header>
    <form style="display:flex;align-items:end;flex-wrap:wrap;gap:10px">
      <label>Search within<select><option value="sheet">Current sheet</option><option value="term">All subjects · ${escape(period||'selected term')}</option></select></label>
      <label style="flex:1;min-width:200px">Find corrections (optional)<input type="search" maxlength="150" placeholder="Pupil, admission no., staff, subject, assessment or reason"></label>
      <button type="submit">Search</button><button type="button" data-refresh>Refresh history</button>
    </form>
    <button type="button" data-preview disabled>Print / Preview</button>
    <p role="status">Loading recorded corrections…</p>
    <div class="layout-comparison"><table><thead><tr><th>Pupil</th><th>Assessment</th><th>Earlier mark</th><th>New mark</th>
    <th>Editing reactivated by</th><th>Correction authorised by</th><th>Mark changed by</th><th>Correction reason</th>
    </tr></thead><tbody></tbody></table></div>`;
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
  const status = dialog.querySelector('[role=status]'), search = dialog.querySelector('input');
  search.value=initialSearch;
  const person = (name, at) => [escape(name || 'Unrecorded'), at && escape(time(at))].filter(Boolean).join('<br>');
  const form=dialog.querySelector('form'),scope=form.querySelector('select'),body=dialog.querySelector('tbody');
  const more=document.createElement('button');
  more.type='button';more.textContent='Show more corrections';more.hidden=true;
  dialog.append(more);
  let rows=[],generation=0,checked,limit=100,loaded=false;
  more.onclick=()=>{limit+=100;render();};
  const all=()=>scope.value==='term';
  const preview=dialog.querySelector('[data-preview]');
  const selected=new Set();
  let busy=false,changed=false,tools,selectAll,review,count;
  function clearSelection(){
    selected.clear();
    if(tools){tools.hidden=true;review.disabled=true;}
  }
  function updateSelection(){
    const eligible=printable.filter(c=>c.reversal);
    review.disabled=busy||!selected.size;
    selectAll.disabled=busy||!eligible.length;
    selectAll.textContent=eligible.length&&selected.size===eligible.length?'Clear selection':'Select all eligible';
    count.textContent=selected.size+' selected · '+eligible.length+' eligible';
  }
  if(reverse){
    tools=document.createElement('div');
    tools.hidden=true;
    tools.innerHTML='<button type="button">Select all eligible</button> <button type="button" disabled>Reverse selected changes</button> <span aria-live="polite"></span><p>Only the latest numeric changes on reactivated draft sheets can be selected. Review up to 100 per sheet. Restores the earlier mark in history, which may differ from the published result.</p>';
    preview.after(tools);
    [selectAll,review]=tools.querySelectorAll('button');
    count=tools.querySelector('span');
    selectAll.onclick=()=>{
      const list=printable.filter(c=>c.reversal),clear=selected.size===list.length;
      selected.clear();
      if(!clear)list.forEach(c=>selected.add(c));
      render();
    };
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    dialog.addEventListener('close',()=>{if(changed)refreshSheet?.();});
    review.onclick=async()=>{
      if(busy||!selected.size)return;
      const list=printable.filter(r=>selected.has(r)),groups=reversalGroups(list);
      if(groups.some(g=>g.Selection.length>100)){status.textContent='Choose at most 100 corrections per sheet.';return;}
      busy=true;
      const controls=[...dialog.querySelectorAll('button,select,input')].filter(c=>!c.disabled);
      controls.forEach(c=>c.disabled=true);
      let saved=0,attempted=false,notice='';
      try{
        status.textContent='Checking selected marks against the scorebooks…';
        for(const group of groups){
          const result=await reverse('previewHistoryReversal',group);
          if(result.targets?.length!==group.Selection.length)throw Error('Could not verify all marks. Refresh history.');
          group.Selection=result.targets;
        }
        if(!dialog.open)return;
        const confirm=document.createElement('dialog');
        confirm.className='score-layout-review';
        confirm.innerHTML='<h2>Review score reversals</h2><p>'+list.length+' marks across '+groups.length+' sheet(s). Each sheet saves separately. Published reports stay unchanged. This action is recorded in the audit log.</p>'+
          '<div class="layout-comparison" style="max-height:40vh;overflow:auto"><table><thead><tr><th>Pupil</th><th>Subject</th><th>Assessment</th><th>Current</th><th>Restore</th></tr></thead><tbody>'+
          list.map(c=>'<tr>'+[c.name+' · '+c.studentRef,c.subject||'Current sheet',c.assessment,c.after,c.before].map(v=>'<td>'+escape(v)+'</td>').join('')+'</tr>').join('')+
          '</tbody></table></div><form><label>Reason for every selected reversal (5–500 characters)<textarea required minlength="5" maxlength="500"></textarea></label><button type="button">Cancel</button> <button type="submit">Confirm reversal of '+list.length+' mark(s)</button></form>';
        document.body.append(confirm);
        const reason=await new Promise(resolve=>{
          const field=confirm.querySelector('textarea');
          confirm.querySelector('button').onclick=()=>confirm.close();
          confirm.onclose=()=>{confirm.remove();resolve(null);};
          confirm.querySelector('form').onsubmit=e=>{
            e.preventDefault();
            if(field.value.trim().length<5){field.setCustomValidity('Explain the reversal in at least five characters.');field.reportValidity();return;}
            resolve(field.value.trim());confirm.close();
          };
          field.oninput=()=>field.setCustomValidity('');
          confirm.showModal();
        });
        if(!reason){notice='Cancelled. No scores were changed.';return;}
        for(const group of groups){
          attempted=true;
          status.textContent='Reversed '+saved+' of '+list.length+' marks…';
          const result=await reverse('reverseHistoryMarks',{...group,Reason:reason});
          if(result.reversed!==group.Selection.length)throw Error('Save could not be confirmed.');
          saved+=result.reversed;
        }
        notice=saved+' marks reversed. Lock recorded scores before submitting.';
      }catch(error){
        notice=saved+' of '+list.length+' reversals confirmed. '+error.message+' Check history before retrying.';
      }finally{
        busy=false;controls.forEach(c=>c.disabled=false);
        if(attempted){changed=true;await load();}
        if(notice)status.textContent=notice+(attempted?' '+status.textContent:'');
      }
    };
  }
  let printable=[];
  preview.onclick=()=>{
    if(!printable.length)return;
    const win=window.open('','_blank');
    if(!win){status.textContent='Allow pop-ups to open the print preview.';return;}
    win.opener=null;
    const doc=win.document;
    doc.title='Score correction history';
    doc.head.innerHTML+='<style>@page{size:A4 landscape;margin:10mm}body{font:12px Arial;color:#153452;margin:20px}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{padding:5px;border:1px solid #a6bace;text-align:left;vertical-align:top;overflow-wrap:anywhere}thead{display:table-header-group;background:#edf5fa}tr{break-inside:avoid}button{padding:10px;margin-right:10px}@media print{nav{display:none}body{margin:0;font-size:9pt}}</style>';
    doc.body.innerHTML=`<nav><button>Print / Save as PDF</button><button>Close preview</button></nav><h1>Score correction history</h1>
      <p>${escape([branch,period,all()?'All subjects':'Current sheet',search.value.trim()?'Filter: '+search.value.trim():'',printable.length+' corrections',time(new Date())].filter(Boolean).join(' · '))}</p>
      <table>${dialog.querySelector('thead').outerHTML}<tbody>${printable.map(rowHtml).join('')}</tbody></table>`;
    doc.querySelector('nav button').onclick=()=>win.print();
    doc.querySelector('nav button:last-child').onclick=()=>win.close();
  };
  async function load(){
    clearSelection();
    const ticket=++generation;
    rows=[];body.replaceChildren();more.hidden=true;loaded=false;limit=100;preview.disabled=true;printable=[];
    status.textContent='Loading recorded corrections…';
    try{
      const {corrections,sheetsChecked}=await request(all()?{AllSubjects:true,BrowseCorrections:true}:{});
      if(!dialog.open||ticket!==generation)return;
      checked=sheetsChecked;loaded=true;
      const names=new Map();
      rows=corrections.map(c=>{
        if(!names.has(c.studentRef)) names.set(c.studentRef,pupilName(c.studentRef)||c.studentRef);
        return {...c,name:names.get(c.studentRef)};
      });
      render();
    }catch(error){if(ticket===generation) status.textContent=error.message||'Could not load the correction history.';}
  }
    function render() {
      const query = search.value.trim().toLowerCase();
      const exact=query&&rows.filter(c=>String(c.studentRef).toLowerCase()===query);
      const matches=!query?rows:exact.length?exact:rows.filter(c=>[c.name,c.studentRef,c.subject,c.assessment,c.before,c.after,
        c.reactivatedBy,c.authorisedBy,c.changedBy,c.reason,c.reactivationReason,c.changedAt,c.authorisedAt,c.reactivatedAt]
        .some(v=>String(v??'').toLowerCase().includes(query)));
      more.hidden=matches.length<=limit;
      status.textContent=!rows.length?(all()?'No detailed corrections recorded for this term.':'No detailed correction entries were recorded for this sheet.'):
        `Showing ${Math.min(limit,matches.length)} of ${matches.length} matches from ${rows.length} recorded corrections.`;
      if(all()&&Number.isInteger(checked))status.textContent+=' Sheets checked: '+checked+'.';
      printable=matches;preview.disabled=!matches.length;
      body.innerHTML = matches.slice(0,limit).map(rowHtml).join('');
      if(tools){
        tools.hidden=false;
        [...body.rows].forEach((tr,i)=>{
          const row=matches[i];
          if(!row.reversal)return;
          const cb=document.createElement('input');
          cb.type='checkbox';cb.checked=selected.has(row);
          cb.style.cssText='display:inline-block;width:15px!important;height:15px!important;min-height:0!important;margin:0 6px 0 0;vertical-align:middle';
          cb.setAttribute('aria-label','Select '+row.studentRef+' '+row.assessment);
          cb.onchange=()=>{if(cb.checked)selected.add(row);else selected.delete(row);updateSelection();};
          tr.cells[0].prepend(cb);
        });
        updateSelection();
      }
    }
    function rowHtml(c){
      return `<tr><td>${escape(c.name)}${c.name !== c.studentRef ? '<br>'+escape(c.studentRef) : ''}</td>
        <td>${c.subject?'<strong>'+escape(c.subject)+'</strong><br>':''}${escape(c.assessment)}${c.source?'<br><small>'+escape(c.source)+'</small>':''}</td><td>${escape(c.before)}</td><td>${escape(c.after)}</td>
        <td>${person(c.reactivatedBy,c.reactivatedAt)}${c.reactivationReason ? '<br>'+escape(c.reactivationReason) : ''}</td>
        <td>${person(c.authorisedBy,c.authorisedAt)}</td><td>${person(c.changedBy,c.changedAt)}</td><td>${escape(c.reason || 'Unrecorded')}</td></tr>`;
    }
  form.onsubmit=e=>{e.preventDefault();load();};
  form.querySelector('[data-refresh]').onclick=load;
  function reset(){
    clearSelection();generation++;rows=[];body.replaceChildren();more.hidden=true;loaded=false;preview.disabled=true;printable=[];
    status.textContent='Leave the search field blank and click Search to see all corrections for this term.';
  }
  scope.onchange=()=>{
    if(all()) reset();else load();
  };
  search.oninput=()=>{if(loaded){clearSelection();limit=100;render();}};
  await load();
}
