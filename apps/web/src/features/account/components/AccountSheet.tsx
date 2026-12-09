'use client'

import { useModalFocus } from '@/shared/hooks/useModalFocus'
import { useEscapeKey } from '@/shared/hooks/useEscapeKey'
import { useEffect, useRef, useState } from 'react'
import { useMember } from '@/shared/lib/slots'
import type { AccountMode as Mode } from '@/features/account/lib/account'
import { MONTHS, birthYears, isAtLeast13 } from '@/features/account/lib/age'
import { useVisitorName, type NameError } from '@/features/presence/lib/useVisitorName'
import WalkAlone from '@/features/presence/components/WalkAlone'
import Purse from '@/features/economy/components/Purse'
import { useSound } from '@/features/sound/components/SoundProvider'
import styles from './AccountSheet.module.css'

type View = 'menu' | 'name' | 'password' | 'delete' | 'email'
type AuthView = 'credentials' | 'forgot'

type Pending = { action: 'sign-out' } | { action: 'delete'; password: string }

const FAILED = "Couldn't do that — try again in a moment."
const PASSWORD_FAILED =
  "That didn't work — check the current password, and try a new one of 8–72 characters that isn't easy to guess."
const DELETE_FAILED = "That password doesn't match."
const WEAK_PASSWORD = 'That password is too common — try a longer one.'
const UNDER_13 = "Accounts are for visitors 13 and older, so we can't make one for you. You can keep exploring the museum as a guest!"
const FORGOT_SENT = 'If that email has an account, a reset link is on its way.'
const NEWS_UNAVAILABLE = "Museum news emails aren't available yet."
const NAME_ERRORS: Record<NameError, string> = {
  length: 'Use 2–20 characters.',
  characters: 'Use letters, numbers, spaces and \' - . _ only.',
  contact: 'Names can\'t hold web addresses or phone numbers.',
  reserved: 'That name is kept for the museum — try another.',
  blocked: 'That name isn\'t allowed — try another.',
  failed: FAILED,
}
const DIRTY_WARNING = "Some of your saved things haven't reached the server yet — continuing would lose them."

export default function AccountSheet({
  onClose,
  initialMode = 'sign-in',
}: {
  onClose: () => void
  initialMode?: Mode
}) {
  const dialogRef = useModalFocus()
  const { play } = useSound()
  const { member, refreshMember, signUp, signIn, changePassword, signOut, deleteAccount } = useMember()
  const [mode, setMode] = useState<Mode>(initialMode)
  const [authView, setAuthView] = useState<AuthView>('credentials')
  const [forgotSent, setForgotSent] = useState(false)
  const [view, setView] = useState<View>('menu')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [news, setNews] = useState(false)
  const [newsOn, setNewsOn] = useState<boolean | null>(null)
  const [newsBusy, setNewsBusy] = useState(false)
  const [resendBusy, setResendBusy] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const visitorName = useVisitorName()
  const [nameDraft, setNameDraft] = useState('')
  const emailRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    emailRef.current?.focus()
  }, [onClose])

  useEscapeKey(onClose)

  useEffect(() => {
    if (member !== null) void refreshMember()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hadMember = useRef(member !== null)
  useEffect(() => {
    const signedOut = hadMember.current && member === null
    hadMember.current = member !== null
    if (signedOut) {
      setMode('sign-in')
      setAuthView('credentials')
      setForgotSent(false)
      setView('menu')
      setPending(null)
      setError(null)
      setNotice(null)
      setNewsOn(null)
    }
  }, [member])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setNotice(null)

    if (mode === 'create') {
      if (birthMonth === '' || birthYear === '') {
        play('error')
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
      if (mode === 'create') {
        const result = await signUp(email, password, { adult: true, news })
        if (result === null) {
          setPassword('')
          play('confirm')
        } else {
          play('error')
          setError(
            result === 'email_taken'
              ? 'That email already has an account — sign in instead.'
              : result === 'weak_password'
                ? WEAK_PASSWORD
                : result === 'age'
                  ? UNDER_13
                  : 'Use a real email and a password of 8–72 characters.',
          )
        }
      } else {
        const ok = await signIn(email, password)
        if (ok) {
          setPassword('')
          play('confirm')
        } else {
          play('error')
          setError("That email and password don't match.")
        }
      }
    } catch {
      play('error')
      setError(FAILED)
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
      setNotice(FORGOT_SENT)
    }
  }

  async function resendVerification() {
    const currentMember = member
    if (!currentMember) return
    setResendBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/me/verify/resend', {
        method: 'POST',
        headers: { 'X-TM-Member': currentMember.id },
      })
      if (res.status === 204) {
        setNotice('Sent — check your inbox.')
        play('confirm')
      } else if (res.status === 429) {
        play('error')
        setError('Try again in a bit.')
      } else if (res.status === 409) {
        await refreshMember()
        setNotice('Your email is confirmed.')
        play('confirm')
      } else {
        play('error')
        setError(FAILED)
      }
    } catch {
      play('error')
      setError(FAILED)
    } finally {
      setResendBusy(false)
    }
  }

  async function toggleNews(on: boolean) {
    const currentMember = member
    if (!currentMember) return
    setNewsBusy(true)
    setError(null)
    setNotice(null)
    setNewsOn(on)
    try {
      const res = await fetch('/api/me/news', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-TM-Member': currentMember.id },
        body: JSON.stringify({ on }),
      })
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as { news?: unknown } | null
        setNewsOn(typeof body?.news === 'boolean' ? body.news : on)
        await refreshMember()
        setNotice(on ? 'Museum news emails are on.' : 'Museum news emails are off.')
        play('confirm')
      } else if (res.status === 409) {
        setNewsOn(null)
        play('error')
        setError('Confirm your email first.')
      } else if (res.status === 404) {
        setNewsOn(null)
        setNotice(NEWS_UNAVAILABLE)
      } else {
        setNewsOn(null)
        play('error')
        setError(FAILED)
      }
    } catch {
      setNewsOn(null)
      play('error')
      setError(FAILED)
    } finally {
      setNewsBusy(false)
    }
  }

  async function submitEmail(event: React.FormEvent) {
    event.preventDefault()
    const currentMember = member
    if (!currentMember) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/me/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TM-Member': currentMember.id },
        body: JSON.stringify({ email: newEmail, password: emailPassword }),
      })
      if (res.status === 202) {
        setView('menu')
        setNewEmail('')
        setEmailPassword('')
        setNotice('Check your new inbox to confirm the change.')
        play('confirm')
      } else if (res.status === 409) {
        play('error')
        setError('That email already has an account.')
      } else if (res.status === 400) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null
        play('error')
        setError(body?.error === 'bad_credentials' ? "That password doesn't match." : 'Use a real email.')
      } else {
        play('error')
        setError(FAILED)
      }
    } catch {
      play('error')
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const ok = await changePassword(current, next)
      if (ok) {
        setView('menu')
        setCurrent('')
        setNext('')
        setNotice('Password changed.')
        play('confirm')
      } else {
        play('error')
        setError(PASSWORD_FAILED)
      }
    } catch {
      play('error')
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function runName(change: () => Promise<NameError | null>) {
    setBusy(true)
    setError(null)
    try {
      const failed = await change()
      if (failed) {
        play('error')
        setError(NAME_ERRORS[failed])
      } else {
        setView('menu')
        setNotice('Name saved.')
        play('confirm')
      }
    } finally {
      setBusy(false)
    }
  }

  function submitName(event: React.FormEvent) {
    event.preventDefault()
    void runName(() => visitorName.choose(nameDraft))
  }

  async function doSignOut(force: boolean) {
    setBusy(true)
    setError(null)
    try {
      const result = await signOut({ force })
      if (result === 'dirty') setPending({ action: 'sign-out' })
      else play('confirm')
    } catch {
      play('error')
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function runDelete(passwordValue: string, force: boolean) {
    setBusy(true)
    setError(null)
    try {
      const result = await deleteAccount(passwordValue, { force })
      if (result === 'dirty') {
        setPending({ action: 'delete', password: passwordValue })
      } else if (result === true) {
        setDeletePassword('')
        play('confirm')
      } else {
        play('error')
        setError(DELETE_FAILED)
      }
    } catch {
      play('error')
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  function submitDelete(event: React.FormEvent) {
    event.preventDefault()
    void runDelete(deletePassword, false)
  }

  function continueAnyway() {
    const p = pending
    if (p === null) return
    setPending(null)
    setError(null)
    if (p.action === 'sign-out') void doSignOut(true)
    else void runDelete(p.password, true)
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

  function showForgot() {
    setAuthView('forgot')
    setError(null)
    setNotice(null)
    setForgotSent(false)
  }

  const checkedNews = newsOn ?? member?.news ?? false

  return (
    <div ref={dialogRef} className="bug-report" role="dialog" aria-modal="true" aria-labelledby="account-title">
      <button type="button" className="bug-report-scrim" onClick={onClose} aria-label="Close" />

      {member === null ? (
        <div className="bug-report-card">
          <h2 id="account-title" className="script bug-report-title">
            {authView === 'forgot' ? 'Reset password' : mode === 'create' ? 'Create account' : 'Sign in'}
          </h2>

          {authView === 'forgot' ? (
            forgotSent ? (
              <>
                <p className="bug-report-note" role="status">
                  {FORGOT_SENT}
                </p>
                <div className="bug-report-actions">
                  <button type="button" className="button" onClick={showSignIn} data-sound>
                    Back to sign in
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={submitForgot}>
                <p className="bug-report-note">
                  Enter the email you signed up with and we&apos;ll send a reset link if it has an
                  account.
                </p>
                <input
                  ref={emailRef}
                  className="bug-report-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email"
                  autoComplete="email"
                  aria-label="Email"
                  required
                />
                <div className="bug-report-actions">
                  <button
                    type="button"
                    className="button quiet"
                    disabled={busy}
                    onClick={showSignIn}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="button" disabled={busy} data-sound>
                    Send reset link
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={submit}>
              {visitorName.name ? (
                <p className="bug-report-note">
                  In the museum you&apos;re <strong>{visitorName.name}</strong>. With an account you can
                  choose your own name.
                </p>
              ) : null}
              {mode === 'sign-in' ? <WalkAlone /> : null}

              <input
                ref={emailRef}
                className="bug-report-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                autoComplete="email"
                aria-label="Email"
                required
              />
              <input
                className="bug-report-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                aria-label="Password"
                required
              />

              {mode === 'sign-in' ? (
                <button type="button" className={styles.forgot} onClick={showForgot}>
                  Forgot password?
                </button>
              ) : (
                <>
                  <div className={styles.ageRow}>
                    <select
                      className={styles.select}
                      value={birthMonth}
                      onChange={(e) => {
                        setBirthMonth(e.target.value)
                        if (notice === UNDER_13) setNotice(null)
                      }}
                      aria-label="Birth month"
                      required
                    >
                      <option value="">Birth month</option>
                      {MONTHS.map((month, index) => (
                        <option key={month} value={index + 1}>
                          {month}
                        </option>
                      ))}
                    </select>
                    <select
                      className={styles.select}
                      value={birthYear}
                      onChange={(e) => {
                        setBirthYear(e.target.value)
                        if (notice === UNDER_13) setNotice(null)
                      }}
                      aria-label="Birth year"
                      required
                    >
                      <option value="">Birth year</option>
                      {birthYears().map((year) => (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={news}
                      onChange={(e) => setNews(e.target.checked)}
                    />
                    Email me museum news
                  </label>

                  <p className={styles.legal}>
                    By creating an account you agree to our <a href="/terms">Terms</a> and{' '}
                    <a href="/privacy">Privacy Policy</a>.
                  </p>
                  <p className="bug-report-note">
                    Your email and the things you save here. Other visitors see your character and name
                    while you&apos;re here; where you walk isn&apos;t kept.
                  </p>
                </>
              )}

              {error ? (
                <p className="bug-report-error" role="alert">
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p className={notice === UNDER_13 ? styles.guest : 'bug-report-note'} role="status">
                  {notice}
                </p>
              ) : null}

              <div className="bug-report-actions">
                <button type="button" className="button quiet" onClick={onClose} data-sound>
                  {notice === UNDER_13 ? 'Keep exploring' : 'Close'}
                </button>
                <button type="submit" className="button" disabled={busy || notice === UNDER_13} data-sound>
                  {mode === 'create' ? 'Create account' : 'Sign in'}
                </button>
              </div>

              <button
                type="button"
                className="account-switch"
                onClick={mode === 'create' ? showSignIn : showCreate}
              >
                {mode === 'create' ? 'Have an account? Sign in' : 'New here? Create account'}
              </button>
            </form>
          )}
        </div>
      ) : pending !== null ? (
        <div className="bug-report-card">
          <h2 id="account-title" className="script bug-report-title">
            Not saved yet
          </h2>
          <p className="bug-report-note">{DIRTY_WARNING}</p>
          <div className="bug-report-actions">
            <button
              type="button"
              className="button quiet"
              disabled={busy}
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
            <button type="button" className="button" disabled={busy} onClick={continueAnyway} data-sound>
              Continue anyway
            </button>
          </div>
        </div>
      ) : (
        <div className="bug-report-card">
          <h2 id="account-title" className="script bug-report-title">
            Your account
          </h2>

          {member.email !== '' ? <p className="account-email">{member.email}</p> : null}
          {!member.emailVerified ? (
            <div className={styles.verify}>
              <p className="bug-report-note">
                <strong>Confirm your email</strong> to get password resets and museum news.
              </p>
              <button
                type="button"
                className={styles.verifyButton}
                disabled={resendBusy}
                onClick={() => void resendVerification()}
              >
                {resendBusy ? 'Sending…' : 'Send again'}
              </button>
            </div>
          ) : null}
          <Purse />
          {visitorName.name ? (
            <p className="bug-report-note">
              In the museum you&apos;re <strong>{visitorName.name}</strong>.
            </p>
          ) : null}
          {view === 'menu' ? <WalkAlone /> : null}
          {notice ? (
            <p className="bug-report-note" role="status">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p className="bug-report-error" role="alert">
              {error}
            </p>
          ) : null}

          {view === 'menu' ? (
            <>
              <div className={styles.news}>
                <span className={styles.newsLabel}>Museum news emails</span>
                <input
                  className={styles.newsToggle}
                  type="checkbox"
                  role="switch"
                  aria-label="Museum news emails"
                  checked={checkedNews}
                  disabled={newsBusy}
                  onChange={(e) => void toggleNews(e.target.checked)}
                />
              </div>
              <div className="account-actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy || visitorName.name === null}
                  onClick={() => {
                    setView('name')
                    setNameDraft(visitorName.name ?? '')
                    setError(null)
                    setNotice(null)
                  }}
                >
                  Change name
                </button>
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => {
                    setView('email')
                    setNewEmail('')
                    setEmailPassword('')
                    setError(null)
                    setNotice(null)
                  }}
                >
                  Change email
                </button>
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => {
                    setView('password')
                    setError(null)
                    setNotice(null)
                  }}
                >
                  Change password
                </button>
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => void doSignOut(false)}
                  data-sound
                >
                  Sign out
                </button>
                <button
                  type="button"
                  className="button quiet account-danger"
                  disabled={busy}
                  onClick={() => {
                    setView('delete')
                    setError(null)
                    setNotice(null)
                  }}
                >
                  Delete account
                </button>
                <button type="button" className="account-switch" onClick={onClose}>
                  Close
                </button>
              </div>
            </>
          ) : view === 'name' ? (
            <form onSubmit={submitName}>
              <input
                className="bug-report-input"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Your name in the museum"
                aria-label="Your name in the museum"
                autoComplete="nickname"
                maxLength={40}
                required
              />
              <p className="bug-report-note">The name other visitors will see.</p>
              <button
                type="button"
                className="account-switch"
                disabled={busy}
                onClick={() => void runName(visitorName.reroll)}
              >
                Pick a name for me
              </button>
              <div className="bug-report-actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => {
                    setView('menu')
                    setError(null)
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="button" disabled={busy} data-sound>
                  Save
                </button>
              </div>
            </form>
          ) : view === 'email' ? (
            <form onSubmit={submitEmail}>
              <input
                className="bug-report-input"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="New email"
                autoComplete="email"
                aria-label="New email"
                required
              />
              <input
                className="bug-report-input"
                type="password"
                value={emailPassword}
                onChange={(e) => setEmailPassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
                aria-label="Your password"
                required
              />
              <p className="bug-report-note">
                We&apos;ll send a confirmation link to the new address. Your current email stays until
                you confirm it.
              </p>
              <div className="bug-report-actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => {
                    setView('menu')
                    setError(null)
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="button" disabled={busy} data-sound>
                  Send confirmation
                </button>
              </div>
            </form>
          ) : view === 'password' ? (
            <form onSubmit={submitPassword}>
              <input
                className="bug-report-input"
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                placeholder="Current password"
                autoComplete="current-password"
                aria-label="Current password"
                required
              />
              <input
                className="bug-report-input"
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                placeholder="New password"
                autoComplete="new-password"
                aria-label="New password"
                required
              />
              <div className="bug-report-actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => {
                    setView('menu')
                    setError(null)
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="button" disabled={busy} data-sound>
                  Save
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={submitDelete}>
              <p className="bug-report-note">
                This deletes your account and everything saved to it, for good.
              </p>
              <input
                className="bug-report-input"
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
                aria-label="Your password"
                required
              />
              <div className="bug-report-actions">
                <button
                  type="button"
                  className="button quiet"
                  disabled={busy}
                  onClick={() => {
                    setView('menu')
                    setError(null)
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="button quiet account-danger" disabled={busy} data-sound>
                  Delete account
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
