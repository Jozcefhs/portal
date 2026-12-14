const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(id,name)=>'<option value="'+esc(id)+'">'+esc(name)+'</option>';

const locationHeaders=['Branch code','Time zone','Local currency'];
export function regionalTotals(rows){
  const totals=new Map();
  for(const row of rows){
    if(row.currency==='Unspecified'||row.currency==='—')continue;
    const key=row.currency||'';
    if(!totals.has(key))totals.set(key,{branch:'Total',...(key?{currency:key}:{})});
    const total=totals.get(key);
    for(const [k,v] of Object.entries(row)){
      if(typeof v==='number')total[k]=(total[k]||0)+Math.round(v*1000);
    }
  }
  return [...totals.values()].map(t=>Object.fromEntries(Object.entries(t).map(([k,v])=>[k,typeof v==='number'?v/1000:v])));
}

function today(now=new Date()){
  return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}

export function parseRegionalCsv(text,levels){
  const lines=text.trim().split(/\r\n?|\n/).filter(l=>l.trim());
  function fields(line){
    const result=[];
    let value='',quoted=false,closed=false;
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(c===','&&!quoted){result.push(value.trim());value='';closed=false;}
      else if(c==='"'){
        if(quoted&&line[i+1]==='"'){value+='"';i++;}
        else if(quoted){quoted=false;closed=true;}
        else if(!closed&&!value.trim())quoted=true;
        else throw Error('Invalid CSV quote.');
      }else if(closed&&c.trim())throw Error('Check the closing quotes in your CSV.');
      else value+=c;
    }
    if(quoted)throw Error('Use one line per branch and close quoted names.');
    result.push(value.trim());
    return result;
  }
  if(lines.length<2||lines.length>2001)throw Error('Supply a header and 1 to 2,000 branches.');
  const header=fields(lines.shift()).map(s=>s.toLowerCase());
  const indices=['Branch name',...levels].map(s=>header.indexOf(s.toLowerCase()));
  const optional=locationHeaders.map(s=>header.indexOf(s.toLowerCase()));
  if(indices.includes(-1)||new Set(header).size!==header.length||header.length!==indices.length+optional.filter(i=>i!==-1).length)
    throw Error('Use the column headings from the current template.');
  return lines.map((l,i)=>{
    const values=fields(l),row=indices.map(j=>values[j]);
    if(values.length!==header.length||!row[0]||!row[1]||row.some((v,j)=>j&&v&&!row[j-1]))throw Error('Check branch and parent levels on row '+(i+2)+'.');
    if(optional.some(j=>j!==-1)){
      const [code,timeZone,currency]=optional.map(j=>values[j]||'');
      row.push({code,timeZone,currency});
    }
    return row;
  });
}

export async function openRegionalManagement(staffFetch,signal,user,onSwitch,onRefresh){
  if(signal.aborted||document.querySelector('dialog[open][data-regions]'))return;
  const d=document.createElement('dialog');
  d.dataset.regions='';
  d.setAttribute('aria-labelledby','regions-title');
  d.innerHTML=`<style>
  dialog[data-regions]{width:min(940px,95vw);max-height:92vh;padding:0;background:white;color:#153659;border:0;border-radius:16px}
  [data-regions] :is(header,footer){display:flex;gap:12px;align-items:center;justify-content:space-between;padding:14px 20px;background:#113855;color:white}
  [data-regions] h2{font-size:20px;margin:0;color:white}
  [data-regions] main{padding:18px;display:block}
  [data-regions] .rg-row{display:flex;flex-wrap:wrap;gap:10px;align-items:end}
  [data-regions] :is(label,legend){font-weight:600;font-size:14px}
  [data-regions] label{flex:1 1 170px;min-width:0}
  [data-regions] :is(select,input,textarea){display:block;box-sizing:border-box;width:100%;padding:9px;border:1px solid #b6cadf;border-radius:7px;color:#153659;background:white}
  [data-regions] input[type=checkbox]{display:inline;width:16px;min-height:0;vertical-align:middle;margin-right:7px}
  [data-regions] button{margin:0;width:auto;padding:9px 13px;min-height:36px;font-size:14px}
  [data-regions] button:disabled{opacity:.6}
  [data-regions] details{border:1px solid #cedce9;border-radius:10px;margin:12px 0;padding:14px}
  [data-regions] summary{font-weight:700;cursor:pointer;color:#10558f}
  [data-regions] p{margin:10px 0;line-height:1.5;font-size:14px;overflow-wrap:anywhere}
  [data-regions] .rg-scroll{max-height:33vh;overflow:auto;margin:10px 0}
  [data-regions] table{width:100%;min-width:0;border-collapse:collapse;font-size:14px}
  [data-regions] :is(td,th){padding:8px;text-align:left;border-bottom:1px solid #e0e9ef;overflow-wrap:anywhere}
  [data-regions] .rg-branch-location{display:grid}
  [data-regions] .rg-branch-actions{display:flex;align-items:center;gap:16px}
  [data-regions] .rg-branch-actions button{padding:0;min-height:32px;border:0;border-radius:0;background:transparent;color:#105da8;font-weight:600;white-space:nowrap;text-decoration:underline;text-underline-offset:3px}
  [data-regions] .rg-branch-actions button:hover{color:#073b70;text-decoration-thickness:2px}
  [data-regions] .rg-branch-actions button:focus-visible{outline:2px solid #105da8;outline-offset:2px}
  @media(max-width:680px){
    [data-regions] [data-list] :is(table,tbody){display:block}
    [data-regions] [data-list] thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    [data-regions] [data-list] tbody tr{display:grid;gap:4px;padding:10px 4px 4px;border-bottom:1px solid #e0e9ef}
    [data-regions] [data-list] td{padding:0;border:0}
    [data-regions] .rg-branch-location{display:flex;flex-wrap:wrap;gap:2px 12px;font-size:13px;color:#486581}
    [data-regions] .rg-branch-actions{gap:24px}
    [data-regions] .rg-branch-actions button{min-height:44px}
  }
  [data-regions] [data-confirm]{background:#f1f8fd;border:1px solid #94bdd7;border-radius:9px;padding:14px;color:#153659}
  [data-regions] [hidden]{display:none!important}
  [data-regions] footer{position:sticky;bottom:0;font-size:14px}
  </style><header><h2 id="regions-title">Regional management</h2><button data-close>Close</button></header>
  <main></main><footer><span role="status" aria-live="polite">Loading…</span><button data-reload>Reload</button></footer>`;
  const find=s=>d.querySelector(s);
  const root=find('main'),status=find('[role=status]');
  document.body.append(d);
  const close=()=>{d.close();d.remove();signal.removeEventListener('abort',close);};
  d.addEventListener('close',()=>{signal.removeEventListener('abort',close);d.remove();},{once:true});
  signal.addEventListener('abort',close,{once:true});
  find('[data-close]').onclick=close;
  d.showModal();
  let data,busy=false,query='',unit='',offset=0;
  async function request(body){
    const res=await staffFetch('/api/regional-management',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify(body)});
    const result=await res.json();
    if(!res.ok||!result.ok)throw Error(result.message||'Reload the directory and try again.');
    signal.throwIfAborted();
    return result;
  }
  async function run(fn){
    if(busy)return;
    busy=true;root.inert=true;status.textContent='Working…';
    try{status.textContent=await fn()||'Ready.';}
    catch(error){status.textContent=error.message;}
    finally{busy=false;root.inert=false;}
  }
  function page(part){
    const list=find('[data-list]');
    list.innerHTML=`<div class="rg-scroll"><table><thead><tr><th>Branch</th><th>Hierarchy</th><th>Code and location</th><th>Workspace</th></tr></thead>
      <tbody>${part.branches.map(b=>`<tr><td><label>${data.owner?`<input type="checkbox" value="${esc(b.id)}">`:''}${esc(b.name)}</label></td><td>${esc(data.labels.get(b.unit)||'Unassigned')}</td>
      <td><div class="rg-branch-location">${[b.id,b.timeZone,b.currency].filter(Boolean).map(value=>`<span>${esc(value)}</span>`).join('')}</div></td>
      <td><div class="rg-branch-actions">
        <button type="button" data-switch="${esc(b.id)}" aria-label="Open ${esc(b.name)}">Open</button>
        ${data.owner?`<button type="button" data-location="${esc(b.id)}" aria-label="Edit location for ${esc(b.name)}">Edit location</button>`:''}
      </div></td></tr>`).join('')}</tbody></table></div>
      <div class="rg-row"><button data-prev ${offset?'':'disabled'}>Previous</button><span>${part.total?offset+1:0}–${offset+part.branches.length} of ${part.total}</span>
      <button data-next ${offset+40<part.total?'':'disabled'}>Next</button>${data.owner?'<button data-all>Select page</button>':''}</div>`;
    list.querySelectorAll('[data-switch]').forEach(b=>b.onclick=()=>{close();onSwitch(b.dataset.switch);});
    const form=find('[data-locale]');
    if(form)form.hidden=true;
    list.querySelectorAll('[data-location]').forEach(button=>button.onclick=()=>{
      const b=part.branches.find(b=>b.id===button.dataset.location);
      find('[data-confirm]').hidden=true;
      form.hidden=false;
      find('[data-location-name]').textContent=b.name+' ['+b.id+']';
      find('[data-zone]').value=b.timeZone||'';
      find('[data-currency]').value=b.currency||'';
      find('[data-review-location]').onclick=()=>run(()=>preview({locale:{id:b.id,
        timeZone:find('[data-zone]').value.trim(),currency:find('[data-currency]').value.trim().toUpperCase()}}));
      find('[data-zone]').focus();
    });
    find('[data-prev]').onclick=()=>search(offset-40);
    find('[data-next]').onclick=()=>search(offset+40);
    if(data.owner)find('[data-all]').onclick=()=>list.querySelectorAll('input').forEach(el=>el.checked=true);
  }
  function search(start){
    find('[data-confirm]').hidden=true;
    run(async()=>{
      query=find('[type=search]').value;unit=find('[data-unit]').value;
      const part=await request({action:'get',query,unit,offset:start,pageOnly:true});
      if(part.version!==data.version)throw Error('Directory changed. Reload before continuing.');
      offset=start;page(part);
    });
  }
  async function preview(change){
    const result=await request({...change,action:'preview',version:data.version});
    const box=find('[data-confirm]');
    const explanation=change.assignment ? 'Manager for '+data.labels.get(change.assignment.id)+' · '+(change.assignment.manager||'None')+
      ' · '+(change.assignment.permissions.join(', ')||'No extra regional permissions') :
      change.locale ? (change.locale.timeZone||'No time zone')+' · '+(change.locale.currency||'No local currency') :
      change.levels ? change.levels.join(' → ') : change.add ? 'Create '+change.add.name : '';
    box.hidden=false;
    box.innerHTML=`<strong>Review before saving</strong><p>${esc(explanation)}</p><p>${result.created} new branches · ${result.addedUnits} new units · ${result.changed} branches updated · ${result.skipped} unchanged</p>
    <p>${result.sample.map(esc).join('<br>')}</p>
    <p>${result.effects.map(e=>esc(e.name)+' · '+e.before+' → '+e.after+' branches ('+e.added+' gained, '+e.removed+' lost)').join('<br>')}</p>
    <button data-save>Confirm and save</button> <button data-cancel>Cancel</button>`;
    box.scrollIntoView({block:'nearest'});
    root.querySelector('[data-cancel]').onclick=()=>box.hidden=true;
    find('[data-save]').onclick=()=>run(async()=>{
      await request({...change,action:'save',version:data.version});
      box.hidden=true;await load();
      if(result.created)await onRefresh();
      return 'Saved. '+result.created+' new branches. '+result.changed+' branches updated.';
    });
    return 'Review the changes and confirm to save.';
  }
  function draw(){
    const {owner,levels,units,staff}=data;
    const map=new Map(units.map(u=>[u.id,u]));
    function path(u){
      const arr=[];
      while(u&&arr.length<6){arr.unshift(u);u=map.get(u.parent);}
      return arr;
    }
    const labels=new Map(units.map(u=>[u.id,path(u).map(t=>t.name).join(' / ')]));
    data.labels=labels;
    const choices=units.map(u=>option(u.id,labels.get(u.id))).join('');
    const allowed=units.filter(u=>owner||data.managed.includes(u.id));
    const posted=data.notices.map(n=>`<p><strong>${esc(labels.get(n.id))}</strong> · ${esc(n.actor)} · ${esc(n.time.slice(0,10))}<br>${esc(n.message)}</p>`).join('');
    const reportUnits=allowed.filter(u=>owner||u.permissions.some(p=>p==='finance'||p==='people'));
    const sendUnits=allowed.filter(u=>owner||u.permissions.includes('notices'));
    root.innerHTML=`<p><strong>Headquarters → ${levels.map(esc).join(' → ')} → Branch</strong></p>
    <p>${units.length} units · ${data.total} accessible branches. ${owner?'Branches can stay unassigned. Choose a task below.':'Open a branch to use your assigned modules.'}</p>
    ${posted?'<details open><summary>Regional notices</summary><div class="rg-scroll">'+posted+'</div></details>':''}
    ${owner?`<details ${units.length?'':'open'}><summary>Set up levels and units</summary>
      <p>Enter your level names from highest to lowest. Renaming a level keeps its position, managers and approval routes.</p>
      <div class="rg-row"><label>Levels, separated by commas<input data-levels value="${esc(levels.join(', '))}"></label><button data-config>Review levels</button></div>
      <p>Save your levels before creating units. You can also create units by CSV.</p>
      <div class="rg-row"><label>Parent<select data-parent>${option('','Headquarters')+units.filter(u=>path(u).length<levels.length).map(u=>option(u.id,labels.get(u.id))).join('')}</select></label>
      <label><span data-label></span><input data-name maxlength="100"></label><button data-add>Review new unit</button></div></details>
    <details><summary>Batch create and assign branches</summary>
      <p>Up to 2,000 rows per file. Start with ${esc(levels[0])} and leave unused lower levels blank. Matching names link existing branches. Transfers require a separate move.</p>
      <p>Branch code, time zone and local currency are optional. Use unique codes for branches with the same name in different locations. Copy saved codes from the list below. For example, use ca-1, America/Toronto and CAD.</p>
      <a download="Regional branches.csv" href="data:text/csv;charset=utf-8,%EF%BB%BF${encodeURIComponent(['Branch name',...levels,...locationHeaders].join(',')+'\r\n')}">Download CSV template</a>
      <div class="rg-row"><label>Completed CSV<input type="file" accept=".csv"></label><button data-import>Preview import</button></div></details>
    ${units.length?`<details><summary>Assign managers and permissions</summary>
      <p>Only active staff with existing limited branch access are eligible. Assignment replaces their branch list with the branches in all their units. Removing their last assignment restores their original list. Configure module access and approval limits in Staff users.</p>
      <div class="rg-row"><label>Unit<select data-target>${choices}</select></label>
      <label>Manager<select data-manager>${option('','No manager')+staff.map(s=>option(s.id,s.name+' ('+s.id+')')).join('')}</select></label></div>
      <p>Additional regional permissions still require the corresponding module access.</p>
      <div class="rg-row"><label><input type="checkbox" value="notices">Post notices</label><label><input type="checkbox" value="finance">Journal comparison</label>
      <label><input type="checkbox" value="people">Attendance and membership reports</label><button data-assign>Review manager</button></div></details>`:''}`:''}
    ${reportUnits.length?`<details><summary>Compare branches and totals</summary>
      <div class="rg-row"><label>Unit<select data-report-unit>${reportUnits.map(u=>option(u.id,labels.get(u.id))).join('')}</select></label>
      <label>Report<select data-metric></select></label><label>Day<input type="date" value="${today()}"></label><button data-report>Compare</button></div>
      <p>Journal timestamps use each branch’s time zone when available. Saved calendar dates stay as recorded. Totals are separate for each recorded currency. Entries without a currency appear only under their branch.</p>
      <div data-results class="rg-scroll"></div></details>`:''}
    ${sendUnits.length?`<details><summary>Post a regional notice</summary><p>Shown in Regional management to staff in the unit and its branches.</p>
    <select aria-label="Notice audience" data-audience>${sendUnits.map(u=>option(u.id,labels.get(u.id))).join('')}</select><textarea aria-label="Notice" maxlength="600"></textarea><button data-send>Post notice</button></details>`:''}
    <div class="rg-row"><label>Find a branch<input type="search" placeholder="Name, code or location"></label><label>Unit<select data-unit>${option('','All accessible branches')+option('-','Unassigned')+choices}</select></label><button data-find>Search</button></div>
    <div data-list></div>
    ${owner?`<fieldset data-locale hidden><legend data-location-name></legend>
      <div class="rg-row"><label>Time zone<input data-zone list="regional-zones" placeholder="Asia/Tokyo"></label>
      <datalist id="regional-zones">${['UTC',...(Intl.supportedValuesOf?.('timeZone')||[])].map(v=>option(v,v)).join('')}</datalist>
      <label>Local currency<input data-currency list="regional-currencies" maxlength="3" placeholder="JPY"></label>
      <datalist id="regional-currencies">${(Intl.supportedValuesOf?.('currency')||[]).map(v=>option(v,v)).join('')}</datalist>
      <button data-review-location>Review location</button></div>
      <p>Leave a field blank to clear it. These details do not change ledger amounts, exchange rates or the branch’s regional assignment.</p></fieldset>`:''}
    ${owner&&units.length?`<p>Tick branches on this page to assign or move them.</p><div class="rg-row">
      <label>Destination<select data-destination><option disabled selected value="">Choose destination</option>${choices+option('-','Unassigned')}</select></label><button data-move>Review move</button></div>`:''}
    <div data-confirm hidden></div>`;
    page(data);
    root.oninput=()=>find('[data-confirm]').hidden=true;
    root.querySelectorAll('details').forEach(section=>section.addEventListener('toggle',()=>{
      if(section.open)root.querySelectorAll('details').forEach(el=>{if(el!==section)el.open=false;});
    }));
    find('[data-find]').onclick=()=>search(0);
    find('[type=search]').onkeydown=e=>{if(e.key==='Enter')search(0);};
    find('[data-unit]').onchange=()=>search(0);
    if(owner){
      const parent=find('[data-parent]');
      parent.onchange=()=>find('[data-label]').textContent='New '+levels[path(map.get(parent.value)).length];
      parent.onchange();
      find('[data-config]').onclick=()=>run(()=>preview({levels:find('[data-levels]').value.split(',').map(s=>s.trim())}));
      find('[data-add]').onclick=()=>run(()=>preview({add:{parent:parent.value,name:find('[data-name]').value}}));
      find('[data-import]').onclick=()=>run(async()=>{
        const file=find('[type=file]').files[0];
        if(!file||file.size>2*1024*1024)throw Error('Select a CSV up to 2 MB.');
        const rows=parseRegionalCsv(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()),levels);
        return preview({rows});
      });
      if(units.length){
        const target=find('[data-target]'),manager=find('[data-manager]');
        const checks=[...find('[data-assign]').parentNode.querySelectorAll('input')];
        target.onchange=()=>{
          const u=map.get(target.value);
          manager.value=u.manager;
          checks.forEach(el=>el.checked=u.permissions.includes(el.value));
        };
        target.onchange();
        find('[data-assign]').onclick=()=>run(()=>preview({assignment:{id:target.value,manager:manager.value,permissions:checks.filter(el=>el.checked).map(el=>el.value)}}));
        find('[data-move]').onclick=()=>run(()=>{
          const dest=find('[data-destination]').value;
          if(!dest)throw Error('Select a destination.');
          return preview({move:{ids:[...root.querySelectorAll('[data-list] input:checked')].map(el=>el.value),unit:dest==='-'?'':dest}});
        });
      }
    }
    if(sendUnits.length)find('[data-send]').onclick=()=>run(async()=>{
      await request({action:'notice',id:find('[data-audience]').value,message:find('textarea').value});
      await load();return 'Notice posted.';
    });
    if(reportUnits.length){
      const target=find('[data-report-unit]'),metric=find('[data-metric]');
      target.onchange=()=>{
        const p=map.get(target.value).permissions;
        metric.innerHTML=(owner||p.includes('finance')?option('finance','Posted journal activity'):'')+
          (owner||p.includes('people')?option('staff','Staff clocked in')+(user.edition==='school'?'':option('members','Member profiles today'))+
          (user.edition==='faith'?option('services','Service check-ins'):''):'');
        find('[data-results]').replaceChildren();
      };
      target.onchange();
      metric.onchange=find('[type=date]').onchange=()=>find('[data-results]').replaceChildren();
      find('[data-report]').onclick=()=>run(async()=>{
        const rows=[],output=find('[data-results]');
        output.replaceChildren();
        let next=0;
        do{
          const part=await request({action:'report',date:find('[type=date]').value,metric:metric.value,id:target.value,offset:next,version:data.version});
          rows.push(...part.rows);next=part.next;
          status.textContent='Compared '+new Set(rows.map(r=>r.branch)).size+' branches…';
        }while(next&&d.open);
        if(!d.open||!rows.length)return 'No branches to compare.';
        const keys=Object.keys(rows[0]);
        output.innerHTML='<table><thead><tr>'+keys.map(k=>'<th>'+esc(k[0].toUpperCase()+k.slice(1).replace(/[A-Z]/g,c=>' '+c.toLowerCase()))+'</th>').join('')+'</tr></thead><tbody>'+
          [...regionalTotals(rows),...rows].map(r=>'<tr>'+keys.map(k=>'<td>'+esc(r[k].toLocaleString())+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
        return 'Compared '+new Set(rows.map(r=>r.branch)).size+' branches.';
      });
    }
  }
  async function load(){
    data=await request({action:'get'});
    offset=0;query=unit='';
    draw();
  }
  find('[data-reload]').onclick=()=>run(load);
  await run(load);
}
