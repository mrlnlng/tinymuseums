// Hammond (cast id sprig) at his fixed post by the guest board, and his auction desk sheet, at every size. Test-hooks build (SETTINGS=bench/defold/test-hooks.settings).
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-auction-desk.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-auction-desk')
await mkdir(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

const posted = []
const auction = {
  allowanceLeft: 1000,
  paintings: [{ id: '11111111-1111-4111-8111-111111111111', title: 'Blue Morning', canvasId: 'postcard', appraisal: { low: 80, high: 120 } },
    { id: '33333333-3333-4333-8333-333333333333', title: null, canvasId: 'study', appraisal: { low: 40, high: 60 } }],
  lots: [{ id: 'lot-open', paintingId: 'y', title: 'Sleepy Hills', status: 'open', reserve: 94, appraisal: { low: 90, high: 130 } },
    { id: 'lot-miss', paintingId: 'z', title: 'Red Roof', status: 'unsold', reserve: 94, appraisal: { low: 90, high: 130 } },
    { id: 'lot-old', paintingId: 'x', title: 'Old Barn', status: 'sold', price: 120, payout: 108, reserve: 0, appraisal: { low: 90, high: 130 } }],
}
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
  if (path === '/api/me') return json(200, { member: { id: 'fixture-seller' } })
  if (path === '/api/auction' && req.method === 'GET') return json(200, auction)
  if (path === '/api/auction/lots' && req.method === 'POST') {
    const b = await read(); posted.push(b)
    auction.paintings = auction.paintings.filter((p) => p.id !== b.paintingId)
    auction.lots.unshift({ id: 'lot-new', paintingId: b.paintingId, title: 'Blue Morning', status: 'open', reserve: 90, appraisal: { low: 80, high: 120 } })
    return json(200, auction.lots[0])
  }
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
const SIZES = [
  { id: '375x667', w: 375, h: 667, dpr: 3, touch: true },
  { id: '390x844', w: 390, h: 844, dpr: 3, touch: true },
  { id: '430x932', w: 430, h: 932, dpr: 3, touch: true },
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: '667x375', w: 667, h: 375, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: '820x1180', w: 820, h: 1180, dpr: 2, touch: true },
  { id: '1440x900', w: 1440, h: 900, dpr: 1, touch: false },
].filter((s) => !process.env.ONLY || process.env.ONLY.split(',').includes(s.id))
let page, lines = [], errors = []
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
async function waitFor(cond, ms = 8000) {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}
const has = (re, from = 0) => lines.slice(from).find((l) => re.test(l))
const last = (re) => [...lines].reverse().find((l) => re.test(l))
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function hook(h) { await page.evaluate((h) => { window.__tmHook = h }, h); await frames(3) }
async function open(size) {
  page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    lines.push(text)
    if (text === 'ERROR:RESOURCE: Empty resource path' || /status of (404|401)/.test(text)) return
    if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.addInitScript(() => {
    window.__opened = []; window.open = (url) => { window.__opened.push(url); return null }
    for (const k of ['swipe-hint', 'peanut-welcome', 'keep-sideways']) { try { sessionStorage.setItem('tiny-museum:' + k, '1') } catch {} }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`)
  await waitFor(() => has(/^TM_BOOT/), 30000)
  await waitFor(() => has(/^TM_STATS/), 10000)
}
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
const shot = async (size, name) => { await page.waitForTimeout(400); const f = join(out, `${size.id}-${name}.png`); await page.screenshot({ path: f }); console.log('shot', f) }

for (const size of SIZES) {
  console.log(`-- ${size.id}`)
  await open(size)
  let at = await where()
  for (let i = 0; i < 10 && !at.computer; i++) { await hook('goto:400'); await page.waitForTimeout(800); at = await where() }
  check(at.computer, `${size.id}: the guest board is built`)
  await hook(`goto:${at.computer.x}`)
  await page.waitForTimeout(1800)
  const faceRe = /^TM_NPC face sprig ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/
  check(await waitFor(() => has(faceRe), 6000), `${size.id}: Hammond is drawn: ${last(faceRe) ?? 'none'}`)
  await shot(size, 'post')
  await page.evaluate(() => { window.__tmAuctionOpen = '1' })
  await page.waitForFunction(() => window.__tmAuction?.w > 0, undefined, { timeout: 10000 })
  await page.waitForFunction(() => window.__tmAuction?.paintings === 2, undefined, { timeout: 10000 })
  await shot(size, 'offer')
  const A = await page.evaluate(() => window.__tmAuction)
  check(A.lots === 3 && A.paintings === 2, `${size.id}: the desk lists 2 paintings and 3 lots`)
  const compact = size.w > size.h || size.h < 420
  const ox = (size.w - A.layoutW) / 2, oy = (size.h - A.layoutH) / 2 // sideways centres a narrower layout
  const sales = /sales@([-\d.]+),([-\d.]+)/.exec(A.tabs ?? '') // the My sales folder tab's probe centre
  await page.mouse.click(ox + (sales ? +sales[1] : A.x + A.w * 0.75), oy + (sales ? +sales[2] : A.y + (compact ? 23 : 99)))
  await page.waitForFunction(() => window.__tmAuction?.tab === 2, undefined, { timeout: 5000 })
  await shot(size, 'sales')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close()
server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
