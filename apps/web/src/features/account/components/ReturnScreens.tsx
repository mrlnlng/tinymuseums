'use client'

import styles from './AccountSheet.module.css'
import {
  Button,
  Field,
  Notice,
  PasswordInput,
  SheetFrame,
  TextInput,
  TextLink,
} from './ui'

export function SignInScreen({
  email,
  password,
  passwordError,
  formError,
  busy,
  onEmail,
  onPassword,
  onDismiss,
  onForgot,
  onCreate,
  onSubmit,
}: {
  email: string
  password: string
  passwordError: string | null
  formError: string | null
  busy: boolean
  onEmail: (value: string) => void
  onPassword: (value: string) => void
  onDismiss: () => void
  onForgot: () => void
  onCreate: () => void
  onSubmit: (event: React.FormEvent) => void
}) {
  return (
    <SheetFrame peek="cat" title="Welcome back" onDismiss={onDismiss}>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="signin-email" label="Email">
          <TextInput
            id="signin-email"
            type="email"
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            autoFocus
          />
        </Field>
        <Field id="signin-password" label="Password" error={passwordError}>
          <PasswordInput
            id="signin-password"
            value={password}
            onChange={(event) => onPassword(event.target.value)}
            placeholder="Your password"
            autoComplete="current-password"
            invalid={passwordError !== null}
            aria-describedby={passwordError !== null ? 'signin-password-error' : undefined}
          />
        </Field>
        <TextLink className={styles.alignEnd} onClick={onForgot}>
          Forgot password?
        </TextLink>
        {formError ? <Notice tone="error">{formError}</Notice> : null}
        <Button type="submit" disabled={busy}>
          Sign in
        </Button>
        <p className={`${styles.bodySmall} ${styles.center}`}>
          New here? <TextLink onClick={onCreate}>Make an account</TextLink>
        </p>
      </form>
    </SheetFrame>
  )
}

export function ForgotScreen({
  email,
  busy,
  onEmail,
  onDismiss,
  onBack,
  onSubmit,
}: {
  email: string
  busy: boolean
  onEmail: (value: string) => void
  onDismiss: () => void
  onBack: () => void
  onSubmit: (event: React.FormEvent) => void
}) {
  return (
    <SheetFrame
      peek="percy"
      title="Forgot your password?"
      titleSize="long"
      onDismiss={onDismiss}
      onBack={onBack}
    >
      <p className={`${styles.body} ${styles.center}`}>
        Type your email and Percy will bring you a link to make a new one.
      </p>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="forgot-email" label="Email">
          <TextInput
            id="forgot-email"
            type="email"
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            autoFocus
          />
        </Field>
        <Button type="submit" disabled={busy}>
          Send me a link
        </Button>
      </form>
    </SheetFrame>
  )
}

export function ForgotSentScreen({
  email,
  onDismiss,
  onBackToSignIn,
}: {
  email: string
  onDismiss: () => void
  onBackToSignIn: () => void
}) {
  return (
    <SheetFrame peek="percy" title="Check your mail" onDismiss={onDismiss} showClose={false}>
      <p className={`${styles.body} ${styles.center}`}>
        If {email} has an account, a link is on its way. It works for one hour.
      </p>
      <Button variant="quiet" onClick={onBackToSignIn}>
        Back to sign in
      </Button>
      <p className={`${styles.small} ${styles.center}`}>
        Not there? Look in spam for a letter from hello@tinymuseums.com.
      </p>
    </SheetFrame>
  )
}
