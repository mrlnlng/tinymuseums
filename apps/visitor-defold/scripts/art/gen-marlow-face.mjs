// Marlow's round portrait for the Bait Shop header and the pond's speech row
// (assets/pond/marlow-face.png, drawn by lua/pondpanels.lua marlow_avatar).
//
// The portrait is captured from the game's own render, not rebuilt from the rig: a test-hooks build
// opens the pond, the `portrait` hook (main/pond/pond.script) hides the scenery, props, GUI, other
// figures and Marlow's body, leaving his painted head, ears, eyes, muzzle and hat pin over the
// renderer's #fff6e6 clear colour. The script screenshots that at 1920x1080 DPR 3, levels the two
// pupils, crops a square around the whole head and hat, masks it to a circle and writes the 176x176
// asset. The pixels, outlines and colours are the game's.
//
// Build the test-hooks bundle first, then run this through the gate:
//   cd apps/visitor-defold
//   SETTINGS=bench/defold/test-hooks.settings bash scripts/build.sh html5 dist/html5-hooks
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/art/gen-marlow-face.mjs dist/html5-hooks/TinyMuseums
//
// The raw capture and the crop are kept in out/marlow-capture/ for comparison.
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, pieceFile } from '../fixture-hall.mjs'
import { FIX } from '../pond-fixture.mjs'

const app = fileURLToPath(new URL('../..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = join(app, 'out/marlow-capture')
await mkdir(out, { recursive: true })
const SIZE = 176
const W = 1920, H = 1080, DPR = 3
const CREAM = [255, 246, 230]

// --- the fixture server the pond expects ---------------------------------------------------------
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const look = { version: 3, doc: { character: { v: 'otter', at: 5 }, costume: { v: null, at: 5 }, bow: { v: null, at: 5 }, top: { v: null, at: 5 } } }
const state = FIX.state()
function answer(method, path, query) {
  if (path === '/api/events' || path === '/api/visit') return { status: 204 }
  if (path === '/api/pond/special') return { json: FIX.special }
  if (path === '/api/pond/feed') return { json: FIX.feed(true) }
  if (path === '/api/pond/leaderboard') return { json: FIX.leaderboard(query.get('board'), query.get('period'), false) }
  if (path === '/api/pond/state') return { json: state }
  if (path === '/api/pond/bounties') return { json: FIX.bounties() }
  if (path === '/api/pond/dex') return { json: FIX.dex }
  if (path === '/api/me') return { json: { member: null } }
  if (path === '/api/me/slots') return { json: { slots: {} } }
  if (path === '/api/wallet') return { json: { balance: 5, items: [], bait: {}, today: {} } }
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
    if (path === '/api/hall') { const body = hallPage(req.url); return res.writeHead(body ? 200 : 400, { 'content-type': 'application/json' }).end(body ?? '{"error":"bad_request"}') }
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c)
      let body = null; try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch {}
      const a = answer(req.method, path, new URL(req.url, 'http://x').searchParams, body)
      return a ? json(res, a.status ?? 200, a.json ?? {}) : json(res, 404, {})
    }
    if (path.startsWith('/pieces/')) { const file = pieceFile(path); if (file) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file)) }
    let file = join(root, path)
    if (!existsSync(file) && path.startsWith('/assets/')) file = join(app, '../web/public', path)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/`

// --- open the pond and ask the test hook for a portrait ------------------------------------------
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
await ctx.addInitScript((doc) => {
  try {
    localStorage.clear()
    localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(doc))
    localStorage.setItem('tm.account.nudge', '1')
  } catch {}
}, look)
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
if (!await wait('TM_ROOM enter hall', 40000)) throw new Error('hall did not load')
await page.evaluate(() => { window.__tmRoom = 'pond' })
if (!await wait('TM_POND loaded', 40000)) throw new Error('pond did not load')
if (!await wait('TM_POND marlow ready', 30000)) throw new Error('Marlow did not load')
// Face right (unmirrored, the portrait's orientation) and hold still while the idle clip settles.
await page.evaluate(() => { window.__tmPond = 'place 1.2,0' })
await page.waitForTimeout(2200)
await page.evaluate(() => { window.__tmPond = 'portrait' })
if (!await wait('TM_POND portrait', 10000)) throw new Error('the pond portrait hook did not run')
if (!await wait('TM_NPC cleared', 10000)) throw new Error('the NPC clear hook did not run')
// The game GUI is removed by the hook. Hide the page's DOM overlays too (chat strip, toasts).
await page.evaluate(() => {
  const canvas = document.getElementById('canvas')
  const keep = new Set()
  for (let el = canvas; el; el = el.parentElement) keep.add(el)
  document.querySelectorAll('body *').forEach((el) => { if (!keep.has(el)) el.style.visibility = 'hidden' })
})
await page.waitForTimeout(500)
const box = latest(/TM_POND marlow box (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
if (!box) throw new Error('no Marlow box probe')
const b = { x: +box[1], y: +box[2], w: +box[3], h: +box[4] }
const rect = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
const raw = join(out, 'raw-1920x1080.png')
await page.screenshot({ path: raw })
await ctx.close(); await browser.close(); server.close()
console.log(`raw capture ${raw} (${W}x${H} at DPR ${DPR})`)

// --- find Marlow, level the pupils, crop the head + hat ------------------------------------------
const isCream = (r, g, b, a) => a > 240 && Math.abs(r - CREAM[0]) <= 10 && Math.abs(g - CREAM[1]) <= 10 && Math.abs(b - CREAM[2]) <= 10
async function contentBox(input, region) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const x0 = Math.max(0, Math.floor(region?.x0 ?? 0)), y0 = Math.max(0, Math.floor(region?.y0 ?? 0))
  const x1 = Math.min(info.width, Math.ceil(region?.x1 ?? info.width)), y1 = Math.min(info.height, Math.ceil(region?.y1 ?? info.height))
  let bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * info.width + x) * 4
    if (!isCream(data[i], data[i + 1], data[i + 2], data[i + 3])) {
      bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y)
    }
  }
  if (bx1 < 0) throw new Error('no Marlow pixels found in the capture')
  return { x0: bx0, y0: by0, x1: bx1, y1: by1, w: bx1 - bx0 + 1, h: by1 - by0 + 1 }
}
// The probe box is CSS px relative to the canvas; search inside it for the only painted figure.
const region = {
  x0: (rect.x + b.x - b.w * 0.6) * DPR, x1: (rect.x + b.x + b.w * 1.6) * DPR,
  y0: (rect.y + b.y - b.h * 0.35) * DPR, y1: (rect.y + b.y + b.h * 1.05) * DPR,
}
const fig = await contentBox(raw, region)
const margin = Math.max(fig.w, fig.h) * 0.24
const cropSide = Math.ceil(Math.max(fig.w, fig.h) + 2 * margin)
const cropLeft = Math.max(0, Math.round((fig.x0 + fig.x1) / 2 - cropSide / 2))
const cropTop = Math.max(0, Math.round(fig.y0 + fig.h / 2 - cropSide / 2))
const figBuf = await sharp(raw).extract({ left: cropLeft, top: cropTop, width: Math.min(cropSide, 5760 - cropLeft), height: Math.min(cropSide, 3240 - cropTop) }).png().toBuffer()

// The two pupils are the fat dark blobs; the head outline is a thin ring and the mouth is small.
const { data: fd, info: fi } = await sharp(figBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const dark = (i) => fd[i * 4 + 3] > 240 && fd[i * 4] < 120 && fd[i * 4 + 1] < 85 && fd[i * 4 + 2] < 75
const seen = new Uint8Array(fi.width * fi.height)
const blobs = []
for (let y = 0; y < fi.height; y++) for (let x = 0; x < fi.width; x++) {
  const p = y * fi.width + x
  if (seen[p] || !dark(p)) continue
  const stack = [p]; seen[p] = 1
  let n = 0, sx = 0, sy = 0, x0 = x, x1 = x, y0 = y, y1 = y
  while (stack.length) {
    const q = stack.pop(), qx = q % fi.width, qy = (q / fi.width) | 0
    n++; sx += qx; sy += qy
    x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = qx + dx, ny = qy + dy
      if (nx < 0 || ny < 0 || nx >= fi.width || ny >= fi.height) continue
      const np = ny * fi.width + nx
      if (!seen[np] && dark(np)) { seen[np] = 1; stack.push(np) }
    }
  }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1
  if (n > 1200 && bw > 40 && bh > 40 && bw < 150 && bh < 150 && n / (bw * bh) > 0.35) blobs.push({ n, cx: sx / n, cy: sy / n })
}
blobs.sort((a, b) => b.n - a.n)
if (blobs.length < 2) throw new Error('could not find both pupils in the capture')
const [L, R] = blobs.slice(0, 2).sort((a, b) => a.cx - b.cx)
const angle = Math.atan2(R.cy - L.cy, R.cx - L.cx) * 180 / Math.PI
console.log(`capture figure ${fig.w}x${fig.h}; eye line ${angle.toFixed(1)} degrees -> level`)
const leveled = await sharp(figBuf).rotate(-angle, { background: `rgb(${CREAM.join(',')})` }).png().toBuffer()

// Crop a square around the rotated head and hat with a small cream margin.
const content = await contentBox(leveled)
const side = Math.ceil(Math.max(content.w, content.h) * 1.06) // head and hat fill the ring; only the corners the circle cuts are cream
const left = Math.max(0, Math.round((content.x0 + content.x1) / 2 - side / 2))
const top = Math.max(0, Math.round((content.y0 + content.y1) / 2 - side / 2))
const square = await sharp(leveled).extract({ left, top, width: side, height: side }).png().toBuffer()
const squarePath = join(out, 'head-square.png')
await sharp(square).toFile(squarePath)

// Cream disc + circular mask, then the 176 px asset.
const cream = `rgb(${CREAM.join(',')})`
const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><circle cx="${side / 2}" cy="${side / 2}" r="${side / 2 - 0.5}" fill="${cream}"/></svg>`)
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><circle cx="${side / 2}" cy="${side / 2}" r="${side / 2 - 0.5}" fill="#fff"/></svg>`)
const composed = await sharp(disc).composite([{ input: square, left: 0, top: 0 }]).png().toBuffer()
const masked = await sharp(composed).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
const portrait = await sharp(masked).resize(SIZE, SIZE, { kernel: 'mitchell' }).png({ compressionLevel: 9 }).toBuffer()
const asset = join(app, 'assets/pond/marlow-face.png')
await sharp(portrait).toFile(asset)
console.log(`marlow-face.png ${SIZE}x${SIZE} from ${side}x${side} crop; square ${squarePath}`)
