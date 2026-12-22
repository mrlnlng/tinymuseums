import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze, qOf, type ColourOf, type Painting } from './analyze.ts'
import { CANVASES } from './canvas.ts'
import { adversarialSet, dotSpam, noiseScribble } from './fixtures/generators.ts'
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

test('hand-made good paintings score clearly higher than the adversarial ones', () => {
  const goodQ = good.map((h) => analyze(h.p).q)
  const advQ = adversarialSet().map((a) => analyze(a.painting, { sim: a.sim }).q)
  assert.ok(Math.min(...goodQ) >= 0.5, `min good Q ${Math.min(...goodQ).toFixed(3)}`)
  assert.ok(mean(goodQ) - mean(advQ) >= 0.3, `mean gap ${(mean(goodQ) - mean(advQ)).toFixed(3)}`)
  const modestQ = modest.map((h) => analyze(h.p).q)
  assert.ok(Math.max(...modestQ) < Math.min(...goodQ), 'modest works rank below good works')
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

test('layering costs no extra paint (one cost per colour) and M_eff stays capped by M_vis', () => {
  const adv = adversarialSet()
  const once = analyze(adv.find((a) => a.name === 'expensive-dump x1 gallery')!.painting)
  const ten = analyze(adv.find((a) => a.name === 'expensive-dump x10 gallery')!.painting)
  assert.equal(ten.mCons, once.mCons)
  assert.equal(once.mCons, 60 / 5) // one heritage colour: price / 5
  assert.ok(ten.mEff <= 1.5 * ten.mVis + 1e-9)
})

test('default colour is the real mixed colour: heritage and basic paint land in different bins', () => {
  const p = good[0]!.p
  const real = analyze(p).features.Vb
  assert.ok(real >= 3)
  const paper = analyze({ ...p, strokes: p.strokes.slice(0, 1) })
  assert.equal(paper.features.Vb, 1)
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

test('the eraser leaves bare canvas, and thin watercolor does not hide the painting under it', () => {
  const wells: Painting['wells'] = { '0': [[1, 1]], '1': [[2, 1]] }
  const across = (well: number, y: number, opacity?: number): Painting['strokes'][number] =>
    ({ well, brush: 60, t: 0, points: [[40, y], [600, y]], ...(opacity ? { opacity } : {}) })
  const grid = (strokes: Painting['strokes']) => {
    let cells: unknown[] = []
    analyze({ canvas: 'gallery2', wells, strokes }, { onGrid: (g) => { cells = [...g] } })
    return cells
  }
  const base = [across(0, 100), across(1, 300)]
  assert.equal(grid([...base, across(127, 100), across(127, 300)]).filter(Boolean).length, 0)
  assert.deepEqual(grid([...base, across(1, 100, 20)]), grid(base))
  assert.notDeepEqual(grid([...base, across(1, 100, 80)]), grid(base))
  assert.ok(grid([across(0, 100, 20)]).some(Boolean))
})
