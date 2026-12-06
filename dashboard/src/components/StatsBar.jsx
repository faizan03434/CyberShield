/**
 * StatsBar — KPI cards showing open/acknowledged/critical alert counts.
 */
import { fetchAlerts } from '../api/client';
import { useApi } from '../hooks/useApi';

export default function StatsBar() {
  const { data } = useApi(() => fetchAlerts());
  const alerts = data ?? [];

  const open   = alerts.filter(a => a.status === 'OPEN').length;
  const ack    = alerts.filter(a => a.status === 'ACKNOWLEDGED').length;
  const crit   = alerts.filter(a => a.severity >= 4).length;
  const fp     = alerts.filter(a => a.status === 'FALSE_POSITIVE').length;

  const cards = [
    { label: 'Open',          value: open,  color: '#38bdf8' },
    { label: 'Acknowledged',  value: ack,   color: '#a78bfa' },
    { label: 'High / Critical', value: crit, color: '#f97316' },
    { label: 'False Positives', value: fp,  color: '#64748b' },
  ];

  return (
    <div style={styles.row}>
      {cards.map(c => (
        <div key={c.label} style={styles.card}>
          <span style={{ ...styles.value, color: c.color }}>{c.value}</span>
          <span style={styles.label}>{c.label}</span>
        </div>
      ))}
    </div>
  );
}

const styles = {
  row:   { display: 'flex', gap: 12 },
  card:  { flex: 1, background: '#1e293b', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 2px 8px #0005' },
  value: { fontSize: '2rem', fontWeight: 700 },
  label: { color: '#64748b', fontSize: '0.8rem', marginTop: 4, textAlign: 'center' },
};
