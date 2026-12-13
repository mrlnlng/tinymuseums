import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze, qOf, type ColourOf } from './analyze.ts'
import { CANVASES } from './canvas.ts'
import { adversarialSet, dotSpam, noiseScribble, replayOf } from './fixtures/generators.ts'
import { loadHand } from './fixtures/q-table.ts'
import { decodeStrokes, encodeStrokes } from './strokes.ts'

const hand = loadHand()
const good = hand.filter((h) => h.p.tier === 'good')
const modest = hand.filter((h) => h.p.tier === 'modest')
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length

test('corpus: at least 20 hand-made paintings that encode within their canvas bounds', () => {
  assert.ok(hand.length >= 20)
  assert.ok(good.length >= 15 && modest.length >= 3)
  for (const h of hand) {
    const c = CANVASES[h.p.canvas]
    const back = decodeStrokes(encodeStrokes(h.p.strokes, c), c)
    assert.deepEqual(back, h.p.strokes, h.name)
  }
})

test('generators are deterministic from their seed', () => {
  assert.deepEqual(dotSpam(5).painting, dotSpam(5).painting)
  assert.deepEqual(noiseScribble(5).painting, noiseScribble(5).painting)
  assert.notDeepEqual(noiseScribble(5).painting, noiseScribble(6).painting)
})

test('S0c acceptance: every adversarial fixture has Q < 0.15 or A0 < cost basis', () => {
  const set = adversarialSet()
  set.push(replayOf(good[0]!.p, good[0]!.name, 0), replayOf(good[0]!.p, good[0]!.name, 0.5), replayOf(good[0]!.p, good[0]!.name, 0.25))
  assert.ok(set.length >= 10)
  for (const a of set) {
    const r = analyze(a.painting, { sim: a.sim })
    assert.ok(r.q < 0.15 || r.a0 < r.costBasis, `${a.name}: q=${r.q.toFixed(3)} a0=${r.a0} cost=${r.costBasis.toFixed(0)}`)
  }
})

test('hand-made good paintings score clearly higher than the adversarial ones', () => {
  const goodQ = good.map((h) => analyze(h.p).q)
  const advQ = adversarialSet().map((a) => analyze(a.painting, { sim: a.sim }).q)
  assert.ok(Math.min(...goodQ) >= 0.5, `min good Q ${Math.min(...goodQ).toFixed(3)}`)
  assert.ok(mean(goodQ) - mean(advQ) >= 0.3, `mean gap ${(mean(goodQ) - mean(advQ)).toFixed(3)}`)
  const modestQ = modest.map((h) => analyze(h.p).q)
  assert.ok(Math.max(...modestQ) < Math.min(...goodQ), 'modest works rank below good works')
  const profitable = good.filter((h) => {
    const r = analyze(h.p)
    return r.a0 > r.costBasis
  })
  assert.ok(profitable.length >= good.length * 0.8, `${profitable.length}/${good.length} good paintings profit`)
})

test('dots and hairline strokes do not count as meaningful strokes', () => {
  const r = analyze(dotSpam(7, 'gallery', 1500, 0).painting)
  assert.equal(r.features.Ms, 0)
  assert.equal(r.q, 0)
})

test('an exact replay (sim 0) has Q 0; sim scales Q', () => {
  const p = good[0]!.p
  assert.equal(analyze(p, { sim: 0 }).q, 0)
  assert.ok(Math.abs(analyze(p, { sim: 0.5 }).q - analyze(p).q / 2) < 1e-9)
})

test('layering expensive paint is capped by M_vis', () => {
  const adv = adversarialSet()
  const once = analyze(adv.find((a) => a.name === 'expensive-dump x1 gallery')!.painting)
  const ten = analyze(adv.find((a) => a.name === 'expensive-dump x10 gallery')!.painting)
  assert.ok(ten.mCons > 5 * once.mCons)
  assert.ok(ten.mEff <= 1.5 * ten.mVis + 1e-9)
  assert.ok(ten.a0 <= CANVASES.gallery.priceCap)
})

test('colourOf seam: collapsing every recipe to one colour leaves a single colour bin', () => {
  const flat: ColourOf = () => ({ bin: 'one', lab: [0.5, 0, 0] })
  const r = analyze(good[0]!.p, { colourOf: flat })
  assert.equal(r.features.Vb, 1)
})

test('Q does not fall as meaningful strokes rise', () => {
  const f = analyze(good[0]!.p).features
  let last = -1
  for (let ms = 8; ms <= 400; ms += 8) {
    const { q } = qOf({ ...f, Ms: ms })
    assert.ok(q >= last)
    last = q
  }
})
