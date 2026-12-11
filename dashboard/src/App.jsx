import { useState, useEffect } from 'react';
import { isLoggedIn, logout } from './api/client';
import LoginForm from './components/LoginForm';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import OverviewPage from './components/pages/OverviewPage';
import SettingsPage from './components/pages/SettingsPage';
import PlaceholderPage from './components/pages/PlaceholderPage';
import { C, FONT } from './styles/theme';

// Page registry — maps nav id → component
const PAGES = {
  'overview':        (props) => <OverviewPage {...props} />,
  'network-events':  () => <PlaceholderPage icon="〰"  title="Network Events"       description="Full paged network event browser with time-range filters. Coming in Task 2." />,
  'threat-analytics':() => <PlaceholderPage icon="📊" title="Threat Analytics"      description="Attack-category breakdown charts from UNSW-NB15 dataset labels. Coming in Task 2." />,
  'alerts':          () => <PlaceholderPage icon="🔔" title="Alerts"                description="Full alert management with FSM transitions, assignment, and evidence. Coming in Task 2." />,
  'db-health':       () => <PlaceholderPage icon="💓" title="Database Health"       description="pg_stat_statements query stats, connection pool, and table sizes. Coming in Task 2." />,
  'query-perf':      () => <PlaceholderPage icon="⚡" title="Query Performance"     description="Slow queries, index usage, and partition pruning demonstration. Coming in Task 2." />,
  'etl':             () => <PlaceholderPage icon="↯"  title="Data Ingestion (ETL)"  description="Batch registry, ingest status, row counts, and rejected rows. Coming in Task 2." />,
  'audit':           () => <PlaceholderPage icon="🔗" title="Audit Integrity"       description="SHA-256 hash chain verification. Admin-only view. Coming in Task 2." />,
  'rbac':            () => <PlaceholderPage icon="👥" title="Access Control (RBAC)" description="Users, roles, and RLS policy demonstration. Coming in Task 2." />,
  'recovery':        () => <PlaceholderPage icon="🔄" title="Recovery & Backup"     description="pg_dump / pg_restore scripts and PITR configuration. Coming in Task 2." />,
  'settings':        (props) => <SettingsPage {...props} />,
};

function decodeUser(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    const role = payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role']
              ?? payload.role
              ?? 'viewer';
    return { username: payload.sub ?? 'user', role };
  } catch {
    return { username: 'user', role: 'viewer' };
  }
}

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

  const PageComponent = PAGES[activePage] ?? PAGES['overview'];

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
