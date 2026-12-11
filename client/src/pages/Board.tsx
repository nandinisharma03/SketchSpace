import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import Whiteboard, { WhiteboardHandle } from '../components/Whiteboard';
import Toolbar from '../components/Toolbar';
import Chat from '../components/Chat';
import type { AuthUser, ChatMessage, CursorData, InitPayload, Role, RoomUser, Segment } from '../types';

interface Props {
  token: string;
  user: AuthUser;
  roomId: string;
  onLogout: () => void;
}

export default function Board({ token, user, roomId, onLogout }: Props) {
  const boardRef = useRef<WhiteboardHandle>(null);
  const socketRef = useRef<Socket | null>(null);

  const [myId, setMyId] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cursors, setCursors] = useState<Map<string, CursorData>>(new Map());
  const [online, setOnline] = useState(false);

  const [color, setColor] = useState('#222222');
  const [size, setSize] = useState(4);
  const [erasing, setErasing] = useState(false);

  const [toast, setToast] = useState('');
  const [chatNotice, setChatNotice] = useState('');

  // Keep the latest onLogout without re-creating the socket
  const logoutRef = useRef(onLogout);
  logoutRef.current = onLogout;

  useEffect(() => {
    const socket = io({ auth: { token } });
    socketRef.current = socket;

    // Join on every (re)connect so a dropped connection restores the room
    socket.on('connect', () => {
      setMyId(socket.id ?? '');
      setOnline(true);
      socket.emit('join-room', { roomId });
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('connect_error', (err) => {
      if (err.message === 'Unauthorized') logoutRef.current();
    });

    socket.on('init', (data: InitPayload) => {
      boardRef.current?.redrawAll(data.segments);
      setRole(data.me.role);
      setMessages(data.messages ?? []);
    });
    socket.on('draw', (seg: Segment) => boardRef.current?.drawSegment(seg));
    socket.on('redraw', (segs: Segment[]) => boardRef.current?.redrawAll(segs));

    socket.on('users', (list: RoomUser[]) => {
      setUsers(list);
      const mine = list.find((u) => u.id === socket.id);
      if (mine) setRole(mine.role);
    });
    socket.on('role-changed', ({ role: r }: { role: Role }) => setRole(r));

    socket.on('cursor', (c: CursorData) => setCursors((prev) => new Map(prev).set(c.id, c)));
    socket.on('cursor-left', (id: string) =>
      setCursors((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      })
    );

    socket.on('chat', (m: ChatMessage) => setMessages((prev) => [...prev.slice(-199), m]));
    socket.on('chat-error', (msg: string) => {
      setChatNotice(msg);
      setTimeout(() => setChatNotice(''), 3000);
    });
    socket.on('room-error', (msg: string) => window.alert(msg));

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, roomId]);

  const locked = role === 'viewer';

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  }

  function pickColor(c: string) {
    setColor(c);
    setErasing(false);
  }

  function handleExport() {
    const url = boardRef.current?.exportPNG();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `sketchspace-${roomId}.png`;
    a.click();
    flash('Image downloaded');
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      flash('Invite link copied!');
    } catch {
      window.prompt('Copy this invite link:', window.location.href);
    }
  }

  function handleClear() {
    if (window.confirm('Clear the board for everyone?')) socketRef.current?.emit('clear');
  }

  function setUserRole(targetUserId: string, r: 'editor' | 'viewer') {
    socketRef.current?.emit('set-role', { targetUserId, role: r });
  }

  const others = users.filter((u) => u.id !== myId);

  return (
    <div className="app">
      <header>
        <strong>SketchSpace</strong>
        <Toolbar
          locked={locked}
          color={color}
          size={size}
          erasing={erasing}
          onColor={pickColor}
          onSize={setSize}
          onToggleEraser={() => setErasing((e) => !e)}
          onUndo={() => socketRef.current?.emit('undo')}
          onClear={handleClear}
          onExport={handleExport}
          onCopyLink={handleCopy}
        />
        <div className="right">
          <span className={`dot ${online ? 'on' : 'off'}`} title={online ? 'Connected' : 'Reconnecting...'} />
          <div className="users">
            {users.map((u) => (
              <span key={u.id} className="badge" style={{ background: u.color }}>
                {u.name}
                {u.id === myId ? ' (you)' : ''}
                {u.role !== 'editor' ? ` · ${u.role}` : ''}
              </span>
            ))}
          </div>
          <button className="ghost" onClick={onLogout}>
            Logout
          </button>
        </div>
      </header>

      {locked && <div className="banner">You have view-only access to this board.</div>}

      {role === 'owner' && (
        <div className="owner-panel">
          <strong>Manage access</strong>
          <div className="member-list">
            {others.length === 0 && <span className="muted">Nobody else is here yet</span>}
            {others.map((u) => (
              <div key={u.id} className="member-row">
                <span>{u.name}</span>
                <select value={u.role} onChange={(e) => setUserRole(u.userId, e.target.value as 'editor' | 'viewer')}>
                  <option value="editor">editor</option>
                  <option value="viewer">viewer</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="workspace">
        <div className="stage">
          <Whiteboard
            ref={boardRef}
            locked={locked}
            color={color}
            size={size}
            erasing={erasing}
            onSegment={(seg) => socketRef.current?.emit('draw', seg)}
            onCursor={(x, y) => socketRef.current?.emit('cursor', { x, y })}
          />
          <div className="cursors">
            {[...cursors.values()].map((c) => (
              <div key={c.id} className="cursor" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, background: c.color }}>
                {c.name}
              </div>
            ))}
          </div>
        </div>
        <Chat
          messages={messages}
          myUserId={user.id}
          notice={chatNotice}
          onSend={(text) => socketRef.current?.emit('chat', { text })}
        />
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
