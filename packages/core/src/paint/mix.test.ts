import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { LIN2SRGB } from './lin2srgb.ts'
import { mixColor, type Rgb8 } from './mix.ts'
import { PIGMENTS } from './pigments.ts'
import type { Recipe } from './pots.ts'

interface Case {
  recipe: Recipe
  rgb: Rgb8
}
const golden: Case[] = JSON.parse(readFileSync(new URL('./fixtures/mix-golden.json', import.meta.url), 'utf8'))

const lin = (v: number) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}
/** OKLab [L, a, b] of an sRGB byte colour (test-only; may use pow). */
const oklab = ([r, g, b]: Rgb8) => {
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ] as const
}
const chroma = (c: Rgb8) => Math.hypot(oklab(c)[1], oklab(c)[2])
const L = (c: Rgb8) => oklab(c)[0]

const LEMON = 0, RED = 1, SKY = 2, WHITE = 3, BLACK = 4

test('LUT is a monotonic 4096-entry sRGB curve', () => {
  assert.equal(LIN2SRGB.length, 4096)
  assert.equal(LIN2SRGB[0], 0)
  assert.equal(LIN2SRGB[4095], 255)
  for (let i = 1; i < 4096; i++) assert.ok(LIN2SRGB[i]! >= LIN2SRGB[i - 1]!)
})

test('every golden case matches and every pigment is covered', () => {
  assert.equal(golden.length, 200)
  for (const c of golden) assert.deepEqual(mixColor(c.recipe), c.rgb, JSON.stringify(c))
  const seen = new Set(golden.flatMap((c) => c.recipe.map(([id]) => id)))
  for (const p of PIGMENTS.filter((q) => q.id < 17)) assert.ok(seen.has(p.id), `pigment ${p.id} not in golden`) // the golden predates ids 17+
  assert.ok(golden.every((c) => c.recipe.length >= 1 && c.recipe.length <= 4))
})

test('colour depends on the ratio only', () => {
  assert.deepEqual(mixColor([[LEMON, 2], [SKY, 6]]), mixColor([[SKY, 3], [LEMON, 1]]))
  assert.deepEqual(mixColor([[RED, 7]]), mixColor([[RED, 1]]))
})

test('single pigments look like their names', () => {
  assert.deepEqual(mixColor([[LEMON, 1]]), [250, 230, 40])
  assert.ok(L(mixColor([[WHITE, 1]])) > 0.9)
  assert.ok(L(mixColor([[BLACK, 1]])) < 0.3)
})

test('Sky Blue + Lemon is green', () => {
  const [r, g, b] = mixColor([[SKY, 1], [LEMON, 1]])
  assert.ok(g > r && g > b, `${r},${g},${b}`)
})

test('equal red, blue, yellow is mud', () => {
  assert.ok(chroma(mixColor([[RED, 1], [SKY, 1], [LEMON, 1]])) < 0.08)
})

test('white raises L monotonically, black lowers it', () => {
  for (const base of [RED, SKY, 6, 9]) {
    let prev = L(mixColor([[base, 1]]))
    for (let w = 1; w <= 10; w++) {
      const l = L(mixColor([[base, 1], [WHITE, w]]))
      assert.ok(l > prev, `white ${w} on ${base}`)
      prev = l
    }
    prev = L(mixColor([[base, 1]]))
    for (let k = 1; k <= 10; k++) {
      const l = L(mixColor([[base, 1], [BLACK, k]]))
      assert.ok(l <= prev + 1e-12, `black ${k} on ${base}`) // may bottom out at the darkest byte
      if (k <= 3) assert.ok(l < prev, `black ${k} on ${base}`)
      prev = l
    }
  }
})

test('1:1 differs from 1:3', () => {
  assert.notDeepEqual(mixColor([[LEMON, 1], [SKY, 1]]), mixColor([[LEMON, 1], [SKY, 3]]))
})

test('heritage pigments have higher chroma and tint than basics of the same hue', () => {
  const maxBasicTint = Math.max(...PIGMENTS.filter((p) => p.tier === 'basic').map((p) => p.tint))
  const minBasicChroma = Math.min(...[LEMON, RED, SKY].map((i) => chroma(mixColor([[i, 1]]))))
  for (const p of PIGMENTS.filter((q) => q.tier === 'heritage')) {
    assert.ok(p.tint > maxBasicTint, p.name)
    assert.ok(chroma(mixColor([[p.id, 1]])) > minBasicChroma * 0.9, p.name)
  }
  assert.ok(chroma(mixColor([[16, 1]])) > chroma(mixColor([[9, 1]])) * 0.99)
  assert.ok(chroma(mixColor([[13, 1]])) > chroma(mixColor([[7, 1]])))
  assert.ok(chroma(mixColor([[14, 1]])) > chroma(mixColor([[RED, 1]])))
})
