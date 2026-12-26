import { useState, useEffect, useRef } from 'react';
import NotificationPanel from './NotificationPanel';
import { fetchAlerts } from '../api/client';
import { C, FONT, SHADOW } from '../styles/theme';

export default function Topbar({ user, onLogout, onNavigate, onSearch }) {
  const [showNotif, setShowNotif] = useState(false);
  const [openAlerts, setOpenAlerts] = useState(0);
  const [search, setSearch] = useState('');
  const searchRef = useRef(null);
  useEffect(() => {
    let alive = true;
    const refresh = () => fetchAlerts({ status: 'OPEN' }).then(rows => { if (alive) setOpenAlerts(rows.length); }).catch(() => { if (alive) setOpenAlerts(0); });
    refresh(); const timer = setInterval(refresh, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const initials = user?.username
    ? user.username.slice(0, 2).toUpperCase()
    : 'FA';

  const displayName = user?.username
    ? user.username.charAt(0).toUpperCase() + user.username.slice(1)
    : 'Admin';

  const roleLabel = {
    admin:    'System Admin',
    analyst:  'Security Analyst',
    viewer:   'Viewer',
    readonly: 'Read Only',
  }[user?.role] ?? user?.role ?? 'User';

  return (
    <header style={styles.topbar}>
      {/* Search */}
      <form style={styles.searchWrap} onSubmit={event => { event.preventDefault(); if (search.trim()) onSearch(search); }}>
        <span style={styles.searchIcon}>🔍</span>
        <input
          ref={searchRef}
          style={styles.searchInput}
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Find events by source or destination IP..."
          aria-label="Search network events by IP"
        />
        <span style={styles.searchShortcut}>Ctrl + K</span>
      </form>

      {/* Right side */}
      <div style={styles.right}>

        {/* Notification bell — click to open dropdown */}
        <div style={{ position: 'relative' }}>
          <button
            style={{
              ...styles.iconBtn,
              background: showNotif ? C.blueLight : 'none',
            }}
            title="Notifications"
            onClick={() => setShowNotif(p => !p)}
          >
            <span>🔔</span>
            {openAlerts > 0 && <span style={styles.notifBadge}>{openAlerts > 99 ? '99+' : openAlerts}</span>}
          </button>

          {/* Notification dropdown panel */}
          {showNotif && (
            <NotificationPanel
              onClose={() => setShowNotif(false)}
              onNavigate={(page) => {
                onNavigate(page);
                setShowNotif(false);
              }}
            />
          )}
        </div>

        {/* Settings icon — navigates to settings page */}
        <button
          style={styles.iconBtn}
          title="Settings"
          onClick={() => onNavigate('settings')}
        >
          ⚙️
        </button>

        {/* Divider */}
        <div style={styles.divider} />

        {/* User avatar */}
        <div
          style={styles.userBlock}
          onClick={() => onNavigate('settings')}
          title="Profile Settings"
        >
          <div style={styles.avatar}>{initials}</div>
          <div style={styles.userText}>
            <span style={styles.userName}>{displayName}</span>
            <span style={styles.userRole}>{roleLabel}</span>
          </div>
          <button
            style={styles.logoutBtn}
            onClick={(e) => { e.stopPropagation(); onLogout(); }}
            title="Log out"
          >
            ↩
          </button>
        </div>
      </div>
    </header>
  );
}

const styles = {
  topbar: {
    background: C.bgTopbar,
    borderBottom: `1px solid ${C.border}`,
    boxShadow: SHADOW.topbar,
    padding: '0 24px',
    height: 60,
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    position: 'sticky',
    top: 0,
    zIndex: 100,
    fontFamily: FONT,
  },
  searchWrap: {
    flex: 1,
    maxWidth: 480,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    background: C.bgPage,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: '0 12px',
    height: 38,
  },
  searchIcon:    { fontSize: '0.85rem', color: C.textMuted },
  searchInput: {
    flex: 1, border: 'none', background: 'none', outline: 'none',
    fontSize: '0.85rem', color: C.textSecondary, fontFamily: FONT,
  },
  searchShortcut: {
    fontSize: '0.7rem', color: C.textMuted,
    background: C.bgCard, border: `1px solid ${C.border}`,
    borderRadius: 4, padding: '1px 6px', whiteSpace: 'nowrap',
  },
  right: {
    display: 'flex', alignItems: 'center',
    gap: 4, marginLeft: 'auto',
  },
  iconBtn: {
    position: 'relative', background: 'none', border: 'none',
    cursor: 'pointer', padding: '7px 9px', borderRadius: 8,
    fontSize: '1.1rem', color: C.textSecondary,
    display: 'flex', alignItems: 'center',
    transition: 'background 0.15s',
  },
  notifBadge: {
    position: 'absolute', top: 2, right: 2,
    background: C.critical, color: '#fff',
    fontSize: '0.6rem', fontWeight: 700,
    borderRadius: '50%', width: 14, height: 14,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  divider: { width: 1, height: 28, background: C.border, margin: '0 6px' },
  userBlock: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '4px 8px', borderRadius: 8, cursor: 'pointer',
    transition: 'background 0.15s',
  },
  avatar: {
    width: 34, height: 34, borderRadius: '50%',
    background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`,
    color: '#fff', fontSize: '0.8rem', fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  userText:  { display: 'flex', flexDirection: 'column' },
  userName:  { fontSize: '0.85rem', fontWeight: 600, color: C.textPrimary, lineHeight: 1.3 },
  userRole:  { fontSize: '0.7rem', color: C.textMuted, lineHeight: 1.3 },
  logoutBtn: {
    background: 'none', border: `1px solid ${C.border}`,
    borderRadius: 6, cursor: 'pointer', padding: '4px 8px',
    fontSize: '0.9rem', color: C.textSecondary, marginLeft: 4,
  },
};
