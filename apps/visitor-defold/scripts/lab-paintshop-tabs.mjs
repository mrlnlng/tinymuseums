// The Paint shop's folder tabs (Paints / Canvases / Easels) and the starter-kit button beside them, at every size:
// opened through __tmPaintShopOpen, each tab tapped through window.__tmShop (tabX + (i + 0.45) * tabW, tabY), shot,
// and every tab's tap target checked at 44 css px or more. Then the claimed-kit state at two sizes. Hooks build.
// Usage: bash .omc/gate/gate.sh node scripts/lab-paintshop-tabs.mjs [bundle-dir] [out-dir]   (SIZES=757,375 to pick)
let kitClaimed = false
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, '../../.scratch/paintshop-app/dist/html5-hooks-paintshop/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/paintshop-tabs')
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
  if (path === '/api/paint') return json(200, { tubes: { 0: 4, 2: 5, 7: 2 }, pots: [], canvases: { postcard: 2, study: 1, gallery: 1 }, slots: { total: 2, used: 1 }, active: [], portfolio: [], pigmentsVersion: 1, starterKitClaimed: kitClaimed })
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
  { label: 'sideways-828x309', w: 828, h: 309, dpr: 3, touch: true, insets: '47,47,0,21' },
  { label: 'sideways-757x283', w: 757, h: 283, dpr: 3, touch: true, insets: '47,47,0,21' },
  { label: 'upright-375x667', w: 375, h: 667, dpr: 2, touch: true },
  { label: 'upright-390x844', w: 390, h: 844, dpr: 3, touch: true },
  { label: 'upright-430x932', w: 430, h: 932, dpr: 3, touch: true },
  { label: 'tablet-820x1180', w: 820, h: 1180, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
].filter((s) => !process.env.SIZES || process.env.SIZES.split(',').some((k) => s.label.includes(k)))
let passed = true
const check = (ok, line) => { if (!ok) console.log(`FAIL ${line}`); passed &&= !!ok; return ok }
const runs = [...SIZES.map((s) => ({ size: s, kit: false })),
  ...SIZES.filter((s) => /757x283|375x667/.test(s.label)).map((s) => ({ size: s, kit: true }))]
for (const { size, kit } of runs) {
  kitClaimed = kit
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  const page = await context.newPage()
  const lines = [], errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { const text = m.text().trim(); lines.push(text); if (/^ERROR:SCRIPT|^ERROR:GUI/.test(text)) errors.push(text) })
  await page.addInitScript(() => { for (const k of ['swipe-hint', 'peanut-welcome', 'keep-sideways']) { try { sessionStorage.setItem('tiny-museum:' + k, '1') } catch {} } })
  await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`)
  const until = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(100); return cond() }
  await until(() => lines.some((l) => /^TM_STATS/.test(l)), 40000)
  await page.waitForTimeout(2500)
  const cdp = size.touch ? await context.newCDPSession(page) : null
  const point = (kind) => page.evaluate((kind) => {
    const r = document.querySelector('canvas').getBoundingClientRect()
    const p = window.__tmShop
    const x = kind === 'collect' ? p.collectX : p.tabX + (kind + 0.45) * p.tabW
    const y = kind === 'collect' ? p.collectY : p.tabY
    return { x: r.x + x * r.width / p.layoutW, y: r.y + y * r.height / p.layoutH, hitH: p.tabH * r.height / p.layoutH, hitW: (p.tabW - 4) * r.width / p.layoutW }
  }, kind)
  const tap = async (x, y) => {
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await page.waitForTimeout(80)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up() }
    await page.waitForTimeout(400)
  }
  const tag = `${size.label}${kit ? '-kit-claimed' : ''}`
  await page.evaluate(() => { window.__tmPaintShopOpen = 'paints' })
  if (!check(await page.waitForFunction(() => window.__tmShop?.w > 0, undefined, { timeout: 10000 }).then(() => true, () => false), `${tag}: shop opens`)) { await context.close(); continue }
  await page.waitForTimeout(1500)
  const p0 = await point(0)
  check(p0.hitH >= 44 && p0.hitW >= 44, `${tag}: tab target ${p0.hitW.toFixed(0)}x${p0.hitH.toFixed(0)} css px >= 44`)
  await page.screenshot({ path: join(out, `${tag}-paints.png`) })
  if (!kit) {
    for (const [index, name] of [[1, 'canvases'], [2, 'easels'], [0, 'paints-again']]) {
      const t = await point(index)
      await tap(t.x, t.y)
      const ok = await page.waitForFunction((n) => window.__tmShop?.tab === n, index + 1, { timeout: 5000 }).then(() => true, () => false)
      check(ok, `${tag}: tapping tab ${index + 1} opens it (tab=${await page.evaluate(() => window.__tmShop?.tab)})`)
      await page.waitForTimeout(500)
      if (name !== 'paints-again') await page.screenshot({ path: join(out, `${tag}-${name}.png`) })
      if (name === 'easels' && size.h >= 460) {
        // The column: a tapped tab holds through a wheel tick at the sheet's bottom (it does not snap back).
        await page.mouse.move(t.x, t.y + 200)
        await page.mouse.wheel(0, 60)
        await page.waitForTimeout(400)
        const tab = await page.evaluate(() => window.__tmShop?.tab)
        check(tab === 3, `${tag}: Easels stays open after a wheel tick at the bottom (tab=${tab})`)
      }
    }
  }
  check(errors.length === 0, `${tag}: no script errors ${errors.slice(0, 2).join(' | ')}`)
  await context.close()
}
await browser.close(); server.close()
console.log(passed ? 'PASS' : 'FAIL')
process.exit(passed ? 0 : 1)
