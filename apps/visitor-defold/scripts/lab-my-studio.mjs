// My Studio at every standard size: the page, a finished painting's sheet, buying a canvas, hanging, selling, a guest.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-my-studio.mjs <out-dir>   (ONLY=390x844,... PARTS=wall for only the room's wall)
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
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

const scenes = await Promise.all([[210, 110], [330, 200], [250, 40], [20, 140], [190, 300], [100, 20]].map(([sky, land]) => sharp({ create: { width: 640, height: 480, channels: 3, background: `hsl(${sky},60%,72%)` } })
  .composite([{ input: Buffer.from(`<svg width="640" height="480"><circle cx="480" cy="110" r="60" fill="#ffe38a"/><path d="M0 330 Q160 220 320 330 T640 320 V480 H0Z" fill="hsl(${land},45%,55%)"/><circle cx="180" cy="330" r="46" fill="#fff6e2"/></svg>`) }]).png().toBuffer()))
const TITLES = ['Sailing', 'Sunny Hills', 'Starry Pond', 'Pink Sky', 'My best friend at the pond', 'Little Boat']

let origin, state
function reset(o = {}) {
  state = { canvases: 1, balance: 771, active: 2, orders: [], hangs: [], sold: [], ...o }
  state.finished = TITLES.slice(0, o.finished ?? 4).map((title, i) => ({ id: `art-${i}`, canvasId: 'gallery2', title, status: 'signed', strokeCount: 16, signedAt: `2026-12-${20 - i}T10:00:00Z` }))
  state.hung = new Set(state.finished.length > 1 ? ['art-1'] : [])
}
const FINISH = [{ id: 'finish-wallpaper', kind: 'finish', ref: 'wallpaper-cream', zone: 'wallpaper', x: 0 }, { id: 'finish-flooring', kind: 'finish', ref: 'floor-cottage', zone: 'flooring', x: 0 }]
const where = (id) => { const at = state.hangs.findLast((h) => h.id === id && !h.takeDown); return at && { x: at.x, y: at.y } }
const room = () => [...FINISH, { id: 'plant', kind: 'prop', ref: 'plant', zone: 'floor', x: 2.6, d: 0 },
  ...[...state.hung].map((id, i) => ({ id, kind: 'painting', ref: `art:${id}`, zone: 'wall', x: 7 + i * 2, y: 2, title: 'Sunny Hills', ...where(id) }))]
const TUBES = { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5 }

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  let raw = ''
  for await (const c of req) raw += c
  const body = raw.startsWith('{') ? JSON.parse(raw) : {}
  const paint = () => ({ tubes: TUBES, pots: { 0: { recipe: RECIPES[0] }, 1: { recipe: RECIPES[1] } }, canvases: { gallery2: state.canvases }, starterKitClaimed: true, pigmentsVersion: 1,
    active: Array.from({ length: state.active }, (_, i) => ({ id: `wip-${i}`, canvasId: 'gallery2', strokeCount: 16 })),
    portfolio: state.finished.filter((p) => !state.hung.has(p.id)), hung: state.finished.filter((p) => state.hung.has(p.id)) })
  if (path === '/api/bootstrap') {
    const base = JSON.parse(bootstrap())
    if (!u.searchParams.get('room')) return json(200, base)
    return json(200, { ...base, room: { slug: 'r-qa', theme: 'cozy', width: 12, ownerName: 'Lab', open: true, canEdit: true, dust: [], placements: room() } })
  }
  if (path === '/api/me') return json(200, { member: { id: MEMBER, email: 'lab@example.test' } })
  if (path === '/api/me/slots') return json(200, { slots: {} })
  if (path === '/api/wallet') return json(200, { balance: state.balance, items: ['prop:plant'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/paint') return json(200, paint())
  if (path === '/api/paint/buy-basket') {
    const qty = body.items[0].qty
    state.orders.push(body.items)
    if (qty * 20 > state.balance) return json(402, { error: 'insufficient' })
    state.balance -= qty * 20; state.canvases += qty
    return json(200, { ...paint(), balance: state.balance })
  }
  const hang = path.match(/^\/api\/paint\/paintings\/([^/]+)\/hang$/)
  if (hang) { state.hangs.push({ id: hang[1], ...body }); if (body.takeDown) state.hung.delete(hang[1]); else state.hung.add(hang[1]); return json(200, { ok: true }) }
  const painting = path.match(/^\/api\/paint\/paintings\/([^/]+)$/)
  if (painting) return json(200, { painting: { id: painting[1], canvasId: 'gallery2', status: 'active', bytes: 100, undoFloor: 0, strokeCount: 16 }, batches })
  if (path === '/api/paint/paintings') { state.canvases--; state.active++; return json(201, { paintingId: `wip-${state.active - 1}`, state: paint() }) }
  const art = path.match(/^\/api\/art\/art-(\d+)\/image$/)
  if (art) return res.writeHead(200, { 'content-type': 'image/png' }).end(u.searchParams.has('thumb') ? await sharp(scenes[+art[1]]).resize(240).png().toBuffer() : scenes[+art[1]])
  if (path === '/api/art/sell' && req.method === 'POST') { state.sold.push(body.paintingId); state.finished = state.finished.filter((p) => p.id !== body.paintingId); state.balance += 50; return json(200, { price: 50 }) }
  if (path === '/api/art/sell') return json(200, { price: 50, paintings: state.finished.map(({ id, title }) => ({ id, title })) })
  if (path === '/api/rooms/home') return json(200, { slug: 'r-qa' })
  if (path === '/api/ping') return res.writeHead(204).end()
  if (/^\/api\/rooms\/r-qa/.test(path)) return json(200, { slug: 'r-qa', theme: 'cozy', kind: 'personal', published: room(), canEdit: true, open: true, draft: room(), draftVersion: 1, ok: true, version: 1 })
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
origin = `http://127.0.0.1:${server.address().port}`

const SIZES = [[844, 280], [828, 309], [757, 283], [844, 390], [667, 375], [375, 667], [390, 844], [430, 932], [1180, 820], [1024, 768], [1366, 768], [1920, 1080]]
  .filter(([w, h]) => !process.env.ONLY || process.env.ONLY.split(',').includes(`${w}x${h}`))
const want = (part) => !process.env.PARTS || process.env.PARTS.split(',').includes(part)
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

async function run([w, h]) {
  reset()
  const id = `${w}x${h}`, touch = Math.min(w, h) < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((m) => { try { localStorage.setItem('tm_member', m) } catch {} }, MEMBER)
  const page = await ctx.newPage()
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR/.test(t) && !/Empty resource path/.test(t)) errors.push(t) })
  page.on('pageerror', (e) => errors.push(String(e)))
  const wait = async (re, ms = 20000, from = 0) => { const end = Date.now() + ms; while (Date.now() < end) { const l = lines.slice(from).findLast((l) => re.test(l)); if (l) return l; await page.waitForTimeout(60) } return null }
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${name}-${id}.png`) }) }
  const js = (code) => page.evaluate(code)
  // Probes speak the screen's own layout px; a sideways phone's stage is letterboxed in the window.
  const at = (x, y, W, H) => page.evaluate(([x, y, W, H]) => {
    const r = document.querySelector('canvas').getBoundingClientRect()
    return [r.x + x * r.width / (W || window.__tmLayout.w), r.y + y * r.height / (H || window.__tmLayout.h)]
  }, [x, y, W, H])
  const press = async (x, y, W, H, rest = 350) => {
    await page.mouse.move(...await at(x, y, W, H)); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(rest)
  }
  const until = (code, ms = 8000) => page.waitForFunction(code, undefined, { timeout: ms }).then(() => true, () => { if (errors.length) console.log('     ' + errors.slice(0, 3).join(' | ')); return false })
  const studio = () => js(`window.__tmStudio`)
  const press_ = async (label, rest = 500) => {
    const find = async () => { const s = await studio(); return [s, s?.buttons.find((b) => b.label.startsWith(label))] }
    let [s, b] = await find()
    for (let i = 0; b && s.sheet === '' && (b.y > s.h - 30 || b.y < 90 && s.scroll > 0) && i < 40; i++) { await page.mouse.move(w / 2, h / 2); await page.mouse.wheel(0, b.y < 90 ? -120 : 120); await page.waitForTimeout(60); [s, b] = await find() }
    if (!check(b, `${id} has "${label}" (${s?.buttons.map((b) => b.label).join(', ')})`)) return false
    await press(b.x, b.y, s.w, s.h, rest)
    return true
  }
  const open = async (who = 'lab') => {
    await js(`window.__tmStudio = null; window.__tmPaintOpen = '${who}'`)
    if (!check(await until(`window.__tmStudio && !window.__tmStudio.loading || window.__tmPaintView === 'canvas'`), `${id} opens`)) return
    if (await js(`window.__tmPaintView`) === 'canvas') { const b = await js(`window.__tmPaintBack`); await press(b.x, b.y) }
    await page.waitForTimeout(900)
  }
  const shut = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(250) }
  await ctx.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') })
  await page.goto(origin + '/?tm=1&nodebug=1')
  check(await wait(/^TM_ROOM enter hall/, 40000), `${id} hall`)
  await page.waitForTimeout(800)
  if (want('studio')) {
  await open(); await page.waitForTimeout(900); await shot('1-studio')
  const s = await studio()
  if (s.max > 0) {
    const [x, y] = await at(s.w / 2, s.h * 0.8, s.w, s.h), [, y2] = await at(0, s.h * 0.3, s.w, s.h)
    await page.mouse.move(x, y); await page.mouse.down(); for (let i = 0; i < 4; i++) { await page.mouse.move(x, y2, { steps: 6 }); await page.waitForTimeout(60) } await page.mouse.up()
    check((await studio()).scroll > 0 && (await studio()).sheet === '', `${id} a drag scrolls and opens nothing`)
    await page.mouse.wheel(0, 3000); for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 120)
    await shot('2-studio-end')
    for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -120)
    await page.waitForTimeout(200)
  }
  if (await press_('Pink Sky')) { await page.waitForTimeout(700); await shot('3-finished'); await shut() }
  if (await press_('Sunny Hills')) { await shot('4-hung'); await shut() }
  await shut()
  state.finished.unshift({ id: 'art-5', canvasId: 'gallery2', title: 'A very long name for a boat', status: 'signed', strokeCount: 16, signedAt: '2026-12-24T10:00:00Z' })
  await open(); await shot('5-new'); await shut()
  reset({ canvases: 0, active: 0, finished: 1 }); await open(); await shot('5-need')
  if (await press_('Get a canvas')) {
    await press_('One more'); await shot('6-buy'); await press_('Buy for', 900)
    check(state.orders.length === 1 && state.orders[0][0].qty === 2, `${id} two canvases bought once`)
    await shot('7-bought')
  }
  await shut()
  reset({ canvases: 0, balance: 8 }); await open()
  if (await press_('Get a canvas')) await shot('8-short')
  await shut(); await shut()
  }
  // Sell, then hang: from the hall it goes home first.
  reset(); await open()
  if (want('studio') && await press_('Sailing') && await press_('Sell to', 1600)) {
    await shot('9-sell')
    const b = await js(`window.__tmAuction`)
    if (check(b?.view === 'offer', `${id} Sothebys opens on the offer`)) {
      const by = [...b.buttons].slice(-2)[0]
      await press(by.x, by.y, b.layoutW, b.layoutH); await page.waitForTimeout(700)
      check(state.sold[0] === 'art-0', `${id} sold`)
      await page.keyboard.press('Escape'); await page.waitForTimeout(900)
      check(!(await studio()).buttons.some((b) => b.label === 'Sailing') && (await studio()).sheet === '', `${id} it is gone from My Studio`)
    }
  }
  if (await press_('Pink Sky') && await press_('Hang in my room')) {
    check(await wait(/^TM_PERSONAL r-qa /, 30000), `${id} goes home`)
    await page.waitForTimeout(2500); await shot('a-pick-spot')
    await page.mouse.click(w / 2, h * 0.42); await page.waitForTimeout(1800)
    check(state.hangs.some((x) => x.id === 'art-3'), `${id} hung ${JSON.stringify(state.hangs)}`)
    await shot('b-hung-room')
    // Pressing it on the wall shows just the painting; every way out of it is back in the room, never in the studio.
    const look = async () => {
      await js(`window.__tmStudio = null; window.__tmLook = null`); await page.mouse.click(w / 2, h * 0.42)
      return check(await until(`window.__tmLook?.picture`), `${id} the painting opens from the wall`) && js(`window.__tmLook`)
    }
    const back = async (how) => {
      check(await until(`window.__tmLook === null`, 3000), `${id} ${how} closes it`)
      await page.waitForTimeout(500)
      check(await js(`window.__tmStudio === null`), `${id} ${how}: the studio never opened`)
    }
    let l = await look()
    if (l) {
      check(l.id === 'art-3' && l.title.length > 0, `${id} it is that painting (${l.title})`)
      await shot('c-look')
      await press(l.x + l.w / 2, l.y + l.h / 2, l.width, l.height)
      check(await js(`window.__tmLook !== null`), `${id} a press on the painting keeps it open`)
      await press(l.closeX, l.closeY, l.width, l.height); await back('the X'); await shot('c-look-closed')
    }
    if (await look()) { await page.keyboard.press('Escape'); await back('Escape') }
    l = await look()
    if (l) { await press(5, l.height / 2, l.width, l.height); await back('a press beside it') }
    await js(`window.__tmStudio = null; window.__tmPaintOpen = 'lab'`); await until(`window.__tmStudio || window.__tmPaintView === 'canvas'`); await page.waitForTimeout(600)
    if (await js(`window.__tmPaintView`) === 'canvas') { const b = await js(`window.__tmPaintBack`); await press(b.x, b.y, undefined, undefined, 900) }
    if (await press_('Pink Sky') && await press_('See it in my room')) { await page.waitForTimeout(2500); await shot('d-seen'); await open() }
    if (await press_('Pink Sky') && await press_('Take it down', 900)) check(state.hangs.some((x) => x.id === 'art-3' && x.takeDown), `${id} taken down`)
  }
  check(errors.length === 0, `${id} no errors ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close()
  if (want('studio') && ['390x844', '844x390', '1366x768'].includes(id)) {
    const guest = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    await guest.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') })
    const g = await guest.newPage()
    await g.goto(origin + '/?tm=1&nodebug=1'); await g.waitForFunction(() => window.__tmLayout?.w > 0, undefined, { timeout: 25000 }); await g.waitForTimeout(4000)
    await g.evaluate(() => { window.__tmPaintOpen = 'practice' }); await g.waitForTimeout(2500)
    await g.screenshot({ path: join(out, `c-guest-${id}.png`) })
    await guest.close()
  }
}
for (const s of SIZES) await run(s).catch((e) => check(false, `${s.join('x')} ${String(e).slice(0, 200)}`))
await browser.close()
server.close()
console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
