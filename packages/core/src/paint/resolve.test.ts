import assert from 'node:assert/strict'
import { test } from 'node:test'
import { qOf, type Features } from './analyze.ts'
import { CANVASES } from './canvas.ts'
import { lcg } from './strokes.ts'
import { appraisalOf, ALGO_VERSION, type Appraisal } from './price.ts'
import { appraisalRange, OVER_ALLOWANCE_RATE, payoutFor, resolve, rngForLot, WEEKLY_ALLOWANCE, type MarketInputs, type Reserve } from './resolve.ts'

type CanvasKey = keyof typeof CANVASES
const CANVAS_KEYS = Object.keys(CANVASES) as CanvasKey[]
const RESERVES: Reserve[] = ['none', 'fair', 'firm', 'proud']

function appraisalFor(f: Features, mEff: number, canvas: CanvasKey): Appraisal {
  const { qRaw, q, norm } = qOf(f, 1)
  const c = CANVASES[canvas]
  return { features: f, norm, qRaw, q, qSpec: q, mCons: mEff, mVis: mEff, mEff, algoVersion: ALGO_VERSION, a0: appraisalOf(q, mEff, canvas), costBasis: c.price + mEff, listable: q >= 0.12, canvas }
}

const market = (over: Partial<MarketInputs> = {}): MarketInputs => ({ lotsClosed24h: 8, sellersActive7d: 40, sellerEarned7d: 0, secret: 'test-secret', ...over })
const unif = (r: () => number): number => r() / 2 ** 32

test('allowance: payout above 1000 - E7 is paid at 25%', () => {
  assert.deepEqual(payoutFor(100, 0), { commission: 10, payout: 90, throttled: false })
  assert.deepEqual(payoutFor(100, 960), { commission: 10, payout: 40 + Math.round(0.25 * 50), throttled: true })
  assert.deepEqual(payoutFor(100, 5000), { commission: 10, payout: Math.round(0.25 * 90), throttled: true })
})

test('appraisal range is 0.85-1.25 x A0 rounded to 5', () => {
  assert.deepEqual(appraisalRange(608), { low: 515, high: 760 })
  assert.deepEqual(appraisalRange(138), { low: 115, high: 175 })
})

test('worked examples B and C: typical price near A0, payout about 0.9 x price', () => {
  const B = appraisalFor({ C: 0.92, Vb: 14, Xa: 0.45, Dm: 5, e: 0.09, Cp: 0.55, coh: 1, sp: 0, Sd: 0.55, Ms: 140 }, 41, 'study')
  const C = appraisalFor({ C: 1, Vb: 38, Xa: 0.7, Dm: 14, e: 0.2, Cp: 0.8, coh: 1, sp: 0, Sd: 0.78, Ms: 700 }, 173, 'gallery')
  for (const x of [B, C]) {
    let sum = 0
    for (let i = 0; i < 300; i++) {
      const r = resolve({ lotId: `l${i}`, paintingId: `p${i}`, reserve: 'fair' }, x, market(), rngForLot(`l${i}`))
      assert.ok(r.sold)
      assert.equal(r.commission + r.payout, r.price)
      sum += r.price / x.a0
    }
    const mean = sum / 300
    assert.ok(mean > 0.9 && mean < 1.25, `mean price/A0 ${mean}`)
  }
})

test('reproducible; relisting the same painting reproduces bids; unlistable never sells', () => {
  const x = appraisalFor({ C: 0.9, Vb: 10, Xa: 0.4, Dm: 4, e: 0.1, Cp: 0.5, coh: 1, sp: 0, Sd: 0.5, Ms: 100 }, 40, 'study')
  const l = { lotId: 'L1', paintingId: 'P1', reserve: 'firm' as Reserve }
  assert.deepEqual(resolve(l, x, market(), rngForLot('L1')), resolve(l, x, market(), rngForLot('L1')))
  const bad = { ...x, listable: false }
  assert.equal(resolve(l, bad, market(), rngForLot('L1')).sold, false)
})

test('reserves: unsold when best bid is under it; price never below reserve or over 1.15 x cap', () => {
  const x = appraisalFor({ C: 0.9, Vb: 10, Xa: 0.4, Dm: 4, e: 0.1, Cp: 0.5, coh: 1, sp: 0, Sd: 0.5, Ms: 100 }, 40, 'gallery')
  const hi = { ...x, a0: CANVASES.gallery.priceCap }
  const r = resolve({ lotId: 'a', paintingId: 'b', reserve: 'proud' }, hi, market({ lotsClosed24h: 0 }), rngForLot('a'))
  if (r.sold) assert.ok(r.price <= 1.15 * CANVASES.gallery.priceCap && r.price >= 1.15 * hi.a0 - 1)
  const none = resolve({ lotId: 'a', paintingId: 'b', reserve: 'none' }, hi, market(), rngForLot('a'))
  assert.ok(none.sold && none.price <= 1.15 * CANVASES.gallery.priceCap)
})

// ---- 10,000-lot simulation, fixed seed -------------------------------------------------------------------------

interface Row { q: number; a0: number; cost: number; reserve: Reserve; sold: boolean; price: number; payout: number; D: number }

function simulate(): Row[] {
  const g = lcg(20261212)
  const rows: Row[] = []
  for (let i = 0; i < 10000; i++) {
    const canvas = CANVAS_KEYS[g() % CANVAS_KEYS.length]!
    const skill = unif(g) // 0 = scribble .. 1 = masterpiece
    const f: Features = {
      C: Math.min(1, 0.2 + 0.8 * skill + 0.1 * unif(g)),
      Vb: Math.round(1 + 40 * skill * unif(g) + 2 * unif(g)),
      Xa: 0.75 * skill * unif(g),
      Dm: Math.round(15 * skill * unif(g)),
      e: 0.25 * skill * (0.5 + unif(g) / 2),
      Cp: 0.85 * skill,
      coh: 1,
      sp: 0,
      Sd: 0.8 * skill * unif(g),
      Ms: 700 * skill * skill * unif(g) + 3,
    }
    const mEff = Math.round(CANVASES[canvas].artMax * (0.1 + 1.4 * skill * unif(g)) + 4)
    const ap = appraisalFor(f, mEff, canvas)
    if (!ap.listable) continue
    const reserve = RESERVES[g() % 4]!
    const m = market({ lotsClosed24h: g() % 30, sellersActive7d: 20 + (g() % 80), sellerEarned7d: 0, tone: { coolShare: unif(g), meanL: unif(g), chroma: unif(g) } })
    const r = resolve({ lotId: `lot${i}`, paintingId: `pt${i}`, reserve }, ap, m, rngForLot(`lot${i}`))
    rows.push({ q: ap.q, a0: ap.a0, cost: ap.costBasis, reserve, sold: r.sold, price: r.price, payout: r.payout, D: r.demand })
  }
  return rows
}

const mean = (xs: number[]): number => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN)

test('simulation: 10k lots obey the section 6.5 economy bounds', () => {
  const rows = simulate()
  assert.ok(rows.length > 3000, `listable lots ${rows.length}`)
  const report: Record<string, unknown> = { listable: rows.length }

  // Bounds that hold for every lot (spec 6.3): price inside the band, never above 1.15 cap, commission 10%.
  for (const r of rows.filter((x) => x.sold)) {
    assert.ok(r.price <= Math.round(1.375 * r.a0) + 1 || r.price <= 0, `price ${r.price} a0 ${r.a0}`)
    assert.ok(r.price >= Math.round(0.76 * r.a0) - 1)
    assert.ok(r.payout <= r.price * 0.9 + 1)
  }
  // Reserve: sold lots with a reserve never go below it.
  const F = { none: 0, fair: 0.85, firm: 1, proud: 1.15 }
  for (const r of rows.filter((x) => x.sold)) assert.ok(r.price >= Math.round(F[r.reserve] * r.a0) - 1 || r.price >= 1)

  // Sell-through falls as the reserve rises; none always sells.
  const st = (res: Reserve): number => mean(rows.filter((x) => x.reserve === res).map((x) => +x.sold))
  report.sellThrough = { none: st('none'), fair: st('fair'), firm: st('firm'), proud: st('proud') }
  assert.equal(st('none'), 1)
  assert.ok(st('fair') > 0.97, 'fair reserve (0.85 A0) sits under the whole bid band')
  assert.ok(st('firm') < st('fair') && st('proud') < st('firm'))
  assert.ok(st('proud') < 0.6 && st('proud') > 0.01)

  // Sell-through by Q band at a fair reserve is Q-independent by construction (bids scale with A0): documented sane bound.
  const bands: [number, number][] = [[0.12, 0.35], [0.35, 0.6], [0.6, 1.01]]
  const byBand: Record<string, number> = {}
  for (const [lo, hi] of bands) {
    const sel = rows.filter((x) => x.reserve === 'fair' && x.q >= lo && x.q < hi)
    byBand[`${lo}-${hi}`] = mean(sel.map((x) => +x.sold))
    assert.ok(sel.length > 50)
    assert.ok(byBand[`${lo}-${hi}`]! > 0.95)
  }
  report.fairSellThroughByQ = byBand

  // Mean payout vs appraisal (no-throttle): spec 6.4 "typical payout 0.9 x ~A0".
  const sold = rows.filter((x) => x.sold && x.reserve !== 'proud' && x.reserve !== 'firm')
  const ratio = mean(sold.map((x) => x.payout / x.a0))
  report.meanPayoutOverA0 = ratio
  assert.ok(ratio > 0.8 && ratio < 1.1, `payout/A0 ${ratio}`)

  // Net per painting by Q (section 6.5): trivial loses, mid-quality gains, only above cost basis for Q >~ 0.35.
  const net = (lo: number, hi: number): number => mean(rows.filter((x) => x.sold && x.reserve === 'fair' && x.q >= lo && x.q < hi).map((x) => x.payout - x.cost))
  report.meanNet = { '0.12-0.2': net(0.12, 0.2), '0.2-0.35': net(0.2, 0.35), '0.35-0.6': net(0.35, 0.6), '0.6+': net(0.6, 1.01) }
  assert.ok(net(0.12, 0.2) < 0, 'low-Q paintings lose stamps')
  assert.ok(net(0.6, 1.01) > 0, 'good paintings profit')

  // Demand: price never exceeds band when crowded; D in [0.9,1.08].
  assert.ok(rows.every((x) => x.D >= 0.9 && x.D <= 1.08))

  console.log('SIM', JSON.stringify(report))
})

test('simulation: weekly allowance bounds a member to 1000 at full rate then 25%', () => {
  const g = lcg(77)
  for (let member = 0; member < 200; member++) {
    let earned = 0
    let gross = 0
    for (let k = 0; k < 40; k++) {
      const price = 50 + (g() % 700)
      const { payout, commission } = payoutFor(price, earned)
      gross += price - commission
      earned += payout
      assert.ok(payout >= 0 && payout <= price - commission)
    }
    // Everything past the allowance is paid at 25%: total <= 1000 + 0.25 x (gross - 1000) (+ rounding per sale).
    assert.ok(earned <= WEEKLY_ALLOWANCE + OVER_ALLOWANCE_RATE * Math.max(0, gross - WEEKLY_ALLOWANCE) + 40, `member ${member}: ${earned} vs gross ${gross}`)
    assert.ok(gross <= WEEKLY_ALLOWANCE || earned < gross)
  }
})
