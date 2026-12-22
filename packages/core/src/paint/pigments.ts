import { LIN2SRGB } from './lin2srgb.ts'

/**
 * Pigment catalogue (spec 3.1). Units are stored as centi-units (cu): 1 unit = 100 cu, so all accounting is integer.
 * Ids are the row order below and are stable: recipe ties and recipe keys sort by id.
 * K, S (per linear-light R,G,B, integers x1000) and tint (x100) feed the Kubelka-Munk-lite mixer (mix.ts). S must be > 0.
 */
export type PigmentTier = 'basic' | 'studio' | 'heritage' | 'iridescent' | 'designer'

export interface Pigment {
  id: number
  /** Placeholder name. */
  name: string
  tier: PigmentTier
  /** Stamps per tube. */
  price: number
  /** Units per tube (1 unit = 100 cu). */
  tubeUnits: number
  /** Absorption per linear-light channel R,G,B, x1000. */
  K: readonly [number, number, number]
  /** Scattering per linear-light channel R,G,B, x1000 (> 0). */
  S: readonly [number, number, number]
  /** Tinting strength, x100. */
  tint: number
  /** Iridescent tubes only: three gradient stops (hex) for drawing the tube; strokes use the middle stop's colour. */
  sheen?: readonly [string, string, string]
}

export const CU_PER_UNIT = 100

const row = (
  id: number,
  name: string,
  tier: PigmentTier,
  price: number,
  tubeUnits: number,
  K: [number, number, number],
  S: [number, number, number],
  tint: number,
  sheen?: [string, string, string],
): Pigment => (sheen ? { id, name, tier, price, tubeUnits, K, S, tint, sheen } : { id, name, tier, price, tubeUnits, K, S, tint })

/**
 * sRGB byte -> linear index (0..4095), the inverse of LIN2SRGB: the middle of the run of indices that map to the byte.
 * Integer only, so the Lua mirror (lua/paint_designer.lua) builds the identical table.
 */
const SRGB2LIN: number[] = (() => {
  const first: number[] = []
  const last: number[] = []
  for (let i = 0; i < LIN2SRGB.length; i++) {
    const v = LIN2SRGB[i]!
    if (first[v] === undefined) first[v] = i
    last[v] = i
  }
  return first.map((f, v) => Math.floor((f + last[v]!) / 2))
})()

/** Kubelka-Munk inversion for one channel: S = 1000 and the K that makes the mixer's R come back to idx / 4095. */
const kOf = (idx: number): number => {
  const R = idx / 4095
  return Math.floor((1000 * ((1 - R) * (1 - R))) / (2 * R) + 0.5)
}

/** K, S for a pigment that paints one flat colour (sRGB bytes), S = 1000 per channel. */
const flatKS = (rgb: readonly [number, number, number]): { K: [number, number, number]; S: [number, number, number] } => ({
  K: [kOf(Math.max(1, SRGB2LIN[rgb[0]]!)), kOf(Math.max(1, SRGB2LIN[rgb[1]]!)), kOf(Math.max(1, SRGB2LIN[rgb[2]]!))],
  S: [1000, 1000, 1000],
})

const hexRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

const iridescent = (id: number, name: string, sheen: [string, string, string]): Pigment => {
  const { K, S } = flatKS(hexRgb(sheen[1]))
  return row(id, name, 'iridescent', 80, 100, K, S, 100, sheen)
}

export const PIGMENTS: readonly Pigment[] = [
  row(0, 'Primary Yellow', 'basic', 10, 100, [1,28,22574], [1000,1000,1000], 100),
  row(1, 'Primary Red', 'basic', 10, 100, [154,22574,28757], [1000,1000,1000], 100),
  row(2, 'Primary Blue', 'basic', 10, 100, [7194,792,56], [1000,1000,1000], 90),
  row(3, 'Zinc White', 'basic', 10, 100, [17,17,38], [4000,4000,4000], 80),
  row(4, 'Ivory Black', 'basic', 10, 100, [49005,49005,42064], [1000,1000,1000], 150),
  row(5, 'Yellow Ochre', 'basic', 10, 100, [154,792,14692], [1000,1000,1000], 90),
  row(6, 'Burnt Umber', 'basic', 10, 100, [2987,10088,22574], [1000,1000,1000], 110),
  row(7, 'Ultramarine', 'studio', 25, 100, [22574,14692,445], [1000,1000,1000], 130),
  row(8, 'Rose Madder', 'studio', 25, 100, [228,14692,3941], [1000,1000,1000], 120),
  row(9, 'Viridian', 'studio', 25, 100, [49005,1351,2987], [1000,1000,1000], 130),
  row(10, 'Cerulean', 'studio', 25, 100, [37518,1351,228], [1000,1000,1000], 120),
  row(11, 'Cadmium Orange', 'studio', 25, 100, [9,1756,49005], [1000,1000,1000], 130),
  row(12, 'Dioxazine Violet', 'studio', 25, 100, [5273,37518,1351], [1000,1000,1000], 140),
  row(13, 'Lapis Lazuli', 'heritage', 60, 50, [49005,14692,228], [1000,1000,1000], 220),
  row(14, 'Vermilion', 'heritage', 60, 50, [28,14692,37518], [1000,1000,1000], 200),
  row(15, 'Tyrian Purple', 'heritage', 60, 50, [1038,49005,2987], [1000,1000,1000], 220),
  row(16, 'Malachite', 'heritage', 60, 50, [49005,445,3941], [1000,1000,1000], 200),
  // Iridescent Series (Ochre's Art Store design source, Stall.dc.html): three gradient stops each, strokes use the middle one.
  iridescent(17, 'Iridescent Gold', ['#F7E08A', '#D9A93A', '#FFF4C2']),
  iridescent(18, 'Iridescent Electric Blue', ['#8FD3FF', '#3A6BE0', '#C9B8FF']),
  iridescent(19, 'Iridescent Ruby', ['#FF9FB5', '#C81E4A', '#FFD0DA']),
  iridescent(20, 'Iridescent Jade', ['#B8F0D2', '#2FA67A', '#E6FFF2']),
  iridescent(21, 'Duochrome Arctic Fire', ['#FFB0C8', '#8FB8FF', '#FFE0A8']),
  iridescent(22, 'Interference Lilac', ['#E8D8FF', '#A98BE0', '#FFE8F6']),
]

export const PIGMENT_COUNT = PIGMENTS.length

/**
 * Designer Series: the id carries the colour. id = DESIGNER_BASE + (hueStep * 21 + satStep) * 13 + lightStep, with hue in
 * 5 degree steps (0..71), saturation 0..100 in steps of 5 (0..20) and lightness 20..80 in steps of 5 (0..12).
 * The Lua mirror is lua/paint_designer.lua; both must give identical numbers.
 */
export const DESIGNER_BASE = 1000
const DESIGNER_COUNT = 72 * 21 * 13

export const isDesignerId = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= DESIGNER_BASE && v < DESIGNER_BASE + DESIGNER_COUNT

/** Snaps h (degrees, wraps), s (0..100) and l (20..80) to the grid and returns the designer pigment id. */
export function designerId(h: number, s: number, l: number): number {
  const hi = (((Math.floor(h / 5 + 0.5) % 72) + 72) % 72)
  const si = Math.min(20, Math.max(0, Math.floor(s / 5 + 0.5)))
  const li = Math.min(12, Math.max(0, Math.floor((l - 20) / 5 + 0.5)))
  return DESIGNER_BASE + (hi * 21 + si) * 13 + li
}

/** [h degrees, s percent, l percent] of a designer id. */
export function designerHsl(id: number): [number, number, number] {
  const p = id - DESIGNER_BASE
  const li = p % 13
  const q = (p - li) / 13
  const si = q % 21
  return [((q - si) / 21) * 5, si * 5, 20 + li * 5]
}

/** HSL (h 0..359 degrees, s and l percent) to sRGB bytes, integer maths only. */
export function hslToRgb8(h: number, s: number, l: number): [number, number, number] {
  const C = (100 - Math.abs(2 * l - 100)) * s * 2 // chroma, scale 20000
  const m = l * 200 - C / 2 // lightness minus half the chroma, scale 20000
  const hm = h % 120
  const X = Math.floor((C * (60 - Math.abs(hm - 60)) + 30) / 60)
  const sector = Math.floor(h / 60)
  const rgb = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][sector]!
  const byte = (v: number): number => Math.floor(((v + m) * 510 + 20000) / 40000)
  return [byte(rgb[0]!), byte(rgb[1]!), byte(rgb[2]!)]
}

/** The static row for ids 0..22, or the derived row for a designer id. Undefined for anything else. */
export function pigmentOf(id: number): Pigment | undefined {
  if (Number.isInteger(id) && id >= 0 && id < PIGMENT_COUNT) return PIGMENTS[id]
  if (!isDesignerId(id)) return undefined
  const [h, s, l] = designerHsl(id)
  const { K, S } = flatKS(hslToRgb8(h, s, l))
  return row(id, 'Designer paint', 'designer', 40, 100, K, S, 100)
}

export const isPigmentId = (v: unknown): v is number =>
  typeof v === 'number' && ((Number.isInteger(v) && v >= 0 && v < PIGMENT_COUNT) || isDesignerId(v))

export const tubeCu = (p: Pigment): number => p.tubeUnits * CU_PER_UNIT

/** A tube used to cover this many paintings. Paint is unlimited now; it is still the amount clients are told an owned tube holds, and the share of a tube's price an appraisal counts as paint cost. */
export const PAINTINGS_PER_TUBE = 5
