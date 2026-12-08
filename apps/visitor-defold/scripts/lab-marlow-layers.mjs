// Marlow's clothing layer: close-ups of the pond shopkeeper facing both ways over several idle frames,
// plus the same otter rig worn by the player in the hall (cardigan and Kiki dress) and the atelier.
// Run before/after a rig change and compare the crops:
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-marlow-layers.mjs <bundle-dir> <out-dir>
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-marlow-layers')
await mkdir(out, { recursive: true })
const W = 1920, H = 1080, DPR = 1
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const look = (costume) => ({ version: 3, doc: { character: { v: 'otter', at: 5 },
  costume: { v: costume, at: 5 }, bow: { v: null, at: 5 }, top: { v: null, at: 5 } } })

let state = FIX.state(), wallet = 5
function answer(method, path, query, body) {
  if (path === '/api/events' || path === '/api/visit') return { status: 204 }
  if (path === '/api/pond/special') return { json: FIX.special }
  if (path === '/api/pond/feed') return { json: FIX.feed(true) }
  if (path === '/api/pond/leaderboard') return { json: FIX.leaderboard(query.get('board'), query.get('period'), true) }
  if (path === '/api/pond/state') return { json: state }
  if (path === '/api/pond/bounties') return { json: FIX.bounties() }
  if (path === '/api/pond/dex') return { json: FIX.dex }
  if (path === '/api/me') return { json: { member: null } }
  if (path === '/api/me/slots') return { json: { slots: {} } }
  if (path === '/api/wallet') return { json: { balance: wallet, items: [], bait: {}, today: {} } }
  if (path === '/api/guestboard') return { json: { notes: [], nextCursor: null } }
  if (path === '/api/rooms/hall') return { json: { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true } }
  if (path === '/api/presence/ticket') return { status: 404, json: { error: 'off' } }
  if (path.startsWith('/api/pond/')) return { status: 404, json: { error: 'not_found' } }
  return null
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/hall') {
      const body = hallPage(req.url)
      return res.writeHead(body ? 200 : 400, { 'content-type': 'application/json' }).end(body ?? '{"error":"bad_request"}')
    }
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c)
      let body = null; try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch {}
      const a = answer(req.method, path, new URL(req.url, 'http://x').searchParams, body)
      return a ? json(res, a.status ?? 200, a.json ?? {}) : json(res, 404, {})
    }
    if (path.startsWith('/pieces/')) {
      const file = pieceFile(path)
      if (file) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    }
    let file = join(root, path)
    if (!existsSync(file) && path.startsWith('/assets/')) file = join(app, '../web/public', path)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })

const clamp = (r) => {
  const x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.min(H - 1, Math.round(r.y)))
  return { left: x, top: y, width: Math.max(1, Math.min(W - x, Math.round(r.w))), height: Math.max(1, Math.min(H - y, Math.round(r.h))) }
}
async function crop(file, name, r, zoom = 3) {
  const box = clamp(r)
  const path = join(out, `${name}.png`)
  await sharp(file).extract(box).resize(box.width * zoom, box.height * zoom, { kernel: 'lanczos3' }).png().toFile(path)
  return path
}
async function strip(files, name, r, zoom = 3) {
  const box = clamp(r)
  const parts = []
  for (const f of files) parts.push(await sharp(f).extract(box).resize(box.width * zoom, box.height * zoom, { kernel: 'lanczos3' }).png().toBuffer())
  const gap = 12
  await sharp({ create: { width: box.width * zoom * parts.length + gap * (parts.length - 1), height: box.height * zoom, channels: 4, background: '#ffffff' } })
    .composite(parts.map((input, i) => ({ input, left: i * (box.width * zoom + gap), top: 0 })))
    .png().toFile(join(out, `${name}.png`))
}

async function openPage(outfit) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
  await ctx.addInitScript((doc) => { try { localStorage.clear(); localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(doc)) } catch {} }, look(outfit))
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => lines.push('PAGEERROR ' + String(e)))
  const wait = async (test, ms = 40000) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test instanceof RegExp ? test.test(l) : test(l)))
      if (hit || Date.now() > end) return hit
      await page.waitForTimeout(80)
    }
  }
  const latest = (re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  return { ctx, page, lines, wait, latest }
}

// The hall's first frame puts the visitor at the lobby's start; the fixed frame (1920x1080) crops them.
// The test build's TM_WORLD hook gives their x and TM_STATS the camera, which the log records.
async function hallShot(P, name) {
  await P.wait('TM_RIG ready otter', 30000)
  await P.page.evaluate(() => { window.__tmHook = 'world' })
  await P.wait(/^TM_WORLD character /, 6000)
  await P.page.waitForTimeout(1400)
  const char = P.latest(/TM_WORLD character (-?[\d.]+)/)
  const cam = P.latest(/TM_STATS .*camera=(-?[\d.]+)/)
  const full = join(out, `${name}-full.png`)
  await P.page.screenshot({ path: full })
  await crop(full, `${name}-crop`, { x: 780, y: 620, w: 300, h: 360 }, 4)
  console.log(`  ${name}: character x=${char?.[1] ?? '?'} camera=${cam?.[1] ?? '?'}`)
}

// Marlow: stand left of him (he faces left) and right of him (he faces right). Place is the pond's own
// test hook; his box probe is in CSS px, so the crops follow him as the camera settles.
async function marlowShots(P) {
  await P.page.evaluate(() => { window.__tmRoom = 'pond' })
  await P.wait('TM_POND loaded')
  await P.wait('TM_POND marlow outfit')
  const shots = []
  for (const [facing, place] of [['left', '-3.0,0'], ['right', '1.2,0']]) {
    await P.page.evaluate((p) => { window.__tmPond = `place ${p}` }, place)
    await P.page.waitForTimeout(1400)
    let box = null
    for (let i = 0; i < 30 && !box; i++) { box = P.latest(/TM_POND marlow box (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/); if (!box) await P.page.waitForTimeout(100) }
    if (!box) { console.log(`  marlow ${facing}: no box probe`); continue }
    const b = { x: +box[1], y: +box[2], w: +box[3], h: +box[4] }
    const full = join(out, `marlow-${facing}-full.png`)
    const head = join(out, `marlow-${facing}-head.png`)
    await P.page.screenshot({ path: full })
    await crop(full, `marlow-${facing}-head`, { x: b.x - b.w * 0.45, y: b.y - b.h * 0.2, w: b.w * 1.9, h: b.h * 0.62 }, 5)
    await crop(full, `marlow-${facing}-figure`, { x: b.x - b.w * 0.9, y: b.y - b.h * 0.7, w: b.w * 2.8, h: b.h * 1.9 }, 3)
    const frames = []
    for (let i = 0; i < 5; i++) {
      const f = join(out, `marlow-${facing}-f${i}.png`)
      await P.page.screenshot({ path: f })
      frames.push(f)
      await P.page.waitForTimeout(120)
    }
    await strip(frames, `marlow-${facing}-frames`, { x: b.x - b.w * 0.45, y: b.y - b.h * 0.2, w: b.w * 1.9, h: b.h * 0.62 }, 3)
    shots.push(facing)
    console.log(`  marlow ${facing}: box ${b.w.toFixed(0)}x${b.h.toFixed(0)} at ${b.x.toFixed(0)},${b.y.toFixed(0)}`)
  }
  return shots
}

const cardigan = await openPage('cardigan-red')
await hallShot(cardigan, 'hall-otter-cardigan')
await cardigan.page.evaluate(() => { window.__tmRoom = 'atelier' })
await cardigan.wait('TM_ATELIER loaded', 30000)
await cardigan.page.waitForTimeout(1600)
const atelier = join(out, 'atelier-otter-cardigan-full.png')
await cardigan.page.screenshot({ path: atelier })
await crop(atelier, 'atelier-otter-cardigan-crop', { x: 240, y: 690, w: 220, h: 290 }, 4)
await marlowShots(cardigan)
await cardigan.ctx.close()

const kiki = await openPage('kiki')
await hallShot(kiki, 'hall-otter-kiki')
await kiki.ctx.close()

await browser.close(); server.close()
console.log(`screenshots in ${out}`)
