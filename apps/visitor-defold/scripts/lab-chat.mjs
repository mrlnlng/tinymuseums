// The visitor chat card in the owner's three situations (W1 wide column, L2 in-frame panel,
// P5 sideways-phone right bar): closed, open with five lines, and typing on phones. Screenshots
// every size/state, checks the card's geometry, colours, line boxes (no squashing), bottom stick
// and the tray-keyboard flow.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-chat.mjs \
//     dist/html5-hooks-toolbar/TinyMuseums out/chat-ui
//
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-toolbar/TinyMuseums')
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
  { id: '2200x1000', w: 2200, h: 1000, dpr: 1, touch: false, mode: 'column' },
  { id: '1920x1080', w: 1920, h: 1080, dpr: 1, touch: false, mode: 'panel' },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, mode: 'panel' },
  { id: '1180x820', w: 1180, h: 820, dpr: 1, touch: false, mode: 'panel' },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true, mode: 'side' },
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true, mode: 'side', insets: '47,47,0,21' },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true, mode: 'side', insets: '47,47,0,21' },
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
  const lines = [...document.querySelectorAll('#tm-toolbar-log-list > .tm-tb-line')].map((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom,
      fs: parseFloat(cs.fontSize), bg: cs.backgroundColor, me: el.classList.contains('tm-tb-me') }
  })
  return {
    on: !!card && card.classList.contains('tm-on'),
    mode: window.__tmChatMode, side: window.__tmChatSide === true,
    card: rect(card), app: rect(document.getElementById('app-container')),
    bar: rect(document.getElementById('tm-toolbar')), input: rect(document.getElementById('tm-toolbar-text')),
    send: rect(document.getElementById('tm-toolbar-send')), lines,
    log: (() => { const e = document.getElementById('tm-toolbar-log-list'); return e ? { sh: e.scrollHeight, st: e.scrollTop, ch: e.clientHeight } : null })(),
    bg: card ? getComputedStyle(card).backgroundColor : null,
    border: card ? getComputedStyle(card).borderTopColor : null,
    kb: document.getElementById('tm-kb').classList.contains('tm-on'),
    joy: document.getElementById('tm-joy-base').classList.contains('tm-on'),
    vw: innerWidth, vh: innerHeight,
  }
})
const inside = (a, b, tol = 1) => !!a && !!b && a.x >= b.x - tol && a.y >= b.y - tol && a.right <= b.right + tol && a.bottom <= b.bottom + tol

async function openCard(P) {
  const s = await snap(P)
  if (!s.on) {
    await P.page.evaluate(() => { const b = document.getElementById('tm-toolbar-chat-open'); if (b) b.click() })
    await P.page.waitForSelector('#tm-chat.tm-on', { timeout: 5000 })
    await sleep(180)
  }
}
async function closeCard(P) {
  const s = await snap(P)
  if (!s.on) return
  await P.page.evaluate(() => { const b = document.getElementById('tm-toolbar-log-close'); if (b) b.click() })
  await P.page.waitForFunction(() => !document.getElementById('tm-chat').classList.contains('tm-on'), null, { timeout: 5000 })
  await sleep(180)
}

async function run(engine, size) {
  const P = await open(size)
  P.size = size
  const { page } = P
  const tag = `${engine} ${size.id}`
  try {
    await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview(null))
    const initial = await snap(P)
    check(initial.on === (size.mode === 'column'), `${tag}: ${size.mode === 'column' ? 'W1 column is open by default' : 'card starts folded'}`)
    await closeCard(P)
    const closed = await snap(P)
    check(closed.mode === size.mode, `${tag}: mode is ${size.mode} (${closed.mode})`)
    await shot(P, 'closed')

    await openCard(P)
    await page.evaluate((lines) => window.__tmChatPreview(lines, 3), LINES)
    await sleep(250)
    const s = await snap(P)
    check(s.on, `${tag}: the card opens`)
    check(s.card && s.card.x >= 0 && s.card.right <= s.vw + 0.5 && s.card.y >= 0 && s.card.bottom <= s.vh + 0.5,
      `${tag}: the card is on the page (${s.card ? `${s.card.x.toFixed(0)},${s.card.y.toFixed(0)} ${s.card.w.toFixed(0)}x${s.card.h.toFixed(0)}` : 'none'})`)
    check(s.bg === 'rgb(255, 250, 240)', `${tag}: cream card background (${s.bg})`)
    check(s.border === 'rgb(233, 201, 166)', `${tag}: peach card border (${s.border})`)
    if (size.mode === 'column') {
      check(s.card.w >= 200 && s.card.w <= 240, `${tag}: W1 column width 200-240 (${s.card.w.toFixed(1)})`)
      check(s.card.x >= s.app.right - 1, `${tag}: W1 column is right of the frame`)
      check(Math.abs(s.card.y - s.app.y) <= 2 && Math.abs(s.card.bottom - s.app.bottom) <= 2,
        `${tag}: W1 column is flush with frame top/bottom`)
      check(s.bar.y >= s.app.y && s.bar.bottom <= s.app.bottom + 1, `${tag}: toolbar stays inside the frame`)
    } else if (size.mode === 'panel') {
      check(inside(s.card, s.app), `${tag}: L2 card is inside the frame`)
      check(s.card.bottom <= s.bar.y + 1, `${tag}: L2 card ends above the toolbar`)
      check(s.card.w >= 160 && s.card.w <= 321, `${tag}: L2 card is about 320 px scaled (${s.card.w.toFixed(1)})`)
    } else {
      check(s.card.x >= s.app.right - 1, `${tag}: P5 card is in the right bar`)
      check(s.card.y >= 0 && s.card.bottom <= s.vh + 0.5, `${tag}: P5 card fills the bar height`)
      check(s.side, `${tag}: window.__tmChatSide is true while open`)
      check(!s.joy, `${tag}: joystick is hidden while the card owns the bar`)
      check(s.card.w >= 60, `${tag}: right-bar card has usable width (${s.card.w.toFixed(1)})`)
    }
    check(s.lines.length === 5, `${tag}: five messages render (${s.lines.length})`)
    const squashed = s.lines.filter((l) => l.h < l.fs * 1.15)
    check(squashed.length === 0, `${tag}: no line box is squashed (min ${s.lines.length ? Math.min(...s.lines.map((l) => l.h / l.fs)).toFixed(2) : '-'} x font)`)
    const overlapped = s.lines.some((l, i) => i > 0 && l.y < s.lines[i - 1].bottom - 0.5)
    check(!overlapped, `${tag}: message boxes do not overlap`)
    check(s.lines.filter((l) => l.me).length === 1 && s.lines.find((l) => l.me).bg === 'rgb(253, 227, 234)',
      `${tag}: my line is a pink bubble`)
    const me = s.lines.find((l) => l.me)
    check(!!me && me.x > s.card.x + 2 && me.right >= s.card.right - Math.max(12, s.card.w * 0.15),
      `${tag}: my line is right-aligned (bubble ${me ? me.right.toFixed(1) : '-'} / card ${s.card.right.toFixed(1)})`)
    check(s.log && s.log.sh - s.log.st - s.log.ch <= 2, `${tag}: the list sticks to the newest line`)
    check(!!s.input && inside(s.input, s.card), `${tag}: input is inside the card`)
    check(!!s.send && inside(s.send, s.card), `${tag}: send is inside the card`)
    await shot(P, 'open')

    // The gear opens the existing people/mute content as the card's other page.
    await page.evaluate(() => { const b = document.getElementById('tm-toolbar-people'); if (b) b.click() })
    await page.waitForFunction(() => !document.getElementById('tm-toolbar-chat-settings').hidden, null, { timeout: 5000 })
    const st = await snap(P)
    check(st.card && st.log && st.log.ch === 0, `${tag}: the gear replaces the history with settings`)
    check(await page.$eval('#tm-toolbar-chat-settings', (e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40 }), `${tag}: settings content fills the card`)
    await shot(P, 'settings')
    await page.evaluate(() => { const b = document.getElementById('tm-toolbar-chat-close'); if (b) b.click() })
    await page.waitForFunction(() => document.getElementById('tm-toolbar-chat-settings').hidden, null, { timeout: 5000 })
    check(await page.$eval('#tm-chat', (e) => e.classList.contains('tm-on')), `${tag}: closing settings leaves the chat card open`)

    if (size.touch) {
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
    }
    check(P.errors.length === 0, `${tag}: no page errors${P.errors.length ? ' (' + P.errors.slice(0, 2).join(' | ') + ')' : ''}`)
  } catch (e) {
    check(false, `${tag}: lab failed (${e && e.message ? e.message : e})`)
  } finally {
    await P.ctx.close().catch(() => {})
  }
}

const engines = (process.env.ENGINES || 'chromium').split(',')
for (const engine of engines) {
  for (const size of SIZES) await run(engine, size)
}
await writeFile(join(out, 'report.json'), JSON.stringify({ sizes: SIZES, failures }, null, 2))
console.log(`screenshots: ${out}`)
console.log(failures === 0 ? 'ok: chat UI lab passed' : `FAILED (${failures})`)
await browser.close()
server.close()
process.exit(failures === 0 ? 0 : 1)
