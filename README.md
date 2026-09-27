# SketchSpace

Real-time collaborative whiteboard built with Node.js, Express, Socket.io and MongoDB.

## Progress
- [x] Stage 1: real-time drawing, live cursors, rooms, undo
- [x] Stage 2: signup/login (JWT + bcrypt), protected sockets, rate limiting
- [x] Stage 3: boards persisted in MongoDB, owner/editor/viewer roles
- [ ] Stage 4: React + TypeScript frontend, chat, export
- [ ] Stage 5: Docker, deployment

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill in `MONGO_URI` and `JWT_SECRET`
3. `npm start`
4. Open http://localhost:3000, create an account, and share the invite link.

## How roles work
- The first person to open a room becomes its **owner**.
- Anyone else who opens the link joins as an **editor** (can draw).
- The owner can demote any other member to **viewer** (read-only) from the
  "Manage access" panel that only the owner sees. This is enforced on the
  server, not just hidden in the UI, so a viewer genuinely cannot draw.
- Boards are saved to MongoDB automatically (every few seconds while
  someone is drawing, and immediately when the last person leaves), so
  drawings survive a server restart.

## API
| Method | Route | Description |
|---|---|---|
| POST | /api/auth/register | Create account, returns JWT |
| POST | /api/auth/login | Login, returns JWT |
| GET | /api/auth/me | Current user (needs Bearer token) |

## Security notes
- Passwords hashed with bcrypt
- JWT required for both REST and WebSocket connections
- Auth routes rate-limited
- Every draw/undo/clear event is re-checked against the user's role on
  the server, so the "view-only" restriction can't be bypassed from
  the browser console
- Secrets live in `.env`, which is git-ignored
