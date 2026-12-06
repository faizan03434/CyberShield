import { useMemo } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { fetchHourlyStats } from '../api/client';
import { useApi } from '../hooks/useApi';

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement,
  Title, Tooltip, Legend, Filler,
);

function formatHour(isoString) {
  const d = new Date(isoString);
  return d.toLocaleString('en-GB', {
    month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

export default function HourlyTrafficChart({ hoursBack = 24 }) {
  // useMemo so `from` is computed once — not on every render.
  // This prevents the infinite fetch loop caused by a new string each render.
  const from = useMemo(
    () => new Date(Date.now() - hoursBack * 3600 * 1000).toISOString(),
    [hoursBack],
  );

  const { data, loading, error, refetch } = useApi(
    () => fetchHourlyStats({ from }),
    [from],
  );

  if (loading) return <ChartPlaceholder label="Loading traffic data…" />;
  if (error)   return <ChartPlaceholder label={`Error: ${error}`} isError />;
  if (!data?.length) return <ChartPlaceholder label="No data — run ETL or insert sample rows." />;

  // Aggregate flow counts across protocols per hour bucket.
  const bucketMap = new Map();
  for (const row of data) {
    const key = row.hourBucket;
    bucketMap.set(key, (bucketMap.get(key) ?? 0) + Number(row.flowCount));
  }
  const labels = [...bucketMap.keys()].map(formatHour);
  const counts = [...bucketMap.values()];

  const chartData = {
    labels,
    datasets: [
      {
        label: 'Flows / hour',
        data: counts,
        borderColor: '#38bdf8',
        backgroundColor: 'rgba(56,189,248,0.12)',
        borderWidth: 2,
        pointRadius: 3,
        fill: true,
        tension: 0.3,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,          // disable animation to prevent blink on refetch
    plugins: {
      legend: { labels: { color: '#94a3b8' } },
      title: {
        display: true,
        text: `Hourly Network Flow Volume (last ${hoursBack} h)`,
        color: '#e2e8f0',
        font: { size: 14 },
      },
      tooltip: {
        callbacks: { label: ctx => ` ${ctx.parsed.y.toLocaleString()} flows` },
      },
    },
    scales: {
      x: {
        ticks: { color: '#64748b', maxTicksLimit: 12 },
        grid:  { color: '#1e293b' },
      },
      y: {
        ticks: { color: '#64748b' },
        grid:  { color: '#1e293b' },
        title: { display: true, text: 'Flows', color: '#64748b' },
        beginAtZero: true,
      },
    },
  };

  return (
    <div style={styles.wrapper}>
      <div style={styles.header}>
        <span style={styles.title}>Hourly Traffic Trends</span>
        <button style={styles.refreshBtn} onClick={refetch}>↻ Refresh</button>
      </div>
      <div style={{ height: 280 }}>
        <Line data={chartData} options={options} />
      </div>
    </div>
  );
}

function ChartPlaceholder({ label, isError = false }) {
  return (
    <div style={{ ...styles.wrapper, height: 340, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ color: isError ? '#f87171' : '#64748b', fontSize: '0.9rem' }}>{label}</span>
    </div>
  );
}

const styles = {
  wrapper: {
    background: '#1e293b', borderRadius: 8, padding: '1.25rem',
    boxShadow: '0 2px 12px #0006',
  },
  header: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: '0.75rem',
  },
  title: { color: '#e2e8f0', fontWeight: 600 },
  refreshBtn: {
    background: 'none', border: '1px solid #334155', color: '#94a3b8',
    borderRadius: 4, cursor: 'pointer', padding: '0.25rem 0.6rem', fontSize: '0.8rem',
  },
};
