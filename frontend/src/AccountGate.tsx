import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AccountContext, StorageScopeContext, type Account } from './accountContext'
import { accountRequest, setCsrf } from './authClient'

export default function AccountGate({children}: {children: ReactNode}) {
  const [user, setUser] = useState<Account | null>(null)
  const [checking, setChecking] = useState(true)
  const [register, setRegister] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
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
    event.preventDefault(); setBusy(true); setError('')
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
    finally { setBusy(false); setPassword('') }
  }
  async function logout() {
    setError('')
    try { await accountRequest('logout', {}); setCsrf(''); setUser(null) }
    catch { setError('Sign out failed. Check the backend and try again.') }
  }
  if (checking) return <main className="panel"><p>Checking your session...</p></main>
  if (user) return <AccountContext.Provider value={{user, logout}}><StorageScopeContext.Provider value={`account.${user.id}.`}><div key={user.id}><div className="panel" style={{padding: '12px 24px'}}><span>Signed in as {user.username} </span><button onClick={() => void logout()}>Sign out</button>{error && <p role="alert">{error}</p>}</div>{children}</div></StorageScopeContext.Provider></AccountContext.Provider>
  return <main className="panel" style={{maxWidth: 560, margin: '60px auto', padding: 32}}>
    <h1>CodeCircuit.AI</h1><h2>{register ? 'Create your account' : 'Sign in'}</h2>
    <p>Your saved projects and browser drafts are separated by account on this installation.</p>
    <form onSubmit={submit}>
      <label>Username<input required pattern="[a-zA-Z0-9_]{3,32}" minLength={3} maxLength={32} autoComplete="username" value={username} onChange={e => setUsername(e.target.value)} /></label>
      <label>Password<input required type="password" minLength={12} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
      <p>Use 3-32 letters, digits or underscores for your username and 12-128 characters for your password.</p>
      <label><input type="checkbox" checked={copyLegacy} onChange={e => setCopyLegacy(e.target.checked)} /> Copy earlier local drafts and chats into this account on this browser. Only select this for your own earlier work.</label>
      <p>Existing database projects are preserved separately until assigned to an account.</p>
      <button disabled={busy}>{busy ? 'Please wait...' : register ? 'Create account' : 'Sign in'}</button>
    </form><button disabled={busy} onClick={() => {setRegister(!register); setError('')}}>{register ? 'Already have an account? Sign in' : 'Create an account'}</button>
    {error && <p role="alert">{error}</p>}
  </main>
}
