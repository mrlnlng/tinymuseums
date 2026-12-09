'use client'

import Link from 'next/link'
import { useState } from 'react'

export default function UnsubscribeAction({ token }: { token: string }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      if (!response.ok) throw new Error('request failed')
      setDone(true)
    } catch {
      setError('Something went wrong. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <>
        <p className="notice ok" role="status">
          Museum news is off for this account.
        </p>
        <p>Changed your mind? Turn it back on in the game's account settings.</p>
        <Link className="button" href="/">
          Walk the museum
        </Link>
      </>
    )
  }

  return (
    <form onSubmit={submit}>
      {error ? (
        <p className="notice bad" role="alert">
          {error}
        </p>
      ) : null}
      <button className="button" type="submit" disabled={busy}>
        {busy ? 'One moment…' : 'Turn off museum news'}
      </button>
    </form>
  )
}
