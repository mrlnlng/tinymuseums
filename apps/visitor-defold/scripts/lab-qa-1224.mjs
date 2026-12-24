// The owner's room, QA of 24 Dec 2026: things resting on the vine shelf, the drawer's two arrows and row-first pages, the
// movable easel with its painting, a painting hung before the server has drawn it, where it will hang, the camera's
// preview and the slow-connection pill. Desktop, phone and sideways phone.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-qa-1224.mjs <out-dir>   (ONLY=390x844,...)
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.env.BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[2]
if (!out) throw new Error('an out dir is needed')
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const MEMBER = '11111111-1111-4111-8111-111111111111'

// A sky, some grass and a sun, encoded by the game's own stroke code.
const STROKES = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "./?.lua;" .. package.path
local St, P, SI = require "lua.paint_strokes", require "lua.paint_state", require "lua.signin"
local function b64(b) local d = SI.base64url(b):gsub("-", "+"):gsub("_", "/"); return d .. string.rep("=", (4 - #d % 4) % 4) end
local s, out = {}, {}
for y = 30, 470, 50 do s[#s + 1] = { well = 0, brush = 60, t = 5, points = { { 10, y }, { 630, y + 8 } } } end
for i = 0, 5 do s[#s + 1] = { well = 1, brush = 34, t = 5, points = { { 40 + i * 110, 470 }, { 60 + i * 110, 330 - i % 2 * 40 } } } end
s[#s + 1] = { well = 2, brush = 78, t = 5, points = { { 500, 100 }, { 505, 104 } } }
for i = 1, #s, 8 do
  local c = {}
  for j = i, math.min(#s, i + 7) do c[#c + 1] = s[j] end
  out[#out + 1] = '"' .. b64(assert(St.encode_strokes(c, P.CANVASES.gallery2))) .. '"'
end
print("[" .. table.concat(out, ",") .. "]")`], { cwd: app, encoding: 'utf8' }))
const RECIPES = { 0: [[2, 1], [3, 3]], 1: [[0, 1], [2, 1]], 2: [[0, 1]] }
const batches = STROKES.map((data, seq) => ({ seq, data, recipes: RECIPES }))

const FURNITURE = ['armchair', 'cabinet', 'chair', 'cubby', 'round-table', 'side-table', 'column', 'mug', 'perfume', 'jewelry-box', 'pillow-blue', 'tulip-vase',
  'cottage-stump', 'cottage-mushroom-table', 'coastal-wicker-table', 'coastal-shell', 'space-books', 'space-beanbag', 'reading-table', 'reading-cabinet', 'starter-cupboard', 'coastal-tiered-table']
const PONDS = ['pond-venus', 'pond-pearl-bear', 'pond-mona-lisa']
let state
const reset = () => { state = { version: 1, hung: null, hangs: [], imageAsks: 0, photos: 0, room: [
  { id: 'finish-wallpaper', kind: 'finish', ref: 'wallpaper-cream', zone: 'wallpaper', x: 0 },
  { id: 'vine-shelf', kind: 'prop', ref: 'cottage-vine-shelf', zone: 'wall', x: 3.1, y: 1.5 },
  { id: 'book-stack', kind: 'prop', ref: 'reading-book-stack', zone: 'top', on: 'vine-shelf', s: 0, o: 0.15, x: 2.8, y: 1.8 },
  { id: 'red-pillow', kind: 'prop', ref: 'pillow-red', zone: 'top', on: 'vine-shelf', s: 0, o: 0.95, x: 3.4, y: 1.8 },
] } }
const placements = () => [...state.room, ...(state.hung ? [{ id: 'art-new', kind: 'painting', ref: 'art:new', zone: 'wall', title: 'Meadow', ...state.hung }] : [])]
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('latin1')
  const body = raw.startsWith('{') ? JSON.parse(raw) : {}
  if (path === '/api/bootstrap') {
    const base = JSON.parse(bootstrap())
    if (!u.searchParams.get('room')) return json(200, base)
    return json(200, { ...base, room: { slug: 'r-qa', theme: 'cozy', width: 12, ownerName: 'Lab', open: true, canEdit: true, dust: [], placements: placements() } })
  }
  if (path === '/api/me') return json(200, { member: { id: MEMBER, email: 'lab@example.test' } })
  if (path === '/api/me/slots') return json(200, { slots: {} })
  if (path === '/api/wallet') return json(200, { balance: 900, items: [...FURNITURE, ...PONDS, 'cottage-vine-shelf', 'reading-book-stack', 'pillow-red'].map((r) => 'prop:' + r), bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/paint') return json(200, { tubes: { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5 }, pots: { 0: { recipe: RECIPES[0] }, 1: { recipe: RECIPES[1] } }, canvases: { gallery2: 1 }, starterKitClaimed: true, pigmentsVersion: 1,
    active: [{ id: 'wip', canvasId: 'gallery2', strokeCount: 16 }],
    portfolio: state.hung ? [] : [{ id: 'new', canvasId: 'gallery2', title: 'Meadow', status: 'appraising', strokeCount: 16, signedAt: '2026-12-24T10:00:00Z' }], hung: [] })
  const painting = path.match(/^\/api\/paint\/paintings\/([^/]+)$/)
  if (painting) return json(200, { painting: { id: painting[1], canvasId: 'gallery2', status: painting[1] === 'wip' ? 'active' : 'appraising', bytes: 100, undoFloor: 0, strokeCount: 16 }, batches })
  if (path === '/api/paint/paintings/new/hang') { state.hangs.push(body); state.hung = { x: body.x, y: body.y }; return json(200, { ok: true }) }
  // Signed a moment ago: the server has no picture of it yet.
  if (path === '/api/art/new/image') { state.imageAsks++; return json(404, { error: 'not_found' }) }
  if (/^\/api\/rooms\/r-qa/.test(path)) {
    if (path.endsWith('/draft')) { state.room = body.placements.filter((p) => p.kind !== 'painting'); return json(200, { ok: true, version: ++state.version }) }
    return json(200, { slug: 'r-qa', theme: 'cozy', kind: 'personal', published: placements(), canEdit: true, open: true, draft: placements(), draftVersion: state.version, ok: true, version: state.version })
  }
  if (path === '/api/rooms/home') return json(200, { slug: 'r-qa' })
  if (path === '/api/ping') return res.writeHead(204).end()
  if (path === '/api/pond/photos' && req.method === 'POST') { state.photos++; await new Promise((ok) => setTimeout(ok, 1200)); return json(201, { photo: { id: 'ph-1' } }) }
  if (path === '/api/rooms/hall') return json(200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/hall') { const b = hallPage(req.url); return b ? res.writeHead(200, { 'content-type': 'application/json' }).end(b) : res.writeHead(400).end() }
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/presence/ticket') return json(403, { error: 'no' })
  if (path.startsWith('/api/')) return req.method === 'POST' ? res.writeHead(204).end() : json(200, {})
  for (const f of [join(root, path), join(app, 'assets', path)]) {
    try { const b = await readFile(f); return res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(b) } catch {}
  }
  res.writeHead(404).end()
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const SIZES = [[1366, 768], [390, 844], [844, 390]].filter(([w, h]) => !process.env.ONLY || process.env.ONLY.split(',').includes(`${w}x${h}`))
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

async function run([w, h]) {
  reset()
  const id = `${w}x${h}`, touch = Math.min(w, h) < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((m) => { try { localStorage.setItem('tm_member', m) } catch {} for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') }, MEMBER)
  const page = await ctx.newPage()
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR/.test(t) && !/Empty resource path/.test(t)) errors.push(t) })
  page.on('pageerror', (e) => errors.push(String(e)))
  if (process.env.LAB_DEBUG) page.on('console', (m) => { if (/ERROR|traceback|lua:|script:/.test(m.text())) console.log(m.text().slice(0, 500)) })
  const last = (re) => lines.findLast((l) => re.test(l)) ?? ''
  const wait = async (re, ms = 20000, from = 0) => { const end = Date.now() + ms; while (Date.now() < end) { const l = lines.slice(from).findLast((l) => re.test(l)); if (l) return l; await page.waitForTimeout(60) } return null }
  const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}-${id}.png`) }) }
  // Probes speak the stage's layout px.
  const at = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.x + x * r.width / window.__tmLayout.w, r.y + y * r.height / window.__tmLayout.h] }, [x, y])
  const cdp = touch ? await ctx.newCDPSession(page) : null
  const finger = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] })
  const down = async (p) => touch ? finger('touchStart', p) : (await page.mouse.move(...p), await page.mouse.down())
  const move = async (p) => touch ? finger('touchMove', p) : page.mouse.move(...p)
  const up = async () => touch ? finger('touchEnd') : page.mouse.up()
  const press = async (p, rest = 400) => { await down(p); await page.waitForTimeout(90); await up(); await page.waitForTimeout(rest) }
  const drag = async (a, b, hold) => { await down(a); for (let i = 1; i <= 10; i++) { await move([a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10]); await page.waitForTimeout(30) } if (hold) await hold(); await up(); await page.waitForTimeout(400) }
  const props = () => Object.fromEntries(last(/^TM_PROPS /).split(' ').slice(1).map((s) => s.match(/^[^:]+:(.*)@([\d.-]+),([\d.-]+)$/)).filter(Boolean).map((m) => [m[1], [+m[2], +m[3]]]))

  await page.goto(origin + '/?tm=1&nodebug=1&room=r-qa&paint_room=1')
  if (!check(await wait(/^TM_PERSONAL r-qa /, 40000), `${id} room`)) return ctx.close()
  check(await wait(/^TM_ROOM_ART wip sketch/, 15000), `${id} the painting in progress is drawn for the easel`)
  await page.waitForTimeout(1500); await shot('1-room')

  // Hang a painting the server has not drawn yet.
  await page.evaluate(() => { window.__tmStudio = null; window.__tmRoomEasel && 0 })
  const easel = await page.evaluate(() => window.__tmRoomEasel)
  let e = await at(easel.x, easel.y)
  if (e[0] > w - 40) { await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1300); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(900); const n = await page.evaluate(() => window.__tmRoomEasel); e = await at(n.x, n.y); await shot('1b-easel') }
  await press(e, 1200)
  const button = async (label) => { const s = await page.evaluate(() => window.__tmStudio); const b = s?.buttons.find((b) => b.label.startsWith(label)); if (check(b, `${id} studio has "${label}"`)) await press(await page.evaluate(([x, y, W, H]) => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.x + x * r.width / W, r.y + y * r.height / H] }, [b.x, b.y, s.w, s.h]), 900) }
  if (check(await page.waitForFunction(() => window.__tmStudio && !window.__tmStudio.loading, undefined, { timeout: 8000 }).then(() => 1, () => 0), `${id} pressing the easel opens My Studio`)) {
    await button('Meadow'); await button('Hang in my room')
    check(await wait(/^TM_WALL_GHOST /, 3000), `${id} the painting shows where it would hang`)
    await shot('2-ghost')
    // Resting a finger at the side walks along the wall. (On a desktop the chat panel covers that side; the arrow keys walk.)
    const start = [w * 0.42, h * 0.4]
    await down(start)
    if (touch) {
      const sides = w > h ? [0.13, 0.86] : [0.05, 0.95]
      const x0 = +last(/^TM_WALL_GHOST /).split(' ')[2]
      await move([w * sides[1], h * 0.4]); await page.waitForTimeout(1600)
      const x1 = +last(/^TM_WALL_GHOST /).split(' ')[2]
      check(x1 > x0 + 1.5, `${id} holding at the edge walks along the wall ${x0} -> ${x1}`)
      await move([w * sides[0], h * 0.4])
      await page.waitForFunction((w) => window.__tmRoomEasel?.x > w * 0.25, w, { timeout: 6000 }).catch(() => {})
      await move(start); await page.waitForTimeout(900)
      check(state.hangs.length === 0, `${id} nothing hangs until the finger lifts`)
    }
    await page.waitForTimeout(300); await shot('3-ghost-moved')
    const spot = last(/^TM_WALL_GHOST /).split(' '); await up()
    if (spot[1] === 'taken') { check(state.hangs.length === 0, `${id} a taken spot hangs nothing`); await press([w * 0.62, h * 0.3], 0) }
    await page.waitForTimeout(1500)
    const placed = last(/^TM_WALL_GHOST /).split(' ')
    check(state.hangs.length === 1 && Math.abs(state.hangs[0].x - placed[2]) < 0.02, `${id} hung where the ghost was ${JSON.stringify(state.hangs)} ${placed}`)
    check(await wait(/^TM_ROOM_ART new sketch/, 9000), `${id} the hung painting is drawn while the server has no picture (${state.imageAsks} asks)`)
    await page.waitForTimeout(700); await shot('4-hung')
  }

  // Decorate: pages and the easel.
  const action = last(/^TM_ACTION decorate /).split(' ')[2].split(',').map(Number)
  await press(await at(action[0] + action[2] / 2, action[1] + action[3] / 2), 1500)
  check(await wait(/^TM_DRAWER /, 5000), `${id} drawer`); await shot('5-drawer')
  const arrows = () => last(/^TM_ARROWS /).split(' ').slice(1).map((s) => s === 'none' ? null : s.split(',').map(Number))
  let [prev, next] = arrows()
  check(!prev && next, `${id} first page: only the right arrow`)
  if (next) {
    await press(await at(...next), 900); [prev, next] = arrows()
    check(prev, `${id} next page: a left arrow`); await shot('6-page-2')
    for (let i = 0; i < 6 && next; i++) { await press(await at(...next), 700); [prev, next] = arrows() }
    check(prev && !next, `${id} last page: only the left arrow`); await shot('7-last-page')
    for (let i = 0; i < 8 && prev; i++) { await press(await at(...prev), 600); [prev, next] = arrows() }
    check(!prev, `${id} back on the first page`)
  }
  let p = props()
  if (check(p.easel, `${id} the easel is a thing in the room ${JSON.stringify(p)}`)) {
    const from = await at(...p.easel), to = [from[0] + (from[0] > w / 2 ? -w * 0.2 : w * 0.2), from[1] + h * 0.05]
    await drag(from, to, () => shot('8-easel-carried'))
    const q = await at(...props().easel)
    check(Math.abs(q[0] - to[0]) < 40, `${id} the easel moved ${from.map(Math.round)} -> ${q.map(Math.round)}`)
    await shot('9-easel-moved')
    const n = lines.length
    await drag(q, [q[0], h - 20])
    check(props().easel && !lines.slice(n).some((l) => /^TM_DECOR away/.test(l)), `${id} the easel cannot be put away`)
    await page.waitForTimeout(1500)
    check(state.room.some((x) => x.ref === 'easel'), `${id} the easel's spot is saved`)
  }
  for (const t of lines.findLast((l) => /^TM_TABS /.test(l))?.split(' ').slice(1) ?? []) {
    const m = t.match(/^wall@([\d.]+),([\d.]+)/)
    if (m) { await press(await at(+m[1], +m[2]), 900); await shot('a-wall-tab') }
  }
  check(errors.length === 0, `${id} no errors ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close()

  // The hall: the camera's preview and the slow-connection pill.
  const ctx2 = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx2.addInitScript((m) => { try { localStorage.setItem('tm_member', m) } catch {} for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') }, MEMBER)
  const hall = await ctx2.newPage(), said = []
  hall.on('console', (m) => said.push(m.text().trim()))
  const heard = async (re, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { if (said.some((l) => re.test(l))) return true; await hall.waitForTimeout(60) } return false }
  await hall.goto(origin + '/?tm=1&nodebug=1')
  await hall.waitForFunction(() => window.__tmLayout?.w > 0, undefined, { timeout: 25000 })
  await hall.waitForTimeout(6000)
  await hall.locator('#tm-toolbar-camera').click({ timeout: 3000, force: true }).catch((e) => console.log(String(e).slice(0, 200)))
  if (check(await heard(/^TM_CAMTOOL card \d/), `${id} the photo shows as a card`)) {
    await hall.screenshot({ path: join(out, `b-camera-saving-${id}.png`) })
    check(await heard(/^TM_CAMTOOL say Saved!/), `${id} it says where the photo is`)
    await hall.waitForTimeout(300); await hall.screenshot({ path: join(out, `c-camera-saved-${id}.png`) })
    check(await heard(/^TM_CAMTOOL card closed/), `${id} the card goes by itself`)
  }
  await hall.waitForTimeout(3000)
  await hall.evaluate(() => { window.__tmConnectionForce = 'slow' })
  check(await hall.waitForFunction(() => window.__tmConnection?.pill && !window.__tmConnection.open, undefined, { timeout: 15000 }).then(() => true, () => false), `${id} slow shows the pill`)
  await hall.waitForTimeout(400); await hall.screenshot({ path: join(out, `d-slow-${id}.png`) })
  await ctx2.close()
}
for (const s of SIZES) await run(s).catch((e) => check(false, `${s.join('x')} ${String(e).slice(0, 300)}`))
await browser.close()
server.close()
console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
