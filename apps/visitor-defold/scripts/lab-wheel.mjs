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
  return { side: 'defold', vp, page, ctx, errors, rect, log, state, cam: () => Promise.resolve(state.cam) }
}

// Move the pointer over the canvas centre, send the wheel events, then wait for the glide to settle.
async function wheel(P, events, delta) {
  await P.page.mouse.move(P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h / 2)
  const before = await P.cam()
  for (let i = 0; i < events; i++) {
    await P.page.mouse.wheel(0, delta)
    await P.page.waitForTimeout(12)
  }
  await P.page.waitForTimeout(P.side === 'web' ? 1800 : 2500)
  const after = await P.cam()
  return { before, after, moved: after - before }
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
    const w = await wheel(web, c.events, c.delta)
    const d = await wheel(defold, c.events, c.delta)
    const allowed = Math.max(0.02, Math.abs(w.moved) * TOLERANCE)
    const diff = Math.abs(d.moved - w.moved)
    const ratio = Math.abs(w.moved) > 1e-6 ? d.moved / w.moved : NaN
    rows.push({ vp, c, w, d, diff, allowed, ratio })
    check(diff <= allowed, `${vp} ${c.name}`,
      `web ${w.moved.toFixed(3)} (${w.before.toFixed(2)} -> ${w.after.toFixed(2)}), ` +
      `Defold ${d.moved.toFixed(3)} (${d.before.toFixed(2)} -> ${d.after.toFixed(2)}), ` +
      `ratio ${Number.isFinite(ratio) ? ratio.toFixed(3) : 'n/a'}x, diff ${diff.toFixed(3)} > ${allowed.toFixed(3)}`)
  }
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
