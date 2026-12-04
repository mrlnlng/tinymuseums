// A2-10: the atelier booth's paintings open the shared Walkthrough viewer with the web's ornate gold
// frame, not a bare painting stretched over the frame's box. The web draws the raw painting inside
// frame.window of the portrait frame and frame.png over it (artwork/lib/frame.ts); Defold now reveals
// the exporter's baked framed texture at the frame's 1480:2091 aspect.
//
// The finding's other note is the 300 ms sample: the web has not mounted .wt yet at that point (its
// React state update lands ~0.3 s after the press), so the "mid-fade" is a mount delay, not a slower
// fade. The lab measures both: the web's mount delay and fade-from-first-paint, and Defold's 0.4 s
// engine animation. It also compares the frame box and the gold border pixels with the web at
// 1920x1080, 375x667 and 390x844.
// Usage: node scripts/lab-atelier-viewer.mjs [bundle-dir] [out-dir]   (ONLY=d1080,se,ph)
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from '/home/shan/tiny-museum/node_modules/sharp/lib/index.js'
import { chromium } from 'playwright'
import { WebSocketServer } from 'ws'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-atelier-viewer')
await mkdir(out, { recursive: true })
const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const VP = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  // The game plays landscape on phones now (lua/screen_scale.lua): the phone cases are sideways.
  se: { viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  ph: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const TOUCH = { d1080: false, se: true, ph: true }
const WEB = 'http://localhost:3000'
const BOOTH_X = 10.586, BOOTH_Y = 2.424
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let total = 0
const failures = []
function check(ok, what, detail = '') {
  total++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail ? ' — ' + detail : ''}`)
  if (!ok) failures.push(what)
}
const fmt = (r) => r ? `${r.x.toFixed(1)},${r.y.toFixed(1)} ${r.w.toFixed(1)}x${r.h.toFixed(1)}` : 'none'

// ---- fixture server: the Defold bundle and a member who owns the atelier -------------------------
const outfit = (costume) => ({ version: 3, doc: { character: { v: 'bunny', at: 1 }, costume: { v: costume, at: 2 }, bow: { v: null, at: 3 }, top: { v: null, at: 0 } } })
const stored = outfit('kiki')
const wallet = { balance: 300, items: [] }
const asks = []
const mediaAsks = []
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/presence/ticket') return json(200, { ticket: 'lab-ticket', url: WS_URL, exp: Date.now() + 600000 })
  if (path === '/api/me') return json(200, { member: { id: 'lab-member', email: 'lab@example.test' } })
  if (path === '/api/me/slots') return json(200, { slots: stored ? { outfit: stored } : {} })
  if (path === '/api/wallet') return json(200, { ...wallet, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/assets/atelier/')) { asks.push(path); return res.writeHead(404).end() }
  if (path.startsWith('/media/')) { mediaAsks.push(path); return res.writeHead(404).end() }
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  if (path.endsWith('/')) path += 'index.html'
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const DEFOLD = `http://127.0.0.1:${server.address().port}/`
const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
await new Promise((ok) => wss.on('listening', ok))
const WS_URL = `ws://127.0.0.1:${wss.address().port}`
wss.on('connection', (ws) => { ws.on('error', () => {}); ws.send(JSON.stringify({ t: 'welcome', pid: 'lab-peer', peers: [], holds: {} })) })

const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })

async function openPage(vp, side) {
  const ctx = await browser.newContext({ ...VP[vp], reducedMotion: 'no-preference' })
  const page = await ctx.newPage()
  const P = { page, ctx, vp, lines: [] }
  page.on('console', (m) => { const t = m.text().trim(); if (/^TM_/.test(t)) P.lines.push([Date.now(), t]) })
  page.on('pageerror', (e) => P.lines.push([Date.now(), 'pageerror ' + e]))
  if (side === 'web') await ctx.addInitScript(() => { const st = () => { const e = document.createElement('style'); e.textContent = 'nextjs-portal{display:none!important}'; document.documentElement.append(e) }; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', st) : st() })
  await page.goto(side === 'web' ? `${WEB}/museum/atelier` : DEFOLD, { waitUntil: 'domcontentloaded', timeout: 120000 })
  return P
}
const rectOf = (P) => P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
const allLines = (P) => P.lines.map(([, t]) => t)
const since = (P, m) => allLines(P).slice(m)
const last = (P, re) => { let x = null; for (const t of allLines(P)) { const y = re.exec(t); if (y) x = y } return x }
const lastSince = (P, m, re) => { let x = null; for (const t of since(P, m)) { const y = re.exec(t); if (y) x = y } return x }
async function waitSince(P, m, re, ms = 3000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (lastSince(P, m, re)) return true; await P.page.waitForTimeout(60) }
  return false
}
async function waitLine(P, re, ms = 30000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (last(P, re)) return true; await P.page.waitForTimeout(60) }
  return false
}
async function touchTap(P, x, y) {
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await P.page.waitForTimeout(120)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}
async function tap(P, x, y, hold = 180) {
  if (TOUCH[P.vp]) return touchTap(P, x, y)
  await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(hold); await P.page.mouse.up()
}

// ---- web: the atelier opens directly; the camera's right bound stops before the booth's world x ----
const webCam = (P) => P.page.evaluate(() => window.__tmPerf?.snapshot().cameraX)
function worldScreen(r, x, y, cam) {
  const fh = Math.max(6.4, 3.6 / (r.w / r.h)), camY = fh * (0.7766 - 0.5)
  return { x: r.x + r.w / 2 + (x - cam) * r.h / fh, y: r.y + r.h / 2 - (y - camY) * r.h / fh }
}
async function webWalkToBooth(P) {
  for (let i = 0; i < 5; i++) {
    let c = await webCam(P)
    if (typeof c !== 'number') { await P.page.waitForTimeout(500); continue }
    if (c >= 9.3) return c
    await P.page.keyboard.down('ArrowRight')
    const t0 = Date.now()
    while (Date.now() - t0 < 15000) { c = await webCam(P); if (typeof c === 'number' && c >= 9.3) break; await P.page.waitForTimeout(30) }
    await P.page.keyboard.up('ArrowRight'); await P.page.waitForTimeout(700)
  }
  return webCam(P)
}

// ---- Defold: the hall's left door leads to the atelier --------------------------------------------
async function defoldCam(P) {
  const r = await rectOf(P)
  const m = P.lines.length
  await tap(P, r.x + r.w / 2, r.y + 40)
  if (!(await waitSince(P, m, /^TM_TAP /, 1500))) return null
  return Number(lastSince(P, m, /^TM_TAP (-?[\d.]+)/)[1])
}
async function defoldWalkTo(P, x) {
  // The atelier camera stops at its right bound (9.46) before the booth's world x; the painting is
  // still on screen there, so walk to the camera's end rather than to the artwork's coordinate.
  const goal = Math.min(x, 9.3)
  for (let i = 0; i < 20; i++) {
    const c = await defoldCam(P)
    if (c === null) return null
    if (c >= goal) return c
    await P.page.keyboard.down('ArrowRight')
    await P.page.waitForTimeout(Math.min(900, 220 + Math.abs(c - goal) * 200))
    await P.page.keyboard.up('ArrowRight'); await P.page.waitForTimeout(500)
  }
  return defoldCam(P)
}
async function defoldTapWorld(P, r, x, y) {
  const cam = await defoldCam(P)
  if (cam === null) return false
  const s = worldScreen(r, x, y, cam)
  await tap(P, s.x, s.y)
  return true
}
async function enterAtelier(P) {
  await waitLine(P, /^TM_RIG ready/, 30000)
  await P.page.waitForTimeout(800)
  await P.page.evaluate(() => { window.__tmHook = 'goto:-3.6' })
  await P.page.keyboard.down('ArrowLeft'); await P.page.waitForTimeout(1500); await P.page.keyboard.up('ArrowLeft')
  await P.page.waitForTimeout(700)
  const r = await rectOf(P)
  let cam = await defoldCam(P)
  await P.page.waitForTimeout(400)
  cam = (await defoldCam(P)) ?? cam
  const s = worldScreen(r, -3.6, 1.2, cam ?? -2.94)
  await tap(P, s.x, s.y)
  const loading = await waitLine(P, /^TM_ATELIER loading/, 12000)
  const loaded = await waitLine(P, /^TM_ATELIER loaded/, 12000)
  await P.page.waitForTimeout(500)
  return loading && loaded
}

// Mean colour of a small screenshot patch (CSS pixels, so DPR never matters).
async function patch(page, x, y, r = 3) {
  const buf = await page.screenshot({ scale: 'css' })
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  let n = 0, R = 0, G = 0, B = 0
  for (let yy = Math.max(0, Math.round(y) - r); yy <= Math.min(info.height - 1, Math.round(y) + r); yy++) {
    for (let xx = Math.max(0, Math.round(x) - r); xx <= Math.min(info.width - 1, Math.round(x) + r); xx++) {
      const i = (yy * info.width + xx) * info.channels
      R += data[i]; G += data[i + 1]; B += data[i + 2]; n++
    }
  }
  return [R / n, G / n, B / n]
}
const gold = ([r, g, b]) => r > 150 && g > 90 && b < 100 && r > b + 80
const close = (a, b, tol) => Math.abs(a - b) <= tol

const report = {}
for (const vp of SIZES) {
  // --- the web reference (optional) ---------------------------------------------------------------
  // The web visitor UI that drew .wt was removed (cc33e40); its pages now serve the Defold game, so
  // window.__tmPerf is gone. Skip the comparison honestly and keep the Defold checks below.
  const web = await openPage(vp, 'web')
  const webLive = await web.page.evaluate(() => Boolean(window.__tmPerf)).catch(() => false)
  let wMount = null, wFull = null, webFinal = { frame: null, art: null, artImg: null }, curve = [], wr = null
  if (webLive) {
    await web.page.waitForSelector('.atelier-loading', { timeout: 15000 }).catch(() => {})
    await web.page.waitForFunction(() => !document.querySelector('.atelier-loading'), null, { timeout: 30000 }).catch(() => {})
    await web.page.waitForTimeout(1600)
    console.log(`stage ${vp} web walk`)
    await webWalkToBooth(web)
    console.log(`stage ${vp} web booth`)
    const webRect = await rectOf(web)
    wr = webRect
    const ws = worldScreen(webRect, BOOTH_X, BOOTH_Y, await webCam(web))
    if (TOUCH[vp]) await touchTap(web, ws.x, ws.y); else { await web.page.mouse.move(ws.x, ws.y); await web.page.mouse.down(); await web.page.waitForTimeout(120); await web.page.mouse.up() }
    const wt0 = Date.now()
    for (let i = 0; i < 24; i++) {
      const o = await web.page.evaluate(() => { const e = document.querySelector('.wt'); return e ? Number(getComputedStyle(e).opacity) : null })
      curve.push([Date.now() - wt0, o])
      await web.page.waitForTimeout(30)
    }
    const webShown = await web.page.waitForSelector('.wt-frame', { timeout: 4000 }).then(() => true).catch(() => false)
    check(webShown, `${vp} A2-10 the web's booth viewer opens for comparison`)
    await web.page.waitForTimeout(1800)
    webFinal = await web.page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } }
      return { frame: r('.wt-frame'), art: r('.wt-artwork'), artImg: (document.querySelector('.wt-frame-art')?.getAttribute('src') ?? null) }
    })
    await web.page.screenshot({ path: `${out}/${vp}-A2-10-web.png`, scale: 'css' })
    for (const [t, o] of curve) {
      if (o !== null && wMount === null) wMount = t
      if (wMount !== null && o >= 0.99 && wFull === null) wFull = t
    }
    check(Boolean(webFinal.frame), `${vp} A2-10 the web draws the framed viewer (${fmt(webFinal.frame)})`)
    if (webFinal.frame) {
      const wp = await patch(web.page, webFinal.frame.x + webFinal.frame.w / 2, webFinal.frame.y + webFinal.frame.h * 0.035)
      check(gold(wp), `${vp} A2-10 the web's frame is gold at its top ornament`, `rgb(${wp.map((n) => n.toFixed(0)).join(',')})`)
    }
  } else {
    console.log(`stage ${vp} web reference skipped: window.__tmPerf is gone (the web visitor UI was removed)`)
    await web.ctx.close().catch(() => {})
  }

  // --- Defold -------------------------------------------------------------------------------------
  const def = await openPage(vp, 'defold')
  const mediaMark = mediaAsks.length
  console.log(`stage ${vp} defold enter`)
  const entered = await enterAtelier(def)
  console.log(`stage ${vp} defold entered`)
  check(entered, `${vp} A2-10 Defold reaches the atelier`)
  const cam = await defoldWalkTo(def, BOOTH_X)
  console.log(`stage ${vp} defold booth cam ${cam}`)
  const dr = await rectOf(def)
  const dm = def.lines.length
  await defoldTapWorld(def, dr, BOOTH_X, BOOTH_Y)
  console.log(`stage ${vp} defold tapped`)
  check(await waitSince(def, dm, /^TM_VIEWER works 2 index=2/, 6000), `${vp} A2-10 the right booth painting opens the viewer in works mode`)
  const shown = await waitSince(def, dm, /^TM_VIEWER show atelier:bruce\.right/, 5000)
  check(shown, `${vp} A2-10 the viewer shows atelier:bruce.right`)
  const image = await waitSince(def, dm, /^TM_VIEWER image atelier:bruce\.right (\d+)x(\d+)/, 8000) && lastSince(def, dm, /^TM_VIEWER image atelier:bruce\.right (\d+)x(\d+)/)
  check(Boolean(image), `${vp} A2-10 the framed painting loads from the bundle`, image ? `${image[1]}x${image[2]}` : `no image line; /assets/atelier asks: ${asks.join(', ') || 'none'}`)
  check(mediaAsks.length === mediaMark, `${vp} A2-10 the atelier still opens the bundled framed texture (no sized derivative request)`,
    mediaAsks.slice(mediaMark).join(', ') || 'none')
  check(!lastSince(def, dm, /^TM_VIEWER awaiting image/), `${vp} A2-10 painting and frame arrive in one texture, so nothing pops in later`)
  const anim = await waitSince(def, dm, /^TM_VIEWER anim open done ([0-9.]+)/, 3000) && lastSince(def, dm, /^TM_VIEWER anim open done ([0-9.]+)/)
  await def.page.waitForTimeout(1200)
  const hits = lastSince(def, dm, /^TM_VIEWER hits frame=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/)
  const defFrame = hits ? { x: Number(hits[1]), y: Number(hits[2]), w: Number(hits[3]), h: Number(hits[4]) } : null
  check(Boolean(defFrame), `${vp} A2-10 the viewer logs its frame box (${fmt(defFrame)})`)
  await def.page.screenshot({ path: `${out}/${vp}-A2-10-defold.png`, scale: 'css' })

  if (webFinal.frame && defFrame) {
    // The web's .wt-frame is a DOM rect in page coordinates; the Defold probe is in the canvas's
    // content coordinates, which sits inside the page shell's frame at 1920x1080 (canvas x 21.3).
    const wPage = webFinal.frame
    const dPage = { x: dr.x + defFrame.x, y: dr.y + defFrame.y, w: defFrame.w, h: defFrame.h }
    const tol = 3
    check(close(dPage.x, wPage.x, tol) && close(dPage.y, wPage.y, tol) &&
      close(dPage.w, wPage.w, tol) && close(dPage.h, wPage.h, tol),
      `${vp} A2-10 Defold's frame box matches the web's`,
      `defold ${fmt(dPage)} (canvas ${fmt(dr)}) web ${fmt(wPage)}`)
    const dp = await patch(def.page, dPage.x + dPage.w / 2, dPage.y + dPage.h * 0.035)
    check(gold(dp), `${vp} A2-10 Defold draws the gold frame's top ornament, not the bare painting`,
      `rgb(${dp.map((n) => n.toFixed(0)).join(',')})`)
    const drp = await patch(def.page, dPage.x + dPage.w * 0.98, dPage.y + dPage.h / 2)
    check(gold(drp), `${vp} A2-10 Defold draws the gold frame's right ornament`,
      `rgb(${drp.map((n) => n.toFixed(0)).join(',')})`)
  }
  // The web mounts .wt after its state update; at 300 ms the sample is before the dialog, not mid-fade.
  const webFade = wMount !== null && wFull !== null ? wFull - wMount : null
  if (webLive) {
    check(webFade !== null && webFade <= 500, `${vp} A2-10 the web's fade from its first paint is ~0.4 s`, `${webFade} ms`)
    check(wMount !== null && wMount > 120, `${vp} A2-10 the web's 300 ms sample is its mount delay (${wMount} ms), not a slower fade`)
  }
  check(Boolean(anim) && Number(anim[1]) <= 0.5, `${vp} A2-10 Defold's fade matches the web's ~0.4 s`, anim ? `${(Number(anim[1]) * 1000).toFixed(0)} ms` : 'no anim line')
  report[vp] = { webFrame: webFinal.frame, defFrame, defCanvas: dr, webCanvas: wr, webMount: wMount, webFade, defFade: anim ? Number(anim[1]) * 1000 : null, curve }
  await web.ctx.close().catch(() => {})
  await def.ctx.close().catch(() => {})
}
await browser.close().catch(() => {})
await new Promise((ok) => server.close(ok))
wss.close()
await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 1))
console.log(`\n${total - failures.length}/${total} checks passed`)
if (failures.length) { console.log(`FAILED ${failures.length} check(s)`); process.exit(1) }
console.log(`ALL ${total} checks passed`)
