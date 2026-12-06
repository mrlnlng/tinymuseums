// Scratch diagnostic: owner size, enter the atelier through the hall door, read the joystick state.
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-pc-before/TinyMuseums')
const WEBKIT_WS = process.env.WEBKIT_WS || ''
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
const placements = [PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0), PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0), PLACE('p-middle', 'prop', 'cubby', 'floor', 0.4)]
const roomState = { member: OWNER_ID, open: true, draft: structuredClone(placements), version: 1, balance: 500 }
const roomView = () => ({ slug: 'r-side', theme: 'cozy', width: 12, ownerName: 'Sidebar Owner', open: true, canEdit: true, placements: structuredClone(roomState.draft), dust: [] })
let ticket = null, castAt = 0
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  if (path === '/api/bootstrap') {
    if (query.get('room') === 'r-side') return json(res, 200, { v: 1, doors: [], room: roomView() })
    return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER_ID, email: 'owner@example.test' } })
  if (path === '/api/me/slots' || path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: 500, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) return json(res, 200, { slug: 'r-side', theme: 'cozy', kind: 'personal', published: roomView().placements, canEdit: true, open: true, draft: roomState.draft, draftVersion: 1, dust: [] })
  if (path === '/api/atelier/keeps' || path === '/api/atelier') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path === '/api/pond/special') return json(res, 200, GUEST_SPECIAL)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', null))
  if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
  if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
  if (path === '/api/pond/dex') return json(res, 200, GUEST_DEX)
  if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
  if (path === '/api/pond/cast') { ticket = 't-' + Date.now(); castAt = Date.now(); return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: GUEST_STATE }) }
  if (path === '/api/pond/reel') {
    const body = await new Promise((ok) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => ok(Buffer.concat(c))) })
    const parsed = (() => { try { return JSON.parse(body.toString() || 'null') } catch { return null } })()
    if (!parsed || parsed.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1200) return json(res, 400, { error: 'too_soon' })
    ticket = null
    return json(res, 200, { catch: { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, stamps: 1, breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true }, treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: GUEST_STATE })
  }
  if (path.startsWith('/api/pond/')) return json(res, 404, { error: 'not_found' })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(decodeURIComponent(artist[1])); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  if (path.startsWith('/api/studio/')) return json(res, 200, {})
  const file = pieceMap[path] ?? (path.startsWith('/pieces/') ? pieceFile(path) : null) ?? join(root, path)
  try { const body = await readFile(file); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body) } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) } return null }
const frames = (P, n) => P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function state(P) { return P.page.evaluate(() => ({ walkable: window.__tmWalkable, at: window.__tmWalkableAt, now: performance.now(), joy: !!document.getElementById('tm-joy-base')?.classList.contains('tm-on'), joyStyle: getComputedStyle(document.getElementById('tm-joy-base')).display, canvas: (() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })(), walk: window.__tmWalk })) }


// ---------------------------------------------------------------------------------------------
// Helpers
const OWNER = { label: '844x280', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21' }
const MID = { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, insets: '47,47,0,21' }
const rows = []
function add(where, check, pass, extra = {}) {
  rows.push({ where, check, pass: !!pass, ...extra })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${where} ${check} ${JSON.stringify(extra)}`)
}
async function makePage(browser, size, engine, tag) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [], engine, tag }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  await page.goto(`${base}/?tm=1&nodebug=1&insets=${size.insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await waitFor(P, /TM_HUD screen /, 45000)
  await waitFor(P, /TM_STATS /, 60000)
  return P
}
async function pageState(P) {
  return P.page.evaluate(() => {
    const b = document.getElementById('tm-joy-base')
    const a = document.getElementById('app-container').getBoundingClientRect()
    const c = document.getElementById('canvas').getBoundingClientRect()
    return {
      joy: !!b && b.classList.contains('tm-on'), card: !!document.getElementById('tm-app-card')?.classList.contains('tm-on'),
      walkable: window.__tmWalkable === true, walk: window.__tmWalk || null,
      joyState: window.__tmJoystick || null, seq: window.__tmJumpSeq | 0,
      screen: window.__tmScreen ? { viewer: window.__tmScreen.viewer === true, cssW: window.__tmScreen.cssW, cssH: window.__tmScreen.cssH } : null,
      app: { x: a.x, y: a.y, w: a.width, h: a.height }, canvas: { x: c.x, y: c.y, w: c.width, h: c.height },
    }
  })
}
async function waitJoy(P, want = true, ms = 5000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const s = await pageState(P); if (s.joy === want) return s; await sleep(100) }
  return pageState(P)
}
async function waitWalk(P, from, re, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) { for (let i = from; i < P.lines.length; i++) { const m = re.exec(P.lines[i]); if (m) return m } await sleep(80) }
  return null
}
function camOf(P) { const m = last(P.lines, /TM_STATS .*camera=([\d.-]+)/); return m ? num(m, 1) : 0 }
function worldToScreen(rect, wx, wy, camX) {
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: rect.x + rect.w / 2 + (wx - camX) * rect.h / fh, y: rect.y + rect.h / 2 - (wy - camY) * rect.h / fh }
}
async function touchDown(cdp, x, y, id = 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(x), y: Math.round(y), radiusX: 1, radiusY: 1, force: 1, id }] }) }
async function touchMoveTo(cdp, x, y, id = 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(x), y: Math.round(y), radiusX: 1, radiusY: 1, force: 1, id }] }) }
async function touchUp(cdp) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
async function joyGeom(P) {
  return P.page.evaluate(() => {
    const b = document.getElementById('tm-joy-base'), k = document.getElementById('tm-joy-knob')
    const r = b.getBoundingClientRect(), kr = k.getBoundingClientRect()
    return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, base: r.width, travel: r.width / 2 - kr.width / 2 - 2 }
  })
}
// Hold the joystick at `fraction` of its travel for holdMs (CDP multi-touch on Chromium, a mouse drag in
// WebKit). Returns the character x at the end of the hold.
async function joyHold(P, cdp, fraction, holdMs = 900) {
  const g = await joyGeom(P)
  if (cdp) {
    await touchDown(cdp, g.cx, g.cy)
    await sleep(50)
    for (let i = 1; i <= 6; i++) { await touchMoveTo(cdp, g.cx + g.travel * fraction * i / 6, g.cy); await sleep(25) }
    await sleep(holdMs)
    const s = await pageState(P)
    await touchUp(cdp); await sleep(150)
    return s
  }
  await P.page.mouse.move(g.cx, g.cy); await P.page.mouse.down(); await sleep(60)
  for (let i = 1; i <= 6; i++) { await P.page.mouse.move(g.cx + g.travel * fraction * i / 6, g.cy); await sleep(25) }
  await sleep(holdMs)
  const s = await pageState(P)
  await P.page.mouse.up(); await sleep(150)
  return s
}
async function tapTouch(P, cdp, x, y, id = 1) {
  if (cdp) { await touchDown(cdp, x, y, id); await sleep(120); await touchUp(cdp) }
  else {
    // WebKit: the engine handles a mouse press exactly as a touch; a mouse tap is the reliable path.
    await P.page.mouse.move(x, y); await P.page.mouse.down(); await frames(P, 3); await sleep(80)
    await P.page.mouse.up(); await frames(P, 2)
  }
  await sleep(350)
}
async function esc(P) { await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape'); await frames(P, 2); await sleep(700) }
// A point in the canvas that is not one of the published button rects.
async function emptyCanvasPoint(P) {
  return P.page.evaluate(() => {
    const c = document.getElementById('canvas').getBoundingClientRect()
    const st = window.__tmScreen, lay = window.__tmLayout || { w: st.cssW, h: st.cssH }
    const list = window.__tmButtons || []
    const inside = (x, y) => {
      const lx = (x - c.left) * lay.w / c.width, ly = (y - c.top) * lay.h / c.height
      for (let i = 0; i + 3 < list.length; i += 4) if (lx >= list[i] && lx <= list[i] + list[i + 2] && ly >= list[i + 1] && ly <= list[i + 1] + list[i + 3]) return true
      return false
    }
    const samples = [[0.5, 0.2], [0.5, 0.4], [0.35, 0.3], [0.65, 0.3], [0.5, 0.7], [0.25, 0.6], [0.75, 0.6]]
    for (const [fx, fy] of samples) {
      const x = c.left + c.width * fx, y = c.top + c.height * fy
      if (!inside(x, y)) return { x, y }
    }
    return { x: c.left + c.width / 2, y: c.top + c.height / 2 }
  })
}
async function openViewer(P, cdp) {
  await P.page.evaluate(() => { window.__tmHook = 'goto:11.8908' }); await sleep(1800)
  const rect = (await pageState(P)).canvas
  const at = worldToScreen(rect, 11.8908, 2.326, camOf(P))
  const from = P.lines.length
  await tapTouch(P, cdp, at.x, at.y)
  return !!(await waitWalk(P, from, /TM_VIEWER show /, 12000))
}
async function gearPoint(P) {
  const g = last(P.lines, /TM_HUD rect gear ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
  if (!g) return null
  const s = await pageState(P)
  const lay = await P.page.evaluate(() => window.__tmLayout || null)
  return { x: s.canvas.x + (num(g, 1) + num(g, 3) / 2) * s.canvas.w / lay.w,
    y: s.canvas.y + (num(g, 2) + num(g, 4) / 2) * s.canvas.h / lay.h }
}
async function walkScene(P, cdp, where, prefix) {
  let s = await waitJoy(P, true, 6000)
  add(where, 'joystick shown', s.joy, { walkable: s.walkable })
  const x0 = s.walk ? s.walk.x : null
  s = await joyHold(P, cdp, 0.75, 800)
  const x1 = s.walk ? s.walk.x : null
  add(where, 'joystick walks right', x0 != null && x1 != null && x1 - x0 > 0.2, { x0, x1, delta: x1 != null && x0 != null ? +(x1 - x0).toFixed(3) : null })
  await sleep(900)
  const s2 = await pageState(P)
  add(where, 'release stops', s2.walk && s.walk && Math.abs(s2.walk.x - s.walk.x) < 0.35, { x0: s.walk && s.walk.x, x1: s2.walk && s2.walk.x })
}
async function pondWalk(P, cdp, where) {
  let s = await waitJoy(P, true, 6000)
  await waitFor(P, /TM_POND at /, 5000)
  add(where, 'joystick shown', s.joy, { walkable: s.walkable })
  const a = last(P.lines, /TM_POND at ([\d.-]+)/)
  await joyHold(P, cdp, 0.75, 1200)
  await sleep(600)
  const b = last(P.lines, /TM_POND at ([\d.-]+)/)
  add(where, 'joystick walks right', !!a && !!b && num(b, 1) - num(a, 1) > 0.2, { from: a && num(a, 1), to: b && num(b, 1) })
}
async function enterHall(P) {
  await P.page.evaluate(() => { window.__tmRoom = 'hall' })
  const from = P.lines.length
  await waitWalk(P, from, /TM_ROOM enter hall/, 20000)
  await sleep(1400)
}
async function walkTo(P, x, slack = 0.25) {
  for (let i = 0; i < 40; i++) {
    const c = camOf(P)
    if (Math.abs(c - x) <= slack) return c
    const key = c < x ? 'ArrowRight' : 'ArrowLeft'
    await P.page.keyboard.down(key); await sleep(Math.min(700, 200 + Math.abs(c - x) * 90)); await P.page.keyboard.up(key); await sleep(350)
  }
  return camOf(P)
}
async function atelierViaDoor(P, cdp) {
  await enterHall(P)
  const rect = (await pageState(P)).canvas
  const c = await walkTo(P, -3.2, 0.4)
  const at = worldToScreen(rect, -3.6, 1.2, c)
  const from = P.lines.length
  await tapTouch(P, cdp, at.x, at.y)
  const entered = !!(await waitWalk(P, from, /TM_ROOM enter atelier/, 15000))
  await sleep(1600)
  return entered
}
async function pondViaDoor(P, cdp) {
  await enterHall(P)
  const rect = (await pageState(P)).canvas
  const c = await walkTo(P, 16.9, 0.5)
  const at = worldToScreen(rect, 17.3, 0.16, c)
  const from = P.lines.length
  await tapTouch(P, cdp, at.x, at.y)
  const room = !!(await waitWalk(P, from, /TM_ROOM enter pond/, 20000))
  const ready = room && !!(await waitWalk(P, from, /TM_POND ready/, 40000))
  if (!ready) console.log('POND ENTER DIAG', JSON.stringify({ cam: c, at, room, ready,
    lines: P.lines.filter((l) => /TM_ROOM|TM_DOOR|TM_PASSAGE|TM_POND ready/.test(l)).slice(-12) }))
  return ready
}
async function openSettings(P, cdp) {
  const gp = await gearPoint(P); if (!gp) return false
  const from = P.lines.length
  await tapTouch(P, cdp, gp.x, gp.y, 7)
  return !!(await waitWalk(P, from, /TM_HUD panel opened/, 5000))
}
async function closeSettings(P, cdp) {
  const gp = await gearPoint(P); if (!gp) return false
  const from = P.lines.length
  await tapTouch(P, cdp, gp.x, gp.y, 8)
  return !!(await waitWalk(P, from, /TM_HUD panel closed/, 5000))
}
async function closeFishing(P) {
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmFishClose = '1' })
  return !!(await waitWalk(P, from, /TM_FISH closed/, 10000)) && !!(await waitWalk(P, from, /TM_POND fishing closed/, 10000))
}

// ---------------------------------------------------------------------------------------------
async function runEngine(engine) {
  const browser = engine === 'webkit' ? await webkit.connect(WEBKIT_WS) : await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try {
    // ---- 1. joystick + walking + tap-to-jump, owner size ------------------------------------
    let P = await makePage(browser, OWNER, engine, 'owner')
    const cdp = engine === 'chromium' ? await P.ctx.newCDPSession(P.page) : null
    await waitFor(P, /TM_SWIPE show/, 10000); await sleep(5200)
    await walkScene(P, cdp, 'hall', engine)
    // Tap-to-jump: hold right, tap an empty scene point with a second finger.
    if (cdp) {
      const g = await joyGeom(P)
      const p = await emptyCanvasPoint(P)
      await touchDown(cdp, g.cx, g.cy); await sleep(60)
      for (let i = 1; i <= 5; i++) { await touchMoveTo(cdp, g.cx + g.travel * 0.7 * i / 5, g.cy); await sleep(25) }
      await sleep(350)
      const before = await pageState(P); const mark = P.lines.length
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: Math.round(g.cx), y: Math.round(g.cy), radiusX: 1, radiusY: 1, force: 1, id: 1 },
        { x: Math.round(p.x), y: Math.round(p.y), radiusX: 1, radiusY: 1, force: 1, id: 2 }] })
      await sleep(60)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
        { x: Math.round(g.cx + g.travel * 0.7), y: Math.round(g.cy), radiusX: 1, radiusY: 1, force: 1, id: 1 },
        { x: Math.round(p.x), y: Math.round(p.y), radiusX: 1, radiusY: 1, force: 1, id: 2 }] })
      let maxY = 0
      for (let i = 0; i < 18; i++) { await sleep(45); const s = await pageState(P); maxY = Math.max(maxY, s.walk ? s.walk.y : 0) }
      await touchUp(cdp); await sleep(500)
      const after = await pageState(P)
      const opened = P.lines.slice(mark).filter((l) => /TM_TAP|TM_VIEWER show|TM_HUD panel opened|TM_DOOR .* enter|TM_PICK|TM_TALK|TM_CHAT open/.test(l))
      add('hall', 'hold joystick + scene tap jumps', after.seq > before.seq && maxY > 0.15, { seq0: before.seq, seq1: after.seq, maxY: +maxY.toFixed(3) })
      add('hall', 'jump tap is not a scene tap', opened.length === 0, { opened })
      add('hall', 'jump tap keeps moving', after.walk && before.walk && after.walk.x > before.walk.x, { x0: before.walk?.x, x1: after.walk?.x })
      // beige bar
      const bmark = P.lines.length
      const g2 = await joyGeom(P)
      await touchDown(cdp, g2.cx, g2.cy); await sleep(60); await touchMoveTo(cdp, g2.cx + g2.travel * 0.7, g2.cy); await sleep(300)
      const s0 = await pageState(P)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: Math.round(g2.cx), y: Math.round(g2.cy), radiusX: 1, radiusY: 1, force: 1, id: 1 },
        { x: 40, y: 140, radiusX: 1, radiusY: 1, force: 1, id: 2 }] })
      await sleep(60)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
        { x: Math.round(g2.cx + g2.travel * 0.7), y: Math.round(g2.cy), radiusX: 1, radiusY: 1, force: 1, id: 1 },
        { x: 40, y: 140, radiusX: 1, radiusY: 1, force: 1, id: 2 }] })
      let by = 0
      for (let i = 0; i < 16; i++) { await sleep(45); const s = await pageState(P); by = Math.max(by, s.walk ? s.walk.y : 0) }
      await touchUp(cdp); await sleep(400)
      const s1 = await pageState(P)
      add('hall', 'beige bar tap jumps', s1.seq > s0.seq && by > 0.15, { seq0: s0.seq, seq1: s1.seq, maxY: +by.toFixed(3) })
      // gear while holding: settings opens, no jump; then hidden; close, returns
      const g3 = await joyGeom(P); const gp = await gearPoint(P)
      await touchDown(cdp, g3.cx, g3.cy); await sleep(60); await touchMoveTo(cdp, g3.cx + g3.travel * 0.6, g3.cy); await sleep(300)
      const s2 = await pageState(P); const gmark = P.lines.length
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: Math.round(g3.cx), y: Math.round(g3.cy), radiusX: 1, radiusY: 1, force: 1, id: 1 },
        { x: Math.round(gp.x), y: Math.round(gp.y), radiusX: 1, radiusY: 1, force: 1, id: 2 }] })
      await sleep(60)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
        { x: Math.round(g3.cx + g3.travel * 0.6), y: Math.round(g3.cy), radiusX: 1, radiusY: 1, force: 1, id: 1 },
        { x: Math.round(gp.x), y: Math.round(gp.y), radiusX: 1, radiusY: 1, force: 1, id: 2 }] })
      let jy = 0
      for (let i = 0; i < 8; i++) { await sleep(50); const s = await pageState(P); jy = Math.max(jy, s.walk ? s.walk.y : 0) }
      await touchUp(cdp)
      const openedSettings = !!(await waitWalk(P, gmark, /TM_HUD panel opened/, 5000))
      await sleep(300)
      const s3 = await pageState(P)
      add('hall', 'gear while holding opens settings', openedSettings)
      add('hall', 'gear while holding does not jump', s3.seq === s2.seq && jy < 0.05, { seq0: s2.seq, seq1: s3.seq, maxY: +jy.toFixed(3) })
      add('hall', 'settings hides joystick', openedSettings && !(await waitJoy(P, false, 4000)).joy)
      if (await closeSettings(P, cdp)) add('hall', 'joystick returns after settings', (await waitJoy(P, true, 5000)).joy)
      else add('hall', 'joystick returns after settings', false, { error: 'settings did not close' })
      // without the joystick, a scene tap behaves as before: the gear opens settings
      const plain = await openSettings(P, cdp)
      add('hall', 'tap without joystick still a button', plain)
      if (plain) { await closeSettings(P, cdp); await waitJoy(P, true, 4000) }
    } else {
      add('hall', 'tap-to-jump (multi-touch)', true, { skipped: 'WebKit: no CDP multi-touch; Chromium covers it' })
      add('hall', 'tap-to-jump is not a scene tap', true, { skipped: 'WebKit' })
      add('hall', 'beige bar tap jumps', true, { skipped: 'WebKit' })
      add('hall', 'gear while holding opens settings', true, { skipped: 'WebKit' })
      add('hall', 'gear while holding does not jump', true, { skipped: 'WebKit' })
    }
    // Chat is a panel too: the joystick hides while it is open and comes back on close.
    {
      const mark = P.lines.length
      await P.page.evaluate(() => { window.__tmChat = 'open' })
      const opened = !!(await waitWalk(P, mark, /TM_CHAT open/, 8000))
      add('hall', 'chat opens', opened)
      add('hall', 'chat hides joystick', opened && !(await waitJoy(P, false, 5000)).joy)
      const mark2 = P.lines.length
      await P.page.evaluate(() => { window.__tmChat = 'close' })
      const closed = !!(await waitWalk(P, mark2, /TM_CHAT closed/, 8000))
      add('hall', 'joystick returns after chat', closed && (await waitJoy(P, true, 5000)).joy)
    }
    // ---- personal room ----------------------------------------------------------------------
    await waitFor(P, /TM_PACK prefetched rooms/, 30000)
    await P.page.evaluate(() => { window.__tmRoom = 'personal:r-side' })
    if (!await waitFor(P, /TM_DECOR idle decorate=/, 45000)) throw new Error('personal room did not load: ' + P.lines.filter((l) => /TM_ROOM|TM_PACK|TM_DECOR|TM_PERSONAL|error/i.test(l)).slice(-20).join(' | '))
    await sleep(1800)
    await walkScene(P, cdp, 'personal', engine)
    await enterHall(P)
    // ---- atelier through the hall door ------------------------------------------------------
    const atelier = await atelierViaDoor(P, cdp)
    add('atelier', 'entered through the hall door', atelier, { room: last(P.lines, /TM_ROOM enter atelier/) ? 'atelier' : 'no' })
    if (atelier) {
      const s = await waitJoy(P, true, 6000)
      add('atelier', 'joystick shown', s.joy, { walkable: s.walkable })
      const x0 = s.walk?.x; const held = await joyHold(P, cdp, 0.75, 800); const x1 = held.walk?.x
      add('atelier', 'joystick walks', x0 != null && x1 != null && x1 - x0 > 0.2, { x0, x1, delta: x1 != null && x0 != null ? +(x1 - x0).toFixed(3) : null })
      // settings in the atelier
      const gp = await gearPoint(P)
      if (gp) {
        const opens = await openSettings(P, cdp)
        add('atelier', 'settings opens', opens)
        add('atelier', 'settings hides joystick', !(await waitJoy(P, false, 4000)).joy)
        await closeSettings(P, cdp)
        add('atelier', 'joystick returns after settings', (await waitJoy(P, true, 5000)).joy)
      }
      // close-up hides it
      await P.page.evaluate(() => { window.__tmAtelier = 'mirror' })
      const stageOn = !!(await waitWalk(P, 0, /TM_ATELIER stage on|TM_ATELIER blur/, 5000))
      await sleep(700)
      add('atelier', 'close-up hides joystick', stageOn && !(await waitJoy(P, false, 4000)).joy)
      await esc(P)
      const backMark = P.lines.length
      await waitWalk(P, backMark, /TM_ATELIER stage off/, 5000)
      add('atelier', 'close-up close returns joystick', (await waitJoy(P, true, 5000)).joy)
    }
    // ---- pond through the hall door ---------------------------------------------------------
    const pond = await pondViaDoor(P, cdp)
    add('pond', 'entered through the hall door', pond)
    if (pond) {
      await pondWalk(P, cdp, 'pond')
      // fishing view: hidden; close and it returns
      await P.page.evaluate(() => { window.__tmPond = 'fish 1' })
      const opened = !!(await waitFor(P, /TM_FISH open/, 25000))
      add('pond', 'fishing view opens', opened)
      add('pond', 'fishing hides joystick', opened && !(await waitJoy(P, false, 5000)).joy)
      if (opened) {
        await closeFishing(P)
        add('pond', 'joystick returns after fishing', (await waitJoy(P, true, 6000)).joy)
        await pondWalk(P, cdp, 'pond after fishing')
      }
    }
    await P.ctx.close(); P = null

    // ---- viewer at 844x280 and 844x390 ------------------------------------------------------
    if (engine === 'chromium') {
      for (const size of [OWNER, MID]) {
        let V = await makePage(browser, size, engine, size.label)
        await waitFor(V, /TM_SWIPE show/, 10000); await sleep(5200)
        const vcdp = await V.ctx.newCDPSession(V.page)
        const opened = await openViewer(V, vcdp)
        add(`viewer ${size.label}`, 'opens a painting', opened)
        if (opened) {
          await sleep(1200)
          const s = await pageState(V)
          const vp = await V.page.evaluate(() => ({ iw: window.innerWidth, ih: window.innerHeight }))
          const full = Math.abs(s.app.w - vp.iw) < 1 && Math.abs(s.app.h - vp.ih) < 1
          add(`viewer ${size.label}`, 'fills the page (no beige bars)', full, { app: s.app, viewport: vp })
          add(`viewer ${size.label}`, 'viewer flag and no sidebars', s.screen?.viewer === true && !s.joy && !s.card)
          const hits = last(V.lines, /TM_VIEWER hits frame=([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+) plaque=([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)/)
          const frameW = hits ? num(hits, 3) : 0, frameH = hits ? num(hits, 4) : 0
          const px = hits ? num(hits, 5) : 0, pw = hits ? num(hits, 7) : 0
          add(`viewer ${size.label}`, 'painting large, plaque right', !!hits && frameH >= vp.ih * 0.7 && px > (hits ? num(hits, 1) : 0) + frameW,
            { frame: hits && [frameW, frameH], plaqueX: px, plaqueW: pw })
          const more = last(V.lines, /TM_VIEWER hits .* more=([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)/)
          add(`viewer ${size.label}`, 'MORE pill present', !!more && num(more, 3) > 0, { more: more && { x: num(more, 1), y: num(more, 2), w: num(more, 3), h: num(more, 4) } })
          if (more && num(more, 3) > 0) {
            const mx = s.canvas.x + num(more, 1) + num(more, 3) / 2, my = s.canvas.y + num(more, 2) + num(more, 4) / 2
            const mark = V.lines.length
            await tapTouch(V, vcdp, mx, my)
            add(`viewer ${size.label}`, 'MORE scrolls the plaque', !!(await waitWalk(V, mark, /TM_VIEWER more scroll=/, 4000)))
            await sleep(400)
          }
          const file = join(app, `out/phone-controls/viewer-${size.label}.png`)
          mkdirSync(join(app, 'out/phone-controls'), { recursive: true })
          await V.page.screenshot({ path: file })
          await esc(V); await sleep(1400)
          const closed = await pageState(V)
          add(`viewer ${size.label}`, 'close returns to the framed view', !closed.screen?.viewer && closed.app.w < vp.iw - 1 && closed.app.x > 0 && closed.joy,
            { app: closed.app, viewer: closed.screen?.viewer, joy: closed.joy })
        }
        await V.ctx.close()
      }
    } else {
      // WebKit: the viewer at the owner size.
      let V = await makePage(browser, OWNER, engine, 'viewer-webkit')
      await waitFor(V, /TM_SWIPE show/, 10000); await sleep(5200)
      const opened = await openViewer(V, null)
      add('viewer 844x280 webkit', 'opens a painting', opened)
      if (opened) {
        await sleep(1200)
        const s = await pageState(V)
        const vp = await V.page.evaluate(() => ({ iw: window.innerWidth, ih: window.innerHeight }))
        add('viewer 844x280 webkit', 'fills the page', Math.abs(s.app.w - vp.iw) < 1 && Math.abs(s.app.h - vp.ih) < 1, { app: s.app })
        add('viewer 844x280 webkit', 'viewer flag and no sidebars', s.screen?.viewer === true && !s.joy && !s.card)
        mkdirSync(join(app, 'out/phone-controls'), { recursive: true })
        await V.page.screenshot({ path: join(app, 'out/phone-controls/viewer-844x280-webkit.png') })
        await esc(V); await sleep(1400)
        const closed = await pageState(V)
        add('viewer 844x280 webkit', 'close returns to the framed view', !closed.screen?.viewer && closed.app.w < vp.iw - 1 && closed.app.x > 0 && closed.joy, { app: closed.app })
      }
      await V.ctx.close()
    }
  } finally { await browser.close() }
}

let failed = false
const wanted = process.env.ENGINES ? process.env.ENGINES.split(',') : ['chromium', 'webkit']
try {
  if (wanted.includes('chromium')) await runEngine('chromium')
  if (wanted.includes('webkit')) {
    if (WEBKIT_WS) await runEngine('webkit')
    else add('webkit', 'owner-size run', false, { skipped: 'set WEBKIT_WS' })
  }
} catch (e) {
  console.error('RUN FAIL', e && e.stack || e)
  failed = true
  add('lab', 'completed', false, { error: String(e && e.message || e) })
}
mkdirSync(join(app, 'out/phone-controls'), { recursive: true })
await writeFile(join(app, 'out/phone-controls/report.json'), JSON.stringify(rows, null, 2), 'utf8')
const bad = rows.filter((r) => !r.pass && !r.skipped)
console.log(`\n${rows.length - bad.length}/${rows.length} checks pass; ${bad.length} fail`)
for (const r of bad) console.log(`FAIL ${r.where} ${r.check} ${JSON.stringify(r)}`)
server.close()
process.exit(bad.length || failed ? 1 : 0)
