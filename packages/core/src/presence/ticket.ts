// Web Crypto only, so the Next route (Node) signs and the Cloudflare room verifies with one code path.

import { isCatalogItem } from '../economy/catalog.ts'
import { isHome } from './protocol.ts'

export interface Ticket {
  /** Random per tab; never a member id. */
  pid: string
  name: string
  /** Room base, e.g. "hall-e12" or "atelier". */
  room: string
  /** Expiry, ms since the epoch. */
  exp: number
  /** Catalog ids this member owns; absent on older tickets, which mean none. */
  own?: string[]
  /** The member's own room slug, shown to others so they can visit. */
  home?: string
  /** A signed-in member: guests may read the room's chat but not send to it. */
  member?: true
  /** The owner marked this member as verified; others see a badge beside the name. */
  verified?: true
  /**
   * An installed app's ticket (plan 4.2): it connects with no browser Origin, so the room admits it only
   * with this, once, and it lives NATIVE_TICKET_TTL_MS.
   */
  kind?: 'native'
}

export const TICKET_TTL_MS = 10 * 60 * 1000
// Short, because the room cannot ask whether the account or its session still exists.
export const NATIVE_TICKET_TTL_MS = 60 * 1000
// Fixed, not the catalog size, so a ticket from a newer site still fits an older room server.
const MAX_OWN = 256
// On the wire the badge rides in `own`: a room server from before it drops ids it does not know, while
// a new field would make it refuse the ticket and turn the visitor away.
const VERIFIED = 'badge:verified'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
    return Uint8Array.from(binary, (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}

type HmacKey = ReturnType<typeof crypto.subtle.importKey>

const keys = new Map<string, HmacKey>()

function keyFor(secret: string): HmacKey {
  let key = keys.get(secret)
  if (!key) {
    key = crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
    keys.set(secret, key)
  }
  return key
}

export async function signTicket({ verified, ...ticket }: Ticket, secret: string): Promise<string> {
  const wire = verified ? { ...ticket, own: [...(ticket.own ?? []), VERIFIED] } : ticket
  const body = toBase64Url(encoder.encode(JSON.stringify(wire)))
  const signature = await crypto.subtle.sign('HMAC', await keyFor(secret), encoder.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

function isOwn(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_OWN &&
    value.every((item) => typeof item === 'string' && item.length <= 64) &&
    new Set(value).size === value.length
  )
}

function isTicket(value: unknown): value is Ticket {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const t = value as Record<string, unknown>
  const optional = ('own' in t ? 1 : 0) + ('home' in t ? 1 : 0) + ('kind' in t ? 1 : 0) + ('member' in t ? 1 : 0)
  return (
    Object.keys(t).length === 4 + optional &&
    (!('kind' in t) || t.kind === 'native') &&
    (!('member' in t) || t.member === true) &&
    (!('own' in t) || isOwn(t.own)) &&
    (!('home' in t) || isHome(t.home)) &&
    typeof t.pid === 'string' && /^[A-Za-z0-9_-]{8,32}$/.test(t.pid) &&
    typeof t.name === 'string' && t.name.length > 0 && t.name.length <= 40 &&
    typeof t.room === 'string' && t.room.length <= 40 &&
    typeof t.exp === 'number' && Number.isSafeInteger(t.exp)
  )
}

export async function verifyTicket(token: string, secret: string, now = Date.now()): Promise<Ticket | null> {
  if (token.length > 4000) return null
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined) return null
  const signatureBytes = fromBase64Url(signature)
  const bodyBytes = fromBase64Url(body)
  if (!signatureBytes || !bodyBytes) return null
  const valid = await crypto.subtle.verify('HMAC', await keyFor(secret), signatureBytes, encoder.encode(body))
  if (!valid) return null
  let ticket: unknown
  try {
    ticket = JSON.parse(decoder.decode(bodyBytes))
  } catch {
    return null
  }
  if (!isTicket(ticket) || ticket.exp <= now) return null
  // Ids this server's catalog does not know yet are dropped, not refused: the site that signed the
  // ticket may be newer, and its visitor should still join, just without the new piece showing.
  const own = ticket.own ?? []
  return { ...ticket, own: own.filter(isCatalogItem), ...(own.includes(VERIFIED) ? { verified: true as const } : {}) }
}

/**
 * A visit pass: the room's proof that a room's owner said "Let them in" (presence room-logic.ts, the
 * visit ask). It lets its bearer into that one room for a minute, even while the door says Closed; the
 * site checks it wherever it decides room entry (canView). Signed under its own key, so a pass is never
 * a ticket and a ticket never a pass.
 */
export interface VisitPass {
  /** The owner's room slug, from the owner's own ticket. */
  room: string
  exp: number
}

export const VISIT_PASS_TTL_MS = 60 * 1000
const passKey = (secret: string) => `visit-pass:${secret}`

export async function signPass(pass: VisitPass, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(pass)))
  const signature = await crypto.subtle.sign('HMAC', await keyFor(passKey(secret)), encoder.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

/** The room a pass lets its bearer into, or null when it is forged, expired or not a pass. */
export async function verifyPass(token: unknown, secret: string, now = Date.now()): Promise<string | null> {
  if (typeof token !== 'string' || token.length > 400) return null
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined) return null
  const signatureBytes = fromBase64Url(signature)
  const bodyBytes = fromBase64Url(body)
  if (!signatureBytes || !bodyBytes) return null
  const valid = await crypto.subtle.verify('HMAC', await keyFor(passKey(secret)), signatureBytes, encoder.encode(body))
  if (!valid) return null
  let pass: unknown
  try {
    pass = JSON.parse(decoder.decode(bodyBytes))
  } catch {
    return null
  }
  if (!pass || typeof pass !== 'object' || Array.isArray(pass)) return null
  const p = pass as Record<string, unknown>
  if (Object.keys(p).length !== 2 || !isHome(p.room) || typeof p.exp !== 'number' || !Number.isSafeInteger(p.exp)) return null
  return p.exp > now ? p.room : null
}

/**
 * A rock, paper, scissors win receipt: the room's proof that this round was won (presence room.ts signs
 * it into the winner's result). The winner's page hands it to the site (api/presence/rps-win), which pays
 * the stamps once per round key through the wallet's claims. Signed under its own key, like the pass.
 */
export interface WinReceipt {
  /** The room's own game id and round, e.g. "k3j9...-2"; the wallet's idempotency key. */
  round: string
  exp: number
}

export const WIN_RECEIPT_TTL_MS = 10 * 60 * 1000
const winKey = (secret: string) => `rps-win:${secret}`
const ROUND_KEY = /^[A-Za-z0-9_-]{8,40}-\d{1,6}$/

export async function signWin(receipt: WinReceipt, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(receipt)))
  const signature = await crypto.subtle.sign('HMAC', await keyFor(winKey(secret)), encoder.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

/** The round a receipt pays for, or null when it is forged, expired or not a receipt. */
export async function verifyWin(token: unknown, secret: string, now = Date.now()): Promise<string | null> {
  if (typeof token !== 'string' || token.length > 400) return null
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined) return null
  const signatureBytes = fromBase64Url(signature)
  const bodyBytes = fromBase64Url(body)
  if (!signatureBytes || !bodyBytes) return null
  const valid = await crypto.subtle.verify('HMAC', await keyFor(winKey(secret)), signatureBytes, encoder.encode(body))
  if (!valid) return null
  let receipt: unknown
  try {
    receipt = JSON.parse(decoder.decode(bodyBytes))
  } catch {
    return null
  }
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return null
  const r = receipt as Record<string, unknown>
  if (Object.keys(r).length !== 2 || typeof r.round !== 'string' || !ROUND_KEY.test(r.round) || typeof r.exp !== 'number' || !Number.isSafeInteger(r.exp)) return null
  return r.exp > now ? r.round : null
}
