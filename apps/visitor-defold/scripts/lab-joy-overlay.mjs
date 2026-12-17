// Overlay joystick round: a coarse-pointer tablet/iPad (portrait 1024x1366 and landscape 1366x1024)
// gets the same analog joystick overlaid in the game's bottom-right; phones (390x844 upright and
// 844x390 sideways) keep their current behaviour and a 1366x768 desktop never shows it.
// Checks:
//   - overlay visible only on the two tablet sizes, 50% at rest, 100% while a thumb is down;
//   - the base is inside the game rect, clear of the in-scene chat toggle / DOM chat strip;
//   - a scripted CDP touch drag moves the hall character right, and release stops it;
//   - 390x844 shows no joystick, 844x390 still uses the sidebar joystick, 1366x768 shows none.
// Screenshots: out/joy-overlay/<size>/<scene>.png and report.json.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-joy-overlay.mjs \
//     dist/html5-joy-overlay/TinyMuseums
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-joy-overlay/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/joy-overlay')
mkdirSync(outRoot, { recursive: true })

const SIZES = [
  { label: 'ipad-1024x1366', w: 1024, h: 1366, dpr: 2, touch: true, tablet: true, insets: '0,0,0,20' },
  { label: 'ipad-1366x1024', w: 1366, h: 1024, dpr: 2, touch: true, tablet: true, insets: '0,0,0,20' },
  { label: 'phone-390x844', w: 390, h: 844, dpr: 3, touch: true, phone: true, insets: '0,0,47,21' },
  { label: 'phone-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-narrow-gutter', w: 740, h: 390, dpr: 3, touch: true, phone: true, insets: '0,90,0,21', narrowGutter: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }
const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
let castAt = 0, ticket = null

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER_ID, email: 'owner@example.test' } })
  if (path === '/api/me/slots' || path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: 500, items: ['prop:mug', 'prop:plant', 'prop:chair', 'prop:cubby', 'finish:wallpaper-cream', 'finish:baseboard-short'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/atelier/keeps' || path === '/api/atelier') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path === '/api/pond/special') return json(res, 200, GUEST_SPECIAL)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', null))
  if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
  if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
  if (path === '/api/pond/dex') return json(res, 200, GUEST_DEX)
  if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
  if (path === '/api/pond/cast') {
    ticket = 't-' + Date.now(); castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: GUEST_STATE })
  }
  if (path === '/api/pond/reel') {
    await readBody(req)
    if (!ticket || Date.now() - castAt < 1200) return json(res, 400, { error: 'used_ticket' })
    ticket = null
    return json(res, 200, { catch: { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, stamps: 1,
      breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
      treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: GUEST_STATE })
  }
  if (path.startsWith('/api/pond/')) return json(res, 404, { error: 'not_found' })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path.startsWith('/api/studio/')) return json(res, 200, {})
  const file = pieceMap[path] ?? (path.startsWith('/pieces/') ? pieceFile(path) : null) ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 30000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
function box(r) { return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) } }

async function makePage(browser, size) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    for (const key of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) {
      sessionStorage.setItem('tiny-museum:' + key, '1')
    }
  })
  const P = { size, ctx, page, lines: [], engine: 'chromium' }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  const q = `?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}`
  await page.goto(`${base}/${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 60000)) {
    console.log('BOOT TAIL ' + size.label + '\n' + P.lines.slice(-40).join('\n'))
    console.log('FILTERED ' + P.lines.filter((l) => /TM_HUD|TM_STATS|TM_ROOM|pageerror|error/i.test(l)).slice(-40).join('\n'))
    throw new Error(`${size.label}: game did not start (no TM_HUD screen)`)
  }
  if (!await waitFor(P, /TM_STATS /, 90000)) {
    console.log('STATS TAIL ' + size.label + '\n' + P.lines.slice(-40).join('\n'))
    throw new Error(`${size.label}: no TM_STATS`)
  }
  return P
}

async function state(P) {
  return P.page.evaluate(() => {
    const el = (id) => document.getElementById(id)
    const base = el('tm-joy-base'), zone = el('tm-joy-zone'), app = el('app-container'), canvas = el('canvas')
    const strip = el('tm-chat-strip'), cast = el('tm-cast')
    const s = window.__tmScreen || {}
    const b = base.getBoundingClientRect()
    const z = zone.getBoundingClientRect()
    const a = app.getBoundingClientRect()
    const c = canvas.getBoundingClientRect()
    const chatPx = 56 * ((s.k && s.dpr) ? s.k / s.dpr : 1)
    const synthChat = { x: a.right - (16 + 56) * ((s.k && s.dpr) ? s.k / s.dpr : 1),
      y: a.bottom - (18 + 56) * ((s.k && s.dpr) ? s.k / s.dpr : 1), w: chatPx, h: chatPx }
    return {
      joyOn: base.classList.contains('tm-on'), overlay: base.classList.contains('tm-overlay'),
      active: base.classList.contains('tm-active'),
      opacity: +getComputedStyle(base).opacity,
      base: { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom },
      zone: { x: z.x, y: z.y, w: z.width, h: z.height, right: z.right, bottom: z.bottom },
      app: { x: a.x, y: a.y, w: a.width, h: a.height, right: a.right, bottom: a.bottom },
      canvas: { x: c.x, y: c.y, w: c.width, h: c.height, right: c.right, bottom: c.bottom },
      joystick: window.__tmJoystick, walk: window.__tmWalk, walkable: window.__tmWalkable === true,
      overlayInfo: window.__tmJoyOverlay,
      chatStripOn: !!strip && strip.classList.contains('tm-on'),
      chatStrip: strip && strip.classList.contains('tm-on') ? { x: strip.getBoundingClientRect().x, y: strip.getBoundingClientRect().y, w: strip.getBoundingClientRect().width, h: strip.getBoundingClientRect().height } : null,
      castOn: !!cast && cast.classList.contains('tm-on'),
      synthChat,
      pointerCoarse: matchMedia('(pointer: coarse)').matches,
      viewport: { w: innerWidth, h: innerHeight },
    }
  })
}
async function waitJoy(P, want = true, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const s = await state(P)
    if (s.joyOn === want) return s
    await sleep(120)
  }
  return state(P)
}
async function charX(P) {
  const v = await P.page.evaluate(() => (window.__tmWalk ? window.__tmWalk.x : null))
  return typeof v === 'number' ? v : null
}
async function shot(P, dir, name) {
  await sleep(260)
  await P.page.screenshot({ path: join(dir, name + '.png') })
  console.log(`SHOT ${P.size.label} ${name} ${P.size.w}x${P.size.h}`)
}

function overlap(a, b, pad = 0) {
  return a.x + a.w + pad > b.x && a.x - pad < b.x + b.w && a.y + a.h + pad > b.y && a.y - pad < b.y + b.h
}

const rows = []
function check(name, cond, detail) {
  rows.push({ size: name.split(':')[0], check: name.slice(name.indexOf(':') + 1), pass: !!cond, detail })
  console.log(`CHECK ${name} ${cond ? 'PASS' : 'FAIL'} ${detail ? JSON.stringify(detail) : ''}`)
}

async function joyGeom(P) {
  return P.page.evaluate(() => {
    const b = document.getElementById('tm-joy-base').getBoundingClientRect()
    const k = document.getElementById('tm-joy-knob').getBoundingClientRect()
    return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, base: b.width, knob: k.width,
      travel: b.width / 2 - k.width / 2 - 2 }
  })
}
function touchPoint(x, y) { return { x: Math.round(x), y: Math.round(y), radiusX: 1, radiusY: 1, force: 1, id: 1 } }
async function drag(P, cdp, fraction, holdMs = 900, shotPath = null) {
  // The stick can be re-laid out (hidden for a frame) while the HUD settles; touch it once it is up.
  await P.page.waitForFunction(() => document.getElementById('tm-joy-base').getBoundingClientRect().width > 0,
    null, { timeout: 5000 }).catch(() => {})
  const g = await joyGeom(P)
  const from = touchPoint(g.cx, g.cy)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  await sleep(60)
  for (let i = 1; i <= 7; i++) {
    const x = g.cx + g.travel * fraction * (i / 7)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchPoint(x, g.cy)] })
    await sleep(30)
  }
  await sleep(holdMs)
  const held = await state(P)
  const x = await charX(P)
  if (shotPath) await P.page.screenshot({ path: shotPath })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(120)
  const xUp = await charX(P)
  await sleep(600)
  return { g, held, x, xUp, xSettle: await charX(P) }
}

async function runSize(browser, size) {
  const dir = join(outRoot, size.label)
  mkdirSync(dir, { recursive: true })
  let P
  try {
    P = await makePage(browser, size)
    const wantJoy = !!size.tablet || !!(size.phone && size.w > size.h)
    const s0 = await waitJoy(P, wantJoy, wantJoy ? 10000 : 3000)
    await shot(P, dir, 'hall-rest')
    const label = size.label + ':'
    check(label + 'coarse pointer', s0.pointerCoarse === size.touch, { coarse: s0.pointerCoarse, want: size.touch })
    check(label + 'joystick visibility', s0.joyOn === wantJoy, { joyOn: s0.joyOn, want: wantJoy, overlay: s0.overlay })
    if (size.tablet) {
      check(label + 'overlay mode', s0.overlay === true, { overlayInfo: s0.overlayInfo })
      check(label + 'rest opacity 45-55%', s0.opacity >= 0.45 && s0.opacity <= 0.55, { opacity: s0.opacity })
      check(label + '120-160 CSS px base', s0.base.w >= 120 && s0.base.w <= 160, { size: s0.base.w })
      check(label + 'inside game bottom-right', s0.base.x >= s0.app.x && s0.base.right <= s0.app.right &&
        s0.base.y >= s0.app.y && s0.base.bottom <= s0.app.bottom &&
        s0.base.right > s0.app.x + s0.app.w * 0.6 && s0.base.bottom > s0.app.y + s0.app.h * 0.6,
        { base: s0.base, app: s0.app })
      check(label + 'clear of chat DOM', !s0.chatStripOn || !overlap(s0.base, s0.chatStrip, 2), { base: s0.base, strip: s0.chatStrip })
      const chatShown = last(P.lines, /TM_CHAT button (hidden|shown)/)
      const chatRect = last(P.lines, /TM_CHAT rect button ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
      check(label + 'clear of in-scene chat', !chatShown || chatShown[1] === 'hidden' || !overlap(s0.base, s0.synthChat, 2),
        { chatButton: chatShown ? chatShown[1] : 'unknown', chatRect: chatRect ? chatRect.slice(1).map(Number) : null,
          base: s0.base, synthChat: s0.synthChat, avoided: s0.overlayInfo && s0.overlayInfo.avoided })
      // Touch it: fully opaque, and the drag moves the character.
      const cdp = await P.ctx.newCDPSession(P.page)
      const a0 = await charX(P)
      const d = await drag(P, cdp, 0.75, 1100, join(dir, 'hall-touched.png'))
      console.log(`SHOT ${size.label} hall-touched ${size.w}x${size.h}`)
      check(label + 'opaque while touched', d.held.opacity >= 0.95, { opacity: d.held.opacity, active: d.held.active })
      const movedRight = d.x !== null && a0 !== null && d.x > a0 + 0.2
      const stopped = d.xUp !== null && d.xSettle !== null && Math.abs(d.xSettle - d.xUp) < 0.05
      check(label + 'touch drag moves player right', movedRight, { before: a0, during: d.x, delta: d.x !== null && a0 !== null ? +(d.x - a0).toFixed(3) : null })
      check(label + 'release stops player', stopped, { afterRelease: d.xUp, settled: d.xSettle, held: d.x })
      // Left drag proves the sign is the same as the sidebar joystick.
      const a1 = await charX(P)
      const d2 = await drag(P, cdp, -0.75, 900)
      const movedLeft = d2.x !== null && a1 !== null && d2.x < a1 - 0.2
      check(label + 'touch drag moves player left', movedLeft, { before: a1, during: d2.x, delta: d2.x !== null && a1 !== null ? +(d2.x - a1).toFixed(3) : null })
    } else if (size.phone && size.w > size.h) {
      check(label + 'joystick leaves the bottom-right of the scene clear',
        s0.overlay === false && s0.joyOn === true && s0.base.w >= 44 &&
        (s0.base.x >= s0.app.right || (s0.base.right < s0.app.x + s0.app.w / 2 && s0.zone.w === 0)),
        { base: s0.base, zone: s0.zone, app: s0.app })
      const rightTarget = await P.page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, {
        x: s0.app.right - 24, y: s0.app.bottom - 24,
      })
      check(label + 'bottom-right tap hits the game or toolbar', !!rightTarget && !rightTarget.startsWith('tm-joy'), { rightTarget })
      if (size.narrowGutter) {
        check(label + 'narrow gutter uses the left-hand fallback', s0.base.right < s0.app.x + s0.app.w / 2, { base: s0.base, app: s0.app })
        await P.page.waitForFunction(() => {
          const base = document.getElementById('tm-joy-base')
          const r = base.getBoundingClientRect()
          return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#tm-joy-base')
        }, null, { timeout: 5000 })
        const cdp = await P.ctx.newCDPSession(P.page)
        const dragResult = await drag(P, cdp, 0.8)
        check(label + 'fallback still steers the character', dragResult.held.active && dragResult.held.joystick.x > 0.5,
          { joystick: dragResult.held.joystick })
      }
    } else {
      check(label + 'no joystick', s0.joyOn === false && s0.overlay === false, { joyOn: s0.joyOn, overlay: s0.overlay })
    }
    const sEnd = await state(P)
    rows.push({ size: size.label, final: sEnd })
    writeFile(join(outRoot, 'report.json'), JSON.stringify(rows, null, 2), 'utf8')
    console.log(`SIZE ${size.label} done`)
  } catch (e) {
    console.log(`SIZE ${size.label} FAIL ${String(e && e.message || e)}`)
    if (P) console.log('  tail: ' + P.lines.slice(-12).join(' | '))
    rows.push({ size: size.label, error: String(e && e.message || e) })
    writeFile(join(outRoot, 'report.json'), JSON.stringify(rows, null, 2), 'utf8')
  } finally { if (P) await P.ctx.close() }
}

const browser = await chromium.launch()
try {
  for (const size of SIZES.filter((s) => !ONLY || ONLY.includes(s.label))) await runSize(browser, size)
} finally { await browser.close(); server.close() }
const failed = rows.filter((r) => r.pass === false)
console.log(`SUMMARY ${rows.filter((r) => r.pass === true).length} passed, ${failed.length} failed`)
if (failed.length) { console.log(JSON.stringify(failed, null, 2)); process.exit(1) }
