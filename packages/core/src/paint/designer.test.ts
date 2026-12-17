import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mixColor } from './mix.ts'
import { validRecipe } from './pots.ts'
import { designerHsl, designerId, hslToRgb8, isDesignerId, isPigmentId, pigmentOf } from './pigments.ts'

test('designerId snaps to the grid and round-trips through designerHsl', () => {
  assert.equal(designerId(0, 0, 20), 1000)
  assert.equal(designerId(360, 0, 20), 1000) // hue wraps
  assert.equal(designerId(7, 52, 53), designerId(5, 50, 55))
  assert.equal(designerId(200, 200, 90), designerId(200, 100, 80)) // clamped
  assert.deepEqual(designerHsl(designerId(200, 60, 40)), [200, 60, 40])
  const last = designerId(355, 100, 80)
  assert.equal(last, 1000 + 72 * 21 * 13 - 1)
  for (let id = 1000; id <= last; id++) {
    const [h, s, l] = designerHsl(id)
    assert.equal(designerId(h, s, l), id)
  }
  assert.ok(isDesignerId(1000) && isDesignerId(last))
  assert.ok(!isDesignerId(999) && !isDesignerId(last + 1) && !isDesignerId(1000.5))
})

test('isPigmentId / pigmentOf accept static ids 0..22 and designer ids only', () => {
  for (const id of [0, 4, 16, 17, 22, 1000, 20655]) assert.ok(isPigmentId(id) && pigmentOf(id), String(id))
  for (const id of [-1, 23, 999, 20656, 1.5, '3']) assert.ok(!isPigmentId(id), String(id))
  assert.equal(pigmentOf(23), undefined)
  assert.ok(validRecipe([[17, 1], [designerId(200, 60, 40), 3]]))
})

test('designer rows: fixed HSL -> rgb -> K cases (the same numbers are asserted in test/paint_designer_test.lua)', () => {
  const cases: [number, number, number, number, number[], number[], number[]][] = [
    [200, 60, 40, 12080, [41, 122, 163], [21761, 1666, 549], [41, 122, 163]],
    [35, 80, 65, 3128, [237, 178, 94], [14, 346, 3526], [237, 178, 94]],
    [355, 5, 80, 20408, [207, 201, 202], [113, 148, 142], [207, 201, 202]],
    [0, 100, 50, 1266, [255, 0, 0], [0, 2046500, 2046500], [255, 1, 1]],
  ]
  for (const [h, s, l, id, rgb, K, mixed] of cases) {
    assert.equal(designerId(h, s, l), id)
    assert.deepEqual(hslToRgb8(h, s, l), rgb)
    const p = pigmentOf(id)!
    assert.deepEqual([p.name, p.tier, p.price, p.tubeUnits, p.tint], ['Designer paint', 'designer', 40, 100, 100])
    assert.deepEqual(p.K, K)
    assert.deepEqual(p.S, [1000, 1000, 1000])
    assert.deepEqual(mixColor([[id, 1]]), mixed)
  }
})

test('a single designer pigment mixes back to its HSL colour (within 1/255 except 150 highlight ids, never over 3)', () => {
  let over = 0
  for (let id = 1000; id < 1000 + 72 * 21 * 13; id++) {
    const [h, s, l] = designerHsl(id)
    const want = hslToRgb8(h, s, l)
    const got = mixColor([[id, 1]])
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(want[c]! - got[c]!)
      assert.ok(d <= 3, `${id} channel ${c}`)
      if (d > 1) over++
    }
  }
  assert.equal(over, 150)
})

test('iridescent rows carry a sheen and paint their middle stop', () => {
  const gold = pigmentOf(17)!
  assert.deepEqual([gold.name, gold.tier, gold.price, gold.tubeUnits, gold.tint], ['Iridescent Gold', 'iridescent', 80, 100, 100])
  assert.deepEqual(gold.sheen, ['#F7E08A', '#D9A93A', '#FFF4C2'])
  assert.deepEqual(gold.K, [68, 458, 10856])
  assert.deepEqual(mixColor([[17, 1]]), [217, 169, 58])
  assert.equal(pigmentOf(22)!.name, 'Interference Lilac')
  assert.deepEqual(mixColor([[17, 1], [18, 1]]).length, 3)
})
