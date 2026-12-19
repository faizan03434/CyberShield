import { C, FONT } from '../styles/theme';
import { useApi } from '../hooks/useApi';
import { fetchWorkspaceSummary } from '../api/client';

const NAV = [
  {
    section: null,
    items: [
      { id: 'overview', label: 'Overview', icon: '⊞' },
    ],
  },
  {
    section: 'Security Monitoring',
    icon: '🛡',
    items: [
      { id: 'network-events',   label: 'Network Events',   icon: '〰' },
      { id: 'threat-analytics', label: 'Threat Analytics', icon: '📊' },
      { id: 'alerts',           label: 'Alerts',           icon: '🔔' },
    ],
  },
  {
    section: 'Database Engineering',
    icon: '🗄',
    items: [
      { id: 'db-health',    label: 'Database Health',    icon: '💓' },
      { id: 'query-perf',   label: 'Query Performance',  icon: '⚡' },
      { id: 'etl',          label: 'Data Ingestion (ETL)',icon: '↯' },
    ],
  },
  {
    section: 'Governance',
    icon: '⚖',
    items: [
      { id: 'audit',    label: 'Audit Integrity',    icon: '🔗' },
      { id: 'rbac',     label: 'Access Control (RBAC)', icon: '👥' },
      { id: 'recovery', label: 'Recovery & Backup',  icon: '🔄' },
    ],
  },
  {
    section: 'Settings',
    icon: '⚙',
    items: [
      { id: 'settings', label: 'Settings', icon: '⚙' },
    ],
  },
];

export default function Sidebar({ activePage, onNavigate, systemStatus }) {
  const { data } = useApi(fetchWorkspaceSummary, []);
  const latestBatch = data?.batches?.[0];
  return (
    <aside style={styles.sidebar}>
      {/* Logo */}
      <div style={styles.logo}>
        <div style={styles.logoIcon}>
          <span style={{ fontSize: 18 }}>🛡</span>
        </div>
        <div>
          <div style={styles.logoName}>CyberShield</div>
          <div style={styles.logoSub}>Database Security & Intelligence</div>
        </div>
      </div>

      {/* Navigation */}
      <nav style={styles.nav}>
        {NAV.map((group, gi) => (
          <div key={gi} style={styles.navGroup}>
            {group.section && (
              <div style={styles.sectionLabel}>
                {group.section}
              </div>
            )}
            {group.items.map(item => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  style={{
                    ...styles.navItem,
                    ...(active ? styles.navItemActive : {}),
                  }}
                  onClick={() => onNavigate(item.id)}
                >
                  <span style={styles.navIcon}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* System Status Footer */}
      <div style={styles.statusFooter}>
        <StatusDot label="PostgreSQL" status={data ? `${data.serverVersion} online` : 'Checking…'} color={data ? C.online : C.running} />
        <StatusDot label="Latest ETL batch" status={latestBatch ? `#${latestBatch.batchId} ${latestBatch.status}` : 'Checking…'} color={latestBatch?.status === 'DONE' ? C.healthy : C.running} />
        <StatusDot label="WAL archive" status={data?.archiveMode ?? 'Checking…'} color={data?.archiveMode === 'on' ? C.healthy : C.textMuted} />
        <div style={styles.version}>CyberShield v1.0</div>
      </div>
    </aside>
  );
}

function StatusDot({ label, status, color }) {
  return (
    <div style={styles.statusRow}>
      <span style={{ ...styles.dot, background: color }} />
      <span style={styles.statusLabel}>{label}</span>
      <span style={{ ...styles.statusValue, color }}>{status}</span>
    </div>
  );
}

const styles = {
  sidebar: {
    width: 220,
    minWidth: 220,
    background: C.bgSidebar,
    borderRight: `1px solid ${C.border}`,
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    position: 'sticky',
    top: 0,
    overflowY: 'auto',
    fontFamily: FONT,
    zIndex: 20,
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '18px 16px 14px',
    borderBottom: `1px solid ${C.border}`,
  },
  logoIcon: {
    width: 36,
    height: 36,
    background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  logoName: {
    fontSize: '0.95rem',
    fontWeight: 700,
    color: C.textPrimary,
    lineHeight: 1.2,
  },
  logoSub: {
    fontSize: '0.6rem',
    color: C.textMuted,
    lineHeight: 1.3,
    maxWidth: 120,
  },
  nav: {
    flex: 1,
    padding: '8px 0',
    overflowY: 'auto',
  },
  navGroup: {
    marginBottom: 4,
  },
  sectionLabel: {
    fontSize: '0.65rem',
    fontWeight: 600,
    color: C.textMuted,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    padding: '10px 16px 4px',
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    padding: '8px 16px',
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    textAlign: 'left',
    fontSize: '0.85rem',
    color: C.sidebarText,
    borderRadius: 0,
    transition: 'background 0.15s',
    fontFamily: FONT,
  },
  navItemActive: {
    background: C.sidebarActive,
    color: C.sidebarActiveText,
    fontWeight: 600,
    borderRight: `3px solid ${C.blue}`,
  },
  navIcon: {
    fontSize: '0.9rem',
    width: 18,
    textAlign: 'center',
    flexShrink: 0,
  },
  statusFooter: {
    padding: '12px 16px',
    borderTop: `1px solid ${C.border}`,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  statusRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: '50%',
    flexShrink: 0,
  },
  statusLabel: {
    fontSize: '0.72rem',
    color: C.textSecondary,
    flex: 1,
  },
  statusValue: {
    fontSize: '0.72rem',
    fontWeight: 600,
  },
  version: {
    fontSize: '0.65rem',
    color: C.textMuted,
    marginTop: 4,
  },
};
