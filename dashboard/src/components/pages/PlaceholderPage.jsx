import { C, FONT, SHADOW } from '../../styles/theme';

export default function PlaceholderPage({ title, icon, description }) {
  return (
    <div style={styles.wrap}>
      <div style={styles.card}>
        <div style={styles.icon}>{icon ?? '🚧'}</div>
        <h2 style={styles.title}>{title}</h2>
        <p style={styles.desc}>
          {description ?? 'This page is under construction. Coming in the next task.'}
        </p>
      </div>
    </div>
  );
}

const styles = {
  wrap: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 400,
    fontFamily: FONT,
  },
  card: {
    background: C.bgCard,
    border: `1px solid ${C.border}`,
    borderRadius: 16,
    padding: '48px 56px',
    textAlign: 'center',
    boxShadow: SHADOW.card,
    maxWidth: 420,
  },
  icon:  { fontSize: '2.5rem', marginBottom: 16 },
  title: { margin: '0 0 10px', fontSize: '1.2rem', fontWeight: 700, color: C.textPrimary },
  desc:  { margin: 0, fontSize: '0.85rem', color: C.textSecondary, lineHeight: 1.6 },
};
