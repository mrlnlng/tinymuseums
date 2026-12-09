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

export async function signTicket(ticket: Ticket, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(ticket)))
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
  return { ...ticket, own: (ticket.own ?? []).filter(isCatalogItem) }
}
