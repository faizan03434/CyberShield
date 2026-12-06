import { useState } from 'react';
import { login } from '../api/client';

export default function LoginForm({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState(null);
  const [busy, setBusy]         = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await login(username, password);
      onLogin(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={styles.wrapper}>
      <form onSubmit={handleSubmit} style={styles.card}>
        <h2 style={styles.title}>CyberShield</h2>
        <p style={styles.sub}>Security Analytics — UET Lahore</p>
        {error && <p style={styles.error}>{error}</p>}
        <label style={styles.label}>
          Username
          <input
            style={styles.input}
            value={username}
            onChange={e => setUsername(e.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label style={styles.label}>
          Password
          <input
            type="password"
            style={styles.input}
            value={password}
            onChange={e => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <button style={styles.btn} type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

const styles = {
  wrapper: {
    minHeight: '100vh', display: 'flex',
    alignItems: 'center', justifyContent: 'center',
    background: '#0f172a',
  },
  card: {
    background: '#1e293b', borderRadius: 8, padding: '2rem',
    display: 'flex', flexDirection: 'column', gap: '1rem',
    width: 320, boxShadow: '0 4px 24px #0008',
  },
  title: { margin: 0, color: '#38bdf8', fontSize: '1.5rem', textAlign: 'center' },
  sub:   { margin: 0, color: '#94a3b8', fontSize: '0.85rem', textAlign: 'center' },
  label: { color: '#cbd5e1', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: 4 },
  input: {
    padding: '0.5rem 0.75rem', borderRadius: 4, border: '1px solid #334155',
    background: '#0f172a', color: '#f1f5f9', fontSize: '0.95rem',
  },
  btn: {
    marginTop: 8, padding: '0.6rem', borderRadius: 4, border: 'none',
    background: '#38bdf8', color: '#0f172a', fontWeight: 700,
    cursor: 'pointer', fontSize: '1rem',
  },
  error: { color: '#f87171', margin: 0, fontSize: '0.875rem' },
};
