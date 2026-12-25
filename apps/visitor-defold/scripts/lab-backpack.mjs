// The toolbar's Backpack Inventory (owner mock toolbar-mock.png): the four target shapes, all three
// tabs, a guest's sign-in line, a tap on each kind, and the grid's scroller.
// Usage: node scripts/lab-backpack.mjs [bundle-dir] [out-dir]
// Default bundle: dist/html5-hooks-backpack/TinyMuseums (a hooks build with backpack.go mounted in
// bootstrap.collection; the scratch bundle used for verification is .scratch/backpack-app/dist/...).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-backpack/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-backpack')
mkdirSync(out, { recursive: true })
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const room = fixture.closet
const OWNER = '11111111-1111-4111-8111-111111111111'
const BASE_ITEMS = ['prop:cubby', 'prop:mug', 'prop:plant', 'prop:window', 'prop:shelf', 'prop:wall-shelf',
  'costume:tutu', 'costume:cardigan-red', 'bow:kiki', 'character:otter', 'character:bruce', 'keepsake:camera', 'keepsake:mp3-player']
const ALL_FISH = ['star-snapper', 'crab', 'puffer', 'blobfish'].flatMap((item) =>
  ['normal', 'shiny', 'golden', 'moonlit', 'prismatic'].map((variant) => ({ item, variant, count: 2 })))
const STATE = { guest: false, items: BASE_ITEMS, writes: [], crowded: false }

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.otf': 'font/otf', '.css': 'text/css' }
const pieces = join(app, 'assets/pieces')
const pieceMap = Object.fromEntries((existsSync(pieces) ? readdirSync(pieces) : []).map((f) => [`/pieces/${f}`, join(pieces, f)]))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (slug === room.slug) return json(res, 200, { v: 1, doors: [], room: { ...room, open: true, canEdit: true } })
    return json(res, 200, { v: 1, doors: [] })
  }
  if (path === '/api/me') return json(res, 200, { member: STATE.guest ? null : { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return STATE.guest ? json(res, 401, { error: 'signed_out' })
    : json(res, 200, { slots: STATE.outfit ? { outfit: STATE.outfit } : {} })
  if (path === '/api/pond/state') return json(res, 200, {
    bucket: { 'star-snapper': 2, boot: 1 }, fish: STATE.crowded ? ALL_FISH : [{ item: 'star-snapper', variant: 'golden', count: 2 }],
  })
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (req.headers['x-tm-member'] !== OWNER) return json(res, 403, { error: 'wrong_member' })
    STATE.writes.push({ action: 'outfit', body })
    STATE.outfit = body
    return json(res, 200, body)
  }
  if (path === '/api/wallet') return STATE.guest ? json(res, 401, { error: 'signed_out' })
    : json(res, 200, { is_member: true, balance: 500, items: STATE.items, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/rooms/home') return STATE.guest ? json(res, 401, { error: 'signed_out' }) : json(res, 200, { slug: room.slug })
  if (path === `/api/rooms/${room.slug}`) return json(res, 200, { slug: room.slug, theme: room.theme, kind: 'personal',
    published: room.placements, canEdit: true, open: true, draft: room.placements, draftVersion: 1 })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/atelier/keeps' || path === '/api/atelier') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path.startsWith('/api/')) return json(res, 200, {})
  const file = pieceMap[path] ?? (path.startsWith('/pieces/') ? pieceFile(path) : null) ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
const errors = []
const shots = []

const last = (lines, re) => {
  for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m }
  return null
}
const num = (m, i) => Number(m[i])
async function waitFor(P, re, ms = 20000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const m = last(P.lines.slice(from), re)
    if (m) return m
    await P.page.waitForTimeout(80)
  }
  return null
}
function rect(line) {
  const m = /^TM_BACKPACK rect (\S+) (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(line)
  return m && { id: m[1], data: m[2], x: num(m, 3), y: num(m, 4), w: num(m, 5), h: num(m, 6) }
}
function rectFor(P, id, data) {
  for (let i = P.lines.length - 1; i >= 0; i--) {
    const r = rect(P.lines[i])
    if (r && r.id === id && (data === undefined || r.data === data)) return r
  }
  return null
}

function screenInfo(P) {
  const m = last(P.lines, /^TM_BACKPACK screen (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) w=(\d+) h=(\d+) css_w=([\d.]+) css_h=([\d.]+)/)
  return m && { ox: num(m, 1), oy: num(m, 2), scale: num(m, 3), H: num(m, 4), W: num(m, 5),
    w: num(m, 6), h: num(m, 7), css_w: num(m, 8), css_h: num(m, 9) }
}
async function canvasBox(P) {
  return P.page.evaluate(() => { const c = document.getElementById('canvas').getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height } })
}
async function tapRect(P, r) {
  const S = screenInfo(P), c = await canvasBox(P)
  const fx = c.w / S.css_w, fy = c.h / S.css_h
  await P.tap(c.x + (r.x + r.w / 2) * fx, c.y + (r.y + r.h / 2) * fy)
}
async function showTab(P, tab) {
  await P.page.evaluate((t) => { window.__tmBackpack = 'tab ' + t }, tab)
  return waitFor(P, new RegExp(`^TM_BACKPACK model \\S+ ${tab} `), 4000)
}

async function openPage(viewport, dpr, touch, guest = false) {
  STATE.guest = guest
  STATE.items = guest ? [] : STATE.items
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch })
  const page = await context.newPage()
  const P = { page, context, lines: [], touch, viewport, dpr }
  page.on('console', (m) => {
    P.lines.push(m.text())
    if (/^ERROR:SCRIPT|^ERROR:GUI/.test(m.text())) errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${base}/?nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  // The page's toolbar/mail chrome is another brief's; the panel's shots are about the card.
  await page.addStyleTag({ content: '#tm-toolbar,#tm-toolbar-mail{display:none!important}' }).catch(() => {})
  if (!await waitFor(P, /TM_HUD screen /, 60000)) {
    console.log('BOOT TAIL\n' + P.lines.slice(-40).join('\n'))
    throw new Error('game did not start')
  }
  if (touch && viewport.width > viewport.height) {
    await page.getByRole('button', { name: 'Keep playing sideways' }).tap()
  }
  const cdp = touch ? await context.newCDPSession(page) : null
  async function tap(x, y) {
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await page.waitForTimeout(80)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else {
      await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up()
    }
    await page.waitForTimeout(220)
  }
  async function shot(name) {
    const file = join(out, `${name}.png`)
    await page.screenshot({ path: file })
    shots.push(file)
    return file
  }
  return { ...P, cdp, tap, shot }
}

async function openPanel(P) {
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmBackpack = 'open objects' })
  return waitFor(P, STATE.guest ? /^TM_BACKPACK model guest/ : /^TM_BACKPACK rect item keepsake:camera /, 10000, from)
}

const SIZES = [
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'short-1266x420', w: 1266, h: 420, dpr: 1, touch: false },
  { label: 'sideways-844x390', w: 844, h: 390, dpr: 2, touch: true },
  { label: 'portrait-390x844', w: 390, h: 844, dpr: 2, touch: true },
]

// Four shapes, three tabs each.
for (const size of SIZES) {
  STATE.items = BASE_ITEMS
  const P = await openPage({ width: size.w, height: size.h }, size.dpr, size.touch)
  // The member's room has no minimap or hall chrome behind the portrait card; the panel itself is the
  // same wherever it opens.
  await P.page.evaluate(() => { window.__tmRoom = 'personal:r-closet' })
  if (!await waitFor(P, /^TM_PERSONAL r-closet /, 20000)) console.log('room tail\n' + P.lines.slice(-20).join('\n'))
  await P.page.waitForTimeout(250)
  const opened = await openPanel(P)
  check(!!opened, `${size.label}: opens (${opened ? opened[0] : 'no model'})`)
  // The upright-phone turn card (test builds suppress it when the backpack opens) takes 0.25 s to poll.
  await P.page.waitForTimeout(400)
  const cardLine = last(P.lines, /TM_BACKPACK card (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
  check(!!cardLine, `${size.label}: reports the card rect`)
  const S = screenInfo(P)
  check(!!S, `${size.label}: reports its layout window`)
  if (cardLine && S) {
    const c = { x: num(cardLine, 1), y: num(cardLine, 2), w: num(cardLine, 3), h: num(cardLine, 4) }
    check(c.x + c.w <= S.css_w + 0.5 && c.y >= 0 && c.y + c.h <= S.css_h + 0.5,
      `${size.label}: card fits (${c.x.toFixed(1)},${c.y.toFixed(1)} ${c.w}x${c.h} in ${S.css_w}x${S.css_h})`)
    check(c.x + c.w >= S.css_w - 13, `${size.label}: card against the top right`)
  }
  for (const tab of ['objects', 'outfits', 'characters']) {
    if (tab !== 'objects') {
      const r = rectFor(P, 'tab', tab)
      check(!!r, `${size.label}: ${tab} tab rect`)
      if (r) await tapRect(P, r)
      check(!!await waitFor(P, new RegExp(`^TM_BACKPACK model \\S+ ${tab} `), 4000), `${size.label}: ${tab} tab shown`)
    }
    const model = last(P.lines, /^TM_BACKPACK model (\S+) (\S+) (\d+) (\d+) (\d+)/)
    if (model) {
      const counts = { objects: num(model, 3), outfits: num(model, 4), characters: num(model, 5) }
      check(counts[tab] > 0, `${size.label}: ${tab} has things (${counts[tab]})`)
    }
    await P.shot(`${size.label}-${tab}`)
  }
  const box = last(P.lines, /TM_BACKPACK scrollbox (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) content (-?[\d.]+)/)
  if (box && size.label.startsWith('short')) {
    check(num(box, 5) > num(box, 4), `${size.label}: the grid outgrows the page (${num(box, 5).toFixed(0)} > ${num(box, 4).toFixed(0)})`)
  }
  await P.context.close()
}

// Catches stay in the bag, gadgets activate, and wardrobe changes reach the current rig.
{
  STATE.items = BASE_ITEMS
  const P = await openPage({ width: 1366, height: 768 }, 1, false)
  await openPanel(P)
  const fish = rectFor(P, 'item', 'catch:star-snapper:golden')
  check(!!fish && !rectFor(P, 'item', 'prop:cubby'), 'objects: catches and gadgets instead of room props')
  if (fish) await tapRect(P, fish)
  check(!!await waitFor(P, /^TM_BACKPACK tap object catch:star-snapper:golden/, 3000), 'objects: inspect a catch')
  check(!last(P.lines, /^TM_BACKPACK closed/), 'objects: the bag stays open when looking at a catch')
  const ipod = rectFor(P, 'item', 'keepsake:mp3-player')
  check(!!ipod, 'objects: the iPod appears once')
  if (ipod) await tapRect(P, ipod)
  check(!!await waitFor(P, /^TM_AUDIO song play/, 4000), 'objects: the iPod plays')
  await openPanel(P)
  const camera = rectFor(P, 'item', 'keepsake:camera')
  check(!!camera, 'objects: the camera appears')
  if (camera) await tapRect(P, camera)
  check(!!await waitFor(P, /^TM_CAMTOOL message toolbar_camera/, 5000), 'objects: the camera opens')
  await P.context.close()
}

{
  STATE.items = BASE_ITEMS
  const P = await openPage({ width: 1366, height: 768 }, 1, false)
  await openPanel(P)
  check(!!await showTab(P, 'outfits'), 'wardrobe: outfits tab')
  const outfit = rectFor(P, 'item', 'costume:tutu')
  check(!!outfit, 'wardrobe: outfit thumb')
  if (outfit) await tapRect(P, outfit)
  check(!!await waitFor(P, /^TM_HALL outfit bunny tutu /, 7000), 'wardrobe: the hall visitor wears the outfit in place')
  check(!!await waitFor(P, /^TM_BACKPACK save 200 ok/, 5000), 'wardrobe: the outfit saves')

  await P.page.evaluate(() => { window.__tmRoom = 'personal:r-closet' })
  check(!!await waitFor(P, /^TM_PERSONAL r-closet /, 20000), 'wardrobe: personal room loads')
  await openPanel(P)
  check(!!await showTab(P, 'characters'), 'wardrobe: characters tab')
  const character = rectFor(P, 'item', 'character:otter')
  check(!!character, 'wardrobe: character thumb')
  if (character) await tapRect(P, character)
  check(!!await waitFor(P, /^TM_ROOM outfit otter tutu /, 7000), 'wardrobe: personal room switches to the otter and keeps its outfit')
  check(!!await waitFor(P, /^TM_RIG ready otter/, 7000), 'wardrobe: the otter rig finishes loading')
  const write = STATE.writes.at(-1)
  check(write?.body?.doc?.character?.v === 'otter' && write?.body?.doc?.costume?.v === 'tutu', 'wardrobe: the save keeps both choices')
  await P.shot('wear-in-place')
  await P.context.close()
}

// The grid scrolls in a short window and the content moves under the fixed header.
{
  STATE.crowded = true
  const P = await openPage({ width: 1266, height: 420 }, 1, false)
  await openPanel(P)
  const box = last(P.lines, /TM_BACKPACK scrollbox (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) content (-?[\d.]+)/)
  check(!!box, 'scroll: the panel reports its page and content')
  const content = box ? num(box, 5) : 0
  const pageH = box ? num(box, 4) : 0
  check(content > pageH + 40, `scroll: ${content.toFixed(0)} px of slots in a ${pageH.toFixed(0)} px page`)
  const S = screenInfo(P), canvas = await canvasBox(P)
  const fx = canvas.w / S.css_w, fy = canvas.h / S.css_h
  await P.page.mouse.move(canvas.x + (318 + 187) * fx, canvas.y + (12 + 140) * fy)
  await P.page.evaluate(() => {
    document.getElementById('canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: 260, bubbles: true, cancelable: true }))
  })
  check(!!await waitFor(P, /^TM_BACKPACK scroll ([1-9][\d.]*)/, 4000), 'scroll: the wheel moves the grid')
  const scroll = last(P.lines, /^TM_BACKPACK scroll (-?[\d.]+)/)
  if (scroll) {
    const y = num(scroll, 1)
    check(y > 0 && y <= content - pageH + 0.5, `scroll: ${y.toFixed(1)} px, clamped to ${(content - pageH).toFixed(1)}`)
    const item = rectFor(P, 'item')
    check(!!item, 'scroll: the first thumb was reported')
  }
  await P.shot('short-1266x420-objects-scrolled')
  await P.context.close()
  STATE.crowded = false
}

// A scrim tap, the X and Escape all close.
{
  STATE.items = BASE_ITEMS
  const P = await openPage({ width: 1366, height: 768 }, 1, false)
  await openPanel(P)
  const x = rectFor(P, 'close')
  if (x) await tapRect(P, x)
  check(!!await waitFor(P, /^TM_BACKPACK closed/, 3000), 'close: the X')
  await openPanel(P)
  const canvas = await canvasBox(P)
  await P.tap(canvas.x + 30, canvas.y + canvas.h - 30)
  check(!!await waitFor(P, /^TM_BACKPACK closed/, 3000), 'close: a scrim tap')
  await openPanel(P)
  await P.page.keyboard.press('Escape')
  check(!!await waitFor(P, /^TM_BACKPACK closed/, 3000), 'close: Escape')
  await P.context.close()
}

// A guest early in onboarding sees the quiet empty state.
{
  STATE.items = BASE_ITEMS
  const P = await openPage({ width: 390, height: 844 }, 2, true, true)
  const opened = await openPanel(P)
  check(!!opened, 'guest: opens')
  check(!!await waitFor(P, /^TM_BACKPACK model guest /, 4000), 'guest: the model is signed out')
  const signin = last(P.lines, /^TM_BACKPACK meta signin (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
  check(!signin && !rectFor(P, 'signin'), 'guest: the sign-in invitation waits for onboarding')
  check(!!rectFor(P, 'item'), 'guest: the photo album is there')
  await P.shot('portrait-390x844-guest')
  await P.context.close()
}

check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 4).join(' | ') : ''}`)

// A contact sheet of the four shapes at the objects tab, and the mock beside the desktop shot.
async function tile(file, w, h, label) {
  const img = await sharp(file).resize({ width: w, height: h, fit: 'contain', background: { r: 20, g: 12, b: 8, alpha: 1 } }).png().toBuffer()
  const pad = 8, head = 26
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 2 * pad}" height="${h + head}">
    <rect width="100%" height="100%" fill="#140c08"/>
    <text x="${pad}" y="18" font-family="sans-serif" font-size="13" fill="#fdf2df">${label}</text></svg>`
  return sharp({ create: { width: w + 2 * pad, height: h + head, channels: 4, background: { r: 20, g: 12, b: 8, alpha: 1 } } })
    .composite([{ input: Buffer.from(svg), left: 0, top: 0 }, { input: img, left: pad, top: head }]).png().toBuffer()
}
const mock = process.env.BACKPACK_MOCK ?? join(process.env.HOME ?? '', 'Downloads/mocks/2026-12-07/pasted/toolbar-mock.png')
const cells = []
const sources = [
  [mock, 'OWNER MOCK 1366x768'],
  [join(out, 'desktop-1366x768-objects.png'), 'desktop 1366x768 objects'],
  [join(out, 'short-1266x420-objects.png'), 'short 1266x420 objects'],
  [join(out, 'sideways-844x390-objects.png'), 'sideways 844x390 objects'],
  [join(out, 'portrait-390x844-objects.png'), 'portrait 390x844 objects'],
]
for (const [file, label] of sources) {
  if (existsSync(file)) cells.push(await tile(file, 640, 360, label))
}
if (cells.length) {
  const cw = 640 + 16, ch = 360 + 26 + 8
  await sharp({ create: { width: cw + 16, height: cells.length * ch + 16, channels: 4, background: { r: 12, g: 8, b: 6, alpha: 1 } } })
    .composite(cells.map((buf, i) => ({ input: buf, left: 8, top: 8 + i * ch }))).png().toFile(join(out, 'compare-tabs.png'))
}

await browser.close()
server.close()
console.log(`screenshots: ${out} (${shots.length} files)`)
console.log(passed ? 'ok: backpack lab passed' : 'FAILED')
process.exit(passed ? 0 : 1)
