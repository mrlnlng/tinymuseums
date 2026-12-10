'use client'

import styles from './AccountSheet.module.css'
import { Button, Field, Notice, SheetFrame, TextInput, TextLink } from './ui'

export type SignInEmailError = 'invalid' | 'limited' | 'failed' | null

export function signInEmailMessage(error: SignInEmailError): string | null {
  if (error === 'invalid') return 'Use a real email address.'
  if (error === 'limited') return 'Too many tries. Wait a little, then try again.'
  if (error === 'failed') return "Couldn't do that — try again in a moment."
  return null
}

export function SignInScreen({
  email,
  error,
  formError,
  busy,
  onEmail,
  onDismiss,
  onCreate,
  onSubmit,
}: {
  email: string
  error: SignInEmailError
  formError: string | null
  busy: boolean
  onEmail: (value: string) => void
  onDismiss: () => void
  onCreate: () => void
  onSubmit: (event: React.FormEvent) => void
}) {
  return (
    <SheetFrame peek="cat" title="Welcome back" onDismiss={onDismiss}>
      <p className={`${styles.body} ${styles.center}`}>
        Type your email and we&apos;ll send you a 6-digit code. No password to remember.
      </p>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="signin-email" label="Email" error={signInEmailMessage(error)}>
          <TextInput
            id="signin-email"
            type="email"
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            invalid={error !== null}
            aria-describedby={error !== null ? 'signin-email-error' : undefined}
            autoFocus
          />
        </Field>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <Button type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Email me a code'}
        </Button>
        <p className={`${styles.bodySmall} ${styles.center}`}>
          New here? <TextLink onClick={onCreate}>Make an account</TextLink>
        </p>
      </form>
    </SheetFrame>
  )
}
