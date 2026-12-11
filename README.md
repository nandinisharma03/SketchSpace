# SketchSpace

Real-time collaborative whiteboard.
**Stack:** React + TypeScript (Vite), Node.js, Express, Socket.io, MongoDB, JWT.

## Progress
- [x] Stage 1: real-time drawing, live cursors, rooms, undo
- [x] Stage 2: signup/login (JWT + bcrypt), protected sockets, rate limiting
- [x] Stage 3: boards persisted in MongoDB, owner/editor/viewer roles
- [x] Stage 4: React + TypeScript frontend, live chat, export as PNG
- [ ] Stage 5: Docker, deployment

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill in `MONGO_URI` and `JWT_SECRET`
3. `npm run build` (installs and builds the React client)
4. `npm start` and open http://localhost:3000

### Development mode (hot reload)
Run two terminals:
- Terminal 1: `npm run dev` (Node server on :3000)
- Terminal 2: `npm run dev:client` (Vite on :5173, proxies /api and /socket.io)

Open http://localhost:5173

## Features
- Live drawing, cursors, undo, eraser, colors, brush size
- Rooms by link; owner / editor / viewer roles (enforced on the server)
- Live chat (last 100 messages saved per room, 500 chars max, rate limited)
- Export the board as a PNG
- Boards and chat survive server restarts (MongoDB)

## Project structure
```
server.js                              Express + Socket.io server
routes/ models/ middleware/ config/    REST auth, Mongoose models, JWT, DB
client/                                React + TypeScript app (Vite)
  src/pages/                           Login, Board
  src/components/                      Whiteboard (canvas), Toolbar, Chat
```

## Security notes
- Passwords hashed with bcrypt; JWT required for REST and WebSockets
- Auth routes rate-limited; chat rate-limited per connection
- Draw / undo / clear are re-checked against the user's role on the server
- Chat text is rendered by React (escaped), so it cannot inject HTML
- Secrets live in `.env`, which is git-ignored
