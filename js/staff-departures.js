(function(root) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const key = value => String(value || '').trim().normalize('NFC').replace(/\s+/g,' ').toLowerCase();
  const labels = {early:'Early clock-out',out:'Still out',returned:'Returned',unconfirmed:'Return unconfirmed'};
  const time = (stamp,row) => {
    if (!stamp || !Number.isFinite(Date.parse(stamp))) return '—';
    const format = {timeZone:row.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
    const date = new Date(stamp);
    const calendar = date.toLocaleDateString('sv-SE',{timeZone:row.zone});
    return (calendar===row.date?'':calendar+' ') + date.toLocaleTimeString('en-GB',format);
  };
  const duration = minutes => minutes < 60 ? minutes+' min' : Math.floor(minutes/60)+' h '+(minutes%60)+' min';
  const option = (value,label) => `<option value="${esc(value)}">${esc(label)}</option>`;

  function controls(daily) {
    if (!daily?.FirstClockIn || daily.LastClockOut) return '';
    const last = daily.OfficeOutings?.at(-1), out = last && !last.ReturnedAt;
    return `<div class="office-outing">
      ${out ? '<strong>Currently out of the office</strong>' :
        '<label>Temporary departure<select data-outing-reason><option value="">Choose a reason</option>'+
        ['Official duty','Break','Personal','Other'].map(v=>option(v,v)).join('')+'</select></label>'}
      <button type="button" class="secondary" data-outing="${out?'returnoffice':'stepout'}">${out?'Record return':'Step out'}</button>
      <small data-outing-status role="status">${out?'Record your return before clocking out.':'Use this during your shift. Clock out ends your shift.'}</small>
    </div>`;
  }

  function bind(container,{request,signal,policy,site,verify,reload}) {
    const button = container.querySelector('[data-outing]');
    if (!button) return;
    const status = container.querySelector('[data-outing-status]');
    button.onclick = async () => {
      if (signal.aborted || button.disabled) return;
      const Reason = container.querySelector('[data-outing-reason]')?.value || '';
      const SiteId = site(), action = button.dataset.outing;
      if (!SiteId) {status.textContent='Choose your attendance location first.';return;}
      if (action==='stepout' && !Reason) {status.textContent='Choose a reason for stepping out.';return;}
      button.disabled=true;
      status.textContent='Verifying your attendance…';
      try {
        const {location,attendanceProof} = await verify(policy,SiteId,'CHECK');
        if (signal.aborted || !button.isConnected) return;
        const result = await request(action,{Reason,SiteId,Location:location,AttendanceProof:attendanceProof});
        if (signal.aborted) return;
        status.textContent=result.message;
        await reload(result);
      } catch(error) {
        status.textContent=error.message;
        button.disabled=false;
      }
    };
  }

  function open({request,signal,initialView,shiftDate,branchMismatch}) {
    if (signal.aborted || document.querySelector('dialog.office-report[open]')) return;
    const dialog = document.createElement('dialog');
    dialog.className='office-report';
    dialog.setAttribute('aria-labelledby','office-title');
    dialog.innerHTML=`<header><div><small data-scope>Staff attendance</small><h2 id="office-title">Office departures</h2></div>
      <button type="button" class="secondary" data-close-departures>Close</button></header>
      <div class="office-content">
        <form class="office-range"><label>Shift date from<input type="date" name="FromDate" required></label>
          <label>Through<input type="date" name="ToDate" required></label>
          <button type="submit" data-refresh-departures>Refresh</button></form>
        <p role="status" data-feedback></p>
        <div data-panel></div>
      </div>`;
    document.body.appendChild(dialog);
    const q = selector => dialog.querySelector(selector);
    const panel=q('[data-panel]'), feedback=q('[data-feedback]'), range=q('form');
    const closing=()=>dialog.close();
    signal.addEventListener('abort',closing,{once:true});
    dialog.onclose=()=>{signal.removeEventListener('abort',closing);dialog.remove();};
    q('[data-close-departures]').onclick=closing;
    dialog.showModal();
    if (branchMismatch) {
      range.remove();
      feedback.textContent='Switch to the branch for this notification before opening its attendance report.';
      return;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(shiftDate)) range.elements.FromDate.value=range.elements.ToDate.value=shiftDate;
    let data,view=initialView==='missed'?'missed':'departures',search='',department='',kind='',busy=false;
    const status=(message,error=false)=>{
      feedback.textContent=message;
      feedback.classList.toggle('bad',error);
    };
    const setBusy=value=>{
      busy=value;
      panel.inert=value;
      for (const el of range.elements) el.disabled=value;
    };

    async function refresh(message='') {
      if (busy||!dialog.open) return;
      const body=Object.fromEntries(new FormData(range));
      setBusy(true);
      panel.replaceChildren();
      status(message || 'Loading attendance…');
      try {
        data=await request('listdepartures',body);
        if (!dialog.open) return;
        range.elements.FromDate.value=data.from;
        range.elements.ToDate.value=data.to;
        q('[data-scope]').textContent=[data.scope,data.branch,data.zone].join(' · ');
        if (!data.canAssign && view==='assign') view='departures';
        if (!data.departments.includes(department)) department='';
        render();
        status(message);
      } catch(error) {
        status(error.message,true);
        if (!range.elements.FromDate.value) {
          const retry=document.createElement('button');
          retry.type='button';
          retry.textContent='Try again';
          retry.onclick=()=>void refresh();
          panel.replaceChildren(retry);
        }
      } finally {setBusy(false);}
    }
    range.onsubmit=event=>{event.preventDefault();void refresh();};
    function render() {
      const tabs=[['departures','Departures ('+data.departures.length+')'],['missed','Missed checks ('+data.missed.reduce((n,r)=>n+r.count,0)+')']];
      if (data.canAssign) tabs.push(['assign','Assign HOD']);
      panel.innerHTML=`<div class="office-tabs">${tabs.map(([id,label])=>`<button type="button" data-view="${id}" aria-pressed="${id===view}">${label}</button>`).join('')}</div><div data-body></div>`;
      for (const b of panel.querySelectorAll('[data-view]')) b.onclick=()=>{
        view=b.dataset.view;
        status('');
        render();
        q('[aria-pressed="true"]').focus();
      };
      if (view==='assign') return renderAssignments();
      const missed=view==='missed';
      q('[data-body]').innerHTML=`<p>${missed?'Follow up with staff about missed or overdue presence checks. A missed check alone does not show that someone left. Counts are per shift.':
        'Each row shows a recorded outing or an early final clock-out. Shift dates include overnight duties. Times use the shift’s time zone.'}</p>
        <div class="office-filters">
          <label>Find staff<input type="search" data-find placeholder="Name or username"></label>
          <label>Department<select data-department><option value="">All accessible departments</option>${data.departments.map(v=>option(v,v)).join('')}</select></label>
          ${missed?'':`<label>Status<select data-kind><option value="">All departures</option>${Object.entries(labels).map(([v,label])=>option(v,label)).join('')}</select></label>`}
        </div><div data-list></div>`;
      const find=q('[data-find]'), select=q('[data-department]'), state=q('[data-kind]');
      find.value=search;
      find.oninput=()=>{search=find.value;renderList();};
      select.value=department;
      select.onchange=()=>{department=select.value;renderList();};
      if(state){state.value=kind;state.onchange=()=>{kind=state.value;renderList();};}
      renderList();
    }
    function renderList() {
      const missed=view==='missed';
      const rows=data[view].filter(r=>(!department||key(department)===key(r.department)) &&
        (missed||!kind||kind===r.kind) && key([r.name,r.username].join(' ')).includes(key(search)));
      const columns=['Staff / department','Shift date',...(missed?['Missed','Last confirmation','Follow-up']:['Left at','Return','Closing','Status / time','Reason'])];
      const total=missed?rows.reduce((n,r)=>n+r.count,0)+' missed checks':
        Object.entries(labels).map(([k,v])=>v+' ('+rows.filter(r=>r.kind===k).length+')').join(' · ');
      const cell=row=>{
        if (missed) return `<td>${row.count}</td><td>${time(row.lastConfirmed,row)}</td>
          <td>${esc(row.status)}${row.due?'<small>Due at '+time(row.due,row)+'</small>':''}</td>`;
        return `<td>${time(row.at,row)}</td><td>${time(row.returnedAt,row)}</td>
          <td>${row.endAt?time(row.endAt,row):esc(row.closing||'—')}</td>
          <td><span class="office-tag ${esc(row.kind)}">${esc(labels[row.kind])}</span>
          ${row.minutes==null?'':'<small>'+esc(duration(row.minutes))+(row.kind==='early'?' early':' away')+'</small>'}</td>
          <td>${esc(row.reason||'—')}</td>`;
      };
      q('[data-list]').innerHTML=rows.length?`<p class="office-count" role="status">${esc(total)}</p>
        <div class="office-table"><table><thead><tr>${columns.map(v=>'<th>'+v+'</th>').join('')}</tr></thead>
        <tbody>${rows.map(r=>`<tr><td><strong>${esc(r.name)}</strong><small>${esc(r.username)} · ${esc(r.department||'No department')}</small></td>
        <td>${esc(r.date)}<small>${esc(r.zone)}</small></td>${cell(r)}</tr>`).join('')}</tbody></table></div>`:
        `<p class="office-count" role="status">No ${missed?'missed checks':'departures'} match this period and filter.</p>`;
    }
    function renderAssignments() {
      const {assignments,officers,departments}=data;
      const current=d=>assignments.find(a=>key(a.Department)===key(d))?.Username||'';
      const name=u=>officers.find(o=>o.username===u)?.name||u;
      q('[data-body]').innerHTML=`<p>Each HOD can review their assigned department’s records in this branch and receive in-app alerts. Assigning a new HOD replaces the previous one.</p>
        <form class="office-filters" data-head-form>
          <label>Department<select required name="Department"><option value="">Choose department</option>${departments.map(d=>option(d,d)).join('')}</select></label>
          <label>Head of department<select name="Username" required><option value="">Choose staff</option>${officers.map(o=>option(o.username,o.name+' · '+o.username)).join('')}</select></label>
          <button type="submit" data-save-head>Review assignment</button>
          <button type="button" class="secondary" data-remove-head hidden>Remove HOD</button>
        </form>
        <div data-review></div>
        <div class="office-table"><table><thead><tr><th>Department</th><th>Current HOD</th></tr></thead><tbody>
          ${departments.map(d=>`<tr><td>${esc(d)}</td><td>${esc(name(current(d))||'Unassigned')}</td></tr>`).join('')}
        </tbody></table></div>
        ${departments.length?'':'<p>Set the department on staff profiles in Human Resources first.</p>'}`;
      const form=q('[data-head-form]'), dept=form.elements.Department, officer=form.elements.Username, review=q('[data-review]');
      const remove=q('[data-remove-head]');
      form.onchange=()=>{review.replaceChildren();status('');};
      dept.onchange=()=>{
        const saved=current(dept.value);
        officer.value=officers.some(o=>o.username===saved)?saved:'';
        remove.hidden=!saved;
      };
      function confirmHead(Username) {
        const Department=dept.value, Revision=data.revision;
        if (!Department || current(Department)===Username) {status('Choose a different HOD.',true);return;}
        const prompt=Username?'Assign '+name(Username)+' ('+Username+') to '+Department+'?':'Remove '+name(current(Department))+' from '+Department+'?';
        review.innerHTML=`<p>${esc(prompt)}</p><button type="button" data-confirm-head>${Username?'Confirm assignment':'Confirm removal'}</button>
          <button type="button" class="secondary" data-cancel>Cancel</button>`;
        q('[data-cancel]').onclick=()=>review.replaceChildren();
        q('[data-confirm-head]').onclick=async()=>{
          if (busy || !dialog.open) return;
          setBusy(true);
          status('Saving HOD assignment…');
          try {
            const saved=await request('saveattendancehod',{Department,Username,Revision});
            setBusy(false);
            await refresh(saved.message);
          } catch(error){setBusy(false);status(error.message,true);}
        };
      }
      remove.onclick=()=>confirmHead('');
      form.onsubmit=event=>{event.preventDefault();confirmHead(officer.value);};
    }
    void refresh();
  }
  root.DynamaxDepartures={controls,bind,open};
})(window);
