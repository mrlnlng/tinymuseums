// Cheese's Corner in a test-hooks build: the room at every standard size, each character in Cheese's outfit and cap,
// and the paintings, the outfit and the cap answering a tap.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-cheese-corner.mjs [bundle-dir]
// Out: out/cheese-corner/*.png.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums'), out = join(app, 'out/cheese-corner')
mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(typeof body === 'string' ? body : JSON.stringify(body))
  if (path === '/api/bootstrap') return json(200, bootstrap())
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/wallet') return json(200, { is_member: false, balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? json(200, body) : res.writeHead(400).end() }
  if (path.startsWith('/api/')) return res.writeHead(path === '/api/events' || path === '/api/visit' ? 204 : 404).end()
  try {
    const file = path.startsWith('/pieces/') ? pieceFile(path) : join(root, path)
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] })
let failed = 0
const check = (pass, line) => { if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'} ${line}`) }
const CORNER = 15 + 5.6566, form = CORNER + (34 - 198 + 468) / 120

async function open(name, w, h, dpr, look) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: dpr === 3 })
  const reg = (v) => ({ v: v ?? null, at: 9 })
  await context.addInitScript((d) => { try { localStorage.clear(); localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(d)) } catch {} },
    { version: 4, doc: { character: reg(look.kind), costume: reg(look.costume), bow: reg(look.bow), top: reg(look.top), shoes: reg(look.shoes) } })
  const page = await context.newPage(), lines = []
  page.on('console', (m) => lines.push(m.text().trim()))
  page.on('pageerror', (e) => lines.push('ERROR ' + e))
  const wait = async (re, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(100)) if (lines.some((l) => re.test(l))) return true; return false }
  await page.goto(`http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1`, { waitUntil: 'domcontentloaded' })
  await wait(/^TM_ROOM enter hall/)
  for (let i = 0; i < 10 && !lines.some((l) => /^TM_ATELIER enter/.test(l)); i++) { await page.evaluate(() => { window.__tmRoom = 'atelier' }); await wait(/^TM_ATELIER enter/, 1500) }
  if (!(await wait(/^TM_ATELIER loaded/, 20000))) check(false, `${name}: the atelier loads`)
  await page.waitForTimeout(1500)
  return { page, lines, wait, context,
    warp: async (x) => { await page.evaluate((x) => { window.__tmAtelier = `warp ${x}` }, x); await page.waitForTimeout(1800) },
    shot: () => page.screenshot({ path: join(out, `${name}.png`) }) }
}
const cheese = { kind: 'cheese', costume: 'cheese-outfit', bow: 'fish-cap' }
const jobs = [
  ...[['1366x768', 1366, 768, 1], ['1920x1080', 1920, 1080, 1], ['1180x820', 1180, 820, 2], ['1024x768', 1024, 768, 2], ['844x390', 844, 390, 3], ['844x280', 844, 280, 3], ['667x375', 667, 375, 3], ['375x667', 375, 667, 3], ['390x844', 390, 844, 3], ['430x932', 430, 932, 3]]
    .map(([name, w, h, dpr]) => async () => { const g = await open(`room-${name}`, w, h, dpr, { kind: 'bunny' }); if (dpr === 3 && w > h) { await g.page.touchscreen.tap(w / 2, h / 2 + 95); await g.page.waitForTimeout(1500) } await g.warp(form - 0.9); await g.shot(); check(!g.lines.some((l) => /^ERROR|ERROR:/.test(l) && !/Empty resource path/.test(l)), `${name} has no errors`); await g.context.close() }),
  ...['bunny', 'cat', 'otter', 'bruce', 'cheese'].map((kind) => async () => { const g = await open(`wear-${kind}`, 900, 768, 2, { ...cheese, kind }); await g.warp(form + 1.2); await g.shot(); await g.context.close() }),
  async () => { const g = await open('cheese-boots', 900, 768, 2, { kind: 'cheese', costume: 'scarf-purple', bow: 'lure-hat', top: 'sweater-bear', shoes: 'cowboy-boots' }); await g.warp(form + 1.2); await g.shot(); await g.context.close() },
  async () => {
    const g = await open('mirror', 1366, 768, 1, cheese)
    await g.page.evaluate(() => { window.__tmAtelier = 'mirror' }); await g.page.waitForTimeout(4500); await g.shot(); await g.context.close()
  },
  async () => {
    const g = await open('map', 1366, 768, 1, cheese)
    await g.warp(form)
    await g.page.mouse.click(1045, 51); await g.page.waitForTimeout(2500); await g.shot(); await g.context.close()
  },
  async () => { // Cheese walks, turns and jumps
    const g = await open('walk', 700, 768, 2, cheese)
    await g.warp(19)
    const clip = { x: 200, y: 480, width: 300, height: 270 }
    for (const [i, key] of ['ArrowRight', 'ArrowLeft'].entries()) {
      await g.page.keyboard.down(key); await g.page.waitForTimeout(500)
      for (let n = 0; n < 4; n++) { await g.page.screenshot({ path: join(out, `walk-${i}${n}.png`), clip }); await g.page.waitForTimeout(70) }
      await g.page.keyboard.up(key); await g.page.waitForTimeout(600)
    }
    await g.page.keyboard.press('Space'); await g.page.waitForTimeout(120)
    await g.page.screenshot({ path: join(out, 'walk-jump.png'), clip: { ...clip, y: 380, height: 370 } })
    await g.context.close()
  },
  async () => {
    const g = await open('taps', 1366, 768, 1, { kind: 'bunny' })
    await g.warp(form)
    await g.page.mouse.click(1310, 107); await g.page.waitForTimeout(1200) // the Online panel folds away
    await g.page.screenshot({ path: join(out, 'taps-before.png') })
    const at = (px, py) => g.page.mouse.click(815 + (px - 283) * 0.98, py) // the camera rests at the room's end: the shark painting (mock x 283) is at 815
    await at(650, 515); check(await g.wait(/^TM_ATELIER wear bunny - fish-cap/, 4000), 'a tap on the cap puts it on')
    await g.page.waitForTimeout(1200)
    await at(468, 520); check(await g.wait(/^TM_ATELIER wear bunny cheese-outfit fish-cap/, 4000), 'a tap on the form puts the outfit on')
    await g.page.waitForTimeout(1500); await g.shot()
    await at(693, 480); check(await g.wait(/^TM_ATELIER painting 2 of 2 corner/, 4000), "the pigeons' card opens their painting")
    await g.page.waitForTimeout(2500); await g.page.screenshot({ path: join(out, 'viewer-pigeons.png') })
    await g.page.keyboard.press('Escape'); await g.page.waitForTimeout(2000)
    await at(283, 400); check(await g.wait(/^TM_ATELIER painting 1 of 2 corner/, 4000), 'the shark painting opens')
    await g.page.waitForTimeout(3000); await g.page.screenshot({ path: join(out, 'viewer.png') })
    if (failed) console.log(g.lines.filter((l) => /TM_ATELIER|TM_TAP|TM_TALK|TM_PICK|ERROR/.test(l)).slice(-12).join('\n'))
    await g.context.close()
  },
]
const only = process.argv[3] // a job's position, to run it alone
const queue = only ? [jobs.at(Number(only))] : [...jobs]
await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) { try { await queue.shift()() } catch (e) { check(false, String(e).slice(0, 200)) } } }))
await browser.close(); server.close()
console.log(failed ? `${failed} FAILED` : 'ALL PASS')
process.exit(failed ? 1 : 0)
