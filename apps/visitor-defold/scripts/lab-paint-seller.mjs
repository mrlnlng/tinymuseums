// Ochre, the paint seller, at the hall's Gift shop desk: she stands at her fixed post, her name
// and talk lines show, and the UI leaves her visible, on upright and sideways phones, a tablet
// and a desktop. Test-hooks build (SETTINGS=bench/defold/test-hooks.settings).
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-paint-seller.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-paint-seller')
await mkdir(out, { recursive: true })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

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
  if (path === '/api/me') return json(200, { member: null })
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
  for (let i = 0; i < 10 && !at.g6; i++) { await hook('goto:400'); await page.waitForTimeout(800); at = await where() }
  check(at.g6, `${size.id}: the Gift shop is built`)
  await hook(`goto:${at.g6.x}`)
  await page.waitForTimeout(1800)
  const faceRe = /^TM_NPC face bun ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/
  check(await waitFor(() => has(faceRe), 6000), `${size.id}: Ochre is drawn: ${last(faceRe) ?? 'none'}`)
  await page.waitForTimeout(3500)
  await page.evaluate(() => 0)
  const f1 = last(faceRe)
  await page.waitForTimeout(3000)
  const f2 = last(faceRe)
  check(f1 && f2 && f1.split(' ').slice(3).map(Number).every((v, i) => Math.abs(v - Number(f2.split(' ')[3 + i])) < 1.5), `${size.id}: Ochre did not move: ${f1} -> ${f2}`)
  await shot(size, 'desk')
  const m = faceRe.exec(last(faceRe) ?? '')
  if (m) {
    const [x, y, , h] = m.slice(1).map(Number)
    const from = lines.length
    const pt = await page.evaluate(({ x, y, h }) => {
      const canvas = document.querySelector('canvas')
      const rect = canvas.getBoundingClientRect()
      const layout = window.__tmLayout ?? { w: rect.width, h: rect.height }
      const px = rect.left + x * rect.width / layout.w
      const py = rect.top + (y - h * 0.2) * rect.height / layout.h
      const toolbarTop = window.__tmToolbarRect?.top ?? rect.bottom
      return { px, py, toolbarTop, clear: document.elementFromPoint(px, py) === canvas }
    }, { x, y, h })
    const { px, py } = pt
    check(pt.clear && py < pt.toolbarTop, `${size.id}: Ochre's face is clear at ${px.toFixed(1)}, ${py.toFixed(1)} (toolbar ${pt.toolbarTop.toFixed(1)})`)
    if (size.touch) await page.touchscreen.tap(px, py)
    else { await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
    check(await waitFor(() => has(/^TM_TALK face bun/, from), 4000), `${size.id}: a tap on Ochre opens her talk`)
    check(await waitFor(() => has(/^TM_TALK box .* line 1\/3 Welcome to the paint counter!/, from), 4000), `${size.id}: Ochre speaks her paint-counter dialogue`)
    await page.waitForTimeout(900)
    await shot(size, 'talk')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
  }
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
await browser.close()
server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
