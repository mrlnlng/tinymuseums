// Quick look at the closet's new pieces: bunny in the closet, the atelier room and the hall.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-closet-smoke.mjs
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-closet/TinyMuseums')
const out = join(app, 'out/closet-smoke')
mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/wallet') return json(200, { is_member: false, balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (file) { const body = await readFile(file); return res.writeHead(200, { 'content-type': 'image/png' }).end(body) }
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const doc = { version: 3, doc: { character: { v: 'bunny', at: 1 }, costume: { v: 'scarf-purple', at: 2 }, bow: { v: 'bow-purple', at: 3 }, top: { v: 'shirt-yellow', at: 4 } } }
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 })
await context.addInitScript((d) => { try { localStorage.clear(); localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(d)) } catch {} }, doc)
const page = await context.newPage()
const lines = []; const errors = []
page.on('console', (m) => { const t = m.text().trim(); if (/^TM_/.test(t)) lines.push(t); else if (m.type() === 'error') errors.push(t) })
page.on('pageerror', (e) => errors.push(String(e)))
const waitFor = async (re, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (lines.some((l) => re.test(l))) return true; await page.waitForTimeout(100) } return false }
const shot = async (name) => { await page.screenshot({ path: join(out, `${name}.png`) }); console.log('shot', name) }
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1`, { waitUntil: 'domcontentloaded' })
await waitFor(/^TM_RIG ready|^TM_ROOM enter hall/, 30000)
await page.waitForTimeout(2000)
await shot('hall-stand')
// walk
await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1200); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(150); await shot('hall-walk')
// atelier
await page.evaluate(() => { window.__tmRoom = 'atelier' })
await waitFor(/^TM_ROOM enter atelier/, 15000)
await waitFor(/^TM_ATELIER loaded/, 15000)
await page.waitForTimeout(1200)
await shot('atelier-stand')
await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(120); await shot('atelier-walk')
// closet
await page.evaluate(() => { window.__tmAtelier = 'closet' })
await waitFor(/^TM_ATELIER open closet/, 8000)
await page.waitForTimeout(1200)
await shot('closet')
console.log(lines.filter((l) => /TM_ATELIER|TM_RIG|TM_PINS|TM_TAP/.test(l)).join('\n'))
console.log('errors', errors.join(' | '))
await browser.close(); server.close()
