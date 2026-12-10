// B0 audit lab: the game at the phone sizes the owner gave, held upright (portrait).
//
//   SETTINGS=bench/defold/test-hooks.settings bash scripts/build.sh html5 dist/html5-hooks
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-upright-audit.mjs \
//     dist/html5-hooks/TinyMuseums out/upright-audit
//
// The turn card would cover every upright screen, so this lab is the one caller that sets
// window.__tmUprightAudit=1 before load; lua/first_visit.lua honours it only in a test-hooks build.
// It reuses the screen flow of lab-phone-desktop.mjs (hall, painting viewer, pond panels, fishing,
// personal room, atelier, settings, chat) and adds the account card (welcome/email/code), the bug
// report, the guest board, the decorate drawer, the computer's mini-game and the Studio.
// Every screenshot is the real viewport at DPR 3 with an iPhone Safari user agent.
//
// Sizes: the three owner phones, each also at height minus 120 (the Safari bars):
//   375x667, 375x547; 390x844, 390x724; 430x932, 430x812.
//
// Hall drag-to-walk: at each size a horizontal touch drag is made in the hall; the visitor's world x
// before and after is logged and written to report.json.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/upright-audit')
mkdirSync(outRoot, { recursive: true })

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const SIZES = [
  { label: '375x667', w: 375, h: 667, dpr: 3 },
  { label: '375x547-bars', w: 375, h: 547, dpr: 3 },
  { label: '390x844', w: 390, h: 844, dpr: 3 },
  { label: '390x724-bars', w: 390, h: 724, dpr: 3 },
  { label: '430x932', w: 430, h: 932, dpr: 3 },
  { label: '430x812-bars', w: 430, h: 812, dpr: 3 },
  // Not upright: only with ONLY, to check the upright fixes left these alone.
  { label: '828x309', w: 828, h: 309, dpr: 3, extra: true },
  { label: '757x283', w: 757, h: 283, dpr: 3, extra: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, extra: true },
  { label: 'desktop-1440x900', w: 1440, h: 900, dpr: 1, extra: true, desktop: true },
].filter((s) => ONLY ? ONLY.includes(s.label) : !s.extra)
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const SCREENS = [
  'hall-rest', 'settings', 'chat-open', 'painting-viewer', 'guestbook',
  'account-welcome', 'account-email', 'account-code', 'bug-report',
  'minigame-desktop', 'minigame-color',
  'pond-rules', 'bait-shop', 'fish-journal', 'fishing-ready', 'fishing-waiting',
  'personal-room', 'room-decorate', 'atelier-entrance', 'studio',
]

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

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
const roomState = { open: true, draft: structuredClone(placements), version: 1, balance: 500 }
const roomView = () => ({ slug: 'r-scale', theme: 'cozy', width: 12, ownerName: 'Scale Owner', open: true,
  canEdit: true, placements: structuredClone(roomState.draft), dust: [] })
const NOTES = Array.from({ length: 6 }, (_, i) => ({
  id: `n${i}`, name: ['Mira', 'Theo', 'June', 'Ola'][i % 4],
  message: i === 0 ? 'What a lovely little museum! The cat in the caf\u00e9 made my day.' : `Note number ${i}, left with love.`,
  color: i % 2 ? 'green' : 'pink', createdAt: '2026-11-01T00:00:00Z',
}))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
let castAt = 0, ticket = null

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  // The page's routed addresses (/museum/studio, /museum/atelier, /museum/r/<slug>) serve the bundle.
  if (!extname(path) && (path === '/museum' || path.startsWith('/museum/'))) path = '/index.html'
  const query = url.searchParams
  if (path === '/api/bootstrap') {
    if (query.get('room') === 'r-scale') return json(res, 200, { v: 1, doors: [], room: roomView() })
    return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  }
  // Signed out: the account card opens on its guest welcome, as the web's signed-out visitor sees it.
  if (path === '/api/me') return json(res, 200, { member: null })
  if (path === '/api/me/slots') return json(res, 409, { error: 'unauthorized' })
  if (path === '/api/me/code') return json(res, 200, { resendAfterSeconds: 30 })
  if (path === '/api/me/code/verify') return json(res, 200, { member: { id: OWNER, email: 'visitor@example.test', emailVerified: true } })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: NOTES, pins: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: false, balance: roomState.balance,
    items: ['prop:mug', 'prop:plant', 'prop:chair', 'prop:cubby', 'finish:wallpaper-cream', 'finish:baseboard-short'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (!rm[2] && req.method === 'GET') return json(res, 200, { slug: 'r-scale', theme: 'cozy', kind: 'personal',
      published: roomView().placements, canEdit: true, open: true, draft: roomState.draft, draftVersion: roomState.version, dust: [] })
    await readBody(req)
    if (rm[2] === 'draft') { roomState.version += 1; return json(res, 200, { ok: true, version: roomState.version }) }
    return json(res, 200, { ok: true })
  }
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
  if (path === '/api/studio/session') return json(res, 200, { artist: { id: OWNER, name: 'Scale Owner', slug: 'scale-owner' } })
  if (path === '/api/studio/overview') return json(res, 200, {
    waiting: { total: 0, locations: [], doors: false },
    counts: { paintings: 3, hanging: 2, storage: 1, emptyFrames: 0, missingDetails: 0, wallViews: 0, openBugs: 0 },
    needsLook: { emptyFrames: [] },
  })
  if (path === '/api/studio/paintings') return json(res, 200, { paintings: [] })
  if (path === '/api/studio/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/studio/doors' || path === '/api/studio/codes' || path === '/api/studio/hang') return json(res, 200, { doors: [], codes: [], rooms: [] })
  if (path === '/api/studio/visits') return json(res, 200, { days: 7, daysTotal: 0, visits: 0, unique: 0, columns: [], rows: [] })
  if (path === '/api/studio/analytics') return json(res, 200, { days: 7, views: 0, unique: 0, columns: [], rows: [] })
  if (path === '/api/studio/bugs') return json(res, 200, { open: 0, reports: [] })
  if (path.startsWith('/api/studio/')) return json(res, 200, {})
  if (path === '/api/bugs') return res.writeHead(204).end()
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path.startsWith('/api/')) return json(res, 404, { error: 'not_found' })
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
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
async function waitSince(P, from, re, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    for (let i = from; i < P.lines.length; i++) { const m = re.exec(P.lines[i]); if (m) return m }
    await sleep(80)
  }
  return null
}
async function frames(P, n = 2) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function cdp(P) { return P.ctx.newCDPSession(P.page) }
async function touchTap(P, x, y) {
  if (P.size.desktop) { await P.page.mouse.click(x, y); await frames(P, 2); await sleep(420); return }
  const s = await cdp(P)
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await frames(P, 3)
  await sleep(70)
  await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await s.detach()
  await frames(P, 2)
  await sleep(420)
}
async function touchDrag(P, x1, y1, x2, y2) {
  if (P.size.desktop) {
    await P.page.mouse.move(x1, y1); await P.page.mouse.down()
    for (let i = 1; i <= 10; i++) { await P.page.mouse.move(x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10); await sleep(35) }
    await P.page.mouse.up(); await sleep(700); return
  }
  const s = await cdp(P)
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] })
  await frames(P, 2)
  for (let i = 1; i <= 10; i++) {
    const k = i / 10
    await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * k, y: y1 + (y2 - y1) * k }] })
    await sleep(35)
  }
  await frames(P, 2)
  await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await s.detach()
  await sleep(700)
}
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape')
  await frames(P, 2); await sleep(700)
}
async function key(P, k) {
  await P.page.keyboard.down(k); await frames(P, 2); await sleep(60)
  await P.page.keyboard.up(k); await frames(P, 2); await sleep(220)
}
// The settings rows' TM_HUD probe is not scaled by the panel's fit; the focus stops are. Tab to a
// stop and use its logged drawn rect, which is the control a finger actually sees. `want(id)` sees the
// shared id: HUD stops are "bug"/"hud:bug", the mini-game's are e.g. "2-color".
async function focusRect(P, want) {
  for (let i = 0; i < 16; i++) {
    const from = P.lines.length
    await key(P, 'Tab')
    for (let j = from; j < P.lines.length; j++) {
      const f = /^TM_FOCUS (\S+) (\S+) \S+ ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(P.lines[j])
      if (f && want(f[2])) return { x: num(f, 3), y: num(f, 4), w: num(f, 5), h: num(f, 6), id: f[2] }
    }
  }
  return null
}
const focusStop = (P, wanted) => focusRect(P, (id) => id === wanted || id === 'hud:' + wanted)
async function screenInfo(P) {
  return P.page.evaluate(() => {
    const c = document.getElementById('canvas')
    const r = c.getBoundingClientRect()
    return { canvas: { x: r.x, y: r.y, w: r.width, h: r.height }, layout: window.__tmLayout || null,
      screen: window.__tmScreen || null, viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio } }
  })
}
// Every probe rect is in the layout's CSS px; map it through the canvas box.
async function layoutPoint(P, r) {
  const info = await screenInfo(P)
  const lw = info.layout?.w || info.canvas.w
  const lh = info.layout?.h || info.canvas.h
  const sx = info.canvas.w / lw, sy = info.canvas.h / lh
  return { x: info.canvas.x + (r.x + r.w / 2) * sx, y: info.canvas.y + (r.y + r.h / 2) * sy, info }
}
async function tapRect(P, r) {
  const p = await layoutPoint(P, r)
  await touchTap(P, p.x, p.y)
  return p
}
async function findStop(P, action) {
  for (let i = P.lines.length - 1; i >= 0; i--) {
    const fields = P.lines[i].split(' ')
    // stop:   TM_SHEET stop <id> <action> x y w h
    // button: TM_SHEET button <action> x y w h
    if (fields[0] !== 'TM_SHEET') continue
    if (fields[1] === 'stop' && fields[3] === action && fields.length >= 8) {
      return { x: +fields[4], y: +fields[5], w: +fields[6], h: +fields[7] }
    }
    if (fields[1] === 'button' && fields[2] === action && fields.length >= 7) {
      return { x: +fields[3], y: +fields[4], w: +fields[5], h: +fields[6] }
    }
  }
  return null
}
const cameraOf = (P) => { const m = last(P.lines, /TM_STATS .* camera=([\d.-]+)/); return m ? num(m, 1) : 0 }
function worldToScreen(rect, wx, wy, camX) {
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: rect.x + rect.w / 2 + (wx - camX) * rect.h / fh, y: rect.y + rect.h / 2 - (wy - camY) * rect.h / fh }
}
async function where(P) {
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmHook = 'where' })
  const m = await waitSince(P, from, /^TM_WHERE character ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/, 5000)
  const at = {}
  for (let i = from; i < P.lines.length; i++) {
    const w = /^TM_WHERE (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(P.lines[i])
    if (w) at[w[1]] = { x: num(w, 2), y: num(w, 3), w: num(w, 4), h: num(w, 5) }
  }
  return { at, character: m ? { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) } : null }
}
async function gotoX(P, x) {
  await P.page.evaluate((x) => { window.__tmHook = 'goto:' + x }, x)
  await sleep(1500)
}
async function openPanel(P, kind, show = kind) {
  P.lines.length = 0
  await P.page.evaluate((k) => { window.__tmPond = 'open ' + k }, kind)
  const shown = await waitFor(P, new RegExp('TM_PANEL show ' + show), 20000)
  if (shown) await waitFor(P, /TM_PANEL card/, 6000)
  return !!shown
}
async function closePanel(P) {
  return closePanelStrict(P)
}
async function closePanelStrict(P) {
  for (let i = 0; i < 3; i++) {
    const from = P.lines.length
    await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape')
    if (await waitSince(P, from, /TM_PANEL closed/, 2500)) { await sleep(400); return true }
    const from2 = P.lines.length
    await P.page.evaluate(() => { window.__tmPanel = 'close' })
    if (await waitSince(P, from2, /TM_PANEL closed/, 2500)) { await sleep(400); return true }
    await sleep(250)
  }
  return false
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
  await sleep(1200)
  return !!forced
}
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

// --- capture flow -----------------------------------------------------------------------------------

async function makePage(browser, size) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    ...(size.desktop ? {} : { hasTouch: true, isMobile: true, userAgent: IPHONE_UA }),
  })
  await ctx.addInitScript(() => {
    window.__tmUprightAudit = 1
    try {
      // The guest account nudge is once per device and would open over a later screen; the swipe
      // hint is a first-visit card that would otherwise sit over the hall shot.
      localStorage.setItem('tm.account.nudge', '1')
      sessionStorage.setItem('tiny-museum:swipe-hint', '1')
      // Sideways sizes would otherwise sit behind the dismissible "turn upright" card.
      sessionStorage.setItem('tiny-museum:keep-sideways', '1')
    } catch (e) {}
  })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [], errors: [] }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  await page.goto(`${base}/?tm=1&nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error(`${size.label}: game did not start`)
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error(`${size.label}: no TM_STATS`)
  return P
}

// A clean hall before a screen group. Sheets and panels change what a tap or Escape does, so each
// group starts from the same state (the swipe hint's sessionStorage claim survives the reload).
async function resetHall(P) {
  P.lines.length = 0
  await P.page.goto(`${base}/?tm=1&nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error('hall did not restart')
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error('hall restarted without TM_STATS')
  await sleep(1800)
}

async function runSize(browser, size) {
  const dir = join(outRoot, size.label)
  mkdirSync(dir, { recursive: true })
  const captures = []
  const notes = []
  let P
  const shot = async (name) => {
    await sleep(350)
    const file = join(dir, name + '.png')
    await P.page.screenshot({ path: file, type: 'png' })
    const meta = await sharp(file).metadata()
    captures.push({ size: size.label, screen: name, file: file.slice(app.length + 1),
      css: `${size.w}x${size.h}`, px: `${meta.width}x${meta.height}` })
  }
  const step = async (name, fn) => {
    try { await fn() } catch (e) {
      const msg = `${name}: ${String(e && e.message || e)}`
      notes.push(msg)
      await P.page.screenshot({ path: join(dir, '0-error-' + name + '.png'), type: 'png' }).catch(() => {})
    }
  }
  try {
    P = await makePage(browser, size)
    const info = await screenInfo(P)
    notes.push(`layout ${JSON.stringify(info.layout)} canvas ${info.canvas.w}x${info.canvas.h} screen ${JSON.stringify(info.screen)}`)

    // The swipe hint's sessionStorage claim is preset, so the first hall shot is the game itself.
    await sleep(1400)
    await step('hall-rest', async () => { await shot('hall-rest') })

    // Drag-to-walk: a horizontal touch drag in the middle of the hall, then the visitor's world x.
    await step('hall-drag', async () => {
      const a = await where(P)
      const rect = (await screenInfo(P)).canvas
      const x = rect.x + rect.w * 0.5, y = rect.y + rect.h * 0.55
      await touchDrag(P, x, y, x - Math.min(150, rect.w * 0.35), y)
      await sleep(900)
      const b = await where(P)
      notes.push(`hall-drag before=${a.character?.x ?? '?'} after=${b.character?.x ?? '?'} moved=${a.character && b.character ? (b.character.x - a.character.x).toFixed(4) : '?'}`)
      await shot('hall-after-drag')
    })

    await step('settings', async () => {
      await resetHall(P)
      await P.page.evaluate(() => { window.__tmHud = 'settings' })
      if (!await waitFor(P, /TM_HUD panel opened/, 6000)) throw new Error('settings did not open')
      await sleep(700)
      await shot('settings')
      // The next group reloads the hall, so the panel can stay open here.
    })

    await step('chat-open', async () => {
      await resetHall(P)
      await P.page.evaluate(() => { window.__tmChat = 'open' })
      if (!await waitFor(P, /TM_CHAT open/, 8000)) throw new Error('chat did not open')
      await sleep(800)
      await shot('chat-open')
      await P.page.evaluate(() => { window.__tmChat = 'close' })
      await sleep(600)
    })

    await step('account-welcome', async () => {
      await resetHall(P)
      await P.page.evaluate(() => { window.__tmHud = 'account' })
      if (!await waitFor(P, /TM_SHEET open account/, 8000)) throw new Error('account card did not open')
      if (!await waitFor(P, /TM_SHEET account welcome/, 8000)) throw new Error('account card not on welcome')
      await sleep(900)
      await shot('account-welcome')
    })
    await step('account-email', async () => {
      const signin = await findStop(P, 'sign_in')
      if (!signin) throw new Error('no sign_in stop')
      await tapRect(P, signin)
      if (!await waitFor(P, /TM_SHEET account signin/, 8000)) throw new Error('sign-in email view did not open')
      await sleep(800)
      await shot('account-email')
    })
    await step('account-code', async () => {
      const input = P.page.locator('#tm-sheet-email').first()
      if (await input.count()) await input.fill('visitor@example.test')
      else {
        const f = last(P.lines, /^TM_SHEET field email ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/)
        if (!f) throw new Error('no email field')
        await tapRect(P, { x: num(f, 1), y: num(f, 2), w: num(f, 3), h: num(f, 4) })
        await P.page.keyboard.type('visitor@example.test')
      }
      await sleep(200)
      const submit = await findStop(P, 'submit')
      if (submit) await tapRect(P, submit)
      else { await P.page.keyboard.press('Enter') }
      if (!await waitFor(P, /TM_SHEET account code/, 10000)) throw new Error('code view did not open')
      await sleep(700)
      await shot('account-code')
      await esc(P)
      await sleep(600)
    })

    await step('bug-report', async () => {
      await resetHall(P)
      await P.page.evaluate(() => { window.__tmHud = 'settings' })
      if (!await waitFor(P, /TM_HUD panel opened/, 6000)) throw new Error('settings did not open for bug row')
      const row = await focusStop(P, 'bug')
      if (!row) throw new Error('no bug focus stop')
      const hit = await tapRect(P, row)
      if (!await waitFor(P, /TM_SHEET open bug/, 8000)) {
        notes.push(`bug-after tap=${JSON.stringify({ x: hit.x, y: hit.y })} ${P.lines.filter((l) => /^TM_(HUD|SHEET)/.test(l)).slice(-5).join(' | ')}`)
        throw new Error('bug card did not open')
      }
      await sleep(900)
      await shot('bug-report')
      await esc(P)
      await sleep(600)
    })

    await step('painting-viewer', async () => {
      await resetHall(P)
      // Stand clear of the painting: the upright camera zooms the bunny large enough to sit under a
      // tap at the painting's own x.
      await gotoX(P, 10.5)
      const rect = (await screenInfo(P)).canvas
      const at = worldToScreen(rect, 11.8908, 2.326, cameraOf(P))
      await touchTap(P, at.x, at.y)
      let opened = !!(await waitFor(P, /TM_VIEWER show/, 8000))
      if (!opened) {
        notes.push(`viewer-miss camera=${cameraOf(P)} at=${JSON.stringify(at)} canvas=${JSON.stringify(rect)}`)
        await P.page.mouse.move(at.x, at.y); await P.page.mouse.down(); await frames(P, 3); await sleep(80); await P.page.mouse.up()
        opened = !!(await waitFor(P, /TM_VIEWER show/, 8000))
      }
      if (!opened) throw new Error('viewer did not open')
      await sleep(1400)
      await shot('painting-viewer')
      await esc(P)
      await sleep(700)
    })

    await step('guestbook', async () => {
      await resetHall(P)
      const { at } = await where(P)
      if (!at.b1) throw new Error('no guest-board target')
      await gotoX(P, at.b1.x)
      const rect = (await screenInfo(P)).canvas
      const p = worldToScreen(rect, at.b1.x, at.b1.y + at.b1.h * 0.3, cameraOf(P))
      await touchTap(P, p.x, p.y)
      if (!await waitFor(P, /TM_GB open/, 10000)) {
        notes.push(`guestbook-miss at=${JSON.stringify(p)} target b1=${JSON.stringify(at.b1)} camera=${cameraOf(P)}`)
        throw new Error('guest board did not open')
      }
      await sleep(1000)
      await shot('guestbook')
      const xb = last(P.lines, /TM_GB xbtn ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
      const mark = P.lines.length
      if (xb) {
        const pt = await layoutPoint(P, { x: +xb[1], y: +xb[2], w: +xb[3], h: +xb[4] })
        await touchTap(P, pt.x, pt.y)
      }
      const closed = xb && await waitSince(P, mark, /^TM_GB close$/, 3000)
      notes.push(`guestbook-close ${closed ? 'ok' : 'MISS'} xbtn=${xb ? xb[0] : 'none'}`)
      if (!closed) await esc(P)
      await sleep(700)
    })

    await step('minigame', async () => {
      await resetHall(P)
      const { at } = await where(P)
      if (!at.b3) throw new Error('no computer sit-area target')
      // Stand at the sit area's centre: the desktop is its u 0.6-0.8, so the tap is to the right of
      // the character, not under it.
      await gotoX(P, at.b3.x)
      const rect = (await screenInfo(P)).canvas
      const wx = (at.b3.x - at.b3.w / 2) + at.b3.w * 0.7
      const wy = (at.b3.y - at.b3.h / 2) + at.b3.h * 0.5
      const p = worldToScreen(rect, wx, wy, cameraOf(P))
      await touchTap(P, p.x, p.y)
      if (!await waitFor(P, /TM_MG desktop /, 12000)) {
        notes.push(`minigame-miss at=${JSON.stringify(p)} b3=${JSON.stringify(at.b3)} camera=${cameraOf(P)}`)
        throw new Error('computer did not open')
      }
      await sleep(900)
      await shot('minigame-desktop')
      // The desktop's app rows are focus stops ("2-color"); use the drawn rect from TM_FOCUS.
      const app = await focusRect(P, (id) => id.endsWith('-color'))
      if (app) {
        await tapRect(P, app)
        if (await waitFor(P, /TM_MG color /, 10000)) { await sleep(900); await shot('minigame-color') }
        else throw new Error('Color Recall did not open')
      } else throw new Error('no color app focus stop')
      await esc(P); await sleep(500); await esc(P)
      await waitFor(P, /TM_MINIGAME close/, 5000)
      await sleep(700)
    })

    await step('pond', async () => {
      await resetHall(P)
      await gotoX(P, 0)
      await P.page.evaluate(() => { window.__tmRoom = 'pond' })
      if (!await waitFor(P, /TM_POND ready/, 40000)) throw new Error('pond did not load')
      await waitFor(P, /TM_PANEL special ready/, 12000)
      await P.page.evaluate(() => { window.__tmPond = '0 0.1' })
      await settlePond(P); await sleep(600)
      if (!await openPanel(P, 'bounties', 'rules')) throw new Error('rules did not open')
      await settlePond(P); await sleep(500)
      await shot('pond-rules'); await closePanel(P)
      if (!await openPanel(P, 'fishmonger')) throw new Error('bait shop did not open')
      await settlePond(P); await sleep(500); await shot('bait-shop'); await closePanel(P)
      if (!await openPanel(P, 'fishdex')) throw new Error('journal did not open')
      await settlePond(P); await sleep(500); await shot('fish-journal'); await closePanel(P)
      if (!await openFishing(P)) throw new Error('fishing did not open')
      await sleep(1400); await shot('fishing-ready')
      if (!await forceWaiting(P)) throw new Error('fishing waiting state did not take')
      await shot('fishing-waiting')
      await P.page.evaluate(() => { window.__tmFishClose = '1' })
      await waitFor(P, /TM_FISH closed|TM_POND fishing closed/, 8000)
      await sleep(600)
    })

    await step('personal-room', async () => {
      await resetHall(P)
      await P.page.evaluate(() => { window.__tmRoom = 'personal:r-scale' })
      if (!await waitFor(P, /TM_DECOR idle decorate=/, 30000)) throw new Error('personal room did not load')
      await sleep(1800)
      await shot('personal-room')
    })
    await step('room-decorate', async () => {
      const m = last(P.lines, /TM_DECOR idle decorate=([-\d.]+),([-\d.]+) ([-\d.]+),([-\d.]+)/)
      if (!m) throw new Error('no decorate button rect')
      await tapRect(P, { x: num(m, 1), y: num(m, 2), w: num(m, 3), h: num(m, 4) })
      if (!await waitFor(P, /TM_DECOR edit/, 8000)) throw new Error('decorate drawer did not open')
      await sleep(1400)
      await shot('room-decorate')
      await esc(P)
      await sleep(700)
    })

    await step('atelier-entrance', async () => {
      await resetHall(P)
      await P.page.evaluate(() => { window.__tmRoom = 'atelier' })
      if (!await waitFor(P, /TM_ATELIER loaded/, 25000)) throw new Error('atelier did not load')
      await sleep(1600)
      await shot('atelier-entrance')
    })

    await step('studio', async () => {
      await P.page.goto(`${base}/museum/studio?tm=1&nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      if (!await waitFor(P, /TM_STUDIO view overview/, 60000)) throw new Error('studio did not load')
      await sleep(1600)
      await shot('studio')
      // The section pills scroll sideways: drag them left, then the last pill must take a tap.
      const W = size.w
      if (size.w > size.h) return // sideways, tablets and computers show a sidebar, not the scroller
      for (let i = 0; i < 3; i++) await touchDrag(P, W - 30, 66, 30, 66)
      await shot('studio-nav')
      const mark = P.lines.length
      await touchTap(P, W - 50, 66)
      const v = await waitSince(P, mark, /TM_STUDIO view \S+ section (\S+)/, 4000)
      notes.push(`studio-nav ${v && v[1] !== 'overview' ? 'ok' : 'MISS'} section=${v ? v[1] : 'none'}`)
    })
  } catch (e) {
    notes.push('fatal: ' + String(e && e.message || e))
    if (P) await P.page.screenshot({ path: join(dir, '0-error-fatal.png'), type: 'png' }).catch(() => {})
  } finally {
    if (P) await P.ctx.close()
  }
  return { size: size.label, captures, notes }
}

// --- main -------------------------------------------------------------------------------------------

const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const all = []
try {
  for (const size of SIZES) {
    const r = await runSize(browser, size)
    all.push(r)
    console.log(`SIZE ${size.label} captures=${r.captures.length} ${r.notes.filter((n) => /fatal|did not|no /.test(n)).length ? 'NOTES ' + r.notes.slice(-4).join(' | ') : 'ok'}`)
  }
} finally {
  await browser.close()
  server.close()
}
const flat = all.flatMap((r) => r.captures.map((c) => ({ ...c, size: r.size })))
const missing = SCREENS.flatMap((s) => SIZES.filter((z) => !flat.some((c) => c.size === z.label && c.screen === s)).map((z) => `${z.label}/${s}`))
const drags = all.flatMap((r) => r.notes.filter((n) => n.startsWith('hall-drag')))
await writeFile(join(outRoot, 'report.json'), JSON.stringify({ sizes: SIZES, screens: SCREENS, captures: flat, drags, missing, notes: all.map((r) => ({ size: r.size, notes: r.notes })) }, null, 2), 'utf8')
console.log(`CAPTURES ${flat.length} / ${SCREENS.length * SIZES.length}`)
if (missing.length) {
  console.log(`MISSING ${missing.join(', ')}`)
  process.exitCode = 1
} else {
  console.log(`SUMMARY ok ${flat.length} screenshots, ${drags.length} hall drag tests`)
}
