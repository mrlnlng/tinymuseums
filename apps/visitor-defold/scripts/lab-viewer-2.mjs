// Review-8 follow-ups on the painting viewer, the sheets and the HUD, at 1920x1080 DPR1 (mouse), 375x667
// DPR2 and 390x844 DPR3 (touch), on the hooks build through the owner's dev server (local :3000 only):
//   a  a swipe that ends on an arrow steps once (one gesture = one step);
//   b  Escape over a sheet above the viewer closes only the sheet (the web closes both: not copied);
//   c  the viewer reads the page's close hook only on presses, not every frame while open;
//   d  the close hook ignores a right-button press, and a press under a sheet's scrim;
//   g  a long email with no hyphens wraps in the account card on the web's line count (overflow-wrap: anywhere);
//   h  over the atelier's loading curtain the HUD takes the input focus once, and the gear still works.
// Usage: node scripts/lab-viewer-2.mjs [hooks-bundle-dir] [out-dir]   (ONLY=d1080,se,ph)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = resolve(process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums') // verify-lib needs an absolute path
const out = process.argv[3] ?? app + 'out/lab-viewer-2'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, WEB } = await import('./verify-lib.mjs')

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const TOUCH = { d1080: false, se: true, ph: true }
const PAINTING = { x: 11.8908, y: 2.326 }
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
    // H2-32: while the picture is still loading the web shows only the close and "Fetching": the
    // column, the rope and the shop/wallpaper buttons must not be up yet.
    const waitMatch = lastSince(P, 0, /^TM_VIEWER body .*awaiting=true.*$/)
    const waiting = waitMatch && waitMatch[0]
    if (check(Boolean(waiting), `${vp} a: the first open waits on its picture`, waiting ?? 'no awaiting layout'))
      check(/ chrome=000$/.test(waiting), `${vp} a: the loading state hides the column, rope and action buttons`, waiting)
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

const browser = await launch()
try { await signUp() } catch (e) { check(false, 'the throwaway member signs up', String(e).slice(0, 300)) }
for (const vp of SIZES) {
  console.log(`== ${vp}`)
  for (const [name, fn] of [['viewer', viewerChecks], ['email', emailChecks], ['curtain', curtainChecks]]) {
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
