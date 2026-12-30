// Serves an HTML5 bundle, opens it in headless Chromium as a phone held upright (390x844 CSS px at
// devicePixelRatio 3), and checks it end to end:
//   - opens on the landing page (the site root), presses Start Visit and expects the hall;
//   - taps the great hall's first painting once it has arrived (TM_PICK piece-<id>), checks the painting viewer opens
//     on it (TM_VIEWER: its picture and the artist's wall) and closes on Escape;
//   - goes through the arch to the foyer, and there taps the cat through the booth's window, a painted part of the
//     booth over the cat, and the front door (which returns to the landing page; Enter enters the hall again),
//     expecting the TM_PICK lines hall.script logs for each tap;
//   - screenshots the start, the painting and the foyer, and expects a TM_ART line for the foyer's paintings too;
//   - then reloads with that first painting's URL answering 404, expecting TM_ART_FAIL for it, its bundled placeholder
//     frame on screen, the foyer's paintings still arriving and the front door still working;
//   - then reloads as a signed-in member whose outfit slot says Kiki (dress and bow), expecting the rig to
//     wear it (TM_RIG outfit kiki kiki -) and screenshotting it;
//   - then as members wearing the cat, the otter and Bruce, expecting that body's rig (TM_RIG ready <kind>)
//     dressed in their outfit, and screenshotting each.
// Paintings are served from assets/pieces at /pieces/ (every size tier), as the web host would. ART_DELAY_MS=<ms> holds
// each painting response back that long, to check slow-network behaviour.
// Tap points come from the hall's own scene and main/hit.lua (run under the pinned LuaJIT), and where the camera
// stands for each from lua/hall_camera.lua. A release bundle has no test hooks: every step is a real tap.
// Usage: node scripts/smoke-html5.mjs [bundle-dir] [out-dir]
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, fixtureLua, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'dist/screenshots')
const W = 390
const H = 844

// World points where hit.pick gives a wanted answer, and keeps giving it 0.03 units around, so a
// pixel of rounding on screen cannot flip the result; and, for each, where to stand to have it in view and not
// behind the visitor.
const { points, panels, unit } = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open("${app}" .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
${fixtureLua()}
local Camera, U = require "lua.hall_camera", require("lua.hall_plan").U
local plan = fixture.plan
local rooms = {}
for _, room in ipairs(plan.rooms) do
  local vw, vh = Camera.view(${W}, ${H}, ${H}, room, 1)
  rooms[room.id] = { vh = vh, vw = vw, room = room, panels = Camera.panels(plan, room, vw, vh, 1) }
end
local by_key = {}
for _, i in ipairs(fixture.items) do by_key[i.key] = i end
local function stand_for(it, x)
  local r = rooms[it.room]
  local best
  for at = r.room.x0 + 60 * U, r.room.x1 - 60 * U, 10 * U do
    local i = Camera.pick(r.panels, at, 0)
    local clear = math.abs(at - x) > 70 * U and math.abs(x - r.panels[i].cx) < r.vw / 2 - 30 * U
    for j = 1, #r.panels do clear = clear and Camera.pick(r.panels, at, 0, j) == i end
    if clear and (not best or math.abs(at - x) < math.abs(best - x)) then best = at end
  end
  return best
end
local function find(key, want)
  local it = by_key[key]
  local best
  for y = it.y - it.h / 2, it.y + it.h / 2, 0.02 do
    for x = it.x - it.w / 2, it.x + it.w / 2, 0.02 do
      local steady = true
      for dy = -0.03, 0.03, 0.03 do for dx = -0.03, 0.03, 0.03 do
        local got = hit.pick(fixture.items, x + dx, y + dy)
        if (got and got.name or "none") ~= want then steady = false end
      end end
      local d = (x - it.x) ^ 2 + (y - it.y) ^ 2
      if steady and (not best or d < best.d) then best = { x = x, y = y, d = d } end
    end
  end
  assert(best, "no steady point on " .. key .. " for " .. want)
  local stand = assert(stand_for(it, best.x), "nowhere to stand to tap " .. key)
  return string.format('{"x":%.4f,"y":%.4f,"stand":%.4f,"name":"%s"}', best.x, best.y, stand, want)
end
-- The landing page's Start Visit button, from lua/landing.lua's own layout at this stage size.
local Landing = require "lua.landing"
local B = Landing.boxes(${W}, ${H})
local views = {}
for id, r in pairs(rooms) do
  local list = {}
  for i, p in ipairs(r.panels) do list[i] = string.format('{"x":%.4f,"y":%.4f}', p.cx, p.cy) end
  views[#views + 1] = string.format('"%s":{"x0":%.4f,"x1":%.4f,"vh":%.4f,"list":[%s]}', id, r.room.x0, r.room.x1, r.vh, table.concat(list, ","))
end
local function painting(index) local it = by_key["p" .. index + 1]; return find(it.key, it.name) end
io.write('{"unit":', U, ',"panels":{', table.concat(views, ","), '},"points":{"meadow":', painting(2), ',"foyer1":', painting(1), ',"foyer3":', painting(3),
  ',"door":', find("door", "door"), ',"cat":', find("help-cat-1", "help-cat-1"), ',"booth":', find("help-cat-1", "none"),
  ',"arch":', find("way-great-west", "way"),
  string.format(',"start":{"x":%.4f,"y":%.4f}}}', B.start.x + B.start.w / 2, B.start.y + B.start.h / 2))
`], { encoding: 'utf8' }))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const pieces = join(app, 'assets/pieces')
const artDelay = Number(process.env.ART_DELAY_MS ?? 0)
// URL path -> file for /pieces/; the 404 run renames one entry here, never the file on disk.
let pieceMap = {}
// The signed-in member the fixture server reports (run 3), or nobody.
let member = null
// What the member's outfit slot says (runs 3 and on).
let wearing = { character: 'bunny', costume: 'kiki', bow: 'kiki', top: null }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ member: member ? { id: member, email: 'm@example.test' } : null }))
  if (path === '/api/me/slots') {
    if (!member || req.headers['x-tm-member'] !== member) return res.writeHead(409).end()
    const outfit = { character: { v: wearing.character, at: 1 }, costume: { v: wearing.costume, at: 2 }, bow: { v: wearing.bow, at: 2 }, top: { v: wearing.top, at: wearing.top ? 2 : 0 } }
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ slots: { outfit: { version: 3, doc: outfit } } }))
  }
  // The site answers a guest 401 here, which the game expects (main/gui/letter.gui_script) but a browser logs as an error.
  if (path === '/api/art') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[]}')
  if (member && path === '/api/me/name') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"name":null}')
  if (member && path === '/api/me/slots/letters') {
    let body = ''
    for await (const c of req) body += c
    return res.writeHead(200, { 'content-type': 'application/json' }).end(body)
  }
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
  // The hall arranger asks whether this visitor may arrange the hall (main/room/arranger.gui_script).
  if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
  // Presence off, as a site without a room server answers (scripts/lab-presence.mjs tests it on).
  if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
  // The wallet (main/gui/economy.gui_script): the member owns what they wear, and claims answered as granted.
  if (path === '/api/wallet') {
    if (!member) return res.writeHead(401).end()
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ balance: 0, items: [`character:${wearing.character}`, `costume:${wearing.costume}`, `bow:${wearing.bow}`], bait: {}, today: { coin: 0, games: 0, note: 0 } }))
  }
  if (path === '/api/wallet/claim') return res.writeHead(member ? 200 : 401, { 'content-type': 'application/json' }).end(JSON.stringify({ granted: 5, balance: 5, capped: false, already: false }))
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  // The hall reads the web page's published doors (Next's RSC payload) so their signs and guides can
  // hang. This fixture page has no labels, but it still answers instead of 404ing the request.
  if (path === '/museum' && req.headers.rsc) {
    const doors = JSON.parse(await readFile(join(app, 'assets/hall-pages/epoch-33/doors.json'), 'utf8')).map((d) => ({ ...d, room: 'hall' }))
    return res.writeHead(200, { 'content-type': 'text/x-component' }).end(`1:{"doors":${JSON.stringify(doors)}}`)
  }
  const isPiece = path.startsWith('/pieces/')
  if (isPiece && artDelay) await new Promise((r) => setTimeout(r, artDelay))
  try {
    const file = isPiece ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const mapAll = () => Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
// out/fixture-media (the rest of the hall's art, exported from a local database by
// tools/export-hall-pages.mjs) is gitignored, so CI has only the first bay's art in assets/pieces. A
// painting further along that the hall reaches for answers 404 there, and that is not a failure: only
// paintings this checkout has a file for are judged.
const onDisk = new Set(Object.keys(mapAll()).map((k) => k.replace(/^\/pieces\/|(@\d+)?\.png$/g, '')))
const judged = (name) => onDisk.has(name)
const notOnDisk = (url) => {
  const m = /\/pieces\/([^/@.]+)/.exec(url ?? '')
  return m !== null && !judged(m[1])
}

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let page, errors, picks, taps, art, artFail, outfits, rigs, viewer, npcs, sheets, landing, talk, steps, cdp
const boots = []
let expect404 = false

async function open() {
  // A touch screen: with a mouse the chat panel starts open, over the paintings of a screen this narrow.
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
  cdp = await page.context().newCDPSession(page)
  camera = null; talk = []; steps = []
  errors = []; picks = []; taps = []; art = {}; artFail = {}; outfits = []; rigs = []; viewer = []; npcs = []; sheets = []; landing = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    const [tag, a, b] = text.split(' ')
    if (process.env.SMOKE_DEBUG) console.log(text)
    if (tag === 'TM_PICK') picks.push(text)
    else if (tag === 'TM_AUDIO' && a === 'walking') steps.push(b)
    else if (tag === 'TM_TALK' && a === 'npc') talk.push(text)
    else if (tag === 'TM_TAP') taps.push([Number(a), Number(b)])
    else if (tag === 'TM_ART') art[a] = Number(b)
    else if (tag === 'TM_ART_FAIL') artFail[a] = text
    else if (tag === 'TM_RIG' && a === 'outfit') outfits.push(text)
    else if (tag === 'TM_RIG' && a === 'ready') rigs.push(b)
    else if (tag === 'TM_BOOT') boots.push(text)
    else if (tag === 'TM_NPC' || tag === 'TM_NPC_FAIL') npcs.push(text)
    else if (tag === 'TM_SHEET') sheets.push(text)
    else if (tag === 'TM_VIEWER') viewer.push(text)
    else if (tag === 'TM_LANDING') landing.push(text)
    else if (/Failed to load resource: the server responded with a status of 404/.test(text) && (expect404 || notOnDisk(m.location().url) || m.location().url.endsWith('/api/presence/ticket'))) return
    // Defold 1.14.1 logs this once per resource.create_atlas call although the atlas is created and
    // draws (checked by the TM_ART markers, the gallery screenshot and the painting tap).
    else if (text === 'ERROR:RESOURCE: Empty resource path') return
    else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(`${text} ${m.location().url}`)
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
}

async function waitFor(cond, ms) {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}

function check(ok, line) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  return ok
}

// The engine runs one frame per animation frame and samples the finger once a frame, so a press and its
// release must each span a whole frame to be seen. A fixed wait is not enough: on CI's software
// renderer one frame can outlast it (a painting decoding), and press and release then share a frame.
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await page.waitForTimeout(100)
  await frames(2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await frames(2)
  await page.waitForTimeout(300)
}

// Where the hall's camera stands, as the last tap told it: TM_TAP is the world point under the finger.
let camera = null
const roomAt = (x) => Object.values(panels).find((r) => x >= r.x0 && x <= r.x1)
const toScreen = (p) => { const k = H / roomAt(camera.x).vh; return { x: W / 2 + (p.x - camera.x) * k, y: H / 2 - (p.y - camera.y) * k } }

// Taps the bare floor below the feet at `x`, or as far that way as the view shows, until a tap at `x` itself has
// been walked to; each tap also says where the camera is.
async function walkTo(x) {
  const room = roomAt(x), floor = -45 * unit
  camera ??= { ...room.list[0] }
  for (let i = 0; i < 14; i++) {
    const at = toScreen({ x, y: floor }), sx = Math.max(30, Math.min(W - 30, at.x))
    const before = taps.length, talks = talk.length, walked = steps.length
    await press(sx, at.y)
    if (taps.length === before) { // someone was tapped, or the visitor
      if (talk.length > talks) { await page.waitForTimeout(500); await page.keyboard.press('Escape', { delay: 100 }) }
      await page.waitForTimeout(800); continue
    }
    const [wx, wy] = taps.at(-1), k = H / roomAt(wx).vh
    if (roomAt(wx) !== room) throw new Error(`walking to ${x} the visitor is in another room, at ${wx}`)
    camera = { x: wx - (sx - W / 2) / k, y: wy + (at.y - H / 2) / k }
    if (process.env.SMOKE_DEBUG) console.log(`camera ${camera.x} tapped ${wx} for ${x}`)
    if (await waitFor(() => steps.length > walked, 500)) await waitFor(() => steps.at(-1) === 'off', 6000)
    await page.waitForTimeout(300)
    // The walk may have cut to another view (lua/hall_camera.lua pick); the next tap shows whether it did.
    const off = (p) => Math.abs(wx - p.x), best = room.list.reduce((a, b) => (off(b) < off(a) ? b : a))
    if (off(camera) > off(best) + 32 * unit) camera = { ...best }
    if (Math.abs(wx - x) < 0.05 && i > 0 && Math.abs(sx - at.x) < 1) return
  }
  throw new Error(`the visitor never reached ${x}`)
}

// Walks to where the point is in view and taps it.
async function tap(name, point, walk = true) {
  if (walk) await walkTo(point.stand)
  const { x, y } = toScreen(point)
  const before = picks.length, tapped = taps.length
  await press(x, y)
  const got = picks[before] ?? '(no TM_PICK)', at = taps[tapped]
  return check(got === `TM_PICK ${point.name}` && at && Math.hypot(at[0] - point.x, at[1] - point.y) < 0.05, `${name} at css (${x.toFixed(1)}, ${y.toFixed(1)}): ${got}`)
}

// Through the arch beside the entrance, by a tap on it.
async function toFoyer() {
  passed = (await tap('the arch to the foyer', points.arch)) && passed
  await page.waitForTimeout(2500)
  camera = { ...panels.foyer.list.at(-1) }
  await walkTo(points.foyer3.stand)
}

// The bundle opens at the site root on the landing page (apps/web/src/app/page.tsx and
// main/landing/); Start Visit is the only way into the hall from there. The button's centre comes from
// lua/landing.lua's own layout, so this follows the page instead of guessing a hall tap.
async function enterHall() {
  if (!(await waitFor(() => landing.includes('TM_LANDING open'), 15000))) throw new Error('the landing page did not open')
  await page.waitForTimeout(1000) // the page's own rise-in has settled before its buttons take a press
  await press(points.start.x, points.start.y)
  if (!(await waitFor(() => landing.includes('TM_LANDING start'), 5000))) throw new Error('Start Visit did not enter the hall')
  await page.waitForTimeout(4500)
}

const artWait = 15000 + artDelay
let passed = true

// Run 1: everything served.
pieceMap = mapAll()
await open()
await page.waitForTimeout(4000)
await page.screenshot({ path: `${out}/html5-portrait.png` })
passed = check(landing.includes('TM_LANDING open'), `the landing page opens: ${landing.join(' | ') || '(no TM_LANDING)'}`) && passed
await enterHall()
// The first thing in view: once its painting has arrived, tap it. The tap opens the painting viewer on that piece, then
// the artist's wall fills its arrows.
passed = check(await waitFor(() => points.meadow.name in art, artWait), `TM_ART ${points.meadow.name} ${art[points.meadow.name] ?? '(none)'} ms`) && passed
passed = (await tap(`painting ${points.meadow.name}`, points.meadow)) && passed
const opened = await waitFor(() => viewer.some((l) => l.startsWith('TM_VIEWER image')) && viewer.some((l) => l.startsWith('TM_VIEWER wall')), 10000)
await page.screenshot({ path: `${out}/html5-viewer.png` })
passed = check(opened && viewer.some((l) => l.startsWith('TM_VIEWER show ')), `the painting viewer opens: ${viewer.join(' | ') || '(no TM_VIEWER)'}`) && passed
await page.keyboard.down('Escape'); await frames(2); await page.keyboard.up('Escape'); await frames(2)
passed = check(await waitFor(() => viewer.includes('TM_VIEWER close'), 5000), 'Escape closes the viewer') && passed
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/html5-gallery.png` })

await toFoyer()
passed = check(await waitFor(() => points.foyer3.name in art, artWait), `TM_ART ${points.foyer3.name} ${art[points.foyer3.name] ?? '(none)'} ms`) && passed
await walkTo(points.cat.stand)
await page.screenshot({ path: `${out}/html5-portrait-walked.png` })
// The hall's residents stream their sheets once they come within a screen of the view (main/npcs).
passed = check(await waitFor(() => npcs.some((l) => l.startsWith('TM_NPC ready')), 10000) && !npcs.some((l) => l.startsWith('TM_NPC_FAIL')), `the hall's NPCs arrive: ${npcs.join(' | ') || '(no TM_NPC)'}`) && passed
passed = (await tap('cat through the booth window', points.cat, false)) && passed
// The cat opens the help guide (main/sheets/), walked to first when it is out of reach; Escape closes it.
passed = check(await waitFor(() => sheets.some((l) => l.startsWith('TM_SHEET help')), 6000), `the help guide opens: ${sheets.join(' | ') || '(no TM_SHEET)'}`) && passed
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/html5-help.png` })
await page.keyboard.down('Escape'); await frames(2); await page.keyboard.up('Escape'); await frames(2)
passed = check(await waitFor(() => sheets.includes('TM_SHEET close'), 3000), 'Escape closes the help guide') && passed
await frames(4); await page.waitForTimeout(1800) // the input focus goes back to the hall a frame later; a guest's toast fades
passed = (await tap('booth painted over the cat', points.booth)) && passed
passed = check(await waitFor(() => points.foyer1.name in art, artWait), `TM_ART ${points.foyer1.name} ${art[points.foyer1.name] ?? '(none)'} ms`) && passed
// The front door leads back to the landing page (main/landing/); Enter there goes back into the hall.
const opens = landing.filter((l) => l === 'TM_LANDING open').length
passed = (await tap('door', points.door)) && passed
passed = check(await waitFor(() => landing.filter((l) => l === 'TM_LANDING open').length > opens, 9000), 'the front door returns to the landing page') && passed
await page.waitForTimeout(1000)
const starts = landing.filter((l) => l === 'TM_LANDING start').length
await page.keyboard.down('Enter'); await frames(2); await page.keyboard.up('Enter')
passed = check(await waitFor(() => landing.filter((l) => l === 'TM_LANDING start').length > starts, 5000), 'Enter goes back into the hall') && passed
await page.waitForTimeout(3500)
const failed = Object.keys(artFail).filter(judged)
const absent = Object.keys(artFail).filter((n) => !judged(n))
passed = check(failed.length === 0, `no painting this checkout has failed${failed.length ? `: ${failed.join(', ')}` : ''}`) && passed
if (absent.length) console.log(`     not in this checkout (404 expected): ${absent.join(', ')}`)
await page.close()

// Run 2: one painting's URL answers 404 (the mapping is renamed, the file is untouched).
const missing = points.meadow.name
pieceMap = mapAll()
for (const k of Object.keys(pieceMap)) if (k.startsWith(`/pieces/${missing}`)) delete pieceMap[k]
expect404 = true
if (errors.length) console.error('run 1 errors:\n' + errors.join('\n'))
const run1Errors = errors.length
await open()
// The bundle opens on the landing page; Start Visit leads into the hall.
await page.waitForTimeout(4000)
await enterHall()
const settled = await waitFor(() => missing in artFail, artWait + 4000)
passed = check(settled && !(missing in art), `404 for ${missing}: ${artFail[missing] ?? '(no TM_ART_FAIL)'}`) && passed
await page.screenshot({ path: `${out}/html5-placeholder.png` })
await toFoyer()
passed = check(await waitFor(() => points.foyer3.name in art, artWait), `another painting still arrives: ${points.foyer3.name} ${art[points.foyer3.name] ?? '(none)'} ms`) && passed
passed = (await tap('door after the failed painting', points.door)) && passed
await page.close()

// Run 3: a signed-in member whose outfit slot says Kiki.
member = 'member-1'
expect404 = false
pieceMap = mapAll()
const run2Errors = errors.length
await open()
await enterHall()
const dressed = await waitFor(() => outfits.some((line) => line === 'TM_RIG outfit kiki kiki -'), artWait)
passed = check(boots.includes('TM_BOOT doors=2'), `the live hall doors arrive: ${boots.join(' | ') || '(no TM_BOOT)'}`) && passed
passed = check(dressed, `the member's outfit is worn: ${outfits.join(' | ') || '(no TM_RIG outfit)'}`) && passed
await page.waitForTimeout(1000)
await page.screenshot({ path: `${out}/html5-outfit.png` })
const run3Errors = errors.length
await page.close()

// Runs 4-6: the other bodies, each in a costume of its own rig.
for (const [character, costume, bow] of [['cat', 'tutu', 'flower-crown'], ['otter', 'gold-cape', 'hibiscus-pink'], ['bruce', 'cardigan-red', 'blue-cap']]) {
  wearing = { character, costume, bow, top: null }
  await open()
  await enterHall()
  const line = `TM_RIG outfit ${costume} ${bow} -`
  const worn = await waitFor(() => rigs.includes(character) && outfits.includes(line), artWait)
  passed = check(worn, `a member wearing the ${character}: rigs ${rigs.join(', ') || '(none)'}; ${outfits.join(' | ') || '(no TM_RIG outfit)'}`) && passed
  await page.waitForTimeout(1000)
  await page.screenshot({ path: `${out}/html5-${character}.png` })
  if (errors.length) console.error(`${character} run errors:\n` + errors.join('\n'))
  passed = !errors.length && passed
  await page.close()
}

await browser.close()
server.close()
if (errors.length) console.error('run 2 errors:\n' + errors.join('\n'))
if (!passed || run1Errors || run2Errors || run3Errors) process.exit(1)
console.log(`ok: ${out}/html5-portrait.png, ${out}/html5-portrait-walked.png, ${out}/html5-gallery.png, ${out}/html5-placeholder.png`)
