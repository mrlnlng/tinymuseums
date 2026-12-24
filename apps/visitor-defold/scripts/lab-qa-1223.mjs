// Screens of the Dec 23 QA round at every standard size: the hall tree's gifts, a personal room, the Backpack's photo
// album, the easels, mixing and selling with real previews, the Odyssey Dash's Top 10, the slow-connection pill and the offline card.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-qa-1223.mjs <out-dir>   (ONLY=390x844,... PARTS=hall,room,...)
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
const photo = (hue, w, h) => sharp({ create: { width: w, height: h, channels: 3, background: `hsl(${hue},55%,62%)` } })
  .composite([{ input: Buffer.from(`<svg width="${w}" height="${h}"><circle cx="${w / 2}" cy="${h * 0.6}" r="${Math.min(w, h) / 5}" fill="#fff6e2"/><rect y="${h * 0.8}" width="${w}" height="${h * 0.2}" fill="#7a5a3c"/></svg>`) }]).jpeg().toBuffer()
const photos = await Promise.all(Array.from({ length: 9 }, (_, i) => (i % 3 === 1 ? photo(i * 40, 585, 1266) : photo(i * 40, 1600, 900))))

let origin, paintings, pots, mixes, sent, seq
function reset() {
  paintings = photos.map((_, i) => ({ id: `photo-${i}`, url: `${origin}/api/media/photo-${i}.jpg`, at: `2026-12-${10 + i}T10:00:00Z`, place: ['hall', 'pond', 'personal', 'atelier'][i % 4] }))
  pots = { 0: { recipe: RECIPES[0] }, 1: { recipe: RECIPES[1] } }
  mixes = []; sent = []; seq = batches.length
}
const FINISH = [{ id: 'finish-wallpaper', kind: 'finish', ref: 'wallpaper-cream', zone: 'wallpaper', x: 0 }, { id: 'finish-flooring', kind: 'finish', ref: 'floor-cottage', zone: 'flooring', x: 0 }]
const ROOM = [...FINISH,
  { id: 'shelf', kind: 'prop', ref: 'shelf', zone: 'wall', x: 4.6, y: 1.9 },
  { id: 'on-1', kind: 'prop', ref: 'jewelry-box', zone: 'top', x: 4.4, y: 2.05, on: 'shelf' },
  { id: 'on-2', kind: 'prop', ref: 'space-moon', zone: 'top', x: 5.0, y: 2.05, on: 'shelf' },
  { id: 'plant', kind: 'prop', ref: 'plant', zone: 'floor', x: 2.6, d: 0 }]
const TUBES = { 0: 5, 1: 5, 2: 5, 3: 5, 4: 5, 17: 5, 18: 5 }
const BOARD = ['Moss', 'Captain Longbeard of the Sea', 'Fern', 'Pip', 'Wren', 'Ash', 'Juniper', 'Otto', 'Tilly', 'Bo']
  .map((name, i) => ({ rank: i + 1, name, points: 12480 - i * 1033, seconds: 300 - i * 20 }))

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  let raw = ''
  for await (const c of req) raw += c
  const body = raw.startsWith('{') ? JSON.parse(raw) : {}
  if (path === '/api/bootstrap') {
    const base = JSON.parse(bootstrap())
    if (!u.searchParams.get('room')) return json(200, base)
    return json(200, { ...base, room: { slug: 'r-qa', theme: 'cozy', width: 12, ownerName: 'Lab', open: true, canEdit: true, dust: [], placements: ROOM } })
  }
  if (path === '/api/me') return json(200, { member: { id: MEMBER, email: 'lab@example.test' } })
  if (path === '/api/me/slots') return json(200, { slots: {} })
  if (path === '/api/wallet') return json(200, { balance: 500, items: ['prop:chair', 'prop:plant', 'prop:shelf', 'prop:mug', 'prop:lamp', 'keepsake:camera', 'easel:3', 'easel:4', 'easel:5'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/pond/photos') return json(200, { photos: paintings })
  if (/^\/api\/pond\/photos\/photo-/.test(path) && req.method === 'DELETE') { paintings = paintings.filter((p) => !path.endsWith(p.id)); return res.writeHead(204).end() }
  const media = path.match(/^\/api\/media\/photo-(\d+)\.jpg$/)
  if (media) return res.writeHead(200, { 'content-type': 'image/jpeg' }).end(photos[+media[1]])
  if (path === '/api/paint') return json(200, { tubes: TUBES, pots, canvases: { gallery2: 2 }, starterKitClaimed: true, slots: { total: 5, used: 2 },
    active: [{ id: 'one', canvasId: 'gallery2', strokeCount: 16 }, { id: 'two', canvasId: 'gallery2', strokeCount: 16, title: 'Second try' }],
    hung: [{ id: 'wall', canvasId: 'gallery2', title: 'On the wall', status: 'signed', strokeCount: 16 }],
    portfolio: [1, 2, 3].map((n) => ({ id: `kept-${n}`, canvasId: 'gallery2', title: `Meadow ${n}`, status: 'signed', strokeCount: 16 })), pigmentsVersion: 1 })
  if (path === '/api/paint/pots/mix') {
    await new Promise((ok) => setTimeout(ok, 1500))
    mixes.push(body); pots[body.well] = { recipe: body.recipe }
    return json(200, { tubes: TUBES, pots })
  }
  const strokes = path.match(/^\/api\/paint\/paintings\/([^/]+)\/strokes$/)
  if (strokes) { sent.push(mixes.length); return json(200, { seq: ++seq, pots, strokeCount: 17 }) }
  const painting = path.match(/^\/api\/paint\/paintings\/([^/]+)$/)
  if (painting) return json(200, { painting: { id: painting[1], canvasId: 'gallery2', status: 'active', bytes: 100, undoFloor: 0, strokeCount: 16 }, batches })
  if (/^\/api\/art\/[^/]+\/image$/.test(path)) return json(404, { error: 'not_found' })
  if (path === '/api/art/sell') return json(200, { price: 50, paintings: [{ id: 'kept-1', title: 'Sunny Hills' }, { id: 'kept-2', title: 'Starry Pond' }, { id: 'kept-3', title: 'Land' }] })
  if (path === '/api/odyssey/leaderboard') return json(200, { rows: BOARD, me: BOARD[2] })
  if (path === '/api/odyssey/score') { sent.push(body); return json(200, { best: body.points, rank: 3 }) }
  if (path === '/api/ping') return res.writeHead(204).end()
  if (/^\/api\/rooms\/r-qa/.test(path)) return json(200, { slug: 'r-qa', theme: 'cozy', kind: 'personal', published: ROOM, canEdit: true, open: true, draft: ROOM, draftVersion: 1, ok: true, version: 1 })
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
  await page.goto(origin + '/?tm=1&nodebug=1')
  check(await wait(/^TM_ROOM enter hall/, 40000), `${id} hall`)
  if (touch && w > h) await page.getByText('Keep playing sideways').click({ timeout: 2500 }).catch(() => {})
  await page.waitForTimeout(1500)
  if (want('hall')) await shot('hall')

  if (want('album')) {
    await js(`window.__tmBackpack = 'open objects'`); await page.waitForTimeout(700); await shot('backpack'); await js(`window.__tmBackpack = 'close'`); await page.waitForTimeout(300)
    await js(`window.__tmAlbumOpen = '1'`)
    check(await wait(/^TM_ALBUM ready 9/), `${id} album lists the photos`)
    await page.waitForTimeout(1800); await shot('album')
    const spots = (await wait(/^TM_ALBUM_VIEW ready view=nil/)).split(' ').slice(4).map((p) => p.split(',').map(Number))
    // The first spot is the whole screen, so twice its middle is the album's own layout (it draws larger on a sideways phone).
    await press(...spots[3], spots[0][0] * 2, spots[0][1] * 2); await page.waitForTimeout(900); await shot('album-large')
    check(await wait(/^TM_ALBUM_VIEW ready view=1/, 2000), `${id} a photo opens large`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    check(lines.includes('TM_ALBUM closed'), `${id} album closes`)
  }
  if (want('connection')) {
    await page.waitForTimeout(10500)
    await js(`window.__tmConnectionForce = 'slow'`)
    check(await until(`window.__tmConnection && window.__tmConnection.pill && !window.__tmConnection.open`), `${id} slow connection shows a pill, not the card`); await shot('slow')
    await js(`window.__tmConnectionForce = 'offline'`); check(await until(`window.__tmConnection.state === 'offline' && window.__tmConnection.open`), `${id} offline card opens`); await shot('offline')
    await js(`window.__tmConnectionForce = ''`)
    check(await until(`!window.__tmConnection.open`), `${id} connection card closes`); await shot('back-online')
    await page.waitForTimeout(2200)
  }
  if (want('sell')) {
    await js(`window.__tmAuctionOpen = '1'`)
    check(await until(`window.__tmAuction && window.__tmAuction.paintings === 3`), `${id} sell list`)
    await page.waitForTimeout(2500); await shot('sell')
    const b = await js(`window.__tmAuction`)
    await press(b.buttons[1].x, b.buttons[1].y, b.layoutW, b.layoutH); await page.waitForTimeout(800); await shot('sell-one')
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  }
  if (want('room') || want('paint')) {
    await js(`window.__tmRoom = 'personal:r-qa'`)
    check(await wait(/^TM_PERSONAL r-qa /, 30000) && await wait(/^TM_ROOM parts /), `${id} room`)
    await page.waitForTimeout(1500); if (want('room')) await shot('room')
  }
  if (want('paint')) {
    await js(`window.__tmPaintOpen = '1'`)
    check(await until(`window.__tmPaintEaselShown`), `${id} easels`)
    await page.waitForTimeout(500)
    if (await js(`window.__tmPaintView`) === 'canvas') { await js(`0`); const back = await js(`window.__tmPaintBack`); await press(back.x, back.y) }
    await page.waitForTimeout(3500); await shot('easels')
    const go = await js(`window.__tmPaintResume`)
    await press(go.x, go.y); await until(`window.__tmPaintView === 'canvas'`); await page.waitForTimeout(1500); await shot('canvas')
    const dabs = await js(`window.__tmPaintDabs`)
    const tube = dabs.find((d) => d.tube === 18) ?? dabs.find((d) => d.tube >= 0)
    if (check(tube, `${id} bought paints are dabs`)) {
      await press(tube.x, tube.y)
      check((await js(`window.__tmPaintDabs`)).filter((d) => d.well >= 0).length === 3, `${id} a tapped paint is ready before the server answers (${mixes.length} answered)`)
      const c = await js(`window.__tmPaintCanvas`)
      await page.mouse.move(...await at(c.x + c.w * 0.3, c.y + c.h * 0.5)); await page.mouse.down(); await page.waitForTimeout(80)
      await page.mouse.move(...await at(c.x + c.w * 0.7, c.y + c.h * 0.55), { steps: 8 }); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(150)
    }
    const mix = await js(`window.__tmPaintPaletteButton`)
    await press(mix.x, mix.y)
    if (!check(await until(`window.__tmPalette`, 3000), `${id} mixing opens`)) { await shot('mix-failed'); console.log(lines.slice(-6).join(' | ')) }
    const p = await js(`window.__tmPalette`)
    for (const n of [0, 1, 1]) await press(p.tubes[n].x, p.tubes[n].y, p.layoutW, p.layoutH, 80)
    await shot('mix')
    await press(p.add.x, p.add.y, p.layoutW, p.layoutH, 0)
    const from = Date.now()
    await until(`(window.__tmPaintDabs || []).filter((d) => d.well >= 0).length === 4`, 3000)
    check(Date.now() - from < 700, `${id} add to palette took ${Date.now() - from} ms`)
    await shot('canvas-after')
    const back = await js(`window.__tmPaintBack`)
    await press(back.x, back.y); await page.waitForTimeout(5000)
    check(mixes.length === 2 && sent.length > 0 && sent[0] >= 1, `${id} strokes went after their mix (${mixes.length}, ${JSON.stringify(sent)})`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  }
  if (want('odyssey') && w > h) {
    await js(`window.__tmOdyssey = 1`)
    check(await wait(/^TM_ODYSSEY open/), `${id} odyssey`)
    await page.waitForTimeout(1200); await shot('odyssey')
    const tap = async (label) => {
      const hit = (await wait(/^TM_ODYSSEY_HITS/)).split(' ').find((s) => s.startsWith(label + ':'))
      if (!check(hit, `${id} odyssey ${label}`)) return
      const [x, y, bw, bh] = hit.slice(label.length + 1).split(',').map(Number)
      await press(x + bw / 2, y + bh / 2)
    }
    await tap('top10'); await wait(/^TM_ODYSSEY board ready/); await shot('odyssey-top10'); await tap('board_close')
    await tap('start'); await page.waitForTimeout(500)
    if (!lines.includes('TM_ODYSSEY intro')) { for (let i = 0; i < 4; i++) await tap('tutorial_next') }
    for (let i = 0; i < 12 && !lines.includes('TM_ODYSSEY run'); i++) { const W = await js(`window.__tmLayout.w`), H = await js(`window.__tmLayout.h`); await press(W / 2, H * 0.3) }
    await page.waitForTimeout(800); await js(`window.__tmOdyssey = 3`)
    check(await wait(/^TM_ODYSSEY placed rank=3/, 15000), `${id} the run is sent and placed`)
    await page.waitForTimeout(900); await shot('odyssey-over')
  }
  check(errors.length === 0, `${id} no errors ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close()
}
// One size at a time: the fake server keeps one member's paints. Start several with ONLY to go faster.
for (const s of SIZES) await run(s).catch((e) => check(false, `${s.join('x')} ${String(e).slice(0, 200)}`))
await browser.close()
server.close()
console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
