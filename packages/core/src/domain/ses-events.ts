import { createVerify } from 'node:crypto'
import { transaction } from '../infra/db.ts'
import { env } from '../infra/env.ts'

export type SnsMessageType = 'Notification' | 'SubscriptionConfirmation' | 'UnsubscribeConfirmation'
export type EmailStatus = 'bounced' | 'complained'
export type SesEventResult = 'ok' | 'invalid'

export interface SnsEnvelope {
  Type: SnsMessageType
  MessageId: string
  Message: string
  Timestamp: string
  TopicArn: string
  SignatureVersion: '1' | '2'
  Signature: string
  SigningCertURL?: string
  SigningCertUrl?: string
  Subject?: string
  SubscribeURL?: string
  UnsubscribeURL?: string
  Token?: string
}

const SNS_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com$/i

/** Only HTTPS SNS hosts may be fetched, so a signed message cannot point us at an internal address. */
export function isSnsCertificateUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (
    url.protocol === 'https:' &&
    (url.port === '' || url.port === '443') &&
    url.username === '' &&
    url.password === '' &&
    SNS_HOST.test(url.hostname) &&
    url.pathname.endsWith('.pem')
  )
}

function isSnsUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (
    url.protocol === 'https:' &&
    (url.port === '' || url.port === '443') &&
    url.username === '' &&
    url.password === '' &&
    SNS_HOST.test(url.hostname)
  )
}

const certificateCache = new Map<string, Promise<string>>()

async function fetchSnsCertificate(url: string): Promise<string> {
  if (!isSnsCertificateUrl(url)) throw new Error('Refusing a signing certificate outside AWS SNS')
  const cached = certificateCache.get(url)
  if (cached) return cached

  const pending = (async () => {
    const response = await fetch(url, { redirect: 'error' })
    if (!response.ok) throw new Error(`SNS certificate fetch returned ${response.status}`)
    const pem = await response.text()
    if (!pem.includes('BEGIN CERTIFICATE')) throw new Error('SNS certificate response was not a PEM certificate')
    return pem
  })()
  certificateCache.set(url, pending)
  pending.catch(() => certificateCache.delete(url))
  return pending
}

async function confirmSubscription(url: string): Promise<boolean> {
  if (!isSnsUrl(url)) return false
  const response = await fetch(url, { redirect: 'error' })
  if (!response.ok) throw new Error(`SNS subscription confirmation returned ${response.status}`)
  return true
}

function asEnvelope(raw: unknown): SnsEnvelope | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const type = value.Type
  if (type !== 'Notification' && type !== 'SubscriptionConfirmation' && type !== 'UnsubscribeConfirmation') {
    return null
  }
  if (value.SignatureVersion !== '1' && value.SignatureVersion !== '2') return null
  for (const field of ['MessageId', 'Message', 'Timestamp', 'TopicArn', 'Signature'] as const) {
    if (typeof value[field] !== 'string' || value[field] === '') return null
  }
  if (value.Subject !== undefined && typeof value.Subject !== 'string') return null
  if (value.SigningCertURL !== undefined && typeof value.SigningCertURL !== 'string') return null
  if (value.SigningCertUrl !== undefined && typeof value.SigningCertUrl !== 'string') return null
  if (value.SubscribeURL !== undefined && typeof value.SubscribeURL !== 'string') return null
  if (value.UnsubscribeURL !== undefined && typeof value.UnsubscribeURL !== 'string') return null
  if (value.Token !== undefined && typeof value.Token !== 'string') return null
  return value as unknown as SnsEnvelope
}

/** SNS signs the field name and value pairs in this fixed order, each followed by one newline. */
export function snsStringToSign(message: SnsEnvelope): string | null {
  const fields =
    message.Type === 'Notification'
      ? ['Message', 'MessageId', ...(message.Subject === undefined ? [] : ['Subject']), 'Timestamp', 'TopicArn', 'Type']
      : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']

  let canonical = ''
  for (const field of fields) {
    const value = (message as unknown as Record<string, unknown>)[field]
    if (typeof value !== 'string') return null
    canonical += `${field}\n${value}\n`
  }
  return canonical
}

export async function verifySnsSignature(
  message: SnsEnvelope,
  fetchCertificate: (url: string) => Promise<string> = fetchSnsCertificate,
): Promise<boolean> {
  const certificateUrl = message.SigningCertURL ?? message.SigningCertUrl
  if (!certificateUrl || !isSnsCertificateUrl(certificateUrl)) return false

  const canonical = snsStringToSign(message)
  if (!canonical) return false

  let signature: Buffer
  try {
    signature = Buffer.from(message.Signature, 'base64')
  } catch {
    return false
  }
  if (signature.length === 0) return false

  try {
    const certificate = await fetchCertificate(certificateUrl)
    const verifier = createVerify(message.SignatureVersion === '1' ? 'RSA-SHA1' : 'RSA-SHA256')
    verifier.update(canonical)
    verifier.end()
    return verifier.verify(certificate, signature)
  } catch {
    return false
  }
}

/** A hard bounce or a complaint suppresses news and leaves a consent row, so the reason is on record. */
export async function recordEmailStatus(email: string, status: EmailStatus): Promise<boolean> {
  const canonical = email.trim().toLowerCase()
  if (canonical.length === 0 || canonical.length > 254) return false

  return transaction(async (client) => {
    const updated = await client.query<{ id: string }>(
      `update members set email_status = $2, news_opt_in = false
        where email = $1
        returning id`,
      [canonical, status],
    )
    const member = updated.rows[0]
    if (!member) return false

    await client.query(
      `insert into member_consents (member_id, topic, opted_in, source)
       values ($1, 'news', false, 'bounce')`,
      [member.id],
    )
    return true
  })
}

interface SesEvent {
  notificationType?: string
  bounce?: { bounceType?: string; bouncedRecipients?: Array<{ emailAddress?: string }> }
  complaint?: { complainedRecipients?: Array<{ emailAddress?: string }> }
  mail?: { destination?: string[] }
}

function parseSesEvent(text: string): SesEvent | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? (parsed as SesEvent) : null
  } catch {
    return null
  }
}

function recipients(event: SesEvent, kind: 'bounce' | 'complaint'): string[] {
  const listed =
    kind === 'bounce'
      ? event.bounce?.bouncedRecipients?.map((recipient) => recipient.emailAddress)
      : event.complaint?.complainedRecipients?.map((recipient) => recipient.emailAddress)
  const fallback = event.mail?.destination ?? []
  return [...new Set([...(listed ?? []), ...fallback])].filter(
    (email): email is string => typeof email === 'string' && email.length > 0,
  )
}

async function applySesEvent(event: SesEvent): Promise<void> {
  if (event.notificationType === 'Complaint') {
    for (const email of recipients(event, 'complaint')) await recordEmailStatus(email, 'complained')
  }
  if (event.notificationType === 'Bounce' && event.bounce?.bounceType === 'Permanent') {
    for (const email of recipients(event, 'bounce')) await recordEmailStatus(email, 'bounced')
  }
}

export interface SesEventDeps {
  fetchCertificate?: (url: string) => Promise<string>
  fetchSubscription?: (url: string) => Promise<void>
  expectedTopicArn?: string
}

/**
 * Verifies the SNS envelope and applies SES bounce/complaint events. SubscriptionConfirmation is
 * confirmed by fetching its SubscribeURL. Throws when that fetch fails so SNS tries again.
 */
export async function handleSesEvent(raw: unknown, deps: SesEventDeps = {}): Promise<SesEventResult> {
  const message = asEnvelope(raw)
  if (!message) return 'invalid'

  const expectedTopic = deps.expectedTopicArn ?? env.snsTopicArn
  if (expectedTopic && message.TopicArn !== expectedTopic) return 'invalid'
  if (!(await verifySnsSignature(message, deps.fetchCertificate))) return 'invalid'

  if (message.Type === 'SubscriptionConfirmation') {
    if (!message.SubscribeURL) return 'invalid'
    const confirmed = await (deps.fetchSubscription ?? confirmSubscription)(message.SubscribeURL)
    return confirmed === false ? 'invalid' : 'ok'
  }
  if (message.Type === 'Notification') {
    const event = parseSesEvent(message.Message)
    if (event) await applySesEvent(event)
  }
  return 'ok'
}
