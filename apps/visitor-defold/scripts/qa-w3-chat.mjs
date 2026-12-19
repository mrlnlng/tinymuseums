// The visitor chat on every shape. Large frames use the light strip: the input pill in the
// toolbar, recent lines fading bottom-left, and the full history while the pill has the focus.
// A sideways phone also uses the strip whenever the toolbar has room for the pill; only a bar
// too narrow for it keeps the P5 right-bar card (open, the phone's keyboard, Send).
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
const out = process.argv[3]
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
let failures = 0
const check = (ok, line) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${line}`); return ok }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

async function open(w, h, touch, query = '') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch, userAgent: touch ? UA : undefined })
  const page = await ctx.newPage()
  const logs = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) logs.push(t) })
  await page.addInitScript(() => sessionStorage.setItem('tiny-museum:keep-sideways', '1'))
  await page.goto(base + `?tm=1&nodebug=1${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const end = Date.now() + 90000
  while (Date.now() < end) { if (await page.evaluate(() => window.__tmToolbarOn === true)) break; await sleep(150) }
  await sleep(900)
  // Peanut's first-visit welcome covers the toolbar: wait for it to start, then Enter through it.
  const t0 = Date.now()
  while (Date.now() - t0 < 25000 && !logs.some((l) => /TM_WELCOME (show|skip)/.test(l))) await sleep(200)
  for (let i = 0; i < 8 && logs.some((l) => /TM_WELCOME show/.test(l)) && !logs.some((l) => /TM_WELCOME done/.test(l)); i++) { await page.keyboard.press('Enter'); await sleep(600) }
  await sleep(600)
  return { ctx, page, logs }
}
const panel = (page) => page.evaluate(() => {
  const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), vis: cs.visibility !== 'hidden' && cs.display !== 'none' && b.width > 0 } }
  return { chat: r('tm-chat'), openBtn: r('tm-chat-open'), bar: r('tm-toolbar'), mail: r('tm-toolbar-mail'), stamp: document.getElementById('tm-toolbar-stamp-count')?.textContent, chatOn: document.getElementById('tm-chat')?.classList.contains('tm-on'),
    ss: sessionStorage.getItem('tm-chat-open'), vw: innerWidth, vh: innerHeight }
})
const shot = (page, name) => page.screenshot({ path: join(out, name + '.png'), scale: 'css' })

const MODE = process.env.MODE || 'chat'
const SIZES = [['phone-844x390', 844, 390, true], ['desktop-1280x800', 1280, 800, false], ['upright-390x844', 390, 844, true]]
if (MODE === 'mail') for (const [id, w, h, touch] of SIZES) {
  const { ctx, page, logs } = await open(w, h, touch)
  const geo = await page.evaluate(() => { const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }; return { mail: r('tm-toolbar-mail'), pill: r('tm-quest-pill'), pillText: document.getElementById('tm-quest-pill')?.textContent?.trim(), bar: r('tm-toolbar') } })
  console.log(id, JSON.stringify(geo))
  check(geo.mail.x >= 8 && geo.mail.y >= 8, `${id}: mail icon has corner padding (x=${geo.mail.x} y=${geo.mail.y})`)
  await shot(page, `${id}-mail-corner`)
  const m0 = logs.length
  await page.click('#tm-quest-pill').catch((e) => console.log('pill click', String(e).slice(0, 80)))
  await sleep(1200)
  console.log(id, 'after pill click', logs.slice(m0).join(' | ').slice(0, 300))
  await shot(page, `${id}-quest-detail`)
  await page.keyboard.press('Escape'); await sleep(600)
  const m1 = logs.length
  await page.click('#tm-toolbar-mail').catch((e) => console.log('mail click', String(e).slice(0, 80)))
  await sleep(1800)
  console.log(id, 'after mail click', logs.slice(m1).join(' | ').slice(0, 300))
  await shot(page, `${id}-mail-open`)
  await ctx.close()
}
if (MODE === 'send') for (const [id, w, h, touch] of SIZES.slice(0, 1).concat(SIZES.slice(2))) {
  // Chromium emulation only: simulated key/IME/form events on the real page, no network, no chat posted.
  const { ctx, page } = await open(w, h, touch)
  await page.evaluate(() => { window.__tmChatPreview([], 3); window.__tmChatPanel(true, 'chat') })
  await sleep(500)
  const sends = () => page.evaluate(() => (window.__tmToolbarEventLog || []).filter((e) => /^\d+:s:/.test(e)).length)
  const val = () => page.evaluate(() => document.getElementById('tm-toolbar-text').value)
  const fill = (t) => page.evaluate((t) => { const i = document.getElementById('tm-toolbar-text'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })) }, t)
  const ev = (name, type, init = {}) => page.evaluate(([name, type, init]) => {
    const i = document.getElementById('tm-toolbar-text'); const f = document.getElementById('tm-toolbar-form')
    if (name === 'submit') return f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    const E = type === 'keydown' ? KeyboardEvent : type === 'beforeinput' ? InputEvent : CompositionEvent
    return i.dispatchEvent(new E(type, { bubbles: true, cancelable: true, ...init }))
  }, [name, type, init])
  const reset = async () => { await page.evaluate(() => { window.__tmToolbarEventLog = [] }); await sleep(450) }
  const base0 = await sends()
  // empty input
  await fill(''); await ev('k', 'keydown', { key: 'Enter', keyCode: 13 })
  check((await sends()) === base0, `${id}: empty input sends nothing`)
  // keyboard Enter
  await fill('hello 🌸'); const a0 = await sends()
  await ev('k', 'keydown', { key: 'Enter', keyCode: 13 })
  check((await sends()) === a0 + 1, `${id}: Enter keydown sends once (emoji text)`)
  check((await val()) === 'hello 🌸', `${id}: draft stays until the room confirms`)
  // the same press also raising beforeinput + submit: still once
  await ev('b', 'beforeinput', { inputType: 'insertLineBreak' }); await ev('submit', 'submit')
  check((await sends()) === a0 + 1, `${id}: keydown + beforeinput + submit of one press = one send`)
  // on-screen Send while pending: ignored
  await page.evaluate(() => document.getElementById('tm-toolbar-send').click())
  check((await sends()) === a0 + 1, `${id}: Send tapped while one is pending does not double-send`)
  // retry after a send that never got confirmed (connection failure): allowed after the timeout, draft kept
  await sleep(6300)
  await page.evaluate(() => document.getElementById('tm-toolbar-send').click())
  check((await sends()) === a0 + 2 && (await val()) === 'hello 🌸', `${id}: retry after an unconfirmed send re-sends the preserved draft`)
  // IME candidate selection: Enter during composition must not send and must keep the text
  await sleep(6300); await fill('にほ')
  const c0 = await sends()
  await ev('cs', 'compositionstart'); await ev('k', 'keydown', { key: 'Enter', keyCode: 229, isComposing: true })
  await ev('b', 'beforeinput', { inputType: 'insertLineBreak', isComposing: true })
  check((await sends()) === c0 && (await val()) === 'にほ', `${id}: IME candidate Enter (composing) sends nothing, text kept`)
  await ev('k', 'keydown', { key: 'Process', keyCode: 229 })
  check((await sends()) === c0, `${id}: keyCode 229 keydown outside composition events sends nothing`)
  await ev('ce', 'compositionend'); await sleep(450)
  await ev('k', 'keydown', { key: 'Enter', keyCode: 13 })
  check((await sends()) === c0 + 1, `${id}: Enter after the composition ends sends`)
  // form submit only (iOS Go/Send)
  await sleep(6300); await fill('second'); const d0 = await sends()
  await ev('submit', 'submit')
  check((await sends()) === d0 + 1, `${id}: form submit alone (iOS Send key) sends once`)
  // Latin predictive text: Send (form submit) arrives while the word is still composing, before compositionend
  await sleep(6300); await fill('predictive'); const e0 = await sends()
  await ev('cs', 'compositionstart'); await ev('submit', 'submit'); await sleep(100)
  check((await sends()) === e0 + 1, `${id}: Send during a Latin composition (submit before compositionend) sends the full word once`)
  await ev('ce', 'compositionend')
  // a missed compositionend must not lock sending: blur during composition, type again, Enter
  await sleep(6300); await fill('after blur'); const f0 = await sends()
  await ev('cs', 'compositionstart')
  await page.evaluate(() => { const i = document.getElementById('tm-toolbar-text'); i.focus(); i.blur() })
  await ev('k', 'keydown', { key: 'Enter', keyCode: 13 })
  check((await sends()) === f0 + 1, `${id}: blur during composition clears the composing flag; Enter sends once`)
  await shot(page, `${id}-send`)
  await ctx.close()
}
if (MODE === 'chat') for (const [id, w, h, touch] of SIZES) {
  const { ctx, page } = await open(w, h, touch)
  await page.evaluate(() => window.__tmChatPreview && window.__tmChatPreview([{ pid: 'p1', name: 'Mira', text: 'hi', colour: 0x2f7f8a, me: false, at: 1 }], 3))
  await sleep(500)
  const a = await panel(page)
  console.log(id, 'first visit', JSON.stringify(a))
  await shot(page, `${id}-first`)
  if (touch) check(!a.chatOn && a.openBtn?.vis, `${id}: chat starts collapsed, reopen bubble visible`)
  else check(a.chatOn, `${id}: chat starts open on desktop`)
  // choose open, rotate / resize, check kept
  await page.evaluate(() => window.__tmChatPanel(true, 'chat'))
  await sleep(400)
  await shot(page, `${id}-opened`)
  await page.setViewportSize({ width: h, height: w }); await sleep(900)
  const b = await panel(page)
  check(b.chatOn === true, `${id}: open choice survives rotation ${JSON.stringify(b.chat)}`)
  await shot(page, `${id}-rotated-open`)
  await page.setViewportSize({ width: w, height: h }); await sleep(600)
  await page.evaluate(() => window.__tmChatPanel(false))
  await sleep(300)
  await page.setViewportSize({ width: h, height: w }); await sleep(900)
  const c = await panel(page)
  check(c.chatOn === false && c.openBtn?.vis, `${id}: closed choice survives rotation`)
  await ctx.close()
}
await browser.close(); server.close()
console.log(failures ? `FAILED (${failures})` : 'ALL PASS')
