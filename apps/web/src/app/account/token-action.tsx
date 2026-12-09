'use client'

import Link from 'next/link'
import { useState } from 'react'

export type TokenAction = 'verify' | 'reset' | 'email'

const ENDPOINT: Record<TokenAction, string> = {
  verify: '/api/me/verify',
  reset: '/api/me/password/reset',
  email: '/api/me/email/confirm',
}

const MESSAGES: Record<string, string> = {
  expired: 'That link has expired. Ask for a new one.',
  invalid: 'That link is not valid any more. Ask for a new one.',
  weak_password: 'Choose a password that is not common or known to have leaked.',
}

export default function AccountTokenAction({
  token,
  action,
  label,
  success,
}: {
  token: string
  action: TokenAction
  label: string
  success: string
}) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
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
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null
      setError(MESSAGES[typeof body?.error === 'string' ? body.error : 'invalid'] ?? MESSAGES.invalid)
    } catch {
      setError('Something went wrong. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <>
        <p role="status">{success}</p>
        <Link className="button" href="/">
          Walk the museum
        </Link>
      </>
    )
  }

  return (
    <form onSubmit={submit}>
      {action === 'reset' ? (
        <div className="field">
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </div>
      ) : null}

      {error ? (
        <p className="notice bad" role="alert">
          {error}
        </p>
      ) : null}

      <button className="button" type="submit" disabled={busy}>
        {busy ? 'One moment…' : label}
      </button>
    </form>
  )
}
