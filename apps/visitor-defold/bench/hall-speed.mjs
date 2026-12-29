// Speed of the hall in one built HTML5 bundle, with the labs' fixture API (guest, presence off) on this PC.
// Run the same file, unchanged, against the old and the new build:
//   node bench/hall-speed.mjs <build folder holding index.html> <WIDTHxHEIGHT> [runs=3]
// Under 900 px wide is a touch phone at DPR 3, otherwise a mouse desktop at DPR 1. Chromium with SwiftShader
// (software rendering): the numbers compare builds on one machine and say nothing about a phone.
// GZIP=1 also adds up the compressed size (slow). TM_GPU=1 uses the graphics card (on WSL: GALLIUM_DRIVER=d3d12, /usr/lib/wsl/lib on LD_LIBRARY_PATH).
// The visitor has already had the guide's welcome, so the hall is walkable as soon as it shows. Markers, all in
// a release build: the page's #tm-boot curtain leaving, TM_CURTAIN open (when drawn), window.__tmWalkable,
// TM_RIG ready, TM_ART.
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { serve } from '../scripts/staged-server.mjs'
import { artistPieces, bootstrap, guestNotes, hallPage } from '../scripts/fixture-hall.mjs'

const [dir, size, runsArg = '3'] = process.argv.slice(2)
const [width, height] = (size ?? '').split('x').map(Number)
if (!dir || !width || !height) { console.error('usage: node bench/hall-speed.mjs <build folder> <WIDTHxHEIGHT> [runs]'); process.exit(2) }
const bundle = resolve(dir), app = fileURLToPath(new URL('..', import.meta.url)), phone = width < 900

const files = readdirSync(bundle, { recursive: true }).map((f) => join(bundle, f)).filter((f) => statSync(f).isFile())
const build = { files: files.length, bytes: 0, gzip_bytes: 0 }
for (const f of files) { const d = readFileSync(f); build.bytes += d.length; if (process.env.GZIP) build.gzip_bytes += gzipSync(d, { level: 6 }).length }

// A copy of the bundle with the fixture's paintings beside it, where the page asks for them.
const live = mkdtempSync(join(tmpdir(), 'hall-speed-'))
cpSync(bundle, live, { recursive: true })
for (const d of ['assets/pieces', 'out/fixture-media/pieces']) if (existsSync(join(app, d))) cpSync(join(app, d), join(live, 'pieces'), { recursive: true, force: false })
const site = await serve(live)
site.api = async (path, req) => {
  if (path === '/api/bootstrap') return [200, JSON.parse(bootstrap())]
  if (path === '/api/me') return [200, { member: null }]
  if (path === '/api/guestboard') return [200, guestNotes()]
  if (path === '/api/hall') return [200, JSON.parse(hallPage(req.url))]
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) return [200, JSON.parse(artistPieces(artist[1]))]
  return [404, { error: 'off' }]
}

// In the page: marker times (ms from navigation), draw calls, and the time of the last input.
function probes() {
  const tm = window.__bench = { marks: {}, draws: 0, input: 0 }
  const log = console.log.bind(console)
  console.log = (...a) => {
    const t = String(a[0]), mark = (k) => { tm.marks[k] ??= performance.now() }
    if (t.startsWith('TM_CURTAIN open')) mark('curtain')
    else if (t.startsWith('TM_RIG ready')) mark('rig')
    else if (/^TM_ART piece-/.test(t)) mark('art')
    log(...a)
  }
  sessionStorage.setItem('tiny-museum:peanut-welcome', '1')
  localStorage.setItem('tm.account.nudge', '1')
  let boot
  const poll = () => {
    if (document.getElementById('tm-boot')) boot = true
    else if (boot) tm.marks.boot ??= performance.now()
    if (window.__tmWalkable === true) tm.marks.walkable ??= performance.now()
    if (!tm.marks.boot || !tm.marks.walkable) requestAnimationFrame(poll)
  }
  requestAnimationFrame(poll)
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const f = C?.prototype[k]
    if (f) C.prototype[k] = function (...a) { tm.draws++; return f.apply(this, a) }
  }
  for (const e of ['keydown', 'pointerup', 'touchend']) addEventListener(e, () => { tm.input ||= performance.now() }, true)
}

// Frame intervals and draw calls over `ms`, read on the page's own animation frames.
const sample = (page, ms) => page.evaluate((ms) => new Promise((done) => {
  const gaps = [], draws = []
  let start, last, seen
  const step = (t) => {
    if (start === undefined) start = t
    else { gaps.push(t - last); draws.push(window.__bench.draws - seen) }
    last = t; seen = window.__bench.draws
    if (t - start < ms) return requestAnimationFrame(step)
    const q = (v, p) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))]
    done({ fps: gaps.length * 1000 / (t - start), median_ms: q(gaps, 0.5), p95_ms: q(gaps, 0.95), draws: q(draws, 0.5) })
  }
  requestAnimationFrame(step)
}), ms)

// First movement is read off the screen, so it needs no hook from the game: the share of pixels of a small copy
// of the canvas that differ from the frame at the start. The threshold is 1.5 x what 2 s of standing shows.
const watch = (page, { ms, limit }) => page.evaluate(({ ms, limit }) => new Promise((done) => {
  const canvas = document.querySelector('canvas')
  const c = document.createElement('canvas'), w = c.width = 160, h = c.height = Math.round(160 * canvas.height / canvas.width)
  const g = c.getContext('2d', { willReadFrequently: true })
  let first, most = 0
  const start = performance.now()
  const step = () => {
    g.drawImage(canvas, 0, 0, w, h)
    const d = g.getImageData(0, 0, w, h).data
    let n = 0
    if (!first) first = d
    else for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - first[i]) + Math.abs(d[i + 1] - first[i + 1]) + Math.abs(d[i + 2] - first[i + 2]) > 60) n++
    const share = n / (w * h)
    most = Math.max(most, share)
    const t = performance.now()
    if (limit !== null && window.__bench.input && share > limit) return done({ delay_ms: t - window.__bench.input, most })
    if (t - start < ms) requestAnimationFrame(step); else done({ delay_ms: null, most })
  }
  requestAnimationFrame(step)
}), { ms, limit })

async function delay(page, send) {
  await page.waitForTimeout(2500)
  const idle = await watch(page, { ms: 2000, limit: null })
  await page.evaluate(() => { window.__bench.input = 0 })
  const seen = watch(page, { ms: 8000, limit: idle.most * 1.5 + 0.003 })
  await page.waitForTimeout(100)
  const release = await send()
  const { delay_ms } = await seen
  await release?.()
  return { delay_ms: idle.most < 0.05 ? delay_ms : null, idle_share: idle.most }
}

async function run() {
  const load = loadavg()[0]
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] })
  try {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 3 : 1, hasTouch: phone, isMobile: phone })
    await ctx.addInitScript(probes)
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    let requests = 0, bytes = 0
    cdp.on('Network.requestWillBeSent', (e) => { if (e.request.url.startsWith('http')) requests++ })
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength })
    await page.goto(site.base + '/museum', { waitUntil: 'commit' })
    await page.waitForFunction(() => window.__bench.marks.boot && window.__bench.marks.walkable && window.__bench.marks.rig, null, { timeout: 180000, polling: 50 })
    const at_entry = { bytes, requests }
    await page.waitForFunction(() => window.__bench.marks.art, null, { timeout: 30000 }).catch(() => {})
    const m = await page.evaluate(() => window.__bench.marks)
    const shown = Math.max(m.boot, m.curtain ?? 0)
    // Today's hall asks a sideways phone to turn upright first; keep playing sideways, as a visitor who stays would.
    const turn = page.getByText('Keep playing sideways')
    const turn_prompt = await turn.isVisible()
    if (turn_prompt) await turn.click()
    await page.waitForTimeout(5000)
    const standing = await sample(page, 10000)
    // Input delays first, at the entrance: further along, a greeter's dialog can take the keys.
    const key = await delay(page, async () => { await page.keyboard.down('ArrowRight'); return () => page.keyboard.up('ArrowRight') })
    // The floor below everyone's feet, so the tap lands on nobody.
    const [x, y] = [width * 0.15, height * (height > width ? 0.7 : 0.92)] // upright: above the thumb area
    const tap = await delay(page, async () => { if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y) })
    await page.waitForTimeout(3000)
    await page.keyboard.down('ArrowRight')
    const walking = await sample(page, 10000)
    await page.keyboard.up('ArrowRight')
    const memory = await page.evaluate(() => ({ js_heap_mb: performance.memory.usedJSHeapSize / 1e6, wasm_mb: window.Module?.HEAP8 ? window.Module.HEAP8.length / 1e6 : null }))
    return {
      load, turn_prompt: Number(turn_prompt), playable_ms: Math.max(shown, m.walkable, m.rig), avatar_ms: Math.max(shown, m.rig), painting_ms: m.art ? Math.max(shown, m.art) : null,
      entry_bytes: at_entry.bytes, entry_requests: at_entry.requests,
      stand_fps: standing.fps, stand_median_ms: standing.median_ms, stand_p95_ms: standing.p95_ms, stand_draws: standing.draws,
      walk_fps: walking.fps, walk_median_ms: walking.median_ms, walk_p95_ms: walking.p95_ms, walk_draws: walking.draws,
      key_ms: key.delay_ms, key_idle_share: key.idle_share, tap_ms: tap.delay_ms, tap_idle_share: tap.idle_share, ...memory,
    }
  } finally { await browser.close() }
}

console.log(`build ${bundle}\nsize ${size} runs ${runsArg}\nbuild ${JSON.stringify(build)}`)
const runs = []
try {
  for (let i = 0; i < Number(runsArg); i++) { runs.push(await run()); console.log('run', i + 1, JSON.stringify(runs[i], (_, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)) }
  for (const k of Object.keys(runs[0])) {
    const v = runs.map((r) => r[k]).filter((x) => x !== null).sort((a, b) => a - b)
    const mid = v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : null
    console.log(`${k} median ${mid === null ? 'n/a' : +mid.toFixed(3)} worst ${v.length ? +v[k.endsWith('fps') ? 0 : v.length - 1].toFixed(3) : 'n/a'} (${v.length}/${runs.length})`)
  }
} finally { site.close(); rmSync(live, { recursive: true, force: true }) }
process.exit(0)
