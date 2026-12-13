import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PIGMENTS } from './pigments.ts'
import { POT_CAP_CU, draw, mixSplit, recipeKey, refund, reduceRecipe, runCase, stampsPerCuE6, topUp, type Recipe } from './pots.ts'
import { lcg } from './strokes.ts'

interface Case {
  op: string
  input: unknown
  expect: unknown
}
const golden: Case[] = JSON.parse(readFileSync(new URL('./fixtures/pot-golden.json', import.meta.url), 'utf8'))

test('every golden case matches', () => {
  assert.ok(golden.length >= 140)
  assert.deepEqual(new Set(golden.map((c) => c.op)), new Set(['mixSplit', 'recipeKey', 'topUp', 'draw', 'refund', 'stampsPerCu']))
  for (const c of golden) assert.deepEqual(runCase(c.op, c.input), c.expect, JSON.stringify(c))
})

test('golden file covers the error codes', () => {
  const codes = new Set(golden.flatMap((c) => ((c.expect as { error?: string }).error ? [(c.expect as { error: string }).error] : [])))
  for (const code of ['bad_recipe', 'bad_units', 'bad_amount', 'well_busy', 'cap', 'empty', 'no_paint']) assert.ok(codes.has(code), code)
})

test('mix splits sum to exactly units*100, stay within one cu of exact, and ties go to the lower pigment id', () => {
  const next = lcg(99)
  for (let i = 0; i < 500; i++) {
    const ids = [...new Set(Array.from({ length: 1 + (next() % 4) }, () => next() % 17))]
    const recipe: Recipe = ids.map((id) => [id, 1 + (next() % 10)])
    const units = 1 + (next() % 200)
    const split = mixSplit(recipe, units)
    const P = recipe.reduce((a, [, p]) => a + p, 0)
    assert.equal(split.reduce((a, b) => a + b, 0), units * 100)
    recipe.forEach(([, p], k) => {
      const exact = (units * 100 * p) / P
      assert.ok(split[k]! >= Math.floor(exact) && split[k]! <= Math.ceil(exact))
    })
  }
  // 1:1:1 over 100 cu: remainder 1 goes to the lowest id, whatever the order given.
  assert.deepEqual(mixSplit([[2, 1], [0, 1], [1, 1]], 1), [33, 34, 33])
  assert.deepEqual(mixSplit([[0, 1], [1, 1], [2, 1]], 1), [34, 33, 33])
  // 200 cu over three equal parts: two leftover cu go to the two lowest ids (3, 4), not to id 9.
  assert.deepEqual(mixSplit([[4, 1], [3, 1], [9, 1]], 2), [67, 67, 66])
})

test('recipe keys are GCD-reduced and order independent: 2:1 equals 4:2', () => {
  assert.equal(recipeKey([[2, 2], [0, 1]]), recipeKey([[2, 4], [0, 2]]))
  assert.equal(recipeKey([[2, 4], [0, 2]]), '0:1,2:2')
  assert.equal(recipeKey([[5, 10]]), '5:1')
  assert.deepEqual(reduceRecipe([[3, 6], [1, 9]]), [[1, 3], [3, 2]])
})

test('top-up, well_busy and the 500 u cap', () => {
  const first = topUp(null, [[2, 2], [0, 1]], 20) as { pot: { recipe: Recipe; cu: number } }
  assert.deepEqual(first.pot, { recipe: [[0, 1], [2, 2]], cu: 2000 })
  const more = topUp(first.pot, [[0, 2], [2, 4]], 30) as { pot: { cu: number } }
  assert.equal(more.pot.cu, 5000)
  assert.deepEqual(topUp(first.pot, [[0, 1], [2, 1]], 5), { error: 'well_busy' })
  assert.deepEqual(topUp({ recipe: [[0, 1]], cu: 49900 }, [[0, 1]], 1), { pot: { recipe: [[0, 1]], cu: 50000 }, split: [100] })
  assert.deepEqual(topUp({ recipe: [[0, 1]], cu: 49901 }, [[0, 1]], 1), { error: 'cap' })
  assert.deepEqual(topUp(null, [[0, 1]], 201), { error: 'bad_units' })
})

test('draw to 0, then reject; refund after undo restores the pot', () => {
  const recipe: Recipe = [[0, 2], [2, 1]]
  let pot = { recipe, cu: 450 }
  for (const n of [100, 227, 100, 23]) pot = (draw(pot, n) as { pot: typeof pot }).pot
  assert.equal(pot.cu, 0)
  assert.deepEqual(draw(pot, 1), { error: 'empty' })
  assert.deepEqual(draw({ recipe, cu: 99 }, 100), { error: 'no_paint' })
  const after = (draw({ recipe, cu: 1000 }, 315) as { pot: typeof pot }).pot
  assert.deepEqual(refund(after, 315), { pot: { recipe, cu: 1000 } })
  assert.deepEqual(refund({ recipe, cu: POT_CAP_CU }, 1), { error: 'cap' })
})

test('stampsPerCu follows the recipe, not the amount; basic 0.10, studio 0.25, heritage 1.20 stamps a unit', () => {
  assert.equal(stampsPerCuE6([[0, 1]]), 1000) // 0.10 per unit = 0.001 per cu
  assert.equal(stampsPerCuE6([[7, 1]]), 2500)
  assert.equal(stampsPerCuE6([[13, 1]]), 12000)
  assert.equal(stampsPerCuE6([[0, 1], [13, 1]]), 6500) // equal parts: mean of 1000 and 12000
  assert.equal(stampsPerCuE6([[0, 2], [2, 4]]), stampsPerCuE6([[0, 1], [2, 2]]))
  assert.equal(stampsPerCuE6([[0, 1], [7, 1]]), 1750)
  assert.equal(PIGMENTS.length, 17)
})
