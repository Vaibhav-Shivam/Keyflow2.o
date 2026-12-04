/* KEYFLOW — Split-Card Authentication Controller */

document.addEventListener('DOMContentLoaded', async () => {
  const { api, ui } = window.KEYFLOW;

  const logoEl = document.getElementById('auth-diamond-logo');
  if (logoEl) logoEl.innerHTML = ui.brandLogoSVG(34);

  // Redirect already-authenticated users straight to dashboard
  const existing = await api.initSession();
  if (existing) {
    window.location.href = '/dashboard';
    return;
  }

  const tabSignIn = document.getElementById('tab-signin');
  const tabSignUp = document.getElementById('tab-signup');
  const formSignIn = document.getElementById('form-signin');
  const formSignUp = document.getElementById('form-signup');
  const errorBox = document.getElementById('auth-error-box');

  function showError(msg) {
    if (!msg) {
      errorBox.style.display = 'none';
      errorBox.textContent = '';
      return;
    }
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
  }

  function switchTab(mode) {
    showError('');
    if (mode === 'signup') {
      tabSignUp.classList.add('active');
      tabSignIn.classList.remove('active');
      formSignUp.style.display = 'block';
      formSignIn.style.display = 'none';
    } else {
      tabSignIn.classList.add('active');
      tabSignUp.classList.remove('active');
      formSignIn.style.display = 'block';
      formSignUp.style.display = 'none';
    }
  }

  tabSignIn.addEventListener('click', () => switchTab('signin'));
  tabSignUp.addEventListener('click', () => switchTab('signup'));

  if (window.location.hash === '#signup' || window.location.pathname === '/signup') {
    switchTab('signup');
  }

  // Password visibility toggles
  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      if (!target) return;
      target.type = target.type === 'password' ? 'text' : 'password';
    });
  });

  // Live password strength indicator
  const pwInput = document.getElementById('signup-password');
  const pwFill = document.getElementById('signup-strength-fill');
  const pwLabel = document.getElementById('signup-strength-label');

  pwInput.addEventListener('input', () => {
    const v = pwInput.value;
    let score = 0;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^a-zA-Z0-9]/.test(v)) score++;

    const widths = ['0%', '28%', '55%', '80%', '100%'];
    const colors = ['transparent', '#FF4D6D', '#F59E0B', '#00E5D4', '#22F3E5'];
    const labels = ['', 'Weak — add numbers & symbols', 'Fair — add uppercase or symbols', 'Strong password', 'Cyber-solid password'];
    pwFill.style.width = widths[score];
    pwFill.style.background = colors[score];
    pwLabel.textContent = v ? labels[score] : '';
  });

  // Sign In submit
  formSignIn.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const identifier = document.getElementById('login-identifier').value.trim();
    const password = document.getElementById('login-password').value;
    const remember_me = document.getElementById('login-remember').checked;

    if (!identifier || !password) {
      showError('Please enter both your email/username and password.');
      return;
    }

    const btn = document.getElementById('btn-signin-submit');
    btn.disabled = true;
    btn.textContent = 'Signing In...';
    try {
      await api.request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, remember_me }),
      });
      await api.initSession();
      window.location.href = '/dashboard';
    } catch (err) {
      showError(err.message);
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });

  // Sign Up submit
  formSignUp.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const full_name = document.getElementById('signup-fullname').value.trim();
    const username = document.getElementById('signup-username').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const password = document.getElementById('signup-password').value;

    if (full_name.length < 2) {
      showError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      showError('Username must be 3–20 characters using only letters, numbers, and underscores.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      showError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      showError('Password must be at least 8 characters long.');
      return;
    }

    const btn = document.getElementById('btn-signup-submit');
    btn.disabled = true;
    btn.textContent = 'Creating Account...';
    try {
      await api.request('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ full_name, username, email, password }),
      });
      await api.initSession();
      window.location.href = '/dashboard';
    } catch (err) {
      showError(err.message);
      btn.disabled = false;
      btn.textContent = 'Create Account';
    }
  });

  // Google OAuth Bridge
  document.getElementById('btn-google-oauth').addEventListener('click', async () => {
    showError('');
    try {
      await api.request('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          email: 'google.typist@keyflow.dev',
          full_name: 'Google Typist',
        }),
      });
      await api.initSession();
      window.location.href = '/dashboard';
    } catch (err) {
      showError(err.message);
    }
  });

  // Try as Guest
  document.getElementById('btn-try-guest').addEventListener('click', () => {
    api.enableGuestMode();
    window.location.href = '/practice';
  });

  // Fill Demo Credentials helper
  document.getElementById('btn-fill-demo')?.addEventListener('click', () => {
    document.getElementById('login-identifier').value = 'keymaster';
    document.getElementById('login-password').value = 'DemoPass123!';
  });
});
