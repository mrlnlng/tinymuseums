// Phone-scale lab for the rooms area (scale step 2): the costume atelier (loading curtain, entrance,
// closet, mirror, keeps), the personal room (at rest, decorate drawer, broom, room chat), the Studio
// (overview plus its guest board and paintings sections) and room entry/back. Every size the owner
// asked for is opened as the real page, and each screen is captured whole. A contact sheet per size
// goes to <out>/<size>/contact-sheet.png with every shot scaled to fit its cell.
//
// Run it BEFORE and AFTER a change (the bundle is the test-hooks build):
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-scale-rooms.mjs \
//     dist/html5-hooks-rooms/TinyMuseums out/scale-2/rooms/before
// Usage: node scripts/lab-scale-rooms.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-rooms/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/scale-2/rooms/before')
mkdirSync(out, { recursive: true })

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const SIZES = [
  { label: 'ph-828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true },
  { label: 'ph-757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true },
  { label: 'ph-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true },
  { label: 'ph-667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true },
  { label: 'ph-390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true },
  { label: 'tablet-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
].filter((s) => !ONLY || ONLY.includes(s.label))

const OWNER = '11111111-1111-4111-8111-111111111111'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const PLACE = (id, kind, ref, zone, x, y) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }) })
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-middle', 'prop', 'cubby', 'floor', 0.4),
  PLACE('p-chair', 'prop', 'chair', 'floor', 1.6),
  PLACE('m-dust', 'mess', 'dust', 'floor', 3),
]
const items = ['prop:mug', 'prop:plant', 'prop:chair', 'prop:cubby', 'finish:wallpaper-cream', 'finish:baseboard-short']
const state = { member: OWNER, open: true, draft: structuredClone(placements), version: 1, balance: 500 }
const dust = [{ id: 'd1', ref: 'dust', zone: 'floor', x: 3 }, { id: 'd2', ref: 'dust', zone: 'floor', x: 6 }, { id: 'd3', ref: 'dust', zone: 'floor', x: 9 }]
const view = () => ({ slug: 'r-scale', theme: 'cozy', width: 12, ownerName: 'Scale Owner', open: true, canEdit: true, placements: structuredClone(state.draft), dust })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    if (slug !== 'r-scale') return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: view() })
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') return json(res, 200, { slots: {} })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: state.balance, items, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (!rm[2] && req.method === 'GET') return json(res, 200, { slug: 'r-scale', theme: 'cozy', kind: 'personal', published: view().placements, canEdit: true, open: true, draft: state.draft, draftVersion: state.version, dust })
    await readBody(req)
    if (rm[2] === 'draft') { state.version += 1; return json(res, 200, { ok: true, version: state.version }) }
    return json(res, 200, { ok: true })
  }
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  // Studio: the owner's fake session and a quiet museum (nothing waiting, every count zero).
  if (path === '/api/studio/session') return json(res, 200, { artist: { id: OWNER, name: 'Scale Owner', slug: 'scale-owner' } })
  if (path === '/api/studio/overview') return json(res, 200, {
    waiting: { total: 0, locations: [], doors: false },
    counts: { paintings: 3, hanging: 2, storage: 1, emptyFrames: 0, missingDetails: 0, wallViews: 0, openBugs: 0 },
    needsLook: { emptyFrames: [] },
  })
  if (path === '/api/studio/paintings') return json(res, 200, { paintings: [] })
  if (path === '/api/studio/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/studio/doors' || path === '/api/studio/codes' || path === '/api/studio/hang') return json(res, 200, { doors: [], codes: [], rooms: [] })
  if (path === '/api/studio/visits') return json(res, 200, { days: 7, daysTotal: 0, visits: 0, unique: 0, columns: [], rows: [] })
  if (path === '/api/studio/analytics') return json(res, 200, { days: 7, views: 0, unique: 0, columns: [], rows: [] })
  if (path === '/api/studio/bugs') return json(res, 200, { open: 0, reports: [] })
  if (path.startsWith('/api/studio/')) return json(res, 200, {})
  if (path.startsWith('/api/')) return json(res, 200, {})
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (file) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
    return res.writeHead(404).end()
  }
  // The page's routed addresses (/museum/studio, /museum/atelier, /museum/r/<slug>) serve the bundle.
  if (!extname(path) && (path === '/museum' || path.startsWith('/museum/'))) path = '/index.html'
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({
  channel: 'chromium',
  args: process.env.TM_GPU
    ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (P, re) => { for (let i = P.lines.length - 1; i >= 0; i--) { const m = re.exec(P.lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P, re); if (m) return m; await sleep(80) }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function press(P, x, y, hold = 120) {
  const cdp = P.cdp
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 5, radiusY: 5, force: 1 }] })
    await frames(P, 3); await sleep(hold)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await P.page.mouse.move(x, y); await P.page.mouse.down(); await sleep(hold); await frames(P, 3); await P.page.mouse.up()
  }
  await frames(P, 2); await sleep(500)
}
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape'); await frames(P, 2); await sleep(700)
}
const shot = (P, name) => P.page.screenshot({ path: join(P.dir, name + '.png'), scale: 'css' })
async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
// A layout CSS coordinate from a probe to the page's CSS box. A sideways phone lays out a virtual
// 600-tall window and draws it at shrink = visible_h / 600; everywhere else one layout px is one page
// CSS px (lua/screen.lua).
const layoutScale = (size) => (size.phone ? Math.max(0.45, size.h / 600) : 1)
// The decorate drawer is laid out through Screen.panel_live: on a phone its layout is the visible window
// times the panel boost (0.7 / shrink), and it is then drawn at shrink, so one layout px is 0.7 page px.
const panelScale = (size) => (size.phone ? 0.7 : 1)
const layoutToPage = (rect, size, x, y, panel) => { const s = panel ? panelScale(size) : layoutScale(size); return { x: rect.x + x * s, y: rect.y + y * s } }

async function capture(P, name, report, extra) {
  try {
    await shot(P, name)
    if (extra) report[name] = extra
  } catch (e) { report.errors.push(`${name}: ${e.message}`) }
}

const summary = []
for (const size of SIZES) {
  const dir = join(out, size.label)
  mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch,
  })
  const page = await ctx.newPage()
  const P = { size, ctx, page, dir, lines: [], cdp: size.touch ? await ctx.newCDPSession(page) : null }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + e))
  const report = { size: size.label, viewport: `${size.w}x${size.h}`, dpr: size.dpr, touch: size.touch, errors: [] }
  try {
    const forced = size.portrait ? '&insets=0,0,59,34' : (size.phone ? '&insets=44,44,0,21' : '')
    const query = `?tm=1&nodebug=1${forced}`
    await page.goto(`${base}/${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForFunction(() => window.__tmScreen && document.getElementById('canvas') && document.getElementById('canvas').width > 0, null, { timeout: 90000 }).catch(() => {})
    const booted = await waitFor(P, /TM_HUD screen /, 40000)
    if (size.portrait) {
      await sleep(4500)
      report.turnCard = !!(await waitFor(P, /TM_TURN on/, 6000))
      await capture(P, '1-turn', report)
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      await ctx.close()
      continue
    }
    if (!booted) throw new Error('no TM_HUD screen (release build?)')
    const screen = last(P, /TM_HUD screen ([\d.]+)x([\d.]+) dpr=([\d.]+) fit=([\d.]+) scale=([\d.]+) css=([\d.]+) phone=(\w+)/)
    report.screen = screen ? { w: num(screen, 1), h: num(screen, 2), dpr: num(screen, 3), fit: num(screen, 4), scale: num(screen, 5), css: num(screen, 6), phone: screen[7] } : null
    if (size.phone) report.insets = await page.evaluate(() => window.__tmScreen && window.__tmScreen.insets)
    if (!(await waitFor(P, /TM_STATS /, 60000))) throw new Error('no TM_STATS (hall did not load)')
    await sleep(1800)
    const rect = await pageRect(P)
    report.canvas = { x: +rect.x.toFixed(2), y: +rect.y.toFixed(2), w: +rect.w.toFixed(2), h: +rect.h.toFixed(2) }
    await capture(P, '1-hall', report)

    // ---- The costume atelier, in through its hall door (room entry: the loading curtain). ----
    await page.evaluate(() => { window.__tmRoom = 'atelier' })
    const loading = await waitFor(P, /TM_ATELIER loading/, 8000)
    report.atelierLoading = !!loading
    if (loading) { await sleep(250); await capture(P, '2-atelier-loading', report) }
    report.atelierLoaded = !!(await waitFor(P, /TM_ATELIER loaded/, 20000))
    await sleep(1600)
    await capture(P, '3-atelier-entrance', report)
    report.keeps = last(P, /TM_KEEPS (?:stamp|purse|visitor|hint)[^\n]*/)?.[0] ?? null
    // The closet and the mirror open through the room's own hook (the wardrobe/glass taps otherwise).
    await page.evaluate(() => { window.__tmAtelier = 'closet' })
    const closet = await waitFor(P, /TM_ATELIER open closet/, 8000)
    await sleep(900)
    await capture(P, '4-atelier-closet', report)
    report.closet = !!closet
    // The close-up's controls in layout CSS px, for judging tap targets and fit.
    await esc(P)
    await page.evaluate(() => { window.__tmAtelier = 'mirror' })
    const mirror = await waitFor(P, /TM_ATELIER open mirror/, 8000)
    await sleep(900)
    await capture(P, '5-atelier-mirror', report)
    report.mirror = !!mirror
    await esc(P)
    // Back out to the hall: the room entry/back path.
    await page.evaluate(() => { window.__tmRoom = 'hall' })
    report.backToHall = !!(await waitFor(P, /TM_ROOM enter hall/, 15000))
    await sleep(1500)
    await capture(P, '6-hall-back', report)

    // ---- The personal room: at rest, the decorate drawer, the broom and the room chat. ----
    const sinceRoom = P.lines.length
    await page.evaluate(() => { window.__tmRoom = 'personal:r-scale' })
    report.roomEntered = !!(await waitFor(P, /TM_DECOR idle decorate=/, 30000))
    await sleep(2000)
    await capture(P, '7-room-rest', report)
    const idle = last(P, /TM_DECOR idle decorate=([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)/)
    report.roomLines = P.lines.filter((l) => /TM_(ROOM|DECOR|PACK|BROOM|PERSONAL|BOOT)/.test(l)).slice(-30)
    if (idle) {
      const g = layoutToPage(rect, size, +idle[1] + +idle[3] / 2, +idle[2] + +idle[4] / 2, true)
      await press(P, g.x, g.y)
      report.drawerOpen = !!(await waitFor(P, /TM_DECOR edit/, 8000))
      await sleep(1400)
      await capture(P, '8-room-decorate', report)
      const screenLine = last(P, /TM_DECOR screen [^\n]*/)
      report.decorScreen = screenLine?.[0] ?? null
      // The drawer closes by its DONE button; DONE is the first focus stop, so Tab then Enter does
      // exactly what a tap on it does (Escape is not the drawer's key).
      const done = last(P, /TM_ACTION done ([\d.-]+),([\d.-]+),([\d.-]+),([\d.-]+)/)
      if (done) {
        report.decorDone = { x: num(done, 1), y: num(done, 2), w: num(done, 3), h: num(done, 4) }
        const d = layoutToPage(rect, size, +done[1] + +done[3] / 2, +done[2] + +done[4] / 2, true)
        const idleBefore = P.lines.length
        await press(P, d.x, d.y)
        report.drawerClosed = await waitFor(P, /TM_DECOR idle decorate=/, 6000) ? true : false
        if (!report.drawerClosed) console.log('  drawer did not close at ' + JSON.stringify(d) + ' ' + P.lines.slice(-4).join(' | '))
      } else report.errors.push('no TM_ACTION done')
      await sleep(800)
    } else report.errors.push('no TM_DECOR idle entry point')
    // The broom: tap its reported box and photograph the sweeping state and its chip.
    const broom = last(P, /TM_BROOM box ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
    if (broom) {
      report.broomBox = { x: num(broom, 1), y: num(broom, 2), w: num(broom, 3), h: num(broom, 4) }
      const b = layoutToPage(rect, size, +broom[1] + +broom[3] / 2, +broom[2] + +broom[4] / 2)
      await press(P, b.x, b.y)
      report.broomStarted = !!(await waitFor(P, /TM_BROOM start/, 5000))
      report.broomLines = P.lines.filter((l) => /TM_(BROOM|DECOR|ROOM draw|PERSONAL)/.test(l)).slice(-12)
      await sleep(900)
      await capture(P, '9-room-broom', report)
      await esc(P)
      await sleep(800)
    } else report.errors.push('no TM_BROOM box')
    // The room's chat drawer (main/presence/chat.lua via its test hook).
    await page.evaluate(() => { window.__tmChat = 'open' })
    report.chatOpen = !!(await waitFor(P, /TM_CHAT open/, 8000))
    await sleep(1200)
    await capture(P, '10-room-chat', report)
    const chat = last(P, /TM_CHAT rect panel ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
    if (chat) report.chatPanel = { x: num(chat, 1), y: num(chat, 2), w: num(chat, 3), h: num(chat, 4) }
    const chatBtn = last(P, /TM_CHAT rect button ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
    if (chatBtn) report.chatButton = { x: num(chatBtn, 1), y: num(chatBtn, 2), w: num(chatBtn, 3), h: num(chatBtn, 4) }
    await page.evaluate(() => { window.__tmChat = 'close' })
    await sleep(500)

    // ---- The owner's Studio (fake session): overview, guest board, paintings. ----
    await page.goto(`${base}/museum/studio${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForFunction(() => window.__tmScreen && document.getElementById('canvas') && document.getElementById('canvas').width > 0, null, { timeout: 90000 }).catch(() => {})
    const studio = await waitFor(P, /TM_STUDIO view overview/, 60000)
    report.studioOverview = !!studio
    await sleep(1500)
    await capture(P, '11-studio-overview', report)
    const viewLine = last(P, /TM_STUDIO view (\S+) section (\S*) w=(\d+) h=(\d+)/)
    if (viewLine) report.studioSize = { view: viewLine[1], section: viewLine[2], w: num(viewLine, 3), h: num(viewLine, 4) }
    // The content scroller: a drag (touch) or wheel must bring the cards below the fold into view.
    await page.mouse.move(rect.x + rect.w * 0.5, rect.y + rect.h * 0.8)
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, Math.max(120, Math.floor(rect.h * 0.3))); await sleep(300) }
    await sleep(600)
    await capture(P, '11b-studio-overview-scrolled', report)
    for (const [cmd, name] of [['section:guestboard', '12-studio-guestboard'], ['section:paintings', '13-studio-paintings']]) {
      await page.evaluate((cmd) => { window.__tmStudio = cmd }, cmd)
      const want = cmd.split(':')[1]
      const seen = await waitFor(P, new RegExp('TM_STUDIO view (\\S+) section ' + want), 20000)
      report[name] = !!seen
      await sleep(1200)
      await capture(P, name, report)
    }
  } catch (e) {
    report.errors.push(String(e && e.message || e))
    try { await shot(P, '0-error') } catch {}
  }
  summary.push(report)
  console.log(size.label + ' ' + JSON.stringify(report))
  await ctx.close()
}

// One contact sheet per size: every shot, in reading order, each scaled to fit its cell.
for (const size of SIZES) {
  const dir = join(out, size.label)
  const names = readdirSync(dir).filter((f) => f.endsWith('.png') && f !== 'contact-sheet.png').sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const cells = []
  for (const f of names) {
    const b = await readFile(join(dir, f)).catch(() => null)
    if (b) cells.push(`<figure><img src="data:image/png;base64,${b.toString('base64')}"><figcaption>${f.replace(/\.png$/, '').replace(/^\d+-/, '')}</figcaption></figure>`)
  }
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  await sheet.setContent(`<!doctype html><head><style>
    body{margin:0;background:#241b15;color:#f6ead7;font:16px system-ui;padding:18px}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
    figure{margin:0;min-width:0;background:#160f0b;padding:8px;border-radius:8px}
    figure img{display:block;max-width:100%;max-height:300px;width:auto;height:auto;margin:0 auto;border-radius:5px;object-fit:contain}
    figcaption{font-size:13px;opacity:.8;margin:6px 0 0;text-align:center}
  </style></head><body>
    <h1 style="font-size:20px;margin:0 0 12px">${size.label} · ${size.w}x${size.h} CSS · DPR ${size.dpr}${size.touch ? ' · coarse touch' : ''}</h1>
    <div class="grid">${cells.join('')}</div></body>`)
  await sheet.screenshot({ path: join(dir, 'contact-sheet.png'), fullPage: true })
  await sheet.close()
}

console.log('\n=== comparisons that matter ===')
for (const r of summary) {
  console.log(`${r.size}: screen ${JSON.stringify(r.screen)} | atelier loading=${r.atelierLoading} loaded=${r.atelierLoaded} back=${r.backToHall} | room ${r.roomEntered} drawer=${r.drawerOpen} broom=${r.broomStarted} chat=${r.chatOpen} | studio overview=${r.studioOverview} guestboard=${r['12-studio-guestboard']} paintings=${r['13-studio-paintings']} | ${r.errors.length ? 'ERRORS ' + r.errors.join(' | ') : 'ok'}`)
}
await browser.close()
server.close()
console.log('screenshots: ' + out)
