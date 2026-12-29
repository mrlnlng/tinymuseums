import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
export const APP = process.env.TM_APP ?? fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '')
export const OUT = process.env.OUT ?? (APP + '/out/parity-fix-2/verify/shots')
export const WEB = 'http://localhost:3000'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
export const VP = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  d800: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  uw: { viewport: { width: 3440, height: 1440 }, deviceScaleFactor: 1 },
  tab: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
  se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
}
export const launch = (gpu = true) => chromium.launch({ channel: 'chromium', args: [...(gpu ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] })
export async function routeDefold(ctx, bundle, log = []) {
  const root = bundle.startsWith('/') ? bundle : `${APP}/out/parity-audit-2/bundles/${bundle}/TinyMuseums`
  await ctx.route('http://192.168.1.66:3000/**', async (route) => {
    // A dropped dev-server connection or a page closed mid-request must fail that request, not the lab.
    try {
      const r = await route.fetch({ url: route.request().url().replace('http://192.168.1.66:3000', WEB) })
      return await route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } })
    } catch { return route.abort().catch(() => {}) }
  })
  // A page opened at a museum address gets the bundle with lab-route's <base>, so the template routes it
  // like the real player (its assets and API stay under /__defold). Other requests to /museum (the hall's
  // RSC read of the web doors) still reach the dev server.
  let page = null
  await ctx.route(/^http:\/\/localhost:3000\/museum(\/|\?|$)/, async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback()
    // A replay measurement page asks for the real web app even inside a Defold context (lib-a3 measure()).
    if (new URL(route.request().url()).searchParams.has('webmeasure')) return route.fallback()
    page ??= (await readFile(join(root, 'index.html'), 'utf8')).replace('<head>', '<head>\n\t<base href="/__defold/">')
    return route.fulfill({ status: 200, contentType: 'text/html', body: page })
  })
  await ctx.route('**/__defold**', async (route) => {
    const u = new URL(route.request().url())
    let path = decodeURIComponent(u.pathname.replace(/^\/__defold/, ''))
    if (path.startsWith('/api/')) { log.push(route.request().method() + ' ' + path); return route.continue({ url: WEB + path + u.search }) }
    if (path === '/' || path === '') path = '/index.html'
    let file = join(root, normalize(path))
    if (path.startsWith('/pieces/')) file = [`${APP}/assets/pieces/${path.slice(8)}`, `${APP}/out/fixture-media/pieces/${path.slice(8)}`].find((f) => existsSync(f))
    if (!file) return route.fulfill({ status: 404, body: '' })
    try { return route.fulfill({ status: 200, contentType: types[extname(path)] ?? 'application/octet-stream', body: await readFile(file) }) }
    catch { return route.fulfill({ status: 404, body: '' }) }
  })
}
export async function open(b, side, vp = 'd1080', { bundle = 'html5-hooks', settle = 12000, path, museum = false, init, ctx: extra = {} } = {}) {
  const ctx = await b.newContext({ ...VP[vp], ...extra })
  const lines = [], api = []
  if (side === 'defold') await routeDefold(ctx, bundle, api)
  else await ctx.addInitScript(() => { const st = () => { const e = document.createElement('style'); e.textContent = 'nextjs-portal{display:none!important}'; document.documentElement.append(e) }; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', st) : st() })
  if (init) await ctx.addInitScript(init)
  await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null } })
  const page = await ctx.newPage()
  const P = { side, vp, ctx, page, lines, api, cam: 0 }
  page.on('console', (m) => { const t = m.text(); lines.push([Date.now(), t]); const c = /TM_STATS .* camera=(-?[\d.]+)/.exec(t); if (c) P.cam = Number(c[1]) })
  page.on('pageerror', (e) => lines.push([Date.now(), 'pageerror ' + e]))
  await page.goto(side === 'web' ? WEB + (path ?? '/museum') : WEB + (museum ? '/museum?tm=1' : '/__defold/?tm=1'), { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForTimeout(settle)
  const { width: W, height: H } = VP[vp].viewport
  P.W = W; P.H = H
  P.shot = (n) => page.screenshot({ path: `${OUT}/${n}-${vp}-${side}.png`, scale: 'css' })
  P.tap = async (x, y, hold = 100) => { await page.mouse.move(x, y); await page.mouse.down(); if (hold) await page.waitForTimeout(hold); await page.mouse.up() }
  P.rect = await page.evaluate(() => { const r = document.querySelector('canvas')?.getBoundingClientRect() ?? {}; return { x: r.x, y: r.y, w: r.width, h: r.height } })
  P.toScreen = (x, y, cx) => { const { x: ox, y: oy, w, h } = P.rect; const fh = Math.max(6.4, 3.6 / (w / h)), camY = fh * (0.7766 - 0.5); return { x: ox + w / 2 + (x - cx) * h / fh, y: oy + h / 2 - (y - camY) * h / fh } }
  P.tapWorld = async (x, y) => { const c = side === 'web' ? await page.evaluate(() => window.__tmPerf.snapshot().cameraX) : P.cam; const s = P.toScreen(x, y, c); await P.tap(s.x, s.y); return s }
  P.esc = async () => { await page.keyboard.down('Escape'); await page.waitForTimeout(150); await page.keyboard.up('Escape'); await page.waitForTimeout(1200) }
  P.goto = async (x) => {
    if (side === 'defold') {
      // Only one page in a browser is foregrounded: the other side's requestAnimationFrame stops and a
      // key or hook no longer moves it. Bring the page being driven to the front first.
      await page.bringToFront()
      await page.evaluate((h) => { window.__tmHook = h }, `goto:${x}`); await page.waitForTimeout(3000); return P.cam
    }
    const cam = () => page.evaluate(() => window.__tmPerf?.snapshot().cameraX)
    const near = (c) => c !== undefined && Math.abs(c - x) < 0.2
    // A walk can stall short of the target: under load the web's camera stops for a few seconds while
    // its art/layout catches up (the gift shop's span is only known once it loads), or a foregrounded
    // page loses the held key. Each stall is not a failure: release the key, let the page settle, and
    // start again from wherever the camera reached. Only a camera that holds the same place on four
    // tries is the room's bound (a target past it is never reached), which is where the walk stops.
    const deadline = Date.now() + 150000
    let stalls = 0, stallAt = null
    for (let attempt = 0; attempt < 10 && Date.now() < deadline; attempt++) {
      await page.bringToFront()
      let c = await cam()
      if (c === undefined) { await page.waitForTimeout(500); continue }
      if (near(c)) return c
      const k = c < x ? 'ArrowRight' : 'ArrowLeft'
      await page.keyboard.down(k)
      const t0 = Date.now()
      let last = c, still = Date.now(), stalled = false
      while (Date.now() - t0 < 45000 && Date.now() < deadline) {
        c = await cam()
        if (k === 'ArrowRight' ? c >= x - 0.2 : c <= x + 0.2) break
        if (c !== last) { last = c; still = Date.now() } else if (Date.now() - still > 5000) { stalled = true; break }
        await page.waitForTimeout(20)
      }
      await page.keyboard.up(k)
      // A stall while the camera's own bound is being recomputed needs more than a frame or two.
      await page.waitForTimeout(stalled ? 2500 : 700)
      c = await cam()
      if (near(c)) return c
      const at = Math.round(c * 100) / 100
      if (stalled && at === stallAt) stalls++
      else { stallAt = at; stalls = stalled ? 1 : 0 }
      if (stalls >= 4) break
    }
    return cam()
  }
  return P
}
