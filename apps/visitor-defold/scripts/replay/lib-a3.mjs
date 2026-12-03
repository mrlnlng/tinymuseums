// Shared helpers for the atelier / room / pond area files (replay contract: CONTRACT.md).
// Real mouse/touch/keyboard only; the hooks build is never needed.
import { readFileSync } from 'node:fs'
export const WEBU = 'http://localhost:3000'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const lines = (P) => P.lines.map(([, t]) => t)
export async function waitLine(P, re, ms = 8000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) { const h = lines(P).slice(from).find((t) => re.test(t)); if (h) return h; await sleep(80) }
  return null
}
// Dev sessions made by the round-2 audit (local dev server only). Missing file => guest.
const MEM = '/home/shan/tiny-museum/apps/visitor-defold/out/parity-audit-2/room/members3.json'
export const member = (which = 'defold') => { try { return JSON.parse(readFileSync(MEM, 'utf8'))[which] } catch { return null } }
// Sign in on this page's context (cookie is shared by web and /__defold, both on localhost:3000).
export async function signIn(P, m = member(P.who ?? P.side), { pad = true } = {}) {
  if (!m) throw new Error('no dev member file')
  await P.ctx.addCookies([{ name: 'tm_member', value: m.cookie, domain: 'localhost', path: '/' }])
  await P.ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, JSON.parse(m.body).id)
  P.memberId = JSON.parse(m.body).id
  P.stale = true // a page booted before the cookie is a guest until it loads again (load() clears this)
  if (pad && !P.ownsAll) { P.ownsAll = true; await ownAll(P) }
  return JSON.parse(m.body)
}
// The member owns every costume, headpiece and character (reads of /api/wallet are padded on both sides).
const IDS = ['kiki', 'cardigan-red', 'blue-floral', 'gold-sequin', 'gold-cape', 'tutu', 'flower-crown', 'hibiscus-blue', 'hibiscus-yellow', 'hibiscus-pink', 'blue-cap', 'daisy-clip']
export async function ownAll(P) {
  await P.ctx.route(/\/api\/wallet(\?|$)/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const u = new URL(route.request().url())
    const r = await route.fetch({ url: WEBU + '/api/wallet' + u.search })
    const j = await r.json().catch(() => null)
    if (!j?.items) return route.fulfill({ response: r })
    j.items = [...new Set([...j.items, ...IDS.flatMap((i) => ['costume:' + i, 'bow:' + i]), 'character:otter', 'character:bruce'])]
    return route.fulfill({ response: r, json: j })
  })
}
// Reload the app at a url of the web (web side) or the matching query on the Defold page.
export async function load(P, webPath, defoldQuery = '', settle = 9000) {
  P.lines.length = 0
  // A measurement page opened in a Defold context would otherwise be served the Defold bundle by routeDefold;
  // `webmeasure` makes that navigation fall through to the real web app (see verify-lib routeDefold).
  const marker = P.measureWeb ? (webPath.includes('?') ? '&webmeasure=1' : '?webmeasure=1') : ''
  // Defold opens at the web's own museum address (verify-lib routeDefold serves the bundle there), so it routes like the player.
  await P.page.goto(P.side === 'web' ? WEBU + webPath + marker : `${WEBU}${webPath || '/museum'}?tm=1${defoldQuery}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  P.stale = false
  await sleep(settle)
}
export const rect = (P) => P.page.evaluate(() => { const r = document.querySelector('canvas')?.getBoundingClientRect() ?? {}; return { x: r.x, y: r.y, w: r.width, h: r.height } })
// Camera x: web reads the perf snapshot; Defold reads a TM_TAP probe.
export async function mouseTap(P, x, y, hold = 100) { await P.page.mouse.move(x, y); await P.page.mouse.down(); if (hold) await sleep(hold); await P.page.mouse.up() }
// A calibration tap that is unlikely to open a painting: the minimap's body does not consume presses
// (main/gui/minimap.gui_script `on_input`: only its heading does), so the hall still logs TM_TAP. Any
// overlay the probe does happen to open (a painting at a phone's narrow view, a guide talk) is closed
// again before the step continues, so a walk is never left inside a viewer or a sign-in sheet.
const PROBE_AT = (r) => ({ x: r.x + Math.min(48, r.w * 0.1), y: r.y + Math.min(92, r.h * 0.12) })
export async function view(P) {
  const r = await rect(P)
  if (!r.w || !r.h) return null
  const at = PROBE_AT(r)
  let t = null
  for (const [x, y] of [[at.x, at.y], [r.x + r.w / 2, r.y + 40]]) {
    const m = P.lines.length
    await mouseTap(P, x, y, 60)
    t = await waitLine(P, /^TM_TAP /, 1800, m)
    if (t) {
      // Close whatever the probe touched before the next step reads/walks the hall.
      await P.page.keyboard.down('Escape'); await sleep(110); await P.page.keyboard.up('Escape'); await sleep(900)
      const v = /^TM_TAP (-?[\d.]+) (-?[\d.]+)/.exec(t)
      if (!v) return null
      const [wx, wy] = [Number(v[1]), Number(v[2])]
      const fh = Math.max(6.4, 3.6 / (r.w / r.h)), k = fh / r.h // world units per CSS px
      return { cx: wx - (x - (r.x + r.w / 2)) * k, cy: wy + (y - (r.y + r.h / 2)) * k, k, r }
    }
  }
  return null
}
export async function cam(P) {
  if (P.side === 'web') return P.page.evaluate(() => window.__tmPerf?.snapshot().cameraX)
  return (await view(P))?.cx
}
export async function walkTo(P, x, tries = 14) {
  for (let i = 0; i < tries; i++) {
    const c = await cam(P)
    if (typeof c !== 'number') { await sleep(500); continue }
    if (Math.abs(c - x) < 0.25) return c
    const k = c < x ? 'ArrowRight' : 'ArrowLeft'
    await P.page.keyboard.down(k)
    if (P.side === 'web') { const t0 = Date.now(); while (Date.now() - t0 < 20000) { const n = await cam(P); if (k === 'ArrowRight' ? n >= x - 0.25 : n <= x + 0.25) break; await sleep(30) } }
    else await sleep(Math.min(900, 220 + Math.abs(c - x) * 200))
    await P.page.keyboard.up(k); await sleep(500)
  }
  return cam(P)
}
export const toScreenV = (V, x, y) => ({ x: V.r.x + V.r.w / 2 + (x - V.cx) / V.k, y: V.r.y + V.r.h / 2 - (y - V.cy) / V.k })
export async function tapW(P, x, y, hold = 120) {
  const V = P.side === 'defold' && await view(P)
  if (V) { const s = toScreenV(V, x, y); await touchOrMouse(P, s.x, s.y, hold); return s }
  const c = await cam(P), r = await rect(P)
  if (typeof c !== 'number') throw new Error('no camera reading')
  const fh = Math.max(6.4, 3.6 / (r.w / r.h)), camY = fh * (0.7766 - 0.5)
  const s = { x: r.x + r.w / 2 + (x - c) * r.h / fh, y: r.y + r.h / 2 - (y - camY) * r.h / fh }
  await touchOrMouse(P, s.x, s.y, hold); return s
}
// Touch sizes tap with a real touch; desktop uses the mouse.
export async function touchOrMouse(P, x, y, hold = 120) {
  if (P.vp === 'd1080') return mouseTap(P, x, y, hold)
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await sleep(Math.max(hold, 16))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach()
}
// Hall -> atelier. Web: the route. Defold: walk to the left door and tap it.
export async function enterAtelier(P, reload = false) {
  if ((reload || P.stale) && P.side === 'defold') await load(P, '', '', 3000)
  if (P.side === 'web') { await load(P, '/museum/atelier', '', 6000); await P.page.waitForFunction(() => !document.querySelector('.atelier-loading'), null, { timeout: 30000 }).catch(() => {}); await sleep(800); return }
  await waitLine(P, /^TM_RIG ready/, 30000)
  await P.page.keyboard.down('ArrowLeft'); await sleep(7000); await P.page.keyboard.up('ArrowLeft'); await sleep(900)
  await tapW(P, -3.6, 1.2, 150)
  await waitLine(P, /^TM_ATELIER loaded/, 20000); await sleep(1200)
}

// Tap a css-px point the way a person would on this size (mouse on desktop, touch on phones).
export const tapAt = (P, x, y, hold = 120) => touchOrMouse(P, x, y, hold)
export const rectOfBox = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
// Read where the WEB draws things (DOM rects) so the same screen point can be tapped on either side.
// Runs `fn(P2)` on a throwaway web page in the same context (same size, same session), cached per
// size+key. The first side to measure wins: with webmeasure both contexts measure the real web app,
// and one measurement page (instead of two) keeps the shared pond presence from taking every spot.
const cache = new Map()
export async function measure(P, key, fn) {
  const k = P.vp + ':' + key
  if (cache.has(k)) return cache.get(k)
  const run = (async () => {
    const page = await P.ctx.newPage()
    const P2 = { ...P, page, side: 'web', who: P.who ?? P.side, lines: [], measureWeb: true }
    await page.bringToFront() // a background tab throttles rAF, so the room never finishes opening
    try { return await fn(P2) }
    finally {
      await page.close().catch(() => {})
      await P.page.bringToFront().catch(() => {})
      await sleep(400)
    }
  })()
  cache.set(k, run)
  try { return await run } catch (e) { cache.delete(k); throw e }
}
export const boxes = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return { label: e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 30), cls: e.className.toString(), x: r.x, y: r.y, width: r.width, height: r.height, here: e.classList.contains('is-here') } }), sel)
export const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

// Set the signed-in member's outfit through the API (setup only; the steps themselves are real input).
let stamp = Date.now()
export async function setOutfit(P, { character = 'bunny', costume = null, bow = null, top = null }) {
  if (!P.signed) { await signIn(P); P.signed = true }
  const at = (v) => ({ v, at: ++stamp })
  let r
  for (let i = 0; i < 4; i++) {
    try { r = await P.ctx.request.put(WEBU + '/api/me/slots/outfit', { headers: { origin: WEBU, 'x-tm-member': P.memberId }, data: { version: 3, doc: { character: at(character), costume: at(costume), bow: at(bow), top: at(top) } } }); break } catch (e) { if (i === 3) throw e; await sleep(2000) }
  }
  if (!r.ok()) throw new Error('outfit put ' + r.status() + ' ' + (await r.text()).slice(0, 120))
}
// Fresh hall load as the signed-in member, settled on both sides.
export async function hall(P) {
  if (!P.signed) { await signIn(P); P.signed = true }
  await load(P, '/museum', '', P.side === 'web' ? 8000 : 4000)
  if (P.side === 'defold') await waitLine(P, /^TM_RIG ready/, 30000)
  await sleep(2500)
}
// Put a dev room's draft back to its published placements (steps that drag items in leave the draft changed).
export async function resetDraft(slug, who = 'web') {
  const m = member(who), id = JSON.parse(m.body).id
  const H = { cookie: 'tm_member=' + m.cookie, 'x-tm-member': id, origin: WEBU, 'content-type': 'application/json' }
  const g = await (await fetch(`${WEBU}/api/rooms/${slug}`, { headers: H })).json()
  if (!g.published) return
  await fetch(`${WEBU}/api/rooms/${slug}/draft`, { method: 'PUT', headers: H, body: JSON.stringify({ version: g.draftVersion, placements: g.published }) })
}
