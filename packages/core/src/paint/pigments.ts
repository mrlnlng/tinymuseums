/**
 * Pigment catalogue (spec 3.1). Units are stored as centi-units (cu): 1 unit = 100 cu, so all accounting is integer.
 * Ids are the row order below and are stable: recipe ties and recipe keys sort by id.
 * K, S (per linear-light R,G,B, integers x1000) and tint (x100) feed the Kubelka-Munk-lite mixer (mix.ts). S must be > 0.
 */
export type PigmentTier = 'basic' | 'studio' | 'heritage'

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
): Pigment => ({ id, name, tier, price, tubeUnits, K, S, tint })

export const PIGMENTS: readonly Pigment[] = [
  row(0, 'Lemon Yellow', 'basic', 10, 100, [1,28,22574], [1000,1000,1000], 100),
  row(1, 'Warm Red', 'basic', 10, 100, [154,22574,28757], [1000,1000,1000], 100),
  row(2, 'Sky Blue', 'basic', 10, 100, [7194,792,56], [1000,1000,1000], 90),
  row(3, 'Titanium White', 'basic', 10, 100, [17,17,38], [4000,4000,4000], 80),
  row(4, 'Lamp Black', 'basic', 10, 100, [49005,49005,42064], [1000,1000,1000], 150),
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
]

export const PIGMENT_COUNT = PIGMENTS.length

export const isPigmentId = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < PIGMENT_COUNT

export const tubeCu = (p: Pigment): number => p.tubeUnits * CU_PER_UNIT

/** One bought tube covers this many paintings: signing a painting uses up one painting of each distinct colour in it. */
export const PAINTINGS_PER_TUBE = 5
