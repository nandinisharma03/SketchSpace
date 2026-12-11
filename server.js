require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const authRoutes = require('./routes/auth');
const { verifyToken } = require('./middleware/auth');
const mongoose = require('mongoose');
const Room = require('./models/Room');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 16) {
  console.error('JWT_SECRET is too short for production. Use at least 16 random characters.');
  process.exit(1);
}

const app = express();
// Behind a hosting proxy (Render, Heroku...) the real client IP is in X-Forwarded-For.
// Needed so rate limiting counts each visitor separately instead of the proxy as one user.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());

// Used by Docker / hosting platforms to check the app is alive
app.get('/health', (req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'up' : 'down', uptime: Math.round(process.uptime()) });
});
app.use('/api/auth', authRoutes);

// ---- Serve the React build (client/dist) ----
const clientDist = path.join(__dirname, 'client', 'dist');
app.use(express.static(clientDist));

// ---- Socket auth: reject connections without a valid JWT ----
io.use((socket, next) => {
  try {
    const payload = verifyToken(socket.handshake.auth && socket.handshake.auth.token);
    socket.user = { id: payload.id, name: payload.name };
    next();
  } catch {
    next(new Error('Unauthorized'));
  }
});

// ---- Live cache: rooms currently open, backed by MongoDB ----
// cache: code -> { dbId, doc, segments, messages, dirty, users: Map(socketId -> {name, userId, color, role}) }
const cache = new Map();
const MAX_SEGMENTS = 50000;
const MAX_MESSAGES = 100;
const plain = (x) => (x && typeof x.toObject === 'function' ? x.toObject() : x);
const COLORS = ['#e6194B', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#008080', '#9A6324', '#800000'];

function usersList(entry) {
  return [...entry.users.entries()].map(([id, u]) => ({ id, name: u.name, color: u.color, role: u.role, userId: u.userId }));
}

// Load a room from the cache, or from MongoDB, creating it (owner = joiningUserId) if it doesn't exist yet.
async function loadRoom(code, joiningUserId) {
  let entry = cache.get(code);
  if (!entry) {
    let doc = await Room.findOne({ code });
    if (!doc) {
      doc = await Room.create({ code, members: [{ user: joiningUserId, role: 'owner' }] });
    }
    entry = {
      dbId: doc._id,
      doc,
      segments: doc.segments.map(plain),
      messages: (doc.messages || []).map(plain),
      dirty: false,
      users: new Map(),
    };
    cache.set(code, entry);
  }
  return entry;
}

function roleOf(doc, userId) {
  const m = doc.members.find((m) => String(m.user) === String(userId));
  return m ? m.role : null;
}

// New visitors who aren't already a member join as 'editor'
async function ensureMembership(entry, userId) {
  let role = roleOf(entry.doc, userId);
  if (!role) {
    entry.doc.members.push({ user: userId, role: 'editor' });
    await entry.doc.save();
    role = 'editor';
  }
  return role;
}

async function flush(code) {
  const entry = cache.get(code);
  if (!entry || !entry.dirty) return;
  entry.dirty = false;
  await Room.updateOne({ _id: entry.dbId }, { segments: entry.segments, messages: entry.messages });
}

// Periodically save boards that changed, so a crash doesn't lose recent drawing
setInterval(() => {
  for (const code of cache.keys()) flush(code).catch((e) => console.error('flush error', e));
}, 4000).unref();

io.on('connection', (socket) => {
  let roomCode = null;

  socket.on('join-room', async ({ roomId }) => {
    try {
      roomCode = String(roomId || '').trim().slice(0, 30);
      if (!roomCode) return;
      const entry = await loadRoom(roomCode, socket.user.id);
      const role = await ensureMembership(entry, socket.user.id);

      // The socket may have dropped while we were talking to the database
      if (socket.disconnected) {
        if (entry.users.size === 0) cache.delete(roomCode);
        return;
      }

      socket.join(roomCode);
      const color = COLORS[entry.users.size % COLORS.length];
      entry.users.set(socket.id, { name: socket.user.name, userId: socket.user.id, color, role });
      socket.role = role;

      socket.emit('init', { segments: entry.segments, messages: entry.messages, me: { id: socket.id, color, role } });
      io.to(roomCode).emit('users', usersList(entry));
    } catch (err) {
      console.error('join-room error', err);
      socket.emit('room-error', 'Could not open that room.');
    }
  });

  socket.on('draw', (seg) => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    if (!entry || socket.role === 'viewer') return; // server-side permission check
    const clean = {
      strokeId: String(seg.strokeId),
      x0: +seg.x0, y0: +seg.y0, x1: +seg.x1, y1: +seg.y1,
      color: String(seg.color).slice(0, 9),
      size: Math.min(Math.max(+seg.size || 3, 1), 40),
      userId: socket.id,
    };
    if (entry.segments.length < MAX_SEGMENTS) entry.segments.push(clean);
    entry.dirty = true;
    socket.to(roomCode).emit('draw', clean);
  });

  socket.on('cursor', ({ x, y }) => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    const u = entry && entry.users.get(socket.id);
    if (!u) return;
    socket.to(roomCode).volatile.emit('cursor', { id: socket.id, name: u.name, color: u.color, x, y });
  });

  socket.on('undo', async () => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    if (!entry || socket.role === 'viewer') return;
    for (let i = entry.segments.length - 1; i >= 0; i--) {
      if (entry.segments[i].userId === socket.id) {
        const lastStroke = entry.segments[i].strokeId;
        entry.segments = entry.segments.filter((s) => s.strokeId !== lastStroke);
        break;
      }
    }
    entry.dirty = true;
    await flush(roomCode);
    io.to(roomCode).emit('redraw', entry.segments);
  });

  socket.on('clear', async () => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    if (!entry || socket.role === 'viewer') return;
    entry.segments = [];
    entry.dirty = true;
    await flush(roomCode);
    io.to(roomCode).emit('redraw', []);
  });

  // ---- Chat: any member (including viewers) can talk ----
  socket.on('chat', (payload) => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    if (!entry) return;
    const text = String((payload && payload.text) || '').trim().slice(0, 500);
    if (!text) return;

    // Simple rate limit: max 5 messages per 5 seconds per connection
    const now = Date.now();
    socket.chatTimes = (socket.chatTimes || []).filter((t) => now - t < 5000);
    if (socket.chatTimes.length >= 5) return socket.emit('chat-error', 'You are sending messages too fast.');
    socket.chatTimes.push(now);

    const msg = { id: `${now}-${socket.id}`, userId: socket.user.id, name: socket.user.name, text, at: now };
    entry.messages.push(msg);
    if (entry.messages.length > MAX_MESSAGES) entry.messages = entry.messages.slice(-MAX_MESSAGES);
    entry.dirty = true;
    io.to(roomCode).emit('chat', msg);
  });

  // Owner changes another member's role. targetUserId is the Mongo user id (stable),
  // not the socket id, so it keeps working across reconnects.
  socket.on('set-role', async ({ targetUserId, role }) => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    if (!entry || socket.role !== 'owner') return;
    if (!['editor', 'viewer'].includes(role)) return;
    if (String(targetUserId) === String(socket.user.id)) return; // can't change your own (owner) role

    const m = entry.doc.members.find((m) => String(m.user) === String(targetUserId));
    if (!m) return;
    m.role = role;
    await entry.doc.save();

    for (const [sid, u] of entry.users.entries()) {
      if (String(u.userId) === String(targetUserId)) {
        u.role = role;
        entry.users.set(sid, u);
        const targetSocket = io.sockets.sockets.get(sid);
        if (targetSocket) targetSocket.role = role; // must update the live socket, not just the cache entry
        io.to(sid).emit('role-changed', { role });
      }
    }
    io.to(roomCode).emit('users', usersList(entry));
  });

  socket.on('disconnect', async () => {
    if (!roomCode) return;
    const entry = cache.get(roomCode);
    if (!entry) return;
    entry.users.delete(socket.id);
    io.to(roomCode).emit('cursor-left', socket.id);
    io.to(roomCode).emit('users', usersList(entry));
    if (entry.users.size === 0) {
      await flush(roomCode).catch((e) => console.error('flush on empty error', e));
      cache.delete(roomCode); // free memory once everyone has left
    }
  });
});

// Any non-API GET returns the React app (so /?room=abc works)
app.get(/^\/(?!api|socket\.io).*/, (req, res) => {
  const index = path.join(clientDist, 'index.html');
  if (!fs.existsSync(index)) {
    return res.status(503).send('Frontend not built yet. Run "npm run build" (or use "npm run dev:client" during development).');
  }
  res.sendFile(index);
});

const PORT = process.env.PORT || 3000;
connectDB().then(() => {
  if (!fs.existsSync(path.join(clientDist, 'index.html'))) {
    console.log('Note: frontend not built. Run "npm run build", or "npm run dev:client" for development.');
  }
  server.listen(PORT, () => console.log(`SketchSpace running at http://localhost:${PORT}`));
});

// Hosting platforms send SIGTERM on every deploy/restart: save all open boards first
async function shutdown(signal) {
  console.log(`${signal} received, saving open boards...`);
  try {
    await Promise.all([...cache.keys()].map((code) => flush(code)));
  } catch (err) {
    console.error('Error while saving on shutdown', err);
  }
  process.exit(0);
}
['SIGTERM', 'SIGINT'].forEach((sig) => process.on(sig, () => shutdown(sig)));

module.exports = { app, server, io }; // exported for tests
