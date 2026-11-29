// Legacy (Next.js + three.js) visitor baseline. Usage: BASE=http://127.0.0.1:3457 node bench.mjs [runs=5]
// Writes results/<kind>-<n>.json. Read-only against the app: it only navigates, drags and reads.
import { chromium } from 'playwright'
import { outDir } from '../out-dir.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, normalize, dirname, resolve } from 'node:path'
const HERE = dirname(new URL(import.meta.url).pathname)
const BASE = process.env.BASE || 'http://127.0.0.1:3457'
const DEFOLD_DIR = resolve(process.env.BUNDLE || `${HERE}/../../dist/html5/TinyMuseums`)
const RUNS = Number(process.argv[2] || 5)
const THROTTLE = Number(process.env.THROTTLE || 20)
const ART_DELAY_MS = Number(process.env.ART_DELAY_MS || 0)
const VIEW = { width: 390, height: 844 }, DPR = 3
const BAY1_X = 7.5 // cameraX at which the first painting is fully in view (calibrated from screenshots)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`)

// Injected before any page script: frame sampler registered at rAF AFTER the app's loop, so the canvas
// still holds the frame the app just drew when we read it.
const mkInit = (patch) => `(() => {
  const PATCH = ${patch}
  if (PATCH) { const orig = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return orig.call(this, t, /webgl/.test(t) ? { ...(o || {}), preserveDrawingBuffer: true } : o) } }
  performance.setResourceTimingBufferSize(2000)
  const B = window.__bench = { frames: [], ready: null, pd: null, pm: null, moves: 0, rec: false, prev: null, small: null }
  addEventListener('pointerdown', e => { if (B.pd === null) B.pd = e.timeStamp }, true)
  addEventListener('pointermove', e => { if (B.pm === null && B.pd !== null) B.pm = e.timeStamp; B.moves++ }, true)
  const c2 = document.createElement('canvas'); c2.width = 48; c2.height = 104
  const g = c2.getContext('2d', { willReadFrequently: true })
  function tick(ts) {
    const P = window.__tmPerf, s = P ? P.snapshot() : null
    if (s && s.lastOpen && B.ready === null) B.ready = { t: ts, lastOpenMs: s.lastOpen.ms, tex: s.textures }
    let diff = null
    const cv = document.querySelector('canvas.hall-canvas') || document.querySelector('#canvas')
    if (PATCH && cv) {
      g.drawImage(cv, 0, 0, 48, 104)
      let alpha = 0
      const d = g.getImageData(0, 0, 48, 104).data, cur = new Uint8Array(48 * 104)
      for (let i = 0, j = 0; i < d.length; i += 4, j++) { cur[j] = (d[i] + d[i + 1] + d[i + 2]) / 3; alpha += d[i + 3] }
      const sg = new Array(64).fill(0); for (let y = 0; y < 104; y++) for (let x = 0; x < 48; x++) sg[Math.floor(y / 13) * 8 + Math.floor(x / 6)] += cur[y * 48 + x] / 78
      B.sig = sg; B.alpha = alpha / cur.length
      if (B.prev) { let a = 0; for (let j = 0; j < cur.length; j++) a += Math.abs(cur[j] - B.prev[j]); diff = a / cur.length }
      B.prev = cur
    }
    B.frames.push({ t: ts, cx: s ? s.cameraX : null, tex: s ? s.textures : null, diff, al: B.alpha, sg: PATCH ? B.sig : null }); B.alpha = null
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})()`

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null }
const cat = (n) => /\/archive\//.test(n) || /^\/archive/.test(n) ? 'archive' : /\.js(\?|$)/.test(n) ? 'js' : /\.wasm/.test(n) ? 'wasm' : /\.(avif|webp|png|jpe?g|gif|svg|ktx2)(\?|$)|\/api\/media\//.test(n) ? 'images' : 'other'

async function visit(ctx, label, patch = false) {
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })
  await cdp.send('Network.enable')
  let cdpBytes = 0
  cdp.on('Network.loadingFinished', e => { cdpBytes += e.encodedDataLength })
  const errors = []
  page.on('pageerror', e => errors.push(e.message.slice(0, 120)))
  await page.addInitScript(mkInit(patch))
  const touch = (type, x, y = 520) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const ev = (f, a) => page.evaluate(f, a)
  const wall0 = Date.now()
  await page.goto(BASE + '/museum', { waitUntil: 'commit' })
  await page.waitForFunction(() => window.__bench?.ready, null, { timeout: 180000, polling: 50 })
  const meta = await ev(() => {
    const cv = document.querySelector('canvas.hall-canvas'), gl = cv.getContext('webgl2') || cv.getContext('webgl')
    const x = gl && gl.getExtension('WEBGL_debug_renderer_info')
    return { canvas: [cv.width, cv.height], css: [cv.clientWidth, cv.clientHeight], dpr: devicePixelRatio, glRenderer: x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : null }
  })
  // curtain gone = the visible "ready" (the stage reports ready ~1.15s earlier, then the curtain animates out)
  await page.waitForFunction(() => !document.querySelector('.hall-curtain'), null, { timeout: 60000, polling: 50 })
  const curtainGoneT = await ev(() => performance.now())
  // idle noise floor (consecutive-frame diff with nothing touched)
  await page.waitForTimeout(2500)
  const idleEnd = await ev(() => performance.now())
  if (patch) {
    await page.screenshot({ path: `${OUT}/${label}-start.png` })
    await touch('touchStart', 350); await page.waitForTimeout(100)
    for (let i = 1; i <= 12; i++) { await touch('touchMove', 350 - i * 17); await page.waitForTimeout(16) }
    await touch('touchMove', 350 - 12 * 17); await page.waitForTimeout(60); await touch('touchEnd')
    await page.waitForTimeout(1500)
    const L = await ev(() => ({ frames: __bench.frames, pd: __bench.pd, pm: __bench.pm }))
    await page.close()
    const fr = L.frames, idle = fr.filter(f => f.t > curtainGoneT && f.t < idleEnd && f.diff !== null).map(f => f.diff)
    const thr = Math.max(...idle) * 2 + 0.3
    const am = fr.filter(f => f.t > L.pm), base = fr.filter(f => f.t <= L.pm).slice(-1)[0]
    const px = am.find(f => f.diff !== null && f.diff > thr), cam = am.find(f => Math.abs(f.cx - base.cx) > 1e-4)
    const r = (x) => Math.round(x * 10) / 10
    return { label, mode: 'swipe-latency(preserveDrawingBuffer patched)', firstPointerDownToFirstMoveMs: r(L.pm - L.pd), navToCurtainGoneMs: r(curtainGoneT), startShot: `${OUT}/${label}-start.png`, pixelLatencyFromFirstMoveMs: px ? r(px.t - L.pm) : null, cameraStateLatencyFromFirstMoveMs: cam ? r(cam.t - L.pm) : null, threshold: r(thr), idleNoiseMax: r(Math.max(...idle)), idleFrames: idle.length, framesAfterMoveBeforeChange: px ? am.indexOf(px) : null }
  }
  // walk to bay 1 with slow 200px swipes; the final touchMove repeats the last x to zero the fling
  let swipes = 0
  while ((await ev(() => __tmPerf.snapshot().cameraX)) < BAY1_X && swipes < 12) {
    await touch('touchStart', 350); await page.waitForTimeout(100)
    for (let i = 1; i <= 12; i++) { await touch('touchMove', 350 - i * 17); await page.waitForTimeout(16) }
    await touch('touchMove', 350 - 12 * 17); await page.waitForTimeout(60); await touch('touchEnd'); swipes++
    await page.waitForTimeout(500)
  }
  // wait for the first painting's image to arrive and be uploaded
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /\/api\/media\/pieces\//.test(r.name)), null, { timeout: 60000, polling: 100 }).catch(() => {})
  await page.waitForTimeout(2500)
  const bayShot = `${OUT}/${label}-bay1.png`
  await page.screenshot({ path: bayShot, scale: 'css' })
  const bayEndT = await ev(() => performance.now())
  // 3 s walking drag, sinusoidal so it stays in bounds
  await ev(() => { __bench.walkStart = performance.now() })
  await touch('touchStart', 195); await page.waitForTimeout(100)
  const w0 = Date.now(); let sent = 0
  while (Date.now() - w0 < 3000) { const e = (Date.now() - w0) / 1000; await touch('touchMove', 195 + 150 * Math.sin(e * 2 * Math.PI / 1.5)); sent++ }
  await touch('touchMove', 195); await touch('touchEnd')
  await ev(() => { __bench.walkEnd = performance.now() })
  await page.waitForTimeout(500)
  const d = await ev(() => {
    const B = __bench, res = performance.getEntriesByType('resource').map(r => ({ n: r.name.replace(location.origin, ''), t: r.responseEnd, b: r.transferSize, enc: r.encodedBodySize }))
    const nav = performance.getEntriesByType('navigation')[0]
    return { frames: B.frames, resFull: null, ready: B.ready, pd: B.pd, pm: B.pm, walkStart: B.walkStart, walkEnd: B.walkEnd, res, nav: { t: nav.responseEnd, b: nav.transferSize }, canvasEnd: [document.querySelector('canvas.hall-canvas').width, document.querySelector('canvas.hall-canvas').height], dom: nav.domContentLoadedEventEnd, load: nav.loadEventEnd }
  })
  await page.close()
  // ---- derive
  const bytesTo = (T) => { const o = { js: 0, wasm: 0, archive: 0, images: 0, other: 0 }; o.other += d.nav.t <= T ? d.nav.b : 0; for (const r of d.res) if (r.t <= T) o[cat(r.n)] += r.b; o.total = o.js + o.wasm + o.archive + o.images + o.other; return o }
  const fr = d.frames
  const firstPiece = d.res.filter(r => /\/api\/media\/pieces\//.test(r.n)).sort((a, b) => a.t - b.t)[0]
  const painted = firstPiece ? fr.find(f => f.t >= firstPiece.t && f.cx >= 7.2 && f.tex > d.ready.tex) : null
  const inView = fr.find(f => f.cx >= 7.2)
  // swipe latency: first changed frame after the first pointermove of the first swipe
  const afterMove = d.pm !== null ? fr.filter(f => f.t > d.pm) : []
  const firstCam = afterMove.find(f => Math.abs(f.cx - fr.filter(g => g.t <= d.pm).slice(-1)[0].cx) > 1e-4)
  const walk = fr.filter(f => f.t >= d.walkStart && f.t <= d.walkEnd)
  const iv = walk.slice(1).map((f, i) => f.t - walk[i].t)
  const r1 = (x) => x === null || x === undefined ? null : Math.round(x * 10) / 10
  return {
    label,
    navToReadyMs: r1(d.ready.t), stageOpenMs: r1(d.ready.lastOpenMs), navToCurtainGoneMs: r1(curtainGoneT),
    domContentLoadedMs: r1(d.dom), loadMs: r1(d.load),
    bytesAtReady: bytesTo(d.ready.t), bytesAtCurtainGone: bytesTo(curtainGoneT),
    firstPieceImageResponseEndMs: firstPiece ? r1(firstPiece.t) : null,
    navToBay1InViewMs: inView ? r1(inView.t) : null,
    navToFirstImagePaintedMs: painted ? r1(painted.t) : null,
    firstImagePaintedAfterFirstPointerDownMs: painted ? r1(painted.t - d.pd) : null,
    firstImagePaintedAfterInViewMs: painted && inView ? r1(painted.t - inView.t) : null,
    bytesAtBay1Painted: painted ? bytesTo(painted.t) : null, bytesAtBay1End: bytesTo(bayEndT), bytesEndOfRun: bytesTo(1e12),
    pieceImagesLoaded: d.res.filter(r => /\/api\/media\/pieces\//.test(r.n)).length,
    swipesToBay1: swipes,
    swipeLatencyCameraStateMs: firstCam ? r1(firstCam.t - d.pm) : null,
    walkFrames: walk.length, walkIntervalP50Ms: r1(pct(iv, .5)), walkIntervalP95Ms: r1(pct(iv, .95)), walkIntervalMaxMs: r1(Math.max(...iv)), walkMoveEventsSent: sent,
    cdpTransferTotalBytes: cdpBytes, canvasAtReady: meta.canvas, canvasAtEnd: d.canvasEnd, cssSize: meta.css, dpr: meta.dpr, glRenderer: meta.glRenderer, pageErrors: errors, bay1Screenshot: bayShot,
  }
}


// ---------------- Defold HTML5 ----------------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (p.endsWith('/')) p += 'index.html'
  try {
    // Streamed paintings live outside the bundle, as on the web host (hall.script fetches /pieces/).
    if (p.startsWith('/pieces/') && ART_DELAY_MS) await new Promise((r) => setTimeout(r, ART_DELAY_MS))
    const f = p.startsWith('/pieces/') ? join(HERE, '../../assets', p) : join(DEFOLD_DIR, p), st = await stat(f), etag = `"${st.size}-${Math.floor(st.mtimeMs)}"`
    // Revalidate-every-time static host: ETag + no-cache, so warm visits cost 304 headers, not bodies.
    const h = { 'content-type': MIME[extname(p)] ?? 'application/octet-stream', etag, 'cache-control': 'no-cache', 'last-modified': st.mtime.toUTCString() }
    if (req.headers['if-none-match'] === etag) return res.writeHead(304, h).end()
    res.writeHead(200, { ...h, 'content-length': st.size }).end(await readFile(f))
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const DEFOLD = `http://127.0.0.1:${server.address().port}/`

async function visitDefold(ctx, label, patch) {
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })
  await cdp.send('Network.enable')
  let cdpBytes = 0
  cdp.on('Network.loadingFinished', e => { cdpBytes += e.encodedDataLength })
  const errors = [], logs = []
  page.on('pageerror', e => errors.push(e.message.slice(0, 120)))
  let wall0 = 0
  page.on('console', m => { logs.push([Date.now() - wall0, m.type(), m.text().slice(0, 160)]) })
  await page.addInitScript(mkInit(patch))
  const touch = (type, x, y = 520) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const ev = (f) => page.evaluate(f)
  wall0 = Date.now()
  await page.goto(DEFOLD, { waitUntil: 'commit' })
  let nonblankT = null
  if (patch) {
    await page.waitForFunction(() => __bench.frames.some(f => f.al !== null && f.al > 1), null, { timeout: 180000, polling: 50 })
  } else {
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => /\.wasm/.test(r.name)) && document.readyState === 'complete', null, { timeout: 180000, polling: 100 })
    await page.waitForTimeout(12000) // generous: engine start has no unpatched signal; walking is measured after
  }
  await page.waitForTimeout(patch ? 3500 : 0)
  const idleEnd = await ev(() => performance.now())
  const canvas = await ev(() => { const c = document.querySelector('canvas'); return [c.width, c.height, c.clientWidth, c.clientHeight] })
  let out
  if (patch) {
    const startShot = `${OUT}/${label}-start.png`
    await page.screenshot({ path: startShot })
    await touch('touchStart', 350); await page.waitForTimeout(100)
    for (let i = 1; i <= 12; i++) { await touch('touchMove', 350 - i * 17); await page.waitForTimeout(16) }
    await touch('touchMove', 350 - 12 * 17); await page.waitForTimeout(60); await touch('touchEnd')
    await page.waitForTimeout(1500)
    const D = await ev(() => ({ frames: __bench.frames, pd: __bench.pd, pm: __bench.pm, res: performance.getEntriesByType('resource').map(r => ({ n: r.name.replace(location.origin, ''), t: r.responseEnd, b: r.transferSize })), nav: (({ responseEnd, transferSize, domContentLoadedEventEnd, loadEventEnd }) => ({ t: responseEnd, b: transferSize, dom: domContentLoadedEventEnd, load: loadEventEnd }))(performance.getEntriesByType('navigation')[0]) }))
    const fr = D.frames, r1 = x => x === null || x === undefined ? null : Math.round(x * 10) / 10
    const nb = fr.find(f => f.al !== null && f.al > 1)
    const pre = fr.filter(f => f.t >= nb.t && f.t <= idleEnd && f.sg)
    const fin = pre[pre.length - 1].sg
    const dev = f => Math.max(...f.sg.map((v, i) => Math.abs(v - fin[i])))
    let lastBad = -1; pre.forEach((f, i) => { if (dev(f) > 2) lastBad = i })
    const settled = pre[lastBad + 1]
    const idle = fr.filter(f => f.t > settled.t && f.t < idleEnd && f.diff !== null).map(f => f.diff)
    const thr = Math.max(...idle, 0) * 2 + 0.3
    const am = fr.filter(f => f.t > D.pm), px = am.find(f => f.diff !== null && f.diff > thr)
    const bytesTo = T => { const o = { js: 0, wasm: 0, archive: 0, images: 0, other: 0 }; if (D.nav.t <= T) o.other += D.nav.b; for (const r of D.res) if (r.t <= T) o[cat(r.n)] += r.b; o.total = o.js + o.wasm + o.archive + o.images + o.other; return o }
    out = { label, mode: 'ready+swipe(patched)', firstNonBlankFrameMs: r1(nb.t), firstSettledLookMs: r1(settled.t), engineConsole: logs.filter(l => !/GL Driver|ReadPixels/.test(l[2])).slice(0, 12), domContentLoadedMs: r1(D.nav.dom), loadMs: r1(D.nav.load), bytesAtNonBlank: bytesTo(nb.t), bytesAtSettled: bytesTo(settled.t), bytesEndOfRun: bytesTo(1e12), wasmFiles: D.res.filter(r => /wasm/.test(r.n)).map(r => r.n), firstPointerDownToFirstMoveMs: r1(D.pm - D.pd), pixelLatencyFromFirstMoveMs: px ? r1(px.t - D.pm) : null, framesAfterMoveBeforeChange: px ? am.indexOf(px) : null, threshold: r1(thr), idleNoiseMax: r1(Math.max(...idle, 0)), idleFrames: idle.length, canvas, cdpTransferTotalBytes: cdpBytes, startShot, pageErrors: errors }
  } else {
    await ev(() => { __bench.walkStart = performance.now() })
    await touch('touchStart', 195); await page.waitForTimeout(100)
    const w0 = Date.now(); let sent = 0
    while (Date.now() - w0 < 3000) { const e = (Date.now() - w0) / 1000; await touch('touchMove', 195 + 150 * Math.sin(e * 2 * Math.PI / 1.5)); sent++ }
    await touch('touchMove', 195); await touch('touchEnd')
    await ev(() => { __bench.walkEnd = performance.now() })
    await page.waitForTimeout(500)
    const D = await ev(() => ({ frames: __bench.frames.map(f => f.t), ws: __bench.walkStart, we: __bench.walkEnd, res: performance.getEntriesByType('resource').map(r => ({ n: r.name.replace(location.origin, ''), b: r.transferSize })), nav: performance.getEntriesByType('navigation')[0].transferSize }))
    const walk = D.frames.filter(t => t >= D.ws && t <= D.we), iv = walk.slice(1).map((t, i) => t - walk[i])
    const o = { js: 0, wasm: 0, archive: 0, images: 0, other: D.nav }; for (const r of D.res) o[cat(r.n)] += r.b; o.total = o.js + o.wasm + o.archive + o.images + o.other
    const r1 = x => Math.round(x * 10) / 10
    out = { label, mode: 'walk+bytes(unpatched)', bytesEndOfRun: o, walkFrames: walk.length, walkIntervalP50Ms: r1(pct(iv, .5)), walkIntervalP95Ms: r1(pct(iv, .95)), walkIntervalMaxMs: r1(Math.max(...iv)), walkMoveEventsSent: sent, canvas, cdpTransferTotalBytes: cdpBytes, pageErrors: errors }
  }
  await page.close()
  return out
}

const browser = await chromium.launch({ headless: true })
const all = { env: { legacyBase: BASE, defoldUrl: DEFOLD, throttle: THROTTLE, viewport: VIEW, dpr: DPR, chromium: browser.version(), defoldCache: 'ETag + no-cache (revalidate)' }, legacy: { cold: [], warm: [], latency: [] }, defold: { cold: { A: [], B: [] }, warm: { A: [], B: [] } } }
const newCtx = () => browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
const save = () => writeFileSync(`${OUT}/raw.json`, JSON.stringify(all, null, 1))
// warm contexts persist across the loop; prime each once (unmeasured)
const warmD = await newCtx(), warmL = await newCtx()
await visitDefold(warmD, 'warm-prime-defold', false); await visit(warmL, 'warm-prime-legacy')
for (let i = 1; i <= RUNS; i++) {
  // alternate versions run by run: Defold, then legacy (cold), then Defold, legacy (warm)
  for (const [k, ctxFor] of [['cold', newCtx], ['warm', async () => null]]) {
    const dctx = k === 'cold' ? await ctxFor() : warmD
    all.defold[k].A.push(await visitDefold(dctx, `defold-${k}-${i}-A`, false))
    if (k === 'cold') { await dctx.close() }
    const dctxB = k === 'cold' ? await ctxFor() : warmD // cold B gets its own fresh context, so its bytes are cold
    all.defold[k].B.push(await visitDefold(dctxB, `defold-${k}-${i}-B`, true))
    if (k === 'cold') await dctxB.close()
    const lctx = k === 'cold' ? await ctxFor() : warmL
    all.legacy[k].push(await visit(lctx, `legacy-${k}-${i}`))
    if (k === 'cold') await lctx.close()
    console.log(i, k, 'defold ready', all.defold[k].B.at(-1).firstSettledLookMs, 'legacy ready', all.legacy[k].at(-1).navToReadyMs); save()
  }
  const lc = await newCtx(); all.legacy.latency.push(await visit(lc, `legacy-lat-${i}`, true)); await lc.close(); save()
}
await browser.close(); server.close(); save()
