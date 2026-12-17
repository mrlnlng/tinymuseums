import { LIN2SRGB } from './lin2srgb.ts'
import { pigmentOf } from './pigments.ts'
import { reduceRecipe, type Recipe } from './pots.ts'

/**
 * Kubelka-Munk-lite colour mixing (spec 3.2). The Lua mirror (lua/paint_mix.lua) is checked byte-for-byte against
 * fixtures/mix-golden.json: an array of { "recipe": [[pigmentId, parts], ...], "rgb": [r, g, b] }.
 *
 * Determinism: only + - * / sqrt in doubles, summed in pigment id order, integer inputs, sRGB through LIN2SRGB.
 * Rules where the spec is silent:
 *  - The recipe is reduced (GCD) and sorted by id first, so colour depends on the ratio only, never on amounts.
 *  - Every pigment has S > 0 (so K_mix/S_mix is always defined) and tint > 0; r is therefore >= 0 and R is in (0, 1].
 *  - The LUT index is clamped to 0..4095 as a guard; for valid input it never triggers.
 */
export type Rgb8 = [number, number, number]

export function mixColor(recipe: Recipe): Rgb8 {
  const reduced = reduceRecipe(recipe)
  let wsum = 0
  const k = [0, 0, 0]
  const s = [0, 0, 0]
  for (const [id, parts] of reduced) {
    const p = pigmentOf(id)!
    const w = parts * p.tint
    wsum += w
    for (let c = 0; c < 3; c++) {
      k[c]! += w * p.K[c]!
      s[c]! += w * p.S[c]!
    }
  }
  const out: Rgb8 = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const r = k[c]! / wsum / (s[c]! / wsum)
    const R = 1 + r - Math.sqrt(r * r + 2 * r)
    let i = Math.floor(R * 4095 + 0.5)
    if (i < 0) i = 0
    else if (i > 4095) i = 4095
    out[c] = LIN2SRGB[i]!
  }
  return out
}
