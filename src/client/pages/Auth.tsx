import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../state';

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <img src="/brand/crest-480.webp" alt="NMSU Sports Forum crest" className="auth-crest" width={150} height={143} />
        <h1 style={{ textAlign: 'center' }}>{title}</h1>
        {subtitle && <p className="muted small" style={{ textAlign: 'center', marginTop: 0 }}>{subtitle}</p>}
        {children}
        <p className="disclaimer">NMSU Sports Forum is an independent fan community. It is not affiliated with or endorsed by New Mexico State University.</p>
      </div>
    </div>
  );
}

function useSubmit(fn: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await fn(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return { error, busy, submit };
}

export function Login() {
  const { refresh, setupNeeded, site } = useApp();
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    await api('/auth/login', { body: { username, password } });
    await refresh();
    nav('/');
  });
  return (
    <AuthShell title="Welcome back, Aggie" subtitle="A private, invitation-only community for NM State fans.">
      {setupNeeded && <div className="note-box small" style={{ marginBottom: 12 }}>This forum hasn't been set up yet. The technical owner can <Link to="/setup">create the first administrator</Link>.</div>}
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="u">Username or email</label><input id="u" className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required /></div>
        <div className="field"><label htmlFor="p">Password</label><input id="p" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      {error && /appeal below/.test(error) && <AppealFromLogin username={username} password={password} />}
      <p className="small" style={{ textAlign: 'center' }}><Link to="/forgot">Forgot your password?</Link></p>
      {site.signupMode === 'open'
        ? <p className="small" style={{ textAlign: 'center' }}>New here? <Link to="/join"><strong>Join free</strong></Link></p>
        : <p className="small muted" style={{ textAlign: 'center' }}>New here? Membership is by invitation right now. Ask a member or administrator for an invite link.</p>}
      {site.publicRead && <p className="small" style={{ textAlign: 'center' }}><Link to="/">Look around first →</Link></p>}
    </AuthShell>
  );
}

export function Join() {
  const { token = '' } = useParams();
  const { refresh } = useApp();
  const nav = useNavigate();
  const [check, setCheck] = useState<{ valid: boolean; reason?: string | null; email: string | null } | null>(null);
  const [f, setF] = useState({ username: '', email: '', password: '', confirm: '', display_name: '' });
  useEffect(() => {
    api<{ valid: boolean; reason: string | null; email: string | null }>(`/auth/invite/${encodeURIComponent(token)}`).then((r) => { setCheck(r); if (r.email) setF((x) => ({ ...x, email: r.email! })); }).catch(() => setCheck({ valid: false, reason: 'offline', email: null }));
  }, [token]);
  const { error, busy, submit } = useSubmit(async () => {
    if (f.password !== f.confirm) throw new Error('Passwords do not match.');
    await api('/auth/register', { body: { token, username: f.username, email: f.email, password: f.password, display_name: f.display_name || undefined } });
    await refresh();
    nav('/settings?welcome=1');
  });
  if (!check) return <AuthShell title="Checking your invitation…"><div /></AuthShell>;
  if (!check.valid) {
    // Say exactly what's wrong, so a clipped link isn't mistaken for an expired one.
    const why: Record<string, [string, string]> = {
      used: ['Invitation already used', 'Each invitation link works for one person, and this one has been used. Ask whoever sent it for a new one.'],
      expired: ['Invitation expired', 'Invitations last 14 days, and this one has run out. Ask whoever sent it for a new one.'],
      revoked: ['Invitation cancelled', 'Whoever sent this invitation cancelled it. Ask them for a new one.'],
      not_found: ["We couldn't find this invitation", 'The link may have been cut off when it was sent. Ask the sender to send it again, or copy and paste the whole link.'],
      offline: ["Couldn't check your invitation", 'Check your internet connection and try again.'],
    };
    const [title, subtitle] = why[check.reason ?? 'not_found'] ?? why.not_found;
    return <AuthShell title={title} subtitle={subtitle}>{check.reason === 'offline' ? <button className="btn block" onClick={() => window.location.reload()}>Try again</button> : <Link className="btn block" to="/login">Go to sign in</Link>}</AuthShell>;
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <AuthShell title="You're invited!" subtitle="Create your NMSU Sports Forum account.">
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="un">Username</label><input id="un" className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={f.username} onChange={set('username')} required pattern="[A-Za-z0-9_]{3,24}" /><span className="hint">3–24 letters, numbers or underscores. This is how members will know you.</span></div>
        <div className="field"><label htmlFor="dn">Display name (optional)</label><input id="dn" className="input" value={f.display_name} onChange={set('display_name')} maxLength={60} /></div>
        <div className="field"><label htmlFor="em">Email</label><input id="em" className="input" type="email" autoComplete="email" value={f.email} onChange={set('email')} required readOnly={Boolean(check.email)} /><span className="hint">Private by default. Used only for password recovery.</span></div>
        <div className="field"><label htmlFor="pw">Password</label><input id="pw" className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} required minLength={10} /><span className="hint">At least 10 characters.</span></div>
        <div className="field"><label htmlFor="pc">Confirm password</label><input id="pc" className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} required /></div>
        {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'Creating account…' : 'Join NMSU Sports Forum'}</button>
      </form>
    </AuthShell>
  );
}

export function Setup() {
  const { refresh, setupNeeded } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ token: '', username: '', email: '', password: '' });
  const { error, busy, submit } = useSubmit(async () => {
    await api('/auth/setup', { body: f });
    await refresh();
    nav('/admin');
  });
  if (!setupNeeded) return <AuthShell title="Setup complete" subtitle="This forum already has an administrator."><Link className="btn block" to="/login">Go to sign in</Link></AuthShell>;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <AuthShell title="Create the first administrator" subtitle="One-time setup. Requires the setup token configured by the technical owner.">
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="tk">Setup token</label><input id="tk" className="input" type="password" value={f.token} onChange={set('token')} required /></div>
        <div className="field"><label htmlFor="su">Username</label><input id="su" className="input" value={f.username} onChange={set('username')} required /></div>
        <div className="field"><label htmlFor="se">Email</label><input id="se" className="input" type="email" value={f.email} onChange={set('email')} required /></div>
        <div className="field"><label htmlFor="sp">Password</label><input id="sp" className="input" type="password" value={f.password} onChange={set('password')} required minLength={10} /></div>
        {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
        <button className="btn block" disabled={busy}>Create administrator</button>
      </form>
    </AuthShell>
  );
}

export function Forgot() {
  const { emailEnabled } = useApp();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { error, busy, submit } = useSubmit(async () => {
    await api('/auth/forgot', { body: { email } });
    setSent(true);
  });
  return (
    <AuthShell title="Reset your password">
      {!emailEnabled ? (
        <SigninHelp />
      ) : sent ? (
        <div className="note-box small">If that email belongs to a member, a reset link is on its way. It expires in one hour.</div>
      ) : (
        <form onSubmit={submit}>
          <div className="field"><label htmlFor="fe">Your email</label><input id="fe" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
          <button className="btn block" disabled={busy}>Send reset link</button>
        </form>
      )}
      {emailEnabled && <details className="small" style={{ marginTop: 12 }}><summary>Not getting the email?</summary><SigninHelp /></details>}
      <p className="small" style={{ textAlign: 'center' }}><Link to="/login">Back to sign in</Link></p>
    </AuthShell>
  );
}

/** Locked out: ask the admins for a reset link. They check it's you and send the link to the contact you leave. */
function SigninHelp() {
  const [f, setF] = useState({ username: '', contact: '', note: '' });
  const [sent, setSent] = useState(false);
  const { error, busy, submit } = useSubmit(async () => {
    await api('/auth/help', { body: { username: f.username, contact: f.contact, note: f.note || null } });
    setSent(true);
  });
  if (sent) return <div className="note-box small">Thanks! The admins have your request. One of them will check it's you and send a reset link to the phone number or email you gave.</div>;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={submit}>
      <p className="small muted" style={{ marginTop: 0 }}>Locked out? Send a request to the forum's admins. They'll send you a link to choose a new password.</p>
      <div className="field"><label htmlFor="hu">Your username</label><input id="hu" className="input" autoComplete="username" value={f.username} onChange={set('username')} required /></div>
      <div className="field"><label htmlFor="hc">How can we reach you?</label><input id="hc" className="input" value={f.contact} onChange={set('contact')} required placeholder="Phone number or email" />
        <span className="hint">Only the admins see this, and it's deleted once you're back in.</span></div>
      <div className="field"><label htmlFor="hn">Anything else? <span className="muted">(optional)</span></label><input id="hn" className="input" value={f.note} onChange={set('note')} placeholder="e.g. I'm Pojo from the group text" /></div>
      {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
      <button className="btn block" disabled={busy}>{busy ? 'Sending…' : 'Send to the admins'}</button>
    </form>
  );
}

export function Reset() {
  const { token = '' } = useParams();
  const { refresh } = useApp();
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    if (password !== confirm) throw new Error('Passwords do not match.');
    await api('/auth/reset', { body: { token, password } });
    await refresh();
    nav('/');
  });
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="np">New password</label><input id="np" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} /></div>
        <div className="field"><label htmlFor="nc">Confirm</label><input id="nc" className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></div>
        {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
        <button className="btn block" disabled={busy}>Save password and sign in</button>
      </form>
    </AuthShell>
  );
}

declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string; reset: (id?: string) => void } }
}

/** Cloudflare Turnstile "verify you're human" box (free; shown only when a site key is configured). */
function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    const render = () => { if (!cancelled && box.current && window.turnstile) window.turnstile.render(box.current, { sitekey: siteKey, callback: onToken, theme: 'auto' }); };
    if (window.turnstile) render();
    else {
      const sc = document.createElement('script');
      sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
      sc.async = true;
      sc.onload = render;
      document.head.appendChild(sc);
    }
    return () => { cancelled = true; };
  }, [siteKey, onToken]);
  return <div ref={box} style={{ margin: '4px 0 14px' }} />;
}

export function SignUp() {
  const { refresh, site } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ username: '', email: '', password: '', confirm: '', display_name: '' });
  const [captcha, setCaptcha] = useState('');
  const { error, busy, submit } = useSubmit(async () => {
    if (f.password !== f.confirm) throw new Error('Passwords do not match.');
    const r = await api<{ verifyEmail: boolean }>('/auth/register', { body: { username: f.username, email: f.email, password: f.password, display_name: f.display_name || undefined, turnstile: captcha || undefined } });
    await refresh();
    nav(r.verifyEmail ? '/settings?welcome=1&verify=1' : '/settings?welcome=1');
  });
  if (site.signupMode !== 'open') {
    return <AuthShell title="Join by invitation" subtitle="Sign-up is by invitation right now. Ask a member or administrator for an invite link."><Link className="btn block" to="/login">Sign in</Link></AuthShell>;
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <AuthShell title="Join NMSU Sports Forum" subtitle="Free, no ads. The Aggie fan community, built for your phone.">
      <form onSubmit={submit}>
        <div className="field"><label htmlFor="un">Username</label><input id="un" className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={f.username} onChange={set('username')} required pattern="[A-Za-z0-9_]{3,24}" /><span className="hint">3–24 letters, numbers or underscores. Your old Aggie Alert moniker works great.</span></div>
        <div className="field"><label htmlFor="dn">Display name (optional)</label><input id="dn" className="input" value={f.display_name} onChange={set('display_name')} maxLength={60} /></div>
        <div className="field"><label htmlFor="em">Email</label><input id="em" className="input" type="email" autoComplete="email" value={f.email} onChange={set('email')} required /><span className="hint">Private. Used to confirm your account and reset your password.</span></div>
        <div className="field"><label htmlFor="pw">Password</label><input id="pw" className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} required minLength={10} /><span className="hint">At least 10 characters.</span></div>
        <div className="field"><label htmlFor="pc">Confirm password</label><input id="pc" className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} required /></div>
        {site.turnstileSiteKey && <Turnstile siteKey={site.turnstileSiteKey} onToken={setCaptcha} />}
        <p className="tiny muted">Be respectful. Trolling gets flagged by members and hidden quickly. Your first post is reviewed by an admin.</p>
        {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
        <button className="btn block" disabled={busy || Boolean(site.turnstileSiteKey && !captcha)}>{busy ? 'Creating account…' : 'Join free'}</button>
      </form>
      <p className="small" style={{ textAlign: 'center' }}>Already a member? <Link to="/login">Sign in</Link></p>
    </AuthShell>
  );
}

export function Verify() {
  const { token = '' } = useParams();
  const { refresh } = useApp();
  const [state, setState] = useState<'working' | 'ok' | 'bad'>('working');
  useEffect(() => {
    api('/auth/verify', { body: { token } }).then(() => { setState('ok'); refresh(); }).catch(() => setState('bad'));
  }, [token, refresh]);
  return (
    <AuthShell title={state === 'ok' ? 'Email confirmed' : state === 'bad' ? 'Link expired' : 'Confirming…'}
      subtitle={state === 'ok' ? "You're all set. Jump into the conversation." : state === 'bad' ? 'This confirmation link is invalid or expired. Sign in and ask for a new one in Settings.' : undefined}>
      <Link className="btn block" to="/">Go to the forum</Link>
    </AuthShell>
  );
}

function AppealFromLogin({ username, password }: { username: string; password: string }) {
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const { error, busy, submit } = useSubmit(async () => {
    await api('/auth/appeal', { body: { username, password, message } });
    setSent(true);
  });
  if (sent) return <div className="note-box small" style={{ marginTop: 12 }}>Your appeal was sent. A moderator who wasn't involved in the decision will review it, and you'll get an email (if email is set up) with the outcome.</div>;
  return (
    <form onSubmit={submit} style={{ marginTop: 14 }}>
      <div className="field"><label htmlFor="appeal">Appeal this decision</label><textarea id="appeal" className="textarea" style={{ minHeight: 90 }} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Explain why you think this should be reconsidered." required minLength={10} /></div>
      <span className="hint">Appeals are reviewed by a moderator who didn't make the original decision.</span>
      {error && <div className="error-box" style={{ margin: '8px 0' }}>{error}</div>}
      <button className="btn secondary block" style={{ marginTop: 8 }} disabled={busy || message.trim().length < 10}>Send appeal</button>
    </form>
  );
}
