// The hall's world scene, checked against the web player's numbers: the left camera bound, the door signs
// and guides (including GET /api/bootstrap's missing label/guide), the lobby pillar and rule book, the
// Christmas garland, balanced two-line titles, plaque text that fits, the cafe cat's draw order, the door
// walk-in/fade/next-room order, and the first page coming from the live epoch.
// Usage: node scripts/lab-hall-world.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, "dist/html5-hooks/TinyMuseums")
const out = process.argv[3] ?? process.env.W2_OUT
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const VIEWPORTS = {
  ph: { width: 390, height: 844, deviceScaleFactor: 3 },
  se: { width: 375, height: 667, deviceScaleFactor: 2 },
  d1080: { width: 1920, height: 1080, deviceScaleFactor: 1 },
}

// The published doors the web page carries (the bootstrap answer omits their labels and guides).
const WEB_DOORS = [
  { id: 'atelier', room: 'hall', x: -9.1, to: 'atelier', label: 'Costume Atelier', style: 'gallery', scale: 1, under: false, toDoor: 'gallery', guide: null },
  { id: 'hall-pond-1', room: 'hall', x: 17.3, to: 'pond', label: '', style: 'forest', scale: 0.3, under: true, toDoor: 'pond-hall-1', guide: { npc: 'moss', lines: ['Hello there! This door leads to the pond.', 'Would you like me to show you the way?'] } },
]
const LIVE_EPOCH = 99
const hallRequests = []
const requests = []
const hallCalls = []
let failFirstArmed = false
let rscMode = null
// The boot-order check: a member /api/me answer held up by a delayed /api/bootstrap.
let memberMode = 'guest'
let who = null
let bootstrapDelay = 0
// A door list where one label and one guide are React reference strings, not words.
const REFS_DOORS = [
  { ...WEB_DOORS[0], label: '$undefined' },
  { ...WEB_DOORS[1], label: 'Pond Door', guide: { npc: '$L1', lines: [] } },
]

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
  requests.push({ method: req.method, url: req.url, rsc: req.headers.rsc ?? null, host: req.headers.host ?? '', at: Date.now() })
  // The door payload is deliberately fetched from the API base origin (a different host alias here),
  // so the lab server has to answer the RSC preflight and allow the cross-origin read.
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'rsc', 'access-control-allow-methods': 'GET' })
    return res.end()
  }
  if (path === '/arm-first-fail') { failFirstArmed = true; return res.writeHead(204).end() }
  if (path === '/rsc-mode') { rscMode = u.searchParams.get('mode'); return res.writeHead(204).end() }
  // H2-31 boot order: ?member=1 makes /api/me answer with a member, delay holds /api/bootstrap back.
  if (path === '/boot-order') {
    memberMode = u.searchParams.get('member') === '1' ? 'member' : 'guest'
    bootstrapDelay = Number(u.searchParams.get('delay') ?? 0) || 0
    return res.writeHead(204).end()
  }
  // GET /api/bootstrap: geometry only, as the route sends it.
  if (path === '/api/bootstrap') {
    const body = JSON.stringify(JSON.parse(bootstrap()))
    if (bootstrapDelay > 0) return setTimeout(() => json(200, JSON.parse(body)), bootstrapDelay)
    return json(200, JSON.parse(body))
  }
  // The web page's flight payload: the full published doors (label, guide). Only the doors array is used.
  if (path === '/museum' && req.headers.rsc) {
    const headers = { 'content-type': 'text/x-component', 'access-control-allow-origin': '*' }
    if (rscMode === 'truncated') {
      rscMode = null
      return res.writeHead(200, headers).end('1:{"doors":[{"id":"atelier","room":"hall","x":-9.1,"to":"atelier","label":"Costume Atelier"')
    }
    const doors = rscMode === 'refs' ? REFS_DOORS : WEB_DOORS
    rscMode = null
    return res.writeHead(200, headers).end(`1:{"doors":${JSON.stringify(doors)}}`)
  }
  if (path === '/api/hall') {
    hallRequests.push(req.url)
    const after = Number(u.searchParams.get('after') ?? 0)
    if (failFirstArmed && after === 0) {
      failFirstArmed = false
      hallCalls.push({ url: req.url, at: Date.now(), failed: true })
      return res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"busy"}')
    }
    const body = hallPage(req.url)
    hallCalls.push({ url: req.url, at: Date.now(), failed: false })
    if (!body) return res.writeHead(400).end()
    const page = JSON.parse(body)
    page.epochId = LIVE_EPOCH
    // A live first page the bundled epoch does not have, so the lab can prove which one is drawn.
    for (const slot of page.slots) if (slot.index === 0 && slot.display) slot.display.title = 'Live Epoch Piece'
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(page))
  }
  if (path === '/w2/who') { who = { id: u.searchParams.get('id'), name: u.searchParams.get('name'), delay: Number(u.searchParams.get('delay') ?? 0) }; if (!who.id) who = null; return res.writeHead(204).end() }
  if (path === '/api/me/name' && req.method === 'PUT') { await read(); const body = who ? { name: who.name || null } : { error: 'unauthorized' }; const send = () => json(who ? 200 : 401, who && who.name ? body : (who ? { name: '' } : body)); return who?.delay ? setTimeout(send, who.delay) : send() }
  if (path === '/api/me' && who) return json(200, { member: { id: who.id } })
  if (path === '/api/me') {
    return json(200, memberMode === 'member'
      ? { member: { id: '11111111-1111-4111-8111-111111111111' } }
      : { member: null })
  }
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit' || path === '/api/events') { for await (const _ of req); return res.writeHead(204).end() }
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') { for await (const _ of req); return res.writeHead(401).end() }
  if (path === '/api/rooms/hall') return json(200, { canEdit: false, open: true })
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const file = path.startsWith('/pieces/') ? pieceFile(path) : path.startsWith('/hooks/') ? join(process.env.HOOKS, path.slice(7)) : join(root, path)
    if (!file) throw new Error('not mapped')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { if (!res.headersSent) res.writeHead(404).end() }
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}/`

const allLines = []
const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
async function open(vp, query = '', requireBoot = true) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor })
  const lines = []
  const push = (t, at) => { lines.push({ t, at }); allLines.push({ t, at }) }
  page.on('console', (m) => push(m.text().trim(), Date.now()))
  page.on('pageerror', (e) => push('pageerror ' + e, Date.now()))
  await page.goto(base + query, { waitUntil: 'domcontentloaded' })
  const p = { page, lines, vp }
  const booted = await waitFor(p, /^TM_BOOT/, 0, requireBoot ? 30000 : 15000)
  if (requireBoot && !booted) throw new Error('no TM_BOOT')
  if (booted) await waitFor(p, /^TM_STATS/, 0, 15000)
  return p
}
const has = (p, re, from = 0) => p.lines.slice(from).find((l) => re.test(l.t))
async function waitFor(p, re, from = 0, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const l = has(p, re, from); if (l) return l; await p.page.waitForTimeout(100) }
  return null
}
async function goto(p, x) {
  await p.page.evaluate((h) => { window.__tmHook = h }, `goto:${x}`)
  await p.page.waitForTimeout(2000)
}
async function where(p) {
  const from = p.lines.length
  await p.page.evaluate(() => { window.__tmHook = 'where' })
  await waitFor(p, /^TM_WHERE /, from, 4000)
  await p.page.waitForTimeout(300)
  const at = {}
  for (const l of p.lines.slice(from)) {
    const m = /^TM_WHERE (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l.t)
    if (m) at[m[1]] = { x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }
  }
  return at
}
async function world(p) {
  const from = p.lines.length
  await p.page.evaluate(() => { window.__tmHook = 'world' })
  const first = await waitFor(p, /^TM_WORLD camera /, from, 4000)
  await p.page.waitForTimeout(300)
  return { first, lines: p.lines.slice(from).map((l) => l.t) }
}
const worldValues = (lines) => {
  const get = (re) => lines.map((t) => re.exec(t)).find(Boolean)
  return { camera: get(/^TM_WORLD camera (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$/), item: (key) => get(new RegExp(`^TM_WORLD item ${key} [^ ]+ (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+)$`)), garland: get(/^TM_WORLD garland (\d+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$/), sign: lines.filter((t) => t.startsWith('TM_WORLD sign ')), signlabel: lines.filter((t) => t.startsWith('TM_WORLD signlabel ')), cat: (key) => get(new RegExp(`^TM_WORLD item ${key} `)), pin: lines.find((t) => t.startsWith('TM_WORLD pin bowtie ')) }
}
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol
const cameraMin = (vp) => { const fh = Math.max(6.4, 3.6 / (vp.width / vp.height)); const vw = fh * vp.width / vp.height; return -7.1819 + vw / 2 } // the member door's left edge, 0.15 past (lua/hall.lua camera_min_x)

export { open, waitFor, goto, where, world, check, base, browser, server, out, has, allLines }
export const finish = async () => { await browser.close(); server.close(); await writeFile(join(out, 'console.txt'), allLines.map((l) => l.t).join('\n')); process.exit(passed ? 0 : 1) }
