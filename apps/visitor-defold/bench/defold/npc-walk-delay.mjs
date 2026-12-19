// Late walk sheets: does an NPC glide (moves in its idle pose) while its walk sheet is still on the way?
// Every /pieces/npc-*-walk.png response is held for DELAY_MS (idle sheets come as usual); the visitor enters
// the hall and stands still, and once an NPC is shown the page is filmed for 8 s.
//
// Needs an html5 build with the test hooks (TM_NPC shown / TM_NPC face probes):
//   SETTINGS=bench/defold/test-hooks.settings VARIANT=debug scripts/build.sh html5 <bundle dir>
// Usage (from apps/visitor-defold):
//   BASE=<api origin> BUNDLE=<bundle dir> (or BEFORE=/AFTER=) OUT=<fresh dir> [DELAY_MS=60000] [PROFILE=1.5]
//     [TM_GPU=1] node bench/defold/npc-walk-delay.mjs
//
// Where the NPC is: the test builds' "TM_NPC face <id> cx cy w h" probe (lua/npc_hit.lua: the tap box, centre
// in CSS px from the canvas's top-left, twice a second), interpolated between probes. Without that probe the
// NPC is found by frame difference against the median frame (the background, the camera being still).
// Frames: CDP Page.screencast at CSS size, sampled every 100 ms by their own timestamps.
// Per frame: centroidX, displacement (from the previous frame), poseDiff = mean abs grey difference of the
// NPC's box in this frame and the previous one, the previous box shifted by the centroid delta (refined to the best match), counted only
// on pixels that are sprite (differ from the background) in both. Only frames where it moves count. Verdict:
// over >= 5 moving frames and > 40 px of travel, "walks" when the median poseDiff is >= POSE_T, else "glides"
// (stride = poseDiff autocorrelation, reported only). The filmed NPC is the one that moves most on screen:
// windows of FILM_MS start when a face probe moves and repeat until one travels > 100 px (WINDOWS_MS cap).
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { extname, join, normalize, resolve } from 'node:path'
import { outDir } from '../out-dir.mjs'
import { link } from './shaped-link.mjs'

// playwright and sharp from this checkout, else from the main repo's node_modules (worktrees have none).
const need = async (name) => {
  try { return await import(name) } catch { return createRequire('/home/shan/tiny-museum/package.json')(name) }
}
const { chromium } = await need('playwright')
const sharp = (await need('sharp')).default ?? (await need('sharp'))

const HERE = new URL('.', import.meta.url).pathname
const BASE = process.env.BASE
if (!BASE) throw new Error('BASE=<api origin> is required')
const SIDES = process.env.BUNDLE ? { bundle: process.env.BUNDLE } : { before: process.env.BEFORE, after: process.env.AFTER }
const DELAY_MS = Number(process.env.DELAY_MS ?? 60000)
const PROFILES = { fast: null, '1.5': { bps: 1.5e6 / 8, latency: 150 }, '0.4': { bps: 0.4e6 / 8, latency: 400 } }
const PROFILE = process.env.PROFILE ?? '1.5'
if (!(PROFILE in PROFILES)) throw new Error(`PROFILE=${PROFILE}?`)
const FILM_MS = 8000, STEP_MS = 100
const POSE_T = Number(process.env.POSE_T ?? 4)
// Juno ("button") draws from sheets bundled in the game (main/npcs/npcs.script `bundled`): no walk sheet
// to wait for, so never the NPC under test.
const BUNDLED = new Set(['button'])
const MOVE_PX = 100, WINDOWS_MS = Number(process.env.WINDOWS_MS ?? 90000)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg', '.zip': 'application/zip' }
const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required', ...(process.env.TM_GPU ? ['--use-angle=gl-egl'] : [])]
const W = 390, H = 844

function fetchBase(path, headers = {}) {
  const u = new URL(path, BASE)
  const req = u.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((ok, fail) => {
    const r = req(u, { method: 'GET', headers: { 'user-agent': 'TinyMuseums npc-walk-delay bench', ...headers } }, (res) => {
      const parts = []
      res.on('data', (d) => parts.push(d))
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }))
    })
    r.on('error', fail)
    r.end()
  })
}

function serve(bundle, L, held) {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const path = decodeURIComponent(u.pathname)
    const entry = { t: Date.now(), path }
    L.log.push(entry)
    try {
      if (/^\/pieces\/npc-.*-walk\.png$/.test(path)) {
        // Held DELAY_MS from the request and from Start, whichever is later: the engine asks for the walk
        // sheets on the landing, and a hold that ran out before the hall would film nothing.
        const h = { path, t: entry.t }
        held.push(h)
        while (!(L.startAt && Date.now() >= L.startAt + DELAY_MS && Date.now() >= entry.t + DELAY_MS)) await new Promise((ok) => setTimeout(ok, 100))
        h.released = Date.now()
        if (res.destroyed) { entry.aborted = true; return }
      }
      if (path.startsWith('/api/') || path === '/museum') {
        const r = await fetchBase(path + u.search, req.headers.rsc ? { RSC: req.headers.rsc } : {})
        entry.status = r.status
        const headers = { 'content-type': r.headers['content-type'] ?? 'application/octet-stream', 'cache-control': 'no-store' }
        if (r.headers.location) headers.location = r.headers.location
        return L.send(res, r.status, headers, r.body, entry)
      }
      const file = join(bundle, normalize(path === '/' ? '/index.html' : path))
      if (!file.startsWith(bundle) || !existsSync(file)) { entry.status = 404; return L.send(res, 404, {}, Buffer.alloc(0), entry) }
      entry.status = 200
      return L.send(res, 200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }, await readFile(file), entry)
    } catch (e) {
      entry.status = 502; entry.error = String(e)
      if (!res.headersSent && !res.destroyed) res.writeHead(502).end()
    }
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)))
}

async function grey(buf) {
  const { data, info } = await sharp(buf).greyscale().raw().toBuffer({ resolveWithObject: true })
  return { data, w: info.width, h: info.height }
}

function analyse(frames, faceAt, scale, byDiff) {
  const { w, h } = frames[0]
  // Background: the per-pixel median over the window (the camera is still, the NPC moves through).
  const bg = new Uint8Array(w * h), col = new Uint8Array(frames.length)
  for (let i = 0; i < w * h; i++) {
    for (let k = 0; k < frames.length; k++) col[k] = frames[k].data[i]
    col.sort(); bg[i] = col[frames.length >> 1]
  }
  const fg = (f, i) => Math.abs(f.data[i] - bg[i]) > 24
  const boxes = frames.map((f) => {
    const b = faceAt(f.t)
    if (b) return { cx: b.cx * scale, cy: b.cy * scale, w: b.w * scale, h: b.h * scale, from: 'probe' }
    if (!byDiff) return null // probed NPC off screen this frame
    // No probe: the bounding box of what differs from the background.
    let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (fg(f, y * w + x)) { n++; sx += x; sy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    return n > 20 ? { cx: sx / n, cy: sy / n, w: x1 - x0 + 1, h: y1 - y0 + 1, from: 'diff' } : null
  })
  const rows = []
  for (let k = 0; k < frames.length; k++) {
    const b = boxes[k], p = boxes[k - 1]
    const row = { t: frames[k].t - frames[0].t, centroidX: b ? +b.cx.toFixed(1) : null, displacement: null, poseDiff: null, box: b?.from ?? null }
    if (b && p) {
      row.displacement = +(b.cx - p.cx).toFixed(1)
      const dx0 = Math.round(b.cx - p.cx), dy0 = Math.round(b.cy - p.cy)
      const hw = Math.round(Math.max(b.w, p.w) / 2), hh = Math.round(Math.max(b.h, p.h) / 2)
      // The probes are 500 ms apart and interpolated, so the shift is refined: the best match within
      // +-4 px x, +-2 px y. A glide (the same cel translated) then matches almost exactly; a stride does not.
      let best = null
      for (let ddy = -2; ddy <= 2; ddy++) for (let ddx = -4; ddx <= 4; ddx++) {
        const dx = dx0 + ddx, dy = dy0 + ddy
        let sum = 0, n = 0
        for (let y = Math.round(b.cy) - hh; y <= Math.round(b.cy) + hh; y++) for (let x = Math.round(b.cx) - hw; x <= Math.round(b.cx) + hw; x++) {
          const px = x - dx, py = y - dy
          if (x < 0 || y < 0 || x >= w || y >= h || px < 0 || py < 0 || px >= w || py >= h) continue
          const i = y * w + x, j = py * w + px
          // Sprite in both frames: a prop the NPC passes in front of or behind is background in one of them.
          if (!fg(frames[k], i) || !fg(frames[k - 1], j)) continue
          sum += Math.abs(frames[k].data[i] - frames[k - 1].data[j]); n++
        }
        if (n >= 50 && (!best || sum / n < best)) best = sum / n
      }
      row.poseDiff = best != null ? +best.toFixed(2) : null
    }
    rows.push(row)
  }
  const xs = rows.filter((r) => r.centroidX != null)
  const travel = xs.length > 1 ? Math.abs(xs.at(-1).centroidX - xs[0].centroidX) : 0
  // Pose change only while it travels: a wanderer that stops plays its idle cels, which is not a walk.
  const pd = rows.filter((r) => r.poseDiff != null && Math.abs(r.displacement) >= 1).map((r) => r.poseDiff)
  const mean = pd.reduce((a, b) => a + b, 0) / (pd.length || 1)
  // The median, not the mean: frames where the NPC crosses a prop or another NPC spike the difference.
  const median = pd.length ? [...pd].sort((a, b) => a - b)[pd.length >> 1] : 0
  // Stride period: the strongest autocorrelation of poseDiff at a lag of 2..10 frames (0.2..1 s).
  let best = { lag: null, r: 0 }
  const v = pd.map((x) => x - mean), den = v.reduce((a, b) => a + b * b, 0) || 1
  for (let lag = 2; lag <= 10 && lag < v.length; lag++) {
    let num = 0
    for (let i = lag; i < v.length; i++) num += v[i] * v[i - lag]
    if (num / den > best.r) best = { lag, r: +(num / den).toFixed(2) }
  }
  const verdict = travel > 40 && pd.length >= 5 && median < POSE_T ? 'glides'
    : travel > 40 && pd.length >= 5 && median >= POSE_T ? 'walks'
    : travel <= 10 ? 'still' : 'unclear'
  return { rows, travel: +travel.toFixed(1), movingFrames: pd.length, poseDiffMean: +mean.toFixed(2), poseDiffMedian: +median.toFixed(2), stride: best, verdict }
}

async function film(browser, side, bundle) {
  const L = link()
  const held = []
  const server = await serve(resolve(bundle), L, held)
  const url = `http://127.0.0.1:${server.address().port}/?tm=1&nodebug`
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  try {
    const page = await ctx.newPage()
    const tm = []
    page.on('console', (m) => { const t = m.text(); if (t.startsWith('TM_')) tm.push({ t: Date.now(), line: t }) })
    const wait = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(50); return cond() }
    const seen = (re, from = 0) => tm.find((x) => x.t >= from && re.test(x.line))
    // Test-hook builds open straight on the hall (lua/route.lua M.initial: a test page keeps the old start):
    // the engine loads at full speed and Start is the hall's entry, where the shaped link takes over. A build
    // that shows the landing first starts at Enter (Start Visit). The walk sheets are held from Start.
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await wait(() => seen(/^TM_LANDING open|^TM_ROOM enter hall/), 120000)
    let start
    if (seen(/^TM_LANDING open/)) {
      await page.waitForTimeout(1500)
      L.profile = PROFILES[PROFILE]
      start = L.startAt = Date.now()
      await page.keyboard.press('Enter')
      await wait(() => seen(/^TM_ROOM enter hall/, start), 60000)
    } else {
      L.profile = PROFILES[PROFILE]
      start = L.startAt = seen(/^TM_ROOM enter hall/)?.t ?? Date.now()
    }
    // Peanut's welcome talk (TM_WELCOME) opens over the hall's floor on a first visit: Escape ("back") closes it.
    await wait(() => seen(/^TM_(GUIDE|WELCOME) line/, start), 5000)
    for (let i = 0; i < 3 && seen(/^TM_(GUIDE|WELCOME) line/, start) && !seen(/^TM_GUIDE closed|^TM_WELCOME done/, start); i++) {
      await page.keyboard.press('Escape')
      await wait(() => seen(/^TM_GUIDE closed|^TM_WELCOME done/, start), 2000)
    }
    // Stand still: no key, no tap (a tap on the character would make it jump).
    const shown = await wait(() => seen(/^TM_NPC shown /, start), 60000) ? seen(/^TM_NPC shown /, start) : null
    if (!shown) return { side, error: 'no TM_NPC shown within 60 s', held: held.length }
    let npc = shown.line.split(' ')[2]
    const canvas = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
    // Film: the screencast at CSS size, every compositor frame with its own timestamp. Windows of FILM_MS
    // are filmed until one has an NPC that travels > MOVE_PX on screen (wanderers stroll, then stand), for
    // at most WINDOWS_MS; the walk sheets stay held throughout (DELAY_MS should exceed it).
    const cdp = await ctx.newCDPSession(page)
    let raw = []
    cdp.on('Page.screencastFrame', (f) => {
      raw.push({ t: Date.now(), ts: f.metadata.timestamp * 1000, data: Buffer.from(f.data, 'base64') })
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    })
    const firstWindow = Date.now()
    let filmFrom, filmTo, onScreen, windows = 0
    const rank = (o) => (o.hi - o.lo > MOVE_PX ? 1e6 : 0) + o.n
    // A mover: an NPC whose consecutive face probes are on screen and a few px apart.
    const mover = (from) => {
      const last = new Map()
      for (const x of tm.filter((x) => x.t >= from && x.line.startsWith('TM_NPC face '))) {
        const [, , id, cx] = x.line.split(' ')
        if (BUNDLED.has(id)) continue
        if (last.has(id) && +cx > 0 && +cx < W && Math.abs(+cx - last.get(id)) > 3) return id
        last.set(id, +cx)
      }
      return null
    }
    do {
      // Wait for a mover on screen before filming, so the window catches it crossing rather than leaving.
      const look = Date.now()
      await wait(() => mover(look - 600), Math.max(0, WINDOWS_MS - (look - firstWindow)))
      raw = []
      windows++
      filmFrom = Date.now()
      await cdp.send('Page.startScreencast', { format: 'png', maxWidth: W, maxHeight: H, everyNthFrame: 1 })
      await page.waitForTimeout(FILM_MS + 300)
      await cdp.send('Page.stopScreencast')
      filmTo = Date.now()
      // The NPC to follow: the one whose face probes move most on screen during the film, then the one
      // seen longest; its probes interpolated in time, canvas offset added to page CSS px.
      onScreen = new Map()
      for (const x of tm.filter((x) => x.t >= filmFrom && x.t <= filmTo && x.line.startsWith('TM_NPC face '))) {
        const [, , id, cx] = x.line.split(' ')
        if (!(+cx > 0 && +cx < W) || BUNDLED.has(id)) continue
        const o = onScreen.get(id) ?? { n: 0, lo: Infinity, hi: -Infinity }
        o.n++; o.lo = Math.min(o.lo, +cx); o.hi = Math.max(o.hi, +cx)
        onScreen.set(id, o)
      }
    } while (![...onScreen.values()].some((o) => o.hi - o.lo > MOVE_PX && o.n >= 6) && Date.now() - firstWindow < WINDOWS_MS)
    if (onScreen.size) npc = [...onScreen].sort((a, b) => rank(b[1]) - rank(a[1]))[0][0]
    // Sample every 100 ms: the latest frame at or before each tick (repeated when nothing changed).
    const picks = []
    for (let t = filmFrom + 200; t <= filmFrom + 200 + FILM_MS; t += STEP_MS) {
      const f = [...raw].reverse().find((x) => x.t <= t) ?? raw[0]
      if (f) picks.push({ ...f, tick: t })
    }
    if (picks.length < 10) return { side, npc, error: `only ${raw.length} screencast frames`, held: held.length }
    const frames = []
    for (const p of picks) frames.push({ ...(await grey(p.data)), t: p.tick })
    const scale = frames[0].w / W
    const faces = tm.filter((x) => x.line.startsWith(`TM_NPC face ${npc} `)).map((x) => {
      const [, , , cx, cy, w, h] = x.line.split(' ')
      return { t: x.t, cx: +cx + canvas.x, cy: +cy + canvas.y, w: +w, h: +h }
    })
    const faceAt = (t) => {
      if (!faces.length) return null
      const off = (f) => !f || f.cx < 0 || f.cx > W + canvas.x
      const a = [...faces].reverse().find((f) => f.t <= t), b = faces.find((f) => f.t > t)
      if (!a || !b) { const f = a ?? b; return Math.abs(f.t - t) < 700 && !off(f) ? f : null }
      if (b.t - a.t > 1200 || off(a) || off(b)) return null
      const k = (t - a.t) / (b.t - a.t)
      return { cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, w: a.w, h: a.h }
    }
    const res = analyse(frames, faceAt, scale, faces.length === 0)
    // Keep the frames: a PNG strip of the NPC crops and a GIF of the full screen (ffmpeg).
    const dir = join(OUT, `${side}-frames`)
    await mkdir(dir, { recursive: true })
    for (let i = 0; i < picks.length; i++) await writeFile(join(dir, `f${String(i).padStart(3, '0')}.png`), picks[i].data)
    const cw = Math.round(110 * scale), ch = Math.round(150 * scale)
    const crops = []
    for (let i = 0; i < picks.length; i++) {
      const r = res.rows[i]
      if (r.centroidX == null) continue
      const box = faceAt(picks[i].tick)
      const cy = box ? box.cy * scale : frames[i].h / 2
      const left = Math.max(0, Math.min(frames[i].w - cw, Math.round(r.centroidX - cw / 2)))
      const top = Math.max(0, Math.min(frames[i].h - ch, Math.round(cy - ch / 2)))
      crops.push({ input: await sharp(picks[i].data).extract({ left, top, width: cw, height: ch }).png().toBuffer(), left: crops.length * cw, top: 0 })
    }
    let strip = null
    if (crops.length) {
      strip = join(OUT, `${side}-strip.png`)
      await sharp({ create: { width: crops.length * cw, height: ch, channels: 3, background: '#000' } }).composite(crops).png().toFile(strip)
    }
    let gif = null
    try {
      gif = join(OUT, `${side}-film.gif`)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '10', '-i', join(dir, 'f%03d.png'), '-vf', 'scale=195:-1:flags=lanczos', gif])
    } catch (e) { gif = `ffmpeg failed: ${String(e).slice(0, 200)}` }
    const during = tm.filter((x) => x.t >= filmFrom && x.t <= filmTo)
    return {
      side, profile: PROFILE, delayMs: DELAY_MS, npc, shownAt: shown.t - start, shownLine: shown.line,
      heldWalkSheets: held.map((h) => `${h.path} asked ${h.t - start}ms released ${h.released ? h.released - start : '-'}ms`),
      walkSheetArrivedDuringFilm: L.log.some((e) => /-walk\.png$/.test(e.path) && e.end && e.end >= filmFrom && e.end <= filmTo),
      npcLines: during.filter((x) => /^TM_NPC(_LOAD|_FAIL| ready| idle)/.test(x.line)).map((x) => x.line),
      npcFails: tm.filter((x) => /^TM_NPC_FAIL/.test(x.line)).map((x) => x.line),
      artLinesDuringFilm: during.filter((x) => /^TM_ART/.test(x.line)).map((x) => x.line),
      windows, filmFromMs: filmFrom - start, faceProbes: faces.length, onScreenDuringFilm: Object.fromEntries([...onScreen].map(([k, o]) => [k, { probes: o.n, movedPx: +(o.hi - o.lo).toFixed(1) }])), screencastFrames: raw.length, scale,
      verdict: res.verdict, travelPx: res.travel, movingFrames: res.movingFrames, poseDiffMean: res.poseDiffMean, poseDiffMedian: res.poseDiffMedian, stride: res.stride, poseThreshold: POSE_T,
      frames: res.rows, strip, gif, framesDir: dir,
    }
  } finally {
    await ctx.close().catch(() => {})
    server.close()
  }
}

const browser = await chromium.launch({ args: LAUNCH_ARGS })
const results = []
try {
  for (const [side, bundle] of Object.entries(SIDES)) {
    if (!bundle) continue
    try { results.push(await film(browser, side, bundle)) } catch (e) { results.push({ side, error: String(e) }) }
    const r = results.at(-1)
    console.log(r.error ? `${side}: error ${r.error}` : `${side}: npc ${r.npc} windows=${r.windows} verdict=${r.verdict} travel=${r.travelPx}px poseDiff median=${r.poseDiffMedian} mean=${r.poseDiffMean} moving=${r.movingFrames} stride=${JSON.stringify(r.stride)} faces=${r.faceProbes} art=${r.artLinesDuringFilm.length}`)
  }
} finally {
  await browser.close()
}
await writeFile(`${OUT}/npc-walk-delay.json`, JSON.stringify(results, null, 2))
console.log(`wrote ${OUT}/npc-walk-delay.json`)
process.exit(0)
