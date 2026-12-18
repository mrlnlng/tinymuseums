// Slow-connection painting route (the "paintings time out on slow phones" fix): one cold visit per run,
// timed from Start to the first painting on the wall and to the tapped painting in the viewer.
//
// Needs an html5 build with the test hooks for each side (TM_ART / TM_VIEWER probes, the "where" hook):
//   SETTINGS=bench/defold/test-hooks.settings VARIANT=debug scripts/build.sh html5 dist/html5-hooks
// and a server with the API: BASE is proxied for /api/* and /museum (a local dev server, or gamma for a
// read-only visit; never write through it). The bundle and its pieces/ are served here, so every byte the
// player asks for goes through one shaped link: a shared bandwidth cap and a per-request latency, both off
// until Start is pressed (the engine loads at full speed first, as on a phone that opened the page earlier).
//
// Usage (from apps/visitor-defold):
//   BASE=https://<api host> BEFORE=<bundle dir> AFTER=<bundle dir> [OUT=<fresh dir>] [RUNS=fast,1.5,1.5,0.4,drop]
//     [ENRICH=1] node bench/defold/slow-paint.mjs
// RUNS: "fast" (no cap), "1.5" (1.5 Mbit/s, 150 ms), "0.4" (400 kbit/s, 400 ms), "drop" (1.5 Mbit/s with the
// connection cut for DROP_MS while the first painting downloads, then restored; the visitor stays still).
// ENRICH=1 adds what the server change adds (door signs and guides on /api/bootstrap, image.preview on
// /api/hall, read from the API's own /museum and artist walls) for a server that has not deployed it yet;
// the report says when it was used.
// The browser is emulation (Playwright Chromium, 390x844 at DPR 3, touch); it is not a phone.
import { chromium } from 'playwright'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { outDir } from '../out-dir.mjs'
import { link } from './shaped-link.mjs'

const HERE = new URL('.', import.meta.url).pathname
const BASE = process.env.BASE
if (!BASE) throw new Error('BASE=<api origin> is required')
const SIDES = { before: process.env.BEFORE, after: process.env.AFTER }
const RUNS = (process.env.RUNS ?? 'fast,1.5,1.5,0.4,drop').split(',')
const ENRICH = process.env.ENRICH === '1'
const DROP_MS = Number(process.env.DROP_MS ?? 12000)
const ROUTE_MS = Number(process.env.ROUTE_MS ?? 120000)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`)
const PROFILES = {
  fast: null,
  '1.5': { bps: 1.5e6 / 8, latency: 150 },
  '0.4': { bps: 0.4e6 / 8, latency: 400 },
  drop: { bps: 1.5e6 / 8, latency: 150, drop: true },
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg', '.zip': 'application/zip' }

function fetchBase(path, headers = {}) {
  const u = new URL(path, BASE)
  const req = u.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((ok, fail) => {
    const r = req(u, { method: 'GET', headers: { 'user-agent': 'TinyMuseums slow-paint bench', ...headers } }, (res) => {
      const parts = []
      res.on('data', (d) => parts.push(d))
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }))
    })
    r.on('error', fail)
    r.end()
  })
}

// ENRICH=1: the fields the server change adds, built from what the current API already serves.
const enrichCache = new Map()
async function enrich(path, body) {
  if (path.startsWith('/api/bootstrap')) {
    const boot = JSON.parse(body)
    if (!enrichCache.has('doors')) {
      const page = (await fetchBase('/museum', { RSC: '1' })).body.toString()
      const at = page.indexOf('"doors":[')
      let doors = []
      if (at >= 0) {
        let depth = 0, inStr = false, esc = false
        for (let i = at + 8; i < page.length; i++) {
          const c = page[i]
          if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false }
          else if (c === '"') inStr = true
          else if (c === '[') depth++
          else if (c === ']' && --depth === 0) { doors = JSON.parse(page.slice(at + 8, i + 1)); break }
        }
      }
      enrichCache.set('doors', doors)
    }
    const byId = new Map(enrichCache.get('doors').map((d) => [d.id, d]))
    for (const d of boot.doors ?? []) {
      const w = byId.get(d.id)
      d.label = typeof w?.label === 'string' && !w.label.startsWith('$') ? w.label : ''
      if (w?.guide && typeof w.guide.npc === 'string') d.guide = w.guide
    }
    return Buffer.from(JSON.stringify(boot))
  }
  if (path.startsWith('/api/hall')) {
    const page = JSON.parse(body)
    for (const s of page.slots ?? []) {
      const d = s.display
      if (!d?.slug || d.image?.preview) continue
      if (!enrichCache.has(d.slug)) {
        const wall = await fetchBase(`/api/artists/${d.slug}/pieces`)
        enrichCache.set(d.slug, wall.status === 200 ? JSON.parse(wall.body).pieces ?? [] : [])
      }
      const piece = enrichCache.get(d.slug).find((p) => p.id === d.pieceId)
      const v = (piece?.imageVariants ?? []).filter((x) => x.width >= 320).sort((a, b) => a.width - b.width)[0]
      if (v) d.image.preview = { url: v.url, width: v.width, height: v.height }
    }
    return Buffer.from(JSON.stringify(page))
  }
  return body
}

function serve(bundle, L) {
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const path = decodeURIComponent(u.pathname)
    const entry = { t: Date.now(), path, query: u.search }
    L.log.push(entry)
    if (L.offline) { entry.refused = true; return res.destroy() }
    try {
      if (path.startsWith('/api/') || path === '/museum') {
        const r = await fetchBase(path + u.search, req.headers.rsc ? { RSC: req.headers.rsc } : {})
        let body = r.body
        if (ENRICH && r.status === 200 && (path.startsWith('/api/bootstrap') || path.startsWith('/api/hall'))) body = await enrich(path, body.toString())
        entry.status = r.status
        const headers = { 'content-type': r.headers['content-type'] ?? 'application/octet-stream', 'cache-control': 'no-store' }
        return L.send(res, r.status, headers, body, entry)
      }
      const file = join(bundle, normalize(path === '/' ? '/index.html' : path))
      if (!file.startsWith(bundle) || !existsSync(file)) { entry.status = 404; return L.send(res, 404, {}, Buffer.alloc(0), entry) }
      entry.status = 200
      return L.send(res, 200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }, await readFile(file), entry)
    } catch (e) {
      entry.status = 502; entry.error = String(e)
      if (!res.headersSent) res.writeHead(502).end()
    }
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)))
}

const isPainting = (e) => /\/api\/media\/pieces\//.test(e.path) || /\/pieces\/piece-/.test(e.path)
const isPaintingArt = (e) => isPainting(e) || /\/api\/media\/artists\//.test(e.path)

async function visit(browser, side, bundle, runName) {
  const profile = PROFILES[runName]
  const L = link()
  const server = await serve(resolve(bundle), L)
  const url = `http://127.0.0.1:${server.address().port}/?tm=1&nodebug`
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const tm = []
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('TM_')) tm.push({ t: Date.now(), line: t }) })
  const wait = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(50); return cond() }
  const seen = (re, from = 0) => tm.find((x) => x.t >= from && re.test(x.line))
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(() => seen(/^TM_LANDING open/), 120000)
  await page.waitForTimeout(1500)
  // Start: the cap goes on as the visitor presses Start (the engine is already loaded).
  L.profile = profile
  const start = Date.now()
  await page.keyboard.press('Enter')
  await wait(() => seen(/^TM_ROOM enter hall/, start), 60000)
  // Walk right to the first painting with the arrow key, as a visitor would.
  await wait(() => seen(/^TM_PAGE 0 /, start), ROUTE_MS)
  await page.evaluate(() => { window.__tmHook = 'where' })
  await wait(() => seen(/^TM_WHERE piece /, start), 10000)
  const where = seen(/^TM_WHERE piece /, start)
  const [, px, py, pw, ph] = where ? where.line.split(' ').slice(1).map(Number) : []
  const camera = () => Number([...tm].reverse().find((x) => /camera=/.test(x.line))?.line.match(/camera=([-\d.]+)/)[1] ?? 0)
  await page.mouse.click(195, 80)
  await page.keyboard.down('ArrowRight')
  await wait(() => px !== undefined && camera() >= px - 0.3, 60000)
  await page.keyboard.up('ArrowRight')
  const arrived = Date.now()
  // The drop run cuts the signal while that painting is downloading, then restores it; nobody moves.
  let dropAt = null, restoreAt = null
  if (profile?.drop) {
    await wait(() => L.log.some((e) => isPaintingArt(e) && e.t >= start && !e.end), 30000)
    dropAt = Date.now(); L.drop()
    await page.waitForTimeout(DROP_MS)
    restoreAt = Date.now(); L.restore()
  }
  // The first painting must show without any action; then tap it.
  const pieceShown = () => tm.find((x) => x.t >= start && /^TM_ART piece-/.test(x.line))
  await wait(pieceShown, ROUTE_MS)
  const wallShot = `${OUT}/${side}-${runName}-wall.png`
  await page.screenshot({ path: wallShot })
  const cam = camera()
  const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h)), camY = fh * (0.7766 - 0.5)
  const sx = rect.x + rect.w / 2 + (px - cam) * rect.h / fh, sy = rect.y + rect.h / 2 - (py - camY) * rect.h / fh
  const tap = Date.now()
  await page.touchscreen.tap(sx, sy)
  await wait(() => seen(/^TM_VIEWER (image|first wall|sharp) /, tap), ROUTE_MS)
  await wait(() => seen(/^TM_VIEWER (sharp|sharp skip|sharp kept|image) /, tap) && seen(/^TM_VIEWER wall \d/, tap), ROUTE_MS)
  await page.waitForTimeout(1500)
  const viewerShot = `${OUT}/${side}-${runName}-viewer.png`
  await page.screenshot({ path: viewerShot })
  await ctx.close()
  server.close()

  const log = L.log.filter((e) => e.t >= start)
  const meta = log.find((e) => e.path.startsWith('/api/hall') && e.status === 200 && e.end)
  const firstPaintReq = log.find((e) => isPaintingArt(e))
  const first = pieceShown()
  const firstName = first?.line.split(' ')[1]
  const ms = (a, b) => (a != null && b != null ? b - a : null)
  const beforeFirst = log.filter((e) => first && e.t < first.t)
  const sharpWall = first && tm.find((x) => x.t >= first.t && x.line.startsWith(`TM_ART ${firstName} `) && / tier=(640|1024) /.test(x.line))
  const viewerFirst = seen(/^TM_VIEWER (image|first wall|sharp) /, tap)
  const viewerSharp = seen(/^TM_VIEWER (sharp|image) /, tap)
  const fails = tm.filter((x) => x.t >= start && /^TM_ART_FAIL piece-/.test(x.line)).map((x) => x.line)
  return {
    side, run: runName, profile, enrich: ENRICH,
    startToMeta: ms(start, meta?.end),
    metaToFirstPaintReq: ms(meta?.end, firstPaintReq?.t),
    reqToWallImage: ms(firstPaintReq?.t, first?.t),
    startToWallImage: ms(start, first?.t),
    walkArrivedToWallImage: ms(arrived, first?.t),
    restoreToWallImage: restoreAt ? ms(restoreAt, first?.t) : null,
    tapToViewerImage: ms(tap, viewerFirst?.t),
    tapToViewerSharp: ms(tap, viewerSharp?.t),
    wallToSharp: ms(first?.t, sharpWall?.t),
    bytesBeforeFirstPainting: beforeFirst.reduce((n, e) => n + (e.bytes ?? 0), 0),
    competingBeforeFirstPainting: beforeFirst.filter((e) => !isPaintingArt(e) && !e.path.startsWith('/api/hall')).map((e) => `${e.path} ${e.bytes ?? '?'}`),
    renderMarker: first?.line ?? null, viewerMarker: viewerFirst?.line ?? null, fails, wallShot, viewerShot,
    dropped: dropAt ? { at: dropAt - start, ms: DROP_MS } : null,
  }
}

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const results = []
for (const run of RUNS) {
  for (const [side, bundle] of Object.entries(SIDES)) {
    if (!bundle) continue
    try { results.push(await visit(browser, side, bundle, run)) } catch (e) { results.push({ side, run, error: String(e) }) }
    console.log(JSON.stringify(results.at(-1)))
  }
}
await browser.close()
await writeFile(`${OUT}/slow-paint.json`, JSON.stringify(results, null, 2))
const s = (v) => (v == null ? '-' : (v / 1000).toFixed(2))
const rows = results.map((r) => r.error ? `| ${r.side} | ${r.run} | error: ${r.error} |` :
  `| ${r.side} | ${r.run} | ${s(r.startToMeta)} | ${s(r.metaToFirstPaintReq)} | ${s(r.reqToWallImage)} | ${s(r.tapToViewerImage)} | ${s(r.wallToSharp)} | ${(r.bytesBeforeFirstPainting / 1e6).toFixed(2)} MB, ${r.competingBeforeFirstPainting.length} other | ${r.fails.length} |`)
await writeFile(`${OUT}/slow-paint.md`, [
  `Browser emulation (Chromium 390x844 DPR 3), shaped link in this script${ENRICH ? ', server fields added by ENRICH' : ''}. Seconds.`, '',
  '| side | run | Start to hall metadata | metadata to first painting request | request to recognizable wall image | tap to viewer image | wall image to sharp | before the first painting | wall fails |',
  '|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n'))
console.log(`wrote ${OUT}/slow-paint.md`)
