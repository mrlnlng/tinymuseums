// Plays The Odyssey Dash in an HTML5 build with test hooks. Captures the beach, intro, run, voyage log
// and retry at each size in ODYSSEY_SIZES. Usage: node tools/lab-odyssey.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from '../scripts/fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-odyssey')
const W = 390, H = 844
await mkdir(out, { recursive: true })

const visitPosts = [], audienceEvents = []
const readBody = async (req) => { let body = ''; for await (const chunk of req) body += chunk; return body }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const send = (status, type, body) => res.writeHead(status, type ? { 'content-type': type } : {}).end(body)
  if (path === '/api/bootstrap') return send(200, 'application/json', bootstrap())
  if (path === '/api/me') return send(200, 'application/json', JSON.stringify({ member: null }))
  if (path === '/api/events') { const raw = await readBody(req); if (raw) audienceEvents.push(JSON.parse(raw)); return send(204) }
  if (path === '/api/visit') { visitPosts.push(JSON.parse(await readBody(req))); return send(204) }
  if (path === '/api/hall') { const b = hallPage(req.url); return b ? send(200, 'application/json', b) : send(400) }
  try {
    const file = path.startsWith('/pieces/') ? pieceFile(path) : join(root, path)
    send(200, types[extname(path)] ?? 'application/octet-stream', await readFile(file))
  } catch { send(404) }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: ['--use-gl=angle', ...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] })
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
await context.grantPermissions(['clipboard-read', 'clipboard-write'])
const page = await context.newPage()
const lines = []
const errors = []
let ody = null // the newest TM_ODYSSEY_HITS: { phase, hits }
page.on('console', (m) => {
  const t = m.text()
  if (/ERROR/.test(t)) console.log(t)
  if (t.includes('ERROR:SCRIPT')) errors.push(t)
  if (!t.startsWith('TM_')) return
  lines.push(t)
  if (t.startsWith('TM_ODYSSEY_HITS ')) {
    const [, phase, ...rest] = t.split(' ')
    const hits = {}
    for (const part of rest) { const k = part.lastIndexOf(':'); if (k > 0) hits[part.slice(0, k)] = part.slice(k + 1).split(',').map(Number) }
    ody = { phase, hits }
  }
  if (!t.startsWith('TM_MG') && !t.startsWith('TM_ART')) console.log(t)
})
page.on('pageerror', (e) => errors.push(e.message))
const wait = (ms) => page.waitForTimeout(ms)
const until = async (fn, what, ms = 20000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return; await wait(100) }
  await shot('timeout').catch(() => {})
  throw new Error(`timed out waiting for ${what}; last ${JSON.stringify(ody)}`)
}
// A press and its release must each span a whole engine frame (scripts/smoke-html5.mjs press).
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await wait(100); await frames(2)
  await page.mouse.up()
  await frames(2); await wait(150)
}
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })

await page.goto(base)
await until(() => lines.some((l) => l.startsWith('TM_RIG ready')), 'the hall', 120000)
await wait(1500)

// A first press on the hall, as a visitor makes long before the desktop: the sound only starts after one.
await page.mouse.click(20, 20)
await wait(300)
const SIZES = process.env.ODYSSEY_SIZES ? process.env.ODYSSEY_SIZES.split(',') : ['844x390', '757x283', '828x309', '1024x768', '1920x1080']
const seen = (needle, from = 0) => lines.slice(from).some((l) => l.includes(needle))
const tapOdy = async (label) => {
  const b = ody?.hits[label]
  if (!b) throw new Error(`no ${label} in ${ody && Object.keys(ody.hits)}`)
  const c = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { x: r.left, y: r.top, kx: r.width / window.__tmLayout.w, ky: r.height / window.__tmLayout.h }
  })
  await press(c.x + (b[0] + b[2] / 2) * c.kx, c.y + (b[1] + b[3] / 2) * c.ky)
}
const openOdyssey = () => page.evaluate(() => { window.__tmOdyssey = 1 })
await openOdyssey()
await until(() => seen('TM_ODYSSEY open'), 'the Odyssey Dash opening')
await wait(900); await shot('upright-turn-card')

for (const [index, size] of SIZES.entries()) {
  const [w, h] = size.split('x').map(Number)
  await page.setViewportSize({ width: w, height: h })
  const from = lines.length
  if (index > 0) {
    await openOdyssey()
    await until(() => seen('TM_ODYSSEY open', from), 'the next voyage')
  }
  await wait(1200)
  const tag = size
  await shot(`${tag}-1-beach`)
  if (index > 0) {
    await tapOdy('how_to_play')
    await shot(`${tag}-tutorial-replay`)
    await tapOdy('tutorial_close')
    if (!ody?.hits.start || seen('TM_ODYSSEY intro', from)) {
      throw new Error('closing the overview must return to the beach')
    }
  }
  await tapOdy('start')
  if (index === 0) {
    for (const step of ['overview', 'swipe', 'catch', 'dodge']) {
      if (!ody?.hits.tutorial_next || ody.phase !== 'home' || ody.hits.close || seen('TM_ODYSSEY intro', from)) {
        throw new Error(`tutorial ${step} must be modal before the voyage starts`)
      }
      await shot(`${tag}-tutorial-${step}`)
      await tapOdy('tutorial_next')
    }
  }
  await until(() => seen('TM_ODYSSEY intro', from), 'the intro')
  for (const [i, ms] of [350, 500, 600, 500, 500].entries()) { await wait(ms); await shot(`${tag}-2-intro-${i}`) }
  await until(() => seen('TM_ODYSSEY run', from), 'the run', 8000)
  await wait(1500); await shot(`${tag}-3-run`)
  await page.keyboard.press('ArrowUp'); await wait(600); await shot(`${tag}-4-back-lane`)
  await page.keyboard.press('ArrowDown'); await wait(250); await page.keyboard.press('ArrowDown'); await wait(700); await shot(`${tag}-5-front-lane`)
  // Sail on a while (the screenshots catch whatever is on the water), then jump to each result card.
  for (let i = 0; i < 3; i++) { await wait(2200); await page.keyboard.press(i % 2 ? 'ArrowDown' : 'ArrowUp'); await shot(`${tag}-6-sailing-${i}`) }
  await page.evaluate(() => { window.__tmOdyssey = 3 })
  await until(() => seen('TM_ODYSSEY game_over', from), 'game over', 8000)
  await wait(900); await shot(`${tag}-7-game-over`)
  await tapOdy('retry')
  await wait(2200); await shot(`${tag}-8-retry`)
  await page.evaluate(() => { window.__tmOdyssey = 4 })
  await wait(1600); await shot(`${tag}-9-two-minutes-in`)
  if (ody?.hits.pause) {
    await tapOdy('pause')
    await until(() => ody?.hits.resume, 'the pause log')
    await shot(`${tag}-10-paused`)
    await tapOdy('resume')
  }
  if (ody?.hits.pause) await tapOdy('pause')
  await until(() => ody?.hits.museum, 'Back to museum')
  await wait(1000) // the game-over card's short lock
  await tapOdy('museum')
  await until(() => seen('TM_ODYSSEY close', from), 'the museum')
  await wait(350)
}
await browser.close()
server.close()
if (errors.length) throw new Error(errors.join('\n'))
console.log(`screenshots in ${out}`)
