// The sprite-pool lab for personal rooms: a fake API serves two owner rooms, one the size of the room in
// parity-audit-2 (24 placements, peach stripes) and one at the server's maximum (50 placements: 40 things,
// 2 finishes and 8 messes). It loads each over ?room=, opens Decorate > Shop, tries a wallpaper, waits for
// the redraw, presses Done, then tries another. A test-only TM_ROOM draw line from room.script counts the
// items that actually got a live sprite, so a full 512-sprite buffer cannot pass as a drawn room.
// Usage: node scripts/lab-room-pool.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? process.env.ROOM_POOL_BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/parity-fix-2/R')
mkdirSync(out, { recursive: true })
const W = 390, H = 844
const OWNER = '11111111-1111-4111-8111-111111111111'

// A starter wallet, not everything: the shop only shows the things the member does not own, so a full
// catalogue would leave the Shop tab empty and there would be no wallpaper to try on.
const owned = ['prop:mug', 'prop:plant', 'prop:chair', 'prop:round-table', 'finish:wallpaper-cream',
  'finish:baseboard-tall', 'room:closet', 'room:storeroom']
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const place = (id, kind, ref, zone, x, y, flip) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }), ...(flip ? { flip: true } : {}) })

const WALL_PROPS = ['mirror', 'painting', 'portrait-bunny', 'portrait-jiji', 'portrait-otter', 'portrait-wink', 'shelf', 'window',
  'wall-hooks', 'wall-shelf', 'gold-frame', 'pressed-fern', 'midnight-study', 'hanger', 'bare-bulb', 'attic-window']
const FLOOR_PROPS = ['cubby', 'round-table', 'side-table', 'chair', 'armchair', 'rug', 'patchwork-mat', 'gallery-runner',
  'moonwake-rug', 'lily-stitch-rug', 'studio-stripe-carpet', 'faded-floral-carpet', 'carpet', 'plant', 'mug', 'tulip-vase',
  'reading-lamp', 'sketchbooks', 'ammonite-display', 'opening-night-invite', 'paint-stained-palette', 'storeroom-letter',
  'cabinet', 'cat', 'broom', 'pillow-blue', 'pillow-red', 'column', 'jewelry-box', 'perfume']
const WALL_MESSES = ['cobweb', 'stain', 'peeling-paper', 'boards']
const FLOOR_MESSES = ['dust', 'old-canvases', 'old-paint']

// placements: 2 finishes + 40 props + 8 messes at most, exactly the server's cozy maxPlacements (50).
function makeRoom(slug, wallpaper, props, messes) {
  const placements = [
    place('finish-wallpaper', 'finish', wallpaper, 'wallpaper', 0),
    place('finish-baseboard', 'finish', 'baseboard-tall', 'baseboard', 0),
  ]
  let wall = 0, floor = 0
  for (let i = 0; i < props; i++) {
    const useWall = i % 8 < 3 && wall < WALL_PROPS.length || floor >= FLOOR_PROPS.length
    if (useWall) {
      const ref = WALL_PROPS[wall++]
      placements.push(place('p-' + ref, 'prop', ref, 'wall', 1.2 + (wall - 1) * 1.05, 1.1 + (wall % 3) * 0.45))
    } else {
      const ref = FLOOR_PROPS[floor++]
      placements.push(place('p-' + ref, 'prop', ref, 'floor', 0.8 + (floor - 1) * 0.78))
    }
  }
  const ordinary = messes >= 8 ? messes - 2 : messes
  for (let i = 0; i < ordinary; i++) {
    if (i < WALL_MESSES.length && i < ordinary - FLOOR_MESSES.length) {
      const ref = WALL_MESSES[i]
      placements.push(place('m-' + ref, 'mess', ref, 'wall', 1.6 + i * 1.9, 2.2))
    } else {
      const ref = FLOOR_MESSES[Math.max(0, i - WALL_MESSES.length) % FLOOR_MESSES.length]
      placements.push(place('m-' + ref + '-' + i, 'mess', ref, 'floor', 1.4 + (i - WALL_MESSES.length) * 2.3))
    }
  }
  if (messes >= 8) {
    placements.push(place('m-wall-wear', 'mess', 'wall-wear', 'wall', 10, 1))
    placements.push(place('m-floor-wear', 'mess', 'floor-wear', 'floor', 10))
  }
  return { slug, theme: 'cozy', kind: 'personal', placements, ownerName: 'Pool Owner', open: true, canEdit: false, width: 20 }
}

const rooms = {
  'r-pool24': makeRoom('r-pool24', 'wallpaper-peach-stripes', 18, 4),
  // The max room starts on plaster, the paper with the most tiles (66 around the camera), so loading
  // and redrawing it is the sprite-buffer worst case, not only the largest placement count.
  'r-pool50': makeRoom('r-pool50', 'wallpaper-plaster', 40, 8),
}
const state = { member: OWNER, rooms: {}, writes: [], lines: [] }
for (const [key, view] of Object.entries(rooms)) {
  state.rooms[view.slug] = { view: structuredClone(view), owner: OWNER, draft: structuredClone(view.placements), version: 1 }
}

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const me = state.member
  const editor = (room) => room && room.owner && room.owner === me && req.headers['x-tm-member'] === me
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    const room = state.rooms[slug]
    if (!room || (!room.view.open && room.owner !== me)) return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: { ...room.view, placements: room.view.placements, open: room.view.open, canEdit: room.owner === me } })
  }
  if (path === '/api/me') return json(res, 200, { member: me ? { id: me, email: 'owner@example.test' } : null })
  if (path === '/api/me/slots') return me && req.headers['x-tm-member'] === me ? json(res, 200, { slots: {} }) : res.writeHead(409).end()
  if (path === '/api/wallet') return me ? json(res, 200, { balance: 9999, items: owned, bait: {}, today: { coin: 0, games: 0, note: 0 } }) : json(res, 401, { error: 'signed_out' })
  if (path === '/api/wallet/buy' && req.method === 'POST') return json(res, 200, { balance: 9999, items: owned, bait: {} })
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-pool50' })
  const m = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (m) {
    const room = state.rooms[m[1]]
    const action = m[2]
    if (!action && req.method === 'GET') {
      if (!room || (!room.view.open && room.owner !== me)) return json(res, 404, { error: 'not_found' })
      const canEdit = room.owner === me
      return json(res, 200, { slug: m[1], theme: 'cozy', kind: 'personal', published: room.view.placements, canEdit, open: room.view.open,
        ...(canEdit ? { draft: room.draft, draftVersion: room.version } : {}) })
    }
    if (!editor(room)) return json(res, room ? 403 : 404, { error: room ? 'forbidden' : 'not_found' })
    if (req.method !== (action === 'draft' ? 'PUT' : 'POST')) return res.writeHead(405).end()
    const body = JSON.parse((await readBody(req)) || '{}')
    state.writes.push({ action, body })
    if (action === 'open') { room.view.open = body.open === true; return json(res, 200, { open: room.view.open }) }
    if (action === 'draft') {
      if (body.version !== room.version) return json(res, 409, { error: 'conflict', version: room.version, draft: room.draft })
      room.draft = body.placements; room.version += 1
      return json(res, 200, { ok: true, version: room.version })
    }
    if (action === 'publish') {
      if (body.version !== undefined && body.version !== room.version) return json(res, 409, { error: 'conflict' })
      room.view.placements = structuredClone(room.draft)
      return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
    }
  }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    try {
      const body = await readFile(join(app, 'assets', path.slice(1)))
      return res.writeHead(200, { 'content-type': 'image/png' }).end(body)
    } catch { return res.writeHead(404).end() }
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let page, lines = [], all = [], pageErrors = [], allPageErrors = [], failed = 0, mark = 0
const POOL_ERROR = /Sprite could not be created|buffer is full|collection\.max_instances|Gameobject buffer is full|could not find component 'sprite'/i
function check(ok, line) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  if (!ok) { failed++; console.log('     seen: ' + lines.slice(-8).join(' | ')) }
  return ok
}
async function open(query = '', viewport = { width: W, height: H }, dpr = 3) {
  if (page) await page.close()
  page = await browser.newPage({ viewport, deviceScaleFactor: dpr })
  lines = []; all = []; pageErrors = []; mark = 0
  const seen = (text) => { pageErrors.push(text); allPageErrors.push(text) }
  page.on('pageerror', (e) => { seen(String(e)); if (process.env.LAB_DEBUG) console.log('PAGEERROR ' + String(e)) })
  page.on('console', (msg) => {
    const text = msg.text().trim()
    if (process.env.LAB_DEBUG) console.log('BROWSER ' + text)
    if (text.startsWith('TM_')) { lines.push(text); all.push(text) }
    if (POOL_ERROR.test(text)) { seen(text); if (process.env.LAB_DEBUG) console.log('POOL ' + text) }
    else if (msg.type() === 'error' && !/status of 404|Empty resource path/.test(text)) seen(text)
  })
  await page.goto(base + query)
}
async function waitFor(re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = lines.find((l) => re.test(l))
    if (hit) return hit
    await page.waitForTimeout(100)
  }
  return null
}
// Wait for a line logged after markNow(); the drawer's layout lines from before an action must not
// satisfy the action's wait (the second Try would otherwise match the first Try's preview line).
function markNow() { mark = lines.length }
async function waitAfter(re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    for (let i = mark; i < lines.length; i++) if (re.test(lines[i])) return lines[i]
    await page.waitForTimeout(100)
  }
  return null
}
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function press(x, y) {
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(100); await frames(2)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
}
async function drag(x0, y0, x1, y1, steps = 10) {
  await page.mouse.move(x0, y0); await page.mouse.down(); await frames(2)
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await frames(1) }
  await page.mouse.up(); await frames(2); await page.waitForTimeout(200)
}
const last = (re) => [...all].reverse().find((l) => re.test(l))
const drawer = () => { const m = last(/^TM_DRAWER /)?.match(/tab=(\S+) chips=([\d.]+) cards=([\d.]+) card_h=([\d.]+) chips_w=([\d.]+)/); return m && { tab: m[1], chips: +m[2], cards: +m[3], cardH: +m[4], chipsW: +m[5] } }
const chipX = (id) => { const m = last(/^TM_CHIPS /)?.match(new RegExp(`\\b${id}:(\\d+)`)); return m ? +m[1] : NaN }
const cards = (tab) => last(new RegExp(`^TM_CARDS ${tab} `)).split(' ').slice(2).map((c) => { const [k, rest] = c.split(/:(.*)/); const [ref, at] = rest.split('@'); const [x, y] = at.split(',').map(Number); return { kind: k, ref, x, y } })
async function chip(id) {
  const d = drawer()
  if (!d) return null
  // The tab stays selected between Decorate sessions; pressing it again changes nothing (and logs
  // no new drawer line), so treat it as already open.
  if (d.tab === id) return last(/^TM_DRAWER /)
  const at = chipX(id)
  if (!Number.isFinite(at)) return null
  // The chip row keeps its scroll between Decorate sessions, and TM_CHIPS reports the unscrolled
  // positions, so put the row back at its left end first. Then the same fixed scroll the panel uses
  // applies to every session.
  await drag(30, d.chips + 15, W - 2, d.chips + 15)
  await page.waitForTimeout(250)
  const far = at > W - 16
  const scroll = far ? Math.max(0, d.chipsW - (W - 16)) : 0
  if (far) await drag(W - 20, d.chips + 15, W - 20 - scroll - 40, d.chips + 15)
  markNow()
  await press(at - scroll, d.chips + 15)
  return waitAfter(new RegExp(`^TM_DRAWER tab=${id} `), 3000)
}
const draw = (slug) => { const m = last(new RegExp(`^TM_ROOM draw ${slug} items=(\\d+)/(\\d+) sprites=(\\d+) covers=(\\d+)`))?.match(new RegExp(`^TM_ROOM draw ${slug} items=(\\d+)/(\\d+) sprites=(\\d+) covers=(\\d+)`)); return m && { drawn: +m[1], wanted: +m[2], sprites: +m[3], covers: +m[4] } }
// Whole-surface wear is drawn as backdrop-cover tiles, not as one thing sprite; the probe reports
// it as covers, so count the two kinds separately.
const isCover = (p) => p.kind === 'mess' && (p.ref === 'wall-wear' || p.ref === 'floor-wear')
const expectedItems = (slug) => state.rooms[slug].view.placements.filter((p) => p.kind !== 'finish' && !isCover(p)).length
const expectedCovers = (slug) => state.rooms[slug].view.placements.filter(isCover).length

const enterRect = () => {
  const m = /enter=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/.exec(last(/^TM_DECOR idle enter=/))
  return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
}
const doneRect = () => {
  const m = /done=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(last(/^TM_BUTTONS /))
  return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
}
async function openDecorate() {
  markNow()
  const e = enterRect() ?? { x: 178.8, y: 778.9, w: 125.4, h: 38.1 }
  await press(e.x + e.w / 2, e.y + e.h / 2)
  let hit = await waitAfter(/^TM_DECOR edit /, 8000)
  if (!hit) { markNow(); await press(e.x + e.w / 2, e.y + e.h / 2); hit = await waitAfter(/^TM_DECOR edit /, 4000) }
  await waitAfter(/^TM_DRAWER /, 4000)
  await waitAfter(/^TM_CHIPS /, 4000)
  return hit
}
async function tryWallpaper(ref) {
  check(Boolean(await chip('shop')), 'the Shop chip opens the shop')
  await page.waitForTimeout(400)
  if (!last(/^TM_CARDS shop /)) return { swatch: null, line: null }
  const shop = cards('shop')
  const swatch = shop.find((c) => c.kind === 'shop-finish' && c.ref === ref) ?? shop.find((c) => c.kind === 'shop-finish')
  const d = drawer()
  markNow()
  await press(swatch.x, d.cards + 9 + 10 + 24)
  return { swatch, line: await waitAfter(new RegExp(`^TM_DECOR preview ${swatch?.ref}$`), 4000) }
}

const drawnAll = (d, items, covers) => Boolean(d) && d.drawn === items && d.wanted === items && d.covers === covers

const parts = () => {
  const line = last(/^TM_ROOM parts items=(\d+) parts=(\d+) bad=(\d+)/)
  const m = line && /^TM_ROOM parts items=(\d+) parts=(\d+) bad=(\d+)/.exec(line)
  return m && { items: +m[1], parts: +m[2], bad: +m[3] }
}
const tiles = () => {
  const line = last(/^TM_ROOM tiles live=(\d+) wanted=(\d+) free=(\d+) orphan=(\d+) reused=(\d+) failed=(\w+)/)
  const m = line && /^TM_ROOM tiles live=(\d+) wanted=(\d+) free=(\d+) orphan=(\d+) reused=(\d+) failed=(\w+)/.exec(line)
  return m && { live: +m[1], wanted: +m[2], free: +m[3], orphan: +m[4], reused: +m[5], failed: m[6] === 'true' }
}
const newCard = (tab) => cards(tab).find((c) => c.kind === 'new')

async function runRoom(slug, firstTry, secondTry) {
  const expected = expectedItems(slug)
  const covers = expectedCovers(slug)
  lines.length = 0
  await open('?room=' + slug)
  check(Boolean(await waitFor(new RegExp(`^TM_PERSONAL ${slug} things=\\d+ width=20`))), `${slug} loads as its owner`)
  await page.waitForTimeout(3500)
  if (process.env.LAB_DEBUG) console.log('ROOM LINES ' + lines.filter((l) => l.startsWith('TM_ROOM') || l.startsWith('TM_PERSONAL')).join(' | '))
  const loaded = draw(slug)
  check(drawnAll(loaded, expected, covers),
    `${slug} draws every one of its ${expected} things and ${covers} covers on load (${JSON.stringify(loaded)})`)
  await page.screenshot({ path: join(out, `${slug}-before-try.png`) })

  check(Boolean(await openDecorate()), `${slug}: Decorate opens`)
  await page.waitForTimeout(1000)
  const first = await tryWallpaper(firstTry)
  check(Boolean(first.line), `${slug}: Try shows ${first.swatch?.ref} on the room (${first.line})`)
  await page.waitForTimeout(700)
  const trying = draw(slug)
  check(drawnAll(trying, expected, covers),
    `${slug}: the room still draws all ${expected} things while trying ${first.swatch?.ref} (${JSON.stringify(trying)})`)
  await page.screenshot({ path: join(out, `${slug}-try-${first.swatch?.ref}.png`) })

  markNow()
  const doneBtn = doneRect()
  await press(doneBtn ? doneBtn.x + doneBtn.w / 2 : 300.6 + 81.4 / 2, doneBtn ? doneBtn.y + doneBtn.h / 2 : 606.4 + 30.8 / 2)
  const published = await waitAfter(/^TM_DECOR publish 200/, 8000)
  check(Boolean(published), `${slug}: Done publishes`)
  await page.waitForTimeout(1600)
  const done = draw(slug)
  check(drawnAll(done, expected, covers),
    `${slug}: the room draws all ${expected} things after Done (${JSON.stringify(done)})`)
  await page.screenshot({ path: join(out, `${slug}-after-done.png`) })

  check(Boolean(await openDecorate()), `${slug}: Decorate opens again`)
  await page.waitForTimeout(1000)
  const second = await tryWallpaper(secondTry)
  check(Boolean(second.line), `${slug}: Try again shows ${second.swatch?.ref} on the room (${second.line})`)
  await page.waitForTimeout(700)
  const again = draw(slug)
  check(drawnAll(again, expected, covers),
    `${slug}: the room still draws all ${expected} things on the second try (${JSON.stringify(again)})`)
  await page.screenshot({ path: join(out, `${slug}-try-again-${second.swatch?.ref}.png`) })
}

const only = process.env.POOL_ONLY
// The report's 24-placement room tries two patterned papers; the 50-placement room starts on plaster,
// the paper with the most tiles around the camera, and redraws to two patterned papers.
if (!only || only === 'r-pool24') await runRoom('r-pool24', 'wallpaper-pink-stripes', 'wallpaper-ornate')
if (!only || only === 'r-pool50') await runRoom('r-pool50', 'wallpaper-ornate', 'wallpaper-blue-floral')

// The same pool is shared by every viewport; check the max room at 1920x1080 too, without the phone's
// drawer-coordinate presses.
if (!only) {
  await open('?room=r-pool50', { width: 1920, height: 1080 }, 1)
  check(Boolean(await waitFor(/^TM_PERSONAL r-pool50 things=\d+ width=20/)), 'the max room loads at 1920x1080')
  await page.waitForTimeout(2500)
  const desk = draw('r-pool50')
  check(drawnAll(desk, expectedItems('r-pool50'), expectedCovers('r-pool50')),
    `the max room draws all its things at 1920x1080 (${JSON.stringify(desk)})`)
  await page.screenshot({ path: join(out, 'r-pool50-desktop-1920x1080.png') })
}

// H2: a build disables its item's extras and turns it; the redraw that finishes the job must restore
// every part and upright rotation. Take a card from the drawer, wait for the build to finish, and read
// the test-only TM_ROOM parts line from that redraw.
if (!only || only === 'r-pool24') {
  lines.length = 0
  await open('?room=r-pool24')
  check(Boolean(await waitFor(/^TM_PERSONAL r-pool24 things=\d+ width=20/)), 'H2: the room loads with things to build')
  await page.waitForTimeout(2500)
  const before = parts()
  check(before && before.bad === 0, `H2: every part is on and upright before the build (${JSON.stringify(before)})`)
  check(Boolean(await openDecorate()), 'H2: Decorate opens for a build')
  check(Boolean(await chip('all')), 'H2: the All tray opens')
  const card = newCard('all')
  check(Boolean(card), `H2: a new thing is in the drawer (${card ? card.ref : 'none'})`)
  markNow()
  if (card) await press(card.x, card.y)
  const job = await waitAfter(/^TM_DECOR job build /, 8000)
  const built = await waitAfter(/^TM_DECOR built /, 20000)
  const after = parts()
  check(Boolean(job) && Boolean(built), `H2: the build job runs to the end (${job ? 'job' : '-'} / ${built ? 'built' : '-'})`)
  check(Boolean(card) && after && after.bad === 0 && after.items > before.items && after.parts > before.parts,
    `H2: the built item's silhouette/contact/cord are enabled and its rotation is identity after the redraw (${JSON.stringify({ before, after })})`)
}

// M4a: a failed tile creation is deleted, not orphaned, and the next redraw draws every tile again.
if (!only || only === 'r-pool24') {
  lines.length = 0
  await open('?room=r-pool24&tilefail=create')
  check(Boolean(await waitFor(/^TM_PERSONAL r-pool24 things=\d+ width=20/)), 'M4: the room loads with a forced tile failure')
  await page.waitForTimeout(2500)
  const broke = last(/^TM_ROOM tilefail create/)
  check(Boolean(broke), `M4: the forced tile creation failed (${broke ?? 'not triggered'})`)
  check(Boolean(await openDecorate()), 'M4: Decorate opens after the failure')
  const retry = await tryWallpaper('wallpaper-ornate')
  check(Boolean(retry.line), 'M4: a wallpaper try redraws the room')
  await page.waitForTimeout(900)
  const ts = tiles()
  check(ts && ts.orphan === 0 && ts.live === ts.wanted,
    `M4: the failed tile is deleted and a redraw draws every tile (${JSON.stringify(ts)})`)
}

// M4b: with the "stop creating" flag set and freed slots available, panning still reuses a slot.
if (!only || only === 'r-pool24') {
  lines.length = 0
  await open('?room=r-pool24&tilefail=free')
  check(Boolean(await waitFor(/^TM_PERSONAL r-pool24 things=\d+ width=20/)), 'M4b: the room loads for a free-slot reuse')
  await page.waitForTimeout(2500)
  await page.evaluate(() => document.getElementById('canvas').focus())
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(650)
  await page.keyboard.up('ArrowRight')
  await page.waitForTimeout(700)
  const trig = last(/^TM_ROOM tilefail free/)
  const ts = tiles()
  check(Boolean(trig), `M4b: the free-slot failure was triggered (${trig ?? 'not triggered'})`)
  check(ts && ts.live === ts.wanted && ts.reused >= 1 && ts.orphan === 0,
    `M4b: a new column reuses a freed tile even after the failure (${JSON.stringify(ts)})`)
}

check(allPageErrors.length === 0, `no sprite-pool or script errors${allPageErrors.length ? ': ' + allPageErrors.slice(0, 6).join(' | ') : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)
