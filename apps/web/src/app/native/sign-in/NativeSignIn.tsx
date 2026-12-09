'use client'

import { useState } from 'react'
import { assetUrl } from '@/shared/lib/assets'
import { MONTHS, birthYears, isAtLeast13 } from '@/features/account/lib/age'
import page from '@/app/account/account-page.module.css'
import ui from '@/features/account/components/AccountSheet.module.css'
import {
  Button,
  CheckRow,
  Field,
  Notice,
  PasswordInput,
  Progress,
  Select,
  TextInput,
  TextLink,
} from '@/features/account/components/ui'

interface Props {
  challenge: string
  /** Checked by the server page (nativeReturn): the app's scheme or a loopback port, never anywhere else. */
  appReturn: string
  state: string
  memberId: string | null
  initialMode?: 'sign-in' | 'create'
}

const FAILED = "Couldn't do that — try again in a moment."
const WEAK = 'That password is too common. Try a longer one.'
const INVALID = 'Use a real email and a password of 8 to 72 characters.'
const UNDER_13 =
  "Accounts are for visitors 13 and up, so we can't make one for you today."
const GUEST_BODY =
  'You can still wander the halls, look at the art and sit by the pond. Your character stays on this device.'

function looksLikeEmail(value: string): boolean {
  return value.length > 0 && value.length <= 254 && value.includes('@')
}

function passwordOk(value: string): boolean {
  return value.length >= 8 && value.length <= 72
}

export function NativeSignIn({ challenge, state, appReturn, memberId, initialMode = 'sign-in' }: Props) {
  const [member, setMember] = useState(memberId)
  const [mode, setMode] = useState<'sign-in' | 'create'>(initialMode)
  const [createStep, setCreateStep] = useState<'birthday' | 'details'>(
    initialMode === 'create' ? 'birthday' : 'details',
  )
  const [authView, setAuthView] = useState<'credentials' | 'forgot' | 'forgot-sent'>('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [news, setNews] = useState(false)
  const [busy, setBusy] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [taken, setTaken] = useState(false)
  const [under13, setUnder13] = useState(false)
  const [justSignedUp, setJustSignedUp] = useState(false)

  function resetErrors() {
    setEmailError(null)
    setPasswordError(null)
    setFormError(null)
    setTaken(false)
  }

  function showSignIn() {
    resetErrors()
    setMode('sign-in')
    setAuthView('credentials')
    setCreateStep('details')
    setPassword('')
    setUnder13(false)
  }

  function showCreate() {
    resetErrors()
    setMode('create')
    setAuthView('credentials')
    setCreateStep('birthday')
    setPassword('')
    setUnder13(false)
  }

  function nextBirthday() {
    resetErrors()
    if (birthMonth === '' || birthYear === '') {
      setFormError('Choose your birth month and year.')
      return
    }
    if (!isAtLeast13(Number(birthMonth), Number(birthYear))) {
      setUnder13(true)
      return
    }
    setCreateStep('details')
  }

  async function submitSignIn(event: React.FormEvent) {
    event.preventDefault()
    resetErrors()
    setBusy(true)
    try {
      const response = await fetch('/api/me/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const body = (await response.json().catch(() => null)) as { id?: unknown } | null
      if (response.ok && typeof body?.id === 'string') {
        setMember(body.id)
        setPassword('')
      } else if (response.status === 429) {
        setFormError('Too many tries. Wait a little and try again.')
      } else {
        setPasswordError("That email and password don't match.")
      }
    } catch {
      setFormError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function submitSignUp(event: React.FormEvent) {
    event.preventDefault()
    resetErrors()
    const address = email.trim()
    if (!looksLikeEmail(address)) {
      setEmailError(INVALID)
      return
    }
    if (!passwordOk(password)) {
      setPasswordError(INVALID)
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/me/sign-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: address, password, adult: true, news }),
      })
      const body = (await response.json().catch(() => null)) as { id?: unknown; error?: unknown } | null
      if (response.ok && typeof body?.id === 'string') {
        setMember(body.id)
        setJustSignedUp(true)
        setPassword('')
        return
      }
      if (response.status === 429) {
        setFormError('Too many tries. Wait a little and try again.')
        return
      }
      const code = body?.error
      if (code === 'email_taken') {
        setEmailError('That email already has an account.')
        setTaken(true)
      } else if (code === 'weak_password') {
        setPasswordError(WEAK)
      } else if (code === 'age') {
        setUnder13(true)
      } else {
        setFormError(INVALID)
      }
    } catch {
      setFormError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function submitForgot(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setFormError(null)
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
      setAuthView('forgot-sent')
    }
  }

  async function handOver() {
    if (!member) return
    setBusy(true)
    setFormError(null)
    try {
      const response = await fetch('/api/me/native/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TM-Member': member },
        body: JSON.stringify({ challenge }),
      })
      const body = (await response.json().catch(() => null)) as { code?: unknown } | null
      if (!response.ok || typeof body?.code !== 'string') throw new Error(String(response.status))
      window.location.href = `${appReturn}?code=${encodeURIComponent(body.code)}&state=${encodeURIComponent(state)}`
    } catch {
      setFormError('Could not finish signing in. Go back to the app and try again.')
      setBusy(false)
    }
  }

  const peek: 'cat' | 'percy' | null = member
    ? null
    : authView === 'credentials'
      ? 'cat'
      : 'percy'
  const peekCard = peek === 'cat' ? ui.cardPeekCat : peek === 'percy' ? ui.cardPeekPercy : ''

  let title = 'Welcome back'
  let titleSize = ''
  if (member) {
    title = justSignedUp ? "You're all set!" : "You're signed in"
  } else if (under13) {
    title = 'Explore as a guest'
  } else if (authView === 'forgot') {
    title = 'Forgot your password?'
    titleSize = ui.titleLong
  } else if (authView === 'forgot-sent') {
    title = 'Check your mail'
  } else if (mode === 'create' && createStep === 'birthday') {
    title = "When's your birthday?"
  } else if (mode === 'create') {
    title = 'Your email & password'
    titleSize = ui.titleLong
  }

  return (
    <div
      className={page.frame}
      style={{ backgroundImage: `url("${assetUrl('hall/wallpaper')}")` }}
    >
      <header className={page.header}>
        <span className={page.brand}>Inspiratiq&apos;s Tiny Museum</span>
      </header>
      <main className={page.main}>
        <div
          className={`${ui.card} ${page.card} ${peek ? page.cardWithPeek : ''} ${peekCard} ${peek ? ui.padPeek : ''}`}
        >
          {peek ? (
            <img
              className={`${ui.peek} ${page.peek}`}
              src={assetUrl(peek === 'cat' ? 'account/peek-cat' : 'account/peek-percy')}
              alt=""
              aria-hidden="true"
            />
          ) : null}
          <div className={page.scroll}>
          <h1 className={`${ui.title} ${titleSize}`}>{title}</h1>

          {member ? (
            <>
              <p className={`${ui.body} ${ui.center}`}>
                {justSignedUp
                  ? 'Your account is made. Continue to sign the app in as you.'
                  : 'Continue to sign the app in as you.'}
              </p>
              <Button onClick={() => void handOver()} disabled={busy}>
                Continue in the app
              </Button>
              {formError ? <Notice tone="error">{formError}</Notice> : null}
              <TextLink className={ui.alignCenter} onClick={() => { setMember(null); showSignIn() }}>
                Not you? Sign in with another account
              </TextLink>
            </>
          ) : under13 ? (
            <>
              <p className={`${ui.body} ${ui.center}`}>{UNDER_13}</p>
              <p className={`${ui.bodySmall} ${ui.center}`}>{GUEST_BODY}</p>
              <a className={ui.button} href="/">
                Go to the museum
              </a>
              <TextLink className={ui.alignCenter} onClick={showSignIn}>
                Back to sign in
              </TextLink>
            </>
          ) : authView === 'forgot' ? (
            <form className={ui.form} onSubmit={submitForgot} noValidate>
              <p className={`${ui.body} ${ui.center}`}>
                Type your email and Percy will bring you a link to make a new one.
              </p>
              <Field id="native-forgot-email" label="Email">
                <TextInput
                  id="native-forgot-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </Field>
              <Button type="submit" disabled={busy}>
                Send me a link
              </Button>
              <TextLink className={ui.alignCenter} onClick={showSignIn}>
                Back to sign in
              </TextLink>
            </form>
          ) : authView === 'forgot-sent' ? (
            <>
              <p className={`${ui.body} ${ui.center}`}>
                If {email} has an account, a link is on its way. It works for one hour.
              </p>
              <Button variant="quiet" onClick={showSignIn}>
                Back to sign in
              </Button>
              <p className={`${ui.small} ${ui.center}`}>
                Not there? Look in spam for a letter from hello@tinymuseums.com.
              </p>
            </>
          ) : mode === 'create' && createStep === 'birthday' ? (
            <form
              className={ui.form}
              onSubmit={(event) => {
                event.preventDefault()
                nextBirthday()
              }}
              noValidate
            >
              <Progress filled={1} label="Step 1 of 2" />
              <p className={`${ui.body} ${ui.center}`}>Just the month and year.</p>
              <div className={ui.twoUp}>
                <Field id="native-birth-month" label="Month">
                  <Select
                    id="native-birth-month"
                    value={birthMonth}
                    onChange={(event) => setBirthMonth(event.target.value)}
                  >
                    <option value="">Month</option>
                    {MONTHS.map((month, index) => (
                      <option key={month} value={index + 1}>
                        {month}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="native-birth-year" label="Year">
                  <Select
                    id="native-birth-year"
                    value={birthYear}
                    onChange={(event) => setBirthYear(event.target.value)}
                  >
                    <option value="">Year</option>
                    {birthYears().map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              {formError ? <Notice tone="error">{formError}</Notice> : null}
              <Button type="submit">Next</Button>
              <TextLink className={ui.alignCenter} onClick={showSignIn}>
                I already have an account
              </TextLink>
            </form>
          ) : mode === 'create' ? (
            <form className={ui.form} onSubmit={submitSignUp} noValidate>
              <Progress filled={2} label="Step 2 of 2" />
              <Field
                id="native-signup-email"
                label="Email"
                error={emailError}
              >
                <TextInput
                  id="native-signup-email"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setEmailError(null)
                    setTaken(false)
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  invalid={emailError !== null}
                />
              </Field>
              {taken ? (
                <TextLink className={ui.alignEnd} onClick={showSignIn}>
                  Sign in instead?
                </TextLink>
              ) : null}
              <Field
                id="native-signup-password"
                label="Password"
                error={passwordError}
              >
                <PasswordInput
                  id="native-signup-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setPasswordError(null)
                  }}
                  placeholder="8 or more characters"
                  autoComplete="new-password"
                  invalid={passwordError !== null}
                />
              </Field>
              <CheckRow checked={news} onChange={setNews}>
                Email me museum news now and then
              </CheckRow>
              {formError ? <Notice tone="error">{formError}</Notice> : null}
              <Button type="submit" disabled={busy}>
                Make my account
              </Button>
              <p className={ui.legal}>
                By making an account you agree to our{' '}
                <a href="/terms" target="_blank" rel="noreferrer">
                  Terms
                </a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" rel="noreferrer">
                  Privacy Policy
                </a>
                .
              </p>
              <TextLink className={ui.alignCenter} onClick={showSignIn}>
                I already have an account
              </TextLink>
            </form>
          ) : (
            <form className={ui.form} onSubmit={submitSignIn} noValidate>
              <Field id="native-signin-email" label="Email">
                <TextInput
                  id="native-signin-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </Field>
              <Field id="native-signin-password" label="Password" error={passwordError}>
                <PasswordInput
                  id="native-signin-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setPasswordError(null)
                  }}
                  placeholder="Your password"
                  autoComplete="current-password"
                  invalid={passwordError !== null}
                />
              </Field>
              <TextLink
                className={ui.alignEnd}
                onClick={() => {
                  setFormError(null)
                  setAuthView('forgot')
                }}
              >
                Forgot password?
              </TextLink>
              {formError ? <Notice tone="error">{formError}</Notice> : null}
              <Button type="submit" disabled={busy}>
                Sign in
              </Button>
              <p className={`${ui.bodySmall} ${ui.center}`}>
                New here? <TextLink onClick={showCreate}>Make an account</TextLink>
              </p>
            </form>
          )}
          </div>
        </div>
      </main>
    </div>
  )
}
