// The pond's presence end to end, against the real room server (apps/presence under wrangler dev):
//   - visitor A (a test-hooks bundle in headless Chromium, 390x844 at DPR 3) enters the pond and joins its room;
//   - a bot joins from Node, stands a little into the grass (depth 0.6) as a cat and claims pond-spot-1;
//   - A sees the bot at its depth, ripple 1 is hidden and cannot be fished; ripple 2 is claimed and fished;
//   - the bot's claim on A's spot is refused, and its line reaches A's speech bubble.
// Usage: node scripts/pond-lab-presence.mjs [hooks-bundle-dir] [out-dir]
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
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/p2b/presence')
const W = 390
const H = 844
const SECRET = 'pond-lab-presence-secret'
const ROOM_PORT = 8798 // lab-presence.mjs uses 8797
const ROOM = 'pond'
mkdirSync(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const randomPid = () => Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
const ticketFor = async (seed, native = false) => {
  const exp = Date.now() + 600_000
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

const failures = []
const check = (ok, name) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failures.push(name) }
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let bot
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  const page = await context.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('TM_') && !t.startsWith('TM_STATS') && !t.startsWith('TM_POND at')) lines.push(t) })
  page.on('pageerror', (e) => lines.push(`pageerror ${e.message}`))
  const waitFor = async (pattern, ms = 30_000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = lines.find((l) => pattern.test(l))
      if (hit) return hit
      await new Promise((r) => setTimeout(r, 100))
    }
    return null
  }
  const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
  await page.goto(`${origin}/index.html`)
  check(await waitFor(/^TM_ROOM enter hall/), 'A: the hall loads')
  await page.waitForTimeout(1000)
  await hook('__tmRoom', 'pond')
  check(await waitFor(/^TM_PRESENCE join pond/), 'A: the pond joins its presence room')
  check(await waitFor(/^TM_PRESENCE open /), 'A: the room is open')

  const grant = await ticketFor(515151, true)
  bot = new WebSocket(`ws://127.0.0.1:${ROOM_PORT}/room/${ROOM}-s0`)
  const botName = nameFromSeed(515151)
  const inbox = []
  const welcome = await new Promise((resolve, reject) => {
    bot.onopen = () => bot.send(JSON.stringify({ t: 'hello', v: 1, ticket: grant.ticket }))
    bot.onmessage = (e) => { const m = JSON.parse(e.data); inbox.push(m); if (m.t === 'welcome') resolve(m); if (m.t === 'denied') reject(new Error('bot denied')) }
    bot.onerror = () => reject(new Error('bot socket failed'))
    setTimeout(() => reject(new Error('bot got no welcome')), 10_000)
  })
  const ax = welcome.peers[0]?.x ?? 0
  bot.send(JSON.stringify({ t: 'state', x: ax + 1.2, vx: 0, facing: -1, d: 0.6, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, seq: Date.now() }))
  bot.send(JSON.stringify({ t: 'claim', item: 'pond-spot-1' }))
  check(await waitFor(new RegExp(`^TM_PRESENCE visitor ${botName} cat`)), 'A: sees the bot as a cat')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(out, 'a-sees-bot.png') })

  lines.length = 0
  await hook('__tmPond', 'spot 1')
  await page.waitForTimeout(4000)
  check(!lines.some((l) => /^TM_POND claim 1|^TM_FISH open/.test(l)), 'A: the spot the bot holds cannot be fished')
  await hook('__tmPond', 'spot 2')
  check(await waitFor(/^TM_POND claim 2/, 20_000), 'A: standing on ripple 2 claims pond-spot-2')
  check(await waitFor(/^TM_FISH open/, 10_000), 'A: the room grants it and the fishing view opens')
  const before = inbox.length
  bot.send(JSON.stringify({ t: 'claim', item: 'pond-spot-2' }))
  await page.waitForTimeout(1500)
  const holds = inbox.slice(before).concat(inbox).filter((m) => JSON.stringify(m).includes('pond-spot-2'))
  console.log(`bot saw for pond-spot-2: ${holds.map((m) => JSON.stringify(m)).slice(-3).join(' ')}`)
  check(!lines.some((l) => /^TM_POND spot_lost/.test(l)), 'A: keeps the spot the bot also asked for')
  await page.mouse.move(W - 32, 32); await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up()
  check(await waitFor(/^TM_POND fishing closed/, 8000), 'A: back on the bank')
  bot.send(JSON.stringify({ t: 'say', text: 'Nice catch!', seq: Date.now() + 1 }))
  check(await waitFor(new RegExp(`^TM_PRESENCE said ${botName}: Nice catch!`)), 'A: hears the bot')
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(out, 'a-bubble.png') })
  check(!lines.some((l) => l.startsWith('pageerror')), 'no page errors')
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
console.log(`all passed: screenshots in ${out}`)
