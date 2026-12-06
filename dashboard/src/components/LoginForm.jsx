import { useState } from 'react';
import { login, login2fa, register, forgotPassword, verifyOtp, resetPassword } from '../api/client';
import DbStatusBadge from './DbStatusBadge';

// ─── Icons ────────────────────────────────────────────────────────────────────
function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}
function EyeOffIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  );
}
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}

// ─── Shared input style helper ────────────────────────────────────────────────
const inp = {
  padding: '0.5rem 0.75rem', borderRadius: 4, border: '1px solid #334155',
  background: '#0f172a', color: '#f1f5f9', fontSize: '0.95rem',
  outline: 'none', boxSizing: 'border-box', width: '100%',
};

// ═══════════════════════════════════════════════════════════════════════════════
// FORGOT PASSWORD FLOW  (3 steps: email → OTP → new password)
// ═══════════════════════════════════════════════════════════════════════════════
function ForgotFlow({ onClose }) {
  const [step, setStep]           = useState('email'); // 'email' | 'otp' | 'reset' | 'done'
  const [email, setEmail]         = useState('');
  const [otp, setOtp]             = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPw, setNewPw]         = useState('');
  const [showPw, setShowPw]       = useState(false);
  const [busy, setBusy]           = useState(false);
  const [error, setError]         = useState('');
  const [devOtp, setDevOtp]       = useState(''); // shown when SMTP not configured

  async function sendOtp(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await forgotPassword(email);
      if (res.devOtp) setDevOtp(res.devOtp); // dev mode hint
      setStep('otp');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function checkOtp(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await verifyOtp(email, otp, 'forgot');
      setResetToken(res.resetToken);
      setStep('reset');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function doReset(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await resetPassword(email, resetToken, newPw);
      setStep('done');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div style={S.overlay} onClick={onClose}>
      <div style={S.modal} onClick={e => e.stopPropagation()}>
        <h3 style={S.modalTitle}>Reset Password</h3>

        {error && <p style={S.error}>{error}</p>}

        {step === 'email' && (
          <form onSubmit={sendOtp} style={S.col}>
            <p style={S.hint}>Enter your registered email to receive a 6-digit OTP.</p>
            <input type="email" required placeholder="you@example.com"
              value={email} onChange={e => setEmail(e.target.value)} style={inp} />
            <div style={S.row}>
              <button type="button" style={S.cancelBtn} onClick={onClose}>Cancel</button>
              <button type="submit" style={S.btn} disabled={busy}>{busy ? 'Sending…' : 'Send OTP'}</button>
            </div>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={checkOtp} style={S.col}>
            <p style={S.hint}>
              OTP sent to <strong>{email}</strong>. Check your inbox.
              {devOtp && <span style={{ color: '#fbbf24' }}> (Dev mode — OTP: <strong>{devOtp}</strong>)</span>}
            </p>
            <input required placeholder="Enter 6-digit OTP" maxLength={6}
              value={otp} onChange={e => setOtp(e.target.value)} style={inp} />
            <div style={S.row}>
              <button type="button" style={S.cancelBtn} onClick={() => setStep('email')}>Back</button>
              <button type="submit" style={S.btn} disabled={busy}>{busy ? 'Verifying…' : 'Verify OTP'}</button>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={doReset} style={S.col}>
            <p style={S.hint}>OTP verified ✅ — set your new password.</p>
            <div style={{ position: 'relative' }}>
              <input type={showPw ? 'text' : 'password'} required minLength={6}
                placeholder="New password (min 6 chars)"
                value={newPw} onChange={e => setNewPw(e.target.value)}
                style={{ ...inp, paddingRight: '2.5rem' }} />
              <button type="button" style={S.eyeBtn} onClick={() => setShowPw(v => !v)}>
                {showPw ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            <div style={S.row}>
              <button type="button" style={S.cancelBtn} onClick={onClose}>Cancel</button>
              <button type="submit" style={S.btn} disabled={busy}>{busy ? 'Saving…' : 'Set Password'}</button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div style={S.col}>
            <p style={{ ...S.hint, color: '#86efac' }}>✅ Password updated! You can now log in.</p>
            <button style={S.btn} onClick={onClose}>Go to Login</button>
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
  const [username, setUsername]   = useState('');
  const [email, setEmail]         = useState('');
  const [password, setPassword]   = useState('');
  const [showPw, setShowPw]       = useState(false);
  const [busy, setBusy]           = useState(false);
  const [error, setError]         = useState('');
  const [done, setDone]           = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await register(username, email, password);
      setDone(true);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  if (done) return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h2 style={styles.title}>CyberShield</h2>
        <p style={styles.sub}>Account Created ✅</p>
      </div>
      <p style={{ color: '#86efac', textAlign: 'center', margin: 0 }}>
        Registration successful! You can now log in.
      </p>
      <button style={styles.btn} onClick={onBack}>Go to Login</button>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} style={styles.card}>
      <div style={styles.header}>
        <h2 style={styles.title}>CyberShield</h2>
        <p style={styles.sub}>Create Account</p>
      </div>
      <div style={styles.badgeRow}><DbStatusBadge /></div>
      {error && <p style={styles.error}>{error}</p>}

      <label style={styles.label}>
        Username
        <input style={inp} required value={username}
          onChange={e => setUsername(e.target.value)} autoComplete="username" />
      </label>

      <label style={styles.label}>
        Email
        <input type="email" style={inp} required value={email}
          onChange={e => setEmail(e.target.value)} autoComplete="email" />
      </label>

      <label style={styles.label}>
        Password
        <div style={styles.pwWrapper}>
          <input type={showPw ? 'text' : 'password'} required minLength={6}
            style={{ ...inp, paddingRight: '2.5rem', margin: 0 }}
            value={password} onChange={e => setPassword(e.target.value)}
            autoComplete="new-password" />
          <button type="button" style={styles.eyeBtn} onClick={() => setShowPw(v => !v)}>
            {showPw ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
      </label>

      <button style={styles.btn} type="submit" disabled={busy}>
        {busy ? 'Creating account…' : 'Create Account'}
      </button>

      <p style={{ textAlign: 'center', margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
        Already have an account?{' '}
        <button type="button" style={styles.forgotLink} onClick={onBack}>Sign in</button>
      </p>
    </form>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2FA STEP  (after login returns requires2fa:true)
// ═══════════════════════════════════════════════════════════════════════════════
function TwoFaForm({ username, password, maskedEmail, devOtp, onLogin }) {
  const [otp, setOtp]   = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const data = await login2fa(username, password, otp);
      onLogin(data);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={handleSubmit} style={styles.card}>
      <div style={styles.header}>
        <h2 style={styles.title}>CyberShield</h2>
        <p style={styles.sub}>Two-Factor Authentication</p>
      </div>
      <div style={styles.badgeRow}><DbStatusBadge /></div>
      {error && <p style={styles.error}>{error}</p>}
      <p style={{ color: '#94a3b8', fontSize: '0.9rem', margin: 0, textAlign: 'center' }}>
        OTP sent to <strong style={{ color: '#e2e8f0' }}>{maskedEmail}</strong>.
        {devOtp && <span style={{ color: '#fbbf24' }}><br/>Dev OTP: <strong>{devOtp}</strong></span>}
      </p>
      <label style={styles.label}>
        6-Digit OTP
        <input required maxLength={6} placeholder="000000"
          style={{ ...inp, textAlign: 'center', letterSpacing: '0.4em', fontSize: '1.3rem' }}
          value={otp} onChange={e => setOtp(e.target.value)} autoComplete="one-time-code" />
      </label>
      <button style={styles.btn} type="submit" disabled={busy}>
        {busy ? 'Verifying…' : 'Verify & Sign In'}
      </button>
    </form>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN LOGIN FORM
// ═══════════════════════════════════════════════════════════════════════════════
export default function LoginForm({ onLogin }) {
  const [view, setView]           = useState('login'); // 'login' | 'register' | '2fa'
  const [username, setUsername]   = useState('');
  const [password, setPassword]   = useState('');
  const [showPw, setShowPw]       = useState(false);
  const [error, setError]         = useState('');
  const [busy, setBusy]           = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  // 2FA state
  const [twoFaData, setTwoFaData] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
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
  if (view === '2fa' && twoFaData) return (
    <div style={styles.wrapper}>
      <TwoFaForm {...twoFaData} onLogin={onLogin} />
    </div>
  );

  return (
    <div style={styles.wrapper}>
      {showForgot && <ForgotFlow onClose={() => setShowForgot(false)} />}

      <form onSubmit={handleSubmit} style={styles.card}>
        <div style={styles.header}>
          <h2 style={styles.title}>CyberShield</h2>
          <p style={styles.sub}>Security Analytics — UET Lahore</p>
        </div>
        <div style={styles.badgeRow}><DbStatusBadge /></div>

        {error && <p style={styles.error}>{error}</p>}

        <label style={styles.label}>
          Username
          <input style={inp} value={username}
            onChange={e => setUsername(e.target.value)}
            autoComplete="username" required />
        </label>

        <label style={styles.label}>
          Password
          <div style={styles.pwWrapper}>
            <input type={showPw ? 'text' : 'password'}
              style={{ ...inp, paddingRight: '2.5rem', margin: 0 }}
              value={password} onChange={e => setPassword(e.target.value)}
              autoComplete="current-password" required />
            <button type="button" style={styles.eyeBtn}
              onClick={() => setShowPw(v => !v)}>
              {showPw ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </label>

        <div style={styles.forgotRow}>
          <button type="button" style={styles.forgotLink} onClick={() => setShowForgot(true)}>
            Forgot password?
          </button>
        </div>

        <button style={styles.btn} type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>

        <div style={styles.divider}>
          <span style={styles.dividerLine}/><span style={styles.dividerText}>or</span>
          <span style={styles.dividerLine}/>
        </div>

        <button type="button" style={styles.googleBtn}
          onClick={() => alert('Google Sign-In: wire up OAuth2 backend to enable.')}>
          <GoogleIcon /> Sign in with Google
        </button>

        <p style={{ textAlign: 'center', margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
          No account?{' '}
          <button type="button" style={styles.forgotLink} onClick={() => setView('register')}>
            Register
          </button>
        </p>
      </form>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = {
  wrapper:  { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a' },
  card:     { background: '#1e293b', borderRadius: 10, padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1rem', width: 340, boxShadow: '0 4px 32px #0009' },
  header:   { textAlign: 'center' },
  title:    { margin: 0, color: '#38bdf8', fontSize: '1.6rem' },
  sub:      { margin: '0.25rem 0 0', color: '#94a3b8', fontSize: '0.85rem' },
  badgeRow: { display: 'flex', justifyContent: 'center' },
  label:    { color: '#cbd5e1', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: 4 },
  pwWrapper:{ position: 'relative', display: 'flex', alignItems: 'center' },
  eyeBtn:   { position: 'absolute', right: 8, background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 2 },
  forgotRow:{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 },
  forgotLink:{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '0.82rem', cursor: 'pointer', padding: 0, textDecoration: 'underline' },
  btn:      { padding: '0.65rem', borderRadius: 4, border: 'none', background: '#38bdf8', color: '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: '1rem' },
  divider:  { display: 'flex', alignItems: 'center', gap: 8 },
  dividerLine:{ flex: 1, height: 1, background: '#334155' },
  dividerText:{ color: '#475569', fontSize: '0.8rem' },
  googleBtn:{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '0.6rem', borderRadius: 4, border: '1px solid #334155', background: '#0f172a', color: '#e2e8f0', cursor: 'pointer', fontSize: '0.95rem', fontWeight: 500 },
  error:    { color: '#f87171', margin: 0, fontSize: '0.875rem' },
};

// Modal styles
const S = {
  overlay: { position: 'fixed', inset: 0, background: '#000a', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  modal:   { background: '#1e293b', borderRadius: 10, padding: '2rem', width: 380, boxShadow: '0 8px 40px #0009', display: 'flex', flexDirection: 'column', gap: 16 },
  modalTitle: { margin: 0, color: '#38bdf8', fontSize: '1.2rem' },
  hint:    { margin: 0, color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5 },
  col:     { display: 'flex', flexDirection: 'column', gap: 12 },
  row:     { display: 'flex', gap: 8 },
  btn:     { flex: 1, padding: '0.6rem', borderRadius: 4, border: 'none', background: '#38bdf8', color: '#0f172a', fontWeight: 700, cursor: 'pointer', fontSize: '0.95rem' },
  cancelBtn: { flex: 1, padding: '0.6rem', borderRadius: 4, border: '1px solid #334155', background: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.95rem' },
  eyeBtn:  { position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' },
  error:   { color: '#f87171', margin: 0, fontSize: '0.875rem' },
};
