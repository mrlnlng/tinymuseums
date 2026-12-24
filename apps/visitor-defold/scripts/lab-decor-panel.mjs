// Room editor browser lab. Build with bench/defold/test-hooks.settings, then pass the bundle path.
// MARKET=390x844,1366x768 checks only the drawer's market, at those sizes; MARKET=gus and MARKET=guest its other ways in.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.env.DECOR_OUT ?? join(app, 'out/decor-panel')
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
const PRICES = Object.fromEntries([...readFileSync(join(app, 'lua/catalog.lua'), 'utf8').matchAll(/\["([^"]+)"\] = \{ price = (\d+)/g)].map((m) => [m[1], +m[2]]))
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
    if (state.sells) {
      const { itemId, have } = JSON.parse(await readBody(req))
      // The server's rule: one more only when the buyer said how many they have, and that is still so.
      const owned = state.items.filter((i) => i === itemId).length
      if (have === undefined ? owned > 0 : owned > have) return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
      const cost = PRICES[itemId]
      if (cost > state.balance) return json(res, 402, { error: 'insufficient', balance: state.balance, items: state.items })
      state.balance -= cost
      state.items.push(itemId)
    }
    return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') return me ? json(res, 200, { slug: SLUG }) : json(res, 401, { error: 'unauthorized' })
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
const desktop = { label: 'desktop', w: 1366, h: 768, dpr: 1, touch: false, insets: '0,0,0,0' }
const phone = { label: 'phone', w: 390, h: 844, dpr: 2, touch: true, insets: '0,0,24,21' }
const sideways = { label: 'landscape', w: 844, h: 280, dpr: 2, touch: true, insets: '47,47,0,21' }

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
  await page.goto(`${base}/?${state.member ? `room=${SLUG}&` : ''}tm=1&nodebug=1&insets=${size.insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const P = { page, context, lines, size }
  await waitFor(P, /^TM_ROOM enter hall/, 90000)
  if (size.touch && size.w > size.h && size.h <= 500) {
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
  const personal = await waitFor(P, new RegExp(`^TM_PERSONAL ${state.member ? SLUG : 'demo-room'} `), 30000)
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

const cards = async (P, open) => {
  await waitFor(P, new RegExp(`^TM_MARKET ${open ? 'open' : 'closed'}$`), 4000)
  await P.page.waitForTimeout(500)
  return tiles(P)
}
async function market(w, h) {
  const touch = w < 1200, short = Math.min(w, h) < 600
  const size = { label: `market-${w}x${h}`, w, h, dpr: short ? 2 : 1, touch, insets: short && w > h ? '47,47,0,21' : short ? '0,0,24,21' : '0,0,0,0' }
  const P = await newPage(browser, size)
  await openDecorate(P)
  const drawer = () => lastLine(P.lines, /^TM_DRAWER /)
  const button = () => { const [x, y, w, h] = drawer().match(/basket=([\d.,]+)/)[1].split(',').map(Number); return { x, y, w, h } }
  const toggle = async (open) => { P.lines.push('--'); await pressRect(P, button()); return cards(P, open) }
  const own = tiles(P)
  requireCheck(own.length > 0 && own.every((c) => state.items.includes(`prop:${c.ref}`)), `${size.label} the drawer opens on what they own`, P)
  await shot(P, `${size.label}-own`)
  const sold = await toggle(true)
  requireCheck(/market=true/.test(drawer()) && sold.length > own.length, `${size.label} the button opens the market`, P)
  const first = sold.find((c) => PRICES[`prop:${c.ref}`] > 0 && !state.items.includes(`prop:${c.ref}`))
  requireCheck(!sold.some((c) => c.ref === 'cottage-stump-low'), `${size.label} one stump, not two`, P)
  requireCheck(!state.items.includes(`prop:${first.ref}`) && sold.some((c) => c.ref === 'mug') && sold.some((c) => c.ref === 'coastal-armchair'), `${size.label} it lists everything sold, for sale first`, P)
  await shot(P, `${size.label}-open`)
  const cost = PRICES[`prop:${first.ref}`], before = state.balance
  await press(P, first.x, first.y)
  requireCheck(await waitFor(P, /^TM_TOAST .* is yours!/, 5000), `${size.label} a tap buys it and says so`, P)
  requireCheck(cost > 0 && state.balance === before - cost && state.items.includes(`prop:${first.ref}`), `${size.label} for its price, ${cost}`, P)
  await P.page.waitForTimeout(500)
  await shot(P, `${size.label}-bought`)
  // Another of the same: the first tap says how many they have, the second buys it.
  const copies = () => state.items.filter((i) => i === `prop:${first.ref}`).length
  const again = tiles(P).find((c) => c.ref === first.ref)
  requireCheck(Math.abs(again.x - first.x) < 2 && Math.abs(again.y - first.y) < 2, `${size.label} the tile stays where it was`, P)
  await press(P, again.x, again.y)
  await P.page.waitForTimeout(500)
  requireCheck(copies() === 1 && state.balance === before - cost, `${size.label} a tap on one they have only asks`, P)
  await shot(P, `${size.label}-again`)
  P.lines.push('--')
  await press(P, again.x, again.y)
  requireCheck(await waitFor(P, /^TM_TOAST .* you have 2 now!/, 5000) && copies() === 2 && state.balance === before - 2 * cost, `${size.label} a second tap buys another`, P)
  await P.page.waitForTimeout(400)
  await shot(P, `${size.label}-two`)
  state.balance = 1
  const next = tiles(P).find((c) => PRICES[`prop:${c.ref}`] > 1 && !state.items.includes(`prop:${c.ref}`))
  const buys = state.buys
  await press(P, next.x, next.y)
  requireCheck(await waitFor(P, /^TM_TOAST Not enough stamps/, 5000) && state.buys === buys + 1, `${size.label} short of stamps, it says so`, P)
  requireCheck(!state.items.includes(`prop:${next.ref}`), `${size.label} and nothing is bought`, P)
  await P.page.waitForTimeout(300)
  await shot(P, `${size.label}-short`)
  await switchTo(P, 'surfaces')
  requireCheck(tiles(P).some((c) => c.ref === 'wallpaper-space'), `${size.label} the market stays open on the next tab`, P)
  await shot(P, `${size.label}-surfaces`)
  await switchTo(P, 'furniture')
  const mine = await toggle(false)
  requireCheck(/market=false/.test(drawer()) && mine.some((c) => c.ref === first.ref) && mine.every((c) => state.items.includes(`prop:${c.ref}`)), `${size.label} back to what they own, the new piece with it`, P)
  requireCheck(!P.lines.some((l) => l.includes('ERROR:SCRIPT')), `${size.label} no script errors`, P)
  await P.context.close()
}

// Gus's [Build furniture] opens the drawer straight on the market.
async function gusMarket() {
  const P = await newPage(browser, desktop)
  for (let i = 0; i < 4 && !last(P.lines, /^TM_TALK node bram/); i++) {
    const face = await waitFor(P, /^TM_NPC face bram ([\d.]+) ([\d.]+) /, 10000)
    await press(P, +face[1], +face[2])
    await waitFor(P, /^TM_TALK node bram/, 3000)
  }
  const build = await waitFor(P, /^TM_TALK choice \d+ ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) Build furniture$/, 5000)
  requireCheck(build, 'Gus offers to build furniture', P)
  await P.page.waitForTimeout(500)
  await pressRect(P, { x: +build[1], y: +build[2], w: +build[3], h: +build[4] })
  requireCheck(await waitFor(P, /^TM_DRAWER tab=furniture .* market=true/, 10000), 'and opens the market', P)
  await P.page.waitForTimeout(1200)
  requireCheck(tiles(P).some((c) => c.ref === 'coastal-armchair'), 'with furniture for sale', P)
  await shot(P, 'market-gus')
  await P.context.close()
}
// A guest in the demo room has no stamps to spend: the button says what to do instead.
async function guestMarket() {
  state.member = null
  const P = await newPage(browser, desktop)
  await openDecorate(P)
  const [x, y, w, h] = lastLine(P.lines, /^TM_DRAWER /).match(/basket=([\d.,]+)/)[1].split(',').map(Number)
  await pressRect(P, { x, y, w, h })
  requireCheck(await waitFor(P, /^TM_TOAST Create an account to shop/, 4000), 'a guest is asked to make an account', P)
  requireCheck(/market=false/.test(lastLine(P.lines, /^TM_DRAWER /)), 'and the market stays shut', P)
  await shot(P, 'market-guest')
  await P.context.close()
}

try {
  if (process.env.MARKET === 'gus' || process.env.MARKET === 'guest') {
    await (process.env.MARKET === 'gus' ? gusMarket() : guestMarket())
    console.log('all ok')
    await browser.close()
    process.exit(0)
  }
  if (process.env.MARKET) {
    state.sells = true
    for (const size of process.env.MARKET.split(',')) {
      resetRoom()
      state.items = BASE_ITEMS.slice()
      state.balance = 500
      await market(...size.split('x').map(Number))
    }
    console.log('all ok')
    await browser.close()
    process.exit(0)
  }
  const P = await newPage(browser, desktop)
  await P.page.waitForTimeout(700)
  await shot(P, 'room-desktop')
  await openDecorate(P)
  requireCheck(Object.keys(tabs(P)).join(',') === 'furniture,wall,surfaces,lights,plants', 'five ordered category tabs', P)
  requireCheck(!tiles(P).some((c) => c.ref === 'armchair'), 'already-placed furniture is hidden', P)
  requireCheck(new Set(tiles(P).map((c) => c.y)).size === 2, 'the drawer shows two rows', P)
  await shot(P, 'decor-desktop')
  await switchTo(P, 'surfaces')
  requireCheck(tiles(P).some((c) => c.kind === 'floor') && tiles(P).some((c) => c.kind === 'finish'), 'walls and floors share a tab', P)
  await shot(P, 'surfaces-desktop')

  await switchTo(P, 'wall')
  const book = tiles(P).find((c) => c.ref === 'reading-wall-books')
  requireCheck(book, 'the supplied wall books are available to place', P)
  await press(P, book.x, book.y)
  await shot(P, 'place-desktop')
  await press(P, P.layoutW * 0.48, P.layoutH * 0.16)
  requireCheck(await waitFor(P, /^TM_DECOR drop reading-wall-books /, 4000), 'select a tile and tap the room to place it', P)
  const books = await waitFor(P, /^TM_PROPS .*:reading-wall-books@/, 4000)
  const [, booksX, booksY] = books?.input.match(/:reading-wall-books@(\d+),(\d+)/) ?? []
  requireCheck(booksX && booksY, 'the placed books have a visible position', P)
  await press(P, Number(booksX) + 18, Number(booksY))
  const toolbar = await waitFor(P, /^TM_TOOLBAR_RECT /, 4000)
  requireCheck(toolbar, 'placement shows the object controls', P)
  const controlX = (id) => Number(toolbar.input.match(new RegExp(` ${id}=(-?[\\d.]+),`))?.[1])
  const [plus, minus, flip, away] = ['plus', 'minus', 'flip', 'away'].map(controlX)
  requireCheck(plus < minus && minus < flip && flip < away, 'placement controls are grow, shrink, mirror, and put away', P)
  await shot(P, 'placement-controls-desktop')
  requireCheck(!tiles(P).some((c) => c.ref === 'reading-wall-books'), 'a newly placed item disappears', P)
  await pressRect(P, tabline(P).undo)
  requireCheck(await waitFor(P, /^TM_DECOR undo /, 4000), 'Undo brings the item back', P)
  requireCheck(tiles(P).some((c) => c.ref === 'reading-wall-books'), 'Undo restores the storage tile', P)
  await pressRect(P, tabline(P).redo)
  requireCheck(await waitFor(P, /^TM_DECOR redo /, 4000), 'Redo reapplies the placement', P)

  await openThemes(P)
  await themeAction(P, 'themes', 'theme:1')
  await shot(P, 'themes-desktop')
  await themeAction(P, 'themes', 'theme-choose')
  await shot(P, 'theme-pieces-desktop')
  await themeAction(P, 'pieces', 'theme-confirm')
  requireCheck(await waitFor(P, /^TM_DECOR pack cozy things=8 skipped=0/, 4000), 'Reading Nook lays out all eight owned pieces', P)
  await P.page.waitForTimeout(900)
  await shot(P, 'reading-desktop')
  await pressRect(P, tabline(P).done)
  requireCheck(await waitFor(P, /^TM_DECOR publish 200/, 12000), 'Save publishes the room and closes the editor', P)
  requireCheck(state.room.view.placements.some((p) => p.ref === 'wallpaper-reading-floral'), 'the published room keeps the Reading Nook wallpaper', P)
  const batch = await waitFor(P, /^TM_BUILD_BATCH 0\/(\d+) 0\.000/, 5000)
  requireCheck(batch && +batch[1] > 1, 'the room tracks all queued builds together from zero', P)
  const fade = await waitFor(P, /^TM_BUILD_OPACITY (\S+) \S+ 0 (\d\.\d+)/, 5000)
  requireCheck(fade && +fade[2] === 0.25, 'construction starts with the prop visible at 25% opacity', P)
  await shot(P, 'build-translucent-desktop')
  const samples = () => P.lines.map((line) => line.match(/^TM_BUILD_OPACITY (\S+) \S+ (\d) (\d\.\d+)/))
    .filter((sample) => sample?.[1] === fade[1])
  for (const step of [1, 2, 3, 4]) {
    const target = new RegExp(`^TM_BUILD_OPACITY (\\S+) \\S+ ${step} `)
    requireCheck(await waitFor(P, target, 15000), `Juno reaches construction step ${step}`, P)
    if (step === 2) await shot(P, 'build-in-progress-desktop')
  }
  const opacities = samples().map((sample) => +sample[3])
  requireCheck(opacities.length === 5 && opacities[4] === 1 && opacities.slice(1).every((value, i) => value > opacities[i]),
    'the prop becomes steadily more solid until it is fully opaque', P)
  const firstDone = await waitFor(P, new RegExp(`^TM_BUILD_BATCH 1/${batch[1]} ([0-9.]+)`), 5000)
  requireCheck(firstDone && +firstDone[1] > 0 && +firstDone[1] < 1,
    'completing one item advances the shared tracker without resetting it', P)
  await P.context.close()

  for (const size of [phone, sideways]) {
    resetRoom()
    const device = await newPage(browser, size)
    await openDecorate(device)
    requireCheck(new Set(tiles(device).map((c) => c.y)).size === 2, `two rows on ${size.label}`, device)
    await shot(device, `decor-${size.label}`)
    await openThemes(device)
    await shot(device, `themes-${size.label}`)
    await device.context.close()
  }

  resetRoom()
  state.writes = []
  state.buys = 0
  state.repairFails = true
  const repairs = [
    { id: 'mess-stain', kind: 'mess', ref: 'stain', zone: 'wall', x: 2.25, y: 2.25 },
    { id: 'mess-floor-wear', kind: 'mess', ref: 'floor-wear', zone: 'floor', x: 6 },
  ]
  state.room.draft.push(...repairs)
  state.room.view.placements.push(...repairs)
  state.room.view.dust = [
    { id: 'dust-1', ref: 'dust', zone: 'floor', x: 1.25 },
    { id: 'dust-2', ref: 'dust', zone: 'floor', x: 8 },
  ]
  const repair = await newPage(browser, phone)
  const targetFor = async (id) => {
    const targets = lastLine(repair.lines, /^TM_REPAIR_TARGETS /)
    const point = targets?.split(' ').find((p) => p.startsWith(id + '@'))?.split('@')[1]
    requireCheck(point, `repair marker visible for ${id}`, repair)
    return point.split(',').map(Number)
  }
  await repair.page.waitForTimeout(400)
  await press(repair, ...await targetFor('mess-stain'))
  requireCheck(await waitFor(repair, /^TM_BROOM repair failed mess-stain 503/, 5000), 'a failed repair leaves the spot available to retry', repair)
  requireCheck(state.room.draft.some((p) => p.id === 'mess-stain'), 'failed repair does not remove the stain', repair)
  await shot(repair, 'repair-retry-phone')
  state.repairFails = false
  await press(repair, ...await targetFor('mess-stain'))
  requireCheck(await waitFor(repair, /^TM_BROOM repaired mess-stain/, 5000), 'one tap repairs the stain while dust is still there', repair)
  await press(repair, ...await targetFor('mess-floor-wear'))
  requireCheck(await waitFor(repair, /^TM_BROOM repaired mess-floor-wear/, 5000), 'the floor marker repairs the full floor in one tap', repair)
  requireCheck(state.writes.length === 3 && state.writes.every((w) => w.action === 'repair') && state.buys === 0,
    'repairs use their own saves, with no purchase, room draft, or publish step', repair)
  requireCheck(state.room.view.placements.every((p) => p.kind !== 'mess'), 'both repairs are saved in the visible room', repair)
  await shot(repair, 'repairs-finished-phone')
  const dust = await waitFor(repair, /^TM_BROOM dust .*dust-1:dust@(-?[\d.]+),(-?[\d.]+)/, 5000)
  requireCheck(dust, 'the dust can be tapped directly', repair)
  await press(repair, +dust[1], +dust[2])
  requireCheck(await waitFor(repair, /^TM_BROOM swept dust-1 left=1/, 5000), 'the dust counter has one spot left', repair)
  await shot(repair, 'dust-progress-phone')
  await repair.context.close()
} finally {
  await browser.close()
  server.close()
}
