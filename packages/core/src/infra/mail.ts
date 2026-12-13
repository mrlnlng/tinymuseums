import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { BRAND } from '../brand.ts'
import { env } from './env.ts'
import { enqueue } from './jobs.ts'

export type MessageKind = 'transactional' | 'notification'

export interface Message {
  to: string
  subject: string
  body: string
  html?: string
  kind: MessageKind
  headers?: Record<string, string>
}

export interface Mailer {
  send(message: Message): Promise<void>
}

function htmlEmail(paragraphs: string[], action?: { href: string; label: string }): string {
  const text = paragraphs
    .map((paragraph) => `<p style="margin:0 0 14px">${escapeHtml(paragraph)}</p>`)
    .join('')
  const link = action
    ? `<p style="margin:20px 0"><a href="${escapeHtml(action.href)}" style="color:#c22252;font-weight:bold">${escapeHtml(action.label)}</a></p>`
    : ''
  return htmlDocument(`${text}${link}`)
}

/**
 * A complete HTML document, with its language, character set and title in a head. Spam filters, Outlook's
 * among them, count HTML without a head or a declared character set against a sender.
 */
function htmlDocument(content: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(BRAND)}</title></head><body style="margin:0;padding:24px;background:#fff1d2;color:#6d402e;font-family:system-ui,sans-serif;font-size:16px;line-height:1.5"><div style="max-width:520px;margin:0 auto">${content}</div></body></html>`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

class ConsoleMailer implements Mailer {
  async send(message: Message): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      console.log(`[mail] ${message.kind} to ${message.to}: ${message.subject}`)
      return
    }
    console.log(
      `\n--- mail (${message.kind}) ---\nto:      ${message.to}\nsubject: ${message.subject}\n\n${message.body}\n------------\n`,
    )
  }
}

class FileMailer implements Mailer {
  private path = resolve('./.data/mail/outbox.log')

  async send(message: Message): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true })
    const body = process.env.NODE_ENV === 'production' ? '[body omitted in production]' : message.body
    await appendFile(
      this.path,
      `${new Date().toISOString()}\nkind: ${message.kind}\nto: ${message.to}\nsubject: ${message.subject}\n\n${body}\n\n---\n\n`,
    )
  }
}

class SesMailer implements Mailer {
  private client: SESv2Client | null = null

  async send(message: Message): Promise<void> {
    this.client ??= new SESv2Client({ region: env.sesRegion })
    const headers = Object.entries(message.headers ?? {}).map(([Name, Value]) => ({ Name, Value }))
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: env.mailFrom,
        Destination: { ToAddresses: [message.to] },
        ConfigurationSetName: env.sesConfigurationSet || undefined,
        Content: {
          Simple: {
            Subject: { Data: message.subject, Charset: 'UTF-8' },
            Body: {
              Text: { Data: message.body, Charset: 'UTF-8' },
              ...(message.html ? { Html: { Data: message.html, Charset: 'UTF-8' } } : {}),
            },
            ...(headers.length > 0 ? { Headers: headers } : {}),
          },
        },
      }),
    )
  }
}

let transport: Mailer | null = null

function getTransport(): Mailer {
  if (!transport) {
    transport =
      env.mailTransport === 'ses'
        ? new SesMailer()
        : env.mailTransport === 'file'
          ? new FileMailer()
          : new ConsoleMailer()
  }
  return transport
}

// The job handler is the only caller: every other send is queued so a mail outage never fails a request.
export async function deliverMail(message: Message): Promise<void> {
  await getTransport().send(message)
}

class QueueingMailer implements Mailer {
  async send(message: Message): Promise<void> {
    await enqueue('send_mail', { ...message })
  }
}

const queued: Mailer = new QueueingMailer()

export function getMailer(): Mailer {
  return queued
}

const DIRECT_SEND_MS = 4000

/**
 * Mail a player is waiting for (sign-in codes): on SES, send it during the request instead of waiting up to
 * a minute for the worker; if that fails or is slow, queue it as usual. A send that finishes after the
 * timeout can arrive twice, which is harmless for a code. Other transports always queue (dev and tests).
 */
export async function sendNow(message: Message): Promise<void> {
  if (env.mailTransport !== 'ses') return queued.send(message)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      deliverMail(message),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('direct send timed out')), DIRECT_SEND_MS)
      }),
    ])
  } catch (error) {
    console.warn('[mail] direct send failed, queued instead:', error instanceof Error ? error.message : error)
    await queued.send(message)
  } finally {
    clearTimeout(timer)
  }
}

function accountLink(path: string, token: string): string {
  return `${env.publicBaseUrl}${path}?token=${encodeURIComponent(token)}`
}

/** RFC 8058 headers: one names the endpoint, the other says a POST is enough. */
export function listUnsubscribeHeaders(url: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${url}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}

export function followConfirmation(artistName: string, confirmToken: string): Omit<Message, 'to'> {
  const url = accountLink('/follow/confirm', confirmToken)
  return {
    kind: 'transactional',
    subject: `Confirm you want to hear from ${artistName}`,
    body: [
      `You asked to be told when ${artistName} hangs new work in ${BRAND}.`,
      '',
      `Confirm here: ${url}`,
      '',
      'If this was not you, ignore this and nothing happens.',
    ].join('\n'),
    html: htmlEmail(
      [
        `You asked to be told when ${artistName} hangs new work in ${BRAND}.`,
        'If this was not you, ignore this email and nothing happens.',
      ],
      { href: url, label: 'Confirm' },
    ),
  }
}

export function newWorkNotice(
  artistName: string,
  slug: string,
  unsubscribeToken: string,
): Omit<Message, 'to'> {
  const url = `${env.publicBaseUrl}/a/${slug}`
  const unsubscribe = accountLink('/follow/unsubscribe', unsubscribeToken)
  return {
    kind: 'notification',
    subject: `${artistName} has hung new work`,
    body: [
      `${artistName} has put something new on the wall.`,
      '',
      `Go and look: ${url}`,
      '',
      `You are getting this because you asked to hear when ${artistName} hangs new work.`,
      `Stop these emails: ${unsubscribe}`,
    ].join('\n'),
    html: htmlEmail(
      [
        `${artistName} has put something new on the wall.`,
        `You are getting this because you asked to hear when ${artistName} hangs new work.`,
      ],
      { href: url, label: 'Go and look' },
    ),
    headers: listUnsubscribeHeaders(unsubscribe),
  }
}

export function inquiryNotice(
  pieceTitle: string,
  fromEmail: string,
  body: string,
): Omit<Message, 'to'> {
  return {
    kind: 'transactional',
    subject: `Someone asked about "${pieceTitle}"`,
    body: [
      `A visitor asked about "${pieceTitle}".`,
      '',
      `From: ${fromEmail}`,
      '',
      body,
      '',
      `Reply to them directly — ${BRAND} is not involved in the sale.`,
    ].join('\n'),
    html: htmlEmail([
      `A visitor asked about "${pieceTitle}".`,
      `From: ${fromEmail}`,
      body,
      `Reply to them directly — ${BRAND} is not involved in the sale.`,
    ]),
  }
}

export function verifyEmailMessage(token: string): Omit<Message, 'to'> {
  const url = accountLink('/account/verify', token)
  return {
    kind: 'transactional',
    subject: 'Confirm your email',
    body: [
      `Hello from ${BRAND}.`,
      '',
      'Someone made an account with this email address. If that was you, confirm it here:',
      url,
      '',
      'The link works for 24 hours. If this was not you, ignore this email and nothing happens.',
    ].join('\n'),
    html: htmlEmail(
      [
        `Hello from ${BRAND}.`,
        'Someone made an account with this email address. If that was you, confirm it below.',
        'The link works for 24 hours. If this was not you, ignore this email and nothing happens.',
      ],
      { href: url, label: 'Confirm my email' },
    ),
  }
}

/** The passwordless sign-in code. The code itself is the only action, so it is set large in the HTML. */
export function emailCodeMessage(code: string): Omit<Message, 'to'> {
  const html = htmlDocument(
    `<p style="margin:0 0 14px">Your Tiny Museums code is:</p><p style="margin:0 0 14px;font-size:36px;font-weight:bold;letter-spacing:0.18em">${escapeHtml(code)}</p><p style="margin:0 0 14px">It works for 10 minutes.</p><p style="margin:0 0 14px">If you didn't ask for this, ignore this email.</p>`,
  )
  return {
    kind: 'transactional',
    subject: `Your Tiny Museums code: ${code}`,
    body: [
      'Your Tiny Museums code is:',
      '',
      code,
      '',
      'It works for 10 minutes.',
      '',
      "If you didn't ask for this, ignore this email.",
    ].join('\n'),
    html,
  }
}

/** Sent once when too many wrong sign-in codes lock an address for the day. */
export function codeLockedMessage(): Omit<Message, 'to'> {
  return {
    kind: 'transactional',
    subject: 'Someone is trying to sign in to your Tiny Museums account',
    body: [
      'Someone typed too many wrong sign-in codes for this address today, so we have paused sign-in codes for it for a day.',
      '',
      "If that was you, wait a day and ask for a new code. If it wasn't, you don't need to do anything: your account is safe and nobody got in.",
    ].join('\n'),
    html: htmlEmail([
      'Someone typed too many wrong sign-in codes for this address today, so we have paused sign-in codes for it for a day.',
      "If that was you, wait a day and ask for a new code. If it wasn't, you don't need to do anything: your account is safe and nobody got in.",
    ]),
  }
}

/** Sent when a sign-in code is asked for an address that has no account (no code is included). */
export function noAccountEmailMessage(): Omit<Message, 'to'> {
  return {
    kind: 'transactional',
    subject: 'No Tiny Museums account for this address yet',
    body: [
      "There's no Tiny Museums account for this address yet.",
      '',
      'Open the game and choose Make an account to make one.',
    ].join('\n'),
    html: htmlEmail([
      "There's no Tiny Museums account for this address yet.",
      'Open the game and choose Make an account to make one.',
    ]),
  }
}

export function passwordResetMessage(token: string): Omit<Message, 'to'> {
  const url = accountLink('/account/reset', token)
  return {
    kind: 'transactional',
    subject: 'Reset your password',
    body: [
      `Someone asked to reset the password for this ${BRAND} account.`,
      '',
      'Choose a new one here:',
      url,
      '',
      'The link works for 1 hour. If this was not you, ignore this email — your password has not changed.',
    ].join('\n'),
    html: htmlEmail(
      [
        `Someone asked to reset the password for this ${BRAND} account.`,
        'The link works for 1 hour. If this was not you, ignore this email — your password has not changed.',
      ],
      { href: url, label: 'Choose a new password' },
    ),
  }
}

export function passwordChangedMessage(): Omit<Message, 'to'> {
  return {
    kind: 'transactional',
    subject: 'Your password was changed',
    body: [
      `The password for your ${BRAND} account was changed just now.`,
      '',
      'If this was you, there is nothing to do.',
      'If it was not you, reply to this email and we will help.',
    ].join('\n'),
    html: htmlEmail([
      `The password for your ${BRAND} account was changed just now.`,
      'If this was you, there is nothing to do. If it was not you, reply to this email and we will help.',
    ]),
  }
}

export function emailChangeConfirmation(token: string): Omit<Message, 'to'> {
  const url = accountLink('/account/email', token)
  return {
    kind: 'transactional',
    subject: 'Confirm your new email',
    body: [
      `Someone asked to use this email address for a ${BRAND} account.`,
      '',
      'Confirm it here:',
      url,
      '',
      'The link works for 24 hours. If this was not you, ignore this email — the account keeps its old address.',
    ].join('\n'),
    html: htmlEmail(
      [
        `Someone asked to use this email address for a ${BRAND} account.`,
        'The link works for 24 hours. If this was not you, ignore this email — the account keeps its old address.',
      ],
      { href: url, label: 'Confirm this email' },
    ),
  }
}

export function emailChangedMessage(): Omit<Message, 'to'> {
  return {
    kind: 'transactional',
    subject: 'Your email was changed',
    body: [
      `The email address for your ${BRAND} account was changed just now.`,
      '',
      'This address will not receive account email any more.',
      'If this was not you, reply to this email and we will help.',
    ].join('\n'),
    html: htmlEmail([
      `The email address for your ${BRAND} account was changed just now.`,
      'This address will not receive account email any more. If this was not you, reply to this email and we will help.',
    ]),
  }
}

export function accountDeletedMessage(): Omit<Message, 'to'> {
  return {
    kind: 'transactional',
    subject: 'Your account was deleted',
    body: [
      `Your ${BRAND} account was deleted, and the data linked to it was removed.`,
      '',
      'This is the last email we will send to this address.',
      'If you did not ask for this, reply to this email or write to hello@tinymuseums.com and we will help.',
    ].join('\n'),
    html: htmlEmail([
      `Your ${BRAND} account was deleted, and the data linked to it was removed.`,
      'This is the last email we will send to this address. If you did not ask for this, reply to this email or write to hello@tinymuseums.com and we will help.',
    ]),
  }
}

export interface MuseumNews {
  subject: string
  body: string
}

/** A museum-news email: no account content, with the why-line, postal address and one-click opt-out. */
export function museumNewsMessage(news: MuseumNews, unsubscribeToken: string): Omit<Message, 'to'> {
  const url = accountLink('/account/unsubscribe', unsubscribeToken)
  const why = `You are getting this because you asked to hear museum news from ${BRAND}.`
  const postal = env.mailPostalAddress
  const paragraphs = news.body
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)

  return {
    kind: 'notification',
    subject: news.subject,
    body: [...paragraphs, '', why, `Unsubscribe: ${url}`, ...(postal ? ['', postal] : [])].join('\n'),
    html: htmlEmail([...paragraphs, why, ...(postal ? [postal] : [])], { href: url, label: 'Unsubscribe' }),
    headers: listUnsubscribeHeaders(url),
  }
}
