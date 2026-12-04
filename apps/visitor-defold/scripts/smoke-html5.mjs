// Serves an HTML5 bundle, opens it in headless Chromium as a phone held upright (390x844 CSS px at
// devicePixelRatio 3), and checks it end to end:
//   - opens on the landing page (the site root), presses Start Visit and expects the hall;
//   - taps the door (which returns to the landing page) and Enter (which enters the hall again),
//     then (after walking right) the cat through the booth's window and a painted
//     part of the booth over the cat, expecting the TM_PICK lines hall.script logs for each tap;
//   - walks on to the first painting, taps it (TM_PICK piece-<id>) and screenshots it, then checks the
//     painting viewer opens on it (TM_VIEWER: its picture and the artist's wall) and closes on Escape;
//   - screenshots the start, the walked and the gallery view;
//   - expects a TM_ART line for every streamed painting, and the painting tap only after its TM_ART;
//   - then reloads with one painting's URL answering 404, expecting TM_ART_FAIL for it, the other
//     paintings still arriving, its bundled placeholder frame on screen and the door tap still working;
//   - then reloads as a signed-in member whose outfit slot says Kiki (dress and bow), expecting the rig to
//     wear it (TM_RIG outfit kiki kiki -) and screenshotting it;
//   - then as members wearing the cat, the otter and Bruce, expecting that body's rig (TM_RIG ready <kind>)
//     dressed in their outfit, and screenshotting each.
// Paintings are served from assets/pieces at /pieces/ (every size tier), as the web host would. ART_DELAY_MS=<ms> holds
// each painting response back that long, to check slow-network behaviour.
// Tap points come from main/hit.lua + main/fixture.lua themselves (run under the pinned LuaJIT), and
// are placed on screen with the same camera rules as lua/camera.lua.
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
// pixel of rounding on screen cannot flip the result.
const points = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open("${app}" .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
${fixtureLua()}
local function find(item_name, want)
  local it
  for _, i in ipairs(fixture.items) do if i.name == item_name then it = i end end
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
  assert(best, "no steady point on " .. item_name .. " for " .. want)
  return string.format('{"x":%.4f,"y":%.4f}', best.x, best.y)
end
-- The first painting along the hall (the lowest x among the piece-* items).
local piece
for _, i in ipairs(fixture.items) do
  if i.name:match("^piece%-") and (not piece or i.x < piece.x) then piece = i end
end
local remotes, remote_x = {}, {}
for _, i in ipairs(fixture.items) do
  if i.remote then remotes[#remotes + 1] = '"' .. i.name .. '"'; remote_x[#remote_x + 1] = i.x end
end
-- The landing page's Start Visit button, from lua/landing.lua's own layout at this stage size.
local Landing = require "lua.landing"
local B = Landing.boxes(${W}, ${H})
local start = string.format('{"x":%.4f,"y":%.4f}', B.start.x + B.start.w / 2, B.start.y + B.start.h / 2)
io.write('{"piece":', find(piece.name, piece.name), ',"pieceName":"', piece.name, '","remotes":[', table.concat(remotes, ","), '],"remoteX":[', table.concat(remote_x, ","), '],"door":', find("door", "door"), ',"cat":', find("help-cat-1", "help-cat-1"),
  ',"booth":', find("help-cat-1", "none"), ',"start":', start, ',"startX":', fixture.world.start_x, '}')
`], { encoding: 'utf8' }))

// lua/camera.lua, in CSS pixels: the view is 3.6 units wide on this portrait screen.
const fh = Math.max(6.4, 3.6 / (W / H))
const viewWidth = fh * W / H
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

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
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
  // The hall arranger asks whether this visitor may arrange the hall (main/room/arranger.gui_script).
  if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
  // Presence off, as a site without a room server answers (scripts/lab-presence.mjs tests it on).
  if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
  // The wallet (main/gui/economy.gui_script): an empty one for the member, and claims answered as granted.
  if (path === '/api/wallet') {
    if (!member) return res.writeHead(401).end()
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } }))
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
let page, errors, picks, taps, art, artFail, outfits, rigs, viewer, npcs, sheets, landing
const boots = []
let expect404 = false

async function open() {
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  errors = []; picks = []; taps = []; art = {}; artFail = {}; outfits = []; rigs = []; viewer = []; npcs = []; sheets = []; landing = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    const [tag, a, b] = text.split(' ')
    if (process.env.SMOKE_DEBUG) console.log(text)
    if (tag === 'TM_PICK') picks.push(text)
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
    else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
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

// The engine runs one frame per animation frame and samples the mouse once a frame, so a press and its
// release must each span a whole frame to be seen. A fixed wait is not enough: on CI's software
// renderer one frame can outlast it (a painting decoding), and press and release then share a frame.
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(100)
  await frames(2)
  await page.mouse.up()
  await frames(2)
  await page.waitForTimeout(300)
}

// Where the camera is: a tap at the screen's centre logs (TM_TAP) the camera's own x.
async function cameraX() {
  const before = taps.length
  await press(W / 2, 60)
  if (taps.length === before) throw new Error('no TM_TAP for the calibration tap')
  return taps[taps.length - 1][0]
}

// Walks with the arrow keys until the camera is within `slack` of `x`.
async function walkTo(x, slack) {
  for (let i = 0; i < 40; i++) {
    const at = await cameraX()
    if (process.env.SMOKE_DEBUG) console.log(`camera ${at}`)
    if (Math.abs(at - x) <= slack) return at
    const key = at < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key)
    // The camera holds still until the bunny nears the view's edge (traversal lookAhead), so a
    // short press only shuffles the bunny; each press must carry it past that window.
    await page.waitForTimeout(Math.min(800, 250 + Math.abs(at - x) * 150))
    await page.keyboard.up(key)
    await page.waitForTimeout(700)
  }
  throw new Error(`camera never reached ${x}`)
}

async function tap(name, point, cameraX, want) {
  const { x, y } = toScreen(point, cameraX)
  const before = picks.length
  await press(x, y)
  const got = picks.slice(before).join(' | ') || '(no TM_PICK)'
  return check(got === `TM_PICK ${want}`, `${name} at css (${x.toFixed(1)}, ${y.toFixed(1)}): ${got}`)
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
passed = (await tap('door', points.door, points.startX, 'door')) && passed
// The front door leads back to the landing page (main/landing/); Enter there goes back into the hall.
const opens = landing.filter((l) => l === 'TM_LANDING open').length
await page.waitForTimeout(2000)
passed = check(await waitFor(() => landing.filter((l) => l === 'TM_LANDING open').length > opens, 5000), 'the front door returns to the landing page') && passed
await page.keyboard.down('Enter'); await frames(2); await page.keyboard.up('Enter')
await page.waitForTimeout(4500)

// Walk right until the cat and booth points are in view, then tap them from the camera's real x.
const target = (points.cat.x + points.booth.x) / 2
const at = await walkTo(target, viewWidth / 2 - 0.8)
await page.screenshot({ path: `${out}/html5-portrait-walked.png` })
// The hall's residents stream their sheets once they come within a screen of the view (main/npcs).
passed = check(await waitFor(() => npcs.some((l) => l.startsWith('TM_NPC ready')), 10000) && !npcs.some((l) => l.startsWith('TM_NPC_FAIL')), `the hall's NPCs arrive: ${npcs.join(' | ') || '(no TM_NPC)'}`) && passed
passed = (await tap('cat through the booth window', points.cat, at, 'help-cat-1')) && passed
// The cat opens the help guide (main/sheets/); Escape closes it before the hall is tapped again.
passed = check(await waitFor(() => sheets.some((l) => l.startsWith('TM_SHEET help')), 3000), `the help guide opens: ${sheets.join(' | ') || '(no TM_SHEET)'}`) && passed
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/html5-help.png` })
await page.keyboard.down('Escape'); await frames(2); await page.keyboard.up('Escape'); await frames(2)
passed = check(await waitFor(() => sheets.includes('TM_SHEET close'), 3000), 'Escape closes the help guide') && passed
await frames(4); await page.waitForTimeout(300) // the input focus goes back to the hall a frame later
passed = (await tap('booth painted over the cat', points.booth, at, 'none')) && passed
await page.waitForTimeout(1800) // the cat's secret `help` invites a guest to join; the toast takes taps up top until it fades
const shown = npcs.find((l) => l.startsWith('TM_NPC shown'))
if (shown) {
  await walkTo(Number(shown.split(' ')[3]), 0.6)
  await page.screenshot({ path: `${out}/html5-npc.png` })
}

// On into the first gallery bay: once its painting has arrived, frame it, screenshot it and tap it.
passed = check(await waitFor(() => points.pieceName in art, artWait), `TM_ART ${points.pieceName} ${art[points.pieceName] ?? '(none)'} ms`) && passed
const atPiece = await walkTo(points.piece.x, 0.5)
await page.screenshot({ path: `${out}/html5-gallery.png` })
passed = (await tap(`painting ${points.pieceName}`, points.piece, atPiece, points.pieceName)) && passed
// The tap opens the painting viewer on that piece, then the artist's wall fills its arrows.
const opened = await waitFor(() => viewer.some((l) => l.startsWith('TM_VIEWER image')) && viewer.some((l) => l.startsWith('TM_VIEWER wall')), 10000)
await page.screenshot({ path: `${out}/html5-viewer.png` })
passed = check(opened && viewer.some((l) => l.startsWith('TM_VIEWER show ')), `the painting viewer opens: ${viewer.join(' | ') || '(no TM_VIEWER)'}`) && passed
await page.keyboard.down('Escape'); await frames(2); await page.keyboard.up('Escape'); await frames(2)
passed = check(await waitFor(() => viewer.includes('TM_VIEWER close'), 5000), 'Escape closes the viewer') && passed
const all = await waitFor(() => points.remotes.every((n) => n in art), artWait)
const failed = Object.keys(artFail).filter(judged)
const absent = Object.keys(artFail).filter((n) => !judged(n))
passed = check(all && failed.length === 0, `all ${points.remotes.length} paintings arrived: ${points.remotes.map((n) => `${n} ${art[n] ?? 'missing'}ms`).join(', ')}${failed.length ? `; failed: ${failed.join(', ')}` : ''}`) && passed
if (absent.length) console.log(`     not in this checkout (404 expected): ${absent.join(', ')}`)
await page.close()

// Run 2: one painting's URL answers 404 (the mapping is renamed, the file is untouched).
const missing = points.remotes[1]
pieceMap = mapAll()
for (const k of Object.keys(pieceMap)) if (k.startsWith(`/pieces/${missing}`)) delete pieceMap[k]
expect404 = true
if (errors.length) console.error('run 1 errors:\n' + errors.join('\n'))
const run1Errors = errors.length
await open()
// The bundle opens on the landing page; Start Visit leads into the hall.
await page.waitForTimeout(4000)
await enterHall()
// Paintings load as the camera nears them, so walk to the missing one before judging.
await walkTo(points.remoteX[1], 0.5)
const others = points.remotes.filter((n) => n !== missing)
const settled = await waitFor(() => missing in artFail && others.every((n) => n in art), artWait + 4000)
passed = check(settled && !(missing in art), `404 for ${missing}: ${artFail[missing] ?? '(no TM_ART_FAIL)'}; others arrived: ${others.every((n) => n in art)}`) && passed
await page.screenshot({ path: `${out}/html5-placeholder.png` })
await walkTo(points.startX, 0.3)
passed = (await tap('door after the failed painting', points.door, points.startX, 'door')) && passed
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
