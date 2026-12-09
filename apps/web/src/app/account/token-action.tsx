'use client'

import { useState, type ReactNode } from 'react'
import styles from '@/features/account/components/AccountSheet.module.css'
import {
  Button,
  Envelope,
  Field,
  Notice,
  PasswordInput,
  Stamp,
} from '@/features/account/components/ui'

export type TokenAction = 'verify' | 'reset' | 'email'

const ENDPOINT: Record<TokenAction, string> = {
  verify: '/api/me/verify',
  reset: '/api/me/password/reset',
  email: '/api/me/email/confirm',
}

const WEAK = 'That password is too common. Try a longer one.'

export default function AccountTokenAction({
  token,
  action,
  title,
  body,
  picture,
  label,
  titleSize = 'normal',
  successTitle,
  successBody,
  successCta,
}: {
  token: string | null
  action: TokenAction
  title: string
  body?: ReactNode
  picture?: 'envelope'
  label: string
  titleSize?: 'normal' | 'long' | 'short'
  successTitle: string
  successBody: string
  successCta: string
}) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [expired, setExpired] = useState(token === null)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (token === null) return
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(ENDPOINT[action], {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'reset' ? { token, password } : { token }),
      })
      if (response.ok) {
        setDone(true)
        return
      }
      const data = (await response.json().catch(() => null)) as { error?: unknown } | null
      const code = typeof data?.error === 'string' ? data.error : 'invalid'
      if (code === 'expired' || code === 'invalid') {
        setExpired(true)
        return
      }
      if (code === 'weak_password') {
        setError(WEAK)
        return
      }
      setError('Something went wrong. Try again in a moment.')
    } catch {
      setError('Something went wrong. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  if (expired) {
    return (
      <>
        <h1 className={styles.title}>That link has expired</h1>
        <p className={`${styles.body} ${styles.center}`}>
          Ask for a new one from your account in the museum.
        </p>
        <a className={styles.button} href="/">
          Go to the museum
        </a>
      </>
    )
  }

  if (done) {
    return (
      <>
        <Stamp className={styles.stampPicture} />
        <h1 className={styles.title}>{successTitle}</h1>
        <p className={`${styles.body} ${styles.center}`}>{successBody}</p>
        <a className={styles.button} href="/">
          {successCta}
        </a>
      </>
    )
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      {picture === 'envelope' ? <Envelope className={styles.picture} /> : null}
      <h1
        className={`${styles.title} ${titleSize === 'long' ? styles.titleLong : titleSize === 'short' ? styles.titleShort : ''}`}
      >
        {title}
      </h1>
      {body ? <p className={`${styles.body} ${styles.center}`}>{body}</p> : null}
      {action === 'reset' ? (
        <Field id="reset-password" label="New password" error={error}>
          <PasswordInput
            id="reset-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="8 or more characters"
            autoComplete="new-password"
            invalid={error !== null}
          />
        </Field>
      ) : null}
      {action !== 'reset' && error ? <Notice tone="error">{error}</Notice> : null}
      <Button type="submit" disabled={busy}>
        {busy ? 'One moment…' : label}
      </Button>
      {action === 'reset' ? (
        <p className={`${styles.small} ${styles.center}`}>
          Saving signs you out on your other devices, just in case.
        </p>
      ) : null}
    </form>
  )
}
