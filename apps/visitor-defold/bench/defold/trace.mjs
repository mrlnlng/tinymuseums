// Records a Chrome performance trace of one swipe and a 3 s drag on a Defold HTML5 bundle, under the
// COMPARISON.md conditions (headless SwiftShader, 390x844 at DPR 3, CDP CPU throttle 20x, CDP touch),
// then prints a per-frame breakdown. Usage: node trace.mjs <bundle-dir> <trace-out.json>
// A debug bundle built with --settings trace.settings adds the engine's own profiler scopes as
// performance.measure entries (blink.user_timing), which the breakdown splits the frames by.
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { chromium } from 'playwright'

const [root, outFile] = process.argv.slice(2)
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

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 })
const touch = (type, x, y = 520) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
// Page-side timestamps of each gesture's first touch events, and any TM_ lines a bundle logs.
await page.addInitScript(() => {
  let moved = false
  addEventListener('touchstart', () => { moved = false; console.log('TM_JS touchstart ' + performance.now().toFixed(1)) }, true)
  addEventListener('touchmove', () => { if (!moved) console.log('TM_JS first touchmove ' + performance.now().toFixed(1)); moved = true }, true)
})
page.on('console', (m) => { if (m.text().startsWith('TM_')) console.log(m.text()) })
await page.goto(`http://127.0.0.1:${server.address().port}/`)
await page.waitForTimeout(12000) // engine start under 20x throttle

await cdp.send('Tracing.start', {
  transferMode: 'ReturnAsStream',
  traceConfig: {
    includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame',
      'blink.user_timing', 'input', 'latencyInfo', 'benchmark', 'toplevel', 'gpu', 'viz', 'cc', 'v8.execute'],
  },
})
await page.evaluate(() => performance.mark('tm_swipe_start'))
// The COMPARISON.md swipe: press, hold 100 ms, 12 moves 17 px apart every 16 ms, end.
await touch('touchStart', 350); await page.waitForTimeout(100)
for (let i = 1; i <= 12; i++) { await touch('touchMove', 350 - i * 17); await page.waitForTimeout(16) }
await touch('touchMove', 350 - 12 * 17); await page.waitForTimeout(60); await touch('touchEnd')
await page.waitForTimeout(1500)
// The 3 s sinusoidal drag: +-150 px, 1.5 s period.
await page.evaluate(() => performance.mark('tm_drag_start'))
await touch('touchStart', 195); await page.waitForTimeout(100)
const t0 = Date.now()
while (Date.now() - t0 < 3000) {
  await touch('touchMove', 195 + 150 * Math.sin(((Date.now() - t0) / 1500) * 2 * Math.PI))
  await page.waitForTimeout(16)
}
await touch('touchEnd')
await page.evaluate(() => performance.mark('tm_drag_end'))
await page.waitForTimeout(300)

const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
await cdp.send('Tracing.end')
const { stream } = await done
let data = ''
for (;;) {
  const chunk = await cdp.send('IO.read', { handle: stream })
  data += chunk.base64Encoded ? Buffer.from(chunk.data, 'base64').toString() : chunk.data
  if (chunk.eof) break
}
await writeFile(outFile, data)
await browser.close()
server.close()
console.log(`trace: ${outFile} (${data.length} bytes)`)
