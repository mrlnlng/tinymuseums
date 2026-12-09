// The guest home sheet (main/sheets/sheets.gui_script render_home): the cream page with the centred
// card the owner saw as a small square stuck over the live game on an iPhone (DPR 3, sideways).
//
// Serves the test-hooks HTML5 bundle with the hall fixture and a signed-out guest (/api/me member:null,
// POST /api/rooms/home 401). At the owner's phone shapes and a desktop control it:
//   * races the toolbar's room/home press against a Safari-bar resize (the canvas CSS box has moved,
//     the engine still reports the old backing size) and checks the cream page still fills the game
//     box and the card is centred at the web's size — the owner's small square;
//   * opens from the toolbar in the hall and at the pond, then resizes the viewport with it open and
//     after closing;
//   * presses the room button twice before the POST answers;
//   * closes with Back to the museum and with the scrim, and checks no sheet node is left;
//   * changes room under the sheet (the web's /museum/home is a page, not an overlay) and checks it
//     goes with the room, including a room change started while it was open.
//
// A failed check prints FAIL, a passing one ok. Screenshots go to <out-dir>/<name>-<size>.png.
// Usage: node scripts/lab-home-sheet.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-home-sheet')
mkdirSync(out, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const SHOT = process.env.SHOT !== '0'

const SIZES = [
  { label: 'phone-828x309', w: 828, h: 309, dpr: 3, touch: true },
  { label: 'phone-757x283', w: 757, h: 283, dpr: 3, touch: true },
  { label: 'phone-844x390', w: 844, h: 390, dpr: 3, touch: true },
  { label: 'phone-667x308', w: 667, h: 308, dpr: 3, touch: true },
  { label: 'desktop-1280x720', w: 1280, h: 720, dpr: 1, touch: false },
].filter((s) => !ONLY || ONLY.includes(s.label))

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf',
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (s, body) => res.writeHead(s, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }).end(body)
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path === '/api/me') return json(200, '{"member":null}')
  if (path === '/api/rooms/home' && req.method === 'POST') return json(401, '{"error":"unauthorized"}')
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(200, '{"notes":[],"pins":[],"nextCursor":null}')
  if (path === '/api/presence/ticket') return json(404, '{"error":"off"}')
  if (path === '/api/wallet') return json(200, '{"is_member":false,"balance":0,"items":{},"bait":{},"today":{}}')
  if (path === '/api/rooms/hall') return json(200, '{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
  if (path === '/api/pond/state') return json(200, '{"stamps":0,"bait":{},"streak":0,"chain":{"level":0,"pot":0},"lucky":0,"pity":0,"wageredToday":0,"moon":"other","ownsNet":false,"odds":{"tiers":{},"payouts":{}}}')
  if (path.startsWith('/api/pond/')) return json(404, '{"error":"not_found"}')
  if (path.startsWith('/api/')) return json(404, '{"error":"not_found"}')
  const piece = path.startsWith('/pieces/') ? pieceFile(path) : null
  const file = piece ?? join(root, path)
  try {
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({
  channel: 'chromium',
  args: process.env.TM_GPU
    ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let checks = 0
const failures = []
const check = (ok, what, detail = '') => {
  checks++
  if (ok) console.log('ok   ' + what)
  else { console.log('FAIL ' + what + (detail ? ' — ' + detail : '')); failures.push(what) }
}
const lastOf = (P, re) => { for (let i = P.lines.length - 1; i >= 0; i--) { const m = re.exec(P.lines[i]); if (m) return m } return null }
const hasSince = (P, mark, re) => P.lines.slice(mark).some((t) => re.test(t))
const lastSince = (P, mark, re) => { for (let i = P.lines.length - 1; i >= mark; i--) { const m = re.exec(P.lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = lastSince(P, from, re); if (m) return m; await sleep(120) }
  return null
}
const rect = (m) => m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
const screenInfo = (P) => P.page.evaluate(() => ({
  screen: window.__tmScreen,
  canvas: (() => { const c = document.getElementById('canvas'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bw: c.width, bh: c.height } })(),
  vp: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
}))
const shot = async (P, name) => { if (SHOT) await P.page.screenshot({ path: join(out, `${name}-${P.size.label}.png`), scale: 'css' }) }

// The stage the sheet lays itself out in: the canvas CSS box, or on a sideways phone the desktop stage
// the shell shrinks into it (screen_scale.stage()).
function stageOf(info) {
  const st = info.screen || {}
  if (!st.sideways) return { W: info.canvas.w, H: info.canvas.h }
  const s = Math.max(0.45, (st.windowH || info.vp.h) / 600)
  const pw = (st.windowW || info.vp.w) / s, ph = (st.windowH || info.vp.h) / s
  const base = Math.min(430, pw - 24, (ph - 24) * 9 / 16)
  return { W: Math.max(base, Math.min(pw - 24, (ph - 24) * 16 / 9)), H: ph - 24 }
}
// The sheet's probes are in stage px: map them linearly onto the canvas's page box.
function sheetToPage(info, r) {
  const { W, H } = stageOf(info)
  const fx = info.canvas.w / W, fy = info.canvas.h / H
  return { x: info.canvas.x + r.x * fx, y: info.canvas.y + r.y * fy, w: r.w * fx, h: r.h * fy }
}
const cream = (c) => c[0] >= 225 && c[1] >= 200 && c[2] >= 170 && c[0] >= c[1] && c[1] >= c[2]
// Sample the home page's paper tone inside the canvas. The sheet's home-bg is a cream ramp from a
// near-white top to a warm bottom; the live hall/pond art is green, maroon or brown and fails it.
async function paperAt(P, name, points) {
  const info = await screenInfo(P)
  const clip = points.map(([fx, fy]) => ({ x: Math.round(info.canvas.x + info.canvas.w * fx), y: Math.round(info.canvas.y + info.canvas.h * fy) }))
  const buf = await P.page.screenshot({ path: join(out, `${name}-${P.size.label}.png`), clip: { x: Math.round(info.canvas.x), y: Math.round(info.canvas.y), width: Math.max(1, Math.round(info.canvas.w)), height: Math.max(1, Math.round(info.canvas.h)) } })
  const { data, info: im } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  // The screenshot keeps the browser's device pixels; the clip and the sample points are CSS px.
  const sx = im.width / Math.max(1, info.canvas.w), sy = im.height / Math.max(1, info.canvas.h)
  return clip.map(({ x, y }) => {
    const ix = Math.max(0, Math.min(im.width - 1, Math.round((x - info.canvas.x) * sx)))
    const iy = Math.max(0, Math.min(im.height - 1, Math.round((y - info.canvas.y) * sy)))
    const k = (iy * im.width + ix) * im.channels
    return [data[k], data[k + 1], data[k + 2]]
  })
}
// The card covers the middle of the page, so sample the paper around it (its text sits at the centre).
const COVER = [[0.02, 0.02], [0.5, 0.02], [0.98, 0.02], [0.02, 0.5], [0.98, 0.5], [0.02, 0.98], [0.5, 0.98], [0.98, 0.98]]

async function assertHome(P, label, name) {
  const card = rect(lastOf(P, /TM_SHEET home card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/))
  const rootLine = lastOf(P, /TM_SHEET root ([\d.]+) ([\d.-]+) ([\d.-]+) ([\d.]+) ([\d.]+) (\d+) (\d+) ([\d.]+) (\S+)/)
  const info = await screenInfo(P)
  const { W, H } = stageOf(info)
  const colors = await paperAt(P, name, COVER)
  check(colors.every(cream), `${label} the home paper fills the game box`, JSON.stringify(colors))
  if (!card || !rootLine) {
    check(false, `${label} the home card and root are measured`, `card=${!!card} root=${!!rootLine}`)
    return
  }
  const p = sheetToPage(info, card)
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2
  const bx = info.canvas.x + info.canvas.w / 2, by = info.canvas.y + info.canvas.h / 2
  check(Math.abs(cx - bx) < 4 && Math.abs(cy - by) < 4, `${label} the home card is centred in the game box`,
    `card=(${cx.toFixed(1)},${cy.toFixed(1)}) box=(${bx.toFixed(1)},${by.toFixed(1)})`)
  check(p.w / info.canvas.w > 0.25 && p.w / info.canvas.w < 0.8, `${label} the home card has the web's width`,
    `${(100 * p.w / info.canvas.w).toFixed(1)}% of the game box`)
  // The root's own transform: a sheet drawn on a frame the engine had not caught up with has the
  // wrong scale even though the CSS layout probes above look right. css_w/h are the desktop stage;
  // css must map one stage px onto the canvas backing size, left/top the stage's visible top-left.
  const css = +rootLine[1], left = +rootLine[2], top = +rootLine[3], rw = +rootLine[4], rh = +rootLine[5]
  const k = info.screen && info.screen.k ? info.screen.k : 1
  const expected = (info.canvas.bw / W) / k
  check(Math.abs(rw - W) < 0.75 && Math.abs(rh - H) < 0.75, `${label} the sheet is laid out for the visible stage`,
    `root=${rw.toFixed(1)}x${rh.toFixed(1)} stage=${W.toFixed(1)}x${H.toFixed(1)}`)
  check(Math.abs(css - expected) < 0.03, `${label} the sheet root maps 1 stage px to the canvas`,
    `css=${css.toFixed(4)} expected=${expected.toFixed(4)}`)
  const expLeft = -(info.canvas.bw - 390 * k) / 2 / k
  const expTop = 844 + (info.canvas.bh - 844 * k) / 2 / k
  check(Math.abs(left - expLeft) < 1.0 && Math.abs(top - expTop) < 1.0,
    `${label} the sheet root sits on the game box's top-left`, `left=${left.toFixed(1)} expected=${expLeft.toFixed(1)} top=${top.toFixed(1)} expected=${expTop.toFixed(1)}`)
}

async function assertClosed(P, label, name, from = 0) {
  const colors = await paperAt(P, name, COVER)
  check(!colors.every(cream), `${label} no cream sheet is left on screen`, JSON.stringify(colors))
  // No node count after the close may be non-zero: the sheet's nodes were deleted, not hidden.
  const nodes = P.lines.slice(from).filter((t) => /^TM_SHEET nodes \d+/.test(t))
  const lastNodes = nodes.length ? Number(/^TM_SHEET nodes (\d+)/.exec(nodes[nodes.length - 1])[1]) : 0
  check(lastNodes === 0, `${label} no sheet nodes remain after close`, nodes.slice(-4).join(' | ') || '(none)')
}

async function tap(P, x, y) {
  if (P.size.touch) await P.page.touchscreen.tap(x, y)
  else { await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(80); await P.page.mouse.up() }
  await P.page.waitForTimeout(500)
}
async function tapEl(P, selector) {
  await P.page.waitForFunction(() => window.__tmToolbarOn === true, null, { timeout: 5000 }).catch(() => {})
  const b = await P.page.locator(selector).boundingBox()
  if (!b) return false
  await tap(P, b.x + b.width / 2, b.y + b.height / 2)
  return true
}
// The toolbar's room button (web/engine_template.html #tm-toolbar-home) queues toolbar_home; a DOM
// click is the same path without a physical tap, for the two-in-one-frame and resize-race presses.
async function clickHome(P) {
  await P.page.waitForFunction(() => window.__tmToolbarOn === true, null, { timeout: 5000 }).catch(() => {})
  await P.page.evaluate(() => document.getElementById('tm-toolbar-home').click())
  await P.page.waitForTimeout(120)
}
async function closeWithBack(P) {
  const back = lastOf(P, /TM_SHEET button 2 close ([\d.]+),([\d.]+)/)
  if (!back) return false
  const info = await screenInfo(P)
  const p = sheetToPage(info, { x: +back[1], y: +back[2], w: 1, h: 1 })
  await tap(P, p.x, p.y)
  return true
}
async function closeWithScrim(P) {
  const info = await screenInfo(P)
  await tap(P, info.canvas.x + info.canvas.w / 2, info.canvas.y + 5)
}
async function esc(P) { await P.page.keyboard.press('Escape'); await P.page.waitForTimeout(700) }

for (const size of SIZES) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch,
  })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [] }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + e))
  const insets = size.touch ? '&insets=44,44,0,21' : ''
  await page.goto(`${base}/?tm=1&nodebug=1${insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForFunction(() => window.__tmScreen && document.getElementById('canvas') && document.getElementById('canvas').width > 0, null, { timeout: 90000 }).catch(() => {})
  if (!(await waitFor(P, /TM_HUD screen /, 35000))) { console.log(`SKIP ${size.label}: no test hooks`); await ctx.close(); continue }
  await waitFor(P, /TM_STATS /, 60000)
  await sleep(2200)
  const info0 = await screenInfo(P)
  console.log(`--- ${size.label} vp=${info0.vp.w}x${info0.vp.h}@${info0.vp.dpr} canvas=${info0.canvas.x.toFixed(1)},${info0.canvas.y.toFixed(1)} ${info0.canvas.w.toFixed(1)}x${info0.canvas.h.toFixed(1)}`)

  // A. Open during a Safari-bar resize. A bar change that leaves a sideways phone's desktop stage
  // the same shape keeps css_w/css_h while the canvas box moves; a draw on the stale frame used to
  // stay at the wrong scale (the owner's square).
  const outH = { 828: 360, 757: 320, 844: 335, 667: 350 }[size.w] ?? (size.h - 120)
  let moving = page.setViewportSize({ width: size.w, height: outH })
  await clickHome(P)
  await moving
  const raceOpen = await waitFor(P, /^TM_SHEET open home$/, 12000)
  await sleep(1400)
  check(!!raceOpen, `${size.label} the room button opens the home sheet during a bar resize`)
  if (raceOpen) {
    await assertHome(P, `${size.label} resize race`, '01-race-open')
    await shot(P, '01-race-open')
    const raceClose = P.lines.length
    await esc(P)
    check(!!(await waitFor(P, /^TM_SHEET close$/, 4000, raceClose)), `${size.label} Escape closes the raced home sheet`)
    await assertClosed(P, `${size.label} resize race`, '02-race-closed', raceClose)
  }
  moving = page.setViewportSize({ width: size.w, height: size.h })
  await moving
  await sleep(900)

  // B. Open from the toolbar in the hall (a real tap, as the owner pressed it).
  const openedAt = P.lines.length
  check(await tapEl(P, '#tm-toolbar-home'), `${size.label} the toolbar room button is tappable`)
  check(!!(await waitFor(P, /^TM_SHEET open home$/, 12000, openedAt)), `${size.label} the home sheet opens from the toolbar`)
  await sleep(700)
  await assertHome(P, `${size.label} hall`, '03-open')
  await shot(P, '03-open')

  // C. Resize with it open, then after closing; both must leave it filling the new game box.
  await page.setViewportSize({ width: size.w, height: size.h - 60 })
  await sleep(1200)
  await assertHome(P, `${size.label} open, shorter viewport`, '04-open-resized')
  await page.setViewportSize({ width: size.w, height: size.h })
  await sleep(1200)
  await assertHome(P, `${size.label} open, viewport restored`, '05-open-restored')

  // D. Back to the museum closes it and deletes every sheet node.
  const backMark = P.lines.length
  await closeWithBack(P)
  check(!!(await waitFor(P, /^TM_SHEET close$/, 6000, backMark)), `${size.label} Back to the museum closes the home sheet`)
  await assertClosed(P, `${size.label} after Back`, '06-closed-back', backMark)
  await shot(P, '06-closed-back')

  // E. The scrim closes it too.
  const scrimOpen = P.lines.length
  await clickHome(P)
  check(!!(await waitFor(P, /TM_SHEET home card=/, 12000, scrimOpen)), `${size.label} the home sheet reopens for the scrim`)
  const scrimClose = P.lines.length
  await closeWithScrim(P)
  check(!!(await waitFor(P, /^TM_SHEET close$/, 6000, scrimClose)), `${size.label} the scrim closes the home sheet`)
  await assertClosed(P, `${size.label} after the scrim`, '07-closed-scrim', scrimClose)

  // F. Two presses in one frame (the toolbar queues both before the POST answers): one sheet.
  await page.waitForFunction(() => window.__tmToolbarOn === true, null, { timeout: 6000 }).catch(() => {})
  const dbl = P.lines.length
  await page.evaluate(() => { const el = document.getElementById('tm-toolbar-home'); el.click(); el.click() })
  await sleep(1200)
  const opens = P.lines.slice(dbl).filter((t) => t === 'TM_SHEET open home').length
  check(opens === 1, `${size.label} two room presses before the POST answers open one sheet`, `opens=${opens} ${P.lines.slice(dbl).filter((t) => /TM_SHEET|TM_HOME|TM_TOOLBAR/.test(t)).slice(0, 8).join(' | ')}`)
  if (opens) { await esc(P); await assertClosed(P, `${size.label} after the double press`, '08-closed-double') }

  // G. The web's guest home is a page of its own: a room change under it closes it.
  const swapOpen = P.lines.length
  await clickHome(P)
  check(!!(await waitFor(P, /TM_SHEET home card=/, 12000, swapOpen)), `${size.label} the home sheet opens for the room change`)
  const swap = P.lines.length
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(!!(await waitFor(P, /TM_POND ready/, 30000)), `${size.label} the pond loads under the home sheet`)
  check(!!(await waitFor(P, /^TM_SHEET close$/, 6000, swap)), `${size.label} a room change closes the home sheet`)
  await assertClosed(P, `${size.label} after the room change`, '09-closed-room')
  await shot(P, '09-pond')

  // H. At the pond: open, check the sheet, close by Back; then open while a room change is under way.
  await sleep(600)
  const pond = P.lines.length
  check(await tapEl(P, '#tm-toolbar-home'), `${size.label} the room button is tappable at the pond`)
  check(!!(await waitFor(P, /^TM_SHEET open home$/, 12000, pond)), `${size.label} the home sheet opens at the pond`)
  await sleep(700)
  await assertHome(P, `${size.label} pond`, '10-pond-open')
  await shot(P, '10-pond-open')
  const pondBack = P.lines.length
  await closeWithBack(P)
  check(!!(await waitFor(P, /^TM_SHEET close$/, 6000, pondBack)), `${size.label} Back closes the home sheet at the pond`)
  await assertClosed(P, `${size.label} pond after Back`, '11-pond-closed', pondBack)

  await page.waitForFunction(() => window.__tmToolbarOn === true, null, { timeout: 6000 }).catch(() => {})
  const during = P.lines.length
  await page.evaluate(() => { window.__tmRoom = 'hall' })
  await clickHome(P)
  await sleep(250)
  await clickHome(P)
  check(!!(await waitFor(P, /TM_STATS /, 30000)), `${size.label} the hall loads back during the home press`)
  await sleep(1600)
  // The sheet either closed with the room change or opened after it had started (a live page over
  // the arriving hall). In the latter case it must be drawn correctly, then close cleanly.
  const duringLast = lastSince(P, during, /^TM_SHEET (open home|close)$/)
  const stillOpen = duringLast && /open home$/.test(duringLast[0])
  if (stillOpen) {
    await assertHome(P, `${size.label} opened during a room change`, '12-during-open')
    const duringClose = P.lines.length
    await esc(P)
    check(!!(await waitFor(P, /^TM_SHEET close$/, 4000, duringClose)), `${size.label} the sheet opened during a room change closes`)
  } else {
    check(true, `${size.label} a home press during a room change never stays stale`)
  }
  await assertClosed(P, `${size.label} after the room-change press`, '13-during-closed', during)

  // I. Resize after everything closed: no sheet may appear.
  const after = P.lines.length
  await page.setViewportSize({ width: size.w, height: size.h - 50 })
  await sleep(900)
  await page.setViewportSize({ width: size.w, height: size.h })
  await sleep(900)
  check(!hasSince(P, after, /^TM_SHEET (open|nodes [1-9])/), `${size.label} a resize after closing opens no sheet`)
  await assertClosed(P, `${size.label} final`, '14-final-closed', after)

  await ctx.close()
}

await browser.close()
console.log(failures.length ? `FAILED ${failures.length}/${checks} checks` : `ALL ${checks} checks passed`)
process.exit(failures.length ? 1 : 0)
