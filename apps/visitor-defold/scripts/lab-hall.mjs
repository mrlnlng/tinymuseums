// The hall's own rows (PARITY.md "Hall"), end to end in headless Chromium as a 390x844 phone at DPR 3, on a
// test-hooks build (SETTINGS=bench/defold/test-hooks.settings): the light and air, the painting's words,
// the statue's notes, the matcha cup carried in the paw, the cafe cat's loop, the coin spinning away, the
// jump's landing puff, the input (flick, tap on the character, wheel), the beacons and the gift shop end.
// Usage: node scripts/lab-hall.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-hall')
await mkdir(out, { recursive: true })
const W = 390, H = 844
const fh = Math.max(6.4, 3.6 / (W / H))
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

const visits = []
const events = []
// The fixture's doors, the pond door kept by a guide and named, so the guide and the plaque show.
const doors = JSON.parse(bootstrap()).doors.map((d) => (d.to === 'pond'
  ? { ...d, label: 'The pond', guide: { npc: 'percy', lines: ['The pond is just through here.', 'Mind the frogs!'] } }
  : d))
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
  if (path === '/api/bootstrap') return json(200, { v: 1, doors })
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit') { visits.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/events') { events.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') { await read(); return res.writeHead(401).end() }
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(artist[1]); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  try {
    const file = path.startsWith('/pieces/') ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let page, lines = [], errors = [], camera, playerX
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
async function waitFor(cond, ms = 8000) {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}
const has = (re, from = 0) => lines.slice(from).find((l) => re.test(l))
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function press(x, y, x2 = x, y2 = y, hold = 100) {
  await page.mouse.move(x, y); await page.mouse.down(); await frames(2)
  if (x2 !== x || y2 !== y) { await page.mouse.move(x2, y2, { steps: 4 }); await frames(1) } else await page.waitForTimeout(hold)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
}
async function key(k, ms = 60) { await page.keyboard.down(k); await page.waitForTimeout(ms); await frames(2); await page.keyboard.up(k); await frames(2) }
async function hook(h) { await page.evaluate((h) => { window.__tmHook = h }, h); await frames(3) }
async function shot(name) { await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}.png`) }) }
async function open(query = '') {
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    lines.push(text)
    const cam = /TM_STATS .* camera=(-?[\d.]+)/.exec(text)
    if (cam) camera = Number(cam[1])
    const me = /^TM_SELF x=(-?[\d.]+)/.exec(text)
    if (me) playerX = Number(me[1])
    if (text === 'ERROR:RESOURCE: Empty resource path' || /status of (404|401)/.test(text)) return
    if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.addInitScript(() => { window.__opened = []; window.open = (url) => { window.__opened.push(url); return null } })
  await page.goto(`http://127.0.0.1:${server.address().port}/${query}`)
  await waitFor(() => has(/^TM_BOOT/), 20000)
  await waitFor(() => has(/^TM_STATS/), 10000)
}
async function goTo(x) { await hook(`goto:${x}`); await page.waitForTimeout(1300); return camera }
async function where() {
  const from = lines.length
  await hook('where')
  await page.waitForTimeout(300)
  const at = {}
  for (const l of lines.slice(from)) {
    const m = /^TM_WHERE (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(l)
    if (m) at[m[1]] = { x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }
  }
  return at
}
async function tapWorld(p, dy = 0) { const s = toScreen({ x: p.x, y: p.y + dy }, camera); await press(s.x, s.y) }
const lastPick = () => [...lines].reverse().find((l) => l.startsWith('TM_PICK'))

await open()
// The entrance: the tree's glow and the props' shadows, the edge shade over everything.
await page.waitForTimeout(800)
check(await waitFor(() => has(/^TM_FX lights=\d+ shadows=[1-9]/)), `contact shadows under the lobby's props: ${has(/^TM_FX/) ?? 'none'}`)
await shot('entrance')

// The map in the corner: the hall and the fashion area behind it, the room the visitor is in; a tap on
// its heading folds it away (and does not walk), another brings it back.
check(await waitFor(() => has(/^TM_MAP drawn rooms=\d+ passages=1/)), `the minimap draws the plan: ${has(/^TM_MAP drawn/) ?? 'none'}`)
check(await waitFor(() => has(/^TM_MAP here The entrance/)), 'the map names the entrance')
{
  const from = lines.length
  await press(80, 30)
  check(await waitFor(() => has(/^TM_MAP folded/, from), 1500) && !has(/^TM_TAP/, from), 'a tap on the heading folds the map, and does not walk')
  await page.waitForTimeout(400)
  await shot('minimap-folded')
  await press(80, 30)
  check(await waitFor(() => has(/^TM_MAP open/, from), 1500), 'another tap brings it back')
  await page.waitForTimeout(400)
}

// The first painting: its spotlight, then its title written in once it is well inside the view.
let at = await where()
await goTo(at.piece.x)
check(await waitFor(() => has(/^TM_FX lights=[1-9]/)), `a spotlight over each painting near the camera: ${[...lines].reverse().find((l) => l.startsWith('TM_FX')) ?? 'none'}`)
check(await waitFor(() => has(/^TM_PLACARD p1 Jiji Learns to Fish/)), `the first painting's title is written: ${has(/^TM_PLACARD/) ?? 'none'}`)
await page.waitForTimeout(1200)
await shot('painting')

// A jump: the landing kicks up dust.
let from = lines.length
await key('Space')
check(await waitFor(() => has(/^TM_FX puff/, from), 3000), 'a dust puff where the jump lands')

// The far end, as each page arrives: the statue, the cafe and the gift shop are known.
for (let i = 0; i < 8 && !(at.g6 && at.c7 && at.statue); i++) { await goTo(400); await page.waitForTimeout(800); at = await where() }
check(at.statue && at.c6 && at.c7 && at.g6, `the hall's tap targets: ${Object.keys(at).join(' ')}`)
await goTo(at.g6.x + 40)
await page.waitForTimeout(600)
check(camera >= at.g6.x, `the walk ends at the gift shop counter, centred: camera ${camera} button ${at.g6.x}`)
await shot('gift-shop')
check(has(/^TM_MAP here Gallery \d+/) && has(/^TM_MAP here The gift shop/), `the map follows the visitor from room to room: ${[...new Set(lines.filter((l) => l.startsWith('TM_MAP here')))].join(', ')}`)

await goTo(at.statue.x - 0.6)
from = lines.length
await tapWorld(at.statue, at.statue.h * 0.25)
check(await waitFor(() => has(/^TM_FX chime/, from), 3000), `the statue sings and its notes rise: ${lastPick()}`)
await page.waitForTimeout(700)
await shot('statue-notes')

await goTo(at.c6.x)
from = lines.length
check(await waitFor(() => ['2', '3', '4'].every((n) => has(new RegExp(`^TM_CAT ${n}$`), from)), 6000), 'the cafe cat loops through its four frames')

from = lines.length
await tapWorld(at.c7)
check(/TM_PICK matcha/.test(lastPick() ?? ''), `the matcha: ${lastPick()}`)
check(await waitFor(() => has(/^TM_CUP to-bunny/, from), 2000) && await waitFor(() => has(/^TM_CUP held/, from), 3000), 'the cup flies into the paw')
await page.waitForTimeout(300)
await shot('matcha-held')
await key('ArrowLeft', 400)
await page.waitForTimeout(400)
await shot('matcha-held-left')
from = lines.length
await goTo(at.c6.x)
await tapWorld(at.c7)
check(await waitFor(() => has(/^TM_CUP back/, from), 2000) && await waitFor(() => has(/^TM_CUP away/, from), 3000), 'a second tap sends the cup home')

// The hall's guest board carries its notes, none behind the sit area. The notes are fetched when the
// board is shown (H2-31: not at boot), so walk it into view before checking.
{
  const pinsFrom = lines.length
  await goTo(at.b1.x)
  check(await waitFor(() => has(/^TM_GB pins 11/, pinsFrom), 8000),
    `the board's notes are fetched once it is shown: ${has(/^TM_GB pins/, pinsFrom) ?? 'none'}`)
  await page.waitForTimeout(800)
  await shot('board-pins')
}

// The beanbag: a tap walks over and hops on (secret beanbag), another gets up.
{
  const b3 = (await where()).b3
  const bag = { x: b3.x - b3.w / 2 + 0.22 * b3.w, y: b3.y - b3.h / 2 + 0.3 * b3.h }
  let from = lines.length
  await tapWorld(bag)
  check(await waitFor(() => has(/^TM_PICK beanbag approaching/, from), 1500), `a tap on the beanbag: ${lastPick()}`)
  check(await waitFor(() => has(/^TM_SIT seated/, from), 4000), 'the visitor hops on and sits')
  await page.waitForTimeout(500)
  await shot('beanbag-seated')
  from = lines.length
  await tapWorld(bag, 0.2)
  check(await waitFor(() => has(/^TM_PICK beanbag leaving/, from), 1500) && await waitFor(() => has(/^TM_SIT standing/, from), 3000), `another tap gets up: ${lastPick()}`)
}

// A helmet on its pedestal: onto the head (secret helm), its stand bare; a tap on the stand takes it home.
{
  for (let i = 0; i < 6 && !at['helm-stand']; i++) { await goTo(8 + i * 12); at = { ...at, ...(await where()) } }
  const stand = at['helm-stand']
  if (check(stand, `a pedestal holds the helmet: ${JSON.stringify(stand ?? null)}`)) {
    await goTo(stand.x + 1.6)
    const s = (await where())['helm-stand'] ?? stand
    let from = lines.length
    await tapWorld(s, s.h * 0.3)
    check(await waitFor(() => has(/^TM_PICK helm to-bunny/, from), 1500), `a tap on the helmet: ${lastPick()}`)
    check(await waitFor(() => has(/^TM_HELM held/, from), 3000), 'it flies onto the head')
    await page.waitForTimeout(400)
    await shot('helm-worn')
    from = lines.length
    await tapWorld(s, s.h * 0.3)
    check(await waitFor(() => has(/^TM_HELM back/, from), 1500) && await waitFor(() => has(/^TM_HELM away/, from), 3000), 'a tap on its stand takes it home')
  }
}

let guideSpot
// The pond door: kept by Percy, so it does not open; the "…" when near, then the talk, line by line, ending
// with the invite a guest hears and the offer to go through. Its name plaque over it; petals in front.
{
  const pond = at['door-pond']
  await goTo(pond.x + 0.4)
  await page.waitForTimeout(1500)
  check(await waitFor(() => has(/^TM_NPC shown percy/), 6000), `the guide stands by the door: ${has(/^TM_NPC shown percy/) ?? 'none'}`)
  check(await waitFor(() => has(/^TM_GUIDE hint percy/), 3000), 'the "…" shows as the visitor comes near')
  check(await waitFor(() => has(/^TM_FX lights=\d+ shadows=\d+ petals=[1-9]/), 3000), 'petals drift in front of the pond door')
  await shot('guide-door')
  from = lines.length
  await tapWorld({ x: pond.x - pond.w / 4, y: pond.y + pond.h / 4 })
  await page.waitForTimeout(400)
  check(!has(/^TM_DOOR pond/, from) && !has(/^TM_GUIDE talk/, from), `the guided door does not open: ${lastPick()}`)
  const spot = at['guide-pond']
  from = lines.length
  await tapWorld(spot)
  check(await waitFor(() => has(/^TM_GUIDE talk percy pond/, from), 2000), `a tap on the guide starts the talk: ${lastPick()}`)
  check(await waitFor(() => has(/^TM_GUIDE line 1\/3 The pond is just through here\./, from), 2000), 'the first line')
  const liveText = () => page.evaluate(() => document.getElementById('tm-status')?.textContent)
  check((await liveText()) === 'The pond is just through here.', 'the guide line is announced')
  await shot('guide-talk-1')
  const next = async () => { await press(W - 60, H - 50) }
  await next()
  check(await waitFor(() => has(/^TM_GUIDE line 2\/3 Mind the frogs!/, from), 2000), 'Next: the second line')
  check((await liveText()) === 'Mind the frogs!', 'the next line is announced')
  await next()
  check(await waitFor(() => has(/^TM_GUIDE line 3\/3 Psst, you can have your very own room here!/, from), 2000), 'a guest hears the account invite last')
  await shot('guide-talk-last')
  await key('Escape')
  check(await waitFor(() => has(/^TM_GUIDE closed/, from), 1500), 'Escape stops talking')
  guideSpot = spot
}

// The pointer over the gift shop's link (html5 only; the web's <a> over the canvas).
await goTo(at.g6.x)
from = lines.length
const g = toScreen(at.g6, camera)
await page.mouse.move(g.x - 40, g.y - 300); await frames(2); await page.mouse.move(g.x, g.y, { steps: 3 }); await frames(3)
check(await waitFor(() => has(/^TM_CURSOR pointer/, from), 2000) && (await page.evaluate(() => document.getElementById('canvas').style.cursor)) === 'pointer', 'the pointer cursor over the gift shop link')
await page.mouse.move(g.x, 40); await frames(3)
// Off it the canvas is the web's .hall-canvas again: cursor grab (S7, lab-cursor compares both sides).
check(await waitFor(() => has(/^TM_CURSOR grab/, from), 2000) && (await page.evaluate(() => document.getElementById('canvas').style.cursor)) === 'grab', 'and the hall\'s grab again off it')

// The character: a tap on its middle jumps; an upward flick from it hops (sideways when leaned).
await goTo(at.c6.x - 2)
await page.waitForTimeout(800)
let me = (await where()).character
let c = toScreen(me, camera)
from = lines.length
await press(c.x, c.y)
check(await waitFor(() => has(/^TM_PICK character/, from), 1500), `a tap on the character jumps: ${lastPick()}`)
await page.waitForTimeout(900)
me = (await where()).character
c = toScreen(me, camera)
from = lines.length
await page.mouse.move(c.x, c.y); await page.mouse.down(); await frames(1)
await page.mouse.move(c.x + 30, c.y - 90, { steps: 2 }); await page.mouse.up(); await frames(2)
check(await waitFor(() => has(/^TM_FLICK 1$/, from), 1500), `an upward flick leaning right hops right: ${has(/^TM_FLICK/, from) ?? 'none'}`)
await page.waitForTimeout(900)

// The mouse wheel walks.
const before = camera
await page.mouse.move(W / 2, H / 3)
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 100); await frames(2) }
await page.waitForTimeout(1300)
check(camera > before + 0.5, `the wheel walks: camera ${before.toFixed(2)} -> ${camera.toFixed(2)}`)

// The coin: found, then gone once its card closes, the hall standing still while the card is up.
at = await where()
if (check(at.coin, `the coin is somewhere on the wall: ${JSON.stringify(at.coin ?? null)}`)) {
  await goTo(at.coin.x + (at.coin.y < 1.4 ? 1.5 : 0)) // a coin on the floor: stand clear, a tap on the character jumps
  at = await where()
  from = lines.length
  await tapWorld(at.coin)
  check(/TM_PICK coin/.test(lastPick() ?? ''), `the coin: ${lastPick()}`)
  await page.waitForTimeout(1300)
  const still = camera
  await key('ArrowRight', 600)
  await page.waitForTimeout(1300)
  check(Math.abs(camera - still) < 0.05, `the hall stands still under the coin's card: ${still.toFixed(2)} -> ${camera.toFixed(2)}`)
  check(!has(/^TM_COIN gone/, from), 'the coin waits for its card to close')
  await key('Escape')
  check(await waitFor(() => has(/^TM_COIN gone/, from), 3000), 'and then spins away')
}

// Last in the hall: the guide's offer takes the visitor through the door.
if (guideSpot) {
  await goTo(at['door-pond'].x + 0.4)
  await page.waitForTimeout(800)
  from = lines.length
  await tapWorld(guideSpot)
  await press(W - 60, H - 50); await press(W - 60, H - 50)
  await page.waitForTimeout(300)
  await press(W - 80, H - 50)
  check(await waitFor(() => has(/^TM_GUIDE go pond/, from), 2000) && await waitFor(() => has(/^TM_DOOR pond/, from), 2000), `the offer takes the visitor through: ${has(/^TM_DOOR pond/, from) ?? 'none'}`)
}

// The beacons: each painting looked at counts once; the visit report, then its last word as the page hides.
check(events.some((e) => e?.kind === 'display_view' && typeof e.artistId === 'string'), `display_view events: ${events.length}`)
const slots = lines.filter((l) => l.startsWith('TM_EVENT display_view')).map((l) => l.split('slot=')[1])
check(slots.length > 0 && new Set(slots).size === slots.length, `once per painting: ${slots.join(',')}`)
check(visits.length >= 1 && /^[0-9a-f-]{36}$/.test(visits[0]?.id ?? ''), `a visit report 3 s in: ${JSON.stringify(visits[0] ?? null).slice(0, 160)}`)
const n = visits.length
await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
await page.waitForTimeout(1000)
const last = visits.at(-1)
check(visits.length > n && last.features?.matcha >= 2 && last.features?.statue >= 1 && last.features?.coin >= 1 && last.paintings >= 1 && last.interactions > 5 && last.furthest === 'gift_shop',
  `the last report as the page hides: ${JSON.stringify(last).slice(0, 300)}`)
await writeFile(join(out, 'beacons.json'), JSON.stringify({ visits, events }, null, 1))

await writeFile(join(out, 'console.txt'), lines.join('\n'))
check(errors.length === 0, `errors: ${errors.join(' | ') || 'none'}`)
await page.close()

// ?paintings=N stretches the hall in test builds.
await open('?paintings=60')
check(await waitFor(() => has(/^TM_PAINTINGS 60$/), 4000), '?paintings=60 repeats the first page to 60 paintings')
check(errors.length === 0, `errors: ${errors.join(' | ') || 'none'}`)
await page.close()
await browser.close()
server.close()
if (!passed) process.exit(1)
