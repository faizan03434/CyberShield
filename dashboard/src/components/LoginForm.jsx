import { useState } from 'react';
import { login } from '../api/client';
import { C, FONT, SHADOW } from '../styles/theme';

export default function LoginForm({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error,    setError]    = useState(null);
  const [busy,     setBusy]     = useState(false);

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
    <div style={styles.page}>
      {/* Left panel */}
      <div style={styles.left}>
        <div style={styles.brandWrap}>
          <div style={styles.logoBox}>
            <span style={{ fontSize: 28 }}>🛡</span>
          </div>
          <div>
            <div style={styles.brandName}>CyberShield</div>
            <div style={styles.brandSub}>Database Security & Intelligence</div>
          </div>
        </div>

        <div style={styles.tagline}>
          <h2 style={styles.taglineH}>Advanced Database Management System</h2>
          <p style={styles.taglineP}>
            Security-event analytics prototype built on PostgreSQL 16.
            Demonstrating partitioning, MVCC, RBAC, audit chains and materialized views.
          </p>
        </div>

        <div style={styles.features}>
          {[
            ['🗄', '2.54M+ Network Events', 'UNSW-NB15 & CIC-IDS2017 datasets'],
            ['🔗', 'SHA-256 Audit Chain',   'Tamper-evident append-only log'],
            ['⚖',  'RBAC + Row-Level Security', 'Least-privilege access control'],
            ['⚡', 'Real-time Analytics',   'Materialized views & BRIN indexes'],
          ].map(([icon, title, sub]) => (
            <div key={title} style={styles.featureRow}>
              <div style={styles.featureIcon}>{icon}</div>
              <div>
                <div style={styles.featureTitle}>{title}</div>
                <div style={styles.featureSub}>{sub}</div>
              </div>
            </div>
          ))}
        </div>

        <div style={styles.leftFooter}>UET Lahore — ADBMS Project 2025–2028</div>
      </div>

      {/* Right panel — login form */}
      <div style={styles.right}>
        <div style={styles.formCard}>
          <h1 style={styles.formTitle}>Sign In</h1>
          <p style={styles.formSub}>Enter your credentials to access the dashboard</p>

          {error && (
            <div style={styles.errorBox}>
              <span>⚠</span> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} style={styles.form}>
            <label style={styles.label}>
              Username
              <input
                style={styles.input}
                value={username}
                onChange={e => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="admin"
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
                placeholder="••••••••••"
                required
              />
            </label>

            <button style={styles.btn} type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign In →'}
            </button>
          </form>

          <div style={styles.demoNote}>
            <strong>Demo credentials:</strong><br />
            admin / analyst / viewer — password: <code>Password1!</code>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    fontFamily: FONT,
    background: C.bgPage,
  },
  // ── Left ──────────────────────────────────────────────────────────
  left: {
    flex: 1,
    background: `linear-gradient(135deg, #0D1B2A 0%, #1A3A5C 50%, #0D1B2A 100%)`,
    padding: '40px 48px',
    display: 'flex',
    flexDirection: 'column',
    gap: 32,
    color: '#fff',
    minWidth: 0,
  },
  brandWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  logoBox: {
    width: 52,
    height: 52,
    background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`,
    borderRadius: 12,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandName: { fontSize: '1.3rem', fontWeight: 700, lineHeight: 1.2 },
  brandSub:  { fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4 },
  tagline: { maxWidth: 480 },
  taglineH: { margin: '0 0 10px', fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.3 },
  taglineP: { margin: 0, fontSize: '0.88rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.7 },
  features: { display: 'flex', flexDirection: 'column', gap: 16 },
  featureRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 12,
  },
  featureIcon: {
    width: 36,
    height: 36,
    background: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1rem',
    flexShrink: 0,
  },
  featureTitle: { fontSize: '0.88rem', fontWeight: 600, lineHeight: 1.3 },
  featureSub:   { fontSize: '0.75rem', color: 'rgba(255,255,255,0.55)', lineHeight: 1.4 },
  leftFooter:   { fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', marginTop: 'auto' },

  // ── Right ──────────────────────────────────────────────────────────
  right: {
    width: 440,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '40px 32px',
    background: C.bgPage,
  },
  formCard: {
    background: C.bgCard,
    borderRadius: 16,
    padding: '36px 32px',
    boxShadow: SHADOW.cardMd,
    width: '100%',
    maxWidth: 360,
  },
  formTitle: { margin: '0 0 6px', fontSize: '1.5rem', fontWeight: 700, color: C.textPrimary },
  formSub:   { margin: '0 0 20px', fontSize: '0.82rem', color: C.textSecondary },
  errorBox: {
    background: C.criticalBg,
    color: C.critical,
    border: `1px solid ${C.critical}30`,
    borderRadius: 8,
    padding: '10px 14px',
    fontSize: '0.82rem',
    marginBottom: 16,
    display: 'flex',
    gap: 6,
    alignItems: 'center',
  },
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  label: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    fontSize: '0.82rem',
    fontWeight: 500,
    color: C.textPrimary,
  },
  input: {
    padding: '10px 12px',
    borderRadius: 8,
    border: `1px solid ${C.border}`,
    background: C.bgPage,
    color: C.textPrimary,
    fontSize: '0.9rem',
    outline: 'none',
    fontFamily: FONT,
    transition: 'border 0.15s',
  },
  btn: {
    marginTop: 4,
    padding: '11px',
    borderRadius: 8,
    border: 'none',
    background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`,
    color: '#fff',
    fontWeight: 700,
    fontSize: '0.95rem',
    cursor: 'pointer',
    fontFamily: FONT,
    letterSpacing: '0.02em',
  },
  demoNote: {
    marginTop: 20,
    padding: '10px 14px',
    background: C.blueLight,
    borderRadius: 8,
    fontSize: '0.75rem',
    color: C.textSecondary,
    lineHeight: 1.6,
  },
};
