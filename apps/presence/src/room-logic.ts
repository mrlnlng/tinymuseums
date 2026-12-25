import { FREE_CHARACTERS, itemIdFor } from '@tiny/core/economy'
import { checkMessage } from '@tiny/core/presence/messages'
import { MAX_HOLDS, rpsOutcome, type AskKind, type ClientMessage, type RpsChoice, type Item, type Look, type Motion, type Peer, type ServerMessage, type Ticket } from '@tiny/core/presence/wire'

export const HELLO_TIMEOUT_MS = 5000
/** A visitor's tab sends at least every 4 s, even hidden; silence past this is a lost connection. */
export const GHOST_MS = 15_000
export const SWEEP_MS = 10_000
/** Connections from one address that have not yet shown a ticket; more are refused. */
export const MAX_WAITING_PER_IP = 4
const STATE_BURST = 10
const STATES_PER_SECOND = 6
/** At most one message this often, so speech bubbles stay readable. */
export const SAY_GAP_MS = 1500
const STRIKES_TO_CLOSE = 40
/** One ask per target this often (a visit ask), so nobody is pestered. */
export const ASK_GAP_MS = 30_000
/** An ask the target has not answered in this long is over (their notice closes itself after 20 s). */
export const ASK_WAIT_MS = 22_000
/** A rock, paper, scissors game with no pick, play again or answer in this long is over for both. */
export const RPS_QUIET_MS = 30_000

/** Kept on each socket with serializeAttachment, so it survives the room hibernating. */
export interface Attachment {
  room: string
  /** The connecting address, kept only to limit connections that never show a ticket. */
  ip: string
  joinedAt: number
  heardAt: number
  pid: string | null
  name: string | null
  last: Motion | null
  /** What this visitor holds; released when the socket goes. */
  holds: Item[]
  /** Catalog ids from the signed ticket; others see only these pieces and characters. */
  own: string[]
  /** The visitor's own room, from the ticket. */
  home?: string
  /** A signed-in member, from the ticket: guests may listen but not speak. */
  member?: true
  /** Marked by the museum's owner, from the ticket. */
  verified?: true
  /** Connected with no browser Origin (an installed app): admitted only with a native ticket. */
  native?: true
  tokens: number
  refilledAt: number
  saidAt: number
  strikes: number
  /** This visitor's one open ask: whom, and when. */
  ask?: { to: string; at: number; kind: AskKind }
  /** When this visitor last asked each other visitor, kept ASK_GAP_MS. */
  asked?: Record<string, number>
  /**
   * This visitor's rock, paper, scissors game: with whom, the game's id (both players share it), the
   * round, this visitor's pick (never sent to the other before the result), whether the round is over
   * and they pressed Play again, the score [theirs, the other's], and when the game last moved.
   */
  rps?: { with: string; id: string; round: number; pick?: RpsChoice; done: boolean; again: boolean; score: [number, number]; at: number }
  /** Closing, or replaced by a newer socket with the same pid: no longer in the room. */
  gone: boolean
}

export function newAttachment(room: string, now: number, ip = '', native = false): Attachment {
  return {
    room, ip, joinedAt: now, heardAt: now, pid: null, name: null, last: null, holds: [], own: [],
    tokens: STATE_BURST, refilledAt: now, saidAt: 0, strikes: 0, gone: false, ...(native ? { native: true as const } : {}),
  }
}

const aboutOf = ({ home, verified }: Attachment) => ({ ...(home ? { home } : {}), ...(verified ? { verified } : {}) })

/** Room places go to admitted visitors only, so unticketed sockets can't fill a room. */
export function roomFull(attachments: Attachment[], capacity: number): boolean {
  return attachments.filter(present).length >= capacity
}

/** Too many sockets from this address are waiting without a ticket. */
export function tooManyWaiting(attachments: Attachment[], ip: string): boolean {
  return ip !== '' && attachments.filter((a) => a.pid === null && !a.gone && a.ip === ip).length >= MAX_WAITING_PER_IP
}

/** Those still in the room: admitted, and not closing. */
export const present = (attachment: Attachment): boolean => attachment.pid !== null && !attachment.gone

/** spent: this native ticket was already used to join; a native ticket admits once. */
export function admitted(attachment: Attachment, ticket: Ticket | null, spent = false): Attachment | null {
  if (!ticket || ticket.room !== attachment.room.replace(/-s\d+$/, '')) return null
  if (attachment.native && ticket.kind !== 'native') return null
  if (ticket.kind === 'native' && spent) return null
  return {
    ...attachment, pid: ticket.pid, name: ticket.name, own: ticket.own ?? [],
    ...(ticket.home ? { home: ticket.home } : {}), ...(ticket.member ? { member: true as const } : {}),
    ...(ticket.verified ? { verified: true as const } : {}),
  }
}

export function ownedLook(look: Look, own: readonly string[]): Look {
  const owned = new Set(own)
  const piece = (slot: 'costume' | 'bow', id: string | null) =>
    id !== null && owned.has(itemIdFor(slot, id)) ? id : null
  const kind =
    (FREE_CHARACTERS as readonly string[]).includes(look.kind) ||
    owned.has(itemIdFor('character', look.kind))
      ? look.kind
      : 'bunny'
  return { kind, costume: piece('costume', look.costume), bow: piece('bow', look.bow) }
}

/** Tops and shoes are costumes in the catalog; one the visitor hasn't kept is not shown to others. */
export function ownedTop(top: string | null, own: readonly string[]): string | null {
  return top !== null && own.includes(itemIdFor('costume', top)) ? top : null
}

export function peerOf(attachment: Attachment): Peer | null {
  return present(attachment) && attachment.name && attachment.last
    ? { pid: attachment.pid!, name: attachment.name, ...aboutOf(attachment), ...attachment.last }
    : null
}

export function holdsOf(attachments: Attachment[]): Partial<Record<Item, string>> {
  const holds: Partial<Record<Item, string>> = {}
  for (const attachment of attachments) {
    if (!present(attachment)) continue
    for (const item of attachment.holds) holds[item] = attachment.pid!
  }
  return holds
}

/** Gone quiet: never said hello, or a lost connection that never closed. */
export function stale(attachment: Attachment, now: number): boolean {
  return attachment.pid === null ? now - attachment.joinedAt >= HELLO_TIMEOUT_MS : now - attachment.heardAt >= GHOST_MS
}

/** What the others hear when a visitor leaves: they go, and so do their holds. */
export function farewell(attachment: Attachment): ServerMessage[] {
  if (!present(attachment)) return []
  return [{ t: 'leave', pid: attachment.pid! }, ...attachment.holds.map((item): ServerMessage => ({ t: 'held', item, pid: null }))]
}

export type Send = { to: 'others' | 'all' | 'self'; message: ServerMessage } | { to: 'pid'; pid: string; message: ServerMessage }

export interface Outcome {
  attachment: Attachment
  send?: Send
  /** More messages after `send` (a game's start or result reaches both players). */
  also?: Send[]
  /** Another visitor's attachment, changed by this message (an answered ask closes the asker's). */
  peer?: Attachment
  close?: { code: number; reason: string }
}

function strike(attachment: Attachment): Outcome {
  const next = { ...attachment, strikes: attachment.strikes + 1 }
  return next.strikes >= STRIKES_TO_CLOSE ? { attachment: next, close: { code: 1008, reason: 'too many messages' } } : { attachment: next }
}

/** Spends one message from the visitor's budget, or strikes when it is empty. */
function spend(attachment: Attachment, now: number): Attachment | null {
  const tokens = Math.min(STATE_BURST, attachment.tokens + ((now - attachment.refilledAt) / 1000) * STATES_PER_SECOND)
  return tokens < 1 ? null : { ...attachment, tokens: tokens - 1, refilledAt: now }
}

/**
 * Every message after hello. Identity comes from the attachment, never from the message, and
 * claims are settled against the others in one synchronous step, so the first claim wins.
 */
export function onMessage(attachment: Attachment, message: ClientMessage | null, now: number, others: Attachment[]): Outcome {
  if (!attachment.pid || !attachment.name) return { attachment, close: { code: 1008, reason: 'hello first' } }
  const { pid, name } = attachment
  const heard = { ...attachment, heardAt: now }
  if (!message) return strike(heard)
  switch (message.t) {
    case 'hello':
      return strike(heard)
    case 'leave':
      return { attachment: heard, close: { code: 1000, reason: 'left' } }
    case 'say': {
      // A guest hears the room but never reaches it; no strike, since the client hides the input.
      if (!attachment.member) return { attachment: heard }
      const paid = spend(heard, now)
      if (!paid) return strike({ ...heard, tokens: 0, refilledAt: now })
      if (now - paid.saidAt < SAY_GAP_MS) return { attachment: paid, send: { to: 'self', message: { t: 'refused', reason: 'too-soon' } } }
      // A refused message is a mistake more often than abuse, so it costs no strike.
      const check = checkMessage(message.text)
      if (!check.ok) return { attachment: paid, send: { to: 'self', message: { t: 'refused', reason: check.reason } } }
      return { attachment: { ...paid, saidAt: now }, send: { to: 'others', message: { t: 'said', pid, text: check.text } } }
    }
    case 'state': {
      const paid = spend(heard, now)
      if (!paid) return strike({ ...heard, tokens: 0, refilledAt: now })
      if (heard.last && message.seq <= heard.last.seq) return { attachment: heard }
      const { t: _t, ...motion } = message
      const safe = { ...motion, look: ownedLook(motion.look, paid.own), ...(motion.top === undefined ? {} : { top: ownedTop(motion.top, paid.own) }), ...(motion.shoes === undefined ? {} : { shoes: ownedTop(motion.shoes, paid.own) }) }
      return { attachment: { ...paid, last: safe }, send: { to: 'others', message: { t: 'state', pid, name, ...aboutOf(paid), ...safe } } }
    }
    case 'claim': {
      const paid = spend(heard, now)
      if (!paid) return strike({ ...heard, tokens: 0, refilledAt: now })
      if (paid.holds.includes(message.item)) return { attachment: paid, send: { to: 'self', message: { t: 'held', item: message.item, pid } } }
      const holder = holdsOf(others)[message.item]
      if (holder) return { attachment: paid, send: { to: 'self', message: { t: 'held', item: message.item, pid: holder } } }
      if (paid.holds.length >= MAX_HOLDS) return strike(paid)
      return {
        attachment: { ...paid, holds: [...paid.holds, message.item] },
        send: { to: 'all', message: { t: 'held', item: message.item, pid } },
      }
    }
    case 'ask': {
      // Only signed-in members ask; the client shows a guest the sign-in ask instead, so no strike.
      if (!attachment.member) return { attachment: heard }
      const paid = spend(heard, now)
      if (!paid) return strike({ ...heard, tokens: 0, refilledAt: now })
      const target = others.find((other) => present(other) && other.pid === message.to)
      // Visits need a room to visit; one open ask at a time, and one per target each ASK_GAP_MS.
      // A game needs a signed-in player on the other side too.
      if (!target || target.pid === pid || (message.kind === 'visit' && !target.home) || (message.kind === 'rps' && !target.member)) return { attachment: paid }
      if (paid.ask && now - paid.ask.at < ASK_WAIT_MS) return { attachment: paid }
      const asked = Object.fromEntries(Object.entries(paid.asked ?? {}).filter(([, at]) => now - at < ASK_GAP_MS))
      if (asked[message.to] !== undefined) return { attachment: { ...paid, asked } }
      return {
        attachment: { ...paid, ask: { to: message.to, at: now, kind: message.kind }, asked: { ...asked, [message.to]: now } },
        send: { to: 'pid', pid: message.to, message: { t: 'asked', from: pid, kind: message.kind } },
      }
    }
    case 'answer': {
      const paid = spend(heard, now)
      if (!paid) return strike({ ...heard, tokens: 0, refilledAt: now })
      // Only the visitor who was asked answers, and only while the ask is open.
      const asker = others.find((other) => present(other) && other.pid === message.to && other.ask?.to === pid && now - other.ask.at <= ASK_WAIT_MS)
      if (!asker) return { attachment: paid }
      const { ask, ...closed } = asker
      // A visit's room is always the answerer's own, from their ticket, never from the message.
      const home = ask!.kind === 'visit' ? paid.home : undefined
      // A game needs both players signed in (its winner earns stamps).
      const yes = message.yes && (ask!.kind === 'visit' ? home !== undefined : paid.member === true)
      const answered: Send = { to: 'pid', pid: message.to, message: { t: 'answered', from: pid, kind: ask!.kind, yes, ...(yes && home ? { home } : {}) } }
      if (ask!.kind === 'rps' && yes) {
        const id = newGameId()
        const game = { id, round: 1, done: false, again: false, score: [0, 0] as [number, number], at: now }
        return {
          attachment: { ...paid, rps: { ...game, with: message.to } },
          peer: { ...closed, rps: { ...game, with: pid } },
          send: answered,
          also: [
            { to: 'pid', pid: message.to, message: { t: 'rps', ev: 'start', with: pid, round: 1, score: [0, 0] } },
            { to: 'self', message: { t: 'rps', ev: 'start', with: message.to, round: 1, score: [0, 0] } },
          ],
        }
      }
      return { attachment: paid, peer: closed, send: answered }
    }
    case 'rps': {
      const paid = spend(heard, now)
      if (!paid) return strike({ ...heard, tokens: 0, refilledAt: now })
      return onRps(paid, message, now, others)
    }
    case 'release':
      if (!heard.holds.includes(message.item)) return { attachment: heard }
      return {
        attachment: { ...heard, holds: heard.holds.filter((item) => item !== message.item) },
        send: { to: 'all', message: { t: 'held', item: message.item, pid: null } },
      }
  }
}

function newGameId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')
}

/**
 * The room's rock, paper, scissors: only the two players of one game move it, each pick counts once per
 * round, and neither hears the other's pick until both have picked. The room decides the result.
 */
function onRps(me: Attachment, message: Extract<ClientMessage, { t: 'rps' }>, now: number, others: Attachment[]): Outcome {
  const pid = me.pid!
  const game = me.rps
  if (!game) return { attachment: me }
  const { rps: _game, ...free } = me
  const partner = others.find((other) => present(other) && other.pid === game.with && other.rps?.with === pid && other.rps.id === game.id)
  if (!partner) return { attachment: free, send: { to: 'self', message: { t: 'rps', ev: 'end', with: game.with, why: 'gone' } } }
  const { rps: theirs, ...partnerFree } = partner
  if (message.act === 'quit') {
    return { attachment: free, peer: partnerFree, send: { to: 'pid', pid: game.with, message: { t: 'rps', ev: 'end', with: pid, why: 'quit' } } }
  }
  if (now - Math.max(game.at, theirs!.at) > RPS_QUIET_MS) {
    return {
      attachment: free,
      peer: partnerFree,
      send: { to: 'self', message: { t: 'rps', ev: 'end', with: game.with, why: 'quiet' } },
      also: [{ to: 'pid', pid: game.with, message: { t: 'rps', ev: 'end', with: pid, why: 'quiet' } }],
    }
  }
  if (message.act === 'again') {
    if (!game.done || game.again) return { attachment: me }
    if (!(theirs!.done && theirs!.again)) return { attachment: { ...me, rps: { ...game, again: true, at: now } } }
    const round = game.round + 1
    const next = { round, done: false, again: false, pick: undefined, at: now }
    return {
      attachment: { ...me, rps: { ...game, ...next } },
      peer: { ...partner, rps: { ...theirs!, ...next } },
      send: { to: 'self', message: { t: 'rps', ev: 'start', with: game.with, round, score: game.score } },
      also: [{ to: 'pid', pid: game.with, message: { t: 'rps', ev: 'start', with: pid, round, score: theirs!.score } }],
    }
  }
  // A pick: this round only, once.
  if (message.act !== 'pick') return { attachment: me }
  if (message.round !== game.round || game.done || game.pick) return { attachment: me }
  if (!theirs!.pick || theirs!.done || theirs!.round !== game.round) {
    return { attachment: { ...me, rps: { ...game, pick: message.choice, at: now } } }
  }
  const mine = rpsOutcome(message.choice, theirs!.pick)
  const score: [number, number] = [game.score[0] + (mine === 'win' ? 1 : 0), game.score[1] + (mine === 'lose' ? 1 : 0)]
  const over = { pick: undefined, done: true, again: false, at: now }
  const theirOutcome = mine === 'win' ? 'lose' : mine === 'lose' ? 'win' : 'tie'
  return {
    attachment: { ...me, rps: { ...game, ...over, score } },
    peer: { ...partner, rps: { ...theirs!, ...over, score: [score[1], score[0]] } },
    send: { to: 'self', message: { t: 'rps', ev: 'result', with: game.with, round: game.round, you: message.choice, them: theirs!.pick, outcome: mine, score } },
    also: [{ to: 'pid', pid: game.with, message: { t: 'rps', ev: 'result', with: pid, round: game.round, you: theirs!.pick, them: message.choice, outcome: theirOutcome, score: [score[1], score[0]] } }],
  }
}

/** The wallet's idempotency key for a won round: the game's id and its round. */
export function rpsRoundKey(game: { id: string; round: number }): string {
  return `${game.id}-${game.round}`
}
