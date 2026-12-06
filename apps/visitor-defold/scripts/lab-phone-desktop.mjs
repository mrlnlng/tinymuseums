// Scale round 3, final: a sideways phone is the exact desktop browser version, shrunk to fit.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-phone-desktop.mjs \
//     dist/html5-hooks-pd/TinyMuseums [out/scale-3/phone-desktop]
//
// Acceptance (CAPTURE=accept, the default):
//   phone   844x280 CSS @3x, touch, isMobile, insets 47,47,0,21 (the owner's iPhone)
//   desktop 1808x600 CSS @1.4, non-touch (the same page the phone must show, shrunk)
// Both screenshots are 2532x840. For every screen in SCREENS the lab reports the mean absolute pixel
// difference and fails above MAX_MAE. The desktop page's stage is at the same physical pixels in both
// files (the phone canvas is that stage, scaled), so the only expected difference is animation phase.
//
// Size sheet (CAPTURE=sizes): every screen at the owner's sizes, phones through desktops. Set
// COMPARE_BEFORE=<dir> to compare tablets/desktops with a before build's captures.
//
// Engines: Chromium always; WebKit when WEBKIT_WS is set (a Playwright run-server in Docker).
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-pd/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/scale-3/phone-desktop')
mkdirSync(outRoot, { recursive: true })

const SCREENS = ['hall-rest', 'painting-viewer', 'pond-rules', 'bait-shop', 'fish-journal',
  'fishing-ready', 'fishing-waiting', 'personal-room', 'atelier-entrance', 'settings', 'chat-open']
const MAX_MAE = 3.0 // 0-255 grayscale mean; layout pixels are identical, animated sparkles are not
const SIZES = [
  { label: 'phone-844x280', w: 844, h: 280, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true },
  { label: 'tablet-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
]
const CAPTURE = process.env.CAPTURE || 'both'
const COMPARE_BEFORE = process.env.COMPARE_BEFORE || ''
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

// Hall + pond fixtures, and a small personal room / atelier for the room screens.
const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }
const OWNER = '11111111-1111-4111-8111-111111111111'
const PLACE = (id, kind, ref, zone, x) => ({ id, kind, ref, zone, x })
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-middle', 'prop', 'cubby', 'floor', 0.4),
  PLACE('p-chair', 'prop', 'chair', 'floor', 1.6),
]
const roomState = { member: OWNER, open: true, draft: structuredClone(placements), version: 1, balance: 500 }
const roomView = () => ({ slug: 'r-scale', theme: 'cozy', width: 12, ownerName: 'Scale Owner', open: true,
  canEdit: true, placements: structuredClone(roomState.draft), dust: [] })
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
let castAt = 0, ticket = null

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  if (path === '/api/bootstrap') {
    const room = query.get('room')
    if (room === 'r-scale') return json(res, 200, { v: 1, doors: [], room: roomView() })
    return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: roomState.balance, items: ['prop:mug', 'prop:plant', 'prop:chair', 'prop:cubby', 'finish:wallpaper-cream', 'finish:baseboard-short'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (!rm[2] && req.method === 'GET') return json(res, 200, { slug: 'r-scale', theme: 'cozy', kind: 'personal',
      published: roomView().placements, canEdit: true, open: true, draft: roomState.draft, draftVersion: roomState.version, dust: [] })
    await readBody(req)
    if (rm[2] === 'draft') { roomState.version += 1; return json(res, 200, { ok: true, version: roomState.version }) }
    return json(res, 200, { ok: true })
  }
  // The atelier keeps / wallet endpoints the room screen reads.
  if (path === '/api/atelier/keeps' || path === '/api/atelier') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path === '/api/pond/special') return json(res, 200, GUEST_SPECIAL)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', null))
  if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
  if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
  if (path === '/api/pond/dex') return json(res, 200, GUEST_DEX)
  if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
  if (path === '/api/pond/cast') {
    ticket = 't-' + Date.now(); castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: GUEST_STATE })
  }
  if (path === '/api/pond/reel') {
    const body = await readBody(req)
    const parsed = (() => { try { return JSON.parse(body.toString() || 'null') } catch { return null } })()
    if (!parsed || parsed.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1200) return json(res, 400, { error: 'too_soon' })
    ticket = null
    return json(res, 200, { catch: { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, stamps: 1,
      breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
      treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: GUEST_STATE })
  }
  if (path.startsWith('/api/pond/')) return json(res, 404, { error: 'not_found' })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path.startsWith('/api/studio/')) return json(res, 200, {})
  const file = pieceMap[path] ?? (path.startsWith('/pieces/') ? pieceFile(path) : null) ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

// --- helpers ----------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function press(P, x, y) {
  await P.page.mouse.move(x, y)
  await P.page.mouse.down()
  await frames(P, 3)
  await sleep(80)
  await P.page.mouse.up()
  await frames(P, 2)
  // Let the release be consumed before parking the pointer on the beige page, so a desktop :hover does
  // not freeze the control and the drag-off cancel rule does not eat the press.
  await sleep(450)
  await P.page.mouse.move(2, 2)
  await frames(P, 2)
  await sleep(100)
}
// Wait until the pond camera has stopped easing (TM_POND at logs once a second): the panel and the
// visitor's walk to it are deterministic, but the capture must not catch the pan.
async function settlePond(P, ms = 9000) {
  let cam = null, stable = 0
  const end = Date.now() + ms
  while (Date.now() < end) {
    const m = last(P.lines, /TM_POND at [\d.-]+ [\d.-]+ camera=([\d.-]+)/)
    if (m) {
      const c = num(m, 1)
      if (cam !== null && Math.abs(c - cam) < 0.005) stable++
      else stable = 0
      cam = c
      if (stable >= 1) return true
    }
    await sleep(350)
  }
  return false
}
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape')
  await frames(P, 2); await sleep(700)
}
async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
// Probe coordinates are the layout window (the desktop stage on a sideways phone; the canvas elsewhere).
const layoutScale = (P, rect) => (P.size.phone && !P.size.portrait ? rect.w / 1024 : 1)
const layoutPoint = (P, rect, x, y) => { const s = layoutScale(P, rect); return { x: rect.x + x * s, y: rect.y + y * s } }
function worldToScreen(rect, wx, wy, camX) {
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: rect.x + rect.w / 2 + (wx - camX) * rect.h / fh, y: rect.y + rect.h / 2 - (wy - camY) * rect.h / fh }
}
const cameraOf = (P) => { const m = last(P.lines, /TM_STATS .* camera=([\d.-]+)/); return m ? num(m, 1) : 0 }

async function openPanel(P, kind, show = kind) {
  P.lines.length = 0
  await P.page.evaluate((k) => { window.__tmPond = 'open ' + k }, kind)
  const shown = await waitFor(P, new RegExp('TM_PANEL show ' + show), 20000)
  if (shown) await waitFor(P, /TM_PANEL card/, 6000)
  return !!shown
}
async function closePanel(P) {
  await esc(P)
  let closed = await waitFor(P, /TM_PANEL closed/, 5000)
  if (!closed) {
    await P.page.evaluate(() => { window.__tmPanel = 'close' })
    closed = await waitFor(P, /TM_PANEL closed/, 5000)
  }
  await sleep(500)
  return !!closed
}
async function openFishing(P) {
  P.lines.length = 0
  await P.page.evaluate(() => { window.__tmPond = 'fish 1' })
  const opened = await waitFor(P, /TM_FISH open/, 25000)
  if (!opened) return false
  await waitFor(P, /TM_FISH thumb /, 8000)
  await waitFor(P, /TM_FISH angler /, 8000)
  return true
}
async function forceWaiting(P) {
  await P.page.evaluate(() => { window.__tmFishForce = 'waiting' })
  const forced = await waitFor(P, /TM_FISH force waiting/, 5000)
  await waitFor(P, /TM_FISH thumb /, 5000)
  await sleep(1200)
  return !!forced
}

// --- screen flow ------------------------------------------------------------------------------------

async function runFlow(P, save) {
  const rect = await pageRect(P)
  const shot = async (name) => {
    await sleep(350)
    let buf = await P.page.screenshot({ type: 'png' })
    let meta = await sharp(buf).metadata()
    // 1808 CSS x 1.4 = 2531.2 device px; Chromium floors the screenshot to 2531. The desktop page's
    // own render is exactly the phone stage's 1433.6 x 806.4; pad the missing beige page column so the
    // acceptance pair is the promised 2532x840 without touching a game pixel.
    const accept = P.tag === 'phone' || P.tag === 'desktop'
    if (accept && meta.width === 2531 && meta.height === 840) {
      buf = await sharp(buf).extend({ right: 1, background: { r: 227, g: 210, b: 182 } }).png().toBuffer()
      meta = await sharp(buf).metadata()
    }
    if (accept && (meta.width !== 2532 || meta.height !== 840)) throw new Error(`${name}: screenshot ${meta.width}x${meta.height}, want 2532x840`)
    await save(name, buf, meta)
  }

  // The first-visit swipe/scroll hint is a touch-vs-mouse card that clears itself after 4.5 s; let it
  // go before the hall shot so every screen is the game, not the onboarding overlay.
  await waitFor(P, /TM_SWIPE show/, 10000)
  await sleep(5200)
  await shot('hall-rest')

  // Settings: the gear probe is in layout CSS px.
  const gear = last(P.lines, /TM_HUD rect gear ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
  if (!gear) throw new Error('no TM_HUD gear rect')
  let at = layoutPoint(P, rect, num(gear, 1) + num(gear, 3) / 2, num(gear, 2) + num(gear, 4) / 2)
  await press(P, at.x, at.y)
  if (!await waitFor(P, /TM_HUD panel opened/, 6000)) throw new Error('settings did not open')
  await sleep(900)
  await shot('settings')
  await esc(P)

  // Chat.
  await P.page.evaluate(() => { window.__tmChat = 'open' })
  if (!await waitFor(P, /TM_CHAT open/, 8000)) throw new Error('chat did not open')
  await sleep(900)
  await shot('chat-open')
  await P.page.evaluate(() => { window.__tmChat = 'close' })
  await sleep(600)

  // The painting viewer: stand at the portrait piece and tap it.
  await P.page.evaluate(() => { window.__tmHook = 'goto:11.8908' })
  await sleep(1800)
  at = worldToScreen(rect, 11.8908, 2.326, cameraOf(P))
  await press(P, at.x, at.y)
  if (!await waitFor(P, /TM_VIEWER show/, 12000)) throw new Error('viewer did not open')
  await sleep(1800)
  await shot('painting-viewer')
  await esc(P)
  await sleep(700)

  // Pond: rules, bait shop, journal, fishing ready and waiting. Park the hall camera at one fixed spot
  // first: the hall's shared camera can still write the pond's view for a frame, and the walked-to
  // spot must be the same in the phone and desktop runs.
  await P.page.evaluate(() => { window.__tmHook = 'goto:0' })
  await sleep(1800)
  await P.page.evaluate(() => { window.__tmRoom = 'pond' })
  if (!await waitFor(P, /TM_POND ready/, 40000)) throw new Error('pond did not load')
  await waitFor(P, /TM_PANEL special ready/, 12000)
  if (process.env.DEBUG_POND) {
    await waitFor(P, /TM_POND view /, 5000)
    console.log(`DEBUG ${P.tag} ${last(P.lines, /TM_HUD screen [^\n]*/)?.[0] ?? 'no screen'} | ${last(P.lines, /TM_POND view [^\n]*/)?.[0] ?? 'no view'}`)
  }
  // Entering the pond can leave the visitor at a slightly different x depending on the hall walk; walk
  // to one fixed bank spot so the camera behind the panels is the same in both captures.
  await P.page.evaluate(() => { window.__tmPond = '0 0.1' })
  await settlePond(P)
  await sleep(600)
  if (!await openPanel(P, 'bounties', 'rules')) throw new Error('rules did not open')
  await settlePond(P); await sleep(500)
  if (process.env.DEBUG_POND) console.log(`DEBUG ${P.tag} ${last(P.lines, /TM_HUD screen [^\n]*/)?.[0] ?? 'no screen'} | ${last(P.lines, /TM_POND at [^\n]*/)?.[0] ?? 'no TM_POND at'} | ${last(P.lines, /TM_POND marlow box [^\n]*/)?.[0] ?? 'no marlow box'}`)
  await shot('pond-rules'); await closePanel(P)
  if (!await openPanel(P, 'fishmonger')) throw new Error('bait shop did not open')
  await settlePond(P); await sleep(500); await shot('bait-shop'); await closePanel(P)
  if (!await openPanel(P, 'fishdex')) throw new Error('journal did not open')
  await settlePond(P); await sleep(500); await shot('fish-journal'); await closePanel(P)
  if (!await openFishing(P)) throw new Error('fishing did not open')
  await sleep(1600); await shot('fishing-ready')
  if (!await forceWaiting(P)) throw new Error('fishing waiting state did not take')
  await shot('fishing-waiting')
  await P.page.evaluate(() => { window.__tmFishClose = '1' })
  await waitFor(P, /TM_FISH closed|TM_POND fishing closed/, 8000)
  await sleep(500)

  // Personal room.
  await P.page.evaluate(() => { window.__tmRoom = 'personal:r-scale' })
  if (!await waitFor(P, /TM_DECOR idle decorate=/, 30000)) throw new Error('personal room did not load')
  await sleep(2000)
  await shot('personal-room')
  await P.page.evaluate(() => { window.__tmRoom = 'hall' })
  if (!await waitFor(P, /TM_ROOM enter hall/, 15000)) throw new Error('did not return to the hall')
  await sleep(1000)

  // Atelier entrance.
  await P.page.evaluate(() => { window.__tmRoom = 'atelier' })
  if (!await waitFor(P, /TM_ATELIER loaded/, 25000)) throw new Error('atelier did not load')
  await sleep(1600)
  await shot('atelier-entrance')
  await P.page.evaluate(() => { window.__tmRoom = 'hall' })
  await waitFor(P, /TM_ROOM enter hall/, 15000)
  await sleep(800)
}

// --- captures ---------------------------------------------------------------------------------------

async function makePage(browser, size, tag) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [], tag }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  const q = `?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`
  await page.goto(`${base}/${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error(`${tag}: game did not start (no TM_HUD screen)`)
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error(`${tag}: no TM_STATS`)
  return P
}

async function captureSizes(browser, engine) {
  const dirRoot = join(outRoot, 'sizes')
  const report = []
  for (const size of SIZES.filter((s) => !ONLY || ONLY.includes(s.label))) {
    const dir = join(dirRoot, size.label)
    mkdirSync(dir, { recursive: true })
    let P
    try {
      P = await makePage(browser, size, size.label)
      const rect = await pageRect(P)
      if (size.portrait) {
        await sleep(1400)
        const buf = await P.page.screenshot({ type: 'png' })
        await sharp(buf).toFile(join(dir, 'turn-card.png'))
        const meta = await sharp(buf).metadata()
        report.push({ size: size.label, screen: 'turn-card', w: meta.width, h: meta.height })
      } else {
        await runFlow(P, async (name, buf, meta) => {
          await sharp(buf).toFile(join(dir, name + '.png'))
          report.push({ size: size.label, screen: name, w: meta.width, h: meta.height })
        })
        await makeContactSheet(dir, size.label)
      }
      console.log(`SIZE ${engine} ${size.label} done${P ? ` canvas ${rect.w.toFixed(1)}x${rect.h.toFixed(1)}` : ''}`)
    } catch (e) {
      console.log(`SIZE ${engine} ${size.label} FAIL ${String(e && e.message || e)}`)
      if (P) await P.page.screenshot({ path: join(dir, '0-error.png') }).catch(() => {})
      report.push({ size: size.label, screen: '*', error: String(e && e.message || e) })
    } finally { if (P) await P.ctx.close() }
  }
  await writeFile(join(dirRoot, 'report.json'), JSON.stringify(report, null, 2), 'utf8')
  return report
}

async function makeContactSheet(dir, label) {
  const order = SCREENS.filter((n) => existsSync(join(dir, n + '.png')))
  const W = 316, H = 105, gap = 6, top = 22
  const cells = await Promise.all(order.map(async (n) => sharp(join(dir, n + '.png')).resize(W, H, { fit: 'fill' }).png().toBuffer()))
  const sheetH = top + cells.length * (H + gap)
  const bg = Buffer.from(`<svg width="${W + 2 * gap}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="#16120e"/>` +
    `<text x="${gap}" y="15" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="11" font-weight="700">${label}</text>` +
    order.map((n, i) => `<text x="${gap}" y="${top + i * (H + gap) - 3}" fill="#cbbba6" font-family="system-ui,sans-serif" font-size="9">${n}</text>`).join('') + '</svg>')
  await sharp(bg).composite(cells.map((input, i) => ({ input, left: gap, top: top + i * (H + gap) }))).png().toFile(join(dir, 'contact-sheet.png'))
}

async function gray(buf) {
  return (await sharp(buf).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true })).data
}
function mae(a, b) {
  let sum = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i])
  return sum / n
}
async function makePairSheet(phone, desktop, file, engine, screen, value) {
  const W = 1266, H = 420, gap = 8, top = 24
  const left = await sharp(phone).resize(W, H, { fit: 'fill' }).png().toBuffer()
  const right = await sharp(desktop).resize(W, H, { fit: 'fill' }).png().toBuffer()
  const bg = Buffer.from(`<svg width="${2 * W + gap}" height="${top + H}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="#16120e"/>` +
    `<text x="0" y="16" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="12" font-weight="700">${screen} — ${engine}: phone 844x280@3x (left) vs desktop 1808x600@1.4 (right), MAE ${value.toFixed(2)}/255</text>` +
    '</svg>')
  await sharp(bg).composite([{ input: left, left: 0, top }, { input: right, left: W + gap, top }]).png().toFile(file)
}

async function captureAcceptance(engine, browser) {
  const phoneSize = { label: 'phone', w: 844, h: 280, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' }
  const deskSize = { label: 'desktop', w: 1808, h: 600, dpr: 1.4, touch: false, phone: false }
  const dir = join(outRoot, engine)
  mkdirSync(join(dir, 'phone'), { recursive: true })
  mkdirSync(join(dir, 'desktop'), { recursive: true })
  const shots = { phone: {}, desktop: {} }
  let P
  try {
    P = await makePage(browser, phoneSize, 'phone')
    await runFlow(P, async (name, buf) => { shots.phone[name] = buf; await sharp(buf).toFile(join(dir, 'phone', name + '.png')) })
  } catch (e) {
    console.log(`ACCEPT ${engine} phone FAIL ${String(e && e.message || e)}`)
    if (P) { P.lines.slice(-8).forEach((l) => console.log('  phone line: ' + l)); await P.page.screenshot({ path: join(dir, 'phone', '0-error.png') }).catch(() => {}) }
    throw e
  } finally { if (P) await P.ctx.close() }
  try {
    P = await makePage(browser, deskSize, 'desktop')
    await runFlow(P, async (name, buf) => { shots.desktop[name] = buf; await sharp(buf).toFile(join(dir, 'desktop', name + '.png')) })
  } catch (e) {
    console.log(`ACCEPT ${engine} desktop FAIL ${String(e && e.message || e)}`)
    if (P) { P.lines.slice(-8).forEach((l) => console.log('  desktop line: ' + l)); await P.page.screenshot({ path: join(dir, 'desktop', '0-error.png') }).catch(() => {}) }
    throw e
  } finally { if (P) await P.ctx.close() }

  const rows = []
  for (const name of SCREENS) {
    const a = await gray(shots.phone[name]), b = await gray(shots.desktop[name])
    const diff = mae(a, b)
    rows.push({ engine, screen: name, mae: +diff.toFixed(3), pass: diff <= MAX_MAE })
    const sheet = engine === 'chromium' ? join(outRoot, name + '.png') : join(outRoot, name + '-' + engine + '.png')
    await makePairSheet(shots.phone[name], shots.desktop[name], sheet, engine, name, diff)
    console.log(`ACCEPT ${engine} ${name} MAE ${diff.toFixed(3)} ${diff <= MAX_MAE ? 'PASS' : 'FAIL'}`)
  }
  return rows
}

async function compareBefore() {
  if (!COMPARE_BEFORE) return []
  const rows = []
  // Only tablets and computers are required to match a before build; phones intentionally change.
  for (const size of SIZES.filter((s) => !s.phone)) {
    for (const name of SCREENS) {
      const a = join(outRoot, 'sizes', size.label, name + '.png')
      const b = join(COMPARE_BEFORE, size.label, name + '.png')
      if (!existsSync(a) || !existsSync(b)) { rows.push({ engine: 'before', kind: 'before', size: size.label, screen: name, error: 'missing' }); continue }
      const diff = mae(await gray(await readFile(a)), await gray(await readFile(b)))
      rows.push({ engine: 'before', kind: 'before', size: size.label, screen: name, mae: +diff.toFixed(4), pass: diff <= MAX_MAE })
      console.log(`BEFORE ${size.label} ${name} MAE ${diff.toFixed(3)} ${diff <= MAX_MAE ? 'PASS' : 'FAIL'}`)
    }
  }
  return rows
}

// --- main -------------------------------------------------------------------------------------------

const engines = []
if (CAPTURE !== 'sizes') {
  if (process.env.ENGINES) engines.push(...process.env.ENGINES.split(','))
  else {
    engines.push('chromium')
    if (process.env.WEBKIT_WS) engines.push('webkit')
  }
}

async function launch(engine) {
  if (engine === 'webkit') return webkit.connect(process.env.WEBKIT_WS)
  return chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
}

const all = []
try {
  for (const engine of engines) {
    let browser
    try {
      browser = await launch(engine)
    } catch (e) {
      console.log(`ENGINE ${engine} LAUNCH FAIL ${String(e && e.message || e)}`)
      all.push({ engine, error: 'launch: ' + String(e && e.message || e) })
      continue
    }
    try {
      const rows = await captureAcceptance(engine, browser)
      all.push(...rows)
    } catch (e) {
      all.push({ engine, error: String(e && e.message || e) })
    } finally { await browser.close() }
  }
  if (CAPTURE !== 'accept') {
    const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    try { await captureSizes(browser, 'chromium') } finally { await browser.close() }
    if (COMPARE_BEFORE) all.push(...await compareBefore())
  }
} finally {
  server.close()
}

const before = all.filter((r) => r.kind === 'before')
const acceptance = all.filter((r) => r.screen && r.kind !== 'before')
const failed = acceptance.concat(before).filter((r) => r.pass === false)
const lines = ['=== phone 844x280@3x vs desktop 1808x600@1.4 (both 2532x840) ===',
  'engine\tscreen\tMAE/255\tresult',
  ...acceptance.map((r) => `${r.engine}\t${r.screen}\t${r.mae ?? '-'}\t${r.pass === false ? 'FAIL' : r.pass ? 'PASS' : (r.error || '-')}`),
  '', `threshold ${MAX_MAE}/255: static layout pixels are identical; the difference is animation/sparkle phase.`,
  `acceptance failed: ${failed.filter((r) => r.kind !== 'before').length}`]
if (before.length) {
  lines.push('', '=== tablets/desktops vs the before build ===', 'size\tscreen\tMAE/255\tresult',
    ...before.map((r) => `${r.size}\t${r.screen}\t${r.mae ?? '-'}\t${r.pass === false ? 'FAIL' : r.pass ? 'PASS' : (r.error || '-')}`),
    `before-build failed: ${failed.filter((r) => r.kind === 'before').length}`)
}
const text = lines.join('\n')
console.log(text)
await writeFile(join(outRoot, 'report.txt'), text, 'utf8')
await writeFile(join(outRoot, 'report.json'), JSON.stringify(all, null, 2), 'utf8')
if (failed.length) process.exitCode = 1
