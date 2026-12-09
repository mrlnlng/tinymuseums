'use client'

import { useId, useState, type ReactNode } from 'react'
import { assetUrl } from '@/shared/lib/assets'
import styles from './AccountSheet.module.css'

export type PeekName = 'bunny' | 'cat' | 'percy'
export type TitleSize = 'normal' | 'long' | 'short'

const PEEK_ASSET = {
  bunny: 'account/peek-bunny',
  cat: 'account/peek-cat',
  percy: 'account/peek-percy',
} as const

const PEEK_CARD = {
  bunny: styles.cardPeekBunny,
  cat: styles.cardPeekCat,
  percy: styles.cardPeekPercy,
} as const

export function peekCardClass(peek: PeekName): string {
  return PEEK_CARD[peek]
}

export function Peek({ name }: { name: PeekName }) {
  return <img className={styles.peek} src={assetUrl(PEEK_ASSET[name])} alt="" aria-hidden="true" />
}

export function Progress({ filled, label }: { filled: 1 | 2; label: string }) {
  return (
    <div className={styles.progress}>
      <p className={styles.step}>{label}</p>
      <div className={styles.bars} aria-hidden="true">
        <span className={`${styles.bar} ${filled >= 1 ? styles.barOn : ''}`} />
        <span className={`${styles.bar} ${filled >= 2 ? styles.barOn : ''}`} />
      </div>
    </div>
  )
}

export function RoundButton({
  side,
  label,
  onClick,
}: {
  side: 'left' | 'right'
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`${styles.round} ${side === 'left' ? styles.roundLeft : styles.roundRight}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {side === 'left' ? <ChevronLeft /> : <CloseIcon />}
    </button>
  )
}

export function SheetFrame({
  layerRef,
  peek,
  title,
  titleSize = 'normal',
  step,
  onDismiss,
  onBack,
  showClose = true,
  children,
}: {
  layerRef?: React.RefObject<HTMLDivElement | null>
  peek?: PeekName
  title: ReactNode
  titleSize?: TitleSize
  step?: { filled: 1 | 2; label: string }
  onDismiss: () => void
  onBack?: () => void
  showClose?: boolean
  children: ReactNode
}) {
  const titleId = useId()
  const pad = onBack || showClose ? styles.padButtons : peek ? styles.padPeek : ''
  const layer = `${styles.layer} ${peek ? styles.layerPeek : ''}`
  const card = [styles.card, peek ? styles.cardWithPeek : '', peek ? peekCardClass(peek) : '', pad]
    .filter(Boolean)
    .join(' ')
  return (
    <div ref={layerRef} className={layer} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        className={styles.scrim}
        aria-label="Close"
        tabIndex={-1}
        onClick={onDismiss}
      />
      <div className={card}>
        {peek ? <Peek name={peek} /> : null}
        {onBack ? <RoundButton side="left" label="Back" onClick={onBack} /> : null}
        {showClose ? <RoundButton side="right" label="Close" onClick={onDismiss} /> : null}
        <div className={styles.head}>
          {step ? <Progress filled={step.filled} label={step.label} /> : null}
          <h1
            id={titleId}
            className={`${styles.title} ${titleSize === 'long' ? styles.titleLong : titleSize === 'short' ? styles.titleShort : ''}`}
          >
            {title}
          </h1>
        </div>
        <div className={styles.scroll}>{children}</div>
      </div>
    </div>
  )
}

type ButtonVariant = 'primary' | 'quiet' | 'danger' | 'dangerQuiet'

const VARIANT: Record<ButtonVariant, string> = {
  primary: '',
  quiet: styles.quiet,
  danger: styles.danger,
  dangerQuiet: styles.dangerQuiet,
}

export function Button({
  variant = 'primary',
  className,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      {...props}
      type={type}
      className={`${styles.button} ${VARIANT[variant]} ${className ?? ''}`}
    />
  )
}

export function TextLink({
  className,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} type={type} className={`${styles.textLink} ${className ?? ''}`} />
  )
}

export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string
  label: string
  error?: ReactNode
  children: ReactNode
}) {
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? (
        <p className={styles.fieldError} id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function TextInput({
  invalid,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      {...props}
      className={`${styles.input} ${invalid ? styles.inputError : ''} ${className ?? ''}`}
    />
  )
}

export function PasswordInput({
  id,
  invalid,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className={styles.inputWrap}>
      <input
        {...props}
        id={id}
        type={show ? 'text' : 'password'}
        className={`${styles.input} ${invalid ? styles.inputError : ''}`}
        aria-invalid={invalid || undefined}
      />
      <button
        type="button"
        className={styles.eye}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        onClick={() => setShow((value) => !value)}
      >
        <EyeIcon open={show} />
      </button>
    </div>
  )
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={styles.selectWrap}>
      <select {...props} className={`${styles.select} ${className ?? ''}`}>
        {children}
      </select>
      <svg
        className={styles.selectChevron}
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  )
}

export function CheckRow({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className={styles.check}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

export function Row({
  title,
  desc,
  onClick,
  href,
  external = false,
  disabled = false,
}: {
  title: string
  desc?: string
  onClick?: () => void
  href?: string
  external?: boolean
  disabled?: boolean
}) {
  const content = (
    <>
      <span className={styles.rowText}>
        <span className={styles.rowTitle}>{title}</span>
        {desc ? <span className={styles.rowDesc}>{desc}</span> : null}
      </span>
      <ChevronRight />
    </>
  )
  if (href) {
    return (
      <a
        className={styles.row}
        href={href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noreferrer' : undefined}
      >
        {content}
      </a>
    )
  }
  return (
    <button type="button" className={styles.row} onClick={onClick} disabled={disabled}>
      {content}
    </button>
  )
}

export function Switch({
  on,
  label,
  disabled,
  onChange,
}: {
  on: boolean
  label: string
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`${styles.switch} ${on ? styles.switchOn : ''}`}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span className={styles.knob} />
    </button>
  )
}

export function Notice({ tone = 'plain', children }: { tone?: 'plain' | 'error' | 'ok'; children: ReactNode }) {
  return (
    <p
      className={`${styles.notice} ${tone === 'error' ? styles.noticeError : tone === 'ok' ? styles.noticeOk : ''}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {children}
    </p>
  )
}

export function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5 9-10" />
    </svg>
  )
}

export function ChevronRight() {
  return (
    <svg
      className={styles.chevron}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

function ChevronLeft() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {open ? <path d="M4 20L20 4" /> : null}
    </svg>
  )
}

export function PencilIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  )
}

export function Envelope({ className }: { className?: string }) {
  return <img className={className} src={assetUrl('account/envelope')} alt="" aria-hidden="true" />
}

export function Stamp({ className }: { className?: string }) {
  return <img className={className} src={assetUrl('account/stamp')} alt="" aria-hidden="true" />
}
