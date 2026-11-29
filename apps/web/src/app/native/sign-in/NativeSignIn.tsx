'use client'

import { useState } from 'react'

interface Props {
  challenge: string
  /** Checked by the server page (nativeReturn): the app's scheme or a loopback port, never anywhere else. */
  appReturn: string
  state: string
  memberId: string | null
  initialMode?: 'sign-in' | 'create'
}

export function NativeSignIn({ challenge, state, appReturn, memberId, initialMode = 'sign-in' }: Props) {
  const [member, setMember] = useState(memberId)
  const [mode, setMode] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signIn(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(mode === 'create' ? '/api/me/sign-up' : '/api/me/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const body = (await res.json().catch(() => null)) as { id?: unknown; error?: unknown } | null
      if (res.ok && typeof body?.id === 'string') setMember(body.id)
      else if (res.status === 429) setError('Too many tries. Wait a little and try again.')
      else if (mode === 'create') {
        setError(body?.error === 'email_taken'
          ? 'That email already has an account. Sign in instead.'
          : 'Use a real email and a password of 8 to 72 characters.')
      } else setError('That email and password do not match.')
    } catch {
      setError('Could not reach Tiny Museums. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function handOver() {
    if (!member) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/me/native/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TM-Member': member },
        body: JSON.stringify({ challenge }),
      })
      const body = (await res.json().catch(() => null)) as { code?: unknown } | null
      if (!res.ok || typeof body?.code !== 'string') throw new Error(String(res.status))
      window.location.href = `${appReturn}?code=${encodeURIComponent(body.code)}&state=${encodeURIComponent(state)}`
    } catch {
      setError('Could not finish signing in. Go back to the app and try again.')
      setBusy(false)
    }
  }

  return (
    <main style={{ maxWidth: 360, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22 }}>{mode === 'create' && !member ? 'Create a Tiny Museums account' : 'Sign in to the Tiny Museums app'}</h1>
      {member ? (
        <>
          <p>You are signed in on this browser. Continue to sign the app in as you.</p>
          <button type="button" onClick={handOver} disabled={busy}>Continue in the app</button>
        </>
      ) : (
        <form onSubmit={signIn}>
          <p>
            <label>Email<br /><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          </p>
          <p>
            <label>Password<br /><input type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          </p>
          {mode === 'create' ? (
            <>
              <p>There is no password reset yet: if you forget it, this account cannot be recovered.</p>
              <p>Your email and the things you save here. Other visitors see your character and name while you are here; where you walk is not kept.</p>
            </>
          ) : null}
          <button type="submit" disabled={busy}>{mode === 'create' ? 'Create account' : 'Sign in'}</button>
          <p>
            <button type="button" onClick={() => { setMode(mode === 'create' ? 'sign-in' : 'create'); setError(null) }}>
              {mode === 'create' ? 'Have an account? Sign in' : 'New here? Create account'}
            </button>
          </p>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
