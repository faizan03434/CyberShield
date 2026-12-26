/**
 * SettingsPage.jsx
 * Full settings page with its own sub-sidebar.
 * Sub-sections: Profile, Security, Notifications, Audit, Access Control,
 *               Database, Appearance, About.
 */
import { useEffect, useState } from 'react';
import {
  changeMyPassword, fetchAuditVerify, fetchMyProfile, fetchNotificationPreferences,
  fetchWorkspaceSummary, saveNotificationPreferences, updateMyProfile,
} from '../../api/client';
import { useApi } from '../../hooks/useApi';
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

function SaveBtn({ label = 'Save Changes', onClick, disabled = false }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
      <button type="button" style={cardStyles.saveBtn} onClick={onClick} disabled={disabled}>{label}</button>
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
  const { data: profile, loading, error, refetch } = useApi(fetchMyProfile, []);
  const [form, setForm] = useState({ email: '', fullName: '', department: '', institution: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (profile) setForm({
      email: profile.email ?? '', fullName: profile.fullName ?? '',
      department: profile.department ?? '', institution: profile.institution ?? '',
    });
  }, [profile]);
  const setField = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  async function saveProfile() {
    setSaving(true); setMessage('');
    try { await updateMyProfile(form); setMessage('Profile saved.'); await refetch(); }
    catch (e) { setMessage(e.message); }
    finally { setSaving(false); }
  }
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
            <span style={{ display: 'block', marginTop: 6, fontSize: '0.72rem', color: C.textMuted }}>Profile photo upload is not configured.</span>
          </div>
        </div>
        {error && <p role="alert" style={styles.messageError}>{error}</p>}
        <Row label="Username"><input style={cardStyles.input} value={profile?.username ?? user?.username ?? ''} readOnly /></Row>
        <Row label="Full Name"><input style={cardStyles.input} value={form.fullName} onChange={setField('fullName')} /></Row>
        <Row label="Email"><input type="email" style={cardStyles.input} value={form.email} onChange={setField('email')} /></Row>
        <Row label="Department"><input style={cardStyles.input} value={form.department} onChange={setField('department')} /></Row>
        <Row label="Institution"><input style={cardStyles.input} value={form.institution} onChange={setField('institution')} /></Row>
        {message && <p role="status" style={styles.message}>{message}</p>}
        <SaveBtn onClick={saveProfile} disabled={saving || loading} label={saving ? 'Saving…' : 'Save Profile'} />
      </Card>
    </div>
  );
}

// ── Security ───────────────────────────────────────────────────────────────
function SecuritySection() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submitPassword() {
    setMessage('');
    if (newPassword !== confirmPassword) { setMessage('New password and confirmation do not match.'); return; }
    setBusy(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setMessage('Password updated.');
    } catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Change Password">
        <Row label="Current Password"><input type="password" autoComplete="current-password" style={cardStyles.input} value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} /></Row>
        <Row label="New Password" hint="At least 12 characters"><input type="password" autoComplete="new-password" minLength={12} style={cardStyles.input} value={newPassword} onChange={e=>setNewPassword(e.target.value)} /></Row>
        <Row label="Confirm Password"><input type="password" autoComplete="new-password" minLength={12} style={cardStyles.input} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} /></Row>
        {message && <p role="status" style={styles.message}>{message}</p>}
        <SaveBtn label={busy ? 'Updating…' : 'Update Password'} onClick={submitPassword} disabled={busy || !currentPassword || !newPassword || !confirmPassword} />
      </Card>
      <Card title="Two-Factor Authentication">
        <Row label="2FA Status" hint="OTP sent via email on login">
          <Badge color={C.medium} bg={C.mediumBg} label="Email required" />
        </Row>
        <Row label="OTP Method"><input style={cardStyles.input} defaultValue="Email OTP" readOnly /></Row>
        <p style={styles.message}>Accounts with an email address receive a one-time code during login. Per-user 2FA controls are not available.</p>
      </Card>
      <Card title="Active Sessions">
        <p style={styles.message}>The JWT is stored in this browser and expires automatically. Remote session revocation is not available yet.</p>
      </Card>
    </div>
  );
}

// ── Notifications ──────────────────────────────────────────────────────────
function NotificationsSection() {
  const { data, loading, error, refetch } = useApi(fetchNotificationPreferences, []);
  const [preferences, setPreferences] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (data) setPreferences(Object.fromEntries(data.map(item => [item.key, item.enabled])));
  }, [data]);
  async function save() {
    setSaving(true); setMessage('');
    try { await saveNotificationPreferences(preferences); setMessage('Notification preferences saved.'); await refetch(); }
    catch (e) { setMessage(e.message); }
    finally { setSaving(false); }
  }
  return (
    <Card title="Notification Preferences">
      {loading && <p style={styles.message}>Loading preferences…</p>}
      {error && <p role="alert" style={styles.messageError}>{error}</p>}
      {(data ?? []).map(item => (
        <Row key={item.key} label={item.label} hint={item.description}>
          <Toggle checked={preferences[item.key] ?? item.enabled} onChange={enabled=>setPreferences(current=>({...current,[item.key]:enabled}))} />
        </Row>
      ))}
      {message && <p role="status" style={styles.message}>{message}</p>}
      <SaveBtn onClick={save} disabled={loading || saving} label={saving ? 'Saving…' : 'Save Preferences'} />
    </Card>
  );
}

// ── Audit ──────────────────────────────────────────────────────────────────
function AuditSection() {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function verify() {
    setBusy(true); setError('');
    try { setResult(await fetchAuditVerify()); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Audit Log Status">
        <Row label="Hash Algorithm"><input style={cardStyles.input} defaultValue="SHA-256" readOnly /></Row>
        <Row label="App-level audit"><Badge color={C.low} bg={C.lowBg} label="Active" /></Row>
        <Row label="pgAudit"><Badge color={C.medium} bg={C.mediumBg} label="Configured by PostgreSQL container" /></Row>
      </Card>
      <Card title="Chain Integrity">
        <p style={styles.message}>Verification reads and recomputes the current audit chain.</p>
        {error && <p role="alert" style={styles.messageError}>{error}</p>}
        {result && <p role="status" style={result.intact ? styles.message : styles.messageError}>{result.intact ? 'Chain verified.' : 'Integrity issue found.'} {result.totalRows} rows checked; {result.brokenRows?.length ?? 0} broken.</p>}
        <SaveBtn label={busy ? 'Verifying…' : 'Verify Hash Chain'} onClick={verify} disabled={busy} />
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
        <p style={styles.message}>Application role checks are active. PostgreSQL row-level security is currently disabled; database-level isolation policies still need implementation.</p>
      </Card>
    </div>
  );
}

// ── Backup ─────────────────────────────────────────────────────────────────
function BackupSection() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card title="Backup Configuration">
        <Row label="Backup Method"><input style={cardStyles.input} value="pg_dump / pg_restore" readOnly /></Row>
        <Row label="Schedule"><span style={{ fontSize: '0.78rem', color: C.textSecondary }}>Configure with the host scheduler.</span></Row>
        <Row label="PITR Status"><Badge color={C.medium} bg={C.mediumBg} label="Not configured" /></Row>
        <p style={styles.message}>Backup and restore scripts are maintained with the deployment files; this page does not execute host commands.</p>
      </Card>
      <Card title="Manual Backup">
        <Row label="Last Backup"><span style={{ fontSize: '0.78rem', color: C.textSecondary }}>Not reported by the API.</span></Row>
      </Card>
    </div>
  );
}

// ── Database ───────────────────────────────────────────────────────────────
function DatabaseSection() {
  const { data, loading, error } = useApi(fetchWorkspaceSummary, []);
  return (
    <Card title="Database Connection">
      {error && <p role="alert" style={styles.messageError}>{error}</p>}
      <Row label="Host"><input style={cardStyles.input} value={loading ? 'Loading…' : 'Configured by server'} readOnly /></Row>
      <Row label="Port"><input style={cardStyles.input} value="Configured by server" readOnly /></Row>
      <Row label="Database"><input style={cardStyles.input} value={data?.database ?? (loading ? 'Loading…' : 'Unavailable')} readOnly /></Row>
      <Row label="Schema"><input style={cardStyles.input} defaultValue="cs" readOnly /></Row>
      <Row label="Pool Size" hint="Min / Max">
        <input style={cardStyles.input} defaultValue="2 / 20" readOnly />
      </Row>
      <Row label="PostgreSQL Version"><input style={cardStyles.input} value={data?.serverVersion ?? (loading ? 'Loading…' : 'Unavailable')} readOnly /></Row>
      <Row label="Partitioning"><Badge color={C.low} bg={C.lowBg} label="RANGE on event_time" /></Row>
      <Row label="Database size"><span style={{ fontSize: '0.78rem', color: C.textSecondary }}>{data?.sizeBytes ? `${(data.sizeBytes / 1024 ** 3).toFixed(2)} GB` : '—'}</span></Row>
    </Card>
  );
}

// ── Appearance ─────────────────────────────────────────────────────────────
function AppearanceSection() {
  return (
    <Card title="Theme & Display">
      <Row label="Colour Theme">
        <input style={cardStyles.input} value="Light" readOnly />
      </Row>
      <p style={styles.message}>Theme and accent customization are not implemented; the screen shows the active light theme.</p>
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
        ['Database',     'PostgreSQL (live version shown in Database settings)'],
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
function Toggle({ defaultOn = false, checked, onChange }) {
  const [localValue, setLocalValue] = useState(defaultOn);
  const on = checked ?? localValue;
  function toggle() {
    if (onChange) onChange(!on);
    else setLocalValue(!on);
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={toggle}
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
  message: { margin: '8px 0', fontSize: '0.78rem', color: C.textSecondary, lineHeight: 1.5 },
  messageError: { margin: '8px 0', fontSize: '0.78rem', color: C.critical, lineHeight: 1.5 },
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
