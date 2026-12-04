// Hall window-cost lab (perf handoff, Line E): counts what the hall recomputes each frame with the
// hooks-gated `cost?` command (TM_HALL_COST), idle and walking, at desktop 1366x768 and a sideways
// phone 844x390 DPR 3 with touch. Serves a bundle and the fixture API like scripts/smoke-html5.mjs;
// HALL_SLOTS=N in scripts/fixture-hall.mjs makes the hall long enough that pages arrive while walking.
//
// Usage: HALL_SLOTS=120 node scripts/lab-hall-cost.mjs [bundle-dir] [out-dir] [label]
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-hall-cost')
const label = process.argv[4] ?? 'run'
if (process.env.DEBUG) console.log('bundle=', JSON.stringify(bundle), 'cwd=', process.cwd())
const IDLE_MS = Number(process.env.IDLE_MS ?? 5000)
const WALK_MS = Number(process.env.WALK_MS ?? 4000)
mkdirSync(out, { recursive: true })

const SHAPES = {
  desktop: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml' }

function startCentre(w, h) {
  if (w > h) {
    const u = Math.min(w / 100, h / 56.25), cx = w / 2 - 1.75 * u
    let sx = cx - 8.6 * u, sy = h / 2 - 17.4 * u + 17.673 * u, sw = 17.2 * u, sh = 4.64 * u
    if (h < 520) { const f = 1.38, scx = sx + sw / 2, scy = sy + sh / 2; sw *= f; sh *= f; sx = scx - sw / 2; sy = scy - sh / 2 }
    return { x: sx + sw / 2, y: sy + sh / 2 }
  }
  const k = Math.min(w / 390, h / 844), ox = (w - 390 * k) / 2
  return { x: ox + (111.2 + 167.7 / 2) * k, y: (415.6 + 44.8 / 2) * k }
}

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"member":null}')
    if (path === '/api/me/slots') return res.writeHead(409).end()
    if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
    if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
    if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
    if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
    if (path === '/api/wallet') return res.writeHead(401).end()
    if (path === '/api/wallet/claim') return res.writeHead(401, { 'content-type': 'application/json' }).end('{"granted":0,"balance":0}')
    const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
    if (artist) {
      const body = artistPieces(decodeURIComponent(artist[1]))
      return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
    }
    if (path === '/api/hall') {
      const body = hallPage(req.url)
      return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
    }
    if (path === '/museum' && req.headers.rsc) {
      const doors = JSON.parse(await readFile(join(app, 'assets/hall-pages/epoch-33/doors.json'), 'utf8')).map((d) => ({ ...d, room: 'hall' }))
      return res.writeHead(200, { 'content-type': 'text/x-component' }).end(`1:{"doors":${JSON.stringify(doors)}}`)
    }
    if (path.startsWith('/pieces/')) {
      const file = pieceFile(path)
      if (!file) return res.writeHead(404).end()
      return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    }
    const file = join(bundle, path)
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch (e) { if (process.env.DEBUG) console.log('SERVER 404', path, String(e)); res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseCost(text) {
  const m = /^TM_HALL_COST (.*)$/.exec(text)
  if (!m) return null
  const o = {}
  for (const kv of m[1].split(/\s+/)) { const [k, v] = kv.split('='); if (k) o[k] = Number(v) }
  return o
}

async function trial(shapeName) {
  const shape = SHAPES[shapeName]
  const ctx = await browser.newContext({ ...shape })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); if (/^TM_/.test(t)) lines.push({ at: Date.now(), text: t }) })
  page.on('pageerror', (e) => errors.push(String(e)))
  if (process.env.DEBUG) {
    page.on('console', (m) => console.log('console:', m.text()))
    page.on('pageerror', (e) => console.log('pageerror:', String(e)))
    page.on('requestfailed', (r) => console.log('reqfail:', r.url(), r.failure()?.errorText))
    page.on('response', (r) => { if (r.status() >= 400) console.log('status', r.status(), r.url()) })
  }
  const waitFor = async (re, ms = 60000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const f = lines.find((l) => re.test(l.text)); if (f) return f; await sleep(50) }
    return null
  }
  const start = startCentre(shape.viewport.width, shape.viewport.height)
  const touch = shape.hasTouch
  const down = (x, y) => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] }) : page.mouse.move(x, y).then(() => page.mouse.down())
  const move = (x, y) => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] }) : page.mouse.move(x, y)
  const up = () => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up()
  const nextFrame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))

  await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 120000 })
  // A hooks build opens the hall from the address (main/rooms.script); a release bundle opens the
  // landing page first. Support both so the same lab can count either.
  let intro = await waitFor(/^TM_INTRO done$/, 20000)
  if (!intro && (await waitFor(/^TM_LANDING open/, 15000))) {
    await sleep(800)
    for (let i = 0; i < 3 && !intro; i++) {
      await down(start.x, start.y); await nextFrame(); await nextFrame(); await up()
      if (await waitFor(/^TM_LANDING start/, 5000)) intro = await waitFor(/^TM_INTRO done$/, 60000)
      else await sleep(400)
    }
  } else if (!intro) {
    intro = await waitFor(/^TM_INTRO done$/, 40000)
  }
  if (!intro) throw new Error('hall intro never done: ' + lines.slice(-6).map((l) => l.text).join(' | '))
  await waitFor(/^TM_PAGE 0 /, 10000)
  await sleep(400) // the first slice's art may still be arriving: it must land while the camera is still

  async function cost() {
    const before = lines.length
    await page.evaluate(() => { window.__tmHook = 'cost?' })
    const end = Date.now() + 5000
    while (Date.now() < end) {
      const f = lines.slice(before).find((l) => /^TM_HALL_COST /.test(l.text))
      if (f) return parseCost(f.text)
      await sleep(20)
    }
    throw new Error('no TM_HALL_COST')
  }

  // Idle: no input at all; count art arrivals inside the window as well.
  const idleArtFrom = lines.length
  const initialArt = lines.slice(0, idleArtFrom).filter((l) => /^TM_ART /.test(l.text)).length
  await cost() // reset
  const idleStart = Date.now()
  await sleep(IDLE_MS)
  const idle = await cost()
  const idleSeconds = (Date.now() - idleStart) / 1000
  const idleArt = lines.slice(idleArtFrom).filter((l) => /^TM_ART /.test(l.text)).length
  const idlePages = lines.slice(idleArtFrom).filter((l) => /^TM_PAGE /.test(l.text)).length

  // Walking: hold right (desktop) or drag left (touch) for WALK_MS.
  await cost() // reset
  const walkStart = Date.now()
  if (touch) {
    const cx = shape.viewport.width / 2, cy = shape.viewport.height / 2
    let x = Math.round(cx * 1.6)
    const until = Date.now() + WALK_MS
    while (Date.now() < until) {
      await down(x, cy)
      for (let i = 0; i < 10 && Date.now() < until; i++) { x -= 20; await nextFrame(); await move(x, cy) }
      await up()
      await nextFrame()
      x = Math.round(cx * 1.6)
    }
  } else {
    await page.keyboard.down('ArrowRight')
    await sleep(WALK_MS)
    await page.keyboard.up('ArrowRight')
  }
  const walk = await cost()
  const walkSeconds = (Date.now() - walkStart) / 1000
  const walkPages = lines.filter((l) => /^TM_PAGE /.test(l.text)).length
  const pages = lines.filter((l) => /^TM_PAGE /.test(l.text)).map((l) => l.text)
  const summary = { label, shape: shapeName, idle, idleSeconds, initialArt, idleArt, idlePages, walk, walkSeconds, walkPages, pages, errors }
  const file = join(out, `${label}-${shapeName}-${Date.now()}.json`)
  await writeFile(file, JSON.stringify({ ...summary, console: lines }))
  await ctx.close()
  return { summary, file }
}

const results = []
for (const shape of Object.keys(SHAPES)) {
  process.stdout.write(`${label} ${shape} ... `)
  try {
    const { summary, file } = await trial(shape)
    results.push(summary)
    const per = (c, s) => (c / s).toFixed(1)
    console.log(`idle ${summary.idleSeconds.toFixed(1)}s scans ${per(summary.idle.scans, summary.idleSeconds)}/s sorts ${per(summary.idle.sorts, summary.idleSeconds)}/s rebuilds ${per(summary.idle.rebuilds, summary.idleSeconds)}/s focus ${per(summary.idle.focus, summary.idleSeconds)}/s a11y ${per(summary.idle.a11y, summary.idleSeconds)}/s backdrop ${per(summary.idle.backdrop, summary.idleSeconds)}/s garland ${per(summary.idle.garland, summary.idleSeconds)}/s art ${summary.initialArt}+${summary.idleArt} | walk ${summary.walkSeconds.toFixed(1)}s scans ${per(summary.walk.scans, summary.walkSeconds)}/s sorts ${per(summary.walk.sorts, summary.walkSeconds)}/s rebuilds ${per(summary.walk.rebuilds, summary.walkSeconds)}/s pages ${summary.walkPages} | ${file}`)
  } catch (e) {
    console.log('FAIL ' + e.message)
    results.push({ shape, error: String(e) })
  }
}
await browser.close()
server.close()
console.log(JSON.stringify(results))
