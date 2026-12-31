/**
 * Cox's Bazar City College — Administrator Login Controller
 * Pure Vanilla JavaScript (Zero Frameworks)
 *
 * Security:
 * - Admin User ID to Firebase Auth account mapping happens strictly server-side.
 * - Zero administrator emails, passwords, or tokens are stored in client code or localStorage.
 * - Sessions use HttpOnly cookies issued by /api/auth/admin-login.
 */

function showMessage(text, tone = 'danger') {
  const box = document.getElementById('loginMessage');
  if (!box) return;
  box.className = `alert-box ${tone}`;
  box.textContent = text;
  box.classList.remove('hidden');
}

function hideMessage() {
  const box = document.getElementById('loginMessage');
  if (!box) return;
  box.textContent = '';
  box.classList.add('hidden');
}

function setLoading(isLoading) {
  const btn = document.getElementById('loginSubmitBtn');
  const spinner = document.getElementById('loginSpinner');
  const label = document.getElementById('loginBtnLabel');
  const forgotBtn = document.getElementById('forgotPasswordBtn');
  if (btn) btn.disabled = isLoading;
  if (forgotBtn) forgotBtn.disabled = isLoading;
  if (spinner) spinner.classList.toggle('hidden', !isLoading);
  if (label) label.textContent = isLoading ? 'VERIFYING...' : 'LOGIN TO ADMIN PANEL';
}

async function checkExistingSession() {
  try {
    const res = await fetch('/api/admin/me', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      window.location.replace('/admin-dashboard.html');
    }
  } catch {
    // Remain on login page if connectivity check fails
  }
}

function initPasswordToggle() {
  const input = document.getElementById('adminPasswordInput');
  const toggleBtn = document.getElementById('togglePasswordBtn');
  const showIcon = document.getElementById('eyeIconShow');
  const hideIcon = document.getElementById('eyeIconHide');
  if (!input || !toggleBtn) return;

  toggleBtn.addEventListener('click', () => {
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    toggleBtn.setAttribute('aria-pressed', String(isHidden));
    toggleBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    if (showIcon) showIcon.classList.toggle('hidden', isHidden);
    if (hideIcon) hideIcon.classList.toggle('hidden', !isHidden);
    input.focus();
  });
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  hideMessage();

  const userIdInput = document.getElementById('adminUserIdInput');
  const passwordInput = document.getElementById('adminPasswordInput');
  const userId = (userIdInput?.value || '').trim();
  const password = passwordInput?.value || '';

  if (userIdInput && userIdInput.value !== userId) {
    userIdInput.value = userId;
  }

  if (!userId || !password) {
    showMessage('Please enter both User ID and Password.', 'danger');
    if (!userId) userIdInput?.focus();
    else passwordInput?.focus();
    return;
  }

  setLoading(true);
  try {
    const res = await fetch('/api/auth/admin-login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json',
      },
      body: JSON.stringify({ userId, password }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showMessage(
        data.error || 'Unable to sign in. Please verify your credentials and try again.',
        'danger',
      );
      setLoading(false);
      return;
    }

    const nextUrl = typeof data.redirect === 'string' && data.redirect.startsWith('/')
      ? data.redirect
      : '/admin-dashboard.html';
    window.location.replace(nextUrl);
  } catch {
    showMessage('Unable to connect to the authentication service. Please try again.', 'danger');
    setLoading(false);
  }
}

async function handleForgotPassword() {
  hideMessage();
  const userIdInput = document.getElementById('adminUserIdInput');
  const userId = (userIdInput?.value || '').trim();

  if (!userId) {
    showMessage('Please enter your Admin User ID first to request a password reset.', 'warning');
    userIdInput?.focus();
    return;
  }

  const forgotBtn = document.getElementById('forgotPasswordBtn');
  if (forgotBtn) forgotBtn.disabled = true;

  try {
    const res = await fetch('/api/auth/admin-forgot-password', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json',
      },
      body: JSON.stringify({ userId }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      showMessage(
        data.error || 'Unable to send a password reset email right now.',
        'danger',
      );
      return;
    }

    showMessage(
      data.message || 'A password reset link has been sent to the authorized administrator email registered in Firebase Authentication.',
      'success',
    );
  } catch {
    showMessage('Unable to connect to the authentication service. Please try again.', 'danger');
  } finally {
    if (forgotBtn) forgotBtn.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initPasswordToggle();
  document.getElementById('adminLoginForm')?.addEventListener('submit', (e) => {
    void handleLoginSubmit(e);
  });
  document.getElementById('forgotPasswordBtn')?.addEventListener('click', () => {
    void handleForgotPassword();
  });
  void checkExistingSession();
});
