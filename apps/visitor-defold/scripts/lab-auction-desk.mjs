// Sothebys’ direct-sale flow in a Defold build with test hooks.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-auction-desk.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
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
const fixtures = [
  { id: '11111111-1111-4111-8111-111111111111', title: 'Sunny Hills' },
  { id: '22222222-2222-4222-8222-222222222222', title: 'Starry Pond' },
  { id: '33333333-3333-4333-8333-333333333333', title: 'Land' },
]
const mockArt = ['sample_painting_sunny_hills.png', 'sample_painting_starry_pond.png', 'sample_painting_land.png']
const localArt = Object.values(pieceMap).filter((file) => /@640\.png$/.test(file))
let paintings, balance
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
  if (path === '/api/wallet') return json(200, { balance, items: [], bait: {}, today: {} })
  if (path === '/api/paint') return json(200, { active: [], portfolio: [], easelSlots: 2, pots: {} })
  if (path === '/api/art/sell' && req.method === 'GET') return json(200, { price: 50, paintings })
  if (path === '/api/art/sell' && req.method === 'POST') {
    const b = await read()
    posted.push(b)
    if (b?.price !== 50 || !paintings.some((p) => p.id === b.paintingId)) return json(409, { error: 'invalid' })
    paintings = paintings.filter((p) => p.id !== b.paintingId)
    balance += 50
    return json(200, { price: 50 })
  }
  const art = path.match(/^\/api\/art\/([^/]+)\/image$/)
  if (art) {
    const index = fixtures.findIndex((p) => p.id === art[1])
    const file = process.env.SELL_MOCK_ASSETS ? join(process.env.SELL_MOCK_ASSETS, mockArt[index]) : localArt[index]
    if (file) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    return json(404, { error: 'not_found' })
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
    if (text === 'ERROR:RESOURCE: Empty resource path' || text.startsWith('Refused to set unsafe header') || /status of (404|401)/.test(text)) return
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
  paintings = [...fixtures]
  balance = 0
  posted.length = 0
  await open(size)
  let at = await where()
  for (let i = 0; i < 10 && !at.computer; i++) { await hook('goto:400'); await page.waitForTimeout(800); at = await where() }
  check(at.computer, `${size.id}: the guest board is built`)
  check(at["sothebys-desk"], `${size.id}: Sothebys’ podium is built`)
  await hook(`goto:${at["sothebys-desk"].x - 1.1}`)
  await page.waitForTimeout(1800)
  const faceRe = /^TM_NPC face sprig ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/
  check(await waitFor(() => has(faceRe), 6000), `${size.id}: Sothebys is drawn: ${last(faceRe) ?? 'none'}`)
  await shot(size, "00-podium")
  if (size.id === '390x844') {
    const [x, y, , h] = faceRe.exec(last(faceRe)).slice(1).map(Number)
    await page.touchscreen.tap(x, y - h * 0.2)
    await page.waitForFunction(() => window.__tmSothebys, undefined, { timeout: 5000 })
    const shop = await page.evaluate(() => window.__tmSothebys)
    await page.touchscreen.tap(shop.x, shop.y)
  } else {
    await page.evaluate(() => { window.__tmAuctionOpen = '1' })
  }
  const expect = async (view, count) => {
    try {
      await page.waitForFunction(([view, count]) => {
        const desk = window.__tmAuction
        return desk?.view === view && desk.paintings === count && !desk.loading
      }, [view, count], { timeout: 6000 })
    } catch (error) {
      console.log({ errors, desk: await page.evaluate(() => window.__tmAuction) })
      throw error
    }
  }
  const click = async (index) => {
    const desk = await page.evaluate(() => window.__tmAuction)
    const at = desk.buttons[index]
    await page.mouse.click((size.w - desk.layoutW) / 2 + at.x, (size.h - desk.layoutH) / 2 + at.y)
  }
  await expect('pick', 3)
  await page.waitForFunction(() => window.__tmAuction.thumbnails > 0)
  await shot(size, '01-pick')
  await click(1)
  await expect('offer', 3)
  await page.waitForFunction(() => window.__tmAuction.full)
  await shot(size, '02-offer')
  await click(1) // Header Back.
  await expect('pick', 3)
  await click(1)
  await expect('offer', 3)
  await click(3) // Keep it.
  await expect('pick', 3)
  check(posted.length === 0, 'Back and Keep it leave the paintings and wallet alone')
  for (let remaining = 3; remaining > 0; remaining--) {
    await click(1)
    await expect('offer', remaining)
    await page.waitForFunction(() => window.__tmAuction.full)
    await click(2)
    await expect('sold', remaining - 1)
    check(await waitFor(() => lines.includes(`TM_WALLET balance ${(4 - remaining) * 50}`), 4000),
      'The game wallet refreshes as soon as the sale completes')
    if (remaining === 3) await shot(size, '03-sold')
    await click(1) // Collect stamps.
    await expect('pick', remaining - 1)
    if (remaining === 3) await shot(size, '04-after-one-sale')
  }
  await shot(size, '05-empty')
  check(balance === 150 && posted.length === 3 && posted[0].paintingId === fixtures[0].id, 'Each finished painting sells once for 50 stamps')
  await click(1)
  await page.waitForFunction(() => window.__tmPaintEaselShown, undefined, { timeout: 6000 })
  check(true, 'Go paint one opens My Easels')
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close()
server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
