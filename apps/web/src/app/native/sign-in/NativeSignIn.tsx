'use client'

import { useState } from 'react'
import { MONTHS, birthYears, isAtLeast13 } from '@/features/account/lib/age'

interface Props {
  challenge: string
  /** Checked by the server page (nativeReturn): the app's scheme or a loopback port, never anywhere else. */
  appReturn: string
  state: string
  memberId: string | null
  initialMode?: 'sign-in' | 'create'
}

const WEAK_PASSWORD = 'That password is too common — try a longer one.'
const UNDER_13 = "Accounts are for visitors 13 and older, so we can't make one for you. You can keep exploring the museum as a guest!"
const FORGOT_SENT = 'If that email has an account, a reset link is on its way.'

export function NativeSignIn({ challenge, state, appReturn, memberId, initialMode = 'sign-in' }: Props) {
  const [member, setMember] = useState(memberId)
  const [mode, setMode] = useState(initialMode)
  const [authView, setAuthView] = useState<'credentials' | 'forgot'>('credentials')
  const [forgotSent, setForgotSent] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [news, setNews] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setNotice(null)

    if (mode === 'create') {
      if (birthMonth === '' || birthYear === '') {
        setError('Choose your birth month and year.')
        return
      }
      if (!isAtLeast13(Number(birthMonth), Number(birthYear))) {
        setNotice(UNDER_13)
        return
      }
    }

    setBusy(true)
    try {
      const res = await fetch(mode === 'create' ? '/api/me/sign-up' : '/api/me/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'create' ? { email, password, adult: true, news } : { email, password },
        ),
      })
      const body = (await res.json().catch(() => null)) as { id?: unknown; error?: unknown } | null
      if (res.ok && typeof body?.id === 'string') setMember(body.id)
      else if (res.status === 429) setError('Too many tries. Wait a little and try again.')
      else if (mode === 'create') {
        setError(
          body?.error === 'email_taken'
            ? 'That email already has an account. Sign in instead.'
            : body?.error === 'weak_password'
              ? WEAK_PASSWORD
              : body?.error === 'age'
                ? UNDER_13
                : 'Use a real email and a password of 8 to 72 characters.',
        )
      } else setError('That email and password do not match.')
    } catch {
      setError('Could not reach Tiny Museums. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function submitForgot(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await fetch('/api/me/password/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
    } catch {
      // The answer is the same whether the address exists or the network hiccups.
    } finally {
      setBusy(false)
      setForgotSent(true)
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

  function showSignIn() {
    setMode('sign-in')
    setAuthView('credentials')
    setForgotSent(false)
    setError(null)
    setNotice(null)
  }

  function showCreate() {
    setMode('create')
    setAuthView('credentials')
    setForgotSent(false)
    setError(null)
    setNotice(null)
  }

  return (
    <main style={{ maxWidth: 360, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22 }}>
        {authView === 'forgot'
          ? 'Reset your Tiny Museums password'
          : mode === 'create' && !member
            ? 'Create a Tiny Museums account'
            : 'Sign in to the Tiny Museums app'}
      </h1>
      {member ? (
        <>
          <p>You are signed in on this browser. Continue to sign the app in as you.</p>
          <button type="button" onClick={handOver} disabled={busy}>Continue in the app</button>
        </>
      ) : authView === 'forgot' ? (
        forgotSent ? (
          <>
            <p role="status">{FORGOT_SENT}</p>
            <button type="button" onClick={showSignIn}>Back to sign in</button>
          </>
        ) : (
          <form onSubmit={submitForgot}>
            <p>Enter the email you signed up with and we will send a reset link if it has an account.</p>
            <p>
              <label>Email<br /><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            </p>
            <button type="submit" disabled={busy}>Send reset link</button>
            <p>
              <button type="button" onClick={showSignIn}>Back to sign in</button>
            </p>
          </form>
        )
      ) : (
        <form onSubmit={submit}>
          <p>
            <label>Email<br /><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          </p>
          <p>
            <label>Password<br /><input type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          </p>
          {mode === 'sign-in' ? (
            <p>
              <button
                type="button"
                onClick={() => {
                  setAuthView('forgot')
                  setError(null)
                  setNotice(null)
                  setForgotSent(false)
                }}
              >
                Forgot password?
              </button>
            </p>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select aria-label="Birth month" required value={birthMonth} onChange={(e) => { setBirthMonth(e.target.value); if (notice === UNDER_13) setNotice(null) }} style={{ padding: 8 }}>
                  <option value="">Birth month</option>
                  {MONTHS.map((month, index) => (
                    <option key={month} value={index + 1}>{month}</option>
                  ))}
                </select>
                <select aria-label="Birth year" required value={birthYear} onChange={(e) => { setBirthYear(e.target.value); if (notice === UNDER_13) setNotice(null) }} style={{ padding: 8 }}>
                  <option value="">Birth year</option>
                  {birthYears().map((year) => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
              </div>
              <p>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} />
                  Email me museum news
                </label>
              </p>
              <p style={{ fontSize: 13 }}>By creating an account you agree to our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
              <p>Your email and the things you save here. Other visitors see your character and name while you are here; where you walk is not kept.</p>
            </>
          )}
          <button type="submit" disabled={busy}>{mode === 'create' ? 'Create account' : 'Sign in'}</button>
          <p>
            <button type="button" onClick={mode === 'create' ? showSignIn : showCreate}>
              {mode === 'create' ? 'Have an account? Sign in' : 'New here? Create account'}
            </button>
          </p>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </main>
  )
}
