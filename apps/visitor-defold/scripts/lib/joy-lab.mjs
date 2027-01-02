import { createServer } from 'node:http'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { artistPieces, bootstrap, hallPage, pieceFile } from '../fixture-hall.mjs'
import { FIX } from '../pond-fixture.mjs'
import { bundleTypes, json, listen, requestPath, serveBundleFile } from './pond-server.mjs'

const types = { ...bundleTypes, '.ogg': 'audio/ogg' }

export async function startJoyServer(app, root) {
  const pieces = join(app, 'assets/pieces')
  const fixtureMedia = join(app, 'out/fixture-media/pieces')
  const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

  const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
  const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
  const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }
  const OWNER_ID = '11111111-1111-4111-8111-111111111111'
  const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
  let castAt = 0, ticket = null

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const path = requestPath(url)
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
    return serveBundleFile(res, file, path, types, { 'access-control-allow-origin': '*' })
  })
  await listen(server)
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
export async function waitFor(P, re, ms = 30000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) }
  return null
}
export async function makePage(browser, size, base, skipIntro = false) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  if (skipIntro) await page.addInitScript(() => {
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

export async function state(P) {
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
export async function waitJoy(P, want = true, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const s = await state(P)
    if (s.joyOn === want) return s
    await sleep(120)
  }
  return state(P)
}
export async function charX(P) {
  const v = await P.page.evaluate(() => (window.__tmWalk ? window.__tmWalk.x : null))
  return typeof v === 'number' ? v : null
}
export async function shot(P, dir, name) {
  await sleep(260)
  await P.page.screenshot({ path: join(dir, name + '.png') })
  console.log(`SHOT ${P.size.label} ${name} ${P.size.w}x${P.size.h}`)
}

export function check(rows, name, cond, detail) {
  rows.push({ size: name.split(':')[0], check: name.slice(name.indexOf(':') + 1), pass: !!cond, detail })
  console.log(`CHECK ${name} ${cond ? 'PASS' : 'FAIL'} ${detail ? JSON.stringify(detail) : ''}`)
}

export async function joyGeom(P) {
  return P.page.evaluate(() => {
    const b = document.getElementById('tm-joy-base').getBoundingClientRect()
    const k = document.getElementById('tm-joy-knob').getBoundingClientRect()
    return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, base: b.width, knob: k.width,
      travel: b.width / 2 - k.width / 2 - 2 }
  })
}
export function touchPoint(x, y) { return { x: Math.round(x), y: Math.round(y), radiusX: 1, radiusY: 1, force: 1, id: 1 } }
export async function drag(P, cdp, fraction, { holdMs = 900, shotPath, waitForStick = false } = {}) {
  // The stick can be re-laid out (hidden for a frame) while the HUD settles; touch it once it is up.
  if (waitForStick) await P.page.waitForFunction(() => document.getElementById('tm-joy-base').getBoundingClientRect().width > 0,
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
