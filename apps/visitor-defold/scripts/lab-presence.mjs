// Presence end to end, against the real room server (apps/presence under wrangler dev, on this machine):
//   - serves an HTML5 bundle with POST /api/presence/ticket signing tickets with a lab secret (the web
//     route's own signTicket and nameFromSeed), every other API route answering 404;
//   - opens it twice in headless Chromium (390x844 at DPR 3), visitor A and visitor B, and walks B a little
//     to the right; expects each to log TM_PRESENCE open and then TM_PRESENCE visitor for the other;
//   - joins a third visitor from Node with a native ticket (no Origin header, as the installed app's
//     extension-websocket connects), standing beside A, and has it say a line; expects TM_PRESENCE said on
//     both pages and screenshots A with the speech bubble;
//   - says things from A's chat panel (the page's own, web/engine_template.html #tm-chat) and is refused for the usual reasons;
//     the visitors are signed in, as a guest may only listen.
// Usage: node scripts/lab-presence.mjs [bundle-dir] [out-dir]
//   HALL=1280x720,390x844 only checks two visitors about the two-storey hall at those sizes: on each side of the Fun Zone's
//   join with the balcony, one above the other, and through an arch. It needs a test-hooks bundle.
//   BADGE=844x390,375x667 only checks the owner's verified badge at those sizes: over both heads, in the
//   Online list, on a chat line and on the player card.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { signTicket } from '../../../packages/core/src/presence/ticket.ts'
import { nameFromSeed } from '../../../packages/core/src/presence/names.ts'
import { hallPlan } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const repo = join(app, '../..')
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-presence')
const W = 390
const H = 844
const SECRET = 'lab-presence-secret'
const ROOM_PORT = Number(process.env.ROOM_PORT ?? 8797)
const ROOM = 'hall-e5'
mkdirSync(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const randomPid = () => Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
// Every page's visitor has a closed room, the native one an open room (the player card's two looks).
const OPEN_HOME = 'r-labroom1', SHUT_HOME = 'r-shutroom'
const ROOMS = new Set([ROOM, 'atelier', OPEN_HOME])
const ticketFor = async (seed, native = false, home = SHUT_HOME, room = ROOM) => {
  const exp = Date.now() + (native ? 60_000 : 600_000)
  const name = nameFromSeed(seed)
  const ticket = await signTicket({ pid: randomPid(), name, room, exp, home, member: true, ...(process.env.BADGE ? { verified: true } : {}), ...(native ? { kind: 'native' } : {}) }, SECRET)
  return { ticket, exp, url: `http://127.0.0.1:${ROOM_PORT}`, name, ...(process.env.BADGE ? { verified: true } : {}) }
}

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/api/presence/ticket' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    const { room: asked, seed } = JSON.parse(body || '{}')
    // A test-hooks build puts every visitor in a hall of their own (main/hall.script); here they share one.
    const room = /^hall-e\d+$/.test(asked) ? ROOM : asked
    if (!ROOMS.has(room) || !Number.isInteger(seed)) return res.writeHead(400).end('{"error":"invalid"}')
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify(await ticketFor(seed, false, SHUT_HOME, room)))
  }
  const json = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  if (path === `/api/rooms/${OPEN_HOME}`) return json({ open: true, published: [{ id: 'wall1', kind: 'finish', ref: 'wallpaper-pink-stripes', zone: 'wallpaper', x: 0 }, { id: 'base1', kind: 'finish', ref: 'baseboard-short', zone: 'baseboard', x: 0 }] })
  if (path === `/api/rooms/${SHUT_HOME}`) return json({ open: false })
  if (path === '/api/bootstrap' && new URL(req.url, 'http://x').searchParams.get('room') === OPEN_HOME) {
    return json({ v: 1, doors: [], room: { slug: OPEN_HOME, ownerName: 'Lab Owner', width: 20, open: true, canEdit: false,
      placements: [{ id: 'wall1', kind: 'finish', ref: 'wallpaper-pink-stripes', zone: 'wallpaper', x: 0 }] } })
  }
  if (path === '/api/me') return json({ member: { id: '11111111-1111-4111-8111-111111111111', email: 'm@example.test' } })
  if (path === '/api/me/slots') return json({ slots: {} })
  if (path === '/api/wallet') return json({ balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path.startsWith('/api/')) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not_found"}')
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
  res.end(await readFile(file))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`

// Resolved as Node resolves it: a git worktree has no node_modules of its own, only the checkout above it.
const wranglerBin = join(createRequire(import.meta.url).resolve('wrangler/package.json'), '../bin/wrangler.js')
const wrangler = spawn(process.execPath, [wranglerBin, 'dev', '--port', String(ROOM_PORT), '--ip', '127.0.0.1', '--inspector-port', String(ROOM_PORT + 1),
  '--var', `PRESENCE_SECRET:${SECRET}`, '--var', `ALLOWED_ORIGINS:${origin}`], { cwd: join(repo, 'apps/presence'), stdio: ['ignore', 'pipe', 'pipe'] })
let wranglerLog = ''
wrangler.stdout.on('data', (d) => { wranglerLog += d })
wrangler.stderr.on('data', (d) => { wranglerLog += d })
const deadline = Date.now() + 60_000
for (;;) {
  const ok = await fetch(`http://127.0.0.1:${ROOM_PORT}/room/${ROOM}-s0`).then((r) => r.status === 426, () => false)
  if (ok) break
  if (Date.now() > deadline) { console.error(wranglerLog); throw new Error('the room server did not start') }
  await new Promise((r) => setTimeout(r, 500))
}

// A press the engine sees: it reads the pointer once a frame, so a click within one frame can be missed.
async function press(page, x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(100)
  await page.mouse.up()
  await page.waitForTimeout(300)
}

const failures = []

/** One verified page per size, with a verified native visitor beside it who says a line. */
async function badges(visitor, waitFor) {
  for (const size of process.env.BADGE.split(',')) {
    const [w, h] = size.split('x').map(Number)
    const phone = Math.min(w, h) < 500
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 3 : 1, hasTouch: phone, isMobile: phone })
    await context.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') })
    const v = await visitor(size, context)
    await waitFor(v, /^TM_PRESENCE open /)
    const room = ROOM
    const grant = await ticketFor(424242, true, OPEN_HOME, room)
    const ws = new WebSocket(`ws://127.0.0.1:${ROOM_PORT}/room/${room}-s0`)
    const welcome = await new Promise((resolve, reject) => {
      ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: 1, ticket: grant.ticket }))
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') resolve(m) }
      setTimeout(() => reject(new Error('no welcome')), 10_000)
    })
    if (welcome.peers[0]?.verified !== true) failures.push(`${size}: the room did not pass the badge on`)
    const beat = () => ws.send(JSON.stringify({ t: 'state', x: (welcome.peers[0]?.x ?? 0) + 1, vx: 0, y: welcome.peers[0]?.y ?? 0, vy: 0, facing: -1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, seq: Date.now() }))
    beat()
    const timer = setInterval(beat, 3000)
    await waitFor(v, /^TM_PRESENCE tag peer .+ verified$/)
    await waitFor(v, /^TM_PRESENCE tag own .+ verified$/)
    ws.send(JSON.stringify({ t: 'say', text: 'Hello from the bench!', seq: Date.now() + 1 }))
    await waitFor(v, /^TM_PRESENCE said /)
    const tab = async (name) => {
      await v.page.evaluate((name) => {
        const el = document.getElementById('tm-chat')
        if (!el?.classList.contains('tm-on')) document.getElementById('tm-chat-open')?.click()
        document.getElementById('tm-chat-tab-' + name)?.click()
      }, name)
      await v.page.waitForTimeout(700)
      const marks = await v.page.evaluate((name) => document.querySelectorAll((name === 'online' ? '#tm-chat-people' : '#tm-toolbar-log-list') + ' .tm-verified').length, name)
      if (marks < (name === 'online' ? 2 : 1)) failures.push(`${size}: ${marks} badges on the ${name} tab`)
      await v.page.screenshot({ path: join(out, `badge-${name}-${size}.png`) })
    }
    await tab('online')
    await tab('chat')
    await v.page.evaluate(() => { document.getElementById('tm-chat-tab-online')?.click(); document.querySelector('.tm-chat-house')?.click() })
    await waitFor(v, /^TM_CARD open /, 8_000)
    await v.page.waitForTimeout(700)
    await v.page.screenshot({ path: join(out, `badge-card-${size}.png`) })
    clearInterval(timer); ws.close()
    await context.close()
    await new Promise((r) => setTimeout(r, 500))
  }
}
/** Two visitors about the two-storey hall, one pair of pages per size. */
async function hall(visitor, waitFor) {
  const plan = hallPlan(), U = plan.U, UP = plan.UPSTAIRS
  const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failures.push(what) }
  const at = (id, rx, up = 0) => { const q = plan.rooms.find((q) => q.id === id); return [q.x0 + rx * U, q.y0 + up * U] }
  const hook = async (v, h) => { await v.page.evaluate((h) => { window.__tmHook = h }, h); await v.page.waitForFunction(() => !window.__tmHook, null, { timeout: 15000 }) }
  const place = async (v, [x, y]) => { await hook(v, `goto:${x.toFixed(4)},${y.toFixed(4)}`); await v.page.waitForTimeout(1200) }
  const world = async (v) => {
    const from = v.lines.length
    await hook(v, 'world'); await waitFor(v, /^TM_WORLD strip/, 5000, from); await v.page.waitForTimeout(100)
    const rows = v.lines.slice(from).filter((l) => l.startsWith('TM_WORLD ')).map((l) => l.split(' ').slice(1)), num = (kind) => rows.find((l) => l[0] === kind).slice(1).map(Number)
    return { camera: num('camera'), me: num('character'), strips: rows.filter((l) => l[0] === 'strip').map(([, room, dx, x0, x1]) => ({ room, dx: +dx, x0: +x0, x1: +x1 })) }
  }
  const step = async (v, key, ms = v.near ? 100 : 350) => { await v.page.keyboard.down(key); await v.page.waitForTimeout(ms); await v.page.keyboard.up(key); await v.page.waitForTimeout(5000) } // a software renderer runs the game's clock slow
  // Where the game drew `name` for v since line `from` (its hit box, logged at most once a second as the picture changes), in the page's px.
  const drawn = async (v, name, from) => {
    const c = await v.page.evaluate(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } }), k = Math.min(c.w / 390, c.h / 844)
    return v.lines.slice(from).filter((l) => l.startsWith(`TM_PRESENCE hit ${name} at `)).map((l) => l.split(' at ')[1].split(' ').map(Number)).map(([x, y]) => [c.x + (c.w - 390 * k) / 2 + x * k, c.y + (c.h - 844 * k) / 2 + y * k, c])
  }
  // Where a visitor standing at x, y is to be seen by v, through the strips that show the rooms side by side: their middle, in the page's px.
  const expected = async (v, [x, y]) => {
    const w = await world(v), s = w.strips.find((s) => s.room === plan.rooms.find((q) => x >= q.x0 - 1e-3 && x <= q.x1 + 1e-3)?.id), [cx, cy, vw, vh] = w.camera
    const c = await v.page.evaluate(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
    return s && [c.x + ((x + s.dx - cx) / vw + 0.5) * c.w, c.y + (0.5 - (y + 82 * U - cy) / vh) * c.h, c.h / vh * U]
  }
  // v takes a step, so that whoever is on view is logged anew, and `other` must be where they stand, or nowhere.
  const sees = async (v, other, key, what) => {
    const from = v.lines.length
    await step(v, key)
    const spot = (await world(other)).me, want = await expected(v, spot), got = (await drawn(v, other.name, from)).at(-1)
    const off = want && got && [got[0] - want[0], got[1] - want[1]].map((d) => d / want[2])
    check(off && Math.abs(off[0]) < 30 && Math.abs(off[1]) < 40, `${what}: ${v.label} sees ${other.label} where they stand${off ? `, ${off.map((d) => d.toFixed(0))} units off` : `: ${got ? 'drawn, but their room is not on screen' : 'not drawn'}`}`)
  }
  const misses = async (v, other, key, what) => {
    const from = v.lines.length
    await step(v, key)
    const got = await drawn(v, other.name, from)
    check(!got.length, `${what}: ${v.label} does not see ${other.label}${got.length ? `, but at ${got.at(-1).slice(0, 2).map((n) => n.toFixed(0))}` : ''}`)
  }
  const wide = plan.rooms.find((q) => q.id === 'fun').w
  for (const size of process.env.HALL.split(',')) {
    const [w, h] = size.split('x').map(Number), phone = Math.min(w, h) < 500
    const open = async (label) => {
      const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone })
      const v = await visitor(label, context)
      await waitFor(v, /^TM_PRESENCE open /, 60000); await waitFor(v, /^TM_INTRO done/, 15000)
      return v
    }
    console.log(`-- ${size}`)
    const [a, b] = await Promise.all([open('A'), open('B')])
    a.near = b.near = phone // a phone shows about 340 units: they stand closer, and step less
    for (const v of [a, b]) await place(v, at('foyer', v === a ? 1300 : phone ? 1360 : 1450))
    const met = await Promise.all([a, b].map((v) => waitFor(v, /^TM_PRESENCE visitor /)))
    if (met.some((l) => !l)) { await a.context.close(); await b.context.close(); continue }
    const name = (l) => l.replace(/^TM_PRESENCE visitor (.+) \S+$/, '$1')
    b.name = name(met[0]); a.name = name(met[1])
    await sees(a, b, 'ArrowLeft', 'in one room'); await sees(b, a, 'ArrowRight', 'in one room')
    // The join, from both sides; then B walks over it.
    await place(a, at('fun', wide - (phone ? 45 : 110))); await place(b, at('great', phone ? 40 : 90, UP / U))
    await sees(a, b, 'ArrowLeft', 'across the join'); await sees(b, a, 'ArrowRight', 'across the join')
    await a.page.screenshot({ path: join(out, `hall-join-a-${size}.png`) }); await b.page.screenshot({ path: join(out, `hall-join-b-${size}.png`) })
    await place(a, at('fun', wide - 60)); await place(b, at('great', 200, UP / U))
    let from = a.lines.length
    await b.page.keyboard.down('ArrowLeft'); await b.page.waitForTimeout(1300); await b.page.keyboard.up('ArrowLeft'); await b.page.waitForTimeout(1500)
    const over = await world(b)
    check(over.me[0] < plan.rooms.find((q) => q.id === 'fun').x1 + U && over.me[0] > plan.rooms.find((q) => q.id === 'fun').x0, 'B walks over the join into the Fun Zone')
    const trail = (await drawn(a, b.name, from)).map(([x]) => x)
    check(trail.length > 0 && trail.every((x, i) => i === 0 || x <= trail[i - 1] + 40), `and A sees them come, one way all along: ${trail.map((x) => x.toFixed(0)).join(' ')}`)
    // One floor above the other: B in the Fun Zone is over no one in the Foyer; on the balcony B is seen up there, not on the floor.
    await place(a, at('foyer', 700)); await place(b, at('fun', 700))
    await misses(a, b, 'ArrowLeft', 'a floor apart'); await misses(b, a, 'ArrowRight', 'a floor apart')
    await place(a, at('great', 700)); await place(b, at('great', 800, UP / U))
    await sees(a, b, 'ArrowLeft', 'from under the balcony')
    // Through the arch from the great hall to the green gallery: gone from one, and at the runner in the other without a slide.
    const arch = plan.portals.find((q) => q.room === 'great' && q.kind === 'arch' && q.y === 0), end = plan.portals.find((q) => q.id === arch.to).arrive
    await place(b, [arch.x, arch.y]); await place(a, [end.x + 150 * U, end.y])
    await misses(a, b, 'ArrowRight', 'before the arch')
    from = a.lines.length
    await b.page.keyboard.down('ArrowUp'); await b.page.waitForTimeout(1500); await b.page.keyboard.up('ArrowUp'); await b.page.waitForTimeout(2500)
    const through = (await world(b)).me, want = await expected(a, through), path = await drawn(a, b.name, from)
    check(plan.rooms.find((q) => q.id === 'green').x0 <= through[0] && through[0] < plan.rooms.find((q) => q.id === 'green').x1, 'B goes through the arch')
    check(want && path.length > 0 && path.every(([x]) => Math.abs(x - want[0]) < 60 * want[2]), `and is at the new place at once, with no slide: ${path.map(([x]) => x.toFixed(0)).join(' ')} for ${want?.[0].toFixed(0)}`)
    await a.page.screenshot({ path: join(out, `hall-arch-${size}.png`) })
    // The same after a trip from far off (the map's): the pond bay to A's side.
    await place(b, at('pond', 1540)); from = a.lines.length
    await place(b, [end.x - 60 * U, end.y]); await b.page.waitForTimeout(1500)
    const trip = await expected(a, (await world(b)).me), marks = await drawn(a, b.name, from)
    check(trip && marks.length > 0 && marks.every(([x]) => Math.abs(x - trip[0]) < 30 * trip[2]), `a trip sets B down there at once: ${marks.map(([x]) => x.toFixed(0)).join(' ')} for ${trip?.[0].toFixed(0)}`)
    await a.context.close(); await b.context.close()
  }
}
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let bot, botBeat, botState
try {
  const visitor = async (label, context) => {
    context ??= await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
    const page = await context.newPage()
    const lines = []
    // The room the ticket is for, whichever hall this build asked to join (see the ticket route above).
    await page.addInitScript((room) => {
      const Socket = window.WebSocket
      window.WebSocket = class extends Socket { constructor(url, ...rest) { super(String(url).replace(/\/room\/hall-e\d+-s/, `/room/${room}-s`), ...rest) } }
      try { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); if (sessionStorage.getItem('tm-chat-open') === null) sessionStorage.setItem('tm-chat-open', '0') } catch {}
    }, ROOM)
    page.on('console', (m) => {
      const t = m.text()
      if (/^TM_(PRESENCE|CHAT|TOOLBAR|CARD|DBG|WORLD|INTRO)/.test(t) || /error/i.test(t)) { lines.push(t); if (!/^TM_WORLD/.test(t)) console.log(`${label}: ${t}`) }
    })
    page.on('pageerror', (e) => { lines.push(`pageerror ${e.message}`); console.log(`${label}: pageerror ${e.message}`) })
    await page.goto(`${origin}/index.html`)
    return { page, lines, label, context }
  }
  // from: only lines logged after this many (a check that follows an action).
  const waitFor = async (v, pattern, ms = 30_000, from = 0) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = v.lines.slice(from).find((l) => pattern.test(l))
      if (hit) return hit
      await new Promise((r) => setTimeout(r, 100))
    }
    failures.push(`${v.label}: no line matching ${pattern}`)
    return null
  }
  if (process.env.HALL) await hall(visitor, waitFor)
  else if (process.env.BADGE) await badges(visitor, waitFor)
  else {
  const a = await visitor('A')
  const b = await visitor('B')
  await waitFor(a, /^TM_PRESENCE open /)
  await waitFor(b, /^TM_PRESENCE open /)
  await b.page.waitForTimeout(1500)
  await b.page.keyboard.down('ArrowRight'); await b.page.waitForTimeout(420); await b.page.keyboard.up('ArrowRight')
  await waitFor(a, /^TM_PRESENCE visitor /)
  await waitFor(b, /^TM_PRESENCE visitor /)
  // remote-visitors.ts: a polite live region tells a screen reader someone arrived.
  await waitFor(a, /^TM_PRESENCE announce Another visitor is here\.$/)
  const live = await a.page.evaluate(() => [...document.querySelectorAll('[aria-live=polite]')].map((n) => n.textContent))
  if (!live.includes('Another visitor is here.')) failures.push(`no live region says "Another visitor is here.": ${JSON.stringify(live)}`)
  await a.page.waitForTimeout(1500)
  await a.page.screenshot({ path: join(out, 'a-sees-b.png') })
  await b.page.screenshot({ path: join(out, 'b-sees-a.png') })

  // The third visitor, as the installed app connects: no Origin, a native ticket. Node's WebSocket sends no Origin.
  const grant = await ticketFor(424242, true, OPEN_HOME)
  bot = new WebSocket(`ws://127.0.0.1:${ROOM_PORT}/room/${ROOM}-s0`)
  const botName = nameFromSeed(424242)
  const welcome = await new Promise((resolve, reject) => {
    bot.onopen = () => bot.send(JSON.stringify({ t: 'hello', v: 1, ticket: grant.ticket }))
    bot.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') resolve(m); if (m.t === 'denied') reject(new Error('bot denied')) }
    bot.onerror = () => reject(new Error('bot socket failed'))
    setTimeout(() => reject(new Error('bot got no welcome')), 10_000)
  })
  const leftmost = welcome.peers.toSorted((a, b) => a.x - b.x)[0]
  const botX = (leftmost?.x ?? 0) - 0.9
  botState = { t: 'state', x: botX, vx: 0, y: leftmost?.y ?? 0, vy: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false }
  const beat = () => bot.send(JSON.stringify({ ...botState, seq: Date.now() }))
  beat()
  // A heartbeat, as presence.ts keeps one (the room forgets a visitor silent for 12 s).
  botBeat = setInterval(beat, 3000)
  await waitFor(a, new RegExp(`^TM_PRESENCE visitor ${botName} cat`))
  await a.page.waitForTimeout(800)
  bot.send(JSON.stringify({ t: 'say', text: 'Hello from the bench!', seq: Date.now() + 1 }))
  await waitFor(a, new RegExp(`^TM_PRESENCE said ${botName}: Hello from the bench!`))
  await waitFor(b, new RegExp(`^TM_PRESENCE said ${botName}: Hello from the bench!`))
  await a.page.waitForTimeout(600)
  await a.page.screenshot({ path: join(out, 'a-bubble.png') })

  // The page's own chat panel: its bubble opens it, and it lists the line that was said.
  const chat = () => a.page.evaluate(() => { const p = document.getElementById('tm-chat'), f = document.getElementById('tm-toolbar-text')
    return { open: p.classList.contains('tm-on'), typing: document.activeElement === f, text: f.value,
      lines: [...document.querySelectorAll('#tm-toolbar-log-list .tm-tb-line:not(.tm-tb-notice)')].map((l) => l.textContent), note: [...document.querySelectorAll('#tm-toolbar-log-list .tm-tb-notice')].map((l) => l.textContent).join(' ') } })
  const until = async (what, ok, ms = 10_000) => {
    let c
    for (const end = Date.now() + ms; Date.now() < end;) { c = await chat(); if (ok(c)) return c; await a.page.waitForTimeout(100) }
    failures.push(`A's chat: ${what}: ${JSON.stringify(c)}`)
    return c
  }
  await a.page.click('#tm-chat-open')
  await a.page.click('#tm-chat-tab-chat')
  await until('the panel opens on the line that was said', (c) => c.open && c.lines.some((l) => l.includes('Hello from the bench!')))
  await a.page.screenshot({ path: join(out, 'a-panel.png') })
  await a.page.click('#tm-chat-min')
  await until('its button minimises it', (c) => !c.open)

  // Enter in the room opens it with the text box focused; Enter there sends, and the line joins the list.
  const botHeard = []
  bot.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'said') botHeard.push(m.text) }
  await a.page.keyboard.press('Enter', { delay: 100 })
  await until('Enter opens it with its text box focused', (c) => c.open && c.typing)
  await a.page.keyboard.type('Hello everyone')
  await a.page.screenshot({ path: join(out, 'a-typed.png') })
  let from = a.lines.length
  await a.page.keyboard.press('Enter')
  await waitFor(a, /^TM_PRESENCE sent Hello everyone$/, 10_000, from)
  await waitFor(a, /^TM_TOOLBAR send \d+ ok$/, 10_000, from)
  await until('the sent line is listed and the box is empty', (c) => c.text === '' && c.lines.some((l) => l.includes('Hello everyone')))
  await waitFor(b, /^TM_PRESENCE said .+: Hello everyone$/)
  if (!botHeard.includes('Hello everyone')) failures.push('the native visitor did not hear A')
  // Two at once (SAY_GAP 1.5 s, and the page itself holds back a second send for 0.4 s): the second is refused. A slow
  // machine may use the gap up between them, so the pair is said again until one falls within it.
  const QUICK = 'One moment — that was quick.'
  from = a.lines.length
  for (let i = 0; i < 5 && !a.lines.slice(from).includes(`TM_CHAT note ${QUICK}`); i++) {
    await a.page.waitForTimeout(1700)
    for (const n of [1, 2]) { await a.page.fill('#tm-toolbar-text', `again ${i}${n}`); await a.page.keyboard.press('Enter'); await a.page.waitForTimeout(450) }
    await a.page.waitForTimeout(500)
  }
  await waitFor(a, new RegExp(`^TM_CHAT note ${QUICK}$`), 1000, from)
  await until('the panel says why', (c) => c.open && c.note.includes(QUICK))
  await a.page.screenshot({ path: join(out, 'a-note-too-soon.png') })
  // Nothing typed: nothing is sent.
  await a.page.waitForTimeout(1600)
  from = a.lines.length
  await a.page.fill('#tm-toolbar-text', ''); await a.page.keyboard.press('Enter')
  await a.page.waitForTimeout(1500)
  if (a.lines.slice(from).some((l) => /^TM_(TOOLBAR|PRESENCE) (send|sent)/.test(l))) failures.push('an empty box was sent')
  // A link is refused before it leaves.
  await a.page.fill('#tm-toolbar-text', 'see example.com'); await a.page.keyboard.press('Enter')
  await waitFor(a, /^TM_CHAT note Messages can't include links, emails or phone numbers\.$/, 10_000, from)
  await until('the panel says no links', (c) => /links, emails or phone numbers/.test(c.note) && c.text === 'see example.com')
  await a.page.screenshot({ path: join(out, 'a-note-contact.png') })
  // Escape leaves the box; the panel and the text stay.
  await a.page.keyboard.press('Escape')
  await until('Escape leaves the text box', (c) => c.open && !c.typing && c.text === 'see example.com')
  // The room's own refusal (profanity is checked there) comes after the line has gone out.
  await a.page.waitForTimeout(1600)
  from = a.lines.length
  await a.page.fill('#tm-toolbar-text', 'what the fuck'); await a.page.keyboard.press('Enter')
  await waitFor(a, /^TM_PRESENCE refused blocked$/, 10_000, from)
  await waitFor(a, /^TM_CHAT note That message isn't allowed\.$/, 10_000, from)
  await a.page.keyboard.press('Escape')

  // The history survives a reload in the same tab (sessionStorage, as chat-history.ts keeps it), and so does the open panel.
  // A test-hooks build joins another hall after a reload, so only a plain one can show this.
  from = a.lines.length
  const hooked = await a.page.evaluate(() => { window.__tmHook = '?'; return new Promise((r) => setTimeout(() => r(window.__tmHook === ''), 1500)) })
  await a.page.reload()
  await waitFor(a, /^TM_PRESENCE open /, 30_000, from)
  if (hooked) console.log('chat history after a reload not checked: this bundle has test hooks (use the plain one)')
  else await until('the history is there after a reload', (c) => c.open && ['Hello from the bench!', 'Hello everyone'].every((t) => c.lines.some((l) => l.includes(t))), 15_000)
  await a.page.screenshot({ path: join(out, 'a-history-after-reload.png') })
  await a.page.click('#tm-chat-min')

  // Player cards (player-card.ts): tap the native visitor (an open room), then B (a closed one), then the
  // lit door, which enters the room (Session.visit).
  const hitOf = async (name) => {
    const re = new RegExp(`^TM_PRESENCE hit ${name} at `)
    await waitFor(a, re)
    const line = a.lines.findLast((l) => re.test(l))
    const [, x, y] = line?.match(/ at (-?\d+) (-?\d+)$/) ?? []
    return [Number(x), Number(y)]
  }
  await a.page.waitForTimeout(1200)
  const [bx, by] = await hitOf(botName)
  from = a.lines.length
  await press(a.page, bx, by)
  await waitFor(a, new RegExp(`^TM_CARD open ${botName} ${OPEN_HOME}$`), 10_000, from)
  await waitFor(a, new RegExp(`^TM_CARD door Visit ${botName}'s room wallpaper-pink-stripes 1/5$`), 10_000, from)
  await a.page.waitForTimeout(600)
  await a.page.screenshot({ path: join(out, 'a-card-open.png') })
  const bName = (a.lines.find((l) => /^TM_PRESENCE visitor .+ bunny$/.test(l)) ?? '').replace(/^TM_PRESENCE visitor (.+) bunny$/, '$1')
  const [qx, qy] = await hitOf(bName)
  from = a.lines.length
  await press(a.page, qx, qy)
  await waitFor(a, new RegExp(`^TM_CARD door ${bName}'s room is closed`), 10_000, from)
  await a.page.waitForTimeout(600)
  await a.page.screenshot({ path: join(out, 'a-card-closed.png') })
  // Back to the open card, then its door.
  from = a.lines.length
  await press(a.page, bx, by)
  await waitFor(a, /^TM_CARD door Visit /, 10_000, from)
  const doorAt = await waitFor(a, /^TM_CARD lit door at /, 10_000, from)
  const [, dx, dy] = doorAt?.match(/ at (-?[\d.]+) (-?[\d.]+)$/) ?? []
  await a.page.waitForTimeout(400)
  from = a.lines.length
  await press(a.page, Number(dx), Number(dy))
  await waitFor(a, new RegExp(`^TM_CARD visit ${OPEN_HOME}$`), 5_000, from)

  // One tab at a time (tab-turn.ts): a second tab of B's takes the turn and B leaves; focus gives it back.
  const left = []
  bot.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.t === 'leave') left.push(m.pid) })
  const pidOf = (v) => (v.lines.findLast((l) => /^TM_PRESENCE open /.test(l)) ?? '').split(' ')[2]
  const firstB = pidOf(b)
  from = b.lines.length
  const b2 = await visitor('B2', b.context)
  await waitFor(b2, /^TM_PRESENCE open /)
  await waitFor(b, /^TM_PRESENCE idle$/, 15_000, from)
  await a.page.waitForTimeout(500)
  if (!left.includes(firstB)) failures.push(`the room did not hear B (${firstB}) leave for its second tab`)
  from = b.lines.length
  const fromB2 = b2.lines.length
  await b.page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await waitFor(b2, /^TM_PRESENCE idle$/, 15_000, fromB2)
  await waitFor(b, /^TM_PRESENCE open /, 15_000, from)
  await b2.page.close({ runBeforeUnload: true })

  // A hidden tab keeps its place for 60 s (ticking about once a second), then leaves (presence.ts HIDDEN_LIMIT_MS).
  const hiddenB = pidOf(b)
  from = b.lines.length
  const setHidden = (on) => b.page.evaluate((on) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  }, on)
  await setHidden(true)
  const hiddenAt = Date.now(), leftBefore = left.length
  await b.page.waitForTimeout(50_000)
  if (left.slice(leftBefore).includes(hiddenB) || b.lines.slice(from).some((l) => /^TM_PRESENCE idle$/.test(l))) failures.push('B left before 60 s hidden')
  await waitFor(b, /^TM_PRESENCE idle$/, 25_000, from)
  const after = (Date.now() - hiddenAt) / 1000
  await b.page.waitForTimeout(1500)
  if (!left.slice(leftBefore).includes(hiddenB)) failures.push('the room did not hear the hidden B leave')
  console.log(`B left after ${after.toFixed(1)} s hidden`)
  from = b.lines.length
  await setHidden(false)
  await waitFor(b, /^TM_PRESENCE open /, 15_000, from)

  // Presence in the other rooms (join-room.ts keys): A went into the open room through the card's door;
  // B follows by its address (?room=). Then both go to the atelier (test-hooks builds: window.__tmRoom).
  const meet = async (key, shotName) => {
    await waitFor(a, new RegExp(`^TM_PRESENCE join ${key}$`), 20_000, aFrom)
    await waitFor(b, new RegExp(`^TM_PRESENCE join ${key}$`), 20_000, bFrom)
    await waitFor(a, /^TM_PRESENCE visitor .+ bunny$/, 20_000, aFrom)
    await waitFor(b, /^TM_PRESENCE visitor /, 20_000, bFrom)
    await b.page.waitForTimeout(3000) // the atelier's curtain holds the visitor until it lifts
    await b.page.keyboard.down('ArrowRight'); await b.page.waitForTimeout(600); await b.page.keyboard.up('ArrowRight')
    await a.page.waitForTimeout(2500)
    await a.page.screenshot({ path: join(out, `a-${shotName}.png`) })
    await b.page.screenshot({ path: join(out, `b-${shotName}.png`) })
  }
  let aFrom = 0, bFrom = b.lines.length
  await b.page.goto(`${origin}/index.html?room=${OPEN_HOME}`)
  await meet(OPEN_HOME, 'personal')
  aFrom = a.lines.length; bFrom = b.lines.length
  const hooks = await a.page.evaluate(() => { window.__tmRoom = 'atelier'; return new Promise((r) => setTimeout(() => r(window.__tmRoom === ''), 1500)) })
  if (hooks) {
    await b.page.evaluate(() => { window.__tmRoom = 'atelier' })
    await meet('atelier', 'atelier')
  } else console.log('atelier presence not checked: this bundle has no test hooks (build with bench/defold/test-hooks.settings)')
  // R2-18: a visitor anywhere in the visible window keeps their name pill (not only inside the 390-wide
  // design column of a wide window). One page per shape, alone with a native visitor 3 world units to the
  // left in the personal room: outside that column on a computer, off screen on a phone (so 1 unit there).
  for (const [vp, opts, dx] of [['d1080', { viewport: { width: 1920, height: 1080 } }, 3], ['se', { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, 1], ['ph', { viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, 1]]) {
    for (const v of [a, b]) await v.context.close().catch(() => {})
    clearInterval(botBeat); bot.close()
    const v = await visitor(vp, await browser.newContext(opts))
    await v.page.goto(`${origin}/index.html?room=${OPEN_HOME}`)
    await waitFor(v, new RegExp(`^TM_PRESENCE join ${OPEN_HOME}$`))
    await waitFor(v, /^TM_PRESENCE open /)
    const g = await ticketFor(515151, true, OPEN_HOME, OPEN_HOME)
    const name = nameFromSeed(515151)
    bot = new WebSocket(`ws://127.0.0.1:${ROOM_PORT}/room/${OPEN_HOME}-s0`)
    // A visitor alone in a room sends nothing: join first, then read where they stand from their state.
    // They walk in after joining: place the bot from where they come to rest (their x unchanged for 1 s).
    let theirs, movedAt
    const stands = (x) => { if (x !== theirs) { theirs = x; movedAt = Date.now() } }
    bot.onopen = () => bot.send(JSON.stringify({ t: 'hello', v: 1, ticket: g.ticket }))
    bot.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') { if (m.peers[0]) stands(m.peers[0].x); botState = { ...botState, x: -50 }; beat() } else if (m.t === 'state') stands(m.x) }
    for (let i = 0; i < 200 && !(Date.now() - movedAt > 1000); i++) await v.page.waitForTimeout(100)
    if (theirs === undefined) throw new Error(`${vp}: the visitor never came to rest`)
    botState = { ...botState, x: theirs - dx }
    console.log(`${vp}: visitor at x=${theirs}, bot at ${botState.x}`)
    beat(); botBeat = setInterval(beat, 3000)
    await waitFor(v, new RegExp(`^TM_PRESENCE visitor ${name} `))
    await v.page.waitForTimeout(3000)
    await v.page.screenshot({ path: join(out, `tag-${vp}.png`) })
    const hit = v.lines.findLast((l) => l.startsWith(`TM_PRESENCE hit ${name} at `))
    const x = Number(hit?.split(' at ')[1]?.split(' ')[0])
    console.log(`${vp}: tag ${hit ?? 'none'}`)
    // The hit is logged only while the pill is drawn; on a computer it must lie left of the design column.
    if (!hit) failures.push(`${vp}: no name pill for a visitor ${dx} units to the left`)
    else if (vp === 'd1080' && !(x < 0)) failures.push(`${vp}: the check's visitor should stand left of the design column, hit x=${x}`)
    if (hit) {
      // The pill's visitor opens their card where they stand (the hit is in the GUI's 390x844 units, y down).
      const [gx, gy] = hit.split(' at ')[1].split(' ').map(Number)
      const c = await v.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
      const k = Math.min(c.w / 390, c.h / 844), px = c.x + (c.w - 390 * k) / 2 + gx * k, py = c.y + (c.h - 844 * k) / 2 + gy * k
      const from = v.lines.length
      if (opts.hasTouch) await v.page.touchscreen.tap(px, py)
      else await press(v.page, px, py)
      await waitFor(v, new RegExp(`^TM_CARD open ${name} `), 10_000, from)
      await v.page.waitForTimeout(600)
      await v.page.screenshot({ path: join(out, `tag-${vp}-card.png`) })
    }
    await v.context.close()
  }
  console.log(`room server: ${welcome.peers.length} peers before the bot joined`)
  }
} catch (e) {
  failures.push(String(e?.stack ?? e))
} finally {
  clearInterval(botBeat)
  bot?.close()
  await browser.close()
  server.close()
  wrangler.kill('SIGINT')
}
if (failures.length) {
  console.error(`FAILED\n${failures.join('\n')}`)
  process.exit(1)
}
console.log(`PASSED: screenshots in ${out}`)
