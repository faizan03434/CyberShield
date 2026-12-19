/**
 * DbStatusBadge — polls GET /api/health every 15 s and shows a
 * "Connected" (green) or "Disconnected" (red) pill with a live dot.
 */
import { useState, useEffect } from 'react';
import { fetchDbHealth } from '../api/client';

export default function DbStatusBadge() {
  const [status, setStatus] = useState({ connected: null, message: '' });

  async function check() {
    const result = await fetchDbHealth();
    setStatus(result);
  }

  useEffect(() => {
    check();
    const id = setInterval(check, 15_000);
    return () => clearInterval(id);
  }, []);

  const { connected } = status;

  // Waiting for first result
  if (connected === null) {
    return (
      <span style={{ ...styles.badge, background: '#1e293b', color: '#94a3b8' }}>
        <span style={{ ...styles.dot, background: '#475569' }} />
        Checking DB…
      </span>
    );
  }

  return (
    <span
      title={status.message}
      style={{
        ...styles.badge,
        background: connected ? '#14532d' : '#450a0a',
        color:      connected ? '#86efac' : '#fca5a5',
        border:     `1px solid ${connected ? '#166534' : '#7f1d1d'}`,
      }}
    >
      <span
        style={{
          ...styles.dot,
          background: connected ? '#22c55e' : '#ef4444',
          boxShadow:  connected
            ? '0 0 6px #22c55e'
            : '0 0 6px #ef4444',
        }}
      />
      {connected ? 'DB Connected' : 'DB Disconnected'}
    </span>
  );
}

const styles = {
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '0.25rem 0.65rem',
    borderRadius: 9999,
    fontSize: '0.78rem',
    fontWeight: 600,
    letterSpacing: '0.02em',
    cursor: 'default',
    userSelect: 'none',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    flexShrink: 0,
  },
};
