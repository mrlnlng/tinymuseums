import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BRUSH_WIDTHS, CANVASES, isqrt, strokeCu, strokeLength1000 } from './canvas.ts'

test('isqrt is the exact floor square root', () => {
  for (const [n, r] of [[0, 0], [1, 1], [2, 1], [3, 1], [4, 2], [999_999, 999], [1_000_000, 1000], [2_000_000, 1414]] as const) {
    assert.equal(isqrt(n), r)
  }
  for (let n = 0; n < 5000; n++) {
    const r = isqrt(n)
    assert.ok(r * r <= n && (r + 1) * (r + 1) > n)
  }
  const big = 8_000_000_000_000_000
  assert.ok(isqrt(big) ** 2 <= big && (isqrt(big) + 1) ** 2 > big)
})

test('canvases are 4:3 and a full cover costs the spec figures (96, 216, 384 units)', () => {
  const units = (c: { w: number; h: number }) => (c.w * c.h) / 200
  assert.deepEqual([CANVASES.postcard, CANVASES.study, CANVASES.gallery].map(units), [96, 216, 384])
  for (const c of Object.values(CANVASES)) assert.equal(c.w * 3, c.h * 4)
  assert.deepEqual([...BRUSH_WIDTHS], [3, 6, 12, 24])
})

test('stroke cu: exact values, minimum 100, ceil of A/2', () => {
  // One point: A = 0.785*w^2.  w=3: 7.065 -> /2 -> min 100.  w=24: 452.16 -> 226.08 -> 227.
  assert.equal(strokeCu([[5, 5]], 3), 100)
  assert.equal(strokeCu([[5, 5]], 6), 100)
  assert.equal(strokeCu([[5, 5]], 12), 100)
  assert.equal(strokeCu([[5, 5]], 24), 227)
  // 100 px straight line, w=6: A = 600 + 28.26 = 628.26 -> 314.13 -> 315.
  assert.equal(strokeLength1000([[0, 0], [100, 0]]), 100_000)
  assert.equal(strokeCu([[0, 0], [100, 0]], 6), 315)
  // 3-4-5 triangle segments are exact: L = 5 + 5 = 10, w=12: A = 120 + 113.04 = 233.04 -> 116.52 -> 117.
  assert.equal(strokeCu([[0, 0], [3, 4], [6, 8]], 12), 117)
  // Exactly on a boundary: L=100, w=24 -> A = 2400 + 452.16, 1426.08 -> 1427.
  assert.equal(strokeCu([[0, 0], [100, 0]], 24), 1427)
})

test('stroke cu stays within one cu of the float formula', () => {
  let s = 12345
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0)
  for (let i = 0; i < 300; i++) {
    const pts: [number, number][] = Array.from({ length: 1 + (next() % 20) }, () => [next() % 320, next() % 240])
    const w = BRUSH_WIDTHS[next() % 4]!
    let L = 0
    for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1])
    const ref = Math.max(100, Math.ceil((L * w + 0.785 * w * w) / 2))
    assert.ok(Math.abs(strokeCu(pts, w) - ref) <= 1 + pts.length * w * 0.0005)
    assert.ok(strokeCu(pts, w) <= ref)
  }
})
