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

export function openSurchargeCheckout({ request, submission }) {
  return new Promise((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.style.cssText = 'box-sizing:border-box;width:min(620px,90vw);max-height:90vh;overflow:auto;padding:24px;border:1px solid #adc4db;border-radius:12px';
    dialog.innerHTML = `<h2>Late submission surcharge</h2><p>${escape(submission.Description)} · ${escape(money(submission.AmountKobo))}</p><p>${escape(Object.entries(submission.Context || {}).filter(([, value]) => value).map(([key, value]) => `${key}: ${value}`).join(' · '))}</p>
      <p>Deadline: ${escape(new Date(submission.Deadline).toLocaleString())}</p>
      <p>The validated record is reserved. Payment submits that saved version automatically, even if you close this window. Later edits are not included. Payment does not grant academic approval.</p>
      <p style="overflow-wrap:anywhere">Reference: ${escape(submission.Reference)}</p>
      <p role="status" data-status>${escape(submission.Status)}</p><button data-pay>Pay with Paystack</button> <button data-salary>Deduct from my next salary</button> <button data-check>Check payment / submission</button> <button data-close>Close — keep pending</button>`;
    document.body.append(dialog); dialog.showModal();
    let timer, busy = false, finished = false;
    const status = dialog.querySelector('[data-status]');
    if (submission.PaidAt || submission.Status === 'Submitted') dialog.querySelector('[data-pay]').disabled = true;
    const close = result => { if (finished) return; finished = true; clearTimeout(timer); dialog.close(); dialog.remove(); result ? resolve(result) : reject(new Error('Submission is pending. Resume it from Submission deadlines & surcharges; do not pay twice.')); };
    const check = async () => {
      if (busy || finished) return;
      busy = true;
      try {
        const result = await request('verifyAcademicSubmission', { ...scope(submission), Reference: submission.Reference });
        status.textContent = result.submission.Message || result.message || result.submission.Status;
        if (result.submission.Status === 'Submitted') { close({ ...result, message: result.submission.Message || 'Record submitted.' }); return; }
        if (result.submission.PaidAt) dialog.querySelector('[data-pay]').disabled = true;
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    };
    let polls = 0;
    const poll = async () => { await check(); if (!finished && ++polls < 120) timer = setTimeout(poll, 5000); };
    dialog.querySelector('[data-pay]').onclick = async () => {
      if (busy) return;
      const checkout = window.open('about:blank', '_blank');
      if (!checkout) { status.textContent = 'Allow pop-ups to open secure Paystack checkout.'; return; }
      checkout.opener = null; busy = true;
      try {
        const result = await request('payAcademicSubmission', { ...scope(submission), Reference: submission.Reference });
        if (result.submission.Status === 'Submitted') { checkout.close(); close(result); return; }
        if (!/^https:\/\/checkout\.paystack\.com\//.test(result.checkoutUrl || '')) throw new Error('Checkout address is unavailable. Check the payment status before trying again.');
        checkout.location.replace(result.checkoutUrl);
        status.textContent = 'Complete payment in Paystack. This window will check and confirm submission.';
        clearTimeout(timer); polls = 0; timer = setTimeout(poll, 5000);
      } catch (error) { checkout.close(); status.textContent = error.message; }
      finally { busy = false; }
    };
    const salary = dialog.querySelector('[data-salary]');
    salary.disabled = submission.Status !== 'Awaiting payment' || !!submission.PaidAt || submission.CanComplete === false;
    salary.onclick = async () => {
      if (busy || !window.confirm(`Submit this record and deduct ${money(submission.AmountKobo)} from your next salary?`)) return;
      busy = true;
      try {
        const result = await request('deductAcademicSubmission', {...scope(submission),Reference:submission.Reference,AmountKobo:submission.AmountKobo});
        if (result.submission.Status === 'Submitted') {
          const verified = submission.RecordType === 'cbt' ? await request('verifyAcademicSubmission',{...scope(submission),Reference:submission.Reference}) : result;
          close({...verified,message:result.submission.Message});
        }
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    };
    dialog.querySelector('[data-check]').onclick = check;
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
    <p role="status" data-status>Loading…</p><section data-active-deadlines></section><section data-settings></section><h3>Pending submissions and payment register</h3><p>Resume your checkout or check a payment without paying again. Paid records needing review are not reported as submitted.</p><section data-register></section><button data-close>Close</button>`;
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
  const options = (rows, key, selected, all) => `<option value="">${all}</option>${selected && !rows.some(row => row[key] === selected) ? `<option selected value="${escape(selected)}">${escape(selected)}</option>` : ''}${rows.map(row => `<option value="${escape(row[key])}" ${row[key] === selected ? 'selected' : ''}>${escape(row.Name || row[key])}</option>`).join('')}`;
  const row = rule => `<tr data-rule><td><select data-type>${Object.entries(types).map(([key, name]) => `<option value="${key}" ${key === rule.RecordType ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select></td>
    <td><select data-class>${options(classes, 'ClassId', rule.ClassId, 'All classes')}</select></td><td><select data-subject>${options(subjects, 'SubjectId', rule.SubjectId, 'All subjects')}</select></td>
    <td><input data-week type="number" min="1" max="53" value="${escape(rule.Week)}" aria-label="Week; blank means all" style="width:65px"></td>
    <td><input data-component value="${escape(rule.AssessmentComponentId)}" placeholder="All" aria-label="Assessment component ID" style="width:90px"></td>
    <td><input data-deadline type="datetime-local" required value="${rule.Deadline ? escape(new Date(Date.parse(rule.Deadline) + 3600000).toISOString().slice(0,16)) : ''}"></td>
    <td><input data-amount type="number" min="1" max="1000000" step="0.01" value="${Number(rule.AmountKobo || 10000) / 100}" aria-label="Surcharge in naira" style="width:100px"></td>
    <td><input data-enabled type="checkbox" ${rule.Enabled !== false ? 'checked' : ''} aria-label="Rule enabled"></td><td><button type="button" data-remove>Remove</button>${rule.Enabled && rule.RuleId && current.Enabled ? `<button type="button" data-postpone="${escape(rule.RuleId)}">Postpone</button>` : ''}</td></tr>`;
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
    settingsEl.querySelectorAll('[data-postpone]').forEach(button=>button.onclick=()=>void run(async()=>{
      const field=button.closest('tr').querySelector('[data-deadline]');
      const value=window.prompt('New deadline in West Africa Time (YYYY-MM-DD HH:MM)',field.value.replace('T',' '));
      if (value===null) return;
      if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(value.trim())) throw new Error('Enter the date and time as YYYY-MM-DD HH:MM.');
      const reason=window.prompt('Reason shown to teachers covered by this extension');
      if (!reason?.trim()) return;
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
    register.innerHTML = `<div style="overflow:auto"><table><thead><tr><th>Teacher / record</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${result.submissions.map((item, index) => `<tr><td>${escape(item.Actor)} · ${escape(item.Description)}<br><small>${escape(item.CreatedAt)}</small></td><td>${money(item.AmountKobo)}</td><td>${escape(item.Status)}<br>${escape(item.Message)}</td><td>${['Waived','Deadline extended'].includes(item.Status) ? (item.CanComplete ? `<button data-complete="${index}">Submit without payment</button>` : 'Awaiting teacher submission') : `<button data-payment="${index}">Review / check payment</button>`}${canManage && (item.Status==='Awaiting payment' || (item.PaymentMethod==='Salary deduction' && item.PayrollStatus==='Pending')) && !item.PaidAt ? ` <button data-pardon="${index}">Pardon</button>` : ''}</td></tr>`).join('')}</tbody></table></div><button data-reload>Refresh register</button>`;
    register.querySelectorAll('[data-pardon],[data-complete]').forEach(button=>button.onclick=()=>void run(async()=>{
      const pardon=button.hasAttribute('data-pardon');
      const item=result.submissions[Number(pardon?button.dataset.pardon:button.dataset.complete)];
      const reason=pardon ? window.prompt('Reason for waiving this individual surcharge') : '';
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
    current = result.settings; types = result.recordTypes; canManage = result.canManage;
    showDeadlines(result.activeDeadlines); render(); await loadRegister(); status.textContent = canManage ? 'Set a deadline and amount, then enable the feature when ready.' : 'Your submission deadlines and payment register.';
  });
}
