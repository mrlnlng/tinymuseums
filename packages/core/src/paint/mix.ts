import { LIN2SRGB } from './lin2srgb.ts'
import { pigmentOf } from './pigments.ts'
import { reduceRecipe, type Recipe } from './pots.ts'

/**
 * Painter's-wheel colour mixing: red + yellow is orange, yellow + blue green, red + blue purple, all three brown;
 * white lightens and black darkens by their share of the drops. The Lua mirror (lua/paint_mix.lua) is checked
 * byte-for-byte against fixtures/mix-golden.json: an array of { "recipe": [[pigmentId, parts], ...], "rgb": [r, g, b] }.
 *
 * One paint alone is exactly its own colour (masstone). For a mix, each paint is split into white (its lowest channel),
 * colour (highest minus lowest) and black (the rest); the colour parts meet in red-yellow-blue space, normalized to full
 * strength, and are read back through the 8 corners of the painter's cube. What a paint's own colour differs from that
 * model by is added back by the square of its share, so a mix runs smoothly into the pure paint.
 *
 * Determinism: only + - * / and floor in doubles, summed in pigment id order (masstone also uses sqrt and LIN2SRGB).
 * The recipe is reduced (GCD) and sorted by id first, so colour depends on the ratio only, never on amounts.
 */
export type Rgb8 = [number, number, number]
type Vec = [number, number, number]

/** The sRGB byte of one channel from its absorption / scattering ratio. */
function reflect(r: number): number {
  const R = 1 + r - Math.sqrt(r * r + 2 * r)
  return LIN2SRGB[Math.min(4095, Math.max(0, Math.floor(R * 4095 + 0.5)))]!
}

/** The colour of one paint on its own, from its K and S. */
function masstone(id: number): Rgb8 {
  const { K, S } = pigmentOf(id)!
  return [reflect(K[0] / S[0]), reflect(K[1] / S[1]), reflect(K[2] / S[2])]
}

/**
 * Kubelka-Munk-lite mix, how colours mixed before the painter's wheel. Only the appraiser uses it (analyze.ts): its scores
 * were tuned on these colours, so a change of how mixes look never changes what a painting is worth. No Lua mirror.
 */
export function appraisalColor(recipe: Recipe): Rgb8 {
  const k = [0, 0, 0]
  const s = [0, 0, 0]
  let wsum = 0
  for (const [id, parts] of reduceRecipe(recipe)) {
    const p = pigmentOf(id)!
    const w = parts * p.tint
    wsum += w
    for (let c = 0; c < 3; c++) {
      k[c]! += w * p.K[c]!
      s[c]! += w * p.S[c]!
    }
  }
  return [0, 1, 2].map((c) => reflect(k[c]! / wsum / (s[c]! / wsum))) as Rgb8
}

/** Corners of the painter's cube, indexed red + 2 * yellow + 4 * blue. */
const CORNERS: readonly Vec[] = [
  [1, 1, 1], [1, 0, 0], [1, 1, 0], [1, 0.5, 0], [0, 0.4, 1], [0.5, 0, 0.75], [0, 0.72, 0.22], [0.42, 0.24, 0.1],
]
/** Hues (in sixths of the wheel) of green, blue and purple above; red is 0, orange 0.5, yellow 1. */
const GREEN = 2 + 0.22 / 0.72
const BLUE = 3.6
const PURPLE = 4 + 0.5 / 0.75

function fromCube(r: number, y: number, b: number): Vec {
  const out: Vec = [0, 0, 0]
  for (let i = 0; i < 8; i++) {
    const w = (i % 2 === 1 ? r : 1 - r) * (Math.floor(i / 2) % 2 === 1 ? y : 1 - y) * (i >= 4 ? b : 1 - b)
    for (let c = 0; c < 3; c++) out[c] = out[c]! + w * CORNERS[i]![c]!
  }
  return out
}

/** Red, yellow and blue amounts (the larger is 1) of a hue given in sixths of the wheel. */
function toRyb(h: number): Vec {
  if (h < 0.5) return [1, h / 0.5, 0]
  if (h < 1) return [(1 - h) / 0.5, 1, 0]
  if (h < GREEN) return [0, 1, (h - 1) / (GREEN - 1)]
  if (h < BLUE) return [0, (BLUE - h) / (BLUE - GREEN), 1]
  if (h < PURPLE) return [(h - BLUE) / (PURPLE - BLUE), 0, 1]
  return [1, 0, (6 - h) / (6 - PURPLE)]
}

export function mixColor(recipe: Recipe): Rgb8 {
  const reduced = reduceRecipe(recipe)
  if (reduced.length === 1) return masstone(reduced[0]![0])
  let total = 0
  for (const [, parts] of reduced) total += parts
  let white = 0
  let color = 0
  const ryb: Vec = [0, 0, 0]
  const own: Vec = [0, 0, 0]
  for (const [id, parts] of reduced) {
    const [r8, g8, b8] = masstone(id)
    const [r, g, b] = [r8 / 255, g8 / 255, b8 / 255]
    const hi = Math.max(r, g, b)
    const lo = Math.min(r, g, b)
    const d = hi - lo
    const share = parts / total
    white += share * lo
    if (d > 0) {
      let h = hi === r ? (g - b) / d : hi === g ? (b - r) / d + 2 : (r - g) / d + 4
      if (h < 0) h += 6
      const v = toRyb(h)
      const model = fromCube(v[0], v[1], v[2])
      const rgb = [r, g, b]
      color += share * d
      const pull = (share * d) / (d + 0.25) // strong paints pull alike, a greyish one hardly at all
      for (let c = 0; c < 3; c++) {
        ryb[c] = ryb[c]! + pull * v[c]!
        own[c] = own[c]! + share * share * (rgb[c]! - lo - d * model[c]!)
      }
    }
  }
  const peak = Math.max(ryb[0], ryb[1], ryb[2])
  const base: Vec = peak > 0 ? fromCube(ryb[0] / peak, ryb[1] / peak, ryb[2] / peak) : [0, 0, 0]
  const out: Rgb8 = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const v = white + color * base[c]! + own[c]!
    out[c] = Math.min(255, Math.max(0, Math.floor(v * 255 + 0.5)))
  }
  return out
}
