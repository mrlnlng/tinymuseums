// Furniture placement in the owner's room, on the test-hooks html5 build at 1920x1080, 390x844
// (dpr 3, touch) and 844x390 (dpr 3, touch):
//   - while a floor thing is carried, an exact soft cream-gold patch sits where it will stand over
//     empty floor, and turns dusty rose over a taken spot (no red ghost, no wobble, no blink);
//   - letting go on empty floor lands it exactly there (x on the pointer, depth at the pointer);
//   - letting go on a taken spot returns a drawer thing to the drawer and a room thing to where it
//     was: no sliding to the nearest free spot.
// A fake rooms API serves the hall fixture (scripts/fixture-hall.mjs) and one owner room with a round
// table and a plant on the floor.
// Usage: node scripts/lab-room-place.mjs [bundle-dir] [out-dir]   (default: dist/html5-hooks/TinyMuseums)
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-room-place')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const slugFor = (vp) => `r-place-${vp}`
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const PLACE = (id, kind, ref, zone, x, y) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }) })

// Two floor things at depth 0: the round table is the taken spot and the plant is where the table is
// carried to when we check that a moved thing goes back.
const table = { id: 'p-table', kind: 'prop', ref: 'round-table', zone: 'floor', x: 2.0, d: 0 }
const plant = { id: 'p-plant', kind: 'prop', ref: 'plant', zone: 'floor', x: 3.3, d: 0 }
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  table, plant,
]
// One draft per size, so a slow save from one viewport can never become the next viewport's room.
const state = { drafts: {}, versions: {} }
const draftOf = (slug) => (state.drafts[slug] ||= structuredClone(placements))
const versionOf = (slug) => state.versions[slug] || 1
const view = (slug) => ({ slug, theme: 'cozy', width: 14, ownerName: 'Lab Owner', open: true, canEdit: true, placements: structuredClone(draftOf(slug)) })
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
    if (!slug.startsWith('r-place-')) return json(res, 404, { error: 'not_found' })
    return json(res, 200, { ...JSON.parse(bootstrap()), room: view(slug) })
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/letters') return json(res, 200, {})
  // One floor thing left in the drawer: the chair.
  if (path === '/api/wallet') return json(res, 200, { balance: 500, items: ['prop:chair'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    const slug = rm[1]
    if (!slug.startsWith('r-place-')) return json(res, 404, { error: 'not_found' })
    const action = rm[2]
    if (!action && req.method === 'GET') return json(res, 200, { slug, theme: 'cozy', kind: 'personal', published: view(slug).placements, canEdit: true, open: true, draft: draftOf(slug), draftVersion: versionOf(slug) })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (action === 'open') return json(res, 200, { open: true })
    if (action === 'draft') {
      state.drafts[slug] = body.placements
      state.versions[slug] = versionOf(slug) + 1
      return json(res, 200, { ok: true, version: state.versions[slug] })
    }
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

const VIEW = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

let page, lines, cdp, mobile
async function open(vp, slug) {
  if (page) await page.context().close().catch(() => {})
  const v = VIEW[vp]
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, ...(v.hasTouch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, OWNER)
  if (v.hasTouch) {
    // The Defold turn card covers an upright coarse-pointer phone; this lab is about the room at
    // 390x844, so report a fine pointer while the browser still sends real touches.
    await ctx.addInitScript(() => {
      const real = window.matchMedia.bind(window)
      window.matchMedia = (q) => /pointer:\s*coarse/.test(q)
        ? { matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false } }
        : real(q)
    })
  }
  lines = []
  page = await ctx.newPage()
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push({ t, at: Date.now() }) })
  page.on('pageerror', (e) => lines.push({ t: 'pageerror ' + e, at: Date.now() }))
  mobile = Boolean(v.hasTouch)
  cdp = await ctx.newCDPSession(page)
  await page.goto(base, { waitUntil: 'load' })
}
const wait = async (re, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = [...lines].reverse().find((l) => re.test(l.t)); if (l) return l.t; await page.waitForTimeout(60) } return null }
const last = (re) => [...lines].reverse().find((l) => re.test(l.t))?.t ?? ''
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
const canvas = () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
async function down(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }] })
  else { await page.mouse.move(x, y); await page.mouse.down() }
}
async function move(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }] })
  else await page.mouse.move(x, y)
}
async function up() {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.mouse.up()
}
async function press(x, y, hold = 100) { await down(x, y); await page.waitForTimeout(hold); await up(); await frames(2); await page.waitForTimeout(250) }


const tiles = (tab = 'all') => last(new RegExp(`^TM_TILES ${tab} `)).split(' ').slice(2).filter((x) => x.includes('@')).map((part) => {
  const [kindref, at] = part.split('@'); const [kind, ref] = kindref.split(':'); const [x, y] = at.split(',').map(Number)
  return { kind, ref, x, y }
})
const props = () => last(/^TM_PROPS /).split(' ').slice(1).map((part) => {
  const m = part.match(/^([^:]+):(.*)@([\d.]+),([\d.]+)$/)
  return m && { id: m[1], ref: m[2], x: +m[3], y: +m[4] }
}).filter(Boolean)

// The room's world -> CSS scale (Camera.frustum_height) for a canvas of this shape.
const worldPerPx = (r) => r.h / Math.max(6.4, 3.6 / (r.w / r.h))
// Wait until a drawn thing stops moving (the drawer duck lifts the view over a few frames), so a
// target measured from its box is where the room is by the time the pointer gets there.
async function stable(id) {
  let prev = ''
  for (let i = 0; i < 40; i++) {
    const p = props().find((x) => x.id === id)
    const now = p ? `${p.x.toFixed(2)},${p.y.toFixed(2)}` : ''
    if (now && now === prev) return p
    prev = now
    await page.waitForTimeout(120)
  }
  return props().find((x) => x.id === id)
}
// Touch/mouse drag from a drawer tile into the room. `at` is a callback: it gets the live props after
// the drawer has ducked so the target is where the room is now, not where it was before the camera
// lifted.
async function carryFromDrawer(tile, at, shot) {
  const r = await canvas()
  const start = { x: r.x + tile.x, y: r.y + tile.y }
  await down(start.x, start.y); await frames(2); await page.waitForTimeout(80)
  // A short first move towards the room starts the carry (up for a bottom drawer, left for a side one).
  await move(start.x, start.y - 24); await frames(2); await page.waitForTimeout(250)
  // Keep the pointer in the room while the drawer ducks and the view lifts, then aim where it is now.
  await move(r.x + r.w * 0.5, r.y + r.h * 0.42); await frames(2)
  await page.waitForTimeout(700)
  await stable('p-table')
  const target = await at(await canvas())
  for (let i = 1; i <= 14; i++) {
    await move(r.x + r.w * 0.5 + (target.x - r.x - r.w * 0.5) * i / 14,
      r.y + r.h * 0.42 + (target.y - r.y - r.h * 0.42) * i / 14)
    await frames(1)
  }
  await page.waitForTimeout(350)
  if (shot) await page.screenshot({ path: join(out, shot) })
  return target
}

try {
  for (const vp of (process.env.ONLY ? [process.env.ONLY] : ['d1080', 'ph', 'landscape'])) {
    console.log(`\n-- ${vp}`)
    const slug = slugFor(vp)
    await open(vp, slug)
    if (!check(Boolean(await wait(/^TM_ROOM enter hall/, 40000)), 'the hall boots')) {
      console.log('     page: ' + lines.slice(-12).map((l) => l.t).join(' | '))
      await page.screenshot({ path: join(out, `failed-${vp}.png`) })
      continue
    }
    await page.evaluate((slug) => { window.__tmRoom = 'personal:' + slug }, slug)
    if (!check(Boolean(await wait(/^TM_ROOM enter personal/, 30000)), 'the owner room loads')) {
      console.log('     page: ' + lines.slice(-12).map((l) => l.t).join(' | '))
      await page.screenshot({ path: join(out, `failed-${vp}.png`) })
      continue
    }
    if (!check(Boolean(await wait(/^TM_DECOR idle decorate=/, 30000)), 'the room controls are up')) {
      console.log('     page: ' + lines.map((l) => l.t).filter((t) => /TM_ROOM|TM_DECOR|TM_PERSONAL|TM_PACK|TM_DRAWER|pageerror/.test(t)).slice(-20).join(' | '))
      await page.screenshot({ path: join(out, `failed-${vp}.png`) })
      continue
    }
    const r = await canvas()
    const em = /\bdecorate=([-\d.]+),([-\d.]+) ([\d.]+),([\d.]+)/.exec(last(/^TM_DECOR idle decorate=/))
    if (!check(Boolean(em), 'the Decorate button reports its box')) continue
    // Walk left to the door before decorating: on a phone the narrow view then keeps the bunny out
    // of the open floor where the lab places things (the camera bounds at the room's left end).
    await page.evaluate(() => document.querySelector('canvas').focus())
    await page.keyboard.down('ArrowLeft')
    await page.waitForTimeout(900)
    await page.keyboard.up('ArrowLeft')
    await page.waitForTimeout(600)
    await press(r.x + +em[1] + +em[3] / 2, r.y + +em[2] + +em[4] / 2)
    if (!check(Boolean(await wait(/^TM_DECOR edit /, 10000)), 'Decorate opens')) {
      console.log(`     tap ${(+em[1] + +em[3] / 2).toFixed(0)},${(+em[2] + +em[4] / 2).toFixed(0)} canvas ${r.x.toFixed(0)},${r.y.toFixed(0)} ${r.w.toFixed(0)}x${r.h.toFixed(0)}`)
      console.log('     page: ' + lines.map((l) => l.t).filter((t) => /TM_DECOR|TM_DRAWER|TM_SWITCH|TM_ROOM enter|pageerror/.test(t)).slice(-16).join(' | '))
      await page.screenshot({ path: join(out, `failed-${vp}.png`) })
      continue
    }
    // The drawer's first tab (the all list) already holds the chair; the phone tab row only makes
    // its first tab pressable in this branch, so the lab stays on it and does not test tab layout.
    await wait(/^TM_TILES all .*chair/, 8000)
    const tilesNow = tiles('all')
    const chairTile = tilesNow.find((t) => t.ref === 'chair')
    if (!check(Boolean(chairTile), `the chair is in the drawer (${tilesNow.map((t) => t.ref).join(' ')})`)) {
      console.log('     tiles: ' + lines.filter((l) => /TM_TILES|TM_DRAWER|TM_SWITCH/.test(l.t)).slice(-14).map((l) => l.t).join(' | '))
      continue
    }
    await page.waitForTimeout(1000)

    // 1. Carry the chair over empty floor, shoot the warm patch, then over the table for the rose.
    if (!check(Boolean(props().find((p) => p.id === 'p-table')), 'the room reports the table')) continue
    const validTarget = (rr) => {
      const tableBox = props().find((p) => p.id === 'p-table')
      const per = worldPerPx(rr)
      // The pointer is the feet line: table base, then 0.6 world units in front.
      return { x: rr.x + tableBox.x, y: rr.y + tableBox.y + (0.465 + 0.6) * per }
    }
    const takenTarget = (rr) => {
      const tableBox = props().find((p) => p.id === 'p-table')
      const per = worldPerPx(rr)
      return { x: rr.x + tableBox.x, y: rr.y + tableBox.y + 0.465 * per }
    }
    await carryFromDrawer(chairTile, validTarget, `highlight-empty-${vp}.png`)
    const freeSpot = last(/^TM_DECOR spot free floor /)
    check(Boolean(freeSpot), `the free spot draws its warm floor cue (${freeSpot ?? 'no cue'})`)
    // Move the pointer up onto the table's feet: the same footprint is now taken.
    const taken = takenTarget(r)
    for (let i = 1; i <= 10; i++) {
      const cur = validTarget(r)
      await move(cur.x + (taken.x - cur.x) * i / 10, cur.y + (taken.y - cur.y) * i / 10)
      await frames(1)
    }
    await page.waitForTimeout(200)
    const takenNow = takenTarget(r)
    await move(takenNow.x, takenNow.y); await frames(2)
    await page.waitForTimeout(250)
    await page.screenshot({ path: join(out, `highlight-taken-${vp}.png`) })
    const takenSpot = last(/^TM_DECOR spot taken floor /)
    check(Boolean(takenSpot), `the taken spot turns its cue dusty rose (${takenSpot ?? 'no cue'})`)
    await up(); await frames(2)
    const returned = await wait(/^TM_DECOR returned chair$/, 8000)
    check(Boolean(returned), 'dropping a drawer thing on a taken spot sends it back to the drawer')
    if (!returned) console.log('     decor: ' + lines.filter((l) => /TM_DECOR/.test(l.t)).slice(-8).map((l) => l.t).join(' | '))
    await page.waitForTimeout(900)
    check(draftOf(slug).every((p) => p.ref !== 'chair'), 'the returned chair is not left in the room')
    await page.screenshot({ path: join(out, `returned-${vp}.png`) })

    // 2. Carry it again to the empty spot; it lands exactly there (the old code slid it aside).
    await wait(/^TM_TILES all .*chair/, 8000)
    await page.waitForTimeout(500)
    const chairTile2 = tiles('all').find((t) => t.ref === 'chair')
    if (!check(Boolean(chairTile2), 'the returned chair is back in the drawer')) continue
    await carryFromDrawer(chairTile2, validTarget)
    await up(); await frames(2)
    const dropped = await wait(/^TM_DECOR drop chair floor /, 10000)
    check(Boolean(dropped), `a drawer thing dropped on empty floor lands (${dropped ?? 'no drop'})`)
    const dm = /^TM_DECOR drop chair floor ([-\d.]+) d=([-\d.]+) size=/.exec(dropped ?? '')
    check(Boolean(dm) && Math.abs(+dm[2] - 0.6) < 0.12, `it lands at the depth under the pointer (d=${dm?.[2] ?? '?'} ~ 0.6)`)
    await page.waitForTimeout(1200)
    const after = props()
    const tableBox = after.find((p) => p.id === 'p-table')
    const chairBox = after.find((p) => p.ref === 'chair')
    check(Boolean(chairBox) && Math.abs(chairBox.x - tableBox.x) <= 2,
      `it lands on the pointer's x, not slid aside (chair x ${chairBox?.x.toFixed(1)} ~ table x ${tableBox.x.toFixed(1)})`)
    const wantY = tableBox.y + (0.6 + (0.93 - 1.22 * (1 + 0.15 * 0.6 / 1.1)) / 2) * worldPerPx(r)
    check(Boolean(chairBox) && Math.abs(chairBox.y - wantY) <= 6,
      `it lands at the pointer's depth (chair y ${chairBox?.y.toFixed(1)} ~ ${wantY.toFixed(1)})`)
    await page.screenshot({ path: join(out, `dropped-${vp}.png`) })

    // 3. Pick the table up in the room and let go on the plant: it goes back to where it was.
    await page.waitForTimeout(900)
    const picked = props().find((p) => p.id === 'p-table')
    const plantNow = props().find((p) => p.id === 'p-plant')
    if (!check(Boolean(picked && plantNow), 'the room reports the table and the plant')) continue
    const rr = await canvas()
    await down(rr.x + picked.x, rr.y + picked.y); await frames(2)
    // Move towards the plant; the drawer stays open for a room item, so aim at the plant live.
    await move(rr.x + picked.x + (plantNow.x - picked.x) * 0.55, rr.y + picked.y + (plantNow.y - picked.y) * 0.55)
    await frames(2); await page.waitForTimeout(700)
    await stable('p-plant')
    const movedPicked = props().find((p) => p.id === 'p-table')
    const movedPlant = props().find((p) => p.id === 'p-plant')
    if (check(Boolean(movedPicked && movedPlant), 'the room still reports the table and the plant while carrying')) {
      const from = { x: rr.x + movedPicked.x, y: rr.y + movedPicked.y }
      const to = { x: rr.x + movedPlant.x, y: rr.y + movedPlant.y }
      for (let i = 1; i <= 12; i++) {
        await move(from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12)
        await frames(1)
      }
    }
    await page.waitForTimeout(350)
    await page.screenshot({ path: join(out, `move-taken-${vp}.png`) })
    await up(); await frames(2)
    const stay = await wait(/^TM_DECOR stay /, 4000)
    check(Boolean(stay), 'dropping a room thing on a taken spot keeps it where it was')
    await page.waitForTimeout(800)
    check(draftOf(slug).find((p) => p.id === 'p-table')?.x === table.x, 'the moved thing went back to its old spot')
    check(!last(/^TM_DECOR move p-table /), 'the room thing was not moved to a free spot')
    await page.screenshot({ path: join(out, `move-returned-${vp}.png`) })
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failed ? `\n${failed} FAIL` : '\nok')
if (failed) process.exitCode = 1
