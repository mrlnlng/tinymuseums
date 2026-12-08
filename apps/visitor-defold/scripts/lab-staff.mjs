// The new staff storyline (docs/staff-storyline.md) in the personal room and one hall talk card:
//   - a fresh closet room starts letter 0, Percy stands by the mailbox, and his delivery opens the
//     letter, then says the after-reading line with [Let's go!] / [Later];
//   - Gus's three choices, and [Build furniture] opening Decorate on the furniture shop; buying a
//     thing and pressing Done gives his Ta-da line;
//   - Ned and Juno say hi; a grown room keeps the staff clear of its door and controls;
//   - Wade's talk card shows his staff face.
// Usage: node scripts/lab-staff.mjs [bundle-dir] [out-dir]   (default: dist/html5-staff-hooks/TinyMuseums)
// Screenshots go to out/lab-staff/<viewport>-<step>.png.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { readFileSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-staff-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-staff')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const prices = Object.fromEntries([...readFileSync(join(app, 'lua/catalog.lua'), 'utf8').matchAll(/\["([^"]+)"\] = \{ price = (\d+)/g)].map((m) => [m[1], +m[2]]))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const EMPTY = () => ({ version: 1, doc: { delivered: [], opened: [], completed: [], counters: {}, seen: {} } })
const state = { letters: EMPTY(), rooms: {}, balance: 500, items: [], writes: [] }
function resetRooms() {
  state.rooms = {}
  for (const [key, view] of Object.entries(fixture)) {
    state.rooms[view.slug] = { view: structuredClone(view), draft: structuredClone(view.placements), version: 1, open: view.open }
  }
}
resetRooms()

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    const room = state.rooms[slug]
    if (!room) return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: { ...room.view, draft: undefined, placements: room.view.placements, open: room.open, canEdit: true } })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-closet' })
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots' && req.method === 'GET') return json(res, 200, { slots: { letters: state.letters } })
  if (path === '/api/me/slots/letters' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (body.doc) state.letters = { version: 1, doc: body.doc }
    state.writes.push({ action: 'letters', body })
    return json(res, 200, state.letters)
  }
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/wallet') return json(res, 200, { balance: state.balance, items: state.items, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/wallet/buy' && req.method === 'POST') {
    const { itemId } = JSON.parse((await readBody(req)) || '{}')
    const price = prices[itemId]
    state.writes.push({ action: 'buy', body: { itemId } })
    if (price === undefined) return json(res, 400, { error: 'unknown_item' })
    if (!state.items.includes(itemId)) {
      if (state.balance < price) return json(res, 402, { error: 'insufficient' })
      state.balance -= price
      state.items = [...state.items, itemId]
    }
    return json(res, 200, { balance: state.balance, items: state.items, bait: {} })
  }
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    const room = state.rooms[rm[1]]
    const action = rm[2]
    if (!room) return json(res, 404, { error: 'not_found' })
    if (!action && req.method === 'GET') return json(res, 200, { slug: rm[1], theme: 'cozy', kind: 'personal', published: room.view.placements, canEdit: true, open: room.open, draft: room.draft, draftVersion: room.version })
    if (req.method !== (action === 'draft' ? 'PUT' : 'POST')) return res.writeHead(405).end()
    const body = JSON.parse((await readBody(req)) || '{}')
    state.writes.push({ action, body })
    if (action === 'open') { room.open = body.open === true; return json(res, 200, { open: room.open }) }
    if (action === 'draft') { room.draft = body.placements; room.version += 1; return json(res, 200, { ok: true, version: room.version }) }
    if (action === 'publish') return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
  }
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/hall') return json(res, 200, { paintings: [], doors: [] })
  if (path === '/api/guestboard') return json(res, 200, { pins: [] })
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  if (path.startsWith('/api/')) return json(res, 200, {})
  if (path.startsWith('/pieces/')) {
    try { const body = await readFile(join(app, 'assets', path.slice(1))); return res.writeHead(200, { 'content-type': 'image/png' }).end(body) }
    catch { return res.writeHead(404).end() }
  }
  try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body) }
  catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const VIEWS = {
  '1366': { width: 1366, height: 768, dpr: 1, touch: false },
  '390': { width: 390, height: 844, dpr: 3, touch: false },
}
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

let page, lines, errors, rect
async function open(vp, query) {
  if (page) await page.context().close().catch(() => {})
  const v = VIEWS[vp]
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.dpr, hasTouch: v.touch, isMobile: v.touch })
  await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, OWNER)
  lines = []; errors = []
  page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const t = m.text().trim()
    if (t.startsWith('TM_')) lines.push(t)
    else if (m.type() === 'error' && !/Failed to load resource|Empty resource path|status of 404|Ignored attempt to cancel a touchstart/.test(t)) errors.push(t)
  })
  await page.goto(base + query, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
}
const mark = () => lines.length
const seen = (from, re) => lines.slice(from).some((l) => re.test(l))
async function waitLine(re, ms = 25000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = [...lines.slice(from)].reverse().find((l) => re.test(l))
    if (hit) return hit
    await page.waitForTimeout(80)
  }
  return null
}
const last = (from, re) => [...lines.slice(from)].reverse().find((l) => re.test(l))
async function tapCss(x, y) {
  const px = rect.x + x, py = rect.y + y
  if (process.env.LAB_DEBUG) {
    const el = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}#${e.id}.${e.className}` : 'none' }, { x: px, y: py })
    console.log('tapCss', px.toFixed(1), py.toFixed(1), 'element', el)
  }
  if (VIEWS[Object.keys(VIEWS).find((k) => VIEWS[k].width === page.viewportSize().width)]?.touch) await page.touchscreen.tap(px, py)
  else { await page.mouse.move(px, py); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
  await page.waitForTimeout(500)
}
async function tapFace(id) {
  const from = mark()
  const end = Date.now() + 15000
  while (Date.now() < end) {
    const line = last(from, new RegExp(`^TM_NPC face ${id} `))
    if (line) {
      const m = /^TM_NPC face \w+ ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
      if (!m) { console.log('bad face line', JSON.stringify(line)); return null }
      if (process.env.LAB_DEBUG) console.log('tap face', line, 'rect', rect, 'at', +m[1], +m[2])
      await tapCss(+m[1], +m[2])
      return line
    }
    await page.waitForTimeout(120)
  }
  return null
}
async function tapChoice(label) {
  // The node and its choice probes are logged in the same frame, so search the whole log: the latest
  // matching pill is the one the open box is showing.
  const line = await waitLine(new RegExp(`^TM_TALK choice \\d+ [\\d.]+ [\\d.]+ [\\d.]+ [\\d.]+ ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), 5000)
  if (!line) return null
  const m = /choice \d+ ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(line)
  await tapCss(+m[1] + +m[3] / 2, +m[2] + +m[4] / 2)
  return line
}
const shot = (vp, name) => page.screenshot({ path: join(out, `${vp}-${name}.png`) })
async function walkRight(ms) {
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(ms)
  await page.keyboard.up('ArrowRight')
  await page.waitForTimeout(700)
}
async function walkLeft(ms) {
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(ms)
  await page.keyboard.up('ArrowLeft')
  await page.waitForTimeout(700)
}

async function personalFlow(vp, slug) {
  state.letters = EMPTY()
  resetRooms()
  state.balance = 500
  state.items = []
  await open(vp, `?room=${slug}&tm=1`)
  const start = await waitLine(/^TM_PERSONAL /, 20000)
  check(Boolean(start), `${vp} ${slug}: the owner's room loads`)
  await page.waitForTimeout(2800) // the arrival iris
  const percy = await waitLine(/^TM_NPC face percy /, 20000)
  if (process.env.LAB_DEBUG) console.log('broom: ' + lines.filter((l) => l.startsWith('TM_BROOM')).join(' | '))
  check(Boolean(percy), `${vp} ${slug}: Percy appears by the mailbox`)
  await shot(vp, 'percy-delivery')
  if (!percy) return
  if (process.env.LAB_DEBUG) {
    await tapCss(600, 300)
    await page.waitForTimeout(800)
    console.log('probes after empty click:', lines.filter((l) => l.startsWith('TM_STAFFTAP')).join(' | '))
  }
  lines.length = 0
  await tapFace('percy')
  if (process.env.LAB_DEBUG) {
    await page.waitForTimeout(700)
    console.log('after percy tap:\n' + lines.slice(-18).join('\n'))
  }
  const delivery = await waitLine(/^TM_TALK node percy 1/, 8000)
  if (process.env.LAB_DEBUG && !delivery) console.log(lines.slice(-30).join('\n'))
  check(Boolean(delivery), `${vp} ${slug}: Percy's delivery line opens with one choice`)
  await page.waitForTimeout(400)
  await shot(vp, 'percy-line')
  const opened = await tapChoice('Tap the envelope to open')
  check(Boolean(opened), `${vp} ${slug}: [Tap the envelope to open] is a pill`)
  const letter = await waitLine(/^TM_LETTER open 0 /, 8000)
  check(Boolean(letter), `${vp} ${slug}: the envelope opens letter 0`)
  await page.waitForTimeout(700)
  await shot(vp, 'letter-0')
  const v = VIEWS[vp]
  await tapCss(v.width / 2 - rect.x, 12)
  const after = await waitLine(/^TM_TALK node percy 2/, 8000)
  check(Boolean(after), `${vp} ${slug}: after reading, Percy says his after-reading line`)
  await page.waitForTimeout(500)
  await shot(vp, 'percy-after')
  const lets = await tapChoice("Let's go!")
  check(Boolean(lets), `${vp} ${slug}: [Let's go!] is a pill`)
  await page.waitForTimeout(700)

  // Gus (and the shop).
  if (slug === 'r-closet' && vp === '390') await walkRight(2100)
  if (process.env.LAB_DEBUG) { await shot(vp, 'after-walk'); console.log('after walk staff: ' + lines.filter((l) => /^TM_NPC face (bram|bun|button) /.test(l)).slice(-3).join(' | '))
    console.log('after walk:\n' + lines.slice(-16).join('\n')) }
  lines.length = 0
  const gus = await tapFace('bram')
  check(Boolean(gus), `${vp} ${slug}: Gus is tappable`)
  const gusNode = await waitLine(/^TM_TALK node bram 3/, 8000)
  check(Boolean(gusNode), `${vp} ${slug}: Gus's three choices are shown`)
  await page.waitForTimeout(400)
  await shot(vp, 'gus-choices')
  const build = await tapChoice('Build furniture')
  check(Boolean(build), `${vp} ${slug}: [Build furniture] is a pill`)
  const drawer = await waitLine(/^TM_DRAWER tab=furniture /, 10000)
  check(Boolean(drawer), `${vp} ${slug}: the drawer opens on the furniture shop`)
  await page.waitForTimeout(900)
  await shot(vp, 'gus-shop')
  const tiles = await waitLine(/^TM_TILES furniture /, 8000)
  const tile = tiles && [...tiles.matchAll(/(prop:[^@]+)@([\d.]+),([\d.]+)/g)].find(Boolean)
  check(Boolean(tile), `${vp} ${slug}: the furniture shop has a buyable thing`)
  if (tile) {
    await tapCss(+tile[2], +tile[3])
    const bought = await waitLine(/^TM_WALLET buy prop:[^ ]+ ok/, 8000)
    check(Boolean(bought), `${vp} ${slug}: buying goes through the wallet`)
  }
  const tabline = await waitLine(/^TM_TABLINE /, 5000)
  const done = tabline && /done=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(tabline)
  check(Boolean(done), `${vp} ${slug}: the Done button is laid out`)
  if (done) {
    await tapCss(+done[1] + +done[3] / 2, +done[2] + +done[4] / 2)
    const built = await waitLine(/^TM_TALK gus built /, 12000)
    check(Boolean(built), `${vp} ${slug}: closing the shop after a purchase gives Gus's Ta-da line`)
    await page.waitForTimeout(500)
    await shot(vp, 'gus-built')
  }
  // Ned and Juno.
  await tapCss(VIEWS[vp].width / 2 - rect.x, VIEWS[vp].height - rect.y - 20) // a tap on the room closes the closing line
  await page.waitForTimeout(600)
  lines.length = 0
  const ned = await tapFace('bun')
  check(Boolean(ned), `${vp} ${slug}: Ned is tappable`)
  const nedNode = await waitLine(/^TM_TALK node bun 1/, 6000)
  check(Boolean(nedNode), `${vp} ${slug}: Ned says hi`)
  await page.waitForTimeout(300)
  await shot(vp, 'ned-hi')
  await tapChoice('Bye')
  await page.waitForTimeout(500)
  lines.length = 0
  const juno = await tapFace('button')
  check(Boolean(juno), `${vp} ${slug}: Juno is tappable`)
  const junoNode = await waitLine(/^TM_TALK node button 1/, 6000)
  check(Boolean(junoNode), `${vp} ${slug}: Juno says hi`)
  await page.waitForTimeout(300)
  await shot(vp, 'juno-hi')
  await tapChoice('Bye')
  await page.waitForTimeout(500)

  // Keyboard focus: Tab walks onto the pills, Enter presses [Build furniture]; closing without
  // buying gives Gus's hold line.
  lines.length = 0
  check(Boolean(await tapFace('bram')), `${vp} ${slug}: Gus is tappable again`)
  const reopened = await waitLine(/^TM_TALK node bram 3/, 6000)
  if (process.env.LAB_DEBUG && !reopened) console.log('after gus tap: ' + lines.slice(-12).join(' | '))
  check(Boolean(reopened), `${vp} ${slug}: Gus's choices reopen`)
  let focused = false
  for (let i = 0; i < 12 && !focused; i++) {
    await page.keyboard.press('Tab')
    await page.waitForTimeout(140)
    focused = seen(0, /^TM_TALK focus choice:1$/)
  }
  check(focused, `${vp} ${slug}: Tab focuses the first pill`)
  if (focused) {
    await page.keyboard.press('Enter')
    check(Boolean(await waitLine(/^TM_DRAWER tab=furniture /, 8000)), `${vp} ${slug}: Enter presses [Build furniture]`)
    const tl = await waitLine(/^TM_TABLINE /, 5000)
    const d = tl && /done=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(tl)
    if (d) {
      await tapCss(+d[1] + +d[3] / 2, +d[2] + +d[4] / 2)
      check(Boolean(await waitLine(/^TM_TALK gus held/, 12000)), `${vp} ${slug}: closing without buying gives the hold line`)
      await page.waitForTimeout(500)
      await shot(vp, 'gus-held')
    } else check(false, `${vp} ${slug}: Done is laid out for the hold line`)
  }
  check(errors.length === 0, `${vp} ${slug}: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
}

async function grownFlow(vp) {
  state.letters = { version: 1, doc: { delivered: [0], opened: [0], completed: [], counters: {}, seen: {} } }
  resetRooms()
  await open(vp, '?room=r-cozy&tm=1')
  check(Boolean(await waitLine(/^TM_PERSONAL /, 20000)), `${vp} grown: the grown room loads`)
  await page.waitForTimeout(2800)
  await walkRight(vp === '390' ? 6000 : 4800)
  const from = mark()
  const gus = await waitLine(/^TM_NPC face bram /, 8000, from)
  check(Boolean(gus), `${vp} grown: Gus stands in the grown room`)
  await page.waitForTimeout(500)
  await shot(vp, 'grown-staff')
  check(errors.length === 0, `${vp} grown: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
}

async function wadeFlow(vp) {
  state.letters = EMPTY()
  await open(vp, '?talk=moss&tm=1')
  // A release page may sit on the landing first; hooks builds still run the intro.
  const intro = await waitLine(/^TM_LANDING open/, 4000)
  if (intro) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500) }
  const card = await waitLine(/^TM_TALK node moss /, 25000)
  check(Boolean(card), `${vp} wade: the talk card opens on Wade's tree`)
  const face = await waitLine(/^TM_FACE npctalk moss 0\.0/, 8000)
  check(Boolean(face), `${vp} wade: Wade's baked staff face is drawn`)
  await page.waitForTimeout(700)
  await shot(vp, 'wade')
  check(errors.length === 0, `${vp} wade: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
}

const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)
for (const vp of Object.keys(VIEWS)) {
  if (ONLY.length && !ONLY.includes(vp)) continue
  await personalFlow(vp, 'r-closet')
  await grownFlow(vp)
  await wadeFlow(vp)
}
await browser.close()
server.close()
console.log(failed ? `FAILED ${failed}` : 'ok')
process.exit(failed ? 1 : 0)
