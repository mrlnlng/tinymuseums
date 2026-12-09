'use client'

import { useState } from 'react'
import styles from '@/features/account/components/AccountSheet.module.css'
import { Button, Notice } from '@/features/account/components/ui'

export default function UnsubscribeAction({ token }: { token: string | null }) {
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
      const response = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      if (response.status === 204) {
        setDone(true)
      } else if (response.status === 400) {
        setExpired(true)
      } else {
        setError('Something went wrong. Try again in a moment.')
      }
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
        <h1 className={styles.title}>Museum news is off</h1>
        <p className={`${styles.body} ${styles.center}`}>
          Changed your mind? Turn it back on in the game&apos;s account settings.
        </p>
        <a className={styles.button} href="/">
          Walk the museum
        </a>
      </>
    )
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <h1 className={styles.title}>Museum news</h1>
      <p className={`${styles.body} ${styles.center}`}>
        One tap turns off museum news for this account. Account emails, like password resets, still
        reach you.
      </p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button type="submit" disabled={busy}>
        {busy ? 'One moment…' : 'Turn off museum news'}
      </Button>
    </form>
  )
}
