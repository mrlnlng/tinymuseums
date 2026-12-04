// Texture-profile comparison lab (Line A step 9). Serves one release bundle at the museum's own
// addresses, opens each place cold in headless Chromium, and records startup, main-thread stalls,
// GPU texture uploads/residency and a paused screenshot:
//   node scripts/lab-texture-profiles.mjs <bundle-dir> <out-dir> [label]
//   ONLY=landing,hall,pond,room,atelier VIEWPORTS=desktop,phone node ...
// The metrics come from an init script, before the engine loads:
//   - console marks with in-page performance.now() for TM_* probes and the first rAF;
//   - PerformanceObserver longtask entries and rAF gaps;
//   - wrapped WebGL texImage2D/compressedTexImage2D/texStorage2D/texSubImage2D/deleteTexture calls,
//     so "peak texture residency" is the tracked live GPU texture bytes (compressed uploads count the
//     compressed byteLength, uncompressed ones width*height*bytes-per-texel).
// After a place's own probe has fired, the lab settles, pauseMainLoop()s the engine and screenshots.
// Nothing here is game code; delete the output, keep this lab.
// Usage: through the gate: bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-texture-profiles.mjs dist/html5-baseline out/lab-tex/baseline-a
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap as hallBootstrap, hallPage, guestNotes, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
let root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
if (existsSync(join(root, 'TinyMuseums/index.html'))) root = join(root, 'TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-texture-profiles')
const label = process.argv[4] ?? out.replace(/\/+$/, '').split('/').pop()
await mkdir(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const roomView = fixture.cozy
const ROOM = roomView.slug
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css', '.zip': 'application/zip' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const index = await readFile(join(root, 'index.html'), 'utf8')
const withBase = index.replace('<head>', '<head>\n\t<base href="/__defold/">')

// One fixture server for every place this lab opens. Paths may arrive with or without /__defold,
// because the landing page is served at / and the rooms at /museum with an injected base.
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  const bare = path.replace(/^\/__defold(?=\/|$)/, '') || '/'
  const api = bare.startsWith('/api/')

  if (api) {
    if (bare === '/api/bootstrap') {
      if (url.searchParams.get('pond')) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...JSON.parse(hallBootstrap()), pond: { doors: [] } }))
      const slug = url.searchParams.get('room')
      if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(hallBootstrap())
      if (slug !== ROOM) return json(res, 404, { error: 'not_found' })
      return json(res, 200, { v: 1, doors: [], room: { ...roomView, slug, open: true, canEdit: true, ownerName: 'You' } })
    }
    if (bare === '/api/hall') {
      const body = hallPage(req.url)
      return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : json(res, 400, { error: 'bad' })
    }
    if (bare === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
    if (bare === '/api/me/slots') return json(res, 200, { slots: {} })
    if (bare === '/api/me/slots/outfit') return json(res, 200, { doc: req.method === 'PUT' ? {} : null })
    if (bare === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: ROOM })
    if (bare === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
    if (bare === '/api/rooms/atelier') return json(res, 200, { slug: 'atelier', kind: 'atelier', open: true, canEdit: true })
    if (bare === '/api/rooms/paintings') return json(res, 200, { paintings: [] })
    if (bare.startsWith('/api/rooms/')) return json(res, 200, { slug: bare.slice('/api/rooms/'.length), open: true, canEdit: true, paintings: [] })
    if (bare === '/api/guestboard') return json(res, 200, guestNotes())
    if (bare === '/api/wallet') return json(res, 200, { balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
    if (bare === '/api/pond/state') return json(res, 200, { pearls: 0, catches: [], journal: {}, streak: 0 })
    if (bare === '/api/pond/net') return json(res, 200, { nets: [] })
    if (bare === '/api/events' || bare === '/api/visit') return res.writeHead(204).end()
    if (bare === '/api/presence/ticket') return json(res, 404, { error: 'off' })
    const artist = bare.match(/^\/api\/artists\/([^/]+)\/pieces$/)
    if (artist) {
      const body = artistPieces(decodeURIComponent(artist[1]))
      return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : json(res, 404, { error: 'not_found' })
    }
    // The pond's many optional endpoints: an empty 200 keeps its panels from opening an error.
    if (bare.startsWith('/api/pond/')) return json(res, 200, {})
    return json(res, 200, {})
  }

  // The room addresses are the player; everything they load comes from the bundle.
  if (path === '/museum' || path.startsWith('/museum/')) {
    return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(withBase)
  }
  if (path === '/') path = '/index.html'
  if (path === '/index.html') return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(index)

  if (bare.startsWith('/pieces/')) {
    const file = pieceFile(bare)
    if (!file) return res.writeHead(404).end()
    const body = await readFile(file); return res.writeHead(200, { 'content-type': 'image/png', 'content-length': body.length }).end(body)
  }
  const file = join(root, normalize(bare))
  if (!file.startsWith(root) || !existsSync(file)) return res.writeHead(404).end()
  const body = await readFile(file); return res.writeHead(200, { 'content-type': types[extname(bare)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-store' }).end(body)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const PLACES = {
  landing: { path: '/', ready: /TM_LANDING open/, settle: 2200 },
  hall: { path: '/museum', ready: /TM_ROOM enter hall/, settle: 4200 },
  pond: { path: '/museum/pond', ready: /TM_POND ready/, settle: 3600 },
  room: { path: '/museum/r/' + ROOM, ready: /TM_ROOM enter personal/, settle: 3600 },
  atelier: { path: '/museum/atelier', ready: /TM_ATELIER enter/, settle: 3600 },
}
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
}
const ONLY = (process.env.ONLY ?? Object.keys(PLACES).join(',')).split(',')
const VPS = (process.env.VIEWPORTS ?? Object.keys(VIEWPORTS).join(',')).split(',')

const INIT = () => {
  const marks = []
  window.__tmMarks = marks
  const push = (kind, args) => {
    try { marks.push({ t: performance.now(), kind, text: args.map((a) => typeof a === 'string' ? a : String(a)).join(' ') }) } catch {}
  }
  for (const kind of ['log', 'warn', 'error']) {
    const orig = console[kind].bind(console)
    console[kind] = (...a) => { push(kind, a); return orig(...a) }
  }
  window.__tmFrames = []
  let last = performance.now()
  let firstRAF = true
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => raf((ts) => {
    if (firstRAF) { firstRAF = false; push('log', ['__first_raf ' + ts]) }
    const gap = ts - last
    if (gap > 0 && gap < 10000) window.__tmFrames.push({ t: ts, gap })
    last = ts
    return cb(ts)
  })
  window.__tmLoop = []
  new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__tmLoop.push({ start: e.startTime, dur: e.duration }) })
    .observe({ type: 'longtask', buffered: true })
  const tex = { live: 0, peak: 0, uploads: 0, compressed: 0, uncompressed: 0, deleted: 0, ms: 0, max_ms: 0, calls: {} }
  const binding = new WeakMap()
  window.__tmTex = tex
  const bytes = new WeakMap()
  const bpp = (f) => (f === 0x8051 || f === 0x8050 ? 3 : f === 0x8229 || f === 0x822b ? 1 : f === 0x822a || f === 0x822c ? 2 : 4)
  const put = (texture, key, n) => {
    const m = bytes.get(texture) ?? new Map()
    const old = m.get(key) ?? 0
    m.set(key, n)
    bytes.set(texture, m)
    tex.live += n - old
    if (tex.live > tex.peak) tex.peak = tex.live
  }
  const drop = (texture) => {
    const m = bytes.get(texture)
    if (!m) return
    for (const n of m.values()) tex.live -= n
    bytes.delete(texture)
  }
  const wrap = (proto, name) => {
    if (!proto || proto[`__tm_${name}`]) return
    const orig = proto[name]
    if (typeof orig !== 'function') return
    Object.defineProperty(proto, `__tm_${name}`, { value: true })
    proto[name] = function (...a) {
      const t0 = performance.now()
      try { return orig.apply(this, a) } finally {
        tex.ms += performance.now() - t0
        tex.calls[name] = (tex.calls[name] ?? 0) + 1
        if (name === 'texImage2D') {
          tex.uploads++; tex.uncompressed++
          const texture = binding.get(this)?.get(a[0]) ?? this
          if (a.length >= 9 && typeof a[3] === 'number') put(texture, 't' + a[0] + 'l' + a[1], a[3] * a[4] * bpp(a[2]))
          else if (a[5] && a[5].width) put(texture, 't' + a[0] + 'l' + a[1], a[5].width * a[5].height * bpp(a[2]))
        } else if (name === 'compressedTexImage2D') {
          tex.uploads++; tex.compressed++
          const data = a[6]
          // WebGL2's 9-argument form passes the whole WASM heap plus srcOffset/srcLength; the last
          // argument is the upload's byte length. Only the 7-argument form has a correctly-sized view.
          const n = typeof a[8] === 'number' ? a[8] : (data && (data.byteLength ?? data.length))
          const texture = binding.get(this)?.get(a[0]) ?? this
          if (n) put(texture, 't' + a[0] + 'l' + a[1], n)
        } else if (name === 'texStorage2D') {
          const levels = Math.max(1, a[1] | 0)
          let n = (a[3] | 0) * (a[4] | 0) * bpp(a[2])
          for (let i = 1; i < levels; i++) n += Math.max(1, (a[3] >> i) * (a[4] >> i) * bpp(a[2]))
          put(binding.get(this)?.get(a[0]) ?? this, 'storage', n)
        } else if (name === 'deleteTexture') {
          tex.deleted++; drop(a[0])
        }
      }
    }
  }
  const bind = (proto) => {
    if (!proto || proto.__tm_bindTexture) return
    const orig = proto.bindTexture
    if (typeof orig !== 'function') return
    Object.defineProperty(proto, '__tm_bindTexture', { value: true })
    proto.bindTexture = function (target, texture) {
      let m = binding.get(this)
      if (!m) { m = new Map(); binding.set(this, m) }
      m.set(target, texture)
      return orig.call(this, target, texture)
    }
  }
  for (const P of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
    bind(P)
    for (const name of ['texImage2D', 'compressedTexImage2D', 'texStorage2D', 'texSubImage2D', 'deleteTexture']) wrap(P, name)
  }
}

const DEBUG = process.env.DEBUG === '1'
const browser = await chromium.launch({
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit', '--autoplay-policy=no-user-gesture-required'],
})
const summary = []
for (const vpName of VPS) {
  const vp = VIEWPORTS[vpName]
  if (!vp) continue
  for (const placeName of ONLY) {
    const place = PLACES[placeName]
    if (!place) continue
    const ctx = await browser.newContext(vp)
    await ctx.addInitScript(INIT)
    const page = await ctx.newPage()
    const consoleLines = []
    page.on('console', (m) => { consoleLines.push([Date.now(), m.text()]); if (DEBUG) console.error('PAGE', m.type(), m.text()) })
    page.on('pageerror', (e) => { if (DEBUG) console.error('PAGEERROR', String(e)) })
    const t0 = Date.now()
    let error = null
    try {
      await page.goto(base + place.path, { waitUntil: 'domcontentloaded', timeout: 120000 })
      await page.waitForFunction((re) => window.__tmMarks?.some((m) => new RegExp(re).test(m.text)), place.ready.source, { timeout: 45000, polling: 100 })
      await page.waitForTimeout(place.settle)
      const before = await page.evaluate(() => ({
        marks: window.__tmMarks, frames: window.__tmFrames, longtasks: window.__tmLoop,
        tex: window.__tmTex, paints: performance.getEntriesByType('paint').map((p) => ({ name: p.name, start: p.startTime })),
        nav: (() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { start: n.startTime, responseEnd: n.responseEnd, domContentLoaded: n.domContentLoadedEventEnd, load: n.loadEventEnd } : null })(),
        heap: performance.memory ? { used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize } : null,
        canvas: (() => { const c = document.querySelector('canvas'); const r = c?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null })(),
      }))
      await page.evaluate(() => { try { Module.pauseMainLoop() } catch {} })
      await page.waitForTimeout(300)
      const shot = join(out, `${placeName}-${vpName}.png`)
      await page.screenshot({ path: shot, scale: 'css' })
      const ready = before.marks.filter((m) => place.ready.test(m.text)).at(0)
      const firstRAF = before.marks.find((m) => m.text.startsWith('__first_raf'))
      const long = before.longtasks.filter((e) => !ready || e.start <= ready.t + place.settle)
      const gaps = before.frames.filter((f) => !ready || f.t <= ready.t + place.settle).map((f) => f.gap).sort((a, b) => a - b)
      const q = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : null
      const rec = {
        label, place: placeName, viewport: vpName, error: null, shot,
        wall_ms: Date.now() - t0,
        nav: before.nav, paints: before.paints, first_raf: firstRAF?.t ?? null,
        ready_text: ready?.text ?? null, ready_ms: ready?.t ?? null,
        console: before.marks.map((m) => ({ t: m.t, text: m.text })),
        longtasks: { n: long.length, total_ms: long.reduce((s, e) => s + e.dur, 0), max_ms: Math.max(0, ...long.map((e) => e.dur)), p95_ms: q(long.map((e) => e.dur).sort((a, b) => a - b), 0.95) },
        frame_gaps: { n: gaps.length, max_ms: gaps.at(-1) ?? null, p95_ms: q(gaps, 0.95), p99_ms: q(gaps, 0.99) },
        texture: { ...before.tex, peak_mb: before.tex.peak / 1e6, live_mb: before.tex.live / 1e6, ms: before.tex.ms },
        heap: before.heap, canvas: before.canvas,
      }
      summary.push(rec)
      console.log(`${label} ${placeName}/${vpName}: ready ${rec.ready_ms?.toFixed(0)}ms long max ${rec.longtasks.max_ms.toFixed(0)}ms p95 gap ${rec.frame_gaps.p95_ms?.toFixed(1)}ms peak tex ${rec.texture.peak_mb.toFixed(1)}MB (${rec.texture.compressed} compressed / ${rec.texture.uncompressed} uncompressed uploads)`)
    } catch (e) {
      error = String(e?.message ?? e)
      console.error(consoleLines.slice(-20).map((l) => l[1]).join('\n'))
      summary.push({ label, place: placeName, viewport: vpName, error })
      console.error(`${label} ${placeName}/${vpName}: FAIL ${error}`)
    }
    await ctx.close()
  }
}
await browser.close()
server.close()
const metricsPath = join(out, 'metrics.json')
const prev = process.env.MERGE === '1' && existsSync(metricsPath) ? (JSON.parse(await readFile(metricsPath, 'utf8')).places ?? []) : []
await writeFile(metricsPath, JSON.stringify({ label, root, places: [...prev, ...summary] }, null, 2))
console.log(`wrote ${join(out, 'metrics.json')}`)
