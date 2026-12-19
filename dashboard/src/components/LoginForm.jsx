import { useState } from 'react';
import { login, login2fa, register, forgotPassword, verifyOtp, resetPassword } from '../api/client';
import { C, FONT, SHADOW } from '../styles/theme';

// ─── Icons ────────────────────────────────────────────────────────────────────
function EyeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}
function EyeOffIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  );
}
function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}

// ─── Shared input style ───────────────────────────────────────────────────────
const baseInput = {
  padding: '10px 12px', borderRadius: 8,
  border: `1px solid ${C.border}`, background: C.bgPage,
  color: C.textPrimary, fontSize: '0.9rem', outline: 'none',
  fontFamily: FONT, width: '100%', boxSizing: 'border-box',
  transition: 'border 0.15s',
};

// ═══════════════════════════════════════════════════════════════════════════════
// FORGOT PASSWORD FLOW  — email → OTP → new password
// ═══════════════════════════════════════════════════════════════════════════════
function ForgotFlow({ onClose }) {
  const [step, setStep]             = useState('email');
  const [email, setEmail]           = useState('');
  const [otp, setOtp]               = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPw, setNewPw]           = useState('');
  const [showPw, setShowPw]         = useState(false);
  const [busy, setBusy]             = useState(false);
  const [error, setError]           = useState('');
  const [devOtp, setDevOtp]         = useState('');

  async function sendOtp(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const res = await forgotPassword(email);
      if (res.devOtp) setDevOtp(res.devOtp);
      setStep('otp');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function checkOtp(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const res = await verifyOtp(email, otp, 'forgot');
      setResetToken(res.resetToken);
      setStep('reset');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function doReset(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await resetPassword(email, resetToken, newPw);
      setStep('done');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div style={M.overlay} onClick={onClose}>
      <div style={M.box} onClick={e => e.stopPropagation()}>
        <h3 style={M.title}>Reset Password</h3>
        {error && <div style={M.error}>⚠ {error}</div>}

        {step === 'email' && (
          <form onSubmit={sendOtp} style={M.col}>
            <p style={M.hint}>Enter your registered email to receive a 6-digit OTP.</p>
            <input type="email" required placeholder="you@example.com"
              value={email} onChange={e => setEmail(e.target.value)} style={baseInput} />
            <div style={M.row}>
              <button type="button" style={M.cancelBtn} onClick={onClose}>Cancel</button>
              <button type="submit" style={M.btn} disabled={busy}>{busy ? 'Sending…' : 'Send OTP'}</button>
            </div>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={checkOtp} style={M.col}>
            <p style={M.hint}>
              OTP sent to <strong>{email}</strong>.
              {devOtp && <span style={{ color: '#f59e0b' }}> (Dev OTP: <strong>{devOtp}</strong>)</span>}
            </p>
            <input required placeholder="6-digit OTP" maxLength={6}
              value={otp} onChange={e => setOtp(e.target.value)}
              style={{ ...baseInput, textAlign: 'center', letterSpacing: '0.3em', fontSize: '1.2rem' }} />
            <div style={M.row}>
              <button type="button" style={M.cancelBtn} onClick={() => setStep('email')}>Back</button>
              <button type="submit" style={M.btn} disabled={busy}>{busy ? 'Verifying…' : 'Verify OTP'}</button>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={doReset} style={M.col}>
            <p style={M.hint}>OTP verified ✅ — set your new password.</p>
            <div style={{ position: 'relative' }}>
              <input type={showPw ? 'text' : 'password'} required minLength={6}
                placeholder="New password (min 6 chars)"
                value={newPw} onChange={e => setNewPw(e.target.value)}
                style={{ ...baseInput, paddingRight: '2.5rem' }} />
              <button type="button" style={M.eyeBtn} onClick={() => setShowPw(v => !v)}>
                {showPw ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            <div style={M.row}>
              <button type="button" style={M.cancelBtn} onClick={onClose}>Cancel</button>
              <button type="submit" style={M.btn} disabled={busy}>{busy ? 'Saving…' : 'Set Password'}</button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div style={M.col}>
            <p style={{ ...M.hint, color: '#22c55e' }}>✅ Password updated! You can now log in.</p>
            <button style={M.btn} onClick={onClose}>Go to Login</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// REGISTER FORM
// ═══════════════════════════════════════════════════════════════════════════════
function RegisterForm({ onBack }) {
  const [username, setUsername] = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [busy, setBusy]         = useState(false);
  const [error, setError]       = useState('');
  const [done, setDone]         = useState(false);

  async function handleSubmit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await register(username, email, password); setDone(true); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div style={styles.page}>
      <div style={styles.left}>
        <div style={styles.brandWrap}>
          <div style={styles.logoBox}><span style={{ fontSize: 28 }}>🛡</span></div>
          <div>
            <div style={styles.brandName}>CyberShield</div>
            <div style={styles.brandSub}>Database Security & Intelligence</div>
          </div>
        </div>
        <div style={styles.tagline}>
          <h2 style={styles.taglineH}>Create Your Account</h2>
          <p style={styles.taglineP}>Register to access the CyberShield security analytics dashboard.</p>
        </div>
        <div style={styles.leftFooter}>UET Lahore — ADBMS Project 2025–2028</div>
      </div>
      <div style={styles.right}>
        <div style={styles.formCard}>
          {done ? (
            <>
              <h1 style={styles.formTitle}>Account Created ✅</h1>
              <p style={{ color: '#22c55e', fontSize: '0.9rem', marginBottom: 20 }}>
                Registration successful! You can now sign in.
              </p>
              <button style={styles.btn} onClick={onBack}>Go to Sign In</button>
            </>
          ) : (
            <>
              <h1 style={styles.formTitle}>Create Account</h1>
              <p style={styles.formSub}>Fill in your details to register</p>
              {error && <div style={styles.errorBox}><span>⚠</span> {error}</div>}
              <form onSubmit={handleSubmit} style={styles.form}>
                <label style={styles.label}>
                  Username
                  <input style={baseInput} required value={username}
                    onChange={e => setUsername(e.target.value)} placeholder="johndoe" />
                </label>
                <label style={styles.label}>
                  Email
                  <input type="email" style={baseInput} required value={email}
                    onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
                </label>
                <label style={styles.label}>
                  Password
                  <div style={{ position: 'relative' }}>
                    <input type={showPw ? 'text' : 'password'} required minLength={6}
                      style={{ ...baseInput, paddingRight: '2.5rem' }}
                      value={password} onChange={e => setPassword(e.target.value)}
                      placeholder="••••••••" />
                    <button type="button" style={styles.eyeBtn} onClick={() => setShowPw(v => !v)}>
                      {showPw ? <EyeOffIcon /> : <EyeIcon />}
                    </button>
                  </div>
                </label>
                <button style={styles.btn} type="submit" disabled={busy}>
                  {busy ? 'Creating account…' : 'Create Account →'}
                </button>
              </form>
              <div style={styles.demoNote}>
                Already have an account?{' '}
                <button type="button" style={styles.linkBtn} onClick={onBack}>Sign in</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2FA STEP
// ═══════════════════════════════════════════════════════════════════════════════
function TwoFaForm({ username, password, maskedEmail, devOtp, onLogin }) {
  const [otp, setOtp]     = useState('');
  const [busy, setBusy]   = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { const data = await login2fa(username, password, otp); onLogin(data); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div style={styles.page}>
      <div style={styles.left}>
        <div style={styles.brandWrap}>
          <div style={styles.logoBox}><span style={{ fontSize: 28 }}>🛡</span></div>
          <div>
            <div style={styles.brandName}>CyberShield</div>
            <div style={styles.brandSub}>Database Security & Intelligence</div>
          </div>
        </div>
        <div style={styles.tagline}>
          <h2 style={styles.taglineH}>Two-Factor Authentication</h2>
          <p style={styles.taglineP}>An extra layer of security to protect your account.</p>
        </div>
        <div style={styles.leftFooter}>UET Lahore — ADBMS Project 2025–2028</div>
      </div>
      <div style={styles.right}>
        <div style={styles.formCard}>
          <h1 style={styles.formTitle}>Verify Identity</h1>
          <p style={styles.formSub}>
            OTP sent to <strong style={{ color: C.textPrimary }}>{maskedEmail}</strong>
            {devOtp && <><br /><span style={{ color: '#f59e0b' }}>Dev OTP: <strong>{devOtp}</strong></span></>}
          </p>
          {error && <div style={styles.errorBox}><span>⚠</span> {error}</div>}
          <form onSubmit={handleSubmit} style={styles.form}>
            <label style={styles.label}>
              6-Digit OTP
              <input required maxLength={6} placeholder="000000"
                style={{ ...baseInput, textAlign: 'center', letterSpacing: '0.4em', fontSize: '1.3rem' }}
                value={otp} onChange={e => setOtp(e.target.value)} autoComplete="one-time-code" />
            </label>
            <button style={styles.btn} type="submit" disabled={busy}>
              {busy ? 'Verifying…' : 'Verify & Sign In →'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN LOGIN FORM  (Abid's design + our auth features)
// ═══════════════════════════════════════════════════════════════════════════════
export default function LoginForm({ onLogin }) {
  const [view, setView]           = useState('login');
  const [username, setUsername]   = useState('');
  const [password, setPassword]   = useState('');
  const [showPw, setShowPw]       = useState(false);
  const [error, setError]         = useState(null);
  const [busy, setBusy]           = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [twoFaData, setTwoFaData]   = useState(null);

  async function handleSubmit(e) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const data = await login(username, password);
      if (data.requires2fa) {
        setTwoFaData({ username, password, maskedEmail: data.email, devOtp: data.devOtp });
        setView('2fa');
      } else {
        onLogin(data);
      }
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (view === 'register') return <RegisterForm onBack={() => setView('login')} />;
  if (view === '2fa' && twoFaData) return <TwoFaForm {...twoFaData} onLogin={onLogin} />;

  return (
    <div style={styles.page}>
      {showForgot && <ForgotFlow onClose={() => setShowForgot(false)} />}

      {/* Left panel — Abid's design preserved exactly */}
      <div style={styles.left}>
        <div style={styles.brandWrap}>
          <div style={styles.logoBox}>
            <span style={{ fontSize: 28 }}>🛡</span>
          </div>
          <div>
            <div style={styles.brandName}>CyberShield</div>
            <div style={styles.brandSub}>Database Security & Intelligence</div>
          </div>
        </div>
        <div style={styles.tagline}>
          <h2 style={styles.taglineH}>Advanced Database Management System</h2>
          <p style={styles.taglineP}>
            Security-event analytics prototype built on PostgreSQL 16.
            Demonstrating partitioning, MVCC, RBAC, audit chains and materialized views.
          </p>
        </div>
        <div style={styles.features}>
          {[
            ['🗄', '2.54M+ Network Events', 'UNSW-NB15 & CIC-IDS2017 datasets'],
            ['🔗', 'SHA-256 Audit Chain',   'Tamper-evident append-only log'],
            ['⚖',  'RBAC + Row-Level Security', 'Least-privilege access control'],
            ['⚡', 'Real-time Analytics',   'Materialized views & BRIN indexes'],
          ].map(([icon, title, sub]) => (
            <div key={title} style={styles.featureRow}>
              <div style={styles.featureIcon}>{icon}</div>
              <div>
                <div style={styles.featureTitle}>{title}</div>
                <div style={styles.featureSub}>{sub}</div>
              </div>
            </div>
          ))}
        </div>
        <div style={styles.leftFooter}>UET Lahore — ADBMS Project 2025–2028</div>
      </div>

      {/* Right panel */}
      <div style={styles.right}>
        <div style={styles.formCard}>
          <h1 style={styles.formTitle}>Sign In</h1>
          <p style={styles.formSub}>Enter your credentials to access the dashboard</p>

          {error && (
            <div style={styles.errorBox}>
              <span>⚠</span> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} style={styles.form}>
            <label style={styles.label}>
              Username
              <input
                style={baseInput}
                value={username}
                onChange={e => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="admin"
                required
              />
            </label>

            <label style={styles.label}>
              Password
              <div style={{ position: 'relative' }}>
                <input
                  type={showPw ? 'text' : 'password'}
                  style={{ ...baseInput, paddingRight: '2.5rem' }}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••••••"
                  required
                />
                <button type="button" style={styles.eyeBtn} onClick={() => setShowPw(v => !v)}>
                  {showPw ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </label>

            {/* Forgot password */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 }}>
              <button type="button" style={styles.linkBtn} onClick={() => setShowForgot(true)}>
                Forgot password?
              </button>
            </div>

            <button style={styles.btn} type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign In →'}
            </button>
          </form>

          {/* Divider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0' }}>
            <div style={{ flex: 1, height: 1, background: C.border }} />
            <span style={{ color: C.textSecondary, fontSize: '0.75rem' }}>or</span>
            <div style={{ flex: 1, height: 1, background: C.border }} />
          </div>

          {/* Google Sign-In */}
          <button type="button" style={styles.googleBtn}
            onClick={() => alert('Google Sign-In: configure OAuth2 backend to enable.')}>
            <GoogleIcon /> Sign in with Google
          </button>

          <div style={styles.demoNote}>
            <strong>Demo credentials:</strong><br />
            admin / analyst / viewer — password: <code>Password1!</code>
            <br /><br />
            No account?{' '}
            <button type="button" style={styles.linkBtn} onClick={() => setView('register')}>
              Register here
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Styles (Abid's exact styles preserved) ───────────────────────────────────
const styles = {
  page:     { minHeight: '100vh', display: 'flex', fontFamily: FONT, background: C.bgPage },
  left:     { flex: 1, background: 'linear-gradient(135deg, #0D1B2A 0%, #1A3A5C 50%, #0D1B2A 100%)', padding: '40px 48px', display: 'flex', flexDirection: 'column', gap: 32, color: '#fff', minWidth: 0 },
  brandWrap:{ display: 'flex', alignItems: 'center', gap: 12 },
  logoBox:  { width: 52, height: 52, background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  brandName:{ fontSize: '1.3rem', fontWeight: 700, lineHeight: 1.2 },
  brandSub: { fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4 },
  tagline:  { maxWidth: 480 },
  taglineH: { margin: '0 0 10px', fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.3 },
  taglineP: { margin: 0, fontSize: '0.88rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.7 },
  features: { display: 'flex', flexDirection: 'column', gap: 16 },
  featureRow:  { display: 'flex', alignItems: 'flex-start', gap: 12 },
  featureIcon: { width: 36, height: 36, background: 'rgba(255,255,255,0.1)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', flexShrink: 0 },
  featureTitle:{ fontSize: '0.88rem', fontWeight: 600, lineHeight: 1.3 },
  featureSub:  { fontSize: '0.75rem', color: 'rgba(255,255,255,0.55)', lineHeight: 1.4 },
  leftFooter:  { fontSize: '0.72rem', color: 'rgba(255,255,255,0.4)', marginTop: 'auto' },
  right:    { width: 440, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 32px', background: C.bgPage },
  formCard: { background: C.bgCard, borderRadius: 16, padding: '36px 32px', boxShadow: SHADOW.cardMd, width: '100%', maxWidth: 360 },
  formTitle:{ margin: '0 0 6px', fontSize: '1.5rem', fontWeight: 700, color: C.textPrimary },
  formSub:  { margin: '0 0 20px', fontSize: '0.82rem', color: C.textSecondary },
  errorBox: { background: C.criticalBg, color: C.critical, border: `1px solid ${C.critical}30`, borderRadius: 8, padding: '10px 14px', fontSize: '0.82rem', marginBottom: 16, display: 'flex', gap: 6, alignItems: 'center' },
  form:     { display: 'flex', flexDirection: 'column', gap: 16 },
  label:    { display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem', fontWeight: 500, color: C.textPrimary },
  eyeBtn:   { position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: C.textSecondary, cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 2 },
  btn:      { marginTop: 4, padding: '11px', borderRadius: 8, border: 'none', background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`, color: '#fff', fontWeight: 700, fontSize: '0.95rem', cursor: 'pointer', fontFamily: FONT, letterSpacing: '0.02em' },
  googleBtn:{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px', borderRadius: 8, border: `1px solid ${C.border}`, background: C.bgPage, color: C.textPrimary, cursor: 'pointer', fontSize: '0.88rem', fontFamily: FONT, fontWeight: 500 },
  linkBtn:  { background: 'none', border: 'none', color: C.teal, fontSize: '0.82rem', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontFamily: FONT },
  demoNote: { marginTop: 20, padding: '10px 14px', background: C.blueLight, borderRadius: 8, fontSize: '0.75rem', color: C.textSecondary, lineHeight: 1.6 },
};

// Modal styles
const M = {
  overlay: { position: 'fixed', inset: 0, background: '#000b', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  box:     { background: C.bgCard, borderRadius: 12, padding: '2rem', width: 400, boxShadow: SHADOW.cardMd, display: 'flex', flexDirection: 'column', gap: 16 },
  title:   { margin: 0, color: C.textPrimary, fontSize: '1.2rem', fontWeight: 700 },
  hint:    { margin: 0, color: C.textSecondary, fontSize: '0.88rem', lineHeight: 1.6 },
  col:     { display: 'flex', flexDirection: 'column', gap: 12 },
  row:     { display: 'flex', gap: 8 },
  btn:     { flex: 1, padding: '10px', borderRadius: 8, border: 'none', background: `linear-gradient(135deg, ${C.teal}, ${C.blue})`, color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.9rem', fontFamily: FONT },
  cancelBtn:{ flex: 1, padding: '10px', borderRadius: 8, border: `1px solid ${C.border}`, background: 'none', color: C.textSecondary, cursor: 'pointer', fontSize: '0.9rem', fontFamily: FONT },
  eyeBtn:  { position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: C.textSecondary, cursor: 'pointer' },
  error:   { color: C.critical, margin: 0, fontSize: '0.85rem' },
};
