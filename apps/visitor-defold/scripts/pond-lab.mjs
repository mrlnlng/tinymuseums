// The pond room's lab: serves a test-hooks HTML5 bundle (tiny.test_hooks = 1) with a fixture pond API,
// opens it as a phone held upright (390x844 at DPR 3) and checks the room end to end:
//   - enters the pond (window.__tmRoom = "pond"), screenshots the arrival, walks along the bank;
//   - leaves through the forest gate and expects the hall back;
//   - as a guest: opens the fishing view at a ripple, casts and hooks with taps, reels (window.__tmFishAuto
//     holds the line like a careful player), expects the guest reveal, keeps the catch and closes the view;
//   - as a member: the same loop against the fixture's POST /api/pond/cast and /reel, which refuses a reel
//     sooner than the server's 1.9 s window, as the real route does;
//   - as a member who has found the camera: the gadget button, the viewfinder, a shot of the room, keeping it
//     (POST /api/pond/photos, image/jpeg; the fixture loses the first answer, so the retry must carry the
//     same Idempotency-Key and get the photo already saved), and the album listing it with its picture.
// Usage: node scripts/pond-lab.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/pond-lab')
await mkdir(out, { recursive: true })
const W = 390
const H = 844
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

let member = null
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
// The fixture pond: one member, one ticket at a time.
const pondState = () => ({ pearls: 40 + kept * 3, bait: { worm: 0 }, streak: 0, chain: { level: 0, pot: 0 }, lucky: 0, pity: 0, wageredToday: 0,
  moon: 'other', ownsNet: false, odds: { tiers: {}, payouts: {} } })
let kept = 0, ticket = null, castAt = 0
const pondCalls = []
const photos = [], photoPosts = []
let hasCamera = false
async function pond(req, res, path) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
  pondCalls.push(`${req.method} ${path}`)
  if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, pondState())
  if (path === '/api/pond/photos' && req.method === 'GET') return json(res, 200, { photos: photos.map(({ id, url, at }) => ({ id, url, at })) })
  if (path === '/api/pond/photos' && req.method === 'POST') {
    const key = req.headers['idempotency-key']
    const jpeg = Buffer.concat(chunks)
    photoPosts.push({ key, type: req.headers['content-type'], bytes: jpeg.length, jpeg: jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff })
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(key ?? '')) return json(res, 400, { error: 'invalid' })
    const earlier = photos.find((p) => p.key === key)
    if (earlier) return json(res, 200, { photo: { id: earlier.id, url: earlier.url, at: earlier.at } })
    const id = `p-${photos.length + 1}`
    photos.unshift({ id, key, url: `http://127.0.0.1:${server.address().port}/api/media/${id}`, at: '2026-11-29T09:00:00.000Z', body: jpeg })
    // The first save's answer is lost on the way back, as a dropped connection would lose it.
    if (photos.length === 1 && photoPosts.length === 1) return res.writeHead(502).end()
    return json(res, 201, { photo: { id, url: photos[0].url, at: photos[0].at } })
  }
  if (path === '/api/pond/cast' && req.method === 'POST') {
    ticket = `t-${Date.now()}`; castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: pondState() })
  }
  if (path === '/api/pond/reel' && req.method === 'POST') {
    if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
    ticket = null
    if (!body.landed) return json(res, 200, { lost: true, state: pondState() })
    kept++
    return json(res, 200, { catch: { id: `c-${kept}`, species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, pearls: 7,
      breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
      treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: pondState() })
  }
  return json(res, 404, { error: 'not_found' })
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: member ? { id: member } : null })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/wallet') return member ? json(res, 200, { balance: 5, items: hasCamera ? ['keepsake:camera'] : [], bait: {}, today: {} }) : json(res, 401, { error: 'signed_out' })
  const media = path.match(/^\/api\/media\/(p-\d+)$/)
  if (media) {
    const p = photos.find((x) => x.id === media[1])
    return p ? res.writeHead(200, { 'content-type': 'image/jpeg' }).end(p.body) : res.writeHead(404).end()
  }
  if (path.startsWith('/api/pond/')) return pond(req, res, path)
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const lines = []
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text().trim()
  if (process.env.ALL) console.log('  >', text)
  if (text.startsWith('TM_')) lines.push(text)
  else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path') return
  else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await page.waitForTimeout(100)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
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
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })

await page.goto(`http://127.0.0.1:${server.address().port}/`)
check(await waitLine('TM_ROOM enter hall'), 'the hall loads first')
// Walk the hall right to the forest door (doors.json hall-pond-1, x 17.3) and tap it.
const fh = Math.max(6.4, 3.6 / (W / H))
const cameraY = fh * (0.7766 - 0.5)
const doorX = 17.3
const DOOR_FOOT = -0.26 // lua/layout.lua HALL_DOOR_FOOT
await page.focus('canvas')
await page.keyboard.down('ArrowRight')
const camera = () => Number((lines.filter((l) => l.startsWith('TM_STATS')).at(-1) ?? 'camera=-99').match(/camera=(-?[\d.]+)/)[1])
const end = Date.now() + 30000
while (camera() < doorX - 3 && Date.now() < end) await page.waitForTimeout(100)
await page.keyboard.up('ArrowRight')
await page.waitForTimeout(1500)
lines.length = 0
const cx = await (async () => { await page.waitForTimeout(1100); return camera() })()
let door
for (let y = 0.2; y < 1.2 && !door; y += 0.1) {
  const sx = W / 2 + (doorX - cx) * H / fh, sy = H / 2 - (DOOR_FOOT + y - cameraY) * H / fh
  await press(sx, sy)
  door = lines.find((l) => l.startsWith('TM_DOOR'))
}
check(door === 'TM_DOOR pond enter', `the hall's forest door opens the pond (${door})`)
check(await waitLine('TM_ROOM enter pond'), 'the pond room loads')
check(await waitLine('TM_POND ready'), 'the pond room starts')
await page.waitForTimeout(1500)
await shot('pond-arrive')
lines.length = 0
await hook('__tmPond', '2.4 0')
const walked = await waitLine((l) => /^TM_POND at 2\.4\d /.test(l), 15000)
check(walked, `walks along the bank (${walked})`)
await page.waitForTimeout(600)
await shot('pond-walked')
lines.length = 0
await hook('__tmPond', 'leave')
check(await waitLine('TM_POND leave hall', 20000), 'walks back to the forest gate and leaves')
check(await waitLine('TM_ROOM enter hall'), 'the hall is back')
// Fishing: tap a point of the screen that is not the close button, with real presses.
const tapScreen = () => press(W / 2, H * 0.45)
async function fishRun(who) {
  lines.length = 0
  await hook('__tmRoom', 'pond')
  check(await waitLine('TM_POND ready'), `${who}: the pond room starts`)
  if (who === 'member') check(await waitLine('TM_POND member m-1', 10000), 'member: the pond knows the member')
  await hook('__tmPond', 'spot 1')
  check(await waitLine('TM_FISH open'), `${who}: walking to the first ripple opens the fishing view`)
  await page.waitForTimeout(800)
  await shot(`fish-${who}-idle`)
  await tapScreen()
  check(await waitLine('TM_FISH phase charging'), `${who}: a tap starts the cast meter`)
  await page.waitForTimeout(250)
  await shot(`fish-${who}-charging`)
  await tapScreen()
  const cast = await waitLine('TM_FISH cast')
  check(cast, `${who}: the second tap casts (${cast})`)
  const armed = await waitLine('TM_FISH armed', 8000)
  check(armed && armed.includes(who), `${who}: the cast is armed (${armed})`)
  await page.waitForTimeout(500)
  await shot(`fish-${who}-waiting`)
  // The bite window is 1.25 s and a screenshot on the software renderer can take longer: press first.
  await hook('__tmFishAuto', 1)
  await page.mouse.move(W / 2, H * 0.45)
  const bite = await waitLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 15000)
  check(bite === 'TM_FISH bite', `${who}: a fish bites (${bite})`)
  await page.mouse.down()
  const hooked = await waitLine('TM_FISH hooked', 3000)
  await page.mouse.up()
  check(hooked, `${who}: tapping the bite hooks it (${hooked})`)
  await page.waitForTimeout(900)
  await shot(`fish-${who}-reeling`)
  const reveal = await waitLine((l) => l.startsWith('TM_FISH reveal') || l.startsWith('TM_FISH lost'), 40000)
  await hook('__tmFishAuto', 0)
  check(reveal && reveal.startsWith('TM_FISH reveal') && (who === 'guest') === reveal.endsWith(' guest'), `${who}: the catch is revealed (${reveal})`)
  await page.waitForTimeout(1600)
  await shot(`fish-${who}-reveal`)
  // The first tap settles a card still revealing (RevealCard advance); the next keeps it.
  await tapScreen()
  if (!(await waitLine('TM_FISH kept 1', 600))) await tapScreen()
  check(await waitLine('TM_FISH kept 1'), `${who}: a tap keeps the catch`)
  await page.waitForTimeout(400)
  await shot(`fish-${who}-kept`)
  await press(W - 32, 32)
  check(await waitLine('TM_FISH closed'), `${who}: the close button leaves the view`)
  check(await waitLine('TM_POND fishing closed'), `${who}: the room takes the walk back`)
  await hook('__tmPond', 'leave')
  check(await waitLine('TM_ROOM enter hall', 20000), `${who}: back to the hall`)
}
await fishRun('guest')
member = 'm-1'
lines.length = 0
await page.reload()
check(await waitLine('TM_ROOM enter hall'), 'member: the hall loads')
await fishRun('member')
check(pondCalls.includes('POST /api/pond/cast') && pondCalls.includes('POST /api/pond/reel'), `member: cast and reel reached the pond (${[...new Set(pondCalls)].join(', ')})`)
check(kept === 1, `member: the server kept one catch (${kept})`)
// The camera and the album.
hasCamera = true
lines.length = 0
await page.reload()
check(await waitLine('TM_ROOM enter hall'), 'camera: the hall loads')
await hook('__tmRoom', 'pond')
check(await waitLine('TM_CAM gadget', 15000), 'camera: a member with the camera gets the gadget button')
await page.waitForTimeout(500)
await shot('camera-gadget')
await press(42, 802)
await page.waitForTimeout(300)
await shot('camera-menu')
await press(131, 664)
check(await waitLine('TM_CAM open'), 'camera: the menu opens the viewfinder')
await page.waitForTimeout(400)
await shot('camera-viewfinder')
await press(195, 776)
const snapLine = await waitLine('TM_CAM shot', 8000)
check(snapLine && Number(snapLine.split(' ')[2]) > 1000, `camera: the shutter takes a JPEG of the room (${snapLine ?? lines.filter((l) => l.startsWith('TM_CAM')).join(' | ')})`)
await page.waitForTimeout(600)
await shot('camera-polaroid')
await press(250, 571)
const keptLine = await waitLine('TM_CAM kept', 15000)
check(keptLine === 'TM_CAM kept p-1 200', `camera: keeping it saves once, the retry answered with the saved photo (${keptLine})`)
const keys = new Set(photoPosts.map((p) => p.key))
check(photoPosts.length === 2 && keys.size === 1 && photoPosts.every((p) => p.jpeg && p.type === 'image/jpeg'),
  `camera: both attempts sent the same key and a JPEG body (${JSON.stringify(photoPosts)})`)
check(photos.length === 1, `camera: the album holds one photo (${photos.length})`)
await page.waitForTimeout(500)
await shot('camera-kept')
// The album button beside the shutter.
await press(195 + 36 + 28 + 22, 776 + 14 - 14 + 0)
const album = await waitLine('TM_CAM album', 8000)
check(album === 'TM_CAM album 1', `camera: the album lists the photo (${album})`)
await page.waitForTimeout(2500)
await shot('camera-album')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)

if (failed) console.log(lines.filter((l) => !l.startsWith('TM_STATS')).slice(-16).join('\n'))
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
