// The one bottom toolbar in every scene, at the owner's shapes:
//   828x309 and 757x283 sideways phones, 844x390, 1180x820, 1366x768, 1920x1080, 1266x420 short
//   tablet browser, 390x844 portrait phone.
// Screenshots every scene (hall, atelier entrance plus closet and mirror, pond walk plus the fishing
// dock, bait pouch, wager picker, catch card, bait shop and fish journal, personal room, painting
// viewer, minigames, help desk), checks the bar is inside the frame, its buttons are present and
// clear of each other and the joystick, that scene controls end 8 px above the bar, that modal
// panels stand the bar down, and that map/backpack/camera emit TM_TOOLBAR press, settings opens the
// HUD panel, mail opens the letters view and home asks for the room.
// Usage: node scripts/lab-toolbar.mjs [bundle-dir] [out-dir]   (ONLY=hall,atelier,...)
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-toolbar/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-toolbar')
mkdirSync(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const rooms = Object.fromEntries(Object.values(JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))).map((r) => [r.slug, r]))
const pieces = [join(app, 'assets/pieces'), join(app, 'out/fixture-media/pieces')]
const pieceMap = Object.fromEntries(pieces.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const EMPTY_LETTERS = () => ({ version: 1, doc: { delivered: [0], opened: [], completed: [], counters: {}, seen: {} } })
let letters = EMPTY_LETTERS()
const state = { wallet: 500, items: [] }
const GUEST_STATE = FIX.state({ stamps: state.wallet, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  if (path === '/api/bootstrap') {
    if (query.get('pond')) return json(res, 200, { doors: [] })
    const slug = query.get('room')
    if (slug) {
      const room = rooms[slug]
      if (!room) return json(res, 404, { error: 'not_found' })
      return json(res, 200, { v: 1, doors: [], room: { ...room, draft: undefined, placements: room.placements, open: room.open, canEdit: true } })
    }
    return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return res.writeHead(body ? 200 : 400, { 'content-type': 'application/json' }).end(body ?? '{"error":"bad_request"}')
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: { letters, outfit: null } })
  if (path === '/api/me/slots/letters' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (body.doc) letters = { version: 1, doc: body.doc }
    return json(res, 200, letters)
  }
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') return json(res, 200, { version: 1, doc: JSON.parse((await readBody(req)) || '{}').doc ?? {} })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: state.wallet, items: state.items, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-closet' })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/rooms/r-closet' || path === '/api/rooms/r-cozy') return json(res, 200, { slug: path.split('/').pop(), canEdit: true, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/atelier' || path === '/api/atelier/keeps') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path === '/api/pond/special') return json(res, 200, GUEST_SPECIAL)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', null))
  if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
  if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
  if (path === '/api/pond/dex') return json(res, 200, GUEST_DEX)
  if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
  if (path.startsWith('/api/pond/')) return json(res, 404, { error: 'not_found' })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path.startsWith('/api/')) return json(res, 200, {})
  const file = pieceMap[path] ?? (path.startsWith('/pieces/') ? pieceFile(path) : null) ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

const SIZES = [
  { id: 'phone-828x309', w: 828, h: 309, dpr: 2, touch: true },
  { id: 'phone-757x283', w: 757, h: 283, dpr: 2, touch: true },
  { id: 'phone-844x390', w: 844, h: 390, dpr: 2, touch: true },
  { id: 'desktop-1180x820', w: 1180, h: 820, dpr: 1, touch: false },
  { id: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { id: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
  { id: 'tablet-1266x420', w: 1266, h: 420, dpr: 1, touch: false },
  { id: 'phone-390x844', w: 390, h: 844, dpr: 2, touch: true },
].filter((s) => !process.env.LAB_SIZES || process.env.LAB_SIZES.split(',').includes(s.id))
const SCENES = (process.env.ONLY ? process.env.ONLY.split(',') : ['hall', 'atelier', 'pond', 'personal', 'viewer', 'minigames', 'helpdesk'])
let failures = 0
const check = (ok, line) => { if (!ok) failures++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); return ok }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function open(size, query = '?tm=1') {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const lines = [], errors = []
  const page = await ctx.newPage()
  page.on('console', (m) => {
    const t = m.text().trim()
    if (t.startsWith('TM_')) lines.push(t)
    else if (m.type() === 'error' && !/Failed to load resource|status of 404|Empty resource path|Ignored attempt to cancel a touchstart/.test(t)) errors.push(t)
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(base + query, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const P = { size, ctx, page, lines, errors }
  P.shot = async (name) => { const file = join(out, `${size.id}-${name}.png`); await page.screenshot({ path: file }); return file }
  P.mark = () => lines.length
  P.since = (m) => lines.slice(m)
  P.last = (re) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) return lines[i]; return '' }
  P.wait = async (re, ms = 30000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { const hit = P.last(re); if (hit) return hit; await page.waitForTimeout(100) }
    return ''
  }
  P.waitSince = async (m, re, ms = 5000) => {
    const end = Date.now() + ms
    while (Date.now() < end) { if (lines.slice(m).some((l) => re.test(l))) return true; await page.waitForTimeout(80) }
    return false
  }
  P.canvas = async () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } })
  P.cam = async () => { const m = /camera=(-?[\d.]+)/.exec(P.last(/^TM_STATS /)); return m ? +m[1] : null }
  P.tap = async (x, y) => {
    if (size.touch) {
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(x), y: Math.round(y), radiusX: 1, radiusY: 1, force: 1, id: 1 }] })
      await sleep(90)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
    } else {
      await page.mouse.move(x, y); await page.mouse.down(); await sleep(80); await page.mouse.up()
    }
    await sleep(250)
  }
  P.tapWorld = async (x, y) => {
    const c = await P.cam()
    const r = await P.canvas()
    const fh = Math.max(6.4, 3.6 / (r.w / r.h))
    const camY = fh * (0.7766 - 0.5)
    return P.tap(r.x + r.w / 2 + (x - (c ?? x)) * r.h / fh, r.y + r.h / 2 - (y - camY) * r.h / fh)
  }
  P.goto = async (x) => {
    await page.evaluate((h) => { window.__tmHook = h }, `goto:${x}`)
    await sleep(3200)
    return P.cam()
  }
  return P
}

function snapshot(P) {
  return P.page.evaluate(() => {
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } }
    const bar = document.getElementById('tm-toolbar')
    const app = document.getElementById('app-container')
    const joy = document.getElementById('tm-joy-base')
    const ids = ['stamps', 'map', 'home', 'chat-open', 'send', 'backpack', 'camera', 'settings']
    const buttons = {}
    for (const id of ids) buttons[id] = rect(document.getElementById('tm-toolbar-' + id))
    return {
      on: !!bar && bar.classList.contains('tm-on'),
      narrow: !!bar && bar.classList.contains('tm-narrow'),
      chatOpen: !!bar && bar.classList.contains('tm-chat'),
      log: !!bar && bar.classList.contains('tm-log'),
      bar: rect(bar), app: rect(app), mail: rect(document.getElementById('tm-toolbar-mail')),
      mailBadge: (() => { const e = document.getElementById('tm-toolbar-mail-badge'); return e && !e.hidden ? e.textContent : null })(),
      stamps: document.getElementById('tm-toolbar-stamp-count')?.textContent ?? null,
      unread: (() => { const e = document.getElementById('tm-toolbar-unread'); return e && !e.hidden ? e.textContent : null })(),
      buttons,
      input: rect(document.getElementById('tm-toolbar-text')),
      form: rect(document.getElementById('tm-toolbar-form')),
      chatSettings: rect(document.getElementById('tm-toolbar-chat-settings')),
      chatSettingsHidden: document.getElementById('tm-toolbar-chat-settings')?.hidden !== false,
      joy: rect(joy), joyOn: !!joy && joy.classList.contains('tm-on'),
      viewer: window.__tmViewerFull === true,
      text: bar ? bar.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : '',
    }
  })
}
function overlap(a, b, pad = 0) {
  return !!a && !!b && a.x + a.w > b.x + pad && a.x < b.x + b.w - pad && a.y + a.h > b.y + pad && a.y < b.y + b.h - pad
}
function inside(a, b, tol = 2) {
  return !!a && !!b && a.x >= b.x - tol && a.y >= b.y - tol && a.right <= b.right + tol && a.bottom <= b.bottom + tol
}
function buttonsOk(s) {
  const bad = []
  const visible = []
  for (const [id, r] of Object.entries(s.buttons)) {
    if (!r || r.w < 8 || r.h < 8) continue // a folded chat button or the inline input is display:none
    visible.push([id, r])
    if (!inside(r, s.bar, 3)) bad.push(`${id}:outside-bar`)
  }
  if (visible.length < 5) bad.push(`only ${visible.length} visible controls`)
  const list = visible
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const [a, ra] = list[i], [b, rb] = list[j]
    if (overlap(ra, rb, 1)) bad.push(`${a}/${b}:overlap`)
  }
  return bad
}
async function clickButton(P, id) {
  const s = await snapshot(P)
  const r = s.buttons[id]
  if (!r) return null
  await P.tap(r.x + r.w / 2, r.y + r.h / 2)
  return s
}
async function closePanel(P) {
  const s = await snapshot(P)
  if (s.on) { await clickButton(P, 'settings'); await sleep(500); return }
  const r = await P.canvas()
  await P.tap(r.x + r.w * 0.2, r.y + r.h * 0.45)
  await sleep(600)
}

async function checkButtons(P, label) {
  const s = await snapshot(P)
  check(s.on, `${label}: the bar is up`)
  check(inside(s.bar, s.app), `${label}: the bar is inside the frame`)
  check(inside(s.mail, s.app), `${label}: Percy's mail is inside the frame`)
  const bad = buttonsOk(s)
  check(bad.length === 0, `${label}: buttons present and clear of each other${bad.length ? ' (' + bad.join(', ') + ')' : ''}`)
  if (s.joyOn) check(!overlap(s.bar, s.joy, 2), `${label}: the bar clears the joystick`)
  check(s.stamps !== null, `${label}: the stamp chip is in the bar (${s.stamps})`)
  if (s.narrow) {
    check(s.chatOpen === false, `${label}: chat is folded to its button on a narrow frame`)
    await clickButton(P, 'chat-open')
    await sleep(250)
    const o = await snapshot(P)
    check(o.chatOpen && o.form && o.form.w > 100, `${label}: the chat button expands into the input`)
    if (o.chatOpen) {
      await P.page.keyboard.press('Escape').catch(() => {})
      await P.page.evaluate(() => { const b = document.getElementById('tm-toolbar-log-close'); if (b) b.click() })
      await sleep(200)
    }
  } else {
    check(s.form && s.form.w > 160, `${label}: the chat input is inline on a wide frame`)
  }
  return s
}

async function pressProbes(P, label) {
  for (const id of ['map', 'backpack', 'camera']) {
    const m = P.mark()
    await clickButton(P, id)
    check(await P.waitSince(m, new RegExp(`^TM_TOOLBAR press ${id}$`), 3000), `${label}: ${id} emits TM_TOOLBAR press ${id}`)
    // Map and backpack open a card over the bar; the camera flashes. Let each finish before the next press.
    if (id === 'camera') await P.page.waitForTimeout(1500)
    else { await P.page.waitForTimeout(500); await P.page.keyboard.press('Escape'); await P.page.waitForTimeout(500) }
  }
  let m = P.mark()
  await clickButton(P, 'settings')
  check(await P.waitSince(m, /^TM_HUD panel opened$/, 4000), `${label}: settings opens the existing settings panel`)
  await closePanel(P)
  check(await P.waitSince(m, /^TM_HUD panel closed$/, 4000), `${label}: Escape closes the settings panel`)
}

async function shotScene(P, name) {
  const file = await P.shot(name)
  const s = await snapshot(P)
  return { file, state: s }
}

async function waitScene(P, re, ms = 30000) { return P.wait(re, ms) }

// The page publishes the bar's top in *page* CSS px; a sideways phone draws the scene at
// __tmScreen.shrink page px per layout px, so the scene's own coordinates are page / shrink.
async function layoutBarTop(P) {
  return P.page.evaluate(() => {
    const top = window.__tmToolbarStageTop || 0
    const shrink = (window.__tmScreen && window.__tmScreen.shrink) || 1
    return top / shrink
  })
}

// Layout px -> page px for a probe rect: the canvas is the scene's layout box scaled by `s`.
async function layoutScale(P) {
  const off = await P.canvas()
  const m = /(?:^| )w=([\d.]+)/.exec(P.last(/^TM_FISH layout /))
  const w = m ? +m[1] : off.w
  return { x: off.x, y: off.y, s: off.w / w }
}

async function tapLayout(P, r) {
  const k = await layoutScale(P)
  await P.tap(k.x + (r.x + r.w / 2) * k.s, k.y + (r.y + r.h / 2) * k.s)
}

function probeRect(P, name) {
  const m = new RegExp(`^TM_FISH rect ${name} (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+)$`).exec(P.last(new RegExp(`^TM_FISH rect ${name} `)))
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null
}

// The thumb dock's lowest control (action ring, bait disc, reel bar) must end 8 layout px above the bar.
async function fishDockClear(P) {
  const m = /ring=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+).*bait=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(P.last(/^TM_FISH thumb /))
  if (!m) return { ok: false, note: 'no TM_FISH thumb probe' }
  const r = /meter_y=(-?[\d.]+) meter_h=(-?[\d.]+)/.exec(P.last(/^TM_FISH layout /))
  const bar = await layoutBarTop(P)
  const bottoms = [+m[2] + +m[4], +m[6] + +m[8]]
  if (r) bottoms.push(+r[1] + +r[2])
  const low = Math.max(...bottoms)
  return { ok: bar > 0 && low <= bar - 8 + 1, note: `lowest=${low.toFixed(1)} barTop=${bar.toFixed(1)}` }
}

async function forceFish(P, cmd) {
  const m = P.mark()
  await P.page.evaluate((c) => { window.__tmFishForce = c }, cmd)
  const ok = await P.waitSince(m, /^TM_FISH force /, 5000)
  await sleep(900)
  return ok
}

async function runSize(size) {
  letters = EMPTY_LETTERS()
  const dir = join(out, size.id)
  mkdirSync(dir, { recursive: true })
  const results = []
  const P = await open(size)
  try {
    const started = await waitScene(P, /^TM_STATS /, 90000)
    check(!!started, `${size.id}: the hall starts`)
    await sleep(1200)
    if (SCENES.includes('hall')) {
      const s = await checkButtons(P, `${size.id} hall`)
      await pressProbes(P, `${size.id} hall`)
      const { file, state } = await shotScene(P, 'hall')
      results.push({ size: size.id, scene: 'hall', file, ...state })
      check(state.text.includes('Finding the other visitors') || state.stamps !== null, `${size.id} hall: the status/input state is present`)
    }

    if (size.touch && size.w < size.h) {
      console.log(`note ${size.id}: the upright phone shows the game's turn overlay; painting viewer/minigames cannot open here`)
    }
    if (SCENES.includes('viewer') && !(size.touch && size.w < size.h)) {
      // Walk to the first fixture painting and open it.
      await P.goto(11.8908)
      await sleep(600)
      const before = P.mark()
      await P.tapWorld(11.8908, 2.326)
      const opened = await P.waitSince(before, /^TM_VIEWER show /, 12000)
      check(opened, `${size.id} viewer: the painting opens`)
      await sleep(900)
      if ((await snapshot(P)).on) await checkButtons(P, `${size.id} viewer`)
      const { file, state } = await shotScene(P, 'viewer')
      results.push({ size: size.id, scene: 'viewer', file, ...state })
      console.log(`note ${size.id} viewer: bar on=${state.on} viewer=${state.viewer}`)
      await P.page.keyboard.press('Escape').catch(() => {})
      await sleep(900)
    }

    if (SCENES.includes('minigames') && !(size.touch && size.w < size.h)) {
      for (let i = 0; i < 10; i++) { const c = await P.goto(56.74); if (typeof c === 'number' && Math.abs(c - 56.74) < 0.6) break }
      await sleep(800)
      const before = P.mark()
      await P.tapWorld(57.685, 0.936)
      const opened = await P.waitSince(before, /^TM_MINIGAME desktop/, 12000)
      check(opened, `${size.id} minigames: the computer opens`)
      await sleep(700)
      if ((await snapshot(P)).on) {
        await checkButtons(P, `${size.id} minigames`)
        const m = P.mark()
        await clickButton(P, 'settings')
        check(await P.waitSince(m, /^TM_HUD panel opened$/, 4000), `${size.id} minigames: settings opens over the card`)
        await closePanel(P)
      }
      const { file, state } = await shotScene(P, 'minigames')
      results.push({ size: size.id, scene: 'minigames', file, ...state })
      console.log(`note ${size.id} minigames: bar on=${state.on}`)
      await P.page.keyboard.press('Escape').catch(() => {})
      await sleep(900)
    }

    if (SCENES.includes('atelier')) {
      const m = P.mark()
      await P.page.evaluate(() => { window.__tmRoom = 'atelier' })
      const entered = await P.waitSince(m, /^TM_ROOM enter atelier/, 30000)
      check(entered, `${size.id} atelier: the room loads`)
      await sleep(1600)
      const s = await checkButtons(P, `${size.id} atelier`)
      const { file, state } = await shotScene(P, 'atelier')
      results.push({ size: size.id, scene: 'atelier', file, ...state })
      // The two close-ups are full-screen: their controls run to the bottom, so the bar must stand down.
      if (!(size.touch && size.w < size.h)) {
        for (const mode of ['closet', 'mirror']) {
          const mm = P.mark()
          await P.page.evaluate((k) => { window.__tmAtelier = k }, mode)
          const opened = await P.waitSince(mm, new RegExp(`^TM_ATELIER open ${mode}`), 12000)
          check(opened, `${size.id} atelier ${mode}: the close-up opens`)
          await sleep(900)
          const st = await snapshot(P)
          check(st.on === false, `${size.id} atelier ${mode}: the bar stands down under the close-up`)
          const shot = await shotScene(P, `atelier-${mode}`)
          results.push({ size: size.id, scene: `atelier-${mode}`, file: shot.file, ...shot.state })
          await P.page.keyboard.press('Escape').catch(() => {})
          await sleep(800)
        }
      }
    }

    if (SCENES.includes('pond')) {
      const m = P.mark()
      await P.page.evaluate(() => { window.__tmRoom = 'pond' })
      const entered = await P.waitSince(m, /^TM_ROOM enter pond|^TM_POND /, 30000)
      check(entered, `${size.id} pond: the walk loads`)
      await sleep(1800)
      const s = await checkButtons(P, `${size.id} pond`)
      const { file, state } = await shotScene(P, 'pond')
      results.push({ size: size.id, scene: 'pond', file, ...state })
      if (!(size.touch && size.w < size.h)) {
        // The fishing view: the dock (cast ring, bait disc, reel bar) must clear the bar.
        const fm = P.mark()
        await P.page.evaluate(() => { window.__tmPond = 'fish 1' })
        const fOpen = await P.waitSince(fm, /^TM_FISH open /, 25000)
        check(fOpen, `${size.id} pond fishing: the view opens`)
        await sleep(1400)
        if (fOpen) {
          await forceFish(P, 'idle')
          const fs = await snapshot(P)
          if (fs.on) {
            await checkButtons(P, `${size.id} pond fishing`)
            const clear = await fishDockClear(P)
            check(clear.ok, `${size.id} pond fishing: the dock ends above the bar (${clear.note})`)
          } else console.log(`note ${size.id} pond fishing: bar hidden`)
          let shot = await shotScene(P, 'pond-fishing')
          results.push({ size: size.id, scene: 'pond-fishing', file: shot.file, ...shot.state })
          // The bait pouch sits above the lifted bait disc.
          await forceFish(P, 'pouch')
          const pouch = probeRect(P, 'shot')
          check(!!pouch, `${size.id} pond pouch: the Call your shot link is reported`)
          await shotScene(P, 'pond-pouch')
          if (pouch) {
            const pk = P.mark()
            await tapLayout(P, pouch)
            check(await P.waitSince(pk, /^TM_FISH picker/, 5000), `${size.id} pond pouch: the wager picker opens`)
            await sleep(700)
            const ps = await snapshot(P)
            check(ps.on === false, `${size.id} pond wager picker: the bar stands down`)
            shot = await shotScene(P, 'pond-picker')
            results.push({ size: size.id, scene: 'pond-picker', file: shot.file, ...shot.state })
            await P.page.keyboard.press('Escape').catch(() => {})
            await sleep(600)
          }
          // The catch card is modal too.
          await forceFish(P, 'reveal crab uncommon shiny 14.2 no 7')
          const cs = await snapshot(P)
          check(cs.on === false, `${size.id} pond catch card: the bar stands down`)
          shot = await shotScene(P, 'pond-catch')
          results.push({ size: size.id, scene: 'pond-catch', file: shot.file, ...shot.state })
          await P.page.evaluate(() => { window.__tmFishClose = '1' })
          await P.wait(/^TM_POND fishing closed/, 10000)
          await sleep(900)
        }
        // The bait shop and journal are full-screen sheets: the bar stands down for them as the
        // decorations drawer does.
        for (const kind of ['fishmonger', 'fishdex']) {
          const pm = P.mark()
          await P.page.evaluate((k) => { window.__tmPond = 'open ' + k }, kind)
          const pOpen = await P.waitSince(pm, new RegExp(`^TM_POND panel ${kind}`), 15000)
          check(pOpen, `${size.id} pond ${kind}: the panel opens`)
          await sleep(1000)
          const pst = await snapshot(P)
          check(pst.on === false, `${size.id} pond ${kind}: the bar stands down`)
          const pshot = await shotScene(P, `pond-${kind}`)
          results.push({ size: size.id, scene: `pond-${kind}`, file: pshot.file, ...pshot.state })
          await P.page.keyboard.press('Escape').catch(() => {})
          await sleep(900)
        }
      }
    }

    if (SCENES.includes('personal')) {
      const m = P.mark()
      await P.page.evaluate(() => { window.__tmRoom = 'personal:r-closet' })
      const entered = await P.waitSince(m, /^TM_PERSONAL /, 30000)
      check(entered, `${size.id} personal: the room loads`)
      await sleep(1600)
      const s = await checkButtons(P, `${size.id} personal`)
      check(s.mailBadge === '1', `${size.id} personal: Percy's badge shows one unopened letter (${s.mailBadge})`)
      const { file, state } = await shotScene(P, 'personal')
      results.push({ size: size.id, scene: 'personal', file, ...state })
      if (state.on) {
        const mm = P.mark()
        const ms = await snapshot(P)
        if (ms.mail) await P.tap(ms.mail.x + ms.mail.w / 2, ms.mail.y + ms.mail.h / 2)
        check(await P.waitSince(mm, /^TM_LETTER open 0 /, 6000), `${size.id} personal: mail opens the letters view`)
        await sleep(500)
        await P.page.keyboard.press('Escape').catch(() => {})
        await sleep(500)
      }
    }

    if (SCENES.includes('hall') && SCENES.includes('personal')) {
      // Home from another room: back to the hall, press it, and wait for the personal room to load.
      const back = P.mark()
      await P.page.evaluate(() => { window.__tmRoom = 'hall' })
      if (await P.waitSince(back, /^TM_ROOM enter hall/, 30000)) {
        await sleep(1200)
        const m = P.mark()
        await clickButton(P, 'home')
        check(await P.waitSince(m, /^TM_TOOLBAR press home$/, 4000), `${size.id} hall: home emits TM_TOOLBAR press home`)
        check(await P.waitSince(m, /^TM_PERSONAL /, 30000), `${size.id} hall: home opens the visitor's own room`)
      }
    }

    if (SCENES.includes('helpdesk')) {
      const H = await open(size, '?help=1&tm=1')
      const desk = await H.wait(/^TM_SHEET help page=1\/3/, 60000)
      check(!!desk, `${size.id} help desk: the sheet opens`)
      await sleep(700)
      const { file, state } = await shotScene(H, 'helpdesk')
      results.push({ size: size.id, scene: 'helpdesk', file, ...state })
      console.log(`note ${size.id} helpdesk: bar on=${state.on}`)
      await H.ctx.close()
    }

    check(P.errors.length === 0, `${size.id}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 3).join(' | ') + ')' : ''}`)
  } catch (err) {
    check(false, `${size.id}: lab failed (${err && err.stack ? err.stack.split('\n')[0] : err})`)
    console.log(String(err && err.stack ? err.stack : err))
  } finally {
    await P.ctx.close().catch(() => {})
  }
  return results
}

const all = []
for (const size of SIZES) all.push(...await runSize(size))

// The tablet/iPad overlay joystick is not one of the four screenshot shapes; check its collision rule
// separately so the bar is proven to lift it rather than cover it.
{
  const size = { id: 'tablet-1366x1024', w: 1366, h: 1024, dpr: 1, touch: true }
  const P = await open(size)
  await P.wait(/^TM_STATS /, 90000)
  await sleep(5200)
  const s = await snapshot(P)
  check(s.joyOn, `${size.id}: the overlay joystick is up`)
  check(s.on && !overlap(s.bar, s.joy, 2), `${size.id}: the bar clears the overlay joystick`)
  await P.ctx.close()
}
await writeFile(join(out, 'report.json'), JSON.stringify({ sizes: SIZES, scenes: all.map(({ file, ...s }) => ({ file: file.replace(out + '/', ''), ...s })) }, null, 2))

// Contact sheet: each scene row at its size, trimmed into a labelled grid.
async function tile(src, w, h, label) {
  const img = Buffer.isBuffer(src)
    ? await sharp(src).resize({ width: w, height: h, fit: 'contain', background: { r: 24, g: 10, b: 16, alpha: 1 } }).png().toBuffer()
    : await sharp(src).resize({ width: w, height: h, fit: 'contain', background: { r: 24, g: 10, b: 16, alpha: 1 } }).png().toBuffer()
  const pad = 6, head = 24
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 2 * pad}" height="${h + head}">
    <rect width="100%" height="100%" fill="#180a10"/>
    <text x="${pad}" y="17" font-family="sans-serif" font-size="13" fill="#fdf2df">${label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`
  return sharp({ create: { width: w + 2 * pad, height: h + head, channels: 4, background: { r: 24, g: 10, b: 16, alpha: 1 } } })
    .composite([{ input: Buffer.from(svg), left: 0, top: 0 }, { input: img, left: pad, top: head }]).png().toBuffer()
}
async function missing(label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
    <rect width="640" height="360" fill="#1c0d14"/>
    <text x="320" y="172" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#d9a5b5">${label}</text>
    <text x="320" y="202" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#8d6473">the game asks the phone to turn sideways</text>
  </svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}
// The panel/card states sit beside their scene in the contact sheet.
const SHEET_SCENES = [...SCENES]
if (SCENES.includes('atelier')) SHEET_SCENES.push('atelier-closet', 'atelier-mirror')
if (SCENES.includes('pond')) SHEET_SCENES.push('pond-fishing', 'pond-pouch', 'pond-picker', 'pond-catch', 'pond-fishmonger', 'pond-fishdex')
const cells = []
for (const size of SIZES) for (const scene of SHEET_SCENES) {
  const r = all.find((x) => x.size === size.id && x.scene === scene)
  const file = r?.file ?? join(out, size.id, `${scene}.png`)
  if (existsSync(file)) cells.push(await tile(file, 640, 360, `${size.id} ${scene}${r && r.on === false ? ' (bar hidden)' : ''}`))
  else cells.push(await tile(await missing(`${size.id} ${scene}`), 640, 360, `${size.id} ${scene} (not playable upright)`))
}
const cols = 4, cw = 640 + 12, ch = 360 + 24 + 6
await sharp({ create: { width: cols * cw + 12, height: Math.ceil(cells.length / cols) * ch + 12, channels: 4, background: { r: 12, g: 6, b: 9, alpha: 1 } } })
  .composite(cells.map((buf, i) => ({ input: buf, left: 6 + (i % cols) * cw, top: 6 + Math.floor(i / cols) * ch })))
  .png().toFile(join(out, 'contact-sheet.png'))

console.log(`screenshots: ${out}`)
console.log(failures === 0 ? 'ok: toolbar lab passed' : `FAILED (${failures})`)
await browser.close()
server.close()
process.exit(failures === 0 ? 0 : 1)
