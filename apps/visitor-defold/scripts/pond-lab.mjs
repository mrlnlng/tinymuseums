// The pond room's lab: serves a test-hooks HTML5 bundle (tiny.test_hooks = 1) with a fixture pond API,
// opens it as a phone held upright (390x844 at DPR 3) and checks the room end to end:
//   - enters the pond (window.__tmRoom = "pond"), screenshots the arrival, walks along the bank;
//   - leaves through the forest gate and expects the hall back.
// Later runs add the fishing loop and the camera against the fixture routes below.
// Usage: node scripts/pond-lab.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/pond-lab')
await mkdir(out, { recursive: true })
const W = 390
const H = 844
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

let member = null
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: member ? { id: member } : null })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const lines = []
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text().trim()
  if (process.env.ALL) console.log('  >', text)
  if (text.startsWith('TM_')) lines.push(text)
  else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path') return
  else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await page.waitForTimeout(100)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(100)
  await frames(2)
  await page.mouse.up()
  await frames(2)
  await page.waitForTimeout(300)
}
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })

await page.goto(`http://127.0.0.1:${server.address().port}/`)
check(await waitLine('TM_ROOM enter hall'), 'the hall loads first')
// Walk the hall right to the forest door (doors.json hall-pond-1, x 17.3) and tap it.
const fh = Math.max(6.4, 3.6 / (W / H))
const cameraY = fh * (0.7766 - 0.5)
const doorX = 17.3
const DOOR_FOOT = -0.26 // lua/layout.lua HALL_DOOR_FOOT
await page.focus('canvas')
await page.keyboard.down('ArrowRight')
const camera = () => Number((lines.filter((l) => l.startsWith('TM_STATS')).at(-1) ?? 'camera=-99').match(/camera=(-?[\d.]+)/)[1])
const end = Date.now() + 30000
while (camera() < doorX - 3 && Date.now() < end) await page.waitForTimeout(100)
await page.keyboard.up('ArrowRight')
await page.waitForTimeout(1500)
lines.length = 0
const cx = await (async () => { await page.waitForTimeout(1100); return camera() })()
let door
for (let y = 0.2; y < 1.2 && !door; y += 0.1) {
  const sx = W / 2 + (doorX - cx) * H / fh, sy = H / 2 - (DOOR_FOOT + y - cameraY) * H / fh
  await press(sx, sy)
  door = lines.find((l) => l.startsWith('TM_DOOR'))
}
check(door === 'TM_DOOR pond enter', `the hall's forest door opens the pond (${door})`)
check(await waitLine('TM_ROOM enter pond'), 'the pond room loads')
check(await waitLine('TM_POND ready'), 'the pond room starts')
await page.waitForTimeout(1500)
await shot('pond-arrive')
lines.length = 0
await hook('__tmPond', '2.4 0')
const walked = await waitLine((l) => /^TM_POND at 2\.4\d /.test(l), 15000)
check(walked, `walks along the bank (${walked})`)
await page.waitForTimeout(600)
await shot('pond-walked')
lines.length = 0
await hook('__tmPond', 'leave')
check(await waitLine('TM_POND leave hall', 20000), 'walks back to the forest gate and leaves')
check(await waitLine('TM_ROOM enter hall'), 'the hall is back')
check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)

if (failed) console.log(lines.filter((l) => !l.startsWith('TM_STATS')).slice(-16).join('\n'))
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
