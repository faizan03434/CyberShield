import { C, FONT, SHADOW } from '../styles/theme';

/**
 * KpiCard — single metric card matching the mockup design.
 * Props: title, value, change, changeDir ('up'|'down'), icon, iconBg, sparkData
 */
export default function KpiCard({
  title,
  value,
  change,
  changeDir = 'up',
  icon,
  iconBg,
  verified = false,
  verifiedText = '',
  sparkData = [],
  sparkColor,
}) {
  const changeColor = changeDir === 'up' ? C.low : C.critical;
  const changeArrow = changeDir === 'up' ? '↑' : '↓';

  return (
    <div style={styles.card}>
      <div style={styles.top}>
        <div>
          <div style={styles.title}>{title}</div>
          {verified ? (
            <div style={styles.verifiedValue}>{value}</div>
          ) : (
            <div style={styles.value}>{value}</div>
          )}
          {verified && verifiedText && (
            <div style={styles.verifiedSub}>{verifiedText}</div>
          )}
          {change && !verified && (
            <div style={{ ...styles.change, color: changeColor }}>
              <span>{changeArrow}{change}</span>
              <span style={styles.changeSub}> vs previous 24h</span>
            </div>
          )}
        </div>
        <div style={{ ...styles.iconBox, background: iconBg ?? C.tealLight }}>
          <span style={styles.iconText}>{icon}</span>
        </div>
      </div>

      {/* Mini sparkline */}
      {sparkData.length > 1 && (
        <div style={styles.sparkWrap}>
          <Sparkline data={sparkData} color={sparkColor ?? C.teal} />
        </div>
      )}

      {verified && (
        <div style={styles.verifiedBadge}>
          <span style={styles.verifiedDot}>✓</span>
          <span style={styles.verifiedLabel}>Hash chain valid</span>
        </div>
      )}
    </div>
  );
}

function Sparkline({ data, color }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const W = 80, H = 28;
  const step = W / (data.length - 1);

  const points = data.map((v, i) => {
    const x = i * step;
    const y = H - ((v - min) / range) * H;
    return `${x},${y}`;
  }).join(' ');

  return (
    <svg width={W} height={H} style={{ overflow: 'visible' }}>
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const styles = {
  card: {
    background: C.bgCard,
    borderRadius: 12,
    padding: '16px 20px',
    boxShadow: SHADOW.card,
    border: `1px solid ${C.border}`,
    flex: 1,
    minWidth: 0,
    fontFamily: FONT,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  top: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontSize: '0.78rem',
    color: C.textSecondary,
    fontWeight: 500,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  value: {
    fontSize: '1.75rem',
    fontWeight: 700,
    color: C.textPrimary,
    lineHeight: 1.1,
  },
  verifiedValue: {
    fontSize: '1.4rem',
    fontWeight: 700,
    color: C.low,
    lineHeight: 1.1,
  },
  verifiedSub: {
    fontSize: '0.72rem',
    color: C.textMuted,
    marginTop: 2,
  },
  change: {
    fontSize: '0.75rem',
    fontWeight: 600,
    marginTop: 4,
    display: 'flex',
    alignItems: 'center',
    gap: 2,
  },
  changeSub: {
    color: C.textMuted,
    fontWeight: 400,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1.3rem',
    flexShrink: 0,
  },
  iconText: { lineHeight: 1 },
  sparkWrap: { marginTop: 4 },
  verifiedBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  verifiedDot: {
    width: 16,
    height: 16,
    background: C.low,
    color: '#fff',
    borderRadius: '50%',
    fontSize: '0.65rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
  },
  verifiedLabel: {
    fontSize: '0.72rem',
    color: C.low,
    fontWeight: 500,
  },
};
