// Gus lives in the owner's personal room. He wanders inside the floor and pauses while talking.
// Usage: node scripts/lab-room-npcs.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-npcs/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-room-npcs')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const WIDTH = 12
const minX = 0.6, maxX = WIDTH - 0.6
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const PLACE = (id, kind, ref, zone, x, y) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }) })
// Furniture places the staff can work at: a chair, a table, a mirror and a cubby.
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0), PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-window', 'prop', 'attic-window', 'wall', 6), PLACE('p-bulb', 'prop', 'bare-bulb', 'wall', 10),
  PLACE('p-chair', 'prop', 'chair', 'floor', 4), PLACE('p-table', 'prop', 'round-table', 'floor', 6),
  PLACE('p-mirror', 'prop', 'mirror', 'wall', 9), PLACE('p-cubby', 'prop', 'cubby', 'floor', 10),
]
const EMPTY_LETTERS = () => ({ version: 1, doc: { delivered: [], opened: [], completed: [], counters: {}, seen: {} } })
const state = { member: OWNER, open: true, draft: structuredClone(placements), version: 1, letters: EMPTY_LETTERS() }
const view = () => ({ slug: 'r-npcs', theme: 'cozy', width: WIDTH, ownerName: 'Lab Owner', open: true, canEdit: true, placements: structuredClone(state.draft) })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (slug !== 'r-npcs') return json(res, 404, { error: 'not_found' })
    return json(res, 200, { ...JSON.parse(bootstrap()), room: view() })
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: { letters: state.letters } })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/letters') { if (req.method === 'PUT') { const body = JSON.parse((await readBody(req)) || '{}'); if (body.doc) state.letters = { version: 1, doc: body.doc } } return json(res, 200, state.letters) }
  if (path === '/api/wallet') return json(res, 200, { balance: 500, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (rm[1] !== 'r-npcs') return json(res, 404, { error: 'not_found' })
    const action = rm[2]
    if (!action && req.method === 'GET') return json(res, 200, { slug: 'r-npcs', theme: 'cozy', kind: 'personal', published: view().placements, canEdit: true, open: true, draft: state.draft, draftVersion: state.version })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (action === 'open') return json(res, 200, { open: true })
    if (action === 'draft') { state.draft = body.placements; state.version += 1; return json(res, 200, { ok: true, version: state.version }) }
    if (action === 'publish') return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
  }
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(artist[1]); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  if (path === '/api/guestboard') return json(res, 200, guestNotes())
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  if (path.startsWith('/api/')) return json(res, 200, {})
  if (path.startsWith('/pieces/')) {
    for (const dir of pieceDirs) {
      try { const b = await readFile(join(dir, path.slice(8))); return res.writeHead(200, { 'content-type': 'image/png' }).end(b) } catch {}
    }
    return res.writeHead(404).end()
  }
  try { const b = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(b) } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const VIEWS = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  land: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

let page, lines, rect, errors
const mark = () => lines.length
const seen = (from, re) => lines.slice(from).some((l) => re.test(l.t))
const last = (from, re) => [...lines.slice(from)].reverse().find((l) => re.test(l.t))
async function wait(re, ms = 30000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = last(from, re)
    if (hit) return hit
    await page.waitForTimeout(80)
  }
  return null
}
async function open(vp) {
  if (page) await page.context().close().catch(() => {})
  const v = VIEWS[vp]
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, ...(v.hasTouch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, OWNER)
  lines = []; errors = []
  page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push({ t, at: Date.now() }) })
  await page.goto(base + '?room=r-npcs&tm=1', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  rect = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect()
    const layout = window.__tmLayout ?? { w: r.width, h: r.height }
    return { x: r.x, y: r.y, scaleX: r.width / layout.w, scaleY: r.height / layout.h }
  })
}
async function holdKey(key, ms) {
  await page.keyboard.down(key)
  await page.waitForTimeout(ms)
  await page.keyboard.up(key)
  await page.waitForTimeout(600)
}
async function tapCss(x, y) {
  const px = rect.x + x * rect.scaleX, py = rect.y + y * rect.scaleY
  if (VIEWS[page.viewportSize().width === 1920 ? 'd1080' : page.viewportSize().width === 390 ? 'ph' : 'land']?.hasTouch) await page.touchscreen.tap(px, py)
  else { await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
  await page.waitForTimeout(350)
}
const shot = (vp, name) => page.screenshot({ path: join(out, `${name}-${vp}.png`) })

function gusPositions(from) {
  return lines.slice(from).flatMap(({ t }) => {
    const m = /^TM_NPC staff bram ([-\d.]+) (?:walk|idle) /.exec(t)
    return m ? [Number(m[1])] : []
  })
}
async function tapGusMidWalk(vp) {
  const start = mark()
  const walk = await wait(/^TM_NPC staff bram [-\d.]+ walk walk/, 30000, start)
  if (!check(Boolean(walk), `${vp}: Gus walks during the sample`)) return false
  for (let attempt = 0; attempt < 5; attempt++) {
    const face = last(0, /^TM_NPC face bram /)
    if (!face) { await page.waitForTimeout(300); continue }
    const m = /^TM_NPC face bram ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(face.t)
    const from = mark()
    // The idle Decorate disc sits over the lower-right of a face on a wide stage; the face box's top
    // edge is above it and still inside the tap target.
    if (!m) continue
    const tapX = Number(m[1]), tapY = Number(m[2]) - Number(m[4]) * 0.2
    if (process.env.LAB_DEBUG) console.log('tap bram', face.t, 'rect', rect, 'at', tapX, tapY)
    await tapCss(tapX, tapY)
    const opened = await wait(/^TM_TALK (npcs?|face) bram/, 2500, from)
    if (process.env.LAB_DEBUG) console.log('talk after tap', opened?.t, lines.slice(from).slice(-8).map((l) => l.t).join(' | '))
    if (opened) return true
  }
  return false
}

for (const vp of (process.env.ONLY ? [process.env.ONLY] : Object.keys(VIEWS))) {
  console.log(`\n-- ${vp}`)
  await open(vp)
  check(Boolean(await wait(/^TM_PERSONAL /, 40000)), `${vp}: the owner's personal room loads`)
  await page.waitForTimeout(2800) // arrival iris
  const start = await wait(/^TM_NPC staff bram /, 20000)
  check(Boolean(start), `${vp}: the staff report positions`)
  if (!start) continue
  // Phones see part of the room: stand near the staff's end before the first picture.
  if (vp !== 'd1080') await holdKey('ArrowRight', vp === 'ph' ? 1900 : 1500)
  check(Boolean(await wait(/^TM_NPC shown bram/, 15000)), `${vp}: Gus appears in the personal room`)
  await page.waitForTimeout(1200)
  await shot(vp, 'moment-1')
  const from = mark()
  await page.waitForTimeout(20000)
  const positions = gusPositions(from)
  check(positions.length >= 30, `${vp}: sampled Gus over 20 s (${positions.length} frames)`)
  check(!seen(0, /^TM_NPC (?:staff|shown) bun\b/), `${vp}: Ochre stays at the Gift shop`)
  check(positions.every((x) => x >= minX - 1e-6 && x <= maxX + 1e-6), `${vp}: Gus stays inside the floor`)
  const range = positions.length ? Math.max(...positions) - Math.min(...positions) : 0
  check(range > 0.2, `${vp}: Gus wanders (${range.toFixed(2)} units)`)
  await shot(vp, 'moment-2')
  if (vp === 'd1080') {
    const talking = await tapGusMidWalk(vp)
    check(talking, `${vp}: a tap on Gus mid-walk opens his talk`)
    if (talking) {
      const talkFrom = mark()
      await page.waitForTimeout(2400)
      const held = gusPositions(talkFrom)
      const spread = held.length ? Math.max(...held) - Math.min(...held) : Infinity
      check(held.length >= 3 && spread < 0.01, `${vp}: Gus holds still while his talk is open (${held.length} samples, ${spread.toFixed(3)} spread)`)
      check(seen(talkFrom, /^TM_NPC staff bram [-\d.]+ idle \w+/), `${vp}: Gus stands idle while talking`)
      await shot(vp, 'gus-talk')
    }
  }
  check(errors.length === 0, `${vp}: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
}
await browser.close()
server.close()
console.log(failed ? `\n${failed} FAIL` : '\nok')
if (failed) process.exitCode = 1
