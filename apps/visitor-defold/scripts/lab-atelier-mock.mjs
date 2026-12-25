// Captures the atelier at known camera positions for comparison with the owner's mock panorama
// (scripts/atelier-mock-compare.py). Guest, 1366x768 DPR 1. Camera parked by the test hook
// window.__tmAtelier = 'warp <x>' and measured by the TM_TAP calibration tap (top-centre of the screen).
// Mapping: world_x = -3.1 + (px - 158) * S, S = 6.4/768; screen left edge off = 158 + (cx - 683/120 + 3.1)/S.
// Usage: node scripts/lab-atelier-mock.mjs [bundle-dir] [out-dir]     (default out/atelier-mock)
//   VIEWPORTS=1 (or arg --viewports): also capture size-<WxH>-start.png and -mirror.png (warp x 8.7, the mirror) per size.
//   VIEWPORTS_ONLY=1 skips the 1366x768 A/B/C run. TM_GPU=1 uses the GPU Chrome flags.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const viewportsMode = args.includes('--viewports') || process.env.VIEWPORTS === '1' || process.env.VIEWPORTS_ONLY === '1'
const pos = args.filter((a) => !a.startsWith('--'))
const root = pos[0] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = pos[1] ?? join(app, 'out/atelier-mock')
await mkdir(out, { recursive: true })

const S = 6.4 / 768
const PPU = 120 // px per world unit at 1366x768
const offOf = (cx) => 158 + (cx - 683 / PPU + 3.1) / S
const cxOf = (off) => (-3.1 + (off - 158) * S) + 683 / PPU

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let failed = false
const fail = (m) => { console.log(`FAIL ${m}`); failed = true }

async function session(W, H, dpr, work) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr })
  const page = await context.newPage()
  const lines = [], errors = [], taps = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (/^TM_/.test(text)) lines.push(text)
    if (text.startsWith('TM_TAP ')) taps.push(Number(text.split(' ')[1]))
    else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path' || /unsafe header/.test(text)) return
    else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const seen = (re) => lines.some((l) => re.test(l))
  const waitFor = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(100); return cond() }
  const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
  const press = async (x, y) => {
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(100)
    await frames(2); await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
  }
  const cameraX = async () => {
    const before = taps.length
    for (let i = 0; i < 3 && taps.length === before; i++) await press(W / 2, 30)
    if (taps.length === before) throw new Error('no TM_TAP for the calibration tap')
    return taps[taps.length - 1]
  }
  const fh = Math.max(6.4, 3.6 / (W / H))
  const cameraY = fh * (0.7766 - 0.5)
  const toScreen = (p, cx) => ({ x: W / 2 + (p.x - cx) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })
  async function walkTo(x, slack) {
    for (let i = 0; i < 40; i++) {
      const at = await cameraX()
      if (Math.abs(at - x) <= slack) return at
      const key = at < x ? 'ArrowRight' : 'ArrowLeft'
      await page.keyboard.down(key)
      await page.waitForTimeout(Math.min(800, 250 + Math.abs(at - x) * 150))
      await page.keyboard.up(key)
      await page.waitForTimeout(700)
    }
    return cameraX()
  }
  try {
    if (!(await waitFor(() => seen(/^TM_RIG ready/), 30000))) throw new Error('hall never ready')
    await page.waitForTimeout(1500)
    const at = await walkTo(-9.1, 0.2)
    const door = toScreen({ x: -9.1, y: 1.2 }, at)
    await press(door.x, door.y)
    if (!(await waitFor(() => seen(/^TM_ROOM enter atelier/), 10000))) throw new Error('the gallery door did not open the atelier')
    await waitFor(() => seen(/^TM_RIG ready atelier/), 15000)
    if (!(await waitFor(() => seen(/^TM_ATELIER loaded/), 15000))) throw new Error('atelier never loaded')
    await page.waitForTimeout(2500)
    const warp = async (x) => { await page.evaluate((x) => { window.__tmAtelier = `warp ${x}` }, x); await page.waitForTimeout(1800) }
    await work({ page, cameraX, warp, frames, W, H })
  } catch (e) { fail(`${W}x${H}: ${e.message}`) }
  if (errors.length) { fail(`${W}x${H}: page errors: ${errors.slice(0, 3).join(' | ')}`) }
  await context.close()
}

if (process.env.VIEWPORTS_ONLY !== '1') {
  await session(1366, 768, 1, async ({ page, cameraX, warp }) => {
    const offsets = {}
    const shot = (n) => page.screenshot({ path: `${out}/shot-${n}.png` })
    const c0 = await cameraX()
    offsets.A = offOf(c0)
    await shot('A')
    console.log(`A: camera x ${c0.toFixed(3)} -> off ${offsets.A.toFixed(1)} (start view)`)
    if (process.env.TAP_TEST === '1') { // taps on the entrance's paintings, plaque and card open the viewer
      const got = []
      page.on('console', (m) => { if (/TM_ATELIER painting|TM_TAP/.test(m.text())) got.push(m.text()) })
      const kx = 22 + 1322 / 1366, ky = 12 + 744 / 768
      for (const [name, px, py] of [['brioche-frame', 400, 400], ['brioche-plaque', 620, 420], ['kiki-frame', 900, 380], ['kiki-card', 880, 612]]) {
        got.length = 0
        await page.mouse.click(22 + px * 1322 / 1366, 12 + py * 744 / 768)
        await page.waitForTimeout(2500)
        await page.screenshot({ path: `${out}/tap-${name}.png` })
        console.log(`TAP ${name}: ${got.join(' | ') || 'nothing'}`)
        await page.keyboard.press('Escape'); await page.waitForTimeout(1200)
      }
    }
    // Far-left bound in world x: where the left edge is panorama 0.
    for (const [name, target] of [['B', 655], ['C', 1e9]]) {
      let wx = target > 5000 ? 99 : cxOf(target), cx = c0, off = 0
      const tried = []
      for (let i = 0; i < 6; i++) {
        await warp(wx)
        cx = await cameraX(); off = offOf(cx); tried.push(`${wx.toFixed(2)}->${off.toFixed(0)}`)
        if (target > 5000) { // the max: stop once warping further changes nothing
          if (i > 0 && Math.abs(off - tried.prev) < 1) break
          tried.prev = off; wx += 2
        } else {
          const err = target - off
          if (Math.abs(err) <= 3) break
          if (i > 0 && Math.abs(off - tried.prev) < 0.5) break // the camera is at its bound
          tried.prev = off
          wx += err * S
        }
      }
      offsets[name] = off
      await shot(name)
      console.log(`${name}: camera x ${cx.toFixed(3)} -> off ${off.toFixed(1)} (target ${target > 5000 ? 'max' : target}; warps ${tried.join(', ')})`)
    }
    await writeFile(`${out}/offsets.json`, JSON.stringify(offsets))
  })
}

if (viewportsMode) {
  const sizes = process.env.SIZES ? process.env.SIZES.split(",").map((s) => s.split("x").map(Number).concat(1).slice(0, 3)).map(([w, h, d]) => [w, h, d || 1]) : [[828, 309, 2], [757, 283, 2], [375, 667, 2], [390, 844, 2], [430, 932, 2], [1024, 768, 1], [1366, 768, 1]]
  for (const [W, H, dpr] of sizes) {
    await session(W, H, dpr, async ({ page, cameraX, warp }) => {
      await page.screenshot({ path: `${out}/size-${W}x${H}-start.png` })
      console.log(`size ${W}x${H}: start cam ${(await cameraX()).toFixed(2)}`)
      await warp(8.7)
      await page.screenshot({ path: `${out}/size-${W}x${H}-mirror.png` })
      console.log(`size ${W}x${H}: mirror cam ${(await cameraX()).toFixed(2)}`)
    })
  }
}
await browser.close()
server.close()
process.exit(failed ? 1 : 0)
