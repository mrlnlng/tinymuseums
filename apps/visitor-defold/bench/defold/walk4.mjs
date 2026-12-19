// Slow-connection hall walk and cold start, with Chromium's own network throttling (one shared link for
// every request the page makes: the bundle, the API, the CDN's paintings and the packs).
//
//   MODE=walk: the engine loads unthrottled, the throttle goes on as Start is pressed, the visitor walks
//     right past the first four paintings (stopping DWELL ms in front of each), stands at the fourth until
//     it is sharp, then taps it. Per painting: Start to preview and to sharp; tap to the first viewer image;
//     bytes by request kind.
//   MODE=cold: a fresh profile throttled before navigation, timed to the landing's Start, then a reload of
//     the same profile with its HTTP cache (the bundle is served with ETags and max-age=0, as Amplify does).
//
// Needs html5 builds with the test hooks (SETTINGS=bench/defold/test-hooks.settings). /api/* GETs are
// proxied to BASE (other methods get 204, so a live server is only read). VARIANTS=1 adds image.variants to
// /api/hall slots from the artist wall's imageVariants (the same stored derivative records the server
// change reads) for a server that has not deployed it.
//
// Usage (from apps/visitor-defold):
//   BASE=https://<api> BUNDLES=base=<dir>,cand=<dir> [MODE=walk|cold] [RUNS=1.5,0.4,fast] [REPEAT=3]
//     [DWELL=4000] [DPR=3] [VARIANTS=1] [OUT=<dir>] node bench/defold/walk4.mjs
// The browser is emulation (Playwright Chromium); it is not a phone.
import { chromium } from 'playwright'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { createHash } from 'node:crypto'
import { readFile, writeFile, stat } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'
import { outDir } from '../out-dir.mjs'
import { link } from './shaped-link.mjs'

const HERE = new URL('.', import.meta.url).pathname
const BASE = process.env.BASE
if (!BASE) throw new Error('BASE=<api origin> is required')
const BUNDLES = Object.fromEntries((process.env.BUNDLES ?? '').split(',').filter(Boolean).map((s) => s.split('=')))
const MODE = process.env.MODE ?? 'walk'
const RUNS = (process.env.RUNS ?? '1.5').split(',')
const REPEAT = Number(process.env.REPEAT ?? 3)
const DWELL = Number(process.env.DWELL ?? 4000)
const DPR = Number(process.env.DPR ?? 3)
const VARIANTS = process.env.VARIANTS === '1'
const LIMIT_MS = Number(process.env.LIMIT_MS ?? 150000)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`)
const PROFILES = {
  fast: null,
  '1.5': { down: 1.5e6 / 8, up: 0.75e6 / 8, latency: 150 },
  '0.4': { down: 0.4e6 / 8, up: 0.2e6 / 8, latency: 400 },
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ogg': 'audio/ogg', '.zip': 'application/zip', '.svg': 'image/svg+xml' }

function fetchBase(path, headers = {}) {
  const u = new URL(path, BASE)
  const req = u.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((ok, fail) => {
    const r = req(u, { method: 'GET', headers: { 'user-agent': 'TinyMuseums walk bench', ...headers } }, (res) => {
      const parts = []
      res.on('data', (d) => parts.push(d))
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }))
    })
    r.on('error', fail)
    r.end()
  })
}

const walls = new Map()
async function addVariants(body) {
  const page = JSON.parse(body)
  for (const s of page.slots ?? []) {
    const d = s.display
    if (!d?.slug || !d.image || d.image.variants) continue
    if (!walls.has(d.slug)) {
      const wall = await fetchBase(`/api/artists/${d.slug}/pieces`)
      walls.set(d.slug, wall.status === 200 ? JSON.parse(wall.body).pieces ?? [] : [])
    }
    const piece = walls.get(d.slug).find((p) => p.id === d.pieceId)
    const v = (piece?.imageVariants ?? []).filter((x) => x.url && x.width > 0 && x.height > 0)
      .map((x) => ({ url: x.url, width: x.width, height: x.height, ...(x.bytes > 0 ? { bytes: x.bytes } : {}) }))
      .sort((a, b) => a.width - b.width)
    if (v.length) d.image.variants = v
  }
  return Buffer.from(JSON.stringify(page))
}

// Pieces of the html5 bundle are served like Amplify serves them: max-age=0 with an ETag, so a reload
// revalidates (304) instead of downloading again. In walk mode every response except the engine itself
// (index, wasm, js, archive/) goes through one shaped link (shaped-link.mjs, real chunked progress), and
// absolute media URLs in API answers are rewritten to /cdn/<host>/<path> here, so the CDN's paintings share
// that link and come from a memory copy (the same bytes every run, no CDN jitter).
const upstream = new Map()
function fetchAbs(url) {
  if (!upstream.has(url)) {
    upstream.set(url, new Promise((ok, fail) => {
      const u = new URL(url)
      const r = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { headers: { 'user-agent': 'TinyMuseums walk bench' } }, (res) => {
        const parts = []
        res.on('data', (d) => parts.push(d))
        res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(parts) }))
      })
      r.on('error', fail)
      r.end()
    }))
  }
  return upstream.get(url)
}
// MODE=viewer controls: art for one piece can be held back (a deliberately blank frame) and its next
// request reset, with the link cut for a while (a dropped signal) while the viewer stays open.
const ctl = { pieceArt: new Map(), hold: null, resetNext: null, resetAfter: 0 }
const artOf = (prefix) => [`/pieces/${prefix}`, ...(ctl.pieceArt.get(prefix) ?? [])]
const ENGINE = /^\/(index\.html|dmloader\.js|[^/]*\.wasm|[^/]*_wasm\.js|archive\/.*)?$/
function serve(bundle, L) {
  let origin = ''
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const path = decodeURIComponent(u.pathname)
    const entry = { t: Date.now(), path, query: u.search }
    const send = (status, headers, body) => {
      if (!L || ENGINE.test(path)) { entry.bytes = body.length; entry.end = Date.now(); return res.writeHead(status, headers).end(body) }
      L.log.push(entry)
      return L.send(res, status, headers, body, entry)
    }
    try {
      if (path.startsWith('/cdn/')) {
        if (ctl.hold && ctl.hold.some((m) => path.includes(m))) {
          entry.held = true
          while (ctl.hold && ctl.hold.some((m) => path.includes(m))) await new Promise((ok) => setTimeout(ok, 100))
        }
        if (ctl.resetNext && entry.t >= ctl.resetAfter && ctl.resetNext.some((m) => path.includes(m))) {
          ctl.resetNext = null; entry.reset = true; L?.log.push(entry)
          return res.destroy()
        }
        const [, proto, rest] = path.match(/^\/cdn\/(https?)\/(.*)$/) ?? [null, 'https', path.slice(5)]
        const r = await fetchAbs(`${proto}://${rest}${u.search}`)
        return send(r.status, { 'content-type': r.type ?? 'application/octet-stream', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }, r.body)
      }
      if (path.startsWith('/api/') || path === '/museum') {
        if (req.method !== 'GET') return res.writeHead(204).end()
        const r = await fetchBase(path + u.search, req.headers.rsc ? { RSC: req.headers.rsc } : {})
        let body = r.body
        if (VARIANTS && r.status === 200 && path.startsWith('/api/hall')) body = await addVariants(body.toString())
        if (r.status === 200 && path.startsWith('/api/hall')) {
          for (const sl of JSON.parse(body.toString()).slots ?? []) {
            const d = sl.display, dir = d?.image?.preview?.url?.match(/derivatives\/([^/]+)\//)?.[1]
            if (d?.pieceId && dir) ctl.pieceArt.set(d.pieceId.slice(0, 8), [dir])
          }
        }
        if (L && /json/.test(r.headers['content-type'] ?? '')) {
          body = Buffer.from(body.toString().replace(/(https?):\/\/(?!127\.0\.0\.1)([a-z0-9.-]+(?::\d+)?)\//gi, (m, proto, host) => `${origin}/cdn/${proto}/${host}/`))
        }
        return send(r.status, { 'content-type': r.headers['content-type'] ?? 'application/octet-stream', 'cache-control': 'no-store' }, body)
      }
      const file = join(bundle, normalize(path === '/' ? '/index.html' : path))
      const st = file.startsWith(bundle) ? await stat(file).catch(() => null) : null
      if (!st?.isFile()) return send(404, {}, Buffer.alloc(0))
      const etag = `"${st.size.toString(16)}-${st.mtimeMs.toString(16)}"`
      const headers = { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=0, must-revalidate', etag }
      if (req.headers['if-none-match'] === etag) return res.writeHead(304, headers).end()
      return send(200, headers, await readFile(file))
    } catch (e) {
      if (!res.headersSent) res.writeHead(502).end(String(e))
    }
  })
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => { origin = `http://127.0.0.1:${server.address().port}`; ok(server) }))
}

function kindOf(url) {
  if (/\/derivatives\/.*\/w\d+\.jpg/.test(url)) return /\/w320\.jpg/.test(url) ? 'art-preview' : 'art-jpeg'
  if (/\/pieces\/.*\/frame\//.test(url) || /\/api\/media\/pieces\//.test(url)) return 'art-framed'
  if (/\/packs\//.test(url)) return 'pack'
  if (/\/api\//.test(url)) return 'api'
  if (/\/npcs?\/|npc-|sheet/.test(url)) return 'npc'
  if (/scenery-/.test(url)) return /backdrop/.test(url) ? 'backdrop' : 'scenery'
  if (/backdrop/.test(url)) return 'backdrop'
  if (/\.ogg/.test(url)) return 'audio'
  if (/\/archive\//.test(url) || /\.wasm|_wasm\.js|dmloader/.test(url)) return 'engine'
  return 'other'
}

async function open(browser, bundle, L = null, persistent = false) {
  const server = await serve(resolve(bundle), L)
  const [VW, VH] = (process.env.VIEWPORT ?? '390x844').split('x').map(Number)
  // Cold start needs a real disk cache for its reload (an in-memory context keeps too little): a fresh
  // on-disk profile per visit.
  const ctx = persistent
    ? await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'walk4-')), { args: LAUNCH_ARGS,
      viewport: { width: VW, height: VH }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
    : await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
  const page = persistent ? ctx.pages()[0] ?? await ctx.newPage() : await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  const reqs = new Map()
  const tm = []
  cdp.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, { url: e.request.url, t: Date.now(), bytes: 0 }))
  cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.status = e.response.status })
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = Date.now() } })
  cdp.on('Network.loadingFailed', (e) => { const r = reqs.get(e.requestId); if (r) { r.failed = e.errorText; r.end = Date.now() } })
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('TM_')) tm.push({ t: Date.now(), line: t }) })
  const throttle = (p) => cdp.send('Network.emulateNetworkConditions', p
    ? { offline: false, latency: p.latency, downloadThroughput: p.down, uploadThroughput: p.up }
    : { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  const wait = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(50); return cond() }
  const seen = (re, from = 0) => tm.find((x) => x.t >= from && re.test(x.line))
  const url = `http://127.0.0.1:${server.address().port}/?tm=1&nodebug`
  return { server, ctx, page, cdp, reqs, tm, throttle, wait, seen, url,
    close: async () => { await ctx.close(); server.close() } }
}

function bytesBy(reqs, from, to = Infinity) {
  const out = {}
  for (const r of reqs.values()) {
    if (r.t < from || r.t > to) continue
    const k = kindOf(r.url)
    out[k] = (out[k] ?? 0) + (r.bytes ?? 0)
  }
  return out
}

async function cold(browser, side, bundle, runName) {
  const v = await open(browser, bundle, null, true)
  await v.throttle(PROFILES[runName])
  const t0 = Date.now()
  // The site root with no harness switch: a release build opens on the landing (Start), as visitors see it.
  const rootUrl = v.url.replace(/\/\?.*$/, '/')
  await v.page.goto(rootUrl, { waitUntil: 'domcontentloaded', timeout: 900000 })
  const ok = await v.wait(() => v.seen(/^TM_LANDING open/), 900000)
  const coldMs = Date.now() - t0
  const coldBytes = [...v.reqs.values()].reduce((n, r) => n + (r.bytes ?? 0), 0)
  const coldBy = bytesBy(v.reqs, t0)
  const top = [...v.reqs.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12).map((r) => `${r.bytes} ${r.url.replace(/^https?:\/\/[^/]+/, '')}`)
  await v.page.screenshot({ path: `${OUT}/${side}-cold-${runName}.png` })
  v.reqs.clear(); v.tm.length = 0
  const t1 = Date.now()
  await v.page.reload({ waitUntil: 'domcontentloaded', timeout: 900000 })
  await v.wait(() => v.seen(/^TM_LANDING open/), 900000)
  const warmMs = Date.now() - t1
  const warmBytes = [...v.reqs.values()].reduce((n, r) => n + (r.bytes ?? 0), 0)
  await v.close()
  return { side, run: runName, ok, coldMs, coldBytes, coldBy, top, warmMs, warmBytes }
}

async function walk(browser, side, bundle, runName, n) {
  const L = link()
  L.profile = PROFILES[runName] ? { bps: PROFILES[runName].down, latency: PROFILES[runName].latency } : null
  const v = await open(browser, bundle, L)
  const { page, wait, seen, tm } = v
  // The engine loads unshaped (a phone that opened the page earlier); the hall starts as soon as it runs.
  await page.goto(v.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(() => seen(/^TM_ROOM enter hall/), 120000)
  const start = seen(/^TM_ROOM enter hall/)?.t ?? Date.now()
  await wait(() => seen(/^TM_PAGE 0 /, start), LIMIT_MS)
  // Peanut's welcome: read through it (WELCOME=open leaves it open and only stands still).
  await wait(() => seen(/^TM_WELCOME (show|skip)/, start), 20000)
  if (process.env.WELCOME === 'open') {
    await page.waitForTimeout(Number(process.env.STAND_MS ?? 45000))
    const shot = `${OUT}/${side}-${runName}-${n}-welcome.png`
    await page.screenshot({ path: shot })
    await v.close()
    const s = (t) => t - start
    return { side, run: runName, n, welcome: 'open', shot,
      npc: tm.filter((x) => x.t >= start && /^TM_NPC (shown|idle|ready|LOAD)|^TM_NPC_LOAD/.test(x.line)).map((x) => `${s(x.t)} ${x.line}`),
      art: tm.filter((x) => x.t >= start && /^TM_ART piece/.test(x.line)).map((x) => `${s(x.t)} ${x.line.slice(0, 90)}`),
      bytes: L.log.filter((e) => e.t >= start).reduce((o, e) => { const k = kindOf(e.path); o[k] = (o[k] ?? 0) + (e.sent ?? e.bytes ?? 0); return o }, {}),
      requests: L.log.filter((e) => e.t >= start).map((e) => ({ t: e.t - start, end: e.end ? e.end - start : null, bytes: e.sent ?? e.bytes, size: e.bytes, kind: kindOf(e.path), path: e.path })) }
  } else {
    for (let i = 0; i < 6 && seen(/^TM_WELCOME show/, start) && !seen(/^TM_WELCOME done/, start); i++) {
      await page.keyboard.press('Enter'); await page.waitForTimeout(400)
    }
  }
  // Where each painting hangs (the "where" hook), in walking order.
  await page.waitForTimeout(300)
  await page.evaluate(() => { window.__tmHook = 'where' })
  await wait(() => seen(/^TM_ART_BOX /, start), 10000)
  await page.waitForTimeout(300)
  const boxes = new Map()
  for (const x of tm) if (x.t >= start && x.line.startsWith('TM_ART_BOX ')) { const [, id, px] = x.line.split(' '); boxes.set(id, Number(px)) }
  const pieces = [...boxes.entries()].sort((a, b) => a[1] - b[1]).slice(0, 4).map(([id, x]) => ({ id, name: 'piece-' + id.slice(0, 8), x }))
  const camera = () => Number([...tm].reverse().find((x) => /camera=/.test(x.line))?.line.match(/camera=([-\d.]+)/)[1] ?? 0)
  const shown = (name, from = start) => tm.filter((x) => x.t >= from && x.line.startsWith(`TM_ART ${name} `))
  const tierOf = (line) => Number(line.match(/ tier=(\d+)/)?.[1] ?? 0)
  const isSharp = (name) => shown(name).some((x) => tierOf(x.line) > 0)
  const stage = (m) => console.error(`[${side} ${runName} ${n}] ${((Date.now() - start) / 1000).toFixed(1)}s ${m}`)
  stage(`pieces ${pieces.map((p) => p.name + '@' + p.x.toFixed(2)).join(' ')} camera=${camera()}`)
  // The figure's own x, asked for every 80 ms through the "where" hook (TM_STATS is once a second).
  const figure = () => Number([...tm].reverse().find((x) => x.line.startsWith('TM_WHERE character '))?.line.split(' ')[2] ?? -1e9)
  await page.mouse.click(195, 80)
  const arrive = []
  for (const p of pieces) {
    await page.keyboard.down('ArrowRight')
    const until = Date.now() + 60000
    while (figure() < p.x - 0.1 && Date.now() < until) { await page.evaluate(() => { window.__tmHook = 'where' }); await page.waitForTimeout(80) }
    await page.keyboard.up('ArrowRight')
    arrive.push(Date.now())
    stage(`at ${p.name} figure=${figure().toFixed(2)}`)
    if (p !== pieces.at(-1)) {
      await page.waitForTimeout(DWELL)
      await page.screenshot({ path: `${OUT}/${side}-${runName}-${n}-at${pieces.indexOf(p) + 1}.png` })
    }
  }
  const last = pieces.at(-1)
  await wait(() => isSharp(last.name), LIMIT_MS)
  stage(`fourth sharp=${isSharp(last.name)}`)
  const wallShot = `${OUT}/${side}-${runName}-${n}-wall.png`
  await page.screenshot({ path: wallShot })
  // Tap the fourth painting where it stands on screen. The figure may have wandered (a seat, a door):
  // walk it back in front of the painting and let the camera settle first.
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => { window.__tmHook = 'where' }); await page.waitForTimeout(150)
    const dx = last.x - figure()
    if (Math.abs(dx) < 0.3) break
    const key = dx > 0 ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key)
    const until = Date.now() + 30000
    while (Math.abs(last.x - figure()) > 0.15 && Math.sign(last.x - figure()) === Math.sign(dx) && Date.now() < until) {
      await page.evaluate(() => { window.__tmHook = 'where' }); await page.waitForTimeout(60)
    }
    await page.keyboard.up(key)
  }
  await page.waitForTimeout(2200)
  const cam = camera()
  const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const py = Number(tm.find((x) => x.line.startsWith(`TM_ART_BOX ${last.id} `))?.line.split(' ')[3] ?? 0)
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h)), camY = fh * (0.7766 - 0.5)
  const tap = Date.now()
  await page.mouse.click(rect.x + rect.w / 2 + (last.x - cam) * rect.h / fh, rect.y + rect.h / 2 - (py - camY) * rect.h / fh)
  await wait(() => seen(/^TM_VIEWER (image|first wall|sharp) /, tap), LIMIT_MS)
  const viewerFirst = seen(/^TM_VIEWER (image|first wall|sharp) /, tap)
  await page.waitForTimeout(2500)
  const viewerShot = `${OUT}/${side}-${runName}-${n}-viewer.png`
  await page.screenshot({ path: viewerShot })
  const end = Date.now()
  await v.close()
  const s = (t) => (t == null ? null : t - start)
  const per = pieces.map((p, i) => {
    const lines = shown(p.name)
    return { name: p.name, arrived: s(arrive[i]), preview: s(lines[0]?.t), previewTier: lines[0] ? tierOf(lines[0].line) : null,
      sharp: s(lines.find((x) => tierOf(x.line) > 0)?.t), sharpTier: lines.find((x) => tierOf(x.line) > 0)?.line.match(/ size=(\S+)/)?.[1] ?? null, lines: lines.map((x) => `${s(x.t)} ${x.line}`) }
  })
  return {
    side, run: runName, n, start, per,
    firstPreview: Math.min(...per.map((p) => p.preview ?? Infinity)),
    fourthSharp: per[3]?.sharp ?? null,
    tapToViewer: viewerFirst ? viewerFirst.t - tap : null, viewerMarker: viewerFirst?.line ?? null,
    bytes: L.log.filter((e) => e.t >= start).reduce((o, e) => { const k = kindOf(e.path); o[k] = (o[k] ?? 0) + (e.sent ?? e.bytes ?? 0); return o }, {}),
    requests: L.log.filter((e) => e.t >= start).map((e) => ({ t: e.t - start, end: e.end ? e.end - start : null, bytes: e.sent ?? e.bytes, size: e.bytes, kind: kindOf(e.path), status: e.status, aborted: e.aborted, path: e.path })),
    npc: tm.filter((x) => x.t >= start && /^TM_NPC/.test(x.line)).map((x) => `${s(x.t)} ${x.line}`),
    gate: tm.filter((x) => x.t >= start && /^TM_(GATE|PACK)/.test(x.line)).map((x) => `${s(x.t)} ${x.line}`),
    fails: tm.filter((x) => x.t >= start && /^TM_ART_(FAIL|STALL|RETRY)/.test(x.line)).map((x) => `${s(x.t)} ${x.line}`),
    wallShot, viewerShot, tm: tm.map((x) => `${s(x.t)} ${x.line.slice(0, 160)}`),
  }
}

// MODE=viewer: CASE=jiji (walk to Jiji Learns to Fish once its wall picture is drawn, tap, read which
// pictures the viewer drew, by their decoded sizes) or CASE=blank (Totoro's Starry Night held back on the
// wall, tapped while blank, its first viewer request reset and the link cut for CUT_MS, then restored).
async function viewer(browser, side, bundle, runName, n) {
  const L = link()
  L.profile = PROFILES[runName] ? { bps: PROFILES[runName].down, latency: PROFILES[runName].latency } : null
  const v = await open(browser, bundle, L)
  const { page, wait, seen, tm } = v
  const CASE = process.env.CASE ?? 'jiji'
  const target = CASE === 'blank' ? '7f25284c' : 'ec723d18'
  await page.goto(v.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(() => seen(/^TM_ROOM enter hall/), 120000)
  const start = seen(/^TM_ROOM enter hall/)?.t ?? Date.now()
  await wait(() => seen(/^TM_PAGE 0 /, start), LIMIT_MS)
  if (CASE === 'blank') ctl.hold = artOf(target)
  await wait(() => seen(/^TM_WELCOME (show|skip)/, start), 20000)
  for (let i = 0; i < 6 && seen(/^TM_WELCOME show/, start) && !seen(/^TM_WELCOME done/, start); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(400)
  }
  await page.evaluate(() => { window.__tmHook = 'where' })
  await wait(() => seen(new RegExp(`^TM_ART_BOX ${target}`), start), 10000)
  const box = seen(new RegExp(`^TM_ART_BOX ${target}`), start).line.split(' ').map(Number)
  const [px, py] = [box[2], box[3]]
  const figure = () => Number([...tm].reverse().find((x) => x.line.startsWith('TM_WHERE character '))?.line.split(' ')[2] ?? -1e9)
  await page.mouse.click(195, 80)
  await page.keyboard.down('ArrowRight')
  const until = Date.now() + 60000
  while (figure() < px - 0.1 && Date.now() < until) { await page.evaluate(() => { window.__tmHook = 'where' }); await page.waitForTimeout(80) }
  await page.keyboard.up('ArrowRight')
  const name = 'piece-' + target
  if (CASE === 'jiji') await wait(() => tm.some((x) => x.line.startsWith(`TM_ART ${name} `) && !/ tier=0 /.test(x.line)), LIMIT_MS)
  else await page.waitForTimeout(2000)
  const wallLines = tm.filter((x) => x.line.startsWith(`TM_ART ${name} `)).map((x) => x.line.slice(0, 110))
  await page.screenshot({ path: `${OUT}/${side}-viewer-${CASE}-dpr${DPR}-${process.env.VIEWPORT ?? "390x844"}-${n}-wall.png` })
  await page.waitForTimeout(1200)
  const cam = Number([...tm].reverse().find((x) => /camera=/.test(x.line))?.line.match(/camera=([-\d.]+)/)[1] ?? 0)
  const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h)), camY = fh * (0.7766 - 0.5)
  const tap = Date.now()
  if (CASE === 'blank') { ctl.resetNext = artOf(target); ctl.resetAfter = tap }
  await page.mouse.click(rect.x + rect.w / 2 + (px - cam) * rect.h / fh, rect.y + rect.h / 2 - (py - camY) * rect.h / fh)
  let cutAt = null, restoreAt = null
  if (CASE === 'blank') {
    // The held wall picture is released only after the viewer opened; its first request is reset and the
    // link is cut, then restored while the viewer stays open.
    // The viewer's own first request is held (a slow preview), then reset; the wall's held requests
    // (made before the tap) go through.
    await wait(() => seen(/^TM_VIEWER (show|first request|image source)/, tap), 20000)
    await page.waitForTimeout(Number(process.env.DELAY_MS ?? 3000))
    ctl.hold = null
    await wait(() => L.log.some((e) => e.reset && e.t >= tap), 20000)
    cutAt = Date.now(); L.drop()
    await page.waitForTimeout(Number(process.env.CUT_MS ?? 4000))
    restoreAt = Date.now(); L.restore()
  }
  await wait(() => seen(/^TM_VIEWER (image|sharp) piece|^TM_VIEWER (image|sharp) [0-9a-f-]{36} /, tap), LIMIT_MS)
  await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 8000))
  const shot = `${OUT}/${side}-viewer-${CASE}-dpr${DPR}-${process.env.VIEWPORT ?? "390x844"}-${n}.png`
  await page.screenshot({ path: shot })
  await v.close()
  const vl = tm.filter((x) => x.t >= tap && /^TM_VIEWER (image|sharp|first|decode|blank)/.test(x.line)).map((x) => `${x.t - tap} ${x.line.slice(0, 140)}`)
  const firstImage = tm.find((x) => x.t >= tap && /^TM_VIEWER (image|sharp) [0-9a-f-]{8}/.test(x.line))
  return { side, run: runName, n, case: CASE, dpr: DPR, wall: wallLines, tapToImage: firstImage ? firstImage.t - tap : null,
    restoreToImage: restoreAt && firstImage ? firstImage.t - restoreAt : null, cut: cutAt ? { at: cutAt - tap, ms: restoreAt - cutAt } : null,
    viewer: vl, shot }
}

// MODE=rooms: first entry to ROOM (default atelier, in the rooms pack), back to the hall, then a revisit:
// the pack is downloaded and mounted once, the revisit asks for nothing again, and the room's music plays
// (page audio on the web: audio/music/<track>.ogg).
async function rooms(browser, side, bundle, runName, n) {
  const L = link()
  L.profile = PROFILES[runName] ? { bps: PROFILES[runName].down, latency: PROFILES[runName].latency } : null
  const v = await open(browser, bundle, L)
  const { page, wait, seen, tm } = v
  const room = process.env.ROOM ?? 'atelier'
  await page.goto(v.url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await wait(() => seen(/^TM_ROOM enter hall/), 120000)
  await page.mouse.click(195, 300) // the first gesture lets audio start
  await page.waitForTimeout(1500)
  const t1 = Date.now()
  await page.evaluate((r) => { window.__tmRoom = r }, room)
  const entered1 = await wait(() => seen(new RegExp(`^TM_ROOM enter ${room} `), t1), LIMIT_MS)
  const e1 = Date.now()
  await page.waitForTimeout(4000)
  await page.screenshot({ path: `${OUT}/${side}-rooms-${room}-first.png` })
  const t2 = Date.now()
  await page.evaluate(() => { window.__tmRoom = 'hall' })
  await wait(() => seen(/^TM_ROOM enter hall /, t2), 60000)
  await page.waitForTimeout(1500)
  const t3 = Date.now()
  await page.evaluate((r) => { window.__tmRoom = r }, room)
  const entered2 = await wait(() => seen(new RegExp(`^TM_ROOM enter ${room} `), t3), 60000)
  const e3 = Date.now()
  await page.waitForTimeout(4000)
  await page.screenshot({ path: `${OUT}/${side}-rooms-${room}-revisit.png` })
  await v.close()
  const log = (from, to) => L.log.filter((e) => e.t >= from && e.t < to)
  const packs = (from, to) => log(from, to).filter((e) => /\/packs\//.test(e.path)).map((e) => `${e.path} ${e.sent ?? e.bytes}`)
  return { side, run: runName, n, room, firstEntry: entered1 ? e1 - t1 : null, revisitEntry: entered2 ? e3 - t3 : null,
    firstPacks: packs(t1, t2), revisitPacks: packs(t3, Date.now()),
    music: tm.filter((x) => /^TM_AUDIO music/.test(x.line)).map((x) => x.line),
    musicFiles: L.log.filter((e) => /audio\/music\//.test(e.path)).map((e) => `${e.path} ${e.status ?? ''} ${e.sent ?? e.bytes}`),
    packLines: tm.filter((x) => /^TM_PACK/.test(x.line)).map((x) => x.line) }
}

const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required', ...(process.env.TM_GPU ? ['--use-angle=gl-egl'] : [])]
const browser = await chromium.launch({ args: LAUNCH_ARGS })
const results = []
for (const run of RUNS) {
  for (let n = 1; n <= (MODE === 'cold' ? 1 : REPEAT); n++) {
    for (const [side, bundle] of Object.entries(BUNDLES)) {
      try { results.push(MODE === 'cold' ? await cold(browser, side, bundle, run) : MODE === 'viewer' ? await viewer(browser, side, bundle, run, n) : MODE === 'rooms' ? await rooms(browser, side, bundle, run, n) : await walk(browser, side, bundle, run, n)) }
      catch (e) { results.push({ side, run, n, error: String(e) }) }
      const r = results.at(-1)
      console.log(JSON.stringify(r.error || r.welcome || MODE === 'viewer' || MODE === 'rooms' ? { ...r, requests: undefined } : MODE === 'cold' ? { ...r, top: undefined }
        : { side: r.side, run: r.run, n: r.n, firstPreview: r.firstPreview, fourthSharp: r.fourthSharp, tapToViewer: r.tapToViewer, per: r.per.map(({ lines, ...p }) => p) }))
    }
  }
}
await browser.close()
await writeFile(`${OUT}/walk4-${MODE}.json`, JSON.stringify(results, null, 2))
console.log(`wrote ${OUT}/walk4-${MODE}.json`)
