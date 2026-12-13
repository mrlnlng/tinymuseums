import { createHmac } from 'node:crypto'
import type { Appraisal } from './price.ts'

/**
 * Anonymous buyers (spec 6.3). Five hidden taste profiles; nothing here is ever sent to a client. The player only
 * reads "some people". Pure: no DB, no clock, no global randomness.
 */
export const PROFILES = ['cool', 'detail', 'bold', 'calm', 'moody'] as const
export type BuyerProfile = (typeof PROFILES)[number]

/**
 * Colour facts the spec's taste table needs but Features/norm do not carry (blue/green hue share, mean lightness,
 * chroma). The job fills these from the replayed painting; absent values are neutral (0.5) so a missing one never
 * favours a profile.
 */
export interface Tone {
  /** Share of painted area with blue/green hue, 0..1. */
  coolShare?: number
  /** Mean lightness, 0 (dark) .. 1 (light). */
  meanL?: number
  /** Mean chroma, 0..1. */
  chroma?: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const unit = (v: number | undefined): number => clamp(v ?? 0.5, 0, 1)

/** Taste match mu in [0,1] of a profile for an appraised painting (spec 6.3 table). */
export function tasteMatch(profile: BuyerProfile, a: Pick<Appraisal, 'norm' | 'q'>, tone: Tone = {}): number {
  switch (profile) {
    case 'cool':
      return unit(tone.coolShare)
    case 'detail':
      return clamp(a.norm.S, 0, 1)
    case 'bold':
      return clamp(0.5 * unit(tone.chroma) + 0.5 * a.norm.Vn, 0, 1)
    case 'calm':
      return clamp(a.q * (1 - a.norm.Vn), 0, 1)
    case 'moody':
      return 1 - unit(tone.meanL)
  }
}

/** T_c = 0.90 + 0.30 mu. */
export const tasteFactor = (mu: number): number => 0.9 + 0.3 * mu

/**
 * R_c = 0.94 + 0.12 u, u = HMAC(secret, paintingId|profileId) / 2^32. Keyed on the painting, not the lot, so a
 * relisting never re-rolls.
 */
export function rollFactor(secret: string, paintingId: string, profile: BuyerProfile): number {
  const mac = createHmac('sha256', secret).update(`${paintingId}|${profile}`).digest()
  return 0.94 + 0.12 * (mac.readUInt32BE(0) / 2 ** 32)
}

/** D = clamp(1.08 - 0.18 L24/Ltarget, 0.90, 1.08); Ltarget = max(10, 0.5 sellers active in 7 d). */
export function demandFactor(lotsClosed24h: number, sellersActive7d: number): number {
  const target = Math.max(10, 0.5 * sellersActive7d)
  return clamp(1.08 - (0.18 * lotsClosed24h) / target, 0.9, 1.08)
}

export interface BuyerBid {
  profile: BuyerProfile
  v: number
}

/** All five bids v_c = A0 D T_c R_c, highest first. Exact ties keep PROFILES order (stable sort). */
export function bidsFor(
  a: Pick<Appraisal, 'a0' | 'norm' | 'q'>,
  paintingId: string,
  secret: string,
  demand: number,
  tone: Tone = {},
): BuyerBid[] {
  return PROFILES.map((profile) => ({
    profile,
    v: a.a0 * demand * tasteFactor(tasteMatch(profile, a, tone)) * rollFactor(secret, paintingId, profile),
  })).sort((x, y) => y.v - x.v)
}
