const API = 'http://localhost:5000';

// Redirect if already logged in
if (localStorage.getItem('userId')) {
  window.location.href = 'dashboard.html';
}

function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach((b, i) => {
    b.classList.toggle('active', (i === 0 && tab === 'login') || (i === 1 && tab === 'register'));
  });
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`panel-${tab}`).classList.add('active');
}

function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (loading) {
    btn.classList.add('loading');
    btn.innerHTML = '<span class="spinner"></span> PROCESSING...';
  } else {
    btn.classList.remove('loading');
    btn.innerHTML = btn.id === 'login-btn' ? 'AUTHENTICATE →' : 'CREATE VAULT →';
  }
}

function showAlert(id, message, type) {
  const el = document.getElementById(id);
  el.textContent = message;
  el.className = `alert alert-${type} show`;
}

async function handleLogin() {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  if (!username || !password) {
    return showAlert('login-error', '⚠ Username and password required.', 'error');
  }

  setLoading('login-btn', true);
  try {
    const res = await fetch(`${API}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');

    localStorage.setItem('userId', data.userId);
    localStorage.setItem('username', data.username);
    window.location.href = 'dashboard.html';
  } catch (err) {
    showAlert('login-error', `⚠ ${err.message}`, 'error');
    setLoading('login-btn', false);
  }
}

async function handleRegister() {
  const username = document.getElementById('reg-username').value.trim();
  const password = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;

  if (!username || !password || !confirm) {
    return showAlert('reg-alert', '⚠ All fields required.', 'error');
  }
  if (password.length < 6) {
    return showAlert('reg-alert', '⚠ Password must be at least 6 characters.', 'error');
  }
  if (password !== confirm) {
    return showAlert('reg-alert', '⚠ Passwords do not match.', 'error');
  }

  setLoading('reg-btn', true);
  try {
    const res = await fetch(`${API}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');

    showAlert('reg-alert', '✓ Vault created! Switching to login...', 'success');
    setTimeout(() => switchTab('login'), 1500);
  } catch (err) {
    showAlert('reg-alert', `⚠ ${err.message}`, 'error');
  } finally {
    setLoading('reg-btn', false);
  }
}

// Enter key support
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const loginActive = document.getElementById('panel-login').classList.contains('active');
  if (loginActive) handleLogin();
  else handleRegister();
});
