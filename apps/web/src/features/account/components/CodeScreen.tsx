'use client'

import { useEffect, useState } from 'react'
import type { CodeError } from '@/features/account/lib/code'
import styles from './AccountSheet.module.css'
import { Button, Field, Notice, SheetFrame, TextInput, TextLink } from './ui'

const FAILED = "Couldn't do that — try again in a moment."

export function codeErrorText(error: CodeError | null): string | null {
  if (error === null) return null
  if (error.kind === 'wrong_code') {
    if (error.attemptsLeft === null) return "That code didn't match."
    if (error.attemptsLeft === 1) return "That code didn't match. 1 try left."
    return `That code didn't match. ${error.attemptsLeft} tries left.`
  }
  if (error.kind === 'expired') return 'That code has expired — send a new one below.'
  if (error.kind === 'limited') return 'Too many tries. Wait a little, then try again.'
  return FAILED
}

function useCountdown(until: number): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    if (until <= Date.now()) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [until])

  return Math.max(0, Math.ceil((until - now) / 1000))
}

export function ResendCode({
  busy,
  until,
  onResend,
  className,
}: {
  busy: boolean
  until: number
  onResend: () => void
  className?: string
}) {
  const remaining = useCountdown(until)
  return (
    <TextLink className={className} onClick={onResend} disabled={busy || remaining > 0}>
      {remaining > 0 ? `Resend in ${remaining}s` : 'Send a new code'}
    </TextLink>
  )
}

export function CodeInput({
  id,
  value,
  onChange,
  invalid,
  autoFocus,
  className,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  invalid?: boolean
  autoFocus?: boolean
  className?: string
}) {
  return (
    <TextInput
      id={id}
      className={`${styles.codeInput} ${className ?? ''}`}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]*"
      maxLength={6}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder="123456"
      autoCapitalize="off"
      spellCheck={false}
      invalid={invalid}
      autoFocus={autoFocus}
      aria-describedby={invalid ? `${id}-error` : undefined}
    />
  )
}

export function CodeScreen({
  email,
  code,
  error,
  busy,
  resendUntil,
  resendBusy = false,
  notice,
  submitLabel = 'Sign in',
  onChangeEmail,
  onCode,
  onSubmit,
  onResend,
  onDismiss,
  onBack,
}: {
  email: string
  code: string
  error: CodeError | null
  busy: boolean
  resendUntil: number
  resendBusy?: boolean
  notice?: string | null
  submitLabel?: string
  onChangeEmail: () => void
  onCode: (value: string) => void
  onSubmit: (event: React.FormEvent) => void
  onResend: () => void
  onDismiss: () => void
  onBack: () => void
}) {
  return (
    <SheetFrame peek="percy" title="Enter your code" onDismiss={onDismiss} onBack={onBack}>
      <p className={`${styles.bodySmall} ${styles.center}`}>We sent a 6-digit code to</p>
      <p className={styles.addressPill}>{email}</p>
      <p className={`${styles.bodySmall} ${styles.center}`}>
        Wrong address? <TextLink onClick={onChangeEmail}>Change it</TextLink>
      </p>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="email-code" label="6-digit code" error={codeErrorText(error)}>
          <CodeInput
            id="email-code"
            value={code}
            onChange={onCode}
            invalid={error !== null}
            autoFocus
          />
        </Field>
        {notice ? <Notice tone="ok">{notice}</Notice> : null}
        <Button type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Checking…' : submitLabel}
        </Button>
        <ResendCode
          className={styles.alignCenter}
          busy={busy || resendBusy}
          until={resendUntil}
          onResend={onResend}
        />
      </form>
      <p className={`${styles.small} ${styles.center}`}>
        It works for 10 minutes. Not there? Look in your spam or junk folder for an email from hello@tinymuseums.com.
      </p>
    </SheetFrame>
  )
}
