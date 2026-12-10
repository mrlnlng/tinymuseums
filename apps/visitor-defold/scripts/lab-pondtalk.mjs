// The pond talk pass: Marlow's paged card (with the pond rules and the bait-shop ending), the
// noticeboard's "Catch of the day", and Wade's hall bubble by the pond door, at the four review sizes.
// Test-hooks build only; the screenshots are the evidence the checks name.
// Usage: bash .omc/gate/gate.sh node scripts/lab-pondtalk.mjs <bundle-dir> <out-dir>
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-pondtalk')
await mkdir(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
let state = FIX.state()

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') {
      const body = JSON.parse(bootstrap())
      return json(res, 200, { ...body, pond: { doors: [{ id: 'hall', x: -5.6, to: 'hall', style: 'forest', scale: 1 }] } })
    }
    if (path === '/api/hall') {
      const body = hallPage(req.url)
      return res.writeHead(body ? 200 : 400, { 'content-type': 'application/json' }).end(body ?? '{"error":"bad_request"}')
    }
    if (path === '/api/pond/special') return json(res, 200, FIX.special)
    if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
    if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(new URL(req.url, 'http://x').searchParams.get('board'), 'week', false))
    if (path === '/api/pond/state') return json(res, 200, state)
    if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
    if (path === '/api/pond/dex') return json(res, 200, FIX.dex)
    if (path === '/api/me') return json(res, 200, { member: null })
    if (path === '/api/wallet') return json(res, 200, { balance: 5, items: [], bait: {}, today: {} })
    if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
    if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
    if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
    if (path.startsWith('/pieces/')) {
      const file = pieceFile(path)
      if (file) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    }
    if (path.startsWith('/api/')) return json(res, 404, {})
    let file = join(root, path)
    if (!existsSync(file) && path.startsWith('/assets/')) file = join(app, '../web/public', path)
    return res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })

const SIZES = {
  '828x309': { viewport: { width: 828, height: 309 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true },
  '757x283': { viewport: { width: 757, height: 283 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true },
  '1024x768': { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1 },
  '1366x768': { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
}

let failed = 0, passed = 0
const check = (ok, what) => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`) }

async function open(size, opt) {
  const ctx = await browser.newContext(opt)
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => lines.push('PAGEERROR ' + String(e)))
  const wait = async (test, ms = 45000, from = 0) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.slice(from).find((l) => (typeof test === 'string' ? l.startsWith(test) : test.test(l)))
      if (hit || Date.now() > end) return hit
      await page.waitForTimeout(80)
    }
  }
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait('TM_ROOM enter hall', 60000)
  return { ctx, page, lines, wait, size, shot: (n) => page.screenshot({ path: join(out, `${n}-${size}.png`), scale: 'css' }) }
}

for (const [size, opt] of Object.entries(SIZES)) {
  if (process.env.ONLY && process.env.ONLY !== size) continue
  const P = await open(size, opt)
  const { page, wait } = P
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(!!(await wait('TM_POND loaded', 60000)), `${size}: the pond loads`)
  await page.waitForTimeout(1200)

  // Marlow's card: the first page streams, then Next finishes and turns it, and the last page offers
  // the bait shop and a close.
  await page.evaluate(() => { window.__tmPond = 'marlow' })
  check(!!(await wait('TM_PANEL show marlow', 20000)), `${size}: tapping Marlow opens his card`)
  await page.waitForTimeout(250)
  await P.shot('marlow-streaming')
  const pageOne = P.lines.length
  await page.evaluate(() => { window.__tmPanel = 'marlow_next' })
  check(!!(await wait(/^TM_PANEL marlow complete page=1\/3 tap/, 4000, pageOne)), `${size}: Next completes the streaming page`)
  await page.evaluate(() => { window.__tmPanel = 'marlow_next' })
  check(!!(await wait(/^TM_PANEL marlow page=2\/3/, 5000, pageOne)), `${size}: the card turns to page 2`)
  await page.waitForTimeout(250)
  await page.evaluate(() => { window.__tmPanel = 'marlow_next' })
  await wait(/^TM_PANEL marlow complete page=2\/3 tap/, 4000)
  await page.evaluate(() => { window.__tmPanel = 'marlow_next' })
  check(!!(await wait(/^TM_PANEL marlow page=3\/3/, 5000)), `${size}: the last page`)
  await page.evaluate(() => { window.__tmPanel = 'marlow_next' })
  await wait(/^TM_PANEL marlow complete page=3\/3 tap/, 5000)
  await page.waitForTimeout(300)
  await P.shot('marlow-last')
  await page.evaluate(() => { window.__tmPanel = 'marlow_shop' })
  check(!!(await wait('TM_PANEL show fishmonger', 8000)), `${size}: the last page's Bait shop opens the shop`)
  await page.waitForTimeout(700)
  await P.shot('marlow-shop')
  let mark = P.lines.length
  await page.evaluate(() => { window.__tmPanel = 'close' })
  await wait('TM_PANEL closed', 4000, mark)
  await page.waitForTimeout(500)

  // On a computer the canvas is the whole page, so the game's own Marlow box can be tapped: the
  // card must open from the character, not only from the test hook.
  if (!opt.hasTouch) {
    const mb = await wait(/TM_POND marlow box /, 5000)
    if (mb) {
      const q = mb.split(' ')
      const x = Number(q[3]), y = Number(q[4]), w = Number(q[5]), h = Number(q[6])
      const r = await page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.x, y: c.y } })
      const from = P.lines.length
      await page.mouse.move(r.x + x + w / 2, r.y + y + h / 2)
      await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up()
      check(!!(await wait('TM_PANEL show marlow', 8000, from)), `${size}: tapping Marlow himself opens the card`)
      mark = P.lines.length
      await page.evaluate(() => { window.__tmPanel = 'marlow_close' })
      await wait('TM_PANEL closed', 4000, mark)
      await page.waitForTimeout(400)
    }
  }

  // The noticeboard's two lines.
  const beforeNotice = P.lines.length
  await page.evaluate(() => { window.__tmPond = 'open bounties' })
  const notice = await wait('TM_PANEL show rules', 10000)
  check(!!notice, `${size}: the noticeboard opens`)
  if (!notice) console.log(P.lines.slice(beforeNotice).join('\n'))
  await page.waitForTimeout(700)
  await P.shot('noticeboard')
  mark = P.lines.length
  // The notice sign has no X: tapping the scrim closes it (the sign's own "close" is the scrim hit).
  await page.evaluate(() => { window.__tmPanel = 'scrim' })
  await wait('TM_PANEL closed', 4000, mark)
  await page.waitForTimeout(500)

  // The prop itself, from beside it: its new painted title and fish art must read without the panel.
  await page.evaluate(() => { window.__tmPond = 'place -1.8,0.43' })
  await page.waitForTimeout(1200)
  await P.shot('notice-prop')

  // Wade by the hall's pond door.
  await page.evaluate(() => { window.__tmRoom = 'hall' })
  check(!!(await wait('TM_ROOM enter hall', 60000)), `${size}: the hall loads again`)
  await page.waitForTimeout(1200)
  await page.evaluate(() => { window.__tmHook = 'goto:16.35' })
  const bubble = await wait('TM_GUIDE bubble moss', 12000)
  check(!!bubble, `${size}: Wade greets by the pond door`)
  const box = await wait(/^TM_GUIDE bubblebox /, 4000)
  check(!!box, `${size}: his speech bubble is drawn`)
  await page.waitForTimeout(500)
  await P.shot('hall-wade')
  if (box) {
    const parts = box.split(' ')
    const gx = Number(parts[7]), gy = Number(parts[8])
    // The bubblebox is in ui_live layout px; the shell's own toCss maps the GUI centre to the
    // canvas's page CSS point, which is the point a real tap has to land on.
    const r = await page.evaluate(([x, y]) => {
      const s = window.__tmScreen, c = document.querySelector('canvas').getBoundingClientRect()
      const [cx, cy] = s.toCss(x, y)
      return { x: c.x + cx, y: c.y + cy }
    }, [gx, gy])
    const from = P.lines.length
    if (opt.hasTouch) {
      await page.touchscreen.tap(r.x, r.y)
    } else {
      await page.mouse.move(r.x, r.y)
      await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up()
    }
    const went = await wait(/TM_DOOR pond enter|TM_PASSAGE approach pond/, 8000, from)
    check(!!went, `${size}: tapping the bubble goes through to the pond`)
    if (!went) console.log(P.lines.slice(from).join('\n'))
  }
  await P.ctx.close()
}

await browser.close()
server.close()
console.log(`\n${passed} passed, ${failed} failed — screenshots in ${out}`)
process.exit(failed ? 1 : 0)
