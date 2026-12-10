'use client'

import { useEffect, useRef, useState } from 'react'
import { useEscapeKey } from '@/shared/hooks/useEscapeKey'
import { useModalFocus } from '@/shared/hooks/useModalFocus'
import { useMember } from '@/shared/lib/slots'
import { useSound } from '@/features/sound/components/SoundProvider'
import type { AccountMode as Mode } from '@/features/account/lib/account'
import { isAtLeast13 } from '@/features/account/lib/age'
import {
  deleteAccountWithCode,
  looksLikeEmail,
  normalizeCode,
  requestEmailCode,
  verifyEmailCode,
  type CodeError,
  type EmailCodePurpose,
} from '@/features/account/lib/code'
import { rememberSignedInMember } from '@/features/account/lib/remember'
import {
  AccountHomeScreen,
  DeleteScreen,
  DirtyScreen,
  EmailScreen,
  EmailsScreen,
  GoodbyeScreen,
  YourDataScreen,
} from './AccountScreens'
import {
  BirthdayScreen,
  GuestScreen,
  KeepMuseumScreen,
  SignUpScreen,
  type SignUpEmailError,
} from './JoinScreens'
import { SignInScreen, type SignInEmailError } from './ReturnScreens'
import { CodeScreen } from './CodeScreen'

type Screen =
  | 'keep'
  | 'birthday'
  | 'guest'
  | 'signup'
  | 'signin'
  | 'code'
  | 'account'
  | 'email'
  | 'emails'
  | 'data'
  | 'delete'
  | 'goodbye'
  | 'dirty'

type Pending = { action: 'sign-out' } | { action: 'delete'; code: string }

const FAILED = "Couldn't do that — try again in a moment."

export default function AccountSheet({
  onClose,
  initialMode = 'sign-in',
}: {
  onClose: () => void
  initialMode?: Mode
}) {
  const dialogRef = useModalFocus()
  const { play } = useSound()
  const { member, refreshMember, signOut, hasDirty } = useMember()

  const [screen, setScreen] = useState<Screen>(() => {
    if (member !== null) return 'account'
    return initialMode === 'create' ? 'keep' : 'signin'
  })
  const [keepNudge, setKeepNudge] = useState(initialMode === 'create')
  const [email, setEmail] = useState('')
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
  const [news, setNews] = useState(false)
  const [sending, setSending] = useState(false)
  const [signUpEmailError, setSignUpEmailError] = useState<SignUpEmailError>(null)
  const [signInEmailError, setSignInEmailError] = useState<SignInEmailError>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [birthdayError, setBirthdayError] = useState<string | null>(null)
  const [codePurpose, setCodePurpose] = useState<EmailCodePurpose>('sign_in')
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<CodeError | null>(null)
  const [resendUntil, setResendUntil] = useState(0)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [deleteCode, setDeleteCode] = useState('')
  const [deleteError, setDeleteError] = useState<CodeError | null>(null)
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null)
  const [deleteResendUntil, setDeleteResendUntil] = useState(0)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteRequesting, setDeleteRequesting] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [pendingBusy, setPendingBusy] = useState(false)

  const hadMember = useRef(member !== null)
  const justDeleted = useRef(false)
  const verifyingRef = useRef(false)

  useEffect(() => {
    if (member !== null) void refreshMember()
    // The sheet opens once; refreshing on later member changes would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const signedOut = hadMember.current && member === null
    hadMember.current = member !== null
    if (!signedOut) return
    setPending(null)
    setCode('')
    setCodeError(null)
    if (justDeleted.current) {
      justDeleted.current = false
      setScreen('goodbye')
    } else {
      setScreen('signin')
    }
  }, [member])

  useEscapeKey(onClose)

  function resetAuthErrors() {
    setSignUpEmailError(null)
    setSignInEmailError(null)
    setFormError(null)
  }

  function showSignIn(prefill?: string) {
    resetAuthErrors()
    if (prefill !== undefined) setEmail(prefill)
    setCode('')
    setCodeError(null)
    setScreen('signin')
  }

  function showKeepMuseum(nudge: boolean) {
    resetAuthErrors()
    setKeepNudge(nudge)
    setScreen('keep')
  }

  function openCode(purpose: EmailCodePurpose, resendAfterSeconds: number) {
    setCodePurpose(purpose)
    setCode('')
    setCodeError(null)
    setResendNotice(null)
    setResendUntil(Date.now() + resendAfterSeconds * 1000)
    setScreen('code')
  }

  function changeAddress() {
    resetAuthErrors()
    setCode('')
    setCodeError(null)
    setScreen(codePurpose === 'sign_up' ? 'signup' : 'signin')
  }

  async function submitSignUp(event: React.FormEvent) {
    event.preventDefault()
    resetAuthErrors()
    const address = email.trim()
    if (!looksLikeEmail(address)) {
      play('error')
      setSignUpEmailError('invalid')
      return
    }

    setSending(true)
    try {
      const result = await requestEmailCode({
        email: address,
        purpose: 'sign_up',
        adult: true,
        news,
      })
      if (result.ok) {
        setEmail(address.toLowerCase())
        openCode('sign_up', result.resendAfterSeconds)
        play('confirm')
        return
      }
      play('error')
      if (result.error === 'age') setScreen('guest')
      else setSignUpEmailError(result.error)
    } finally {
      setSending(false)
    }
  }

  async function submitSignIn(event: React.FormEvent) {
    event.preventDefault()
    resetAuthErrors()
    const address = email.trim()
    if (!looksLikeEmail(address)) {
      play('error')
      setSignInEmailError('invalid')
      return
    }

    setSending(true)
    try {
      const result = await requestEmailCode({ email: address, purpose: 'sign_in' })
      if (result.ok) {
        setEmail(address.toLowerCase())
        openCode('sign_in', result.resendAfterSeconds)
        play('confirm')
        return
      }
      play('error')
      setSignInEmailError(result.error === 'age' ? 'invalid' : result.error)
    } finally {
      setSending(false)
    }
  }

  async function resendSignInCode() {
    setResendNotice(null)
    setCodeError(null)
    setSending(true)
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
      setSending(false)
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
        play('confirm')
        rememberSignedInMember(result.member)
        setCode('')
        setScreen('account')
      } else {
        play('error')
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

  async function doSignOut(force: boolean) {
    setSending(true)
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
      setSending(false)
    }
  }

  async function sendDeleteCode() {
    if (member === null) return
    setDeleteRequesting(true)
    setDeleteError(null)
    setDeleteNotice(null)
    try {
      const result = await requestEmailCode({ email: member.email, purpose: 'delete' })
      if (result.ok) {
        setDeleteResendUntil(Date.now() + result.resendAfterSeconds * 1000)
        setDeleteNotice('We sent a 6-digit code to your email.')
      } else if (result.error === 'limited') {
        setDeleteError({ kind: 'limited', retryAfterSeconds: result.retryAfterSeconds })
        setDeleteResendUntil(Date.now() + result.retryAfterSeconds * 1000)
      } else {
        setDeleteError({ kind: 'failed' })
      }
    } finally {
      setDeleteRequesting(false)
    }
  }

  async function beginDelete() {
    setDeleteCode('')
    setDeleteError(null)
    setDeleteNotice(null)
    setDeleteResendUntil(0)
    setScreen('delete')
    await sendDeleteCode()
  }

  async function runDelete(value: string, force: boolean) {
    if (member === null) return
    const digits = normalizeCode(value)
    if (digits.length !== 6) return

    setDeleteBusy(true)
    setDeleteError(null)
    try {
      if (!force && hasDirty()) {
        setPending({ action: 'delete', code: digits })
        setScreen('dirty')
        return
      }
      const result = await deleteAccountWithCode(member.id, digits)
      if (result.ok) {
        justDeleted.current = true
        setDeleteCode('')
        setScreen('goodbye')
        play('confirm')
        try {
          await signOut({ force: true })
        } catch {
          // The account and its cookie are already gone; the next 401 clears this tab.
        }
      } else {
        play('error')
        setDeleteError(result.error)
      }
    } catch {
      play('error')
      setDeleteError({ kind: 'failed' })
    } finally {
      setDeleteBusy(false)
    }
  }

  function submitDelete(event: React.FormEvent) {
    event.preventDefault()
    void runDelete(deleteCode, false)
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
        await runDelete(current.code, true)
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
        busy={sending}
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
        news={news}
        emailError={signUpEmailError}
        formError={formError}
        busy={sending}
        onEmail={(value) => {
          setEmail(value)
          setSignUpEmailError(null)
        }}
        onNews={setNews}
        onDismiss={onClose}
        onBack={() => setScreen('birthday')}
        onSubmit={submitSignUp}
      />
    )
  }

  if (screen === 'signin') {
    return (
      <SignInScreen
        email={email}
        error={signInEmailError}
        formError={formError}
        busy={sending}
        onEmail={(value) => {
          setEmail(value)
          setSignInEmailError(null)
          setFormError(null)
        }}
        onDismiss={onClose}
        onCreate={() => showKeepMuseum(false)}
        onSubmit={submitSignIn}
      />
    )
  }

  if (screen === 'code') {
    return (
      <CodeScreen
        email={email}
        code={code}
        error={codeError}
        busy={verifying}
        resendUntil={resendUntil}
        resendBusy={sending}
        notice={resendNotice}
        submitLabel={codePurpose === 'sign_up' ? 'Make my account' : 'Sign in'}
        onChangeEmail={changeAddress}
        onCode={changeCode}
        onSubmit={submitCode}
        onResend={() => void resendSignInCode()}
        onDismiss={onClose}
        onBack={changeAddress}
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
        error={null}
        formError={null}
        busy={sending}
        onEmail={setEmail}
        onDismiss={onClose}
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

  if (screen === 'email') {
    return <EmailScreen member={member} onDismiss={onClose} onBack={() => setScreen('account')} />
  }

  if (screen === 'emails') {
    return <EmailsScreen member={member} onDismiss={onClose} onBack={() => setScreen('account')} />
  }

  if (screen === 'data') {
    return (
      <YourDataScreen
        onDismiss={onClose}
        onBack={() => setScreen('account')}
        onDelete={() => void beginDelete()}
      />
    )
  }

  if (screen === 'delete') {
    return (
      <DeleteScreen
        email={member.email}
        code={deleteCode}
        error={deleteError}
        notice={deleteNotice}
        busy={deleteBusy}
        resendBusy={deleteRequesting}
        resendUntil={deleteResendUntil}
        onCode={(value) => {
          setDeleteCode(normalizeCode(value))
          setDeleteError(null)
        }}
        onResend={() => void sendDeleteCode()}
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
      onOpenEmail={() => setScreen('email')}
      onOpenEmails={() => setScreen('emails')}
      onOpenData={() => setScreen('data')}
      onSignOut={() => void doSignOut(false)}
    />
  )
}
