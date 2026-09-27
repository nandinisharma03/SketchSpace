// --- Auth: no token means go to the login page ---
const token = localStorage.getItem('token');
const loginUrl = () => 'login.html?next=' + encodeURIComponent(location.pathname + location.search);
if (!token) location.href = loginUrl();

const socket = io({ auth: { token } });
socket.on('connect_error', (err) => {
  if (err.message === 'Unauthorized') {
    localStorage.removeItem('token');
    location.href = loginUrl();
  }
});

// --- Elements ---
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const cursorsEl = document.getElementById('cursors');
const usersEl = document.getElementById('users');
const colorEl = document.getElementById('color');
const sizeEl = document.getElementById('size');
const paletteEl = document.getElementById('palette');

// --- Color palette: reliable click-to-pick swatches (works even when the
// browser's native color picker popup fails to open, e.g. in some VMs/remote desktops) ---
const PRESET_COLORS = ['#222222', '#e63946', '#f4a261', '#2a9d8f', '#264653', '#4363d8', '#9b5de5', '#ffffff'];
let currentColor = PRESET_COLORS[0];

PRESET_COLORS.forEach((c) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch' + (c === currentColor ? ' active' : '');
  b.style.background = c;
  b.style.borderColor = c === '#ffffff' ? '#ccc' : 'transparent';
  b.title = c;
  b.onclick = () => setColor(c, b);
  paletteEl.appendChild(b);
});

function setColor(c, btn) {
  currentColor = c;
  colorEl.value = c;
  erasing = false;
  document.getElementById('eraser').textContent = 'Eraser';
  paletteEl.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

// Native picker still works as a fallback for a custom color
colorEl.addEventListener('input', () => setColor(colorEl.value, null));

// --- Room id comes from the URL (?room=abc). If missing, create one. ---
const params = new URLSearchParams(location.search);
let roomId = params.get('room');
if (!roomId) {
  roomId = Math.random().toString(36).slice(2, 8);
  history.replaceState(null, '', `?room=${roomId}`);
}

// Join on every (re)connect so a dropped connection restores the room
socket.on('connect', () => socket.emit('join-room', { roomId }));

document.getElementById('logout').onclick = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  location.href = 'login.html';
};

// --- Drawing helpers ---
function drawSegment(s) {
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.size;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s.x0, s.y0);
  ctx.lineTo(s.x1, s.y1);
  ctx.stroke();
}
function redrawAll(segments) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  segments.forEach(drawSegment);
}
redrawAll([]);

function getPos(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) * canvas.width) / r.width,
    y: ((e.clientY - r.top) * canvas.height) / r.height,
  };
}

// --- Local drawing ---
let drawing = false, last = null, strokeId = null, erasing = false;

canvas.addEventListener('pointerdown', (e) => {
  drawing = true;
  last = getPos(e);
  strokeId = socket.id + '-' + Date.now();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const p = getPos(e);
  sendCursor(p);
  if (!drawing) return;
  const seg = {
    strokeId, x0: last.x, y0: last.y, x1: p.x, y1: p.y,
    color: erasing ? '#ffffff' : currentColor,
    size: erasing ? +sizeEl.value * 3 : +sizeEl.value,
  };
  drawSegment(seg);          // draw instantly on my screen
  socket.emit('draw', seg);  // tell everyone else
  last = p;
});
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
  canvas.addEventListener(ev, () => { drawing = false; })
);

// Throttle cursor updates to ~30/sec
let lastCursorSent = 0;
function sendCursor(p) {
  const now = Date.now();
  if (now - lastCursorSent < 33) return;
  lastCursorSent = now;
  socket.emit('cursor', { x: p.x / canvas.width, y: p.y / canvas.height });
}

// --- Stage 3: roles ---
const viewerBanner = document.getElementById('viewerBanner');
const ownerPanel = document.getElementById('ownerPanel');
const memberListEl = document.getElementById('memberList');
const drawTools = ['eraser', 'undo', 'clear'].map((id) => document.getElementById(id));
let myRole = 'editor';

function applyRoleUI() {
  const locked = myRole === 'viewer';
  canvas.style.pointerEvents = locked ? 'none' : 'auto';
  viewerBanner.hidden = !locked;
  drawTools.forEach((b) => (b.disabled = locked));
  paletteEl.querySelectorAll('.swatch').forEach((s) => (s.disabled = locked));
  colorEl.disabled = locked;
  sizeEl.disabled = locked;
  ownerPanel.hidden = myRole !== 'owner';
}

socket.on('role-changed', ({ role }) => {
  myRole = role;
  applyRoleUI();
});

function renderMembers(list) {
  if (myRole !== 'owner') return;
  memberListEl.innerHTML = '';
  list.forEach((u) => {
    if (u.id === socket.id) return; // owner doesn't change their own role
    const row = document.createElement('div');
    row.className = 'member-row';
    const label = document.createElement('span');
    label.textContent = u.name;
    row.appendChild(label);
    const select = document.createElement('select');
    ['editor', 'viewer'].forEach((r) => {
      const opt = document.createElement('option');
      opt.value = r;
      opt.textContent = r;
      if (r === u.role) opt.selected = true;
      select.appendChild(opt);
    });
    select.onchange = () => socket.emit('set-role', { targetUserId: u.userId, role: select.value });
    row.appendChild(select);
    memberListEl.appendChild(row);
  });
}

// --- Toolbar ---
document.getElementById('eraser').onclick = (e) => {
  erasing = !erasing;
  e.target.textContent = erasing ? 'Pen' : 'Eraser';
};
document.getElementById('undo').onclick = () => socket.emit('undo');
document.getElementById('clear').onclick = () => confirm('Clear the board for everyone?') && socket.emit('clear');
document.getElementById('copy').onclick = () => {
  navigator.clipboard.writeText(location.href);
  alert('Invite link copied! Share it with your friends.');
};

// --- Socket events ---
socket.on('init', ({ segments, me }) => {
  redrawAll(segments);
  myRole = me.role;
  applyRoleUI();
});
socket.on('draw', drawSegment);
socket.on('redraw', redrawAll);
socket.on('room-error', (msg) => alert(msg));

socket.on('users', (list) => {
  usersEl.innerHTML = '';
  list.forEach((u) => {
    const b = document.createElement('span');
    b.className = 'badge';
    b.style.background = u.color;
    const you = u.id === socket.id;
    b.textContent = u.name + (you ? ' (you)' : '') + (u.role !== 'editor' ? ` · ${u.role}` : '');
    usersEl.appendChild(b);
    if (you) { myRole = u.role; applyRoleUI(); }
  });
  renderMembers(list);
});

const cursorEls = new Map();
socket.on('cursor', ({ id, name, color, x, y }) => {
  let el = cursorEls.get(id);
  if (!el) {
    el = document.createElement('div');
    el.className = 'cursor';
    el.style.background = color;
    el.textContent = name;
    cursorsEl.appendChild(el);
    cursorEls.set(id, el);
  }
  el.style.left = x * 100 + '%';
  el.style.top = y * 100 + '%';
});
socket.on('cursor-left', (id) => {
  cursorEls.get(id)?.remove();
  cursorEls.delete(id);
});
