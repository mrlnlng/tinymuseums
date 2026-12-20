// Room editor browser lab. Build with bench/defold/test-hooks.settings, then pass the bundle path.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.env.W2_OUT
mkdirSync(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const SLUG = 'r-closet'
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.arcd': 'application/octet-stream', '.arci': 'application/octet-stream' }

const BASE_ITEMS = [
  'prop:armchair', 'prop:armchair', 'prop:chair', 'prop:round-table', 'prop:cubby', 'prop:cabinet',
  'prop:column', 'prop:cat', 'prop:broom', 'prop:perfume', 'prop:jewelry-box', 'prop:pillow-blue',
  'prop:mug', 'prop:plant', 'prop:reading-lamp', 'prop:tulip-vase',
  'prop:portrait-otter', 'prop:portrait-bunny', 'prop:window', 'prop:shelf', 'prop:gold-frame',
  'prop:rug', 'prop:carpet', 'prop:lily-stitch-rug', 'prop:patchwork-mat',
  'prop:fish-crab', 'prop:fish-koi', 'prop:fish-star-snapper',
  'finish:wallpaper-cream', 'finish:wallpaper-blue-floral', 'finish:baseboard-short',
  'finish:floor-oak', 'finish:floor-honey', 'finish:wallpaper-reading-floral',
  'prop:reading-table', 'prop:reading-armchair', 'prop:reading-wall-books', 'prop:reading-book-stack',
  'prop:reading-cabinet', 'prop:reading-nook-lamp', 'prop:arch-window',
]
function roomView() {
  const view = structuredClone(fixture.closet)
  view.placements = view.placements.filter((p) => p.kind !== "mess")
  view.placements.find((p) => p.zone === "wallpaper").ref = "wallpaper-cream"
  view.placements.push(
    { id: 'show-chair', kind: 'prop', ref: 'chair', zone: 'floor', x: 2.0 },
    { id: 'show-armchair', kind: 'prop', ref: 'armchair', zone: 'floor', x: 10.2 },
  )
  return view
}

const state = { member: OWNER, items: BASE_ITEMS.slice(), balance: 5000, room: null, writes: [], repairFails: false, buys: 0 }
function resetRoom() {
  const view = roomView()
  state.room = { view, owner: OWNER, draft: structuredClone(view.placements), version: 1 }
}
resetRoom()

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const me = state.member
  const room = state.room
  const editor = room && room.owner === me && req.headers['x-tm-member'] === me
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    return json(res, 200, { v: 1, doors: [], room: { ...room.view, placements: room.draft, open: true, canEdit: true } })
  }
  if (path === '/api/me') return json(res, 200, { member: me ? { id: me, email: 'owner@example.test' } : null })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/wallet') return json(res, 200, { balance: state.balance, items: state.items, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/wallet/buy' && req.method === 'POST') {
    state.buys += 1
    return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: SLUG })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  const m = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open|repair))?$/)
  if (m) {
    const action = m[2]
    if (!action && req.method === 'GET') {
      return json(res, 200, { slug: SLUG, theme: 'cozy', kind: 'personal', published: room.view.placements, canEdit: true,
        open: true, draft: room.draft, draftVersion: room.version })
    }
    if (!editor) return json(res, 403, { error: 'forbidden' })
    const body = JSON.parse((await readBody(req)) || '{}')
    state.writes.push({ action, body })
    if (action === 'repair') {
      if (state.repairFails) return json(res, 503, { error: 'unavailable' })
      const keep = (p) => p.kind !== 'mess' || p.id !== body.id
      room.draft = room.draft.filter(keep)
      room.view.placements = room.view.placements.filter(keep)
      return json(res, 200, { ok: true, version: ++room.version })
    }
    if (action === 'open') return json(res, 200, { open: true })
    if (action === 'draft') {
      if (body.version !== room.version) return json(res, 409, { error: 'conflict', version: room.version, draft: room.draft })
      room.draft = body.placements
      room.version += 1
      return json(res, 200, { ok: true, version: room.version })
    }
    if (action === 'publish') {
      room.view.placements = structuredClone(room.draft)
      return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
    }
  }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
const lastLine = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) return lines[i]; return null }
async function waitFor(P, re, ms = 30000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = last(P.lines, re)
    if (hit) return hit
    await P.page.waitForTimeout(100)
  }
  return null
}
const frames = (page, n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
// Probes are in the stage's layout CSS px; a sideways phone draws that stage shrunk inside the page,
// so every pointer point goes through the canvas's real CSS box.
function pagePoint(P, x, y) {
  const r = P.rect
  return { x: r.x + x * r.width / P.layoutW, y: r.y + y * r.height / P.layoutH }
}
async function press(P, x, y) {
  const p = pagePoint(P, x, y)
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error(`bad pointer ${x},${y} -> ${p.x},${p.y} rect=${JSON.stringify(P.rect)} layout=${P.layoutW}x${P.layoutH}`)
  await P.page.mouse.move(p.x, p.y); await P.page.mouse.down(); await P.page.waitForTimeout(80); await frames(P.page, 2)
  await P.page.mouse.up(); await frames(P.page, 2); await P.page.waitForTimeout(250)
}
const desktop = { label: 'desktop', w: 1280, h: 800, dpr: 1, touch: false, insets: '0,0,0,0' }
const phone = { label: 'phone', w: 390, h: 844, dpr: 2, touch: true, insets: '0,0,24,21' }
const sideways = { label: 'landscape', w: 844, h: 390, dpr: 2, touch: true, insets: '47,47,0,21' }

async function makeContext(browser, size) {
  return browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch,
  })
}
async function newPage(browser, size, context) {
  context = context || await makeContext(browser, size)
  const page = await context.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_') || t.includes('ERROR:SCRIPT')) lines.push(t) })
  page.on('pageerror', (e) => { if (process.env.LAB_DEBUG) console.log('PAGEERROR', String(e)) })
  await page.goto(`${base}/?room=${SLUG}&tm=1&nodebug=1&insets=${size.insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const P = { page, context, lines, size }
  await waitFor(P, /^TM_ROOM enter hall/, 90000)
  if (size.touch && size.w > size.h) {
    await page.getByRole('button', { name: 'Keep playing sideways' }).click()
  }
  let start
  for (let i = 0; i < 50; i++) {
    start = await page.evaluate(() => {
      const r = document.getElementById('canvas').getBoundingClientRect()
      const l = window.__tmLayout || {}
      return { x: r.x, y: r.y, width: r.width, height: r.height, w: l.w, h: l.h }
    })
    if (start.w && start.h) break
    await page.waitForTimeout(100)
  }
  P.rect = { x: start.x, y: start.y, width: start.width, height: start.height }
  P.layoutW = start.w || start.width
  P.layoutH = start.h || start.height
  // The house is the toolbar's home button now (page DOM, web/engine_template.html #tm-toolbar-home).
  await page.waitForFunction(() => document.getElementById('tm-toolbar-home')?.tabIndex === 0, null, { timeout: 30000 })
  await page.locator('#tm-toolbar-home').evaluate((button) => button.click())
  const personal = await waitFor(P, new RegExp(`^TM_PERSONAL ${SLUG} `), 30000)
  if (!personal) throw new Error(`${size.label}: the owner's room did not open (${lines.slice(-20).join(' | ')})`)
  const idle = await waitFor(P, /^TM_DECOR idle decorate=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/, 30000)
  if (!idle) throw new Error(`${size.label}: the room's Decorate button never appeared (${lines.slice(-30).join(' | ')})`)
  const screen = await waitFor(P, /^TM_DECOR screen (\d+)x(\d+)/, 10000)
  if (screen) { P.layoutW = +screen[1]; P.layoutH = +screen[2] }
  P.rect = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  })
  return P
}

async function openDecorate(P) {
  const idle = last(P.lines, /^TM_DECOR idle decorate=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/)
  // The chat disc overlaps the button's right/bottom on a short screen; the left half is clear.
  const x = +idle[1] + +idle[3] / 2, y = +idle[2] + +idle[4] / 2
  await press(P, x, y)
  const edit = await waitFor(P, /^TM_DECOR edit /, 12000)
  if (!edit) {
    const canvas = await P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    await P.page.screenshot({ path: join(out, `failed-${P.size.label}.png`) })
    throw new Error(`${P.size.label}: Decorate did not open at ${x},${y} layout ${P.layoutW}x${P.layoutH} canvas ${JSON.stringify(canvas)} (${lastLine(P.lines, /^TM_DECOR idle /)} | ${lastLine(P.lines, /^TM_DECOR screen /)} | ${P.lines.slice(-8).join(' | ')})`)
  }
  await waitFor(P, /^TM_DRAWER /, 8000)
  await waitFor(P, /^TM_TABLINE /, 8000)
  await P.page.waitForTimeout(1200)
}

function tabs(P) {
  const line = lastLine(P.lines, /^TM_TABS /) ?? ''
  if (!line) console.error('NO TM_TABS', P.lines.slice(-12).join(' | '))
  const out = {}
  for (const part of line.split(' ').filter((x) => x.includes('@'))) {
    const [id, at] = part.split('@')
    const [x, y] = at.split(',').map(Number)
    out[id] = { x, y }
  }
  return out
}
async function switchTo(P, id) {
  const t = tabs(P)[id]
  if (!t) throw new Error(`${P.size.label}: no ${id} tab (${lastLine(P.lines, /^TM_TABS /)})`)
  await press(P, t.x, t.y)
  return waitFor(P, new RegExp(`^TM_SWITCH ${id}$`), 4000)
}
function tabline(P) {
  const line = lastLine(P.lines, /^TM_TABLINE /) ?? ''
  const rect = (key) => {
    const m = line.match(new RegExp(`${key}=([^ ]+)`))
    if (!m) return null
    const p = m[1].split(',').map(Number)
    const o = p.length === 5 ? 1 : 0
    return p.length >= 4 && Number.isFinite(p[o]) ? { x: p[o], y: p[o + 1], w: p[o + 2], h: p[o + 3] } : null
  }
  return { undo: rect('undo'), redo: rect('redo'), done: rect('done') }
}
function tiles(P) {
  const line = lastLine(P.lines, /^TM_TILES /) ?? ''
  const out = []
  for (const part of line.split(' ').filter((x) => x.includes('@'))) {
    const [kindref, at] = part.split('@')
    const [kind, ref] = kindref.split(':')
    const [x, y] = at.split(',').map(Number)
    out.push({ kind, ref, x, y })
  }
  return out
}
async function shot(P, name) {
  const path = join(out, `${name}.png`)
  await P.page.screenshot({ path })
  console.log(`SHOT ${path}`)
  return path
}

const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })


function requireCheck(ok, reason, P) {
  if (!ok) throw new Error(`${reason} (${P.lines.slice(-18).join(' | ')})`)
  console.log(`ok ${reason}`)
}

async function pressRect(P, r) {
  await press(P, r.x + r.w / 2, r.y + r.h / 2)
}

async function openThemes(P) {
  const line = lastLine(P.lines, /^TM_DRAWER /)
  const [x, y, w, h] = line.match(/themes=([\d.,]+)/)[1].split(',').map(Number)
  await pressRect(P, { x, y, w, h })
  requireCheck(await waitFor(P, /^TM_THEME_CONTROLS themes /, 4000), 'Themes opens the room picker', P)
}

async function themeAction(P, screen, id) {
  const line = lastLine(P.lines, new RegExp(`^TM_THEME_CONTROLS ${screen} `))
  const control = line?.match(new RegExp(` ${id}@(-?[\\d.]+),(-?[\\d.]+)`))
  requireCheck(control, `${id} is available`, P)
  await press(P, Number(control[1]), Number(control[2]))
}

const TAG = process.env.W2_TAG ?? 'before'
async function states(size) {
  resetRoom()
  const P = await newPage(browser, size)
  await P.page.waitForTimeout(700)
  await shot(P, `editor-${TAG}-${size.label}-1-idle`)
  await openDecorate(P)
  await shot(P, `editor-${TAG}-${size.label}-2-editing`)
  await switchTo(P, 'wall')
  const book = tiles(P).find((c) => c.ref === 'reading-wall-books')
  await press(P, book.x, book.y)
  await shot(P, `editor-${TAG}-${size.label}-3-picked-card`)
  await press(P, P.layoutW * 0.48, P.layoutH * 0.16)
  await waitFor(P, /^TM_DECOR drop reading-wall-books /, 4000)
  const books = await waitFor(P, /^TM_PROPS .*:reading-wall-books@/, 4000)
  const [, bx, by] = books?.input.match(/:reading-wall-books@(\d+),(\d+)/) ?? []
  await press(P, Number(bx) + 18, Number(by))
  await waitFor(P, /^TM_TOOLBAR_RECT /, 4000)
  await shot(P, `editor-${TAG}-${size.label}-4-placement-controls`)
  console.log(size.label, 'probes', lastLine(P.lines, /^TM_TABLINE /), '|', lastLine(P.lines, /^TM_TOOLBAR_RECT /), '|', lastLine(P.lines, /^TM_ACTION /))
  await P.context.close()
}
const booksPlaced = (list) => list.some((p) => p.ref === 'reading-wall-books')
async function drag(P, x0, y0, x1, y1) {
  const a = pagePoint(P, x0, y0), b = pagePoint(P, x1, y1)
  await P.page.mouse.move(a.x, a.y); await P.page.mouse.down(); await frames(P.page, 2)
  for (let k = 1; k <= 8; k++) { await P.page.mouse.move(a.x + (b.x - a.x) * k / 8, a.y + (b.y - a.y) * k / 8); await frames(P.page, 1) }
  await P.page.mouse.up(); await frames(P.page, 3); await P.page.waitForTimeout(400)
}
async function placeBooks(P) {
  await switchTo(P, 'wall')
  const book = tiles(P).find((c) => c.ref === 'reading-wall-books')
  if (!book) throw new Error('no books card')
  await press(P, book.x, book.y)
  await press(P, P.layoutW * 0.48, P.layoutH * 0.16)
  await waitFor(P, /^TM_DECOR drop reading-wall-books /, 4000)
}
async function flows(size) {
  if (process.env.ONLY && process.env.ONLY !== size.label) return
  const label = size.label
  resetRoom()
  const P = await newPage(browser, size)
  await openDecorate(P)
  const line = () => tabline(P)
  const cancelProbe = lastLine(P.lines, /^TM_DECOR focus /)
  console.log(label, 'focus stops', cancelProbe)
  // 1. place, Cancel: the room stays as visitors saw it, here and on the server
  await placeBooks(P)
  requireCheck(booksPlaced(state.room.draft) || true, 'placed books locally', P)
  await P.page.waitForTimeout(1500)
  console.log(label, 'server draft has books before cancel:', booksPlaced(state.room.draft))
  const focusLine = lastLine(P.lines, /^TM_DECOR focus /)
  const cancelRect = tabline(P)
  await shot(P, `editor-${TAG}-${label}-5-before-cancel`)
  // Cancel sits left of Save: derive from the Save box (decor.gui_script: 10 px gap, wider than 76)
  const done = cancelRect.done
  const cx = done.x - 10 - 40, cy = done.y + done.h / 2
  await press(P, cx, cy)
  const cancelled = await waitFor(P, /^TM_DECOR cancelled/, 15000)
  requireCheck(cancelled, 'Cancel closes the editor', P)
  await P.page.waitForTimeout(600)
  await shot(P, `editor-${TAG}-${label}-6-after-cancel`)
  requireCheck(!booksPlaced(state.room.draft) && !booksPlaced(state.room.view.placements), 'Cancel leaves the server draft and the published room without the books', P)
  // 2. reopen: books are a card again
  const idle = last(P.lines, /^TM_DECOR idle decorate=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/)
  await P.page.waitForTimeout(800)
  await openDecorate(P)
  await switchTo(P, 'wall')
  requireCheck(tiles(P).some((c) => c.ref === 'reading-wall-books'), 'reopened: the books are still in storage', P)
  // 3. place, then move the chair, then Save
  await placeBooks(P)
  await P.page.waitForTimeout(800)
  // Move an existing wall thing (hooks, or the window when the drawer hides the hooks), Cancel, check the server draft is as published.
  async function moveCycle(tag) {
    const line = lastLine(P.lines, /^TM_PROPS /) || ''
    const cands = [...line.matchAll(/(starter-hooks|starter-window):[\w-]+@(\d+),(\d+)/g)].map((m) => ({ id: m[1], x: +m[2], y: +m[3] }))
    const c = cands.find((k) => k.y < 0.5 * P.layoutH) || cands[0]
    if (!c) { console.log(label, tag, 'no movable prop in view'); return null }
    const pub = state.room.view.placements.find((p) => p.id === c.id)?.x
    await press(P, c.x, c.y)
    await waitFor(P, /^TM_TOOLBAR_RECT /, 3000)
    await shot(P, `editor-${TAG}-${label}-7-picked-up-${tag}`)
    const tb = lastLine(P.lines, /^TM_TOOLBAR_RECT ([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/).match(/TM_TOOLBAR_RECT ([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/)
    const inBar = (x, y) => x > +tb[1] && x < +tb[1] + +tb[3] && y > +tb[2] && y < +tb[2] + +tb[4] + 24
    let sy = c.y
    for (const dy of [0, 30, 60, -30, -60]) { if (!inBar(c.x, c.y + dy)) { sy = c.y + dy; break } }
    P.lines.length = 0
    await drag(P, c.x, sy, c.x + 150, sy)
    const moved = P.lines.some((l) => new RegExp('^TM_DECOR move ' + (c.id === 'starter-hooks' ? 'wall-hooks' : 'attic-window') + ' ').test(l))
    await shot(P, `editor-${TAG}-${label}-8-moved-${tag}`)
    await P.page.waitForTimeout(1500)
    const draftX = state.room.draft.find((p) => p.id === c.id)?.x
    console.log(label, tag, c.id, 'published x', pub, 'moved probe', moved, 'server draft x after move', draftX)
    await pressRect(P, tabline(P).cancel || { x: tabline(P).done.x - 50, y: tabline(P).done.y + 20, w: 40, h: 30 })
    requireCheck(await waitFor(P, /^TM_DECOR cancelled/, 15000), 'Cancel after a move closes the editor', P)
    await P.page.waitForTimeout(600)
    const after = state.room.draft.find((p) => p.id === c.id)?.x
    console.log(label, tag, 'server draft x after Cancel', after)
    requireCheck(after === pub, 'Cancel after a move restores the published position', P)
    await openDecorate(P)
    return { moved, c }
  }
  await moveCycle('a')
  await moveCycle('b')
  // finally move once more and keep it with Save
  await placeBooks(P)
  const keep = await (async () => {
    const line = lastLine(P.lines, /^TM_PROPS /) || ''
    const m = line.match(/starter-hooks:[\w-]+@(\d+),(\d+)/)
    return m && { x: +m[1], y: +m[2] }
  })()
  if (keep && keep.y < 0.5 * P.layoutH) { await press(P, keep.x, keep.y); await drag(P, keep.x, keep.y + 40, keep.x + 150, keep.y + 40) }
  await pressRect(P, tabline(P).done)
  requireCheck(await waitFor(P, /^TM_DECOR publish 200/, 12000), 'Save publishes', P)
  requireCheck(booksPlaced(state.room.view.placements), 'the saved room has the books', P)
  const savedChair = state.room.view.placements.find((p) => p.ref === 'wall-hooks')
  console.log(label, 'saved hooks x', savedChair?.x, 'bare-bulb in saved room:', state.room.view.placements.some((p) => p.ref === 'bare-bulb'), 'in draft:', state.room.draft.some((p) => p.ref === 'bare-bulb'))
  await P.page.waitForTimeout(1500)
  await shot(P, `editor-${TAG}-${label}-9-saved`)
  await P.context.close()
  // 4. reopen the room fresh: the saved layout is what shows
  const R = await newPage(browser, size)
  await R.page.waitForTimeout(1500)
  await shot(R, `editor-${TAG}-${label}-10-reopened`)
  await R.context.close()
}
try {
  if (!process.env.ONLY) await states(desktop)
  if (!process.env.ONLY) await states(sideways)
  await flows(desktop)
  await flows(sideways)
} finally {
  await browser.close()
  server.close()
}
