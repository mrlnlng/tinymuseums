'use client'

import { useRef, useState } from 'react'
import { assetUrl } from '@/shared/lib/assets'
import { MONTHS, birthYears, isAtLeast13 } from '@/features/account/lib/age'
import {
  looksLikeEmail,
  normalizeCode,
  requestEmailCode,
  verifyEmailCode,
  type CodeError,
  type EmailCodePurpose,
} from '@/features/account/lib/code'
import { CodeInput, ResendCode, codeErrorText } from '@/features/account/components/CodeScreen'
import page from '@/app/account/account-page.module.css'
import ui from '@/features/account/components/AccountSheet.module.css'
import {
  Button,
  CheckRow,
  Field,
  Notice,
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
const UNDER_13 =
  "Accounts are for visitors 13 and up, so we can't make one for you today."
const GUEST_BODY =
  'You can still wander the halls, look at the art and sit by the pond. Your character stays on this device.'

function requestErrorMessage(error: 'invalid' | 'limited' | 'failed'): string {
  if (error === 'invalid') return 'Use a real email address.'
  if (error === 'limited') return 'Too many tries. Wait a little, then try again.'
  return FAILED
}

export function NativeSignIn({ challenge, state, appReturn, memberId, initialMode = 'sign-in' }: Props) {
  const [member, setMember] = useState(memberId)
  const [mode, setMode] = useState<'sign-in' | 'create'>(initialMode)
  const [step, setStep] = useState<'birthday' | 'email' | 'code'>(
    initialMode === 'create' ? 'birthday' : 'email',
  )
  const [codePurpose, setCodePurpose] = useState<EmailCodePurpose>(
    initialMode === 'create' ? 'sign_up' : 'sign_in',
  )
  const [email, setEmail] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [news, setNews] = useState(false)
  const [busy, setBusy] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<CodeError | null>(null)
  const [resendUntil, setResendUntil] = useState(0)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [under13, setUnder13] = useState(false)
  const [justSignedUp, setJustSignedUp] = useState(false)
  const verifyingRef = useRef(false)

  function resetErrors() {
    setEmailError(null)
    setFormError(null)
    setCodeError(null)
    setResendNotice(null)
  }

  function showSignIn() {
    resetErrors()
    setMode('sign-in')
    setCodePurpose('sign_in')
    setStep('email')
    setCode('')
    setUnder13(false)
  }

  function showCreate() {
    resetErrors()
    setMode('create')
    setCodePurpose('sign_up')
    setStep('birthday')
    setCode('')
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
    setStep('email')
  }

  async function submitEmail(event: React.FormEvent) {
    event.preventDefault()
    resetErrors()
    const address = email.trim()
    if (!looksLikeEmail(address)) {
      setEmailError('Use a real email address.')
      return
    }

    const purpose: EmailCodePurpose = mode === 'create' ? 'sign_up' : 'sign_in'
    setBusy(true)
    try {
      const result = await requestEmailCode({
        email: address,
        purpose,
        ...(purpose === 'sign_up' ? { adult: true, news } : {}),
      })
      if (result.ok) {
        setEmail(address.toLowerCase())
        setCodePurpose(purpose)
        setCode('')
        setResendNotice(null)
        setResendUntil(Date.now() + result.resendAfterSeconds * 1000)
        setStep('code')
        return
      }
      if (result.error === 'age') setUnder13(true)
      else setEmailError(requestErrorMessage(result.error))
    } finally {
      setBusy(false)
    }
  }

  async function resendCode() {
    setResendNotice(null)
    setCodeError(null)
    setBusy(true)
    try {
      const result = await requestEmailCode({
        email,
        purpose: codePurpose,
        ...(codePurpose === 'sign_up' ? { adult: true, news } : {}),
      })
      if (result.ok) {
        setCode('')
        setResendUntil(Date.now() + result.resendAfterSeconds * 1000)
        setResendNotice('Sent! Give it a minute.')
      } else if (result.error === 'limited') {
        setCodeError({ kind: 'limited', retryAfterSeconds: result.retryAfterSeconds })
        setResendUntil(Date.now() + result.retryAfterSeconds * 1000)
      } else {
        setCodeError({ kind: 'failed' })
      }
    } finally {
      setBusy(false)
    }
  }

  async function runVerify(value: string) {
    if (verifyingRef.current) return
    const digits = normalizeCode(value)
    if (digits.length !== 6) return

    verifyingRef.current = true
    setVerifying(true)
    setCodeError(null)
    setResendNotice(null)
    try {
      const result = await verifyEmailCode(email, digits)
      if (result.ok) {
        setMember(result.member.id)
        setJustSignedUp(result.created)
        setCode('')
      } else {
        setCodeError(result.error)
      }
    } finally {
      verifyingRef.current = false
      setVerifying(false)
    }
  }

  function changeCode(raw: string) {
    const next = normalizeCode(raw)
    setCode(next)
    setCodeError(null)
    if (next.length === 6) void runVerify(next)
  }

  function submitCode(event: React.FormEvent) {
    event.preventDefault()
    void runVerify(code)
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
    : step === 'code'
      ? 'percy'
      : 'cat'
  const peekCard = peek === 'cat' ? ui.cardPeekCat : peek === 'percy' ? ui.cardPeekPercy : ''

  let title = 'Welcome back'
  let titleSize = ''
  if (member) {
    title = justSignedUp ? "You're all set!" : "You're signed in"
  } else if (under13) {
    title = 'Explore as a guest'
  } else if (mode === 'create' && step === 'birthday') {
    title = "When's your birthday?"
  } else if (step === 'code') {
    title = 'Enter your code'
  } else if (mode === 'create') {
    title = 'Your email'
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
          ) : step === 'code' ? (
            <>
              <p className={`${ui.bodySmall} ${ui.center}`}>We sent a 6-digit code to</p>
              <p className={ui.addressPill}>{email}</p>
              <p className={`${ui.bodySmall} ${ui.center}`}>
                Wrong address?{' '}
                <TextLink onClick={() => { resetErrors(); setCode(''); setStep('email') }}>
                  Change it
                </TextLink>
              </p>
              <form className={ui.form} onSubmit={submitCode} noValidate>
                <Field id="native-email-code" label="6-digit code" error={codeErrorText(codeError)}>
                  <CodeInput
                    id="native-email-code"
                    value={code}
                    onChange={changeCode}
                    invalid={codeError !== null}
                    autoFocus
                  />
                </Field>
                {resendNotice ? <Notice tone="ok">{resendNotice}</Notice> : null}
                <Button type="submit" disabled={verifying || code.length !== 6}>
                  {verifying ? 'Checking…' : 'Sign in'}
                </Button>
                <ResendCode
                  className={ui.alignCenter}
                  busy={busy || verifying}
                  until={resendUntil}
                  onResend={() => void resendCode()}
                />
              </form>
              <p className={`${ui.small} ${ui.center}`}>
                It works for 10 minutes. Not there? Look in your spam or junk folder for an email from hello@tinymuseums.com.
              </p>
            </>
          ) : mode === 'create' && step === 'birthday' ? (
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
          ) : (
            <form className={ui.form} onSubmit={submitEmail} noValidate>
              {mode === 'create' ? <Progress filled={2} label="Step 2 of 2" /> : null}
              <p className={`${ui.body} ${ui.center}`}>
                {mode === 'create'
                  ? "We'll send a 6-digit code to confirm it's you."
                  : "Type your email and we'll send you a 6-digit code. No password to remember."}
              </p>
              <Field id="native-email" label="Email" error={emailError}>
                <TextInput
                  id="native-email"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setEmailError(null)
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  invalid={emailError !== null}
                  autoFocus
                />
              </Field>
              {mode === 'create' ? (
                <CheckRow checked={news} onChange={setNews}>
                  Email me museum news now and then
                </CheckRow>
              ) : null}
              {formError ? <Notice tone="error">{formError}</Notice> : null}
              <Button type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Email me a code'}
              </Button>
              {mode === 'create' ? (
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
              ) : null}
              {mode === 'create' ? (
                <TextLink className={ui.alignCenter} onClick={showSignIn}>
                  I already have an account
                </TextLink>
              ) : (
                <p className={`${ui.bodySmall} ${ui.center}`}>
                  New here? <TextLink onClick={showCreate}>Make an account</TextLink>
                </p>
              )}
            </form>
          )}
          </div>
        </div>
      </main>
    </div>
  )
}
