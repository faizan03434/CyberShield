import { useState, useEffect } from 'react';
import { isLoggedIn, logout } from './api/client';
import LoginForm from './components/LoginForm';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import OverviewPage from './components/pages/OverviewPage';
import SettingsPage from './components/pages/SettingsPage';
import WorkspacePage from './components/pages/WorkspacePage';
import { C, FONT } from './styles/theme';

// Page registry — maps nav id → component
const PAGES = {
  'overview':        (props) => <OverviewPage {...props} />,
  'network-events':  (props) => <WorkspacePage {...props} page="network-events" />,
  'threat-analytics':(props) => <WorkspacePage {...props} page="threat-analytics" />,
  'alerts':          (props) => <WorkspacePage {...props} page="alerts" />,
  'db-health':       (props) => <WorkspacePage {...props} page="db-health" />,
  'query-perf':      (props) => <WorkspacePage {...props} page="query-perf" />,
  'etl':             (props) => <WorkspacePage {...props} page="etl" />,
  'audit':           (props) => <WorkspacePage {...props} page="audit" />,
  'rbac':            (props) => <WorkspacePage {...props} page="rbac" />,
  'recovery':        (props) => <WorkspacePage {...props} page="recovery" />,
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
