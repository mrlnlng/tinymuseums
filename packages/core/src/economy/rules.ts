import { localDay } from './day.ts'

/**
 * Not a limit on play: a run's score comes from the player's page, so this only turns away made-up numbers
 * (and keeps the integer columns safe). No real run gets near it. lua/economy.lua keeps the same number.
 */
export const GAME_SCORE_SANITY = 100_000

/**
 * What one run pays at most. Flawless sailing earns about 33 stamps a minute, so this is some ten minutes of it;
 * a real run pays a handful. A higher score is still accepted and pays this. lua/economy.lua keeps the same number.
 */
export const GAME_RUN_CAP = 300

/**
 * Game stamps over time (domain/wallet.ts gameAllowance): this many at once, so a long run or a guest's saved runs
 * are paid in full, and then this many more for each minute that passes. There is no limit per day.
 */
export const GAME_BURST = 300
export const GAME_PER_MINUTE = 30

export const SOURCES = {
  welcome: { amount: 1000, limit: 'once' },
  coin: { amount: 10, limit: 'daily' },
  secret: { amount: 10, limit: 'once' },
  art: { amount: 5, limit: 'once' },
  // Games pay one stamp per score point, however much is played in a day: the owner chose unlimited play-to-earn.
  // GAME_RUN_CAP and GAME_PER_MINUTE only stop made-up scores. The day still keys each run's claim and the tally.
  game: { perScore: true, limit: 'daily' },
  note: { amount: 5, limit: 'daily' },
  // The broom's finishing reward: five stamps, once per local day, however many times the room is swept.
  sweep: { amount: 5, limit: 'daily' },
  // Pond earnings land in the same wallet, with no daily ceiling either. The day still keys the ledger,
  // and a bounty or the day's special pays once because its claim key names the day.
  pondCatch: { limit: 'daily' },
  pondTreasure: { limit: 'daily' },
  pondBounty: { limit: 'daily' },
  pondSpecial: { limit: 'daily' },
  // Wade's trade is a conversion of held bucket items, not new earnings.
  pondJunk: { limit: 'daily' },
  // The free paint starter kit: one claim per member, recorded in paint_starter_kits (server-internal, no stamps).
  paintkit: { limit: 'once' },
  // Auction payouts: one claim per lot (`auction:<lotId>`), written by the close job, so a retried close pays nothing.
  auction: { limit: 'once' },
  // Rock, paper, scissors with another player: three stamps for every won round, however many a day.
  // Server-internal: only the site's rps-win route claims it, with the room's signed receipt.
  rps: { amount: 3, limit: 'daily' },
} as const

export type SourceId = keyof typeof SOURCES

export const SECRET_FEATURES = [
  'statue',
  'cafe_cat',
  'matcha',
  'helm',
  'beanbag',
  'help',
  'atelier',
  'guest_note_posted',
] as const

export type SecretFeature = (typeof SECRET_FEATURES)[number]

export const GAMES = ['colorrecall', 'sketch', 'pond', 'odyssey'] as const

export type GameId = (typeof GAMES)[number]

/** The owner's one-off rate: ten pond pearls were worth one museum stamp. */
export const PEARLS_PER_STAMP = 10

/** Rewards round down but never disappear: a catch is worth at least one stamp. */
export function stampsForPearls(pearls: number): number {
  return Math.max(1, Math.floor(pearls / PEARLS_PER_STAMP))
}

/** Prices round up, so a shop item is never free after the conversion. */
export function stampCostForPearls(pearls: number): number {
  return Math.max(0, Math.ceil(pearls / PEARLS_PER_STAMP))
}

const RUN_ID = /^[A-Za-z0-9_-]{8,40}$/

export interface ParsedClaim {
  source: SourceId
  claimKey: string
  day: string | null
  requested: number
  dailyCap: number | null
}

function includes<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function offsetOf(request: Record<string, unknown>): number {
  if (typeof request.tzOffset === 'number') return request.tzOffset
  return typeof request.tzOffsetMinutes === 'number' ? request.tzOffsetMinutes : 0
}

/** Validates an untrusted claim request; the server never trusts a client amount. */
export function validateClaim(request: unknown, now: Date): ParsedClaim | null {
  if (!isRecord(request)) return null
  const source = request.source
  if (typeof source !== 'string' || !Object.hasOwn(SOURCES, source)) return null

  if (source === 'welcome') {
    return { source, claimKey: 'welcome', day: null, requested: SOURCES.welcome.amount, dailyCap: null }
  }

  if (source === 'coin') {
    const day = localDay(offsetOf(request), now)
    return {
      source,
      claimKey: `coin:${day}`,
      day,
      requested: SOURCES.coin.amount,
      dailyCap: SOURCES.coin.amount,
    }
  }

  if (source === 'secret') {
    const feature = request.feature
    if (!includes(SECRET_FEATURES, feature)) return null
    return { source, claimKey: `secret:${feature}`, day: null, requested: SOURCES.secret.amount, dailyCap: null }
  }

  if (source === 'art') {
    const pieceId = request.pieceId
    if (typeof pieceId !== 'string' || pieceId.length === 0 || pieceId.length > 100) return null
    return { source, claimKey: `art:${pieceId}`, day: null, requested: SOURCES.art.amount, dailyCap: null }
  }

  if (source === 'game') {
    const game = request.game
    const runId = request.runId
    const score = request.score
    if (!includes(GAMES, game)) return null
    if (typeof runId !== 'string' || !RUN_ID.test(runId)) return null
    if (!Number.isSafeInteger(score) || (score as number) < 0 || (score as number) > GAME_SCORE_SANITY) return null
    const day = localDay(offsetOf(request), now)
    return {
      source,
      claimKey: `game:${day}:${runId}`,
      day,
      requested: Math.min(score as number, GAME_RUN_CAP),
      dailyCap: null,
    }
  }

  if (source === 'note') {
    const day = localDay(offsetOf(request), now)
    return {
      source,
      claimKey: `note:${day}`,
      day,
      requested: SOURCES.note.amount,
      dailyCap: SOURCES.note.amount,
    }
  }

  // The broom's reward is claimed by the sweep route after the last spot; the client never sends an
  // amount. It is one five-stamp claim per local day.
  if (source === 'sweep') {
    const day = localDay(offsetOf(request), now)
    return {
      source,
      claimKey: `sweep:${day}`,
      day,
      requested: SOURCES.sweep.amount,
      dailyCap: SOURCES.sweep.amount,
    }
  }

  // Pond sources are server-internal: a client never claims them directly.
  return null
}
