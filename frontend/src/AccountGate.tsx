import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AccountContext, StorageScopeContext, type Account } from './accountContext'
import { accountRequest, setCsrf } from './authClient'
import './auth.css'

function AuthIcon({name}: {name: 'user' | 'lock' | 'eye' | 'hidden' | 'arrow' | 'shield'}) {
  const paths = {
    user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    hidden: <><path d="m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a19 19 0 0 1-3.3 4.3M6.2 6.2A22 22 0 0 0 2 12s3.5 7 10 7a12 12 0 0 0 5-1.1M10 10a3 3 0 0 0 4 4" /></>,
    arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
    shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" /><path d="m8 12 3 3 5-6" /></>,
  }
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export default function AccountGate({children}: {children: ReactNode}) {
  const [user, setUser] = useState<Account | null>(null)
  const [checking, setChecking] = useState(true)
  const [register, setRegister] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [copyLegacy, setCopyLegacy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const data = await accountRequest('session')
        if (active) { setCsrf(data.csrf_token, data.user.id); setUser(data.user) }
      } catch { if (active) { setCsrf(''); setUser(null) } }
      finally { if (active) setChecking(false) }
    }
    void check()
    window.addEventListener('focus', check)
    window.addEventListener('codecircuit-session-expired', check)
    return () => { active = false; window.removeEventListener('focus', check); window.removeEventListener('codecircuit-session-expired', check) }
  }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (register && password !== confirmation) { setError('Your passwords do not match. Please try again.'); return }
    setBusy(true); setError('')
    try {
      const data = await accountRequest(register ? 'register' : 'login', {username, password})
      setCsrf(data.csrf_token, data.user.id)
      if (copyLegacy) {
        try {
          const keys = Object.keys(localStorage).filter(key => key.startsWith('localcodeai.') || key.startsWith('codecircuit.'))
          for (const key of keys) {
            const target = `account.${data.user.id}.${key}`
            const value = localStorage.getItem(key)
            if (value !== null && localStorage.getItem(target) === null) localStorage.setItem(target, value)
          }
        } catch { setError('Signed in, but earlier drafts could not all be copied. Original drafts remain preserved.') }
      }
      setUser(data.user)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Sign in failed.') }
    finally { setBusy(false); setPassword(''); setConfirmation(''); setShowPassword(false) }
  }
  async function logout() {
    setError('')
    try { await accountRequest('logout', {}); setCsrf(''); setUser(null) }
    catch { setError('Sign out failed. Check the backend and try again.') }
  }
  function changeMode(next: boolean) {
    setRegister(next)
    setError('')
    setPassword('')
    setConfirmation('')
    setShowPassword(false)
  }
  if (checking) return <main className="auth-loading" aria-live="polite"><span className="auth-logo-mark" aria-hidden="true">C</span><span className="auth-spinner" aria-hidden="true" /><p>Opening your workspace...</p></main>
  if (user) return <AccountContext.Provider value={{user, logout}}><StorageScopeContext.Provider value={`account.${user.id}.`}><div key={user.id}><div className="account-bar"><span className="account-identity"><span className="account-avatar" aria-hidden="true">{user.username.charAt(0).toUpperCase()}</span>{user.username}<span className="account-role">{user.role === 'admin' ? 'Administrator' : 'Your workspace'}</span></span><button type="button" onClick={() => void logout()}>Sign out</button>{error && <p role="alert">{error}</p>}</div>{children}</div></StorageScopeContext.Provider></AccountContext.Provider>
  return <main className="auth-page">
    <header className="auth-header">
      <a className="auth-brand" href="/" aria-label="CodeCircuit.AI home"><span className="auth-logo-mark" aria-hidden="true">C</span><span>CodeCircuit<span className="auth-brand-accent">.AI</span></span></a>
      <div className="auth-header-action"><span>{register ? 'Already a member?' : 'New to CodeCircuit?'}</span><button type="button" disabled={busy} onClick={() => changeMode(!register)}>{register ? 'Sign in' : 'Join the workspace'}<AuthIcon name="arrow" /></button></div>
    </header>
    <div className="auth-layout">
      <section className="auth-story" aria-labelledby="auth-story-title">
        <div className="auth-story-grid" aria-hidden="true" />
        <div className="auth-story-content">
          <div className="auth-eyebrow"><span /> A SPACE FOR YOUR NEXT IDEA</div>
          <h1 id="auth-story-title">Less friction.<br />More <span>possibility.</span></h1>
          <p className="auth-story-description">A little help with the thinking.<br />A lot more room for the building.</p>
          <div className="auth-workspace-preview" aria-hidden="true">
            <div className="auth-preview-top"><span className="auth-window-dots"><i /><i /><i /></span><span>your next project</span><span className="auth-preview-language">Python</span></div>
            <div className="auth-preview-code"><div><span>01</span><code><b>def</b> create_something():</code></div><div><span>02</span><code>    idea = <em>"something great"</em></code></div><div><span>03</span><code>    <b>return</b> bring_to_life(idea)</code></div><div><span>04</span><code> </code></div><div><span>05</span><code>create_something()<i className="auth-code-caret" /></code></div></div>
            <div className="auth-preview-bottom"><span className="auth-preview-spark">✦</span><span>Your ideas. Your space to build.</span><span className="auth-preview-status"><i /> Ready</span></div>
          </div>
          <div className="auth-tool-list"><span>Write</span><i /><span>Run</span><i /><span>Review</span><i /><span>Explore</span></div>
        </div>
        <div className="auth-story-footer"><span className="auth-story-monogram" aria-hidden="true">⌘</span><p>From the first line<br /><strong>to the next big thing.</strong></p><span className="auth-story-orbit" aria-hidden="true">↗</span></div>
      </section>
      <section className="auth-form-area" aria-labelledby="auth-form-title">
        <div className="auth-form-card">
          <div className="auth-mode-switch" aria-label="Account options"><button type="button" aria-pressed={!register} disabled={busy} onClick={() => changeMode(false)}>Sign in</button><button type="button" aria-pressed={register} disabled={busy} onClick={() => changeMode(true)}>Create account</button></div>
          <div className="auth-form-heading"><span className="auth-form-kicker">YOUR WORKSPACE, WAITING FOR YOU</span><h2 id="auth-form-title">{register ? 'Make room for your ideas.' : 'Good to see you again.'}</h2><p>{register ? 'Create an account and start making things happen.' : 'Sign in to pick up where inspiration left off.'}</p></div>
          {error && <div className="auth-error" role="alert">{error}</div>}
          <form className="auth-form" onSubmit={submit} aria-busy={busy}>
            <div className="auth-field"><label htmlFor="auth-username">Username</label><div className="auth-input-wrap"><AuthIcon name="user" /><input id="auth-username" name="username" required pattern="[a-zA-Z0-9_]{3,32}" minLength={3} maxLength={32} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Your username" value={username} disabled={busy} aria-describedby={register ? 'auth-username-help' : undefined} onChange={e => setUsername(e.target.value)} /></div>{register && <p id="auth-username-help" className="auth-field-help">3–32 letters, numbers, or underscores.</p>}</div>
            <div className="auth-field"><label htmlFor="auth-password">Password</label><div className="auth-input-wrap"><AuthIcon name="lock" /><input id="auth-password" name="password" required type={showPassword ? 'text' : 'password'} minLength={12} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} placeholder={register ? 'Create a strong password' : 'Enter your password'} value={password} disabled={busy} aria-describedby={register ? 'auth-password-help' : undefined} onChange={e => setPassword(e.target.value)} /><button className="auth-password-toggle" type="button" disabled={busy} onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><AuthIcon name={showPassword ? 'hidden' : 'eye'} /></button></div>{register && <p id="auth-password-help" className="auth-field-help">At least 12 characters. Make it something only you know.</p>}</div>
            {register && <div className="auth-field"><label htmlFor="auth-confirmation">Confirm password</label><div className="auth-input-wrap"><AuthIcon name="lock" /><input id="auth-confirmation" name="confirmation" type={showPassword ? 'text' : 'password'} required minLength={12} maxLength={128} autoComplete="new-password" placeholder="One more time" value={confirmation} disabled={busy} onChange={e => setConfirmation(e.target.value)} /></div></div>}
            <details className="auth-draft-options"><summary>Bringing earlier work with you?</summary><label htmlFor="auth-copy-drafts"><input id="auth-copy-drafts" type="checkbox" checked={copyLegacy} disabled={busy} onChange={e => setCopyLegacy(e.target.checked)} /><span>Copy my earlier drafts and chats from this browser.<small>Choose this only for your own work. Existing saved projects stay preserved separately.</small></span></label></details>
            <button className="auth-submit" disabled={busy} type="submit">{busy ? <><span className="auth-spinner" />Please wait...</> : <>{register ? 'Create my account' : 'Sign in to your workspace'}<AuthIcon name="arrow" /></>}</button>
          </form>
          <p className="auth-form-switch">{register ? 'Already have an account?' : 'First time here?'} <button type="button" disabled={busy} onClick={() => changeMode(!register)}>{register ? 'Sign in' : 'Create an account'}</button></p>
          <div className="auth-privacy-note"><AuthIcon name="shield" /><span>Your projects and drafts, in your own account.</span></div>
        </div>
      </section>
    </div>
    <footer className="auth-page-footer"><span>CodeCircuit.AI</span><span>A little curiosity goes a long way.</span></footer>
  </main>
}
