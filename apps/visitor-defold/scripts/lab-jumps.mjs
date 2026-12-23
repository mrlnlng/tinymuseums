// Other visitors' jumps, against the real room server (as lab-presence.mjs starts it): page A watches page B
// press Space, then a scripted Cheese (who owns the character) jump, and do the running somersault.
// Checks B's jump reaches the room, and leaves frames of A's page to look at.
// Usage: .omc/gate/gate.sh node scripts/lab-jumps.mjs [bundle-dir] [out-dir]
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

const app = fileURLToPath(new URL('..', import.meta.url))
const repo = join(app, '../..')
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-jumps')
const W = 1024
const H = 768
const SECRET = 'lab-presence-secret'
const ROOM_PORT = Number(process.env.ROOM_PORT ?? 8807)
const ROOM = 'hall-e0'
mkdirSync(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const randomPid = () => Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
// Every page's visitor has a closed room, the native one an open room (the player card's two looks).
const OPEN_HOME = 'r-labroom1', SHUT_HOME = 'r-shutroom'
const ticketFor = async (seed, native = false, home = SHUT_HOME, room = ROOM, own = undefined) => {
  const exp = Date.now() + (native ? 60_000 : 600_000)
  const name = nameFromSeed(seed)
  const ticket = await signTicket({ pid: randomPid(), name, room, exp, home, ...(own ? { own } : {}), ...(native ? { kind: 'native' } : {}) }, SECRET)
  return { ticket, exp, url: `http://127.0.0.1:${ROOM_PORT}`, name }
}

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/api/presence/ticket' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    const { seed } = JSON.parse(body || '{}')
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify(await ticketFor(seed)))
  }
  const json = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  if (path === `/api/rooms/${OPEN_HOME}`) return json({ open: true, published: [{ id: 'wall1', kind: 'finish', ref: 'wallpaper-pink-stripes', zone: 'wallpaper', x: 0 }, { id: 'base1', kind: 'finish', ref: 'baseboard-short', zone: 'baseboard', x: 0 }] })
  if (path === `/api/rooms/${SHUT_HOME}`) return json({ open: false })
  if (path === '/api/bootstrap' && new URL(req.url, 'http://x').searchParams.get('room') === OPEN_HOME) {
    return json({ v: 1, doors: [], room: { slug: OPEN_HOME, ownerName: 'Lab Owner', width: 20, open: true, canEdit: false,
      placements: [{ id: 'wall1', kind: 'finish', ref: 'wallpaper-pink-stripes', zone: 'wallpaper', x: 0 }] } })
  }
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

const failures = []
const browser = await chromium.launch({ args: process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist'] : [] })
let bot, beat
try {
  const open = async (label) => {
    const context = await browser.newContext({ viewport: { width: W, height: H } })
    // Peanut's welcome and the swipe hint already seen (lua/first_visit.lua), so the keys reach the visitor.
    await context.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint']) sessionStorage.setItem(`tiny-museum:${k}`, '1') })
    // With no site behind it each page opens a demo hall with an id of its own: one room for all of them.
    await context.addInitScript((room) => {
      const Real = window.WebSocket
      window.WebSocket = class extends Real { constructor(url, ...rest) { super(String(url).replace(/hall-e\d+-s/, `${room}-s`), ...rest) } }
    }, ROOM)
    const page = await context.newPage()
    const lines = []
    page.on('console', (m) => { const t = m.text(); if (/^TM_PRESENCE|error/i.test(t) && !/Empty resource path/.test(t)) { lines.push(t); console.log(`${label}: ${t}`) } })
    await page.goto(`${origin}/index.html`)
    return { page, lines }
  }
  const until = async (test, what, ms = 30_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (test()) return true
    failures.push(what)
    return false
  }
  const a = await open('A'), b = await open('B')
  await until(() => a.lines.some((l) => /^TM_PRESENCE open/.test(l)) && b.lines.some((l) => /^TM_PRESENCE open/.test(l)), 'both pages joined')
  const heard = []
  const grant = await ticketFor(424242, true, OPEN_HOME, ROOM, ['character:cheese'])
  bot = new WebSocket(`ws://127.0.0.1:${ROOM_PORT}/room/${ROOM}-s0`)
  bot.onopen = () => bot.send(JSON.stringify({ t: 'hello', v: 1, ticket: grant.ticket }))
  bot.onmessage = (e) => heard.push(JSON.parse(e.data))
  await until(() => heard.some((m) => m.t === 'welcome'), 'the bot joined')
  const me = { t: 'state', x: 1.3, vx: 0, facing: 1, look: { kind: 'cheese', costume: null, bow: null }, sit: false, helm: false, cup: false, jump: 0 }
  const send = (over = {}) => bot.send(JSON.stringify({ ...Object.assign(me, over), seq: Date.now() }))
  send()
  beat = setInterval(send, 3000)
  await b.page.waitForTimeout(1500)
  await b.page.keyboard.down('ArrowRight'); await b.page.waitForTimeout(700); await b.page.keyboard.up('ArrowRight')
  await until(() => a.lines.some((l) => /^TM_PRESENCE dressed .* cheese/.test(l)), 'A drew Cheese')
  await a.page.waitForTimeout(2500)
  const frames = async (name, count) => {
    for (let i = 0; i < count; i++) await a.page.screenshot({ path: join(out, `${name}-${i}.png`) })
  }
  await frames('still', 1)
  await b.page.keyboard.down('Space'); setTimeout(() => b.page.keyboard.up('Space'), 100)
  await frames('b-jump', 12)
  await until(() => heard.some((m) => m.t === 'state' && m.jump >= 1), "B's jump reached the others", 2000)
  send({ jump: 1 })
  await frames('cheese-jump', 12)
  send({ jump: 2, flip: true })
  await frames('cheese-flip', 12)
  // Four jumps on the run: the fourth is the somersault.
  await b.page.keyboard.down('ArrowRight')
  await b.page.waitForTimeout(400)
  for (let i = 0; i < 4; i++) { await b.page.keyboard.press('Space', { delay: 80 }); await b.page.waitForTimeout(620) }
  await b.page.keyboard.up('ArrowRight')
  await until(() => heard.some((m) => m.t === 'state' && m.flip === true && m.jump === 5), "B's somersault reached the others", 2000)
  console.log("B's jumps as heard:", JSON.stringify([...new Set(heard.filter((m) => m.t === 'state' && m.jump).map((m) => `${m.jump}${m.flip ? ' flip' : ''}`))]))
} finally {
  clearInterval(beat); bot?.close()
  await browser.close(); wrangler.kill(); server.close()
}
console.log(failures.length ? `FAIL ${failures.join('; ')}` : `ok, frames in ${out}`)
process.exit(failures.length ? 1 : 0)
