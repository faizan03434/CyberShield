import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { fetchAlerts } from '../api/client';
import { useApi } from '../hooks/useApi';
import { C, FONT, SHADOW } from '../styles/theme';

ChartJS.register(ArcElement, Tooltip, Legend);

export default function AlertsDonut() {
  const { data, loading } = useApi(() => fetchAlerts());
  const alerts = data ?? [];

  const critical = alerts.filter(a => a.severity === 5).length;
  const high      = alerts.filter(a => a.severity === 4).length;
  const medium    = alerts.filter(a => a.severity === 3).length;
  const low       = alerts.filter(a => a.severity <= 2).length;
  const total     = alerts.length;

  const chartData = {
    labels: ['Critical', 'High', 'Medium', 'Low'],
    datasets: [{
      data: [critical, high, medium, low],
      backgroundColor: [C.critical, C.high, C.medium, C.low],
      borderWidth: 0,
      hoverOffset: 4,
    }],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '72%',
    animation: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#fff',
        titleColor: C.textPrimary,
        bodyColor: C.textSecondary,
        borderColor: C.border,
        borderWidth: 1,
        padding: 8,
      },
    },
  };

  const rows = [
    { label: 'Critical', count: critical, color: C.critical, pct: total ? Math.round(critical/total*100) : 0 },
    { label: 'High',     count: high,     color: C.high,     pct: total ? Math.round(high/total*100)     : 0 },
    { label: 'Medium',   count: medium,   color: C.medium,   pct: total ? Math.round(medium/total*100)   : 0 },
    { label: 'Low',      count: low,      color: C.low,      pct: total ? Math.round(low/total*100)      : 0 },
  ];

  return (
    <div style={styles.card}>
      <div style={styles.title}>🔔 Alerts Summary</div>

      <div style={styles.body}>
        {/* Donut */}
        <div style={styles.donutWrap}>
          {!loading && total > 0 ? (
            <>
              <Doughnut data={chartData} options={options} />
              <div style={styles.centerLabel}>
                <div style={styles.centerNum}>{total}</div>
                <div style={styles.centerText}>Alerts</div>
              </div>
            </>
          ) : (
            <div style={styles.noData}>{loading ? '…' : '0'}</div>
          )}
        </div>

        {/* Legend */}
        <div style={styles.legend}>
          {rows.map(r => (
            <div key={r.label} style={styles.legendRow}>
              <span style={{ ...styles.dot, background: r.color }} />
              <span style={styles.legendLabel}>{r.label}</span>
              <span style={styles.legendCount}>{r.count}</span>
              <span style={{ ...styles.legendPct, color: r.color }}>({r.pct}%)</span>
            </div>
          ))}
        </div>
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
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  title: {
    fontSize: '0.95rem',
    fontWeight: 600,
    color: C.textPrimary,
  },
  body: {
    display: 'flex',
    alignItems: 'center',
    gap: 20,
  },
  donutWrap: {
    position: 'relative',
    width: 130,
    height: 130,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLabel: {
    position: 'absolute',
    textAlign: 'center',
    pointerEvents: 'none',
  },
  centerNum: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: C.textPrimary,
    lineHeight: 1.1,
  },
  centerText: {
    fontSize: '0.65rem',
    color: C.textMuted,
  },
  noData: {
    fontSize: '2rem',
    fontWeight: 700,
    color: C.textMuted,
  },
  legend: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  legendRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    flexShrink: 0,
  },
  legendLabel: {
    flex: 1,
    fontSize: '0.78rem',
    color: C.textSecondary,
  },
  legendCount: {
    fontSize: '0.78rem',
    fontWeight: 600,
    color: C.textPrimary,
    minWidth: 24,
    textAlign: 'right',
  },
  legendPct: {
    fontSize: '0.72rem',
    minWidth: 36,
    textAlign: 'right',
  },
};
