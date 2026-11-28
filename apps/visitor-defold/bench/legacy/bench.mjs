// Legacy (Next.js + three.js) visitor baseline. Usage: BASE=http://localhost:3457 node bench.mjs [runs=5]
// Writes results/<kind>-<n>.json. Read-only against the app: it only navigates, drags and reads.
import { chromium } from '/home/shan/tiny-museum/node_modules/playwright/index.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
const HERE = dirname(new URL(import.meta.url).pathname)
const BASE = process.env.BASE || 'http://localhost:3457'
const RUNS = Number(process.argv[2] || 5)
const THROTTLE = Number(process.env.THROTTLE || 20)
const VIEW = { width: 390, height: 844 }, DPR = 3
const BAY1_X = 7.5 // cameraX at which the first painting is fully in view (calibrated from screenshots)
const OUT = `${HERE}/results`
mkdirSync(OUT, { recursive: true })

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
    const cv = document.querySelector('canvas.hall-canvas')
    if (PATCH && cv && s && s.lastOpen) {
      g.drawImage(cv, 0, 0, 48, 104)
      const d = g.getImageData(0, 0, 48, 104).data, cur = new Uint8Array(48 * 104)
      for (let i = 0, j = 0; i < d.length; i += 4, j++) cur[j] = (d[i] + d[i + 1] + d[i + 2]) / 3
      if (B.prev) { let a = 0; for (let j = 0; j < cur.length; j++) a += Math.abs(cur[j] - B.prev[j]); diff = a / cur.length }
      B.prev = cur
    }
    B.frames.push({ t: ts, cx: s ? s.cameraX : null, tex: s ? s.textures : null, diff })
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})()`

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null }
const cat = (n) => /\.js(\?|$)/.test(n) ? 'js' : /\.wasm/.test(n) ? 'wasm' : /\.(avif|webp|png|jpe?g|gif|svg|ktx2)(\?|$)|\/api\/media\//.test(n) ? 'images' : 'other'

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
    await touch('touchStart', 350)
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
    return { label, mode: 'swipe-latency(preserveDrawingBuffer patched)', firstPointerDownToFirstMoveMs: r(L.pm - L.pd), pixelLatencyFromFirstMoveMs: px ? r(px.t - L.pm) : null, cameraStateLatencyFromFirstMoveMs: cam ? r(cam.t - L.pm) : null, threshold: r(thr), idleNoiseMax: r(Math.max(...idle)), idleFrames: idle.length, framesAfterMoveBeforeChange: px ? am.indexOf(px) : null }
  }
  // walk to bay 1 with slow 200px swipes; the final touchMove repeats the last x to zero the fling
  let swipes = 0
  while ((await ev(() => __tmPerf.snapshot().cameraX)) < BAY1_X && swipes < 12) {
    await touch('touchStart', 350)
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
  await touch('touchStart', 195)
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
  const bytesTo = (T) => { const o = { js: 0, wasm: 0, images: 0, other: 0 }; o.other += d.nav.t <= T ? d.nav.b : 0; for (const r of d.res) if (r.t <= T) o[cat(r.n)] += r.b; o.total = o.js + o.wasm + o.images + o.other; return o }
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

const browser = await chromium.launch({ headless: true })
const version = browser.version()
const all = { latency: [], env: { base: BASE, throttle: THROTTLE, viewport: VIEW, dpr: DPR, chromium: version, bay1X: BAY1_X }, cold: [], warm: [] }
for (let i = 1; i <= RUNS; i++) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
  const r = await visit(ctx, `cold-${i}`); all.cold.push(r); await ctx.close()
  console.log('cold', i, r.navToReadyMs, r.navToFirstImagePaintedMs, r.bytesAtReady.total, r.walkIntervalP50Ms)
}
{
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
  await visit(ctx, 'warm-prime')
  for (let i = 1; i <= RUNS; i++) { const r = await visit(ctx, `warm-${i}`); all.warm.push(r); console.log('warm', i, r.navToReadyMs, r.navToFirstImagePaintedMs, r.bytesAtReady.total, r.walkIntervalP50Ms) }
  await ctx.close()
}
for (let i = 1; i <= RUNS; i++) { const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, hasTouch: true, isMobile: true }); const r = await visit(ctx, `lat-${i}`, true); all.latency.push(r); await ctx.close(); console.log('lat', i, r.pixelLatencyFromFirstMoveMs, r.cameraStateLatencyFromFirstMoveMs) }
await browser.close()
writeFileSync(`${OUT}/raw.json`, JSON.stringify(all, null, 1))
