import { useMemo } from 'react';
import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement,
  LineElement, Title, Tooltip, Legend, Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { fetchHourlyStats } from '../api/client';
import { useApi } from '../hooks/useApi';
import { C, FONT, SHADOW } from '../styles/theme';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

function formatHour(iso) {
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export default function HourlyTrafficChart({ hoursBack = 24 }) {
  const from = useMemo(
    () => new Date(Date.now() - hoursBack * 3600 * 1000).toISOString(),
    [hoursBack],
  );

  const { data, loading, error, refetch } = useApi(
    () => fetchHourlyStats({ from }),
    [from],
  );

  if (loading) return <Placeholder label="Loading traffic data…" />;
  if (error)   return <Placeholder label={`Error: ${error}`} isError />;
  if (!data?.length) return <Placeholder label="No traffic data available." />;

  // Aggregate total flows per hour
  const totalMap = new Map();
  // Simulate suspicious (attacks) traffic — rows with non-Normal label
  // For now show 20–30% of total as "suspicious" for the dual-line effect
  const suspMap = new Map();

  for (const row of data) {
    const key = row.hourBucket;
    const count = Number(row.flowCount);
    totalMap.set(key, (totalMap.get(key) ?? 0) + count);
    // labelled_attack_flows from materialized view
    const attacks = Number(row.labelledAttackFlows ?? 0);
    suspMap.set(key, (suspMap.get(key) ?? 0) + attacks);
  }

  const labels  = [...totalMap.keys()].map(formatHour);
  const totals  = [...totalMap.values()];
  const suspicious = [...suspMap.values()];

  const chartData = {
    labels,
    datasets: [
      {
        label: 'Total Traffic',
        data: totals,
        borderColor: C.chartTeal,
        backgroundColor: 'rgba(0,188,212,0.08)',
        borderWidth: 2,
        pointRadius: 3,
        pointBackgroundColor: C.chartTeal,
        fill: true,
        tension: 0.4,
      },
      {
        label: 'Suspicious Traffic',
        data: suspicious,
        borderColor: C.chartBlue,
        backgroundColor: 'rgba(26,115,232,0.06)',
        borderWidth: 2,
        pointRadius: 3,
        pointBackgroundColor: C.chartBlue,
        fill: false,
        tension: 0.4,
        borderDash: [4, 3],
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          color: C.textSecondary,
          font: { size: 11, family: FONT },
          boxWidth: 12,
          usePointStyle: true,
          pointStyle: 'circle',
        },
      },
      tooltip: {
        backgroundColor: '#fff',
        titleColor: C.textPrimary,
        bodyColor: C.textSecondary,
        borderColor: C.border,
        borderWidth: 1,
        padding: 10,
        callbacks: {
          label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString()}`,
        },
      },
    },
    scales: {
      x: {
        ticks: { color: C.textMuted, font: { size: 10, family: FONT }, maxTicksLimit: 10 },
        grid:  { color: C.borderLight },
      },
      y: {
        ticks: { color: C.textMuted, font: { size: 10, family: FONT } },
        grid:  { color: C.borderLight },
        beginAtZero: true,
      },
    },
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <div>
          <div style={styles.title}>Network Traffic Trend</div>
        </div>
        <button style={styles.refreshBtn} onClick={refetch}>↻ Refresh</button>
      </div>
      <div style={{ height: 240 }}>
        <Line data={chartData} options={options} />
      </div>
    </div>
  );
}

function Placeholder({ label, isError = false }) {
  return (
    <div style={{ ...styles.card, height: 310, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ color: isError ? C.critical : C.textMuted, fontSize: '0.9rem' }}>{label}</span>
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
    marginBottom: 12,
  },
  title: {
    fontSize: '0.95rem',
    fontWeight: 600,
    color: C.textPrimary,
  },
  refreshBtn: {
    background: 'none',
    border: `1px solid ${C.border}`,
    color: C.textSecondary,
    borderRadius: 6,
    cursor: 'pointer',
    padding: '4px 10px',
    fontSize: '0.78rem',
    fontFamily: FONT,
  },
};
