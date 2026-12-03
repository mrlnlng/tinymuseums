// Wheel and trackpad parity lab (D2-5, H2-25), beside the web at the three audit shapes:
//   1920x1080 DPR 1 (mouse), 375x667 DPR 2 (touch), 390x844 DPR 3 (touch).
// It sends the same wheel input to both players and compares how far the hall camera moved:
//   ten 100 px notches (the audit's matched case: a mouse wheel notch in pixel mode),
//   25 x 4 px events (a trackpad's small deltas), and
//   ten 600 px flicks (the audit's large-delta case).
// Repeated events rather than one: Defold's HTML5 loop samples input once a frame and drops many
// single wheel events (the separate D2-2/H2-23 defect), which would otherwise hide this one.
// The web adds `deltaY * worldPerPixel * wheelFactor` per event; Defold's wheel action carries no
// delta, so the two only agree when every event happens to be a 100 px notch. Fails above 15%.
// Review 6 adds a sideways swipe and diagonal pairs (the web picks the axis per event), a pinch
// (ctrl+wheel) prevented like the web's, wheel turned in a member room not moving the hall once back,
// and the pond's fishdex scrolling on vertical wheel only.
// Usage: node scripts/lab-wheel.mjs [bundle-dir] [out-dir]
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { VP } from './verify-lib.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-wheel')
const WEB = 'http://localhost:3000'
const TOLERANCE = 0.15
const CASES = [
  { name: 'ten 100 px notches', events: 10, delta: 100 },
  { name: '25 x 4 px trackpad', events: 25, delta: 4 },
  { name: 'ten 600 px flicks', events: 10, delta: 600 },
  // R6-6: a sideways trackpad swipe (deltaX only) walks the hall like the web.
  { name: 'ten 100 px sideways', events: 10, delta: 0, dx: 100 },
  // R6-6: the web picks the larger axis per event. Each pair is sent back to back so both land in one
  // engine frame: a sideways step then a smaller upward one is +100 - 90 on the web, not the frame's
  // larger total axis (+100).
  { name: 'ten diagonal pairs', events: 10, pair: [[100, 0], [0, -90]] },
]
const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm',
  '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg',
  '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml',
}

if (!existsSync(join(bundle, 'index.html'))) {
  console.error(`no hooks bundle at ${bundle}; build it with SETTINGS=bench/defold/test-hooks.settings VARIANT=debug bash scripts/build.sh html5 dist/html5-hooks`)
  process.exit(2)
}
await mkdir(out, { recursive: true })

// An aborted API fetch as a page/context goes away is not a failure; anything else is fatal.
let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|Target page, context or browser has been closed/.test(String(e && e.message || e))) return
  console.error(e)
  fatal = true
})

// The bundle under /__defold/ on the same origin as the web player, so the page's relative API and
// art URLs go through the usual /__defold/api route to the dev server (scripts/verify-lib.mjs does
// the same, but points at another worktree's bundle; this lab must test the one just built).
async function routeDefold(ctx, log) {
  await ctx.route('**/__defold/**', async (route) => {
    const u = new URL(route.request().url())
    let path = decodeURIComponent(u.pathname.replace(/^\/__defold/, ''))
    if (path.startsWith('/api/')) { log.push(route.request().method() + ' ' + path); return route.continue({ url: WEB + path + u.search }) }
    if (path === '/' || path === '') path = '/index.html'
    let file = join(bundle, normalize(path))
    if (path.startsWith('/pieces/')) {
      file = [
        join(app, 'assets/pieces', path.slice(8)),
        join(app, 'out/fixture-media/pieces', path.slice(8)),
      ].find((f) => existsSync(f))
    }
    if (!file) return route.fulfill({ status: 404, body: '' })
    try {
      return route.fulfill({ status: 200, contentType: types[extname(path)] ?? 'application/octet-stream', body: await readFile(file) })
    } catch {
      return route.fulfill({ status: 404, body: '' })
    }
  })
}

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'],
})

async function waitFor(fn, ms, step = 150) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await new Promise((r) => setTimeout(r, step))
  }
  return null
}

async function canvasRect(page) {
  return page.evaluate(() => {
    const r = document.querySelector('canvas')?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  })
}

async function openWeb(vp) {
  const ctx = await browser.newContext({ ...VP[vp] })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(WEB + '/museum', { waitUntil: 'domcontentloaded', timeout: 120000 })
  const ready = await waitFor(() => page.evaluate(() => window.__tmPerf?.snapshot?.().room === 'hall'), 60000)
  if (!ready) throw new Error(`${vp} web hall did not load`)
  await page.waitForTimeout(1500)
  const rect = await canvasRect(page)
  if (!rect) throw new Error(`${vp} web canvas missing`)
  const cam = () => page.evaluate(() => window.__tmPerf?.snapshot?.().cameraX)
  return { side: 'web', vp, page, ctx, errors, rect, cam }
}

async function openDefold(vp) {
  const ctx = await browser.newContext({ ...VP[vp] })
  const log = []
  await routeDefold(ctx, log)
  const page = await ctx.newPage()
  const lines = []
  const errors = []
  const state = { cam: null }
  page.on('console', (m) => {
    const t = m.text().trim()
    lines.push(t)
    const c = /TM_STATS .* camera=(-?[\d.]+)/.exec(t)
    if (c) state.cam = Number(c[1])
    if (m.type() === 'error' && !/status of (401|404|429)|ERROR:RESOURCE|CORS|ERR_FAILED|Failed to load resource/.test(t)) errors.push(t)
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(WEB + '/__defold/?tm=1', { waitUntil: 'domcontentloaded', timeout: 120000 })
  const ready = await waitFor(() => Promise.resolve(state.cam !== null), 60000)
  if (!ready) throw new Error(`${vp} Defold hall did not report TM_STATS`)
  await page.waitForTimeout(1500)
  const rect = await canvasRect(page)
  if (!rect) throw new Error(`${vp} Defold canvas missing`)
  return { side: 'defold', vp, page, ctx, errors, rect, log, state, lines, cam: () => Promise.resolve(state.cam) }
}

// Move the pointer over the canvas centre, send the wheel events, then wait for the glide to settle.
async function wheel(P, events, delta, dx = 0, pair = null) {
  await P.page.mouse.move(P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h / 2)
  const before = await P.cam()
  for (let i = 0; i < events; i++) {
    if (pair) {
      await P.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))
      await Promise.all(pair.map(([x, y]) => P.page.mouse.wheel(x, y)))
    } else await P.page.mouse.wheel(dx, delta)
    await P.page.waitForTimeout(12)
  }
  await P.page.waitForTimeout(P.side === 'web' ? 1800 : 2500)
  const after = await P.cam()
  return { before, after, moved: after - before }
}

// The Defold page's TM_ lines from index `from` on that match `re`, waiting up to `ms`.
async function line(P, from, re, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    for (let i = from; i < P.lines.length; i++) if (re.test(P.lines[i])) return P.lines[i]
    await P.page.waitForTimeout(100)
  }
  return null
}
// The camera from the first TM_STATS line after index `from`.
async function camAfter(P, from, ms = 8000) {
  const l = await line(P, from, /TM_STATS .* camera=(-?[\d.]+)/, ms)
  return l ? Number(/camera=(-?[\d.]+)/.exec(l)[1]) : null
}

// Room trips, the pond panel and the pinch zoom (review 6: R6-3, R6-7, R6-9).
async function extras(web, defold) {
  const vp = defold.vp
  const P = defold
  const centre = () => P.page.mouse.move(P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h / 2)

  // R6-9: a pinch (ctrl+wheel) over the canvas: the web's wheel handler calls preventDefault, so the
  // browser neither zooms the page nor scrolls it. Recorded by a bubbling listener after the page's own.
  for (const S of [web, defold]) {
    await S.page.evaluate(() => { window.__labPrevented = []; window.addEventListener('wheel', (e) => window.__labPrevented.push(e.defaultPrevented), { passive: true }) })
    await S.page.mouse.move(S.rect.x + S.rect.w / 2, S.rect.y + S.rect.h / 2)
    await S.page.keyboard.down('Control')
    await S.page.mouse.wheel(0, -40)
    await S.page.keyboard.up('Control')
    await S.page.waitForTimeout(400)
  }
  const wp = await web.page.evaluate(() => window.__labPrevented)
  const dp = await defold.page.evaluate(() => window.__labPrevented)
  // Both sides must have seen the wheel (review 7 L5): an empty web list would pass every() vacuously.
  check(wp.length > 0 && dp.length > 0 && dp.every(Boolean) && wp.every(Boolean),
    `${vp} a ctrl+wheel pinch over the canvas is prevented like the web`, `web=${JSON.stringify(wp)} Defold=${JSON.stringify(dp)}`)
  await P.page.waitForTimeout(2500)

  // R6-3: wheel turned in a member room (which reads no wheel) must not move the hall once back. The
  // same trip twice, once without and once with ten 600 px flicks in the room; the hall must open on the
  // same camera both times. The test-hook drive is the Session.enter a door posts.
  // What the hall would read on its first frame: the accumulator as the controller announces the hall
  // (rooms.script's TM_ROOM enter probe is a synchronous console.log, wrapped here to look at it).
  await P.page.evaluate(() => {
    if (window.__labLogWrapped) return
    window.__labLogWrapped = true
    const log = console.log
    console.log = function (...a) {
      if (typeof a[0] === 'string' && a[0].startsWith('TM_ROOM enter hall')) {
        window.__labWheelAtHall = Math.abs(window.__tmWheel || 0) + Math.abs(window.__tmWheelX || 0) + Math.abs(window.__tmWheelY || 0)
      }
      return log.apply(this, a)
    }
  })
  const trip = async (flicks) => {
    let from = P.lines.length
    await P.page.evaluate(() => { window.__tmRoom = 'personal'; window.__labWheelAtHall = null })
    const inRoom = await line(P, from, /^TM_ROOM enter personal/, 20000)
    await P.page.waitForTimeout(1500)
    if (flicks) {
      await centre()
      for (let i = 0; i < flicks; i++) { await P.page.mouse.wheel(0, 600); await P.page.waitForTimeout(12) }
      await P.page.waitForTimeout(300)
    }
    from = P.lines.length
    await P.page.evaluate(() => { window.__tmRoom = 'enter' })
    const back = await line(P, from, /^TM_ROOM enter hall/, 20000)
    await P.page.waitForTimeout(4500)
    // Every camera the hall reported once a second since it was entered, and the last one.
    const cams = P.lines.slice(from).map((t) => /TM_STATS .* camera=(-?[\d.]+)/.exec(t)).filter(Boolean).map((m) => Number(m[1]))
    const cam = cams.length ? cams[cams.length - 1] : null
    const spread = cams.length ? Math.max(...cams.map((c) => Math.abs(c - cam))) : null
    const pending = await P.page.evaluate(() => window.__labWheelAtHall)
    return { inRoom: !!inRoom, back: !!back, cam, cams, spread, pending }
  }
  const plain = await trip(0)
  const flicked = await trip(10)
  console.log(`     ${vp} member-room trip: cameras without wheel ${plain.cams.join(' ')}; with ten flicks ${flicked.cams.join(' ')}`)
  const ok = plain.inRoom && plain.back && flicked.inRoom && flicked.back && plain.cam !== null && flicked.cam !== null
  check(ok && flicked.pending === 0 && Math.abs(flicked.cam - plain.cam) <= 0.05 && flicked.spread <= plain.spread + 0.05,
    `${vp} wheel in a member room then back to the hall: no jump`,
    `room ${plain.inRoom}/${flicked.inRoom} back ${plain.back}/${flicked.back} wheel waiting for the hall ${flicked.pending} px; ` +
    `final camera ${plain.cam} vs ${flicked.cam}; largest swing ${plain.spread} vs ${flicked.spread}`)

  // R6-7: the pond's panels are the web's native vertical scroller, which ignores deltaX. Sideways
  // wheel must not scroll Marlow's shop (a scrolled list; the fishdex is a paged card with no
  // scroller); a vertical one (the control) must.
  let from = P.lines.length
  await P.page.evaluate(() => { window.__tmRoom = 'pond' })
  const pond = await line(P, from, /^TM_POND ready/, 25000)
  await P.page.waitForTimeout(2500)
  from = P.lines.length
  await P.page.evaluate(() => { window.__tmPond = 'open fishmonger' })
  const shown = await line(P, from, /^TM_PANEL show fishmonger/, 8000)
  await P.page.waitForTimeout(1500)
  await centre()
  from = P.lines.length
  for (let i = 0; i < 10; i++) { await P.page.mouse.wheel(100, 0); await P.page.waitForTimeout(12) }
  await P.page.waitForTimeout(600)
  const sideways = P.lines.slice(from).filter((t) => /^TM_PANEL scroll /.test(t))
  const sideScroll = sideways.length ? Number(sideways[sideways.length - 1].split(' ')[2]) : 0
  from = P.lines.length
  for (let i = 0; i < 10; i++) { await P.page.mouse.wheel(0, 100); await P.page.waitForTimeout(12) }
  await P.page.waitForTimeout(600)
  const down = P.lines.slice(from).filter((t) => /^TM_PANEL scroll /.test(t))
  const downScroll = down.length ? Number(down[down.length - 1].split(' ')[2]) : 0
  check(!!pond && !!shown && sideScroll === 0 && downScroll > 0,
    `${vp} a pond panel scrolls on vertical wheel only`,
    `pond=${!!pond} panel=${!!shown} sideways scroll=${sideScroll} (${sideways.length} lines) vertical scroll=${downScroll} (${down.length} lines)`)
}

const failures = []
let checks = 0
function check(ok, what, detail = '') {
  checks++
  if (ok) console.log('PASS ' + what)
  else {
    console.log('FAIL ' + what + (detail ? ' — ' + detail : ''))
    failures.push(what + (detail ? ' — ' + detail : ''))
  }
}

console.log(`bundle ${bundle}`)
console.log(`tolerance ${Math.round(TOLERANCE * 100)}% of the web distance\n`)
const rows = []
for (const vp of SIZES) {
  let web, defold
  try {
    web = await openWeb(vp)
    defold = await openDefold(vp)
  } catch (e) {
    console.error(`${vp}: ${e.message}`)
    fatal = true
    continue
  }
  for (const c of CASES) {
    const w = await wheel(web, c.events, c.delta, c.dx, c.pair)
    const d = await wheel(defold, c.events, c.delta, c.dx, c.pair)
    const allowed = Math.max(0.02, Math.abs(w.moved) * TOLERANCE)
    const diff = Math.abs(d.moved - w.moved)
    const ratio = Math.abs(w.moved) > 1e-6 ? d.moved / w.moved : NaN
    rows.push({ vp, c, w, d, diff, allowed, ratio })
    check(diff <= allowed, `${vp} ${c.name}`,
      `web ${w.moved.toFixed(3)} (${w.before.toFixed(2)} -> ${w.after.toFixed(2)}), ` +
      `Defold ${d.moved.toFixed(3)} (${d.before.toFixed(2)} -> ${d.after.toFixed(2)}), ` +
      `ratio ${Number.isFinite(ratio) ? ratio.toFixed(3) : 'n/a'}x, diff ${diff.toFixed(3)} > ${allowed.toFixed(3)}`)
  }
  try { await extras(web, defold) } catch (e) { check(false, `${vp} extra wheel checks completed`, String(e && e.stack || e)) }
  // Leave the reason a failing Defold build cannot pass on the record, not just the numbers.
  if (defold.errors.length) console.log(`     ${vp} Defold errors: ${defold.errors.slice(0, 3).join(' | ')}`)
  if (defold.log.length) console.log(`     ${vp} Defold API log entries: ${defold.log.length}`)
  await web.ctx.close()
  await defold.ctx.close()
}

console.log('\nviewport  case                web      Defold   ratio')
for (const r of rows) {
  console.log(`${r.vp.padEnd(8)}  ${r.c.name.padEnd(18)}  ${r.w.moved.toFixed(3).padStart(7)}  ${r.d.moved.toFixed(3).padStart(7)}  ${(Number.isFinite(r.ratio) ? r.ratio.toFixed(2) + 'x' : 'n/a').padStart(6)}`)
}
await browser.close()
if (fatal) failures.push('harness error')
console.log(`\n${checks - (failures.length - (fatal ? 1 : 0))}/${checks} cases within ${Math.round(TOLERANCE * 100)}%`)
if (failures.length) {
  console.log(`${failures.length} failure(s)`)
  process.exit(1)
}
console.log('ok')
