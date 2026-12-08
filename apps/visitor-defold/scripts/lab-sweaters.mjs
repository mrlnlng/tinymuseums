// The atelier's two new sweaters next to the cardigan on every body, front, in the closet close-up.
// Seeds the outfit slot on the device, enters the atelier directly (test hooks) and opens the closet,
// then screenshots the live stage figure. Writes one PNG per body/piece and a labelled contact sheet.
// Run: bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-sweaters.mjs
// Bundle: dist/html5-sweaters-hooks/TinyMuseums; shots: out/lab-sweaters.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-sweaters-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-sweaters')
mkdirSync(out, { recursive: true })
const KINDS = ['bunny', 'cat', 'otter', 'bruce']
const LOOKS = [
  ['cardigan', { costume: null, bow: null, top: 'cardigan-red' }],
  ['carrot', { costume: null, bow: null, top: 'sweater-carrot' }],
  ['bear', { costume: null, bow: null, top: 'sweater-bear' }],
]
const docFor = (kind, look) => ({ version: 3, doc: {
  character: { v: kind, at: 1 }, costume: { v: look.costume, at: 2 }, bow: { v: look.bow, at: 3 }, top: { v: look.top, at: 4 },
} })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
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
const base = `http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let failed = 0
const ok = (pass, line) => { if (!pass) failed++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${line}`) }

async function capture(kind, name, look) {
  const tag = `${kind}-${name}`
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
  const page = await context.newPage()
  const lines = [], errors = []
  page.on('console', (m) => {
    const t = m.text().trim()
    if (/^TM_/.test(t)) lines.push(t)
    else if (m.type() === 'error' && !/Failed to load resource|Empty resource path/.test(t)) errors.push(t)
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  const seen = (re, from = 0) => lines.slice(from).some((l) => re.test(l))
  const waitFor = async (re, ms = 30000, from = 0) => { const end = Date.now() + ms; while (Date.now() < end) { if (seen(re, from)) return true; await page.waitForTimeout(100) } return false }
  await context.addInitScript((d) => { try { localStorage.clear(); localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(d)) } catch {} }, docFor(kind, look))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await waitFor(/^TM_RIG ready|^TM_ROOM enter hall/, 30000)
  await page.waitForTimeout(800)
  const from = lines.length
  await page.evaluate(() => { window.__tmRoom = 'atelier' })
  if (!await waitFor(/^TM_ROOM enter atelier/, 20000, from)) { ok(false, `${tag}: atelier did not open`); await context.close(); return }
  await waitFor(/^TM_ATELIER loaded/, 20000, from)
  await waitFor(/^TM_RIG ready atelier/, 20000, from)
  await page.waitForTimeout(900)
  const before = lines.length
  await page.evaluate(() => { window.__tmAtelier = 'closet' })
  if (!await waitFor(/^TM_ATELIER open closet/, 10000, before)) { ok(false, `${tag}: closet did not open`); await context.close(); return }
  await page.waitForTimeout(900)
  await page.screenshot({ path: join(out, `${tag}-closet.png`) })
  await page.screenshot({ path: join(out, `${tag}.png`), clip: { x: 45, y: 25, width: 300, height: 395 } })
  ok(seen(new RegExp(`^TM_ATELIER enter ${kind} `), from) || seen(/^TM_RIG ready atelier/, from), `${tag}: atelier rig ready`)
  ok(lines.some((l) => l === `TM_RIG outfit - - ${look.top}`) || lines.some((l) => l.includes(look.top)), `${tag}: wears ${look.top}`)
  ok(errors.length === 0, `${tag}: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
  await context.close()
}

for (const kind of KINDS) for (const [name, look] of LOOKS) await capture(kind, name, look)
await browser.close(); server.close()

// A labelled contact sheet: one row per body, cardigan / carrot / bear left to right.
const cellW = 300, cellH = 395, label = 30, pad = 10
const cols = LOOKS.map(([name]) => name)
const W = pad + cols.length * (cellW + pad), H = label + KINDS.length * (cellH + label + pad) + pad
const layers = []
for (let r = 0; r < KINDS.length; r++) {
  for (let c = 0; c < cols.length; c++) {
    const x = pad + c * (cellW + pad), y = label + r * (cellH + label + pad)
    const png = await sharp(join(out, `${KINDS[r]}-${cols[c]}.png`)).resize(cellW, cellH, { fit: 'cover' }).png().toBuffer()
    layers.push({ input: png, left: x, top: y + label })
    const text = `${KINDS[r]} · ${cols[c]}`
    layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cellW}" height="${label}"><text x="2" y="21" font-family="sans-serif" font-size="17" fill="#3b2418">${text}</text></svg>`), left: x, top: y })
  }
}
const sheet = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 245, g: 238, b: 224, alpha: 1 } } }).composite(layers).png().toBuffer()
writeFileSync(join(out, 'contact-sheet.png'), sheet)
console.log(`contact sheet: ${join(out, 'contact-sheet.png')}`)
console.log(failed ? `FAILED ${failed}` : 'ok')
process.exit(failed ? 1 : 0)
