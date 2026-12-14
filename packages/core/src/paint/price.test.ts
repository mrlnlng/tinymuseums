import assert from 'node:assert/strict'
import { test } from 'node:test'
import { qOf, type Features } from './analyze.ts'
import { CANVASES } from './canvas.ts'
import { adversarialSet, dotSpam, noiseScribble, repeatedMix, replayOf } from './fixtures/generators.ts'
import { loadHand } from './fixtures/q-table.ts'
import { ALGO_VERSION, appraisalOf, appraise, materialsMultiplier } from './price.ts'

const CANVAS_KEYS = Object.keys(CANVASES) as (keyof typeof CANVASES)[]
const hand = loadHand()
const good = hand.filter((h) => h.p.tier === 'good')

// Spec 6.4 worked examples: features, M_eff and the expected Q and A0.
const examples: { name: string; canvas: keyof typeof CANVASES; f: Features; mEff: number; q: number; a0: number }[] = [
  { name: 'A trivial', canvas: 'postcard', f: { C: 0.4, Vb: 1, Xa: 0, Dm: 0, e: 0.02, Cp: 0.15, coh: 1, sp: 0, Sd: 0, Ms: 3 }, mEff: 4, q: 0.04, a0: 7 },
  { name: 'B mid', canvas: 'study', f: { C: 0.92, Vb: 14, Xa: 0.45, Dm: 5, e: 0.09, Cp: 0.55, coh: 1, sp: 0, Sd: 0.55, Ms: 140 }, mEff: 41, q: 0.595, a0: 138 },
  { name: 'C masterpiece', canvas: 'gallery', f: { C: 1, Vb: 38, Xa: 0.7, Dm: 14, e: 0.2, Cp: 0.8, coh: 1, sp: 0, Sd: 0.78, Ms: 700 }, mEff: 173, q: 0.862, a0: 608 },
  { name: 'D expensive dump', canvas: 'gallery', f: { C: 1, Vb: 1, Xa: 0, Dm: 0, e: 0, Cp: 0, coh: 1, sp: 0, Sd: 0.05, Ms: 8 }, mEff: 461, q: 0.12, a0: 245 },
]

test('worked examples A-D: Q within 0.01 and A0 within 2 of the spec', () => {
  for (const x of examples) {
    const { q } = qOf(x.f, 1, true)
    assert.ok(Math.abs(q - x.q) <= 0.01, `${x.name}: q ${q.toFixed(3)} vs ${x.q}`)
    // A0 from the spec's own Q, so the check isolates the appraisal formula.
    const a0 = appraisalOf(x.q, x.mEff, x.canvas)
    assert.ok(Math.abs(a0 - x.a0) <= 2, `${x.name}: a0 ${a0} vs ${x.a0}`)
  }
})

test('invariant (iv): A0 never exceeds the canvas cap', () => {
  for (const c of CANVAS_KEYS) {
    for (let q = 0; q <= 1.0001; q += 0.01) {
      for (const m of [0, 10, 100, 1000, 10000]) assert.ok(appraisalOf(Math.min(q, 1), m, c) <= CANVASES[c].priceCap)
    }
  }
})

test('invariant (iii): A0 never decreases when Q rises with M fixed', () => {
  for (const c of CANVAS_KEYS) {
    for (const m of [0, 1, 5, 20, 60, 150, 400, 1000]) {
      let last = -1
      for (let i = 0; i <= 2000; i++) {
        const a = appraisalOf(i / 2000, m, c)
        assert.ok(a >= last, `${c} M=${m} q=${i / 2000}: ${a} < ${last}`)
        last = a
      }
    }
  }
})

test('invariant (ii): m >= 1 exactly from Q 0.583', () => {
  assert.ok(materialsMultiplier(0.5832) < 1)
  assert.ok(materialsMultiplier(0.5834) >= 1)
  for (let q = 0; q < 0.5833; q += 0.001) assert.ok(materialsMultiplier(q) < 1)
})

test('invariant (i) on the formula: Q < 0.30 gives A0 below canvas + M, even at M = 0 and tiny M', () => {
  for (const c of CANVAS_KEYS) {
    for (const m of [0, 0.1, 0.5, 1, 2, 4, 10, 30, 100, 300, 1000]) {
      for (let i = 0; i < 3000; i++) {
        const q = i / 10000
        const a = appraisalOf(q, m, c)
        assert.ok(a < CANVASES[c].price + m, `${c} M=${m} q=${q}: a0 ${a} vs cost ${CANVASES[c].price + m}`)
      }
    }
  }
})

test('invariants (i) and (iv) on generated paintings (fixed seeds) and the whole corpus', () => {
  const all = [
    ...hand.map((h) => ({ name: h.name, p: h.p, sim: 1 })),
    ...adversarialSet().map((a) => ({ name: a.name, p: a.painting, sim: a.sim })),
  ]
  for (let seed = 100; seed < 112; seed++) {
    for (const c of CANVAS_KEYS) {
      for (const a of [noiseScribble(seed, c, 20 + ((seed * 37) % 400), seed % 4), dotSpam(seed, c, 50 + ((seed * 53) % 600), seed % 4), repeatedMix(seed, c, 1 + (seed % 3))]) {
        all.push({ name: `${a.name} #${seed}`, p: a.painting, sim: 1 })
      }
    }
  }
  for (const sim of [0.5, 0.25]) all.push({ name: `replay ${sim}`, p: good[0]!.p, sim })
  let lowQ = 0
  for (const x of all) {
    const r = appraise(x.p, { sim: x.sim })
    assert.ok(r.a0 <= CANVASES[r.canvas].priceCap, x.name)
    assert.equal(r.algoVersion, ALGO_VERSION)
    if (r.q < 0.3) {
      lowQ++
      assert.ok(r.a0 < r.costBasis, `${x.name}: q=${r.q.toFixed(3)} a0=${r.a0} cost=${r.costBasis.toFixed(1)}`)
    }
  }
  assert.ok(lowQ >= 20)
})

test('corpus: every adversarial fixture has Q < 0.15 or A0 < cost basis; every good hand painting has Q >= 0.5', () => {
  const set = adversarialSet()
  set.push(replayOf(good[0]!.p, good[0]!.name, 0), replayOf(good[0]!.p, good[0]!.name, 0.5), replayOf(good[0]!.p, good[0]!.name, 0.25))
  for (const a of set) {
    const r = appraise(a.painting, { sim: a.sim })
    assert.ok(r.q < 0.15 || r.a0 < r.costBasis, `${a.name}: q=${r.q.toFixed(3)} a0=${r.a0} cost=${r.costBasis.toFixed(0)}`)
  }
  for (const h of good) {
    const q = appraise(h.p).q
    assert.ok(q >= 0.5, `${h.name} q=${q.toFixed(3)}`)
  }
})

test('listing floor: Q below 0.12 is not listable', () => {
  assert.equal(appraise(dotSpam(7, 'gallery', 1500, 0).painting).listable, false)
  assert.equal(appraise(good[0]!.p).listable, true)
})

test('appraisal paint cost is price / 5 per distinct pigment, however much ink is used', async () => {
  const { expensiveDump } = await import('./fixtures/generators.ts')
  const two = appraise(expensiveDump(61, 'gallery', 3, [[13, 1], [0, 2]]).painting)
  assert.equal(two.mCons, 60 / 5 + 10 / 5)
  assert.equal(two.costBasis, CANVASES.gallery.price + two.mCons)
})
