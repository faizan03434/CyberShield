/**
 * SettingsPage.jsx
 * Full settings page with its own sub-sidebar.
 * Sub-sections: Profile, Security, Notifications, Audit, Access Control,
 *               Database, Appearance, About.
 */
import { useState } from 'react';
import { C, FONT, SHADOW } from '../../styles/theme';

// ── Sub-sidebar nav ────────────────────────────────────────────────────────
const SETTINGS_NAV = [
  { section: 'Account' },
  { id: 'profile',       label: 'Profile',            icon: '👤', section: null },
  { id: 'security',      label: 'Security',           icon: '🔒', section: null },
  { id: 'notifications', label: 'Notifications',      icon: '🔔', section: null },

  { section: 'Governance' },
  { id: 'audit',         label: 'Audit Log',          icon: '🔗', section: null },
  { id: 'access',        label: 'Access Control',     icon: '👥', section: null },
  { id: 'backup',        label: 'Backup & Recovery',  icon: '🔄', section: null },

  { section: 'System' },
  { id: 'database',      label: 'Database',           icon: '🗄', section: null },
  { id: 'appearance',    label: 'Appearance',         icon: '🎨', section: null },
  { id: 'about',         label: 'About CyberShield',  icon: 'ℹ', section: null },
];

export default function SettingsPage({ user }) {
  const [active, setActive] = useState('profile');

  return (
    <div style={styles.wrap}>
      {/* Page heading */}
      <div style={styles.heading}>
        <h1 style={styles.h1}>⚙️ Settings</h1>
        <p style={styles.sub}>Manage your account, security, and system preferences.</p>
      </div>

      <div style={styles.body}>
        {/* Sub-sidebar */}
        <aside style={styles.subSidebar}>
          {SETTINGS_NAV.map((item, i) => {
            if (item.section !== undefined && item.id === undefined) {
              return (
                <div key={i} style={styles.navSection}>{item.section}</div>
              );
            }
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                style={{ ...styles.navItem, ...(isActive ? styles.navActive : {}) }}
                onClick={() => setActive(item.id)}
              >
                <span style={styles.navIcon}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Content area */}
        <div style={styles.content}>
          {active === 'profile'       && <ProfileSection       user={user} />}
          {active === 'security'      && <SecuritySection      />}
          {active === 'notifications' && <NotificationsSection />}
          {active === 'audit'         && <AuditSection         />}
          {active === 'access'        && <AccessSection        />}
          {active === 'backup'        && <BackupSection        />}
          {active === 'database'      && <DatabaseSection      />}
          {active === 'appearance'    && <AppearanceSection    />}
          {active === 'about'         && <AboutSection         />}
        </div>
      </div>
    </div>
  );
}

// ── Shared card wrapper ────────────────────────────────────────────────────
function Card({ title, children }) {
  return (
    <div style={cardStyles.card}>
      <div style={cardStyles.title}>{title}</div>
      {children}
    </div>
  );
}

function Row({ label, hint, children }) {
  return (
    <div style={cardStyles.row}>
      <div style={cardStyles.rowLeft}>
        <span style={cardStyles.label}>{label}</span>
        {hint && <span style={cardStyles.hint}>{hint}</span>}
      </div>
      <div style={cardStyles.rowRight}>{children}</div>
    </div>
  );
}

function SaveBtn({ label = 'Save Changes' }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
      <button style={cardStyles.saveBtn}>{label}</button>
    </div>
  );
}

function Badge({ color, bg, label }) {
  return (
    <span style={{ background: bg, color, borderRadius: 6, padding: '3px 10px', fontSize: '0.75rem', fontWeight: 600 }}>
      {label}
    </span>
  );
}

// ── Profile ────────────────────────────────────────────────────────────────
function ProfileSection({ user }) {
  const initials = user?.username?.slice(0, 2).toUpperCase() ?? 'FA';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Personal Information">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%',
            background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`,
            color: '#fff', fontSize: '1.4rem', fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>{initials}</div>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 700, color: C.textPrimary }}>
              {user?.username ?? 'Admin'}
            </div>
            <div style={{ fontSize: '0.78rem', color: C.textMuted, marginTop: 2 }}>
              {user?.role === 'admin' ? 'System Administrator' : user?.role}
            </div>
            <button style={{ ...cardStyles.outlineBtn, marginTop: 6, fontSize: '0.72rem' }}>
              Change Photo
            </button>
          </div>
        </div>
        <Row label="Username"><input style={cardStyles.input} defaultValue={user?.username ?? 'admin'} /></Row>
        <Row label="Full Name"><input style={cardStyles.input} placeholder="Enter your full name" /></Row>
        <Row label="Email"><input style={cardStyles.input} placeholder="your@email.com" /></Row>
        <Row label="Department"><input style={cardStyles.input} placeholder="Computer Science" /></Row>
        <Row label="Institution"><input style={cardStyles.input} defaultValue="UET Lahore" /></Row>
        <SaveBtn />
      </Card>
    </div>
  );
}

// ── Security ───────────────────────────────────────────────────────────────
function SecuritySection() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Change Password">
        <Row label="Current Password"><input type="password" style={cardStyles.input} placeholder="••••••••" /></Row>
        <Row label="New Password"><input type="password" style={cardStyles.input} placeholder="••••••••" /></Row>
        <Row label="Confirm Password"><input type="password" style={cardStyles.input} placeholder="••••••••" /></Row>
        <SaveBtn label="Update Password" />
      </Card>
      <Card title="Two-Factor Authentication">
        <Row label="2FA Status" hint="OTP sent via email on login">
          <Badge color={C.low} bg={C.lowBg} label="Enabled" />
        </Row>
        <Row label="OTP Method"><input style={cardStyles.input} defaultValue="Email OTP" readOnly /></Row>
        <SaveBtn label="Configure 2FA" />
      </Card>
      <Card title="Active Sessions">
        <div style={cardStyles.sessionRow}>
          <div>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: C.textPrimary }}>Current Session</div>
            <div style={{ fontSize: '0.72rem', color: C.textMuted }}>localhost · Chrome · Just now</div>
          </div>
          <Badge color={C.low} bg={C.lowBg} label="Active" />
        </div>
      </Card>
    </div>
  );
}

// ── Notifications ──────────────────────────────────────────────────────────
function NotificationsSection() {
  const items = [
    ['Critical Alerts',    'Notify on severity 5 threats',   true ],
    ['High Severity',      'Notify on severity 4 threats',   true ],
    ['Medium Severity',    'Notify on severity 3 threats',   false],
    ['ETL Pipeline Errors','Notify when ingestion fails',    true ],
    ['Audit Chain Breaks', 'Notify on hash chain violation', true ],
    ['System Health',      'DB health and performance alerts',false],
  ];
  return (
    <Card title="Notification Preferences">
      {items.map(([label, hint, on]) => (
        <Row key={label} label={label} hint={hint}>
          <Toggle defaultOn={on} />
        </Row>
      ))}
      <SaveBtn />
    </Card>
  );
}

// ── Audit ──────────────────────────────────────────────────────────────────
function AuditSection() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Audit Log Configuration">
        <Row label="Hash Algorithm"><input style={cardStyles.input} defaultValue="SHA-256" readOnly /></Row>
        <Row label="Log Retention" hint="Days to retain audit entries">
          <input style={cardStyles.input} defaultValue="365" type="number" />
        </Row>
        <Row label="pgAudit Status"><Badge color={C.medium} bg={C.mediumBg} label="Not installed (Windows)" /></Row>
        <Row label="App-level Audit"><Badge color={C.low} bg={C.lowBg} label="Active" /></Row>
      </Card>
      <Card title="Chain Integrity">
        <Row label="Last Verification"><input style={cardStyles.input} defaultValue="Verified — chain intact" readOnly /></Row>
        <Row label="Total Log Entries"><input style={cardStyles.input} defaultValue="Loading…" readOnly /></Row>
        <SaveBtn label="Run Verification Now" />
      </Card>
    </div>
  );
}

// ── Access Control ─────────────────────────────────────────────────────────
function AccessSection() {
  const roles = [
    { name: 'admin',    label: 'Admin',    desc: 'Full access', color: C.critical, bg: C.criticalBg },
    { name: 'analyst',  label: 'Analyst',  desc: 'Read + manage alerts', color: C.high, bg: C.highBg },
    { name: 'readonly', label: 'Viewer',   desc: 'Read-only access', color: C.low, bg: C.lowBg },
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Application Roles">
        {roles.map(r => (
          <div key={r.name} style={cardStyles.sessionRow}>
            <div>
              <Badge color={r.color} bg={r.bg} label={r.label} />
              <span style={{ fontSize: '0.78rem', color: C.textSecondary, marginLeft: 10 }}>{r.desc}</span>
            </div>
          </div>
        ))}
      </Card>
      <Card title="Row-Level Security">
        <Row label="RLS Status"><Badge color={C.low} bg={C.lowBg} label="Enabled" /></Row>
        <Row label="Policy: cs.alert" hint="Viewers see OPEN/ACKNOWLEDGED only">
          <Badge color={C.low} bg={C.lowBg} label="Active" />
        </Row>
        <Row label="Policy: cs.network_event" hint="DONE batches only">
          <Badge color={C.low} bg={C.lowBg} label="Active" />
        </Row>
      </Card>
    </div>
  );
}

// ── Backup ─────────────────────────────────────────────────────────────────
function BackupSection() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Backup Configuration">
        <Row label="Backup Method"><input style={cardStyles.input} defaultValue="pg_dump / pg_restore" readOnly /></Row>
        <Row label="Schedule" hint="Cron expression"><input style={cardStyles.input} defaultValue="0 2 * * *" /></Row>
        <Row label="Retention (days)"><input style={cardStyles.input} defaultValue="30" type="number" /></Row>
        <Row label="PITR Status"><Badge color={C.medium} bg={C.mediumBg} label="Optional — not configured" /></Row>
        <SaveBtn label="Save Backup Config" />
      </Card>
      <Card title="Manual Backup">
        <Row label="Last Backup" hint="pg_dump output"><input style={cardStyles.input} defaultValue="Not run yet" readOnly /></Row>
        <SaveBtn label="Run pg_dump Now" />
      </Card>
    </div>
  );
}

// ── Database ───────────────────────────────────────────────────────────────
function DatabaseSection() {
  return (
    <Card title="Database Connection">
      <Row label="Host"><input style={cardStyles.input} defaultValue="localhost" readOnly /></Row>
      <Row label="Port"><input style={cardStyles.input} defaultValue="5432" readOnly /></Row>
      <Row label="Database"><input style={cardStyles.input} defaultValue="cybershield" readOnly /></Row>
      <Row label="Schema"><input style={cardStyles.input} defaultValue="cs" readOnly /></Row>
      <Row label="Pool Size" hint="Min / Max">
        <input style={cardStyles.input} defaultValue="2 / 20" readOnly />
      </Row>
      <Row label="PostgreSQL Version"><input style={cardStyles.input} defaultValue="17" readOnly /></Row>
      <Row label="Partitioning"><Badge color={C.low} bg={C.lowBg} label="RANGE on event_time" /></Row>
      <Row label="Extensions">
        <span style={{ fontSize: '0.78rem', color: C.textSecondary }}>pgcrypto · pg_stat_statements</span>
      </Row>
    </Card>
  );
}

// ── Appearance ─────────────────────────────────────────────────────────────
function AppearanceSection() {
  return (
    <Card title="Theme & Display">
      <Row label="Colour Theme">
        <select style={cardStyles.input}>
          <option>Light (Default)</option>
          <option>Dark</option>
          <option>System</option>
        </select>
      </Row>
      <Row label="Accent Colour">
        <select style={cardStyles.input}>
          <option>Teal + Blue (Default)</option>
          <option>Purple + Indigo</option>
          <option>Green + Teal</option>
        </select>
      </Row>
      <Row label="Compact Mode"><Toggle defaultOn={false} /></Row>
      <Row label="Animations"><Toggle defaultOn={true} /></Row>
      <SaveBtn />
    </Card>
  );
}

// ── About ──────────────────────────────────────────────────────────────────
function AboutSection() {
  return (
    <Card title="About CyberShield">
      {[
        ['Project',      'CyberShield — Security Event Analytics'],
        ['Version',      'v1.0.0'],
        ['University',   'University of Engineering and Technology, Lahore'],
        ['Course',       'Advanced Database Management Systems (ADBMS)'],
        ['Session',      '2025 – 2028'],
        ['Database',     'PostgreSQL 16 (locally: v17)'],
        ['Backend',      'ASP.NET Core 9 · Npgsql 8'],
        ['Frontend',     'React 18 · Vite 5 · Chart.js 4'],
        ['Dataset',      'UNSW-NB15 (~2.54M rows) · CIC-IDS2017'],
        ['Architecture', 'Centralized + Logical Distribution (Partitioning + FDW)'],
        ['Disclaimer',   'NOT a real IDS. Labels are evaluation-only.'],
      ].map(([k, v]) => (
        <Row key={k} label={k}>
          <span style={{ fontSize: '0.82rem', color: C.textPrimary }}>{v}</span>
        </Row>
      ))}
    </Card>
  );
}

// ── Toggle component ───────────────────────────────────────────────────────
function Toggle({ defaultOn }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button
      onClick={() => setOn(p => !p)}
      style={{
        width: 42, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
        background: on ? C.teal : C.border,
        position: 'relative', transition: 'background 0.2s', flexShrink: 0,
      }}
    >
      <span style={{
        position: 'absolute', top: 2, left: on ? 22 : 2,
        width: 18, height: 18, borderRadius: '50%', background: '#fff',
        transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
      }} />
    </button>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────
const styles = {
  wrap: { fontFamily: FONT, display: 'flex', flexDirection: 'column', gap: 20 },
  heading: { borderBottom: `1px solid ${C.border}`, paddingBottom: 16 },
  h1:  { margin: 0, fontSize: '1.4rem', fontWeight: 700, color: C.textPrimary },
  sub: { margin: '4px 0 0', fontSize: '0.82rem', color: C.textSecondary },
  body: { display: 'flex', gap: 24, alignItems: 'flex-start' },
  subSidebar: {
    width: 200, flexShrink: 0,
    background: C.bgCard,
    borderRadius: 12,
    border: `1px solid ${C.border}`,
    boxShadow: SHADOW.card,
    padding: '8px 0',
    position: 'sticky',
    top: 84,
  },
  navSection: {
    fontSize: '0.65rem', fontWeight: 700, color: C.textMuted,
    textTransform: 'uppercase', letterSpacing: '0.07em',
    padding: '10px 14px 4px',
  },
  navItem: {
    display: 'flex', alignItems: 'center', gap: 8,
    width: '100%', padding: '8px 14px',
    border: 'none', background: 'none',
    cursor: 'pointer', textAlign: 'left',
    fontSize: '0.82rem', color: C.sidebarText,
    fontFamily: FONT, borderRadius: 0,
  },
  navActive: {
    background: C.sidebarActive,
    color: C.sidebarActiveText,
    fontWeight: 600,
    borderRight: `3px solid ${C.blue}`,
  },
  navIcon: { fontSize: '0.9rem', width: 18, textAlign: 'center', flexShrink: 0 },
  content: { flex: 1, minWidth: 0 },
};

const cardStyles = {
  card: {
    background: C.bgCard, borderRadius: 12, padding: '20px 24px',
    boxShadow: SHADOW.card, border: `1px solid ${C.border}`,
    marginBottom: 0,
  },
  title: {
    fontSize: '0.95rem', fontWeight: 700, color: C.textPrimary,
    marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid ${C.border}`,
  },
  row: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, padding: '10px 0', borderBottom: `1px solid ${C.borderLight}`,
  },
  rowLeft: { display: 'flex', flexDirection: 'column', gap: 1, minWidth: 160 },
  label: { fontSize: '0.82rem', fontWeight: 500, color: C.textPrimary },
  hint:  { fontSize: '0.7rem', color: C.textMuted },
  rowRight: { flex: 1, display: 'flex', justifyContent: 'flex-end' },
  input: {
    padding: '7px 10px', borderRadius: 7, border: `1px solid ${C.border}`,
    background: C.bgPage, color: C.textPrimary, fontSize: '0.82rem',
    fontFamily: FONT, outline: 'none', width: '100%', maxWidth: 260,
  },
  outlineBtn: {
    background: 'none', border: `1px solid ${C.border}`,
    borderRadius: 6, cursor: 'pointer', padding: '4px 10px',
    fontSize: '0.78rem', color: C.textSecondary, fontFamily: FONT,
  },
  saveBtn: {
    padding: '9px 20px', borderRadius: 8, border: 'none',
    background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`,
    color: '#fff', fontWeight: 700, fontSize: '0.82rem',
    cursor: 'pointer', fontFamily: FONT,
  },
  sessionRow: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 0', borderBottom: `1px solid ${C.borderLight}`,
  },
};
