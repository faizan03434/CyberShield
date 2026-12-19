import { fetchEvents } from '../api/client';
import { useApi } from '../hooks/useApi';
import { C, FONT, SHADOW } from '../styles/theme';

function formatTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).replace(',', '');
  } catch { return iso; }
}

export default function RecentEventsTable({ onViewAll, from, emptyMessage = 'No events match this time range.' }) {

  const { data, loading, error, refetch } = useApi(
    () => fetchEvents({ from, pageSize: 10 }),
    [from],
  );

  const events = data?.items ?? [];

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <div style={styles.title}>📋 Recent Security Events</div>
        <div style={styles.headerRight}>
          <button style={styles.viewAllBtn} onClick={onViewAll}>
            View All Events →
          </button>
        </div>
      </div>

      {loading ? (
        <div style={styles.placeholder}>Loading events…</div>
      ) : error ? (
        <div style={{ ...styles.placeholder, color: C.critical }}>{error}</div>
      ) : events.length === 0 ? (
        <div style={styles.placeholder}>{emptyMessage}</div>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                {['Time', 'Source IP', 'Destination IP', 'Protocol', 'Bytes', 'Dataset category (evaluation)'].map(h => (
                  <th key={h} style={styles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((ev, i) => {
                return (
                  <tr key={ev.eventId ?? i} style={i % 2 === 0 ? styles.trEven : {}}>
                    <td style={styles.tdMono}>{formatTime(ev.eventTime)}</td>
                    <td style={styles.tdMono}>{ev.srcIp ?? '—'}</td>
                    <td style={styles.tdMono}>{ev.dstIp ?? '—'}</td>
                    <td style={styles.td}>
                      <span style={styles.protoBadge}>
                        {(ev.protocol ?? '—').toUpperCase()}
                      </span>
                    </td>
                    <td style={styles.tdMono}>{Number(ev.totalBytes ?? 0).toLocaleString()}</td>
                    <td style={styles.td}>{ev.attackCategory ?? ev.datasetLabel ?? 'Uncategorized'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={styles.footer}>
        <span style={styles.footerText}>{events.length} events shown</span>
        <button style={styles.refreshBtn} onClick={refetch}>↻ Refresh</button>
      </div>
    </div>
  );
}

const styles = {
  card: {
    background: C.bgCard,
    borderRadius: 12,
    padding: '16px 20px',
    boxShadow: SHADOW.card,
    border: `1px solid ${C.border}`,
    fontFamily: FONT,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    gap: 12,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: '0.95rem',
    fontWeight: 600,
    color: C.textPrimary,
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  searchBox: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    background: C.bgPage,
    border: `1px solid ${C.border}`,
    borderRadius: 6,
    padding: '4px 10px',
  },
  searchIcon: { fontSize: '0.75rem', color: C.textMuted },
  searchInput: {
    border: 'none',
    background: 'none',
    outline: 'none',
    fontSize: '0.78rem',
    color: C.textSecondary,
    width: 140,
    fontFamily: FONT,
  },
  viewAllBtn: {
    background: 'none',
    border: 'none',
    color: C.blue,
    fontSize: '0.78rem',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    fontFamily: FONT,
  },
  placeholder: {
    textAlign: 'center',
    padding: '32px 0',
    color: C.textMuted,
    fontSize: '0.85rem',
  },
  tableWrap: { overflowX: 'auto' },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '0.8rem',
  },
  th: {
    textAlign: 'left',
    color: C.textMuted,
    fontWeight: 500,
    padding: '6px 10px',
    borderBottom: `1px solid ${C.border}`,
    whiteSpace: 'nowrap',
    fontSize: '0.72rem',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  td: {
    padding: '9px 10px',
    color: C.textSecondary,
    verticalAlign: 'middle',
    borderBottom: `1px solid ${C.borderLight}`,
  },
  tdMono: {
    padding: '9px 10px',
    color: C.textSecondary,
    verticalAlign: 'middle',
    borderBottom: `1px solid ${C.borderLight}`,
    fontFamily: 'monospace',
    fontSize: '0.78rem',
  },
  tdBold: {
    padding: '9px 10px',
    color: C.textPrimary,
    fontWeight: 500,
    verticalAlign: 'middle',
    borderBottom: `1px solid ${C.borderLight}`,
    whiteSpace: 'nowrap',
  },
  trEven: { background: '#FAFBFC' },
  protoBadge: {
    background: C.blueLight,
    color: C.blue,
    borderRadius: 4,
    padding: '2px 6px',
    fontSize: '0.7rem',
    fontWeight: 600,
  },
  sevBadge: {
    borderRadius: 4,
    padding: '2px 8px',
    fontSize: '0.72rem',
    fontWeight: 600,
  },
  statusBlocked: {
    display: 'flex', alignItems: 'center', gap: 4,
    color: C.critical, fontSize: '0.78rem', fontWeight: 500,
  },
  statusLogged: {
    display: 'flex', alignItems: 'center', gap: 4,
    color: C.low, fontSize: '0.78rem', fontWeight: 500,
  },
  dotRed: {
    width: 6, height: 6, borderRadius: '50%',
    background: C.critical, flexShrink: 0,
  },
  dotGreen: {
    width: 6, height: 6, borderRadius: '50%',
    background: C.low, flexShrink: 0,
  },
  footer: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTop: `1px solid ${C.borderLight}`,
  },
  footerText: { fontSize: '0.72rem', color: C.textMuted },
  refreshBtn: {
    background: 'none',
    border: `1px solid ${C.border}`,
    color: C.textSecondary,
    borderRadius: 6,
    cursor: 'pointer',
    padding: '3px 10px',
    fontSize: '0.75rem',
    fontFamily: FONT,
  },
};
