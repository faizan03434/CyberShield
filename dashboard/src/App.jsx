import { useState, useEffect } from 'react';
import { isLoggedIn, logout } from './api/client';
import LoginForm from './components/LoginForm';
import HourlyTrafficChart from './components/HourlyTrafficChart';
import AlertsTable from './components/AlertsTable';
import StatsBar from './components/StatsBar';
import DatabaseStatus from './components/DatabaseStatus';

export default function App() {
  const [user,       setUser]       = useState(null);
  const [activePage, setActivePage] = useState('overview');

  // Restore session on mount
  useEffect(() => {
    if (isLoggedIn()) {
      const token = localStorage.getItem('cs_token');
      setUser(decodeUser(token));
    }
  }, []);

  function handleLogin(data) {
    const token = localStorage.getItem('cs_token');
    setUser(decodeUser(token));
  }

  function handleLogout() {
    logout();
    setUser(null);
    setActivePage('overview');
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

  return (
    <div style={styles.shell}>
      {/* Sidebar */}
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
      />

      {/* Main area */}
      <div style={styles.main}>
        {/* Top navigation bar */}
        <Topbar user={user} onLogout={handleLogout} onNavigate={setActivePage} />

        {/* Page content */}
        <div style={styles.content}>
          <PageComponent onNavigate={setActivePage} user={user} />
        </div>
      </div>
    </div>
  );
}

const styles = {
  shell: {
    display: 'flex',
    minHeight: '100vh',
    background: C.bgPage,
    fontFamily: FONT,
  },
  main: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    padding: '24px 28px',
    overflowY: 'auto',
  },
};
