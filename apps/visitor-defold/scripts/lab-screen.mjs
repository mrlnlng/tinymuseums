// The HUD pilot's repeatable check, beside the web at the three audit shapes:
//   1920x1080 DPR 1 (mouse), 375x667 DPR 2 (touch), 390x844 DPR 3 (touch).
// For chat, the minimap fold, Home, the gear, every Settings row and the volume slider it taps the
// centre, then each edge inset 3 px, and asserts the matching TM_ hook fires; a tap 10 px outside each
// control must fire nothing. A drag from the minimap must not move the hall camera (D2-7), and the
// chat page field must sit inside the drawn box at every size. Screenshots of web and Defold idle,
// settings and chat are written for the report's side-by-sides.
// Usage: node scripts/lab-screen.mjs [bundle-dir] [out-dir]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/parity-fix-2/A/lab')
mkdirSync(out, { recursive: true })
process.env.OUT = out
// The shared helper routes /__defold/ itself; Next's trailing-slash redirect breaks its glob, so this
// worktree's copy asks for ?tm=1 and matches the route (scripts/verify-lib.mjs).
const { launch, open } = await import('./verify-lib.mjs')

// The verify helper's media route can reject when a page/context goes away with a request in flight;
// that aborted prefetch is not a check failure. Any other unhandled rejection still fails the lab.
let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed/.test(String(e && e.message || e))) return
  console.error(e)
  fatal = true
})

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const TOUCH = { se: true, ph: true, d1080: false }
const failures = []
let checks = 0
const webChatFont = {}
const check = (ok, what, detail = '') => {
  checks++
  if (ok) console.log('PASS ' + what)
  else { console.log('FAIL ' + what + (detail ? ' — ' + detail : '')); failures.push(what + (detail ? ' — ' + detail : '')) }
}
const lines = (P, re) => P.lines.map(([, t]) => t).filter((t) => re.test(t))
const last = (P, re) => { let m = null; for (const [, t] of P.all ?? []) { const x = re.exec(t); if (x) m = x } for (const [, t] of P.lines) { const x = re.exec(t); if (x) m = x } return m }
// The quality governor steps the canvas ratio down for a few seconds after start; wait until the
// HUD's screen signature has not changed for 2.6 s, then read/tap. Clearing the log keeps geometry.
const clear = (P) => { P.all = (P.all ?? []).concat(P.lines); P.lines.length = 0 }
async function waitStable(P, expectedW, quiet = 2000, timeout = 25000) {
  // A stable state is one where the canvas backing / DPR is the frame's CSS size; the quality
  // governor briefly leaves them mismatched between a ratio change and the resize it dispatches.
  const start = Date.now(); let sig = null; let at = Date.now()
  while (Date.now() - start < timeout) {
    const m = last(P, /TM_HUD screen ([\d.]+)x([\d.]+) dpr=([\d.]+)/)
    const ok = m && Math.abs(Number(m[1]) / Number(m[3]) - expectedW) < 1
    const now = m ? m.slice(1).join('x') : ''
    if (!ok || now !== sig) { sig = now; at = Date.now() }
    else if (Date.now() - at >= quiet) return sig
    await P.page.waitForTimeout(250)
  }
  return sig
}
const num = (m, i) => Number(m[i])

async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
// Reload in the same context: disposing a context while the defold route is still fetching a piece
// throws in the verification helper (route.fetch: Request context disposed).
async function reloadPage(P, settle = 8000) {
  P.lines.length = 0
  P.all = []
  await P.page.goto(P.page.url(), { waitUntil: 'domcontentloaded' })
  await P.page.waitForTimeout(settle)
  await waitStable(P, (await pageRect(P)).w)
}
async function tap(P, x, y, touch) {
  if (touch) {
    // A real tap holds longer than one engine frame; Playwright's instant tap is the D2-2 case
    // (a press and release sampled together look like no press at all).
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await P.page.waitForTimeout(110)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else { await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(90); await P.page.mouse.up() }
}
async function drag(P, x, y, dx, touch) {
  if (touch) {
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 6, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await P.page.mouse.move(x, y); await P.page.mouse.down()
    for (let i = 1; i <= 6; i++) await P.page.mouse.move(x + (dx * i) / 6, y)
    await P.page.mouse.up()
  }
}
// A press held down for `ms`; returns the release, so a caller can assert nothing happened yet.
async function hold(P, x, y, touch, ms = 600) {
  if (touch) {
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await P.page.waitForTimeout(ms)
    return async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach() }
  }
  await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(ms)
  return async () => { await P.page.mouse.up() }
}
// A pointer drag with one engine frame between steps (the volume slider must follow every held frame).
async function dragSlow(P, x0, y0, x1, y1, touch, steps = 8, wait = 45) {
  if (touch) {
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] })
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }] })
      await P.page.waitForTimeout(wait)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await P.page.mouse.move(x0, y0); await P.page.mouse.down(); await P.page.waitForTimeout(wait)
    for (let i = 1; i <= steps; i++) {
      await P.page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps)
      await P.page.waitForTimeout(wait)
    }
    await P.page.mouse.up()
  }
}
async function esc(P) { await P.page.keyboard.down('Escape'); await P.page.waitForTimeout(120); await P.page.keyboard.up('Escape'); await P.page.waitForTimeout(500) }
async function openSettings(P) {
  const state = last(P, /TM_HUD panel (opened|closed)/)
  if (state && state[1] === 'opened') { await esc(P) }
  const g = last(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const c = await pageRect(P)
  clear(P)
  await tap(P, c.x + num(g, 1) + num(g, 3) / 2, c.y + num(g, 2) + num(g, 4) / 2, TOUCH[P.vp])
  await P.page.waitForTimeout(450)
  let opened = lines(P, /TM_HUD panel opened/).length > 0
  if (!opened) {
    // A tap during a quality-governor resize can miss the gear; one retry keeps the row checks honest.
    const g2 = last(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/) ?? g
    clear(P)
    await tap(P, c.x + num(g2, 1) + num(g2, 3) / 2, c.y + num(g2, 2) + num(g2, 4) / 2, TOUCH[P.vp])
    await P.page.waitForTimeout(450)
    opened = lines(P, /TM_HUD panel opened/).length > 0
  }
  if (opened) await waitStable(P, (await pageRect(P)).w, 1000, 8000)
  return opened
}
async function ensureClosed(P) { if (lines(P, /TM_CHAT open/).length) await esc(P) }

async function geometry(P) {
  const g = {
    gear: last(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    panel: last(P, /TM_HUD rect gear [\d.]+ [\d.]+ [\d.]+ [\d.]+ panel ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    account: last(P, /TM_HUD rows account ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    bug: last(P, /TM_HUD rows account [\d.]+ [\d.]+ [\d.]+ [\d.]+ bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    entrance: last(P, /TM_HUD rows entrance ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    audio: last(P, /TM_HUD rows entrance [\d.]+ [\d.]+ [\d.]+ [\d.]+ audio ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    volume: last(P, /TM_HUD rows volume ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    slider: last(P, /TM_HUD slider x ([\d.]+) y ([\d.]+) w ([\d.]+)/),
    home: last(P, /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    chat: last(P, /TM_CHAT rect button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    board: last(P, /TM_MAP rect board ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    head: last(P, /TM_MAP rect board [\d.]+ [\d.]+ [\d.]+ [\d.]+ head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/),
    fold: last(P, /TM_MAP rect board [\d.]+ [\d.]+ [\d.]+ [\d.]+ head [\d.]+ [\d.]+ [\d.]+ [\d.]+ fold ([\d.]+) ([\d.]+)/),
  }
  for (const [k, v] of Object.entries(g)) if (!v) throw new Error('missing geometry ' + k)
  return g
}
const rect = (m, x0 = 1) => ({ x: num(m, x0), y: num(m, x0 + 1), w: num(m, x0 + 2), h: num(m, x0 + 3) })
const rectNow = (P, re, x0 = 1) => { const m = last(P, re); if (!m) throw new Error('no rect for ' + re); return rect(m, x0) }
const GEAR_RE = /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/
const HOME_RE = /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/
const CHAT_RE = /TM_CHAT rect button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/
const HEAD_RE = /TM_MAP rect board [\d.]+ [\d.]+ [\d.]+ [\d.]+ head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/
const BOARD_RE = /TM_MAP rect board ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const edges = (r) => [
  { x: r.x + 3, y: r.y + r.h / 2, name: 'left' },
  { x: r.x + r.w - 3, y: r.y + r.h / 2, name: 'right' },
  { x: r.x + r.w / 2, y: r.y + 3, name: 'top' },
  { x: r.x + r.w / 2, y: r.y + r.h - 3, name: 'bottom' },
]
async function tapAt(P, c, r) {
  if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) throw new Error('bad tap point ' + JSON.stringify(r))
  await tap(P, c.x + r.x, c.y + r.y, TOUCH[P.vp])
}

async function control(P, c, name, rFn, re, setup, outsideOf) {
  const r0 = rFn()
  // centre
  if (setup) await setup()
  clear(P)
  await tapAt(P, c, centre(rFn())); await P.page.waitForTimeout(450)
  check(lines(P, re).length > 0, `${P.vp} ${name} centre fires ${re}`, lines(P, /TM_/).join(' | '))
  // edges
  for (const e of edges(r0)) {
    if (setup) await setup()
    const r = rFn()
    const pt = { x: r.x + (e.x - r0.x), y: r.y + (e.y - r0.y) }
    clear(P)
    await tapAt(P, c, pt); await P.page.waitForTimeout(450)
    check(lines(P, re).length > 0, `${P.vp} ${name} ${e.name} edge inset 3 fires`, lines(P, /TM_/).join(' | '))
  }
  // 10 px outside
  if (setup) await setup()
  const r = rFn()
  const outside = outsideOf ? outsideOf(r) : { x: r.x - 10, y: r.y + r.h / 2 }
  clear(P)
  await tapAt(P, c, outside); await P.page.waitForTimeout(450)
  check(lines(P, re).length === 0, `${P.vp} ${name} 10 px outside fires nothing`, lines(P, /TM_/).join(' | '))
}

const b = await launch(true)
let visitor = 0
const net = () => ({ extraHTTPHeaders: { 'x-forwarded-for': `10.42.${Math.floor(visitor / 200)}.${(visitor++ % 200) + 1}` } })
for (const vp of SIZES) {
  console.log(`\n=== ${vp} ===`)
  const web = await open(b, 'web', vp, { settle: 9000, ctx: net() })
  await web.shot('lab-idle')
  const wg = await web.page.evaluate(() => { const e = document.querySelector('.settings-toggle'); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
  await web.page.mouse.move(wg.x, wg.y); await web.page.mouse.down(); await web.page.mouse.up(); await web.page.waitForTimeout(400)
  await web.shot('lab-settings')
  await web.page.keyboard.press('Escape'); await web.page.waitForTimeout(300)
  const wc = await web.page.evaluate(() => { const e = document.querySelector('.chat-dock .chat-toggle'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
  if (wc) {
    await web.page.mouse.move(wc.x, wc.y); await web.page.mouse.down(); await web.page.mouse.up(); await web.page.waitForTimeout(900)
    let f = await web.page.evaluate(() => { const e = document.querySelector('.chat-input'); return e ? getComputedStyle(e).fontSize : null })
    if (!f) {
      // The sheet takes a moment longer to mount on a phone; one more toggle.
      await web.page.mouse.move(wc.x, wc.y); await web.page.mouse.down(); await web.page.mouse.up(); await web.page.waitForTimeout(1200)
      f = await web.page.evaluate(() => { const e = document.querySelector('.chat-input'); return e ? getComputedStyle(e).fontSize : null })
    }
    if (f) webChatFont[vp] = parseFloat(f)
    await web.shot('lab-chat')
  }
  await web.ctx.close()

  const P = await open(b, 'defold', vp, { bundle, settle: 8000, ctx: net() })
  P.vp = vp
  const c = await pageRect(P)
  await waitStable(P, c.w)
  const g = await geometry(P)
  await P.shot('lab-idle')
  await openSettings(P)
  await P.shot('lab-settings')
  await esc(P)

  check(Math.abs(rect(g.gear).x - (c.w - 12 - rect(g.gear).w)) < 2, `${vp} gear at the frame's top-right`)
  check(Math.abs(rect(g.chat).x - (c.w - 16 - rect(g.chat).w)) < 2, `${vp} chat at the frame's bottom-right`)
  check(Math.abs(rect(g.board).x - 10) < 1 && Math.abs(rect(g.board).y - 10) < 1, `${vp} minimap at 10,10`)

  // chat: centre and edges. The button toggles on press, so close it with another button tap
  // (Escape can race with the page field's focus) and track the state here.
  {
    const r = rectNow(P, CHAT_RE)
    for (const pt0 of [centre(r), ...edges(r)]) {
      const pt = { ...pt0, name: pt0.name }
      if (P.chatOpen) {
        clear(P)
        await tapAt(P, c, centre(rectNow(P, CHAT_RE))); await P.page.waitForTimeout(500)
        P.chatOpen = false
      }
      clear(P)
      await tapAt(P, c, pt); await P.page.waitForTimeout(500)
      P.chatOpen = lines(P, /TM_CHAT open/).length > 0
      check(P.chatOpen, `${vp} chat ${pt.name ?? 'centre'} fires /TM_CHAT open/`, lines(P, /TM_/).join(' | '))
    }
    if (P.chatOpen) { clear(P); await tapAt(P, c, centre(r)); await P.page.waitForTimeout(500); P.chatOpen = false }
    clear(P)
    await tapAt(P, c, { x: rectNow(P, CHAT_RE).x - 10, y: rectNow(P, CHAT_RE).y + r.h / 2 }); await P.page.waitForTimeout(500)
    check(lines(P, /TM_CHAT open/).length === 0, `${vp} chat 10 px outside fires nothing`, lines(P, /TM_/).join(' | '))
  }

  // text field on the drawn chat box
  {
    const st = last(P, /TM_CHAT (open|closed)/)
    if (st && st[1] === 'open') { await tapAt(P, c, centre(rectNow(P, CHAT_RE))); await P.page.waitForTimeout(600) }
    clear(P)
    await tapAt(P, c, centre(rectNow(P, CHAT_RE))); await P.page.waitForTimeout(800)
    if (!lines(P, /TM_CHAT open/).length) { await tapAt(P, c, centre(rectNow(P, CHAT_RE))); await P.page.waitForTimeout(800) }
    // The page field is re-placed from __tmScreen on every canvas resize; measure only after the
    // quality governor has stopped stepping the ratio, or the box can be a frame behind the canvas.
    await waitStable(P, (await pageRect(P)).w, 1000, 8000)
    const fc = last(P, /TM_CHAT field_css ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const dom = await P.page.evaluate(() => { const e = document.getElementById('tm-chat-text'); if (!e || e.style.display === 'none') return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, fs: getComputedStyle(e).fontSize, lh: getComputedStyle(e).lineHeight } })
    if (!fc) check(false, `${vp} chat field reported`, 'no TM_CHAT field_css')
    else {
      const exp = { x: c.x + Number(fc[1]), y: c.y + Number(fc[2]), w: Number(fc[3]), h: Number(fc[4]) }
      const inside = dom && dom.x >= exp.x - 3 && dom.y >= exp.y - 3 && dom.x + dom.w <= exp.x + exp.w + 3 && dom.y + dom.h <= exp.y + exp.h + 3
      check(inside, `${vp} chat field inside the drawn box`, JSON.stringify({ dom, exp }))
      // M1: the page field's font must be the canvas label's (both designs in design units), and the
      // web's field font (16 CSS px) is the reference at a 390-wide/1x frame.
      const canvasFont = Number(fc[5]), domFont = dom ? parseFloat(dom.fs) : NaN, webFont = webChatFont[vp] ?? 16
      check(Number.isFinite(domFont) && Math.abs(domFont - canvasFont) <= 1,
        `${vp} chat field font-size matches the canvas label (${domFont} vs ${canvasFont})`)
      check(Number.isFinite(domFont) && Number.isFinite(webFont) && Math.abs(domFont - webFont) <= 1,
        `${vp} chat field font-size matches the web (${domFont} vs ${webFont})`)
      const hint = last(P, /TM_CHAT hint cw=([\d.]+) lines=(\d+)/)
      if (vp === 'd1080') check(Boolean(hint) && Number(hint[2]) >= 2,
        `${vp} chat description wraps inside the panel (${hint ? hint[0] : 'no hint line'})`)
      await P.shot('lab-chat')
    }
    await esc(P)
  }

  // minimap fold: the 12 px chevron inside the heading (minimap-place). It moves when folded, so
  // read its latest logged rect before each tap.
  {
    const foldNow = () => rectNow(P, HEAD_RE)
    for (const which of ['centre', 'left', 'right', 'top', 'bottom']) {
      const f = foldNow()
      const pt = which === 'centre' ? centre(f) : edges(f)[['left', 'right', 'top', 'bottom'].indexOf(which)]
      clear(P)
      await tapAt(P, c, pt); await P.page.waitForTimeout(450)
      check(lines(P, /TM_MAP (folded|open)/).length > 0, `${vp} minimap fold ${which} fires`, lines(P, /TM_/).join(' | '))
    }
    // M2: a 600 ms hold is not a release; the fold waits for the finger to lift.
    const f = foldNow()
    clear(P)
    const release = await hold(P, c.x + centre(f).x, c.y + centre(f).y, TOUCH[vp], 600)
    await P.page.waitForTimeout(120)
    check(lines(P, /TM_MAP (folded|open)/).length === 0, `${vp} minimap long-press does not fold until release`, lines(P, /TM_/).join(' | '))
    await release(); await P.page.waitForTimeout(450)
    check(lines(P, /TM_MAP (folded|open)/).length > 0, `${vp} minimap long-press folds on release`, lines(P, /TM_/).join(' | '))
    const f2 = foldNow()
    clear(P)
    await tapAt(P, c, { x: f2.x - 10, y: f2.y + f2.h / 2 }); await P.page.waitForTimeout(450)
    check(lines(P, /TM_MAP (folded|open)/).length === 0, `${vp} minimap fold 10 px outside fires nothing`, lines(P, /TM_/).join(' | '))
  }

  // gear: opening; close after each
  await control(P, c, 'gear', () => rectNow(P, GEAR_RE), /TM_HUD panel opened/, async () => { await esc(P) }, (r) => ({ x: r.x + r.w / 2, y: r.y + r.h + 10 }))

  // Settings rows
  const rowS = {
    account: [() => rectNow(P, /TM_HUD rows account ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/), /TM_HUD row account/, async () => { await esc(P); await openSettings(P) }],
    bug: [() => rectNow(P, /TM_HUD rows account [\d.]+ [\d.]+ [\d.]+ [\d.]+ bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/), /TM_HUD row bug/, async () => { await esc(P); await openSettings(P) }],
    audio: [() => rectNow(P, /TM_HUD rows entrance [\d.]+ [\d.]+ [\d.]+ [\d.]+ audio ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/), /TM_HUD row audio/, async () => { await esc(P); await openSettings(P) }],
  }
  for (const [name, [rFn, re, setup]] of Object.entries(rowS)) {
    const r = rFn()
    for (const pt of [centre(r), ...edges(r)]) {
      await setup()
      clear(P)
      await tapAt(P, c, pt); await P.page.waitForTimeout(450)
      check(lines(P, re).length > 0, `${vp} ${name} ${pt.name ?? 'centre'} fires`, lines(P, /TM_/).join(' | '))
    }
    // outside this row, still on the panel
    await setup()
    clear(P)
    await tapAt(P, c, { x: r.x - 10, y: r.y + r.h / 2 }); await P.page.waitForTimeout(450)
    check(lines(P, /TM_HUD row/).length === 0, `${vp} ${name} 10 px outside fires no row`, lines(P, /TM_/).join(' | '))
  }

  // volume slider 20/60/95 %, and 10 px left of the track
  {
    const sliderNow = () => { const m = last(P, /TM_HUD slider x ([\d.]+) y ([\d.]+) w ([\d.]+)/); if (!m) throw new Error('no slider'); return { x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: 36 } }
    const s = sliderNow()
    for (const p of [0.2, 0.6, 0.95]) {
      const opened = await openSettings(P)
      clear(P)
      const s2 = sliderNow()
      const x = s2.x + 7.5 + (s2.w - 15) * p
      await tapAt(P, c, { x, y: s2.y }); await P.page.waitForTimeout(450)
      const got = last(P, /TM_HUD volume (\d+)/)
      const want = Math.round(p * 100)
      check(got && Math.abs(Number(got[1]) - want) <= 2, `${vp} volume ${want}%`, got ? got[1] : lines(P, /TM_HUD/).join(' | '))
    }
    const opened2 = await openSettings(P)
    clear(P)
    const s3 = sliderNow()
    await tapAt(P, c, { x: s3.x - 10, y: s3.y }); await P.page.waitForTimeout(450)
    check(lines(P, /TM_HUD volume/).length === 0, `${vp} volume 10 px outside fires nothing`, lines(P, /TM_/).join(' | '))

    // H3: a held drag moves the knob from 20% to 80%; every held press frame must keep dragging.
    await openSettings(P)
    await waitStable(P, (await pageRect(P)).w, 1000, 8000)
    clear(P)
    const sd = sliderNow()
    const x0 = c.x + sd.x + 7.5 + (sd.w - 15) * 0.2, x1 = c.x + sd.x + 7.5 + (sd.w - 15) * 0.8
    await dragSlow(P, x0, c.y + sd.y, x1, c.y + sd.y, TOUCH[vp])
    await P.page.waitForTimeout(500)
    const vols = lines(P, /TM_HUD volume (\d+)/).map((t) => Number(/TM_HUD volume (\d+)/.exec(t)[1]))
    check(vols.length >= 3 && vols[vols.length - 1] >= 78,
      `${vp} held volume drag follows from 20% to 80% (${vols.join(',')})`)
    await esc(P)
  }

  // D2-7: a drag that starts on the minimap body must not pan the hall. The fold test above may
  // have left the map folded; open it and use its then-current board rect.
  {
    await esc(P)
    await waitStable(P, c.w, 1000, 8000)
    if (last(P, /TM_MAP folded\b/)) {
      const h = rectNow(P, HEAD_RE); clear(P)
      await tapAt(P, c, centre(h)); await P.page.waitForTimeout(600)
    }
    const cam = () => { const m = last(P, /TM_STATS .* camera=(-?[\d.]+)/); return m ? Number(m[1]) : null }
    const before = cam()
    const r = rectNow(P, BOARD_RE)
    clear(P)
    await drag(P, c.x + r.x + r.w / 2, c.y + r.y + r.h / 2, -90, TOUCH[vp])
    await P.page.waitForTimeout(700)
    const after = cam()
    check(before !== null && after !== null && Math.abs(after - before) < 0.02,
      `${vp} minimap drag does not pan the hall`, `camera ${before} -> ${after}`)
    check(lines(P, /TM_MAP folded/).length === 0, `${vp} minimap drag does not fold`)

    // M2: a press-drag-off-release on the chat button cancels; it must neither open nor pan the hall.
    const cb = rectNow(P, CHAT_RE)
    clear(P)
    await drag(P, c.x + centre(cb).x, c.y + centre(cb).y, -90, TOUCH[vp])
    await P.page.waitForTimeout(600)
    const camChat = cam()
    check(before !== null && camChat !== null && Math.abs(camChat - before) < 0.02,
      `${vp} chat drag does not pan the hall`, `camera ${before} -> ${camChat}`)
    check(lines(P, /TM_CHAT cancel/).length > 0, `${vp} chat drag-off-release cancels the press`, lines(P, /TM_/).join(' | '))
    check(lines(P, /TM_CHAT open/).length === 0, `${vp} chat drag-off-release does not toggle`, lines(P, /TM_/).join(' | '))

    // A press that starts on the open panel and is dragged off is consumed and cancelled too: the
    // hall must not receive its release, and the panel must stay open (no control acts).
    {
      await tapAt(P, c, centre(rectNow(P, CHAT_RE))); await P.page.waitForTimeout(700)
      const panel = last(P, /TM_CHAT rect panel ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
      const opened = lines(P, /TM_CHAT open/).length > 0
      check(opened && Boolean(panel), `${vp} chat panel opens for the drag test`, lines(P, /TM_CHAT/).join(' | '))
      if (opened && panel) {
        const pr = rect(panel)
        clear(P)
        const beforePanel = cam()
        const at = { x: pr.x + 12, y: pr.y + 26 }
        await dragSlow(P, c.x + at.x, c.y + at.y, c.x + at.x - 70, c.y + at.y, TOUCH[vp])
        await P.page.waitForTimeout(150)
        await P.page.waitForTimeout(600)
        const afterPanel = cam()
        check(beforePanel !== null && afterPanel !== null && Math.abs(afterPanel - beforePanel) < 0.02,
          `${vp} chat panel drag does not pan the hall`, `camera ${beforePanel} -> ${afterPanel}`)
        check(/TM_CHAT open/.test((last(P, /TM_CHAT (open|closed)/) || [''])[0]), `${vp} chat panel drag leaves it open`, last(P, /TM_CHAT (open|closed)/)?.[0])
        await esc(P)
      } else {
        // The panel never opened: that is the failure, not a reason to skip the drag assertions.
        check(false, `${vp} chat panel drag does not pan the hall`, 'the chat panel never opened')
        check(false, `${vp} chat panel drag leaves it open`, 'the chat panel never opened')
      }
    }

    // The house is the same: holding and dragging off must not navigate on the first held frame.
    const hb = rectNow(P, HOME_RE)
    clear(P)
    await drag(P, c.x + centre(hb).x, c.y + centre(hb).y, -90, TOUCH[vp])
    await P.page.waitForTimeout(600)
    check(lines(P, /TM_HOME tap/).length === 0, `${vp} Home drag-off-release cancels`, lines(P, /TM_/).join(' | '))
  }

  // Home: it may enter the visitor's own room or open the sign-in sheet, so reload between points.
  for (const which of ['centre', 'left', 'right', 'top', 'bottom']) {
    const r = rectNow(P, HOME_RE)
    const pt = which === 'centre' ? centre(r) : edges(r)[['left', 'right', 'top', 'bottom'].indexOf(which)]
    clear(P)
    await tapAt(P, c, pt); await P.page.waitForTimeout(700)
    check(lines(P, /TM_HOME tap/).length > 0, `${vp} Home ${which} fires`, lines(P, /TM_/).join(' | '))
    await reloadPage(P)
  }
  // Home 10 px outside, on a fresh page.
  {
    const r = rectNow(P, HOME_RE)
    clear(P)
    await tapAt(P, c, { x: r.x - 10, y: r.y + r.h / 2 }); await P.page.waitForTimeout(500)
    check(lines(P, /TM_HOME tap/).length === 0, `${vp} Home 10 px outside fires nothing`, lines(P, /TM_/).join(' | '))
  }

  // Entrance: it navigates to the landing page, so reload for each point.
  {
    for (const which of ['centre', 'left', 'right', 'top', 'bottom']) {
      if (lines(P, /TM_HUD panel opened/).length === 0 && !(await openSettings(P))) throw new Error('settings would not open')
      // The quality governor may resize the canvas while the panel opens; the row must be read again
      // once it has stopped stepping the ratio down.
      await waitStable(P, (await pageRect(P)).w, 3000, 20000)
      const r = rectNow(P, /TM_HUD rows entrance ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
      const pt = which === 'centre' ? centre(r) : edges(r)[['left', 'right', 'top', 'bottom'].indexOf(which)]
      // Let the canvas settle first (a resize between press and release would cancel the tap), then
      // tap once on the re-measured row: one tap, no retry.
      await waitStable(P, (await pageRect(P)).w, 2000, 12000)
      const r2 = rectNow(P, /TM_HUD rows entrance ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/) ?? r
      const pt2 = which === 'centre' ? centre(r2) : edges(r2)[['left', 'right', 'top', 'bottom'].indexOf(which)]
      clear(P)
      await tapAt(P, c, pt2); await P.page.waitForTimeout(500)
      const fired = lines(P, /TM_HUD row entrance/).length > 0
      check(fired, `${vp} Entrance ${pt.name ?? which} fires`, lines(P, /TM_/).join(' | '))
      await reloadPage(P)
      const g2 = await geometry(P); g.entrance = g2.entrance; g.gear = g2.gear; g.panel = g2.panel
    }
  }


  const errs = lines(P, /ERROR:SCRIPT|pageerror/)
  check(errs.length === 0, `${vp} no script errors`, errs.slice(0, 2).join(' | '))
  await P.page.waitForTimeout(600)
  await P.ctx.close()
}

// M5: the shell owns the phone/computer bucket. At 470x800 the browser window is wider than the
// web's 460 px phone breakpoint, but the framed canvas (446 CSS px) is not; Lua must read the shell's
// "computer" and keep the 32 px gear, not re-derive "phone" from the canvas and grow it to 40.
{
  const P = await open(b, 'defold', 'd1080', { bundle, settle: 8000, ctx: { viewport: { width: 470, height: 800 }, deviceScaleFactor: 1 } })
  const c = await pageRect(P)
  await waitStable(P, c.w)
  const sc = last(P, /TM_HUD screen [\d.]+x[\d.]+ dpr=[\d.]+ fit=[\d.]+ scale=[\d.]+ css=[\d.]+ phone=(\w+)/)
  const gear = rectNow(P, GEAR_RE)
  const shell = await P.page.evaluate(() => window.__tmScreen ? window.__tmScreen.phone : null)
  check(shell === false, `M5 shell publishes the computer bucket at 470x800 (${shell})`)
  check(Boolean(sc) && sc[1] === 'false', `M5 Lua follows the shell's bucket at 470x800 (${sc ? sc[1] : 'none'})`)
  check(Math.abs(gear.w - 32) < 1, `M5 the gear keeps the computer size at 470x800 (${gear.w})`)
  await P.ctx.close()
}
await b.close()
console.log(`\n${checks - failures.length}/${checks} checks passed`)
if (fatal) console.log('FAIL an unhandled rejection escaped the lab')
if (failures.length || fatal) { console.log(failures.map((f) => '  ' + f).join('\n')); process.exit(1) }
