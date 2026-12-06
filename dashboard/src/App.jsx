import { useState, useEffect } from 'react';
import { isLoggedIn, logout } from './api/client';
import LoginForm from './components/LoginForm';
import HourlyTrafficChart from './components/HourlyTrafficChart';
import AlertsTable from './components/AlertsTable';
import StatsBar from './components/StatsBar';
import DatabaseStatus from './components/DatabaseStatus';

export default function App() {
  const [user, setUser] = useState(null);

  // On mount, restore session if token exists.
  useEffect(() => {
    if (isLoggedIn()) {
      // Decode role from stored token (payload is base64, no verify needed here).
      try {
        const payload = JSON.parse(atob(localStorage.getItem('cs_token').split('.')[1]));
        const roleClaim = payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role']
                       ?? payload.role
                       ?? 'viewer';
        setUser({ username: payload.sub, role: roleClaim });
      } catch {
        setUser({ username: 'user', role: 'viewer' });
      }
    }
  }, []);

  function handleLogin(data) {
    setUser({ username: data.role, role: data.role });
  }

  function handleLogout() {
    logout();
    setUser(null);
  }

  if (!user) return <LoginForm onLogin={handleLogin} />;

  return (
    <div style={styles.app}>
      {/* ── Top bar ───────────────────────────────────────────── */}
      <header style={styles.topbar}>
        <div style={styles.brand}>
          <span style={styles.brandName}>CyberShield</span>
          <span style={styles.brandSub}>Security Analytics · UET Lahore</span>
        </div>
        <div style={styles.userInfo}>
          <DatabaseStatus />
          <span style={styles.roleTag}>{user.role}</span>
          <button style={styles.logoutBtn} onClick={handleLogout}>Log out</button>
        </div>
      </header>


      {/* ── Main content ──────────────────────────────────────── */}
      <main style={styles.main}>
        {/* KPI row */}
        <StatsBar />

        {/* Hourly traffic chart */}
        <HourlyTrafficChart hoursBack={24} />

        {/* Alerts table */}
        <AlertsTable role={user.role} />

        {/* Disclaimer */}
        <p style={styles.disclaimer}>
          ⚠ CyberShield is a university prototype for database-systems demonstration.
          It is <strong>not</strong> a real intrusion-detection system.
          Dataset labels are used for evaluation only and are never detection inputs.
        </p>
      </main>
    </div>
  );
}

const styles = {
  app: {
    minHeight: '100vh',
    background: '#0f172a',
    color: '#e2e8f0',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  },
  topbar: {
    background: '#1e293b',
    borderBottom: '1px solid #334155',
    padding: '0.75rem 1.5rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    position: 'sticky',
    top: 0,
    zIndex: 10,
  },
  brand:     { display: 'flex', flexDirection: 'column' },
  brandName: { color: '#38bdf8', fontWeight: 700, fontSize: '1.1rem' },
  brandSub:  { color: '#64748b', fontSize: '0.75rem' },
  userInfo:  { display: 'flex', alignItems: 'center', gap: 12 },
  roleTag:   {
    background: '#0f172a', border: '1px solid #334155',
    color: '#94a3b8', padding: '0.2rem 0.6rem',
    borderRadius: 4, fontSize: '0.8rem',
  },
  logoutBtn: {
    background: 'none', border: '1px solid #334155',
    color: '#94a3b8', padding: '0.3rem 0.75rem',
    borderRadius: 4, cursor: 'pointer', fontSize: '0.85rem',
  },
  main: {
    maxWidth: 1200,
    margin: '0 auto',
    padding: '1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1.25rem',
  },
  disclaimer: {
    color: '#475569', fontSize: '0.78rem',
    borderTop: '1px solid #1e293b',
    paddingTop: '0.75rem',
    marginTop: '0.5rem',
  },
};
