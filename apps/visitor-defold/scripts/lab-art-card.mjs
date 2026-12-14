// The visitor's painting card (popover over the painting) and its "Report this painting?" sheet (main/gui/artcard.gui_script) at every size. Hooks build.
// Screenshots: <size>-ask.png (popover), <size>-confirm.png (sheet), <size>-sent.png.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-art-card.mjs [bundle-dir] [out-dir]
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-art-card.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-art-card')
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
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit') { visits.push(await read()); return res.writeHead(204).end() }
  if (path === '/api/events') { events.push(await read()); return res.writeHead(204).end() }
  if (path.match(/^\/api\/art\/[^/]+\/image$/)) { const f = Object.values(pieceMap).find((p) => /piece-[^@]+@640\.png$/.test(p)) ?? Object.values(pieceMap)[0]; try { return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(f)) } catch { return res.writeHead(404).end() } }
  if (path.match(/^\/api\/art\/[^/]+\/report$/)) { reports.push(path); return json(200, { ok: true }) }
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
  await page.evaluate(() => { window.__tmArtCardOpen = JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', title: 'Evening Walk', painter: 'Moss', fx: 60 / 390, fy: 250 / 844, fw: 270 / 390, fh: 191 / 844 }) })
  await page.waitForFunction(() => window.__tmArtCard?.w > 0, undefined, { timeout: 10000 }).catch((e) => { console.log(lines.filter((l) => /artcard|TM_BOOT|SCRIPT|lua/i.test(l)).slice(-12).join('\n')); throw e })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, `${size.id}-ask.png`) })
  const reportsBefore = reports.length
  const tap = async (kx, ky) => {
    const pt = await page.evaluate(([kx, ky]) => {
      const r = document.querySelector('canvas').getBoundingClientRect(), p = window.__tmArtCard
      return { x: r.x + p[kx] * r.width / p.layoutW, y: r.y + p[ky] * r.height / p.layoutH }
    }, [kx, ky])
    if (size.touch) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.click(pt.x, pt.y)
  }
  await tap('reportX', 'reportY')
  check(await page.waitForFunction(() => window.__tmArtCard?.state === 'confirm', undefined, { timeout: 8000 }).then(() => true, () => false), `${size.id}: Report opens the confirm sheet`)
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(out, `${size.id}-confirm.png`) })
  check(reports.length === reportsBefore, `${size.id}: nothing sent before Send report`)
  await tap('sendX', 'sendY')
  check(await page.waitForFunction(() => window.__tmArtCard?.state === 'sent', undefined, { timeout: 8000 }).then(() => true, () => false), `${size.id}: Report sends and the card thanks the visitor`)
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(out, `${size.id}-sent.png`) })
  if (process.env.DEBUG_LINES) console.log(lines.filter((l) => /ARTCARD/.test(l)).join('\n'))
  check(errors.length === 0, `${size.id}: no errors ${errors.slice(0, 2).join(' | ')}`)
  await page.close()
}
check(reports.length === SIZES.length, `one report per size: ${reports.length}`)
await browser.close(); server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
