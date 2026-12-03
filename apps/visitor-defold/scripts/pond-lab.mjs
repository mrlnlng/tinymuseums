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
//   - the room's interface (P2b): the loading curtain, the error page, the pearl purse, the big-catch ticker,
//     the bounty mark, and every prop panel against scripts/pond-fixture.mjs (the web shots' answers):
//     the rules sign, the noticeboard (claiming a bounty), the records, the journal and Marlow's shop (bait,
//     the net, the pearl exchange refreshing the wallet, the odds), as a member and as a guest; screenshots
//     beside tools/pond-room-web-shots.mjs's in out/p2b/defold.
// Usage: node scripts/pond-lab.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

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
let hasCamera = false, hasIpod = false
// The P2b pass answers from the web shots' fixture.
let fix = null, walletCalls = 0, walletAfterExchange = 0
const newFix = () => ({ state: FIX.state(), bounties: FIX.bounties(), wallet: 5, remaining: 20, recent: true })
async function fixPond(req, res, path, query, body) {
  const f = fix
  if (path === '/api/pond/special') return json(res, 200, FIX.special)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(f.recent))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board'), query.get('period'), member))
  if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, query.get('bait') && query.get('bait') !== 'worm' ? { ...f.state, odds: { ...f.state.odds, tiers: { common: 0.5, uncommon: 0.34, rare: 0.11, legendary: 0.05 } } } : f.state)
  if (path === '/api/pond/bounties' && req.method === 'GET') return json(res, 200, f.bounties)
  if (path === '/api/pond/bounties/claim') {
    const b = f.bounties.bounties.find((x) => x.id === body?.id)
    if (!b || !b.done) return json(res, 400, { error: 'not_done' })
    if (b.claimed) return json(res, 409, { error: 'already_claimed' })
    const next = FIX.claim(f.bounties, f.state)
    f.bounties = next.bounties; f.state = next.state
    return json(res, 200, next)
  }
  if (path === '/api/pond/dex') return json(res, 200, FIX.dex)
  if (path === '/api/pond/bait') {
    const price = { shrimp: 20, berry: 20, cupcake: 40 }[body?.bait], pack = body?.bait === 'cupcake' ? 3 : 5
    if (!price) return json(res, 400, { error: 'invalid' })
    if (f.state.pearls < price) return json(res, 402, { error: 'insufficient' })
    f.state = { ...f.state, pearls: f.state.pearls - price, bait: { ...f.state.bait, [body.bait]: (f.state.bait[body.bait] ?? 0) + pack } }
    return json(res, 200, { state: f.state })
  }
  if (path === '/api/pond/net') {
    if (f.state.ownsNet) return json(res, 409, { error: 'owned' })
    if (f.state.pearls < 100) return json(res, 402, { error: 'insufficient' })
    f.state = { ...f.state, pearls: f.state.pearls - 100, ownsNet: true }
    return json(res, 200, { state: f.state })
  }
  if (path === '/api/pond/exchange') {
    const pearls = Number(body?.pearls)
    if (!Number.isInteger(pearls) || pearls < 10 || pearls % 10 || pearls > f.state.pearls) return json(res, 400, { error: 'invalid' })
    const granted = Math.min(pearls / 10, f.remaining)
    f.remaining -= granted; f.wallet += granted
    f.state = { ...f.state, pearls: f.state.pearls - granted * 10 }
    return json(res, 200, { state: f.state, balance: f.wallet, granted, capped: f.remaining === 0 })
  }
  return json(res, 404, { error: 'not_found' })
}
async function pond(req, res, path) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
  pondCalls.push(`${req.method} ${path}`)
  if (fix) return fixPond(req, res, path, new URL(req.url, 'http://x').searchParams, body)
  if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, pondState())
  if (path === '/api/pond/photos' && req.method === 'GET') return json(res, 200, { photos: photos.map(({ id, url, at }) => ({ id, url, at })) })
  const del = req.method === 'DELETE' && path.match(/^\/api\/pond\/photos\/([^/]+)$/)
  if (del) {
    const i = photos.findIndex((p) => p.id === del[1])
    if (i < 0) return json(res, 404, { error: 'not_found' })
    photos.splice(i, 1)
    return json(res, 200, { ok: true })
  }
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
  // The pond's own doors (?pond=1): one placed from the studio, through to the atelier.
  if (path === '/api/bootstrap' && req.url.includes('pond=1')) {
    return json(res, 200, { ...JSON.parse(bootstrap()), pond: { doors: [{ id: 'hall', x: -5.6, to: 'hall', style: 'forest', scale: 1 },
      { id: 'pond-atelier', x: -3.4, to: 'atelier', style: 'gallery', scale: 1, width: 1.12, height: 1.6, under: false }] } })
  }
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: member ? { id: member } : null })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/wallet') { walletCalls++; if (fix?.wallet > 5) walletAfterExchange++ }
  if (path === '/api/wallet') return member ? json(res, 200, { balance: fix ? fix.wallet : 5, items: [...(hasCamera ? ['keepsake:camera'] : []), ...(hasIpod ? ['keepsake:mp3-player'] : [])], bait: {}, today: {} }) : json(res, 401, { error: 'signed_out' })
  const media = path.match(/^\/api\/media\/(p-\d+)$/)
  if (media) {
    const p = photos.find((x) => x.id === media[1])
    return p ? res.writeHead(200, { 'content-type': 'image/jpeg' }).end(p.body) : res.writeHead(404).end()
  }
  if (path.startsWith('/api/pond/')) return pond(req, res, path)
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

// GPU, as the other pond labs: SwiftShader cannot keep the 1.25 s bite window on a loaded host.
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const lines = [], everLines = []
const watchers = []
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text().trim()
  if (process.env.ALL) console.log('  >', text)
  if (text.startsWith('TM_')) { lines.push(text); everLines.push(text); for (const w of [...watchers]) w(text) }
  else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path') return
  else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
// Scripts can take tens of ms on a loaded host; a bite line wakes its watcher at once, so the real
// mouse press goes in before the 1.25 s bite window can run out while a polling round-trip waits.
function watchLine(test, ms, onHit) {
  return new Promise((resolve) => {
    const done = (hit) => { const i = watchers.indexOf(w); if (i >= 0) watchers.splice(i, 1); resolve(hit) }
    const w = (text) => { if (typeof test === 'string' ? text.startsWith(test) : test(text)) { onHit && onHit(text); done(text) } }
    watchers.push(w)
    setTimeout(() => done(''), ms)
  })
}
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
await page.focus('canvas')
await page.keyboard.down('ArrowRight')
const camera = () => Number((lines.filter((l) => l.startsWith('TM_STATS')).at(-1) ?? 'camera=-99').match(/camera=(-?[\d.]+)/)[1])
// TM_STATS is about once a second: wait until two samples agree, so the door's screen x is current.
const settleCamera = async () => {
  let last = camera()
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1200)
    const now = camera()
    if (Math.abs(now - last) < 0.01) return now
    last = now
  }
  return last
}
const end = Date.now() + 30000
while (camera() < doorX - 3 && Date.now() < end) await page.waitForTimeout(100)
await page.keyboard.up('ArrowRight')
await page.waitForTimeout(1500)
lines.length = 0
await page.waitForTimeout(1100)
// Ask the hall where the forest door stands (world x/y), then tap it once. The visitor walks to the
// door first (H2-7); TM_DOOR pond enter arrives on arrival, seconds later (room-passage.ts).
let doorAt
for (let i = 0; i < 3 && !doorAt; i++) {
  await page.evaluate(() => { window.__tmHook = 'where' })
  doorAt = await waitLine((l) => /^TM_WHERE door-pond /.test(l), 4000)
}
let door
if (doorAt) {
  const [, , dx, dy] = doorAt.split(' ')
  // Stand the visitor well left of the door before tapping it. The pond door is scaled to 0.84 tall and
  // inset behind the frame, so its whole box sits inside the visitor's tap box (hall_input.lua's
  // height * 0.45 above the feet); hall.script gives the character the tap ahead of a door behind it, as
  // stage.ts handleClick does. The old nudge stopped at doorX - 0.4, only 0.019 world outside the
  // character's 1.36 * 0.28 half-width, and the visitor can settle up to followStartDistance behind the
  // camera: a tap then jumped the visitor (TM_PICK character) instead of opening the door. Place both
  // exactly with the hall's goto hook, a clear 1.4 units back, so the door's screen x is also in view.
  await page.evaluate((x) => { window.__tmHook = 'goto:' + x }, Number(dx) - 1.4)
  await page.waitForTimeout(1300)
  const cx = await settleCamera()
  const sx = W / 2 + (Number(dx) - cx) * H / fh
  const sy = H / 2 - (Number(dy) - cameraY) * H / fh
  let attempts = 0
  for (; attempts < 3 && !door; attempts++) {
    await press(sx, sy)
    const started = await waitLine((l) => l === 'TM_PASSAGE approach pond' || l === 'TM_DOOR pond enter', 3000)
    if (started === 'TM_DOOR pond enter') door = started
    else if (started) door = await waitLine((l) => l === 'TM_DOOR pond enter', 10000)
  }
  check(door === 'TM_DOOR pond enter' && attempts === 1, `the hall's forest door opens the pond in one tap (${door}, taps ${attempts})`)
}
check(await waitLine('TM_ROOM enter pond'), 'the pond room loads')
check(await waitLine('TM_POND ready'), 'the pond room starts')
await page.waitForTimeout(1500)
await shot('pond-arrive')
// A wide window at the gate: the woodland left of the garden, the ground below it and the sky above (room.ts).
await page.setViewportSize({ width: 1280, height: 560 })
await page.waitForTimeout(1200)
await shot('pond-arrive-wide')
await page.setViewportSize({ width: W, height: H })
await page.waitForTimeout(1200)
lines.length = 0
await hook('__tmPond', '2.4 0')
const walked = await waitLine((l) => /^TM_POND at 2\.4\d /.test(l), 15000)
check(walked, `walks along the bank (${walked})`)
await page.waitForTimeout(600)
await shot('pond-walked')
// room.ts hover: a mouse over a prop warms it to #ffe4ba.
lines.length = 0
let hovered
for (let y = H * 0.45; y < H * 0.75 && !hovered; y += 20) {
  for (let x = 10; x < W && !hovered; x += 30) {
    await page.mouse.move(x, y)
    await frames(2)
    hovered = lines.find((l) => l.startsWith('TM_POND hover ') && l !== 'TM_POND hover nil')
  }
}
check(hovered, `a mouse over a prop or ripple is noticed (${hovered})`)
await page.waitForTimeout(300)
await shot('pond-hover')
// A tap on the grass leaves a ring where it sent the visitor (0.7 s).
lines.length = 0
await press(W * 0.85, H * 0.86)
const marked = await waitLine('TM_POND mark', 3000)
check(marked, `a tap on the grass marks where it sends the visitor (${marked})`)
await shot('pond-tap-mark')
await page.waitForTimeout(1500)
lines.length = 0
await hook('__tmPond', '2.4 0')
await waitLine((l) => /^TM_POND at 2\.4\d /.test(l), 15000)
await page.waitForTimeout(600)
check(everLines.some((l) => l.startsWith('TM_RIG ready pond')), 'the visitor stands in the pond as their own character')
// room.ts: an upward flick from the visitor hops; leaning right walks them along the bank like a held key.
lines.length = 0
let flick
for (let y = H * 0.85; y > H * 0.4 && !flick; y -= 25) {
  await page.mouse.move(W / 2, y)
  await page.mouse.down()
  await frames(1)
  await page.mouse.move(W / 2 + 10, y - 30)
  await page.mouse.move(W / 2 + 24, y - 70)
  await page.mouse.up()
  await frames(3)
  flick = lines.find((l) => l.startsWith('TM_FLICK'))
}
check(flick === 'TM_FLICK 1', `a flick up and right from the visitor hops that way (${flick})`)
await page.waitForTimeout(1200)
lines.length = 0
const hopped = await waitLine((l) => l.startsWith('TM_POND at'), 5000)
check(Number((hopped ?? '').match(/at (-?[\d.]+)/)?.[1] ?? 0) > 2.7, `the flick-hop walks along the bank (${hopped})`)
// room.ts: a drag pulls an idle visitor along through the stage's leash (traversal.ts, 4.8 units).
for (let i = 0; i < 4; i++) {
  await page.mouse.move(360, 300)
  await page.mouse.down()
  for (let k = 1; k <= 10; k++) { await page.mouse.move(360 - k * 32, 300); await frames(1) }
  await page.mouse.up()
  await frames(2)
}
lines.length = 0
// P2-8: the drag pulls the camera; the idle visitor then walks after it (traversal.ts walkToward) and
// stops centred, instead of being dragged 4.8 units behind on the leash alone.
await page.waitForTimeout(2500)
const pulled = await waitLine((l) => l.startsWith('TM_POND at'), 5000)
const [px, pc] = (pulled ?? '').match(/at (-?[\d.]+) .*camera=(-?[\d.]+)/)?.slice(1).map(Number) ?? [0, 0]
// At the room's far right the floor ends before the camera's bound, so the visitor may stop up to
// followStartDistance short; anywhere reachable it ends centred.
check(Math.abs(pc - px) <= 0.7, `a dragged camera walks the visitor after it (${pulled})`)
await shot('pond-dragged')
lines.length = 0
await page.keyboard.down('Space')
await frames(3)
await page.keyboard.up('Space')
check(await waitLine('TM_RIG clip jump', 5000), 'Space jumps')
await page.waitForTimeout(1200)
lines.length = 0
await page.keyboard.down('ArrowUp')
await frames(3)
await page.keyboard.up('ArrowUp')
await page.waitForTimeout(800)
check(!lines.includes('TM_RIG clip jump'), 'the up arrow walks into the scene and does not jump')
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
  const bite = await watchLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 15000, (l) => { if (l === 'TM_FISH bite') page.mouse.down().catch(() => {}) })
  check(bite === 'TM_FISH bite', `${who}: a fish bites (${bite})`)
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
  if (who === 'guest') {
    // Once more, to see the bite itself (the focus on the float, Water.tsx .pond-focus), and let it go.
    lines.length = 0
    await tapScreen()
    check(await waitLine('TM_FISH phase charging'), 'guest: another cast starts')
    await page.waitForTimeout(250)
    await tapScreen()
    check(await waitLine('TM_FISH armed', 8000), 'guest: armed again')
    const bite = await waitLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 15000)
    await shot('fish-guest-bite')
    check(bite === 'TM_FISH bite', `guest: the second fish bites (${bite})`)
    await waitLine('TM_FISH phase idle', 8000)
  }
  await press(W - 32, 32)
  check(await waitLine('TM_FISH closed'), `${who}: the close button leaves the view`)
  check(await waitLine('TM_POND fishing closed'), `${who}: the room takes the walk back`)
  await hook('__tmPond', 'leave')
  check(await waitLine('TM_ROOM enter hall', 20000), `${who}: back to the hall`)
}
// ONLY=p2b skips the fishing and camera passes (P2a's), to iterate on the room's interface.
if (process.env.ONLY !== 'p2b') {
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
await hook('__tmCamHit', 'del 1')
await page.waitForTimeout(600)
await shot('camera-delete-confirm')
await hook('__tmCamHit', 'no 1')
await page.waitForTimeout(400)
check(photos.length === 1, 'camera: Keep leaves the photo in the album')
await hook('__tmCamHit', 'del 1')
await page.waitForTimeout(400)
await hook('__tmCamHit', 'yes 1')
check(await waitLine('TM_CAM deleted p-1 0', 8000), 'camera: Delete takes the photo out (DELETE /api/pond/photos/p-1)')
check(photos.length === 0 && pondCalls.includes('DELETE /api/pond/photos/p-1'), 'camera: the server deleted it')
await page.waitForTimeout(500)
await shot('camera-deleted')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
}

// The room's interface and panels (P2b).
const p2b = join(app, 'out/p2b/defold')
await mkdir(p2b, { recursive: true })
const pshot = (name) => page.screenshot({ path: join(p2b, `${name}.png`) })
const panel = async (cmd, line, name, ms = 8000) => {
  await hook('__tmPanel', cmd)
  const hit = line ? await waitLine(line, ms) : true
  await page.waitForTimeout(700)
  if (name) await pshot(name)
  return hit
}
fix = newFix()
hasCamera = false
member = 'm-1'
lines.length = 0
await page.reload()
check(await waitLine('TM_ROOM enter hall'), 'p2b: the hall loads')
await hook('__tmRoom', 'pond')
check(await waitLine('TM_POND loading', 15000), 'p2b: the loading curtain is up as the room opens')
await pshot('loading-curtain')
check(await waitLine('TM_POND loaded', 15000), 'p2b: the curtain fades once the room stands')
check(await waitLine('TM_POND member m-1', 10000), 'p2b: the pond knows the member')
check(everLines.includes('TM_PRESENCE join pond'), 'p2b: the room joins presence as "pond"')
const shown = await waitLine('TM_TICKER show', 8000)
check(shown === 'TM_TICKER show f-1', `p2b: a legendary caught a minute ago is toasted on arrival (${shown})`)
await page.waitForTimeout(400)
await pshot('room-ticker')
check(await waitLine('TM_POND bounty_ready true', 8000), 'p2b: a finished bounty marks the noticeboard')
await page.waitForTimeout(4600)
await pshot('room-hud')
lines.length = 0
await hook('__tmPond', 'panel bounties')
check(await waitLine('TM_PANEL show rules', 20000), 'p2b: the noticeboard prop opens the pond rules first')
await page.waitForTimeout(900)
await pshot('member-rules')
check(await panel('notice', 'TM_PANEL bounties ready', 'member-bounties'), 'p2b: the rules lead to today\'s bounties')
check(await panel('claim b-catch', 'TM_PANEL claimed b-catch 245', 'member-claimed'), 'p2b: claiming pays the reward (POST /api/pond/bounties/claim)')
check(await panel('tab leaderboard', 'TM_PANEL board biggest/week ready', 'member-leaderboard'), 'p2b: the pond records tab')
check(await panel('board rarest', 'TM_PANEL board rarest/week ready', 'member-rarest'), 'p2b: the rarest board')
lines.length = 0
await press(W / 2, 30)
check(await waitLine('TM_PANEL closed'), 'p2b: a tap on the scrim closes the panel')
check(await waitLine('TM_POND bounty_ready false', 8000), 'p2b: the mark clears once the bounty is claimed')
lines.length = 0
await hook('__tmPond', 'panel fishdex')
check(await waitLine('TM_PANEL dex ready 4', 20000), 'p2b: the journal lists 4 of 20 (GET /api/pond/dex)')
await page.waitForTimeout(900)
await pshot('member-journal')
await page.keyboard.down('Escape')
await frames(3)
await page.keyboard.up('Escape')
check(await waitLine('TM_PANEL closed'), 'p2b: Escape closes the panel')
// M2: with Marlow's bubble up, opening his shop where the visitor stands must take the bubble down
// (busy hides it) instead of leaving it under the panel's scrim.
lines.length = 0
await hook('__tmPond', '-0.9 0.43')
check(await waitLine('TM_POND marlow bubble true', 15000), 'p2b: Marlow greets a visitor who walks up to the bait counter')
lines.length = 0
await hook('__tmPond', 'open fishmonger')
check(await waitLine('TM_PANEL show fishmonger', 20000), 'p2b: the fishmonger shop opens beside Marlow')
check(await waitLine('TM_POND marlow bubble false', 3000), 'p2b: the open shop hides Marlow\'s bubble')
await hook('__tmPanel', 'close')
check(await waitLine('TM_PANEL closed'), 'p2b: the shop closes again')
lines.length = 0
await hook('__tmPond', 'panel fishmonger')
check(await waitLine('TM_PANEL show fishmonger', 20000), 'p2b: Marlow\'s shop opens')
await page.waitForTimeout(900)
await pshot('member-shop')
check(await panel('bait shrimp', 'TM_PANEL bought shrimp 225', 'member-bought'), 'p2b: a shrimp pack (POST /api/pond/bait)')
check(await panel('net', 'TM_PANEL net bought'), 'p2b: the net (POST /api/pond/net)')
await panel('shop_tab exchange', null, 'member-exchange')
await panel('plus', null)
lines.length = 0
check(await panel('exchange', 'TM_PANEL exchanged 2 7', 'member-exchanged'), 'p2b: 20 pearls for 2 stamps (POST /api/pond/exchange)')
const walletBefore = walletCalls
await page.waitForTimeout(1500)
check(walletCalls > walletBefore || walletAfterExchange > 0, `p2b: the exchange refreshes the museum wallet (GET /api/wallet x${walletAfterExchange})`)
await panel('shop_tab odds', null, 'member-odds')
lines.length = 0
await hook('__tmPanel', 'close')
check(await waitLine('TM_PANEL closed'), 'p2b: the close button closes the shop')
lines.length = 0
await hook('__tmPond', 'panel bounties')
check(await waitLine('TM_PANEL show rules', 20000), 'p2b: the rules again')
await page.waitForTimeout(500)
await hook('__tmPanel', 'start')
const started = await waitLine('TM_POND start_fishing', 5000)
check(started === 'TM_POND start_fishing 1', `p2b: Start fishing picks the nearest free ripple (${started})`)
check(await waitLine('TM_POND claim 1', 20000), 'p2b: standing on the ripple claims its spot (pond-spot-1)')
check(await waitLine('TM_FISH open', 20000), 'p2b: and walks there to fish')
await page.waitForTimeout(800)
lines.length = 0
// Another visitor takes the spot (test builds stand in for presence): the view is told, the next press closes it.
await hook('__tmPond', 'steal 1')
check(await waitLine('TM_POND spot_lost 1', 5000), 'p2b: a spot lost while fishing is let go')
check(await waitLine('TM_FISH spot_lost', 5000), 'p2b: and the fishing view is told (spot_lost)')
await page.waitForTimeout(600)
await pshot('spot-lost')
await press(W / 2, H * 0.45)
check(await waitLine('TM_POND fishing closed', 8000), 'p2b: back from fishing')
lines.length = 0
await hook('__tmPond', 'spot 1')
await page.waitForTimeout(2500)
check(!lines.some((l) => l.startsWith('TM_POND claim 1') || l.startsWith('TM_FISH open')), 'p2b: a taken spot cannot be fished')
await hook('__tmPond', 'steal 0')
// The Ipod: a member who found it gets the gadget button; its song holds and then releases the room track.
hasIpod = true
lines.length = 0
await page.reload()
check(await waitLine('TM_ROOM enter hall'), 'p2b ipod: the hall loads')
await page.focus('canvas')
await press(W / 2, 30) // the gesture browsers need before music may play
await hook('__tmRoom', 'pond')
check(await waitLine('TM_POND loaded', 20000), 'p2b ipod: the room opens')
check(everLines.includes('TM_NPC room pond'), 'p2b ipod: the pond mounts its NPCs')
check(await waitLine('TM_NPC shown ', 15000), 'p2b ipod: an NPC stands in the pond')
check(await waitLine('TM_CAM gadget', 10000), 'p2b ipod: the Ipod alone brings the gadget button')
await page.waitForTimeout(800)
await press(16 + 26, H - 16 - 26)
await page.waitForTimeout(500)
check(await waitLine('TM_AUDIO music play pond', 5000), 'p2b ipod: the pond track plays as page audio')
check(await page.evaluate(() => window.__tmMusic && window.__tmMusic.track) === 'pond', 'p2b ipod: the page audio track is the pond')
await pshot('ipod-menu')
await press(131, 726)
check(await waitLine('TM_CAM ipod', 5000), 'p2b ipod: its row takes the player out')
check(await waitLine('TM_AUDIO song play', 5000), 'p2b ipod: the song starts with the player')
await page.waitForTimeout(1000)
await pshot('ipod-dock')
check(await page.evaluate(() => window.__tmSong && window.__tmSong.el && !window.__tmSong.el.paused), 'p2b ipod: the page plays the song')
check(await page.evaluate(() => window.__tmMusic && window.__tmMusic.el && window.__tmMusic.el.paused), 'p2b ipod: the pond track is held while it plays')
await press(335, 719)
check(await waitLine('TM_CAM ipod closed', 5000), 'p2b ipod: and puts it away')
check(await waitLine('TM_AUDIO song pause', 5000), 'p2b ipod: the song stops with the player')
await page.waitForTimeout(1000)
check(await page.evaluate(() => window.__tmMusic && window.__tmMusic.el && !window.__tmMusic.el.paused), 'p2b ipod: the pond track comes back')
hasIpod = false
// As a guest.
member = null
fix = newFix()
lines.length = 0
await page.reload()
check(await waitLine('TM_ROOM enter hall'), 'p2b guest: the hall loads')
await hook('__tmRoom', 'pond')
check(await waitLine('TM_POND loaded', 20000), 'p2b guest: the room opens')
await page.waitForTimeout(6000)
lines.length = 0
await hook('__tmPond', 'panel bounties')
check(await waitLine('TM_PANEL show rules', 20000), 'p2b guest: the rules')
await page.waitForTimeout(900)
await pshot('guest-rules')
await panel('notice', null, 'guest-bounties')
check(await panel('tab leaderboard', 'TM_PANEL board biggest/week ready', 'guest-leaderboard'), 'p2b guest: the records are public')
await panel('tab fishdex', null, 'guest-journal')
await hook('__tmPanel', 'close')
await waitLine('TM_PANEL closed')
lines.length = 0
await hook('__tmPond', 'panel fishmonger')
check(await waitLine('TM_PANEL show fishmonger', 20000), 'p2b guest: the shop')
await page.waitForTimeout(900)
await pshot('guest-shop')
await panel('shop_tab odds', null, 'guest-odds')
lines.length = 0
await press(309, 32)
// P2-10: the web's panel scrim covers the museum HUD, so the house is not clickable under it; the tap
// closes the panel instead.
check(await waitLine('TM_PANEL closed', 8000) && !lines.some((l) => l.startsWith('TM_HOME')),
  'p2b guest: the panel backdrop covers the house button (P2-10)')
console.log('  after the house tap: ' + lines.filter((l) => /TM_(HOME|PANEL|SHEET|ROOM)/.test(l)).join(' | '))
await page.waitForTimeout(1500)
lines.length = 0
await hook('__tmPond', 'from atelier')
check(await waitLine('TM_POND arrive pond-atelier -2.55', 5000), 'p2b: coming from the atelier, the visitor arrives beside its placed door')
await page.waitForTimeout(1500)
await pshot('placed-door')
check(everLines.includes('TM_POND door pond-atelier atelier'), 'p2b: the studio-placed door stands on the bank (GET /api/bootstrap?pond=1)')
await hook('__tmPond', 'fail')
check(await waitLine('TM_POND error'), 'p2b: the error page')
await page.waitForTimeout(500)
await pshot('room-error')
const link = (everLines.find((l) => l.startsWith('TM_POND error_link')) ?? '').split(' ').slice(2).map(Number)
check(link.length === 2, 'p2b: the error page has its link back')
lines.length = 0
await press(24, H - 35)
await page.waitForTimeout(800)
check(!lines.some((l) => l.startsWith('TM_ROOM enter hall')), 'p2b: a tap on the error text away from the link stays (PondRoom.tsx)')
await press(link[0], link[1])
check(await waitLine('TM_ROOM enter hall', 15000), 'p2b: a tap on the link goes back to the museum')
lines.length = 0
await hook('__tmRoom', 'pond')
check(await waitLine('TM_POND loaded', 20000), 'p2b: the pond again')
await hook('__tmPond', 'door pond-atelier')
check(await waitLine('TM_POND leave atelier', 20000), 'p2b: walks to the placed door and through it')
check(await waitLine('TM_ROOM enter atelier', 20000), 'p2b: into the atelier')
check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)

if (failed) console.log(lines.filter((l) => !l.startsWith('TM_STATS')).slice(-16).join('\n'))
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
