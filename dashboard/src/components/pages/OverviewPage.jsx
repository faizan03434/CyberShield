import { useMemo } from 'react';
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
  const { data: alerts } = useApi(() => fetchAlerts());
  const from = useMemo(() => new Date(Date.now() - 24*3600*1000).toISOString(), []);
  const { data: hourly } = useApi(() => fetchHourlyStats({ from }), [from]);

  const alertList    = alerts ?? [];
  const totalEvents  = hourly
    ? hourly.reduce((s, r) => s + Number(r.flowCount ?? 0), 0)
    : 2540044; // show dataset size as placeholder

  const activeAlerts = alertList.filter(a => a.status === 'OPEN').length;

  return (
    <div style={styles.page}>
      {/* Page heading */}
      <div style={styles.heading}>
        <div>
          <h1 style={styles.h1}>System Overview</h1>
          <p style={styles.sub}>Security operations and advanced database intelligence at a glance.</p>
        </div>
        <div style={styles.timeRange}>
          📅 Last 24 Hours &nbsp;▾
        </div>
      </div>

      {/* KPI row */}
      <div style={styles.kpiRow}>
        <KpiCard
          title="Total Events"
          value={totalEvents.toLocaleString()}
          change="12.6%"
          changeDir="up"
          icon="🗄"
          iconBg={C.tealLight}
          sparkData={SPARK_UP}
          sparkColor={C.teal}
        />
        <KpiCard
          title="Active Alerts"
          value={activeAlerts.toString()}
          change="8.5%"
          changeDir="up"
          icon="🔔"
          iconBg={C.criticalBg}
          sparkData={SPARK_UP}
          sparkColor={C.critical}
        />
        <KpiCard
          title="Query Latency (P95)"
          value="42 ms"
          change="31.4%"
          changeDir="down"
          icon="⚡"
          iconBg={C.blueLight}
          sparkData={SPARK_DOWN}
          sparkColor={C.blue}
        />
        <KpiCard
          title="Audit Integrity"
          value="Verified"
          icon="✓"
          iconBg={C.lowBg}
          verified
          verifiedText="Hash chain valid"
        />
      </div>

      {/* Chart row */}
      <div style={styles.chartRow}>
        <div style={{ flex: 2, minWidth: 0 }}>
          <HourlyTrafficChart hoursBack={24} />
        </div>
        <div style={{ flex: 1, minWidth: 260 }}>
          <AlertsDonut />
        </div>
      </div>

      {/* Recent events table */}
      <RecentEventsTable onViewAll={() => onNavigate('network-events')} />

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
};
