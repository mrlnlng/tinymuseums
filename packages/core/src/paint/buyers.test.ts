import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bidsFor, demandFactor, PROFILES, rollFactor, tasteMatch } from './buyers.ts'

const norm = { Cn: 1, Vn: 0.6, Xn: 0.5, Dt: 0.5, Nf: 1, S: 0.5, Mn: 0.5 }
const a = { a0: 300, q: 0.7, norm }

test('taste match stays in [0,1] and follows the spec table', () => {
  for (const p of PROFILES) for (const t of [{}, { coolShare: 1, meanL: 0, chroma: 1 }, { coolShare: 0, meanL: 1, chroma: 0 }]) {
    const mu = tasteMatch(p, a, t)
    assert.ok(mu >= 0 && mu <= 1, `${p} ${mu}`)
  }
  assert.equal(tasteMatch('cool', a, { coolShare: 0.9 }), 0.9)
  assert.equal(tasteMatch('moody', a, { meanL: 0.2 }), 0.8)
  assert.equal(tasteMatch('detail', a), 0.5)
  // calm: minimalism wins (high Q, few colours) over a busy painting
  assert.ok(tasteMatch('calm', { ...a, norm: { ...norm, Vn: 0.1 } }) > tasteMatch('calm', { ...a, norm: { ...norm, Vn: 0.9 } }))
})

test('R_c is keyed on the painting and bounded [0.94, 1.06]', () => {
  for (let i = 0; i < 200; i++) {
    for (const p of PROFILES) {
      const r = rollFactor('s', `paint${i}`, p)
      assert.ok(r >= 0.94 && r <= 1.06)
      assert.equal(r, rollFactor('s', `paint${i}`, p))
    }
  }
  assert.notEqual(rollFactor('s', 'p1', 'cool'), rollFactor('s', 'p2', 'cool'))
})

test('demand factor: 1.08 when quiet, 0.90 floor when crowded, Ltarget >= 10', () => {
  assert.equal(demandFactor(0, 100), 1.08)
  assert.equal(demandFactor(1000, 100), 0.9)
  assert.ok(Math.abs(demandFactor(10, 0) - 0.9) < 1e-12) // Ltarget 10 -> 1.08-0.18
  assert.ok(Math.abs(demandFactor(5, 20) - 0.99) < 1e-12) // 1.08 - 0.18*5/10
})

test('bids lie in the total band A0*[0.76,1.37] and come sorted', () => {
  for (let i = 0; i < 500; i++) {
    const d = demandFactor(i % 40, 30)
    const bids = bidsFor(a, `p${i}`, 'k', d, { coolShare: (i % 7) / 6, meanL: (i % 5) / 4, chroma: (i % 3) / 2 })
    assert.equal(bids.length, 5)
    for (let j = 0; j < 5; j++) {
      assert.ok(bids[j]!.v >= a.a0 * 0.76 - 1e-9 && bids[j]!.v <= a.a0 * 1.375, `${bids[j]!.v}`)
      if (j) assert.ok(bids[j - 1]!.v >= bids[j]!.v)
    }
  }
})
