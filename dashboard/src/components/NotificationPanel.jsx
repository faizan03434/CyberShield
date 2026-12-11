/**
 * NotificationPanel.jsx
 * Dropdown panel that appears when the bell icon is clicked.
 * Shows threat alerts pulled from GET /api/alerts + static system notifications.
 * Closes when user clicks outside (via onClose callback).
 */
import { useEffect, useRef } from 'react';
import { fetchAlerts } from '../api/client';
import { useApi } from '../hooks/useApi';
import { C, FONT, SHADOW } from '../styles/theme';

// Severity → colour + icon
const SEV = {
  5: { color: C.critical, bg: C.criticalBg, icon: '🔴', label: 'Critical' },
  4: { color: C.high,     bg: C.highBg,     icon: '🟠', label: 'High'     },
  3: { color: C.medium,   bg: C.mediumBg,   icon: '🟡', label: 'Medium'   },
  2: { color: C.low,      bg: C.lowBg,      icon: '🟢', label: 'Low'      },
  1: { color: C.low,      bg: C.lowBg,      icon: '🟢', label: 'Info'     },
};

// Static system notifications always shown at top
const SYSTEM_NOTIFS = [
  {
    id: 'sys-1',
    type: 'system',
    icon: '🗄',
    title: 'PostgreSQL 16 — Healthy',
    message: 'All partitions responding. Query P95 latency: 42ms.',
    time: 'Just now',
    color: C.low,
    bg: C.lowBg,
    unread: false,
  },
  {
    id: 'sys-2',
    type: 'system',
    icon: '🔗',
    title: 'Audit Chain — Verified',
    message: 'SHA-256 hash chain intact. No tampering detected.',
    time: '2 min ago',
    color: C.low,
    bg: C.lowBg,
    unread: false,
  },
  {
    id: 'sys-3',
    type: 'system',
    icon: '↯',
    title: 'ETL Pipeline — Running',
    message: 'Batch #12 in progress. 450,000 rows loaded so far.',
    time: '5 min ago',
    color: C.blue,
    bg: C.blueLight,
    unread: true,
  },
];

function timeAgo(isoString) {
  if (!isoString) return '';
  const diff = (Date.now() - new Date(isoString)) / 1000;
  if (diff < 60)   return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400)return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export default function NotificationPanel({ onClose, onNavigate }) {
  const panelRef = useRef(null);
  const { data, loading } = useApi(() => fetchAlerts({ status: 'OPEN' }));
  const alerts = (data ?? []).slice(0, 6); // show max 6 open alerts

  // Close on outside click
  useEffect(() => {
    function handler(e) {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        onClose();
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const unreadCount = alerts.length + SYSTEM_NOTIFS.filter(n => n.unread).length;

  return (
    <div ref={panelRef} style={styles.panel}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <span style={styles.headerTitle}>Notifications</span>
          {unreadCount > 0 && (
            <span style={styles.unreadBadge}>{unreadCount} new</span>
          )}
        </div>
        <button style={styles.markAllBtn}>Mark all read</button>
      </div>

      {/* Scrollable content */}
      <div style={styles.scroll}>

        {/* System notifications */}
        <div style={styles.sectionLabel}>System Status</div>
        {SYSTEM_NOTIFS.map(n => (
          <div key={n.id} style={{ ...styles.item, background: n.unread ? '#F8FFFE' : '#fff' }}>
            <div style={{ ...styles.itemIcon, background: n.bg, color: n.color }}>
              {n.icon}
            </div>
            <div style={styles.itemBody}>
              <div style={styles.itemTitle}>{n.title}</div>
              <div style={styles.itemMsg}>{n.message}</div>
              <div style={styles.itemTime}>{n.time}</div>
            </div>
            {n.unread && <span style={styles.unreadDot} />}
          </div>
        ))}

        {/* Threat alerts */}
        <div style={styles.sectionLabel}>
          Active Threats
          {alerts.length > 0 && (
            <span style={styles.threatCount}>{alerts.length} open</span>
          )}
        </div>

        {loading ? (
          <div style={styles.loading}>Loading alerts…</div>
        ) : alerts.length === 0 ? (
          <div style={styles.empty}>
            <span style={{ fontSize: '1.5rem' }}>✅</span>
            <span>No open threats right now</span>
          </div>
        ) : (
          alerts.map(a => {
            const sev = SEV[a.severity] ?? SEV[2];
            return (
              <div
                key={a.alertId}
                style={{ ...styles.item, cursor: 'pointer' }}
                onClick={() => { onNavigate('alerts'); onClose(); }}
              >
                <div style={{ ...styles.itemIcon, background: sev.bg, color: sev.color }}>
                  {sev.icon}
                </div>
                <div style={styles.itemBody}>
                  <div style={styles.itemTitle}>
                    <span style={{ ...styles.sevTag, color: sev.color, background: sev.bg }}>
                      {sev.label}
                    </span>
                    {' '}{a.ruleName ?? `Rule #${a.ruleId}`}
                  </div>
                  <div style={styles.itemMsg}>
                    {a.summary ?? `Alert triggered · ${a.status}`}
                  </div>
                  <div style={styles.itemTime}>{timeAgo(a.createdAt)}</div>
                </div>
                <span style={styles.unreadDot} />
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div style={styles.footer}>
        <button
          style={styles.footerBtn}
          onClick={() => { onNavigate('alerts'); onClose(); }}
        >
          View all alerts →
        </button>
      </div>
    </div>
  );
}

const styles = {
  panel: {
    position: 'absolute',
    top: 54,
    right: 100,
    width: 380,
    background: '#fff',
    borderRadius: 12,
    boxShadow: '0 8px 30px rgba(0,0,0,0.14), 0 2px 8px rgba(0,0,0,0.08)',
    border: `1px solid ${C.border}`,
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column',
    maxHeight: 520,
    fontFamily: FONT,
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px 16px 10px',
    borderBottom: `1px solid ${C.border}`,
    flexShrink: 0,
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: '0.95rem', fontWeight: 700, color: C.textPrimary },
  unreadBadge: {
    background: C.critical,
    color: '#fff',
    fontSize: '0.65rem',
    fontWeight: 700,
    borderRadius: 10,
    padding: '1px 7px',
  },
  markAllBtn: {
    background: 'none',
    border: 'none',
    color: C.blue,
    fontSize: '0.75rem',
    cursor: 'pointer',
    fontFamily: FONT,
    fontWeight: 500,
  },
  scroll: {
    overflowY: 'auto',
    flex: 1,
  },
  sectionLabel: {
    fontSize: '0.68rem',
    fontWeight: 700,
    color: C.textMuted,
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    padding: '10px 16px 4px',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  threatCount: {
    background: C.criticalBg,
    color: C.critical,
    borderRadius: 8,
    padding: '1px 6px',
    fontSize: '0.65rem',
    fontWeight: 700,
    textTransform: 'none',
  },
  item: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
    padding: '10px 16px',
    borderBottom: `1px solid ${C.borderLight}`,
    transition: 'background 0.12s',
  },
  itemIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.9rem',
    flexShrink: 0,
  },
  itemBody: { flex: 1, minWidth: 0 },
  itemTitle: {
    fontSize: '0.82rem',
    fontWeight: 600,
    color: C.textPrimary,
    marginBottom: 2,
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  itemMsg: {
    fontSize: '0.75rem',
    color: C.textSecondary,
    lineHeight: 1.4,
    marginBottom: 3,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  itemTime: { fontSize: '0.68rem', color: C.textMuted },
  sevTag: {
    borderRadius: 4,
    padding: '1px 5px',
    fontSize: '0.65rem',
    fontWeight: 700,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: C.blue,
    flexShrink: 0,
    marginTop: 4,
  },
  loading: {
    padding: '16px',
    textAlign: 'center',
    color: C.textMuted,
    fontSize: '0.82rem',
  },
  empty: {
    padding: '20px 16px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 6,
    color: C.textMuted,
    fontSize: '0.82rem',
  },
  footer: {
    padding: '10px 16px',
    borderTop: `1px solid ${C.border}`,
    flexShrink: 0,
  },
  footerBtn: {
    width: '100%',
    padding: '8px',
    background: C.bgPage,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    color: C.blue,
    fontSize: '0.82rem',
    fontWeight: 600,
    cursor: 'pointer',
    fontFamily: FONT,
  },
};
