// Hall area, phone scale step 2. Serves a test-hooks HTML5 bundle and drives the hall's screens at the
// owner's full size set: landing, hall rest/walking, the painting caption plaques, the minimap folded
// and open, the door signs, settings, the help guide, the chat drawer, the painting viewer (portrait
// and landscape, its info and a swipe), the NPC and guide talk cards, the first-visit swipe hint, the
// pack download error/retry overlay and the upright phone's turn card. Saves every screenshot and one
// contact sheet per size, each shot scaled to fit its cell so the whole screen is visible.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-scale-hall.mjs \
//     dist/html5-hooks-hall-before out/scale-2/hall/before
// Usage: node scripts/lab-scale-hall.mjs [bundle-dir] [out-dir]   (ONLY=<size,size> filters)
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-hall-before/TinyMuseums')
const landingRoot = process.env.LANDING_ROOT ?? root
const out = process.argv[3] ?? join(app, 'out/scale-2/hall/before')
let serveRoot = root
mkdirSync(out, { recursive: true })

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const PACK_ONLY = process.env.PACK_ONLY === '1'
const PROGRESS_ONLY = process.env.PROGRESS_ONLY === '1'
const PART = process.env.PART || ''
const TOAST_ONLY = process.env.TOAST_ONLY === '1'
const SHEETS_ONLY = process.env.SHEETS_ONLY === '1'
const SIZES = [
  { label: 'ph-828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true },
  { label: 'ph-757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true },
  { label: 'ph-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true },
  { label: 'ph-667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true },
  { label: 'ph-390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true },
  { label: 'tablet-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
].filter((s) => !SHEETS_ONLY && (!ONLY || ONLY.includes(s.label)))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

let blockManifest = false
let slowPack = false
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"member":null}')
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
  if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
  if (path === '/api/pond/dex') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"entries":{}}')
  if (path === '/api/pond/special') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"day":"2026-12-05","species":"carp","variant":"common"}')
  if (path === '/api/pond/photos') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"photos":[],"nextCursor":null}')
  if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
  if (path === '/api/wallet') return res.writeHead(200, { 'content-type': 'application/json' })
    .end('{"is_member":false,"balance":0,"items":[],"bait":{},"today":{"coin":0,"games":0,"note":0}}')
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (blockManifest && /\/packs\/manifest\.json/.test(path)) return res.writeHead(500).end('lab: pack manifest blocked')
  if (slowPack && /\/packs\/pond\.zip(?:\?|$)/.test(path)) await new Promise((r) => setTimeout(r, 8000))
  const file = pieceMap[path] ?? join(serveRoot, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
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
const num = (m, i) => Number(m[i])
const last = (P, re) => {
  for (let i = P.lines.length - 1; i >= 0; i--) { const m = re.exec(P.lines[i]); if (m) return m }
  return null
}
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const m = last(P, re)
    if (m) return m
    await sleep(100)
  }
  return null
}
async function waitSince(P, from, re, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    for (let i = from; i < P.lines.length; i++) { const m = re.exec(P.lines[i]); if (m) return m }
    await sleep(100)
  }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function press(P, x, y) {
  if (P.size.touch) {
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await frames(P, 3)
    await sleep(80)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await P.page.mouse.move(x, y)
    await P.page.mouse.down()
    await frames(P, 3)
    await sleep(80)
    await P.page.mouse.up()
  }
  await frames(P, 2)
  await sleep(450)
}
async function drag(P, x1, y1, x2, y2, steps = 6) {
  if (P.size.touch) {
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] })
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / steps, y: y1 + (y2 - y1) * i / steps }] })
      await frames(P, 1)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await P.page.mouse.move(x1, y1)
    await P.page.mouse.down()
    for (let i = 1; i <= steps; i++) await P.page.mouse.move(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps)
    await P.page.mouse.up()
  }
  await frames(P, 2)
  await sleep(700)
}
const shot = (P, name) => P.page.screenshot({ path: join(P.dir, name + '.png'), scale: 'css' })
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape'); await frames(P, 2); await sleep(700)
}
async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
async function envInsets(P) {
  return P.page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(d); const s = getComputedStyle(d); const o = { top: parseFloat(s.paddingTop) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0, left: parseFloat(s.paddingLeft) || 0 }; d.remove(); return o })
}
function worldToScreen(rect, wx, wy, camX) {
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: rect.x + rect.w / 2 + (wx - camX) * rect.h / fh, y: rect.y + rect.h / 2 - (wy - camY) * rect.h / fh }
}
const cameraOf = (P) => { const m = last(P, /TM_STATS .* camera=([\d.-]+)/); return m ? num(m, 1) : 0 }

async function makePage(size, query, lines) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines, dir: join(out, size.label) }
  mkdirSync(P.dir, { recursive: true })
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + e))
  await page.goto(`${base}/${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForFunction(() => window.__tmScreen && document.getElementById('canvas') && document.getElementById('canvas').width > 0, null, { timeout: 90000 }).catch(() => {})
  return P
}

const summary = []
for (const size of SIZES) {
  const dir = join(out, size.label)
  mkdirSync(dir, { recursive: true })
  const report = { size: size.label, viewport: `${size.w}x${size.h}`, dpr: size.dpr, touch: size.touch, shots: [] }
  const take = async (P, name) => { await shot(P, name); report.shots.push(name) }
  try {
    const forced = size.portrait ? '&insets=0,0,59,34' : (size.phone ? '&insets=44,44,0,21' : '')
    if (TOAST_ONLY) {
      if (size.portrait) continue
      const lines0 = []
      const Q = await makePage(size, `?tm=1&nodebug=1${forced}`, lines0)
      await waitFor(Q, /TM_STATS/, 45000)
      await sleep(1200)
      const qr = await pageRect(Q)
      let coin = null
      for (let i = 0; i < 8 && !coin; i++) {
        await Q.page.evaluate(() => { window.__tmHook = 'goto:400' })
        await sleep(1600)
        await Q.page.evaluate(() => { window.__tmHook = 'where' })
        await sleep(400)
        const m = last(Q, /TM_WHERE coin ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
        if (m) coin = { x: num(m, 1), y: num(m, 2) }
      }
      if (coin) {
        const at = worldToScreen(qr, coin.x, coin.y, cameraOf(Q))
        await press(Q, at.x, at.y)
        report.toast = !!(await waitFor(Q, /TM_TOAST invite/, 5000))
        await sleep(300)
        await take(Q, '19-toast')
      }
      await Q.ctx.close()
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }
    if (PART === 'help') {
      if (size.portrait) continue
      const lines0 = []
      const Q = await makePage(size, `?tm=1&nodebug=1${forced}`, lines0)
      await waitFor(Q, /TM_STATS/, 45000)
      await sleep(1200)
      const qr = await pageRect(Q)
      await Q.page.evaluate(() => { window.__tmHook = 'goto:4.39' })
      await sleep(1600)
      const cat = worldToScreen(qr, 4.39, 1.165, cameraOf(Q))
      await press(Q, cat.x, cat.y)
      await waitFor(Q, /TM_SHEET open help/, 6000)
      await sleep(900)
      await take(Q, '10-help')
      await Q.ctx.close()
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }
    if (PART === 'plaque') {
      if (size.portrait) continue
      const lines0 = []
      const Q = await makePage(size, `?tm=1&nodebug=1${forced}`, lines0)
      await waitFor(Q, /TM_STATS/, 45000)
      await sleep(1200)
      await Q.page.evaluate(() => { window.__tmHook = 'goto:11.8908' })
      await sleep(1800)
      await take(Q, '7-plaque')
      await Q.ctx.close()
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }
    if (PART === 'npc') {
      if (size.portrait) continue
      const lines0 = []
      const Q = await makePage(size, `?tm=1&nodebug=1${forced}&talk=hazel`, lines0)
      await waitFor(Q, /TM_TALK open/, 25000)
      await sleep(6000)
      await take(Q, '15-npc-talk')
      await Q.ctx.close()
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }
    if (PROGRESS_ONLY) {
      // Capture the download card while it is on screen (a slow pond zip keeps it there).
      if (size.portrait) continue
      slowPack = true
      const pl = []
      const K = await makePage(size, `?tm=1&nodebug=1${forced}`, pl)
      // Hold the idle prefetch off (the pack script yields while the viewer is busy), so entering the
      // pond is the request that shows the download card.
      await K.page.evaluate(() => { window.__tmViewerBusy = 1 })
      await waitFor(K, /TM_STATS/, 45000)
      await sleep(1000)
      await K.page.evaluate(() => { window.__tmRoom = 'pond' })
      const shown = await K.page.waitForFunction(() => {
        const d = document.getElementById('tm-pack')
        // The new card marks itself; the old one was just a text div (and no buttons either).
        return !!d && (d.getAttribute('data-mode') === 'progress' || !d.querySelector('button'))
      }, null, { timeout: 25000 }).then(() => true).catch(() => false)
      report.packProgress = shown
      if (shown) { await sleep(600); await take(K, '19-pack-progress') }
      slowPack = false
      await K.ctx.close()
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }
    if (PACK_ONLY) {
      // Re-shoot only the pack overlay into an existing run (the contact sheets below still use all
      // the existing screenshots).
      const pl = []
      blockManifest = true
      const K = await makePage(size, `?tm=1&nodebug=1${forced}`, pl)
      // Hold the idle prefetch off (the pack script yields while the viewer is busy), so entering the
      // pond is the request that shows the download card.
      await K.page.evaluate(() => { window.__tmViewerBusy = 1 })
      await waitFor(K, /TM_STATS/, 45000)
      await sleep(1000)
      await K.page.evaluate(() => { window.__tmRoom = 'pond' })
      const shown = await K.page.waitForFunction(() => !!document.getElementById('tm-pack'), null, { timeout: 25000 }).then(() => true).catch(() => false)
      report.packError = shown
      if (shown) {
        await take(K, '17-pack-error')
        blockManifest = false
        await K.page.evaluate(() => { const b = [...document.querySelectorAll('#tm-pack button')].find((e) => e.textContent === 'Try again'); b && b.click() })
        await sleep(2500)
        await take(K, '18-pack-retry')
      }
      await K.ctx.close()
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }
    if (size.portrait) {
      const lines = []
      const P = await makePage(size, `?tm=1&nodebug=1${forced}`, lines)
      await sleep(5500)
      report.turnCard = !!(await waitFor(P, /TM_TURN on/, 6000))
      report.canvas = await pageRect(P)
      report.envInsets = await envInsets(P)
      await take(P, '1-turn')
      summary.push(report)
      await P.ctx.close()
      console.log(size.label + ' ' + JSON.stringify(report))
      continue
    }

    // The landing page is a site-root, release-build screen (lua/route.lua): a test-hooks build with
    // ?tm=1 always starts in the hall. Capture it from the release bundle, then drive the hall from the
    // hooks bundle.
    {
      serveRoot = landingRoot
      const ll = []
      const L = await makePage(size, `?nodebug=1${forced}`, ll)
      report.landingOpened = !!(await waitFor(L, /TM_LANDING open/, 15000))
      await sleep(4500)
      await take(L, '1-landing')
      await L.ctx.close()
      serveRoot = root
    }
    const lines = []
    const P = await makePage(size, `?tm=1&nodebug=1${forced}`, lines)
    report.started = !!(await waitFor(P, /TM_STATS/, 45000))
    await P.page.evaluate(() => { const c = document.getElementById('canvas'); if (c) { c.tabIndex = 0; c.focus() } })
    await sleep(2200)
    report.log = P.lines.filter((l) => /FAIL|ERROR|TM_ROOM|TM_LANDING|TM_HALL|TM_STATS/.test(l)).slice(-14)
    const rect = await pageRect(P)
    report.canvas = rect
    report.envInsets = await envInsets(P)
    report.screen = (() => { const m = last(P, /TM_HUD screen ([\d.]+)x([\d.]+) dpr=([\d.]+) fit=([\d.]+) scale=([\d.]+) css=([\d.]+) phone=(\w+)/); return m ? { w: num(m, 1), h: num(m, 2), fit: num(m, 4), scale: num(m, 5), css: num(m, 6), phone: m[7] } : null })()
    report.hud = (() => { const m = last(P, /TM_HUD rect gear ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) panel ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/); return m ? { gear: { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) }, panel: { x: num(m, 5), y: num(m, 6), w: num(m, 7), h: num(m, 8) } } : null })()
    report.swipeHint = !!(await waitFor(P, /TM_SWIPE show/, 8000))
    if (report.swipeHint) { await sleep(500); await take(P, '2-swipe-hint') }
    await sleep(2600)
    await take(P, '3-hall-rest')

    // Walking frames: hold the arrow so the legs are mid-stride while the shot is taken. If the
    // touch context swallows the key, a fling across the floor starts the same walk.
    const before = cameraOf(P)
    await press(P, rect.x + rect.w * 0.5, rect.y + rect.h * 0.85)
    await P.page.keyboard.down('ArrowRight')
    await sleep(280)
    await frames(P, 1)
    await take(P, '4-hall-walking')
    await P.page.keyboard.up('ArrowRight')
    await sleep(300)
    if (Math.abs(cameraOf(P) - before) < 0.02) {
      await drag(P, rect.x + rect.w * 0.62, rect.y + rect.h * 0.78, rect.x + rect.w * 0.38, rect.y + rect.h * 0.78, 4)
      await take(P, '4b-hall-walking-fling')
    }
    await sleep(700)
    report.walked = +(cameraOf(P) - before).toFixed(2)

    // Minimap: a sideways phone starts with the header folded. Capture that, tap it open, then tap it
    // folded again, naming each shot from the state the probe reports.
    const initialFolded = !!(size.phone && size.touch)
    await take(P, initialFolded ? '4-minimap-folded-before' : '4-minimap-open-before')
    let from = P.lines.length
    await press(P, rect.x + 80, rect.y + 30)
    let toggled = await waitSince(P, from, /TM_MAP (open|folded)/, 3000)
    if (toggled) {
      const opened = toggled[1] === 'open'
      await take(P, opened ? '5-minimap-open' : '5-minimap-folded')
      if (opened) report.minimapOpen = true; else report.minimapFolded = true
      from = P.lines.length
      await press(P, rect.x + 80, rect.y + 30)
      toggled = await waitSince(P, from, /TM_MAP (open|folded)/, 3000)
      const opened2 = toggled && toggled[1] === 'open'
      if (toggled) await take(P, opened2 ? '6-minimap-open-again' : '6-minimap-folded-again')
      if (opened2) report.minimapOpen = true; else report.minimapFolded = true
    }

    // The caption plaque under a painting: stand it in the middle and let the title be written.
    await P.page.evaluate(() => { window.__tmHook = 'goto:11.8908' })
    await sleep(1800)
    await take(P, '7-plaque')
    report.placards = P.lines.filter((l) => /^TM_PLACARD_TEXT/.test(l)).slice(-4)

    // Lobby: the door signs over the atelier/pond doors.
    await P.page.evaluate(() => { window.__tmHook = 'goto:-2.9' })
    await sleep(2200)
    await take(P, '8-door-signs')

    // Settings: the gear opens the panel.
    if (report.hud) {
      const g = report.hud.gear
      await press(P, rect.x + g.x + g.w / 2, rect.y + g.y + g.h / 2)
      report.settingsOpened = !!(await waitFor(P, /TM_HUD panel opened/, 6000))
      await sleep(700)
      await take(P, '9-settings')
      const close = await waitFor(P, /TM_HUD close 1 ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/, 1000)
      report.closeShown = !!close
      if (close) {
        report.close = { x: num(close, 1), y: num(close, 2), w: num(close, 3), h: num(close, 4) }
        await press(P, rect.x + report.close.x + report.close.w / 2, rect.y + report.close.y + report.close.h / 2)
        report.settingsClosedByClose = !!(await waitFor(P, /TM_HUD panel closed/, 3000))
      } else {
        await esc(P)
      }
      await sleep(500)
    }

    // Help guide (the help-center cat), then the chat drawer.
    await P.page.evaluate(() => { window.__tmHook = 'goto:4.39' })
    await sleep(1600)
    const cam = cameraOf(P)
    const cat = worldToScreen(rect, 4.39, 1.165, cam)
    await press(P, cat.x, cat.y)
    report.helpOpened = !!(await waitFor(P, /TM_SHEET open help/, 6000))
    await sleep(700)
    await take(P, '10-help')
    await esc(P)
    await sleep(600)
    await P.page.evaluate(() => { window.__tmChat = 'open' })
    report.chatOpened = !!(await waitFor(P, /TM_CHAT open/, 8000))
    await sleep(900)
    await take(P, '11-chat')
    await P.page.evaluate(() => { window.__tmChat = 'close' })
    await sleep(600)

    // The painting viewer: a portrait piece, its info, then a swipe to the next.
    await P.page.evaluate(() => { window.__tmHook = 'goto:11.8908' })
    await sleep(1600)
    let c = cameraOf(P)
    let at = worldToScreen(rect, 11.8908, 2.326, c)
    await press(P, at.x, at.y)
    report.viewerPortrait = !!(await waitFor(P, /TM_VIEWER show/, 12000))
    await sleep(2200)
    await take(P, '12-viewer-portrait')
    // The info card's more-arrow: the description clamps with a clear affordance and the arrow scrolls
    // a page of text per tap, so the whole description is reachable on a short screen.
    const more = last(P, /TM_VIEWER hits .* more=([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)/)
    report.viewerMore = more ? { x: num(more, 1), y: num(more, 2), w: num(more, 3), h: num(more, 4) } : null
    if (more && num(more, 3) > 0) {
      let taps = 0
      for (; taps < 4; taps++) {
        const m = last(P, /TM_VIEWER hits .* more=([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)/)
        if (!m || num(m, 3) <= 0) break
        await press(P, rect.x + num(m, 1) + num(m, 3) / 2, rect.y + num(m, 2) + num(m, 4) / 2)
        if (taps === 0) await take(P, '12b-viewer-portrait-more')
      }
      report.viewerMoreTaps = taps
      await take(P, '12c-viewer-portrait-more-end')
    }
    await drag(P, rect.x + rect.w * 0.7, rect.y + rect.h * 0.5, rect.x + rect.w * 0.3, rect.y + rect.h * 0.5)
    report.viewerSwipe = !!(await waitFor(P, /TM_VIEWER swipe/, 5000))
    await take(P, '13-viewer-swipe')
    await esc(P)
    await sleep(800)
    // A landscape piece.
    await P.page.evaluate(() => { window.__tmHook = 'goto:16.2604' })
    await sleep(1600)
    c = cameraOf(P)
    at = worldToScreen(rect, 16.2604, 1.9736, c)
    await press(P, at.x, at.y)
    report.viewerLandscape = !!(await waitFor(P, /TM_VIEWER show/, 12000))
    await sleep(2200)
    const hits = last(P, /TM_VIEWER hits .* column=(\d)/)
    report.viewerColumn = hits ? num(hits, 1) : null
    await take(P, '14-viewer-landscape')
    await esc(P)
    await sleep(600)
    await P.ctx.close()

    // NPC talk card and the guide talk card (test-only hooks, each on its own fresh page).
    for (const [name, query] of [['15-npc-talk', '?tm=1&nodebug=1&talk=hazel'], ['16-guide-talk', '?tm=1&nodebug=1&guide=moss']]) {
      const tl = []
      const T = await makePage(size, query + forced, tl)
      const ok = name.includes('npc') ? await waitFor(T, /TM_TALK open/, 25000) : await waitFor(T, /TM_GUIDE card/, 25000)
      report[name] = !!ok
      await sleep(6000)
      await take(T, name)
      await T.ctx.close()
    }

    // The pack overlay: a blocked manifest on entering the pond gives the error and its Retry.
    {
      const pl = []
      blockManifest = true
      const K = await makePage(size, `?tm=1&nodebug=1${forced}`, pl)
      // Hold the idle prefetch off (the pack script yields while the viewer is busy), so entering the
      // pond is the request that shows the download card.
      await K.page.evaluate(() => { window.__tmViewerBusy = 1 })
      await waitFor(K, /TM_STATS/, 45000)
      await sleep(1000)
      await K.page.evaluate(() => { window.__tmRoom = 'pond' })
      const shown = await K.page.waitForFunction(() => !!document.getElementById('tm-pack'), null, { timeout: 25000 }).then(() => true).catch(() => false)
      report.packError = shown
      if (shown) {
        await take(K, '17-pack-error')
        blockManifest = false
        await K.page.evaluate(() => { const b = [...document.querySelectorAll('#tm-pack button')].find((e) => e.textContent === 'Try again'); b && b.click() })
        await sleep(2500)
        await take(K, '18-pack-retry')
      }
      await K.ctx.close()
    }
  } catch (e) {
    report.error = String((e && e.message) || e)
    console.log('FAIL ' + size.label + ' — ' + report.error)
  }
  summary.push(report)
  console.log(size.label + ' ' + JSON.stringify(report))
}

// One contact sheet per size: every shot scaled to fit its cell, whole screen visible.
for (const size of SIZES) {
  const dir = join(out, size.label)
  if (!existsSync(dir)) continue
  const names = readdirSync(dir).filter((f) => f.endsWith('.png') && f !== 'contact-sheet.png')
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const cells = []
  for (const n of names) {
    const b = await readFile(join(dir, n)).catch(() => null)
    if (!b) continue
    cells.push(`<figure><img src="data:image/png;base64,${b.toString('base64')}"><figcaption>${n.replace(/^\d+-/, '').replace(/\.png$/, '')}</figcaption></figure>`)
  }
  const sheet = await browser.newPage({ viewport: { width: 1500, height: 900 } })
  await sheet.setContent(`<!doctype html><head><style>
    body{margin:0;background:#241b15;color:#f6ead7;font:16px system-ui;padding:18px}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
    figure{margin:0;min-width:0;background:#160f0b;padding:8px;border-radius:8px}
    figure img{display:block;width:100%;height:auto;border-radius:5px}
    figcaption{font-size:13px;opacity:.8;margin:5px 0 0}
  </style></head><body>
    <h1 style="font-size:20px;margin:0 0 12px">${size.label} · ${size.w}x${size.h} CSS · DPR ${size.dpr}${size.touch ? ' · coarse touch' : ''}</h1>
    <div class="grid">${cells.join('')}</div></body>`)
  await sheet.screenshot({ path: join(dir, 'contact-sheet.png'), fullPage: true })
  await sheet.close()
}

console.log('\n=== geometry ===')
for (const r of summary) {
  const g = r.hud?.gear, p = r.hud?.panel
  const cover = g && p && !(p.x + p.w < g.x || p.x > g.x + g.w || p.y + p.h < g.y || p.y > g.y + g.h)
  console.log(`${r.size}: canvas ${r.canvas?.w?.toFixed?.(1)}x${r.canvas?.h?.toFixed?.(1)} | gear ${g ? `${g.x.toFixed(0)},${g.y.toFixed(0)} ${g.w.toFixed(0)}x${g.h.toFixed(0)}` : '-'} | panel ${p ? `${p.x.toFixed(0)},${p.y.toFixed(0)} ${p.w.toFixed(0)}x${p.h.toFixed(0)}` : '-'} | panel covers gear ${cover} | viewport ${JSON.stringify(r.envInsets)}` +
    (r.placards ? ` | placard ${r.placards.map((l) => l.split(' ').slice(1, 2).join('') + ':' + l.split('plaque_lines=')[1]?.split(' ')[0]).join(',')}` : ''))
}
await browser.close()
server.close()
console.log('screenshots: ' + out)
