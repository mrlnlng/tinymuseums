// Fair rerun: Defold vs legacy, same method on both.
// Usage: BASE=<legacy url> [BUNDLE=<defold html5 dir>] [OUT=<fresh dir>] node compare2.mjs [runs=5]; then python3 analyze2.py <OUT>
// Visit "A" (unpatched, no capture): 3-swipe walk to the first bay, then the 3 s drag; walking rAF interval, heap.
// Visit "B" (Page.startScreencast): compositor frames with epoch timestamps; ready, swipe latency and "first
// painting shown" are computed offline from the frames (analyze.py). No preserveDrawingBuffer, no in-page readback.
import { chromium } from 'playwright'
import { outDir } from '../out-dir.mjs'
import { hallPage, pieceFile } from '../../scripts/fixture-hall.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize, dirname, resolve } from 'node:path'
const HERE = dirname(new URL(import.meta.url).pathname)
const BASE = process.env.BASE || 'http://127.0.0.1:3457'
// ART_DELAY_MS holds each Defold painting response back that long (legacy media is not delayed).
const ART_DELAY_MS = Number(process.env.ART_DELAY_MS || 0)
const RUNS = Number(process.argv[2] || 5), THROTTLE = 20, VIEW = { width: 390, height: 844 }, DPR = 3
const DEFOLD_DIR = resolve(process.env.BUNDLE || `${HERE}/../../dist/html5/TinyMuseums`)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`); mkdirSync(`${OUT}/frames`, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (p.endsWith('/')) p += 'index.html'
  if (ART_DELAY_MS && p.startsWith('/pieces/')) await new Promise((r) => setTimeout(r, ART_DELAY_MS))
  try {
    if (p === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' }).end(hallPage(req.url) ?? '{}')
    const f = p.startsWith('/pieces/') ? pieceFile(p) : join(DEFOLD_DIR, p), st = await stat(f), etag = `"${st.size}-${Math.floor(st.mtimeMs)}"`
    const h = { 'content-type': MIME[extname(p)] ?? 'application/octet-stream', etag, 'cache-control': 'no-cache', 'last-modified': st.mtime.toUTCString() }
    if (req.headers['if-none-match'] === etag) return res.writeHead(304, h).end()
    res.writeHead(200, { ...h, 'content-length': st.size }).end(await readFile(f))
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const URLS = { defold: `http://127.0.0.1:${server.address().port}/`, legacy: BASE + '/museum' }
const INIT = `(() => {
  performance.setResourceTimingBufferSize(2000)
  const G = window.__g = { gestures: [], frames: [] }
  addEventListener('pointerdown', () => G.gestures.push({ d: Date.now(), m: null, u: null }), true)
  addEventListener('pointermove', () => { const g = G.gestures.at(-1); if (g && g.m === null) g.m = Date.now() }, true)
  addEventListener('pointerup', () => { const g = G.gestures.at(-1); if (g) g.u = Date.now() }, true)
  const tick = (ts) => { G.frames.push(ts); requestAnimationFrame(tick) }; requestAnimationFrame(tick)
})()`
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null }
const cat = (n) => /\/archive\//.test(n) ? 'archive' : /\.js(\?|$)/.test(n) ? 'js' : /\.wasm/.test(n) ? 'wasm' : /\.(avif|webp|png|jpe?g|gif|svg|ktx2)(\?|$)|\/api\/media\//.test(n) ? 'images' : 'other'

async function visit(ctx, target, kind, label) {
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); await cdp.send('Performance.enable')
  const tm = [], errors = [], frames = []
  page.on('console', m => { const t = m.text(); if (t.startsWith('TM_ART')) tm.push([Date.now(), t]) })
  page.on('pageerror', e => errors.push(e.message.slice(0, 120)))
  await page.addInitScript(INIT)
  if (kind === 'B') {
    cdp.on('Page.screencastFrame', e => { frames.push({ ts: e.metadata.timestamp * 1000, data: e.data }); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}) })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, maxWidth: 195, maxHeight: 422, everyNthFrame: 1 })
  }
  const touch = (type, x, y = 520) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const swipe = async () => { await touch('touchStart', 350); await page.waitForTimeout(100); for (let i = 1; i <= 12; i++) { await touch('touchMove', 350 - i * 17); await page.waitForTimeout(16) } await touch('touchMove', 350 - 12 * 17); await page.waitForTimeout(60); await touch('touchEnd'); await page.waitForTimeout(500) }
  await page.goto(URLS[target], { waitUntil: 'commit' })
  if (target === 'legacy') {
    await page.waitForFunction(() => window.__tmPerf?.snapshot().lastOpen && !document.querySelector('.hall-curtain'), null, { timeout: 180000, polling: 100 })
    await page.waitForTimeout(2500)
  } else await page.waitForTimeout(9000)
  const startShot = `${OUT}/${label}-start.png`
  if (kind === 'B') await page.screenshot({ path: startShot })
  await swipe(); await swipe(); await swipe() // first swipe = latency sample; three swipes reach the first bay on both
  await page.waitForTimeout(6000)
  const walkEnd = Date.now()
  const out = { label, target, kind, errors, canvas: null }
  if (kind === 'B') {
    await page.screenshot({ path: `${OUT}/${label}-bay1.png` })
    await cdp.send('Page.stopScreencast')
    const d = await page.evaluate(() => ({ g: __g.gestures, origin: performance.timeOrigin, res: performance.getEntriesByType('resource').map(r => ({ n: r.name.replace(location.origin, ''), end: r.responseEnd, b: r.transferSize })), nav: (({ responseEnd, transferSize }) => ({ end: responseEnd, b: transferSize }))(performance.getEntriesByType('navigation')[0]) }))
    const dir = `${OUT}/frames/${label}`; mkdirSync(dir, { recursive: true })
    const seen = []; let prev = null
    frames.forEach(f => { if (f.data !== prev) { prev = f.data; seen.push(f.ts); writeFileSync(`${dir}/${seen.length - 1}.jpg`, Buffer.from(f.data, 'base64')) } })
    Object.assign(out, { nFramesTotal: frames.length, distinct: seen.length, frameTs: seen, gestures: d.g, origin: d.origin, walkEnd, res: d.res.map(r => ({ n: r.n, endEpoch: d.origin + r.end, b: r.b, cat: cat(r.n) })), nav: { endEpoch: d.origin + d.nav.end, b: d.nav.b }, tm, startShot, bay1Shot: `${OUT}/${label}-bay1.png`, pieceResponseEndEpoch: (d.res.filter(r => /\/pieces\//.test(r.n)).map(r => d.origin + r.end).sort((a, b) => a - b))[0] ?? null })
  } else {
    await page.evaluate(() => { __g.frames = [] })
    await touch('touchStart', 195); await page.waitForTimeout(100)
    const w0 = Date.now(); let sent = 0
    while (Date.now() - w0 < 3000) { await touch('touchMove', 195 + 150 * Math.sin((Date.now() - w0) / 1500 * 2 * Math.PI)); sent++; await page.waitForTimeout(16) }
    await touch('touchEnd')
    const ts = await page.evaluate(() => __g.frames), iv = ts.slice(1).map((t, i) => t - ts[i])
    const heap = await page.evaluate(() => ({ perfMemory: performance.memory ? { used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize } : null, wasmHeap: (typeof Module !== 'undefined' && Module.HEAP8) ? Module.HEAP8.length : null }))
    const pm = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]))
    Object.assign(out, { walkFrames: ts.length, walkP50: pct(iv, .5), walkP95: pct(iv, .95), walkMax: Math.max(...iv), moveEvents: sent, heap, cdpJSHeapUsed: pm.JSHeapUsedSize, cdpJSHeapTotal: pm.JSHeapTotalSize, cdpNodes: pm.Nodes })
  }
  out.canvas = await page.evaluate(() => { const c = document.querySelector('canvas.hall-canvas') || document.querySelector('#canvas'); return c ? [c.width, c.height] : null })
  await page.close(); return out
}

const browser = await chromium.launch({ headless: true, args: ['--enable-precise-memory-info'] })
const all = { env: { chromium: browser.version(), artDelayMs: ART_DELAY_MS, throttle: THROTTLE, viewport: VIEW, dpr: DPR, legacy: BASE, defold: URLS.defold, runs: RUNS }, runs: [] }
const newCtx = () => browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
const save = () => writeFileSync(`${OUT}/raw.json`, JSON.stringify(all, null, 1))
const warm = { defold: await newCtx(), legacy: await newCtx() }
for (const t of ['defold', 'legacy']) await visit(warm[t], t, 'A', `prime-${t}`)
for (let i = 1; i <= RUNS; i++) for (const cond of ['cold', 'warm']) for (const kind of ['A', 'B']) for (const t of ['defold', 'legacy']) {
  const ctx = cond === 'cold' ? await newCtx() : warm[t]
  const r = await visit(ctx, t, kind, `${t}-${cond}-${i}-${kind}`); r.cond = cond; r.run = i
  all.runs.push(r); if (cond === 'cold') await ctx.close()
  console.log(i, cond, kind, t, r.walkP50 ?? r.distinct); save()
}
await browser.close(); server.close(); save()
