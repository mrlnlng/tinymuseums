'use client'

import { useEffect, useState } from 'react'
import { assetUrl } from '@/shared/lib/assets'
import { useMember, type MemberInfo } from '@/shared/lib/slots'
import { stampLabel, useWallet } from '@/features/economy'
import { useVisitorName, type NameError } from '@/features/presence/lib/useVisitorName'
import { memberSinceLabel } from '@/features/account/lib/format'
import styles from './AccountSheet.module.css'
import {
  Button,
  CheckIcon,
  Envelope,
  Field,
  Notice,
  PasswordInput,
  PencilIcon,
  Row,
  SheetFrame,
  Stamp,
  Switch,
  TextInput,
  TextLink,
} from './ui'

const FAILED = "Couldn't do that — try again in a moment."
const PASSWORD_FAILED =
  "That didn't work — check the current password, and try a new one of 8–72 characters that isn't easy to guess."
const NAME_ERRORS: Record<NameError, string> = {
  length: 'Use 2–20 characters.',
  characters: "Use letters, numbers, spaces and ' - . _ only.",
  contact: "Names can't hold web addresses or phone numbers.",
  reserved: 'That name is kept for the museum — try another.',
  blocked: "That name isn't allowed — try another.",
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
  const { refreshMember } = useMember()
  const visitorName = useVisitorName()
  const { balance } = useWallet()
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [nameBusy, setNameBusy] = useState(false)
  const [resendBusy, setResendBusy] = useState(false)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [resendError, setResendError] = useState<string | null>(null)
  const [resendDisabledUntil, setResendDisabledUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (resendDisabledUntil <= Date.now()) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [resendDisabledUntil])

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

  async function rerollName() {
    setNameBusy(true)
    setNameError(null)
    try {
      const failed = await visitorName.reroll()
      if (failed) setNameError(NAME_ERRORS[failed])
      else setRenaming(false)
    } finally {
      setNameBusy(false)
    }
  }

  async function resend() {
    setResendBusy(true)
    setResendNotice(null)
    setResendError(null)
    try {
      const response = await fetch('/api/me/verify/resend', {
        method: 'POST',
        headers: { 'X-TM-Member': member.id },
      })
      if (response.status === 204) {
        setResendNotice('Sent! Give it a minute.')
        setResendDisabledUntil(Date.now() + 30_000)
      } else if (response.status === 429) {
        setResendError('Try again in a bit.')
        setResendDisabledUntil(Date.now() + 30_000)
      } else if (response.status === 409) {
        await refreshMember()
        setResendNotice('Your email is confirmed.')
      } else {
        setResendError(FAILED)
      }
    } catch {
      setResendError(FAILED)
    } finally {
      setResendBusy(false)
    }
  }

  const resendDisabled = resendBusy || now < resendDisabledUntil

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
              <span className={styles.passName}>{displayName}</span>
              {name !== null ? (
                <button
                  type="button"
                  className={styles.pencil}
                  aria-label="Change name"
                  title="Change name"
                  onClick={() => {
                    setNameDraft(name)
                    setNameError(null)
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
              maxLength={40}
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
          <TextLink className={styles.alignCenter} onClick={() => void rerollName()} disabled={nameBusy}>
            Pick a name for me
          </TextLink>
        </form>
      ) : null}

      {!member.emailVerified ? (
        <div className={styles.nudge}>
          <Envelope />
          <span className={styles.nudgeText}>
            <span className={styles.nudgeTitle}>Confirm your email</span>
            <span className={styles.nudgeDesc}>So you can reset your password.</span>
          </span>
          <TextLink
            className={styles.nudgeLink}
            onClick={() => void resend()}
            disabled={resendDisabled}
          >
            Send again
          </TextLink>
        </div>
      ) : null}
      {resendNotice ? <Notice tone="ok">{resendNotice}</Notice> : null}
      {resendError ? <Notice tone="error">{resendError}</Notice> : null}

      <div className={styles.rows}>
        <Row title="Email & password" desc={member.email} onClick={onOpenEmail} />
        <Row title="Emails from us" desc={member.news ? 'Museum news is on' : 'Museum news is off'} onClick={onOpenEmails} />
        <Row title="Your data" desc="Download or delete" onClick={onOpenData} />
      </div>

      <Button variant="quiet" onClick={onSignOut}>
        Sign out
      </Button>
    </SheetFrame>
  )
}

type EmailFieldError = { field: 'email' | 'password' | 'form'; message: string } | null

export function EmailPasswordScreen({
  member,
  initialEmailOpen = false,
  onDismiss,
  onBack,
}: {
  member: MemberInfo
  initialEmailOpen?: boolean
  onDismiss: () => void
  onBack: () => void
}) {
  const { changePassword } = useMember()
  const [emailOpen, setEmailOpen] = useState(initialEmailOpen)
  const [newEmail, setNewEmail] = useState('')
  const [emailPassword, setEmailPassword] = useState('')
  const [emailError, setEmailError] = useState<EmailFieldError>(null)
  const [emailNotice, setEmailNotice] = useState<string | null>(null)
  const [emailBusy, setEmailBusy] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null)
  const [passwordBusy, setPasswordBusy] = useState(false)

  async function submitEmail(event: React.FormEvent) {
    event.preventDefault()
    setEmailBusy(true)
    setEmailError(null)
    setEmailNotice(null)
    try {
      const response = await fetch('/api/me/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-TM-Member': member.id },
        body: JSON.stringify({ email: newEmail, password: emailPassword }),
      })
      if (response.status === 202) {
        setEmailOpen(false)
        setNewEmail('')
        setEmailPassword('')
        setEmailNotice('Check your new inbox')
        return
      }
      if (response.status === 409) {
        setEmailError({ field: 'email', message: 'That email already has an account.' })
        return
      }
      if (response.status === 429) {
        setEmailError({ field: 'email', message: 'Try again in a bit.' })
        return
      }
      if (response.status === 400) {
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null
        setEmailError(
          body?.error === 'bad_credentials'
            ? { field: 'password', message: "That password doesn't match." }
            : { field: 'email', message: 'Use a real email.' },
        )
        return
      }
      setEmailError({ field: 'form', message: FAILED })
    } catch {
      setEmailError({ field: 'form', message: FAILED })
    } finally {
      setEmailBusy(false)
    }
  }

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault()
    setPasswordBusy(true)
    setPasswordError(null)
    setPasswordNotice(null)
    try {
      const ok = await changePassword(current, next)
      if (ok) {
        setPasswordOpen(false)
        setCurrent('')
        setNext('')
        setPasswordNotice('Password changed.')
        return
      }
      setPasswordError(PASSWORD_FAILED)
    } catch {
      setPasswordError(FAILED)
    } finally {
      setPasswordBusy(false)
    }
  }

  return (
    <SheetFrame
      title="Email & password"
      titleSize="short"
      onDismiss={onDismiss}
      onBack={onBack}
    >
      <div className={styles.infoBox}>
        <span className={styles.infoLabel}>Email</span>
        <span className={styles.infoValue}>{member.email}</span>
        {member.emailVerified ? (
          <span className={styles.confirmed}>
            <CheckIcon />
            Confirmed
          </span>
        ) : (
          <span className={styles.infoLabel}>Not confirmed yet</span>
        )}
      </div>
      <Button variant="quiet" onClick={() => setEmailOpen((value) => !value)} disabled={emailBusy}>
        Change email
      </Button>
      {emailNotice ? <Notice tone="ok">{emailNotice}</Notice> : null}
      {emailOpen ? (
        <form className={styles.form} onSubmit={submitEmail} noValidate>
          <Field
            id="change-email"
            label="New email"
            error={emailError?.field === 'email' ? emailError.message : null}
          >
            <TextInput
              id="change-email"
              type="email"
              value={newEmail}
              onChange={(event) => setNewEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              invalid={emailError?.field === 'email'}
            />
          </Field>
          <Field
            id="change-email-password"
            label="Current password"
            error={emailError?.field === 'password' ? emailError.message : null}
          >
            <PasswordInput
              id="change-email-password"
              value={emailPassword}
              onChange={(event) => setEmailPassword(event.target.value)}
              placeholder="Your password"
              autoComplete="current-password"
              invalid={emailError?.field === 'password'}
            />
          </Field>
          {emailError?.field === 'form' ? <Notice tone="error">{emailError.message}</Notice> : null}
          <div className={styles.inlineButtons}>
            <Button variant="quiet" disabled={emailBusy} onClick={() => setEmailOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={emailBusy}>
              Send confirmation
            </Button>
          </div>
        </form>
      ) : null}

      <div className={styles.infoBox}>
        <span className={styles.infoLabel}>Password</span>
        <span className={`${styles.infoValue} ${styles.dots}`}>••••••••</span>
      </div>
      <Button
        variant="quiet"
        onClick={() => setPasswordOpen((value) => !value)}
        disabled={passwordBusy}
      >
        Change password
      </Button>
      {passwordNotice ? <Notice tone="ok">{passwordNotice}</Notice> : null}
      {passwordOpen ? (
        <form className={styles.form} onSubmit={submitPassword} noValidate>
          <Field id="current-password" label="Current password">
            <PasswordInput
              id="current-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              placeholder="Your password"
              autoComplete="current-password"
            />
          </Field>
          <Field id="new-password" label="New password">
            <PasswordInput
              id="new-password"
              value={next}
              onChange={(event) => setNext(event.target.value)}
              placeholder="8 or more characters"
              autoComplete="new-password"
            />
          </Field>
          {passwordError ? <Notice tone="error">{passwordError}</Notice> : null}
          <div className={styles.inlineButtons}>
            <Button variant="quiet" disabled={passwordBusy} onClick={() => setPasswordOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={passwordBusy}>
              Save password
            </Button>
          </div>
        </form>
      ) : null}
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
      if (response.status === 409) setError('Confirm your email first.')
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
        Important letters, like password resets, always come. They aren&apos;t news, so they don&apos;t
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
  password,
  error,
  busy,
  onPassword,
  onDismiss,
  onBack,
  onSubmit,
}: {
  email: string
  password: string
  error: string | null
  busy: boolean
  onPassword: (value: string) => void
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
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <Field id="delete-password" label="Type your password to confirm" error={error}>
          <PasswordInput
            id="delete-password"
            value={password}
            onChange={(event) => onPassword(event.target.value)}
            placeholder="Your password"
            autoComplete="current-password"
            invalid={error !== null}
          />
        </Field>
        <div className={styles.inlineButtons}>
          <Button variant="quiet" disabled={busy} onClick={onBack}>
            Keep it
          </Button>
          <Button type="submit" variant="danger" disabled={busy}>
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
