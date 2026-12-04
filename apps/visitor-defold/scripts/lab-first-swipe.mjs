// First-swipe lab (perf handoff, Line B): fresh Chromium per trial, one at a time, in the handoff's
// order (conditions 1024, 640, 640, 1024). Serves dist/html5/TinyMuseums and the fixture API like
// scripts/smoke-html5.mjs, holds every /pieces/piece-* response until the first touchStart, then makes
// the first swipe (ten 24 px touchMoves, one per rAF) and a second swipe, and records 5 s:
//   - rAF timestamps (p95 and max frame gap), longtask observer entries,
//   - every TM_ART / TM_ART_FAIL / TM_STATS line,
//   - each served piece file (name, bytes, PNG dimensions) to check against TM_ART's size=.
// The 640 condition answers a requested @1024 with the matching @640 file (what a slow phone pays);
// the 1024 condition serves the requested tier. No periodic pixel readback. Raw frames are kept in
// the trial JSON.
//
// Usage: node scripts/lab-first-swipe.mjs [bundle-dir] [out-dir] [label]
//   VPS=portrait,landscape (default both), CONDITIONS=1024,640,640,1024,
//   TM_GPU is ignored: the protocol needs SwiftShader.
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-first-swipe')
const label = process.argv[4] ?? 'run'
const VPS = (process.env.VPS ?? 'portrait,landscape').split(',')
const CONDITIONS = (process.env.CONDITIONS ?? '1024,640,640,1024').split(',')
const RECORD_MS = Number(process.env.RECORD_MS ?? 5000)
mkdirSync(out, { recursive: true })

// Portrait is the handoff's original 390x844 DPR 3 shape. The game now asks an upright coarse-pointer
// phone to turn sideways (main/gui/turn.gui_script), so the portrait trial keeps a desktop pointer and
// drives the same press/drag path with the mouse; 844x390 is the sideways phone (isMobile + hasTouch).
const SHAPES = {
  portrait: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
  landscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
}

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm',
  '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg',
  '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml',
}

// lua/landing.lua's Start button centre in CSS px, for the two phone shapes this lab uses. The game's
// layout boxes are CSS px (the same numbers smoke-html5 gets from Landing.boxes under LuaJIT).
function startCentre(w, h) {
  if (w > h) {
    const u = Math.min(w / 100, h / 56.25)
    const cx = w / 2 - 1.75 * u
    let sx = cx - 8.6 * u, sy = h / 2 - 17.4 * u + 17.673 * u, sw = 17.2 * u, sh = 4.64 * u
    if (h < 520) { // sideways phone: the pill grows about its centre (landing.lua)
      const f = 1.38, scx = sx + sw / 2, scy = sy + sh / 2
      sw *= f; sh *= f; sx = scx - sw / 2; sy = scy - sh / 2
    }
    return { x: sx + sw / 2, y: sy + sh / 2 }
  }
  const u = Math.min(w / 100, h * 0.005618)
  const slack = Math.max(0, h - 178 * u)
  if (slack < 1) { // short phone: Landing.PHONE.start scaled by u
    const U0 = 3.9, LIFT0 = 0.4 * (844 - 178 * 3.9)
    const b = { x: 111.2 / U0, y: (415.6 - LIFT0) / U0, w: 167.7 / U0, h: 44.8 / U0 }
    return { x: (b.x + b.w / 2) * u, y: (b.y + b.h / 2) * u }
  }
  const k = Math.min(w / 390, h / 844), ox = (w - 390 * k) / 2
  return { x: ox + (111.2 + 167.7 / 2) * k, y: (415.6 + 44.8 / 2) * k }
}

// The bundle and API, as scripts/smoke-html5.mjs serves them locally.
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"member":null}')
    if (path === '/api/me/slots') return res.writeHead(409).end()
    if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
    if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
    if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
    if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
    if (path === '/api/wallet') return res.writeHead(401).end()
    if (path === '/api/wallet/claim') return res.writeHead(401, { 'content-type': 'application/json' }).end('{"granted":0,"balance":0}')
    const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
    if (artist) {
      const body = artistPieces(decodeURIComponent(artist[1]))
      return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
    }
    if (path === '/api/hall') {
      const body = hallPage(req.url)
      return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
    }
    if (path === '/museum' && req.headers.rsc) {
      const doors = JSON.parse(await readFile(join(app, 'assets/hall-pages/epoch-33/doors.json'), 'utf8')).map((d) => ({ ...d, room: 'hall' }))
      return res.writeHead(200, { 'content-type': 'text/x-component' }).end(`1:{"doors":${JSON.stringify(doors)}}`)
    }
    const file = join(bundle, path)
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const rms = (list) => {
  const s = [...list].sort((a, b) => a - b)
  if (!s.length) return { n: 0, p50: null, p95: null, max: null }
  return { n: s.length, min: s[0], p50: s[Math.floor((s.length - 1) * 0.5)], p95: s[Math.floor((s.length - 1) * 0.95)], max: s[s.length - 1] }
}
const gapsOf = (raf) => {
  const out = []
  for (let i = 1; i < raf.length; i++) out.push(raf[i] - raf[i - 1])
  return out
}

// One trial: a fresh context and page, its own request log and held-response gate.
async function trial(vpName, condition) {
  const shape = SHAPES[vpName]
  const ctx = await browser.newContext({ ...shape })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const lines = []
  const pageErrors = []
  const served = []
  const requests = []
  let released = false
  const held = []
  let recStart = null

  // Hold every painting response until the first touchStart; then serve the condition's bytes.
  await page.route('**/pieces/piece-*', async (route) => {
    const path = new URL(route.request().url()).pathname
    const req = { at: Date.now(), path }
    requests.push(req)
    if (!released) {
      req.held = true
      await new Promise((resolve) => held.push(resolve))
    }
    req.released = Date.now()
    const name = path.slice('/pieces/'.length)
    const wanted = condition === '640' ? name.replace(/@\d+\.png$/, '@640.png') : name
    const file = pieceFile('/pieces/' + wanted)
    if (!file) {
      served.push({ path, wanted, status: 404 })
      return route.fulfill({ status: 404, body: '' })
    }
    const body = await readFile(file)
    let dims = null
    try { const m = await sharp(file).metadata(); dims = { width: m.width, height: m.height } } catch {}
    served.push({ path, wanted, status: 200, bytes: body.length, dims, requested: req })
    return route.fulfill({ status: 200, contentType: 'image/png', body })
  })

  page.on('console', (m) => {
    const t = m.text().trim()
    if (/^TM_/.test(t)) lines.push({ at: Date.now(), text: t })
  })
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  const start = startCentre(shape.viewport.width, shape.viewport.height)
  const touch = Boolean(shape.hasTouch)
  const down = (x, y) => touch
    ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] })
    : page.mouse.move(x, y).then(() => page.mouse.down())
  const move = (x, y) => touch
    ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] })
    : page.mouse.move(x, y)
  const up = (x, y) => touch
    ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    : page.mouse.up()
  const nextFrame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))
  const waitFor = async (re, ms = 45000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = lines.find((l) => re.test(l.text))
      if (hit) return hit
      await sleep(100)
    }
    return null
  }

  await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 120000 })
  const landing = await waitFor(/^TM_LANDING open/)
  if (!landing) throw new Error(`${vpName}/${condition}: landing never opened`)
  // 4x CPU throttle 1 s after landing opens, before Start (protocol).
  await sleep(1000)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  // Start Visit: a touch must span more than one engine frame (smoke-html5's press does the same).
  let intro = null
  for (let attempt = 0; attempt < 3 && !intro; attempt++) {
    await down(start.x, start.y)
    await nextFrame(); await nextFrame()
    await up(0, 0)
    if (await waitFor(/^TM_LANDING start/, 8000)) intro = await waitFor(/^TM_INTRO done$/, 45000)
    if (!intro) await sleep(500)
  }
  if (!intro) throw new Error(`${vpName}/${condition}: TM_INTRO done never came; last: ${lines.slice(-8).map((l) => l.text).join(' | ')}`)
  await sleep(250)

  // Recording window: rAF timestamps and long tasks from the first touchStart to RECORD_MS after the
  // second touchEnd, cleared so load frames are not counted.
  await page.evaluate(() => {
    window.__tmRec = { raf: [], long: [], on: true }
    const loop = (t) => { if (window.__tmRec?.on) window.__tmRec.raf.push(t); requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (window.__tmRec?.on) window.__tmRec.long.push({ start: e.startTime, duration: e.duration }) }).observe({ type: 'longtask', buffered: false })
    } catch {}
  })
  recStart = Date.now()
  const releases = [] // Node wall clock at each touchEnd; TM_ART console events use the same clock

  const cx = shape.viewport.width / 2
  const cy = shape.viewport.height / 2
  let x = Math.min(shape.viewport.width - 24, Math.round(cx * 1.5))
  const y = Math.round(cy)
  const step = 24
  const swipe = async (last) => {
    await nextFrame()
    await down(x, y)
    if (!released) { released = true; for (const r of held) r() }
    for (let i = 0; i < 10; i++) {
      x -= step
      await nextFrame()
      await move(x, y)
    }
    await nextFrame()
    await up(0, 0)
    releases.push(Date.now())
    // The swipe window ends at the second touchEnd, before any post-release decode frame.
    if (last) await page.evaluate(() => { if (window.__tmRec) window.__tmRec.mark = performance.now() })
    await nextFrame()
    await nextFrame()
  }
  await swipe(false)
  await swipe(true)
  await sleep(RECORD_MS)

  const rec = await page.evaluate(() => {
    const r = window.__tmRec
    window.__tmRec = { raf: [], long: [], on: false }
    return r
  })
  const end = Date.now()

  // Parse the probes once, in the trial JSON, so the summary is reproducible from it.
  const art = []
  const stats = []
  const fails = []
  for (const l of lines) {
    let m = /^TM_ART (\S+) (\d+) (.*)$/.exec(l.text)
    if (m) {
      const fields = {}
      for (const kv of m[3].split(/\s+/)) { const [k, v] = kv.split('='); if (k) fields[k] = v }
      art.push({ at: l.at, name: m[1], total: Number(m[2]), ...fields })
      continue
    }
    m = /^TM_ART_FAIL (\S+)(?: (.*))?$/.exec(l.text)
    if (m) { fails.push({ at: l.at, name: m[1], why: m[2] ?? '' }); continue }
    m = /^TM_(?:ART_)?STATS (.*)$/.exec(l.text)
    if (m) {
      const fields = {}
      for (const kv of m[1].split(/\s+/)) { const [k, v] = kv.split('='); if (k) fields[k] = Number(v) }
      stats.push({ at: l.at, ...fields })
    }
  }
  // Longest placeholder: the first TM_ART per painting (the moment it is first drawn). `lab_ms` is
  // from the first touchStart (the whole trial); `release_ms` is the wait after the last touchEnd
  // at/before that art — 0 when the painting was already drawn while a finger was down. The handoff
  // cares about the latter: how long after the finger lifts the visitor still sees an empty frame.
  const releaseFor = (at) => {
    let r = null
    for (const t of releases) if (t <= at) r = t
    return r
  }
  const byName = new Map()
  for (const a of art) if (a.name.startsWith('piece-') && !byName.has(a.name)) byName.set(a.name, a)
  const placeholder = [...byName.values()].map((a) => {
    const rel = releaseFor(a.at)
    return {
      name: a.name, lab_ms: a.at - recStart,
      release_ms: rel ? Math.max(0, a.at - rel) : 0,
      during_gesture: rel === null,
      probe_ms: a.placeholder != null ? Number(a.placeholder) : a.wait != null ? Number(a.wait) : null,
    }
  })
  const afterRelease = placeholder.map((p) => p.release_ms)
  const firstArtAfterRelease = afterRelease.length ? Math.min(...afterRelease) : null
  const longestPlaceholderAfterRelease = afterRelease.length ? Math.max(...afterRelease) : null
  // Derived peak resident texture bytes: the first TM_ART of each painting adds its RGBA texture;
  // nothing is released during the swipe window. The AFTER probe (TM_ART_STATS) is authoritative when
  // present; this derivation is what the BEFORE release bundle can offer.
  const seen = new Set()
  let resident = 0, derivedPeak = 0
  for (const a of [...art].sort((x, y) => x.at - y.at)) {
    if (!a.size || seen.has(a.name)) continue
    const [w, h] = a.size.split('x').map(Number)
    if (!Number.isFinite(w) || !Number.isFinite(h)) continue
    seen.add(a.name); resident += w * h * 4; derivedPeak = Math.max(derivedPeak, resident)
  }
  const probePeak = Math.max(0, ...stats.map((s) => s.peak_texture_bytes ?? 0))
  const gaps = gapsOf(rec.raf)
  const gest = []
  for (let i = 1; i < rec.raf.length; i++) if (!rec.mark || rec.raf[i] <= rec.mark) gest.push(rec.raf[i] - rec.raf[i - 1])
  const summary = {
    vp: vpName, condition, recStart, end, mark: rec.mark,
    frame: rms(gaps), gesture: rms(gest),
    longtasks: { n: rec.long.length, total: rec.long.reduce((s, l) => s + l.duration, 0), max: rec.long.reduce((s, l) => Math.max(s, l.duration), 0), entries: rec.long },
    art, fails, stats, placeholder, releases,
    first_art_after_release_ms: firstArtAfterRelease,
    longest_placeholder_after_release_ms: longestPlaceholderAfterRelease,
    derived_peak_texture_bytes: derivedPeak, probe_peak_texture_bytes: probePeak,
    served, requestCount: requests.length,
    pageErrors,
  }
  const file = join(out, `${label}-${vpName}-${condition}-${recStart}.json`)
  await writeFile(file, JSON.stringify({ ...summary, raf: rec.raf, console: lines }))
  await ctx.close()
  return { summary, file }
}

const results = []
for (const vp of VPS) {
  for (const condition of CONDITIONS) {
    process.stdout.write(`${label} ${vp} ${condition} ... `)
    try {
      const { summary, file } = await trial(vp, condition)
      results.push({ ...summary, file })
      const f = summary.frame, g = summary.gesture
      const peak = summary.probe_peak_texture_bytes || summary.derived_peak_texture_bytes
      console.log(`swipe p95 ${g.p95?.toFixed(1)} max ${g.max?.toFixed(1)} | record p95 ${f.p95.toFixed(1)} max ${f.max.toFixed(1)} long ${summary.longtasks.n}/${Math.round(summary.longtasks.max)}ms art ${summary.art.length} firstAfterRel ${summary.first_art_after_release_ms}ms phAfterRel ${summary.longest_placeholder_after_release_ms}ms peak ${peak} ${summary.probe_peak_texture_bytes ? '(probe)' : '(derived)'}`)
    } catch (e) {
      console.log('FAIL ' + e.message)
      results.push({ vp, condition, error: String(e) })
    }
  }
}

const summaryFile = join(out, `${label}-summary.json`)
await writeFile(summaryFile, JSON.stringify(results.map(({ raf, console, ...r }) => r), null, 1))
console.log(`\n${label}: ${results.length} trials, raw in ${out}, summary ${summaryFile}`)
for (const vp of VPS) {
  for (const condition of CONDITIONS) {
    const rs = results.filter((r) => r.vp === vp && r.condition === condition && !r.error)
    if (!rs.length) { console.log(`${vp} ${condition}: no trials`); continue }
    const p95 = rms(rs.map((r) => r.frame.p95))
    const max = rms(rs.map((r) => r.frame.max))
    const gp95 = rms(rs.map((r) => r.gesture?.p95).filter((n) => n != null))
    const gmax = rms(rs.map((r) => r.gesture?.max).filter((n) => n != null))
    const long = rs.map((r) => `${r.longtasks.n}/${Math.round(r.longtasks.max)}`)
    const far = rms(rs.map((r) => r.first_art_after_release_ms).filter((n) => n != null))
    const lpa = rms(rs.map((r) => r.longest_placeholder_after_release_ms).filter((n) => n != null))
    const during = rs.flatMap((r) => r.placeholder.filter((p) => p.during_gesture)).length
    const peak = Math.max(...rs.map((r) => r.probe_peak_texture_bytes || r.derived_peak_texture_bytes))
    const probePeak = Math.max(...rs.map((r) => r.probe_peak_texture_bytes))
    const heldPh = Math.max(0, ...rs.map((r) => Math.max(0, ...r.stats.map((s) => s.longest_placeholder_ms ?? 0))))
    const pieces = rs.flatMap((r) => r.art.filter((a) => a.name.startsWith('piece-')))
    const totals = pieces.map((a) => a.total)
    const dec = pieces.map((a) => Number(a.decode)).filter(Number.isFinite)
    const up = pieces.map((a) => Number(a.upload)).filter(Number.isFinite)
    const tiers = [...new Set(pieces.map((a) => a.tier))].sort().join('/')
    const dimsOk = rs.every((r) => r.served.every((s) => {
      if (s.status !== 200 || !s.dims) return true
      return r.art.some((x) => x.size === `${s.dims.width}x${s.dims.height}`)
    }))
    const mm = (a) => a.length ? `${Math.min(...a)}/${Math.round(a.reduce((x, y) => x + y, 0) / a.length)}/${Math.max(...a)}` : '-'
    console.log(`${vp} ${condition}: n=${rs.length} swipe p95 ${gp95.n ? gp95.p50.toFixed(1) + '/max ' + gmax.max.toFixed(1) : '-'} | record p95 ${p95.p50.toFixed(1)} max ${max.max.toFixed(1)} longtasks ${long.join(',')} art ${mm(totals)} dec ${mm(dec)} up ${mm(up)} tier ${tiers || '-'} firstAfterRel ${far.n ? `${Math.round(far.p50)} (${Math.round(far.min)}-${Math.round(far.max)})` : '-'} longestAfterRel ${lpa.n ? `${Math.round(lpa.p50)} (${Math.round(lpa.min)}-${Math.round(lpa.max)})` : '-'} duringGesture ${during}/${rs.reduce((n, r) => n + r.placeholder.length, 0)}${heldPh ? ` heldPh ${heldPh}` : ''} peakTex ${peak}${probePeak ? '' : ' derived'} dims ${dimsOk ? 'ok' : 'MISMATCH'}`)
  }
}

await browser.close()
server.close()
