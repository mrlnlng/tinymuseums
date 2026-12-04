// Review-8 follow-ups on the painting viewer, the sheets and the HUD, at 1920x1080 DPR1 (mouse), 375x667
// DPR2 and 390x844 DPR3 (touch), on the hooks build through the owner's dev server (local :3000 only):
//   a  a swipe that ends on an arrow steps once (one gesture = one step);
//   b  Escape over a sheet above the viewer closes only the sheet (the web closes both: not copied);
//   c  the viewer reads the page's close hook only on presses, not every frame while open;
//   d  the close hook ignores a right-button press, and a press under a sheet's scrim;
//   g  a long email with no hyphens wraps in the account card on the web's line count (overflow-wrap: anywhere);
//   h  over the atelier's loading curtain the HUD takes the input focus once, and the gear still works;
//   i  H2-27: no white placeholder at the viewer's top-left (the web has none);
//   j  H2-32/39: the wall answer reveals the viewer in the web's time and the next painting is decoded
//      before its slide, from the web's image source (imageUrl, not the 1 MB flattened PNG);
//   k  H2-32 se: the guest stamp toast has the web's CSS box at every size.
// Usage: node scripts/lab-viewer-2.mjs [hooks-bundle-dir] [out-dir]   (ONLY=d1080,se,ph)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = resolve(process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums') // verify-lib needs an absolute path
const out = process.argv[3] ?? app + 'out/lab-viewer-2'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, WEB } = await import('./verify-lib.mjs')

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const TOUCH = { d1080: false, se: true, ph: true }
const PAINTING = { x: 11.8908, y: 2.326, id: '3a6206aa-a476-442b-a4f4-815d2796bab9', title: "Totoro's Starry Night" }
const WIDE = { x: 16.2604, y: 1.9736, id: '0df110f9-dd63-4d8c-80e3-c3c23e84df84', title: "Mononoke's Meadow" }
const GLYPH = { x: 64.677, y: 2.326, id: 'd4041c23-9ba6-4954-8e0d-4187a2c38109', title: 'Garden Symphony' }
// No hyphen anywhere, so only overflow-wrap: anywhere can break it.
const LONG_EMAIL = `averyveryverylongemailaddresswithoutanyhyphens${Date.now()}@examplelongdomainname.test`
// The web reads the member from its session cookie, so g signs up a real throwaway member (deleted at the end).
const PASSWORD = `lab-viewer-${Math.random().toString(36).slice(2)}-Pw1`
let member = null
async function signUp() {
  const r = await fetch(WEB + '/api/me/sign-up', { method: 'POST', headers: { origin: WEB, 'content-type': 'application/json' }, body: JSON.stringify({ email: LONG_EMAIL, password: PASSWORD }) })
  const body = await r.json().catch(() => null)
  const cookie = /tm_member=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1]
  if (!r.ok || !cookie || !body?.id) throw new Error(`sign-up ${r.status} ${JSON.stringify(body)}`)
  member = { id: body.id, cookie }
}
const asMember = (ctx) => ctx.addCookies([{ name: 'tm_member', value: member.cookie, domain: 'localhost', path: '/' }])

let passed = true, checks = 0
const check = (ok, what, detail = '') => {
  checks++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`)
  passed = ok && passed
  return ok
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const texts = (P) => P.lines.map(([, t]) => t)
const since = (P, m) => texts(P).slice(m)
const lastSince = (P, m, re) => { let x = null; for (const t of since(P, m)) { const y = re.exec(t); if (y) x = y } return x }
async function waitSince(P, m, re, ms = 4000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (lastSince(P, m, re)) return true; await sleep(60) }
  return false
}
function parseHits(line) {
  const hits = {}
  for (const part of String(line || '').split(' ')) {
    const i = part.lastIndexOf(':')
    if (i <= 0) continue
    const v = part.slice(i + 1).split(',').map(Number)
    if (v.length === 4 && v.every(Number.isFinite)) hits[part.slice(0, i)] = { x: v[0], y: v[1], w: v[2], h: v[3] }
  }
  return hits
}
const hits = (P) => parseHits(lastSince(P, 0, /^TM_VIEWER hits (.*)$/)?.[1])
const centre = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const viewerOpen = (P) => {
  const l = lastSince(P, 0, /^TM_VIEWER (show|close)\b/)
  return Boolean(l && l[1] === 'show')
}

// Real input: a held touch through CDP on the phones (touchscreen.tap is a 0 ms down/up), the mouse on desktop.
async function touch(P, points, holdMs = 160) {
  const cdp = await P.ctx.newCDPSession(P.page)
  const [first, ...rest] = points
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] })
  if (!rest.length) await sleep(holdMs)
  for (const p of rest) { await sleep(25); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }) }
  await sleep(40)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}
async function tap(P, x, y, opts = {}) {
  x += P.rect.x; y += P.rect.y
  if (TOUCH[P.vp]) return touch(P, [{ x, y }])
  await P.page.mouse.move(x, y)
  await P.page.mouse.down({ button: opts.button ?? 'left' }); await sleep(120); await P.page.mouse.up({ button: opts.button ?? 'left' })
}
async function drag(P, from, to, steps = 10) {
  const pts = []
  for (let i = 0; i <= steps; i++) pts.push({ x: P.rect.x + from.x + (to.x - from.x) * i / steps, y: P.rect.y + from.y + (to.y - from.y) * i / steps })
  if (TOUCH[P.vp]) return touch(P, pts)
  await P.page.mouse.move(pts[0].x, pts[0].y); await P.page.mouse.down()
  for (const p of pts.slice(1)) { await P.page.mouse.move(p.x, p.y); await sleep(25) }
  await P.page.mouse.up()
}
const escape = async (P, hold = 120) => { await P.page.keyboard.down('Escape'); await sleep(hold); await P.page.keyboard.up('Escape'); await sleep(900) }

async function openViewer(P) {
  if (viewerOpen(P)) { await escape(P) }
  await P.goto(PAINTING.x)
  const m = P.lines.length
  await P.tapWorld(PAINTING.x, PAINTING.y)
  const ok = await waitSince(P, m, /^TM_VIEWER show /, 10000) && await waitSince(P, m, /^TM_VIEWER anim open done/, 6000)
  await sleep(600)
  return ok
}
const hud = (P) => {
  const g = lastSince(P, 0, /^TM_HUD rect gear (\S+) (\S+) (\S+) (\S+) panel (\S+) (\S+)/)
  const a = lastSince(P, 0, /^TM_HUD rows account (\S+) (\S+) (\S+) (\S+)/)
  return g && a ? { gear: { x: +g[1], y: +g[2], w: +g[3], h: +g[4] }, account: { x: +a[1], y: +a[2], w: +a[3], h: +a[4] } } : null
}
async function openAccount(P) {
  const h = hud(P)
  if (!h) return false
  const m = P.lines.length
  const g = centre(h.gear); await tap(P, g.x, g.y)
  if (!(await waitSince(P, m, /^TM_HUD panel opened/, 3000))) return false
  await sleep(300)
  const a = centre(h.account); await tap(P, a.x, a.y)
  return waitSince(P, m, /^TM_SHEET open account/, 4000)
}

async function viewerChecks(browser, vp) {
  // The close hook's reads are counted with a getter on the page's own variable.
  const init = () => {
    let v = 0
    window.__tmCloseReads = 0
    Object.defineProperty(window, '__tmViewerCloseDown', { configurable: true, get() { window.__tmCloseReads++; return v }, set(x) { v = x } })
  }
  const P = await open(browser, 'defold', vp, { bundle, settle: 14000, init })
  try {
    // ---- a: a swipe that ends on the next arrow is one step ----
    check(await openViewer(P), `${vp} a: the viewer opens on the painting`)
    // H2-32: the web only holds "Fetching" while /api/artists/<slug>/pieces is in flight, then draws
    // the frame, title, plaque and actions together (the painting's imageUrl fills in when decoded).
    const waitMatch = lastSince(P, 0, /^TM_VIEWER body .*awaiting=false.*$/)
    const waiting = waitMatch && waitMatch[0]
    if (check(Boolean(waiting), `${vp} a: the first open shows the viewer once the wall answers`, waiting ?? 'no shown layout'))
      check(!/ chrome=000$/.test(waiting), `${vp} a: the frame's chrome is drawn with the wall answer`, waiting)
    let h = hits(P)
    if (check(Boolean(h.prev && h.next), `${vp} a: the arrows are drawn`, Object.keys(h).join(','))) {
      const from = { x: h.prev.x + h.prev.w + 24, y: h.next.y + h.next.h / 2 }
      const m = P.lines.length
      await drag(P, from, centre(h.next))
      await sleep(1500)
      const slides = since(P, m).filter((t) => /^TM_VIEWER slide dir=/.test(t))
      check(slides.length === 1, `${vp} a: a swipe ending on the next arrow steps once`, `${slides.length} slides: ${slides.join(' | ') || 'none'}`)
      await P.shot('a-swipe')
      // NEW 9: after the prefetch has had time to decode the neighbours, a step starts on a painted
      // frame (the web's image cache); it used to slide into an empty stage at se.
      await sleep(2400)
      h = hits(P)
      const m2 = P.lines.length
      await tap(P, h.next.x + h.next.w / 2, h.next.y + h.next.h / 2)
      await waitSince(P, m2, /^TM_VIEWER slide dir=1/, 3000)
      const ready = lastSince(P, m2, /^TM_VIEWER slide ready=(\d)/)
      check(ready?.[1] === '1', `${vp} a: the next painting's frame is ready when its slide starts`, ready ? `ready=${ready[1]}` : 'no slide')
    }

    // ---- c: no close-hook reads while the viewer stands open untouched ----
    {
      await sleep(500)
      const r0 = await P.page.evaluate(() => window.__tmCloseReads)
      await sleep(3000)
      const reads = (await P.page.evaluate(() => window.__tmCloseReads)) - r0
      check(viewerOpen(P) && reads <= 2, `${vp} c: the open viewer does not read the close hook every frame`, `${reads} reads in 3 s`)
      // ...and a zero-hold close tap still closes it (the reason the hook exists).
      h = hits(P)
      if (h.close) {
        const c = centre(h.close), m = P.lines.length
        if (TOUCH[vp]) await touch(P, [{ x: P.rect.x + c.x, y: P.rect.y + c.y }], 0)
        else { await P.page.mouse.move(P.rect.x + c.x, P.rect.y + c.y); await P.page.mouse.down(); await P.page.mouse.up() }
        check(await waitSince(P, m, /^TM_VIEWER close$/, 2000), `${vp} c: a zero-hold close tap still closes the viewer`)
        await sleep(900)
      }
    }

    // ---- d: right button on the close does not close (desktop) ----
    if (vp === 'd1080') {
      check(await openViewer(P), `${vp} d: the viewer reopens`)
      h = hits(P)
      const c = centre(h.close), m = P.lines.length
      await tap(P, c.x, c.y, { button: 'right' })
      await sleep(1200)
      check(!lastSince(P, m, /^TM_VIEWER close$/) && viewerOpen(P), `${vp} d: a right-button press on the close leaves the viewer open`)
    }

    // ---- b and d: a sheet over the viewer ----
    check(await openViewer(P), `${vp} b: the viewer is open`)
    // A held Escape is released after the sheet has closed and let go of the input: the release must not
    // reach the viewer either (with 120 ms it depends on the frame the sheet closes in).
    for (const hold of [120, 500]) {
      if (!check(await openAccount(P), `${vp} b: the account sheet opens over the viewer (Escape ${hold} ms)`)) continue
      if (hold === 120) await P.shot('b-sheet-over-viewer')
      const m = P.lines.length
      await escape(P, hold)
      await sleep(600)
      check(Boolean(lastSince(P, m, /^TM_SHEET close/)), `${vp} b: a ${hold} ms Escape closes the sheet`)
      check(!lastSince(P, m, /^TM_VIEWER close$/) && viewerOpen(P), `${vp} b: the viewer under it stays open after a ${hold} ms Escape`,
        since(P, m).filter((t) => /^TM_(SHEET|VIEWER) (close|in)/.test(t)).join(' | '))
      if (hold === 120) await P.shot('b-after-escape')
      if (!viewerOpen(P)) check(await openViewer(P), `${vp} b: the viewer reopens`)
    }
    if (check(await openAccount(P), `${vp} d: the account sheet opens over the viewer again`)) {
      h = hits(P)
      const c = centre(h.close), m = P.lines.length
      await tap(P, c.x, c.y) // on the sheet's scrim, where the viewer's close is drawn under it
      await sleep(1500)
      check(!lastSince(P, m, /^TM_VIEWER close$/) && viewerOpen(P), `${vp} d: a press on the scrim over the close does not close the viewer`,
        since(P, m).filter((t) => /^TM_(SHEET|VIEWER) /.test(t)).join(' | '))
      if (!lastSince(P, m, /^TM_SHEET close/)) await escape(P)
    }
  } finally { await P.ctx.close() }
}

// ---- g: the account card's long email, Defold against the web ----
async function emailChecks(browser, vp) {
  const D = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  let defoldLines = null
  try {
    await asMember(D.ctx)
    D.lines.length = 0
    await D.page.reload({ waitUntil: 'domcontentloaded' })
    await sleep(14000)
    D.rect = await D.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    if (check(await openAccount(D), `${vp} g: the member's account sheet opens`)) {
      // The sheet asks /api/me on open and draws the email when it answers: wait for that line, not a fixed time.
      await waitSince(D, 0, /^TM_SHEET email lines=/, 8000)
      defoldLines = Number(lastSince(D, 0, /^TM_SHEET email lines=(\d+)/)?.[1])
      await D.shot('g-account-email')
    }
  } finally { await D.ctx.close() }
  const W = await open(browser, 'web', vp, { settle: 9000 })
  let webLines = null
  try {
    await asMember(W.ctx)
    // The web asks /api/me only when its own member marker is stored (slots/storage.ts MEMBER_KEY).
    await W.page.evaluate((id) => localStorage.setItem('tm_member', id), member.id)
    await W.page.reload({ waitUntil: 'domcontentloaded' })
    await sleep(9000)
    // The gear pulses, so Playwright's stable-element click would wait forever: click it in the page.
    await W.page.evaluate(() => document.querySelector('.settings-toggle').click()); await sleep(500)
    await W.page.evaluate(() => document.querySelector('.settings-row[aria-label="Your account"]').click())
    await W.page.waitForSelector('.account-email', { timeout: 8000 }).catch(() => {})
    webLines = await W.page.evaluate(() => {
      const e = document.querySelector('.account-email')
      if (!e) return null
      // line-height is 'normal' here, so count the rendered line boxes.
      const r = document.createRange(); r.selectNodeContents(e)
      return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size
    })
    await W.shot('g-account-email')
  } finally { await W.ctx.close() }
  check(webLines > 1 && defoldLines === webLines, `${vp} g: the hyphen-free email wraps on the web's line count`, `defold ${defoldLines}, web ${webLines}`)
}

// ---- h: the HUD over the atelier's loading curtain ----
async function curtainChecks(browser, vp) {
  const P = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  try {
    const m = P.lines.length
    await P.page.evaluate(() => { window.__tmRoom = 'atelier' })
    check(await waitSince(P, m, /^TM_ATELIER loading/, 10000), `${vp} h: the atelier's curtain is up`)
    await sleep(600)
    const h = hud(P)
    const g = centre(h.gear)
    await tap(P, g.x, g.y)
    check(await waitSince(P, m, /^TM_HUD panel opened/, 2500), `${vp} h: the gear opens the menu over the curtain`)
    await waitSince(P, m, /^TM_ATELIER loaded/, 8000)
    const focus = since(P, m).filter((t) => t === 'TM_HUD focus').length
    check(focus === 1, `${vp} h: the HUD takes the input focus once for the curtain`, `${focus} acquires`)
  } finally { await P.ctx.close() }
}

// ---- i: H2-27, no white placeholder at the viewer's top-left ----
const lineAt = (P, from, re) => {
  for (let i = P.lines.length - 1; i >= from; i--) if (re.test(P.lines[i][1])) return P.lines[i][0]
  return null
}
async function topLeftWhite(P, name) {
  await P.shot(name)
  const { data, info } = await sharp(`${out}/${name}-${P.vp}-${P.side}.png`).raw().toBuffer({ resolveWithObject: true })
  // The lab's screenshots are CSS-sized, so P.rect is in the same pixels; sample 2..7 px inside.
  const x0 = Math.round(P.rect.x) + 2, y0 = Math.round(P.rect.y) + 2
  for (let y = y0; y < y0 + 5; y++) {
    for (let x = x0; x < x0 + 5; x++) {
      const i = (y * info.width + x) * info.channels
      if (data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245) return true
    }
  }
  return false
}
// The hall only takes "goto:" once it is mounted; a hook sent while the landing still owns the page is
// dropped with the landing's camera reset (a slow boot under the gate made the first version miss).
async function enterHall(P) {
  await P.page.bringToFront()
  return waitSince(P, 0, /^TM_ROOM enter hall/, 25000)
}
async function walkTo(P, x) {
  for (let i = 0; i < 4; i++) {
    await P.goto(x)
    if (Math.abs(P.cam - x) < 0.5) break
  }
  return P.cam
}
async function glyphChecks(browser, vp) {
  const D = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  try {
    await enterHall(D)
    const cam = await walkTo(D, GLYPH.x)
    const from = D.lines.length
    await D.tapWorld(GLYPH.x, GLYPH.y)
    check(await waitSince(D, from, /^TM_VIEWER show /, 10000), `${vp} i: the glyph viewer opens`, `camera ${cam.toFixed(2)}`)
    await waitSince(D, from, /^TM_VIEWER image \S+ \d+x\d+ \d+ms/, 8000)
    await sleep(500)
    check(!(await topLeftWhite(D, 'h2-27-glyph')), `${vp} i: no white placeholder at the viewer's top-left (Defold, H2-27)`)
  } finally { await D.ctx.close() }
  const W = await open(browser, 'web', vp, { settle: 9000 })
  try {
    await W.page.bringToFront()
    await W.goto(GLYPH.x)
    await W.tapWorld(GLYPH.x, GLYPH.y)
    await W.page.waitForSelector('.wt-icon', { timeout: 10000 }).catch(() => {})
    await W.page.waitForFunction(() => /Garden Symphony/.test(document.querySelector('.wt-title')?.textContent || ''), { timeout: 10000 }).catch(() => {})
    await sleep(500)
    check(!(await topLeftWhite(W, 'h2-27-glyph')), `${vp} i: no white placeholder at the viewer's top-left (web, H2-27)`)
  } finally { await W.ctx.close() }
}

// ---- j: H2-32/39, wall-answer timing and the web's painting source ----
async function timingChecks(browser, vp) {
  let defContent = null, defImage = null, source = null
  const D = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  try {
    await enterHall(D)
    await walkTo(D, PAINTING.x)
    const from = D.lines.length
    const t0 = Date.now()
    await D.tapWorld(PAINTING.x, PAINTING.y)
    if (check(await waitSince(D, from, /^TM_VIEWER content shown/, 10000), `${vp} j: the wall answer draws the dialog`)) defContent = lineAt(D, from, /^TM_VIEWER content shown/) - t0
    source = lastSince(D, from, /^TM_VIEWER image source (\S+)/)?.[1] ?? null
    if (await waitSince(D, from, /^TM_VIEWER image \S+ \d+x\d+ \d+ms/, 8000)) defImage = lineAt(D, from, /^TM_VIEWER image \S+ \d+x\d+ \d+ms/) - t0
    // H2-39: the next piece's picture is decoded before its slide, with no fixed prefetch delay.
    check(await waitSince(D, from, /^TM_VIEWER prefetch /, 5000), `${vp} j: the neighbours are prefetched at once`)
    await sleep(1200)
    const m = D.lines.length
    await D.page.keyboard.press('ArrowRight')
    check(await waitSince(D, m, /^TM_VIEWER slide dir=1/, 4000), `${vp} j: ArrowRight steps to the next painting`)
    const ready = lastSince(D, m, /^TM_VIEWER slide ready=(\d)/)
    check(ready?.[1] === '1', `${vp} j: the next painting is decoded before its slide starts (H2-39)`, ready ? `ready=${ready[1]}` : 'no slide')
    check(/\/api\/media\/artists\/.*\.(?:jpe?g|webp)(?:\?|$)/.test(source || ''), `${vp} j: the viewer loads the web's painting source, imageUrl (H2-32)`, source ?? 'no source line')
  } finally { await D.ctx.close() }
  let webContent = null, webImage = null
  const W = await open(browser, 'web', vp, { settle: 9000 })
  try {
    await W.page.bringToFront()
    await W.goto(PAINTING.x)
    // Hold the painting's response so the order is visible on a fast local server: the web's dialog
    // content comes from the wall answer; the image fills .wt-artwork later.
    const DERIV = /\/api\/media\/artists\/.*\/derivatives\//
    const reqs = [], fins = []
    let t0 = Date.now()
    const onReq = (r) => { if (DERIV.test(r.url())) reqs.push({ url: r.url(), t: Date.now() - t0 }) }
    const onFin = (r) => { if (DERIV.test(r.url())) fins.push({ url: r.url(), t: Date.now() - t0 }) }
    W.page.on('request', onReq)
    W.page.on('requestfinished', onFin)
    await W.page.route('**/api/media/artists/**/derivatives/**', async (route) => { await sleep(800); route.continue() })
    t0 = Date.now()
    await W.tapWorld(PAINTING.x, PAINTING.y)
    await W.page.waitForSelector('.wt-title', { timeout: 10000 })
    webContent = Date.now() - t0
    // The neighbours are prefetched too; measure the URL the dialog draws.
    const art = await W.page.evaluate(() => {
      const e = document.querySelector('.wt-artwork')
      return e ? (getComputedStyle(e).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1] ?? null) : null
    })
    const end = Date.now() + 10000
    while (Date.now() < end && !fins.some((x) => x.url === art)) await sleep(20)
    webImage = fins.find((x) => x.url === art)?.t ?? null
    await W.page.unroute('**/api/media/artists/**/derivatives/**')
    W.page.off('request', onReq)
    W.page.off('requestfinished', onFin)
  } finally { await W.ctx.close() }
  if (check(defContent !== null && webContent !== null, `${vp} j: both sides reach the viewer`, `defold ${defContent}ms, web ${webContent}ms`))
    check(defContent <= 1500 && defContent <= webContent + 400, `${vp} j: Defold leaves "Fetching" in the web's time (H2-32)`, `defold ${defContent}ms, web ${webContent}ms`)
  if (check(defImage !== null && webImage !== null, `${vp} j: both sides show the painting`, `defold ${defImage}ms, web ${webImage}ms`)) {
    check(webContent < webImage, `${vp} j: the web shows title/plaque before its painting (H2-15)`, `content ${webContent}ms, picture ${webImage}ms`)
    check(defContent < defImage, `${vp} j: Defold shows the dialog before its painting, as the web (H2-15)`, `content ${defContent}ms, picture ${defImage}ms`)
    check(defImage <= 2500 && defImage <= webImage + 600, `${vp} j: Defold shows the painting in the web's time (H2-32)`, `defold ${defImage}ms, web ${webImage}ms`)
  }
}

// ---- k: H2-32 se, the guest stamp toast's CSS box ----
async function toastChecks(browser, vp) {
  let defBox = null
  const D = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  try {
    await enterHall(D)
    await walkTo(D, PAINTING.x)
    const from = D.lines.length
    await D.tapWorld(PAINTING.x, PAINTING.y)
    if (await waitSince(D, from, /^TM_TOAST invite /, 6000)) defBox = lastSince(D, from, /^TM_TOAST invite .* box=([\d.]+),([\d.]+)/)
    check(Boolean(defBox), `${vp} k: the guest stamp toast shows in Defold`, defBox?.[0] ?? 'no TM_TOAST invite')
  } finally { await D.ctx.close() }
  let webBox = null
  const W = await open(browser, 'web', vp, { settle: 9000 })
  try {
    await W.page.bringToFront()
    await W.goto(PAINTING.x)
    await W.tapWorld(PAINTING.x, PAINTING.y)
    await W.page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some((e) => /Members collect stamps/.test(e.textContent || '')), { timeout: 8000 }).catch(() => {})
    webBox = await W.page.evaluate(() => {
      const e = [...document.querySelectorAll('[role="status"]')].find((n) => /Members collect stamps/.test(n.textContent || ''))
      if (!e) return null
      const r = e.getBoundingClientRect()
      return { w: r.width, h: r.height, text: e.textContent }
    })
  } finally { await W.ctx.close() }
  if (check(Boolean(defBox && webBox), `${vp} k: the guest stamp toast shows on both sides`, webBox?.text ?? 'no web toast'))
    check(Math.abs(Number(defBox[1]) - webBox.w) <= 6 && Math.abs(Number(defBox[2]) - webBox.h) <= 6,
      `${vp} k: the guest stamp toast has the web's CSS box (H2-32)`,
      `defold ${defBox[1]}x${defBox[2]}, web ${webBox.w.toFixed(1)}x${webBox.h.toFixed(1)}`)
}

const browser = await launch()
const LABS = (process.env.LABS || 'viewer,email,curtain,glyph,timing,toast').split(',')
try { await signUp() } catch (e) { check(false, 'the throwaway member signs up', String(e).slice(0, 300)) }
for (const vp of SIZES) {
  console.log(`== ${vp}`)
  for (const [name, fn] of [['viewer', viewerChecks], ['email', emailChecks], ['curtain', curtainChecks],
    ['glyph', glyphChecks], ['timing', timingChecks], ['toast', toastChecks]]) {
    if (!LABS.includes(name)) continue
    try { await fn(browser, vp) } catch (e) { check(false, `${vp} ${name} ran`, String(e).slice(0, 300)) }
  }
}
if (member) {
  const d = await fetch(WEB + '/api/me/delete', { method: 'POST', headers: { origin: WEB, cookie: `tm_member=${member.cookie}`, 'x-tm-member': member.id, 'content-type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) })
  console.log(`throwaway member deleted: ${d.status}`)
}
await browser.close()
console.log(passed ? `ok: ${checks} checks, screenshots in ${out}` : `FAILED: ${checks} checks`)
if (!passed) process.exit(1)
