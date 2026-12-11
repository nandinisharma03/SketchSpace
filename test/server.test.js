// Integration tests: real Express + Socket.io server, with the database models replaced by
// in-memory fakes so the tests need no MongoDB. Run with: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const PORT = 41000 + Math.floor(Math.random() * 1000);
process.env.PORT = String(PORT);
process.env.JWT_SECRET = 'test-secret-for-ci';
delete process.env.NODE_ENV;
const BASE = `http://localhost:${PORT}`;

// ---------- in-memory fakes for the database layer ----------
function stub(rel, exports) {
  const file = require.resolve(path.join(root, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}
const users = [];
const rooms = [];
class FakeRoom {
  constructor(d) {
    Object.assign(this, d);
    this._id = 'room-' + (rooms.length + 1);
  }
  async save() {}
}
stub('config/db.js', async () => {});
stub('models/User.js', {
  findOne: async ({ email }) => users.find((u) => u.email === email) || null,
  create: async (d) => {
    const u = { _id: 'user-' + (users.length + 1), ...d };
    users.push(u);
    return u;
  },
  findById: async (id) => users.find((u) => u._id === id) || null,
});
stub('models/Room.js', {
  findOne: async ({ code }) => rooms.find((r) => r.code === code) || null,
  create: async (d) => {
    const r = new FakeRoom({ segments: [], messages: [], ...d });
    rooms.push(r);
    return r;
  },
  updateOne: async ({ _id }, update) => {
    const r = rooms.find((r) => r._id === _id);
    if (r) Object.assign(r, JSON.parse(JSON.stringify(update)));
  },
});

const { io: ioServer, server } = require(path.join(root, 'server.js'));
const { io } = require(path.join(root, 'node_modules', 'socket.io-client'));

// ---------- helpers ----------
const sockets = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(url, body, token) {
  const res = await fetch(BASE + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}
let counter = 0;
async function signup(name) {
  const r = await post('/api/auth/register', { name, email: `${name.toLowerCase()}${++counter}@test.com`, password: 'secret1' });
  assert.equal(r.status, 201);
  return r.body; // { token, user }
}
function connect(token) {
  const s = io(BASE, { auth: { token }, transports: ['websocket'] });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
function next(socket, event, ms = 1500) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timed out waiting for ' + event)), ms);
    socket.once(event, (data) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}
async function join(socket, roomId) {
  const init = next(socket, 'init');
  socket.emit('join-room', { roomId });
  return init;
}
const seg = (id, color = '#000000') => ({ strokeId: id, x0: 1, y0: 1, x1: 2, y1: 2, color, size: 3 });

// Wait until the server is accepting requests before the first test runs
before(async () => {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(BASE + '/health')).ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(100);
  }
  throw new Error('server did not start');
});

after(async () => {
  sockets.forEach((s) => s.disconnect());
  await sleep(200);
  ioServer.close();
  server.close();
});

// ---------- tests ----------
test('health check responds', async () => {
  const res = await fetch(BASE + '/health');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ok');
});

test('serves the React build when it exists', { skip: !fs.existsSync(path.join(root, 'client', 'dist', 'index.html')) }, async () => {
  const res = await fetch(BASE + '/?room=abc');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /id="root"/);
});

test('auth: register, login, validation and protected route', async () => {
  const email = 'auth-test@test.com';
  let r = await post('/api/auth/register', { name: 'Priya', email, password: 'secret1' });
  assert.equal(r.status, 201);
  assert.ok(r.body.token);
  const stored = users.find((u) => u.email === email);
  assert.notEqual(stored.password, 'secret1', 'password must not be stored in plain text');
  assert.ok(stored.password.startsWith('$2'), 'password must be a bcrypt hash');

  r = await post('/api/auth/register', { name: 'Priya', email, password: 'secret1' });
  assert.equal(r.status, 409, 'duplicate email');
  r = await post('/api/auth/register', { name: 'A', email: 'bad', password: '1' });
  assert.equal(r.status, 400, 'validation');

  r = await post('/api/auth/login', { email, password: 'secret1' });
  assert.equal(r.status, 200);
  const token = r.body.token;
  r = await post('/api/auth/login', { email, password: 'wrong' });
  assert.equal(r.status, 401);

  assert.equal((await fetch(BASE + '/api/auth/me')).status, 401);
  const me = await fetch(BASE + '/api/auth/me', { headers: { Authorization: 'Bearer ' + token } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.name, 'Priya');
});

test('sockets: connection without a valid token is rejected', async () => {
  await assert.rejects(connect('not-a-real-token'), /Unauthorized/);
});

test('roles: owner / editor / viewer, enforced on the server', async () => {
  const [A, B, C] = [await signup('Asha'), await signup('Ravi'), await signup('Meera')];
  const a = await connect(A.token);
  const b = await connect(B.token);
  const c = await connect(C.token);

  assert.equal((await join(a, 'roles-room')).me.role, 'owner');
  assert.equal((await join(b, 'roles-room')).me.role, 'editor');
  assert.equal((await join(c, 'roles-room')).me.role, 'editor');

  const seenByC = [];
  c.on('draw', (d) => seenByC.push(d));
  b.emit('draw', seg('s1'));
  await sleep(200);
  assert.equal(seenByC.length, 1, 'editor drawing reaches others');

  const changed = next(c, 'role-changed');
  a.emit('set-role', { targetUserId: C.user.id, role: 'viewer' });
  assert.deepEqual(await changed, { role: 'viewer' });

  const seenByB = [];
  b.on('draw', (d) => seenByB.push(d));
  c.emit('draw', seg('s2'));
  await sleep(200);
  assert.equal(seenByB.length, 0, 'viewer drawing is blocked by the server');

  b.emit('set-role', { targetUserId: C.user.id, role: 'editor' }); // B is not the owner
  await sleep(200);
  c.emit('draw', seg('s3'));
  await sleep(200);
  assert.equal(seenByB.length, 0, 'only the owner can change roles');
});

test('chat: broadcast, trimming, length cap, viewers allowed, rate limit', async () => {
  const [A, B] = [await signup('Chatty'), await signup('Quiet')];
  const a = await connect(A.token);
  const b = await connect(B.token);
  await join(a, 'chat-room');
  await join(b, 'chat-room');

  const gotB = [];
  b.on('chat', (m) => gotB.push(m));

  const first = next(a, 'chat');
  a.emit('chat', { text: '  hello team  ' });
  const msg = await first;
  assert.equal(msg.text, 'hello team');
  assert.equal(msg.name, 'Chatty', 'sender name comes from the token, not the client');

  a.emit('chat', { text: '   ' });
  a.emit('chat', {});
  a.emit('chat', null);
  await sleep(200);
  assert.equal(gotB.length, 1, 'empty or invalid messages are ignored');

  a.emit('chat', { text: 'x'.repeat(900) });
  await sleep(200);
  assert.equal(gotB[1].text.length, 500, 'long messages are capped');

  a.emit('set-role', { targetUserId: B.user.id, role: 'viewer' });
  await sleep(200);
  const fromViewer = next(a, 'chat');
  b.emit('chat', { text: 'viewer here' });
  assert.equal((await fromViewer).text, 'viewer here', 'viewers can still chat');

  const errored = next(a, 'chat-error');
  for (let i = 0; i < 8; i++) a.emit('chat', { text: 'spam ' + i });
  assert.match(await errored, /too fast/);
});

test('persistence: board and chat survive everyone leaving', async () => {
  const A = await signup('Keeper');
  const a = await connect(A.token);
  await join(a, 'persist-room');
  a.emit('chat', { text: 'remember me' });
  a.emit('draw', seg('p1', '#123456'));
  await sleep(200);
  a.disconnect(); // last person leaves -> board is saved to the database
  await sleep(500);

  const a2 = await connect(A.token);
  const init = await join(a2, 'persist-room');
  assert.equal(init.segments.length, 1);
  assert.equal(init.segments[0].color, '#123456');
  assert.equal(init.messages[0].text, 'remember me');
  assert.equal(init.me.role, 'owner');
});
