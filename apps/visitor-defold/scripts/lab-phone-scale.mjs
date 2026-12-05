// Phone landscape scale lab (Scale step 1). Serves the release HTML5 bundle itself, opens it at each
// phone size with the browser bars' CSS viewport, and at 1366x768 as the unchanged desktop reference:
//   hall, settings (the gear panel), the help guide (the hall cat), the bait shop and the fish journal
// (both pond panels), with a scrolled shot of each long panel. Saves one screenshot and one contact
// sheet per size under out/scale-1/<label>/ and prints the geometry the scales are judged on.
//
// Run it BEFORE and AFTER a change:
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-phone-scale.mjs \
//     dist/html5/TinyMuseums out/scale-1/before
// Usage: node scripts/lab-phone-scale.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/scale-1/before')
mkdirSync(out, { recursive: true })

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const SIZES = [
  // Owner rule: every visual change is checked at the full set. Phones are coarse touch DPR 3 with the
  // browser bars' short CSS height; the upright phone only shows the turn card; tablets are coarse
  // touch; desktops are mouse.
  { label: 'ph-828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true },
  { label: 'ph-757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true },
  { label: 'ph-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true },
  { label: 'ph-667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true },
  { label: 'ph-390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true },
  { label: 'tablet-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
].filter((s) => !ONLY || ONLY.includes(s.label))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  // A signed-in lab member with the pond camera: the shop shows its members' state and the camera
  // album can be opened. Presence still answers "off"; the chat drawer has its own test hook.
  if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"member":{"id":"lab","email":"lab@example.test"}}')
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
  if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
  if (path === '/api/pond/dex') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"entries":{}}')
  if (path === '/api/pond/special') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"day":"2026-12-05","species":"carp","variant":"common"}')
  if (path === '/api/pond/photos') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"photos":[],"nextCursor":null}')
  if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
  if (path === '/api/wallet') return res.writeHead(200, { 'content-type': 'application/json' })
    .end('{"is_member":true,"balance":1000,"items":["keepsake:camera"],"bait":{},"today":{"coin":0,"games":0,"note":0}}')
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const file = pieceMap[path] ?? join(root, path)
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
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function press(P, x, y) {
  // A touch-shaped press held over two frames: a shorter one can fall inside a single engine frame.
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await frames(P, 3)
  await sleep(80)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
  await frames(P, 2)
  await sleep(450)
}
const shot = (P, name) => P.page.screenshot({ path: join(P.dir, name + '.png'), scale: 'css' })
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape'); await frames(P, 2); await sleep(600)
}
async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
async function envInsets(P) {
  return P.page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(d); const s = getComputedStyle(d); const o = { top: parseFloat(s.paddingTop) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0, left: parseFloat(s.paddingLeft) || 0 }; d.remove(); return o })
}

// The hall's camera math (lua/camera.lua + config.lua): a world point in CSS px over the canvas.
function worldToScreen(S, rect, wx, wy, camX) {
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: rect.x + rect.w / 2 + (wx - camX) * rect.h / fh, y: rect.y + rect.h / 2 - (wy - camY) * rect.h / fh }
}

const summary = []
for (const size of SIZES) {
  const dir = join(out, size.label)
  mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch,
  })
  const page = await ctx.newPage()
  const P = { size, ctx, page, dir, lines: [] }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + e))
  const report = { size: size.label, viewport: `${size.w}x${size.h}`, dpr: size.dpr, touch: size.touch }
  try {
    // Emulated iPhone insets (notch/home bar): headless Chromium's env(safe-area-inset-*) is always 0,
    // so the template's test hook (?tm=1&insets=) supplies them. Upright: 59 top + 34 bottom.
    const forced = size.portrait ? '&insets=0,0,59,34' : (size.phone ? '&insets=44,44,0,21' : '')
    const query = `?tm=1&nodebug=1${forced}`
    await page.goto(`${base}/${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    // The engine publishes __tmScreen on its first resize; this works in release and hooks builds.
    await page.waitForFunction(() => window.__tmScreen && document.getElementById('canvas') && document.getElementById('canvas').width > 0,
      null, { timeout: 90000 }).catch(() => {})
    const booted = await waitFor(P, /TM_HUD screen /, 35000)
    if (size.portrait) {
      // Upright phones only get the turn-sideways card; the hall behind it is not the subject.
      await sleep(5000)
      const r0 = await pageRect(P)
      report.canvas = { x: +r0.x.toFixed(2), y: +r0.y.toFixed(2), w: +r0.w.toFixed(2), h: +r0.h.toFixed(2) }
      report.envInsets = await envInsets(P)
      report.hooks = booted
      const turn = await waitFor(P, /TM_TURN on/, 8000)
      report.turnCard = !!turn
      await shot(P, '1-turn')
      summary.push(report)
      await ctx.close()
      continue
    }
    if (!booted) {
      // A release bundle has no test hooks (tiny.test_hooks=0): still capture the shipped hall, but
      // the panels cannot be driven from a lab without the hook build.
      await sleep(5000)
      const r0 = await pageRect(P)
      report.canvas = { x: +r0.x.toFixed(2), y: +r0.y.toFixed(2), w: +r0.w.toFixed(2), h: +r0.h.toFixed(2) }
      report.envInsets = await envInsets(P)
      report.insetsBridge = await page.evaluate(() => window.__tmScreen && window.__tmScreen.insets ? window.__tmScreen.insets : null)
      report.hooks = false
      await shot(P, '1-hall')
      report.note = 'release build: no test hooks; hall only'
      console.log('SKIP interactions ' + size.label + ' (release build, no test hooks)')
      summary.push(report)
      await ctx.close()
      continue
    }
    report.hooks = true
    if (!(await waitFor(P, /TM_STATS /, 60000))) throw new Error('no TM_STATS (hall did not load)')
    await sleep(2500) // the camera intro and the first art/sprites settle

    const rect = await pageRect(P)
    report.canvas = { x: +rect.x.toFixed(2), y: +rect.y.toFixed(2), w: +rect.w.toFixed(2), h: +rect.h.toFixed(2) }
    report.envInsets = await envInsets(P)
    report.screen = (() => { const m = last(P, /TM_HUD screen ([\d.]+)x([\d.]+) dpr=([\d.]+) fit=([\d.]+) scale=([\d.]+) css=([\d.]+) phone=(\w+)/); return m ? { w: num(m, 1), h: num(m, 2), dpr: num(m, 3), fit: num(m, 4), scale: num(m, 5), css: num(m, 6), phone: m[7] } : null })()
    report.hud = (() => { const m = last(P, /TM_HUD rect gear ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) panel ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/); return m ? { gear: { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) }, panel: { x: num(m, 5), y: num(m, 6), w: num(m, 7), h: num(m, 8) } } : null })()
    report.home = (() => { const m = last(P, /TM_HOME rect ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/); return m ? { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) } : null })()
    report.chat = (() => { const m = last(P, /TM_CHAT rect button ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/); return m ? { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) } : null })()
    report.insetsBridge = await page.evaluate(() => window.__tmScreen && window.__tmScreen.insets ? window.__tmScreen.insets : null)
    await shot(P, '1-hall')

    // The chat drawer (main/presence/chat.lua). The real page needs a presence room; the test build's
    // window.__tmChat opens the same drawer path without one.
    await page.evaluate(() => { window.__tmChat = 'open' })
    const chatOpen = await waitFor(P, /TM_CHAT open/, 8000)
    if (chatOpen) { await sleep(900); await shot(P, '6-chat') }
    report.chatOpened = !!chatOpen
    report.chatPanel = (() => { const m = last(P, /TM_CHAT rect panel ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/); return m ? { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) } : null })()
    await page.evaluate(() => { window.__tmChat = 'close' })
    await sleep(500)

    // Settings: the gear panel (main/gui/hud.gui_script).
    if (report.hud) {
      const g = report.hud.gear
      await press(P, rect.x + g.x + g.w / 2, rect.y + g.y + g.h / 2)
      const opened = await waitFor(P, /TM_HUD panel opened/, 6000)
      if (opened) { await sleep(700); await shot(P, '2-settings') }
      report.settingsOpened = !!opened
      await esc(P)
      await sleep(400)
    }

    // Help guide: stand at the hall cat and tap it (main/hall.script's help-cat-1).
    await page.evaluate(() => { window.__tmHook = 'goto:4.39' })
    await sleep(1400)
    const cam = (() => { const m = last(P, /TM_STATS .* camera=([\d.-]+)/); return m ? num(m, 1) : 4.39 })()
    const at = worldToScreen(P, rect, 4.39, 1.165, cam)
    await press(P, at.x, at.y)
    const helped = await waitFor(P, /TM_SHEET open help/, 8000)
    if (helped) { await sleep(700); await shot(P, '3-help') }
    report.helpOpened = !!helped
    await esc(P)
    await sleep(500)

    // Pond: the bait shop (both tabs), the fish journal, the camera album and the fishing view.
    await page.evaluate(() => { window.__tmRoom = 'pond' })
    const ready = await waitFor(P, /TM_POND ready/, 30000)
    if (!ready) throw new Error('pond did not load')
    await sleep(1800)
    // Scroll to the panel's actual clamp, not one wheel tick: a second/third wheel is needed when
    // the range is longer than the event's delta (and proves the last row is reachable).
    const wheelDown = async () => {
      await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h / 2)
      let prev = -1
      for (let i = 0; i < 8; i++) {
        await page.mouse.wheel(0, Math.max(240, Math.floor(rect.h * 0.8)))
        await sleep(450)
        const m = last(P, /TM_PANEL scroll ([\d.-]+)/)
        const cur = m ? num(m, 1) : 0
        if (cur === prev) break
        prev = cur
      }
    }
    const scrollReport = (name) => {
      const scrolled = last(P, /TM_PANEL scroll ([\d.-]+)/)
      report[name + 'Scroll'] = scrolled ? num(scrolled, 1) : null
      const box = last(P, /TM_PANEL scrollbox ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) content ([\d.-]+)/)
      if (box) report[name + 'Scrollbox'] = { x: num(box, 1), y: num(box, 2), w: num(box, 3), h: num(box, 4), content: num(box, 5) }
    }
    const openPanel = async (kind, name) => {
      await page.evaluate((kind) => { window.__tmPond = 'open ' + kind }, kind)
      const shown = await waitFor(P, new RegExp('TM_PANEL show ' + kind), 10000)
      if (!shown) { report[name + 'Opened'] = false; return false }
      await sleep(1000)
      const card = (() => { const m = last(P, /TM_PANEL card ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/); return m ? { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) } : null })()
      report[name + 'Card'] = card
      return true
    }

    if (await openPanel('fishmonger', '4-baitshop')) {
      await shot(P, '4-baitshop')
      await wheelDown()
      scrollReport('4-baitshop')
      await shot(P, '4-baitshop-scrolled')
      // The Tools tab (one card) scrolls the same body.
      await page.evaluate(() => { window.__tmPanel = 'shop_tab tools' })
      await waitFor(P, /TM_PANEL tab tools/, 5000)
      await sleep(800)
      await shot(P, '4b-baitshop-tools')
      await wheelDown()
      scrollReport('4b-baitshop-tools')
      await shot(P, '4b-baitshop-tools-scrolled')
      await esc(P)
      await sleep(600)
    }
    if (await openPanel('fishdex', '5-journal')) {
      await shot(P, '5-journal')
      await wheelDown()
      scrollReport('5-journal')
      await shot(P, '5-journal-scrolled')
      await esc(P)
      await sleep(600)
    }

    // The camera album (test hook: the same view the gadget menu opens).
    await page.evaluate(() => { window.__tmCamView = 'album' })
    const album = await waitFor(P, /TM_CAM album open/, 8000)
    if (album) { await sleep(1200); await shot(P, '8-camera-album') }
    report.albumOpened = !!album
    await page.evaluate(() => { window.__tmCamView = 'close' })
    await sleep(600)

    // The fishing view (masked to the spot by pond.script's test hook).
    await page.evaluate(() => { window.__tmPond = 'fish 1' })
    const fishing = await waitFor(P, /TM_FISH layout /, 25000)
    if (fishing) { await sleep(1500); await shot(P, '7-fishing') }
    report.fishingOpened = !!fishing
    await page.evaluate(() => { window.__tmFishClose = '1' })
    await waitFor(P, /TM_POND fishing closed/, 6000)
    await sleep(600)

    await page.evaluate(() => { window.__tmRoom = 'hall' })
    await sleep(1500)
  } catch (e) {
    report.error = String(e && e.message || e)
    console.log('FAIL ' + size.label + ' — ' + report.error)
    try { await shot(P, '0-error') } catch {}
  }
  summary.push(report)
  console.log(size.label + ' ' + JSON.stringify(report))
  await ctx.close()
}

// Contact sheet per size: the shots in reading order, captioned, in one PNG.
for (const size of SIZES) {
  const dir = join(out, size.label)
  const names = size.portrait ? ['1-turn']
    : ['1-hall', '2-settings', '3-help', '6-chat', '4-baitshop', '4-baitshop-scrolled',
      '4b-baitshop-tools', '4b-baitshop-tools-scrolled', '5-journal', '5-journal-scrolled',
      '7-fishing', '8-camera-album']
  const cells = []
  for (const n of names) {
    const b = await readFile(join(dir, n + '.png')).catch(() => null)
    if (b) cells.push(`<figure><img src="data:image/png;base64,${b.toString('base64')}"><figcaption>${n.replace(/^\d+[a-z]?-/, '')}</figcaption></figure>`)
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

console.log('\n=== comparisons that matter ===')
for (const r of summary) {
  const c = r.canvas || {}
  const p = (x) => x == null ? '-' : `${x.w.toFixed(1)}x${x.h.toFixed(1)} at ${x.x.toFixed(1)},${x.y.toFixed(1)}`
  console.log(`${r.size}: canvas ${c.w?.toFixed(1)}x${c.h?.toFixed(1)} at ${c.x?.toFixed(1)},${c.y?.toFixed(1)}` +
    ` | home ${p(r.home)} | chat ${p(r.chat)} | gear ${p(r.hud?.gear)}` +
    ` | card bait ${p(r['4-baitshopCard'])} journal ${p(r['5-journalCard'])}` +
    ` | env ${JSON.stringify(r.envInsets)} bridge ${JSON.stringify(r.insetsBridge)}`)
}
await browser.close()
server.close()
console.log('screenshots: ' + out)
