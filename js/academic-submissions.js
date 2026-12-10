const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const money = value => `NGN ${(Number(value) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
const scope = row => Object.fromEntries(['BranchId', 'SchoolSection', 'SessionId', 'TermId'].map(key => [key, row[key]]));
const policyChanged = () => window.dispatchEvent(new Event('dynamax:submission-policy-changed'));

export function deadlineButtonLabel(settings, type, input, normal, now = Date.now()) {
  if (!settings?.Enabled) return normal;
  const keys = ['ClassId', 'SubjectId', 'Week', 'AssessmentComponentId'];
  const rules = (settings.Rules || []).filter(row => row.Enabled && row.RecordType === type
    && keys.every(key => !row[key] || String(row[key]) === String(input[key] ?? '')))
    .sort((a, b) => keys.filter(key => b[key]).length - keys.filter(key => a[key]).length);
  return rules[0] && now > Date.parse(rules[0].Deadline) ? `Pay charges — ${money(rules[0].AmountKobo)}` : normal;
}

export function watchScorebookDeadline(button, readCharge) {
  const normal = button.textContent;
  let timer, busy = false, again = false, stopped = false;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('dynamax:submission-policy-changed', refresh);
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
  async function refresh() {
    clearTimeout(timer);
    if (stopped || !button.isConnected || button.closest('[hidden]')) { stop(); return; }
    if (document.hidden) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const { chargeKobo } = await readCharge();
      if (!stopped && !again && button.isConnected && !button.closest('[hidden]') &&
          button.getAttribute('aria-busy') !== 'true' && Number.isSafeInteger(chargeKobo) && chargeKobo >= 0) {
        button.textContent = chargeKobo ? `Pay charges — ${money(chargeKobo)}` : normal;
      }
    } catch { /* Keep the last label during a connection failure and retry. */ }
    finally {
      busy = false;
      if (!button.isConnected) stop();
      if (!stopped && !document.hidden) timer = setTimeout(refresh, again ? 0 : 30000);
      again = false;
    }
  }
  window.addEventListener('dynamax:submission-policy-changed', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  void refresh();
  return stop;
}

// Use the portal's own labelled modal for reasons, dates and confirmation.
function submissionDialog(title, body, action, setup) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'academic-submission-action';
    dialog.setAttribute('aria-label',title);
    dialog.style.cssText = 'box-sizing:border-box;width:min(540px,94vw);max-height:90vh;overflow:auto;padding:22px;border:1px solid #adc4db;border-radius:12px';
    dialog.innerHTML = `<h2>${escape(title)}</h2><form>${body}<footer style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">
      <button type="button" data-cancel>Cancel</button><button type="submit">${escape(action)}</button></footer></form>`;
    const form = dialog.querySelector('form');
    let result = null;
    form.onsubmit = event => {event.preventDefault(); result=Object.fromEntries(new FormData(form)); dialog.close();};
    dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
    dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});
    setup?.(form);
    document.body.append(dialog); dialog.showModal();
  });
}
const reasonField = '<label>Reason <textarea name="Reason" required maxlength="500" rows="3"></textarea></label>';
async function chooseAdvancePardon(request,context) {
  const {choices} = await request('getAcademicScorePardonChoices',context);
  if (!choices.length) throw new Error('No saved draft score sheets have a matching enabled deadline in this section and term.');
  const teachers = [...new Set(choices.map(row=>row.Teacher))].sort();
  const result = await submissionDialog('Pardon a score sheet',`<label>Teacher <select required name="Teacher" aria-label="Teacher"><option value="">Choose teacher</option>
    ${teachers.map(name=>`<option>${escape(name)}</option>`).join('')}</select></label>
    <label>Full-term score sheet <select required name="SheetId" aria-label="Full-term score sheet"></select></label><p data-amount></p>${reasonField}`,
    'Confirm pardon',form=>{
      const teacher=form.elements.Teacher,sheet=form.elements.SheetId,submit=form.querySelector('[type=submit]');
      function amount() {
        const selected=choices.find(c=>c.Teacher===teacher.value && c.SheetId===sheet.value);
        form.querySelector('[data-amount]').textContent=selected ? 'Full-term submission surcharge to waive · '+money(selected.AmountKobo) : '';
        submit.disabled=!selected;
      }
      function sheets() {
        sheet.replaceChildren(new Option('Choose score sheet',''));
        choices.filter(c=>c.Teacher===teacher.value).sort((a,b)=>a.Label.localeCompare(b.Label)).forEach(c=>sheet.add(new Option(c.Label,c.SheetId)));
        sheet.disabled=!teacher.value;
        amount();
      }
      teacher.onchange=sheets;sheet.onchange=amount;sheets();
    });
  if (!result) return;
  const choice=choices.find(c=>c.Teacher===result.Teacher && c.SheetId===result.SheetId);
  const saved=await request('grantAcademicScorePardon',{...context,...result,AmountKobo:choice.AmountKobo});
  policyChanged(); return saved.message;
}

export function openSurchargeCheckout({ request, submission }) {
  return new Promise((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'box-sizing:border-box;width:min(620px,90vw);max-height:90vh;overflow:auto;padding:24px;border:1px solid #adc4db;border-radius:12px';
    dialog.innerHTML = `<h2>Late submission surcharge</h2><p>${escape(submission.Description)} · ${escape(money(submission.AmountKobo))}</p><p data-context></p><p data-actor></p>
      <p>Deadline: ${escape(new Date(submission.Deadline).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})+' WAT')}</p>
      <p>The validated record is reserved. Payment submits that saved version automatically, even if you close this window. Later edits are not included. Payment does not grant academic approval.</p>
      <details><summary>Payment reference</summary><p style="overflow-wrap:anywhere">${escape(submission.Reference)}</p></details>
      <p role="status" data-status>${escape(submission.Status)}</p><button data-relieved hidden>Submit without payment</button> <button data-pay>Pay with Paystack</button> <button data-salary>Deduct from my next salary</button> <button data-check>Check payment / submission</button> <button data-close>Close — keep pending</button>`;
    document.body.append(dialog); dialog.showModal();
    const contextLine=dialog.querySelector('[data-context]');
    contextLine.textContent=submission.DisplayContext || '';
    dialog.querySelector('[data-actor]').textContent=submission.Actor ? 'Submitting account · '+submission.Actor : '';
    if (!submission.DisplayContext && submission.Context) {
      request('getAcademicSubmissionDescription',{...scope(submission),Reference:submission.Reference})
        .then(result=>{contextLine.textContent=result.displayContext || '';})
        .catch(()=>{contextLine.textContent='Submission details could not be loaded.';});
    }
    let timer, busy = false, finished = false, checkoutOpened = false;
    const status = dialog.querySelector('[data-status]');
    if (submission.PaidAt || submission.Status === 'Submitted') dialog.querySelector('[data-pay]').disabled = true;
    const close = result => { if (finished) return; finished = true; clearTimeout(timer); dialog.close(); dialog.remove(); result ? resolve(result) : reject(new Error('Submission is pending. Resume it from Submission deadlines & surcharges; do not pay twice.')); };
    const check = async (statusOnly = false) => {
      if (busy || finished) return;
      busy = true;
      try {
        const result = await request(statusOnly ? 'getAcademicSubmissionStatus' : 'verifyAcademicSubmission', { ...scope(submission), Reference: submission.Reference });
        status.textContent = result.submission.Message || result.message || result.submission.Status;
        if (result.submission.Status === 'Submitted') { close({ ...result, message: result.submission.Message || 'Record submitted.' }); return; }
        if (['Waived','Deadline extended'].includes(result.submission.Status)) {
          dialog.querySelector('[data-pay]').hidden=true;
          dialog.querySelector('[data-salary]').hidden=true;
          dialog.querySelector('[data-relieved]').hidden=!result.submission.CanComplete;
          status.textContent=result.submission.Status+' · '+(result.submission.Message || 'No surcharge is due.');
        } else if (result.submission.PaidAt) dialog.querySelector('[data-pay]').disabled = true;
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    };
    let polls = 0;
    const poll = async () => { await check(!checkoutOpened); if (!finished && ++polls < 120) timer = setTimeout(poll, checkoutOpened ? 5000 : 30000); };
    dialog.querySelector('[data-pay]').onclick = async () => {
      if (busy) return;
      const checkout = window.open('about:blank', '_blank');
      if (!checkout) { status.textContent = 'Allow pop-ups to open secure Paystack checkout.'; return; }
      checkout.opener = null; busy = true;
      try {
        const result = await request('payAcademicSubmission', { ...scope(submission), Reference: submission.Reference });
        if (result.submission.Status === 'Submitted') { checkout.close(); close(result); return; }
        if (!/^https:\/\/checkout\.paystack\.com\//.test(result.checkoutUrl || '')) throw new Error('Checkout address is unavailable. Check the payment status before trying again.');
        checkoutOpened=true; checkout.location.replace(result.checkoutUrl);
        status.textContent = 'Complete payment in Paystack. This window will check and confirm submission.';
        clearTimeout(timer); polls = 0; timer = setTimeout(poll, 5000);
      } catch (error) { checkout.close(); status.textContent = error.message; }
      finally { busy = false; }
    };
    const salary = dialog.querySelector('[data-salary]');
    salary.disabled = submission.Status !== 'Awaiting payment' || !!submission.PaidAt || submission.CanComplete === false;
    salary.onclick = async () => {
      if (busy) return;
      busy = true;
      try {
        if (!await submissionDialog('Confirm salary deduction',`<p>Submit this record and deduct <strong>${escape(money(submission.AmountKobo))}</strong> from your next salary?</p>`,'Confirm deduction')) return;
        const result = await request('deductAcademicSubmission', {...scope(submission),Reference:submission.Reference,AmountKobo:submission.AmountKobo});
        if (result.submission.Status === 'Submitted') {
          const verified = submission.RecordType === 'cbt' ? await request('verifyAcademicSubmission',{...scope(submission),Reference:submission.Reference}) : result;
          close({...verified,message:result.submission.Message});
        }
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    };
    dialog.querySelector('[data-relieved]').onclick = async () => {
      if (busy) return;
      busy=true;
      try {
        const result=await request('completeRelievedSubmission',{...scope(submission),Reference:submission.Reference});
        close({...result,message:'Submitted without payment.'});
      } catch (error) {status.textContent=error.message;} finally {busy=false;}
    };
    timer=setTimeout(poll,30000);
    dialog.querySelector('[data-check]').onclick = () => check();
    dialog.querySelector('[data-close]').onclick = () => close();
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  });
}

export async function openSubmissionSettings({ request, context, classes = [], subjects = [] }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'academic-submission-settings';
  dialog.style.cssText = 'box-sizing:border-box;width:min(1150px,95vw);max-height:92vh;overflow:auto;padding:22px;border:1px solid #adc4db;border-radius:12px';
  dialog.innerHTML = `<style>
    .academic-submission-settings .submission-master-switch{display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:10px;margin:0}
    .academic-submission-settings input[type=checkbox]{width:18px;height:18px;min-width:18px;flex:none;margin:0}
    .academic-submission-settings .submission-actions{display:flex;flex-wrap:wrap;gap:12px}
    .academic-submission-settings .submission-actions button{margin:0}
    </style><h2>Submission deadlines &amp; surcharges</h2><p>Settings apply only to the selected branch, school section, session and term. Amounts are per late submission, settled by Paystack or by a teacher-authorised salary deduction. Draft score entry and draft weekly work remain available.</p>
    <p>Times below are West Africa Time (UTC+01:00). A more specific class/subject/week/test rule overrides the general rule. Avoid equally specific overlapping rules.</p>
    <p role="status" data-status>Loading…</p><section data-active-deadlines></section><section data-settings></section><h3>Pending submissions and payment register</h3><button type="button" data-advance hidden>Pardon a score sheet</button><p>Resume your checkout or check a payment without paying again. Paid records needing review are not reported as submitted.</p><section data-register></section><button data-close>Close</button>`;
  document.body.append(dialog); dialog.showModal();
  const status = dialog.querySelector('[data-status]'), settingsEl = dialog.querySelector('[data-settings]'), register = dialog.querySelector('[data-register]');
  let current, types, canManage, busy = false;
  const run = async task => {
    if (busy) return; busy = true;
    dialog.querySelectorAll('button').forEach(b => b.disabled = true);
    try { await task(); } catch (error) { status.textContent = error.message; }
    finally { busy = false; dialog.querySelectorAll('button').forEach(b => b.disabled = false); }
  };
  dialog.querySelector('[data-close]').onclick = () => { if (!busy) { dialog.close(); dialog.remove(); } };
  dialog.querySelector('[data-advance]').onclick = () => void run(async()=>{
    const message=await chooseAdvancePardon(request,context);
    if (message) {status.textContent=message;await loadRegister();}
  });
  const options = (rows, key, selected, all) => `<option value="">${all}</option>${selected && !rows.some(row => row[key] === selected) ? `<option selected value="${escape(selected)}">${escape(selected)}</option>` : ''}${rows.map(row => `<option value="${escape(row[key])}" ${row[key] === selected ? 'selected' : ''}>${escape(row.Name || row[key])}</option>`).join('')}`;
  const row = rule => `<tr data-rule><td><select data-type>${Object.entries(types).map(([key, name]) => `<option value="${key}" ${key === rule.RecordType ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select></td>
    <td><select data-class>${options(classes, 'ClassId', rule.ClassId, 'All classes')}</select></td><td><select data-subject>${options(subjects, 'SubjectId', rule.SubjectId, 'All subjects')}</select></td>
    <td><input data-week type="number" min="1" max="53" value="${escape(rule.Week)}" aria-label="Week; blank means all" style="width:65px"></td>
    <td><input data-component value="${escape(rule.AssessmentComponentId)}" placeholder="All" aria-label="Assessment component ID" style="width:90px"></td>
    <td><input data-deadline type="datetime-local" required value="${rule.Deadline ? escape(new Date(Date.parse(rule.Deadline) + 3600000).toISOString().slice(0,16)) : ''}"></td>
    <td><input data-amount type="number" min="1" max="1000000" step="0.01" value="${Number(rule.AmountKobo || 10000) / 100}" aria-label="Surcharge in naira" style="width:100px"></td>
    <td><input data-enabled type="checkbox" ${rule.Enabled !== false ? 'checked' : ''} aria-label="Rule enabled"></td><td><button type="button" data-remove>Remove</button>${rule.Enabled && rule.RuleId && current.Enabled ? `<button type="button" data-postpone="${escape(rule.RuleId)}">Postpone</button>${rule.RecordType==='scorebook' ? `<button type="button" data-group-pardon="${escape(rule.RuleId)}">Pardon everyone</button>` : ''}` : ''}</td></tr>`;
  const showDeadlines = (rows = []) => {
    const panel = dialog.querySelector('[data-active-deadlines]');
    panel.innerHTML = '<h3>Active saved deadlines</h3>' + (rows.length
      ? '<div style="overflow:auto"><table><thead><tr><th>Section / session / term</th><th>Record</th><th>Applies to</th><th>Deadline (WAT)</th><th>Surcharge</th></tr></thead><tbody>' + rows.map(rule => {
        const selectors = [rule.Class || 'All classes', rule.Subject || 'All subjects', rule.Week && 'Week ' + rule.Week, rule.AssessmentComponentId].filter(Boolean);
        const time = new Date(rule.Deadline).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' });
        return '<tr>' + [[rule.SchoolSection, rule.Session, rule.Term].join(' / '), types[rule.RecordType], selectors.join(' · '), time, money(rule.AmountKobo)]
          .map(value => '<td>' + escape(value) + '</td>').join('') + '</tr>';
      }).join('') + '</tbody></table></div>' : '<p>No active saved deadlines in your accessible sections of this branch.</p>');
  };
  const render = () => {
    settingsEl.innerHTML = `<form><fieldset style="min-width:0" ${canManage ? '' : 'disabled'}><label class="submission-master-switch"><input name="Enabled" type="checkbox" ${current.Enabled ? 'checked' : ''}><span>Enable submission deadlines and surcharges</span></label>
      <div style="overflow:auto;margin:15px 0"><table style="min-width:1050px"><thead><tr>${['Record','Class','Subject','Week','Test ID','Deadline (WAT)','Amount (NGN)','Enabled',''].map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>${current.Rules.map(row).join('')}</tbody></table></div>
      <div class="submission-actions"><button type="button" data-add>Add deadline</button><button type="submit">Save settings</button></div></fieldset></form>`;
    settingsEl.querySelector('[data-add]').onclick = () => settingsEl.querySelector('tbody').insertAdjacentHTML('beforeend', row({ RecordType: 'cbt', Enabled: true }));
    settingsEl.onclick = event => { if (event.target.matches('[data-remove]')) event.target.closest('tr').remove(); };
    settingsEl.querySelectorAll('[data-group-pardon]').forEach(button=>button.onclick=()=>void run(async()=>{
      const rule=current.Rules.find(r=>r.RuleId===button.dataset.groupPardon);
      const label=(rows,key,value,all)=>value ? rows.find(r=>r[key]===value)?.Name || 'Selected '+key.replace('Id','').toLowerCase() : all;
      const coverage=[label(classes,'ClassId',rule.ClassId,'All classes'),label(subjects,'SubjectId',rule.SubjectId,'All subjects')].join(' / ');
      const result=await submissionDialog('Pardon everyone covered by this rule',`<p>${escape(coverage)} · ${money(rule.AmountKobo)} per scorebook submission</p>
        <p>This waives outstanding unpaid charges under this rule and disables it for the selected branch, section and term. Teachers can then submit their own records.</p>${reasonField}`,'Pardon everyone');
      if (!result) return;
      const saved=await request('saveAcademicSubmissionSettings',{...context,RevisionToken:current.RevisionToken,PardonRule:rule.RuleId,Reason:result.Reason});
      policyChanged(); current=saved.settings;render();
      showDeadlines((await request('getAcademicSubmissionSettings',{...context,IncludeActiveDeadlines:true})).activeDeadlines);
      await loadRegister();status.textContent=`Rule disabled. Unpaid submissions waived: ${saved.waivedCount}.`;
    }));
    settingsEl.querySelectorAll('[data-postpone]').forEach(button=>button.onclick=()=>void run(async()=>{
      const field=button.closest('tr').querySelector('[data-deadline]');
      const result=await submissionDialog('Postpone deadline',`<label>New deadline (WAT)<input name="Deadline" type="datetime-local" value="${escape(field.value)}" required></label>${reasonField}`,'Postpone deadline');
      if (!result) return;
      const value=result.Deadline, reason=result.Reason;
      const saved=await request('saveAcademicSubmissionSettings',{...context,Enabled:true,RevisionToken:current.RevisionToken,PostponeRule:button.dataset.postpone,NewDeadline:value.trim().replace(' ','T')+':00+01:00',Reason:reason});
      policyChanged();
      current=saved.settings; render();
      showDeadlines((await request('getAcademicSubmissionSettings',{...context,IncludeActiveDeadlines:true})).activeDeadlines);
      await loadRegister(); status.textContent='Deadline postponed for all teachers covered by this rule.';
    }));
    settingsEl.querySelector('form').onsubmit = event => {
      event.preventDefault(); void run(async () => {
        const Rules = [...settingsEl.querySelectorAll('[data-rule]')].map(tr => ({ RecordType: tr.querySelector('[data-type]').value,
          ClassId: tr.querySelector('[data-class]').value, SubjectId: tr.querySelector('[data-subject]').value,
          Week: tr.querySelector('[data-week]').value, AssessmentComponentId: tr.querySelector('[data-component]').value.trim(),
          Deadline: `${tr.querySelector('[data-deadline]').value}:00+01:00`, AmountKobo: Math.round(Number(tr.querySelector('[data-amount]').value) * 100), Enabled: tr.querySelector('[data-enabled]').checked }));
        const result = await request('saveAcademicSubmissionSettings', { ...context, Enabled: settingsEl.querySelector('[name=Enabled]').checked, Rules, RevisionToken: current.RevisionToken });
        policyChanged();
        current = result.settings; render();
        dialog.querySelector('[data-active-deadlines]').textContent = 'Refreshing saved deadlines…';
        const saved = await request('getAcademicSubmissionSettings', { ...context, IncludeChoices: true, IncludeActiveDeadlines: true });
        showDeadlines(saved.activeDeadlines); status.textContent = 'Deadline and surcharge settings saved.';
      });
    };
  };
  const loadRegister = async (cursor = '') => {
    const result = await request('listAcademicSubmissions', { ...context, Cursor: cursor });
    register.innerHTML = `<div style="overflow:auto"><table><thead><tr><th>Teacher / record</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${result.submissions.map((item, index) => `<tr><td>${escape(item.Actor)} · ${escape(item.Description)}<br>${escape(item.DisplayContext || '')}<br><small>${escape(item.CreatedAt)}</small></td><td>${money(item.AmountKobo)}</td><td>${escape(item.Status)}<br>${escape(item.Message)}</td><td>${item.AdvancePardon ? (item.Status==='Submitted' ? 'Pardon used' : 'Teacher can submit the full-term sheet') : ['Waived','Deadline extended'].includes(item.Status) ? (item.CanComplete ? `<button data-complete="${index}">Submit without payment</button>` : 'Awaiting teacher submission') : `<button data-payment="${index}">Review / check payment</button>`}${canManage && (item.Status==='Awaiting payment' || (item.PaymentMethod==='Salary deduction' && item.PayrollStatus==='Pending')) && !item.PaidAt ? ` <button data-pardon="${index}">Pardon</button>` : ''}</td></tr>`).join('')}</tbody></table></div><button data-reload>Refresh register</button>`;
    register.querySelectorAll('[data-pardon],[data-complete]').forEach(button=>button.onclick=()=>void run(async()=>{
      const pardon=button.hasAttribute('data-pardon');
      const item=result.submissions[Number(pardon?button.dataset.pardon:button.dataset.complete)];
      const reason=pardon ? (await submissionDialog('Pardon this submission',`<p>${escape(item.Actor)} · ${escape(item.DisplayContext || item.Description)} · ${money(item.AmountKobo)}</p>${reasonField}`,'Confirm pardon'))?.Reason : '';
      if (pardon && !reason?.trim()) return;
      await request(pardon?'pardonAcademicSubmission':'completeRelievedSubmission',{...context,Reference:item.Reference,Reason:reason});
      if (pardon) policyChanged();
      await loadRegister(); status.textContent=pardon?'Individual surcharge waived.':'Submitted without payment.';
    }));
    register.querySelector('[data-reload]').onclick = () => void run(loadRegister);
    if (result.nextCursor) {
      const next = document.createElement('button'); next.textContent = 'Next page';
      next.onclick = () => void run(() => loadRegister(result.nextCursor)); register.append(next);
    }
    register.querySelectorAll('[data-payment]').forEach(button => { button.onclick = () => void run(async () => {
      await openSurchargeCheckout({ request, submission: result.submissions[Number(button.dataset.payment)] }); await loadRegister();
    }); });
  };
  await run(async () => {
    const result = await request('getAcademicSubmissionSettings', { ...context, IncludeChoices: true, IncludeActiveDeadlines: true });
    classes = result.classes || classes; subjects = result.subjects || subjects;
    if (result.periodRequired) {
      types = result.recordTypes;
      showDeadlines(result.activeDeadlines);
      status.textContent = 'Choose a session and its term to edit deadlines or view payments.';
      return;
    }
    current = result.settings; types = result.recordTypes; canManage = result.canManage; dialog.querySelector('[data-advance]').hidden=!canManage;
    showDeadlines(result.activeDeadlines); render(); await loadRegister(); status.textContent = canManage ? 'Set a deadline and amount, then enable the feature when ready.' : 'Your submission deadlines and payment register.';
  });
}
