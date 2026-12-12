// Plays The Odyssey Dash in an HTML5 bundle and screenshots each screen. It reaches the computer exactly as
// tools/lab-minigames.mjs does (the fixture hall, upright 390x844), opens the app from the desktop, then turns
// the viewport sideways (the game is landscape-only) and plays: the beach, the intro, the run, a lane swipe,
// game over and the finish, at each size in ODYSSEY_SIZES (default: the sideways phones, a tablet, a desktop). Usage: node tools/lab-odyssey.mjs [bundle-dir] [out-dir]
//
// (Header of the lab it was made from:) Plays the Defold mini-games in an HTML5 bundle at 390x844 (DPR 3) and screenshots each screen, for
// comparing with tools/measure-web-games.mjs. The hall is the bundled fixture (scripts/fixture-hall.mjs);
// round's media URLs made same-origin and a JPEG named beside each WebP, as this branch's server does.
// Walks right to the guest board's computer and taps it, then drives the games through the hit boxes the
// GUI logs (TM_MG). Usage: node tools/lab-minigames.mjs [bundle-dir] [out-dir] [web-base]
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
let last = null // the newest TM_MG: { view, phase, hits }
let ody = null // the newest TM_ODYSSEY_HITS: { phase, hits }
page.on('console', (m) => {
  const t = m.text()
  if (/ERROR/.test(t)) console.log(t)
  if (!t.startsWith('TM_')) return
  lines.push(t)
  if (t.startsWith('TM_MG ')) {
    const [, view, phase, ...rest] = t.split(' ')
    const hits = {}
    for (const part of rest.join(' ').split(' ')) {
      const i = part.lastIndexOf(':')
      if (i > 0) hits[part.slice(0, i)] = part.slice(i + 1).split(',').map(Number)
    }
    last = { view, phase, hits }
  }
  if (t.startsWith('TM_ODYSSEY_HITS ')) {
    const [, phase, ...rest] = t.split(' ')
    const hits = {}
    for (const part of rest) { const k = part.lastIndexOf(':'); if (k > 0) hits[part.slice(0, k)] = part.slice(k + 1).split(',').map(Number) }
    ody = { phase, hits }
  }
  if (!t.startsWith('TM_MG') && !t.startsWith('TM_ART')) console.log(t)
})
page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
const wait = (ms) => page.waitForTimeout(ms)
const until = async (fn, what, ms = 20000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return; await wait(100) }
  await shot('timeout').catch(() => {})
  throw new Error(`timed out waiting for ${what}; last ${JSON.stringify(last && { view: last.view, phase: last.phase })}`)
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
const tapHit = async (label) => {
  const box = last?.hits[label] ?? Object.entries(last?.hits ?? {}).find(([k]) => k.startsWith(label))?.[1]
  if (!box) throw new Error(`no ${label} in ${last && Object.keys(last.hits)}`)
  await press(box[0] + box[2] / 2, box[1] + box[3] / 2)
}
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })

await page.goto(base)
await until(() => lines.some((l) => l.startsWith('TM_RIG ready')), 'the hall', 120000)
await wait(1500)

// The loader's test hook opens the computer's desktop (2), then the game (1), without walking the hall.
await wait(1500)
// A first press on the hall, as a visitor makes long before the desktop: the sound only starts after one.
await page.mouse.click(20, 20)
await wait(300)
await page.evaluate(() => { window.__tmOdyssey = 2 })
await until(() => last?.view === 'desktop', 'the desktop')
await wait(700)
await shot('desktop')
const SIZES = process.env.ODYSSEY_SIZES ? process.env.ODYSSEY_SIZES.split(',') : ['844x390', '757x283', '828x309', '1024x768', '1920x1080']
const seen = (needle) => lines.some((l) => l.includes(needle))
const tapOdy = async (label) => {
  // (the page's own screen size is the newest TM_MG screen line)
  const b = ody?.hits[label]
  if (!b) throw new Error(`no ${label} in ${ody && Object.keys(ody.hits)}`)
  // The hit boxes are in the canvas's CSS px; a sideways phone's page insets the canvas.
  // and shrinks the 1024x576 stage the game lays out for (TM_MG screen) into it.
  const c = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width } })
  const k = c.w / Number(last.phase.split('x')[0])
  await press(c.x + (b[0] + b[2] / 2) * k, c.y + (b[1] + b[3] / 2) * k)
}
// Open the app while the phone is still upright: the page's turn card must stand in front of it.
await tapHit('odyssey')
await until(() => seen('TM_ODYSSEY open'), 'the Odyssey Dash opening')
await wait(900); await shot('upright-turn-card')

for (const size of SIZES) {
  const [w, h] = size.split('x').map(Number)
  await page.setViewportSize({ width: w, height: h })
  await wait(1200)
  const tag = size
  await shot(`${tag}-1-beach`)
  await tapOdy('start')
  await until(() => seen('TM_ODYSSEY intro'), 'the intro')
  for (const [i, ms] of [350, 500, 600, 500, 500].entries()) { await wait(ms); await shot(`${tag}-2-intro-${i}`) }
  await until(() => seen('TM_ODYSSEY run'), 'the run', 8000)
  await wait(1500); await shot(`${tag}-3-run`)
  await page.keyboard.press('ArrowUp'); await wait(600); await shot(`${tag}-4-back-lane`)
  await page.keyboard.press('ArrowDown'); await wait(250); await page.keyboard.press('ArrowDown'); await wait(700); await shot(`${tag}-5-front-lane`)
  // Sail on a while (the screenshots catch whatever is on the water), then jump to each result card.
  for (let i = 0; i < 3; i++) { await wait(2200); await page.keyboard.press(i % 2 ? 'ArrowDown' : 'ArrowUp'); await shot(`${tag}-6-sailing-${i}`) }
  await page.evaluate(() => { window.__tmOdyssey = 3 })
  await until(() => seen('TM_ODYSSEY game_over'), 'game over', 8000)
  await wait(900); await shot(`${tag}-7-game-over`)
  await tapOdy('retry')
  await wait(2200); await shot(`${tag}-8-retry`)
  await page.evaluate(() => { window.__tmOdyssey = 4 })
  await until(() => seen('TM_ODYSSEY finish'), 'the finish', 8000)
  await wait(900); await shot(`${tag}-9-finish`)
  await tapOdy('home')
  await wait(900); await shot(`${tag}-10-home-again`)
}
await page.keyboard.press('Escape')
await wait(900)
await browser.close()
server.close()
console.log(`screenshots in ${out}`)
