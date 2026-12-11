import { FormEvent, useState } from 'react';
import { authRequest } from '../api';
import type { AuthUser } from '../types';

interface Props {
  onSuccess: (token: string, user: AuthUser) => void;
}

export default function Login({ onSuccess }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = mode === 'register' ? { name, email, password } : { email, password };
      const { token, user } = await authRequest(mode, body);
      onSuccess(token, user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <div className="card">
        <h1>SketchSpace</h1>
        <p>Draw together in real time</p>
        <div className="tabs">
          <button type="button" className={`tab ${mode === 'login' ? 'active' : ''}`} onClick={() => setMode('login')}>
            Login
          </button>
          <button type="button" className={`tab ${mode === 'register' ? 'active' : ''}`} onClick={() => setMode('register')}>
            Sign up
          </button>
        </div>
        <form className="card-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <input placeholder="Your name" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} required />
          )}
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input
            type="password"
            placeholder="Password (min 6 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={busy}>
            {mode === 'login' ? 'Login' : 'Create account'}
          </button>
          <div className="error">{error}</div>
        </form>
      </div>
    </div>
  );
}
