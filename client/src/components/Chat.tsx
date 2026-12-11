import { FormEvent, useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../types';

interface Props {
  messages: ChatMessage[];
  myUserId: string;
  notice: string;
  onSend: (text: string) => void;
}

const formatTime = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function Chat({ messages, myUserId, notice, onSend }: Props) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  }

  return (
    <aside className="chat">
      <h3>Chat</h3>
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && <div className="chat-empty">No messages yet. Say hi!</div>}
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.userId === myUserId ? 'mine' : ''}`}>
            <div className="msg-meta">
              {m.userId === myUserId ? 'You' : m.name} · {formatTime(m.at)}
            </div>
            {/* React escapes text, so a message like "<script>" is shown as plain text (no XSS) */}
            <div className="msg-text">{m.text}</div>
          </div>
        ))}
      </div>
      <div className="chat-notice">{notice}</div>
      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message"
          maxLength={500}
        />
        <button type="submit">Send</button>
      </form>
    </aside>
  );
}
