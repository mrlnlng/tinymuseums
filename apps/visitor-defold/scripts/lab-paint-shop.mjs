// Ochre's store (main/gui/paintshop.gui_script) at every size: the start page, the originals, and both steps of
// "Paint your own", with the basket, the colour wheel and the way between them. Opened through
// __tmPaintShopOpen, read and tapped through window.__tmArtStore. The purchases are in lab-paint-easel.mjs
// (SHOP=1, ORIGINALS=1). Hooks build.
// Usage: bash .omc/gate/gate.sh node scripts/lab-paint-shop.mjs [bundle-dir] [out-dir]   (ONLY=375x667,1440x900 to pick)
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-paint-shop')
await mkdir(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

const reports = []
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
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit') { visits.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/events') { events.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/me') return json(200, { member: { id: 'fixture-painter' } })
  if (path === '/api/art') return json(200, { notes: [] })
  if (path === '/api/paint') return json(200, { tubes: { 0: 4, 2: 5, 7: 2 }, pots: [], canvases: { postcard: 2, study: 1, gallery: 1 }, slots: { total: 2, used: 1 }, active: [], portfolio: [], pigmentsVersion: 1, starterKitClaimed: false })
  if (path === '/api/wallet') return json(200, { balance: 260, items: ['easel:3'], bait: {}, today: {} })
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

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const SIZES = [
  { id: '375x667', w: 375, h: 667, dpr: 3, touch: true },
  { id: '390x844', w: 390, h: 844, dpr: 3, touch: true },
  { id: '430x932', w: 430, h: 932, dpr: 3, touch: true },
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true, insets: '47,47,0,21' },
  { id: '820x1180', w: 820, h: 1180, dpr: 2, touch: true },
  { id: '1440x900', w: 1440, h: 900, dpr: 1, touch: false },
].filter((s) => !process.env.ONLY || process.env.ONLY.split(',').includes(s.id))
let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok }
for (const size of SIZES) {
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  const lines = [], errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim(); lines.push(text)
    if (text === 'ERROR:RESOURCE: Empty resource path' || /status of (404|401)/.test(text)) return
    if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.addInitScript(() => { for (const k of ['swipe-hint', 'peanut-welcome', 'keep-sideways']) { try { sessionStorage.setItem('tiny-museum:' + k, '1') } catch {} } })
  await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`)
  const until = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(100); return cond() }
  await until(() => lines.some((l) => /^TM_STATS/.test(l)), 40000)
  await until(() => lines.some((l) => /^TM_LETTERS init/.test(l)), 5000)
  await page.waitForTimeout(2500) // the first notes fetch
  const cdp = size.touch ? await page.context().newCDPSession(page) : null
  const tap = async ({ x, y }) => {
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await page.waitForTimeout(90)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
  }
  const store = () => page.evaluate(() => window.__tmArtStore)
  const place = async (pick) => {
    const s = await store(), p = pick(s)
    const r = await page.evaluate(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
    return { x: r.x + p.x * r.w / s.w, y: r.y + p.y * r.h / s.h }
  }
  // The store publishes after every draw: clear what the last page left, act, then wait for the page that should follow.
  const act = async (name, run, want, ready = () => true) => {
    await page.evaluate(() => { window.__tmArtStore = null })
    await run()
    let s = null
    for (const end = Date.now() + 10000; Date.now() < end; await page.waitForTimeout(50)) {
      s = await store()
      if (s?.page === want && ready(s)) break
    }
    const ok = s?.page === want && ready(s)
    check(ok, `${size.id}: ${name} (page=${s?.page})`)
    if (!ok) throw new Error(name)
    return s
  }
  const press = async (name, pick, want, ready) => { const at = await place(pick); return act(name, () => tap(at), want, ready) }
  const escape = (name, want) => act(name, () => page.keyboard.press('Escape'), want)
  const openAt = (page_, want) => act(`opens with ${page_}`, () => page.evaluate((p) => { window.__tmPaintShopOpen = p }, page_), want)
  // From the start page; the next openAt only works once the store is really closed.
  const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
  const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${size.id}-shop-${name}.png`) }) }
  try {
    await openAt('originals', 'originals')
    await shot('originals')
    const first = (await store()).item
    const second = (await press('another painting', (s) => s.paintings[1], 'originals', (s) => s.item !== first)).item
    await press('another frame', (s) => s.frames[2], 'originals', (s) => s.item !== second)
    await escape('Back from the originals', 'start')
    await shot('start')
    await press('Buy a painting', (s) => s.originals, 'originals')
    await escape('Back again', 'start')
    await close()

    await openAt('paint2', 'paint1') // every page but the originals opens on the first step
    await shot('paint1')
    await press('a canvas goes in the basket', (s) => s.canvas.plus, 'paint1', (s) => s.total > 0 && s.summary.startsWith('Basket: 1 canvas'))
    await press('and out again', (s) => s.canvas.minus, 'paint1', (s) => s.total === 0)
    const held = (await press('and back in', (s) => s.canvas.plus, 'paint1', (s) => s.total > 0)).total
    await press('on to the paints', (s) => s.next ?? s.steps[1], 'paint2', (s) => s.total === held)
    await shot('paint2')
    const tube = (await store()).tubes.findIndex((t) => !t.owned)
    await press('a tube goes in the basket', (s) => s.tubes[tube], 'paint2', (s) => s.total > held)
    await press('and out again', (s) => s.tubes[tube], 'paint2', (s) => s.total === held)
    await press('the designer colours', (s) => s.paints.tabs.designer, 'paint2', (s) => !!s.paints.wheel)
    const spot = (dx, dy) => (s) => ({ x: s.paints.wheel.x + s.paints.wheel.r * dx, y: s.paints.wheel.y + s.paints.wheel.r * dy })
    await press('a colour on the wheel', spot(0.6, 0.3), 'paint2')
    const one = (await press('goes in the basket', (s) => s.paints.add, 'paint2', (s) => s.paints.dots?.length === 1)).paints.dots[0].id
    await press('another colour on the wheel', spot(-0.6, -0.3), 'paint2')
    await press('is another paint', (s) => s.paints.add, 'paint2', (s) => s.paints.dots?.length === 2 && s.paints.dots[1].id !== one)
    await shot('paint2-designer')
    await press('back to the canvases', (s) => s.steps[0], 'paint1', (s) => s.summary.startsWith('Basket: 1 canvas · 2 paints'))
    await press('Back to the start', (s) => s.back, 'start')
    await press('Paint your own keeps the basket', (s) => s.supplies, 'paint1', (s) => s.summary.startsWith('Basket: 1 canvas · 2 paints'))
    await escape('Escape to the start', 'start')
    await close()
    await openAt('originals', 'originals')
  } catch (error) { check(false, `${size.id}: stopped at ${error.message}`) }
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close(); server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
