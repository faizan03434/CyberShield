import { useState, useEffect } from 'react';
import { isLoggedIn, logout } from './api/client';
import LoginForm from './components/LoginForm';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import OverviewPage from './components/pages/OverviewPage';
import PlaceholderPage from './components/pages/PlaceholderPage';
import SettingsPage from './components/pages/SettingsPage';
import WorkspacePage from './components/pages/WorkspacePage';
import { C, FONT } from './styles/theme';

// ASP.NET Core writes ClaimTypes.Role into the JWT under this full claim name.
const ROLE_CLAIM = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

export default function App() {
  const [user, setUser] = useState(null);
  const [activePage, setActivePage] = useState('overview');
  const [eventSearch, setEventSearch] = useState('');

  function searchEvents(value) {
    setEventSearch(value.trim());
    setActivePage('network-events');
  }

  // Restore session on mount
  useEffect(() => {
    if (isLoggedIn()) {
      const token = localStorage.getItem('cs_token');
      setUser(decodeUser(token));
    }
  }, []);

  function handleLogin() {
    const token = localStorage.getItem('cs_token');
    setUser(decodeUser(token));
  }

  function handleLogout() {
    logout();
    setUser(null);
    setActivePage('overview');
  }

  // Helper to decode JWT (simple version)
  function decodeUser(token) {
    if (!token) return null;
    try {
      const payload = token.split('.')[1];
      const decoded = JSON.parse(atob(payload));
      return {
        username: decoded.sub || decoded.username || 'User',
        role: decoded[ROLE_CLAIM] || decoded.role || 'viewer',
      };
    } catch {
      return null;
    }
  }

  // Show login if not authenticated
  if (!user) return <LoginForm onLogin={handleLogin} />;

  // Page routing logic
  let PageComponent;
  switch (activePage) {
    case 'overview':
      PageComponent = OverviewPage;
      break;
    case 'settings':
      PageComponent = SettingsPage;
      break;
    case 'network-events':
    case 'threat-analytics':
    case 'alerts':
    case 'db-health':
    case 'query-perf':
    case 'etl':
    case 'audit':
    case 'rbac':
    case 'recovery':
      PageComponent = WorkspacePage;
      break;
    default:
      PageComponent = PlaceholderPage;
  }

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
        <Topbar user={user} onLogout={handleLogout} onNavigate={setActivePage} onSearch={searchEvents} />

        {/* Page content */}
        <div style={styles.content}>
          <PageComponent onNavigate={setActivePage} user={user} page={activePage} initialSearch={eventSearch} />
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
