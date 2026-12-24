// The toolbar's map and camera, with their panels mounted in a scratch bootstrap collection
// (web-input/lab_bootstrap.collection + bench/defold/lab-map-camera.settings):
//   - the map card at 1366x768 and 390x844 (16:10, full width on a portrait phone, pink pin, highlight);
//   - a member travels hall -> atelier -> pond -> hall -> own room -> hall through the map's rooms;
//   - a guest sees Your Room locked with the sign-in line and does not travel;
//   - a snapshot in the hall and the pond hides the HUD/minimap, takes a JPEG, and flashes the shutter.
// Each snapshot uploads to the member's album (/api/pond/photos?place=<room>).
// Usage: bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-map-camera.mjs [bundle] [out]
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { readFileSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-map-camera-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-map-camera')
mkdirSync(out, { recursive: true })
const rooms = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.jpg': 'image/jpeg',
}
const OWNER = '11111111-1111-4111-8111-111111111111'
const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
let photoUploads = []
let walletItems = ['keepsake:camera']
let homePosts = []

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/museum' || path === '/museum/' || path.endsWith('/')) path = '/index.html'
  const member = /(?:^|;\s*)lab_member=1(?:;|$)/.test(req.headers.cookie ?? '')
  if (path === '/api/bootstrap') {
    if (url.searchParams.get('room')) return json(res, 200, { room: structuredClone(rooms.cozy) })
    if (url.searchParams.get('pond') === '1') return json(res, 200, { pond: { doors: [] } })
    return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path === '/api/me') return json(res, 200, { member: member ? { id: OWNER, email: 'owner@example.test' } : null })
  if (path === '/api/me/slots' || path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: !!member, balance: 500, items: walletItems, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/atelier/keeps' || path === '/api/atelier') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path === '/api/pond/special') return json(res, 200, { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 })
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard('biggest', 'week', null))
  if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
  if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
  if (path === '/api/pond/dex') return json(res, 200, { entries: {}, totals: { found: 0, possible: 20 } })
  if (path === '/api/pond/photos') {
    const body = await readBody(req)
    if (req.method === 'POST') photoUploads.push({ at: Date.now(), bytes: body.length, type: req.headers['content-type'], place: new URL(req.url, 'http://lab').searchParams.get('place') })
    return json(res, req.method === 'POST' ? 201 : 200, req.method === 'POST'
      ? { photo: { id: 'photo-lab', url: '/api/media/lab.jpg', at: new Date().toISOString() } }
      : { photos: [] })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') {
    await readBody(req)
    homePosts.push({ at: Date.now() })
    return json(res, member ? 200 : 401, member ? { slug: 'r-cozy' } : { error: 'signed_out' })
  }
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/rooms/r-cozy/open' && req.method === 'POST') { await readBody(req); return json(res, 200, { ok: true }) }
  if (path.startsWith('/api/')) return json(res, 404, { error: 'not_found' })
  const file = normalize(join(root, path))
  if (!file.startsWith(root)) return res.writeHead(403).end()
  let data
  try { data = await readFile(file) } catch { return res.writeHead(404).end() }
  // The bare bundle has no <base>; the app's host page does. Without one, a route push to
  // /museum/atelier makes the next relative packs/pond.zip a 404 (an existing page-routing issue,
  // outside the map). Give the lab page the host's root base.
  if (path === '/index.html') {
    const text = data.toString('utf8').replace(/<head[^>]*>/i, (m) => m + '<base href="/">')
    return res.writeHead(200, { 'content-type': 'text/html' }).end(text)
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(data)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
function check(ok, line, detail) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}${detail ? ' :: ' + detail : ''}`)
  if (!ok) failures++
  return ok
}
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 30000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const m = last(P.lines.slice(from), re)
    if (m) return m
    await sleep(80)
  }
  return null
}
function rect(line, key) {
  const m = new RegExp(`${key}=([\\d.]+),([\\d.]+),([\\d.]+),([\\d.]+)`).exec(line ?? '')
  return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
}
function probeRect(P, key, id) {
  const re = new RegExp(`^TM_MAPCARD ${key}${id ? ' ' + id : ''} ([-\\d.]+) ([-\\d.]+) ([-\\d.]+) ([-\\d.]+)`)
  for (let i = P.lines.length - 1; i >= 0; i--) {
    const m = re.exec(P.lines[i])
    if (m) return { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
  }
  return null
}

async function makePage(browser, o) {
  const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: o.dpr, hasTouch: o.touch, isMobile: o.touch })
  if (o.member) await ctx.addCookies([{ name: 'lab_member', value: '1', url }])
  // The route's write drops the ?nodebug harness switch; keep it so the test build does not draw its
  // engine stats line into the snapshot (a release build has no such line).
  if (process.env.MAP) await ctx.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') })
  await ctx.addInitScript(() => {
    const keep = (u) => typeof u === 'string' && u.indexOf('/museum') === 0 && u.indexOf('nodebug') < 0
      ? u + (u.indexOf('?') >= 0 ? '&' : '?') + 'nodebug=1' : u
    for (const name of ['pushState', 'replaceState']) {
      const original = history[name].bind(history)
      history[name] = (state, title, url) => original(state, title, keep(url))
    }
  })
  const page = await ctx.newPage()
  const P = { page, ctx, lines: [], errors: [], o, shots: {}, flashNow: 0 }
  page.on('console', (m) => {
    const t = m.text().trim()
    if (/^TM_/.test(t)) {
      P.lines.push(t)
      if (t === 'TM_CAMTOOL flash') P.flashNow = Date.now()
    } else if (m.type() === 'error' && !/Failed to load resource|404|net::ERR|Empty resource path|Ignored attempt to cancel/.test(t)) P.errors.push(t)
  })
  page.on('pageerror', (e) => P.errors.push(String(e)))
  await page.goto(`${url}/museum?tm=1&nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const boot = await waitFor(P, /TM_ROOM enter hall/, 90000)
  if (!boot) {
    console.log('BOOT TAIL\n' + P.lines.slice(-60).join('\n'))
    throw new Error('the game did not enter the hall')
  }
  await sleep(1200)
  P.canvas = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  P.cdp = o.touch ? await ctx.newCDPSession(page) : null
  P.tap = async (x, y) => {
    const cx = P.canvas.x + x, cy = P.canvas.y + y
    if (P.cdp) {
      await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, radiusX: 1, radiusY: 1, force: 1, id: 1 }] })
      await sleep(80)
      await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else {
      await page.mouse.move(cx, cy); await page.mouse.down(); await sleep(80); await page.mouse.up()
    }
    await sleep(260)
  }
  return P
}

async function openMap(P) {
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmMapCmd = 'open' })
  const opened = await waitFor(P, /^TM_MAPCARD open /, 5000, from)
  await sleep(150)
  return opened
}
async function closeMap(P, how = 'escape') {
  const from = P.lines.length
  await P.page.evaluate((h) => { window.__tmMapCmd = h }, how)
  return waitFor(P, /^TM_MAPCARD close/, 5000, from)
}
async function shot(P, name) {
  const path = join(out, `${name}.png`)
  await P.page.screenshot({ path })
  P.shots[name] = path
  console.log(`SHOT ${path}`)
  return path
}
async function tapRoom(P, id) {
  const r = probeRect(P, 'room', id)
  check(!!r, `map room ${id} has a card rect`, JSON.stringify(r))
  const from = P.lines.length
  await P.tap(r.x + r.w / 2, r.y + r.h / 2)
  return waitFor(P, new RegExp(`^TM_MAPCARD tap ${id}$`), 4000, from)
}
async function travel(P, id, room) {
  const opened = await openMap(P)
  check(!!opened, `map opens for the trip to ${id}`)
  const before = P.lines.length
  await tapRoom(P, id)
  const arrived = await waitFor(P, new RegExp(`^TM_ROOM enter ${room}`), 90000, before)
  check(!!arrived, `map ${id} travels to ${room}`, last(P.lines, /TM_ROOM enter \w+/)?.[0])
  await sleep(400)
  return arrived
}

const browser = await chromium.launch(process.env.MAP ? { channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] } : {})

// MAP=844x390,1366x768: only the map card at those sizes, and the trip to Ochre's store (from the pond with MAP_FROM=pond).
if (process.env.MAP) {
  for (const size of process.env.MAP.split(',')) {
    const [w, h] = size.split('x').map(Number), touch = Math.min(w, h) < 700
    const P = await makePage(browser, { w, h, dpr: touch ? 2 : 1, touch, member: true })
    if (process.env.MAP_FROM) await travel(P, process.env.MAP_FROM, process.env.MAP_FROM)
    check(!!(await openMap(P)), `${size} the map opens`)
    await sleep(500)
    await shot(P, `map-${size}`)
    const spot = probeRect(P, 'spot', 'ochre'), from = P.lines.length
    // The probe speaks the stage's css px; the stage can be scaled inside the canvas on a sideways phone.
    const card = probeRect(P, 'card')
    check(spot && spot.x > card.x && spot.x + spot.w < card.x + card.w, `${size} Ochre's store is on the card`)
    const k = P.canvas.w / (await P.page.evaluate(() => window.__tmLayout?.w) || P.canvas.w)
    await P.tap((spot.x + spot.w / 2) * k, (spot.y + spot.h / 2) * k)
    check(!!(await waitFor(P, /^TM_MAPCARD tap_spot ochre$/, 4000, from)), `${size} a tap picks Ochre's store`)
    check(!!(await waitFor(P, /^TM_MAPTRIP reach ochre$/, 60000, from)), `${size} the visitor is taken to Ochre`)
    await sleep(1800)
    await shot(P, `ochre-${size}`)
    check(P.errors.length === 0 && !P.lines.some((l) => l.includes('ERROR:SCRIPT')), `${size} no errors`, P.errors.slice(0, 3).join(' | '))
    await P.ctx.close()
  }
  await browser.close(); server.close()
  process.exit(failures ? 1 : 0)
}

// 1. Desktop 1366x768, signed in: the card, the pin, highlights, and every room through the map.
const D = await makePage(browser, { w: 1366, h: 768, dpr: 1, touch: false, member: true })
await openMap(D)
const card = probeRect(D, 'card')
check(!!card, 'desktop map opens', JSON.stringify(card))
check(Math.abs(card.w / card.h - 1.6) < 0.001, 'desktop card is 16:10', `${card.w}x${card.h}`)
check(card.w > 900 && card.h > 580, 'desktop card is large and clear of the page toolbar', JSON.stringify(card))
check(!!last(D.lines, /^TM_MAPCARD guest 0/), 'a member is not locked out') 
check(!!last(D.lines, /^TM_MAPCARD anchor personal /), 'pin anchors are reported')
check(!!last(D.lines, /^TM_MAPCARD pin hall /), 'the you-are-here pin is in the hall')
await shot(D, 'desktop-map')
const hallRoom = probeRect(D, 'room', 'hall')
const atelierRoom = probeRect(D, 'room', 'atelier')
await D.page.mouse.move(D.canvas.x + atelierRoom.x + atelierRoom.w / 2, D.canvas.y + atelierRoom.y + atelierRoom.h / 2)
const hover = await waitFor(D, /^TM_MAPCARD hover atelier$/, 2000)
check(!!hover, 'the room under the pointer highlights on hover')
await shot(D, 'desktop-map-hover')
await closeMap(D)
check(!!last(D.lines, /^TM_MAPCARD close/), 'Escape closes the desktop map')
await openMap(D)
const closeBox = probeRect(D, 'close')
const closeFrom = D.lines.length
await D.tap(closeBox.x + closeBox.w / 2, closeBox.y + closeBox.h / 2)
check(!!(await waitFor(D, /^TM_MAPCARD close/, 3000, closeFrom)), 'the X closes the desktop map')

// Every mapped room, by the map's own rooms. The hall's tile is one home for its sub-areas.
const beforeHome = homePosts.length
await travel(D, 'atelier', 'atelier')
await shot(D, 'desktop-atelier')
await travel(D, 'pond', 'pond')
await shot(D, 'desktop-pond')
await travel(D, 'hall', 'hall')
await openMap(D)
const personalFrom = D.lines.length
await tapRoom(D, 'personal')
check((await waitFor(D, /^TM_MAPCARD travel personal/, 4000, personalFrom)) ? true : false, 'Your Room travels through the house path')
check(await waitFor(D, /^TM_ROOM enter personal/, 90000, personalFrom) ? true : false, 'the member arrives in their own room')
check(homePosts.length > beforeHome, 'POST /api/rooms/home named the member room', JSON.stringify(homePosts.at(-1)))
await sleep(500)
await shot(D, 'desktop-personal')
// Back to the hall through the map for the camera checks.
await travel(D, 'hall', 'hall')

// 2. Camera in the hall: the HUD/minimap hide, the canvas becomes a JPEG, and the shutter flashes.
async function snap(P, name) {
  P.flashNow = 0
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmCameraCmd = 'snap' })
  const hidden = await waitFor(P, /^TM_CAMTOOL hidden 1/, 5000, from)
  check(!!hidden, `${name}: the HUD/minimap hide for the frame`)
  const at = Date.now()
  while (!P.flashNow && Date.now() - at < 15000) await sleep(10)
  // The flash starts on the same frame as the shot; take the shutter screenshot immediately.
  const flashPath = join(out, `${name}-shutter.png`)
  await P.page.screenshot({ path: flashPath })
  P.shots[`${name}-shutter`] = flashPath
  console.log(`SHOT ${flashPath}`)
  const got = await waitFor(P, /^TM_CAMTOOL shot (\d+)$/, 5000, from)
  check(!!got && +got[1] > 1000, `${name}: the canvas encodes a JPEG`, got?.[0])
  const shot64 = await P.page.evaluate(() => window.__tmShot && window.__tmShot.shot)
  if (shot64 && shot64.startsWith('data:image/jpeg')) {
    const jpg = Buffer.from(shot64.replace(/^data:image\/jpeg;base64,/, ''), 'base64')
    const jpgPath = join(out, `${name}.jpg`)
    await writeFile(jpgPath, jpg)
    console.log(`SHOT ${jpgPath} (${jpg.length} bytes)`)
    const meta = await sharp(jpg).metadata()
    check(meta.width > 800 && meta.height > 400, `${name}: the saved frame is a full game view`, `${meta.width}x${meta.height}`)
  } else check(false, `${name}: the page kept the captured JPEG`)
  const restored = await waitFor(P, /^TM_CAMTOOL hidden 0/, 5000, from)
  check(!!restored, `${name}: the HUD comes back after the shot`)
  const card = await waitFor(P, /^TM_CAMTOOL card (\d+) (\d+) (\d+) (\d+)$/, 5000, from)
  check(!!card, `${name}: the polaroid preview shows`, card?.[0])
  check(!!(await waitFor(P, /^TM_CAMTOOL say Saved! See it in the Photo album in your Backpack\.$/, 8000, from)), `${name}: the words say it is saved`)
  await shot(P, `${name}-preview`)
  if (card) {
    const press = P.lines.length
    await P.tap(+card[1] + +card[3] / 2, +card[2] + +card[4] / 2)
    check(!!(await waitFor(P, /^TM_CAMTOOL card closed$/, 2000, press)), `${name}: a press puts the preview away`)
    check(!last(P.lines.slice(press), /^TM_(TAP|PICK) /), `${name}: that press does not reach the room`)
  }
  await sleep(700)
}
await sleep(2000)
await snap(D, 'hall')
await shot(D, 'desktop-hall-after-shot')

await travel(D, 'pond', 'pond')
await sleep(2000)
await snap(D, 'pond')
await shot(D, 'desktop-pond-after-shot')

// Without the pond's camera keepsake the toolbar camera is locked at the pond.
walletItems = []
await travel(D, 'hall', 'hall')
await travel(D, 'pond', 'pond')
await sleep(2000)
const lockFrom = D.lines.length
await D.page.evaluate(() => { window.__tmCameraCmd = 'snap' })
check(!!(await waitFor(D, /^TM_CAMTOOL locked pond$/, 4000, lockFrom)), 'without the pond camera, the toolbar camera is locked at the pond')
check(!last(D.lines.slice(lockFrom), /^TM_CAMTOOL shot /), 'a locked camera takes no photo')
await shot(D, 'desktop-pond-locked')

// 3. Portrait phone 390x844, guest: the map is full card width, Your Room is locked with the sign-in line.
const M = await makePage(browser, { w: 390, h: 844, dpr: 3, touch: true, member: false })
await openMap(M)
const phoneCard = probeRect(M, 'card')
check(!!phoneCard, 'phone map opens', JSON.stringify(phoneCard))
check(Math.abs(phoneCard.w / phoneCard.h - 1.6) < 0.001, 'phone card is 16:10', `${phoneCard.w}x${phoneCard.h}`)
check(Math.abs(phoneCard.w - (390 - 32)) < 2, 'phone card is the full card width', `${phoneCard.w} vs 358`)
check(!!last(M.lines, /^TM_MAPCARD guest 1/), 'the guest is signed out')
check(!!last(M.lines, /^TM_MAPCARD pin hall /), 'the phone pin is in the hall')
const personal = probeRect(M, 'room', 'personal')
check(!!personal, 'the locked room has a tap area')
const guestFrom = M.lines.length
await M.tap(personal.x + personal.w / 2, personal.y + personal.h / 2)
check(!!(await waitFor(M, /^TM_MAPCARD signin/, 3000, guestFrom)), 'a guest tapping Your Room gets the sign-in line')
check(!last(M.lines.slice(guestFrom), /^TM_MAPCARD travel personal/), 'a guest does not travel to Your Room')
await shot(M, 'phone-map-guest')
const beforeScrim = M.lines.length
await M.tap(4, 4)
check(!!(await waitFor(M, /^TM_MAPCARD close/, 3000, beforeScrim)), 'a scrim tap closes the phone map')
await openMap(M)
const phoneAtelier = probeRect(M, 'room', 'atelier')
await M.tap(phoneAtelier.x + phoneAtelier.w / 2, phoneAtelier.y + phoneAtelier.h / 2)
check(!!(await waitFor(M, /^TM_ROOM enter atelier/, 90000)), 'the phone travels to the atelier through the map')
await sleep(500)
await shot(M, 'phone-atelier')
const camFrom = M.lines.length
await M.page.evaluate(() => { window.__tmCameraCmd = 'snap' })
check(!!(await waitFor(M, /^TM_CAMTOOL guest/, 3000, camFrom)), 'the phone guest gets the camera sign-in line')
check(!last(M.lines.slice(camFrom), /^TM_CAMTOOL shot /), 'a guest camera takes no photo')
await shot(M, 'phone-camera-guest')

// 4. The album got one photo per unlocked snapshot.
check(photoUploads.map((u) => u.place).join(',') === 'hall,pond' && photoUploads.every((u) => u.type === 'image/jpeg' && u.bytes > 1000),
  'each snapshot saved a JPEG to the album with its room', JSON.stringify(photoUploads))
check(D.errors.length === 0 && M.errors.length === 0, 'no page errors', [...D.errors, ...M.errors].join(' | '))

// A contact sheet of the map states.
const tiles = [
  ['desktop-map', 683, 384], ['desktop-map-hover', 683, 384], ['desktop-atelier', 683, 384], ['desktop-pond', 683, 384], ['desktop-personal', 683, 384],
  ['phone-map-guest', 293, 633], ['phone-camera-guest', 293, 633], ['phone-atelier', 293, 633],
  ['hall-shutter', 683, 384], ['pond-shutter', 683, 384],
]
const cells = []
for (const [name, w, h] of tiles) {
  const file = D.shots[name] ?? M.shots[name]
  if (!file) continue
  const img = await sharp(file).resize({ width: w, height: h, fit: 'contain', background: { r: 24, g: 10, b: 16, alpha: 1 } }).png().toBuffer()
  const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w + 16}" height="${h + 30}"><rect width="100%" height="100%" fill="#180a10"/><text x="8" y="21" font-family="sans-serif" font-size="15" fill="#fdf2df">${name}</text></svg>`)
  cells.push({ input: await sharp({ create: { width: w + 16, height: h + 30, channels: 4, background: { r: 24, g: 10, b: 16, alpha: 1 } } }).composite([{ input: label, left: 0, top: 0 }, { input: img, left: 8, top: 30 }]).png().toBuffer(), left: 0, top: 0 })
}
const cw = 683 + 16, ch = 384 + 30 + 8
const sheet = []
for (let i = 0; i < cells.length; i++) sheet.push({ input: cells[i].input, left: 8 + (i % 2) * cw, top: 8 + Math.floor(i / 2) * ch })
await sharp({ create: { width: 2 * cw + 16, height: Math.ceil(cells.length / 2) * ch + 16, channels: 4, background: { r: 12, g: 6, b: 9, alpha: 1 } } })
  .composite(sheet).png().toFile(join(out, 'contact-sheet.png'))
console.log(`SHOT ${join(out, 'contact-sheet.png')}`)

await browser.close()
server.close()
if (failures) {
  const pack = [...D.lines, ...M.lines].filter((l) => /^TM_PACK/.test(l))
  if (pack.length) console.log('PACK LOG\n' + pack.join('\n'))
  console.log('PAGE ERRORS\n' + [...D.errors, ...M.errors].join('\n'))
}
console.log(failures === 0 ? 'ok: map and camera lab passed' : `FAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
