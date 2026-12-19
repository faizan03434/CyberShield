/**
 * AlertsTable
 * Displays cs.alert rows fetched from GET /api/alerts.
 * Analysts can transition status via PATCH /api/alerts/{id}/status.
 */
import { useState } from 'react';
import { fetchAlerts, patchAlertStatus } from '../api/client';
import { useApi } from '../hooks/useApi';

const SEVERITY_LABEL = { 1: 'Info', 2: 'Low', 3: 'Medium', 4: 'High', 5: 'Critical' };
const SEVERITY_COLOR = {
  1: '#64748b', 2: '#22c55e', 3: '#f59e0b', 4: '#f97316', 5: '#ef4444',
};
const STATUS_COLOR = {
  OPEN: '#38bdf8', ACKNOWLEDGED: '#a78bfa', CLOSED: '#64748b', FALSE_POSITIVE: '#6b7280',
};

const TRANSITIONS = {
  OPEN:          ['ACKNOWLEDGED', 'CLOSED', 'FALSE_POSITIVE'],
  ACKNOWLEDGED:  ['CLOSED', 'FALSE_POSITIVE', 'OPEN'],
  CLOSED:        ['OPEN'],
  FALSE_POSITIVE:['OPEN'],
};

export default function AlertsTable({ role = 'viewer' }) {
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('');
  const { data, loading, error, refetch } = useApi(
    () => fetchAlerts({ status: filterStatus || undefined }),
    [filterStatus],
  );

  const [transitioning, setTransitioning] = useState(null);
  const [txError, setTxError]             = useState(null);

  async function handleTransition(alertId, currentStatus) {
    const options = TRANSITIONS[currentStatus] ?? [];
    if (!options.length) return;

    const newStatus = window.prompt(
      `Transition alert ${alertId.slice(0, 8)}…\nCurrent: ${currentStatus}\nNew status (${options.join(' / ')}):`,
    );
    if (!newStatus) return;
    const note = window.prompt('Add a resolution note (optional):');

    setTransitioning(alertId);
    setTxError(null);
    try {
      await patchAlertStatus(alertId, newStatus.toUpperCase().trim(), note?.trim() || null);
      refetch();
    } catch (e) {
      setTxError(e.message);
    } finally {
      setTransitioning(null);
    }
  }

  const alerts = (data ?? []).filter(a => !filterSeverity || String(a.severity) === filterSeverity);
  const canEdit = role === 'analyst' || role === 'admin';

  return (
    <div style={styles.wrapper}>
      <div style={styles.header}>
        <span style={styles.title}>Alerts</span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            style={styles.select}
          >
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="CLOSED">Closed</option>
            <option value="FALSE_POSITIVE">False Positive</option>
          </select>
          <select value={filterSeverity} onChange={e=>setFilterSeverity(e.target.value)} style={styles.select} aria-label="Filter by severity">
            <option value="">All severities</option><option value="5">Critical</option><option value="4">High</option><option value="3">Medium</option><option value="2">Low</option><option value="1">Info</option>
          </select>
          <button style={styles.refreshBtn} onClick={refetch}>↻</button>
        </div>
      </div>

      {txError && <p style={styles.errMsg}>{txError}</p>}

      {loading ? (
        <p style={styles.muted}>Loading…</p>
      ) : error ? (
        <p style={{ ...styles.muted, color: '#f87171' }}>{error}</p>
      ) : alerts.length === 0 ? (
        <p style={styles.muted}>No alerts found.</p>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                {['ID', 'Rule', 'Severity', 'Status', 'Evidence', 'Window Start', 'Summary', canEdit ? 'Action' : null]
                  .filter(Boolean)
                  .map(h => <th key={h} style={styles.th}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {alerts.map(a => (
                <tr key={a.alertId} style={styles.tr}>
                  <td style={styles.td}>
                    <code style={styles.code}>{a.alertId.slice(0, 8)}…</code>
                  </td>
                  <td style={styles.td}>{a.ruleName ?? a.ruleId}</td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, background: SEVERITY_COLOR[a.severity] + '22', color: SEVERITY_COLOR[a.severity] }}>
                      {SEVERITY_LABEL[a.severity] ?? a.severity}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <span style={{ ...styles.badge, background: STATUS_COLOR[a.status] + '22', color: STATUS_COLOR[a.status] }}>
                      {a.status}
                    </span>
                  </td>
                  <td style={styles.td}>{a.evidenceCount ?? 0}</td>
                  <td style={styles.td}>{new Date(a.windowStart).toLocaleString()}</td>
                  <td style={{ ...styles.td, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.summary ?? '—'}
                  </td>
                  {canEdit && (
                    <td style={styles.td}>
                      {(TRANSITIONS[a.status] ?? []).length > 0 && (
                        <button
                          style={styles.actionBtn}
                          disabled={transitioning === a.alertId}
                          onClick={() => handleTransition(a.alertId, a.status)}
                        >
                          {transitioning === a.alertId ? '…' : 'Transition'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={styles.muted}>{alerts.length} alert(s) shown</p>
    </div>
  );
}

const styles = {
  wrapper:    { background: '#1e293b', borderRadius: 8, padding: '1.25rem', boxShadow: '0 2px 12px #0006' },
  header:     { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' },
  title:      { color: '#e2e8f0', fontWeight: 600 },
  select:     { background: '#0f172a', border: '1px solid #334155', color: '#94a3b8', borderRadius: 4, padding: '0.25rem 0.5rem', fontSize: '0.85rem' },
  refreshBtn: { background: 'none', border: '1px solid #334155', color: '#94a3b8', borderRadius: 4, cursor: 'pointer', padding: '0.25rem 0.6rem', fontSize: '0.8rem' },
  muted:      { color: '#64748b', fontSize: '0.85rem', margin: '0.5rem 0' },
  errMsg:     { color: '#f87171', fontSize: '0.85rem', margin: '0.25rem 0' },
  tableWrap:  { overflowX: 'auto' },
  table:      { width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' },
  th:         { textAlign: 'left', color: '#64748b', padding: '0.4rem 0.6rem', borderBottom: '1px solid #334155' },
  tr:         { borderBottom: '1px solid #1e293b' },
  td:         { color: '#cbd5e1', padding: '0.5rem 0.6rem', verticalAlign: 'middle' },
  badge:      { borderRadius: 4, padding: '0.15rem 0.5rem', fontSize: '0.78rem', fontWeight: 600 },
  code:       { fontFamily: 'monospace', fontSize: '0.8rem', color: '#94a3b8' },
  actionBtn:  { background: 'none', border: '1px solid #334155', color: '#38bdf8', borderRadius: 4, cursor: 'pointer', padding: '0.2rem 0.5rem', fontSize: '0.78rem' },
};
