import { useState } from 'react';
import Login from './pages/Login';
import Board from './pages/Board';
import { clearSession, getToken, getUser, saveSession } from './api';
import type { AuthUser } from './types';

// The room comes from the URL (?room=abc). If missing, create one and put it in the URL
function resolveRoomId(): string {
  const params = new URLSearchParams(window.location.search);
  let room = params.get('room');
  if (!room) {
    room = Math.random().toString(36).slice(2, 8);
    window.history.replaceState(null, '', `?room=${room}`);
  }
  return room;
}

export default function App() {
  const [token, setToken] = useState<string | null>(getToken());
  const [user, setUser] = useState<AuthUser | null>(getUser());
  const [roomId] = useState(resolveRoomId);

  if (!token || !user) {
    return (
      <Login
        onSuccess={(t, u) => {
          saveSession(t, u);
          setToken(t);
          setUser(u);
        }}
      />
    );
  }

  return (
    <Board
      token={token}
      user={user}
      roomId={roomId}
      onLogout={() => {
        clearSession();
        setToken(null);
        setUser(null);
      }}
    />
  );
}
