# SketchSpace

[![CI](https://github.com/nandinisharma03/sketchspace/actions/workflows/ci.yml/badge.svg)](https://github.com/nandinisharma03/sketchspace/actions)

A real-time collaborative whiteboard. Create a room, share the link, and draw together with live cursors, chat and role-based access.

**Live demo:** https://sketchspace-8gyj.onrender.com  
**Screenshot / GIF:** _add a GIF of two browser windows drawing together_

## Features
- Live drawing sync with colors, brush size, eraser, per-user undo and clear
- Live cursors with names, and an online users list
- Signup / login (JWT, bcrypt) with rate limiting
- Rooms by link with **owner / editor / viewer** roles, enforced on the server
- Live chat (last 100 messages saved per room)
- Export the board as PNG
- Boards and chat persist in MongoDB and survive server restarts
- Dockerized, with automated tests and CI

## Tech stack
| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite |
| Backend | Node.js, Express, Socket.io |
| Database | MongoDB (Mongoose) |
| Auth | JWT, bcrypt |
| DevOps | Docker, Docker Compose, GitHub Actions, Render |

## Architecture
```mermaid
flowchart LR
  B["React + TypeScript client"] -->|"REST: signup / login"| A["Express API"]
  B <-->|"WebSocket (Socket.io + JWT)"| S["Socket.io server"]
  A --> D[("MongoDB")]
  S --> C["In-memory room cache"]
  C -->|"saved every 4s, on undo/clear, when the room empties, and on shutdown"| D
```

### How real-time sync works
Each mouse movement sends a small line segment. The server validates it, stores it in the room's in-memory cache, and broadcasts it to everyone else in the room. The drawer sees their own line instantly (no waiting for the server). New joiners receive the full history in one `init` event. Cursor positions are sent as 0 to 1 values and throttled, so they line up on any screen size.

### Socket events
| Event | Direction | Purpose |
|---|---|---|
| `join-room` | client to server | Enter a room (first visitor becomes owner) |
| `init` | server to client | Existing drawing, chat history and your role |
| `draw` / `redraw` | both | Add a segment / replace the whole board (undo, clear) |
| `cursor` | both | Live cursor position (volatile, may be dropped) |
| `chat` | both | Send / receive a message |
| `set-role` | client to server | Owner changes a member to editor or viewer |
| `role-changed` | server to client | Tells a user their role changed |

## Run it

### Option 1: Node (needs a MongoDB URI, e.g. a free Atlas cluster)
```bash
npm install
cp .env.example .env        # then fill in MONGO_URI and JWT_SECRET
npm run build               # builds the React client
npm start                   # http://localhost:3000
```
Development with hot reload (two terminals): `npm run dev` and `npm run dev:client`, then open http://localhost:5173.

### Option 2: Docker (includes its own MongoDB)
```bash
# .env must contain JWT_SECRET=<long random string>
docker compose up --build   # http://localhost:3000
```

### Generate a JWT secret
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Tests and CI
```bash
npm test
```
Integration tests start the real server and use fake in-memory models, so no database is needed. They cover auth, role enforcement, chat (limits and rate limiting) and persistence. GitHub Actions runs the type-check, client build, tests and a Docker image build on every push.

## Deploy (Render, free)
1. Push this repo to GitHub and check the CI badge is green.
2. In MongoDB Atlas, make sure the cluster is running and Network Access allows `0.0.0.0/0`.
3. On render.com: **New, Web Service**, pick the repo, **Runtime: Docker**, **Instance type: Free**.
4. Add environment variables `MONGO_URI` (Atlas string including the database name) and `JWT_SECRET`.
5. Set **Health Check Path** to `/health` and create the service.

Free Render services spin down after 15 minutes without HTTP or WebSocket traffic, and take about a minute to wake up. Atlas free clusters can also pause when unused.

## Project structure
```
server.js                              Express + Socket.io server
routes/ models/ middleware/ config/    Auth API, Mongoose models, JWT, DB connection
client/                                React + TypeScript app (Vite)
  src/pages/                           Login, Board
  src/components/                      Whiteboard (canvas), Toolbar, Chat
test/server.test.js                    Integration tests
Dockerfile, docker-compose.yml         Container setup
.github/workflows/ci.yml               CI pipeline
```

## Security
- Passwords hashed with bcrypt; JWT required for REST and WebSockets
- Auth and chat are rate limited
- Draw, undo, clear and role changes are re-checked on the server for every event, so view-only access cannot be bypassed from the browser
- Chat is rendered through React (escaped), so messages cannot inject HTML
- Secrets stay in `.env` / host environment variables, never in git

## Design decisions and limitations
- **Conflict handling:** drawing is append-only line segments, so concurrent drawing never conflicts. Undo removes only the caller's last stroke.
- **Single server instance:** live room state is kept in memory for speed. To run several instances, add the Socket.io Redis adapter and move the room cache to Redis.
- **Saving strategy:** boards are written to MongoDB in batches instead of on every mouse move, which keeps writes low. A crash can lose at most about 4 seconds of drawing; normal shutdowns save everything.
- **Possible next steps:** shapes and text tools, redo, board history, invite-by-email, and a persisted per-room member list screen.
