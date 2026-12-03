// The html5 player's addresses, beside the web player's routes (H2-20/R2-6), in headless Chromium at
// the audit's three shapes (scripts/verify-lib.mjs VP: 1920x1080, 375x667, 390x844):
//   - the hall opens at /museum?tm=1&lab=route and keeps the query;
//   - the house (a real mouse press) goes to the member's room and pushes /museum/r/<slug>;
//   - browser Back returns to /museum and the hall, Forward goes back into the room, and neither adds
//     a history entry of its own; reload on the room address opens the room;
//   - the hall's atelier and pond doors (real keyboard walk, real mouse press) do the same with
//     /museum/atelier?from=gallery (apps/web links.ts hrefFor) and /museum/pond; the atelier door push
//     cuts off the Forward entry waiting there;
//   - review 6: Back/Forward races (Back in the same task as a door drive, two fast Backs, a Back the
//     10 Hz poll has not taken when the door's room loads) keep Forward and end on asserted addresses;
//     a Forward during a member room's load does not change which member it shows; the atelier's own
//     door pushes /museum?from=atelier and the hall (and its reload) steps out of that door; a push
//     keeps only the harness switches; the landing page writes no "/"; without an injected <base>,
//     reloads on /museum/r/<slug> and /museum/atelier still load; an unrouted ?room=R-Cozy is no room.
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
const ROOM2 = 'r-two' // a second member room (the same fixture under another slug), for slug races
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
// The bundle's index.html. The base pass injects a <base href="/__defold/"> so the engine's relative
// archive/loader URLs resolve at the bundle root while the page keeps the museum address; the
// no-injected-base pass serves it as-is, the bundle at the origin root (H3).
const index = async (noBase) => {
  const html = await readFile(join(root, 'index.html'), 'utf8')
  return noBase ? html : html.replace('<head>', '<head>\n\t<base href="/__defold/">')
}

// folder: the bundle served from a museum/ folder (M1), so its index is /museum/ and its files and API
// are at /museum/<file> and /museum/api/...; the page gets no <base> from the template there.
async function startServer(noBase, folder = false) {
  let pageHtml = null
  // Every member-room bootstrap the player asked for, in order (?room=<slug>).
  const boots = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const raw = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
    // The page is at /museum...; its assets and API calls are at /__defold/... (injected base) or at
    // the origin root (no base).
    // A museum/ folder serves nothing outside it: a URL resolved at the origin's root must 404.
    // /museum itself is the folder's address: a static host redirects it to /museum/ (the hall asks
    // origin + /museum for the web page's door labels, main/hall.script load_web_doors).
    if (folder && raw === '/museum') return res.writeHead(308, { location: '/museum/' + url.search }).end()
    if (folder && !raw.startsWith('/museum/')) return res.writeHead(404).end()
    const path = (folder ? raw.replace(/^\/museum(?=\/)/, '') : raw.replace(/^\/__defold/, '')) || '/'
    const api = path.startsWith('/api/')

    if (api) {
      if (path === '/api/bootstrap') {
        if (url.searchParams.get('pond')) return json(res, 200, { ...JSON.parse(hallBootstrap()), pond: { doors: [] } })
        const slug = url.searchParams.get('room')
        if (slug !== null) boots.push(slug)
        if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(hallBootstrap())
        if (slug !== ROOM && slug !== ROOM2) return json(res, 404, { error: 'not_found' })
        // r-two is someone else's room, so the house (hidden in the visitor's own room) is there to press.
        const own = slug === ROOM
        return json(res, 200, { v: 1, doors: [], room: { ...roomView, slug, open: true, canEdit: own, ownerName: own ? 'You' : 'Someone' } })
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
    if (folder ? raw === '/museum/' : raw === '/museum' || raw.startsWith('/museum/')) {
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
  return { server, boots, base: `http://127.0.0.1:${server.address().port}` }
}

const baseServer = await startServer(false)
const base = baseServer.base
const boots = baseServer.boots

const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })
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
  // The Back above leaves the reloaded room as a forward entry. The atelier door below is a player
  // navigation from there: it must push, which cuts that Forward off (history length unchanged, and
  // Forward goes nowhere), exactly as a link click does on the web.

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
  async function through(name, room, waitLine, address, screen, cut = false) {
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
    // A player navigation pushes exactly one entry: from a clean hall that is before+1, never a no-op
    // (before) or a double push (before+2). With a Forward entry waiting, the push replaces it: the
    // length stays, and Forward has nowhere left to go.
    if (cut) {
      check(nowLen === before, `${vp} entering ${room} pushes over the Forward entry`, `${before} -> ${nowLen}`)
      await wait(start, screen, 12000)
      const fwdFrom = lines.length
      await page.goForward({ timeout: 3000 }).catch(() => null)
      await page.waitForTimeout(1500)
      const moved = lines.slice(fwdFrom).find((l) => /^TM_ROOM enter /.test(l))
      check(!moved && (await addr()) === address, `${vp} the ${room} door push cut Forward off`, `${moved ?? 'no room change'}; ${await addr()}`)
    } else {
      check(nowLen === before + 1, `${vp} entering ${room} pushes one history entry`, `${before} -> ${nowLen}`)
    }
    await wait(start, screen, 12000)
    await waitVisible(page, vp, `${vp} ${room} is shown after the door`)
    await shot(room)
    return !!hit
  }

  // Atelier: in, Back to the hall, Forward in, reload in, Back out.
  // The web's door link is hrefFor({ room: 'atelier', door: 'gallery' }) = /museum/atelier?from=gallery.
  if (await through('door-atelier', 'atelier', /^TM_ROOM enter atelier/, '/museum/atelier?from=gallery&tm=1&lab=route', /^TM_ATELIER loaded/, true)) {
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
    check((await addr()) === '/museum/atelier?from=gallery&tm=1&lab=route', `${vp} Forward restores /museum/atelier?from=gallery`, await addr())
    check(!!(await wait(mark, /^TM_ATELIER loaded/, 12000)), `${vp} Forward loads the atelier`)
    await waitVisible(page, vp, `${vp} the atelier is shown after Forward`)
    const lenBefore = await historyLength()
    lines.length = 0
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
    check(!!(await wait(0, /^TM_ROOM enter atelier/, 30000)), `${vp} reload on /museum/atelier opens the atelier`)
    check(!!(await wait(0, /^TM_ATELIER loaded/, 15000)), `${vp} reload shows the atelier`)
    check((await historyLength()) === lenBefore, `${vp} atelier reload replaces its own entry`)
    check((await addr()) === '/museum/atelier?from=gallery&tm=1&lab=route', `${vp} atelier reload keeps its address`, await addr())
    await waitVisible(page, vp, `${vp} the atelier is shown after reload`)
    mark = lines.length
    await page.goBack()
    check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} Back from the reloaded atelier enters the hall`)
    check((await addr()) === '/museum?tm=1&lab=route', `${vp} Back from the reloaded atelier is /museum`, await addr())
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
  // drive is the same Session.enter a door posts, without the walking. Each race ends on an asserted
  // address, the whole of it (L1): the path, the ?from= door the entry was written with, and the
  // harness switches. The hall's atelier door names the atelier's gallery door (M9); the hook's drive
  // back to the hall goes through no door (the atelier sets no Session.from), so it names none.
  const path = () => page.evaluate(() => location.pathname)
  const ATELIER = '/museum/atelier?from=gallery&tm=1&lab=route', HALL_BACK = '/museum?tm=1&lab=route'
  const POND = '/museum/pond?tm=1&lab=route', MEMBER = `/museum/r/${ROOM}?tm=1&lab=route`
  const drive = async (room) => {
    const start = lines.length
    await page.evaluate((r) => { window.__tmRoom = r }, room)
    const re = new RegExp(`^TM_ROOM enter ${room.replace(/:.*/, '')}`)
    return await wait(start, re, 15000)
  }
  const openAt = async (address) => {
    lines.length = 0
    await page.goto(`${base}${address}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    const ok = await wait(0, /^TM_ROOM enter /, 30000)
    await wait(0, /^TM_STATS /, 8000)
    return ok
  }
  const openHall = async () => check(!!(await openAt('/museum?tm=1&lab=route')), `${vp} race: the hall opens`)
  // The 10 Hz route poll hands a Back/Forward to the room controller. Holding it (take() answers
  // nothing while __labHold is set) puts the browser's popstate exactly where a fast load meets it:
  // after the address moved but before the poll has seen it.
  const holdPolls = (on) => page.evaluate((v) => {
    const R = window.__tmRoute
    if (!R.__labTake) { R.__labTake = R.take; R.take = () => (window.__labHold ? '' : R.__labTake()) }
    window.__labHold = v
  }, on)

  // 1) Back from inside the page right after the pond drive, before any passage frame: the pond entry
  // must never be pushed, the visitor ends on the atelier, and Forward still reaches the hall.
  await openHall()
  check(!!(await drive('atelier')), `${vp} race: the atelier opens`)
  check(!!(await drive('hall')), `${vp} race: back to the hall`)
  const raceLen = await historyLength()
  mark = lines.length
  await page.evaluate(() => { window.__tmRoom = 'pond'; history.back() })
  check(!!(await wait(mark, /^TM_ROOM enter atelier/, 20000)), `${vp} race: Back during the passage lands on the atelier`)
  await page.waitForTimeout(1500)
  check((await historyLength()) === raceLen, `${vp} race: Back during the passage keeps history length`, `${raceLen} -> ${await historyLength()}`)
  check((await addr()) === ATELIER, `${vp} race: Back during the passage ends on ${ATELIER}`, await addr())
  mark = lines.length
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} race: Forward still reaches the hall`)
  check((await addr()) === HALL_BACK, `${vp} race: Forward ends on ${HALL_BACK}`, await addr())

  // 2) Two fast Backs (within 300 ms) from [hall, atelier, hall, pond]: they land on the atelier, add
  // no entry, and Forward still reaches the hall, then the pond.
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
  await page.waitForTimeout(1500)
  check((await historyLength()) === len2, `${vp} race: two fast Backs keep history length`, `${len2} -> ${await historyLength()}`)
  check((await addr()) === ATELIER, `${vp} race: two fast Backs end on ${ATELIER}`, await addr())
  mark = lines.length
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} race: Forward after two fast Backs reaches the hall`)
  check((await addr()) === HALL_BACK, `${vp} race: the first Forward ends on ${HALL_BACK}`, await addr())
  await page.waitForTimeout(1500)
  mark = lines.length
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter pond/, 15000)), `${vp} race: a second Forward reaches the pond`)
  check((await addr()) === POND, `${vp} race: the second Forward ends on ${POND}`, await addr())

  // 3) R6-2: a Back the poll has not taken yet when the door's room finishes loading. From
  // [hall, atelier, hall] the pond is driven, Back moves the address to the atelier during the passage,
  // and the poll is held until the pond has loaded: entered(pond) must not push over the browser's
  // Back (which would wipe the hall Forward entry), and the held Back then takes the visitor there.
  await openHall()
  check(!!(await drive('atelier')), `${vp} race 3: the atelier opens`)
  check(!!(await drive('hall')), `${vp} race 3: back to the hall`)
  const len3 = await historyLength()
  await holdPolls(true)
  mark = lines.length
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(!!(await wait(mark, /^TM_PASSAGE on/, 5000)), `${vp} race 3: the passage to the pond begins`)
  await page.goBack()
  const pondIn = await wait(mark, /^TM_ROOM enter pond/, 20000)
  const backAt = await addr()
  await page.waitForTimeout(150)
  await holdPolls(false)
  check(!!pondIn && backAt === ATELIER, `${vp} race 3: the pond loads after Back moved the address`, `pond=${!!pondIn} address=${backAt}`)
  check(!!(await wait(mark, /^TM_ROOM enter atelier/, 20000)), `${vp} race 3: the held Back still lands on the atelier`)
  await page.waitForTimeout(1500)
  check((await historyLength()) === len3, `${vp} race 3: history length kept`, `${len3} -> ${await historyLength()}`)
  check((await addr()) === ATELIER, `${vp} race 3: ends on ${ATELIER}`, await addr())
  mark = lines.length
  await page.goForward()
  check(!!(await wait(mark, /^TM_ROOM enter hall/, 15000)), `${vp} race 3: Forward still reaches the hall (Back within the load kept it)`)
  check((await addr()) === HALL_BACK, `${vp} race 3: Forward ends on ${HALL_BACK}`, await addr())

  // R6-5: a Forward during a member room's load must not change which member's data that load shows.
  // [r-two, r-cozy] via a deep link and the house; Back to r-two, and Forward to r-cozy arriving while
  // r-two's proxy is loading. The two loads must ask for r-two then r-cozy, never r-cozy twice.
  check(!!(await openAt(`/museum/r/${ROOM2}?tm=1&lab=route`)), `${vp} slug race: /museum/r/${ROOM2} opens`)
  await wait(0, new RegExp(`^TM_PERSONAL ${ROOM2}`), 15000)
  await page.waitForTimeout(1500)
  {
    const hud2 = last(/^TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const r2 = await rect()
    const home2 = hud2 ? { x: r2.x + Number(hud2[1]) + Number(hud2[3]) / 2, y: r2.y + Number(hud2[2]) + Number(hud2[4]) / 2 } : house
    // One tap (L2): a tap the house drops is a failure, not something to try again.
    mark = lines.length
    await tap(home2.x, home2.y)
    check(!!(await wait(mark, /^TM_HOME tap/, 3000)), `${vp} slug race: one tap on the house is taken`)
    check(!!(await wait(mark, new RegExp(`^TM_PERSONAL ${ROOM}`), 15000)), `${vp} slug race: the house opens ${ROOM}`)
  }
  check((await addr()) === MEMBER, `${vp} slug race: the house pushes ${MEMBER}`, await addr())
  await page.waitForTimeout(1500)
  const bootFrom = boots.length
  mark = lines.length
  await page.goBack()
  check(!!(await wait(mark, /^TM_PASSAGE on/, 5000)), `${vp} slug race: Back to ${ROOM2} begins its passage`)
  await holdPolls(true)
  await page.goForward()
  const left = await wait(mark, /^TM_ROOM left personal/, 10000)
  await holdPolls(false)
  check(!!left, `${vp} slug race: the room was left for ${ROOM2}'s load`)
  await wait(mark, new RegExp(`^TM_ROOM enter personal`), 15000)
  await page.waitForTimeout(6000)
  const asked = boots.slice(bootFrom)
  check(asked.join(',') === `${ROOM2},${ROOM}`, `${vp} slug race: the loads ask for ${ROOM2} then ${ROOM}`, asked.join(','))
  check((await addr()) === MEMBER, `${vp} slug race: ends on ${MEMBER}`, await addr())
  const lastShown = last(/^TM_PERSONAL (\S+)/)
  check(!!lastShown && lastShown[1] === ROOM, `${vp} slug race: ${ROOM} is the room shown`, lastShown ? lastShown[1] : 'none')

  // M9: out through the atelier's own door (real presses). The web's link is
  // hrefFor({ room: 'hall', door: 'atelier' }) = /museum?from=atelier, and the hall steps out of that door.
  check(!!(await openAt('/museum/atelier?tm=1&lab=route')), `${vp} from: the atelier opens`)
  await wait(0, /^TM_ATELIER loaded/, 15000)
  await waitVisible(page, vp, `${vp} from: the atelier is shown`)
  await page.waitForTimeout(1500)
  {
    const rr = await rect()
    const fh = Math.max(6.4, 3.6 / (rr.w / rr.h))
    mark = lines.length
    await tap(rr.x + rr.w / 2, rr.y + 30)
    const at = await wait(mark, /^TM_TAP (-?[\d.]+) (-?[\d.]+) /, 4000)
    if (!at) check(false, `${vp} from: a wall tap reports the atelier's view`)
    else {
      const m = at.match(/^TM_TAP (-?[\d.]+) (-?[\d.]+) /)
      const cx = Number(m[1]), cy = Number(m[2]) - (rr.h / 2 - 30) * fh / rr.h
      const door = { x: -3.1, y: -0.26 + 2.8 / 2 } // lua/atelier.lua DOOR: its centre
      const sx = rr.x + rr.w / 2 + (door.x - cx) * rr.h / fh
      const sy = rr.y + rr.h / 2 - (door.y - cy) * rr.h / fh
      const lenOut = await historyLength()
      mark = lines.length
      await tap(sx, sy)
      const doorTap = await wait(mark, /^TM_TAP .* door$/, 4000)
      const hallIn = await wait(mark, /^TM_ROOM enter hall/, 15000)
      check(!!doorTap && !!hallIn, `${vp} from: the atelier door opens the hall`, `tap=${doorTap} hall=${!!hallIn}`)
      check((await addr()) === '/museum?from=atelier&tm=1&lab=route', `${vp} from: the atelier door pushes /museum?from=atelier`, await addr())
      check((await historyLength()) === lenOut + 1, `${vp} from: the atelier door pushes one entry`, `${lenOut} -> ${await historyLength()}`)
      check(!!(await wait(mark, /^TM_PASSAGE arrive /, 10000)), `${vp} from: the hall arrives through the atelier door`)
      await waitVisible(page, vp, `${vp} from: the hall is shown after the atelier door`)
      const lenR = await historyLength()
      lines.length = 0
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
      check(!!(await wait(0, /^TM_ROOM enter hall/, 30000)), `${vp} from: reload on /museum?from=atelier opens the hall`)
      check(!!(await wait(0, /^TM_PASSAGE arrive /, 15000)), `${vp} from: the reloaded hall arrives through the atelier door`)
      check((await addr()) === '/museum?from=atelier&tm=1&lab=route', `${vp} from: reload keeps /museum?from=atelier`, await addr())
      check((await historyLength()) === lenR, `${vp} from: reload adds no entry`, `${lenR} -> ${await historyLength()}`)
      await waitVisible(page, vp, `${vp} from: the reloaded hall is shown`)
    }
  }

  // M10: the page's own query (anything that is not a harness switch) and hash stay on the address the
  // page was opened at, as on the web, but a player navigation does not carry them.
  check(!!(await openAt('/museum?tm=1&lab=route&utm_source=lab#frag')), `${vp} query: the hall opens`)
  await page.waitForTimeout(1500)
  check((await page.evaluate(() => location.search + location.hash)) === '?tm=1&lab=route&utm_source=lab#frag',
    `${vp} query: the opened address is left as it was`, await page.evaluate(() => location.search + location.hash))
  check(!!(await drive('atelier')), `${vp} query: the atelier opens`)
  check((await page.evaluate(() => location.pathname + location.search + location.hash)) === '/museum/atelier?from=gallery&tm=1&lab=route',
    `${vp} query: the push keeps only the harness switches and from`, await page.evaluate(() => location.pathname + location.search + location.hash))

  // M11: the landing page is "/" on the web, which this player cannot be reloaded into: it is not an
  // address here. Entering it and coming back to the hall adds nothing and leaves /museum.
  await openHall()
  await page.waitForTimeout(1500)
  const lenL = await historyLength()
  check(!!(await drive('landing')), `${vp} landing: the landing page opens`)
  await page.waitForTimeout(1000)
  check((await path()) === '/museum' && (await historyLength()) === lenL, `${vp} landing: no "/" pushed`, `${await path()} ${lenL} -> ${await historyLength()}`)
  check(!!(await drive('hall')), `${vp} landing: back to the hall`)
  await page.waitForTimeout(1000)
  check((await addr()) === '/museum?tm=1&lab=route' && (await historyLength()) === lenL, `${vp} landing: the hall again adds no entry`, `${await addr()} ${lenL} -> ${await historyLength()}`)
  // L4: the same room after the landing page, by another door, replaces the entry the landing page sat
  // on: [hall?from=atelier] -> landing -> hall is one entry, /museum, and not a second hall entry that
  // a Back would land on to show the hall again.
  check(!!(await openAt('/museum?from=atelier&tm=1&lab=route')), `${vp} landing: the hall opens by the atelier door`)
  await page.waitForTimeout(1500)
  const lenF = await historyLength()
  check(!!(await drive('landing')), `${vp} landing: the landing page opens from the hall by the atelier door`)
  await page.waitForTimeout(1000)
  check(!!(await drive('hall')), `${vp} landing: back to the hall from the landing page`)
  await page.waitForTimeout(1000)
  check((await addr()) === '/museum?tm=1&lab=route' && (await historyLength()) === lenF,
    `${vp} landing: hall -> landing -> hall replaces the entry, no second hall entry`, `${await addr()} ${lenF} -> ${await historyLength()}`)

  check(errors.length === 0, `${vp} no page errors`, errors.join(' | '))
  await context.close()
}

// H3: the hall -> house -> room trip served without the injected <base>. The bundle and API live at the
// origin root; Site.base is computed once at boot (before the first pushState), so the room's
// api/bootstrap still resolves to /api/bootstrap after the address moved to /museum/r/<slug>, not to
// /museum/r/api/bootstrap (which would 404).
async function oneNoBase(browser, vp, base, boots) {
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

  // R6-4: a reload (or a deep link) below /museum without a <base>: the page's relative loader, archive
  // and API URLs must still resolve at the bundle's directory, not at /museum/r/ or /museum/.
  lines.length = 0
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ROOM enter personal/, 40000)), `${vp} (no base) reload on /museum/r/${ROOM} opens the room`)
  check(!!(await wait(0, /^TM_PERSONAL r-cozy/, 15000)), `${vp} (no base) reload on /museum/r/${ROOM} loads the member room`)
  check((await addr()) === `/museum/r/${ROOM}?tm=1&lab=route`, `${vp} (no base) reload keeps /museum/r/${ROOM}`, await addr())
  await waitVisible(page, vp, `${vp} (no base) the reloaded member room is shown`)
  lines.length = 0
  await page.goto(`${base}/museum/atelier?tm=1&lab=route`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ROOM enter atelier/, 40000)), `${vp} (no base) /museum/atelier opens the atelier`)
  check(!!(await wait(0, /^TM_ATELIER loaded/, 15000)), `${vp} (no base) /museum/atelier loads the atelier`)
  lines.length = 0
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ATELIER loaded/, 40000)), `${vp} (no base) reload on /museum/atelier loads the atelier`)
  await waitVisible(page, vp, `${vp} (no base) the reloaded atelier is shown`)

  // R6-13: the old ?room= on a page outside /museum names a room only if it is a slug. R-Cozy is not
  // one (it must not become "-ozy"); r-cozy is.
  const bootFrom = boots.length
  lines.length = 0
  await page.goto(`${base}/index.html?room=R-Cozy&tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_ROOM enter hall/, 40000)), `${vp} (unrouted) ?room=R-Cozy opens the hall`)
  await page.waitForTimeout(5000)
  const strayRoom = lines.find((l) => /^TM_ROOM enter personal/.test(l))
  check(!strayRoom && boots.slice(bootFrom).length === 0, `${vp} (unrouted) ?room=R-Cozy is not a room`, `${strayRoom ?? ''} asked=${boots.slice(bootFrom).join(',')}`)
  lines.length = 0
  await page.goto(`${base}/index.html?room=${ROOM}&tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  check(!!(await wait(0, /^TM_PERSONAL r-cozy/, 40000)), `${vp} (unrouted) ?room=${ROOM} still opens that room`)

  check(errors.length === 0, `${vp} (no base) no page errors`, errors.join(' | '))
  await context.close()
}

// M1: a bundle served from a museum/ folder at /museum/ boots there: the template inserts no <base>
// for /museum/ (only for the deep links /museum/r/<slug>, /museum/atelier, /museum/pond), so the
// archive, the engine and the API resolve at /museum/ and nothing 404s.
async function oneFolder(browser, vp, base) {
  const context = await browser.newContext({ ...VP[vp] })
  const page = await context.newPage()
  const lines = [], missing = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('response', (r) => { if (r.status() === 404 && !/\/api\/|favicon/.test(r.url())) missing.push(`${new URL(r.url()).pathname}(${r.request().resourceType()})`) })
  await page.goto(`${base}/museum/?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const baseURI = await page.evaluate(() => [document.querySelectorAll('base[href]').length, window.__tmBundleBase])
  check(baseURI[0] === 0 && baseURI[1] === `${base}/museum/`, `${vp} (museum folder) no <base>; the bundle base is /museum/`, JSON.stringify(baseURI))
  let hall = false
  for (const end = Date.now() + 40000; Date.now() < end && !hall; await page.waitForTimeout(200)) hall = lines.some((l) => /^TM_ROOM enter hall/.test(l))
  check(hall, `${vp} (museum folder) the hall opens from a bundle under /museum/`, `404s: ${missing.slice(0, 4).join(' ')}`)
  check(missing.length === 0, `${vp} (museum folder) nothing the bundle loads 404s`, missing.slice(0, 6).join(' '))
  await context.close()
}

const noBaseServer = await startServer(true)
const folderServer = await startServer(true, true)

for (const vp of SIZES) {
  try { await one(browser, vp) }
  catch (err) { check(false, `${vp} lab completed`, String(err && err.stack || err)) }
}
for (const vp of SIZES) {
  try { await oneNoBase(browser, vp, noBaseServer.base, noBaseServer.boots) }
  catch (err) { check(false, `${vp} (no base) lab completed`, String(err && err.stack || err)) }
}
for (const vp of SIZES) {
  try { await oneFolder(browser, vp, folderServer.base) }
  catch (err) { check(false, `${vp} (museum folder) lab completed`, String(err && err.stack || err)) }
}
await browser.close()
baseServer.server.close()
noBaseServer.server.close()
folderServer.server.close()
console.log(`\n${checks - failures.length}/${checks} passed`)
if (failures.length) { console.log('FAILURES:\n' + failures.join('\n')); process.exit(1) }
