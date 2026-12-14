// Tap-to-zoom on the painting viewer: a tap on the painting enters zoom; wheel, pinch and double-tap change
// the level (1x..5x), a drag pans, swipes do not step; the close control (and Escape) leave zoom first.
// Sizes: ph 390x844 upright, sw 757x283 sideways phone (both touch), d1080 (mouse).
// Usage: node scripts/lab-viewer-zoom.mjs [hooks-bundle-dir] [out-dir]   (ONLY=ph,sw)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = resolve(process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums')
const out = resolve(process.argv[3] ?? app + 'out/viewer-zoom')
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP } = await import('./verify-lib.mjs')
VP.sw = { viewport: { width: 757, height: 283 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['ph', 'sw', 'd1080']
const TOUCH = { d1080: false, ph: true, sw: true }
const PAINTING = { x: 11.8908, y: 2.326 }
let passed = true, checks = 0
const check = (ok, what, detail = '') => { checks++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`); passed = ok && passed; return ok }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const texts = (P) => P.lines.map(([, t]) => t)
const level = (P) => { let l = null; for (const t of texts(P)) { const m = /^TM_VIEWER zoom level=([\d.]+)/.exec(t); if (m) l = Number(m[1]) } return l }
const pan = (P) => { let l = null; for (const t of texts(P)) { const m = /^TM_VIEWER zoom pan=(-?[\d.]+),(-?[\d.]+)/.exec(t); if (m) l = { x: Number(m[1]), y: Number(m[2]) } } return l }
const count = (P, re) => texts(P).filter((t) => re.test(t)).length
const state = (P) => { let s = null; for (const t of texts(P)) { if (/^TM_VIEWER zoom on/.test(t)) s = 'on'; else if (/^TM_VIEWER zoom off/.test(t)) s = 'off'; else if (/^TM_VIEWER (show|close)\b/.test(t)) s = /show/.test(t) ? 'off' : 'closed' } return s }
const hits = (P) => { const l = [...texts(P)].reverse().find((t) => /^TM_VIEWER hits /.test(t)); const o = {}; for (const m of (l ?? '').matchAll(/(\w+)=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/g)) o[m[1]] = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }; for (const m of (l ?? '').matchAll(/(\w+):(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/g)) o[m[1]] = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }; return o }
async function waitFor(fn, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(60) } return false }

async function cdp(P, fn) { const c = await P.ctx.newCDPSession(P.page); try { await fn(c) } finally { await c.detach() } }
const abs = (P, p) => ({ x: P.rect.x + p.x, y: P.rect.y + p.y })
async function touchSeq(P, steps) { // steps: arrays of point lists, one dispatch each
  await cdp(P, async (c) => {
    for (let i = 0; i < steps.length; i++) {
      const pts = steps[i].map((p) => abs(P, p))
      await c.send('Input.dispatchTouchEvent', { type: i === 0 ? 'touchStart' : i === steps.length - 1 ? 'touchEnd' : 'touchMove', touchPoints: i === steps.length - 1 ? [] : pts })
      await sleep(i === 0 ? 120 : 30)
    }
  })
}
async function tap(P, x, y) {
  if (TOUCH[P.vp]) return touchSeq(P, [[{ x, y }], [{ x, y }]])
  const a = abs(P, { x, y }); await P.page.mouse.move(a.x, a.y); await P.page.mouse.down(); await sleep(80); await P.page.mouse.up()
}
async function drag(P, from, to, n = 8) {
  if (TOUCH[P.vp]) {
    const s = [[from]]
    for (let i = 1; i <= n; i++) s.push([{ x: from.x + (to.x - from.x) * i / n, y: from.y + (to.y - from.y) * i / n }])
    s.push([])
    return touchSeq(P, s)
  }
  const a = abs(P, from), b = abs(P, to)
  await P.page.mouse.move(a.x, a.y); await P.page.mouse.down()
  for (let i = 1; i <= n; i++) { await P.page.mouse.move(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n); await sleep(25) }
  await P.page.mouse.up()
}
async function pinchOut(P, c, from = 20, to = 90) {
  await cdp(P, async (cd) => {
    const pts = (d) => [abs(P, { x: c.x - d, y: c.y }), abs(P, { x: c.x + d, y: c.y })].map((p, id) => ({ ...p, id }))
    await cd.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) })
    for (let i = 1; i <= 10; i++) { await sleep(30); await cd.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + (to - from) * i / 10) }) }
    await sleep(40); await cd.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  })
}
const escape = async (P) => { await P.page.keyboard.down('Escape'); await sleep(120); await P.page.keyboard.up('Escape'); await sleep(900) }

// The first tap in a fresh hall only dismisses the welcome / guide cards, so retry until the viewer shows.
async function openPiece(P) {
  for (const dx of [0.5, 0.5, 0, 1, -0.5, 0.25, 0.75]) {
    const m = P.lines.length
    await P.goto(PAINTING.x)
    console.log('cam after goto', P.cam)
    await P.tapWorld(PAINTING.x + dx, PAINTING.y)
    if (await waitFor(() => texts(P).slice(m).some((x) => /^TM_VIEWER anim open done/.test(x)), 9000)) { await sleep(900); return true }
    await sleep(1200)
  }
  return false
}

async function run(browser, vp) {
  const P = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  const t = (s) => `${vp} ${s}`
  try {
    await P.page.bringToFront()
    console.log('hall entered:', await waitFor(() => texts(P).some((x) => /^TM_ROOM enter hall/.test(x)), 25000))
    let m = P.lines.length
    console.log('rect', JSON.stringify(P.rect), 'cam', P.cam)
    const opened = await openPiece(P)
    if (!check(opened, t('the viewer opens'))) { console.log(texts(P).filter((x) => /TM_VIEWER|TM_TAP|TM_PICK/.test(x)).slice(-30).join('\n')); console.log(texts(P).filter((x) => !/TM_SEASONAL|TM_STATS|TM_ART_STATS|TM_ART |TM_PLACARD|TM_HUD|TM_CURSOR|TM_ART_BUSY|Refused|RESOURCE|^$/.test(x)).slice(-25).join('\n').slice(0, 3000)); return }
    const h = hits(P)
    const f = h.frame
    if (!check(Boolean(f), t('frame rect known'), JSON.stringify(f))) return
    await P.shot('normal')
    const centre = { x: f.x + f.w / 2, y: f.y + f.h / 2 }
    // a swipe before zoom still works as before is covered by lab-viewer-2; here: wheel is not captured
    await P.page.mouse.move(P.rect.x + centre.x, P.rect.y + centre.y)
    await P.page.mouse.wheel(0, -300); await sleep(300)
    check(level(P) === null && state(P) === 'off', t('wheel outside zoom does nothing'), String(level(P)))

    // tap on the painting enters zoom
    await tap(P, centre.x, centre.y)
    check(await waitFor(() => state(P) === 'on', 3000), t('tapping the painting enters zoom'), String(state(P)))
    await sleep(700)
    check(level(P) === 1, t('zoom starts at 1x'), String(level(P)))
    await P.shot('zoom-1x')

    // wheel zoom in about the pointer, then out
    const sc = { x: P.rect.x + P.W / 2, y: P.rect.y + P.H / 2 }
    await P.page.mouse.move(sc.x, sc.y)
    for (let i = 0; i < 4; i++) { await P.page.mouse.wheel(0, -120); await sleep(120) }
    await sleep(400)
    const up = level(P)
    check(up > 1.15 && up <= 5, t('wheel up zooms in'), String(up))
    await P.shot('zoom-wheel')
    await P.page.mouse.wheel(0, 120); await sleep(200)
    check(level(P) < up, t('wheel down zooms out'), String(level(P)))
    for (let i = 0; i < 30; i++) { await P.page.mouse.wheel(0, -120); await sleep(30) }
    check(level(P) === 5, t('zoom stops at 5x'), String(level(P)))

    // pan: drag moves the painting and is clamped
    const p0 = pan(P)
    const mm = P.lines.length
    await drag(P, { x: P.W / 2, y: P.H / 2 }, { x: P.W / 2 - 60, y: P.H / 2 - 30 })
    await sleep(300)
    const p1 = pan(P)
    check(p1 && (!p0 || p1.x !== p0.x || p1.y !== p0.y) && p1.x < (p0?.x ?? 0), t('dragging pans the painting'), `${JSON.stringify(p0)} -> ${JSON.stringify(p1)}`)
    for (let i = 0; i < 6; i++) await drag(P, { x: 20, y: P.H / 2 }, { x: P.W - 20, y: P.H / 2 }, 4)
    const p2 = pan(P)
    const maxPan = (P.W * 5 - P.W) / 2
    check(p2 && Math.abs(p2.x) <= maxPan + 1, t('pan is clamped to the painting edge'), JSON.stringify(p2))
    check(count(P, /^TM_VIEWER slide dir=/) === 0 || !texts(P).slice(mm).some((x) => /^TM_VIEWER slide dir=/.test(x)), t('swipes do not change piece while zoomed'))
    await P.shot('zoom-pan')

    // double tap: toggle 1x <-> 2.5x. First go back to 1x via wheel.
    await P.page.mouse.move(P.rect.x + P.W / 2, P.rect.y + P.H / 2)
    for (let i = 0; i < 40 && level(P) !== 1; i++) { await P.page.mouse.wheel(0, 120); await sleep(100) }
    await sleep(300)
    check(level(P) === 1, t('wheel out reaches 1x'), String(level(P)))
    const dc = { x: P.W / 2 + 20, y: P.H / 2 }
    await tap(P, dc.x, dc.y); await sleep(80); await tap(P, dc.x, dc.y)
    await sleep(300)
    check(level(P) === 2.5, t('double-tap zooms to 2.5x'), String(level(P)))
    await tap(P, dc.x, dc.y); await sleep(80); await tap(P, dc.x, dc.y)
    await sleep(300)
    check(level(P) === 1, t('double-tap again returns to 1x'), String(level(P)))

    // pinch (touch only)
    if (TOUCH[vp]) {
      await pinchOut(P, { x: P.W / 2, y: P.H / 2 })
      await sleep(300)
      check(level(P) > 1.5, t('pinch out zooms in'), String(level(P)))
      await P.shot('zoom-pinch')
    }

    // close control leaves zoom first, same piece, viewer still open
    const lvlBefore = level(P)
    const shows = count(P, /^TM_VIEWER show /)
    const closeR = hits(P).close
    if (check(Boolean(closeR), t('close control rect known'), JSON.stringify(closeR))) {
      m = P.lines.length
      await tap(P, closeR.x + closeR.w / 2, closeR.y + closeR.h / 2)
      await sleep(1000)
      check(state(P) === 'off', t('close leaves zoom first (viewer still open)'), String(state(P)))
      check(level(P) === 1, t('zoom level is 1 after leaving'), String(level(P)))
      check(count(P, /^TM_VIEWER show /) === shows, t('same piece (no new show)'))
      await P.shot('after-exit')
      // second tap closes
      const cr = hits(P).close ?? closeR
      await tap(P, cr.x + cr.w / 2, cr.y + cr.h / 2)
      check(await waitFor(() => state(P) === 'closed', 4000), t('pressing close again closes the viewer'), String(state(P)))
    }

    // Escape also leaves zoom first
    await openPiece(P)
    const f2 = hits(P).frame
    await tap(P, f2.x + f2.w / 2, f2.y + f2.h / 2)
    check(await waitFor(() => state(P) === 'on', 3000), t('re-enter zoom'))
    await sleep(500)
    await escape(P)
    check(state(P) === 'off', t('Escape leaves zoom first'), String(state(P)))
    await escape(P)
    check(await waitFor(() => state(P) === 'closed', 4000), t('Escape again closes'), String(state(P)))
    const err = texts(P).filter((x) => /^pageerror/.test(x))
    check(err.length === 0, t('no page errors'), err[0] ?? '')
  } finally { await P.ctx.close() }
}

const browser = await launch()
for (const vp of SIZES) {
  console.log(`== ${vp}`)
  try { await run(browser, vp) } catch (e) { check(false, `${vp} ran`, String(e).slice(0, 300)) }
}
await browser.close()
console.log(passed ? `ok: ${checks} checks, screenshots in ${out}` : `FAILED: ${checks} checks`)
if (!passed) process.exit(1)
