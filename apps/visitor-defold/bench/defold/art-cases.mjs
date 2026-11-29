// Art-loading cases for the Defold hall (Defold only). Needs a build with test hooks:
//   SETTINGS=bench/defold/test-hooks.settings scripts/build.sh html5 dist/html5-hooks
// Usage: [BUNDLE=dist/html5-hooks/TinyMuseums] [OUT=<fresh dir>] [CASES=immediate,delayed,...] node bench/defold/art-cases.mjs
// Same conditions as compare2.mjs: headless Chromium, 390x844 CSS px at DPR 3, CDP CPU throttle 20x, CDP
// touch, compositor screencast frames. Each case ends when every painting is shown, failed or cancelled,
// or at CASE_TIMEOUT_MS, which is reported as a failure. Input is timed per move: sent (before the CDP
// call), dispatched (the page's pointermove), received in Lua (TM_IN) and the first changed screencast frame.
import { chromium } from 'playwright'
import sharp from 'sharp'
import { writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { outDir } from '../out-dir.mjs'
import { hallPage, pieceFile } from '../../scripts/fixture-hall.mjs'

const HERE = dirname(new URL(import.meta.url).pathname)
const APP = resolve(HERE, '../..')
const BUNDLE = resolve(process.env.BUNDLE || `${APP}/dist/html5-hooks/TinyMuseums`)
const OUT = outDir(`${HERE}/results`, `${HERE}/results-2`)
const THROTTLE = 20, VIEW = { width: 390, height: 844 }, DPR = 3
const CASE_TIMEOUT_MS = 60000, DELAY_MS = 2000
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.png': 'image/png' }

// Per-case server behaviour, set before each visit.
let rule = {}, requests = [], held = [], lastRequest = 0
// Held responses (rule.holdAll) are released together once requests have stopped for 400 ms.
setInterval(() => { if (held.length && Date.now() - lastRequest > 400) held.splice(0).forEach((f) => f()) }, 50).unref()
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (p.endsWith('/')) p += 'index.html'
  if (p.startsWith('/pieces/')) {
    const name = p.match(/piece-[0-9a-f]+/)?.[0]
    requests.push({ t: Date.now(), p, name }); lastRequest = Date.now()
    if (rule.delay) await new Promise((r) => setTimeout(r, rule.delay))
    if (rule.holdAll) await new Promise((r) => held.push(r))
    if (rule.missing === name) return res.writeHead(404).end()
    if (rule.corrupt === name) return res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from('\x89PNG\r\n\x1a\nnot really a png'))
  }
  if (p === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  try {
    const f = p.startsWith('/pieces/') ? pieceFile(p) : join(BUNDLE, p)
    res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(f))
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const URL0 = `http://127.0.0.1:${server.address().port}/`

const INIT = `(() => {
  const G = window.__g = { moves: [], raf: [] }
  addEventListener('pointermove', (e) => G.moves.push(performance.timeOrigin + e.timeStamp), true)
  const tick = (ts) => { G.raf.push(performance.timeOrigin + ts); requestAnimationFrame(tick) }; requestAnimationFrame(tick)
})()`

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null }
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10)

async function grey(b64) {
  return sharp(Buffer.from(b64, 'base64')).greyscale().resize(98, 211, { fit: 'fill' }).raw().toBuffer()
}
const mad = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length }

async function visit(ctx, name, c) {
  rule = c.rule || {}; requests = []; held = []
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })
  const tm = [], errors = [], frames = []
  const t0 = Date.now()
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('TM_')) tm.push({ t: Date.now(), line: t }) })
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  await page.addInitScript(INIT)
  cdp.on('Page.screencastFrame', (e) => { frames.push({ ts: e.metadata.timestamp * 1000, data: e.data }); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}) })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, maxWidth: 195, maxHeight: 422, everyNthFrame: 1 })
  const touch = (type, x, y = 520) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const sent = []
  // A swipe left then back: press, hold 100 ms, 24 moves 16 ms apart, release.
  const swipe = async () => {
    await touch('touchStart', 300); await page.waitForTimeout(100)
    for (let i = 1; i <= 24; i++) { const x = 300 - 12 * (i <= 12 ? i : 24 - i); sent.push(Date.now()); await touch('touchMove', x); await page.waitForTimeout(16) }
    await touch('touchEnd')
  }
  // Every painting the hall asked for has been shown, failed or cancelled, and no request came for 1 s.
  const asked = () => [...new Set(requests.map((r) => r.name))]
  const terminal = () => {
    const done = new Set()
    for (const { line } of tm) { const [tag, n] = line.split(' '); if (['TM_ART', 'TM_ART_FAIL', 'TM_ART_CANCEL'].includes(tag)) done.add(n) }
    const shown = tm.filter((x) => x.line.startsWith('TM_ART ')).length
    return asked().length > 0 && asked().every((n) => done.has(n)) && Date.now() - lastRequest > 1000 && (!c.expectAfterEnter || shown >= asked().length)
  }
  const settled = () => requests.length > 0 && Date.now() - lastRequest > 500
  const wait = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await page.waitForTimeout(50); return cond() }

  await page.goto(URL0, { waitUntil: 'commit' })
  const firstReq = await wait(() => requests.length > 0, 30000)
  if (c.hook) { await wait(settled, 10000); for (const h of c.hook) { await page.evaluate((v) => { window.__tmHook = v }, h); await page.waitForTimeout(400) } }
  if (c.rule?.holdAll) await wait(() => settled() && held.length === 0, 30000)
  if (c.walk) {
    // Walk right with the arrow key until the camera stops moving (the hall's end).
    await wait(settled, 15000)
    await page.mouse.click(195, 80) // a touch gives the page no keyboard focus; a click does (it taps bare wall)
    await page.keyboard.down('ArrowRight')
    // Stats arrive once a second; the end is five samples in a row at the same camera x.
    const cams = () => tm.filter((x) => x.line.startsWith('TM_STATS texture')).map((x) => Number(x.line.match(/camera=([-\d.]+)/)[1]))
    const end = Date.now() + 300000
    const atEnd = () => { const c = cams().slice(-5); return c.length === 5 && c[0] > 20 && c.every((v) => Math.abs(v - c[0]) < 0.01) }
    while (Date.now() < end && !atEnd()) await page.waitForTimeout(1000)
    await page.keyboard.up('ArrowRight')
  }
  if (c.cycles) {
    await wait(settled, 15000)
    for (let i = 0; i < c.cycles; i++) {
      await page.evaluate(() => { window.__tmRoom = 'leave' }); await wait(() => tm.filter((x) => x.line.startsWith('TM_ROOM left')).length > i, 15000)
      await page.evaluate(() => { window.__tmRoom = 'enter' }); await wait(() => tm.filter((x) => x.line.startsWith('TM_ROOM enter')).length > i + 1, 15000)
      await page.waitForTimeout(4000)
    }
  }
  const swipeAt = Date.now()
  if (firstReq && !c.walk) await swipe()
  const ended = await wait(terminal, CASE_TIMEOUT_MS)
  await page.waitForTimeout(c.settleMs ?? 500)
  const shot = `${OUT}/${name}.png`
  await page.screenshot({ path: shot })
  await cdp.send('Page.stopScreencast')
  const g = await page.evaluate(() => ({ moves: __g.moves, raf: __g.raf, origin: performance.timeOrigin }))
  await page.close()

  // Lua receipt: the first TM_IN at or after each dispatched move (moves within one engine frame share it).
  const lua = tm.filter((x) => x.line.startsWith('TM_IN ')).map((x) => Number(x.line.split(' ')[1]))
  const moves = g.moves.filter((m) => m >= swipeAt)
  const perMove = moves.map((d, i) => {
    const l = lua.find((v) => v >= d - 1)
    return { sentToDispatch: sent[i] != null ? d - sent[i] : null, dispatchToLua: l != null ? l - d : null }
  })
  // First visible movement: the first screencast frame after the first move that differs from the last one before it.
  let visibleMs = null
  if (moves.length) {
    const before = frames.filter((f) => f.ts <= moves[0]).at(-1), after = frames.filter((f) => f.ts > moves[0])
    if (before) {
      const base = await grey(before.data)
      for (const f of after) { if (mad(await grey(f.data), base) > 1) { visibleMs = f.ts - moves[0]; break } }
    }
  }
  const art = tm.filter((x) => x.line.startsWith('TM_ART ')).map((x) => {
    const [, n, total, ...kv] = x.line.split(' ')
    return { name: n, at: x.t - t0, totalMs: Number(total), ...Object.fromEntries(kv.map((s) => s.split('=')).map(([k, v]) => [k, isNaN(v) ? v : Number(v)])) }
  })
  const firstArtReq = requests[0]?.t
  const lastShown = Math.max(...tm.filter((x) => /^TM_ART(_FAIL|_CANCEL)? /.test(x.line)).map((x) => x.t))
  const gaps = g.raf.filter((t) => t >= (firstArtReq ?? Infinity) && t <= lastShown).map((t, i, a) => (i ? t - a[i - 1] : 0)).slice(1)
  const window_ = g.raf.filter((t) => t >= (firstArtReq ?? Infinity) && t <= lastShown)
  const stalls = window_.slice(1).map((t, i) => ({ endAt: Math.round(t - t0), ms: r1(t - window_[i]) })).filter((x) => x.ms > 100)
  const lag = perMove.map((m) => m.dispatchToLua).filter((v) => v != null)
  return {
    case: name, ended, timedOut: !ended, errors, screenshot: shot, asked: [...new Set(requests.map((r) => r.name))],
    pages: tm.filter((x) => /^TM_PAGE/.test(x.line)).map((x) => `${x.t - t0} ${x.line}`),
    rooms: tm.filter((x) => /^TM_(ROOM|STATS final)/.test(x.line)).map((x) => `${x.t - t0} ${x.line}`),
    heap: tm.filter((x) => x.line.startsWith('TM_STATS texture')).map((x) => Object.fromEntries(x.line.split(' ').slice(1).map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)]))),
    requests: requests.map((r) => ({ at: r.t - t0, path: r.p })),
    firstArtRequestMs: firstArtReq ? firstArtReq - t0 : null,
    swipeStartMs: swipeAt - t0,
    art, failures: tm.filter((x) => /^TM_ART_(FAIL|CANCEL|STALE) /.test(x.line)).map((x) => ({ at: x.t - t0, line: x.line })),
    moves: { sent: sent.length, dispatched: moves.length, receivedInLua: lua.length, missingDispatch: Math.max(0, sent.length - moves.length) },
    eventLagMs: { n: lag.length, p50: r1(pct(lag, 0.5)), p95: r1(pct(lag, 0.95)), max: r1(lag.length ? Math.max(...lag) : null), unmatched: perMove.length - lag.length },
    sentToDispatchMs: { p50: r1(pct(perMove.map((m) => m.sentToDispatch).filter((v) => v != null), 0.5)) },
    firstVisibleMoveMs: r1(visibleMs),
    stalls, tmLog: tm.filter((x) => !x.line.startsWith('TM_IN')).map((x) => `${x.t - t0} ${x.line}`),
    framesWhileLoading: { n: gaps.length, p50: r1(pct(gaps, 0.5)), p95: r1(pct(gaps, 0.95)), worstStallMs: r1(gaps.length ? Math.max(...gaps) : null) },
  }
}

const all = (r) => r.asked.length > 0 && r.art.length === r.asked.length
const count = (r, tag) => r.failures.filter((f) => f.line.startsWith(tag + ' ')).length
const CASES = {
  immediate: { check: all },
  delayed: { rule: { delay: DELAY_MS }, check: all },
  simultaneous: { rule: { holdAll: true }, check: all },
  warm: { warm: true, check: all },
  'corrupt-and-404': {
    rule: { corrupt: 'piece-0df110f9', missing: 'piece-af5e9007' },
    check: (r) => r.art.length === r.asked.length - 2 && count(r, 'TM_ART_FAIL') === 2 &&
      ['piece-0df110f9', 'piece-af5e9007'].every((n) => r.requests.filter((q) => q.path.includes(n)).length === 1),
  },
  'leave-mid-load': {
    rule: { delay: DELAY_MS }, hook: ['leave'], settleMs: DELAY_MS + 1000,
    check: (r) => r.art.length === 0 && count(r, 'TM_ART_CANCEL') === r.asked.length,
  },
  'stale-callbacks': {
    rule: { delay: DELAY_MS }, hook: ['leave', 'enter'], expectAfterEnter: true,
    check: (r) => r.art.length === r.asked.length && count(r, 'TM_ART_STALE') === r.asked.length,
  },
  // The whole paginated hall: every page arrives, all 26 slots are laid out, and what is spawned and
  // held in textures stays bounded by the window however far the visitor walks.
  'walk-hall': {
    walk: true, settleMs: 1000, // a desktop visitor with the arrow keys; phones walk by swipe (the other cases)
    check: (r) => r.pages.length >= 1 && r.heap.at(-1)?.slots === 26 && Math.max(...r.heap.map((h) => h.spawned)) <= 30 &&
      Math.max(...r.heap.map((h) => h.texture_bytes)) <= 24e6,
  },
  // Ten leave/enter cycles through the room controller (collection proxy unload and load). Textures go
  // back to zero on every leave, and the wasm heap stops growing after the first cycles.
  'room-cycles': {
    cycles: 10, settleMs: 1000,
    check: (r) => r.rooms.filter((l) => l.includes('TM_STATS final')).every((l) => l.endsWith('texture_bytes=0')) &&
      r.rooms.filter((l) => l.includes('TM_ROOM enter')).length === 11 && new Set(r.heap.slice(-10).map((h) => h.heap)).size <= 2,
  },
}

const browser = await chromium.launch({ headless: true })
const newCtx = () => browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, hasTouch: true, isMobile: true })
const pick = (process.env.CASES || Object.keys(CASES).join(',')).split(',')
const results = { env: { chromium: browser.version(), node: process.version, throttle: THROTTLE, viewport: VIEW, dpr: DPR, bundle: BUNDLE, delayMs: DELAY_MS, caseTimeoutMs: CASE_TIMEOUT_MS }, cases: [] }
for (const name of pick) {
  const c = CASES[name]
  // Arrow keys reach the game only in a desktop context (mobile emulation sends them nowhere it reads).
  const ctx = c.walk ? await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR }) : await newCtx()
  if (c.warm) { rule = {}; const p = await ctx.newPage(); await p.goto(URL0); await p.waitForTimeout(15000); await p.close() }
  const r = await visit(ctx, name, c)
  await ctx.close()
  r.passed = !r.timedOut && r.errors.length === 0 && c.check(r)
  results.cases.push(r)
  writeFileSync(`${OUT}/art-cases.json`, JSON.stringify(results, null, 1))
  console.log(`${r.passed ? 'ok  ' : 'FAIL'} ${name}: art ${r.art.length}/${r.asked.length}, failures ${r.failures.map((f) => f.line).join('; ') || 'none'}, lag p95 ${r.eventLagMs.p95} ms (n=${r.eventLagMs.n}), worst stall ${r.framesWhileLoading.worstStallMs} ms, first visible move ${r.firstVisibleMoveMs} ms`)
}
await browser.close(); server.close()
if (results.cases.some((r) => !r.passed)) process.exit(1)
