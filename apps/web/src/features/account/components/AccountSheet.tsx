'use client'

import { useEffect, useRef, useState } from 'react'
import { useEscapeKey } from '@/shared/hooks/useEscapeKey'
import { useModalFocus } from '@/shared/hooks/useModalFocus'
import { useMember } from '@/shared/lib/slots'
import { useSound } from '@/features/sound/components/SoundProvider'
import type { AccountMode as Mode } from '@/features/account/lib/account'
import { isAtLeast13 } from '@/features/account/lib/age'
import {
  AccountHomeScreen,
  DeleteScreen,
  DirtyScreen,
  EmailPasswordScreen,
  EmailsScreen,
  GoodbyeScreen,
  YourDataScreen,
} from './AccountScreens'
import {
  BirthdayScreen,
  CheckMailScreen,
  GuestScreen,
  KeepMuseumScreen,
  SignUpScreen,
  type SignUpEmailError,
  type SignUpPasswordError,
} from './JoinScreens'
import { ForgotScreen, ForgotSentScreen, SignInScreen } from './ReturnScreens'

type Screen =
  | 'keep'
  | 'birthday'
  | 'guest'
  | 'signup'
  | 'check-mail'
  | 'signin'
  | 'forgot'
  | 'forgot-sent'
  | 'account'
  | 'email-password'
  | 'emails'
  | 'data'
  | 'delete'
  | 'goodbye'
  | 'dirty'

type Pending = { action: 'sign-out' } | { action: 'delete'; password: string }

const FAILED = "Couldn't do that — try again in a moment."
const DELETE_FAILED = "That password doesn't match."

function looksLikeEmail(value: string): boolean {
  return value.length > 0 && value.length <= 254 && value.includes('@')
}

function passwordLengthOk(value: string): boolean {
  return value.length >= 8 && value.length <= 72
}

export default function AccountSheet({
  onClose,
  initialMode = 'sign-in',
}: {
  onClose: () => void
  initialMode?: Mode
}) {
  const dialogRef = useModalFocus()
  const { play } = useSound()
  const {
    member,
    refreshMember,
    signUp,
    signIn,
    signOut,
    deleteAccount,
  } = useMember()

  const [screen, setScreen] = useState<Screen>(() => {
    if (member !== null) return 'account'
    return initialMode === 'create' ? 'keep' : 'signin'
  })
  const [keepNudge, setKeepNudge] = useState(initialMode === 'create')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [news, setNews] = useState(false)
  const [busy, setBusy] = useState(false)
  const [emailError, setEmailError] = useState<SignUpEmailError>(null)
  const [passwordError, setPasswordError] = useState<SignUpPasswordError>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [birthdayError, setBirthdayError] = useState<string | null>(null)
  const [signInPasswordError, setSignInPasswordError] = useState<string | null>(null)
  const [signInFormError, setSignInFormError] = useState<string | null>(null)
  const [forgotEmail, setForgotEmail] = useState('')
  const [checkNotice, setCheckNotice] = useState<string | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [checkBusy, setCheckBusy] = useState(false)
  const [checkDisabledUntil, setCheckDisabledUntil] = useState(0)
  const [emailChangeRequest, setEmailChangeRequest] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [pendingBusy, setPendingBusy] = useState(false)

  const hadMember = useRef(member !== null)
  const justDeleted = useRef(false)

  useEffect(() => {
    if (member !== null) void refreshMember()
    // The sheet opens once; refreshing on later member changes would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const signedOut = hadMember.current && member === null
    hadMember.current = member !== null
    if (!signedOut) return
    setPassword('')
    setPending(null)
    setEmailChangeRequest(false)
    if (justDeleted.current) {
      justDeleted.current = false
      setScreen('goodbye')
    } else {
      setScreen('signin')
    }
  }, [member])

  useEscapeKey(onClose)

  function resetAuthErrors() {
    setEmailError(null)
    setPasswordError(null)
    setFormError(null)
    setSignInPasswordError(null)
    setSignInFormError(null)
  }

  function showSignIn(prefill?: string) {
    resetAuthErrors()
    if (prefill !== undefined) setEmail(prefill)
    setPassword('')
    setScreen('signin')
  }

  function showKeepMuseum(nudge: boolean) {
    resetAuthErrors()
    setKeepNudge(nudge)
    setScreen('keep')
  }

  async function submitSignUp(event: React.FormEvent) {
    event.preventDefault()
    resetAuthErrors()
    const address = email.trim()
    const emailBad = !looksLikeEmail(address)
    const passwordBad = !passwordLengthOk(password)
    if (emailBad || passwordBad) {
      play('error')
      if (emailBad) setEmailError('invalid')
      if (passwordBad) setPasswordError('length')
      return
    }

    setBusy(true)
    try {
      const result = await signUp(address, password, { adult: true, news })
      if (result === null) {
        setEmail(address.toLowerCase())
        setPassword('')
        setCheckNotice(null)
        setCheckError(null)
        setCheckDisabledUntil(0)
        setScreen('check-mail')
        play('confirm')
      } else {
        play('error')
        if (result === 'email_taken') setEmailError('taken')
        else if (result === 'weak_password') setPasswordError('weak')
        else if (result === 'age') setScreen('guest')
        else setPasswordError('invalid')
      }
    } catch {
      play('error')
      setFormError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function submitSignIn(event: React.FormEvent) {
    event.preventDefault()
    setSignInPasswordError(null)
    setSignInFormError(null)
    setBusy(true)
    try {
      const ok = await signIn(email, password)
      if (ok) {
        setPassword('')
        play('confirm')
        setScreen('account')
      } else {
        play('error')
        setSignInPasswordError("That email and password don't match.")
      }
    } catch {
      play('error')
      setSignInFormError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function submitForgot(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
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
      setForgotEmail(email)
      setScreen('forgot-sent')
    }
  }

  async function resendVerification() {
    if (!member) return
    setCheckBusy(true)
    setCheckNotice(null)
    setCheckError(null)
    try {
      const response = await fetch('/api/me/verify/resend', {
        method: 'POST',
        headers: { 'X-TM-Member': member.id },
      })
      if (response.status === 204) {
        setCheckNotice('Sent! Give it a minute.')
        setCheckDisabledUntil(Date.now() + 30_000)
        play('confirm')
      } else if (response.status === 429) {
        setCheckError('Try again in a bit.')
        setCheckDisabledUntil(Date.now() + 30_000)
        play('error')
      } else if (response.status === 409) {
        await refreshMember()
        setCheckNotice('Your email is confirmed.')
        play('confirm')
      } else {
        setCheckError(FAILED)
        play('error')
      }
    } catch {
      setCheckError(FAILED)
      play('error')
    } finally {
      setCheckBusy(false)
    }
  }

  async function doSignOut(force: boolean) {
    setBusy(true)
    try {
      const result = await signOut({ force })
      if (result === 'dirty') {
        setPending({ action: 'sign-out' })
        setScreen('dirty')
      } else {
        play('confirm')
      }
    } catch {
      play('error')
      setFormError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  async function runDelete(value: string, force: boolean) {
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      const result = await deleteAccount(value, { force })
      if (result === 'dirty') {
        setPending({ action: 'delete', password: value })
        setScreen('dirty')
      } else if (result === true) {
        justDeleted.current = true
        setDeletePassword('')
        setScreen('goodbye')
        play('confirm')
      } else {
        play('error')
        setDeleteError(DELETE_FAILED)
      }
    } catch {
      play('error')
      setDeleteError(FAILED)
    } finally {
      setDeleteBusy(false)
    }
  }

  function submitDelete(event: React.FormEvent) {
    event.preventDefault()
    void runDelete(deletePassword, false)
  }

  async function continueAnyway() {
    const current = pending
    if (current === null) return
    setPendingBusy(true)
    try {
      if (current.action === 'sign-out') {
        setScreen('account')
        await doSignOut(true)
      } else {
        setScreen('delete')
        await runDelete(current.password, true)
      }
    } finally {
      setPending(null)
      setPendingBusy(false)
    }
  }

  function cancelPending() {
    const current = pending
    setPending(null)
    setScreen(current?.action === 'delete' ? 'delete' : 'account')
  }

  function changeAddress() {
    if (member !== null) {
      setEmailChangeRequest(true)
      setScreen('email-password')
    } else {
      setScreen('signup')
    }
  }

  if (screen === 'keep') {
    return (
      <KeepMuseumScreen
        nudge={keepNudge}
        onDismiss={onClose}
        onMake={() => {
          setBirthdayError(null)
          setScreen('birthday')
        }}
        onSignIn={() => showSignIn()}
      />
    )
  }

  if (screen === 'birthday') {
    return (
      <BirthdayScreen
        month={birthMonth}
        year={birthYear}
        error={birthdayError}
        busy={busy}
        onMonth={(value) => {
          setBirthMonth(value)
          setBirthdayError(null)
        }}
        onYear={(value) => {
          setBirthYear(value)
          setBirthdayError(null)
        }}
        onDismiss={onClose}
        onBack={() => showKeepMuseum(keepNudge)}
        onNext={() => {
          if (birthMonth === '' || birthYear === '') {
            play('error')
            setBirthdayError('Choose your birth month and year.')
            return
          }
          if (!isAtLeast13(Number(birthMonth), Number(birthYear))) {
            setScreen('guest')
            return
          }
          setScreen('signup')
        }}
      />
    )
  }

  if (screen === 'guest') {
    return <GuestScreen onClose={onClose} />
  }

  if (screen === 'signup') {
    return (
      <SignUpScreen
        email={email}
        password={password}
        news={news}
        emailError={emailError}
        passwordError={passwordError}
        formError={formError}
        busy={busy}
        onEmail={(value) => {
          setEmail(value)
          setEmailError(null)
        }}
        onPassword={(value) => {
          setPassword(value)
          setPasswordError(null)
        }}
        onNews={setNews}
        onDismiss={onClose}
        onBack={() => setScreen('birthday')}
        onSubmit={submitSignUp}
        onSignIn={() => showSignIn(email)}
      />
    )
  }

  if (screen === 'check-mail') {
    return (
      <CheckMailScreen
        address={email}
        busy={checkBusy}
        disabledUntil={checkDisabledUntil}
        notice={checkNotice}
        error={checkError}
        onResend={() => void resendVerification()}
        onChangeAddress={changeAddress}
        onClose={onClose}
      />
    )
  }

  if (screen === 'signin') {
    return (
      <SignInScreen
        email={email}
        password={password}
        passwordError={signInPasswordError}
        formError={signInFormError}
        busy={busy}
        onEmail={(value) => {
          setEmail(value)
          setSignInPasswordError(null)
          setSignInFormError(null)
        }}
        onPassword={(value) => {
          setPassword(value)
          setSignInPasswordError(null)
        }}
        onDismiss={onClose}
        onForgot={() => {
          setForgotEmail(email)
          setScreen('forgot')
        }}
        onCreate={() => showKeepMuseum(false)}
        onSubmit={submitSignIn}
      />
    )
  }

  if (screen === 'forgot') {
    return (
      <ForgotScreen
        email={email}
        busy={busy}
        onEmail={setEmail}
        onDismiss={onClose}
        onBack={() => showSignIn()}
        onSubmit={submitForgot}
      />
    )
  }

  if (screen === 'forgot-sent') {
    return (
      <ForgotSentScreen
        email={forgotEmail}
        onDismiss={onClose}
        onBackToSignIn={() => showSignIn(forgotEmail)}
      />
    )
  }

  if (screen === 'goodbye') {
    return <GoodbyeScreen onDismiss={onClose} />
  }

  if (member === null) {
    return (
      <SignInScreen
        email={email}
        password={password}
        passwordError={null}
        formError={null}
        busy={busy}
        onEmail={setEmail}
        onPassword={setPassword}
        onDismiss={onClose}
        onForgot={() => setScreen('forgot')}
        onCreate={() => showKeepMuseum(false)}
        onSubmit={submitSignIn}
      />
    )
  }

  if (screen === 'dirty' && pending !== null) {
    return (
      <DirtyScreen busy={pendingBusy} onCancel={cancelPending} onContinue={() => void continueAnyway()} />
    )
  }

  if (screen === 'email-password') {
    return (
      <EmailPasswordScreen
        member={member}
        initialEmailOpen={emailChangeRequest}
        onDismiss={onClose}
        onBack={() => {
          setEmailChangeRequest(false)
          setScreen('account')
        }}
      />
    )
  }

  if (screen === 'emails') {
    return (
      <EmailsScreen member={member} onDismiss={onClose} onBack={() => setScreen('account')} />
    )
  }

  if (screen === 'data') {
    return (
      <YourDataScreen
        onDismiss={onClose}
        onBack={() => setScreen('account')}
        onDelete={() => {
          setDeleteError(null)
          setDeletePassword('')
          setScreen('delete')
        }}
      />
    )
  }

  if (screen === 'delete') {
    return (
      <DeleteScreen
        email={member.email}
        password={deletePassword}
        error={deleteError}
        busy={deleteBusy}
        onPassword={(value) => {
          setDeletePassword(value)
          setDeleteError(null)
        }}
        onDismiss={onClose}
        onBack={() => setScreen('data')}
        onSubmit={submitDelete}
      />
    )
  }

  return (
    <AccountHomeScreen
      member={member}
      onDismiss={onClose}
      onOpenEmail={() => {
        setEmailChangeRequest(false)
        setScreen('email-password')
      }}
      onOpenEmails={() => setScreen('emails')}
      onOpenData={() => setScreen('data')}
      onSignOut={() => void doSignOut(false)}
    />
  )
}
