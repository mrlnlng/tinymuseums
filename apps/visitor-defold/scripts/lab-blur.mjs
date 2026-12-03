// Backdrop blur lab (S6, A2-8/P2-17).
//
// Serves dist/html5-hooks with the hall/pond fixtures, then at d1080 (1920x1080), se (375x667
// DPR2) and ph (390x844 DPR3):
//   - measures the hall's sharpness (mean absolute neighbour difference) before/on/off;
//   - checks the phone viewports are a no-op and that off restores the previous frame;
//   - measures frame time with blur on from rAF deltas and the render script's TM_RENDER probe;
//   - captures the web's pond fishdex panel at d1080 with its CSS blur and with backdrop-filter
//     disabled, for the same-size sharpness comparison.
//
// Usage: node scripts/lab-blur.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, pieceFile, guestNotes } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'
import { VP } from './verify-lib.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-blur')
await mkdir(out, { recursive: true })
const WEB = 'http://localhost:3000'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

// The hall fixtures the visitor-defold labs use (lab-motion.mjs / pond-lab.mjs).
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  const send = (status, body, type) => res.writeHead(status, type ? { 'content-type': type } : {}).end(body ?? '')
  if (path === '/api/bootstrap') return send(200, bootstrap(), 'application/json')
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? send(200, body, 'application/json') : send(400) }
  if (path === '/api/me') return send(200, '{"member":null}', 'application/json')
  if (path === '/api/guestboard') return send(200, JSON.stringify(guestNotes()), 'application/json')
  if (path === '/api/events' || path === '/api/visit') return send(204)
  if (path === '/api/presence/ticket') return send(404)
  if (path === '/api/rooms/hall') return send(200, '{"canEdit":false,"open":true}', 'application/json')
  if (path.startsWith('/api/')) return send(404)
  if (path.startsWith('/pieces/')) { const file = pieceFile(path); if (!file) return send(404); return send(200, await readFile(file), 'image/png') }
  try {
    const file = path.endsWith('/') ? `${path}index.html` : path
    send(200, await readFile(join(root, file)), types[extname(file)] ?? 'application/octet-stream')
  } catch { send(404) }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const defoldURL = `http://127.0.0.1:${server.address().port}/`

// The web pond page's API answers (the same fixture as out/parity-audit-2/pond/h.mjs).
function pondFixture() {
  const f = { member: true, state: FIX.state(), bounties: FIX.bounties(), wallet: 5 }
  const ok = (json, status = 200) => ({ status, json })
  f.answer = (method, url) => {
    const p = new URL(url, 'http://x').pathname
    if (p === '/api/events' || p === '/api/visit') return { status: 204 }
    if (p === '/api/me') return ok({ member: f.member ? { id: 'm-1', email: 'a@b.c' } : null })
    if (!f.member) return p.startsWith('/api/') ? ok({ error: 'signed_out' }, 401) : null
    if (p === '/api/me/slots') return ok({ slots: {} })
    if (p === '/api/wallet') return ok({ balance: f.wallet, items: ['keepsake:camera', 'keepsake:mp3-player'], bait: { shrimp: 0, berry: 0, cupcake: 0 }, today: { coin: 0, games: 0, note: 0 } })
    if (p === '/api/pond/state') return ok(f.state)
    if (p === '/api/pond/bounties') return ok(f.bounties)
    if (p === '/api/pond/special') return ok(FIX.special)
    if (p === '/api/pond/feed') return ok({ catches: FIX.feed() })
    if (p === '/api/pond/leaderboard') return ok(FIX.leaderboard('biggest', 'week', true))
    if (p === '/api/pond/dex') return ok(FIX.dex)
    if (p === '/api/pond/photos') return ok({ photos: [] })
    if (p.startsWith('/api/media/')) return { status: 404 }
    if (p.startsWith('/api/pond/')) return ok({ error: 'not_found' }, 404)
    return method === 'GET' ? null : ok({ error: 'read_only' }, 403)
  }
  return f
}

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] })
let passed = true
const check = (ok, text, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${ok || !detail ? '' : ' — ' + detail}`); passed = !!ok && passed }
const linesFor = (page) => {
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (/^TM_|ERROR|WARNING/.test(t) || m.type() === 'error') lines.push(t) })
  page.on('pageerror', (e) => lines.push('PAGEERR ' + e))
  return lines
}
const wait = async (fn, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await pageWait(50) } return false }
const pageWait = (ms) => new Promise((r) => setTimeout(r, ms))
const frames = (page, n) => page.evaluate((n) => new Promise((done) => {
  let left = n
  const step = () => (left-- <= 0 ? done() : requestAnimationFrame(step))
  requestAnimationFrame(step)
}), n)

async function openDefold(vp) {
  const ctx = await browser.newContext({ ...VP[vp], reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const lines = linesFor(page)
  await page.goto(defoldURL, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const booted = await wait(() => lines.some((l) => l.startsWith('TM_STATS') || l.startsWith('TM_ROOM enter hall')), 30000)
  if (!booted) throw new Error(`defold did not boot at ${vp}`)
  // Let the visitor's intro walk finish: the camera follows it, so a capture during it would compare
  // two different views rather than the blur. TM_INTRO done is logged by hall.script.
  const intro = await wait(() => lines.some((l) => l.startsWith('TM_INTRO done')), 20000)
  if (!intro) await pageWait(4000)
  await pageWait(1200)
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${vp}-defold.png`), scale: 'css' })
  const hook = (name) => page.evaluate((h) => { window.__tmHook = h }, name)
  return { ctx, page, lines, shot, hook }
}

async function openWeb() {
  const ctx = await browser.newContext({ ...VP.d1080, reducedMotion: 'reduce' })
  const f = pondFixture()
  await ctx.addInitScript(() => localStorage.setItem('tm_member', 'm-1'))
  const page = await ctx.newPage()
  const lines = linesFor(page)
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const answer = f.answer(req.method(), req.url())
    if (!answer) return route.fallback()
    if (answer.status === 204) return route.fulfill({ status: 204 })
    await route.fulfill({ status: answer.status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(answer.json ?? {}) })
  })
  await page.goto(`${WEB}/museum/pond`, { waitUntil: 'load', timeout: 90000 })
  await page.waitForSelector('.pond-room-ripple', { state: 'attached', timeout: 60000 })
  await page.waitForTimeout(3500)
  await page.evaluate(() => document.querySelector('.pond-landmark.is-fishdex')?.click())
  await page.waitForSelector('[role=dialog]', { timeout: 20000 })
  await page.waitForTimeout(1200)
  const shot = (name) => page.screenshot({ path: join(out, `${name}-d1080-web.png`), scale: 'css' })
  return { ctx, page, lines, shot }
}

// --- pixels -------------------------------------------------------------------------------------
async function pixels(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, w: info.width, h: info.height, c: info.channels }
}
const at = (img, x, y) => (y * img.w + x) * img.c

// Mean absolute 4-neighbour difference over RGB (the task's sharpness metric).
function neighbourMad(img, rect) {
  let sum = 0, n = 0
  const x1 = Math.min(img.w - 1, rect.x + rect.w), y1 = Math.min(img.h - 1, rect.y + rect.h)
  for (let y = Math.max(0, rect.y); y < y1; y++) for (let x = Math.max(0, rect.x); x < x1; x++) {
    const i = at(img, x, y)
    for (let c = 0; c < 3; c++) {
      sum += Math.abs(img.data[i + c] - img.data[i + img.c + c]) + Math.abs(img.data[i + c] - img.data[i + img.w * img.c + c])
      n += 2
    }
  }
  return n ? sum / n : 0
}

// Mean absolute difference between two frames and how many pixels differ at all.
function frameDiff(a, b, rect) {
  let sum = 0, n = 0, bad = 0, max = 0
  const x1 = Math.min(a.w, b.w, rect.x + rect.w), y1 = Math.min(a.h, b.h, rect.y + rect.h)
  for (let y = Math.max(0, rect.y); y < y1; y++) for (let x = Math.max(0, rect.x); x < x1; x++) {
    const i = at(a, x, y), j = at(b, x, y)
    let d = 0
    for (let c = 0; c < 3; c++) { const v = Math.abs(a.data[i + c] - b.data[j + c]); d += v; max = Math.max(max, v) }
    sum += d; n += 3; if (d > 3) bad++
  }
  return { mean: n ? sum / n : 0, bad, max }
}

const HALL = { x: 80, y: 240, w: 1700, h: 780 }
const STATIC = { x: 80, y: 180, w: 400, h: 100 }
const WEB_BACKDROP = { x: 80, y: 220, w: 560, h: 640 }

function frameStats(deltas) {
  const s = [...deltas].sort((a, b) => a - b)
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]
  return { mean: s.reduce((a, b) => a + b, 0) / s.length, median: q(0.5), p95: q(0.95) }
}
const ms = (v) => `${v.toFixed(2)} ms`
const pct = (before, after) => `${(100 * (1 - after / before)).toFixed(1)}%`

async function frameTimes(page, n = 150) {
  const deltas = await page.evaluate((n) => new Promise((done) => {
    const samples = []
    let last = performance.now()
    const step = (now) => {
      samples.push(now - last); last = now
      if (samples.length < n) requestAnimationFrame(step); else done(samples.slice(30))
    }
    requestAnimationFrame(step)
  }), n)
  return frameStats(deltas)
}

let webComparison = null
try {
  // --- d1080 Defold: the hall, off -> on -> off ------------------------------------------------
  const d = await openDefold('d1080')
  const beforeFile = join(out, 'hall-before-d1080-defold.png')
  const onFile = join(out, 'hall-on-d1080-defold.png')
  const offFile = join(out, 'hall-off-d1080-defold.png')
  await d.shot('hall-before')
  await frames(d.page, 2)
  await d.shot('hall-before2')
  await d.hook('blur:on')
  const onLine = await wait(() => d.lines.some((l) => l.startsWith('TM_BLUR on')), 15000)
  check(onLine && d.lines.find((l) => l.startsWith('TM_BLUR on')) === 'TM_BLUR on true', 'd1080: the hook turns blur on on desktop')
  await frames(d.page, 3)
  await d.shot('hall-on')
  // Collect the render probe and a rAF frame-time sample while blur is on.
  await pageWait(2200)
  const blurFrame = await frameTimes(d.page)
  await d.hook('blur:off')
  const offLine = await wait(() => d.lines.some((l) => l.startsWith('TM_BLUR off')), 15000)
  check(offLine && d.lines.find((l) => l.startsWith('TM_BLUR off')) === 'TM_BLUR off true', 'd1080: the hook turns blur off on desktop')
  await frames(d.page, 3)
  await d.shot('hall-off')
  const offFrame = await frameTimes(d.page)

  const before = await pixels(beforeFile), before2 = await pixels(join(out, 'hall-before2-d1080-defold.png'))
  const on = await pixels(onFile), off = await pixels(offFile)
  const madBefore = neighbourMad(before, HALL)
  const madOn = neighbourMad(on, HALL)
  const madOff = neighbourMad(off, HALL)
  const staticBefore = frameDiff(before, before2, STATIC)
  const staticOff = frameDiff(before, off, STATIC)
  console.log(`d1080 hall sharpness (MAD, larger = sharper): before ${madBefore.toFixed(3)}, on ${madOn.toFixed(3)} (${pct(madBefore, madOn)} lower), off ${madOff.toFixed(3)}`)
  console.log(`d1080 static floor before-vs-before2: mean ${staticBefore.mean.toFixed(4)}, differing pixels ${staticBefore.bad}; before-vs-off: mean ${staticOff.mean.toFixed(4)}, differing pixels ${staticOff.bad}`)
  check(madOn < madBefore * 0.85, `d1080: blur on visibly lowers the hall's MAD (${pct(madBefore, madOn)} lower)`)
  check(staticOff.bad === 0, `d1080: blur off restores the exact previous frame (${staticOff.bad} differing pixels in the static floor crop)`)

  const renderLines = d.lines.filter((l) => l.startsWith('TM_RENDER'))
  console.log(`d1080 frame time: blur off ${ms(offFrame.mean)} mean / ${ms(offFrame.median)} median / ${ms(offFrame.p95)} p95; blur on ${ms(blurFrame.mean)} mean / ${ms(blurFrame.median)} median / ${ms(blurFrame.p95)} p95`)
  for (const l of renderLines.slice(-4)) console.log('  ' + l)
  check(blurFrame.mean < offFrame.mean * 2.5, `d1080: blur-on frame time (${ms(blurFrame.mean)}) stays within 2.5x of off (${ms(offFrame.mean)})`)
  await d.ctx.close()
} catch (e) {
  check(false, `d1080 defold run: ${e.message}`)
}

// --- se and ph: phone-shaped windows are the desktop-only no-op --------------------------------
for (const vp of ['se', 'ph']) {
  try {
    const p = await openDefold(vp)
    const beforeFile = join(out, `hall-before-${vp}-defold.png`)
    const onFile = join(out, `hall-on-${vp}-defold.png`)
    const offFile = join(out, `hall-off-${vp}-defold.png`)
    await p.shot('hall-before')
    await frames(p.page, 2)
    await p.hook('blur:on')
    const onLine = await wait(() => p.lines.some((l) => l.startsWith('TM_BLUR on')), 15000)
    const onValue = (p.lines.find((l) => l.startsWith('TM_BLUR on')) ?? '').split(' ').pop()
    check(onLine && onValue === 'false', `${vp}: Blur.on is a phone no-op`)
    await frames(p.page, 3)
    await p.shot('hall-on')
    await p.hook('blur:off')
    const offLine = await wait(() => p.lines.some((l) => l.startsWith('TM_BLUR off')), 15000)
    const offValue = (p.lines.find((l) => l.startsWith('TM_BLUR off')) ?? '').split(' ').pop()
    check(offLine && offValue === 'false', `${vp}: Blur.off is a phone no-op`)
    await frames(p.page, 3)
    await p.shot('hall-off')
    const before = await pixels(beforeFile), on = await pixels(onFile), off = await pixels(offFile)
    // The hall's NPCs still animate under reduced motion; this centre-wall crop is static across the
    // three captures, so a blur would be the only thing that could change it.
    const still = { x: Math.floor(before.w * 0.25), y: Math.floor(before.h * 0.3), w: Math.floor(before.w * 0.5), h: Math.floor(before.h * 0.3) }
    // The before frame can drift from later frames (ambient tint/quality), while on and off are a
    // few frames apart. If the phone no-op holds, on and off are the same render path and identical.
    const onDiff = frameDiff(on, off, still)
    console.log(`${vp}: static crop on-vs-off mean ${onDiff.mean.toFixed(4)} differing pixels ${onDiff.bad} (before-vs-on ${frameDiff(before, on, still).bad})`)
    check(onDiff.bad === 0, `${vp}: blur on changes nothing (${onDiff.bad} differing pixels between on and off in the static crop)`)
    check(!p.lines.some((l) => l.startsWith('TM_RENDER')), `${vp}: the blur render path never runs`)
    await p.ctx.close()
  } catch (e) {
    check(false, `${vp} defold run: ${e.message}`)
  }
}

// --- web pond fishdex panel at d1080: CSS blur(2px) vs no backdrop-filter ----------------------
try {
  const w = await openWeb()
  // P2-17 from the running web: the panel's scrim is above the chrome and backdrop-filters it.
  const layers = await w.page.evaluate(() => {
    const of = (s) => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { z: c.zIndex, blur: c.backdropFilter || c.webkitBackdropFilter } }
    return { chrome: of('.screen-chrome'), chat: of('.chat-dock'), panel: of('.pond-room-panel'), scrim: of('.pond-room-panel-scrim') }
  })
  check(Boolean(layers.chrome && layers.panel) && Number(layers.panel.z) > Number(layers.chrome.z),
    `web: the pond panel (z ${layers.panel?.z}) covers the chrome (z ${layers.chrome?.z})`)
  check(layers.chat && Number(layers.panel.z) > Number(layers.chat.z), `web: and the chat dock (z ${layers.chat?.z})`)
  check(/blur\(2px\)/.test(layers.scrim?.blur ?? ''), `web: the panel scrim backdrop-filters the chrome`, layers.scrim?.blur)
  const blurFile = join(out, 'pond-fishdex-blur-d1080-web.png')
  const sharpFile = join(out, 'pond-fishdex-sharp-d1080-web.png')
  await w.shot('pond-fishdex-blur')
  await w.page.addStyleTag({ content: '.pond-room-panel-scrim{backdrop-filter:none !important;-webkit-backdrop-filter:none !important}' })
  await w.page.waitForTimeout(300)
  await w.shot('pond-fishdex-sharp')
  const blur = await pixels(blurFile), sharpPix = await pixels(sharpFile)
  const webBlur = neighbourMad(blur, WEB_BACKDROP)
  const webSharp = neighbourMad(sharpPix, WEB_BACKDROP)
  const diff = frameDiff(sharpPix, blur, WEB_BACKDROP)
  // The scrim's 62% dim is a flat contrast scale, but removing it makes the blur's effect easier to
  // compare with the undimmed Defold hall. Both variants are reported.
  await w.page.addStyleTag({ content: '.pond-room-panel-scrim{background:transparent !important;backdrop-filter:blur(2px) !important;-webkit-backdrop-filter:blur(2px) !important}' })
  await w.page.waitForTimeout(300)
  const nodimBlurFile = join(out, 'pond-fishdex-blur-nodim-d1080-web.png')
  await w.page.screenshot({ path: nodimBlurFile, scale: 'css' })
  await w.page.addStyleTag({ content: '.pond-room-panel-scrim{backdrop-filter:none !important;-webkit-backdrop-filter:none !important}' })
  await w.page.waitForTimeout(300)
  const nodimSharpFile = join(out, 'pond-fishdex-sharp-nodim-d1080-web.png')
  await w.page.screenshot({ path: nodimSharpFile, scale: 'css' })
  const nb = await pixels(nodimBlurFile), ns = await pixels(nodimSharpFile)
  const webNoDimBlur = neighbourMad(nb, WEB_BACKDROP)
  const webNoDimSharp = neighbourMad(ns, WEB_BACKDROP)
  webComparison = { webBlur, webSharp, drop: 1 - webBlur / webSharp, webNoDimBlur, webNoDimSharp, nodimDrop: 1 - webNoDimBlur / webNoDimSharp }
  console.log(`d1080 web pond fishdex backdrop (dimmed scrim): sharp ${webSharp.toFixed(3)}, CSS blur(2px) ${webBlur.toFixed(3)} (${pct(webSharp, webBlur)} lower), frame difference ${diff.mean.toFixed(3)}`)
  console.log(`d1080 web pond fishdex backdrop (no dim): sharp ${webNoDimSharp.toFixed(3)}, CSS blur(2px) ${webNoDimBlur.toFixed(3)} (${pct(webNoDimSharp, webNoDimBlur)} lower)`)
  check(webNoDimBlur < webNoDimSharp * 0.95, `web: the pond panel's CSS backdrop-filter lowers MAD (${pct(webNoDimSharp, webNoDimBlur)} lower, no dim)`)
  // What sigma does the browser's blur(2px) actually act like? Sweep a Gaussian over the sharp frame.
  let best = null
  for (const sigma of [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]) {
    const b = await sharp(nodimSharpFile).blur(sigma).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const m = neighbourMad({ data: b.data, w: b.info.width, h: b.info.height, c: b.info.channels }, WEB_BACKDROP)
    const d = Math.abs(m - webNoDimBlur)
    if (!best || d < best.d) best = { sigma, mad: m, d }
  }
  console.log(`web: CSS blur(2px) on the pond backdrop is closest to a Gaussian sigma ${best.sigma} (MAD ${best.mad.toFixed(3)}); the Defold d1080 probe reports sigma=1.00`)
  check(best.sigma >= 0.75 && best.sigma <= 1.25, `web: the 2px CSS backdrop reads as sigma ~1 (best sigma ${best.sigma})`)
  await w.ctx.close()
} catch (e) {
  check(false, `web pond panel comparison: ${e.message}`)
}

// --- the pond's panels (A2-8/P2-17): Blur on under a panel's scrim at 1920x1080, a no-op on phones,
// off again when the panel closes, and off when the pond is left with a panel still up (final()). The
// web blurs .pond-room-panel-scrim 2 px and the rules sign's scrim 3 px. Against the dev server.
{
  const { open: openLive } = await import('./verify-lib.mjs')
  const { pondOn } = await import('./replay/pond-lib-a3.mjs')
  const { launch } = await import('./verify-lib.mjs')
  const b = await launch()
  const tm = (P) => P.lines.map(([, t]) => t)
  const waitFor = async (P, re, ms = 20000, from = 0) => {
    for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
      const m = tm(P).slice(from).map((t) => re.exec(t)).find(Boolean)
      if (m) return m
    }
    return null
  }
  const renderSince = (P, from) => tm(P).slice(from).filter((t) => t.startsWith('TM_RENDER')).length
  for (const vp of ['d1080', 'se', 'ph']) {
    try {
      const desk = vp === 'd1080'
      const P = await openLive(b, 'defold', vp, { bundle: root, settle: 100 })
      await pondOn(P)
      await P.page.reload()
      await waitFor(P, /TM_HUD rect gear/, 60000)
      await P.page.evaluate(() => { window.__tmRoom = 'pond' })
      check(!!(await waitFor(P, /TM_POND loaded/, 60000)), `${vp} pond: the pond loads`)
      await P.page.waitForTimeout(2000)
      let from = P.lines.length
      await P.page.evaluate(() => { window.__tmPond = 'open fishmonger' })
      const on = await waitFor(P, /^TM_PANEL blur (\S+)(?: (\d+))? (true|false) chrome=(true|false)/, 15000, from)
      check(!!on && on[1] === 'pond-panel' && on[2] === '2' && on[3] === String(desk),
        `${vp} pond: the bait shop's scrim ${desk ? 'blurs 2 px' : 'does not blur (phone)'}`, on ? on[0] : 'no TM_PANEL blur')
      // P2-17: .pond-room-panel-scrim (z 70) backdrop-filters ScreenChrome (z 30) too, so the chrome must
      // go into the blurred target, not stay sharp on top.
      check(!!on && on[4] === String(desk),
        `${vp} pond: the HUD and chat ${desk ? 'are drawn into the blurred target' : 'stay crisp (phone no-op)'}`,
        on ? on[0] : 'no TM_PANEL blur')
      await P.page.waitForTimeout(2600)
      const drawn = renderSince(P, from)
      check(desk ? drawn > 0 : drawn === 0, `${vp} pond: the blur pass ${desk ? 'runs' : 'never runs'} under the panel`, `${drawn} TM_RENDER lines`)
      const chromeLines = tm(P).slice(from).filter((t) => /^TM_RENDER .* chrome=stencil$/.test(t))
      check(desk ? chromeLines.length > 0 : chromeLines.length === 0,
        `${vp} pond: the chrome ${desk ? 'goes through the blur target' : 'never reaches the render path'}`,
        chromeLines[0] ?? `${chromeLines.length} chrome render lines`)
      await P.shot('pond-shop-blur')
      from = P.lines.length
      await P.page.evaluate(() => { window.__tmPanel = 'close' })
      const off = await waitFor(P, /^TM_PANEL blur off (true|false) chrome=(true|false)/, 8000, from)
      check(!!off && off[1] === 'false' && off[2] === 'false',
        `${vp} pond: closing the panel switches the blur and the chrome pass off`, off ? off[0] : 'no TM_PANEL blur off')
      await P.page.waitForTimeout(1500)
      const after = P.lines.length
      await P.page.waitForTimeout(2200)
      check(renderSince(P, after) === 0, `${vp} pond: no blur pass after the panel closed`, `${renderSince(P, after)} TM_RENDER lines`)
      // The rules sign: 3 px, as .pond-room-panel.is-rules.
      from = P.lines.length
      await P.page.evaluate(() => { window.__tmPond = 'open bounties' })
      const rules = await waitFor(P, /^TM_PANEL blur (\S+)(?: (\d+))? (true|false) chrome=(true|false)/, 15000, from)
      check(!!rules && rules[1] === 'pond-rules' && rules[2] === '3' && rules[3] === String(desk)
        && rules[4] === String(desk),
        `${vp} pond: the rules sign's scrim ${desk ? 'blurs 3 px with the chrome' : 'does not blur (phone)'}`, rules ? rules[0] : 'no TM_PANEL blur')
      // Leaving the pond with the panel still up: the hall must not stay blurred.
      from = P.lines.length
      await P.page.evaluate(() => { window.__tmRoom = 'hall' })
      check(!!(await waitFor(P, /^TM_ROOM enter hall/, 30000, from)), `${vp} pond: the hall loads with the panel left up`)
      await P.page.waitForTimeout(2500)
      const inHall = P.lines.length
      await P.page.evaluate(() => { window.__tmHook = 'blur?' })
      const left = await waitFor(P, /^TM_BLUR active (\S+)/, 8000, inHall)
      await P.page.waitForTimeout(2200)
      check(!!left && left[1] === 'none' && renderSince(P, inHall) === 0, `${vp} pond: leaving with a panel up leaves no blur behind`,
        `${left ? left[0] : 'no TM_BLUR active'}; ${renderSince(P, inHall)} TM_RENDER lines in the hall`)
      await P.ctx.close()
    } catch (e) {
      check(false, `${vp} pond panel run: ${e.message}`)
    }
  }
  await b.close()
}

if (webComparison) {
  console.log(`comparison: web pond panel drop ${(webComparison.drop * 100).toFixed(1)}% (dimmed) / ${(webComparison.nodimDrop * 100).toFixed(1)}% (no dim); the Defold hall is measured above at the same 1920x1080.`)
}

await browser.close()
server.close()
console.log(passed ? `ok: screenshots and metrics in ${out}` : 'FAILED')
if (!passed) process.exit(1)
