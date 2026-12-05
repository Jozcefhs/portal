export async function openLayoutReview({restore,archives,pupilName,current,request,saved}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'score-layout-review';
  dialog.setAttribute('aria-label',restore ? 'Recover preserved scores' : 'Review and resolve layout');
  dialog.innerHTML = `<header><h2></h2><button type="button" data-close>Close</button></header>
    <p data-room></p><div data-recovery hidden><label>Recovery copy <select data-archive></select></label>
    <label>Scores to restore <select data-earlier><option value="">Sheet as saved before applying</option><option value="earlier">Include earlier CA2 marks changed to Missing</option></select></label></div>
    <p role="status" data-status></p>
    <div data-bulk-selection hidden><label><input type="checkbox" data-select-all> Select all eligible pupils</label>
      <span data-selection-count></span><small>Preserve their old CA2 in history and set their new CA2 to Missing.</small></div>
    <div class="layout-comparison"><table><thead><tr>
    <th>Pupil</th><th>Current CA2</th><th>Preserved CA2 history</th><th>Proposed CA2</th><th>CA3 before</th><th>CA3 after</th><th>Total % before → after</th><th>Review</th>
    </tr></thead><tbody></tbody></table></div>
    <label>Correction reason <input data-reason maxlength="500" minlength="5"></label>
    <footer><button type="button" data-refresh>Refresh comparison</button><button type="button" data-confirm disabled></button></footer>`;
  const find = q=>dialog.querySelector(q);
  find('h2').textContent = dialog.getAttribute('aria-label');
  const confirm = find('[data-confirm]'),reason = find('[data-reason]'), archive = find('[data-archive]');
  confirm.textContent = restore ? 'Restore preserved scores' : 'Apply reviewed layout';
  find('[data-recovery]').hidden = !restore;
  archives.slice().reverse().forEach((id,index)=>archive.add(new Option('Copy '+(archives.length-index)+(index===0?' (latest)':''),id)));
  document.body.append(dialog);
  dialog.showModal();
  let generation = 0, preview = null, saving = false;
  const selected = new Set();
  const selectAll = find('[data-select-all]');
  const choices = () => dialog.querySelectorAll('tbody input[data-pupil]');
  function updateSelectionControl() {
    const boxes = choices();
    const checked = Array.from(boxes).filter(box => box.checked).length;
    find('[data-bulk-selection]').hidden = !boxes.length;
    selectAll.checked = boxes.length > 0 && checked === boxes.length;
    selectAll.indeterminate = checked > 0 && checked < boxes.length;
    find('[data-selection-count]').textContent = checked + ' of ' + boxes.length + ' selected';
  }
  function previewSelection() {
    selected.clear();
    for (const box of choices()) if (box.checked) selected.add(box.dataset.pupil);
    updateSelectionControl();
    refresh();
  }
  selectAll.onchange = () => {
    for (const box of choices()) box.checked = selectAll.checked;
    previewSelection();
  };
  const status = text=>find('[data-status]').textContent = text;
  const options = ()=>({MissingStudentRefs:[...selected],ArchiveId:archive.value,RecoverEarlier:find('[data-earlier]').value === 'earlier'});
  const ready = ()=>{confirm.disabled = saving || !preview || !!preview.blocked || reason.value.trim().length < 5 || !current();};
  function close() { if (!saving) dialog.close(); }
  dialog.addEventListener('close',()=>{generation++; dialog.remove();},{once:true});
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
  find('[data-close]').onclick = close;
  function render(plan) {
    find('[data-room]').textContent = plan.room+' · '+plan.subject;
    const fragment = document.createDocumentFragment();
    for (const row of plan.rows) {
      const tr = document.createElement('tr');
      const history = [...(row.history || []),...(row.priorScores || [])];
      if (restore) history.unshift('Saved CA2: '+(row.savedCa2 || '—'));
      const name = pupilName(row.StudentRef);
      for (const value of [name===row.StudentRef ? name : name+' · '+row.StudentRef,row.ca2Before,
        history.join(' · '),row.ca2After,row.ca3Before,row.ca3After,(row.totalBefore ?? '—')+' → '+(row.totalAfter ?? '—')]) {
        tr.insertCell().textContent = value || '—';
      }
      if (row.cbtRecords?.length) {
        const refs=document.createElement('details'), summary=document.createElement('summary');
        summary.textContent='CBT records ('+row.cbtRecords.length+')'; refs.append(summary);
        for(const entry of row.cbtRecords) {
          const line=document.createElement('div'); line.textContent=entry.kind+' · '+entry.reference; refs.append(line);
        }
        tr.cells[2].append(refs);
      }
      const review = tr.insertCell();
      review.textContent = row.issue || (row.ca3Verified ? 'CA3 verified' : 'Check CA3');
      if (!restore && row.canChooseMissing) {
        const label = document.createElement('label'),box = document.createElement('input');
        box.type='checkbox'; box.checked=selected.has(row.StudentRef);
        box.dataset.pupil=row.StudentRef;
        box.onchange=previewSelection;
        label.append(box,' Preserve old CA2 in history and set new CA2 to Missing'); review.append(label);
      }
      fragment.append(tr);
    }
    find('tbody').replaceChildren(fragment);
    updateSelectionControl();
    const count = plan.rows.filter(r=>r.ca3Verified).length, missing = plan.rows.filter(r=>r.keptMissing).length;
    status(count+' of '+plan.rows.length+' CA3 entries verified.'+(missing?' CA2 will stay Missing for '+missing+' pupils.':'')
      +(plan.rosterWithoutScores?' '+plan.rosterWithoutScores+' pupils have no saved scores.':'')+' '+(plan.blocked || 'Review each row before confirming.'));
  }
  async function refresh() {
    if (saving) return;
    const seq=++generation;
    preview=null; ready(); status('Loading the saved marks…');
    try {
      const response=await request(restore?'previewAcademicScoreLayoutRecovery':'previewAcademicScoreLayout',options());
      if (seq!==generation || !dialog.open || !current()) return;
      preview=response.layoutReview; render(preview); ready();
    } catch(error) {
      if(seq===generation && dialog.open) {
        find('tbody').replaceChildren();
        updateSelectionControl();
        status(error.message);
      }
    }
  }
  find('[data-refresh]').onclick=refresh; archive.onchange=refresh; find('[data-earlier]').onchange=refresh; reason.oninput=ready;
  confirm.onclick=async()=>{
    ready(); if(confirm.disabled) return;
    saving=true; ready(); status('Saving the reviewed changes…');
    dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
    try {
      const result=await request(restore?'restoreAcademicScoreLayout':'applyReviewedAcademicScoreLayout',
        {...options(),PreviewToken:preview.token,Reason:reason.value.trim()});
      dialog.close(); if(current()) saved(result);
    } catch(error) {
      saving=false; preview=null;
      dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);
      ready(); status(error.message+' Refresh the comparison before trying again.');
    }
  };
  await refresh();
}

