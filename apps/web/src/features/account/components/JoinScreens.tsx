'use client'

import { useEffect, useState } from 'react'
import { MONTHS, birthYears } from '@/features/account/lib/age'
import styles from './AccountSheet.module.css'
import {
  Button,
  CheckRow,
  Field,
  Notice,
  PasswordInput,
  Select,
  SheetFrame,
  TextInput,
  TextLink,
} from './ui'

export type SignUpEmailError = 'taken' | 'invalid' | null
export type SignUpPasswordError = 'weak' | 'length' | 'invalid' | null

export function KeepMuseumScreen({
  nudge,
  onDismiss,
  onMake,
  onSignIn,
}: {
  nudge: boolean
  onDismiss: () => void
  onMake: () => void
  onSignIn: () => void
}) {
  return (
    <SheetFrame peek="bunny" title="Keep your museum" onDismiss={onDismiss}>
      <p className={`${styles.body} ${styles.center}`}>
        {nudge ? "You've made something lovely. " : ''}Make an account so your room, stamps and photos
        are waiting for you next time, on any device.
      </p>
      <div className={styles.stack}>
        <Button onClick={onMake}>Make an account</Button>
        <Button variant="quiet" onClick={onSignIn}>
          I already have one
        </Button>
      </div>
      <TextLink className={styles.alignCenter} onClick={onDismiss}>
        Not now, keep exploring
      </TextLink>
    </SheetFrame>
  )
}

export function BirthdayScreen({
  month,
  year,
  error,
  busy,
  onMonth,
  onYear,
  onDismiss,
  onBack,
  onNext,
}: {
  month: string
  year: string
  error: string | null
  busy: boolean
  onMonth: (value: string) => void
  onYear: (value: string) => void
  onDismiss: () => void
  onBack: () => void
  onNext: () => void
}) {
  return (
    <SheetFrame
      peek="cat"
      title="When's your birthday?"
      step={{ filled: 1, label: 'Step 1 of 2' }}
      onDismiss={onDismiss}
      onBack={onBack}
    >
      <p className={`${styles.body} ${styles.center}`}>Just the month and year.</p>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          onNext()
        }}
        noValidate
      >
        <div className={styles.twoUp}>
          <Field id="birth-month" label="Month">
            <Select
              id="birth-month"
              aria-label="Month"
              value={month}
              onChange={(event) => onMonth(event.target.value)}
            >
              <option value="">Month</option>
              {MONTHS.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="birth-year" label="Year">
            <Select
              id="birth-year"
              aria-label="Year"
              value={year}
              onChange={(event) => onYear(event.target.value)}
            >
              <option value="">Year</option>
              {birthYears().map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" disabled={busy}>
          Next
        </Button>
      </form>
    </SheetFrame>
  )
}

export function GuestScreen({ onClose }: { onClose: () => void }) {
  return (
    <SheetFrame peek="bunny" title="Explore as a guest" onDismiss={onClose} showClose={false}>
      <p className={`${styles.body} ${styles.center}`}>
        Accounts are for visitors 13 and up, so we can&apos;t make one for you today.
      </p>
      <p className={`${styles.bodySmall} ${styles.center}`}>
        You can still wander the halls, look at the art and sit by the pond. Your character stays on
        this device.
      </p>
      <Button onClick={onClose}>Back to the museum</Button>
    </SheetFrame>
  )
}

export function SignUpScreen({
  email,
  password,
  news,
  emailError,
  passwordError,
  formError,
  busy,
  onEmail,
  onPassword,
  onNews,
  onDismiss,
  onBack,
  onSubmit,
  onSignIn,
}: {
  email: string
  password: string
  news: boolean
  emailError: SignUpEmailError
  passwordError: SignUpPasswordError
  formError: string | null
  busy: boolean
  onEmail: (value: string) => void
  onPassword: (value: string) => void
  onNews: (value: boolean) => void
  onDismiss: () => void
  onBack: () => void
  onSubmit: (event: React.FormEvent) => void
  onSignIn: () => void
}) {
  const emailMessage =
    emailError === 'taken' ? (
      <>
        That email already has an account.{' '}
        <TextLink onClick={onSignIn}>Sign in instead?</TextLink>
      </>
    ) : emailError === 'invalid' ? (
      'Use a real email and a password of 8 to 72 characters.'
    ) : null
  const passwordMessage =
    passwordError === 'weak'
      ? 'That password is too common. Try a longer one.'
      : passwordError === 'length'
        ? 'Use a real email and a password of 8 to 72 characters.'
        : passwordError === 'invalid'
          ? 'Use a real email and a password of 8 to 72 characters.'
          : null

  return (
    <SheetFrame
      peek="cat"
      title="Your email & password"
      titleSize="long"
      step={{ filled: 2, label: 'Step 2 of 2' }}
      onDismiss={onDismiss}
      onBack={onBack}
    >
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="signup-email" label="Email" error={emailMessage}>
          <TextInput
            id="signup-email"
            type="email"
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            invalid={emailError !== null}
            aria-describedby={emailError !== null ? 'signup-email-error' : undefined}
          />
        </Field>
        <Field id="signup-password" label="Password" error={passwordMessage}>
          <PasswordInput
            id="signup-password"
            value={password}
            onChange={(event) => onPassword(event.target.value)}
            placeholder="8 or more characters"
            autoComplete="new-password"
            invalid={passwordError !== null}
            aria-describedby={passwordError !== null ? 'signup-password-error' : undefined}
          />
        </Field>
        <CheckRow checked={news} onChange={onNews}>
          Email me museum news now and then
        </CheckRow>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <Button type="submit" disabled={busy}>
          Make my account
        </Button>
        <p className={styles.legal}>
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
      </form>
    </SheetFrame>
  )
}

export function CheckMailScreen({
  address,
  busy,
  disabledUntil,
  notice,
  error,
  onResend,
  onChangeAddress,
  onClose,
}: {
  address: string
  busy: boolean
  disabledUntil: number
  notice: string | null
  error: string | null
  onResend: () => void
  onChangeAddress: () => void
  onClose: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (disabledUntil <= Date.now()) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [disabledUntil])
  const resendDisabled = busy || now < disabledUntil

  return (
    <SheetFrame peek="percy" title="Check your mail" onDismiss={onClose} showClose={false}>
      <p className={`${styles.body} ${styles.center}`}>Percy is flying a letter to</p>
      <p className={styles.addressPill}>{address}</p>
      <p className={`${styles.bodySmall} ${styles.center}`}>
        Tap the link inside to confirm it&apos;s you. You can keep playing while you wait.
      </p>
      <Button onClick={onClose}>Keep playing</Button>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className={styles.inlineButtons}>
        <TextLink onClick={onResend} disabled={resendDisabled}>
          Send it again
        </TextLink>
        <TextLink onClick={onChangeAddress}>Wrong address?</TextLink>
      </div>
      <p className={`${styles.small} ${styles.center}`}>
        Not there? Look in spam for a letter from hello@tinymuseums.com.
      </p>
    </SheetFrame>
  )
}
