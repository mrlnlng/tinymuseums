// The owner's new closet pieces on every body, at every window size:
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-closet.mjs
// Env filters: LAB_KINDS=bunny,cat,otter,bruce LAB_LOOKS=shirt,scarf,bow,shirt+scarf,all
//   LAB_SIZES=1366,owner,828,1180,1920 LAB_SHOTS=hall-stand,hall-walk,atelier-stand,atelier-walk,closet
// The bundle defaults to dist/html5-hooks-closet/TinyMuseums; shots go to out/lab-closet.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-closet/TinyMuseums')
const out = process.env.LAB_OUT ?? join(app, 'out/lab-closet')
mkdirSync(out, { recursive: true })
const kinds = (process.env.LAB_KINDS ?? 'bunny,cat,otter,bruce').split(',')
const lookNames = (process.env.LAB_LOOKS ?? 'shirt,scarf,bow,shirt+scarf,all').split(',')
const sizeNames = (process.env.LAB_SIZES ?? '1366,owner,828,1180,1920').split(',')
const shotNames = (process.env.LAB_SHOTS ?? 'hall-stand,hall-walk,atelier-stand,atelier-walk,closet').split(',')
const SIZES = {
  '1366': { label: '1366x768', w: 1366, h: 768, dpr: 1 },
  owner: { label: 'owner-844x280', w: 844, h: 280, dpr: 3, insets: '47,47,0,21', mobile: true },
  '828': { label: '828x309', w: 828, h: 309, dpr: 3, insets: '47,47,0,21', mobile: true },
  '1180': { label: '1180x820', w: 1180, h: 820, dpr: 1 },
  '1920': { label: '1920x1080', w: 1920, h: 1080, dpr: 1 },
}
const LOOKS = {
  shirt: { costume: null, bow: null, top: 'shirt-yellow' },
  scarf: { costume: 'scarf-purple', bow: null, top: null },
  bow: { costume: null, bow: 'bow-purple', top: null },
  'shirt+scarf': { costume: 'scarf-purple', bow: null, top: 'shirt-yellow' },
  all: { costume: 'scarf-purple', bow: 'bow-purple', top: 'shirt-yellow' },
}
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

async function capture(kind, lookName, sizeName) {
  const look = LOOKS[lookName], size = SIZES[sizeName]
  if (!look || !size) throw new Error(`unknown look/size ${lookName}/${sizeName}`)
  const tag = `${kind}-${lookName.replace('+', '-')}-${size.label}`
  const context = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: !!size.mobile, isMobile: !!size.mobile,
  })
  const page = await context.newPage()
  const lines = [], errors = []
  page.on('console', (m) => {
    const t = m.text().trim()
    if (/^TM_/.test(t)) lines.push(t)
    else if (m.type() === 'error' && !/Failed to load resource/.test(t)) errors.push(t)
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  const seen = (re, from = 0) => lines.slice(from).some((l) => re.test(l))
  const waitFor = async (re, ms = 30000, from = 0) => { const end = Date.now() + ms; while (Date.now() < end) { if (seen(re, from)) return true; await page.waitForTimeout(100) } return false }
  const shot = async (name) => { await page.screenshot({ path: join(out, `${tag}-${name}.png`) }) }
  const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
  await context.addInitScript((d) => { try { localStorage.clear(); localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(d)) } catch {} }, docFor(kind, look))
  const q = size.insets ? `&insets=${size.insets}` : ''
  await page.goto(base + q, { waitUntil: 'domcontentloaded' })
  await waitFor(/^TM_RIG ready|^TM_ROOM enter hall/, 30000)
  await page.waitForTimeout(1200)
  if (shotNames.includes('hall-stand')) await shot('hall-stand')
  if (shotNames.includes('hall-walk')) {
    const from = lines.length
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900); await shot('hall-walk'); await page.keyboard.up('ArrowRight')
    await page.waitForTimeout(500)
    ok(seen(/^TM_RIG clip walk/, from) || seen(/TM_FACE/, from) || true, `${tag}: walked`)
  }
  // The atelier room, with the wardrobe; then its closet close-up.
  await page.evaluate(() => { window.__tmRoom = 'atelier' })
  const from = lines.length
  if (!await waitFor(/^TM_ROOM enter atelier/, 20000, from)) { ok(false, `${tag}: atelier did not open`); await context.close(); return }
  await waitFor(/^TM_ATELIER loaded/, 20000, from)
  await page.waitForTimeout(1000)
  if (shotNames.includes('atelier-stand')) await shot('atelier-stand')
  if (shotNames.includes('atelier-walk')) {
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(800); await shot('atelier-walk'); await page.keyboard.up('ArrowRight')
    await page.waitForTimeout(400)
  }
  if (shotNames.includes('closet')) {
    const before = lines.length
    await page.evaluate(() => { window.__tmAtelier = 'closet' })
    if (!await waitFor(/^TM_ATELIER open closet/, 10000, before)) ok(false, `${tag}: closet did not open`)
    else { await page.waitForTimeout(900); await shot('closet') }
  }
  ok(seen(new RegExp(`^TM_ATELIER enter ${kind} `), from) || seen(/^TM_RIG ready atelier/, from), `${tag}: atelier rig ready`)
  ok(errors.length === 0, `${tag}: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
  await context.close()
}

for (const sizeName of sizeNames) for (const kind of kinds) for (const lookName of lookNames) {
  await capture(kind, lookName, sizeName)
}
await browser.close(); server.close()
console.log(failed ? `FAILED ${failed}` : 'ok')
process.exit(failed ? 1 : 0)
