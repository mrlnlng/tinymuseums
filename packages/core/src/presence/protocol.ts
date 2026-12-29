import { CHARACTERS, type CharacterChoice } from '../slots/outfit.ts'

export const PROTOCOL_VERSION = 1
export const ROOM_CAPACITY = 8
// The hello carries the ticket, which grows with what the visitor owns; 1 KB turned collectors away.
export const MAX_MESSAGE_BYTES = 4096

/** Why the room turned a message down (messages.ts); only its sender hears. */
export const REFUSALS = ['empty', 'long', 'contact', 'blocked', 'too-soon'] as const
export type Refusal = (typeof REFUSALS)[number]
/** Raw text accepted on the wire; the room's check then allows 100 characters. */
const MAX_RAW_TEXT = 400

export interface Look {
  kind: CharacterChoice
  costume: string | null
  bow: string | null
}

export interface Motion {
  /** World units along the room. */
  x: number
  vx: number
  y?: number
  vy?: number
  facing: 1 | -1
  look: Look
  /**
   * Worn over the look's costume, such as a cardigan. It sits beside the look rather than in it
   * so that a room from before clothes stacked still takes the motion and simply drops it.
   */
  top?: string | null
  /** On the feet; beside the look for the same reason. */
  shoes?: string | null
  /** Seated on the beanbag; x is then the seat's. */
  hidden?: boolean
  sit: boolean
  /** Wearing a helmet from a pedestal, or holding a cup from the café. */
  helm: boolean
  cup: boolean
  /** How far into a room with depth, from its front (0) to its back (1); absent means the front. */
  d?: number
  /** Props worn in the hall's photo booth, one bit each (the game's lua/booth.lua PROPS); absent means none. */
  props?: number
  /** Jumps made so far in this room: a higher count than the last means they just left the floor. */
  jump?: number
  /** The latest jump is the running somersault. */
  flip?: boolean
  seq: number
}

/**
 * Things only one visitor at a time may have: the beanbag and each pedestal's helmet. The
 * room decides who holds them; the café's cups are not here, since it serves everyone.
 */
export type Item = 'seat' | `helm-${number}` | `pond-spot-${1 | 2 | 3}`
const ITEM = /^(seat|helm-\d{1,4}|pond-spot-[1-3])$/
export const MAX_HOLDS = 2

export function isItem(value: unknown): value is Item {
  return typeof value === 'string' && ITEM.test(value)
}

export interface Peer extends Motion {
  pid: string
  name: string
  /** Their own room's slug, so others can tap them and visit; absent for guests without one. */
  home?: string
  /** Marked by the owner; drawn as a badge beside the name. */
  verified?: true
}

const HOME = /^r-[a-z0-9]{8}$/
export const isHome = (value: unknown): value is string => typeof value === 'string' && HOME.test(value)

export type ClientMessage =
  | { t: 'hello'; v: number; ticket: string }
  | ({ t: 'state' } & Motion)
  | { t: 'say'; text: string; seq: number }
  | { t: 'claim'; item: Item }
  | { t: 'release'; item: Item }
  | { t: 'leave' }
  /** Ask another visitor something (visit their place); the room passes it on to them alone. */
  | { t: 'ask'; to: string; kind: AskKind }
  /** The asked visitor's reply to an ask from `to`. */
  | { t: 'answer'; to: string; yes: boolean }
  /** A rock, paper, scissors game the room runs (ask kind 'rps', answered yes): a pick, play again, or stop. */
  | { t: 'rps'; act: 'pick'; round: number; choice: RpsChoice }
  | { t: 'rps'; act: 'again' | 'quit' }

export const RPS_CHOICES = ['rock', 'paper', 'scissors'] as const
export type RpsChoice = (typeof RPS_CHOICES)[number]
const isRpsChoice = (value: unknown): value is RpsChoice => (RPS_CHOICES as readonly unknown[]).includes(value)
export type RpsOutcome = 'win' | 'lose' | 'tie'
const BEATS: Record<RpsChoice, RpsChoice> = { rock: 'scissors', scissors: 'paper', paper: 'rock' }
/** Rock beats scissors, scissors beat paper, paper beats rock; from `mine`'s side. */
export function rpsOutcome(mine: RpsChoice, theirs: RpsChoice): RpsOutcome {
  return mine === theirs ? 'tie' : BEATS[mine] === theirs ? 'win' : 'lose'
}

/** What one visitor may ask another. Only 'visit' is answered by the room today. */
export const ASK_KINDS = ['visit', 'rps'] as const
export type AskKind = (typeof ASK_KINDS)[number]
const isAskKind = (value: unknown): value is AskKind => (ASK_KINDS as readonly unknown[]).includes(value)

export type ServerMessage =
  | { t: 'welcome'; pid: string; peers: Peer[]; holds: Partial<Record<Item, string>> }
  /** Who holds an item now, or null when it is free; also the answer to a claim. */
  | { t: 'held'; item: Item; pid: string | null }
  | ({ t: 'state' } & Peer)
  | { t: 'said'; pid: string; text: string }
  | { t: 'refused'; reason: Refusal }
  | { t: 'leave'; pid: string }
  | { t: 'full' }
  | { t: 'denied' }
  /** Another visitor asks you something; only you hear it. */
  | { t: 'asked'; from: string; kind: AskKind }
  /** Their reply to your ask. A yes to a visit carries a signed pass into their room (ticket.ts signPass). */
  | { t: 'answered'; from: string; kind: AskKind; yes: boolean; home?: string; pass?: string }
  /**
   * The game with `with`: a round starts (score is [yours, theirs]); a round's result once both picked
   * (only then does anyone hear the other's pick; the winner's copy carries a signed win receipt for
   * the stamps, ticket.ts signWin); or the game is over (they stopped, left, or it went quiet).
   */
  | { t: 'rps'; ev: 'start'; with: string; round: number; score: [number, number] }
  | { t: 'rps'; ev: 'result'; with: string; round: number; you: RpsChoice; them: RpsChoice; outcome: RpsOutcome; score: [number, number]; win?: string }
  | { t: 'rps'; ev: 'end'; with: string; why: 'quit' | 'gone' | 'quiet' }

const BASE = /^(hall-e\d{1,9}|atelier|pond|r-[a-z0-9]{8})$/
/** A room base, then `-s<instance>`. */
const ROOM = /^(hall-e\d{1,9}|atelier|pond|r-[a-z0-9]{8})-s(\d{1,2})$/
export const MAX_INSTANCE = 99

export function validRoomBase(base: unknown): base is string {
  return typeof base === 'string' && BASE.test(base)
}

export function parseRoom(name: string): { base: string; instance: number } | null {
  const match = ROOM.exec(name)
  return match ? { base: match[1], instance: Number(match[2]) } : null
}

export function roomName(base: string, instance: number): string {
  return `${base}-s${instance}`
}

const CLOTHING_ID = /^[a-z][a-z0-9-]{0,31}$/
const MAX_X = 1e5
const MAX_VX = 100

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

const isSeq = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

function parseLook(value: unknown): Look | null {
  const look = record(value)
  if (!look || Object.keys(look).length !== 3) return null
  const clothing = (v: unknown) => v === null || (typeof v === 'string' && CLOTHING_ID.test(v))
  if (!(CHARACTERS as readonly unknown[]).includes(look.kind) || !clothing(look.costume) || !clothing(look.bow)) return null
  return { kind: look.kind as CharacterChoice, costume: look.costume as string | null, bow: look.bow as string | null }
}

/** Room for props this version does not know yet: a client draws only the bits it knows. */
const MAX_PROPS = 0xffff

function parseMotion(m: Record<string, unknown>): Motion | null {
  const { x, vx, y, vy, facing, seq } = m
  if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > MAX_X) return null
  if (typeof vx !== 'number' || !Number.isFinite(vx) || Math.abs(vx) > MAX_VX) return null
  if (y !== undefined && (typeof y !== 'number' || !Number.isFinite(y) || Math.abs(y) > MAX_X)) return null
  if (vy !== undefined && (typeof vy !== 'number' || !Number.isFinite(vy) || Math.abs(vy) > MAX_VX)) return null
  if (facing !== 1 && facing !== -1) return null
  const look = parseLook(m.look)
  if (!look || !isSeq(seq)) return null
  // Absent from clients older than these fields.
  const flag = (value: unknown) => (value === undefined ? false : value === true ? true : value === false ? false : null)
  const sit = flag(m.sit)
  const helm = flag(m.helm)
  const cup = flag(m.cup)
  const hidden = flag(m.hidden)
  if (sit === null || helm === null || cup === null || hidden === null) return null
  const { top, shoes } = m
  if (top !== undefined && top !== null && !(typeof top === 'string' && CLOTHING_ID.test(top))) return null
  if (shoes !== undefined && shoes !== null && !(typeof shoes === 'string' && CLOTHING_ID.test(shoes))) return null
  const worn = { ...(top === undefined ? {} : { top: top as string | null }), ...(shoes === undefined ? {} : { shoes: shoes as string | null }), ...(hidden ? { hidden } : {}) }
  const { d, jump, props } = m
  if (props !== undefined && !(isSeq(props) && props <= MAX_PROPS)) return null
  const flip = flag(m.flip)
  if (flip === null || (jump !== undefined && !isSeq(jump))) return null
  const leap = { ...(jump === undefined ? {} : { jump }), ...(flip ? { flip } : {}), ...(props === undefined ? {} : { props }) }
  if (d !== undefined && (typeof d !== 'number' || !(d >= 0 && d <= 1))) return null
  return { x, vx, ...(y === undefined ? {} : { y }), ...(vy === undefined ? {} : { vy }), facing, look, ...worn,
    sit, helm, cup, ...(d === undefined ? {} : { d }), ...leap, seq }
}

/** Unknown fields are dropped, so whatever a client adds never reaches other visitors. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const m = record(parsed)
  if (!m) return null
  switch (m.t) {
    case 'hello':
      return typeof m.ticket === 'string' && Number.isSafeInteger(m.v) ? { t: 'hello', v: m.v as number, ticket: m.ticket } : null
    case 'state': {
      const motion = parseMotion(m)
      return motion ? { t: 'state', ...motion } : null
    }
    case 'say':
      return typeof m.text === 'string' && m.text.length <= MAX_RAW_TEXT && isSeq(m.seq) ? { t: 'say', text: m.text, seq: m.seq } : null
    case 'claim':
    case 'release':
      return isItem(m.item) ? { t: m.t, item: m.item } : null
    case 'leave':
      return { t: 'leave' }
    case 'ask':
      return isPid(m.to) && isAskKind(m.kind) ? { t: 'ask', to: m.to, kind: m.kind } : null
    case 'answer':
      return isPid(m.to) && typeof m.yes === 'boolean' ? { t: 'answer', to: m.to, yes: m.yes } : null
    case 'rps':
      if (m.act === 'again' || m.act === 'quit') return { t: 'rps', act: m.act }
      return m.act === 'pick' && isRound(m.round) && isRpsChoice(m.choice) ? { t: 'rps', act: 'pick', round: m.round, choice: m.choice } : null
    default:
      return null
  }
}

const MAX_PASS = 400
const isRound = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= 100_000
const isScore = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every((n) => Number.isSafeInteger(n) && n >= 0)

function isPid(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,32}$/.test(value)
}

const isName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 40

function parsePeer(value: unknown): Peer | null {
  const m = record(value)
  if (!m || !isPid(m.pid) || !isName(m.name)) return null
  const motion = parseMotion(m)
  if (!motion) return null
  return { pid: m.pid, name: m.name, ...(isHome(m.home) ? { home: m.home } : {}), ...(m.verified === true ? { verified: true as const } : {}), ...motion }
}

/** The client checks the room's messages too, so a bad deploy cannot break the scene. */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== 'string' || raw.length > 64 * 1024) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const m = record(parsed)
  if (!m) return null
  switch (m.t) {
    case 'welcome': {
      if (!isPid(m.pid) || !Array.isArray(m.peers)) return null
      const peers = m.peers.map(parsePeer)
      const holds = record(m.holds ?? {})
      if (!holds || !Object.entries(holds).every(([item, pid]) => isItem(item) && isPid(pid))) return null
      return peers.every((peer) => peer !== null)
        ? { t: 'welcome', pid: m.pid, peers: peers as Peer[], holds: holds as Partial<Record<Item, string>> }
        : null
    }
    case 'held':
      return isItem(m.item) && (m.pid === null || isPid(m.pid)) ? { t: 'held', item: m.item, pid: m.pid } : null
    case 'state': {
      const peer = parsePeer(m)
      return peer ? { t: 'state', ...peer } : null
    }
    case 'said':
      return isPid(m.pid) && typeof m.text === 'string' && m.text.length > 0 && m.text.length <= MAX_RAW_TEXT
        ? { t: 'said', pid: m.pid, text: m.text }
        : null
    case 'refused':
      return (REFUSALS as readonly unknown[]).includes(m.reason) ? { t: 'refused', reason: m.reason as Refusal } : null
    case 'leave':
      return isPid(m.pid) ? { t: 'leave', pid: m.pid } : null
    case 'full':
    case 'denied':
      return { t: m.t }
    case 'asked':
      return isPid(m.from) && isAskKind(m.kind) ? { t: 'asked', from: m.from, kind: m.kind } : null
    case 'rps': {
      if (!isPid(m.with)) return null
      if (m.ev === 'start') return isRound(m.round) && isScore(m.score) ? { t: 'rps', ev: 'start', with: m.with, round: m.round, score: m.score } : null
      if (m.ev === 'end') return m.why === 'quit' || m.why === 'gone' || m.why === 'quiet' ? { t: 'rps', ev: 'end', with: m.with, why: m.why } : null
      if (m.ev !== 'result' || !isRound(m.round) || !isScore(m.score) || !isRpsChoice(m.you) || !isRpsChoice(m.them)) return null
      if (m.outcome !== 'win' && m.outcome !== 'lose' && m.outcome !== 'tie') return null
      const win = typeof m.win === 'string' && m.win.length <= MAX_PASS ? { win: m.win } : {}
      return { t: 'rps', ev: 'result', with: m.with, round: m.round, you: m.you, them: m.them, outcome: m.outcome, score: m.score, ...win }
    }
    case 'answered': {
      if (!isPid(m.from) || !isAskKind(m.kind) || typeof m.yes !== 'boolean') return null
      const pass = typeof m.pass === 'string' && m.pass.length <= MAX_PASS ? { pass: m.pass } : {}
      return { t: 'answered', from: m.from, kind: m.kind, yes: m.yes, ...(isHome(m.home) ? { home: m.home } : {}), ...pass }
    }
    default:
      return null
  }
}
