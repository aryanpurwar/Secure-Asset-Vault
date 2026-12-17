const API = 'http://localhost:5000';

// ── Auth guard ─────────────────────────────────────────────────────────────────
const userId = localStorage.getItem('userId');
const username = localStorage.getItem('username');
if (!userId) window.location.href = 'index.html';

document.getElementById('header-username').textContent = username || 'user';

// ── State ──────────────────────────────────────────────────────────────────────
let selectedFile = null;
let currentUploadData = null; // holds secretKey + iv after upload

// ── Toast ──────────────────────────────────────────────────────────────────────
function toast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// ── File size formatter ────────────────────────────────────────────────────────
function formatSize(bytes) {
  if (!bytes || bytes === 0) return '—';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }) +
    ' ' + d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
}

function getFileEmoji(name) {
  const ext = name.split('.').pop().toLowerCase();
  const map = {
    pdf: '📄', jpg: '🖼️', jpeg: '🖼️', png: '🖼️', gif: '🖼️',
    mp4: '🎬', mov: '🎬', mp3: '🎵', wav: '🎵',
    zip: '📦', rar: '📦', '7z': '📦',
    doc: '📝', docx: '📝', xls: '📊', xlsx: '📊',
    ppt: '📊', pptx: '📊', txt: '📃', js: '⚙️', json: '⚙️',
  };
  return map[ext] || '📁';
}

// ── Drop zone ──────────────────────────────────────────────────────────────────
const dropZone = document.getElementById('drop-zone');

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) setSelectedFile(file);
});

function onFileSelect(event) {
  const file = event.target.files[0];
  if (file) setSelectedFile(file);
}

function setSelectedFile(file) {
  selectedFile = file;
  const el = document.getElementById('selected-file-name');
  el.textContent = `✓ ${file.name} (${formatSize(file.size)})`;
}

// ── Upload ─────────────────────────────────────────────────────────────────────
async function uploadFile() {
  if (!selectedFile) {
    showUploadError('⚠ Please select a file first.');
    return;
  }

  const btn = document.getElementById('upload-btn');
  btn.classList.add('loading');
  btn.innerHTML = '<span class="spinner"></span> ENCRYPTING...';

  const progress = document.getElementById('progress-container');
  const fill = document.getElementById('progress-fill');
  progress.classList.add('show');

  // Animate progress
  let prog = 0;
  const interval = setInterval(() => {
    prog = Math.min(prog + Math.random() * 15, 88);
    fill.style.width = prog + '%';
  }, 200);

  try {
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('userId', userId);

    const res = await fetch(`${API}/upload`, { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');

    clearInterval(interval);
    fill.style.width = '100%';

    currentUploadData = { secretKey: data.secretKey, iv: data.iv, filename: data.filename };

    setTimeout(() => {
      progress.classList.remove('show');
      fill.style.width = '0';
      showKeyModal(data.secretKey);
      resetUploadForm();
      loadFiles();
    }, 400);

  } catch (err) {
    clearInterval(interval);
    progress.classList.remove('show');
    fill.style.width = '0';
    showUploadError(`⚠ ${err.message}`);
  } finally {
    btn.classList.remove('loading');
    btn.innerHTML = 'ENCRYPT & UPLOAD';
  }
}

function showUploadError(msg) {
  const el = document.getElementById('upload-error');
  el.textContent = msg;
  el.className = 'alert alert-error show';
  setTimeout(() => el.classList.remove('show'), 4000);
}

function resetUploadForm() {
  selectedFile = null;
  document.getElementById('file-input').value = '';
  document.getElementById('selected-file-name').textContent = '';
}

// ── Key Modal ──────────────────────────────────────────────────────────────────
function showKeyModal(secretKey) {
  document.getElementById('modal-key-text').textContent = secretKey;
  document.getElementById('key-modal').classList.add('open');
}

function closeModal() {
  document.getElementById('key-modal').classList.remove('open');
}

function copyKey(el) {
  const key = document.getElementById('modal-key-text').textContent;
  navigator.clipboard.writeText(key).then(() => {
    toast('Secret key copied to clipboard!', 'success');
    el.querySelector('.copy-hint').textContent = '✓ COPIED';
    setTimeout(() => {
      if (el.querySelector('.copy-hint'))
        el.querySelector('.copy-hint').textContent = 'CLICK TO COPY';
    }, 2000);
  }).catch(() => {
    // Fallback
    const textarea = document.createElement('textarea');
    textarea.value = key;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    toast('Secret key copied!', 'success');
  });
}

// ── Load Files ─────────────────────────────────────────────────────────────────
async function loadFiles() {
  const container = document.getElementById('file-list-container');
  container.innerHTML = `<div class="empty-state"><div class="empty-icon">⏳</div><p>Loading vault...</p></div>`;

  try {
    const res = await fetch(`${API}/files?userId=${userId}`);
    const data = await res.json();

    if (!res.ok || !Array.isArray(data) || data.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🗄️</div>
          <p>No files in vault — upload something to get started.</p>
        </div>`;
      updateStats([]);
      return;
    }

    updateStats(data);
    container.innerHTML = `<div class="file-list">${data.map(renderFileItem).join('')}</div>`;

  } catch (err) {
    container.innerHTML = `<div class="empty-state"><p style="color:var(--red)">⚠ Could not load files.</p></div>`;
  }
}

function renderFileItem(file) {
  const emoji = getFileEmoji(file.originalName);
  const date = formatDate(file.createdAt);
  const size = formatSize(file.size);
  return `
    <div class="file-item" id="file-${file._id}">
      <div class="file-icon">${emoji}</div>
      <div class="file-info">
        <div class="file-name">${escapeHtml(file.originalName)}</div>
        <div class="file-meta">${date} · ${size}</div>
      </div>
      <div class="file-badge">AES-256</div>
      <div class="file-actions">
        <button class="btn btn-ghost" title="Copy filename"
          onclick="copyToClipboard('${file.filename}', 'Filename copied!')">
          COPY ID
        </button>
        <button class="btn btn-red" title="Delete file"
          onclick="deleteFile('${file._id}', '${escapeHtml(file.originalName)}')">
          DELETE
        </button>
      </div>
    </div>`;
}

function updateStats(files) {
  document.getElementById('stat-total').textContent = files.length;
  document.getElementById('stat-enc').textContent = files.length;
  const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
  document.getElementById('stat-size').textContent = formatSize(totalBytes);
}

// ── Delete File ────────────────────────────────────────────────────────────────
async function deleteFile(fileId, name) {
  if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
  try {
    const res = await fetch(`${API}/files/${fileId}?userId=${userId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete failed');
    toast(`"${name}" deleted.`, 'success');
    document.getElementById(`file-${fileId}`)?.remove();
    loadFiles();
  } catch (err) {
    toast(`⚠ ${err.message}`, 'error');
  }
}

// ── Verify Key & Download ──────────────────────────────────────────────────────
async function verifyAndDownload() {
  const key = document.getElementById('verify-key-input').value.trim();
  const alertEl = document.getElementById('verify-alert');

  if (!key) {
    alertEl.textContent = '⚠ Please enter a secret key.';
    alertEl.className = 'alert alert-error show';
    return;
  }
  if (key.length !== 64) {
    alertEl.textContent = '⚠ Invalid key length. Secret key must be 64 characters.';
    alertEl.className = 'alert alert-error show';
    return;
  }

  alertEl.textContent = '⏳ Verifying key...';
  alertEl.className = 'alert alert-info show';

  try {
    const res = await fetch(`${API}/verify-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secretKey: key }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Invalid key');

    alertEl.textContent = `✓ Key verified for "${data.originalName}". Decrypting...`;
    alertEl.className = 'alert alert-success show';
    toast(`Decrypting "${data.originalName}"...`, 'info');

    await downloadFile(data.filename, key, data.iv, data.originalName);

    alertEl.textContent = `✓ "${data.originalName}" downloaded successfully.`;
    alertEl.className = 'alert alert-success show';
    document.getElementById('verify-key-input').value = '';

  } catch (err) {
    alertEl.textContent = `⚠ ${err.message}`;
    alertEl.className = 'alert alert-error show';
  }
}

async function downloadFile(filename, secretKey, iv, originalName) {
  const res = await fetch(`${API}/download/${encodeURIComponent(filename)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secretKey, iv }),
  });

  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error || 'Download failed');
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = originalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast(`"${originalName}" downloaded!`, 'success');
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function copyToClipboard(text, message) {
  navigator.clipboard.writeText(text).then(() => toast(message, 'success'))
    .catch(() => toast('Copy failed', 'error'));
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}

function logout() {
  localStorage.removeItem('userId');
  localStorage.removeItem('username');
  window.location.href = 'index.html';
}

// ── Init ───────────────────────────────────────────────────────────────────────
loadFiles();
