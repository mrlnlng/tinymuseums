// The personal room's decorations drawer, in the owner's mock-A organisation with mock-B's two rows:
// folder-tabs on the tab line, undo/redo/Done at its right, two rows of big tiles scrolling sideways,
// and the put-away basket at the drawer's right end.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-decor-panel.mjs \
//     dist/html5-hooks/TinyMuseums
//
// It runs the panel at every requested size (owner phone 844x280 @3 insets 47,47,0,21, 828x309,
// 757x283, 844x390, 667x375, 1180x820, 1024x768, 1366x768, 1920x1080), once on the furniture tab and
// once on Wall things, and then exercises place-from-tile, undo/redo and Done, and puts a placed thing
// away by dragging it to the basket. Screenshots, a contact sheet and the 1366-next-to-mock-A
// comparison go to /home/shan/tiny-museum/.omc/handoffs/art-batch/decor.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.env.DECOR_OUT ?? join(app, 'out/decor-panel')
const MOCK = '/home/shan/tiny-museum/.omc/handoffs/art-batch/decor-panel-layout-mock.png'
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
  'finish:floor-oak', 'finish:floor-honey',
]
// Seen after the first drawer visit, so the first screenshots show the "new" sparkle on this one.
const NEW_ITEM = 'prop:side-table'

// Two placements that show the in-room badges in the furniture tab: a chair every copy of which is
// out (all out), and one of two armchairs out (teal ring + house + x2).
function roomView() {
  const view = structuredClone(fixture.closet)
  view.placements.push(
    { id: 'show-chair', kind: 'prop', ref: 'chair', zone: 'floor', x: 2.0 },
    { id: 'show-armchair', kind: 'prop', ref: 'armchair', zone: 'floor', x: 10.2 },
  )
  return view
}

const state = { member: OWNER, items: BASE_ITEMS.slice(), balance: 5000, room: null, writes: [] }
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
  if (path === '/api/wallet/buy' && req.method === 'POST') return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: SLUG })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  const m = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (m) {
    const action = m[2]
    if (!action && req.method === 'GET') {
      return json(res, 200, { slug: SLUG, theme: 'cozy', kind: 'personal', published: room.view.placements, canEdit: true,
        open: true, draft: room.draft, draftVersion: room.version })
    }
    if (!editor) return json(res, 403, { error: 'forbidden' })
    const body = JSON.parse((await readBody(req)) || '{}')
    state.writes.push({ action, body })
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
async function drag(P, x0, y0, x1, y1, steps = 14) {
  const a = pagePoint(P, x0, y0), b = pagePoint(P, x1, y1)
  await P.page.mouse.move(a.x, a.y); await P.page.mouse.down(); await frames(P.page, 2)
  for (let i = 1; i <= steps; i++) { await P.page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps); await frames(P.page, 1) }
  await P.page.mouse.up(); await frames(P.page, 2); await P.page.waitForTimeout(300)
}

let failures = 0
function check(okay, message) {
  console.log(`${okay ? 'ok  ' : 'FAIL'} ${message}`)
  if (!okay) failures++
  return okay
}

const SIZES = [
  { label: 'owner-phone-844x280', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21' },
  { label: '828x309', w: 828, h: 309, dpr: 3, touch: true, insets: '47,47,0,21' },
  { label: '757x283', w: 757, h: 283, dpr: 3, touch: true, insets: '47,47,0,21' },
  { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, insets: '47,47,0,21' },
  { label: '667x375', w: 667, h: 375, dpr: 2, touch: true, insets: '0,0,0,0' },
  { label: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, insets: '0,0,0,0' },
  { label: '1180x820', w: 1180, h: 820, dpr: 1, touch: false, insets: '0,0,0,0' },
  { label: '2200x1000', w: 2200, h: 1000, dpr: 1, touch: false, insets: '0,0,0,0' },
  { label: '1266x420', w: 1266, h: 420, dpr: 1, touch: false, insets: '0,0,0,0' },
  { label: '1024x768', w: 1024, h: 768, dpr: 1, touch: false, insets: '0,0,0,0' },
  { label: '1920x1080', w: 1920, h: 1080, dpr: 1, touch: false, insets: '0,0,0,0' },
]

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
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => { if (process.env.LAB_DEBUG) console.log('PAGEERROR', String(e)) })
  await page.goto(`${base}/?room=${SLUG}&tm=1&nodebug=1&insets=${size.insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const P = { page, context, lines, size }
  await waitFor(P, /^TM_ROOM enter hall/, 90000)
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
  await page.waitForSelector('#tm-toolbar.tm-on #tm-toolbar-home', { state: 'visible', timeout: 30000 })
  await page.click('#tm-toolbar-home')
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
  const x = +idle[1] + 8, y = +idle[2] + 8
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
function props(P) {
  const line = lastLine(P.lines, /^TM_PROPS /) ?? ''
  return line.split(' ').slice(1).map((part) => {
    const m = part.match(/^([^:]+):(.*)@([\d.]+),([\d.]+)$/)
    return m && { id: m[1], ref: m[2], x: +m[3], y: +m[4] }
  }).filter(Boolean)
}

async function shot(P, name) {
  const path = join(out, `${name}.png`)
  await P.page.screenshot({ path })
  console.log(`SHOT ${path}`)
  return path
}

// Mark the base wallet seen in one context, then add a new thing and reuse that context for the first
// screenshot: the tile shows its sparkle until the first placement, as the owner's mock does.
async function baseline(browser, size) {
  state.items = BASE_ITEMS.slice()
  resetRoom()
  const context = await makeContext(browser, size)
  const P = await newPage(browser, size, context)
  await openDecorate(P)
  await waitFor(P, /^TM_TILES /, 8000)
  await P.page.waitForTimeout(800)
  await P.page.close()
  state.items = BASE_ITEMS.concat([NEW_ITEM, NEW_ITEM, NEW_ITEM])
  return context
}

const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

const shots = []
try {
  // The seen baseline is per browser context. Seed one desktop and one phone context; the new
  // side-table then sparkles on that context's first screenshot.
  const runGroup = async (group, baselineLabel) => {
  const firstContext = await baseline(browser, SIZES.find((s) => s.label === baselineLabel))
  for (let gi = 0; gi < group.length; gi++) {
    const size = group[gi]
    const P = await newPage(browser, size, gi === 0 ? firstContext : null)
    await openDecorate(P)
    const t = tabs(P)
    await press(P, t.furniture.x, t.furniture.y)
    await waitFor(P, /^TM_SWITCH furniture$/, 4000)
    await P.page.waitForTimeout(600)
    shots.push({ size, tab: 'furniture', path: await shot(P, `furniture-${size.label}`), rect: P.rect, dpr: size.dpr })
    await switchTo(P, 'all')
    await P.page.waitForTimeout(600)
    shots.push({ size, tab: 'all', path: await shot(P, `all-${size.label}`), rect: P.rect, dpr: size.dpr })
    // A middle category (Plants): the open tab moves along the page, so the fillets must be shown
    // away from the first/last slots too.
    if (size.label === '1366x768' || size.label === '2200x1000') {
      await switchTo(P, 'plants')
      await P.page.waitForTimeout(600)
      shots.push({ size, tab: 'plants', path: await shot(P, `plants-${size.label}`), rect: P.rect, dpr: size.dpr })
    }
    if (size.label === '1366x768') {
      // Exercise the real pointer path without changing the screenshots: place from a tile.
      await switchTo(P, 'furniture')
      await P.page.waitForTimeout(500)
      const list = tiles(P)
      const card = list.find((c) => c.kind === 'prop' && c.ref === 'round-table') ?? list.find((c) => c.kind === 'prop' && c.ref === 'reading-lamp')
      const before = state.room.draft.length
      if (card) {
        await press(P, card.x, card.y)
        check(Boolean(await waitFor(P, /^TM_DECOR place /, 5000)), 'place-from-tile: tapping an item places it in the room')
        await waitFor(P, /^TM_DECOR built /, 20000)
      }
      const line = tabline(P)
      if (line.undo) {
        await press(P, line.undo.x + line.undo.w / 2, line.undo.y + line.undo.h / 2)
        check(Boolean(await waitFor(P, /^TM_DECOR undo /, 4000)), 'undo: the tab-line Undo button steps back')
        await P.page.waitForTimeout(500)
        const afterUndo = state.room.draft.length
        check(afterUndo === before, `undo removes the placed thing (${before} -> ${afterUndo})`)
      }
      const line2 = tabline(P)
      if (line2.redo) {
        await press(P, line2.redo.x + line2.redo.w / 2, line2.redo.y + line2.redo.h / 2)
        check(Boolean(await waitFor(P, /^TM_DECOR redo /, 4000)), 'redo: the tab-line Redo button brings it back')
        await P.page.waitForTimeout(500)
        check(state.room.draft.length === before + 1, `redo restores the placed thing (${state.room.draft.length})`)
      }
      // Put the placed thing away by dragging it to the basket, then undo that.
      let placed
      for (let i = 0; i < 20 && !placed; i++) {
        placed = props(P).find((p) => p.ref === card?.ref && p.id.includes('new'))
          ?? props(P).find((p) => p.ref === card?.ref)
        if (!placed) await P.page.waitForTimeout(300)
      }
      if (placed && line2.done) {
        const basketTop = /basket=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(lastLine(P.lines, /^TM_DRAWER /))
        const bx = +basketTop[1] + +basketTop[3] / 2, by = +basketTop[2] + +basketTop[4] / 2
        await drag(P, placed.x, placed.y, bx, by)
        check(Boolean(await waitFor(P, /^TM_DECOR away .* drawer/, 5000)), 'put away: dragging a placed thing to the basket returns it')
        for (let i = 0; i < 25 && state.room.draft.length !== before; i++) await P.page.waitForTimeout(200)
        check(state.room.draft.length === before, `the basket removes it from the room (${state.room.draft.length})`)
        const line3 = tabline(P)
        await press(P, line3.undo.x + line3.undo.w / 2, line3.undo.y + line3.undo.h / 2)
        check(Boolean(await waitFor(P, /^TM_DECOR undo /, 4000)), 'undo also brings a put-away thing back')
      }
      // Done: the tab-line pink button publishes the draft.
      await P.page.waitForTimeout(500)
      const line3 = tabline(P)
      await press(P, line3.done.x + line3.done.w / 2, line3.done.y + line3.done.h / 2)
      check(Boolean(await waitFor(P, /^TM_DECOR publish 200/, 12000)), 'Done: the pink tab-line button publishes the room')
      check(state.room.view.placements.length === state.room.draft.length, 'the published room matches the draft')
      await P.page.waitForTimeout(900)
      shots.push({ size, tab: 'done', path: await shot(P, 'done-1366x768'), rect: P.rect, dpr: size.dpr })
    }
    await P.context.close()
  }
  }
  await runGroup(SIZES.filter((s) => !s.touch), '1366x768')
  await runGroup(SIZES.filter((s) => s.touch), 'owner-phone-844x280')
} finally {
  await browser.close()
  server.close()
}

// Contact sheet: a uniform cell per size (the phone stage is letterboxed in the same 16:9 cell as a
// desktop shot) and the 1366-next-to-mock-A comparison.
const cellW = 500, cellH = 300, capH = 22, gap = 12
async function fitted(item) {
  const d = item.dpr
  const crop = { left: Math.round(item.rect.x * d), top: Math.round(item.rect.y * d),
    width: Math.round(item.rect.width * d), height: Math.round(item.rect.height * d) }
  return sharp(item.path).extract(crop).resize({ width: cellW, height: cellH, fit: 'inside' }).png().toBuffer()
}
const rows = ['furniture', 'all'].map((tab) => ({ tab, imgs: shots.filter((s) => s.tab === tab) }))
const sheetW = gap + Math.max(...rows.map((r) => r.imgs.length)) * (cellW + gap)
const sheetH = gap + rows.length * (cellH + capH + gap)
const composites = []
for (let r = 0; r < rows.length; r++) {
  const row = rows[r]
  const top = gap + r * (cellH + capH + gap)
  const label = row.tab === 'furniture' ? 'Furniture tab active' : 'All tab active (two rows scroll sideways)'
  composites.push({ input: Buffer.from(`<svg width="${sheetW}" height="24"><text x="${gap}" y="18" font-family="sans-serif" font-size="15" font-weight="700" fill="#4a2e22">${label}</text></svg>`), left: 0, top: Math.round(top - 24) })
  for (let c = 0; c < row.imgs.length; c++) {
    const item = row.imgs[c]
    const img = await fitted(item)
    const meta = await sharp(img).metadata()
    const left = Math.round(gap + c * (cellW + gap))
    const y = Math.round(top + (cellH - meta.height) / 2)
    composites.push({ input: img, left: Math.round(left + (cellW - meta.width) / 2), top: y })
    composites.push({ input: Buffer.from(`<svg width="${cellW}" height="${capH}"><text x="2" y="16" font-family="sans-serif" font-size="12" fill="#6d402e">${item.size.label}</text></svg>`), left, top: Math.round(top + cellH) })
  }
}
await sharp({ create: { width: sheetW, height: sheetH, channels: 4, background: '#f4e8d2' } }).composite(composites).png().toFile(join(out, 'sheet.png'))
console.log(`SHOT ${join(out, 'sheet.png')}`)

const ours = shots.find((s) => s.tab === 'all' && s.size.label === '1366x768').path
const our = await sharp(ours).resize({ width: 1280 }).png().toBuffer()
const ourMeta = await sharp(our).metadata()
const mock = await sharp(MOCK).resize({ width: 1280 }).png().toBuffer()
const mockMeta = await sharp(mock).metadata()
const cmpW = 1280 + 2 * gap
const cmp = await sharp({ create: { width: cmpW, height: mockMeta.height + ourMeta.height + 92, channels: 4, background: '#f4e8d2' } })
  .composite([
    { input: Buffer.from(`<svg width="${cmpW}" height="26"><text x="${gap}" y="20" font-family="sans-serif" font-size="16" font-weight="700" fill="#4a2e22">Mock A (organisation reference)</text></svg>`), left: 0, top: 4 },
    { input: mock, left: gap, top: 32 },
    { input: Buffer.from(`<svg width="${cmpW}" height="26"><text x="${gap}" y="20" font-family="sans-serif" font-size="16" font-weight="700" fill="#4a2e22">Ours 1366x768: All tab, two rows, basket at the right</text></svg>`), left: 0, top: mockMeta.height + 42 },
    { input: our, left: gap, top: mockMeta.height + 70 },
  ]).png().toFile(join(out, 'compare-1366-vs-mock.png'))
console.log(`SHOT ${join(out, 'compare-1366-vs-mock.png')}`)

if (failures > 0) {
  console.error(`${failures} check(s) failed`)
  process.exit(1)
}
console.log('all checks ok')
