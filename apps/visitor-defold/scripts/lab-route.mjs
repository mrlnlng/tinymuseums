// The html5 player's addresses, beside the web player's routes (H2-20/R2-6), in headless Chromium at
// the audit's three shapes (scripts/verify-lib.mjs VP: 1920x1080, 375x667, 390x844):
//   - the hall opens at /museum?tm=1&lab=route and keeps the query;
//   - the house (a real mouse press) goes to the member's room and pushes /museum/r/<slug>;
//   - browser Back returns to /museum and the hall, Forward goes back into the room, and neither adds
//     a history entry of its own; reload on the room address opens the room;
//   - the hall's atelier and pond doors (real keyboard walk, real mouse press) do the same with
//     /museum/atelier and /museum/pond.
// The fixture server answers the hall and one member room with the repo's fixtures (fixture-hall.mjs,
// fixture-rooms.json), so the lab needs no :3000, database or sign-in. The bundle is opened under the
// museum's own paths with a <base> for its assets, exactly the URL the player must read.
// Usage: node scripts/lab-route.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { readFileSync, existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { VP } from './verify-lib.mjs'
import { artistPieces, bootstrap as hallBootstrap, hallPage, pieceFile, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-route')
await mkdir(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const roomView = fixture.cozy
const ROOM = roomView.slug // r-cozy
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
// The bundle's index.html. The base pass injects a <base href="/__defold/"> so the engine's relative
// archive/loader URLs resolve at the bundle root while the page keeps the museum address; the
// no-injected-base pass serves it as-is, the bundle at the origin root (H3).
const index = async (noBase) => {
  const html = await readFile(join(root, 'index.html'), 'utf8')
  return noBase ? html : html.replace('<head>', '<head>\n\t<base href="/__defold/">')
}

async function startServer(noBase) {
  let pageHtml = null
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const raw = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
    // The page is at /museum...; its assets and API calls are at /__defold/... (injected base) or at
    // the origin root (no base).
    const path = raw.replace(/^\/__defold/, '') || '/'
    const api = path.startsWith('/api/')

    if (api) {
      if (path === '/api/bootstrap') {
        if (url.searchParams.get('pond')) return json(res, 200, { ...JSON.parse(hallBootstrap()), pond: { doors: [] } })
        const slug = url.searchParams.get('room')
        if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(hallBootstrap())
        if (slug !== ROOM) return json(res, 404, { error: 'not_found' })
        return json(res, 200, { v: 1, doors: [], room: { ...roomView, open: true, canEdit: true, ownerName: 'You' } })
      }
      if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
      if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
      if (path === '/api/me/slots') return json(res, 200, { slots: {} })
      if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: ROOM })
      if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
      if (path === '/api/guestboard') return json(res, 200, guestNotes())
      if (path === '/api/wallet') return json(res, 200, { balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
      if (path === '/api/pond/state') return json(res, 200, { pearls: 0, catches: [], journal: {}, streak: 0 })
      if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
      if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
      const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
      if (artist) {
        const body = artistPieces(decodeURIComponent(artist[1]))
        return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
      }
      if (path.startsWith('/api/')) return json(res, 404, { error: 'not_found' })
    }

    // The hall reads the web page's published doors from Next's RSC payload; an empty answer is enough.
    if (raw === '/museum' && req.headers.rsc) return res.writeHead(200, { 'content-type': 'text/x-component' }).end('1:{"doors":[]}')

    // The museum addresses are the player; everything they load comes from the bundle.
    if (raw === '/museum' || raw.startsWith('/museum/')) {
      if (!pageHtml) pageHtml = await index(noBase)
      return res.writeHead(200, { 'content-type': 'text/html' }).end(pageHtml)
    }

    if (path.startsWith('/pieces/')) {
      const file = pieceFile(path)
      if (!file) return res.writeHead(404).end()
      return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    }
    try {
      const file = join(root, normalize(path))
      if (!existsSync(file)) return res.writeHead(404).end()
      return res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(file))
    } catch { return res.writeHead(404).end() }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

const baseServer = await startServer(false)
const base = baseServer.base

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
let checks = 0
const failures = []
const check = (ok, what, detail = '') => {
  checks++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`)
  if (!ok) failures.push(what + (detail ? ' — ' + detail : ''))
}

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']

// The whole-frame average colour: the maroon clear colour is a solid dark frame (the room has not
// painted), and the hall's red curtain is a bright dominant red ("Opening the doors…", still shut).
const frameAvg = async (page) => {
  const buf = await page.screenshot()
  const { data, info } = await sharp(buf).resize(8, 8).raw().toBuffer({ resolveWithObject: true })
  let r = 0, g = 0, b = 0, n = 0
  for (let i = 0; i < data.length; i += info.channels) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++ }
  r /= n; g /= n; b /= n
  return { r, g, b, bright: (r + g + b) / 3 }
}
const frameVisible = (c) => c.bright > 45 && !(c.r > 100 && c.r > 3 * c.g && c.r > 3 * c.b)
// Assert the room actually painted (not the curtain, not a dark frame), polling while it settles.
const waitVisible = async (page, vp, what, ms = 15000) => {
  const end = Date.now() + ms
  let c = { r: 0, g: 0, b: 0, bright: 0 }
  while (Date.now() < end) {
    c = await frameAvg(page)
    if (frameVisible(c)) return check(true, what)
    await page.waitForTimeout(400)
  }
  check(false, what, `frame avg ${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`)
}

async function one(browser, vp) {
  const context = await browser.newContext({ ...VP[vp] })
  const page = await context.newPage()
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => errors.push(String(e)))
  const wait = async (from, re, ms = 15000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return lines[i]
      await page.waitForTimeout(100)
    }
    return null
  }
  const matches = (re) => lines.map((l) => re.exec(l)).filter(Boolean)
  const last = (re) => { const all = matches(re); return all.length ? all[all.length - 1] : null }
  const addr = () => page.evaluate(() => location.pathname + location.search)
  const historyLength = () => page.evaluate(() => history.length)
  const rect = async () => page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const tap = async (x, y, hold = 100) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(250) }
  const shot = (name) => page.screenshot({ path: `${out}/${vp}-${name}.png` })

  await page.goto(`${base}/museum?tm=1&lab=route`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ROOM enter hall/, 30000)), `${vp} the hall opens`)
  await wait(0, /^TM_RIG ready/, 20000)
  await page.waitForTimeout(3500)
  check((await addr()) === '/museum?tm=1&lab=route', `${vp} the hall address is /museum with ?tm=1&lab=route`, await addr())
  const hallLen = await historyLength()
  await shot('hall')

  // The house: a real press at its HUD rect.
  const hud = last(/^TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const r = await rect()
  const size = VP[vp].viewport.width <= 460 ? 40 : 32
  const house = hud
    ? { x: r.x + Number(hud[1]) + Number(hud[3]) / 2, y: r.y + Number(hud[2]) + Number(hud[4]) / 2 }
    : { x: r.x + r.w - 12 - size * 1.5 - 8, y: r.y + 12 + size / 2 }

  const enter = async (re, name, ms = 12000) => {
    const from = lines.length
    for (let i = 0; i < 3; i++) {
      await tap(house.x, house.y)
      const hit = await wait(from, re, Math.max(3000, ms / 3))
      if (hit) return hit
    }
    return null
  }

  let from = lines.length
  const beforeRoom = hallLen
  check(!!(await enter(/^TM_ROOM enter personal/)), `${vp} the house opens the member room`)
  check((await addr()) === `/museum/r/${ROOM}?tm=1&lab=route`, `${vp} the room pushes /museum/r/${ROOM}`, await addr())
  check((await historyLength()) === beforeRoom + 1, `${vp} entering the room adds one history entry`, `${beforeRoom} -> ${await historyLength()}`)
  const personal = await wait(from, /^TM_PERSONAL r-cozy/, 12000)
  check(!!personal, `${vp} the member room loads`)
  await waitVisible(page, vp, `${vp} the member room is shown, not the curtain`)
  await shot('room')

  // Back: the address and the hall, with no extra entry from the popstate.
  let mark = lines.length
  const afterRoom = await historyLength()
  await page.goBack()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} Back enters the hall`)
  check((await addr()) === '/museum?tm=1&lab=route', `${vp} Back returns to /museum with ?tm=1&lab=route`, await addr())
  check((await historyLength()) === afterRoom, `${vp} Back does not add a history entry`, `${afterRoom} -> ${await historyLength()}`)
  check(!!(await wait(mark, /^TM_PASSAGE off/, 8000)), `${vp} the passage cover lifts after Back`)
  check(!!(await wait(mark, /^TM_STATS /, 8000)), `${vp} the hall is running after Back`)
  await waitVisible(page, vp, `${vp} the hall is shown after Back`)

  // Forward: the same room entry, no new one.
  mark = lines.length
  const beforeForward = await historyLength()
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter personal/, 15000)), `${vp} Forward enters the room again`)
  check((await addr()) === `/museum/r/${ROOM}?tm=1&lab=route`, `${vp} Forward returns to the room address`, await addr())
  check((await historyLength()) === beforeForward, `${vp} Forward does not add a history entry`, `${beforeForward} -> ${await historyLength()}`)
  check(!!(await wait(mark, /^TM_PERSONAL r-cozy/, 12000)), `${vp} Forward loads the room again`)
  await waitVisible(page, vp, `${vp} the member room is shown after Forward`)

  // Reload on the room address: a deep link into that room, on the same entry.
  const beforeReload = await historyLength()
  lines.length = 0
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
  mark = 0
  check(!!(await wait(mark, /^TM_ROOM enter personal/, 30000)), `${vp} reload on /museum/r/${ROOM} opens the room`)
  check(!!(await wait(mark, /^TM_PERSONAL r-cozy/, 15000)), `${vp} reload shows the member room`)
  check((await addr()) === `/museum/r/${ROOM}?tm=1&lab=route`, `${vp} reload keeps the room address`, await addr())
  check((await historyLength()) === beforeReload, `${vp} reload replaces its own entry (no Back step)`, `${beforeReload} -> ${await historyLength()}`)
  await waitVisible(page, vp, `${vp} the member room is shown after reload`)
  await shot('room-reload')

  // Back to the hall for the two doors, then reload the hall once more so the door push below is
  // measured from a clean top-of-history entry (exactly before+1). A real keyboard walk puts the
  // visitor in front of the door.
  mark = lines.length
  await page.goBack()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} Back from the reloaded room enters the hall`)
  check((await addr()) === '/museum?tm=1&lab=route', `${vp} Back from the reloaded room is /museum`, await addr())
  await wait(mark, /^TM_STATS /, 8000)
  await waitVisible(page, vp, `${vp} the hall is shown after Back from the reloaded room`)
  // The Back above leaves the reloaded room as a forward entry; push a fresh top entry (same address,
  // no popstate) so the door push below is measured as exactly before+1, never a truncated forward.
  await page.evaluate(() => history.pushState(null, '', location.href))

  async function camera() {
    const rr = await rect()
    const start = lines.length
    for (let i = 0; i < 3; i++) {
      await tap(rr.x + rr.w / 2, rr.y + 30)
      const line = await wait(start, /^TM_TAP (-?[\d.]+) /, 3000)
      if (line) return Number(line.match(/^TM_TAP (-?[\d.]+) /)[1])
    }
    return null
  }
  async function walkTo(x) {
    let last = null
    for (let i = 0; i < 24; i++) {
      const at = await camera()
      if (at === null) return null
      // The camera is bounded before some doors (the hall's left end); the door is still in view and
      // its world point is what the tap uses, so stop when the view stops moving too.
      if (Math.abs(at - x) <= 1.0) return at
      if (last !== null && Math.abs(at - last) < 0.05) return at
      last = at
      const key = at < x ? 'ArrowRight' : 'ArrowLeft'
      const ms = Math.min(900, 180 + Math.abs(x - at) * 120)
      await page.keyboard.down(key)
      await page.waitForTimeout(ms)
      await page.keyboard.up(key)
      await page.waitForTimeout(450)
    }
    return camera()
  }
  async function where(name) {
    const start = lines.length
    await page.evaluate(() => { window.__tmHook = 'where' })
    const line = await wait(start, new RegExp(`^TM_WHERE ${name} `), 6000)
    if (!line) return null
    const m = line.match(new RegExp(`^TM_WHERE ${name} (-?[\\d.]+) (-?[\\d.]+)`))
    return { x: Number(m[1]), y: Number(m[2]) }
  }
  async function through(name, room, waitLine, address, screen) {
    await page.focus('canvas')
    const door = await where(name)
    check(!!door, `${vp} the hall reports ${name}`)
    if (!door) return false
    const at = await walkTo(door.x)
    check(at !== null, `${vp} the visitor walks towards ${name}`, `camera ${at} door ${door.x}`)
    if (at === null) return false
    const rr = await rect()
    const fh = Math.max(6.4, 3.6 / (rr.w / rr.h))
    const camY = fh * (0.7766 - 0.5)
    const sx = rr.x + rr.w / 2 + (door.x - at) * rr.h / fh
    const sy = rr.y + rr.h / 2 - (door.y - camY) * rr.h / fh
    const before = await historyLength()
    const start = lines.length
    let hit = null
    for (let i = 0; i < 3 && !hit; i++) {
      await tap(sx, sy)
      hit = await wait(start, waitLine, 12000)
    }
    check(!!hit, `${vp} ${name} opens ${room}`)
    check((await addr()) === address, `${vp} ${room} pushes ${address}`, await addr())
    const nowLen = await historyLength()
    // A player navigation pushes exactly one entry; the door is reached from a clean hall, so it is
    // before+1, never a no-op (before) or a double push (before+2).
    check(nowLen === before + 1, `${vp} entering ${room} pushes one history entry`, `${before} -> ${nowLen}`)
    await wait(start, screen, 12000)
    await waitVisible(page, vp, `${vp} ${room} is shown after the door`)
    await shot(room)
    return !!hit
  }

  // Atelier: in, Back to the hall, Forward in, reload in, Back out.
  if (await through('door-atelier', 'atelier', /^TM_ROOM enter atelier/, '/museum/atelier?tm=1&lab=route', /^TM_ATELIER loaded/)) {
    mark = lines.length
    const len = await historyLength()
    await page.goBack()
    check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} Back from the atelier enters the hall`)
    check((await addr()) === '/museum?tm=1&lab=route', `${vp} Back from the atelier is /museum`, await addr())
    check((await historyLength()) === len, `${vp} Back from the atelier does not add an entry`)
    await wait(mark, /^TM_PASSAGE off/, 8000)
    await wait(mark, /^TM_STATS /, 8000)
    await waitVisible(page, vp, `${vp} the hall is shown after Back from the atelier`)
    mark = lines.length
    await page.goForward()
    check(!!(await wait(mark, /^TM_ROOM enter atelier/, 15000)), `${vp} Forward returns to the atelier`)
    check((await addr()) === '/museum/atelier?tm=1&lab=route', `${vp} Forward restores /museum/atelier`, await addr())
    check(!!(await wait(mark, /^TM_ATELIER loaded/, 12000)), `${vp} Forward loads the atelier`)
    await waitVisible(page, vp, `${vp} the atelier is shown after Forward`)
    const lenBefore = await historyLength()
    lines.length = 0
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
    check(!!(await wait(0, /^TM_ROOM enter atelier/, 30000)), `${vp} reload on /museum/atelier opens the atelier`)
    check(!!(await wait(0, /^TM_ATELIER loaded/, 15000)), `${vp} reload shows the atelier`)
    check((await historyLength()) === lenBefore, `${vp} atelier reload replaces its own entry`)
    await waitVisible(page, vp, `${vp} the atelier is shown after reload`)
    mark = lines.length
    await page.goBack()
    check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} Back from the reloaded atelier enters the hall`)
    await wait(mark, /^TM_STATS /, 8000)
    await waitVisible(page, vp, `${vp} the hall is shown after Back from the reloaded atelier`)
  }

  // Clear the atelier's forward entry so the pond door push is measured as exactly before+1.
  await page.evaluate(() => history.pushState(null, '', location.href))

  // Pond: the same four moves.
  if (await through('door-pond', 'pond', /^TM_ROOM enter pond/, '/museum/pond?tm=1&lab=route', /^TM_POND ready/)) {
    mark = lines.length
    const len = await historyLength()
    await page.goBack()
    check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} Back from the pond enters the hall`)
    check((await addr()) === '/museum?tm=1&lab=route', `${vp} Back from the pond is /museum`, await addr())
    check((await historyLength()) === len, `${vp} Back from the pond does not add an entry`)
    await wait(mark, /^TM_PASSAGE off/, 8000)
    await wait(mark, /^TM_STATS /, 8000)
    await waitVisible(page, vp, `${vp} the hall is shown after Back from the pond`)
    mark = lines.length
    await page.goForward()
    check(!!(await wait(mark, /^TM_ROOM enter pond/, 15000)), `${vp} Forward returns to the pond`)
    check((await addr()) === '/museum/pond?tm=1&lab=route', `${vp} Forward restores /museum/pond`, await addr())
    check(!!(await wait(mark, /^TM_POND ready/, 12000)), `${vp} Forward loads the pond`)
    await waitVisible(page, vp, `${vp} the pond is shown after Forward`)
    const lenBefore = await historyLength()
    lines.length = 0
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
    check(!!(await wait(0, /^TM_ROOM enter pond/, 30000)), `${vp} reload on /museum/pond opens the pond`)
    check(!!(await wait(0, /^TM_POND ready/, 15000)), `${vp} reload shows the pond`)
    check((await historyLength()) === lenBefore, `${vp} pond reload replaces its own entry`)
    await waitVisible(page, vp, `${vp} the pond is shown after reload`)
  }

  // The old ?room= address still opens that room, and the first place replaces it with the canonical
  // path on the same entry (only the entry this navigation added, never a second one).
  const lenBefore = await historyLength()
  lines.length = 0
  await page.goto(`${base}/museum?room=${ROOM}&tm=1&lab=route`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ROOM enter personal/, 30000)), `${vp} the old ?room= address opens the room`)
  check(!!(await wait(0, /^TM_PERSONAL r-cozy/, 15000)), `${vp} the old ?room= address loads the room`)
  check((await addr()) === `/museum/r/${ROOM}?tm=1&lab=route`, `${vp} ?room= is rewritten to /museum/r/${ROOM}`, await addr())
  check((await historyLength()) === lenBefore + 1, `${vp} the first place replaces (does not push) the opened entry`, `${lenBefore} -> ${await historyLength()}`)

  // Races (H2): a Back during a passage and two fast Backs must not push a stale room or wipe Forward.
  // Each race starts from a fresh page so one race's settling cannot skew the next. The test-hook room
  // drive is the same Session.enter a door posts, without the walking.
  const drive = async (room) => {
    const start = lines.length
    await page.evaluate((r) => { window.__tmRoom = r }, room)
    const re = room === 'personal' ? /^TM_ROOM enter personal/ : new RegExp(`^TM_ROOM enter ${room}`)
    return await wait(start, re, 15000)
  }
  const openHall = async () => {
    lines.length = 0
    await page.goto(`${base}/museum?tm=1&lab=route`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    check(!!(await wait(0, /^TM_ROOM enter hall/, 30000)), `${vp} race: the hall opens`)
    await wait(0, /^TM_STATS /, 8000)
  }

  // 1) Back while the passage to the pond is under way: the pond entry must never be pushed, and
  // Forward still reaches the hall the visitor was leaving.
  await openHall()
  check(!!(await drive('atelier')), `${vp} race: the atelier opens`)
  check(!!(await drive('hall')), `${vp} race: back to the hall`)
  const raceLen = await historyLength()
  mark = lines.length
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(!!(await wait(mark, /^TM_PASSAGE on/, 3000)), `${vp} race: the passage to the pond begins`)
  await page.goBack()
  check(!!(await wait(mark, /^TM_ROOM enter atelier/, 15000)), `${vp} race: Back during the passage lands on the atelier`)
  check((await historyLength()) === raceLen, `${vp} race: Back during the passage keeps history length`, `${raceLen} -> ${await historyLength()}`)
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} race: Forward still reaches the hall`)

  // 2) Two fast Backs (within 300 ms) from [hall, atelier, hall, pond]: they land on the atelier, add
  // no entry, and Forward still reaches the hall and the pond.
  await openHall()
  check(!!(await drive('atelier')), `${vp} race: the atelier opens`)
  check(!!(await drive('hall')), `${vp} race: back to the hall`)
  check(!!(await drive('pond')), `${vp} race: the pond opens`)
  const len2 = await historyLength()
  mark = lines.length
  await page.evaluate(() => { history.back() })
  await page.waitForTimeout(150)
  await page.evaluate(() => { history.back() })
  check(!!(await wait(mark, /^TM_ROOM enter atelier/, 15000)), `${vp} race: two fast Backs settle on the atelier`)
  check((await historyLength()) === len2, `${vp} race: two fast Backs keep history length`, `${len2} -> ${await historyLength()}`)
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} race: Forward after two fast Backs reaches the hall`)

  check(errors.length === 0, `${vp} no page errors`, errors.join(' | '))
  await context.close()
}

// H3: the hall -> house -> room trip served without the injected <base>. The bundle and API live at the
// origin root; Site.base is computed once at boot (before the first pushState), so the room's
// api/bootstrap still resolves to /api/bootstrap after the address moved to /museum/r/<slug>, not to
// /museum/r/api/bootstrap (which would 404).
async function oneNoBase(browser, vp, base) {
  const context = await browser.newContext({ ...VP[vp] })
  const page = await context.newPage()
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => errors.push(String(e)))
  const wait = async (from, re, ms = 15000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return lines[i]
      await page.waitForTimeout(100)
    }
    return null
  }
  const matches = (re) => lines.map((l) => re.exec(l)).filter(Boolean)
  const last = (re) => { const all = matches(re); return all.length ? all[all.length - 1] : null }
  const addr = () => page.evaluate(() => location.pathname + location.search)
  const rect = async () => page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const tap = async (x, y, hold = 100) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(250) }

  await page.goto(`${base}/museum?tm=1&lab=route`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ROOM enter hall/, 30000)), `${vp} (no base) the hall opens`)
  await wait(0, /^TM_RIG ready/, 20000)
  await page.waitForTimeout(3500)
  check((await addr()) === '/museum?tm=1&lab=route', `${vp} (no base) the hall address is /museum`, await addr())

  const hud = last(/^TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const r = await rect()
  const size = VP[vp].viewport.width <= 460 ? 40 : 32
  const house = hud
    ? { x: r.x + Number(hud[1]) + Number(hud[3]) / 2, y: r.y + Number(hud[2]) + Number(hud[4]) / 2 }
    : { x: r.x + r.w - 12 - size * 1.5 - 8, y: r.y + 12 + size / 2 }

  const from = lines.length
  let hit = null
  for (let i = 0; i < 3 && !hit; i++) {
    await tap(house.x, house.y)
    hit = await wait(from, /^TM_ROOM enter personal/, Math.max(3000, 5000))
  }
  check(!!hit, `${vp} (no base) the house opens the member room`)
  check((await addr()) === `/museum/r/${ROOM}?tm=1&lab=route`, `${vp} (no base) the room pushes /museum/r/${ROOM}`, await addr())
  check(!!(await wait(from, /^TM_PERSONAL r-cozy/, 15000)), `${vp} (no base) the member room loads (base cached at boot)`)
  await waitVisible(page, vp, `${vp} (no base) the member room is shown, not the curtain`)

  check(errors.length === 0, `${vp} (no base) no page errors`, errors.join(' | '))
  await context.close()
}

const noBaseServer = await startServer(true)

for (const vp of SIZES) {
  try { await one(browser, vp) }
  catch (err) { check(false, `${vp} lab completed`, String(err && err.stack || err)) }
}
for (const vp of SIZES) {
  try { await oneNoBase(browser, vp, noBaseServer.base) }
  catch (err) { check(false, `${vp} (no base) lab completed`, String(err && err.stack || err)) }
}
await browser.close()
baseServer.server.close()
noBaseServer.server.close()
console.log(`\n${checks - failures.length}/${checks} passed`)
if (failures.length) { console.log('FAILURES:\n' + failures.join('\n')); process.exit(1) }
