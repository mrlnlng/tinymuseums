// Line A step 8: the first painting tap within 1 s of arriving in the hall, while the 2x viewer art is
// deliberately held by the server. The hall's goto test hook puts the camera on the first gallery
// painting; the viewer must open at once on the 1x bootstrap backdrop, and the held 2x backdrop must
// swap in after it lands. Test-hooks build: SETTINGS=bench/defold/test-hooks.settings.
// Usage: node scripts/lab-viewer-lazy.mjs [bundle-dir] [out-dir]
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, fixtureLua, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/perf-a8/lazy-tap')
await mkdir(out, { recursive: true })
const W = 390, H = 844

const pts = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local hit = require "main.hit"
hit.loader = function(path) local f = io.open("${app}" .. path, "rb"); if not f then return nil end; local s=f:read("*a"); f:close(); return s end
local fixture = require "main.fixture"
${fixtureLua()}
local function find(name)
  local it
  for _, i in ipairs(fixture.items) do if i.name == name then it = i end end
  local best
  for y=it.y-it.h/2,it.y+it.h/2,0.02 do for x=it.x-it.w/2,it.x+it.w/2,0.02 do
    local steady=true
    for dy=-0.03,0.03,0.03 do for dx=-0.03,0.03,0.03 do local got=hit.pick(fixture.items,x+dx,y+dy); if (got and got.name or "none")~=name then steady=false end end end
    local d=(x-it.x)^2+(y-it.y)^2; if steady and (not best or d<best.d) then best={x=x,y=y,d=d} end
  end end
  return best
end
local piece
for _, i in ipairs(fixture.items) do if i.name:match("^piece%-") and (not piece or i.x < piece.x) then piece = i end end
local p=find(piece.name)
io.write(string.format('{"x":%.4f,"y":%.4f,"name":"%s"}', p.x, p.y, piece.name))
`], { encoding: 'utf8' }))

const fh = Math.max(6.4, 3.6 / (W / H))
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - fh * (0.7766 - 0.5)) * H / fh })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const pieceDirs = [join(app, 'assets/pieces'), join(app, 'out/fixture-media/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const held = new Map()
let holdArt = true
const lines = []
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(200, { notes: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') return res.writeHead(401).end()
  if (path === '/api/rooms/hall') return json(200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/hall') { const b = hallPage(req.url); return b ? res.writeHead(200, { 'content-type': 'application/json' }).end(b) : res.writeHead(400).end() }
  if (path === '/api/artists/test-artist/pieces') return res.writeHead(200, { 'content-type': 'application/json' }).end(artistPieces('test-artist'))
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/scenery-viewer-backdrop')) {
    if (holdArt && path.endsWith('@2x.png')) {
      held.set(path, { req, res })
      return
    }
  }
  try {
    const file = path.startsWith('/pieces/') ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const t = m.text().trim()
  lines.push(t)
  if (m.type() === 'error' && !/Failed to load resource|ERROR:RESOURCE: Empty resource path/.test(t)) errors.push(t)
})
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
const waitFor = async (fn, ms = 8000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await page.waitForTimeout(50); return fn() }
const has = (re) => lines.find((l) => re.test(l))
let pass = true
const check = (ok, s) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${s}`); pass &&= !!ok }

await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
const hallOk = await waitFor(() => has(/^TM_ROOM enter hall/), 20000)
if (!hallOk) console.log('CONSOLE:\n' + lines.slice(-40).join('\n'))
check(hallOk, 'the hall arrives')
const t0 = Date.now()
// Put the camera on the first gallery painting (test hook), read the camera back, then tap it at once.
await page.evaluate((x) => { window.__tmHook = 'goto:' + x }, pts.x)
await frames(2)
await page.evaluate(() => { window.__tmHook = 'world' })
await waitFor(() => lines.some((l) => /^TM_WORLD camera /.test(l)), 2000)
const camLine = [...lines].reverse().find((l) => /^TM_WORLD camera /.test(l))
const cam = Number(camLine.split(' ').at(-1))
const at = toScreen(pts, cam)
await page.mouse.move(at.x, at.y); await page.mouse.down(); await frames(2); await page.mouse.up()
const tapped = Date.now() - t0
check(tapped <= 1000, `the painting was tapped ${tapped} ms after arriving in the hall (<= 1000)`)
check(await waitFor(() => has(/^TM_VIEWER show /), 1500), 'the viewer opens at once on the 1x art: ' + (has(/^TM_VIEWER show /) ?? '(none)'))
check(!has(/^TM_VIEWER art ready /), 'the 2x art has not arrived yet')
check(Boolean(has(/^TM_VIEWER art request viewer-backdrop/)), 'the 2x request started with the open: ' + (has(/^TM_VIEWER art request/) ?? '(none)'))
check(!has(/^TM_VIEWER backdrop 2x /), 'no 2x backdrop is drawn before it arrives')
const showIdx = lines.findIndex((l) => /^TM_VIEWER show /.test(l))
await page.screenshot({ path: join(out, 'viewer-1x-while-held.png') })
// Release the held 2x bytes; the open viewer swaps in place.
for (const { req, res } of held.values()) {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const data = await readFile(pieceMap[path])
  res.writeHead(200, { 'content-type': 'image/png' }).end(data)
}
held.clear()
const swapped = await waitFor(() => has(/^TM_VIEWER backdrop 2x viewer-backdrop/), 8000)
check(swapped, 'the 2x backdrop swaps in when it lands: ' + (has(/^TM_VIEWER backdrop 2x/) ?? '(none)'))
check(lines.findIndex((l) => /^TM_VIEWER backdrop 2x /.test(l)) > showIdx, 'the swap came after the viewer was already open')
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'viewer-2x-swapped.png') })
check(errors.length === 0, 'no script errors: ' + (errors.join(' | ') || 'none'))
await browser.close(); server.close()
console.log(pass ? 'PASS lab-viewer-lazy' : 'FAIL lab-viewer-lazy')
process.exit(pass ? 0 : 1)
