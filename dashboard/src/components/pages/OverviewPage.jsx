import { useMemo, useState } from 'react';
import KpiCard from '../KpiCard';
import HourlyTrafficChart from '../HourlyTrafficChart';
import AlertsDonut from '../AlertsDonut';
import RecentEventsTable from '../RecentEventsTable';
import { fetchAlerts, fetchHourlyStats } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { C, FONT } from '../../styles/theme';

// Fake sparkline data to match mockup visual (real data would come from API)
const SPARK_UP   = [3,5,4,7,6,8,7,9,8,11,10,12];
const SPARK_DOWN = [12,10,11,9,8,7,9,6,8,5,7,4];

export default function OverviewPage({ onNavigate }) {
  const [period, setPeriod] = useState('24h');
  const hours = { '24h': 24, week: 168, month: 720, all: null }[period];
  const { data: alerts } = useApi(() => fetchAlerts());
  const range = useMemo(() => hours == null ? { all: true } : ({ from: new Date(Date.now() - hours*3600*1000).toISOString(), to: new Date().toISOString() }), [hours]);
  const { data: hourly, loading: statsLoading, error: statsError, refetch: refreshStats } = useApi(() => fetchHourlyStats(range), [range]);

  const alertList    = alerts ?? [];
  const totalEvents  = hourly
    ? hourly.reduce((s, r) => s + Number(r.flowCount ?? 0), 0)
    : 0;

  const activeAlerts = alertList.filter(a => a.status === 'OPEN').length;

  return (
    <div style={styles.page}>
      {/* Page heading */}
      <div style={styles.heading}>
        <div>
          <h1 style={styles.h1}>System Overview</h1>
          <p style={styles.sub}>Security operations and advanced database intelligence at a glance.</p>
        </div>
        <select aria-label="Overview time range" style={styles.timeRange} value={period} onChange={e=>setPeriod(e.target.value)}>
          <option value="24h">Last 24 Hours</option><option value="week">Last Week</option><option value="month">Last Month</option><option value="all">All Data</option>
        </select>
      </div>

      {/* KPI row */}
      <div style={styles.kpiRow}>
        <KpiCard
          title="Total Events"
          value={statsLoading ? '…' : totalEvents.toLocaleString()}
          icon="🗄"
          iconBg={C.tealLight}
          sparkData={[]}
        />
        <KpiCard
          title="Active Alerts"
          value={activeAlerts.toString()}
          icon="🔔"
          iconBg={C.criticalBg}
          sparkData={[]}
        />
        <KpiCard
          title="Query Latency (P95)"
          value="Not measured"
          icon="⚡"
          iconBg={C.blueLight}
          sparkData={[]}
        />
        <KpiCard
          title="Audit Integrity"
          value="Admin check"
          icon="🔒"
          iconBg={C.lowBg}
        />
      </div>

      {/* Chart row */}
      <div style={styles.chartRow}>
        <div style={{ flex: 2, minWidth: 0 }}>
          <HourlyTrafficChart data={hourly} loading={statsLoading} error={statsError} refetch={refreshStats} />
        </div>
        <div style={{ flex: 1, minWidth: 260 }}>
          <AlertsDonut />
        </div>
      </div>

      {/* Recent events table */}
      {totalEvents === 0 && !statsLoading && <p style={styles.emptyRange}>No traffic in this time range. Try Last Week, Last Month or All Data.</p>}
      <RecentEventsTable from={range.from} emptyMessage={period==='24h'?'No events in the last 24 hours.':period==='week'?'No events in the last week.':period==='month'?'No events in the last month.':'No stored events are available.'} onViewAll={() => onNavigate('network-events')} />

      {/* Disclaimer */}
      <p style={styles.disclaimer}>
        ⚠ CyberShield is a university prototype (UET Lahore) for ADBMS demonstration.
        It is <strong>not</strong> a real intrusion-detection system.
        Dataset labels are evaluation-only and are never used as detection inputs.
      </p>
    </div>
  );
}

const styles = {
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
    fontFamily: FONT,
  },
  heading: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  h1: {
    margin: 0,
    fontSize: '1.4rem',
    fontWeight: 700,
    color: C.textPrimary,
  },
  sub: {
    margin: '4px 0 0',
    fontSize: '0.82rem',
    color: C.textSecondary,
  },
  timeRange: {
    background: C.bgCard,
    border: `1px solid ${C.border}`,
    borderRadius: 8,
    padding: '6px 14px',
    fontSize: '0.82rem',
    color: C.textSecondary,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  kpiRow: {
    display: 'flex',
    gap: 16,
    flexWrap: 'wrap',
  },
  chartRow: {
    display: 'flex',
    gap: 16,
    flexWrap: 'wrap',
  },
  disclaimer: {
    fontSize: '0.72rem',
    color: C.textMuted,
    borderTop: `1px solid ${C.border}`,
    paddingTop: 12,
    marginTop: 4,
  },
  emptyRange: { margin: '-10px 0', color: C.textMuted, fontSize: '0.78rem' },
};
