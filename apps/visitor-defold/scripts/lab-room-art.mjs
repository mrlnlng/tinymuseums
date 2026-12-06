// P2 room art: the owner's broom, dust and both windows in the personal room.
//
// Serves the test-hooks HTML5 bundle with a fake rooms API whose room holds the new window, the
// arched window, the placeable broom and the dust pile. Captures:
//   - the room at 1366x768 and the owner phone 844x280 @3x insets 47,47,0,21 (plus 828x309,
//     1180x820, 1920x1080), day and night;
//   - the moving window 5 s apart, its 2x crop and a reduced-motion still;
//   - the arched window by day and by night (window.__tmHour fakes the player's clock);
//   - the broom prop, the cleaning broom's cursor while sweeping, and dust before cleaning;
//   - the wall drawer with the new window's icon.
//
// Usage from apps/visitor-defold (through the browser gate):
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-room-art.mjs [hooks-bundle] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/room-art')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const WIDTH = 12
const HOUR_DAY = 12, HOUR_NIGHT = 22
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

// The room's props come from the generated spec; the placements are the server's shape.
const PLACEMENTS = [
  { id: 'finish-paper', kind: 'finish', ref: 'wallpaper-cream', zone: 'wallpaper', x: 0 },
  { id: 'finish-base', kind: 'finish', ref: 'baseboard-short', zone: 'baseboard', x: 0 },
  { id: 'finish-floor', kind: 'finish', ref: 'floor-oak', zone: 'flooring', x: 0 },
  { id: 'art-window', kind: 'prop', ref: 'window', zone: 'wall', x: 4, y: 1.64672 },
  { id: 'art-arch', kind: 'prop', ref: 'arch-window', zone: 'wall', x: 8.2, y: 1.59664 },
  { id: 'art-broom-prop', kind: 'prop', ref: 'broom', zone: 'floor', x: 9.5 },
  { id: 'art-rug', kind: 'prop', ref: 'rug', zone: 'floor', x: 8.4 },
  { id: 'art-plant', kind: 'prop', ref: 'plant', zone: 'floor', x: 10.8 },
  { id: 'art-shelf', kind: 'prop', ref: 'shelf', zone: 'wall', x: 10.2, y: 2.2 },
  { id: 'art-mirror', kind: 'prop', ref: 'mirror', zone: 'wall', x: 2.8, y: 1.2 },
]
const DIRTY_PLACEMENTS = [...PLACEMENTS]
const ITEMS = ['prop:window', 'prop:arch-window', 'prop:broom', 'prop:shelf', 'prop:mirror', 'prop:plant', 'prop:rug',
  'prop:bare-bulb', 'finish:wallpaper-cream', 'finish:baseboard-short', 'finish:floor-oak']
const state = { member: null, dirty: false, balance: 500, items: [...ITEMS], version: 1, draft: structuredClone(PLACEMENTS) }

function room() {
  return { slug: 'r-art', theme: 'cozy', kind: 'personal', width: WIDTH, ownerName: 'Rosy Crayon', open: true,
    canEdit: state.member === OWNER, placements: structuredClone(state.dirty ? DIRTY_PLACEMENTS : PLACEMENTS),
    dust: state.dirty ? [{ id: 'art-dust', ref: 'dust', zone: 'floor', x: 6.6 }] : [] }
}
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    if (slug !== 'r-art') return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: room() })
  }
  if (path === '/api/me') return json(res, 200, { member: state.member ? { id: state.member, email: 'owner@example.test' } : null })
  if (path === '/api/me/slots') return state.member ? json(res, 200, { slots: {} }) : res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return state.member ? json(res, 200, { balance: state.balance, items: state.items, bait: {}, today: { coin: 0, games: 0, note: 0 } }) : json(res, 401, { error: 'signed_out' })
  if (path === '/api/wallet/buy' && req.method === 'POST') {
    if (!state.member) return json(res, 401, { error: 'signed_out' })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (!state.items.includes(body.itemId)) state.items.push(body.itemId)
    return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
  }
  if (path === '/api/rooms/r-art' && req.method === 'GET') {
    if (!state.member) return json(res, 404, { error: 'not_found' })
    return json(res, 200, { ...room(), published: structuredClone(PLACEMENTS), draft: state.draft, draftVersion: state.version,
      canEdit: true, open: true })
  }
  if (path === '/api/rooms/r-art/draft' && req.method === 'PUT') {
    if (!state.member) return json(res, 403, { error: 'forbidden' })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (body.version !== state.version) return json(res, 409, { error: 'conflict', version: state.version, draft: state.draft })
    state.draft = body.placements; state.version += 1
    return json(res, 200, { ok: true, version: state.version })
  }
  if (path === '/api/rooms/r-art/publish' && req.method === 'POST') return state.member ? json(res, 200, { ok: true }) : json(res, 403, { error: 'forbidden' })
  if (path === '/api/rooms/r-art/open' && req.method === 'POST') return state.member ? json(res, 200, { open: true }) : json(res, 403, { error: 'forbidden' })
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu',
  '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
const frames = (page, n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function makePage(ctx) {
  const P = { page: null, lines: [], errors: [] }
  P.waitFor = async (re, ms = 30000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = P.lines.find((l) => re.test(l))
      if (hit) return hit
      await sleep(100)
    }
    return null
  }
  P.last = (re) => { for (let i = P.lines.length - 1; i >= 0; i--) if (re.test(P.lines[i])) return P.lines[i]; return null }
  return P
}
async function open(ctx, { hour, owner, insets, reducedMotion, dirty }) {
  state.member = owner ? OWNER : null
  state.dirty = dirty === true
  const P = makePage(ctx)
  P.page = await ctx.newPage()
  await P.page.addInitScript((h) => { window.__tmHour = h }, hour)
  P.page.on('pageerror', (e) => P.errors.push(String(e)))
  P.page.on('console', (msg) => {
    const t = msg.text().trim()
    if (t.startsWith('TM_')) P.lines.push(t)
    else if (msg.type() === 'error' && !/status of 404/.test(t) && !/ERROR:RESOURCE: Empty resource path/.test(t)) P.errors.push(t)
  })
  const q = `?room=r-art${insets ? `&insets=${insets}&tm=1&nodebug=1` : ''}`
  await P.page.goto(base + q, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const loaded = await P.waitFor(new RegExp(`TM_PERSONAL r-art things=\\d+ width=${WIDTH}`), 40000)
  if (!loaded) throw new Error('room did not load; last lines: ' + P.lines.slice(-8).join(' | ') + ' errors: ' + P.errors.slice(-3).join(' | '))
  // A visitor's room opens through the 2.6 s arrival iris; crop only after it has opened, or the
  // window sits in the dark outside the reveal.
  if (!owner) await P.waitFor(/^TM_ARRIVAL done /, 6000)
  await P.page.waitForTimeout(600)
  P.layout = await layoutOf(P.page)
  return P
}

// The canvas may be the sideways phone's scaled desktop stage (lua/screen.lua). The game's probes
// are in layout CSS px; screenshots/clicks are in page CSS px, so map between them.
async function layoutOf(page) {
  let L
  for (let i = 0; i < 40; i++) {
    L = await page.evaluate(() => {
      const c = document.getElementById('canvas')
      const r = c.getBoundingClientRect()
      const l = window.__tmLayout
      return { lw: l && l.w > 0 ? l.w : 0, lh: l && l.h > 0 ? l.h : 0, cx: r.x, cy: r.y, cw: r.width, ch: r.height }
    })
    if (L.lw > 0 && L.lh > 0 && L.cw > 0 && L.ch > 0) return L
    await sleep(50)
  }
  // The first frame can publish 0x0 before the canvas has a box; fall back to the canvas box.
  return page.evaluate(() => {
    const c = document.getElementById('canvas')
    const r = c.getBoundingClientRect()
    return { lw: r.width, lh: r.height, cx: r.x, cy: r.y, cw: r.width, ch: r.height }
  })
}
const mapPoint = (L, x, y) => ({ x: L.cx + x * L.cw / L.lw, y: L.cy + y * L.ch / L.lh })
const mapRect = (L, r) => {
  const rw = r.w === undefined ? r.width : r.w, rh = r.h === undefined ? r.height : r.h
  return { x: L.cx + r.x * L.cw / L.lw, y: L.cy + r.y * L.ch / L.lh,
    w: rw * L.cw / L.lw, h: rh * L.ch / L.lh }
}

// camera geometry, as lua/camera.lua and main/room/room.script at rest
function view(L) {
  const fh = Math.max(6.4, 3.6 / (L.lw / L.lh))
  const vw = fh * L.lw / L.lh
  const inset = Math.min(vw / 2, WIDTH / 2)
  const camX = Math.max(inset, Math.min(WIDTH - inset, 1.85))
  const camY = fh * (0.7766 - 0.5)
  return { fh, vw, camX, camY, per: L.lh / fh }
}
const ALL_SIZES = [
  { label: '1366x768', w: 1366, h: 768, dpr: 2 },
  { label: '1920x1080', w: 1920, h: 1080, dpr: 1 },
  { label: '1180x820', w: 1180, h: 820, dpr: 1 },
  { label: '828x309', w: 828, h: 309, dpr: 2 },
  { label: 'owner-phone', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21' },
]
const SIZES = process.env.SIZES ? ALL_SIZES.filter((s) => process.env.SIZES.split(',').includes(s.label)) : ALL_SIZES
const PARTS = process.env.PARTS ? process.env.PARTS.split(',') : ['sizes', 'window', 'motion', 'arch', 'broom']
function rectOf(L, x, yBottom, w, h, pad = 0) {
  const v = view(L)
  const cx = L.lw / 2 + (x - v.camX) * v.per
  const cy = L.lh / 2 - (yBottom + h / 2 - v.camY) * v.per
  const ww = w * v.per, hh = h * v.per
  return { x: cx - ww / 2 - pad, y: cy - hh / 2 - pad, w: ww + 2 * pad, h: hh + 2 * pad }
}
async function shot(page, name) { await page.screenshot({ path: join(out, name + '.png') }) }
async function crop(P, name, rect) {
  const r = mapRect(P.layout, rect)
  const body = await P.page.screenshot({ clip: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.w, height: r.h } })
  await sharp(body).png().toFile(join(out, name + '.png'))
  return body
}
async function upscale(buf, name, factor = 2) {
  const meta = await sharp(buf).metadata()
  await sharp(buf).resize({ width: Math.round(meta.width * factor), kernel: 'lanczos3' }).png().toFile(join(out, name + '.png'))
}
async function diff(a, b) {
  const one = await sharp(a).raw().toBuffer({ resolveWithObject: true })
  const two = await sharp(b).raw().toBuffer({ resolveWithObject: true })
  let changed = 0
  const n = Math.min(one.data.length, two.data.length)
  for (let i = 0; i < n; i += 4) {
    if (Math.abs(one.data[i] - two.data[i]) + Math.abs(one.data[i + 1] - two.data[i + 1]) + Math.abs(one.data[i + 2] - two.data[i + 2]) > 18) changed++
  }
  return changed
}

let failures = 0
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failures++; return ok }

// The full room, both clocks, at each of the owner's check sizes.
if (PARTS.includes('sizes')) for (const size of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: !!size.touch, isMobile: !!size.touch })
  const tag = size.label
  const day = await open(ctx, { hour: HOUR_DAY, owner: false, insets: size.insets })
  check(Boolean(await day.waitFor(/^TM_ROOM night false /, 5000)), `${tag} day is day (TM_ROOM night false)`)
  await shot(day.page, `${tag}-room-day`)
  const night = await open(ctx, { hour: HOUR_NIGHT, owner: false, insets: size.insets })
  check(Boolean(await night.waitFor(/^TM_ROOM night true /, 5000)), `${tag} night is night (TM_ROOM night true)`)
  await shot(night.page, `${tag}-room-night`)
  check(Boolean(await night.waitFor(/^TM_ROOM glows .*stars=1$/, 5000)), `${tag} the night arch window adds one star glow`)
  await ctx.close()
}

// The window: two frames 5 s apart, a 2x crop, the reduced-motion still, and the drawer icon.
if (PARTS.includes('window')) {
  const size = SIZES[0]
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr })
  const P = await open(ctx, { hour: HOUR_DAY, owner: true })
  check(Boolean(await P.waitFor(/^TM_ROOM clouds 2 period=48/, 5000)), 'the window draws two cloud copies, one 48 s crossing')
  const win = rectOf(P.layout, 4, 1.64672, 1.45, 1.30656)
  const cloudBand = { x: win.x + win.w * 0.08, y: win.y + win.h * 0.28, width: win.w * 0.84, height: win.h * 0.34 }
  await shot(P.page, 'window-t0')
  const cb = mapRect(P.layout, cloudBand)
  const cloudClip = { x: cb.x, y: cb.y, width: cb.w, height: cb.h }
  const cloud0 = await P.page.screenshot({ clip: cloudClip })
  await P.page.waitForTimeout(5000)
  const phase2 = P.last(/^TM_ROOM cloud ([\d.]+) still=false/)
  await shot(P.page, 'window-t5')
  const cloud1 = await P.page.screenshot({ clip: cloudClip })
  check(phase2 !== null, `the cloud phase is reported after 5 s (${phase2 || 'no probe'})`)
  const moved = await diff(cloud0, cloud1)
  check(moved > 400, `the clouds visibly move in 5 s (${moved} cloud pixels changed)`)
  const crop0 = await crop(P, 'window-t0-crop', rectOf(P.layout, 4, 1.64672, 1.45, 1.30656, 8))
  const crop1 = await crop(P, 'window-t5-crop', rectOf(P.layout, 4, 1.64672, 1.45, 1.30656, 8))
  await upscale(crop0, 'window-t0-crop-2x')
  await upscale(crop1, 'window-t5-crop-2x')

  // The drawer: wall tab, the window's icon from prop-window.png, and the arch card present.
  const action = P.last(/^TM_ACTION (decorate|done) /)
  if (check(action !== null, `the owner's Decorate button is reported (${action || 'none'})`)) {
    const m = /^TM_ACTION (?:decorate|done) ([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(action)
    const ap = mapPoint(P.layout, +m[1] + +m[3] / 2, +m[2] + +m[4] / 2)
    await P.page.mouse.click(ap.x, ap.y)
    check(Boolean(await P.waitFor(/^TM_DECOR edit /, 8000)), 'Decorate opens the drawer')
    await P.page.waitForTimeout(1200)
    const tabs = P.last(/^TM_TABS /)
    const wall = tabs && / wall@([\d.]+),([\d.]+)/.exec(tabs)
    if (wall) { const wp = mapPoint(P.layout, +wall[1], +wall[2]); await P.page.mouse.click(wp.x, wp.y) }
    check(Boolean(await P.waitFor(/^TM_DRAWER tab=wall /, 5000)), 'the Wall things tab opens')
    await P.page.waitForTimeout(500)
    await shot(P.page, 'drawer-wall')
    const tiles = P.last(/^TM_TILES wall /)
    check(Boolean(tiles && tiles.includes('prop:window@')), 'the drawer lists the window card')
    check(Boolean(tiles && tiles.includes('prop:arch-window@')), 'the drawer lists the arched window card')
    for (const [ref, name] of [['prop:window', 'drawer-window-card'], ['prop:arch-window', 'drawer-arch-card']]) {
      const at = new RegExp(ref + '@([\d.]+),([\d.]+)').exec(tiles || '')
      if (at) {
        const cr = mapRect(P.layout, { x: +at[1] - 46, y: +at[2] - 46, w: 92, h: 92 })
        const body = await P.page.screenshot({ clip: { x: cr.x, y: cr.y, width: cr.w, height: cr.h } })
        await sharp(body).png().toFile(join(out, name + '.png'))
        await upscale(body, name + '-2x')
      }
    }
  }
  check(P.errors.length === 0, `no page errors (${P.errors.slice(0, 2).join(' | ')})`)
  await ctx.close()
}

// The owner phone is the sideways shell's scaled desktop stage: the same two frames and crop there.
const PHONE = ALL_SIZES.find((s) => s.label === 'owner-phone')
if (PARTS.includes('window') && PHONE && SIZES.includes(PHONE)) {
  const ctx = await browser.newContext({ viewport: { width: PHONE.w, height: PHONE.h }, deviceScaleFactor: PHONE.dpr,
    hasTouch: true, isMobile: true })
  const P = await open(ctx, { hour: HOUR_DAY, owner: true, insets: PHONE.insets })
  check(Boolean(await P.waitFor(/^TM_ROOM clouds 2 period=48/, 5000)), 'the phone window draws two cloud copies')
  const win = rectOf(P.layout, 4, 1.64672, 1.45, 1.30656)
  const band = mapRect(P.layout, { x: win.x + win.w * 0.08, y: win.y + win.h * 0.28, width: win.w * 0.84, height: win.h * 0.34 })
  const clip = { x: band.x, y: band.y, width: band.w, height: band.h }
  await shot(P.page, 'owner-phone-window-t0')
  const cloud0 = await P.page.screenshot({ clip })
  await P.page.waitForTimeout(5000)
  await shot(P.page, 'owner-phone-window-t5')
  const cloud1 = await P.page.screenshot({ clip })
  const moved = await diff(cloud0, cloud1)
  check(moved > 40, `the phone clouds visibly move in 5 s (${moved} cloud pixels changed)`)
  const c0 = await crop(P, 'owner-phone-window-t0-crop', rectOf(P.layout, 4, 1.64672, 1.45, 1.30656, 8))
  const c1 = await crop(P, 'owner-phone-window-t5-crop', rectOf(P.layout, 4, 1.64672, 1.45, 1.30656, 8))
  await upscale(c0, 'owner-phone-window-t0-crop-2x')
  await upscale(c1, 'owner-phone-window-t5-crop-2x')
  await ctx.close()
}

// The arranger preview: carry the window from the wall drawer into the room. The ghost uses the
// composed static picture, not the bare frame (main/room/decor.lua show_ghost + lua/room.lua).
if (PARTS.includes('arranger')) {
  state.items = [...state.items, 'prop:window']
  const size = SIZES[0]
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr })
  const P = await open(ctx, { hour: HOUR_DAY, owner: true })
  const action = P.last(/^TM_ACTION decorate /)
  if (action) {
    const m = /^TM_ACTION decorate ([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(action)
    const ap = mapPoint(P.layout, +m[1] + +m[3] / 2, +m[2] + +m[4] / 2)
    await P.page.mouse.click(ap.x, ap.y)
    await P.waitFor(/^TM_DECOR edit /, 8000)
    await P.page.waitForTimeout(1200)
    const wall = / wall@([\d.]+),([\d.]+)/.exec(P.last(/^TM_TABS /) || '')
    if (wall) { const wp = mapPoint(P.layout, +wall[1], +wall[2]); await P.page.mouse.click(wp.x, wp.y) }
    await P.waitFor(/^TM_TILES wall /, 5000)
    await P.page.waitForTimeout(500)
    const at = /prop:window@([\d.]+),([\d.]+)/.exec(P.last(/^TM_TILES wall /) || '')
    if (at) {
      const a = mapPoint(P.layout, +at[1], +at[2])
      await P.page.mouse.move(a.x, a.y); await P.page.mouse.down(); await frames(P.page, 2)
      // First lift straight up: that is the bottom drawer's carry gesture. Then move the ghost
      // right, clear of the window already on the wall, so the screenshot shows the preview.
      for (let i = 1; i <= 10; i++) { await P.page.mouse.move(a.x, a.y - 14 * i); await frames(P.page, 1) }
      check(Boolean(await P.waitFor(/^TM_CARRY window/, 3000)), 'carrying the window opens the arranger ghost')
      for (let i = 1; i <= 10; i++) { await P.page.mouse.move(a.x + 30 * i, a.y - 140 - 6 * i); await frames(P.page, 1) }
      await P.page.waitForTimeout(500)
      await shot(P.page, 'arranger-window-ghost')
      await P.page.mouse.up()
      check(true, 'saved the arranger window preview')
    }
  }
  await ctx.close()
}

// Reduced motion: the cloud phase must hold.
if (PARTS.includes('motion')) {
  const size = SIZES[0]
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, reducedMotion: 'reduce' })
  const P = await open(ctx, { hour: HOUR_DAY, owner: false, reducedMotion: 'reduce' })
  await P.waitFor(/^TM_ROOM cloud [\d.]+ still=true/, 4000)
  const first = P.last(/^TM_ROOM cloud ([\d.]+) still=true/)
  await P.page.waitForTimeout(5000)
  const second = P.last(/^TM_ROOM cloud ([\d.]+) still=true/)
  check(first !== null && second !== null, `reduced motion reports still=true (${first} / ${second})`)
  check(first === second, `reduced motion holds the cloud phase (${first} -> ${second})`)
  await shot(P.page, 'window-reduced-motion')
  await ctx.close()
}

// The arch window by day and by night, cropped.
if (PARTS.includes('arch')) {
  const size = SIZES[0]
  for (const [hour, name] of [[HOUR_DAY, 'arch-day'], [HOUR_NIGHT, 'arch-night']]) {
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr })
    const P = await open(ctx, { hour, owner: false })
    await shot(P.page, name + '-room')
    const body = await crop(P, name, rectOf(P.layout, 8.2, 1.59664, 1.35, 1.41112, 8))
    await upscale(body, name + '-2x')
    await ctx.close()
  }
}

// The broom prop, the dust before cleaning, and the broom cursor while sweeping (desktop and phone).
if (PARTS.includes('broom')) for (const size of [SIZES[0], SIZES[SIZES.length - 1]]) {
  const tag = size.label
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: !!size.touch, isMobile: !!size.touch })
  const clean = await open(ctx, { hour: HOUR_DAY, owner: true, insets: size.insets })
  await crop(clean, `${tag}-broom-prop`, rectOf(clean.layout, 9.5, -0.05, 0.6, 1.28392, 10))
  await clean.page.waitForTimeout(400)
  await clean.page.close()
  const P = await open(ctx, { hour: HOUR_DAY, owner: true, insets: size.insets, dirty: true })
  const dust = rectOf(P.layout, 6.6, -0.05 - 0.35 * 0.4542, 0.75, 0.4542, 10)
  await crop(P, `${tag}-dust-before`, dust)
  await shot(P.page, `${tag}-dirty-room`)
  const box = P.last(/^TM_BROOM box /)
  if (check(box !== null, `${tag} the cleaning broom reports its box`)) {
    const [, x, y, w, h] = box.match(/^TM_BROOM box ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) glint=/).map(Number)
    if (size.touch) {
      const bp = mapPoint(P.layout, x + w / 2, y + h / 2)
      await P.page.touchscreen.tap(bp.x, bp.y)
    } else {
      const bp = mapPoint(P.layout, x + w / 2, y + h / 2)
      await P.page.mouse.move(bp.x, bp.y)
      await frames(P.page, 3)
      await P.page.mouse.down(); await frames(P.page, 2); await P.page.mouse.up(); await frames(P.page, 2)
    }
    check(Boolean(await P.waitFor(/^TM_BROOM start spots=/, 3000)), `${tag} the broom starts the sweep`)
    const cursor = await P.page.evaluate(() => document.getElementById('canvas')?.style.cursor || '')
    check(/data:image\/png;base64,/.test(cursor) && / 4 4, pointer$/.test(cursor), `${tag} sweeping puts the owner's broom cursor on the canvas`)
    const spot = P.last(/^TM_BROOM dust (\S+)/)
    const at = spot && /@(-?[\d.]+),(-?[\d.]+)/.exec(spot)
    const mx = at ? +at[1] : x + w / 2, my = at ? +at[2] : y + h / 2
    const dp = mapPoint(P.layout, mx, my)
    if (!size.touch) await P.page.mouse.move(dp.x, dp.y)
    await frames(P.page, 3)
    await P.page.waitForTimeout(250)
    const clean = await P.page.screenshot()
    const b64m = cursor.match(/base64,([^)"']+)/)
    if (!b64m) { check(false, `${tag} the canvas cursor has the broom PNG data URI`); await ctx.close(); continue }
    const b64 = b64m[1]
    const image = await sharp(Buffer.from(b64, 'base64'))
      .resize({ width: 28 * size.dpr, height: 28 * size.dpr, kernel: 'lanczos3' }).png().toBuffer()
    const left = Math.max(0, Math.round(dp.x * size.dpr - 4 * size.dpr))
    const top = Math.max(0, Math.round(dp.y * size.dpr - 4 * size.dpr))
    const composited = await sharp(clean).composite([{ input: image, left, top }]).png().toBuffer()
    await sharp(composited).png().toFile(join(out, `${tag}-broom-cursor.png`))
    const zoom = 70
    await sharp(composited).extract({ left: Math.max(0, Math.round(left - zoom * size.dpr / 2)),
      top: Math.max(0, Math.round(top - zoom * size.dpr / 2)), width: Math.round(zoom * size.dpr), height: Math.round(zoom * size.dpr) })
      .resize({ width: 560, kernel: 'lanczos3' }).png().toFile(join(out, `${tag}-broom-cursor-zoom.png`))
    await sharp(Buffer.from(b64, 'base64')).resize({ width: 224, height: 224, kernel: 'nearest' }).png().toFile(join(out, 'broom-cursor-art.png'))
    check(true, `${tag} saved the sweep screenshot with the real CSS broom cursor composited at the pointer`)
  }
  await ctx.close()
}

console.log(failures === 0 ? 'all room-art checks passed' : `${failures} room-art checks failed`)
await browser.close()
server.close()
process.exit(failures === 0 ? 0 : 1)
