/**
 * Pigment catalogue (spec 3.1). Units are stored as centi-units (cu): 1 unit = 100 cu, so all accounting is integer.
 * Ids are the row order below and are stable: recipe ties and recipe keys sort by id.
 * The Kubelka-Munk constants (K, S, tint) belong to the colour-mixing module and are added with it.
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
}

export const CU_PER_UNIT = 100

const row = (id: number, name: string, tier: PigmentTier, price: number, tubeUnits: number): Pigment =>
  ({ id, name, tier, price, tubeUnits })

export const PIGMENTS: readonly Pigment[] = [
  row(0, 'Lemon Yellow', 'basic', 10, 100),
  row(1, 'Warm Red', 'basic', 10, 100),
  row(2, 'Sky Blue', 'basic', 10, 100),
  row(3, 'Titanium White', 'basic', 10, 100),
  row(4, 'Lamp Black', 'basic', 10, 100),
  row(5, 'Yellow Ochre', 'basic', 10, 100),
  row(6, 'Burnt Umber', 'basic', 10, 100),
  row(7, 'Ultramarine', 'studio', 25, 100),
  row(8, 'Rose Madder', 'studio', 25, 100),
  row(9, 'Viridian', 'studio', 25, 100),
  row(10, 'Cerulean', 'studio', 25, 100),
  row(11, 'Cadmium Orange', 'studio', 25, 100),
  row(12, 'Dioxazine Violet', 'studio', 25, 100),
  row(13, 'Lapis Lazuli', 'heritage', 60, 50),
  row(14, 'Vermilion', 'heritage', 60, 50),
  row(15, 'Tyrian Purple', 'heritage', 60, 50),
  row(16, 'Malachite', 'heritage', 60, 50),
]

export const PIGMENT_COUNT = PIGMENTS.length

export const isPigmentId = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < PIGMENT_COUNT

export const tubeCu = (p: Pigment): number => p.tubeUnits * CU_PER_UNIT
