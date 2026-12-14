// Ochre's stall (main/gui/paintshop.gui_script), opened through __tmPaintShopOpen, at every size. Hooks build. Usage: bash .omc/gate/gate.sh node scripts/lab-paint-shop.mjs [bundle-dir] [out-dir]
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-art-note.mjs [bundle-dir] [out-dir]
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-art-note.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-art-note')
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
  if (path === '/api/paint') return json(200, { tubes: { 0: 4, 2: 5, 7: 2 }, pots: [], canvases: { postcard: 2, study: 1, gallery: 1 }, slots: { total: 2, used: 1 }, active: [], portfolio: [], pigmentsVersion: 1, starterKitClaimed: process.env.KIT === '1' })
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
  for (const tab of ['paints', 'canvases', 'easels']) {
    await page.evaluate((t) => { window.__tmPaintShopOpen = t }, tab)
    await page.waitForFunction(() => window.__tmShop?.w > 0, undefined, { timeout: 10000 })
    await page.waitForTimeout(1500)
    if (tab !== 'paints') {
      const p = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { r: { x: r.x, y: r.y, w: r.width, h: r.height }, s: window.__tmShop, L: window.__tmLayout } })
      void p
    }
    if (size.h >= 460 && tab !== 'paints') {
      await page.mouse.move(size.w / 2, size.h / 2)
      for (let i = 0; i < (tab === 'canvases' ? 7 : 20); i++) await page.mouse.wheel(0, 60)
      await page.waitForTimeout(500)
    }
    await page.screenshot({ path: join(out, `${size.id}-shop-${tab}.png`) })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
  }
  check(true, `${size.id}: shop shots`)
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close(); server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
