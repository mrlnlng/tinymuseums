'use client'

import { useEffect, useState } from 'react'
import { assetUrl } from '@/shared/lib/assets'
import { useMember, type MemberInfo } from '@/shared/lib/slots'
import { stampLabel, useWallet } from '@/features/economy'
import { useVisitorName, type NameError } from '@/features/presence/lib/useVisitorName'
import { memberSinceLabel } from '@/features/account/lib/format'
import type { CodeError } from '@/features/account/lib/code'
import styles from './AccountSheet.module.css'
import { CodeInput, ResendCode, codeErrorText } from './CodeScreen'
import {
  Button,
  CheckIcon,
  Field,
  Notice,
  PencilIcon,
  Row,
  SheetFrame,
  Stamp,
  Switch,
  TextInput,
  TextLink,
} from './ui'

const FAILED = "Couldn't do that — try again in a moment."
const NAME_ERRORS: Record<NameError, string> = {
  length: 'Use 2–20 characters.',
  characters: "Use letters, numbers, spaces and ' - . _ only.",
  contact: "Names can't hold web addresses or phone numbers.",
  reserved: 'That name is kept for the museum — try another.',
  blocked: "That name isn't allowed — try another.",
  taken: 'That name is taken. Try another.',
  failed: FAILED,
}

export function AccountHomeScreen({
  member,
  onDismiss,
  onOpenEmail,
  onOpenEmails,
  onOpenData,
  onSignOut,
}: {
  member: MemberInfo
  onDismiss: () => void
  onOpenEmail: () => void
  onOpenEmails: () => void
  onOpenData: () => void
  onSignOut: () => void
}) {
  const visitorName = useVisitorName()
  const { balance } = useWallet()
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [nameBusy, setNameBusy] = useState(false)
  const [nameSuggestions, setNameSuggestions] = useState<string[]>([])

  const since = memberSinceLabel(member.memberSince)
  const stamps = balance === null ? null : stampLabel(balance)
  const meta = [since ? `Member since ${since}` : null, stamps].filter(Boolean).join(' · ')
  const name = visitorName.name
  const displayName = name ?? 'Your name'

  async function submitRename(event: React.FormEvent) {
    event.preventDefault()
    setNameBusy(true)
    setNameError(null)
    try {
      const failed = await visitorName.choose(nameDraft)
      if (failed) setNameError(NAME_ERRORS[failed])
      else setRenaming(false)
    } finally {
      setNameBusy(false)
    }
  }

  async function suggestNames() {
    setNameBusy(true)
    setNameError(null)
    try {
      const suggestions = await visitorName.suggest()
      if (suggestions) setNameSuggestions(suggestions)
      else setNameError(FAILED)
    } finally {
      setNameBusy(false)
    }
  }

  return (
    <SheetFrame title="Your account" titleSize="long" onDismiss={onDismiss}>
      <div className={styles.pass}>
        <div className={styles.passHead}>
          <span className={styles.passLabel}>MUSEUM PASS</span>
          <Stamp className={styles.passStamp} />
        </div>
        <div className={styles.passBody}>
          <span className={styles.avatar}>
            <img src={assetUrl('bunny')} alt="" aria-hidden="true" />
          </span>
          <div className={styles.passText}>
            <div className={styles.passNameRow}>
              <span className={displayName.includes('_') ? `${styles.passName} ${styles.passHandle}` : styles.passName}>
                {displayName}
              </span>
              {name !== null ? (
                <button
                  type="button"
                  className={styles.pencil}
                  aria-label="Change name"
                  title="Change name"
                  onClick={() => {
                    setNameDraft(name)
                    setNameError(null)
                    setNameSuggestions([])
                    setRenaming(true)
                  }}
                >
                  <PencilIcon />
                </button>
              ) : null}
            </div>
            {meta ? <span className={styles.passMeta}>{meta}</span> : null}
            {member.emailVerified ? (
              <span className={styles.confirmed}>
                <CheckIcon />
                Email confirmed
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {renaming ? (
        <form className={styles.form} onSubmit={submitRename}>
          <Field id="account-name" label="Your name in the museum" error={nameError}>
            <TextInput
              id="account-name"
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              placeholder="Your name in the museum"
              autoComplete="nickname"
              maxLength={20}
              invalid={nameError !== null}
              autoFocus
            />
          </Field>
          <div className={styles.inlineButtons}>
            <Button
              variant="quiet"
              disabled={nameBusy}
              onClick={() => {
                setRenaming(false)
                setNameError(null)
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={nameBusy}>
              Save
            </Button>
          </div>
          {nameSuggestions.length > 0 ? (
            <div className={styles.nameSuggestions} role="group" aria-label="Suggested usernames">
              {nameSuggestions.map((suggestion) => (
                <TextLink key={suggestion} disabled={nameBusy} onClick={() => {
                  setNameDraft(suggestion)
                  setNameError(null)
                }}>
                  {suggestion}
                </TextLink>
              ))}
            </div>
          ) : null}
          <TextLink className={styles.alignCenter} onClick={() => void suggestNames()} disabled={nameBusy}>
            {nameSuggestions.length ? 'Reroll suggestions' : 'Suggest names'}
          </TextLink>
        </form>
      ) : null}

      <div className={styles.rows}>
        <Row title="Email" desc={member.email} onClick={onOpenEmail} />
        <Row title="Emails from us" desc={member.news ? 'Museum news is on' : 'Museum news is off'} onClick={onOpenEmails} />
        <Row title="Your data" desc="Download or delete" onClick={onOpenData} />
      </div>

      <Button variant="quiet" onClick={onSignOut}>
        Sign out
      </Button>
    </SheetFrame>
  )
}

export function EmailScreen({
  member,
  onDismiss,
  onBack,
}: {
  member: MemberInfo
  onDismiss: () => void
  onBack: () => void
}) {
  return (
    <SheetFrame title="Your email" titleSize="short" onDismiss={onDismiss} onBack={onBack}>
      <div className={styles.infoBox}>
        <span className={styles.infoLabel}>Email</span>
        <span className={styles.infoValue}>{member.email}</span>
        {member.emailVerified ? (
          <span className={styles.confirmed}>
            <CheckIcon />
            Confirmed
          </span>
        ) : null}
      </div>
      <p className={`${styles.bodySmall} ${styles.center}`}>
        Sign-in codes go here. There&apos;s no password to remember or change.
      </p>
      <p className={`${styles.small} ${styles.center}`}>
        Need to move your account to another address? Write to{' '}
        <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a>.
      </p>
    </SheetFrame>
  )
}

export function EmailsScreen({
  member,
  onDismiss,
  onBack,
}: {
  member: MemberInfo
  onDismiss: () => void
  onBack: () => void
}) {
  const { refreshMember } = useMember()
  const [on, setOn] = useState(member.news)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => setOn(member.news), [member.news])

  async function toggle(nextOn: boolean) {
    setBusy(true)
    setError(null)
    setNotice(null)
    setOn(nextOn)
    try {
      const response = await fetch('/api/me/news', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-TM-Member': member.id },
        body: JSON.stringify({ on: nextOn }),
      })
      if (response.ok) {
        const body = (await response.json().catch(() => null)) as { news?: unknown } | null
        setOn(typeof body?.news === 'boolean' ? body.news : nextOn)
        await refreshMember()
        setNotice(nextOn ? 'Museum news emails are on.' : 'Museum news emails are off.')
        return
      }
      setOn(member.news)
      if (response.status === 409) setError('Sign in again with an email code, then try.')
      else if (response.status === 404) setNotice("Museum news emails aren't available yet.")
      else setError(FAILED)
    } catch {
      setOn(member.news)
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetFrame title="Emails from us" titleSize="short" onDismiss={onDismiss} onBack={onBack}>
      <div className={styles.row}>
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>Museum news</span>
          <span className={styles.rowDesc}>
            New artists and seasonal events, a few times a year.
          </span>
        </span>
        <Switch on={on} label="Museum news" disabled={busy} onChange={(value) => void toggle(value)} />
      </div>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p className={`${styles.small} ${styles.center}`}>
        Important letters, like sign-in codes, always come. They aren&apos;t news, so they don&apos;t
        need a switch.
      </p>
    </SheetFrame>
  )
}

export function YourDataScreen({
  onDismiss,
  onBack,
  onDelete,
}: {
  onDismiss: () => void
  onBack: () => void
  onDelete: () => void
}) {
  const { exportData } = useMember()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function download() {
    setBusy(true)
    setNotice(null)
    setError(null)
    try {
      const blob = await exportData()
      if (blob === null) {
        setError("Couldn't fetch your data — try again in a moment.")
        return
      }
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `tiny-museum-data-${new Date().toISOString().slice(0, 10)}.json`
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Your download should be starting.')
    } catch {
      setError("Couldn't fetch your data — try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetFrame title="Your data" titleSize="short" onDismiss={onDismiss} onBack={onBack}>
      <div className={styles.rows}>
        <Row
          title={busy ? 'Preparing your file…' : 'Download my data'}
          desc="A copy of everything we keep, as a file"
          onClick={() => void download()}
          disabled={busy}
        />
        <Row
          title="Privacy policy"
          desc="What we keep and why"
          href="/privacy"
          external
        />
      </div>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className={styles.divider} />
      <Button variant="dangerQuiet" onClick={onDelete}>
        Delete my account
      </Button>
    </SheetFrame>
  )
}

export function DeleteScreen({
  email,
  code,
  error,
  notice,
  busy,
  resendBusy,
  resendUntil,
  onCode,
  onResend,
  onDismiss,
  onBack,
  onSubmit,
}: {
  email: string
  code: string
  error: CodeError | null
  notice: string | null
  busy: boolean
  resendBusy: boolean
  resendUntil: number
  onCode: (value: string) => void
  onResend: () => void
  onDismiss: () => void
  onBack: () => void
  onSubmit: (event: React.FormEvent) => void
}) {
  return (
    <SheetFrame
      title="Delete your account?"
      titleSize="short"
      onDismiss={onDismiss}
      onBack={onBack}
      showClose={false}
    >
      <p className={styles.body}>This takes away, for good:</p>
      <ul className={styles.list}>
        <li>your room and decorations</li>
        <li>your stamps, fish and photos</li>
        <li>your name and email</li>
      </ul>
      <p className={styles.small}>
        It can&apos;t be undone. We&apos;ll send a goodbye note to {email}.
      </p>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="delete-code" label="6-digit delete code" error={codeErrorText(error)}>
          <CodeInput id="delete-code" value={code} onChange={onCode} invalid={error !== null} autoFocus />
        </Field>
        <ResendCode
          className={styles.alignCenter}
          busy={busy || resendBusy}
          until={resendUntil}
          onResend={onResend}
        />
        <div className={styles.inlineButtons}>
          <Button variant="quiet" disabled={busy} onClick={onBack}>
            Keep it
          </Button>
          <Button type="submit" variant="danger" disabled={busy || code.length !== 6}>
            Delete
          </Button>
        </div>
      </form>
    </SheetFrame>
  )
}

export function GoodbyeScreen({ onDismiss }: { onDismiss: () => void }) {
  return (
    <SheetFrame peek="bunny" title="Your account is deleted" titleSize="short" onDismiss={onDismiss} showClose={false}>
      <p className={`${styles.body} ${styles.center}`}>
        Thanks for visiting. You can keep exploring as a guest any time.
      </p>
      <Button onClick={onDismiss}>Back to the museum</Button>
    </SheetFrame>
  )
}

export function DirtyScreen({
  busy,
  onCancel,
  onContinue,
}: {
  busy: boolean
  onCancel: () => void
  onContinue: () => void
}) {
  return (
    <SheetFrame title="Not saved yet" titleSize="short" onDismiss={onCancel}>
      <p className={`${styles.body} ${styles.center}`}>
        Some of your saved things haven&apos;t reached the server yet — continuing would lose them.
      </p>
      <div className={styles.inlineButtons}>
        <Button variant="quiet" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={busy} onClick={onContinue}>
          Continue anyway
        </Button>
      </div>
    </SheetFrame>
  )
}
