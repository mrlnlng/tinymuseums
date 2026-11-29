// Presence end to end, against the real room server (apps/presence under wrangler dev, on this machine):
//   - serves an HTML5 bundle with POST /api/presence/ticket signing tickets with a lab secret (the web
//     route's own signTicket and nameFromSeed), every other API route answering 404;
//   - opens it twice in headless Chromium (390x844 at DPR 3), visitor A and visitor B, and walks B a little
//     to the right; expects each to log TM_PRESENCE open and then TM_PRESENCE visitor for the other;
//   - joins a third visitor from Node with a native ticket (no Origin header, as the installed app's
//     extension-websocket connects), standing beside A, and has it say a line; expects TM_PRESENCE said on
//     both pages and screenshots A with the speech bubble;
//   - opens A's chat panel (the line, 3 here, both others listed) and screenshots it.
// Usage: node scripts/lab-presence.mjs [bundle-dir] [out-dir]
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { signTicket } from '../../../packages/core/src/presence/ticket.ts'
import { nameFromSeed } from '../../../packages/core/src/presence/names.ts'

const app = fileURLToPath(new URL('..', import.meta.url))
const repo = join(app, '../..')
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-presence')
const W = 390
const H = 844
const SECRET = 'lab-presence-secret'
const ROOM_PORT = 8797
const ROOM = 'hall-e0'
mkdirSync(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const randomPid = () => Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
const ticketFor = async (seed, native = false) => {
  const exp = Date.now() + (native ? 60_000 : 600_000)
  const ticket = await signTicket({ pid: randomPid(), name: nameFromSeed(seed), room: ROOM, exp, ...(native ? { kind: 'native' } : {}) }, SECRET)
  return { ticket, exp, url: `http://127.0.0.1:${ROOM_PORT}` }
}

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/api/presence/ticket' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    const { room, seed } = JSON.parse(body || '{}')
    if (room !== ROOM || !Number.isInteger(seed)) return res.writeHead(400).end('{"error":"invalid"}')
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify(await ticketFor(seed)))
  }
  if (path.startsWith('/api/')) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not_found"}')
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
  res.end(await readFile(file))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`

const wrangler = spawn(join(repo, 'node_modules/.bin/wrangler'), ['dev', '--port', String(ROOM_PORT), '--ip', '127.0.0.1',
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
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let bot
try {
  const visitor = async (label) => {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
    const page = await context.newPage()
    const lines = []
    page.on('console', (m) => {
      const t = m.text()
      if (t.startsWith('TM_PRESENCE') || /error/i.test(t)) { lines.push(t); console.log(`${label}: ${t}`) }
    })
    page.on('pageerror', (e) => { lines.push(`pageerror ${e.message}`); console.log(`${label}: pageerror ${e.message}`) })
    await page.goto(`${origin}/index.html`)
    return { page, lines, label }
  }
  const waitFor = async (v, pattern, ms = 30_000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = v.lines.find((l) => pattern.test(l))
      if (hit) return hit
      await new Promise((r) => setTimeout(r, 100))
    }
    failures.push(`${v.label}: no line matching ${pattern}`)
    return null
  }
  const a = await visitor('A')
  const b = await visitor('B')
  await waitFor(a, /^TM_PRESENCE open /)
  await waitFor(b, /^TM_PRESENCE open /)
  await b.page.waitForTimeout(1500)
  await b.page.keyboard.down('ArrowRight'); await b.page.waitForTimeout(420); await b.page.keyboard.up('ArrowRight')
  await waitFor(a, /^TM_PRESENCE visitor /)
  await waitFor(b, /^TM_PRESENCE visitor /)
  await a.page.waitForTimeout(1500)
  await a.page.screenshot({ path: join(out, 'a-sees-b.png') })
  await b.page.screenshot({ path: join(out, 'b-sees-a.png') })

  // The third visitor, as the installed app connects: no Origin, a native ticket. Node's WebSocket sends no Origin.
  const grant = await ticketFor(424242, true)
  bot = new WebSocket(`ws://127.0.0.1:${ROOM_PORT}/room/${ROOM}-s0`)
  const botName = nameFromSeed(424242)
  const welcome = await new Promise((resolve, reject) => {
    bot.onopen = () => bot.send(JSON.stringify({ t: 'hello', v: 1, ticket: grant.ticket }))
    bot.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') resolve(m); if (m.t === 'denied') reject(new Error('bot denied')) }
    bot.onerror = () => reject(new Error('bot socket failed'))
    setTimeout(() => reject(new Error('bot got no welcome')), 10_000)
  })
  const xs = welcome.peers.map((p) => p.x).sort((p, q) => p - q)
  const botX = (xs[0] ?? 0) - 0.9
  bot.send(JSON.stringify({ t: 'state', x: botX, vx: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, seq: Date.now() }))
  await waitFor(a, new RegExp(`^TM_PRESENCE visitor ${botName} cat`))
  await a.page.waitForTimeout(800)
  bot.send(JSON.stringify({ t: 'say', text: 'Hello from the bench!', seq: Date.now() + 1 }))
  await waitFor(a, new RegExp(`^TM_PRESENCE said ${botName}: Hello from the bench!`))
  await waitFor(b, new RegExp(`^TM_PRESENCE said ${botName}: Hello from the bench!`))
  await a.page.waitForTimeout(600)
  await a.page.screenshot({ path: join(out, 'a-bubble.png') })

  // The chat button (.chat-dock: 16 px from the right, 18 from the bottom, 40 px).
  await press(a.page, W - 16 - 20, H - 18 - 20)
  await a.page.waitForTimeout(500)
  await a.page.screenshot({ path: join(out, 'a-panel.png') })
  console.log(`room server: ${welcome.peers.length} peers before the bot joined`)
} catch (e) {
  failures.push(String(e?.stack ?? e))
} finally {
  bot?.close()
  await browser.close()
  server.close()
  wrangler.kill('SIGINT')
}
if (failures.length) {
  console.error(`FAILED\n${failures.join('\n')}`)
  process.exit(1)
}
console.log(`ok: screenshots in ${out}`)
