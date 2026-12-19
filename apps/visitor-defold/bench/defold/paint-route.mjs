// Painting route on a shaped link, with the CDN shaped too and optional art faults: one visit walks past
// four paintings, taps one (preferring one still loading), reopens it, scrolls fast, leaves the hall through
// the atelier and comes back. Times, bytes, duplicate downloads, retries and frame times per visit.
//
// Needs html5 builds with the test hooks (TM_ART / TM_VIEWER / TM_STATS probes and the "where" hook):
//   SETTINGS=bench/defold/test-hooks.settings VARIANT=debug scripts/build.sh html5 <bundle dir>
//
// Usage (from apps/visitor-defold):
//   BASE=<api origin> BEFORE=<bundle dir> AFTER=<bundle dir> OUT=<fresh dir> [RUNS=fast,1.5,0.4]
//     [FAULT=none|jpg403|jpgdown|alldown] [REPS=3] [WARM=1] [TM_GPU=1] node bench/defold/paint-route.mjs
// Through the shared gate: /home/shan/tiny-museum/.omc/gate/gate.sh node bench/defold/paint-route.mjs
//
// CDN shaping: the API names artist art by absolute CDN URL (hall/pieces JSON, /api/media redirects). The
// local server rewrites those URLs in proxied API bodies and redirect Locations to
// http://127.0.0.1:<port>/__cdn/<host>/<path>, and serves /__cdn/ by fetching the CDN in node (following
// redirects) for every request, through the same shaped link (no in-process cache). This replaces
// context.route on purpose: Playwright turns the browser's HTTP cache off when any route is installed,
// which would make WARM meaningless. Any https request the page still makes to another host is counted
// as unshapedExternal (should be 0).
// Re-entry: the hall's atelier door (TM_WHERE door-atelier, else x=-3.6) into the atelier, then the
// atelier's own door (world -3.1, 1.344, lua/atelier.lua entrance) back to the hall (TM_ROOM enter hall N).
// The atelier pack goes through the shaped link too; it is not counted in bytesArt.
// The browser is emulation (Playwright Chromium, 390x844 at DPR 3, touch); it is not a phone.
import { createServer, request as httpRequest } from 'node:http'
import { createRequire } from 'node:module'
import { request as httpsRequest } from 'node:https'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'
import { outDir } from '../out-dir.mjs'
import { link } from './shaped-link.mjs'

// playwright from this checkout, else from the main repo's node_modules (worktrees have none).
const { chromium } = await import('playwright').catch(() => createRequire('/home/shan/tiny-museum/package.json')('playwright'))

const HERE = new URL('.', import.meta.url).pathname
const BASE = process.env.BASE
if (!BASE) throw new Error('BASE=<api origin> is required')
const BASE_HOST = new URL(BASE).host
const SIDES = { before: process.env.BEFORE, after: process.env.AFTER }
const RUNS = (process.env.RUNS ?? 'fast,1.5,0.4').split(',')
const FAULT = process.env.FAULT ?? 'none'
if (!['none', 'jpg403', 'jpgdown', 'alldown'].includes(FAULT)) throw new Error(`FAULT=${FAULT}?`)
const REPS = Number(process.env.REPS ?? 3)
const WARM = process.env.WARM === '1'
const ROUTE_MS = Number(process.env.ROUTE_MS ?? 120000)
const ROOM_MS = Number(process.env.ROOM_MS ?? 240000) // the atelier pack at 0.4 Mbit/s takes ~2 min
const RECOVER_MS = Number(process.env.RECOVER_MS ?? 60000)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`)
const PROFILES = { fast: null, '1.5': { bps: 1.5e6 / 8, latency: 150 }, '0.4': { bps: 0.4e6 / 8, latency: 400 } }
for (const r of RUNS) if (!(r in PROFILES)) throw new Error(`RUNS: unknown profile ${r}`)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg', '.zip': 'application/zip' }
const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required', ...(process.env.TM_GPU ? ['--use-angle=gl-egl'] : [])]
const W = 390, H = 844
const UPSTREAM_HEADERS = ['content-type', 'cache-control', 'etag', 'last-modified', 'expires']

// GET a URL in node; follow redirects (CDN) or not (API, where the page follows them itself).
function fetchUrl(url, headers = {}, follow = false, hops = 0) {
  const u = new URL(url)
  const req = u.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((ok, fail) => {
    const r = req(u, { method: 'GET', headers: { 'user-agent': 'TinyMuseums paint-route bench', ...headers } }, (res) => {
      if (follow && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) {
        res.resume()
        return fetchUrl(new URL(res.headers.location, u).href, headers, true, hops + 1).then(ok, fail)
      }
      const parts = []
      res.on('data', (d) => parts.push(d))
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }))
      res.on('error', fail)
    })
    r.on('error', fail)
    r.end()
  })
}

// Absolute art URLs on another https host move onto this server's /__cdn/ so they share the shaped link.
const looksArt = (path) => /\/artists\/|derivatives|\.(jpe?g|png|webp)(\?|$)/i.test(path)
function rewriteCdn(text, port) {
  return text.replace(/https:\/\/([a-z0-9.-]+)(\/[^"\s\\]*)/gi, (m, host, path) =>
    host === BASE_HOST || !looksArt(path) ? m : `http://127.0.0.1:${port}/__cdn/${host}${path}`)
}

const isArtJpg = (p) => /\/artists\/.*\/derivatives\/.*\.jpe?g$/i.test(p)
const isArt = (e) => e.cdn || /^\/api\/media\/(pieces|artists)\//.test(e.path) || /^\/pieces\/piece-.*\.png$/.test(e.path)
const isPack = (e) => /\.(zip|arcd|arci|dmanifest|pack)$/.test(e.path) || /\/packs?\//.test(e.path)

function serve(bundle, L, state) {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const path = decodeURIComponent(u.pathname)
    const cdn = path.startsWith('/__cdn/')
    const entry = { t: Date.now(), path, query: u.search, url: path + u.search, cdn, visit: state.visit }
    L.log.push(entry)
    if (L.offline) { entry.refused = true; return res.destroy() }
    // Faults: on the CDN, on /api/media and (alldown) on the bundle's own paintings.
    const art = isArt(entry), jpg = isArtJpg(path)
    if ((state.fault === 'jpgdown' && jpg) || (state.fault === 'alldown' && art)) { entry.refused = true; entry.status = 0; return res.destroy() }
    if (state.fault === 'jpg403' && jpg) { entry.status = 403; return L.send(res, 403, { 'content-type': 'text/plain' }, Buffer.alloc(0), entry) }
    const port = server.address().port
    const cond = {}
    for (const h of ['if-none-match', 'if-modified-since']) if (req.headers[h]) cond[h] = req.headers[h]
    try {
      if (cdn) {
        const [, , host, ...rest] = path.split('/')
        const r = await fetchUrl(`https://${host}/${rest.join('/')}${u.search}`, cond, true)
        entry.status = r.status
        const headers = { 'content-type': r.headers['content-type'] ?? 'application/octet-stream' }
        for (const h of UPSTREAM_HEADERS) if (r.headers[h]) headers[h] = r.headers[h]
        return L.send(res, r.status, headers, r.body, entry)
      }
      if (path.startsWith('/api/') || path === '/museum') {
        const r = await fetchUrl(new URL(path + u.search, BASE).href, { ...cond, ...(req.headers.rsc ? { RSC: req.headers.rsc } : {}) })
        let body = r.body
        const type = r.headers['content-type'] ?? 'application/octet-stream'
        if (/json|text/.test(type) && body.length) body = Buffer.from(rewriteCdn(body.toString(), port))
        entry.status = r.status
        const headers = { 'content-type': type }
        for (const h of UPSTREAM_HEADERS) if (r.headers[h]) headers[h] = r.headers[h]
        if (!headers['cache-control']) headers['cache-control'] = 'no-store'
        if (r.headers.location) headers.location = rewriteCdn(new URL(r.headers.location, BASE).href, port).replace(new URL(BASE).origin, `http://127.0.0.1:${port}`)
        return L.send(res, r.status, headers, body, entry)
      }
      const file = join(bundle, normalize(path === '/' ? '/index.html' : path))
      if (!file.startsWith(bundle) || !existsSync(file)) { entry.status = 404; return L.send(res, 404, {}, Buffer.alloc(0), entry) }
      entry.status = 200
      // A static host's short cache, so a warm visit can use the HTTP cache for the bundle too.
      return L.send(res, 200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=300' }, await readFile(file), entry)
    } catch (e) {
      entry.status = 502; entry.error = String(e)
      if (!res.headersSent) res.writeHead(502).end()
    }
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)))
}

// rAF frame times and heap peaks, from page load; collected at the end of a visit.
const RECORDER = () => {
  const r = { frames: [], mark: 0, js: 0, wasm: 0 }
  window.__tmRec = r
  let last = 0
  const tick = (t) => { if (last) r.frames.push(t - last); last = t; requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  setInterval(() => {
    r.js = Math.max(r.js, performance.memory?.usedJSHeapSize ?? 0)
    try { r.wasm = Math.max(r.wasm, window.Module?.HEAPU8?.length ?? 0) } catch { /* not reachable */ }
  }, 500)
}

// The viewer's art on screen: "TM_VIEWER image <id> WxH" or "first wall", not "image source"/"image failed".
const VIEWER_SHOWN = /^TM_VIEWER (image (?!source |failed)|first wall )/
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }

async function visit(page, L, state, { side, run, rep, mode }) {
  const profile = PROFILES[run]
  const tag = `${side}-${run}-${FAULT}-${mode}-${rep}`
  const tm = []
  state.tm = { tag, tm }
  const unshaped = []
  const onConsole = (m) => { const t = m.text(); if (t.startsWith('TM_')) tm.push({ t: Date.now(), line: t }) }
  const onRequest = (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.hostname !== '127.0.0.1') unshaped.push(r.url()) }
  page.on('console', onConsole); page.on('request', onRequest)
  const wait = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(50); return cond() }
  const seen = (re, from = 0) => tm.find((x) => x.t >= from && re.test(x.line))
  const last = (re) => [...tm].reverse().find((x) => re.test(x.line))
  const camera = () => Number(last(/camera=/)?.line.match(/camera=([-\d.]+)/)[1] ?? 0)
  const shots = {}
  const shot = async (name) => { shots[name] = `${OUT}/${tag}-${name}.png`; await page.screenshot({ path: shots[name] }).catch(() => {}) }
  const where = async () => {
    const from = Date.now()
    await page.evaluate(() => { window.__tmHook = 'where' })
    await wait(() => seen(/^TM_WHERE character /, from), 5000)
    const boxes = new Map(), at = {}
    for (const x of tm.filter((x) => x.t >= from)) {
      const p = x.line.split(' ')
      if (p[0] === 'TM_ART_BOX') boxes.set(p[1], { id: p[1], name: `piece-${p[1].slice(0, 8)}`, x: +p[2], y: +p[3], w: +p[4], h: +p[5] })
      if (p[0] === 'TM_WHERE') at[p[1]] = { x: +p[2], y: +p[3] }
    }
    return { boxes, at }
  }
  const rect = async () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const toScreen = async (p, cam) => {
    const r = await rect()
    const fh = Math.max(6.4, 3.6 / (r.w / r.h)), camY = fh * (0.7766 - 0.5)
    return { x: r.x + r.w / 2 + (p.x - cam) * r.h / fh, y: r.y + r.h / 2 - (p.y - camY) * r.h / fh }
  }
  // Hall walking: hold an arrow until the camera (TM_STATS, once a second) is within slack of x.
  const goTo = async (x, slack = 0.4) => {
    for (let i = 0; i < 6 && Math.abs(camera() - x) > slack; i++) {
      const key = camera() < x ? 'ArrowRight' : 'ArrowLeft'
      await page.keyboard.down(key)
      await wait(() => (key === 'ArrowRight' ? camera() >= x - slack : camera() <= x + slack), 30000)
      await page.keyboard.up(key)
      await page.waitForTimeout(1200)
    }
    return camera()
  }
  // Before a tap: the hall's goto hook puts the visitor (and camera) exactly at x; arrows overshoot, the
  // camera being read only once a second. Returns the camera from a fresh TM_STATS.
  const settle = async (x) => {
    await page.evaluate((h) => { window.__tmHook = h }, `goto:${x}`)
    await page.waitForTimeout(1500)
    const t = Date.now()
    await wait(() => seen(/^TM_STATS .*camera=/, t), 2500)
    return camera()
  }
  const closeViewer = async (from) => {
    await page.keyboard.press('Escape')
    if (!await wait(() => seen(/^TM_VIEWER (close|anim close)/, from), 4000)) { await page.keyboard.press('Escape'); await wait(() => seen(/^TM_VIEWER (close|anim close)/, from), 4000) }
    await page.waitForTimeout(1200)
  }

  const visitStart = Date.now()
  state.visit = tag
  state.fault = FAULT
  // Test-hook builds open straight on the hall (lua/route.lua M.initial: a test page keeps the old start):
  // the engine loads at full speed and Start is the hall's entry (TM_ROOM enter hall), where the shaped
  // link takes over, as Start Visit does after the landing. A build that shows the landing first keeps
  // that flow: the landing at full speed, then Enter on the shaped link.
  L.profile = null
  const logFrom = L.log.length
  if (mode === 'cold') await page.goto(state.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  else await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(() => seen(/^TM_LANDING open|^TM_ROOM enter hall/), 120000)
  state.landing = Boolean(seen(/^TM_LANDING open/))
  if (state.landing) await page.waitForTimeout(1500)
  L.profile = profile
  const start = state.landing ? Date.now() : (seen(/^TM_ROOM enter hall/)?.t ?? Date.now())
  const initialDownloadBytes = L.log.slice(logFrom).filter((e) => e.t < start).reduce((n, e) => n + (e.bytes ?? 0), 0)
  if (state.landing) {
    await page.evaluate(() => { if (window.__tmRec) { window.__tmRec.mark = window.__tmRec.frames.length } })
    await page.keyboard.press('Enter')
  }
  await wait(() => seen(/^TM_PAGE 0 /, start), ROUTE_MS)
  // Peanut's welcome talk (TM_WELCOME) opens over the hall on a first visit: Escape ("back") closes it.
  await wait(() => seen(/^TM_(GUIDE|WELCOME) line/, start), 5000)
  for (let i = 0; i < 3 && seen(/^TM_(GUIDE|WELCOME) line/, start) && !seen(/^TM_GUIDE closed|^TM_WELCOME done/, start); i++) {
    await page.keyboard.press('Escape')
    await wait(() => seen(/^TM_GUIDE closed|^TM_WELCOME done/, start), 2000)
  }
  await page.mouse.click(W / 2, 80)
  const firstArt = () => seen(/^TM_ART piece-/, start)

  // Walk right past four paintings, asking where they are as more of the wall spawns.
  let { boxes, at } = await where()
  const x0 = camera()
  const ahead = () => [...boxes.values()].filter((b) => b.x > x0 - 0.5).sort((a, b) => a.x - b.x)
  for (let i = 0; i < 12 && ahead().length < 4; i++) {
    await goTo((ahead().at(-1)?.x ?? camera()) + 3)
    const w = await where(); for (const [k, v] of w.boxes) boxes.set(k, v); Object.assign(at, w.at)
  }
  const four = ahead().slice(0, 4)
  if (four.length) await goTo(four.at(-1).x + 1.5)
  const walkedAt = Date.now()
  if (firstArt()) await shot('first-painting')

  let reconnect = null
  if (FAULT === 'alldown') {
    await shot('before-reconnect')
    const t = Date.now()
    state.fault = 'none'
    const ok = await wait(() => seen(/^TM_ART_RECOVER|^TM_ART piece-/, t), RECOVER_MS)
    const hit = seen(/^TM_ART_RECOVER|^TM_ART piece-/, t)
    reconnect = { atMs: t - start, recovered: ok, toArtMs: ok ? hit.t - t : null, marker: hit?.line ?? null, timeout: !ok }
    await shot('after-reconnect')
  }
  await wait(firstArt, ROUTE_MS)
  if (!shots['first-painting'] && firstArt()) await shot('first-painting')

  // The painting to tap: the first of the four whose TM_ART has not appeared yet, else the 4th.
  const shown = (b) => tm.some((x) => x.line.startsWith(`TM_ART ${b.name} `))
  const target = four.find((b) => !shown(b)) ?? four.at(-1)
  let tapToViewerVisible = null, reopenToViewerVisible = null, targetLoadingAtTap = null
  if (target) {
    await goTo(target.x, 0.3)
    await settle(target.x)
    targetLoadingAtTap = !shown(target)
    const pt = await toScreen(target, camera())
    const tap = Date.now()
    await page.touchscreen.tap(pt.x, pt.y)
    const v1 = await wait(() => seen(VIEWER_SHOWN, tap), ROUTE_MS) ? seen(VIEWER_SHOWN, tap) : null
    tapToViewerVisible = v1 ? v1.t - tap : null
    await page.waitForTimeout(1500)
    await shot('viewer')
    await closeViewer(tap)
    const re = Date.now()
    await page.touchscreen.tap(pt.x, pt.y)
    const v2 = await wait(() => seen(VIEWER_SHOWN, re), ROUTE_MS) ? seen(VIEWER_SHOWN, re) : null
    reopenToViewerVisible = v2 ? v2.t - re : null
    await page.waitForTimeout(800)
    await closeViewer(re)
  }

  // Scroll fast: hold right then left, about 2 s.
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1000); await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1000); await page.keyboard.up('ArrowLeft')
  await page.waitForTimeout(1200)

  // Leave through the atelier door and come back through the atelier's own door.
  const w2 = await where(); Object.assign(at, w2.at)
  const door = at['door-atelier'] ?? { x: -3.6, y: 1.2 }
  await goTo(door.x, 0.3)
  await settle(door.x)
  const leaveTap = Date.now()
  const dpt = await toScreen(door, camera())
  await page.touchscreen.tap(dpt.x, dpt.y)
  const inAtelier = await wait(() => seen(/^TM_ROOM enter atelier/, leaveTap), ROOM_MS)
  let reentryTap = null, hallAgain = null, reentryNote = inAtelier ? null : 'atelier never entered'
  if (inAtelier) {
    await page.waitForTimeout(2500)
    // Atelier camera from a calibration tap on the wall above the door, centred (TM_TAP world x = camera x),
    // with a held press as lab-atelier (a click's down and up in one frame is not a tap there). Not at the
    // top: on an upright phone the HUD's mail button sits there.
    const press = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up() }
    const tapX = async () => {
      for (let i = 0; i < 6; i++) {
        const t = Date.now()
        await press(W / 2, 150)
        if (await wait(() => seen(/^TM_TAP /, t), 1500)) return Number(seen(/^TM_TAP /, t).line.split(' ')[1])
      }
      return null
    }
    // To the atelier's door: its warp hook (main/atelier/atelier.script), then the camera from a tap.
    const warpAt = Date.now()
    await page.evaluate(() => { window.__tmAtelier = 'warp -3.1' })
    await wait(() => seen(/^TM_ATELIER warp /, warpAt), 3000)
    await page.waitForTimeout(1500)
    let cam = await tapX()
    if (cam == null) reentryNote = 'no TM_TAP in the atelier'
    else {
      const ap = await toScreen({ x: -3.1, y: 1.344 }, cam)
      reentryTap = Date.now()
      await press(ap.x, ap.y)
      hallAgain = await wait(() => seen(/^TM_ROOM enter hall [2-9]/, reentryTap), ROOM_MS) ? seen(/^TM_ROOM enter hall [2-9]/, reentryTap) : null
      if (!hallAgain) reentryNote = 'atelier door did not return to the hall'
    }
  }
  const artAgain = hallAgain && await wait(() => seen(/^TM_ART piece-/, hallAgain.t), ROUTE_MS) ? seen(/^TM_ART piece-/, hallAgain.t) : null
  await page.waitForTimeout(1000)
  await shot('end')
  const rec = await page.evaluate(() => window.__tmRec ? { frames: window.__tmRec.frames.slice(window.__tmRec.mark), js: window.__tmRec.js, wasm: window.__tmRec.wasm } : null).catch(() => null)
  page.off('console', onConsole); page.off('request', onRequest)
  L.profile = null

  // Network accounting for this visit (after Start).
  const log = L.log.slice(logFrom).filter((e) => e.t >= start)
  const done200 = new Map(), failedAt = new Map()
  let repeatsOfFailedUrl = 0
  for (const e of log) {
    if (failedAt.has(e.url) && e.t > failedAt.get(e.url)) repeatsOfFailedUrl++
    if (e.status >= 400 && e.status < 500 && !failedAt.has(e.url)) failedAt.set(e.url, e.t)
    if (e.status === 200 && e.end && !e.aborted && !e.killed) done200.set(e.url, (done200.get(e.url) ?? 0) + 1)
  }
  const dups = [...done200].filter(([, n]) => n > 1)
  const tmCount = {}
  for (const x of tm.filter((x) => x.t >= start)) { const k = x.line.match(/^TM_ART_([A-Z]+)/)?.[1]; if (k) tmCount[k] = (tmCount[k] ?? 0) + 1 }
  const ms = (a, b) => (a != null && b != null ? b - a : null)
  const frames = rec?.frames ?? []
  return {
    side, run, fault: FAULT, mode, rep, profile,
    startToFirstPainting: ms(start, firstArt()?.t), walkMs: walkedAt - start,
    target: target?.name ?? null, targetLoadingAtTap, tapToViewerVisible, reopenToViewerVisible,
    reentryToFirstPainting: ms(hallAgain?.t, artAgain?.t), reentryTapToFirstPainting: ms(reentryTap, artAgain?.t), reentryNote,
    reconnect,
    landing: state.landing, initialDownloadBytes,
    bytesTotal: log.reduce((n, e) => n + (e.sent ?? e.bytes ?? 0), 0),
    bytesArt: log.filter(isArt).reduce((n, e) => n + (e.sent ?? e.bytes ?? 0), 0),
    bytesPack: log.filter(isPack).reduce((n, e) => n + (e.sent ?? e.bytes ?? 0), 0),
    requests: log.length, shapedCdnRequests: log.filter((e) => e.cdn).length, unshapedExternal: [...new Set(unshaped)].length, unshapedSample: [...new Set(unshaped)].slice(0, 5),
    artSample: [...new Set(log.filter(isArt).map((e) => e.url))].slice(0, 5),
    duplicateDownloads: dups.reduce((n, [, c]) => n + c - 1, 0), duplicateUrls: dups.slice(0, 20).map(([u, c]) => `${c}x ${u}`),
    failedRequests: log.filter((e) => e.refused || e.killed || e.aborted || (e.status >= 400)).length, repeatsOfFailedUrl,
    failedSample: [...new Set(log.filter((e) => e.refused || e.killed || e.aborted || (e.status >= 400)).map((e) => `${e.status ?? '-'}${e.aborted ? ' aborted' : ''} ${e.url}`))].slice(0, 8),
    tmArt: tmCount,
    frameTimeP50: pct(frames, 0.5), frameTimeP95: pct(frames, 0.95), frames: frames.length,
    peakJsHeap: rec?.js ?? null, peakWasmHeap: rec?.wasm || null,
    durationMs: Date.now() - visitStart, shots,
  }
}

const results = []
const ctxOpts = { viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, args: LAUNCH_ARGS }
for (const run of RUNS) {
  for (const [side, bundle] of Object.entries(SIDES)) {
    if (!bundle) continue
    for (let rep = 1; rep <= REPS; rep++) {
      // One server (one origin, so the warm visit's cache keys match) and one fresh profile per cold visit.
      const L = link()
      const state = { fault: FAULT, visit: null }
      const server = await serve(resolve(bundle), L, state)
      state.url = `http://127.0.0.1:${server.address().port}/?tm=1&nodebug`
      const dir = await mkdtemp(join(tmpdir(), 'paint-route-'))
      let ctx = null
      try {
        ctx = await chromium.launchPersistentContext(dir, ctxOpts)
        await ctx.addInitScript(RECORDER)
        const page = ctx.pages()[0] ?? await ctx.newPage()
        for (const mode of WARM ? ['cold', 'warm'] : ['cold']) {
          try { results.push(await visit(page, L, state, { side, run, rep, mode })) } catch (e) { L.profile = null; results.push({ side, run, fault: FAULT, mode, rep, error: String(e) }) }
          // The visit's TM_ probe lines, for checking a route step by hand.
          if (state.tm) await writeFile(`${OUT}/${state.tm.tag}-tm.log`, state.tm.tm.map((x) => `${x.t} ${x.line}`).join('\n'))
          const r = results.at(-1)
          console.log(r.error ? `${side} ${run} ${mode} #${rep} error: ${r.error}` :
            `${side} ${run} ${mode} #${rep} first=${r.startToFirstPainting} tap=${r.tapToViewerVisible} reopen=${r.reopenToViewerVisible} reentry=${r.reentryToFirstPainting} cdn=${r.shapedCdnRequests} dup=${r.duplicateDownloads}`)
        }
      } finally {
        await ctx?.close().catch(() => {})
        server.close()
        await rm(dir, { recursive: true, force: true })
      }
    }
  }
}
await writeFile(`${OUT}/paint-route.json`, JSON.stringify(results, null, 2))

const med = (xs) => { const v = xs.filter((x) => typeof x === 'number'); return v.length ? pct(v, 0.5) : null }
const s = (v) => (v == null ? '-' : (v / 1000).toFixed(2))
const mb = (v) => (v == null ? '-' : (v / 1e6).toFixed(2))
const groups = new Map()
for (const r of results) { const k = [r.side, r.run, r.fault, r.mode].join('|'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r) }
const rows = [...groups].map(([k, rs]) => {
  const ok = rs.filter((r) => !r.error)
  const m = (f) => med(ok.map(f))
  const tmKeys = ['RETRY', 'WAIT', 'FAIL', 'DEAD', 'FALLBACK', 'UNAVAILABLE', 'RECOVER'].map((x) => `${x[0]}${x.slice(1).toLowerCase()} ${m((r) => r.tmArt[x] ?? 0)}`).join(', ')
  const rc = ok.filter((r) => r.reconnect)
  return `| ${k.split('|').join(' | ')} | ${ok.length}/${rs.length} | ${s(m((r) => r.startToFirstPainting))} | ${s(m((r) => r.tapToViewerVisible))} | ${s(m((r) => r.reopenToViewerVisible))} | ${s(m((r) => r.reentryToFirstPainting))} | ` +
    `${rc.length ? `${rc.filter((r) => r.reconnect.recovered).length}/${rc.length} in ${s(med(rc.map((r) => r.reconnect.toArtMs)))}` : '-'} | ` +
    `${mb(m((r) => r.bytesTotal))} / ${mb(m((r) => r.bytesArt))} | ${mb(m((r) => r.initialDownloadBytes))} | ${m((r) => r.shapedCdnRequests)} | ${m((r) => r.duplicateDownloads)} | ` +
    `${m((r) => r.failedRequests)} / ${m((r) => r.repeatsOfFailedUrl)} | ${tmKeys} | ${m((r) => r.frameTimeP50)?.toFixed(1) ?? '-'} / ${m((r) => r.frameTimeP95)?.toFixed(1) ?? '-'} | ${mb(m((r) => r.peakJsHeap))} / ${mb(m((r) => r.peakWasmHeap))} |`
})
await writeFile(`${OUT}/paint-route.md`, [
  `Device: Playwright Chromium emulation 390x844 DPR 3, touch${process.env.TM_GPU ? ', GPU (--use-angle=gl-egl)' : ', default GL'}. Shaped link covers the bundle, the API and the CDN (/__cdn/). Medians; seconds unless noted; n = ok/total samples.`, '',
  '| side | profile | fault | visit | n | Start to first painting | tap to viewer | reopen to viewer | re-entry to first painting | reconnect recovered | MB total / art | MB before Start | CDN requests | duplicate downloads | failed / repeats of failed URL | TM_ART_* | frame ms p50 / p95 | peak MB JS / wasm |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n'))
console.log(`wrote ${OUT}/paint-route.md`)
