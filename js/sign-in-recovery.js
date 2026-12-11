(() => {
  const link = document.querySelector('[data-recovery-login]');
  if (!link) return;
  const kind = link.dataset.recoveryLogin;
  const staff = kind === 'staff';
  const input = document.getElementById(staff ? 'staffUsername' : 'parentEmail');
  const status = document.getElementById('recoveryRequestStatus');
  let sending = false;
  window.addEventListener('pageshow', event => {
    if (event.persisted) { sending = false; status.textContent = ''; }
  });
  link.addEventListener('click', async event => {
    event.preventDefault();
    if (sending) return;
    const login = input.value.trim();
    if (!login || !input.reportValidity()) {
      input.focus();
      status.textContent = staff ? 'Enter your staff login username first.' : 'Enter your registered parent email first.';
      return;
    }
    sending = true;
    status.textContent = 'Requesting your recovery code…';
    try {
      const response = await fetch('/api/' + kind + '-password-recovery', {
        method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'request', [staff ? 'username' : 'email']:login})
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !/^[a-f0-9]{64}$/.test(result.scope)) throw Error(result.message || 'Please try again.');
      location.assign(link.href + '#code-' + result.scope);
    } catch (error) {
      status.textContent = error.message || 'Unable to request a code. Please try again.';
      sending = false;
    }
  });
})();

