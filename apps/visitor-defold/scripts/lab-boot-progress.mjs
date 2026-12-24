// The first download's progress card on the opening curtain (web/engine_template.html #tm-boot-load).
// Serves the bundle itself and slows the connection, then checks that the card shows, fits, counts up
// without going back, and leaves with the curtain; a second visit from the cache must not flash it.
// Usage: BUNDLE=<dir> ONLY=390x844,... OUT=<dir> node scripts/lab-boot-progress.mjs
import { createServer } from 'node:http'
import { createReadStream, mkdirSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch } from './verify-lib.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.env.BUNDLE ?? join(app, 'dist/html5/TinyMuseums')
const out = process.env.OUT ?? join(app, 'out/boot-progress')
mkdirSync(out, { recursive: true })
const SIZES = (process.env.ONLY ?? '844x280,828x309,757x283,844x390,667x375,375x667,390x844,430x932,1180x820,1024x768,1366x768,1920x1080').split(',')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  const file = join(bundle, path === '/' ? 'index.html' : path)
  try {
    const { size } = statSync(file)
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'max-age=3600' })
    createReadStream(file).pipe(res)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/`
let failed = 0
const check = (ok, what, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : ' ' + detail}`) }

const browser = await launch()
for (const size of SIZES) {
  const [width, height] = size.split('x').map(Number)
  const phone = Math.min(width, height) < 600, touch = width < 1200
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: phone ? 3 : touch ? 2 : 1 })
  // Records every value the card shows, and how visible it ever became.
  await ctx.addInitScript(() => {
    sessionStorage.setItem('tiny-museum:keep-sideways', '1') // no "Turn your phone upright" card over the curtain
    window.__seen = []; window.__alpha = 0
    const look = () => {
      const c = document.getElementById('tm-boot-load')
      if (c) {
        const t = document.getElementById('tm-boot-load-text').textContent, l = window.__seen
        if (l[l.length - 1] !== t) l.push(t)
        window.__alpha = Math.max(window.__alpha, +getComputedStyle(c).opacity)
      } else if (window.__seen.length) window.__gone = true
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 14e6, uploadThroughput: 1e6 })
  await page.goto(url, { waitUntil: 'commit' })
  await page.waitForFunction(() => +document.getElementById('tm-boot-load')?.getAttribute('aria-valuenow') >= 35, null, { timeout: 60000 })
  const box = await page.evaluate(() => {
    const q = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width } }
    return { card: q('#tm-boot-load'), stage: q('#tm-boot'), note: q('.tm-boot-note'), fill: q('#tm-boot-load-fill'), track: q('.tm-boot-load-track') }
  })
  await page.screenshot({ path: join(out, `${size}.png`) })
  const { card, stage, note } = box
  const once = () => page.evaluate(() => { const n = document.getElementById('tm-boot-load-once'); return n ? n.offsetHeight > 0 : null })
  check(await once() === true, `${size} a first download says it is the only one`)
  check(card.x >= stage.x && card.r <= stage.r && card.y >= stage.y && card.b <= stage.b, `${size} card is inside the stage`, JSON.stringify(box))
  check(Math.abs((card.x + card.r) / 2 - (stage.x + stage.r) / 2) < 1, `${size} card is centred`)
  check(note.b + 4 <= card.y, `${size} card clears "Opening the doors…"`, JSON.stringify(box))
  await page.waitForFunction(() => window.__gone, null, { timeout: 60000 })
  const { seen, alpha } = await page.evaluate(() => ({ seen: window.__seen, alpha: window.__alpha }))
  const pcts = seen.map((t) => +/(\d+)%/.exec(t)?.[1])
  check(alpha === 1 && pcts.length > 10, `${size} counted up in view (${pcts.length} steps)`, seen.join(' | '))
  check(pcts.every((n, i) => i === 0 || n > pcts[i - 1]), `${size} never goes back`, pcts.join(','))
  check(seen.at(-1) === 'Opening the museum… 100%', `${size} ends on opening`, seen.at(-1))
  if (size === SIZES[0]) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
    const t = Date.now()
    await page.reload({ waitUntil: 'commit' })
    await page.waitForFunction(() => window.__seen.length > 0)
    check(await once() === false, `${size} a second visit is not told so again`)
    await page.waitForFunction(() => window.__gone, null, { timeout: 60000 })
    console.log(`INFO ${size} unthrottled reload: curtain handed over after ${Date.now() - t} ms, card opacity peaked at ${await page.evaluate(() => window.__alpha)}`)
  }
  await ctx.close()
}
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all ok')
process.exit(failed ? 1 : 0)
