'use client'

import { useState } from 'react'

interface Props {
  challenge: string
  /** Checked by the server page (nativeReturn): the app's scheme or a loopback port, never anywhere else. */
  appReturn: string
  state: string
  memberId: string | null
}

export function NativeSignIn({ challenge, state, appReturn, memberId }: Props) {
  const [member, setMember] = useState(memberId)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signIn(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/me/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const body = (await res.json().catch(() => null)) as { id?: unknown } | null
      if (res.ok && typeof body?.id === 'string') setMember(body.id)
      else setError(res.status === 429 ? 'Too many tries. Wait a little and try again.' : 'That email and password do not match.')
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
      <h1 style={{ fontSize: 22 }}>Sign in to the Tiny Museums app</h1>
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
            <label>Password<br /><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          </p>
          <button type="submit" disabled={busy}>Sign in</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
