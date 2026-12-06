// Sidebars round (2026-12-05): the right-bar virtual joystick and the left-bar "get the app" card on a
// sideways phone, plus the checks that matter:
//   - screenshots of the hall, the personal room and the fishing view at every size (contact sheet per
//     size in out/sidebars/<size>/), the owner's 844x280 in Chromium and WebKit;
//   - the joystick walks the character right/left in the hall and the personal room, stops on release,
//     and a touch inside the dead zone does not move it;
//   - multi-touch: holding the joystick while another finger taps the gear opens settings (CDP touch);
//   - a joystick drag never opens anything in the game;
//   - visibility: hidden in fishing, under settings, on the turn-sideways card, on tablets/computers,
//     and the card hidden whenever its bar is narrower than ~110 px;
//   - tablets and computers are pixel-identical (MAE 0-255, <= 3 for animation) to the before build
//     dist/html5-hooks-sb-before.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-sidebars.mjs dist/html5-hooks-sb/TinyMuseums
//   WEBKIT_WS=ws://127.0.0.1:3939/ ... the same command adds the owner-size WebKit run.
//
// CAPTURE=all (default) | sizes | webkit | walk | before. ONLY=label,label filters sizes.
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
let root = process.argv[2] ?? join(app, 'dist/html5-hooks-sb/TinyMuseums')
const beforeRoot = process.env.BEFORE_ROOT ?? join(app, 'dist/html5-hooks-sb-before/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/sidebars')
mkdirSync(outRoot, { recursive: true })
const CAPTURE = process.env.CAPTURE || 'all'
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const WEBKIT_WS = process.env.WEBKIT_WS || ''
const MAX_MAE = 3.0

const SIZES = [
  { label: '844x280', w: 844, h: 280, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true, insets: '47,47,0,21' },
  { label: 'tablet-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
]
const SCENES = ['hall', 'personal-room', 'fishing']
const OWNER = SIZES[0]

// --- fixtures (copied from scripts/lab-phone-desktop.mjs so that lab is unchanged) -------------------
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }
const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const PLACE = (id, kind, ref, zone, x) => ({ id, kind, ref, zone, x })
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-middle', 'prop', 'cubby', 'floor', 0.4),
  PLACE('p-chair', 'prop', 'chair', 'floor', 1.6),
]
const roomState = { member: OWNER_ID, open: true, draft: structuredClone(placements), version: 1, balance: 500 }
const roomView = () => ({ slug: 'r-side', theme: 'cozy', width: 12, ownerName: 'Sidebars Owner', open: true,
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
    if (room === 'r-side') return json(res, 200, { v: 1, doors: [], room: roomView() })
    return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER_ID, email: 'owner@example.test' } })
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
    if (!rm[2] && req.method === 'GET') return json(res, 200, { slug: 'r-side', theme: 'cozy', kind: 'personal',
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

// --- helpers (copied from lab-phone-desktop.mjs) ------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) }
  return null
}
async function waitSince(P, from, re, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    for (let i = from; i < P.lines.length; i++) { const m = re.exec(P.lines[i]); if (m) return m }
    await sleep(80)
  }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } })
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
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape')
  await frames(P, 2); await sleep(700)
}
const layoutScale = (P, rect) => (P.size.phone && !P.size.portrait ? rect.w / 1024 : 1)
const layoutPoint = (P, rect, x, y) => { const s = layoutScale(P, rect); return { x: rect.x + x * s, y: rect.y + y * s } }
async function openFishing(P) {
  P.lines.length = 0
  await P.page.evaluate(() => { window.__tmPond = 'fish 1' })
  const opened = await waitFor(P, /TM_FISH open/, 25000)
  if (!opened) return false
  await waitFor(P, /TM_FISH thumb /, 8000)
  await waitFor(P, /TM_FISH angler /, 8000)
  return true
}
async function makePage(browser, size, tag, engine, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch, reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [], tag, engine }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  const q = `?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`
  await page.goto(`${base}/${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error(`${tag}: game did not start (no TM_HUD screen)`)
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error(`${tag}: no TM_STATS`)
  return P
}
async function sky(P) {
  await waitFor(P, /TM_SWIPE show/, 10000)
  await sleep(5200)
}

// The page-side state of both controls and the bar geometry.
async function sidebarState(P) {
  return P.page.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1) } }
    const c = document.getElementById('canvas')
    const app = document.getElementById('app-container')
    const jb = document.getElementById('tm-joy-base')
    const card = document.getElementById('tm-app-card')
    if (!jb || !card) {
      const a0 = app.getBoundingClientRect()
      return { absent: true, sideways: false, app: box(app), canvas: box(c), insets: { top: 0, right: 0, bottom: 0, left: 0 },
        leftBar: 0, rightBar: 0, cardOn: false, card: null, joyOn: false, joy: null, overlap: false,
        walkable: false, charX: null, joystick: null }
    }
    const s = (window.__tmScreen && window.__tmScreen.insets) || { top: 0, right: 0, bottom: 0, left: 0 }
    const a = app.getBoundingClientRect()
    return {
      sideways: matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 599.98px)').matches,
      app: box(app), canvas: box(c), insets: s,
      leftBar: +(a.left - s.left).toFixed(1), rightBar: +(window.innerWidth - a.right - s.right).toFixed(1),
      cardOn: card.classList.contains('tm-on'), card: card.classList.contains('tm-on') ? box(card) : null,
      joyOn: jb.classList.contains('tm-on'), joy: jb.classList.contains('tm-on') ? box(jb) : null,
      overlap: jb.classList.contains('tm-overlap'),
      walkable: window.__tmWalkable === true,
      charX: window.__tmWalk ? window.__tmWalk.x : null,
      joystick: window.__tmJoystick,
    }
  })
}
async function waitJoy(P, want = true, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const s = await sidebarState(P)
    if (s.joyOn === want) return s
    await sleep(100)
  }
  return sidebarState(P)
}
async function charX(P) {
  const v = await P.page.evaluate(() => (window.__tmWalk ? window.__tmWalk.x : null))
  return typeof v === 'number' ? v : null
}

async function shot(P, dir, name, report) {
  await sleep(350)
  const buf = await P.page.screenshot({ type: 'png' })
  const meta = await sharp(buf).metadata()
  await sharp(buf).toFile(join(dir, name + '.png'))
  const state = await sidebarState(P)
  if (report) report.push({ engine: P.engine, size: P.size.label, screen: name, w: meta.width, h: meta.height, ...state })
  console.log(`SHOT ${P.engine} ${P.size.label} ${name} ${meta.width}x${meta.height} card=${state.cardOn} joy=${state.joyOn} walkable=${state.walkable} leftBar=${state.leftBar} rightBar=${state.rightBar}`)
  return state
}

async function runScenes(P, dir, report) {
  await sky(P)
  await waitJoy(P, P.size.touch && !P.size.portrait && P.size.h <= 600, 5000)
  await shot(P, dir, 'hall', report)
  // The personal room is in the liveupdate rooms pack; entering before its background prefetch has
  // finished is slow enough to miss a 30 s wait, so give the pack a moment (it starts at boot).
  await waitFor(P, /TM_PACK prefetched rooms/, 30000)
  await P.page.evaluate(() => { window.__tmRoom = 'personal:r-side' })
  if (!await waitFor(P, /TM_DECOR idle decorate=/, 45000)) throw new Error('personal room did not load')
  await sleep(1800)
  await waitJoy(P, P.size.touch && P.size.h <= 600, 5000)
  await shot(P, dir, 'personal-room', report)
  await P.page.evaluate(() => { window.__tmRoom = 'hall' })
  const hallMark = P.lines.length
  if (!await waitSince(P, hallMark, /TM_ROOM enter hall/, 15000)) throw new Error('did not return to the hall')
  await sleep(900)
  await P.page.evaluate(() => { window.__tmHook = 'goto:0' })
  await sleep(1200)
  await P.page.evaluate(() => { window.__tmRoom = 'pond' })
  if (!await waitFor(P, /TM_POND ready/, 40000)) throw new Error('pond did not load')
  await waitFor(P, /TM_PANEL special ready/, 12000)
  await P.page.evaluate(() => { window.__tmPond = '0 0.1' })
  await settlePond(P); await sleep(600)
  if (!await openFishing(P)) throw new Error('fishing did not open')
  await sleep(1500)
  await waitJoy(P, false, 3000)
  await shot(P, dir, 'fishing', report)
}

async function makeContactSheet(dir, label, engine) {
  const files = SCENES.concat(['turn-card']).filter((n) => existsSync(join(dir, n + '.png')))
  if (!files.length) return
  const W = 400, gap = 6, top = 22
  const metas = await Promise.all(files.map((n) => sharp(join(dir, n + '.png')).metadata()))
  const cells = await Promise.all(files.map((n, i) => sharp(join(dir, n + '.png'))
    .resize(W, Math.max(40, Math.round(W * metas[i].height / metas[i].width)), { fit: 'fill' }).png().toBuffer()))
  const heights = await Promise.all(cells.map((b) => sharp(b).metadata().then((m) => m.height)))
  const sheetH = top + heights.reduce((a, b) => a + b + gap, 0)
  const bg = Buffer.from(`<svg width="${W + 2 * gap}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="#16120e"/>` +
    `<text x="${gap}" y="15" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="11" font-weight="700">${label} — ${engine} (hall / personal room / fishing)</text>` +
    files.map((n, i) => {
      const y = top + heights.slice(0, i).reduce((a, b) => a + b + gap, 0)
      return `<text x="${gap}" y="${y + 10}" fill="#cbbba6" font-family="system-ui,sans-serif" font-size="9">${n}</text>`
    }).join('') + '</svg>')
  let y = top
  const composites = cells.map((input, i) => { const at = { input, left: gap, top: y }; y += heights[i] + gap; return at })
  await sharp(bg).composite(composites).png().toFile(join(dir, 'contact-sheet.png'))
}

const report = []

async function captureSizes(browser, engine, labels) {
  const wanted = labels || ONLY
  for (const size of SIZES.filter((s) => !wanted || wanted.includes(s.label))) {
    const dir = join(outRoot, engine === 'chromium' ? size.label : `${size.label}-webkit`)
    mkdirSync(dir, { recursive: true })
    let P
    try {
      P = await makePage(browser, size, `${engine}-${size.label}`, engine)
      if (size.portrait) {
        await sleep(1500)
        const state = await shot(P, dir, 'turn-card', report)
        await makeContactSheet(dir, size.label, engine)
        if (state.cardOn || state.joyOn) console.log(`VISIBILITY ${engine} ${size.label} FAIL portrait shows a control`)
        else console.log(`VISIBILITY ${engine} ${size.label} PASS portrait hides both`)
      } else {
        await runScenes(P, dir, report)
        await makeContactSheet(dir, size.label, engine)
      }
      console.log(`SIZE ${engine} ${size.label} done`)
    } catch (e) {
      console.log(`SIZE ${engine} ${size.label} FAIL ${String(e && e.message || e)}`)
      if (P) console.log('  room lines: ' + P.lines.filter((l) => /TM_ROOM|TM_PACK|TM_DECOR|TM_PERSONAL|personal/i.test(l)).slice(-30).join(' | '))
      report.push({ engine, size: size.label, screen: '*', error: String(e && e.message || e) })
    } finally { if (P) await P.ctx.close() }
  }
  await writeFile(join(outRoot, 'report.json'), JSON.stringify(report, null, 2), 'utf8')
}

// --- walking / multi-touch / visibility ---------------------------------------------------------------
function touchPoint(x, y, id = 1) { return { x: Math.round(x), y: Math.round(y), radiusX: 1, radiusY: 1, force: 1, id } }
async function dispatch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
}
async function joyGeom(P) {
  return P.page.evaluate(() => {
    const b = document.getElementById('tm-joy-base')
    const k = document.getElementById('tm-joy-knob')
    const r = b.getBoundingClientRect()
    return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, base: r.width, knob: k.getBoundingClientRect().width,
      travel: r.width / 2 - k.getBoundingClientRect().width / 2 - 2 }
  })
}
// Drag the joystick from its centre to ±travel*fraction and hold. Returns the character x just before
// the finger lifts.
async function joyDrag(P, cdp, fraction, holdMs = 1000) {
  const g = await joyGeom(P)
  const from = touchPoint(g.cx, g.cy)
  const to = touchPoint(g.cx + g.travel * fraction, g.cy)
  await dispatch(cdp, 'touchStart', [from])
  await sleep(50)
  for (let i = 1; i <= 6; i++) {
    const t = i / 6
    await dispatch(cdp, 'touchMove', [touchPoint(g.cx + (to.x - g.cx) * t, g.cy)])
    await sleep(25)
  }
  await sleep(holdMs)
  const x = await charX(P)
  await dispatch(cdp, 'touchEnd', [])
  await sleep(120)
  return x
}

async function runWalk(browser) {
  const rows = []
  let P
  try {
    P = await makePage(browser, OWNER, 'walk', 'chromium')
    await sky(P)
    let s = await waitJoy(P, true, 6000)
    if (!s.joyOn) throw new Error('joystick not shown in the hall')
    const cdp = await P.ctx.newCDPSession(P.page)
    let a = await charX(P)
    let b = await joyDrag(P, cdp, 0.75, 1000)
    let movedRight = a !== null && b !== null && b - a > 0.25
    // release and stop
    await sleep(120); const x1 = await charX(P); await sleep(600); const x2 = await charX(P)
    const stopped = x1 !== null && x2 !== null && Math.abs(x2 - x1) < 0.05
    rows.push({ where: 'hall', check: 'drag right', a, b, delta: b !== null && a !== null ? +(b - a).toFixed(3) : null, pass: movedRight })
    rows.push({ where: 'hall', check: 'release stops', x1, x2, delta: x1 !== null && x2 !== null ? +(x2 - x1).toFixed(3) : null, pass: stopped })
    // hall: left
    a = await charX(P); b = await joyDrag(P, cdp, -0.75, 1000)
    let movedLeft = a !== null && b !== null && a - b > 0.25
    rows.push({ where: 'hall', check: 'drag left', a, b, delta: b !== null && a !== null ? +(b - a).toFixed(3) : null, pass: movedLeft })
    await sleep(600)
    // dead zone: a finger 8% of the travel from centre does not move the character
    const g = await joyGeom(P)
    a = await charX(P)
    await dispatch(cdp, 'touchStart', [touchPoint(g.cx, g.cy)])
    await sleep(50)
    await dispatch(cdp, 'touchMove', [touchPoint(g.cx + g.travel * 0.08, g.cy)])
    await sleep(600)
    b = await charX(P)
    await dispatch(cdp, 'touchEnd', [])
    const dead = a !== null && b !== null && Math.abs(b - a) < 0.02
    rows.push({ where: 'hall', check: 'dead zone', a, b, delta: b !== null && a !== null ? +(b - a).toFixed(3) : null, pass: dead })
    await sleep(600)

    // personal room: right and left
    await P.page.evaluate(() => { window.__tmRoom = 'personal:r-side' })
    if (!await waitFor(P, /TM_DECOR idle decorate=/, 30000)) throw new Error('personal room did not load')
    await sleep(1600)
    s = await waitJoy(P, true, 6000)
    rows.push({ where: 'personal', check: 'joystick shown', joyOn: s.joyOn, pass: s.joyOn })
    a = await charX(P); b = await joyDrag(P, cdp, 0.75, 1000)
    movedRight = a !== null && b !== null && b - a > 0.25
    rows.push({ where: 'personal', check: 'drag right', a, b, delta: b !== null && a !== null ? +(b - a).toFixed(3) : null, pass: movedRight })
    await sleep(600)
    a = await charX(P); b = await joyDrag(P, cdp, -0.75, 1000)
    movedLeft = a !== null && b !== null && a - b > 0.25
    rows.push({ where: 'personal', check: 'drag left', a, b, delta: b !== null && a !== null ? +(b - a).toFixed(3) : null, pass: movedLeft })
    await sleep(600)

    // joystick drag opens nothing
    const from = P.lines.length
    await joyDrag(P, cdp, 0.7, 500)
    await sleep(500)
    const opened = P.lines.slice(from).filter((l) => /TM_HUD panel opened|TM_VIEWER show|TM_CHAT open|TM_TALK |TM_PICK |TM_TAP |TM_PANEL show|TM_FISH open/.test(l))
    rows.push({ where: 'personal', check: 'joystick drag opens nothing', opened: opened.length, pass: opened.length === 0 })

    // multi-touch in the hall: hold the joystick and tap the gear with a second finger
    await P.page.evaluate(() => { window.__tmRoom = 'hall' })
    const backMark = P.lines.length
    if (!await waitSince(P, backMark, /TM_ROOM enter hall/, 20000)) throw new Error('did not return to the hall')
    await sleep(1200)
    s = await waitJoy(P, true, 6000)
    if (!s.joyOn) throw new Error('joystick not shown after returning to the hall')
    const rect = await pageRect(P)
    const gear = last(P.lines, /TM_HUD rect gear ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
    if (!gear) throw new Error('no TM_HUD gear rect')
    const gp = layoutPoint(P, rect, num(gear, 1) + num(gear, 3) / 2, num(gear, 2) + num(gear, 4) / 2)

    // A one-finger CDP tap on the gear proves the coordinate and that CDP touch reaches Defold.
    await dispatch(cdp, 'touchStart', [touchPoint(gp.x, gp.y, 7)])
    await sleep(160)
    await dispatch(cdp, 'touchEnd', [])
    const singleOpen = !!(await waitFor(P, /TM_HUD panel opened/, 5000))
    rows.push({ where: 'hall', check: 'single-finger gear tap opens settings', pass: singleOpen })
    if (singleOpen) {
      s = await waitJoy(P, false, 4000)
      rows.push({ where: 'hall', check: 'single tap settings hides joystick', joyOn: s.joyOn, pass: !s.joyOn })
      // A second gear tap closes the HUD panel; it has no Escape handler.
      await dispatch(cdp, 'touchStart', [touchPoint(gp.x, gp.y, 8)])
      await sleep(160)
      await dispatch(cdp, 'touchEnd', [])
      await waitFor(P, /TM_HUD panel closed/, 5000)
      await sleep(500)
      s = await waitJoy(P, true, 5000)
    }

    // Multi-touch: the first finger holds the joystick while a second taps the gear. The joystick's
    // touch is stopped before Defold, so the gear touch is the engine's first touch and is a real tap.
    const g2 = await joyGeom(P)
    if (!(g2.base > 0)) throw new Error('joystick has no box for multi-touch')
    const p1 = touchPoint(g2.cx, g2.cy, 1)
    const p2 = touchPoint(gp.x, gp.y, 2)
    const p1m = touchPoint(g2.cx + g2.travel * 0.7, g2.cy, 1)
    const x0 = await charX(P)
    await P.page.evaluate(() => {
      window.__touchLog = []
      const rec = (e) => window.__touchLog.push({ type: e.type, target: e.target.id || e.target.tagName,
        changed: Array.from(e.changedTouches || []).map((t) => t.identifier),
        touches: Array.from(e.touches || []).map((t) => t.identifier) })
      for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) window.addEventListener(t, rec, true)
    })
    const multiMark = P.lines.length
    await dispatch(cdp, 'touchStart', [p1])
    await sleep(120)
    await dispatch(cdp, 'touchStart', [p1, p2])
    await sleep(150)
    await dispatch(cdp, 'touchMove', [p1m, p2])
    await sleep(400)
    await dispatch(cdp, 'touchEnd', [p1])
    await sleep(120)
    await dispatch(cdp, 'touchEnd', [])
    const openedSettings = !!(await waitSince(P, multiMark, /TM_HUD panel opened/, 6000))
    const mx1 = await charX(P)
    const movedWhileTap = x0 !== null && mx1 !== null && mx1 - x0 > 0.2
    const touchLog = await P.page.evaluate(() => window.__touchLog)
    rows.push({ where: 'hall', check: 'multi-touch: joystick + gear opens settings',
      pass: openedSettings && movedWhileTap, openedSettings, moved: x0 !== null && mx1 !== null ? +(mx1 - x0).toFixed(3) : null })
    if (!openedSettings) console.log('DIAG multitouch', JSON.stringify(touchLog))
    s = await waitJoy(P, false, 4000)
    rows.push({ where: 'hall', check: 'multi-touch settings hides joystick', joyOn: s.joyOn, pass: !s.joyOn })
    // Tap the gear again with one finger to close the panel, then the joystick comes back.
    const closeMark = P.lines.length
    await dispatch(cdp, 'touchStart', [touchPoint(gp.x, gp.y, 9)])
    await sleep(160)
    await dispatch(cdp, 'touchEnd', [])
    await waitSince(P, closeMark, /TM_HUD panel closed/, 5000)
    await sleep(500)
    s = await waitJoy(P, true, 5000)
    rows.push({ where: 'hall', check: 'joystick returns after settings close', joyOn: s.joyOn, pass: s.joyOn })

    // 844x390: the joystick overlaps the canvas; a touch on it must still be only a joystick touch
    await P.ctx.close(); P = null
    const narrow = SIZES.find((x) => x.label === '844x390')
    P = await makePage(browser, narrow, 'narrow', 'chromium')
    await sky(P)
    s = await waitJoy(P, true, 6000)
    const cdp2 = await P.ctx.newCDPSession(P.page)
    const beforeN = P.lines.length
    await joyDrag(P, cdp2, 0.5, 400)
    await sleep(500)
    const openedN = P.lines.slice(beforeN).filter((l) => /TM_HUD panel opened|TM_VIEWER show|TM_CHAT open|TM_TALK |TM_PICK |TM_TAP |TM_PANEL show|TM_FISH open/.test(l))
    rows.push({ where: '844x390', check: 'overlap joystick drag opens nothing', overlap: s.overlap, joyOn: s.joyOn, opened: openedN.length, pass: s.joyOn && s.overlap && openedN.length === 0 })
  } catch (e) {
    rows.push({ where: 'walk', check: '*', pass: false, error: String(e && e.stack || e) })
  } finally { if (P) await P.ctx.close() }
  return rows
}

// --- before-build pixel comparison --------------------------------------------------------------------
async function gray(file) {
  return (await sharp(file).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true })).data
}
function mae(a, b) {
  let sum = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i])
  return sum / n
}
function beforeDir() { return join(outRoot, 'before') }

async function captureBefore(browser) {
  const old = root
  root = beforeRoot
  try {
    for (const size of SIZES.filter((s) => !s.phone && (!ONLY || ONLY.includes(s.label)))) {
      const dir = join(beforeDir(), size.label)
      mkdirSync(dir, { recursive: true })
      let P
      try {
        P = await makePage(browser, size, `before-${size.label}`, 'chromium')
        await runScenes(P, dir, [])
        console.log(`BEFORE ${size.label} captured`)
      } catch (e) {
        console.log(`BEFORE ${size.label} FAIL ${String(e && e.message || e)}`)
      } finally { if (P) await P.ctx.close() }
    }
  } finally { root = old }
}
async function compareBefore() {
  const rows = []
  for (const size of SIZES.filter((s) => !s.phone)) {
    for (const name of SCENES) {
      const a = join(outRoot, size.label, name + '.png')
      const b = join(beforeDir(), size.label, name + '.png')
      if (!existsSync(a) || !existsSync(b)) { rows.push({ size: size.label, screen: name, pass: false, error: 'missing' }); continue }
      const diff = mae(await gray(a), await gray(b))
      rows.push({ size: size.label, screen: name, mae: +diff.toFixed(3), pass: diff <= MAX_MAE })
      console.log(`BEFORE ${size.label} ${name} MAE ${diff.toFixed(3)} ${diff <= MAX_MAE ? 'PASS' : 'FAIL'}`)
    }
  }
  return rows
}

// --- the canvas still equals the desktop inside the stage --------------------------------------------
// lab-phone-desktop.mjs compares whole pages; the two page controls intentionally live in the beige bars
// outside the stage. This check crops to the canvas on both pages (reduced motion, so animation phase is
// not the difference) and proves the game pixels are still the same layout.
const CANVAS_PHONE = OWNER
const CANVAS_DESKTOP = { label: 'desktop-1808x600', w: 1808, h: 600, dpr: 1.4, touch: false, phone: false }
async function canvasSide(browser, size, side) {
  const dir = join(outRoot, 'canvas')
  mkdirSync(dir, { recursive: true })
  let P
  try {
    P = await makePage(browser, size, 'canvas-' + side, 'chromium', { reducedMotion: true })
    await sky(P)
    const out = {}
    for (const screen of ['hall', 'personal-room']) {
      if (screen === 'personal-room') {
        await waitFor(P, /TM_PACK prefetched rooms/, 30000)
        await P.page.evaluate(() => { window.__tmRoom = 'personal:r-side' })
        if (!await waitFor(P, /TM_DECOR idle decorate=/, 45000)) throw new Error('personal room did not load')
        await sleep(1800)
      }
      await sleep(400)
      const rect = await pageRect(P)
      const file = join(dir, `${side}-${screen}.png`)
      await P.page.screenshot({ path: file, type: 'png' })
      out[screen] = { file, rect }
    }
    return out
  } finally { if (P) await P.ctx.close() }
}
async function cropGray(file, rect, dpr) {
  const left = Math.round(rect.x * dpr), top = Math.round(rect.y * dpr)
  const width = Math.round(rect.w * dpr), height = Math.round(rect.h * dpr)
  // 1/8 scale: the same layout edges, while NPC/sparkle animation averages out (as the existing
  // whole-page acceptance threshold does at full size; here the page controls are cropped away).
  return (await sharp(file).extract({ left, top, width, height }).resize(179, 101, { fit: 'fill' })
    .removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true })).data
}
async function canvasCompare(browser) {
  const rows = []
  const phone = await canvasSide(browser, CANVAS_PHONE, 'phone')
  const desk = await canvasSide(browser, CANVAS_DESKTOP, 'desktop')
  for (const screen of ['hall', 'personal-room']) {
    const diff = mae(await cropGray(phone[screen].file, phone[screen].rect, CANVAS_PHONE.dpr),
      await cropGray(desk[screen].file, desk[screen].rect, CANVAS_DESKTOP.dpr))
    rows.push({ size: '844x280-vs-1808x600', screen, mae: +diff.toFixed(3), pass: diff <= 3.0 })
    console.log(`CANVAS ${screen} MAE ${diff.toFixed(3)} ${diff <= 3.0 ? 'PASS' : 'FAIL'}`)
  }
  return rows
}

// --- main --------------------------------------------------------------------------------------------
async function launch(engine) {
  if (engine === 'webkit') return webkit.connect(WEBKIT_WS)
  return chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
}

const modes = CAPTURE === 'all' ? ['sizes', 'webkit', 'walk', 'before', 'canvas'] : CAPTURE.split(',')
const walkRows = [], beforeRows = [], canvasRows = []
try {
  if (modes.includes('sizes')) {
    const browser = await launch('chromium')
    try { await captureSizes(browser, 'chromium') } finally { await browser.close() }
  }
  if (modes.includes('webkit')) {
    if (!WEBKIT_WS) console.log('WEBKIT skipped: set WEBKIT_WS=ws://127.0.0.1:3939/')
    else {
      const browser = await launch('webkit')
      // The owner size is the one that must be checked in Safari's engine; MORE_WEBKIT=1 adds the rest.
      try { await captureSizes(browser, 'webkit', process.env.MORE_WEBKIT === '1' ? null : (ONLY || [OWNER.label])) } finally { await browser.close() }
    }
  }
  if (modes.includes('walk')) {
    const browser = await launch('chromium')
    try { walkRows.push(...await runWalk(browser)) } finally { await browser.close() }
  }
  if (modes.includes('canvas')) {
    const browser = await launch('chromium')
    try { canvasRows.push(...await canvasCompare(browser)) } finally { await browser.close() }
  }
  if (modes.includes('before')) {
    if (!existsSync(beforeRoot)) console.log(`BEFORE skipped: no ${beforeRoot}`)
    else {
      const browser = await launch('chromium')
      try { await captureBefore(browser) } finally { await browser.close() }
      beforeRows.push(...await compareBefore())
    }
  }
} finally {
  server.close()
}

// --- report -------------------------------------------------------------------------------------------
const visRows = report.filter((r) => r.screen !== '*')
const failures = []
for (const r of report) {
  if (r.error) failures.push(`${r.engine} ${r.size} ${r.screen}: ${r.error}`)
  if (r.size === '390x844-upright' && r.screen === 'turn-card' && (r.cardOn || r.joyOn)) failures.push('portrait shows a control')
  if (r.screen === 'hall' || r.screen === 'personal-room') {
    const expectJoy = !!r.sideways && r.size !== '390x844-upright'
    if (r.screen === 'hall' && expectJoy && !r.joyOn) failures.push(`${r.engine} ${r.size} ${r.screen}: joystick missing`)
    if (r.screen === 'personal-room' && expectJoy && !r.joyOn) failures.push(`${r.engine} ${r.size} ${r.screen}: joystick missing`)
  }
  if (r.screen === 'fishing' && r.joyOn) failures.push(`${r.engine} ${r.size} fishing: joystick visible`)
  if (r.size === '844x280' && r.screen === 'hall' && r.engine === 'chromium' && !r.cardOn) failures.push('844x280 hall: app card missing')
  if (r.size === '844x390' && r.cardOn) failures.push('844x390: app card visible on a narrow bar')
  if ((r.size.startsWith('tablet') || r.size.startsWith('desktop')) && (r.cardOn || r.joyOn)) failures.push(`${r.size}: a control is visible`)
}
for (const r of walkRows) if (!r.pass) failures.push(`walk ${r.where} ${r.check}: ${JSON.stringify(r)}`)
for (const r of beforeRows) if (!r.pass) failures.push(`before ${r.size} ${r.screen}: ${r.error || 'MAE ' + r.mae}`)
for (const r of canvasRows) if (!r.pass) failures.push(`canvas ${r.screen}: MAE ${r.mae}`)

const lines = ['=== sidebars: screenshots and page controls ===',
  'engine\tsize\tscreen\tcanvas\tleftBar\trightBar\tcard\tjoystick\twalkable',
  ...visRows.map((r) => `${r.engine}\t${r.size}\t${r.screen}\t${r.canvas ? `${r.canvas.w}x${r.canvas.h}` : '-'}\t${r.leftBar}\t${r.rightBar}\t${r.cardOn ? 'on' : 'off'}\t${r.joyOn ? 'on' : 'off'}\t${r.walkable ? 'yes' : 'no'}`),
  '', '=== walking / multi-touch / visibility ===',
  'where\tcheck\tvalues\tresult',
  ...walkRows.map((r) => `${r.where}\t${r.check}\t${JSON.stringify(r)}\t${r.pass ? 'PASS' : 'FAIL'}`),
  '', '=== phone canvas vs desktop canvas (reduced motion, cropped to the stage, 1/8 scale, threshold 3) ===',
  'size\tscreen\tMAE\tresult',
  ...canvasRows.map((r) => `${r.size}\t${r.screen}\t${r.mae}\t${r.pass ? 'PASS' : 'FAIL'}`),
  '', '=== tablets/computers vs the before build (MAE/255, threshold ' + MAX_MAE + ') ===',
  'size\tscreen\tMAE\tresult',
  ...beforeRows.map((r) => `${r.size}\t${r.screen}\t${r.mae ?? '-'}\t${r.pass ? 'PASS' : 'FAIL'}`),
  '', `failures: ${failures.length}`,
  ...failures.map((f) => 'FAIL ' + f)]
const text = lines.join('\n')
console.log('\n' + text)
await writeFile(join(outRoot, 'report.txt'), text, 'utf8')
await writeFile(join(outRoot, 'report.json'), JSON.stringify({ shots: visRows, walk: walkRows, before: beforeRows, canvas: canvasRows, failures }, null, 2), 'utf8')
if (failures.length) process.exitCode = 1
