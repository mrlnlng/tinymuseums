// The Advent Hunt tree in a personal room, on the test-hooks html5 build: the owner who started the hunt
// carries it from the drawer into the room with its treats; one who did not has no tree; a visitor sees the
// owner's treats, not their own. Screenshots at every standard size.
// Usage: node --no-warnings scripts/lab-room-tree.mjs <out-dir> [place] [none] [edit] [guest] [sizes]   (BUNDLE=dir SIZES=[[844,390]])
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.env.BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[2]
if (!out) throw new Error('an out dir is needed')
const parts = process.argv.slice(3)
const want = (name) => parts.length === 0 || parts.includes(name)
await mkdir(out, { recursive: true })
const MEMBER = '11111111-1111-4111-8111-111111111111'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
// The mock's finished tree, every treat at its own place.
const items = [...(await readFile(join(app, 'lua/advent.lua'), 'utf8')).matchAll(/\{ id = "\w+", name = .*?x = (\d+), y = (\d+) \}/g)]
const TREE = items.map((m, i) => ({ day: i + 1, x: +m[1], y: +m[2] }))
const HUNT = { started: 5, found: TREE.map((t) => t.day), hung: Object.fromEntries(TREE.map((t) => [t.day, { v: { x: t.x, y: t.y }, at: t.day }])) }
const EMPTY = { started: 0, found: [], hung: {} }
const FINISH = [
  { id: 'finish-wallpaper', kind: 'finish', ref: 'wallpaper-cream', zone: 'wallpaper', x: 0 },
  { id: 'finish-baseboard', kind: 'finish', ref: 'baseboard-short', zone: 'baseboard', x: 0 },
]
const PLANT = { id: 'p-plant', kind: 'prop', ref: 'plant', zone: 'floor', x: 1.6, d: 0 }
const STANDING = { id: 'p-tree', kind: 'prop', ref: 'advent-tree', zone: 'floor', x: 3.6, d: 0.3 }

async function serve(s) {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
    if (path.endsWith('/')) path += 'index.html'
    const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
    let raw = ''
    for await (const c of req) raw += c
    const body = raw && raw.startsWith('{') ? JSON.parse(raw) : {}
    if (path === '/api/bootstrap') {
      const base = JSON.parse(bootstrap())
      if (!u.searchParams.get('room')) return json(200, base)
      return json(200, { ...base, room: { slug: 'r-tree', theme: 'cozy', width: 12, ownerName: 'Lab Owner', open: true, canEdit: s.owner, dust: [], placements: s.draft, ...(s.tree ? { tree: s.tree } : {}) } })
    }
    if (path === '/api/me') return json(200, { member: { id: MEMBER, email: 'lab@example.test' } })
    if (path === '/api/me/slots') return json(200, { slots: { advent: { version: 1, doc: s.hunt } } })
    if (path === '/api/wallet') return json(200, { balance: 500, items: ['prop:chair', 'prop:plant'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
    const rm = path.match(/^\/api\/rooms\/r-tree(?:\/(draft|publish|open))?$/)
    if (rm?.[1] === 'draft') { s.draft = body.placements; s.version++; return json(200, { ok: true, version: s.version }) }
    if (rm?.[1]) return json(200, { ok: true, open: true, publishedAt: new Date().toISOString() })
    if (rm) return json(200, { slug: 'r-tree', theme: 'cozy', kind: 'personal', published: s.draft, canEdit: s.owner, open: true, draft: s.draft, draftVersion: s.version })
    if (path === '/api/rooms/hall') return json(200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
    if (path === '/api/hall') { const b = hallPage(req.url); return b ? res.writeHead(200, { 'content-type': 'application/json' }).end(b) : res.writeHead(400).end() }
    if (path === '/api/guestboard') return json(200, guestNotes())
    if (path === '/api/presence/ticket') return json(403, { error: 'no' })
    if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
    if (path.startsWith('/api/')) return json(200, {})
    for (const f of [join(root, path), join(app, 'assets', path)]) {
      try { const b = await readFile(f); return res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(b) } catch {}
    }
    res.writeHead(404).end()
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return server
}

const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

async function enter(state, w, h, touch = false) {
  const s = { owner: true, hunt: EMPTY, tree: null, version: 1, ...state, draft: structuredClone(state.draft) }
  const server = await serve(s)
  const phone = Math.min(w, h) < 600
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, ...(touch && phone ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, MEMBER)
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t); else if (/ERROR/.test(t)) lines.push('CONSOLE ' + t) })
  page.on('pageerror', (e) => lines.push('CONSOLE ' + e))
  const wait = async (re, ms = 40000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = lines.findLast((l) => re.test(l)); if (l) return l; await page.waitForTimeout(60) } return null }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const hall = await wait(/^TM_ROOM enter hall/)
  if (touch && phone && w > h) await page.getByText('Keep playing sideways').click({ timeout: 5000 }).catch(() => console.log('     no sideways card'))
  await page.evaluate(() => { window.__tmRoom = 'personal:r-tree' })
  const up = hall && await wait(/^TM_PERSONAL r-tree /) && await wait(/^TM_ROOM parts /)
  if (!up) console.log('     ' + lines.slice(-12).join(' | '))
  if (!s.owner) await wait(/^TM_ARRIVAL done/, 12000)
  await page.waitForTimeout(1500)
  // Mouse, or real touches on a phone: the engine ignores the mouse there.
  let mouse = page.mouse
  if (touch && phone) {
    const cdp = await ctx.newCDPSession(page)
    let at = { x: 0, y: 0 }, on = false
    const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ ...at, radiusX: 4, radiusY: 4, force: 1 }] })
    mouse = {
      async move(x, y, { steps = 1 } = {}) {
        const from = at
        for (let i = 1; i <= steps; i++) { at = { x: from.x + (x - from.x) * i / steps, y: from.y + (y - from.y) * i / steps }; if (on) { await send('touchMove'); await page.waitForTimeout(16) } }
      },
      async down() { on = true; await send('touchStart') },
      async up() { on = false; await send('touchEnd') },
    }
  }
  const errors = () => lines.filter((l) => l.startsWith('CONSOLE'))
  return { s, page, mouse, lines, wait, up: Boolean(up), errors, close: async () => { await ctx.close(); server.close() } }
}

async function decorate(v) {
  const em = /\bdecorate=([-\d.]+),([-\d.]+) ([\d.]+),([\d.]+)/.exec(await v.wait(/^TM_DECOR idle decorate=/) ?? '')
  const r = await v.page.evaluate(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
  // A short screen is laid out in its own units.
  const size = /screen (\d+)x(\d+)/.exec(await v.wait(/^TM_DECOR screen /, 3000) ?? '')
  const kx = size ? r.w / +size[1] : 1, ky = size ? r.h / +size[2] : 1
  await v.mouse.move(r.x + (+em[1] + +em[3] / 2) * kx, r.y + (+em[2] + +em[4] / 2) * ky)
  await v.mouse.down(); await v.page.waitForTimeout(100); await v.mouse.up()
  await v.wait(/^TM_DECOR edit /, 10000)
  const line = await v.wait(/^TM_TILES furniture /, 8000) ?? ''
  await v.page.waitForTimeout(1200)
  const tile = /prop:advent-tree@([\d.-]+),([\d.-]+)/.exec(v.lines.findLast((l) => /^TM_TILES furniture /.test(l)) ?? line)
  return { r, line, tile: tile && { x: r.x + +tile[1] * kx, y: r.y + +tile[2] * ky } }
}

async function place(w, h) {
  const name = `${w}x${h}`
  const v = await enter({ hunt: HUNT, draft: [...FINISH, PLANT] }, w, h, true)
  if (!check(v.up, `${name} the owner's room loads`)) return v.close()
  const d = await decorate(v)
  await v.page.screenshot({ path: join(out, `drawer-${name}.png`) })
  if (!check(Boolean(d.tile), `${name} the tree is in the drawer`)) { console.log('     ' + d.line); return v.close() }
  const { mouse } = v
  await mouse.move(d.tile.x, d.tile.y); await mouse.down(); await v.page.waitForTimeout(120)
  await mouse.move(d.tile.x, d.tile.y - 24, { steps: 3 }); await v.page.waitForTimeout(250)
  await mouse.move(d.r.x + d.r.w * 0.5, d.r.y + d.r.h * 0.45, { steps: 10 }); await v.page.waitForTimeout(800)
  for (const y of [0.55, 0.62, 0.7]) {
    await mouse.move(d.r.x + d.r.w * 0.55, d.r.y + d.r.h * y, { steps: 5 }); await v.page.waitForTimeout(250)
    if (/spot free/.test(v.lines.findLast((l) => /^TM_DECOR spot /.test(l)) ?? '')) break
  }
  await v.page.screenshot({ path: join(out, `carry-${name}.png`) })
  await mouse.up()
  const drop = await v.wait(/^TM_DECOR drop advent-tree floor /, 8000)
  check(Boolean(drop), `${name} it lands on the floor`)
  await v.page.waitForTimeout(2500)
  await v.page.screenshot({ path: join(out, `placed-${name}.png`) })
  const saved = v.s.draft.find((p) => p.ref === 'advent-tree')
  check(Boolean(saved) && !('hung' in saved), `${name} it is saved as a plain placement`)
  const partsLine = v.lines.findLast((l) => /^TM_ROOM parts /.test(l)) ?? ''
  check(+(/parts=(\d+)/.exec(partsLine)?.[1] ?? 0) >= 22 && / bad=0 /.test(partsLine + ' '), `${name} its treats are drawn (${partsLine})`)
  check(!/advent-tree@/.test(v.lines.findLast((l) => /^TM_TILES furniture( |$)/.test(l)) ?? ''), `${name} the drawer has no second tree`)
  check(v.errors().length === 0, `${name} no errors ${v.errors().slice(0, 3).join(' | ')}`)
  await v.close()
}

const PART = { ...HUNT, hung: Object.fromEntries(Object.entries(HUNT.hung).filter(([day]) => day !== '14')) }
const NEAR = { ...STANDING, x: 2.2 }

// A tap on the tree standing in the room opens the hunt's tree, as the hall's does; a treat hung there is on
// the room's tree after DONE. A visitor's tap on someone else's tree opens nothing.
async function edit(w, h) {
  const name = `${w}x${h}`
  const tap = async (v) => {
    const r = await v.page.evaluate(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
    for (const fx of w > h ? [0.2, 0.25, 0.3, 0.35, 0.4, 0.15] : [0.5, 0.6, 0.7, 0.8, 0.4, 0.3]) {
      await v.mouse.move(r.x + r.w * fx, r.y + r.h * 0.55); await v.mouse.down(); await v.page.waitForTimeout(90); await v.mouse.up()
      if (await v.wait(/^TM_PICK advent-tree|^TM_ADVENT_UI (hint|view)/, 700)) return true
    }
    return false
  }
  const v = await enter({ hunt: PART, draft: [...FINISH, PLANT, NEAR] }, w, h, true)
  if (check(v.up, `${name} the owner's room loads`)) {
    await v.page.screenshot({ path: join(out, `edit-room-${name}.png`) })
    const before = v.lines.findLast((l) => /^TM_ROOM parts /.test(l))
    check(await tap(v), `${name} the tap is the tree's`)
    const view = await v.wait(/^TM_ADVENT_UI view decorate tree /, 5000)
    check(Boolean(view), `${name} it opens the tree to decorate`)
    await v.page.waitForTimeout(900)
    check(!v.lines.some((l) => /^TM_ADVENT_UI close/.test(l)), `${name} it stays open in the room`)
    await v.page.screenshot({ path: join(out, `edit-open-${name}.png`) })
    // The keyboard walks to the one treat still to hang, hangs it (the full tree), and DONE closes.
    await v.page.evaluate(() => document.querySelector('canvas').focus())
    await v.page.keyboard.press('Tab', { delay: 90 }); await v.page.waitForTimeout(250)
    await v.page.keyboard.press('Enter', { delay: 90 })
    check(Boolean(await v.wait(/^TM_ADVENT_UI view full /, 6000)), `${name} the treat hangs and the tree is full`)
    await v.page.waitForTimeout(600)
    await v.page.keyboard.press('Escape', { delay: 90 })
    check(Boolean(await v.wait(/^TM_ADVENT_UI close/, 5000)), `${name} it closes back to the room`)
    await v.page.waitForTimeout(900)
    const after = v.lines.findLast((l) => /^TM_ROOM parts /.test(l))
    const n = (l) => +(/parts=(\d+)/.exec(l ?? '')?.[1] ?? 0)
    check(n(after) === n(before) + 1, `${name} the room's tree has the new treat (${n(before)} -> ${n(after)})`)
    await v.page.screenshot({ path: join(out, `edit-after-${name}.png`) })
    check(v.errors().length === 0, `${name} no errors ${v.errors().slice(0, 3).join(' | ')}`)
  }
  await v.close()
}

async function guest() {
  const v = await enter({ owner: false, hunt: HUNT, tree: TREE, draft: [...FINISH, PLANT, { ...STANDING, x: 2.2 }] }, 1366, 768)
  if (check(v.up, 'a visitor stands at the tree')) {
    const r = { w: 1366, h: 768 }
    for (const fx of [0.2, 0.22, 0.18]) { await v.mouse.move(r.w * fx, r.h * 0.55); await v.mouse.down(); await v.page.waitForTimeout(90); await v.mouse.up(); await v.page.waitForTimeout(300) }
    check(!v.lines.some((l) => /^TM_ADVENT_UI (view|hint)|^TM_PICK advent-tree/.test(l)), "a visitor's tap leaves the owner's tree alone")
  }
  await v.close()
}

async function none() {
  const v = await enter({ hunt: EMPTY, draft: [...FINISH, PLANT] }, 1366, 768)
  if (check(v.up, 'a room without the hunt loads')) {
    const d = await decorate(v)
    check(/prop:/.test(d.line) && !d.tile, 'no tree in the drawer before START')
  }
  await v.close()
}

async function visit(w, h) {
  const name = `${w}x${h}`
  const v = await enter({ owner: false, hunt: { ...HUNT, hung: {} }, tree: TREE, draft: [...FINISH, PLANT, STANDING] }, w, h, true)
  if (check(v.up, `${name} a visitor's view loads`)) {
    const partsLine = v.lines.findLast((l) => /^TM_ROOM parts /.test(l)) ?? ''
    check(+(/parts=(\d+)/.exec(partsLine)?.[1] ?? 0) >= 22, `${name} they see the owner's treats (${partsLine})`)
    check(v.errors().length === 0, `${name} no errors ${v.errors().slice(0, 3).join(' | ')}`)
    await v.page.screenshot({ path: join(out, `visit-${name}.png`) })
  }
  await v.close()
}

if (want('place')) await Promise.all((process.env.SIZES ? JSON.parse(process.env.SIZES) : [[1366, 768], [390, 844], [844, 390]]).map(([w, h]) => place(w, h)))
if (want('none')) await none()
if (want('guest')) await guest()
if (want('edit')) {
  const sizes = process.env.SIZES ? JSON.parse(process.env.SIZES) : [[1366, 768], [390, 844], [844, 390]]
  for (let i = 0; i < sizes.length; i += 3) await Promise.all(sizes.slice(i, i + 3).map(([w, h]) => edit(w, h)))
}
if (want('sizes')) {
  const sizes = process.env.SIZES ? JSON.parse(process.env.SIZES) : [[375, 667], [390, 844], [430, 932], [844, 280], [844, 390], [667, 375], [1180, 820], [1024, 768], [1366, 768], [1920, 1080]]
  for (let i = 0; i < sizes.length; i += 3) await Promise.all(sizes.slice(i, i + 3).map(([w, h]) => visit(w, h)))
}
await browser.close()
console.log(failed ? `FAIL ${failed}` : 'PASS')
process.exit(failed ? 1 : 0)
