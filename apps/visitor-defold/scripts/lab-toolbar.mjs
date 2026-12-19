// The one bottom toolbar in every scene, at the owner's shapes:
//   828x309 and 757x283 sideways phones, 844x390, 1180x820, 1366x768, 1920x1080, 1266x420 short
//   tablet browser, 390x844 portrait phone. A focused owner pass also covers 932x309, 932x430,
//   844x309, 828x309, 757x283 and 667x308: the toolbar must carry the input pill (not the folded
//   chat icon) whenever the on-screen gap between its two button groups is at least ~110 px.
// Screenshots every scene (hall, atelier entrance plus closet and mirror, pond walk plus the fishing
// dock, bait pouch, wager picker, catch card, bait shop and fish journal, personal room, painting
// viewer, minigames, help desk), checks the bar is inside the frame, its buttons are present and
// clear of each other and the joystick, that scene controls end 8 px above the bar, that modal
// panels stand the bar down, and that map/backpack/camera emit TM_TOOLBAR press, settings opens the
// HUD panel, mail opens the letters view and home asks for the room.
// Usage: node scripts/lab-toolbar.mjs [bundle-dir] [out-dir]   (ONLY=hall,atelier,...)
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'
import { signTicket } from '../../../packages/core/src/presence/ticket.ts'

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
const LAB_SECRET = 'lab-toolbar-secret'
let guestMode = false
let signedInMember = false
let ticketRequests = 0
const wsClients = new Set()

// A tiny presence room for the guest case: enough of the wire to join and hear one line, so the
// screenshots prove the log stays readable while the input is replaced.
function wsFrame(text) {
  const body = Buffer.from(text)
  if (body.length < 126) return Buffer.concat([Buffer.from([0x81, body.length]), body])
  const head = Buffer.alloc(4)
  head[0] = 0x81
  head[1] = 126
  head.writeUInt16BE(body.length, 2)
  return Buffer.concat([head, body])
}
function wsSend(socket, message) {
  try { socket.write(wsFrame(JSON.stringify(message))) } catch {}
}
const labPeer = { pid: 'memberAda01', name: 'Ada', x: 2, vx: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, seq: 1 }
function acceptWebSocket(req, socket) {
  const key = req.headers['sec-websocket-key']
  if (!key) { socket.destroy(); return }
  wsClients.add(socket)
  socket.on('close', () => wsClients.delete(socket))
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  socket.on('data', () => {})
  socket.on('error', () => {})
  setTimeout(() => wsSend(socket, { t: 'welcome', pid: 'lab-member-01', peers: [labPeer], holds: {} }), 120)
  setTimeout(() => wsSend(socket, { t: 'said', pid: labPeer.pid, text: 'Hello from the gallery!' }), 700)
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  if (path === '/index.html') {
    guestMode = query.get('guest') === '1'
    signedInMember = !guestMode
  }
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
  if (path === '/api/me/sign-in' && req.method === 'POST') { signedInMember = true; return json(res, 200, {}) }
  if (path === '/api/me/sign-up' && req.method === 'POST') { signedInMember = true; return json(res, 200, {}) }
  if (path === '/api/me/sign-out' && req.method === 'POST') { signedInMember = false; return res.writeHead(204).end() }
  const member = guestMode && !signedInMember ? null : { id: OWNER, email: 'owner@example.test' }
  if (path === '/api/me') return json(res, 200, { member })
  if (path === '/api/me/slots') return json(res, 200, { slots: member ? { letters, outfit: null } : {} })
  if (path === '/api/me/slots/letters' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (body.doc) letters = { version: 1, doc: body.doc }
    return json(res, 200, letters)
  }
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') return json(res, 200, { version: 1, doc: JSON.parse((await readBody(req)) || '{}').doc ?? {} })
  if (path === '/api/wallet') return json(res, 200, { is_member: member !== null, balance: member ? state.wallet : 0, items: member ? state.items : [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-closet' })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/rooms/r-closet' || path === '/api/rooms/r-cozy') return json(res, 200, { slug: path.split('/').pop(), canEdit: true, open: true })
  if (path === '/api/presence/ticket') {
    if (!guestMode) return json(res, 404, { error: 'off' })
    ticketRequests++
    const body = JSON.parse((await readBody(req)) || '{}')
    const exp = Date.now() + 10 * 60 * 1000
    const ticket = await signTicket({
      pid: member ? 'lab-member-01' : 'lab-guest-01',
      name: member ? 'Velvet Easel' : 'Sleepy Teacup',
      room: body.room, exp, ...(member ? { member: true } : {}),
    }, LAB_SECRET)
    return json(res, 200, { ticket, exp, url: `ws://127.0.0.1:${server.address().port}` })
  }
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/lab/say') {
    const pid = query.get('pid') || labPeer.pid
    const text = query.get('text') || 'a lab line'
    for (const socket of wsClients) wsSend(socket, { t: 'said', pid, text })
    return json(res, 200, { ok: true })
  }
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
server.on('upgrade', acceptWebSocket)
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

const SIZES = [
  { id: 'desktop-2200x1000', w: 2200, h: 1000, dpr: 1, touch: false },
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
  if (SCENES.includes('responsive') && size.touch) {
    await page.addInitScript(() => sessionStorage.setItem('tiny-museum:keep-sideways', '1'))
  }
  page.on('console', (m) => {
    const t = m.text().trim()
    if (t.startsWith('TM_')) lines.push(t)
    else if (m.type() === 'error' && !/Failed to load resource|status of 404|Empty resource path|Refused to set unsafe header|Ignored attempt to cancel a touchstart/.test(t)) errors.push(t)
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
    const chat = document.getElementById('tm-chat')
    const hist = document.getElementById('tm-chat-history')
    const idle = document.getElementById('tm-chat-idle')
    const ids = ['stamps', 'map', 'home', 'chat-open', 'backpack', 'camera', 'settings']
    const buttons = {}
    for (const id of ids) buttons[id] = rect(document.getElementById('tm-toolbar-' + id))
    const mode = window.__tmChatMode ?? null
    // The on-screen space between the left and right button groups, i.e. what a pill in the bar
    // could occupy once the folded icon gives way to it. The bar is scaled (sideways phones), so
    // convert its CSS gap to screen px before subtracting the two gaps around the chat slot.
    const barRow = document.getElementById('tm-toolbar-bar')
    const bcs = barRow ? getComputedStyle(barRow) : null
    const barStyleW = barRow ? parseFloat(barRow.style.width) : 0
    const barScale = barRow && barStyleW > 0 ? barRow.getBoundingClientRect().width / barStyleW : 1
    const gap = bcs ? (parseFloat(bcs.columnGap || bcs.gap || '0') || 0) * barScale : 0
    const form = document.getElementById('tm-toolbar-form')
    const free = buttons.home && buttons.backpack ? buttons.backpack.x - buttons.home.right - 2 * gap : null
    const formParent = form && form.parentElement ? (form.parentElement.id || form.parentElement.className || '?') : null
    return {
      on: !!bar && bar.classList.contains('tm-on'),
      narrow: !!bar && bar.classList.contains('tm-narrow'),
      chatOpen: mode === 'side' ? (!!chat && chat.classList.contains('tm-on')) : (!!hist && hist.classList.contains('tm-on')),
      chatMode: mode,
      chatSide: window.__tmChatSide === true,
      fallback: !!bar && bar.classList.contains('tm-strip-fallback'),
      log: !!bar && bar.classList.contains('tm-chat-open'),
      guest: !!bar && bar.classList.contains('tm-guest'),
      bar: rect(bar), app: rect(app), mail: rect(document.getElementById('tm-toolbar-mail')),
      chat: rect(chat), chatPage: rect(document.getElementById('tm-toolbar-log')),
      history: rect(hist), historyOn: !!hist && hist.classList.contains('tm-on'),
      idle: idle ? [...idle.querySelectorAll('.tm-tb-idle-line')].map((el) => rect(el)) : [],
      idleOn: !!idle && idle.classList.contains('tm-on'),
      mailBadge: (() => { const e = document.getElementById('tm-toolbar-mail-badge'); return e && !e.hidden ? e.textContent : null })(),
      stamps: document.getElementById('tm-toolbar-stamp-count')?.textContent ?? null,
      unread: (() => { const e = document.getElementById('tm-toolbar-unread'); return e && !e.hidden ? e.textContent : null })(),
      buttons,
      input: rect(document.getElementById('tm-toolbar-text')),
      form: rect(document.getElementById('tm-toolbar-form')),
      formParent,
      icon: rect(document.getElementById('tm-toolbar-chat-open')),
      free, gap, barScale,
      send: rect(document.getElementById('tm-toolbar-send')),
      signin: rect(document.getElementById('tm-toolbar-signin')),
      joy: rect(joy), joyOn: !!joy && joy.classList.contains('tm-on'),
      stageTop: window.__tmToolbarStageTop || 0,
      vw: innerWidth, vh: innerHeight,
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
  // The sub-panel's own Escape can already have closed the whole settings panel; tapping the gear
  // then would reopen it and the caller's "closed" check would never see the event.
  const last = P.last(/^TM_HUD panel (opened|closed)$/)
  if (!last || last.endsWith('closed')) return
  const s = await snapshot(P)
  if (s.on) { await clickButton(P, 'settings'); await sleep(500); return }
  const r = await P.canvas()
  await P.tap(r.x + r.w * 0.2, r.y + r.h * 0.45)
  await sleep(600)
}

async function checkButtons(P, label) {
  let s = await snapshot(P)
  check(s.on, `${label}: the bar is up`)
  check(inside(s.bar, s.app), `${label}: the bar is inside the frame`)
  check(inside(s.mail, s.app), `${label}: Percy's mail is inside the frame`)
  const bad = buttonsOk(s)
  check(bad.length === 0, `${label}: buttons present and clear of each other${bad.length ? ' (' + bad.join(', ') + ')' : ''}`)
  if (s.joyOn) check(!overlap(s.bar, s.joy, 2), `${label}: the bar clears the joystick`)
  check(s.stamps !== null, `${label}: the stamp chip is in the bar (${s.stamps})`)
  check(Math.abs(s.stageTop - (s.bar.y - s.app.y)) <= 1.5,
    `${label}: __tmToolbarStageTop is the bar row top (${s.stageTop.toFixed(1)} vs ${(s.bar.y - s.app.y).toFixed(1)})`)
  if (s.chatMode === 'strip') {
    // The pill lives in the bar between home and the backpack; focusing it opens the history.
    if (!s.fallback) {
      check(!!s.form && s.form.w > 40 && inside(s.form, s.bar), `${label}: the input pill is in the toolbar`)
      check(!!s.form && !!s.buttons.home && !!s.buttons.backpack && s.form.x >= s.buttons.home.right - 1 && s.form.right <= s.buttons.backpack.x + 1,
        `${label}: the pill sits between home and the backpack`)
      check(!!s.input && inside(s.input, s.bar), `${label}: the input is in the bar`)
      check(!s.chatOpen, `${label}: the history starts closed`)
      check(!s.buttons['chat-open'] || s.buttons['chat-open'].w < 8, `${label}: no chat button while the pill is usable`)
    } else {
      check(s.fallback, `${label}: a narrow bar falls back to the chat button`)
      check(s.buttons['chat-open'] && s.buttons['chat-open'].w >= 14, `${label}: the fallback chat button is in the toolbar`)
      check(!s.chatOpen, `${label}: the fallback history starts closed`)
      await clickButton(P, 'chat-open')
      await sleep(250)
      const o = await snapshot(P)
      check(o.chatOpen && o.historyOn, `${label}: the fallback button opens the history`)
      await P.page.keyboard.press('Escape')
      await sleep(150)
    }
  } else {
    check(!s.chatOpen, `${label}: P5 chat starts folded to its button`)
    await clickButton(P, 'chat-open')
    await sleep(300)
    const o = await snapshot(P)
    check(o.chatOpen, `${label}: the chat button opens the P5 card`)
    check(!!o.chat && o.chat.w >= 60, `${label}: the open P5 card has a usable width (${o.chat ? o.chat.w.toFixed(1) : 'none'})`)
    check(!!o.chat && o.chat.x >= o.app.right - 1, `${label}: P5 card sits in the right bar`)
    check(!o.joyOn, `${label}: the joystick hides while the P5 card is open`)
    check(!!o.input && !!o.chat && inside(o.input, o.chat), `${label}: the card input sits inside the card`)
    check(!!o.send && !!o.chat && inside(o.send, o.chat), `${label}: the card send sits inside the card`)
    await P.page.evaluate(() => { const b = document.getElementById('tm-toolbar-log-close'); if (b) b.click() })
    await sleep(250)
    const c = await snapshot(P)
    check(!c.chatOpen, `${label}: the card close button folds it away`)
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
  const opened = await P.waitSince(m, /^TM_HUD panel opened$/, 4000)
  check(opened, `${label}: settings opens the existing settings panel`)
  // The panel fits itself on the frame after it opens on a short screen; tap only once it settled.
  await P.page.waitForTimeout(450)
  await settingsProbes(P, label)
  await closePanel(P)
  check(await P.waitSince(m, /^TM_HUD panel closed$/, 4000), `${label}: Escape closes the settings panel`)
}

// The Settings panel's Chat block, its Mute someone sub-panel and the close path. The visitor mute
// itself is exercised in the guest run, where a real peer and a new line exist.
async function focusStop(P, id, max = 18) {
  const re = /^TM_HUD focus (\S+)$/
  await P.page.evaluate(() => { const c = document.getElementById('canvas'); if (c) c.focus({ preventScroll: true }) })
  const m = P.mark()
  for (let i = 0; i < max; i++) {
    await P.page.keyboard.press('Tab')
    await P.page.waitForTimeout(90)
    const line = P.since(m).filter((l) => re.test(l)).pop()
    if (line === `TM_HUD focus ${id}` || line === `TM_HUD focus hud:${id}`) return true
  }
  return false
}

// The Settings panel's Chat block, its Mute someone sub-panel and the close path. The rows are
// reached with the HUD's own Tab stops so the check is the same at every scale (the tap geometry is
// covered by the slider/row checks elsewhere). The visitor mute itself is exercised in the guest run,
// where a real peer and a new line exist.
async function settingsProbes(P, label) {
  const rowRe = /^TM_HUD rows chat mute ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) people ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/
  const rowLine = P.last(rowRe)
  const rows = rowLine && rowRe.exec(rowLine)
  const mute = rows && { x: +rows[1], y: +rows[2], w: +rows[3], h: +rows[4],
    right: +rows[1] + +rows[3], bottom: +rows[2] + +rows[4] }
  const people = rows && { x: +rows[5], y: +rows[6], w: +rows[7], h: +rows[8],
    right: +rows[5] + +rows[7], bottom: +rows[6] + +rows[8] }
  const screen = { x: 0, y: 0, right: P.size.w, bottom: P.size.h }
  // TM_HUD's row probes are in the app's design-stage px; map them through the canvas offset and
  // the stage's real shrink for the on-screen check.
  const cv = await P.canvas()
  const scale = await P.page.evaluate(() => (window.__tmScreen && window.__tmScreen.shrink) || 1)
  const at = (r) => ({ ...r, x: cv.x + r.x * scale, y: cv.y + r.y * scale,
    right: cv.x + r.right * scale, bottom: cv.y + r.bottom * scale })
  const muteAt = mute && at(mute)
  const peopleAt = people && at(people)
  check(!!muteAt && !!peopleAt && inside(muteAt, screen, 1) && inside(peopleAt, screen, 1),
    `${label}: the Chat block's rows are on screen`)
  if (!muteAt || !peopleAt) return
  await P.shot('settings-chat')

  check(await focusStop(P, 'mute'), `${label}: Tab reaches Mute chat`)
  let m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, /^TM_CHAT mute on$/, 3000), `${label}: Mute chat turns on`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, /^TM_CHAT mute off$/, 3000), `${label}: Mute chat turns off`)

  check(await focusStop(P, 'people'), `${label}: Tab reaches Mute someone`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, /^TM_HUD chat people opened$/, 3000), `${label}: Mute someone opens its sub-panel`)
  check(await P.waitSince(m, /^TM_HUD chat people 0$/, 3000), `${label}: an empty room says no one else is here`)
  const subRe = /^TM_HUD chat panel (side|over) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)$/
  const subLine = P.last(subRe)
  const sub = subLine && subRe.exec(subLine)
  check(!!sub && cv.x + +sub[2] * scale >= 0 && cv.x + (+sub[2] + +sub[4]) * scale <= P.size.w + 1,
    `${label}: the Mute someone sub-panel fits on screen (${sub ? sub[1] : 'none'})`)
  await P.shot('settings-people')

  const closing = P.mark()
  await P.page.keyboard.press('Escape')
  check(await P.waitSince(closing, /^TM_HUD chat people closed$/, 3000), `${label}: Escape closes Mute someone`)
  const lastPanel = P.last(/^TM_HUD panel (opened|closed)$/)
  check(!!lastPanel && lastPanel.endsWith('opened'), `${label}: closing the sub-panel leaves Settings open`)
}

// A live room (the guest websocket has Ada in it) proves the Chat block's mute really hides a new
// line, and Mute someone really hides that visitor's next line.
async function guestSettings(P, size) {
  const tag = `${size.id} guest`
  const say = (text, pid = 'memberAda01') => P.page.evaluate(([p, t]) =>
    fetch('/api/lab/say?pid=' + encodeURIComponent(p) + '&text=' + encodeURIComponent(t)), [pid, text])
  const hasLine = (text, want = true, timeout = 5000) => P.page.waitForFunction(([t, w]) => {
    const lines = (((window.__tmToolbar || {}).chat || {}).lines) || []
    return lines.some((l) => l.text === t) === w
  }, [text, want], { timeout }).then(() => true, () => false)

  let m = P.mark()
  await clickButton(P, 'settings')
  check(await P.waitSince(m, /^TM_HUD panel opened$/, 4000), `${tag}: Settings opens the Chat block`)
  check(await focusStop(P, 'mute'), `${tag}: Tab reaches Mute chat`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, /^TM_CHAT mute on$/, 3000), `${tag}: Mute chat turns on`)

  const hidden = `muted at ${Date.now()}`
  await say(hidden)
  check(await hasLine(hidden, false, 1800), `${tag}: a new line stays hidden while chat is muted`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, /^TM_CHAT mute off$/, 3000), `${tag}: Mute chat turns off`)
  check(await hasLine(hidden, true), `${tag}: unmuting shows the line that arrived while muted`)
  const visible = `visible at ${Date.now()}`
  await say(visible)
  check(await hasLine(visible, true), `${tag}: a new line shows again after unmuting`)

  check(await focusStop(P, 'people'), `${tag}: Tab reaches Mute someone`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, /^TM_HUD chat people opened$/, 3000), `${tag}: Mute someone opens its sub-panel`)
  const personRe = /^TM_HUD chat person 1 (\S+) /
  const person = P.since(m).map((l) => personRe.exec(l)).filter(Boolean).pop()
  check(!!person, `${tag}: the sub-panel lists the visitor in the room`)
  if (!person) { await P.page.keyboard.press('Escape'); return }
  const pid = person[1]
  check(await focusStop(P, 'chat-person-1'), `${tag}: Tab reaches the visitor's pill`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, new RegExp(`^TM_CHAT person ${pid} muted$`), 3000), `${tag}: the visitor's pill mutes them`)
  await P.shot('guest-settings-people')
  const theirLine = `Ada muted at ${Date.now()}`
  await say(theirLine, pid)
  check(await hasLine(theirLine, false, 1800), `${tag}: the muted visitor's new line stays hidden`)
  m = P.mark()
  await P.page.keyboard.press('Enter')
  check(await P.waitSince(m, new RegExp(`^TM_CHAT person ${pid} unmuted$`), 3000), `${tag}: the pill unmutes them`)
  check(await hasLine(theirLine, true), `${tag}: unmuting the visitor shows their line`)

  m = P.mark()
  await P.page.keyboard.press('Escape')
  check(await P.waitSince(m, /^TM_HUD chat people closed$/, 3000), `${tag}: Escape closes Mute someone`)
  await sleep(350) // let the sub-panel's Escape release land before the next press
  m = P.mark()
  await P.page.keyboard.press('Escape')
  check(await P.waitSince(m, /^TM_HUD panel closed$/, 3000), `${tag}: Escape closes Settings`)
  await sleep(300)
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

// An upright phone shows the Defold turn-sideways card, which must own every page control: the
// toolbar is hidden and a page guard sits above it (the stress report's bug 2 / this task's fix).
async function runUpright(size) {
  const P = await open(size, '?tm=1')
  try {
    const on = await P.wait(/TM_TURN on/, 15000)
    check(!!on, `${size.id} upright: the turn-sideways card is up`)
    await sleep(400)
    const state = await P.page.evaluate(() => {
      const g = document.getElementById('tm-turn-guard')
      const bar = document.getElementById('tm-toolbar')
      const gear = document.getElementById('tm-toolbar-settings')
      const r = gear ? gear.getBoundingClientRect() : null
      const at = r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null
      return {
        blocked: document.documentElement.classList.contains('tm-turn-block'),
        guard: g ? getComputedStyle(g).display : 'missing',
        bar: bar ? getComputedStyle(bar).visibility : 'missing',
        hit: at ? (at.id || at.className) : 'none',
      }
    })
    check(state.blocked && state.guard === 'block', `${size.id} upright: a page guard covers the toolbar`, JSON.stringify(state))
    check(state.bar === 'hidden', `${size.id} upright: the toolbar is hidden behind the turn card`, JSON.stringify(state))
    check(String(state.hit).includes('tm-turn-guard'), `${size.id} upright: a tap on the gear reaches the guard, not the toolbar`, String(state.hit))
    const file = await P.shot('upright-guard')
    check(P.errors.length === 0, `${size.id} upright: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
    return [{ size: size.id, scene: 'upright-guard', file }]
  } catch (err) {
    check(false, `${size.id} upright: lab failed (${err && err.stack ? err.stack.split('\n')[0] : err})`)
    return []
  } finally {
    await P.ctx.close().catch(() => {})
  }
}

// A guest still reads the room, but the input is a sign-in pill (wide) or the folded chat button
// (narrow) that opens the existing account sheet.
async function runGuest(size) {
  const dir = join(out, size.id)
  mkdirSync(dir, { recursive: true })
  const results = []
  const P = await open(size, '?tm=1&guest=1')
  const card = () => {
    const m = /card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(P.last(/^TM_SHEET account .* card=/) ?? '')
    return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
  }
  const stop = (action) => {
    for (let i = P.lines.length - 1; i >= 0; i--) {
      const m = /^TM_SHEET stop \S+ (\S+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(P.lines[i])
      if (m && m[1] === action) return { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
    }
    return null
  }
  // The account card's own coordinates are the stage's CSS px (see lab-account-stress's toPage): on a
  // sideways phone the canvas is that stage scaled into the beige page.
  const accountPoint = async (r) => {
    const canvas = await P.canvas()
    const st = await P.page.evaluate(() => (window.__tmScreen ? { ...window.__tmScreen } : null)) || {}
    let W = canvas.w, H = canvas.h
    if (st.sideways) {
      const s = Math.max(0.45, (st.windowH || size.h) / 600)
      const pw = (st.windowW || size.w) / s, ph = (st.windowH || size.h) / s
      const baseMin = Math.min(430, pw - 24, (ph - 24) * 9 / 16)
      W = Math.max(baseMin, Math.min(pw - 24, (ph - 24) * 16 / 9))
      H = ph - 24
    }
    return { x: canvas.x + r.x * canvas.w / W, y: canvas.y + r.y * canvas.h / H, fy: canvas.h / H }
  }
  async function dragCard(dy) {
    const c = card()
    if (!c) return
    const p = await accountPoint({ x: c.x + c.w / 2, y: c.y + c.h / 2 })
    const x = p.x, y = p.y
    const d = dy * p.fy
    if (size.touch) {
      const cdp = await P.ctx.newCDPSession(P.page)
      const at = (yy) => ({ x: Math.round(x), y: Math.round(yy), radiusX: 1, radiusY: 1, force: 1, id: 1 })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(y)] })
      for (const f of [0.25, 0.5, 0.75, 1]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(y + d * f)] })
      await sleep(80)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
    } else {
      await P.page.mouse.move(x, y); await P.page.mouse.down()
      await P.page.mouse.move(x, y + d, { steps: 8 }); await P.page.mouse.up()
    }
    await sleep(300)
  }
  async function ensure(action) {
    let r = stop(action)
    for (let i = 0; r && i < 10; i++) {
      const c = card()
      if (!c || (r.y >= c.y && r.y + r.h <= c.y + c.h)) return r
      await dragCard(r.y + r.h > c.y + c.h ? -90 : 90)
      r = stop(action)
    }
    return r
  }
  // The account card is the same card on every shape; its own lab drives it with the mouse even on a
  // touch viewport, because the card's fields are page inputs, not the toolbar's touch controls.
  async function tapCard(r) {
    const p = await accountPoint({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
    const x = p.x, y = p.y
    if (size.touch) return P.tap(x, y)
    await P.page.mouse.move(x, y)
    await P.page.mouse.down()
    await P.page.waitForTimeout(80)
    await P.page.mouse.up()
    await P.page.waitForTimeout(250)
  }
  try {
    const started = await waitScene(P, /^TM_STATS /, 90000)
    check(!!started, `${size.id} guest: the hall starts`)
    const guestUp = await P.page.waitForFunction(
      () => document.getElementById('tm-toolbar')?.classList.contains('tm-guest') === true,
      null, { timeout: 15000 },
    ).then(() => true, () => false)
    check(guestUp, `${size.id} guest: the toolbar knows this is a guest`)
    await sleep(1200)
    const s = await snapshot(P)
    check(s.on, `${size.id} guest: the bar is up`)
    // On a sideways phone a guest opens the card to read the room; on a large frame the input
    // slot itself is the sign-in pill, so the bar is all they need.
    if (s.chatMode === 'side' && !s.chatOpen) { await clickButton(P, 'chat-open'); await sleep(500) }
    let g = await snapshot(P)
    if (g.chatMode === 'side') {
      const cardText = await P.page.evaluate(() => (document.getElementById('tm-chat')?.textContent || '').replace(/\s+/g, ' '))
      check(g.chatOpen && cardText.includes('Hello from the gallery!'), `${size.id} guest: the chat card stays readable (${cardText.slice(0, 80)})`)
    } else {
      check(g.signin && inside(g.signin, g.bar), `${size.id} guest: the sign-in pill sits in the toolbar`)
    }
    const { file, state } = await shotScene(P, 'guest-hall')
    results.push({ size: size.id, scene: 'guest-hall', file, ...state })
    if (size.id === 'desktop-1366x768' || size.id === 'phone-844x390') await guestSettings(P, size)
    if (size.id === 'phone-844x390') {
      // Opening the HUD panel stands the toolbar down, which folds the P5 card; put it back before
      // the sign-in flow below uses its button.
      const after = await snapshot(P)
      if (after.chatMode === 'side' && !after.chatOpen) { await clickButton(P, 'chat-open'); await sleep(400) }
      g = await snapshot(P)
    }

    const m = P.mark()
    check(g.signin && g.signin.w > 40, `${size.id} guest: the input slot is the sign-in button`)
    check(!g.form || g.form.w < 8, `${size.id} guest: the text input is gone`)
    await sleep(250)
    if (g.signin) await P.tap(g.signin.x + g.signin.w / 2, g.signin.y + g.signin.h / 2)
    let pressed = await P.waitSince(m, /^TM_TOOLBAR press signin$/, 4000)
    if (!pressed && g.signin) {
      await sleep(300)
      await P.tap(g.signin.x + g.signin.w / 2, g.signin.y + g.signin.h / 2)
      pressed = await P.waitSince(m, /^TM_TOOLBAR press signin$/, 4000)
    }
    check(pressed, `${size.id} guest: the chat control asks to sign in`)
    check(await P.waitSince(m, /^TM_SHEET account /, 6000), `${size.id} guest: the account sheet opens`)
    await sleep(600)
    const sheet = await shotScene(P, 'guest-signin')
    results.push({ size: size.id, scene: 'guest-signin', file: sheet.file, ...sheet.state })

    // Sign in from the card: the session changes, presence asks for a member ticket and rejoins,
    // and the text box comes back.
    await P.page.waitForSelector('#tm-sheet-email', { timeout: 5000 })
    await P.page.fill('#tm-sheet-email', 'returning@example.test')
    await P.page.fill('#tm-sheet-password', 'good-password-1')
    // Both fills focus a page field, which raises the tray on this touch build; drop focus so the
    // tray closes and the card's submit hit is not covered by it.
    await P.page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur() })
    // Wait for the tray to close and the card to drop back (the sheet clears its focus and redraws).
    await P.page.waitForFunction(() => {
      const e = document.getElementById('tm-sheet-email')
      const kb = document.getElementById('tm-kb')
      return (!e || getComputedStyle(e).display === 'none') && !(kb && kb.classList.contains('tm-on'))
    }, null, { timeout: 5000 }).catch(() => {})
    await sleep(300)
    const submit = await ensure('submit')
    check(!!submit, `${size.id} guest: the sign-in button is on the card`)
    const signed = P.mark()
    const beforeTickets = ticketRequests
    if (submit) await tapCard(submit)
    check(await P.waitSince(signed, /^TM_PRESENCE reconnect account$/, 8000), `${size.id} guest: signing in reconnects presence`)
    check(ticketRequests > beforeTickets, `${size.id} guest: a fresh member ticket was requested (${ticketRequests - beforeTickets})`)
    check(await P.waitSince(signed, /^TM_PRESENCE open lab-member-01$/, 8000), `${size.id} guest: the member joins the room`)
    const close = await ensure('close')
    const closed = P.mark()
    if (close) await tapCard(close)
    check(await P.waitSince(closed, /^TM_SHEET close$/, 6000), `${size.id} guest: the account card closes`)
    const afterSignin = await snapshot(P)
    if (afterSignin.chatMode === 'side' && !afterSignin.chatOpen) { await clickButton(P, 'chat-open'); await sleep(300) }
    const inputBack = await P.page.waitForFunction(() => {
      const b = document.getElementById('tm-toolbar')
      const f = document.getElementById('tm-toolbar-form')
      return !!b && !b.classList.contains('tm-guest') && !!f && f.getBoundingClientRect().width > 40
    }, null, { timeout: 8000 }).then(() => true, () => false)
    check(inputBack, `${size.id} guest: the chat input is back`)
    const after = await snapshot(P)
    check(!after.guest && after.form && after.form.w > 40, `${size.id} guest: the signed-in input is usable`)
    await P.page.fill('#tm-toolbar-text', 'Hello again')
    await P.page.press('#tm-toolbar-text', 'Enter')
    check(await P.waitSince(signed, /^TM_PRESENCE sent Hello again$/, 5000), `${size.id} guest: the new member can chat at once`)
    const done = await shotScene(P, 'guest-signed-in')
    results.push({ size: size.id, scene: 'guest-signed-in', file: done.file, ...done.state })
    check(P.errors.length === 0, `${size.id} guest: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 3).join(' | ') + ')' : ''}`)
  } catch (err) {
    check(false, `${size.id} guest: lab failed (${err && err.stack ? err.stack.split('\n')[0] : err})`)
    console.log(String(err && err.stack ? err.stack : err))
  } finally {
    await P.ctx.close().catch(() => {})
  }
  return results
}

// The top toolbar from the current mock, on the real shell and Defold bundle.
if (process.env.ONLY === 'responsive') {
  const cases = [
    { id: 'notched-844x280', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21' },
    { id: 'short-757x283', w: 757, h: 283, dpr: 3, touch: true },
    { id: 'landscape-844x390', w: 844, h: 390, dpr: 3, touch: true },
    { id: 'portrait-320x670', w: 320, h: 670, dpr: 2, touch: true },
    { id: 'portrait-375x667', w: 375, h: 667, dpr: 2, touch: true },
    { id: 'portrait-390x844', w: 390, h: 844, dpr: 3, touch: true },
    { id: 'portrait-430x932', w: 430, h: 932, dpr: 3, touch: true },
    { id: 'portrait-768x1024', w: 768, h: 1024, dpr: 2, touch: true },
    { id: 'sideways-828x309', w: 828, h: 309, dpr: 3, touch: true },
    { id: 'portrait-820x1180', w: 820, h: 1180, dpr: 2, touch: true },
    { id: 'landscape-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
    { id: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  ].filter((size) => !process.env.LAB_SIZES || process.env.LAB_SIZES.split(',').includes(size.id))

  async function read(P) {
    return P.page.evaluate(() => {
      const find = (id) => document.getElementById(id)
      const box = (id) => {
        const el = find(id)
        const r = el.getBoundingClientRect()
        return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height,
          visible: el.checkVisibility({ visibilityProperty: true }) && r.width > 0 && r.height > 0 }
      }
      const ids = ['map', 'home', 'backpack', 'camera', 'settings']
      const targets = ids.map((name) => {
        const id = 'tm-toolbar-' + name
        const r = box(id)
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2
        const points = [[cx, cy], [cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]]
        const finger = points.every(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.id === id)
        return { ...r, id, finger }
      })
      return { targets, frame: box('app-container'), bar: box('tm-toolbar'), goal: box('tm-quest-pill'),
        mail: box('tm-toolbar-mail'), bubble: box('tm-chat-open'), chat: box('tm-chat'), joy: box('tm-joy-base'),
        safe: window.get_safe_area(), vw: innerWidth, vh: innerHeight }
    })
  }

  async function inspect(P, label) {
    const s = await read(P)
    const usable = { x: s.safe.left, y: s.safe.top, right: s.vw - s.safe.right, bottom: s.vh - s.safe.bottom }
    const controls = [s.bar, s.mail, s.goal, s.bubble, s.chat].filter((r) => r.visible)
    const outside = controls.filter((r) => !inside(r, s.frame) || !inside(r, usable))
    check(s.bar.visible && s.mail.visible && outside.length === 0,
      `${label}: chrome is inside the game and safe area${outside.length ? ` (${JSON.stringify({ outside, frame: s.frame, usable })})` : ''}`)
    check(!overlap(s.bar, s.mail) && (!s.goal.visible || !overlap(s.bar, s.goal)) &&
      (!s.joy.visible || [s.bar, s.bubble, s.chat].every((r) => !r.visible || !overlap(r, s.joy))),
      `${label}: toolbar, mail, goal and joystick have separate space`)
    check(s.targets.every((r) => r.visible && inside(r, s.bar)), `${label}: all five tools fit in the pill`)
    if (s.goal.visible && s.goal.y < s.bar.bottom) {
      const off = (s.goal.y + s.goal.h / 2) - (s.bar.y + s.bar.h / 2)
      check(Math.abs(off) <= 1, `${label}: the goal pill shares the toolbar's line (centres ${off.toFixed(1)} px apart)`)
    }
    if (s.frame.h < 420) {
      check(s.bar.h <= 44, `${label}: the compact pill is ${s.bar.h.toFixed(1)} CSS px tall`)
      check(s.targets.every((r) => r.finger), `${label}: 44 CSS px touch targets hit the intended tool`)
    }
    return s
  }

  for (const size of cases) {
    const P = await open(size, '?tm=1&nodebug=1' + (size.insets ? '&insets=' + size.insets : ''))
    try {
      check(!!await P.wait(/^TM_STATS /, 45000), `${size.id}: hall opens`)
      await P.page.waitForSelector('#tm-toolbar.tm-on', { timeout: 12000 })
      await P.page.evaluate(() => {
        window.__tmQuestGoal = { id: 'layout-lab', text: 'Play a mini-game' }
        window.__tmQuestPillDraw()
      })
      await sleep(700)
      const s = await inspect(P, size.id)
      if (size.id === 'portrait-320x670') {
        const hint = await P.wait(/^TM_HINT rect /, 5000)
        const top = Number(hint.split(' ')[3])
        const reserved = await P.page.evaluate(() => window.__tmToolbarHeader * window.__tmLayout.h)
        check(Number.isFinite(top) && top >= reserved, `${size.id}: the swipe hint clears the goal banner`)
      }
      await P.shot('top-toolbar')
      if (s.bubble.visible) {
        await P.tap(s.bubble.x + s.bubble.w / 2, s.bubble.y + s.bubble.h / 2)
        const chat = await inspect(P, size.id + ' chat open')
        check(chat.chat.visible && chat.chat.y >= chat.bar.bottom && !chat.bubble.visible, `${size.id}: chat opens beneath the toolbar`)
        await P.page.locator('#tm-chat-min').click()
        check((await read(P)).bubble.visible, `${size.id}: chat folds back to a reachable button`)
      }
      if (size.id === 'landscape-844x390') {
        await P.page.setViewportSize({ width: 390, height: 844 })
        await P.page.waitForFunction(() => window.__tmView?.landscape === false &&
          document.getElementById('tm-toolbar')?.checkVisibility())
        await inspect(P, 'rotated to portrait')
        await P.page.setViewportSize({ width: 844, height: 390 })
        await P.page.waitForFunction(() => !document.documentElement.classList.contains('tm-turn-block') &&
          window.__tmView?.landscape === true && document.getElementById('tm-toolbar')?.checkVisibility())
        await inspect(P, 'rotated back to landscape')
      }
      check(P.errors.length === 0, `${size.id}: no browser errors (${P.errors.slice(0, 2).join(' | ')})`)
    } catch (err) {
      const state = await P.page.evaluate(() => ({
        guard: document.querySelector('#tm-turn')?.dataset.want,
        root: document.documentElement.className, view: window.__tmView, toolbar: window.__tmToolbar?.on }))
      check(false, `${size.id}: ${err} (${JSON.stringify(state)})`)
      await P.shot('failure')
    } finally {
      await P.ctx.close()
    }
  }
  await browser.close()
  server.close()
  console.log(failures === 0 ? 'ok: responsive toolbar lab passed' : `FAILED (${failures})`)
  process.exit(failures ? 1 : 0)
}

const all = []
// The guest checks run first, from a clean server (the scene pages' own ?tm=1 loads change the
// stand-in's guest/member globals; interleaving them made the guest sign-in flaky).
for (const size of SIZES.filter((s) => s.id === 'desktop-1366x768' || s.id === 'phone-844x390')) all.push(...await runGuest(size))
const isUpright = (s) => s.touch && s.w < s.h && s.w <= 500
for (const size of SIZES) {
  if (isUpright(size)) { all.push(...await runUpright(size)); continue }
  all.push(...await runSize(size))
}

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

// The owner's short sideways phones: the toolbar must carry the stamp count and the input pill
// (or, only when even 110 px cannot fit, an icon-bearing chat button). This is a focused pass,
// not the full scene matrix, so these sizes stay cheap.
const NARROW_PHONES = [
  { id: 'phone-667x221', w: 667, h: 221, dpr: 3 },
  { id: 'phone-667x308', w: 667, h: 308, dpr: 3 },
  { id: 'phone-667x375', w: 667, h: 375, dpr: 3 },
  { id: 'phone-740x260', w: 740, h: 260, dpr: 3 },
]
async function runNarrowPhone(size) {
  const P = await open({ ...size, touch: true }, '?tm=1&insets=47,47,0,21')
  try {
    await P.wait(/^TM_STATS /, 90000)
    await sleep(1200)
    await P.page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview([], 3))
    await sleep(150)
    const s = await snapshot(P)
    check(s.on, `${size.id}: the bar is up`)
    check(s.chatMode === 'strip', `${size.id}: a small phone keeps the light strip (${s.chatMode})`)
    check(s.stamps !== null && /^\d+$/.test(s.stamps), `${size.id}: the stamp pill shows the number (${s.stamps})`)
    if (!s.fallback) {
      check(!!s.form && s.form.w >= 109 && inside(s.form, s.bar), `${size.id}: the input pill is in the toolbar (${s.form ? s.form.w.toFixed(1) : 'none'} px)`)
      check(!!s.input && inside(s.input, s.bar), `${size.id}: the input is usable`)
    } else {
      check(!!s.buttons['chat-open'] && s.buttons['chat-open'].w >= 14, `${size.id}: the fallback chat button is present`)
      check(await P.page.$eval('#tm-toolbar-chat-open svg', (e) => {
        const r = e.getBoundingClientRect(); return r.width >= 9 && r.height >= 9
      }), `${size.id}: the fallback chat button has its icon`)
    }
    await P.shot('toolbar')
    if (!s.fallback) {
      await P.page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.focus({ preventScroll: true }) })
      await P.page.waitForSelector('#tm-kb.tm-on', { timeout: 5000 })
      await P.page.waitForFunction(() => document.getElementById('tm-chat-history').classList.contains('tm-on'), null, { timeout: 5000 })
      for (const ch of ['h', 'i']) {
        const loc = P.page.locator(`#tm-kb-letters [data-k="${ch}"]`)
        if (!await loc.count()) throw new Error('missing tray key ' + ch)
        await loc.tap()
        await sleep(25)
      }
      check(await P.page.$eval('#tm-toolbar-text', (e) => e.value) === 'hi', `${size.id}: the tray types in the pill`)
      check(await P.page.$eval('#tm-toolbar-text', (e) => e.getAttribute('inputmode')) === 'none', `${size.id}: the pill raises no system keyboard`)
      await P.shot('chat-tray')
      await P.page.keyboard.press('Escape')
      await sleep(200)
    }
    check(P.errors.length === 0, `${size.id}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (err) {
    check(false, `${size.id}: narrow phone lab failed (${err && err.stack ? err.stack.split('\n')[0] : err})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}
for (const size of NARROW_PHONES) await runNarrowPhone(size)

// The owner's sideways phones: when the bar has room between the left group (stamps/map/home) and
// the right group (backpack/camera/settings), the toolbar carries the input pill, not the folded
// chat icon. These are the Safari page sizes around the Pro Max / iPhone widths; the game itself
// is the desktop stage shrunk into the page. The P5 right-bar card is only for a bar with no room.
const CHAT_PILL_PHONES = [
  { id: 'phone-932x309', w: 932, h: 309, dpr: 3 },
  { id: 'phone-932x430', w: 932, h: 430, dpr: 3 },
  { id: 'phone-844x309', w: 844, h: 309, dpr: 3 },
  { id: 'phone-828x309', w: 828, h: 309, dpr: 3 },
  { id: 'phone-757x283', w: 757, h: 283, dpr: 3 },
  { id: 'phone-667x308', w: 667, h: 308, dpr: 3 },
]
const CHAT_PILL_LINES = [
  { pid: 'p1', name: 'Mira', text: 'love the new tree!', colour: 0x2f7f8a, me: false, at: 1 },
  { pid: 'p2', name: 'Theo', text: 'how do I get the pond camera?', colour: 0xb0612a, me: false, at: 2 },
  { pid: 'self', name: 'You', text: 'find Wade at the pond', colour: 0xc22252, me: true, at: 3 },
  { pid: 'p3', name: 'Juno', text: 'brb, fishing', colour: 0x7a54a8, me: false, at: 4 },
  { pid: 'p1', name: 'Mira', text: 'see you in my room later?', colour: 0x2f7f8a, me: false, at: 5 },
]
const PILL_ONLY = process.env.LAB_PILL ? process.env.LAB_PILL.split(',') : null
async function runChatPillPhone(size) {
  const P = await open({ ...size, touch: true }, '?tm=1&insets=47,47,0,21')
  try {
    await P.wait(/^TM_STATS /, 90000)
    await sleep(1200)
    await P.page.evaluate((lines) => window.__tmChatPreview && window.__tmChatPreview(lines, 3), CHAT_PILL_LINES)
    await sleep(200)
    const s = await snapshot(P)
    const pill = !!(s.form && s.form.w >= 8 && inside(s.form, s.bar))
    console.log(`TM_CHATPILL ${size.id} mode=${s.chatMode} fallback=${s.fallback} pill=${pill} pillW=${s.form ? s.form.w.toFixed(1) : 'none'} free=${s.free == null ? 'none' : s.free.toFixed(1)} iconW=${s.icon ? s.icon.w.toFixed(1) : 'none'} formParent=${s.formParent}`)
    check(s.on, `${size.id}: the bar is up`)
    check(s.chatMode === 'strip', `${size.id}: a roomy sideways phone uses the strip, not the P5 card (${s.chatMode})`)
    check(s.stamps !== null && /^\d+$/.test(s.stamps), `${size.id}: the stamp pill shows the number (${s.stamps})`)
    check(s.free != null && s.free >= 109, `${size.id}: the bar has room between its groups (${s.free == null ? 'none' : s.free.toFixed(1)} px on screen)`)
    check(!s.fallback, `${size.id}: the bar does not fall back to the chat icon`)
    check(!!s.form && s.form.w >= 109 && inside(s.form, s.bar), `${size.id}: the input pill is in the bar (${s.form ? s.form.w.toFixed(1) : 'none'} px)`)
    check(!!s.input && inside(s.input, s.bar), `${size.id}: the input is usable`)
    check(!s.icon || s.icon.w < 8, `${size.id}: the folded chat icon is not shown`)
    check(!!s.form && !!s.buttons.home && !!s.buttons.backpack && s.form.x >= s.buttons.home.right - 1 && s.form.right <= s.buttons.backpack.x + 1,
      `${size.id}: the pill sits between home and the backpack`)
    check(!!s.form && s.free != null && s.form.w >= s.free - 2.5,
      `${size.id}: the pill fills the gap (${s.form ? s.form.w.toFixed(1) : 'none'} of ${s.free == null ? 'none' : s.free.toFixed(1)} px)`)
    for (const id of ['stamps', 'map', 'home', 'backpack', 'camera', 'settings']) {
      if (s.buttons[id] && s.buttons[id].w > 8) check(!overlap(s.form, s.buttons[id], 1), `${size.id}: the pill clears ${id}`)
    }
    check(s.idle.length === 4 && s.idle.every((l) => l.x >= s.bar.x - 2) && s.idle[3].bottom <= s.bar.y + 0.5,
      `${size.id}: recent lines show bottom-left above the bar (${s.idle.length})`)
    await P.shot('chatpill')
    // Tapping the pill raises the in-game tray and the bottom-left history, as on desktop.
    const tapPill = s.input || s.form
    await P.tap(tapPill.x + tapPill.w / 2, tapPill.y + tapPill.h / 2)
    await P.page.waitForSelector('#tm-kb.tm-on', { timeout: 5000 })
    await P.page.waitForFunction(() => document.getElementById('tm-chat-history').classList.contains('tm-on'), null, { timeout: 5000 })
    await sleep(150)
    const t = await snapshot(P)
    check(t.historyOn, `${size.id}: tapping the pill opens the history`)
    check(!!t.history && Math.abs(t.history.x - t.bar.x) <= 2 && t.history.bottom <= t.bar.y + 1 && t.history.bottom >= t.bar.y - 14,
      `${size.id}: the history opens bottom-left above the bar`)
    check(!t.joyOn, `${size.id}: the joystick steps aside for the tray`)
    for (const ch of ['h', 'i']) {
      const loc = P.page.locator(`#tm-kb-letters [data-k="${ch}"]`)
      if (!await loc.count()) throw new Error('missing tray key ' + ch)
      await loc.tap()
      await sleep(25)
    }
    check(await P.page.$eval('#tm-toolbar-text', (e) => e.value) === 'hi', `${size.id}: the tray types in the pill`)
    check(await P.page.$eval('#tm-toolbar-text', (e) => e.getAttribute('inputmode')) === 'none', `${size.id}: the pill raises no system keyboard`)
    const typed = await snapshot(P)
    check(typed.historyOn, `${size.id}: the history stays open while the tray types`)
    await P.shot('chat-tray')
    await P.page.keyboard.press('Escape')
    await sleep(150)
    check(P.errors.length === 0, `${size.id}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (err) {
    check(false, `${size.id}: sideways chat pill lab failed (${err && err.stack ? err.stack.split('\n')[0] : err})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}
for (const size of CHAT_PILL_PHONES) if (!PILL_ONLY || PILL_ONLY.includes(size.id)) await runChatPillPhone(size)

await writeFile(join(out, 'report.json'), JSON.stringify({ sizes: SIZES, narrowPhones: NARROW_PHONES, chatPillPhones: CHAT_PILL_PHONES, scenes: all.map(({ file, ...s }) => ({ file: file.replace(out + '/', ''), ...s })) }, null, 2))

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
