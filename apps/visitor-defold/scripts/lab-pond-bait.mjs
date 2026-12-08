// Bait shop header/price lab: opens Marlow's shop on the test-hooks HTML5 bundle at the three shipped
// shapes and screenshots it. Screenshots are the before/after evidence for the avatar, stamp icon and
// buy-area padding changes.
// Usage: node scripts/lab-pond-bait.mjs <bundle-dir> <out-dir>
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-pond-bait')
await mkdir(out, { recursive: true })
const VPS = {
  desktop: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  sideways: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

let state = FIX.state(), bounties = FIX.bounties()
function answer(method, path, query) {
  if (path === '/api/events') return { status: 204 }
  if (path === '/api/pond/special') return { json: FIX.special }
  if (path === '/api/pond/feed') return { json: FIX.feed(true) }
  if (path === '/api/pond/leaderboard') return { json: FIX.leaderboard(query.get('board'), query.get('period'), true) }
  if (path === '/api/me') return { json: { member: { id: 'm-1', email: 'a@b.c' } } }
  if (path === '/api/me/slots') return { json: { slots: {} } }
  if (path === '/api/wallet') return { json: { balance: 5, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } } }
  if (path === '/api/pond/state') return { json: state }
  if (path === '/api/pond/bounties' && method === 'GET') return { json: bounties }
  if (path === '/api/pond/dex') return { json: FIX.dex }
  if (path.startsWith('/api/pond/')) return { status: 404, json: { error: 'not_found' } }
  return null
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c)
      if (path !== '/api/me' && req.headers['x-tm-member'] !== 'm-1') return json(res, 401, { error: 'signed_out' })
      const a = answer(req.method, path, new URL(req.url, 'http://x').searchParams)
      return a ? json(res, a.status ?? 200, a.json ?? {}) : json(res, 404, {})
    }
    if (path.startsWith('/pieces/')) { const f = pieceFile(path); if (f) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(f)) }
    let file = join(root, path)
    if (!existsSync(file) && path.startsWith('/assets/')) file = join(app, '../web/public', path)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
for (const [name, cfg] of Object.entries(VPS)) {
  const ctx = await browser.newContext({ ...cfg })
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => lines.push(m.text().trim()))
  page.on('pageerror', (e) => lines.push('PAGEERR ' + e.message))
  const waitLine = async (test, ms = 40000) => { const end = Date.now() + ms
    while (Date.now() < end) { const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l))); if (hit) return hit; await page.waitForTimeout(40) } return '' }
  await page.goto(url)
  if (!await waitLine('TM_ROOM enter hall')) throw new Error(`${name}: hall did not load`)
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  if (!await waitLine('TM_POND loaded')) throw new Error(`${name}: pond did not load`)
  await waitLine('TM_POND state', 10000)
  await page.waitForTimeout(1300)
  await page.evaluate(() => { window.__tmPond = 'panel fishmonger' })
  if (!await waitLine('TM_PANEL show fishmonger')) throw new Error(`${name}: bait shop did not open`)
  await page.waitForTimeout(900)
  const rect = lines.find((l) => l.startsWith('TM_PANEL rect card '))
  const bounds = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const file = join(out, `${name}.png`)
  await page.screenshot({ path: file })
  const shell = await page.evaluate(() => window.__tmScreen ? JSON.stringify(window.__tmScreen) : 'no shell')
  console.log(`${name}: ${file} canvas=${JSON.stringify(bounds)} ${rect ?? 'no card rect'} shell=${shell} state=${lines.find((l) => l.startsWith('TM_POND state')) ?? 'no state line'}`)
  await ctx.close()
}
await browser.close(); server.close()
