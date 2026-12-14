const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const kinds = {staff:'Staff / department requisitions',vendor:'Vendor payment requests',imprest:'Imprest requests',bill:'Supplier bills'};
const level = number => ({number,name:'',mode:'any',officers:[]});
const option = (id,label,value) => `<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`;

export async function openRequisitionApprovalSettings(request) {
  const dialog = document.createElement('dialog');
  dialog.style.cssText='width:min(890px,94vw);max-height:90vh;overflow:auto;border:1px solid #ccdbea;border-radius:16px;padding:22px;color:#143858';
  dialog.setAttribute('aria-label','Requisition approval settings');
  dialog.innerHTML=`<style>
    .route-editor fieldset,.route-editor article{border:1px solid #c7d8e9;border-radius:10px;padding:14px;margin:14px 0;min-width:0}
    .route-editor legend{color:#124d9d;font-weight:700;padding:0 6px}
    .route-editor article{background:#f4f8fc}
    .route-editor label{display:grid;gap:5px;font-size:14px;font-weight:600;min-width:0}
    .route-editor :is(input,select){width:100%;box-sizing:border-box;min-width:0;padding:8px;border:1px solid #a7bfd6;border-radius:6px;background:white;color:#143858}
    .route-editor .route-line{display:grid;grid-template-columns:1fr 160px auto;align-items:end;gap:10px}
    .route-editor .route-level{display:grid;grid-template-columns:90px 1fr 150px auto;align-items:end;gap:10px;border-top:1px solid #cfdeea;padding:14px 0;margin-top:14px}
    .route-editor .route-officers{grid-column:1/-1;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
    .route-editor button[type=button]{padding:7px 11px;min-height:34px;font-size:13px;margin:0}
    .route-editor button[data-remove]{background:#fff;color:#a52634;border:1px solid #e3bfc2}
    .route-editor p{font-size:14px;line-height:1.45;margin:10px 0}
    .route-editor [data-path]{background:#e2f4ef;border-radius:8px;padding:10px;overflow-wrap:anywhere}
    .route-editor .route-save{position:sticky;bottom:-22px;padding:12px 0;background:white;border-top:1px solid #ccdbea;z-index:1}
    @media(max-width:650px){.route-editor .route-line,.route-editor .route-level{grid-template-columns:1fr 1fr}}
  </style><h2>Requisition approval settings</h2><div class="route-editor"><p>Loading…</p></div><button type="button" data-close>Close</button>`;
  document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.showModal();
  const root=dialog.querySelector('.route-editor');
  const load=async (scope,message='')=>{
    const data=await request({action:'get',scope});
    if (!dialog.isConnected) return;
    const routes={staff:[],vendor:[],imprest:[],bill:[],...data.routes};
    const branch=data.scope || '';
    root.innerHTML=`<form>
      <label>Apply settings to
        <select name="scope">${data.organisation!==false?option('','Organisation default · all branches',branch):''}
        ${(data.branches||[]).map(b=>option(b.Id,b.Name,branch)).join('')}</select>
      </label>
      <p>${esc(data.edition)} edition · ${branch?'A custom route replaces the organisation route for this branch and request type. Remove all routes for a type to inherit it again.':'Branches use these defaults unless they have their own routes. Only officers with access across branches are listed.'}</p>
      ${data.officers?.some(o=>o.username.startsWith('@unit-manager:'))?'<p>Choose a manager level to use the manager of the requesting branch’s unit. Check each branch has an eligible manager before enabling that route.</p>':''}
      <p>Start at 0. For each request the highest starting amount it reaches determines its route. Levels run in numerical order. Requesters cannot approve their own requests. Accounts records payment separately.</p>
      ${Object.entries(kinds).map(([k,title])=>`<fieldset data-kind="${k}"><legend>${title}</legend>
        <div data-default>${branch?'Use organisation settings':!data.policies[k]?'Use existing approval permissions':data.stages.map(s=>`<label style="display:flex;align-items:center;gap:8px;margin:8px 0"><input type="checkbox" style="width:17px;height:17px" name="${k}" value="${esc(s.id)}" ${data.policies[k].includes(s.id)?'checked':''}>${esc(s.label)}</label>`).join('')}</div>
        <div data-routes></div><button type="button" data-add-route>Add route</button><p data-path="${k}"></p></fieldset>`).join('')}
      <p>Existing requests keep their saved routes. The first imprest officer confirms the amount for all later levels. Accounts issues funds and checks retirement separately.</p>
      <div class="route-save"><p role="status" aria-live="polite"></p><button type="submit">Save approval settings</button> <button type="button" data-close>Close</button></div>
    </form>`;
    dialog.querySelector(':scope > [data-close]').hidden=true;
    const form=root.querySelector('form'), status=form.querySelector('[role=status]'), picker=form.elements.scope;
    const report=(text,error=false)=>{status.textContent=text; status.style.color=error?'#ac2034':'#066749';};
    const controls=()=>Object.keys(kinds).map(k=>form.querySelector('[data-kind="'+k+'"]'));
    const selected=k=>branch?data.policies[k]:[...form.querySelectorAll('input[name="'+k+'"]:checked')].map(el=>el.value);
    let dirty=false;
    function preview(box) {
      const k=box.dataset.kind;
      box.querySelector('[data-default]').hidden=!!routes[k].length;
      box.querySelector('[data-path]').textContent=routes[k].length?[...routes[k]].sort((a,b)=>a.minimum-b.minimum).map(r=>
        (r.name||'New route')+' from '+(r.minimum??'…')+' · '+[...[...r.levels].sort((a,b)=>a.number-b.number).map(l=>l.number+'. '+(l.name||'Level')+' ('+(l.officers.map(id=>data.officers?.find(o=>o.username===id&&id.startsWith('@unit-manager:'))?.name||id).join(l.mode==='all'?' and ':' or ')||'assign officers')+')'),k==='imprest'?'Accounts issues imprest':'Accounts records payment'].join(' → ')).join(' | '):
        branch?'Inherited from organisation':!data.policies[k]?'Standard approval · Accounts handles '+(k==='imprest'?'issue':'posting and payment'):[...data.stages.filter(s=>selected(k).includes(s.id)).map(s=>s.label),'Accounts records payment'].join(' → ');
    }
    function draw(box) {
      const k=box.dataset.kind, officers=(data.officers||[]).filter(o=>o.kinds.includes(k));
      box.querySelector('[data-routes]').innerHTML=routes[k].map((r,i)=>`<article data-route="${i}">
        <div class="route-line"><label>Route name<input data-field="name" required maxlength="80" value="${esc(r.name)}"></label>
        <label>Starting amount<input data-field="minimum" type="number" required min="0" step="0.01" value="${esc(r.minimum)}"></label>
        <button type="button" data-remove="route">Remove route</button></div>
        ${r.levels.map((l,j)=>`<div class="route-level" data-level="${j}">
          <label>Level no.<input data-field="number" type="number" required min="1" step="1" value="${esc(l.number)}"></label>
          <label>Level name<input data-field="name" required maxlength="80" value="${esc(l.name)}"></label>
          <label>Who approves<select data-field="mode">${option('any','Any one',l.mode)}${option('all','All assigned',l.mode)}</select></label>
          <button type="button" data-remove="level">Remove level</button>
          <div class="route-officers"><label>Assign officer<select data-officer><option value="">Choose an officer…</option>
            ${officers.filter(o=>!l.officers.includes(o.username)).map(o=>option(o.username,o.name+' · '+o.role+(o.username.startsWith('@unit-manager:')?'':' ('+o.username+')'))).join('')}</select></label>
          ${l.officers.map((id,p)=>`<button type="button" data-unassign="${p}" title="Remove officer">${esc(officers.find(o=>o.username===id)?.name||id+' · unavailable')} ×</button>`).join('')}
          ${officers.length?'':'<small>No eligible officers. Check branch and finance access in Staff users.</small>'}</div></div>`).join('')}
        <button type="button" data-add-level>Add level</button></article>`).join('');
      preview(box);
    }
    controls().forEach(draw);
    report(message);
    form.querySelector('[data-close]').onclick=()=>dialog.close();
    function edit(event) {
      const el=event.target,box=el.closest('[data-kind]');
      if(!box)return;
      const list=routes[box.dataset.kind], i=el.closest('[data-route]')?.dataset.route,j=el.closest('[data-level]')?.dataset.level;
      const r=list[i],l=r?.levels[j];
      dirty=true; picker.disabled=true; report('Save before switching branches, or close to discard changes.');
      if(el.hasAttribute('data-add-route')) list.push({name:'',minimum:list.length?null:0,levels:[level(1)]});
      else if(el.hasAttribute('data-add-level')) r.levels.push(level(Math.max(0,...r.levels.map(v=>v.number))+1));
      else if(el.dataset.remove==='route') list.splice(i,1);
      else if(el.dataset.remove==='level') r.levels.splice(j,1);
      else if(el.hasAttribute('data-unassign')) l.officers.splice(el.dataset.unassign,1);
      else if(el.hasAttribute('data-officer') && el.value) l.officers.push(el.value);
      else {
        if(el.dataset.field) (l||r)[el.dataset.field]=el.type==='number'?(el.value===''?null:Number(el.value)):el.value;
        return preview(box);
      }
      draw(box);
    }
    form.onclick=e=>{if(e.target.matches('button[type=button]'))edit(e);};
    form.oninput=e=>{if(e.target.matches('input'))edit(e);};
    form.onchange=async e=>{
      if(e.target!==picker) {if(e.target.matches('select'))edit(e);return;}
      if(dirty)return;
      form.inert=true;
      try {await load(picker.value);}
      catch(error){picker.value=branch;report(error.message,true);}
      finally {form.inert=false;}
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      const policies={staff:selected('staff'),vendor:selected('vendor')};
      for(const k of Object.keys(policies)){
        if(!policies[k].length && routes[k].length) policies[k]=data.policies[k];
        if(!policies[k].length)return report('Select at least one stage for '+k+'.',true);
      }
      form.inert=true;
      let saved=false;
      try {
        const result=await request({action:'save',scope:branch,routes,policies,recordVersion:data.recordVersion});
        saved=true;
        await load(branch,result.message);
      } catch(error) {
        report(saved?'Saved. Reopen settings to refresh the list.':error.message,true);
        if(saved)form.querySelector('[type=submit]').disabled=true;
      } finally {form.inert=false;}
    };
  };
  try {await load(null);} catch(error){root.textContent=error.message;}
}
