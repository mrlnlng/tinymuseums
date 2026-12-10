// The visitor chat on every shape. Large frames use the light strip: the input pill in the
// toolbar, recent lines fading bottom-left, and the full history while the pill has the focus.
// A sideways phone also uses the strip whenever the toolbar has room for the pill; only a bar
// too narrow for it keeps the P5 right-bar card (open, tray keyboard, Send).
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-chat.mjs \
//     dist/html5-hooks/TinyMuseums out/chat-ui
//
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/chat-ui')
mkdirSync(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const rooms = Object.fromEntries(Object.values(JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))).map((r) => [r.slug, r]))
const pieces = [join(app, 'assets/pieces'), join(app, 'out/fixture-media/pieces')]
const pieceMap = Object.fromEntries(pieces.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }).end(JSON.stringify(body))

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  if (path === '/api/bootstrap') {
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
  if (path === '/api/me/slots') return json(res, 200, { slots: { letters: null, outfit: null } })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: 500, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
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

const ONLY = process.env.ONLY
const SIZES = [
  { id: '2200x1000', w: 2200, h: 1000, dpr: 1, touch: false, mode: 'strip' },
  { id: '1920x1080', w: 1920, h: 1080, dpr: 1, touch: false, mode: 'strip' },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, mode: 'strip' },
  { id: '1180x820', w: 1180, h: 820, dpr: 1, touch: false, mode: 'strip' },
  { id: '1266x420', w: 1266, h: 420, dpr: 1, touch: false, mode: 'strip' },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true, mode: 'strip' },
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true, mode: 'strip', insets: '47,47,0,21' },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true, mode: 'strip', insets: '47,47,0,21' },
].filter((s) => !ONLY || ONLY.split(',').includes(s.id))
const NARROW = [
  { id: '700x800', w: 700, h: 800, dpr: 1, touch: false, fallback: false },
  { id: '240x600', w: 240, h: 600, dpr: 1, touch: false, fallback: true },
  // The owner's short sideways phones: the pill and the stamp count must all be there, and the
  // tray must open from the pill.
  { id: '667x221', w: 667, h: 221, dpr: 3, touch: true, fallback: false, insets: '47,47,0,21' },
  { id: '667x308', w: 667, h: 308, dpr: 3, touch: true, fallback: false, insets: '47,47,0,21' },
  { id: '667x375', w: 667, h: 375, dpr: 3, touch: true, fallback: false, insets: '47,47,0,21' },
  { id: '740x260', w: 740, h: 260, dpr: 3, touch: true, fallback: false, insets: '47,47,0,21' },
].filter((s) => !ONLY || ONLY.split(',').includes(s.id))
const LINES = [
  { pid: 'p1', name: 'Mira', text: 'love the new tree!', colour: 0x2f7f8a, me: false, at: 1 },
  { pid: 'p2', name: 'Theo', text: 'how do I get the pond camera?', colour: 0xb0612a, me: false, at: 2 },
  { pid: 'self', name: 'You', text: 'find Wade at the pond', colour: 0xc22252, me: true, at: 3 },
  { pid: 'p3', name: 'Juno', text: 'brb, fishing', colour: 0x7a54a8, me: false, at: 4 },
  { pid: 'p1', name: 'Mira', text: 'see you in my room later?', colour: 0x2f7f8a, me: false, at: 5 },
]
let failures = 0
const check = (ok, line) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${line}`); return ok }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function open(size) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const errors = []
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|status of 404|Empty resource path/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  const q = `?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`
  await page.goto(base + q, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const end = Date.now() + 90000
  while (Date.now() < end) {
    const st = await page.evaluate(() => (window.__tmToolbarOn === true ? 'on' : ''))
    if (st === 'on') break
    await sleep(120)
  }
  await sleep(900)
  return { ctx, page, errors }
}
const shot = async (P, name) => { const file = join(out, `${P.size.id}-${name}.png`); await P.page.screenshot({ path: file, scale: 'css' }); return file }
const snap = (P) => P.page.evaluate(() => {
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } }
  const card = document.getElementById('tm-chat')
  const idleEl = document.getElementById('tm-chat-idle')
  const hist = document.getElementById('tm-chat-history')
  const barEl = document.getElementById('tm-toolbar')
  const appEl = document.getElementById('app-container')
  const list = document.getElementById('tm-toolbar-log-list')
  const idle = [...idleEl.querySelectorAll('.tm-tb-idle-line')].map((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    const name = el.querySelector('b')
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom,
      text: el.textContent, name: name ? name.textContent : '', nameColour: name ? getComputedStyle(name).color : '',
      fs: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight), bg: cs.backgroundColor, radius: cs.borderRadius,
      opacity: parseFloat(cs.opacity), me: el.classList.contains('tm-tb-me'), notice: el.classList.contains('tm-tb-notice') }
  })
  const lines = [...list.querySelectorAll(':scope > .tm-tb-line')].map((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    const name = el.querySelector('b')
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom,
      fs: parseFloat(cs.fontSize), bg: cs.backgroundColor, me: el.classList.contains('tm-tb-me'),
      name: name ? name.textContent : '', nameColour: name ? getComputedStyle(name).color : '', text: el.textContent }
  })
  const bar = rect(barEl)
  const app = rect(appEl)
  return {
    on: !!card && card.classList.contains('tm-on'), mode: window.__tmChatMode,
    side: window.__tmChatSide === true,
    card: rect(card), app, bar,
    input: rect(document.getElementById('tm-toolbar-text')),
    stamps: document.getElementById('tm-toolbar-stamp-count')?.textContent ?? null,
    form: rect(document.getElementById('tm-toolbar-form')),
    send: rect(document.getElementById('tm-toolbar-send')),
    signin: rect(document.getElementById('tm-toolbar-signin')),
    chatOpen: rect(document.getElementById('tm-toolbar-chat-open')),
    home: rect(document.getElementById('tm-toolbar-home')),
    backpack: rect(document.getElementById('tm-toolbar-backpack')),
    history: rect(hist), historyOn: !!hist && hist.classList.contains('tm-on'),
    historyBg: hist ? getComputedStyle(hist).backgroundColor : null,
    historyRadius: hist ? getComputedStyle(hist).borderRadius : null,
    historyHead: hist ? hist.querySelector('#tm-chat-history-head')?.textContent.replace(/\s+/g, ' ').trim() : '',
    idle, idleOn: !!idleEl && idleEl.classList.contains('tm-on'),
    idlePE: idleEl ? getComputedStyle(idleEl).pointerEvents : null,
    lines, log: list ? { sh: list.scrollHeight, st: list.scrollTop, ch: list.clientHeight } : null,
    guest: !!barEl && barEl.classList.contains('tm-guest'),
    fallback: !!barEl && barEl.classList.contains('tm-strip-fallback'),
    stageTop: window.__tmToolbarStageTop || 0,
    events: (window.__tmToolbarEventLog || []).slice(-40),
    kb: document.getElementById('tm-kb').classList.contains('tm-on'),
    joy: document.getElementById('tm-joy-base').classList.contains('tm-on'),
    vw: innerWidth, vh: innerHeight,
    view: window.__tmView ? { ...window.__tmView } : null,
  }
})
const inside = (a, b, tol = 1) => !!a && !!b && a.x >= b.x - tol && a.y >= b.y - tol && a.right <= b.right + tol && a.bottom <= b.bottom + tol

async function runStrip(engine, size) {
  const P = await open(size)
  P.size = size
  const { page } = P
  const tag = `${engine} ${size.id}`
  try {
    await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview([], 3))
    const quiet = await snap(P)
    check(quiet.mode === 'strip', `${tag}: large frame uses the strip (${quiet.mode})`)
    check(!quiet.on, `${tag}: no chat card on a large frame`)
    check(!quiet.historyOn && quiet.idle.length === 0, `${tag}: quiet room shows nothing but the text bar`)
    check(!!quiet.form && inside(quiet.form, quiet.bar), `${tag}: the input pill is in the toolbar`)
    check(!!quiet.input && inside(quiet.input, quiet.bar), `${tag}: the input is in the bar`)
    check(quiet.home && quiet.form.x >= quiet.home.right - 1 && quiet.form.right <= quiet.backpack.x + 1,
      `${tag}: the pill sits between home and the backpack`)
    check(!quiet.chatOpen || quiet.chatOpen.w < 8, `${tag}: the chat-open button is hidden`)
    check(Math.abs(quiet.stageTop - (quiet.bar.y - quiet.app.y)) <= 1.5,
      `${tag}: __tmToolbarStageTop is the bar row top (${quiet.stageTop.toFixed(1)} vs ${(quiet.bar.y - quiet.app.y).toFixed(1)})`)
    await shot(P, 'quiet')

    const started = Date.now()
    await page.evaluate((lines) => window.__tmChatPreview(lines, 3), LINES)
    await sleep(250)
    const recent = await snap(P)
    check(recent.idle.length === 4, `${tag}: the last four lines show bottom-left (${recent.idle.length})`)
    check(recent.idle[0] && recent.idle[0].text.includes('how do I get the pond camera?'), `${tag}: the strip starts at the fourth-newest line`)
    check(recent.idle[3] && recent.idle[3].text.includes('see you in my room later?'), `${tag}: the newest line is at the bottom`)
    check(recent.idle.every((l, i) => i === 0 || l.y >= recent.idle[i - 1].bottom - 0.5), `${tag}: strips do not overlap`)
    check(recent.idle.every((l) => Math.abs(l.fs - 13) < 0.6 && Math.abs(l.lh - 16.9) < 0.8), `${tag}: strips are 13px Sniglet at 1.3 (${recent.idle[0]?.fs})`)
    check(recent.idle.filter((l) => !l.me).every((l) => l.bg === 'rgba(58, 14, 32, 0.52)' && l.radius === '8px'), `${tag}: strips use the mock's berry glass`)
    const own = recent.idle.find((l) => l.me)
    check(!!own && own.bg === 'rgba(194, 34, 82, 0.62)' && own.name === 'You' && own.nameColour === 'rgb(255, 255, 255)',
      `${tag}: your own line is the berry strip with "You" in white`)
    check(!!own && own.text.includes('find Wade at the pond'), `${tag}: your own line text renders`)
    check(recent.idlePE === 'none', `${tag}: idle strips pass pointer events through`)
    check(recent.idle[3].bottom <= recent.bar.y + 0.5 && Math.abs(recent.idle[0].x - recent.bar.x) <= 1.5,
      `${tag}: strips sit bottom-left just above the bar`)
    await shot(P, 'recent')

    // Keep the first four strips past the 8 s hold, then catch them mid-fade.
    await sleep(Math.max(0, 9000 - (Date.now() - started)))
    const fading = await snap(P)
    check(fading.idle.length === 4 && fading.idle.some((l) => l.opacity < 0.95 && l.opacity > 0.02),
      `${tag}: lines fade over 2 s after the 8 s hold (${fading.idle.map((l) => l.opacity.toFixed(2)).join(',')})`)
    await shot(P, 'fading')
    await sleep(1500)
    const gone = await snap(P)
    check(gone.idle.length === 0, `${tag}: faded lines leave the idle view (${gone.idle.length})`)

    // Typing: reopening the history behind the strips.
    await page.evaluate((lines) => window.__tmChatPreview(lines, 3), LINES)
    await sleep(150)
    await page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.focus({ preventScroll: true }) })
    await page.waitForFunction(() => document.getElementById('tm-chat-history').classList.contains('tm-on'), null, { timeout: 5000 })
    await sleep(200)
    const typing = await snap(P)
    check(typing.historyOn, `${tag}: focusing the pill opens the history backdrop`)
    check(!typing.idleOn, `${tag}: the idle strips step aside for the history`)
    check(typing.historyBg === 'rgba(42, 10, 24, 0.42)' && typing.historyRadius === '14px',
      `${tag}: history uses the mock's dark glass (${typing.historyBg})`)
    check(typing.historyHead.includes('Chat') && typing.historyHead.includes('3 here'), `${tag}: history header has Chat and N here (${typing.historyHead})`)
    check(typing.lines.length === 5, `${tag}: full history shows all lines (${typing.lines.length})`)
    check(typing.lines[typing.lines.length - 1].text.includes('see you in my room later?'), `${tag}: history keeps the newest line last`)
    check(typing.log && typing.log.sh - typing.log.st - typing.log.ch <= 2, `${tag}: history sticks to the newest line`)
    check(typing.events.some((ev) => /:f:1$/.test(ev)), `${tag}: focus queues f:1`)
    check(typing.events.some((ev) => /:e$/.test(ev)), `${tag}: focus queues e (expand)`)
    check(!!typing.input && inside(typing.input, typing.bar), `${tag}: the input stays in the bar while typing`)
    await page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.value = 'see you there' })
    await shot(P, 'typing')

    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.getElementById('tm-chat-history').classList.contains('tm-on'), null, { timeout: 5000 })
    const closed = await snap(P)
    check(closed.events.some((ev) => /:c$/.test(ev)) && closed.events.some((ev) => /:f:0$/.test(ev)),
      `${tag}: Escape queues c and f:0`)

    // Enter/T on the canvas opens the bar field.
    await page.evaluate(() => { const c = document.getElementById('canvas'); if (c) { try { c.focus({ preventScroll: true }) } catch (e) {} } })
    await page.keyboard.press('t')
    const opened = await page.waitForFunction(() => document.getElementById('tm-chat-history').classList.contains('tm-on')
      && document.activeElement && document.activeElement.id === 'tm-toolbar-text', null, { timeout: 5000 }).then(() => true, () => false)
    const tdbg = await page.evaluate(() => ({ active: (document.activeElement && (document.activeElement.id || document.activeElement.tagName)) || '',
      hist: document.getElementById('tm-chat-history').classList.contains('tm-on'),
      events: (window.__tmToolbarEventLog || []).slice(-4), mode: window.__tmChatMode }))
    check(opened, `${tag}: T on the canvas focuses the bar field and opens the history (${JSON.stringify(tdbg)})`)
    await page.keyboard.press('Escape')
    await sleep(150)

    await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview([], 3))
    await sleep(100)
    await page.evaluate(() => window.__tmChatGuestPreview && window.__tmChatGuestPreview(true))
    await sleep(200)
    const guest = await snap(P)
    check(guest.guest, `${tag}: the bar knows this is a guest`)
    check(guest.signin && guest.signin.w > 40 && inside(guest.signin, guest.bar), `${tag}: guest sign-in pill is in the bar`)
    check(!guest.form || guest.form.w < 8, `${tag}: guest has no text field`)
    await shot(P, 'guest')
    await page.evaluate(() => { window.__tmToolbarEventLog = []; const b = document.getElementById('tm-toolbar-signin'); if (b) b.click() })
    check(await page.waitForFunction(() => (window.__tmToolbarEventLog || []).some((ev) => /:b:signin$/.test(ev)), null, { timeout: 3000 }).then(() => true, () => false),
      `${tag}: the guest pill asks to sign in`)
    await page.evaluate(() => window.__tmChatGuestPreview && window.__tmChatGuestPreview(false))

    check(P.errors.length === 0, `${tag}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (e) {
    check(false, `${tag}: lab failed (${e && e.message ? e.message : e})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}

async function runSide(engine, size) {
  const P = await open(size)
  P.size = size
  const { page } = P
  const tag = `${engine} ${size.id}`
  try {
    await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview(null))
    const initial = await snap(P)
    check(initial.mode === 'side' && !initial.on, `${tag}: P5 card starts folded (${initial.mode})`)
    check(!initial.historyOn && initial.idle.length === 0, `${tag}: no strip on a sideways phone`)
    await shot(P, 'closed')
    await page.evaluate(() => { const b = document.getElementById('tm-toolbar-chat-open'); if (b) b.click() })
    await page.waitForSelector('#tm-chat.tm-on', { timeout: 5000 })
    await page.evaluate((lines) => window.__tmChatPreview(lines, 3), LINES)
    await sleep(250)
    const s = await snap(P)
    check(s.on, `${tag}: the right-bar card opens`)
    check(s.card.x >= s.app.right - 1, `${tag}: P5 card is in the right bar`)
    check(s.card.y >= 0 && s.card.bottom <= s.vh + 0.5, `${tag}: P5 card fills the bar height`)
    check(s.side, `${tag}: window.__tmChatSide is true while open`)
    check(!s.joy, `${tag}: joystick is hidden while the card owns the bar`)
    check(s.card.w >= 60, `${tag}: right-bar card has usable width (${s.card.w.toFixed(1)})`)
    check(s.lines.length === 5, `${tag}: five messages render (${s.lines.length})`)
    check(s.lines.filter((l) => l.me).length === 1 && s.lines.find((l) => l.me).bg === 'rgb(253, 227, 234)',
      `${tag}: my line is a pink bubble`)
    check(!!s.input && inside(s.input, s.card) && !!s.send && inside(s.send, s.card), `${tag}: input and send stay in the card`)
    check(s.idle.length === 0, `${tag}: no bottom-left strips while the card is up`)
    await shot(P, 'open')

    await page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.focus({ preventScroll: true }) })
    await page.waitForSelector('#tm-kb.tm-on', { timeout: 5000 })
    await sleep(220)
    for (const ch of ['s', 'e', 'e', 'space', 'y', 'o', 'u', 'space', 't', 'h', 'e', 'r', 'e']) {
      const loc = page.locator(`#tm-kb-letters [data-k="${ch}"]`)
      if (!await loc.count()) throw new Error('missing tray key ' + ch)
      await loc.tap()
      await sleep(25)
    }
    const t = await snap(P)
    check(t.kb, `${tag}: tapping the card input opens the tray keyboard`)
    check(inside(t.card, { x: 0, y: 0, right: t.vw, bottom: t.vh }), `${tag}: the chat card stays on screen while typing`)
    check(!t.joy, `${tag}: joystick stays hidden while typing`)
    check(await page.$eval('#tm-toolbar-text', (e) => e.value) === 'see you there', `${tag}: tray keys edit the real field`)
    await shot(P, 'typing')
    await page.locator('#tm-kb-letters [data-k="send"]').tap()
    await sleep(500)
    check(await page.$eval('#tm-kb', (e) => !e.classList.contains('tm-on')), `${tag}: Send closes the tray`)
    check(await page.$eval('#tm-chat', (e) => e.classList.contains('tm-on')), `${tag}: Send leaves the card open`)
    check(P.errors.length === 0, `${tag}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (e) {
    check(false, `${tag}: lab failed (${e && e.message ? e.message : e})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}

async function runNarrow(engine, size) {
  const P = await open(size)
  P.size = size
  const { page } = P
  const tag = `${engine} ${size.id} narrow`
  try {
    await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview([], 3))
    const s = await snap(P)
    check(s.mode === 'strip', `${tag}: narrow frame stays in strip mode`)
    if (size.fallback) {
      check(s.fallback, `${tag}: a bar too narrow for a 110 px pill falls back to the chat button`)
      check(s.chatOpen && s.chatOpen.w > 14 && inside(s.chatOpen, s.bar), `${tag}: the fallback chat button is in the bar`)
      check(await page.$eval('#tm-toolbar-chat-open svg', (e) => { const r = e.getBoundingClientRect(); return r.width >= 9 && r.height >= 9 }),
        `${tag}: the fallback chat button has its icon`)
      check(!s.form || s.form.w < 8, `${tag}: the fallback hides the pill`)
      await page.evaluate(() => { const b = document.getElementById('tm-toolbar-chat-open'); if (b) b.click() })
      check(await page.waitForFunction(() => document.getElementById('tm-chat-history').classList.contains('tm-on'), null, { timeout: 3000 }).then(() => true, () => false),
        `${tag}: the fallback button opens the strip history`)
      check(await page.$eval('#tm-toolbar-form', (e) => { const r = e.getBoundingClientRect(); return r.width > 40 && getComputedStyle(e).display !== 'none' }),
        `${tag}: the history opens with its input`)
      await page.keyboard.press('Escape')
    } else {
      check(!s.fallback, `${tag}: the pill shrinks instead of falling back`)
      check(!!s.form && s.form.w >= 109, `${tag}: the pill never shrinks below ~110 px (${s.form ? s.form.w.toFixed(1) : 'none'})`)
      check(inside(s.form, s.bar), `${tag}: the narrow pill stays inside the bar`)
    }
    check(s.stamps !== null && /^\d+$/.test(s.stamps), `${tag}: the stamp pill shows the number (${s.stamps})`)
    await shot(P, 'pill-stamps')
    if (size.touch && !size.fallback) {
      await page.evaluate(() => { const e = document.getElementById('tm-toolbar-text'); if (e) e.focus({ preventScroll: true }) })
      await page.waitForSelector('#tm-kb.tm-on', { timeout: 5000 })
      await page.waitForFunction(() => document.getElementById('tm-chat-history').classList.contains('tm-on'), null, { timeout: 5000 })
      for (const ch of ['h', 'i']) {
        const loc = page.locator(`#tm-kb-letters [data-k="${ch}"]`)
        if (!await loc.count()) throw new Error('missing tray key ' + ch)
        await loc.tap()
        await sleep(25)
      }
      const typed = await page.$eval('#tm-toolbar-text', (e) => e.value)
      check(typed === 'hi', `${tag}: the tray types in the pill`, JSON.stringify(typed))
      check(await page.$eval('#tm-toolbar-text', (e) => e.getAttribute('inputmode')) === 'none',
        `${tag}: the pill uses inputmode=none on a phone`)
      await shot(P, 'chat-tray')
      await page.keyboard.press('Escape')
      await sleep(200)
    }
    check(P.errors.length === 0, `${tag}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (e) {
    check(false, `${tag}: lab failed (${e && e.message ? e.message : e})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}

// A phone keyboard shrinks only the visual viewport (iOS). The page contract must keep the stage
// and its orientation, while the HTML composer (bar pill or P5 card) moves into the visible strip.
async function setVisualViewport(page, height, offsetTop) {
  await page.evaluate(({ height, offsetTop }) => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { width: innerWidth, height, offsetTop, pageTop: offsetTop, scale: 1 },
    })
    if (window.__tmViewUpdate) window.__tmViewUpdate()
    window.dispatchEvent(new Event('resize'))
  }, { height, offsetTop })
  await sleep(250)
}
async function clearVisualViewport(page) {
  await page.evaluate(() => {
    delete window.visualViewport
    if (window.__tmViewUpdate) window.__tmViewUpdate()
    window.dispatchEvent(new Event('resize'))
  })
  await sleep(250)
}
async function runKeyboard(engine, size) {
  const P = await open(size)
  P.size = size
  const { page } = P
  const tag = `${engine} ${size.id} keyboard`
  try {
    await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview([], 3))
    const before = await snap(P)
    check(!!before.view, `${tag}: window.__tmView is published`)
    const stage0 = before.view && { w: before.view.stageW, h: before.view.stageH, land: before.view.landscape }
    const app0 = before.app
    const kbHeight = Math.max(120, Math.round(size.h * 0.38))
    await setVisualViewport(page, kbHeight, 0)
    const k = await snap(P)
    check(k.view && k.view.keyboard > 0, `${tag}: keyboard is the visible-height cut (${k.view ? k.view.keyboard : 'none'})`)
    check(k.view && k.view.stageW === stage0.w && k.view.stageH === stage0.h && k.view.landscape === stage0.land,
      `${tag}: stage and orientation ignore the keyboard (${k.view && `${k.view.stageW}x${k.view.stageH} ${k.view.landscape}`})`)
    check(k.view && k.view.visBottom < before.view.visBottom,
      `${tag}: visBottom follows the shrunken visual viewport (${k.view && k.view.visBottom})`)
    check(!!k.app && Math.abs(k.app.w - app0.w) <= 0.5 && Math.abs(k.app.h - app0.h) <= 0.5,
      `${tag}: the stage does not resize (${k.app && `${k.app.w.toFixed(1)}x${k.app.h.toFixed(1)}`})`)
    check(k.mode === before.mode, `${tag}: opening the keyboard does not flip the chat layout (${k.mode})`)
    check(k.bar && k.bar.bottom <= k.view.visBottom + 1.5,
      `${tag}: the bar stays above the keyboard (${k.bar && k.bar.bottom.toFixed(1)} <= ${k.view.visBottom.toFixed(1)})`)
    check(k.form && k.form.bottom <= k.view.visBottom + 1.5 && k.form.y >= k.view.visTop - 1.5,
      `${tag}: the composer is in the visible strip`)
    check(k.input && k.input.bottom <= k.view.visBottom + 1.5 && k.input.y >= k.view.visTop - 1.5,
      `${tag}: the input stays visible and tappable above the keyboard`)
    check(k.send && k.send.bottom <= k.view.visBottom + 1.5 && k.send.y >= k.view.visTop - 1.5,
      `${tag}: Send stays visible and tappable above the keyboard`)
    await shot(P, 'keyboard-open')

    // A visual-viewport pan moves the visible strip down; the composer follows it.
    await setVisualViewport(page, kbHeight, 40)
    const panned = await snap(P)
    check(panned.view && panned.view.visTop > k.view.visTop + 1 && panned.view.visBottom > k.view.visBottom + 1,
      `${tag}: visTop/visBottom include the visual viewport offsetTop`)
    check(panned.input && panned.input.y > k.input.y + 1 && panned.input.bottom <= panned.view.visBottom + 1.5,
      `${tag}: the composer follows a panned visible strip`)
    await shot(P, 'keyboard-pan')

    await clearVisualViewport(page)
    const after = await snap(P)
    check(after.view && after.view.keyboard === 0, `${tag}: keyboard dismisses back to zero`)
    check(after.view && after.view.stageW === stage0.w && after.view.stageH === stage0.h,
      `${tag}: the stage is unchanged after dismiss`)
    check(after.form && Math.abs(after.form.y - before.form.y) <= 2 && Math.abs(after.form.bottom - before.form.bottom) <= 2,
      `${tag}: the composer settles back after dismiss`)
    check(P.errors.length === 0, `${tag}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (e) {
    check(false, `${tag}: lab failed (${e && e.message ? e.message : e})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}

const KEYBOARD = [
  { id: '390x844', w: 390, h: 844, dpr: 3, touch: true, mode: 'strip', insets: '0,0,47,21' },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true, mode: 'strip', insets: '47,47,0,21' },
].filter((s) => !ONLY || ONLY.split(',').includes(s.id))

const engines = (process.env.ENGINES || 'chromium').split(',')
for (const engine of engines) {
  for (const size of SIZES) {
    if (size.mode === 'side') await runSide(engine, size)
    else await runStrip(engine, size)
  }
  for (const size of NARROW) await runNarrow(engine, size)
  for (const size of KEYBOARD) await runKeyboard(engine, size)
}
await writeFile(join(out, 'report.json'), JSON.stringify({ sizes: SIZES, narrow: NARROW, failures }, null, 2))
console.log(`screenshots: ${out}`)
console.log(failures === 0 ? 'ok: chat UI lab passed' : `FAILED (${failures})`)
await browser.close()
server.close()
process.exit(failures === 0 ? 0 : 1)
