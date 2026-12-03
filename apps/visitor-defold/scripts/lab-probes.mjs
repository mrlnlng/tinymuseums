// The release build's probe budget: open the painting viewer, drag the plaque, open the guest board,
// drag its read screen and open the computer, and assert the per-frame TM_ probes stay silent (they
// are gated on Session.hooks). One-shot interaction probes the release tooling already reads (TM_TAP,
// TM_PICK, TM_BOOT, ...) are allowed to prove what was opened; the drag windows must log nothing.
// Usage: node scripts/lab-probes.mjs [bundle-dir] [out-dir]
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, fixtureLua, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-probes')
await mkdir(out, { recursive: true })
const W = 390, H = 844
const BOARD = { x: 56.736, y: 1.93 }
const COMPUTER = { x: 57.685, y: 0.936 }

const points = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local hit = require "main.hit"
hit.loader = function(path)
  local f = io.open("${app}" .. path, "rb"); if not f then return nil end
  local s = f:read("*a"); f:close(); return s
end
local fixture = require "main.fixture"
${fixtureLua()}
local piece
for _, i in ipairs(fixture.items) do
  if i.name:match("^piece%-") and (not piece or i.x < piece.x) then piece = i end
end
local best
for y = piece.y - piece.h / 2, piece.y + piece.h / 2, 0.02 do
  for x = piece.x - piece.w / 2, piece.x + piece.w / 2, 0.02 do
    local steady = true
    for dy = -0.03, 0.03, 0.03 do for dx = -0.03, 0.03, 0.03 do
      local got = hit.pick(fixture.items, x + dx, y + dy)
      if (got and got.name or "none") ~= piece.name then steady = false end
    end end
    local d = (x - piece.x) ^ 2 + (y - piece.y) ^ 2
    if steady and (not best or d < best.d) then best = { x = x, y = y, d = d } end
  end
end
assert(best, "no steady point on the painting")
io.write(string.format('{"piece":{"x":%.4f,"y":%.4f},"startX":%.4f}', best.x, best.y, fixture.world.start_x))
`], { encoding: 'utf8' }))

const wall = JSON.parse(artistPieces('test-artist'))
const pieceTitle = wall.pieces[0]?.title ?? ''

// lua/camera.lua, in CSS pixels: the view is 3.6 units wide on this portrait screen.
const fh = Math.max(6.4, 3.6 / (W / H))
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const pieceDirs = [join(app, 'assets/pieces'), join(app, 'out/fixture-media/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(200, { notes: [
    { id: 'n1', name: 'Ana', message: 'Loved the pond room!', color: 'pink', createdAt: '2026-11-01T10:00:00.000Z' },
    { id: 'n2', name: 'Momo', message: 'So cozy here.', color: 'green', createdAt: '2026-11-01T10:00:00.000Z' },
  ], nextCursor: null })
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') return res.writeHead(401).end()
  if (path === '/api/rooms/hall') return json(200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  try {
    const file = path.startsWith('/pieces/') ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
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
  if (/Failed to load resource: the server responded with a status of (401|404)/.test(text)) return
  if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})
let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
const has = (re, from = 0) => lines.slice(from).find((l) => re.test(l))
const waitFor = async (cond, ms = 8000) => {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}
async function press(x, y, hold = 100) {
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(300)
}
async function cameraX() {
  const before = lines.filter((l) => l.startsWith('TM_TAP')).length
  await press(W / 2, 60)
  if (lines.filter((l) => l.startsWith('TM_TAP')).length === before) throw new Error('no TM_TAP for the calibration tap')
  return Number(/^TM_TAP ([\d.-]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_TAP')))[1])
}
async function walkTo(x, slack) {
  for (let i = 0; i < 50; i++) {
    const at = await cameraX()
    if (Math.abs(at - x) <= slack) return at
    const k = at < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(k)
    await page.waitForTimeout(Math.min(1200, 200 + Math.abs(at - x) * 160))
    await page.keyboard.up(k)
    await page.waitForTimeout(500)
  }
  throw new Error(`camera never reached ${x}`)
}
async function drag(x, y, dx, dy, steps = 6, wait = 80) {
  await page.mouse.move(x, y); await page.mouse.down()
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x + dx * i / steps, y + dy * i / steps); await page.waitForTimeout(wait) }
}
const forbidden = /^TM_(VIEWER (hits|title lines)|GB (hits|screen)|MG screen|MINIGAME anim)/

await page.goto(`http://127.0.0.1:${server.address().port}/`)
await waitFor(() => has(/^TM_BOOT/), 20000)
const at = await walkTo(points.piece.x, 0.7)
const tapPoint = toScreen(points.piece, at)

// ---- viewer: open it, then drag the plaque with no per-frame hits/title probe -----------------------
const beforeOpen = lines.length
await press(tapPoint.x, tapPoint.y)
check(await waitFor(() => has(/^TM_VIEWER show/, beforeOpen), 8000), 'viewer opens on the release build')
await waitFor(() => page.evaluate(() => Boolean(window.__tmViewerLive && window.__tmViewerLive.textContent)), 6000)
await page.waitForTimeout(700)
check(await page.evaluate((t) => (window.__tmViewerLive?.textContent ?? '').includes(t), pieceTitle),
  `viewer announces the piece (${JSON.stringify(pieceTitle)})`)
const dragFrom = lines.length
await drag(195, 650, 0, 24)
const plaqueProbe = lines.slice(dragFrom).filter((l) => l.startsWith('TM_'))
await page.mouse.up()
await page.waitForTimeout(400)
check(plaqueProbe.length === 0, `viewer plaque drag logs no TM_ lines (${plaqueProbe.slice(0, 2).join(' | ') || 'none'})`)
await page.keyboard.press('Escape')
check(await waitFor(() => has(/^TM_VIEWER close/, dragFrom), 3000), 'viewer closes after the drag')
await page.waitForTimeout(700)

// ---- guest board: open it, open a note, then drag the read screen -----------------------------------
const atBoard = await walkTo(BOARD.x, 0.7)
await press(toScreen(BOARD, atBoard).x, toScreen(BOARD, atBoard).y)
check(await waitFor(() => has(/^TM_GB open/, dragFrom), 6000), 'guest board opens on the release build')
await page.waitForTimeout(900)
const pin = { x: 75.8, y: 377.7 } // G.layout(390,844).pins[1]
await press(pin.x, pin.y)
check(await waitFor(() => has(/^TM_GB read /, dragFrom), 4000), 'guest board read screen opens on the release build')
await page.waitForTimeout(700)
const readFrom = lines.length
await drag(195, 470, 40, 0, 6, 80)
const readProbe = lines.slice(readFrom).filter((l) => l.startsWith('TM_'))
await page.mouse.up()
await page.waitForTimeout(400)
check(readProbe.length === 0, `guest board read drag logs no TM_ lines (${readProbe.slice(0, 2).join(' | ') || 'none'})`)
// Escape goes read -> board -> closed (the read screen's own "Back" path).
await page.keyboard.press('Escape'); await page.waitForTimeout(700)
await page.keyboard.press('Escape'); await page.waitForTimeout(900)
check(await waitFor(() => has(/^TM_GB closed/, readFrom), 3000), 'guest board closes after the drag')

// ---- computer: open it; no per-frame screen/animation probe ----------------------------------------
const atComputer = await walkTo(COMPUTER.x, 0.7)
const computerFrom = lines.length
await press(toScreen(COMPUTER, atComputer).x, toScreen(COMPUTER, atComputer).y)
check(await waitFor(() => has(/^TM_MINIGAME desktop/, computerFrom), 6000), 'computer opens on the release build')
await page.waitForTimeout(800)
const computerProbe = lines.slice(computerFrom).filter((l) => forbidden.test(l))
check(computerProbe.length === 0, `computer open logs no per-frame TM_ lines (${computerProbe.slice(0, 3).join(' | ') || 'none'})`)
const quietFrom = lines.length
await page.waitForTimeout(700)
const quiet = lines.slice(quietFrom).filter((l) => l.startsWith('TM_'))
check(quiet.length === 0, `computer idle logs no TM_ lines (${quiet.slice(0, 2).join(' | ') || 'none'})`)
await page.keyboard.press('Escape')
await page.waitForTimeout(700)

check(lines.filter((l) => forbidden.test(l)).length === 0,
  `no per-frame probe anywhere in the release run (${lines.filter((l) => forbidden.test(l)).slice(0, 3).join(' | ') || 'none'})`)
check(errors.length === 0, `no script errors: ${errors.join(' | ') || 'none'}`)
await page.screenshot({ path: join(out, 'release-probes.png') })
console.log(`${passed ? 'PASS' : 'FAIL'} lab-probes`)
await browser.close()
await new Promise((done) => server.close(done))
process.exit(passed ? 0 : 1)
