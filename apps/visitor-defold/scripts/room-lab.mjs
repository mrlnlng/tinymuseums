// The personal room lab: serves an HTML5 bundle with a fake rooms API (scripts/fixture-rooms.json, two
// rooms read from a local database) and drives it at 390x844, DPR 3:
//   - a guest visits r-cozy by its address (?room=), sees it (TM_PERSONAL) and leaves by the door;
//   - the owner of r-closet taps the house, lands in their own room, and turns the Open sign (and back);
//   - the owner reads Wally's first letter from the mailbox (the letters slot is started and saved);
//   - the owner decorates: places a thing from the drawer, carries another up out of it, and publishes;
//   - the room, cleaned elsewhere, completes letter 0 when it loads (the quest recorder), and letter 1 arrives.
// Screenshots go to the out dir. The fake API keeps the server's rules that the game leans on: a draft
// version check (409 with the server's draft), the member header on writes, 401 for the house signed out.
// The probes are test-only (Session.hooks); the default bundle is the hooks build.
// Usage: node scripts/room-lab.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { readFileSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/room-lab')
mkdirSync(out, { recursive: true })
const W = 390, H = 844
const OWNER = '11111111-1111-4111-8111-111111111111'
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

export const state = { offline: false, member: null, rooms: {}, writes: [], letters: null, balance: 100, items: ['prop:mug', 'prop:plant', 'prop:chair', 'prop:round-table', 'finish:wallpaper-cream', 'room:closet'] }
// The catalogue's prices, as the server charges them (lua/catalog.lua is generated from core's).
const prices = Object.fromEntries([...readFileSync(join(app, 'lua/catalog.lua'), 'utf8').matchAll(/\["([^"]+)"\] = \{ price = (\d+)/g)].map((m) => [m[1], +m[2]]))
function reset() {
  state.rooms = {}
  for (const [key, view] of Object.entries(fixture)) {
    state.rooms[view.slug] = { view: structuredClone(view), owner: key === 'closet' ? OWNER : null, draft: structuredClone(view.placements), version: 1, open: view.open }
  }
}
reset()

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const me = state.member
  const editor = (room) => room && room.owner && room.owner === me && req.headers['x-tm-member'] === me
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    const room = state.rooms[slug]
    if (!room || (!room.open && room.owner !== me)) return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: { ...room.view, placements: room.view.placements, open: room.open, canEdit: room.owner !== null && room.owner === me } })
  }
  if (path === '/api/me') return json(res, 200, { member: me ? { id: me, email: 'owner@example.test' } : null })
  if (path === '/api/me/slots') return me && req.headers['x-tm-member'] === me ? json(res, 200, { slots: state.letters ? { letters: state.letters } : {} }) : res.writeHead(409).end()
  if (path === '/api/me/slots/letters' && req.method === 'PUT') {
    if (!me || req.headers['x-tm-member'] !== me) return res.writeHead(409).end()
    const body = JSON.parse((await readBody(req)) || '{}')
    const doc = body.doc
    if (body.version !== 1 || !doc || !Array.isArray(doc.delivered) || !Array.isArray(doc.opened) || !Array.isArray(doc.completed)
      || typeof doc.counters !== 'object' || Array.isArray(doc.counters) || typeof doc.seen !== 'object' || Array.isArray(doc.seen)) return json(res, 400, { error: 'invalid' })
    const old = state.letters?.doc ?? { delivered: [], opened: [], completed: [], counters: {}, seen: {} }
    const ids = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x - y)
    const counters = { ...old.counters }
    for (const [k, v] of Object.entries(doc.counters)) counters[k] = Math.max(counters[k] ?? 0, v)
    state.letters = { version: 1, doc: { delivered: ids(old.delivered, doc.delivered), opened: ids(old.opened, doc.opened), completed: ids(old.completed, doc.completed), counters, seen: { ...old.seen, ...doc.seen } } }
    state.writes.push({ action: 'letters', body })
    return json(res, 200, state.letters)
  }
  if (path === '/api/wallet') return me ? json(res, 200, { balance: state.balance, items: state.items, bait: {}, today: { coin: 0, games: 0, note: 0 } }) : json(res, 401, { error: 'signed_out' })
  if (path === '/api/wallet/buy' && req.method === 'POST') {
    if (!me) return json(res, 401, { error: 'signed_out' })
    const { itemId } = JSON.parse((await readBody(req)) || '{}')
    const price = prices[itemId]
    if (price === undefined) return json(res, 400, { error: 'unknown_item' })
    state.writes.push({ action: 'buy', body: { itemId } })
    if (!state.items.includes(itemId)) {
      if (state.balance < price) return json(res, 402, { error: 'insufficient' })
      state.balance -= price
      state.items = [...state.items, itemId]
    }
    return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') {
    if (!me) return json(res, 401, { error: 'unauthorized' })
    return json(res, 200, { slug: Object.keys(state.rooms).find((s) => state.rooms[s].owner === me) })
  }
  const m = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (m) {
    const room = state.rooms[m[1]]
    const action = m[2]
    if (!action && req.method === 'GET') {
      if (!room || (!room.open && room.owner !== me)) return json(res, 404, { error: 'not_found' })
      const canEdit = room.owner === me
      return json(res, 200, { slug: m[1], theme: 'cozy', kind: 'personal', published: room.view.placements, canEdit, open: room.open,
        ...(canEdit ? { draft: room.draft, draftVersion: room.version } : {}) })
    }
    if (!editor(room)) return json(res, room ? 403 : 404, { error: room ? 'forbidden' : 'not_found' })
    if (state.offline && action === 'draft') return req.socket.destroy()
    if (req.method !== (action === 'draft' ? 'PUT' : 'POST')) return res.writeHead(405).end()
    const body = JSON.parse((await readBody(req)) || '{}')
    state.writes.push({ action, body })
    if (action === 'open') { room.open = body.open === true; return json(res, 200, { open: room.open }) }
    if (action === 'draft') {
      if (body.version !== room.version) return json(res, 409, { error: 'conflict', version: room.version, draft: room.draft })
      room.draft = body.placements; room.version += 1
      return json(res, 200, { ok: true, version: room.version })
    }
    if (action === 'publish') {
      if (body.version !== undefined && body.version !== room.version) return json(res, 409, { error: 'conflict' })
      room.view.placements = structuredClone(room.draft)
      return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
    }
  }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  // NPC sheets are runtime media in the real player; the release bundle does not contain them.
  if (path.startsWith('/pieces/')) {
    try {
      const body = await readFile(join(app, 'assets', path.slice(1)))
      return res.writeHead(200, { 'content-type': 'image/png' }).end(body)
    } catch { return res.writeHead(404).end() }
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let page, lines, errors, all = []
let failed = 0
let npc_seen = false
function check(ok, line) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  if (!ok) { failed++; console.log('     seen: ' + lines.slice(-8).join(' | ')) }
  return ok
}
async function open(query = '', reducedMotion = 'no-preference') {
  if (page) await page.close()
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, reducedMotion })
  lines = []; errors = []; all = []
  page.on('pageerror', (e) => { errors.push(String(e)); if (process.env.LAB_DEBUG) console.log('PAGEERROR ' + String(e)) })
  page.on('console', (msg) => {
    const text = msg.text().trim()
    if (process.env.LAB_DEBUG) console.log('BROWSER ' + text)
    if (text.startsWith('TM_NPC shown ')) npc_seen = true
    if (text.startsWith('TM_')) { lines.push(text); all.push(text) }
    else if (text === 'ERROR:RESOURCE: Empty resource path' || /status of 404/.test(text)) return
    else if (msg.type() === 'error' || /ERROR/.test(text)) { errors.push(text); if (process.env.LAB_DEBUG) console.log('ERR ' + text) }
  })
  await page.goto(base + query)
}
async function waitFor(re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = lines.find((l) => re.test(l))
    if (hit) return hit
    await page.waitForTimeout(100)
  }
  return null
}
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
// A key held for a few frames (a one-frame press never reaches Defold); Control held around it for Ctrl+<key>.
async function key(k, ctrl = false) {
  if (ctrl) { await page.keyboard.down('Control'); await frames(2) }
  await page.keyboard.down(k); await frames(3); await page.keyboard.up(k); await frames(2)
  if (ctrl) { await page.keyboard.up('Control'); await frames(2) }
}
export async function press(x, y) {
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(100); await frames(2)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
}
// lua/camera.lua on this screen: 3.6 units across; the camera is bounded to the room's [0, width].
const fh = Math.max(6.4, 3.6 / (W / H))
const camY = fh * (0.7766 - 0.5)
const toScreen = (x, y, camX) => ({ x: W / 2 + (x - camX) * H / fh, y: H / 2 - (y - camY) * H / fh })
const camAtStart = 1.8 // the walk starts at DOOR_X + DOOR_CLEAR = 1.85, inside the left bound 1.8

// 1. A guest visits by address, and leaves by the door.
await open('?room=r-cozy')
check(Boolean(await waitFor(/^TM_PERSONAL r-cozy things=\d+ width=20 edit=false open=true/)), 'a guest sees r-cozy')
check(lines.includes('TM_NPC room personal'), 'the personal room mounts its NPCs')
await page.focus('canvas')
await page.keyboard.down('ArrowRight'); await frames(2); await page.keyboard.up('ArrowRight')
check(Boolean(await waitFor(/^TM_AUDIO music play room/)), 'the personal room asks for its own track')
check(await page.evaluate(() => window.__tmMusic?.track === 'room' && window.__tmMusic.el && !window.__tmMusic.el.paused), 'the page plays the personal-room track')
const arrival = await waitFor(/^TM_ARRIVAL /, 3000)
check(Boolean(arrival) && arrival.endsWith("'s room") && arrival.length > "TM_ARRIVAL 's room".length, `a visitor arrives under the plaque (${arrival})`)
await page.waitForTimeout(1250)
await page.screenshot({ path: join(out, 'arrival.png') })
check(Boolean(await waitFor(/^TM_SIGNS dark plate=[\d.]+ name=[\d.]+ open=[\d.]+/, 1000)), `the signs take the room's dark (${lines.find((l) => l.startsWith('TM_SIGNS'))})`)
await page.waitForTimeout(1300)
await page.screenshot({ path: join(out, 'visit-cozy.png') })
const full = Number((await waitFor(/^TM_ARRIVAL done /, 3000))?.split(' ')[2])
check(full >= 2.5 && full <= 2.8, `the arrival iris runs 2.6 s (${full})`)
const door = toScreen(1.0, 1.0, camAtStart)
lines.length = 0
await press(door.x, door.y)
check(Boolean(await waitFor(/^TM_ROOM enter hall/)), 'the door leads back to the hall')

// 1b. A room that cannot be opened says so, and its line leads back to the museum.
await open('?room=r-nowhere')
check(Boolean(await waitFor(/^TM_PERSONAL fail r-nowhere 404/)), 'a room that is not there fails to load')
await page.waitForTimeout(1500)
await page.screenshot({ path: join(out, 'failed.png') })
// R2-16: the failed load is now the web's centred card; its Back link leads to the museum.
const failedCard = await waitFor(/^TM_FAILED private /)
lines.length = 0
const backRect = failedCard && /back=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(failedCard)
await press(backRect ? +backRect[1] + +backRect[3] / 2 : 195, backRect ? +backRect[2] + +backRect[4] / 2 : H - 32)
check(Boolean(await waitFor(/^TM_ROOM enter hall/, 4000)), '"Back to the museum" on the private card leads back to the hall')

// 2. The owner goes home by the house, and turns the sign.
state.member = OWNER
await open('')
await waitFor(/^TM_ROOM enter hall/)
await page.waitForTimeout(1500)
lines.length = 0
await press(W - 8.5 - 47 * 1.5 - 2, 8.5 + 47 / 2)
check(Boolean(await waitFor(/^TM_PERSONAL r-closet things=\d+ width=12 edit=true open=true/)), 'the house leads to the owner\'s room')
await page.waitForTimeout(2500)
await page.screenshot({ path: join(out, 'home-closet.png') })
const sign = toScreen(0.994, 0.86, camAtStart) // lua/room.lua SIGNS.open
await press(sign.x, sign.y)
await page.waitForTimeout(800)
check(state.rooms['r-closet'].open === false, 'the owner turns the sign to Closed')
await page.screenshot({ path: join(out, 'home-closet-closed.png') })
await press(sign.x, sign.y)
await page.waitForTimeout(800)
check(state.rooms['r-closet'].open === true, 'and back to Open')

// 3. The mailbox: Wally's first letter is waiting, and opening it is saved to the letters slot.
check(Boolean(await waitFor(/^TM_LETTERS waiting=1/)), 'the first letter waits in the mailbox')
check(state.letters?.doc.delivered.includes(0) === true, 'the letters slot is started (letter 0 delivered)')
await page.waitForTimeout(1200)
await page.screenshot({ path: join(out, 'idle.png') })
await press(12 + 62.7 / 2, 12 + 55 / 2)
check(Boolean(await waitFor(/^TM_LETTER open 0 Clean up your room/)), 'the mailbox opens the letter')
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, 'letter.png') })
check(Boolean(await waitFor(/^TM_LETTERS saved delivered=1 opened=1/)), 'opening it is saved')
check(state.letters?.doc.opened.includes(0) === true, 'the slot has letter 0 opened')
await press(195, 12)
await page.waitForTimeout(500)

// 4. Decorating: place from the drawer, carry a card up into the room, then Done publishes.
lines.length = 0
await press(178.8 + 125.4 / 2, 778.9 + 38.1 / 2)
check(Boolean(await waitFor(/^TM_DECOR edit things=\d+ items=6 version=1/)), 'Decorate opens the drawer on the draft')
await page.waitForTimeout(1500)
await page.screenshot({ path: join(out, 'drawer.png') })
await press(8 + 40, 735.9 + 47)
const placed = await waitFor(/^TM_DECOR place /)
check(Boolean(placed), `a card tap places the thing (${placed})`)
await page.waitForTimeout(600)
await page.screenshot({ path: join(out, 'placed.png') })
await page.mouse.move(96 + 40, 735.9 + 47); await page.mouse.down(); await frames(2)
for (let i = 1; i <= 12; i++) { await page.mouse.move(96 + 40 + i * 4, 735.9 + 47 - i * 30); await frames(1) }
await page.waitForTimeout(150)
await page.screenshot({ path: join(out, 'carry.png') })
await page.mouse.up(); await frames(2)
const dropped = await waitFor(/^TM_DECOR drop /)
check(Boolean(dropped), `a card carried up lands in the room (${dropped})`)
check(Boolean(await waitFor(/^TM_DECOR job build \S+ [2-8]s/, 1000)), 'a new thing takes its build time (buildSecondsFor)')
await page.screenshot({ path: join(out, 'building.png') })
await press(300.6 + 81.4 / 2, 606.4 + 30.8 / 2)
check(Boolean(await waitFor(/^TM_DECOR hold Hold on, still working: about \d+s to go\./, 2000)), 'Done waits while something is being built')
const saved = await waitFor(/^TM_DECOR draft 200/, 5000)
check(Boolean(saved) && state.writes.some((w) => w.action === 'draft'), 'the draft saves itself (PUT draft)')
const builtAll = async () => { const end = Date.now() + 12000; while (Date.now() < end && lines.filter((l) => l.startsWith('TM_DECOR built')).length < 2) await page.waitForTimeout(100); return lines.filter((l) => l.startsWith('TM_DECOR built')).length >= 2 }
check(await builtAll(), 'both things settle when built (bounce, puff, jump)')
await press(195, 200) // a tap on the room clears the notice, and the drawer goes back to its height
await page.waitForTimeout(600)
await press(300.6 + 81.4 / 2, 606.4 + 30.8 / 2)
check(Boolean(await waitFor(/^TM_DECOR publish 200/, 8000)), 'Done publishes')
const refs = state.rooms['r-closet'].view.placements.map((p) => p.ref)
check(refs.length === fixture.closet.placements.length + 2, `the published room has the two new things (${refs.slice(-2).join(', ')})`)
await page.waitForTimeout(900)
await page.screenshot({ path: join(out, 'published.png') })
check(state.letters?.doc.counters['place-decoration'] === 1, `placing a thing is a quest step kept in the slot (${JSON.stringify(state.letters?.doc.counters)})`)
const pageErrors = [...errors]

state.balance = 300 // enough for the shop and a knock-through in part 6
// 5. A room cleaned elsewhere (the web) counts when it loads: letter 0 is done, letter 1 arrives and the
// decoration placed earlier completes it at once, so letter 2 arrives too.
const closet = state.rooms['r-closet']
closet.view.placements = closet.view.placements.filter((p) => p.kind !== 'mess')
closet.draft = structuredClone(closet.view.placements)
await open('')
await waitFor(/^TM_ROOM enter hall/)
await page.waitForTimeout(1500)
await press(W - 8.5 - 47 * 1.5 - 2, 8.5 + 47 / 2)
check(Boolean(await waitFor(/^TM_QUEST room-clean/)), 'a clean room reports room-clean when the owner loads it')
check(Boolean(await waitFor(/^TM_LETTERS saved delivered=[2-9]/, 8000)) && state.letters?.doc.completed.includes(0) && state.letters?.doc.delivered.includes(1),
  `letter 0 is completed and letter 1 delivered (${JSON.stringify(state.letters?.doc)})`)
check(Boolean(await waitFor(/^TM_LETTERS waiting=2/)), 'the mailbox shows letters 1 and 2 (the earlier decoration completed letter 1 at once)')
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, 'letter-1-waiting.png') })
lines.length = 0
await press(12 + 62.7 / 2, 12 + 55 / 2)
check(Boolean(await waitFor(/^TM_LETTER open 1 /)), 'the mailbox opens the first waiting letter (1)')
const nextAt = await waitFor(/^TM_LETTER next \d+,\d+ Next letter \(1 waiting\)/, 2000)
check(Boolean(nextAt), 'with "Next letter (1 waiting)"')
await page.waitForTimeout(600)
await page.screenshot({ path: join(out, 'letter-next.png') })
if (nextAt) {
  const [nx, ny] = nextAt.split(' ')[2].split(',').map(Number)
  await press(nx, ny)
  check(Boolean(await waitFor(/^TM_LETTER open 2 /, 3000)), 'Next letter opens letter 2')
  check(Boolean(await waitFor(/^TM_LETTERS saved .*opened=3/, 8000)) && state.letters?.doc.opened.includes(2), 'both openings are saved')
}
await press(195, 12)
await page.waitForTimeout(500)
errors.push(...pageErrors)

// 6. The shop: try a wallpaper on, buy a thing (New! under All), and knock through to the storeroom.
const last = (re) => [...all].reverse().find((l) => re.test(l))
async function drag(x0, y0, x1, y1, steps = 10, mid = null) {
  await page.mouse.move(x0, y0); await page.mouse.down(); await frames(2)
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await frames(1) }
  if (mid) await mid()
  await page.mouse.up(); await frames(2); await page.waitForTimeout(200)
}
const drawer = () => { const m = last(/^TM_DRAWER /)?.match(/tab=(\S+) chips=([\d.]+) cards=([\d.]+) card_h=([\d.]+) chips_w=([\d.]+)/); return m && { tab: m[1], chips: +m[2], cards: +m[3], cardH: +m[4], chipsW: +m[5] } }
const chipX = (id) => +last(/^TM_CHIPS /).match(new RegExp(`\\b${id}:(\\d+)`))[1]
const cards = (tab) => last(new RegExp(`^TM_CARDS ${tab} `)).split(' ').slice(2).map((c) => { const [k, rest] = c.split(/:(.*)/); const [ref, at] = rest.split('@'); const [x, y] = at.split(',').map(Number); return { kind: k, ref, x, y } })
async function chip(id) {
  const d = drawer()
  const far = chipX(id) > 374
  const scroll = far ? Math.max(0, d.chipsW - 374) : 0
  if (far) await drag(370, d.chips + 15, 370 - scroll - 40, d.chips + 15)
  else await drag(20, d.chips + 15, 20 + d.chipsW, d.chips + 15)
  await press(chipX(id) - scroll, d.chips + 15)
  return waitFor(new RegExp(`^TM_DRAWER tab=${id} `), 3000)
}
lines.length = 0
await press(178.8 + 125.4 / 2, 778.9 + 38.1 / 2)
await waitFor(/^TM_DECOR edit/)
await page.waitForTimeout(800)
check(Boolean(await chip('shop')), 'the Shop chip opens the shop')
await page.waitForTimeout(400)
await page.screenshot({ path: join(out, 'shop.png') })
let shop = cards('shop')
const swatch = shop.find((c) => c.kind === 'shop-finish')
const d6 = drawer()
await press(swatch.x - 0, d6.cards + 9 + 10 + 24)
const tried = await waitFor(/^TM_DECOR preview wallpaper-/, 3000)
check(Boolean(tried), `Try shows a shop wallpaper on the room (${tried})`)
await page.waitForTimeout(500)
await page.screenshot({ path: join(out, 'shop-trying.png') })
check(!state.rooms['r-closet'].draft.some((p) => p.kind === 'finish' && p.ref === swatch.ref), 'trying it on changes no draft')
const prop = shop.find((c) => c.kind === 'shop-prop')
const before = state.balance
await press(prop.x, prop.y)
check(Boolean(await waitFor(new RegExp(`^TM_WALLET buy prop:${prop.ref} ok`), 5000)) && state.items.includes(`prop:${prop.ref}`), `Buy pays for the ${prop.ref} through the wallet (${before} -> ${state.balance})`)
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'shop-bought.png') })
check(Boolean(await chip('all')), 'leaving the shop')
check(Boolean(await waitFor(/^TM_DECOR preview nil/, 2000)), 'leaving the shop puts the room back from the try-on')
await page.waitForTimeout(300)
check(cards('all').some((c) => c.ref === prop.ref), `the bought ${prop.ref} waits under All`)
await page.screenshot({ path: join(out, 'all-new.png') })
check(Boolean(await chip('walls')), 'the Room chip')
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'walls.png') })
const knock = cards('walls').find((c) => c.kind === 'next')
check(knock?.ref === 'room:storeroom', `the next size is the storeroom (${knock?.ref})`)
await press(knock.x, knock.y)
check(Boolean(await waitFor(/^TM_DECOR knock storeroom width=15/, 5000)) && state.items.includes('room:storeroom'), 'Knock through buys room:storeroom and the room grows to 15')
await page.waitForTimeout(1200)
await page.screenshot({ path: join(out, 'knocked.png') })

// 7. Decorating by hand: a wallpaper you own, select, flip (toolbar and F), nudge, undo (Ctrl+Z), move by
// dragging, put away (Delete, and dropped on the drawer), then a 409 from another tab, offline and back.
// The view pans to what it selects: wait until a probe line holds still.
async function steady(re) {
  let prev = null
  for (let i = 0; i < 30; i++) { const now = last(re); if (now && now === prev) return; prev = now; await page.waitForTimeout(250) }
}
const props = () => last(/^TM_PROPS /).split(' ').slice(1).map((c) => { const [id, rest] = c.split(/:(.*)/); const [ref, at] = rest.split('@'); const [x, y] = at.split(',').map(Number); return { id, ref, x, y } })
const finishCard = cards('walls').find((c) => c.kind === 'finish' && c.ref.startsWith('wallpaper-') && c.ref !== 'wallpaper-plaster')
await press(finishCard.x, finishCard.y)
check(Boolean(await waitFor(new RegExp(`^TM_DECOR finish wallpaper ${finishCard.ref}`), 3000)), `a wallpaper you own goes up from the Room tab (${finishCard.ref})`)
check(Boolean(await chip('room')), 'the In room tab lists what is out')
await page.waitForTimeout(300)
const cubbyCard = cards('room').find((c) => c.ref === 'cubby')
lines.length = 0
await press(cubbyCard.x, cubbyCard.y)
const tb = await waitFor(/^TM_TOOLBAR starter-cubby /, 3000)
check(Boolean(tb), 'tapping it there finds the cubby in the room and selects it')
await page.waitForTimeout(900)
const target = props().find((p) => p.id === 'starter-cubby')
const dTop = drawer().chips - 60
const [tx, ty] = last(/^TM_TOOLBAR starter-cubby /).split(' ')[2].split(',').map(Number)
await page.screenshot({ path: join(out, 'selected.png') })
await press(tx - 18, ty - 30)
check(Boolean(await waitFor(new RegExp(`^TM_DECOR flip ${target.id}`), 2000)), 'the toolbar flips it')
lines.length = 0
await page.evaluate(() => document.querySelector('canvas').focus())
await key('f')
check(Boolean(await waitFor(new RegExp(`^TM_DECOR flip ${target.id}`), 2000)), 'F flips it back')
await key('ArrowRight')
check(Boolean(await waitFor(new RegExp(`^TM_DECOR nudge ${target.id} x=`), 2000)), 'an arrow nudges it')
lines.length = 0
await key('z', true)
check(Boolean(await waitFor(/^TM_DECOR undo/, 2000)), 'Ctrl+Z undoes')
await steady(/^TM_PROPS /)
const again = props().find((p) => p.id === target.id)
lines.length = 0
await drag(again.x, again.y, again.x + 70, again.y + 4, 14, async () => {
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(out, 'carry-room.png') })
})
check(Boolean(await waitFor(new RegExp(`^TM_DECOR move ${target.ref} `), 3000)), 'dragging it moves it')
lines.length = 0
await key('Delete')
check(Boolean(await waitFor(new RegExp(`^TM_DECOR away ${target.id}`), 2000)), 'Delete puts the selected thing away')
await key('z', true)
check(Boolean(await waitFor(/^TM_DECOR undo/, 2000)), 'and Ctrl+Z brings it back')
await steady(/^TM_PROPS /)
const back = props().find((p) => p.id === target.id)
lines.length = 0
await drag(back.x, back.y, back.x, drawer().cards + 40, 16, async () => {
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(out, 'carry-over-drawer.png') })
})
check(Boolean(await waitFor(new RegExp(`^TM_DECOR away ${target.id} drawer`), 3000)), 'dropped on the drawer, it is put away')
check(['on', 'over', 'off'].every((s) => all.includes(`TM_CATCH ${s}`)), 'carrying it shows "Drop here to put it away", pinker over the drawer, gone after')
lines.length = 0
check(Boolean(await waitFor(/^TM_DECOR draft 200/, 5000)) && !state.rooms['r-closet'].draft.some((p) => p.id === target.id), 'the changes save')
// Another tab saves first: the server's draft wins, with the notice.
const room7 = state.rooms['r-closet']
room7.draft = room7.draft.filter((p) => p.kind !== 'prop' || p.ref !== 'mirror'); room7.version += 1
await key('z', true)
check(Boolean(await waitFor(/^TM_DECOR draft 409/, 5000)) && Boolean(await waitFor(/^TM_NOTICE Your room was changed in another tab, so this shows the newest version\./, 3000)), 'a 409 shows the newest draft, with the notice')
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'conflict.png') })
// Offline: the save fails, says so, and retries by itself once the server answers again.
state.offline = true
await steady(/^TM_PROPS /)
const some = props().find((p) => p.y < dTop - 30)
lines.length = 0
await press(some.x, some.y)
await key('ArrowLeft')
check(Boolean(await waitFor(/^TM_DECOR draft 0/, 5000)), 'offline, the save fails')
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'offline.png') })
lines.length = 0
check(Boolean(await waitFor(/^TM_DECOR draft 0/, 3500)), 'it is retried 2 s later (still offline)')
lines.length = 0
state.offline = false
const backOnline = Date.now()
await page.evaluate(() => window.dispatchEvent(new Event('online')))
check(Boolean(await waitFor(/^TM_DECOR online/, 2000)) && Boolean(await waitFor(/^TM_DECOR draft 200/, 2000)) && Date.now() - backOnline < 3000,
  `back online, it saves at once instead of waiting out the 4 s backoff (${Date.now() - backOnline} ms)`)
// Closing the tab sends what is left with keepalive.
await key('ArrowLeft')
const sent = state.writes.length
await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
await page.waitForTimeout(500)
check(state.writes.slice(sent).some((w) => w.action === 'draft'), 'leaving the page sends the unsaved change (pagehide keepalive)')

// 8. Tidying: the broom, a first clean (quick, cheered), a repair by tapping bare wall, too few stamps,
// and the last clean closing tidy mode with room-clean.
const closet8 = state.rooms['r-closet']
closet8.view.placements = structuredClone(fixture.closet.placements)
closet8.draft = structuredClone(closet8.view.placements)
state.balance = 1000
await open('')
await waitFor(/^TM_ROOM enter hall/)
await page.waitForTimeout(1500)
await press(W - 8.5 - 47 * 1.5 - 2, 8.5 + 47 / 2)
await waitFor(/^TM_PERSONAL r-closet/)
await page.waitForTimeout(2500)
await page.screenshot({ path: join(out, 'broom.png') })
lines.length = 0
await press(178.8 - 14 - 28, H - 18 - 28)
check(Boolean(await waitFor(/^TM_DECOR edit /, 4000)), 'the broom opens tidying')
await page.waitForTimeout(1500)
const messes = () => Object.fromEntries(last(/^TM_TIDY /).split(' ').slice(1).map((c) => { const [id, at] = c.split('@'); return [id, at.split(',').map(Number)] }))
await page.screenshot({ path: join(out, 'tidy.png') })
// The view pans while tidying opens; wait until the messes hold still, then take one in view.
const settled = async () => { await steady(/^TM_TIDY /); return messes() }
const inView = (m) => Object.entries(m).filter(([id, [x, y]]) => id.startsWith('mess-') && x > 30 && x < W - 30 && y > 120 && y < H - 120)
const [firstId, first] = inView(await settled())[0]
await press(first[0], first[1])
check(Boolean(await waitFor(new RegExp(`^TM_WALLET buy clean:${firstId} ok`), 5000)), `a tap on a mess pays for its clean (${firstId})`)
check(Boolean(await waitFor(new RegExp(`^TM_DECOR job clean ${firstId} 2s`), 2000)), 'the first clean takes two seconds')
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, 'cleaning.png') })
check(Boolean(await waitFor(new RegExp(`^TM_DECOR cleaned ${firstId} last=false`), 4000)), 'it is cleaned away')
check(Boolean(await waitFor(/^TM_DECOR publish 200/, 5000)), 'and kept at once (a quiet publish)')
lines.length = 0
const wall = (await settled()).wall
await press(wall[0], wall[1])
check(Boolean(await waitFor(/^TM_WALLET buy clean:mess-wall-wear ok/, 5000)) && Boolean(await waitFor(/^TM_DECOR job clean mess-wall-wear 15s/, 2000)), 'a tap on bare wall repairs its wear (15 s)')
await page.waitForTimeout(600)
await page.screenshot({ path: join(out, 'repairing.png') })
await press(W - 86 - 28, H - 18 - 28)
check(Boolean(await waitFor(/^TM_NOTICE Hold on, still working/, 2000)), 'the broom waits for the work in hand')
state.balance = 0
const [, stain] = inView(await settled()).find(([id]) => id !== firstId && id !== 'mess-wall-wear' && /stain|peeling|cobweb|boards|dust|paint|canvases/.test(id))
await press(stain[0], stain[1])
check(Boolean(await waitFor(/^TM_NOTICE Not enough stamps to (repair|clear) that yet\./, 5000)), 'too few stamps: "Not enough stamps to repair/clear that yet."')
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'tidy-notice.png') })
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'tidy-short.png') })

// The last mess: letter 0's quest.
const closet9 = state.rooms['r-closet']
closet9.view.placements = fixture.closet.placements.filter((p) => p.kind !== 'mess' || p.id === firstId)
closet9.draft = structuredClone(closet9.view.placements)
state.balance = 100
await open('')
await waitFor(/^TM_ROOM enter hall/)
await page.waitForTimeout(1500)
await press(W - 8.5 - 47 * 1.5 - 2, 8.5 + 47 / 2)
await waitFor(/^TM_PERSONAL r-closet/)
await page.waitForTimeout(2000)
lines.length = 0
await press(178.8 - 14 - 28, H - 18 - 28)
await waitFor(/^TM_DECOR edit /, 4000)
await page.waitForTimeout(1500)
const only = (await settled())[firstId]
await press(only[0], only[1])
check(Boolean(await waitFor(new RegExp(`^TM_DECOR cleaned ${firstId} last=true`), 8000)), 'the last mess is cleaned')
check(Boolean(await waitFor(/^TM_QUEST room-clean/, 2000)), 'All clean reports room-clean (PersonalRoom.tsx:1174)')
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'all-clean.png') })
check(Boolean(await waitFor(/^TM_DECOR publish 200/, 5000)) && !closet9.view.placements.some((p) => p.kind === 'mess'), 'the clean room is published and tidying closes')

// 9. Reduced motion: the arrival iris takes 1.4 s instead of 2.6 s (museum.css .room-arrival).
state.member = null
await open('?room=r-cozy', 'reduce')
const still = Number((await waitFor(/^TM_ARRIVAL done /, 6000))?.split(' ')[2])
check(still >= 1.3 && still <= 1.6, `under reduced motion it runs 1.4 s (${still})`)

check(npc_seen, 'a personal-room NPC is actually drawn, not only mounted')
check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)
