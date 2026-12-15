const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold=value=>String(value??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const order=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const person=p=>p.name+' · '+p.id;
const options=(list,placeholder)=>`<option value="">${esc(placeholder)}</option>`+
  [...list].sort((a,b)=>order.compare(a.name,b.name)||order.compare(a.id,b.id))
    .map(p=>`<option value="${esc(p.id)}">${esc(person(p))}</option>`).join('');
const dateIn=zone=>{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const p=Object.fromEntries(parts.map(v=>[v.type,v.value]));
  return [p.year,p.month,p.day].join('-');
};
const when=iso=>new Date(iso).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lagos'})+' WAT';
function summary(p){
  const line=(k,v)=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`;
  return `<dl>
    ${line('Previous posting',p.FromBranch+' · '+(p.PreviousPosition||'Position not recorded'))}
    ${line('Previous service dates',(p.PreviousStart||'Start unknown')+' – '+p.PreviousEnd)}
    ${line('New posting',p.ToBranch+' · '+p.Position)}
    ${line('Effective date',p.EffectiveDate+' · '+p.TimeZone)}
    ${p.Status==='Completed'?line('Service at destination',p.EffectiveDate+' – '+(p.ServiceEnd||'No end recorded')):''}
    ${line('Reporting officer',p.ManagerUsername||'None assigned')}
    ${line('Approving authority',p.Approver)}
    ${line('Payroll at destination',p.PayrollMonth||'No linked payroll profile')}
    ${line('Pending salary deductions',p.PendingDeductions)}
    ${line('Approved leave continuing',p.ApprovedLeave+' request(s)')}
    ${line('Handover officer',p.Handover||'None required')}
    ${line('Direct reports',p.HandoverReports.join(', ')||'None')}
    ${line('Pending approval documents',p.HandoverDocuments.join(', ')||'None')}
    ${line('Reason',p.Reason)}
    ${p.CreatedAt?line('Requested by',p.RequestedBy+' · '+when(p.CreatedAt)):''}
    ${p.ApprovedAt?line('Approved by',p.ApprovedBy+' · '+when(p.ApprovedAt)):''}
    ${p.CompletedAt?line('Transferred',when(p.CompletedAt)):''}
    ${p.DecisionReason?line(p.Status+' by '+p.DecidedBy,p.DecisionReason+' · '+when(p.UpdatedAt)):''}
  </dl>
  ${p.HasSalaryGrade?'<p>The old branch’s pay grade will be removed. Pay values carry over. Review the grade at the new branch.</p>':''}
  ${p.Issue?`<p class="sp-error">${esc(p.Issue)}</p>`:''}`;
}

export async function openStaffPostings(request,signal,onRefresh){
  if(signal.aborted || document.querySelector('dialog[data-postings]'))return;
  const d=document.createElement('dialog');
  d.dataset.postings='';
  d.setAttribute('aria-labelledby','sp-title');
  d.innerHTML=`<style>
  dialog[data-postings]{width:min(860px,95vw);max-height:92vh;border:0;padding:0;border-radius:15px;background:#fff;color:#153659;font-size:14px;line-height:1.45}
  [data-postings]::backdrop{background:#0b223e99}
  [data-postings] .sp-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  [data-postings] .sp-top{position:sticky;top:0;background:#103859;color:white;padding:14px 20px;justify-content:space-between;z-index:1}
  [data-postings] h2{margin:0;font-size:19px;color:#fff}
  [data-postings] main{display:block;padding:16px 20px}
  [data-postings] label,[data-postings] dt{font-size:13px;font-weight:600;min-width:0;color:#284665}
  [data-postings] :is(input,textarea,select){display:block;box-sizing:border-box;width:100%;min-height:40px;border:1px solid #abc5db;color:#14385b;background:#fff;padding:8px;border-radius:7px;margin:4px 0 0;font-size:14px}
  [data-postings] input[type=search]{margin-bottom:6px}
  [data-postings] button{min-height:38px;margin:0;padding:8px 13px;border:0;width:auto;font-size:14px}
  [data-postings] .sp-link{background:transparent;color:#0a579c;text-decoration:underline;text-underline-offset:3px}
  [data-postings] .sp-link[aria-pressed=true]{background:#097e73;color:#fff;text-decoration:none}
  [data-postings] [hidden]{display:none!important}
  [data-postings] :is(dl,.sp-grid){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:14px 0}
  [data-postings] .sp-wide{grid-column:1/-1}
  [data-postings] :is(summary,dd,p){overflow-wrap:anywhere}
  [data-postings] dl{background:#f2f7fb;border-radius:8px;padding:12px}
  [data-postings] dd{margin:2px 0}
  [data-postings] summary{padding:14px 0;color:#0b4c86;cursor:pointer;font-weight:600}
  [data-postings] details{border-top:1px solid #dbe6ef;padding:0 0 6px}
  [data-postings] summary small{display:block;margin:3px 0 0 17px;font-weight:400;color:#415e76}
  [data-postings] .sp-status{padding:10px 14px;color:#066252;background:#ebfaf6;border-radius:7px}
  [data-postings] .sp-error{color:#a02628;background:#fff1f0}
  [data-postings] .sp-decision{margin:8px 0;padding:12px;border:1px solid #cbd8e8;border-radius:9px}
  @media(max-width:610px){[data-postings] :is(dl,.sp-grid){grid-template-columns:minmax(0,1fr)}[data-postings] main{padding:12px}}
  </style>
  <div class="sp-top sp-bar"><h2 id="sp-title">Staff transfers &amp; posting history</h2><button data-close>Close</button></div>
  <main><div class="sp-bar"><button class="sp-link" data-tab="new">New transfer</button><button class="sp-link" data-tab="history">Posting history</button><button class="sp-link" data-refresh>Refresh</button></div>
  <p role="status" class="sp-status"></p><section data-content></section></main>`;
  const find=s=>d.querySelector(s);
  const content=find('[data-content]'),status=find('[role=status]');
  let data,busy=false,changed=false,tab='new',query='',filter='';
  function cleanup(){
    if(!d.isConnected)return;
    signal.removeEventListener('abort',abort);
    d.remove();
    if(changed&&!signal.aborted)onRefresh();
  }
  function abort(){d.close();cleanup();}
  signal.addEventListener('abort',abort,{once:true});
  d.addEventListener('close',cleanup,{once:true});
  find('[data-close]').onclick=abort;
  document.body.append(d);
  d.showModal();
  function show(message,error=false){
    status.textContent=message;
    status.classList.toggle('sp-error',error);
    status.hidden=!message;
    if(message)d.scrollTop=0;
  }
  async function run(fn){
    if(busy||!d.open)return;
    busy=true;find('main').inert=true;
    show('Checking staff records…');
    try{const message=await fn();if(d.open)show(message||'');}
    catch(error){if(d.open)show(error.message,true);}
    finally{busy=false;find('main').inert=false;}
  }
  function draw(){
    d.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
    if(tab==='history')history();else form();
  }
  async function reload(){
    data=await request('postinglist');
    if(!d.open)return;
    draw();
    const pending=data.postings.filter(r=>r.Status==='Pending'&&r.Approver===data.actor).length;
    return pending?pending+' transfer(s) awaiting your decision in Posting history.':'';
  }
  function form(){
    content.innerHTML=`<p>Choose an employee and a destination. The current account and recorded history are retained. Use Regional management for regional managers.</p>
    <form><div class="sp-grid">
    <label>Staff member<input type="search" data-staff-search placeholder="Find name, username or branch"><select required name="Username" aria-label="Staff member"></select></label>
    <label>Destination branch<input type="search" data-branch-search placeholder="Find branch name or code"><select required name="ToBranchId" aria-label="Destination branch"></select></label>
    </div><p data-context></p>
    <fieldset hidden data-fields><legend>Posting details</legend><div class="sp-grid">
    <label>Effective date<input type="date" required name="EffectiveDate"><small data-zone></small></label>
    <label>New designation<input required maxlength="120" name="Position" placeholder="Position at destination"></label>
    <label>Reporting officer<select name="ManagerUsername"></select></label>
    <label>Handover officer at current branch<select name="Handover"></select></label>
    <label>Approving authority<select required name="Approver"></select></label>
    <label class="sp-wide">Reason for posting<textarea required name="Reason" rows="2" maxlength="600"></textarea></label>
    </div><button type="submit">Review transfer</button></fieldset></form>
    <div data-review hidden></div>`;
    const f=find('form'),field=f.elements,review=find('[data-review]'),details=find('[data-fields]');
    const directory=new Map(data.branches.map(b=>[b.id,b]));
    const staff=data.staff.map(p=>({...p,name:p.name+' · '+(directory.get(p.branch)?.name||p.branch)}));
    const change=()=>{
      details.hidden=review.hidden=true;
      const p=staff.find(o=>o.id===field.Username.value),dest=directory.get(field.ToBranchId.value);
      find('[data-context]').textContent=p?'Current branch · '+directory.get(p.branch)?.name:'';
      if(!p||!dest)return;
      if(p.branch===dest.id)return show('Choose a different destination branch.',true);
      run(async()=>{
        const choices=await request('postingoptions',{Username:p.id,ToBranchId:dest.id});
        field.Approver.innerHTML=options(choices.approvers,'Choose Super Admin');
        field.ManagerUsername.innerHTML=options(choices.managers,'No reporting officer');
        field.Handover.innerHTML=options(choices.substitutes,'No pending duties');
        field.EffectiveDate.value=field.EffectiveDate.min=dateIn(dest.zone);
        field.Position.value='';field.Reason.value='';
        find('[data-zone]').textContent=dest.zone+' · destination time';
        details.hidden=false;
        return choices.approvers.length?'':'No eligible Super Admin has access to both branches.';
      });
    };
    for(const [selector,select,rows,placeholder] of [
      ['[data-staff-search]',field.Username,staff,'Choose staff member'],
      ['[data-branch-search]',field.ToBranchId,data.branches,'Choose destination']
    ]){
      const search=find(selector);
      function fill(){
        select.innerHTML=options(rows.filter(r=>fold(person(r)).includes(fold(search.value.trim()))),placeholder);
      }
      fill();
      search.oninput=()=>{fill();change();};
      select.onchange=change;
    }
    f.oninput=()=>review.hidden=true;
    f.onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        const values=Object.fromEntries(new FormData(f));
        const {summary:p,reviewKey}=await request('postingpreview',values);
        review.innerHTML=`<h3>Review ${esc(p.DisplayName)} · ${esc(p.Username)}</h3>${summary(p)}
          <p>Approval replaces access to ${esc(p.FromBranch)} with ${esc(p.ToBranch)} on the effective date. Past attendance and payslips stay at their original branch. Current payroll components and balances carry forward.</p>
          <button data-request>Send for approval</button>`;
        review.hidden=false;
        find('[data-request]').onclick=()=>run(async()=>{
          await request('postingrequest',{...values,reviewKey});
          tab='history';query=p.Username;filter='';
          await reload();
          return 'Request saved. The designated Super Admin must review and approve the transfer.';
        });
        review.scrollIntoView({block:'nearest'});
      });
    };
  }
  function history(){
    content.innerHTML=`<div class="sp-grid"><label>Find a posting<input type="search" data-filter placeholder="Staff name, employee ID or branch"></label>
      <label>Status<select data-status><option value="">All postings</option>${['Pending','Scheduled','Completed','Rejected','Cancelled'].map(s=>`<option>${s}</option>`).join('')}</select></label></div>
      <p data-count></p><div data-rows></div><button data-more class="sp-link">Show more</button>`;
    const search=find('[data-filter]'),state=find('[data-status]'),rows=find('[data-rows]'),more=find('[data-more]');
    search.value=query;state.value=filter;
    let limit=30;
    function render(){
      const matches=data.postings.filter(p=>(!filter||p.Status===filter)&&fold([p.Username,p.DisplayName,p.EmployeeId,p.FromBranch,p.ToBranch,p.FromBranchId,p.ToBranchId].join(' ')).includes(fold(query.trim())));
      more.hidden=matches.length<=limit;
      find('[data-count]').textContent=matches.length?'Showing '+Math.min(limit,matches.length)+' of '+matches.length+' postings. Open a row to review the decision.':'No matching postings.';
      rows.innerHTML=matches.slice(0,limit).map((p,i)=>{
        const approver=data.canApprove&&data.actor===p.Approver;
        const pending=p.Status==='Pending',scheduled=p.Status==='Scheduled';
        return `<details><summary>${esc(p.DisplayName)} · ${esc(p.Username)} · ${esc(p.Status)}${p.Issue?' · Needs review':''}
          <small>${esc(p.FromBranch)} → ${esc(p.ToBranch)} · ${esc(p.EffectiveDate)} · ${esc(p.Position)}</small></summary>
          ${summary(p)}<div class="sp-bar">
          ${approver&&pending?'<button data-do="approve">Approve transfer</button><button data-do="reject" class="sp-link">Reject</button>':''}
          ${approver&&scheduled&&Date.parse(p.EffectiveAt)<=Date.now()?'<button data-do="approve">Apply due posting</button>':''}
          ${(pending&&data.actor===p.RequestedBy)||(scheduled&&approver)?'<button class="sp-link" data-do="cancel">Cancel transfer</button>':''}
          </div><div class="sp-decision" data-index="${i}" hidden></div></details>`;
      }).join('');
      rows.querySelectorAll('[data-do]').forEach(button=>button.onclick=()=>{
        const decision=button.dataset.do,box=button.closest('details').querySelector('[data-index]'),p=matches[Number(box.dataset.index)];
        box.hidden=false;
        const apply=decision==='approve';
        box.innerHTML=`<p>${esc(button.textContent)} for <strong>${esc(p.DisplayName)}</strong> · ${esc(p.FromBranch)} → ${esc(p.ToBranch)}?</p>
          ${apply?'<p>The employee must sign in again when the posting takes effect. Verify the handover and payroll month above before confirming.</p>':'<label>Decision reason<textarea required maxlength="600"></textarea></label>'}
          <div class="sp-bar"><button data-confirm>Confirm ${esc(button.textContent.toLowerCase())}</button><button class="sp-link" data-back>Go back</button></div>`;
        box.querySelector('[data-back]').onclick=()=>{box.hidden=true;button.focus();};
        box.querySelector('[data-confirm]').onclick=()=>run(async()=>{
          const DecisionReason=box.querySelector('textarea')?.value?.trim()||'';
          if(!apply&&!DecisionReason)throw Error('Enter a reason for this decision.');
          const result=await request('posting'+decision,{id:p.PostingId,DecisionReason});
          if(result.status==='Completed')changed=true;
          filter='';
          await reload();
          return p.DisplayName+' · '+result.status+(result.status==='Scheduled'?' for '+p.EffectiveDate+' ('+p.TimeZone+').':'.');
        });
        box.scrollIntoView({block:'nearest'});
      });
    }
    search.oninput=()=>{query=search.value;limit=30;render();};
    state.onchange=()=>{filter=state.value;limit=30;render();};
    more.onclick=()=>{limit+=30;render();};
    render();
  }
  d.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{if(!data||b.dataset.tab===tab)return;tab=b.dataset.tab;show('');draw();});
  find('[data-refresh]').onclick=()=>run(reload);
  await run(reload);
}
