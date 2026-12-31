// The Advent Hunt end to end on a hooks build, against a small server that merges with the real core slot:
// guest line, ask card, nothing hidden before START, finding in each room, hanging, moving, taking down,
// a save that fails first, a reload, and the finished tree.
// Usage: node --no-warnings scripts/lab-advent.mjs <out-dir> [flow] [all] [spots] [sizes]   (SETTINGS=bench/defold/test-hooks.settings build first)
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, hallPlan, pieceFile, guestNotes } from './fixture-hall.mjs'
import { advent } from '../../../packages/core/src/slots/advent.ts'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.env.BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[2]
if (!out) throw new Error('an out dir is needed')
const parts = process.argv.slice(3)
const want = (name) => parts.length === 0 || parts.includes(name)
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const HALL = hallPlan(), U = HALL.U
const ITEMS = JSON.parse(await readFile(join(app, 'test/advent-items.json'), 'utf8').catch(() => '[]'))

// One server per session, so sessions can run side by side.
async function serve(state) {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
    path = path.replace(/^\/museum(\/(pond|atelier)(?=\/|$))?\/?/, '/')
    if (path.endsWith('/')) path += 'index.html'
    const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
    if (path === '/api/bootstrap') return json(200, JSON.parse(bootstrap()))
    if (path === '/api/hall') { const b = hallPage(req.url); return b ? json(200, JSON.parse(b)) : json(400, {}) }
    if (path === '/api/me') return json(200, { member: state.member ? { id: state.member } : null })
    if (path === '/api/me/slots') return json(200, { slots: state.doc ? { advent: { version: 1, doc: state.doc } } : {} })
    if (path === '/api/me/slots/advent' && req.method === 'PUT') {
      const body = await read()
      state.puts++
      if (state.fail > 0) { state.fail--; return json(503, {}) }
      const doc = advent.parse(body?.doc)
      if (!doc) { state.bad.push(body); return json(400, { error: 'invalid' }) }
      state.doc = advent.merge(state.doc ?? advent.empty(), doc)
      return json(200, { version: 1, doc: state.doc })
    }
    if (path === '/api/guestboard') return json(200, guestNotes())
    if (path === '/api/rooms/hall') return json(200, { canEdit: false, open: true })
    if (path.startsWith('/api/')) { for await (const _ of req); return json(404, {}) }
    try {
      const file = path.startsWith('/pieces/') ? pieceFile(path) : join(root, path)
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
    } catch { if (!res.headersSent) res.writeHead(404).end() }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { base: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close() } }
}

const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })
let failed = 0
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++ }

async function session(vp, state, room) {
  const srv = await serve(state)
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr ?? 1, hasTouch: !!vp.touch, isMobile: !!vp.touch })
  await ctx.addInitScript(() => { try { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); sessionStorage.setItem('tiny-museum:swipe-hint', '1') } catch {} })
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => lines.push(m.text().trim()))
  const s = { page, lines, vp, state }
  s.load = async (r = room) => {
    s.from = lines.length
    s.room = r || 'hall'
    await page.goto(srv.base + (r && r !== 'hall' ? `museum/${r}` : '') + '?tm=1', { waitUntil: 'domcontentloaded' })
    if (!await s.wait(/^TM_ADVENT_CAM/, s.from, 30000)) throw new Error(`${r}: no camera. ` + lines.slice(s.from).slice(-8).join(' | '))
    await s.wait(/^TM_ADVENT state=(ready|guest)/, s.from, 15000)
    await page.waitForTimeout(3500)
    if (vp.touch && vp.w > vp.h) await page.getByText('Keep playing sideways').click({ timeout: 3000 }).catch(() => {})
  }
  s.wait = async (re, from = 0, ms = 6000) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.slice(from).find((l) => re.test(l))
      if (hit || Date.now() > end) return hit ?? null
      await page.waitForTimeout(60)
    }
  }
  s.last = (re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
  s.shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })
  // Onto the hall's floor below world x, y: the Great hall has two.
  s.goto = async (x, y = 0) => {
    const r = HALL.rooms.find((r) => x <= r.x1) ?? HALL.rooms.at(-1), floor = r.balcony && y >= r.balcony ? r.balcony : r.y0
    await page.evaluate((h) => { window.__tmHook = h }, `goto:${Math.min(Math.max(x, r.x0 + 60 * U), r.x1 - 60 * U).toFixed(4)},${floor.toFixed(4)}`); await page.waitForTimeout(1200)
  }
  s.tap = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up(); await page.waitForTimeout(500) }
  s.drag = async (a, b) => {
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.waitForTimeout(90)
    for (let i = 1; i <= 8; i++) { await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await page.waitForTimeout(30) }
    await page.mouse.up(); await page.waitForTimeout(500)
  }
  // A stop's or tree point's place on the page: the UI speaks layout px, which a sideways phone shrinks.
  s.scale = () => page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); const l = window.__tmLayout ?? { w: r.width }; return { x: r.x, y: r.y, k: r.width / l.w } })
  s.stop = async (id) => { const m = s.last(new RegExp(`^TM_ADVENT_UI stop ${id} (\\S+) (\\S+)`)); if (!m) return null; const f = await s.scale(); return { x: f.x + m[1] * f.k, y: f.y + m[2] * f.k } }
  s.onTree = async (x, y) => { const m = s.last(/^TM_ADVENT_UI view \w+ tree (\S+) (\S+) (\S+) (\S+)/); const f = await s.scale(); return { x: f.x + (+m[1] + x / 1000 * m[3]) * f.k, y: f.y + (+m[2] + y / 1000 * m[4]) * f.k } }
  // World point -> page, from the room's own camera line; the hall's rooms are framed each its own way, so it is asked.
  s.world = async (x, y) => {
    let m = s.last(/^TM_ADVENT_CAM (\S+) (\S+) (\S+)/)
    if (s.room === 'hall') {
      const from = lines.length
      await page.evaluate(() => { window.__tmHook = 'world' })
      const line = await s.wait(/^TM_WORLD camera /, from)
      if (line) { const [cx, cy, , h] = line.split(' ').slice(2); m = [0, cx, cy, h] }
    }
    const c = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height } })
    return { x: c.x + (x - m[1]) * c.h / m[3], y: c.y - (y - m[2]) * c.h / m[3] }
  }
  s.close = async () => { await ctx.close(); srv.close() }
  await s.load()
  return s
}
const fresh = (over = {}) => ({ member: '11111111-1111-4111-8111-111111111111', doc: null, puts: 0, fail: 0, bad: [], ...over })
const DESK = { w: 1366, h: 768 }
// The Christmas tree in the foyer, from beside it.
const tree = async (s) => {
  const at = HALL.stands.find((t) => t.id === 'christmas-tree')
  await s.goto(at.x - 170 * U)
  const p = await s.world(at.x, at.y + 150 * U)
  await s.tap(p.x, p.y)
}
const fullDoc = (n, hung = n) => ({ started: 5, found: ITEMS.slice(0, n).map((_, i) => i + 1),
  hung: Object.fromEntries(ITEMS.slice(0, hung).map((it, i) => [i + 1, { v: { x: it.x, y: it.y }, at: 10 + i }])) })

async function flow() {
  const g = await session(DESK, fresh({ member: null }))
  await tree(g)
  check(await g.wait(/hint Sign in to decorate/), 'a guest at the tree gets the sign-in line')
  await g.shot('flow-guest')
  check(!g.last(/^TM_ADVENT_UI view/), 'and no card')
  await g.close()

  const st = fresh()
  const s = await session(DESK, st)
  check(s.last(/^TM_ADVENT_TREATS hall (\d+)/)?.[1] !== undefined ? s.last(/^TM_ADVENT_TREATS hall (\d+)/)[1] === '0' : true, 'nothing hides before START')
  await tree(s)
  check(await s.wait(/view ask/), 'the first tap asks')
  await s.shot('flow-ask')
  let p = await s.stop('close'); await s.tap(p.x, p.y)
  check(st.puts === 0 && s.last(/^TM_ADVENT_UI (\S+)/)[1] === 'close', 'Not now changes nothing')
  await tree(s)
  await s.page.keyboard.press('Tab'); await s.page.waitForTimeout(200); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(400) // by keyboard
  check(await s.wait(/view decorate/), 'START opens the calendar')
  await s.page.waitForTimeout(400)
  check(st.doc?.started > 0 && st.doc.found.length === 0, 'and saves the start')
  await s.shot('flow-started')
  await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(300)

  // Find the first treat of each room; the hall's save is refused once and must go again by itself.
  for (const room of ['hall', 'atelier', 'pond']) {
    if (room !== 'hall') await s.load(room)
    const t = s.lines.map((l) => /^TM_ADVENT_TREAT (\w+) (\d+) (\S+) (\S+)/.exec(l)).filter((m) => m && m[1] === room).at(-1)
    if (!t) { check(false, `${room}: a treat is out`); continue }
    const before = st.doc.found.length
    if (room === 'hall') {
      // Seen from too far, a treat is only walked to.
      await s.goto(+t[3] + (+t[3] - HALL.rooms.find((r) => +t[3] <= r.x1).x0 > 900 * U ? -450 : 450) * U, +t[4])
      const far = await s.world(+t[3], +t[4])
      await s.tap(far.x, far.y); await s.page.waitForTimeout(400)
      check(st.doc.found.length === before, `hall: treat ${t[2]} is not taken from across the room`)
      st.fail = 1; await s.goto(+t[3] + 100 * U, +t[4])
    } else await s.page.waitForTimeout(500)
    let at = await s.world(+t[3], +t[4])
    for (let i = 0; i < 40 && (at.x < 60 || at.x > DESK.w - 60); i++) { await s.page.keyboard.down(at.x < 60 ? 'ArrowLeft' : 'ArrowRight'); await s.page.waitForTimeout(400); await s.page.keyboard.up(at.x < 60 ? 'ArrowLeft' : 'ArrowRight'); await s.page.waitForTimeout(500); at = await s.world(+t[3], +t[4]) }
    await s.tap(at.x, at.y)
    check(await s.wait(/hint You found/, 0, 3000), `${room}: treat ${t[2]} is found with a line`)
    await s.shot(`flow-found-${room}`)
    if (room === 'hall') await s.page.waitForTimeout(5500) // the refused save goes again
    check(st.doc.found.length === before + 1, `${room}: and saved`)
  }
  await s.load('')
  await tree(s)
  const day = st.doc.found[0], other = st.doc.found[1]
  await s.drag(await s.stop(`treat${day}`), await s.onTree(500, 450))
  check(Math.abs(st.doc.hung[day]?.v?.x - 500) < 15 && Math.abs(st.doc.hung[day]?.v?.y - 450) < 15, 'a dragged treat hangs where it was dropped')
  p = await s.stop(`treat${other}`); await s.tap(p.x, p.y)
  check(st.doc.hung[other]?.v?.x === ITEMS[other - 1].x, 'a tapped treat hangs at its own spot')
  await s.shot('flow-hung')
  await s.drag(await s.onTree(500, 450), await s.onTree(420, 600))
  check(Math.abs(st.doc.hung[day].v.x - 420) < 15, 'a hung treat moves')
  const kept = JSON.stringify(st.doc.hung[day])
  await s.drag(await s.onTree(420, 600), { x: 40, y: 400 })
  check(JSON.stringify(st.doc.hung[day]) === kept, 'a drop on the wall leaves it where it was')
  await s.load(''); await tree(s)
  await s.shot('flow-reloaded')
  await s.drag(await s.onTree(420, 600), { x: 1000, y: 600 })
  check(st.doc.hung[day].v === null, 'dragged to the calendar it comes down (after a reload)')
  check(st.bad.length === 0, 'the server refused no doc')
  await s.close()

  const last = fresh({ doc: fullDoc(22, 21) })
  const e = await session(DESK, last)
  await tree(e)
  p = await e.stop('treat22'); await e.tap(p.x, p.y)
  check(await e.wait(/view full/), 'the last treat brings the finished tree')
  await e.shot('flow-full')
  p = await e.stop('move'); await e.tap(p.x, p.y)
  check(e.last(/^TM_ADVENT_UI view (\w+)/)[1] === 'decorate', 'Move treats goes back to the tree')
  p = await e.stop('done'); await e.tap(p.x, p.y)
  check(e.last(/^TM_ADVENT_UI (\S+)/)[1] === 'close', 'DONE closes')
  await e.close()
}

// Every treat in every room can be reached and tapped.
async function all() {
  await Promise.all(['hall', 'atelier', 'pond'].map(async (room) => {
    const st = fresh({ doc: { started: 5, found: [], hung: {} } })
    const s = await session(DESK, st, room)
    const seen = new Map()
    for (const l of s.lines) { const m = /^TM_ADVENT_TREAT (\w+) (\d+) (\S+) (\S+)/.exec(l); if (m && m[1] === room) seen.set(m[2], [+m[3], +m[4]]) }
    for (const [day] of [...seen].sort((a, b) => a[1][0] - b[1][0])) {
      const place = () => { const m = s.last(new RegExp(`^TM_ADVENT_TREAT ${room} ${day} (\\S+) (\\S+)`)); return [+m[1], +m[2]] }
      for (let go = 0; go < 10 && !st.doc.found.includes(+day); go++) {
        if (room === 'hall') { await s.goto(place()[0] + (go % 2 ? -1 : 1) * (100 + (go % 4) * 50) * U, place()[1]); await s.page.waitForTimeout(500) }
        let at = await s.world(...place())
        for (let i = 0; i < 25 && room !== 'hall' && (at.x < 60 || at.x > 960); i++) {
          const key = at.x < 60 ? 'ArrowLeft' : 'ArrowRight'
          await s.page.keyboard.down(key); await s.page.waitForTimeout(500); await s.page.keyboard.up(key); await s.page.waitForTimeout(400)
          at = await s.world(...place())
        }
        if (go === 0 && day === '15') await s.shot('all-gift-shop')
        await s.tap(at.x, at.y)
        // A character standing there answers first: close its talk and let it walk on.
        if (!st.doc.found.includes(+day)) { await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(1500) }
      }
      if (!st.doc.found.includes(+day)) { await s.shot(`all-missed-${day}`); console.log(room, day, place(), await s.world(...place()), s.lines.slice(-6).join(' | ')) }
      check(st.doc.found.includes(+day), `${room}: treat ${day} can be tapped`)
    }
    if (room === 'hall') check(seen.size === 10 || st.doc.found.length === 10, `the hall holds 10 (${st.doc.found.length})`)
    await s.close()
  }))
}

const SIZES = [['phone-se', { w: 375, h: 667, dpr: 2, touch: 1 }], ['phone', { w: 390, h: 844, dpr: 2, touch: 1 }], ['phone-max', { w: 430, h: 932, dpr: 2, touch: 1 }],
  ['side-safari', { w: 844, h: 280, dpr: 2, touch: 1 }], ['side', { w: 844, h: 390, dpr: 2, touch: 1 }], ['side-se', { w: 667, h: 375, dpr: 2, touch: 1 }],
  ['tablet', { w: 1180, h: 820, touch: 1 }], ['tablet-4x3', { w: 1024, h: 768, touch: 1 }], ['laptop', DESK], ['desktop', { w: 1920, h: 1080 }]]
async function sizes() {
  const one = async ([name, vp]) => {
    for (const [view, doc] of [['ask', null], ['decorate', fullDoc(13, 12)], ['full', fullDoc(22)]]) {
      const s = await session(vp, fresh({ doc }))
      await s.page.evaluate(() => { window.__tmAdventCmd = 'tree' }); await s.page.waitForTimeout(900)
      check(s.last(/^TM_ADVENT_UI view (\w+)/)?.[1] === view, `${name}: ${view} opens`)
      await s.shot(`size-${name}-${view}`)
      await s.close()
    }
  }
  const left = [...SIZES]
  await Promise.all(Array.from({ length: 3 }, async () => { for (let v = left.shift(); v; v = left.shift()) await one(v) }))
}

// Every room from end to end, with all treats out (NONE=1: with none, to choose spots).
async function spots() {
  await Promise.all(['hall', 'atelier', 'pond'].map(async (room) => {
    const s = await session(DESK, fresh({ doc: process.env.NONE ? null : { started: 5, found: [], hung: {} } }), room)
    let n = 0
    if (room === 'hall') for (const d of HALL.destinations) { await s.goto((d.x0 + d.x1) / 2, d.y); await s.page.waitForTimeout(1500); await s.shot(`spots-${room}-${n++}`) }
    else {
      await s.shot(`spots-${room}-${n++}`)
      for (let i = 0; i < 3; i++) { await s.page.keyboard.down('ArrowRight'); await s.page.waitForTimeout(room === 'pond' ? 1900 : 2300); await s.page.keyboard.up('ArrowRight'); await s.page.waitForTimeout(900); await s.shot(`spots-${room}-${n++}`) }
    }
    console.log(room, 'cams', s.lines.filter((l) => /^TM_ADVENT_CAM/.test(l)).at(-1))
    await s.close()
  }))
}

const jobs = []
if (want('flow')) jobs.push(flow())
if (want('all')) jobs.push(all())
if (want('spots')) jobs.push(spots())
if (want('sizes')) jobs.push(sizes())
const done = await Promise.allSettled(jobs)
for (const d of done) if (d.status === 'rejected') { failed++; console.log('FAIL', d.reason?.stack ?? d.reason) }
await browser.close()
console.log(failed ? `${failed} FAILED` : 'PASS')
process.exit(failed ? 1 : 0)
