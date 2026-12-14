import { analyze, type Analysis, type AnalyzeOptions, type Painting } from './analyze.ts'
import { CANVASES } from './canvas.ts'

/** Stored with each appraisal so retuning never changes past lots (spec 6). */
export const ALGO_VERSION = 1
/** Listing floor (spec 6.2): below this Q the auctioneer will not take the lot. */
export const LISTING_FLOOR_Q = 0.12

/** Materials multiplier m(Q), 0.3 .. 1.5. Paint pays back (m >= 1) only at Q >= 0.583. */
export const materialsMultiplier = (q: number): number => 0.3 + 1.2 * q
/** Canvas multiplier q(Q) of the spec, 0.4 .. 3.0. */
export const canvasMultiplier = (q: number): number => 0.4 + 2.6 * Math.pow(q, 1.2)

/**
 * Low-effort damper on the canvas part (the one deviation from spec 6.2, needed for invariant (i)). The literal spec
 * gives a gallery at Q = 0.30 with no paint 60*1.01 + 27 = 88 stamps against a cost of 60, and fails from Q ~ 0.22.
 * The canvas part is therefore scaled by g(Q): 1 up to Q 0.12 (so worked examples A and D are untouched), falling
 * linearly to 0.5 at Q 0.30 and 0.35 at Q 0.35, then back to 1 at Q 0.40 (no cliff; Q >= 0.40, incl. examples B and C, is
 * the spec value). The trough was deepened once paint became a flat per-colour cost (a one-colour dump at Q 0.34 priced above cost). The total stays non-decreasing in Q because the art term Q^2 climbs faster than the canvas
 * part falls (checked by the property test over a fine Q grid).
 */
export function lowEffortDamper(q: number): number {
  if (q <= 0.12) return 1
  if (q < 0.3) return 1 - (0.5 * (q - 0.12)) / 0.18
  if (q < 0.35) return 0.5 - (0.15 * (q - 0.3)) / 0.05
  if (q < 0.4) return 0.35 + (0.65 * (q - 0.35)) / 0.05
  return 1
}

/** A0 from Q and the effective material stamps (Analysis.mEff). */
export function appraisalOf(q: number, mEff: number, canvas: keyof typeof CANVASES): number {
  const c = CANVASES[canvas]
  const raw = mEff * materialsMultiplier(q) + c.price * canvasMultiplier(q) * lowEffortDamper(q) + c.artMax * q * q
  return Math.min(c.priceCap, Math.round(raw))
}

export interface Appraisal extends Analysis {
  algoVersion: number
  /** Appraised value A0 in stamps, <= the canvas cap. */
  a0: number
  /** Canvas price + paint stamps the strokes consumed. */
  costBasis: number
  /** Q >= LISTING_FLOOR_Q. */
  listable: boolean
  canvas: keyof typeof CANVASES
}

/**
 * Appraise a replayed painting (spec 6.2). This is the call the buyers task makes: `appraise(painting, { sim })`
 * where `sim` comes from the duplicate check (1, 0.5, 0.25 or 0). Buyers read `features`/`norm`/`q`/`a0` from the result.
 */
export function appraise(p: Painting, opts: AnalyzeOptions = {}): Appraisal {
  const a = analyze(p, opts)
  const a0 = appraisalOf(a.q, a.mEff, p.canvas)
  return { ...a, algoVersion: ALGO_VERSION, a0, costBasis: CANVASES[p.canvas].price + a.mCons, listable: a.q >= LISTING_FLOOR_Q, canvas: p.canvas }
}
