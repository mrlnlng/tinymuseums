// Hammond's auction desk folder tabs (Sell / My sales, lua/folder_tabs.lua) at the phone, tablet and desktop
// shapes: each tab is tapped through its probe centre (window.__tmAuction.tabs) and shot; tab targets must
// stay clear of the X and inside the sheet. Test-hooks build (SETTINGS=bench/defold/test-hooks.settings).
//   .omc/gate/gate.sh node apps/visitor-defold/scripts/lab-auction-tabs.mjs [bundle-dir] [out-dir]
// Default bundle: the scratch hooks build .scratch/auction-app/dist/html5-hooks-auction/TinyMuseums.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, '../../.scratch/auction-app/dist/html5-hooks-auction/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/auction-tabs')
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
  { id: 'sideways-828x309', w: 828, h: 309, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: 'sideways-757x283', w: 757, h: 283, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: 'upright-375x667', w: 375, h: 667, dpr: 3, touch: true },
  { id: 'upright-390x844', w: 390, h: 844, dpr: 3, touch: true },
  { id: 'upright-430x932', w: 430, h: 932, dpr: 3, touch: true },
  { id: 'tablet-820x1180', w: 820, h: 1180, dpr: 2, touch: true },
  { id: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
].filter((s) => !process.env.ONLY || process.env.ONLY.split(',').some((o) => s.id.includes(o)))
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
    if (text === 'ERROR:RESOURCE: Empty resource path' || /unsafe header "User-Agent"/.test(text) || /status of (404|401)/.test(text)) return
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

const tabsOf = (A) => Object.fromEntries((A.tabs || '').split(' ').filter(Boolean).map((p) => { const [id, xy] = p.split('@'); const [x, y] = xy.split(',').map(Number); return [id, { x, y }] }))
for (const size of SIZES) {
  console.log(`-- ${size.id}`)
  await open(size)
  let at = await where()
  for (let i = 0; i < 10 && !at.computer; i++) { await hook('goto:400'); await page.waitForTimeout(800); at = await where() }
  if (!check(at.computer, `${size.id}: the guest board is built`)) { await page.close(); continue }
  await page.evaluate(() => { window.__tmAuctionOpen = '1' })
  await page.waitForFunction(() => window.__tmAuction?.paintings === 2, undefined, { timeout: 10000 })
  const ox = (size.w - (await page.evaluate(() => window.__tmAuction.layoutW))) / 2
  const oy = (size.h - (await page.evaluate(() => window.__tmAuction.layoutH))) / 2
  const A0 = await page.evaluate(() => window.__tmAuction)
  for (const [id, n] of [['sell', 1], ['sales', 2], ['sell', 1]]) {
    let A = await page.evaluate(() => window.__tmAuction)
    const t = tabsOf(A)
    if (!check(t[id], `${size.id}: probe names the ${id} tab (${A.tabs})`)) break
    if (A.tab !== n) {
      await page.mouse.click(ox + t[id].x, oy + t[id].y)
      check(await page.waitForFunction((n) => window.__tmAuction?.tab === n, n, { timeout: 5000 }).then(() => true, () => false), `${size.id}: tapping ${id} opens it`)
      A = await page.evaluate(() => window.__tmAuction)
    }
    const closeX = A.x + A.w - 14 - 44
    for (const [k, c] of Object.entries(tabsOf(A))) {
      check(c.x + 50 < closeX + 2 || c.y - 22 > A.y + 50, `${size.id}: ${k} tab clear of the X`)
      check(c.x > A.x && c.x < A.x + A.w && c.y > 0 && c.y < A.layoutH, `${size.id}: ${k} tab on the sheet`)
    }
    const [px, py, pw, ph] = A.page
    check(px >= A.x && px + pw <= A.x + A.w + 0.5 && py + ph <= A.layoutH + 0.5 && ph > 60, `${size.id}: page on screen ${A.page.map(Math.round)}`)
    await shot(size, id === 'sell' ? 'sell' : 'sales')
  }
  await page.mouse.move(ox + A0.x + A0.w / 2, oy + A0.page[1] + 40)
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(300)
  await shot(size, 'sell-scrolled')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close()
server.close()
console.log(passed ? 'PASS auction tabs lab' : 'FAIL auction tabs lab')
process.exit(passed ? 0 : 1)
