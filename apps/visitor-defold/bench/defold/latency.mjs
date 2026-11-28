// Defold-only rerun of COMPARISON.md's swipe-latency metric (same patch, sampler, gesture and
// threshold as compare.mjs), plus the walking frame interval, so a fix can be checked without the
// legacy server. Usage: node latency.mjs <bundle-dir> [runs=3]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { chromium } from 'playwright'

const [root, runs = 3] = process.argv.slice(2)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  let p = new URL(req.url, 'http://x').pathname
  if (p.endsWith('/')) p += 'index.html'
  // Streamed paintings live outside the bundle, as on the web host. ART_DELAY_MS slows them down.
  const piece = p.startsWith('/pieces/')
  if (piece && process.env.ART_DELAY_MS) await new Promise((r) => setTimeout(r, Number(process.env.ART_DELAY_MS)))
  const file = piece ? new URL(`../../assets${p}`, import.meta.url).pathname : join(root, p)
  try { res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }).end(await readFile(file)) } catch { res.writeHead(404).end() }
}).listen(0)

// compare.mjs mkInit(patch): preserveDrawingBuffer, then each rAF a 48x104 grey copy diffed with the last.
const init = (patch) => `(() => {
  if (${patch}) { const orig = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return orig.call(this, t, /webgl/.test(t) ? { ...(o || {}), preserveDrawingBuffer: true } : o) } }
  const B = window.__bench = { frames: [], pd: null, pm: null, prev: null }
  addEventListener('pointerdown', e => { if (B.pd === null) B.pd = e.timeStamp }, true)
  addEventListener('pointermove', e => { if (B.pm === null && B.pd !== null) B.pm = e.timeStamp }, true)
  const c2 = document.createElement('canvas'); c2.width = 48; c2.height = 104
  const g = c2.getContext('2d', { willReadFrequently: true })
  function tick(ts) {
    let diff = null
    const cv = document.querySelector('#canvas')
    if (${patch} && cv) {
      g.drawImage(cv, 0, 0, 48, 104)
      const d = g.getImageData(0, 0, 48, 104).data, cur = new Uint8Array(48 * 104)
      for (let i = 0, j = 0; i < d.length; i += 4, j++) cur[j] = (d[i] + d[i + 1] + d[i + 2]) / 3
      if (B.prev) { let a = 0; for (let j = 0; j < cur.length; j++) a += Math.abs(cur[j] - B.prev[j]); diff = a / cur.length }
      B.prev = cur
    }
    B.frames.push({ t: ts, diff })
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
})()`

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
const browser = await chromium.launch({ headless: true })
async function visit(patch) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 })
  const touch = (type, x, y = 520) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const tm = []
  page.on('console', (m) => { if (m.text().startsWith('TM_')) tm.push(m.text()) })
  await page.addInitScript(init(patch))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForTimeout(12000)
  const idleEnd = await page.evaluate(() => performance.now())
  let out
  if (patch) {
    await touch('touchStart', 350); await page.waitForTimeout(100)
    for (let i = 1; i <= 12; i++) { await touch('touchMove', 350 - i * 17); await page.waitForTimeout(16) }
    await touch('touchMove', 350 - 12 * 17); await page.waitForTimeout(60); await touch('touchEnd')
    await page.waitForTimeout(1500)
    const B = await page.evaluate(() => window.__bench)
    const idle = B.frames.filter((f) => f.t > idleEnd - 3000 && f.t < idleEnd && f.diff !== null).map((f) => f.diff)
    const thr = Math.max(...idle, 0) * 2 + 0.3
    const after = B.frames.filter((f) => f.t > B.pm)
    const hit = after.find((f) => f.diff !== null && f.diff > thr)
    out = { swipeMs: hit ? Math.round(hit.t - B.pm) : null, framesBefore: hit ? after.indexOf(hit) : null, thr: +thr.toFixed(2), pdToPm: Math.round(B.pm - B.pd), diffs: after.slice(0, 8).map((f) => +(f.diff ?? 0).toFixed(2)) }
  } else {
    await page.evaluate(() => { window.__bench.frames = [] })
    await touch('touchStart', 195); await page.waitForTimeout(100)
    const t0 = Date.now()
    while (Date.now() - t0 < 3000) { await touch('touchMove', 195 + 150 * Math.sin(((Date.now() - t0) / 1500) * 2 * Math.PI)); await page.waitForTimeout(16) }
    await touch('touchEnd')
    const ts = (await page.evaluate(() => window.__bench.frames)).map((f) => f.t)
    const gaps = ts.slice(1).map((t, i) => t - ts[i])
    out = { walkP50: +pct(gaps, 0.5).toFixed(1), walkP95: +pct(gaps, 0.95).toFixed(1), frames: ts.length }
  }
  out.canvas = await page.evaluate(() => { const c = document.querySelector('#canvas'); return `${c.width}x${c.height}` })
  if (tm.length) out.tm = tm.filter((l) => !l.startsWith('TM_LUAUPDATE')).slice(-6)
  await ctx.close()
  return out
}
for (let i = 0; i < runs; i++) console.log(JSON.stringify({ swipe: await visit(true), walk: await visit(false) }))
await browser.close()
server.close()
