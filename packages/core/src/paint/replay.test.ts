import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CANVASES } from './canvas.ts'
import { mixColor } from './mix.ts'
import { replayBatches, replayStrokes } from './replay.ts'
import type { Recipe } from './pots.ts'
import type { Stroke } from './strokes.ts'

const hand = JSON.parse(readFileSync(new URL('./fixtures/hand/three-strokes.json', import.meta.url), 'utf8')) as {
  canvas: keyof typeof CANVASES
  wells: Record<string, Recipe>
  strokes: Stroke[]
}
const c = CANVASES[hand.canvas]
const run = () => replayBatches(c.w, c.h, [{ strokes: hand.strokes, recipes: hand.wells }])
const px = (b: Uint8Array, x: number, y: number) => Array.from(b.subarray((y * c.w + x) * 4, (y * c.w + x) * 4 + 4))

test('replay is deterministic and paints the fixture', () => {
  const a = run()
  const b = run()
  assert.equal(a.length, c.w * c.h * 4)
  assert.equal(createHash('sha256').update(a).digest('hex'), createHash('sha256').update(b).digest('hex'))
  assert.deepEqual(px(a, 0, 0), [255, 255, 255, 255])
  assert.deepEqual([...px(a, 80, 21).slice(0, 3)], mixColor(hand.wells['0']!))
})

test('a stroke with no recipe is skipped; a single point stamps one dab', () => {
  const blank = replayBatches(c.w, c.h, [{ strokes: hand.strokes, recipes: {} }])
  assert.ok(blank.every((v) => v === 255))
  const dot = replayStrokes(20, 20, [{ stroke: { well: 0, brush: 3, t: 0, points: [[10, 10]] }, rgb: [0, 0, 0] }])
  assert.deepEqual(Array.from(dot.subarray((10 * 20 + 10) * 4, (10 * 20 + 10) * 4 + 3)), [0, 0, 0])
  assert.deepEqual(Array.from(dot.subarray(0, 4)), [255, 255, 255, 255])
})
