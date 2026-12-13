import { createHash } from 'node:crypto'
import { CANVASES } from './canvas.ts'
import { bidsFor, demandFactor, type BuyerProfile, type Tone } from './buyers.ts'
import { lcg } from './strokes.ts'
import type { Appraisal } from './price.ts'

/** Reserve presets as multiples of A0 (spec 6.3). The UI shows only the appraisal range, never a promised price. */
export type Reserve = 'none' | 'fair' | 'firm' | 'proud'
export const RESERVE_FACTOR: Record<Reserve, number> = { none: 0, fair: 0.85, firm: 1.0, proud: 1.15 }

export const COMMISSION_RATE = 0.1
/** Weekly allowance (spec 6.3, owner decision 9): payout above 1000 - E7 is paid at 25%. */
export const WEEKLY_ALLOWANCE = 1000
export const OVER_ALLOWANCE_RATE = 0.25
/** Price ceiling as a multiple of the canvas cap. */
export const PRICE_CAP_FACTOR = 1.15

const round5 = (n: number): number => Math.round(n / 5) * 5

/** Appraisal range shown to the seller: 0.85-1.25 x A0, rounded to 5 (spec 6.3). */
export const appraisalRange = (a0: number): { low: number; high: number } => ({ low: round5(0.85 * a0), high: round5(1.25 * a0) })

/** Seeded rng for a lot: reproducible from the lot id alone. */
export function rngForLot(lotId: string): () => number {
  return lcg(createHash('sha256').update(`lot:${lotId}`).digest().readUInt32BE(0))
}

export interface LotInput {
  lotId: string
  /** Bids are keyed on the painting so relisting never re-rolls (spec 6.3). */
  paintingId: string
  reserve: Reserve
}

export interface MarketInputs {
  /** Lots closed in the last 24 h (L24). */
  lotsClosed24h: number
  /** Distinct sellers active in the last 7 days. */
  sellersActive7d: number
  /** Seller's auction payouts actually paid in the last 7 days (E7). */
  sellerEarned7d: number
  /** Server secret keying R_c. */
  secret: string
  tone?: Tone
}

export interface Resolution {
  sold: boolean
  /** Stamps, integer; 0 when unsold. */
  price: number
  /** Winning profile, internal only (becomes owner_npc); null when unsold. */
  buyerProfile: BuyerProfile | null
  /** 10% of price, integer. */
  commission: number
  /** What the seller is paid: price - commission, with the part above the weekly allowance at 25%. */
  payout: number
  /** True when the allowance cut applied (the letter says so kindly). */
  throttled: boolean
  /** Demand factor D. */
  demand: number
}

const UNSOLD = (demand: number): Resolution => ({ sold: false, price: 0, buyerProfile: null, commission: 0, payout: 0, throttled: false, demand })

/** Seller payout for a given price after commission and the weekly allowance. */
export function payoutFor(price: number, sellerEarned7d: number): { commission: number; payout: number; throttled: boolean } {
  const commission = Math.round(COMMISSION_RATE * price)
  const net = price - commission
  const room = Math.max(0, WEEKLY_ALLOWANCE - sellerEarned7d)
  if (net <= room) return { commission, payout: net, throttled: false }
  return { commission, payout: room + Math.round(OVER_ALLOWANCE_RATE * (net - room)), throttled: true }
}

/**
 * Resolve a closing lot (spec 6.3 / 8.1): second price among the five profiles, floored by the reserve, capped at
 * 1.15 x canvas cap; unsold when the best bid is under the reserve or the painting is not listable. The rng only
 * breaks exact ties between profiles (all other variation is the painting-keyed HMAC), so the result is a pure
 * function of (lot, appraisal, market, rng seed).
 */
export function resolve(lot: LotInput, a: Appraisal, market: MarketInputs, rng: () => number): Resolution {
  const demand = demandFactor(market.lotsClosed24h, market.sellersActive7d)
  if (!a.listable) return UNSOLD(demand)
  const bids = bidsFor(a, lot.paintingId, market.secret, demand, market.tone)
  const top = bids.filter((b) => b.v === bids[0]!.v)
  const winner = top.length > 1 ? top[rng() % top.length]! : bids[0]!
  const reserve = RESERVE_FACTOR[lot.reserve] * a.a0
  if (winner.v < reserve) return UNSOLD(demand)
  const second = bids[1]!.v
  const price = Math.round(Math.min(Math.max(second, reserve), PRICE_CAP_FACTOR * CANVASES[a.canvas].priceCap))
  return { sold: true, price, buyerProfile: winner.profile, demand, ...payoutFor(price, market.sellerEarned7d) }
}
