// The painting viewer, on the release build: the loading line while the wall arrives, the drop shadow,
// the click and slide on a step, swipe to step, the neighbours prefetched, the quest event and the
// screen-reader line. The web reference is scripts/viewer-web-ref.mjs; pairs go in out/w3/<part>/.
// Usage: node scripts/lab-viewer.mjs [bundle-dir] [out-dir]
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, fixtureLua, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/w3')
await mkdir(join(out, '01-click'), { recursive: true })
await mkdir(join(out, '02-slide'), { recursive: true })
await mkdir(join(out, '03-swipe'), { recursive: true })
await mkdir(join(out, '04-shadows'), { recursive: true })
await mkdir(join(out, '05-loading'), { recursive: true })
const W = 390, H = 844

const points = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open("${app}" .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
${fixtureLua()}
local function find(item_name)
  local it
  for _, i in ipairs(fixture.items) do if i.name == item_name then it = i end end
  local best
  for y = it.y - it.h / 2, it.y + it.h / 2, 0.02 do
    for x = it.x - it.w / 2, it.x + it.w / 2, 0.02 do
      local steady = true
      for dy = -0.03, 0.03, 0.03 do for dx = -0.03, 0.03, 0.03 do
        local got = hit.pick(fixture.items, x + dx, y + dy)
        if (got and got.name or "none") ~= item_name then steady = false end
      end end
      local d = (x - it.x) ^ 2 + (y - it.y) ^ 2
      if steady and (not best or d < best.d) then best = { x = x, y = y, d = d } end
    end
  end
  assert(best, "no steady point on " .. item_name)
  return best
end
local piece
for _, i in ipairs(fixture.items) do
  if i.name:match("^piece%-") and (not piece or i.x < piece.x) then piece = i end
end
local p = find(piece.name)
-- The landing page's Start Visit button, from lua/landing.lua's own layout at this stage size.
local Landing = require "lua.landing"
local B = Landing.boxes(${W}, ${H})
local start = string.format('{"x":%.4f,"y":%.4f}', B.start.x + B.start.w / 2, B.start.y + B.start.h / 2)
io.write('{"piece":{"x":', string.format("%.4f", p.x), ',"y":', string.format("%.4f", p.y), '},"pieceName":"', piece.name, '","start":', start, ',"startX":', fixture.world.start_x, '}')
`], { encoding: 'utf8' }))

const wall = JSON.parse(artistPieces('test-artist'))
// The wall's raw paintings, as the route's imageUrl/imageVariants would name them. The checkout has
// only the first four framed PNGs, so keep those pieces: a five-swipe run then wraps around them and
// never asks for a missing fifth painting. The raw crop is the frame ornament's window of the
// flattened PNG, resized to the production tiers; the tier bytes and decode times are what this lab
// measures, and the framed PNG remains the fallback for an older server.
const FRAME_WINDOW = {
  portrait: { x: 0.1993, y: 0.1554, w: 0.5899, h: 0.659 },
  landscape: { x: 0.1856, y: 0.1993, w: 0.659, h: 0.5899 },
}
const RAW_WIDTHS = [320, 640, 1080, 1600, 2400]
const rawMedia = new Map()
wall.pieces = wall.pieces.filter((p) => pieceFile(`/pieces/piece-${p.id.slice(0, 8)}.png`))
for (const p of wall.pieces) {
  const file = pieceFile(`/pieces/piece-${p.id.slice(0, 8)}.png`)
  const meta = await sharp(file).metadata()
  const win = meta.width / meta.height > 1 ? FRAME_WINDOW.landscape : FRAME_WINDOW.portrait
  const crop = await sharp(file).extract({
    left: Math.round(win.x * meta.width), top: Math.round(win.y * meta.height),
    width: Math.round(win.w * meta.width), height: Math.round(win.h * meta.height),
  }).toBuffer()
  const variants = []
  for (const width of RAW_WIDTHS) {
    const jpg = await sharp(crop).resize({ width }).jpeg({ quality: 82 }).toBuffer()
    const info = await sharp(jpg).metadata()
    const path = `/media/raw/${p.id.slice(0, 8)}@${width}.jpg`
    rawMedia.set(path, jpg)
    variants.push({ width: info.width, height: info.height, bytes: jpg.length, url: path })
  }
  p.imageUrl = (variants.find((v) => v.width === 1600) ?? variants.at(-1)).url
  p.imageVariants = variants
}
const pieceIndex = wall.pieces.findIndex((p) => p.id.startsWith(points.pieceName.replace(/^piece-/, '')))
if (pieceIndex < 0) throw new Error(`the tapped ${points.pieceName} is not in the fixture wall`)
const titleAt = (i) => wall.pieces[(i + wall.pieces.length) % wall.pieces.length].title
const idAt = (i) => wall.pieces[(i + wall.pieces.length) % wall.pieces.length].id
const around = (i) => [i + 1, i - 1].map((n) => (n + wall.pieces.length) % wall.pieces.length)
  .filter((n, k, all) => n !== i && all.indexOf(n) === k)

// lua/camera.lua, in CSS pixels: the view is 3.6 units wide on this portrait screen.
const fh = Math.max(6.4, 3.6 / (W / H))
const viewWidth = fh * W / H
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const pieceDirs = [join(app, 'assets/pieces'), join(app, 'out/fixture-media/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
let wallDelay = 1400
const requests = []
const served = []
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(200, { notes: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') return res.writeHead(401).end()
  if (path === '/api/rooms/hall') return json(200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const slug = decodeURIComponent(artist[1])
    // The wall this lab enriched with imageUrl/imageVariants (the fixture route itself has only the
    // flattened PNG tiers, as the committed fixture files do).
    const body = slug === 'test-artist' ? JSON.stringify(wall) : artistPieces(slug)
    if (!body) return res.writeHead(404).end()
    if (wallDelay) await new Promise((r) => setTimeout(r, wallDelay))
    return res.writeHead(200, { 'content-type': 'application/json' }).end(body)
  }
  if (path.startsWith('/media/raw/')) {
    const body = rawMedia.get(path)
    if (!body) return res.writeHead(404).end()
    served.push({ path, bytes: body.length })
    return res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': body.length }).end(body)
  }
  if (path.startsWith('/pieces/')) requests.push(path)
  try {
    const file = path.startsWith('/pieces/') ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
    if (path.startsWith('/pieces/')) served.push({ path, bytes: data.length })
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const lines = [], errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text().trim()
  lines.push(text)
  // The fake server has no presence ticket or wallet: those 404/401 responses are expected.
  if (/Failed to load resource: the server responded with a status of (401|404)/.test(text)) return
  if (text === 'ERROR:RESOURCE: Empty resource path') return
  if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
const waitFor = async (cond, ms = 8000) => {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}
const has = (re, from = 0) => lines.slice(from).find((l) => re.test(l))
const count = (re) => lines.filter((l) => re.test(l)).length
let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
// Bytes and decode time of an opened piece: the viewer logs every image.load, the server every body.
// The hall's own /pieces/ requests are wall art, not the viewer's painting, so only /media/ counts.
const mediaFor = (id) => served.filter((s) => id && s.path.startsWith('/media/') && s.path.includes(String(id).slice(0, 8)))
const decodeOf = (id) => [...lines].reverse().find((l) => l.startsWith(`TM_VIEWER decode ${id} `))
const measure = (label, id) => {
  const media = mediaFor(id)
  const loaded = [...lines].reverse().find((l) => l.startsWith(`TM_VIEWER image ${id} `))
  console.log(`MEASURE ${label} id=${String(id).slice(0, 8)} ` +
    `urls=${media.map((s) => `${s.path}:${s.bytes}`).join(',') || 'none'} ` +
    `${decodeOf(id) ?? 'decode=none'} ${loaded ?? 'image=none'}`)
}
const lastShowId = () => [...lines].reverse().find((l) => l.startsWith('TM_VIEWER show '))?.slice('TM_VIEWER show '.length)
async function press(x, y, x2 = x, y2 = y, hold = 100) {
  await page.mouse.move(x, y); await page.mouse.down(); await frames(2)
  if (x2 !== x || y2 !== y) { await page.mouse.move(x2, y2, { steps: 6 }); await frames(2) } else await page.waitForTimeout(hold)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
}
async function key(k, ms = 60) { await page.keyboard.down(k); await page.waitForTimeout(ms); await frames(2); await page.keyboard.up(k); await frames(2) }
async function shot(name) { await page.waitForTimeout(120); await page.screenshot({ path: join(out, `${name}.png`) }) }
async function cameraX() {
  const before = lines.filter((l) => l.startsWith('TM_TAP')).length
  await press(W / 2, 60)
  if (lines.filter((l) => l.startsWith('TM_TAP')).length === before) throw new Error('no TM_TAP for the calibration tap')
  return Number(/^TM_TAP ([\d.-]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_TAP')))[1])
}
async function walkTo(x, slack) {
  for (let i = 0; i < 40; i++) {
    const at = await cameraX()
    if (Math.abs(at - x) <= slack) return at
    const k = at < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(k)
    await page.waitForTimeout(Math.min(800, 250 + Math.abs(at - x) * 150))
    await page.keyboard.up(k)
    await page.waitForTimeout(700)
  }
  throw new Error(`camera never reached ${x}`)
}

// Open on the first painting, with the wall held back so the loading line can be seen.
await page.goto(`http://127.0.0.1:${server.address().port}/`)
// The bundle opens on the landing page; Start Visit is the only way into the hall (smoke-html5).
if (!(await waitFor(() => has(/^TM_LANDING open/), 15000))) throw new Error('the landing page did not open')
await page.waitForTimeout(1000)
await press(points.start.x, points.start.y)
if (!(await waitFor(() => has(/^TM_LANDING start/), 5000))) throw new Error('Start Visit did not enter the hall')
await page.waitForTimeout(4500)
await waitFor(() => has(/^TM_BOOT/), 20000)
const at = await walkTo(points.piece.x, 0.5)
const tapAt = toScreen(points.piece, at)
const beforeOpen = lines.length
await press(tapAt.x, tapAt.y)
check(await waitFor(() => has(/^TM_VIEWER loading/, beforeOpen), 3000), `the wall still loading shows the loading line: ${has(/^TM_VIEWER loading/, beforeOpen) ?? '(none)'}`)
await page.waitForTimeout(150)
await page.screenshot({ path: join(out, '05-loading/defold-loading.png') })
check(await waitFor(() => has(/^TM_VIEWER wall \d+/, beforeOpen), 8000), `the wall arrives: ${has(/^TM_VIEWER wall/, beforeOpen) ?? '(none)'}`)
check(await waitFor(() => has(/^TM_VIEWER show/, beforeOpen), 3000), `the tapped piece is shown: ${has(/^TM_VIEWER show/, beforeOpen) ?? '(none)'}`)
await page.waitForTimeout(500)
await shot('04-shadows/defold-portrait')
const shadowLine = has(/^TM_VIEWER shadow frame=1 column=\d+ (?:layers=\d+ )?alpha=[\d.]+/, beforeOpen)
const shadowAlpha = Number(shadowLine?.match(/alpha=([\d.]+)/)?.[1] ?? 0)
const shadowLayers = Number(shadowLine?.match(/layers=(\d+)/)?.[1] ?? 0)
check(Boolean(shadowLine) && shadowLayers >= 2 && shadowAlpha > 0.03,
  `the framed piece casts a visible drop shadow (${shadowLayers} layers, first alpha ${shadowAlpha}): ${shadowLine ?? '(none)'}`)

// The close button is the web's 40 px phone face (34 px on a desktop) in a 3 px ring, centred at
// 12,12: its pink face must start at 12 and be 38..41 px wide on this 390x844 page (H2-40). Measured
// from the screenshot in CSS px.
const hitsLine = has(/^TM_VIEWER hits /)
const closeHit = hitsLine?.match(/close(?:=|:)([\d.]+),([\d.]+),([\d.]+),([\d.]+)/)
const portrait = await sharp(join(out, '04-shadows/defold-portrait.png')).raw().toBuffer({ resolveWithObject: true })
const { data, info } = portrait
const scale = info.width / 390
const lumOf = (data) => (x, y) => {
  // 5x5 average of the CSS point (the screenshot is DPR 3 on this page).
  let n = 0, sum = 0
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const i = ((Math.round(y * scale) + dy) * info.width + Math.round(x * scale) + dx) * info.channels
    sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; n++
  }
  return sum / n
}
const lum = lumOf(data)
// The same backdrop with no frame yet: the loading shot, taken before the wall arrived.
const bare = lumOf((await sharp(join(out, '05-loading/defold-loading.png')).raw().toBuffer()))
{
  // The pink face only: the cream ring's antialiased edge against the maroon wall is not pink.
  let minX = Infinity, maxX = -1, minY = Infinity, maxY = -1
  for (let y = 0; y < Math.min(info.height, Math.round(90 * scale)); y++) {
    for (let x = 0; x < Math.min(info.width, Math.round(90 * scale)); x++) {
      const i = (y * info.width + x) * info.channels
      if (data[i] > 170 && data[i + 1] < 70 && data[i + 2] < 110) {
        if (x < minX) minX = x; if (x > maxX) maxX = x
        if (y < minY) minY = y; if (y > maxY) maxY = y
      }
    }
  }
  const face = maxX >= 0 ? (maxX - minX + 1) / scale : 0
  const left = maxX >= 0 ? minX / scale : -1
  // globals.css enlarges .wt-icon to 40 px on phones; the 3 px cream ring sits outside it.
  check(face >= 38 && face <= 41, `the close button is the web's 40 px phone face (${face.toFixed(1)} px)`)
  check(left >= 11 && left <= 14, `the close face starts at the web's 12 px inset (${left.toFixed(1)} px)`)
}
// The web's frame shadow darkens the wall just left of the frame. The spotlight (an ellipse as wide as the
// page) brightens the wall toward the middle, so the point is measured against itself without the frame.
{
  let top = Infinity, bottom = -1, left = Infinity, leftY = 0
  for (let y = Math.round(150 * scale); y < Math.round(700 * scale); y++) {
    for (let x = Math.round(20 * scale); x < Math.round(330 * scale); x++) {
      const i = (y * info.width + x) * info.channels
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      if (r > 100 && g > 55 && b < 60 && r > g + 30 && g > b + 20) {
        if (y < top) top = y; if (y > bottom) bottom = y
        if (x < left) { left = x; leftY = y }
      }
    }
  }
  // The blurred band lies just outside the frame's widest left rim (frame.x - 6); 2 px is bare wall.
  // Sample at the rim's own height, since the ornate frame is narrower above and below it.
  const x = left / scale - 6, y = leftY / scale
  const dark = bare(x, y) - lum(x, y)
  check(top < Infinity && dark > 2.0, `the frame casts the web's drop shadow left of the rim (${dark.toFixed(1)} darker than the bare wall ${x.toFixed(0)} px in, frame ${(left / scale).toFixed(0)}..${(bottom / scale).toFixed(0)})`)
}

const openedTitle = titleAt(pieceIndex)
let live = await page.evaluate(() => window.__tmViewerLive && window.__tmViewerLive.textContent)
check(live === openedTitle, `the open piece is read out: ${JSON.stringify(live)} (expected ${JSON.stringify(openedTitle)})`)
check(Boolean(has(new RegExp(`^TM_QUEST view-artwork ${idAt(pieceIndex)}`))), `the open piece reports view-artwork: ${has(/^TM_QUEST view-artwork/) ?? '(none)'}`)
check(count(new RegExp(`^TM_QUEST view-artwork ${idAt(pieceIndex)}$`)) === 1, 'view-artwork is reported once for the piece, not again when the wall arrives')

// Prefetch: the pieces either side of the open one, next then previous.
const wantPrefetch = around(pieceIndex).map(idAt).join(' ')
check(Boolean(has(new RegExp(`^TM_VIEWER prefetch ${wantPrefetch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))),
  `the neighbours are prefetched: ${has(/^TM_VIEWER prefetch/) ?? '(none)'} (expected ${wantPrefetch})`)
// Either the wide imageUrl (an older viewer) or one of the sized tiers counts as the neighbour's
// picture; the bytes and width are reported below rather than pinned to one revision.
const offered = (p) => [p.imageUrl, ...(p.imageVariants ?? []).map((v) => v.url), p.framePngUrls?.['1024'], p.framePngUrls?.['640']]
  .filter(Boolean).map((u) => new URL(u, 'http://x').pathname)
check(wantPrefetch.split(' ').every((id) => {
  const p = wall.pieces.find((x) => x.id === id)
  // The viewer's sized tiers are served from /media/raw/ (logged in served), hall frames from /pieces/.
  const asked = [...requests, ...served.map((s) => s.path)]
  return offered(p).some((url) => asked.includes(url))
}), `the neighbours' pictures were requested: ${[...requests, ...served.map((s) => s.path)].slice(-6).join(', ')}`)
measure('open', idAt(pieceIndex))

// A step: click, slide, new piece read out and counted.
const beforeStep = lines.length
const clickBefore = count(/^TM_AUDIO play click$/)
await key('ArrowRight')
await page.waitForTimeout(160)
await page.screenshot({ path: join(out, '02-slide/defold-slide.png') })
check(Boolean(has(/^TM_VIEWER slide dir=1 from=50 to=-50/, beforeStep)), `the step slides in from the right: ${has(/^TM_VIEWER slide/, beforeStep) ?? '(none)'}`)
await page.waitForTimeout(800)
await shot('02-slide/defold-next')
check(Boolean(has(/^TM_AUDIO play click$/, beforeStep)) && count(/^TM_AUDIO play click$/) === clickBefore + 1, `the step plays the click: ${has(/^TM_AUDIO play click/, beforeStep) ?? '(none)'}`)
const nextTitle = titleAt(pieceIndex + 1)
live = await page.evaluate(() => window.__tmViewerLive && window.__tmViewerLive.textContent)
check(live === nextTitle, `the next piece is read out: ${JSON.stringify(live)} (expected ${JSON.stringify(nextTitle)})`)
check(Boolean(has(new RegExp(`^TM_QUEST view-artwork ${idAt(pieceIndex + 1)}`), beforeStep)), `the next piece reports view-artwork: ${has(/^TM_QUEST view-artwork/, beforeStep) ?? '(none)'}`)
const wantNext = around(pieceIndex + 1).map(idAt).join(' ')
check(Boolean(has(new RegExp(`^TM_VIEWER prefetch ${wantNext.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), beforeStep)),
  `the next piece's neighbours are prefetched: ${has(/^TM_VIEWER prefetch/, beforeStep) ?? '(none)'} (expected ${wantNext})`)

// Swipe left: one piece on; a short drag does nothing.
const beforeSwipe = lines.length
const showsBefore = count(/^TM_VIEWER show/)
await page.mouse.move(255, 470); await page.mouse.down(); await frames(2)
await page.mouse.move(120, 470, { steps: 6 }); await frames(2)
await page.mouse.up(); await frames(2); await page.waitForTimeout(800)
check(Boolean(has(/^TM_VIEWER swipe dir=1/, beforeSwipe)), `a leftward swipe steps on: ${has(/^TM_VIEWER swipe/, beforeSwipe) ?? '(none)'}`)
check(count(/^TM_VIEWER show/) === showsBefore + 1, 'the swipe showed one new piece')
await shot('03-swipe/defold-swipe')
const beforeShort = lines.length
const showsShort = count(/^TM_VIEWER show/)
await page.mouse.move(230, 470); await page.mouse.down(); await frames(2)
for (let i = 1; i <= 6; i++) { await page.mouse.move(230 - i * 3, 470); await page.waitForTimeout(50); await frames(1) }
await page.mouse.up(); await frames(2); await page.waitForTimeout(400)
check(Boolean(has(/^TM_VIEWER swipe none/, beforeShort)), `a short drag does not step: ${has(/^TM_VIEWER swipe none/, beforeShort) ?? '(none)'}`)
check(count(/^TM_VIEWER show/) === showsShort, 'the short drag showed no new piece')

// Five swipes: the request list and the bytes/decode of each piece that comes on screen. The wall is
// the four pieces this checkout has art for, so the run wraps and every opened piece can paint.
const swipeRequests = []
const repeatedInStep = []
for (let i = 1; i <= 5; i++) {
  const shows = count(/^TM_VIEWER show/)
  const reqMark = served.length
  await page.mouse.move(300, 470); await page.mouse.down(); await frames(2)
  await page.mouse.move(100, 470, { steps: 6 }); await frames(2)
  await page.mouse.up(); await frames(2)
  const stepped = await waitFor(() => count(/^TM_VIEWER show/) > shows, 3000)
  await page.waitForTimeout(1100)
  const id = lastShowId()
  // Only the viewer's pictures: the hall also streams NPC sheets through /pieces/ while the
  // visitor stands there, and those are not this dialog's requests.
  const reqs = served.slice(reqMark).filter((s) => s.path.startsWith('/media/'))
  swipeRequests.push(...reqs)
  const seen = new Set()
  for (const r of reqs) { if (seen.has(r.path)) repeatedInStep.push(r.path); seen.add(r.path) }
  const loaded = [...lines].reverse().find((l) => l.startsWith(`TM_VIEWER image ${id} `))
  check(stepped, `five-swipe run: swipe ${i} steps on (${id?.slice(0, 8) ?? 'none'})`)
  console.log(`MEASURE swipe${i} id=${String(id).slice(0, 8)} ` +
    `requests=${reqs.map((s) => `${s.path}:${s.bytes}`).join(',') || 'none'} ` +
    `${decodeOf(id) ?? 'decode=none'} ${loaded ?? 'image=none'}`)
}
check(repeatedInStep.length === 0,
  `five-swipe run: a URL is never requested twice in one step (${repeatedInStep.join(',') || 'none'})`)
const widths = swipeRequests.filter((s) => s.path.startsWith('/media/raw/')).map((s) => Number(/@(\d+)\.jpg$/.exec(s.path)?.[1]))
console.log(`MEASURE five-swipe requests=${swipeRequests.map((s) => `${s.path}:${s.bytes}`).join(',') || 'none'} widths=${widths.join(',') || 'none'}`)

// A zero-hold tap on the close button (a real mouse down+up with no frame between, D2-2) must close:
// the shell replays the release on the next frame, and the viewer reads the recorded down point.
const closeMark = lines.length
const cc = closeHit ? { x: Number(closeHit[1]) + Number(closeHit[3]) / 2, y: Number(closeHit[2]) + Number(closeHit[4]) / 2 } : { x: 29, y: 29 }
await page.mouse.move(cc.x, cc.y); await page.mouse.down(); await page.mouse.up()
check(await waitFor(() => has(/^TM_VIEWER close$/, closeMark), 1500), `a zero-hold tap on the close button closes the viewer: ${has(/^TM_VIEWER close/, closeMark) ?? '(none)'}`)
await page.waitForTimeout(500)
const reopenMark = lines.length
await press(tapAt.x, tapAt.y)
check(await waitFor(() => has(/^TM_VIEWER show/, reopenMark), 4000), 'the viewer reopens for the short-Escape check')
// D2-4/H2-23: the web closes on a 120 ms Escape; the viewer must not need a longer hold.
const escMark = lines.length
await key('Escape', 120)
check(await waitFor(() => has(/^TM_VIEWER close$/, escMark), 2000), `a 120 ms Escape closes the viewer: ${has(/^TM_VIEWER close/, escMark) ?? '(none)'}`)

check(errors.length === 0, `no script errors: ${errors.join(' | ') || 'none'}`)
console.log(`${passed ? 'PASS' : 'FAIL'} lab-viewer`)
await browser.close()
await new Promise((done) => server.close(done))
process.exit(passed ? 0 : 1)
