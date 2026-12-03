// Batch B3's repeatable atelier check: the close-ups and keeps are laid out in the window's own
// CSS pixels and hit where drawn at 1920x1080 DPR1 (mouse), 375x667 DPR2 and 390x844 DPR3 (touch).
// For the closet, the mirror, the keep stamps and the minimap it taps the centre, then each edge
// inset 3 px, then 10 px outside, and asserts the matching TM_ hook fires (or that nothing does).
// It also captures web and Defold idle/closet/mirror/loading side-by-sides and checks the loading
// curtain covers the whole window opaquely. Through the hall door the web's atelier art is already
// cached, so stage.ts skips its 2.8 s minLoadingMs and the curtain lifts as soon as the visitor
// stands (measured at the hall door, H2-7); a cold direct load keeps the 2.8 s hold.
// Usage: node scripts/lab-atelier-2.mjs [bundle-dir] [out-dir]
// ONLY=d1080,se,ph picks sizes; SKIP_WEB=1 skips the web captures.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from '/home/shan/tiny-museum/node_modules/sharp/lib/index.js'
import { chromium } from 'playwright'
import { WebSocketServer } from 'ws'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/parity-fix-2/T/lab')
await mkdir(out, { recursive: true })
const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const VP = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const TOUCH = { d1080: false, se: true, ph: true }
const WEB = 'http://localhost:3000'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

let passed = true
let checks = 0
const check = (ok, label, detail = '') => {
  checks++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${!ok && detail ? ` — ${detail}` : ''}`)
  passed = ok && passed
  return ok
}
const allLines = (P) => P.lines.map(([, t]) => t)
const since = (P, m) => allLines(P).slice(m)
const last = (P, re) => { let x = null; for (const t of allLines(P)) { const y = re.exec(t); if (y) x = y } return x }
const lastSince = (P, m, re) => { let x = null; for (const t of since(P, m)) { const y = re.exec(t); if (y) x = y } return x }
async function waitSince(P, m, re, ms = 2500) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (lastSince(P, m, re)) return true; await P.page.waitForTimeout(60) }
  return false
}
async function waitLine(P, re, ms = 2500) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (last(P, re)) return true; await P.page.waitForTimeout(60) }
  return false
}

// ---- fixture server: the Defold bundle, the hall, a member wearing an unkept Kiki dress ----
const outfit = (costume) => ({ version: 3, doc: {
  character: { v: 'bunny', at: 1 }, costume: { v: costume, at: 2 }, bow: { v: null, at: 3 }, top: { v: null, at: 0 },
} })
let stored = outfit('kiki')
const wallet = { balance: 300, items: [] } // nothing kept: the Kiki dress and the character stamps show
const puts = []
const atelierHits = [] // the booth paintings asked of the page (blocked)
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/presence/ticket') return json(200, { ticket: 'lab-ticket', url: WS_URL, exp: Date.now() + 600000 })
  if (path === '/api/me') return json(200, { member: { id: 'lab-member', email: 'lab@example.test' } })
  if (path === '/api/me/slots') return json(200, { slots: stored ? { outfit: stored } : {} })
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') {
    let body = ''
    for await (const c of req) body += c
    puts.push(body)
    const input = JSON.parse(body)
    stored = { version: input.version, doc: input.doc }
    return json(200, stored)
  }
  if (path === '/api/wallet') return json(200, { ...wallet, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/wallet/claim') return json(200, { ...wallet, bait: {}, results: [] })
  if (path === '/api/wallet/buy' && req.method === 'POST') return json(200, { ...wallet, bait: {} })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  // The booth's paintings ship inside the game (custom_resources): the web app's /assets/atelier/ is
  // blocked here, so a painting only shows if the bundle carries it.
  if (path.startsWith('/assets/atelier/')) { atelierHits.push(path); return res.writeHead(404).end() }
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  if (path.endsWith('/')) path += 'index.html'
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const DEFOLD = `http://127.0.0.1:${server.address().port}/`
// A minimal presence room: the atelier's chat button is hidden when presence is off (Here.status
// "off"), as it was in the fixture before this; the web always has the owner's presence server.
const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' })
await new Promise((ok) => wss.on('listening', ok))
const WS_URL = `ws://127.0.0.1:${wss.address().port}`
wss.on('connection', (ws) => {
  ws.on('error', () => {})
  ws.send(JSON.stringify({ t: 'welcome', pid: 'lab-peer', peers: [], holds: {} }))
})

const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })

async function openPage(vp, side) {
  const ctx = await browser.newContext({ ...VP[vp], reducedMotion: 'no-preference' })
  const page = await ctx.newPage()
  const P = { page, ctx, vp, lines: [] }
  page.on('console', (m) => { const t = m.text().trim(); if (/^TM_/.test(t)) P.lines.push([Date.now(), t]) })
  page.on('pageerror', (e) => P.lines.push([Date.now(), 'pageerror ' + e]))
  if (side === 'web') await ctx.addInitScript(() => { const st = () => { const e = document.createElement('style'); e.textContent = 'nextjs-portal{display:none!important}'; document.documentElement.append(e) }; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', st) : st() })
  await page.goto(side === 'web' ? `${WEB}/museum/atelier` : DEFOLD, { waitUntil: 'domcontentloaded', timeout: 120000 })
  return P
}
const rectOf = (P) => P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })

async function touchTap(P, x, y) {
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await P.page.waitForTimeout(200)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}
async function tap(P, x, y, hold = 180) {
  if (TOUCH[P.vp]) { await touchTap(P, x, y); return }
  await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(hold); await P.page.mouse.up()
}
const shot = async (P, name) => P.page.screenshot({ path: `${out}/${name}-${P.vp}.png` })

// ---- web helpers ----
const webCam = (P) => P.page.evaluate(() => window.__tmPerf?.snapshot().cameraX)
function worldScreen(P, r, x, y, cam) {
  const fh = Math.max(6.4, 3.6 / (r.w / r.h))
  const camY = fh * (0.7766 - 0.5)
  return { x: r.x + r.w / 2 + (x - cam) * r.h / fh, y: r.y + r.h / 2 - (y - camY) * r.h / fh }
}
async function webGoto(P, x) {
  for (let i = 0; i < 6; i++) {
    const c = await webCam(P)
    if (typeof c !== 'number') { await P.page.waitForTimeout(500); continue }
    if (Math.abs(c - x) < 0.25) return c
    const key = c < x ? 'ArrowRight' : 'ArrowLeft'
    await P.page.keyboard.down(key)
    const t0 = Date.now()
    while (Date.now() - t0 < 20000) {
      const n = await webCam(P)
      if (typeof n === 'number' && (key === 'ArrowRight' ? n >= x - 0.25 : n <= x + 0.25)) break
      await P.page.waitForTimeout(30)
    }
    await P.page.keyboard.up(key)
    await P.page.waitForTimeout(500)
  }
  return webCam(P)
}
async function webTapWorld(P, r, x, y) { const s = worldScreen(P, r, x, y, await webCam(P)); await tap(P, s.x, s.y) }

// ---- Defold helpers ----
async function defoldCam(P) {
  const r = await rectOf(P)
  const m = P.lines.length
  await tap(P, r.x + r.w / 2, r.y + 40)
  if (!(await waitSince(P, m, /^TM_TAP /, 1500))) return null
  return Number(lastSince(P, m, /^TM_TAP (-?[\d.]+)/)[1])
}
async function defoldWalkTo(P, x) {
  for (let i = 0; i < 30; i++) {
    const c = await defoldCam(P)
    if (c === null) return null
    if (Math.abs(c - x) < 0.25) return c
    const key = c < x ? 'ArrowRight' : 'ArrowLeft'
    await P.page.keyboard.down(key)
    await P.page.waitForTimeout(Math.min(900, 220 + Math.abs(c - x) * 200))
    await P.page.keyboard.up(key)
    await P.page.waitForTimeout(500)
  }
  return defoldCam(P)
}
async function defoldTapWorld(P, r, x, y) {
  const cam = await defoldCam(P)
  if (cam === null) return false
  const s = worldScreen(P, r, x, y, cam)
  await tap(P, s.x, s.y)
  return true
}
async function enterAtelier(P) {
  await waitLine(P, /^TM_RIG ready/, 30000)
  await P.page.waitForTimeout(800)
  await P.page.evaluate(() => { window.__tmHook = 'goto:-3.6' })
  // The hall camera eases to its left bound after the jump; hold Left until it settles, then read it
  // from a calibration tap's world point (the same number the atelier's camera code uses).
  await P.page.keyboard.down('ArrowLeft')
  await P.page.waitForTimeout(1500)
  await P.page.keyboard.up('ArrowLeft')
  await P.page.waitForTimeout(700)
  const r = await rectOf(P)
  let cam = await defoldCam(P)
  await P.page.waitForTimeout(400)
  cam = await defoldCam(P) ?? cam
  check(cam !== null, 'the hall camera reads before the door tap')
  const s = worldScreen(P, r, -3.6, 1.2, cam ?? -2.94)
  const mark = P.lines.length
  await tap(P, s.x, s.y)
  check(await waitSince(P, mark, /^TM_ATELIER loading/, 12000), 'the atelier loading curtain shows after the hall door')
  // The chrome's entry animation (0.5 s delay + 0.6 s) is part of the state: the web's Home and
  // Settings are over the curtain, so sample after they are drawn, while the curtain is still up.
  await P.page.waitForTimeout(300)
  const loadingShot = await P.page.screenshot()
  check(await waitLine(P, /^TM_ATELIER loaded/, 12000), 'the atelier loading curtain lifts once the visitor stands')
  const lift = last(P, /TM_ATELIER curtain lift after ([\d.]+)s/)
  await P.page.waitForTimeout(400)
  return { loadingShot, lift: lift ? Number(lift[1]) : null }
}

// The loading curtain must cover the visible window: sample inside the canvas corners and edges.
async function curtainOpaque(buffer) {
  const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true })
  const pts = [[0.05, 0.2], [0.95, 0.2], [0.05, 0.8], [0.95, 0.8], [0.1, 0.5], [0.9, 0.5]]
  const bad = []
  for (const [u, v] of pts) {
    const x = Math.floor(info.width * u), y = Math.floor(info.height * v)
    const i = (y * info.width + x) * info.channels
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    if (Math.abs(r - 58) > 6 || Math.abs(g - 7) > 6 || Math.abs(b - 7) > 6) bad.push(`${u},${v}=(${r},${g},${b})`)
  }
  return bad
}

// Pixels in a square round a page CSS point: [r,g,b] list for colour checks.
async function pixels(P, input, cx, cy, half = 6) {
  const dpr = VP[P.vp]?.deviceScaleFactor ?? 1
  const { data, info } = await sharp(input).raw().toBuffer({ resolveWithObject: true })
  const x0 = Math.max(0, Math.floor((cx - half) * dpr)), x1 = Math.min(info.width - 1, Math.ceil((cx + half) * dpr))
  const y0 = Math.max(0, Math.floor((cy - half) * dpr)), y1 = Math.min(info.height - 1, Math.ceil((cy + half) * dpr))
  const out = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * info.width + x) * info.channels
    out.push([data[i], data[i + 1], data[i + 2]])
  }
  return out
}
// Bright (pink/cream) pixels in the screen's top-right, where Home and Settings stand; the curtain
// is #3a0707. The web's loading screen covers them too.
async function chromePixels(buffer) {
  const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true })
  const x0 = Math.floor(info.width * 0.86), x1 = Math.floor(info.width * 0.98)
  const y0 = Math.floor(info.height * 0.03), y1 = Math.floor(info.height * 0.08)
  let n = 0
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * info.width + x) * info.channels
    if (data[i] > 120 && data[i + 1] > 60) n++
  }
  return n
}

// ---- controls from lua/atelier.lua, in CSS px for the live canvas size ----
function controlRects(W, H) {
  return JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local A = require "lua.atelier"
local c, m = A.closet(${W}, ${H}), A.mirror(${W}, ${H})
local function r(t) return string.format('{"x":%.2f,"y":%.2f,"w":%.2f,"h":%.2f}', t.x, t.y, t.w, t.h) end
io.write('{"closet":{"close":', r(c.close), ',"tab1":', r(c.tabs[1]), ',"tab2":', r(c.tabs[2]),
  ',"shuffle":', r(c.shuffle), ',"done":', r(c.done), ',"stage":', r(c.stage), '},"mirror":{"close":', r(m.close),
  ',"prev":', r(m.prev), ',"next":', r(m.next), ',"reflection":', r(m.reflection), '}}')
  `], { encoding: 'utf8' }))
}
// Mean absolute 4-neighbour difference over RGB in a CSS-px crop (lab-blur.mjs's sharpness metric).
async function mad(file, crop, scale) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const x0 = Math.round(crop.x * scale), y0 = Math.round(crop.y * scale)
  const x1 = Math.min(info.width - 1, Math.round((crop.x + crop.w) * scale)), y1 = Math.min(info.height - 1, Math.round((crop.y + crop.h) * scale))
  let sum = 0, n = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * info.width + x) * 3
    for (let c = 0; c < 3; c++) { sum += Math.abs(data[i + c] - data[i + 3 + c]) + Math.abs(data[i + c] - data[i + info.width * 3 + c]); n += 2 }
  }
  return n ? sum / n : 0
}
// The room's written title and plaque, in world units (lua/atelier.lua M.TITLE/M.PLAQUE: UNIT 198,
// ORIGIN_X 297, FLOOR_Y 628). They are DOM labels on the web and label components here, both
// centred on the same mark and left-aligned in a box of the same width.
const UNIT = 198
const wx = (px) => (px - 297) / UNIT, wy = (py) => (628 - py) / UNIT
const WORDS = {
  title: { x: wx(330), y: wy(147), w: 390 / UNIT, font: (390 / UNIT) * 0.088, lines: 1 },
  plaque: { x: wx(320), y: wy(317), w: 380 / UNIT, font: (380 / UNIT) * 0.058, lines: 4 },
}
// A label's CSS-pixel box at a camera x and canvas rect: centred on its mark, 1.2 lines for the
// one-line title and 1.45 line-height for the plaque (atelier.ts own()/placeLabel + museum.css).
function wordRect(word, cam, r) {
  const fh = Math.max(6.4, 3.6 / (r.w / r.h))
  const at = worldScreen(null, r, word.x, word.y, cam)
  const perUnit = r.h / fh
  const w = word.w * perUnit
  const h = word.font * perUnit * (word.lines === 1 ? 1.2 : 1.45 * word.lines)
  return { x: at.x - w / 2, y: at.y - h / 2, w, h }
}
// The leftmost share of a text box: the first characters of every line. The plaque's box overlaps
// the jewellery box on its right, so the ink and line-edge checks stay left of it.
function leftBand(rect, share = 0.17) { return { ...rect, w: rect.w * share } }
// The first three of the plaque's four lines: above the jewellery box that the fourth line sits beside.
function topLines(rect) { return { ...rect, h: rect.h * 0.75 } }
// How much of a box is on screen, 0..1.
function shown(rect, r) {
  const x0 = Math.max(rect.x, 0), x1 = Math.min(rect.x + rect.w, r.w)
  const y0 = Math.max(rect.y, 0), y1 = Math.min(rect.y + rect.h, r.h)
  return Math.max(0, x1 - x0) * Math.max(0, y1 - y0) / Math.max(1, rect.w * rect.h)
}
async function luma(file, rect, scale) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const x0 = Math.max(0, Math.round(rect.x * scale)), y0 = Math.max(0, Math.round(rect.y * scale))
  const x1 = Math.min(info.width, Math.round((rect.x + rect.w) * scale)), y1 = Math.min(info.height, Math.round((rect.y + rect.h) * scale))
  const out = []
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * info.width + x) * 3
    out.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
  }
  return out
}
// Text ink: the share of a box's pixels well above its own wallpaper median. A sharp or blurred
// label leaves such pixels; a hidden one (wallpaper only) leaves almost none.
async function ink(file, rect, scale, cut = 12) {
  const values = await luma(file, rect, scale)
  if (values.length < 20) return { ink: 0, median: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  let n = 0
  for (const v of values) if (v > median + cut) n++
  return { ink: n / values.length, median }
}
// The left ink edge of each line band in a text box, in CSS px from the box's left; null when a
// band has no ink.
async function lineStarts(file, rect, scale, lines) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const x0 = Math.max(0, Math.round(rect.x * scale)), y0 = Math.max(0, Math.round(rect.y * scale))
  const x1 = Math.min(info.width, Math.round((rect.x + rect.w) * scale)), y1 = Math.min(info.height, Math.round((rect.y + rect.h) * scale))
  const all = []
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * info.width + x) * 3
    all.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
  }
  const sorted = [...all].sort((a, b) => a - b)
  const cut = sorted[Math.floor(sorted.length / 2)] + 12
  const band = (y1 - y0) / lines
  const out = []
  for (let line = 0; line < lines; line++) {
    const ly0 = Math.round(y0 + line * band) + 1, ly1 = Math.round(y0 + (line + 1) * band) - 1
    let best = null
    for (let x = x0; x < x1 && best === null; x++) {
      for (let y = ly0; y <= ly1; y++) {
        const i = (y * info.width + x) * 3
        const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
        if (l > cut) { best = x / scale - rect.x; break }
      }
    }
    out.push(best)
  }
  return out
}
const WEBSTATE = {} // per viewport: the web's closet/mirror camera, canvas rect, minimap box, CSS
const points = (r) => [
  { x: r.x + r.w / 2, y: r.y + r.h / 2, label: 'centre' },
  { x: r.x + 3, y: r.y + r.h / 2, label: 'left' },
  { x: r.x + r.w - 3, y: r.y + r.h / 2, label: 'right' },
  { x: r.x + r.w / 2, y: r.y + 3, label: 'top' },
  { x: r.x + r.w / 2, y: r.y + r.h - 3, label: 'bottom' },
]

async function tapExpect(P, x, y, re, label) {
  const m = P.lines.length
  await tap(P, x, y)
  const ok = await waitSince(P, m, re, 2000)
  check(ok, label, since(P, m).slice(-3).join(' | '))
  return ok
}
async function tapOutside(P, x, y, re, label) {
  const m = P.lines.length
  await tap(P, x, y)
  await P.page.waitForTimeout(450)
  check(!lastSince(P, m, re), `${label} 10 px outside`, since(P, m).slice(-3).join(' | '))
}
// A close-up is open if its "open" came after the room's last "stage off".
const panelOpen = (P) => {
  let open = false
  for (const t of allLines(P)) { if (/^TM_ATELIER open /.test(t)) open = true; else if (t === 'TM_ATELIER stage off') open = false }
  return open
}
async function esc(P) {
  if (!panelOpen(P)) return
  const m = P.lines.length
  await P.page.keyboard.down('Escape')
  await P.page.waitForTimeout(120)
  await P.page.keyboard.up('Escape')
  if (!(await waitSince(P, m, /^TM_ATELIER stage off/, 1500))) await P.page.waitForTimeout(300)
}

async function closetOpen(P, r) {
  await esc(P)
  for (let i = 0; i < 3; i++) {
    const m = P.lines.length
    await defoldTapWorld(P, r, 4.055, 1.4)
    if (await waitSince(P, m, /^TM_ATELIER open closet/, 2500)) return true
    await P.page.waitForTimeout(400)
  }
  return false
}
async function mirrorOpen(P, r) {
  await esc(P)
  for (let i = 0; i < 3; i++) {
    const m = P.lines.length
    await defoldTapWorld(P, r, 1.914, 1.13)
    if (await waitSince(P, m, /^TM_ATELIER open mirror/, 2500)) return true
    await P.page.waitForTimeout(400)
  }
  return false
}

async function defoldChecks(P) {
  await waitLine(P, /^TM_RIG ready bunny/, 30000)
  const chatMark = P.lines.length
  const { loadingShot, lift } = await enterAtelier(P)
  check(lift !== null && lift < 1.5, `the curtain lifts as soon as the visitor stands through the hall door, not after the cold 2.8 s (lifted at ${lift}s)`)
  await writeFile(`${out}/loading-defold-${P.vp}.png`, loadingShot)
  const bad = await curtainOpaque(loadingShot)
  check(bad.length === 0, 'the loading curtain is opaque over the whole window', bad.join(' '))
  // The web's .screen-chrome (z 30) sits above .atelier-loading (z 4), so both stay bright and
  // pressable over the curtain; lab-dim checks the same, at the same state.
  const chrome = await chromePixels(loadingShot)
  check(chrome > 0, 'Home and Settings stay bright over the loading curtain', `${chrome} bright pixels`)
  check(await waitLine(P, /^TM_MAP place atelier/, 3000), 'the atelier map is mounted')
  check(!!last(P, /^TM_MAP title The fashion area/), 'the atelier map is titled The fashion area')
  check(await waitSince(P, chatMark, /^TM_PRESENCE open/, 6000), 'presence opens in the atelier')
  const chat = lastSince(P, chatMark, /^TM_CHAT rect button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  check(!!chat, 'the chat button is laid out in the atelier', since(P, chatMark).filter((t) => /TM_CHAT|TM_PRESENCE/.test(t)).slice(-3).join(' | '))
  await shot(P, 'idle-defold')
  const r = await rectOf(P)
  const L = controlRects(r.w, r.h)
  const pg = (q) => ({ x: r.x + q.x, y: r.y + q.y })
  if (chat) {
    const c = { x: Number(chat[1]), y: Number(chat[2]), w: Number(chat[3]), h: Number(chat[4]) }
    const centre = pg({ x: c.x + c.w / 2, y: c.y + c.h / 2 })
    const ps = await pixels(P, `${out}/idle-defold-${P.vp}.png`, centre.x, centre.y, 12)
    check(ps.some(([rr, gg, bb]) => (rr > 150 && bb > 70) || (rr > 220 && gg > 200)), 'the chat button is drawn')
    const m = P.lines.length
    await tap(P, centre.x, centre.y)
    check(await waitSince(P, m, /^TM_CHAT open/, 2500), 'a tap opens the chat panel')
    await P.page.waitForTimeout(300)
    await shot(P, 'chat-defold')
    await P.page.keyboard.down('Escape'); await P.page.waitForTimeout(120); await P.page.keyboard.up('Escape')
    check(await waitSince(P, m, /^TM_CHAT closed/, 2500), 'Escape closes the chat panel')
  }
  // The map's pin, and the hall it came through. The lab enters from the hall, so the web keeps the
  // plan it has seen (rooms/minimap.ts `seen`): the gallery is a known room, not the faint "unknown"
  // sketch a direct /museum/atelier load has (measured on the web next to webShots below).
  const pin = last(P, /^TM_MAP pin ([\d.]+) ([\d.]+)/)
  check(!!pin, 'the atelier map logs its pin')
  // Only what the atelier map draws after it mounts: the hall map before the room may have shown
  // the fallback's unknown room while /api/hall was still arriving.
  const lines = allLines(P)
  const placed = lines.findIndex((t) => /^TM_MAP place atelier/.test(t))
  const atelierMap = placed >= 0 ? lines.slice(placed) : []
  check(!atelierMap.some((t) => /^TM_MAP unknown /.test(t)), 'the atelier map draws the hall it saw, with no unknown room')
  check(atelierMap.some((t) => /^TM_MAP icon gallery /.test(t)), 'the visited hall gallery is drawn on the atelier map')
  if (pin) {
    const ps = await pixels(P, `${out}/idle-defold-${P.vp}.png`, r.x + Number(pin[1]), r.y + Number(pin[2]) - 9, 12)
    check(ps.some(([rr, gg, bb]) => rr > 150 && rr > gg + 40 && bb > 80 && bb < 200), 'the minimap pin is drawn')
  }
  const camCloset = await defoldWalkTo(P, 4.055)
  const mapBoard = last(P, /TM_MAP rect board ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  await shot(P, 'hud-defold') // the HUD and the written title/plaque sharp, at the closet's camera
  await shot(P, 'plaque-defold')
  const blurMark = P.lines.length
  check(await closetOpen(P, r), 'the wardrobe opens the closet')
  await P.page.waitForTimeout(900)
  await shot(P, 'closet-defold')
  // L1: under the closet the HUD keeps its chrome drawn (the blur path) but the gear is inert behind
  // the close-up's modal input, so Tab must not reach it.
  if (P.vp === 'd1080') {
    const tabMark = P.lines.length
    for (let i = 0; i < 30; i++) { await P.page.keyboard.press('Tab'); await P.page.waitForTimeout(40) }
    const gear = since(P, tabMark).filter((t) => /^TM_HUD focus .*settings-toggle/.test(t))
    check(gear.length === 0, 'the covered settings gear is not a Tab stop', gear.join(' | ') || '30 Tabs never focused it')
  }
  // A2-8: .closet-view's backdrop-filter: blur(6px) on a computer only (owner decision: phones keep the dim).
  const blurred = (await waitSince(P, blurMark, /^TM_ATELIER blur (true|false)/, 2000)) && lastSince(P, blurMark, /^TM_ATELIER blur (true|false)/)[1]
  check(blurred === (P.vp === 'd1080' ? 'true' : 'false'), `the closet backdrop ${P.vp === 'd1080' ? 'blurs' : 'keeps the plain dim'}`, String(blurred))
  const cover = lastSince(P, blurMark, /^TM_HUD cover (off|dim|top|hidden|blur)/)
  check(P.vp === 'd1080' ? cover?.[1] === 'blur' : cover?.[1] === 'hidden',
    `the HUD is ${P.vp === 'd1080' ? 'drawn under the blur' : 'left hidden on a phone'} (${cover?.[1] ?? 'no cover line'})`)
  if (P.vp === 'd1080') {
    // The radius sent to the render script follows the web CSS: blur(6px) is a Gaussian sigma 6, not 3.
    const renderLine = (await waitSince(P, blurMark, /^TM_RENDER .*sigma=([\d.]+).*/, 3000)) && lastSince(P, blurMark, /^TM_RENDER .*sigma=([\d.]+).*/)
    const sigma = renderLine ? Number(renderLine[1]) : null
    check(sigma !== null && sigma >= 5.5 && sigma <= 6.5, `the closet blur radius is the web's 6 px (sigma ${sigma ?? 'none'})`)
    // M1: the chrome is drawn into the blur target through its stencil buffer, so the minimap's
    // CLIPPING_MODE_STENCIL window clips there as it does on screen.
    check(renderLine && / chrome=stencil$/.test(renderLine[0]), 'the blurred chrome goes through the stencil buffer', renderLine?.[0] ?? 'no TM_RENDER line')
  } else {
    check(!last(P, /^TM_RENDER /), `the blur render path never runs on a phone (${P.vp})`)
  }
  if (P.vp === 'd1080' && process.env.SKIP_WEB !== '1') {
    // Against the web's blurred closet at the same size: the room beside the column as soft, the
    // podium, spotlight and figure as sharp (a world-wide blur would soften them too).
    const back = { x: 0.03 * r.w, y: 0.25 * r.h, w: 0.19 * r.w, h: 0.5 * r.h }
    const st = L.closet.stage
    const d = `${out}/closet-defold-${P.vp}.png`, w = `${out}/closet-web-${P.vp}.png`
    const [db, wb, ds, ws] = [await mad(d, back, 1), await mad(w, back, 1), await mad(d, st, 1), await mad(w, st, 1)]
    console.log(`closet sharpness d1080: backdrop defold ${db.toFixed(2)} web ${wb.toFixed(2)}; stage defold ${ds.toFixed(2)} web ${ws.toFixed(2)}`)
    check(db <= wb * 1.5, "the room behind the closet is blurred like the web's", `defold ${db.toFixed(2)} vs web ${wb.toFixed(2)}`)
    check(ds >= ws * 0.6, "the podium, spotlight and figure stay sharp like the web's", `defold ${ds.toFixed(2)} vs web ${ws.toFixed(2)}`)
  }
  // A2-8 coverage: the web's backdrop-filter blurs the HUD too. The map is still drawn (under the
  // blur) and is much softer in the closet than in the sharp frame; the web's is soft the same way.
  const W = WEBSTATE[P.vp]
  check(!!mapBoard, 'the minimap reports its rect')
  if (P.vp === 'd1080') {
    const board = { x: r.x + Number(mapBoard[1]), y: r.y + Number(mapBoard[2]), w: Number(mapBoard[3]), h: Number(mapBoard[4]) }
    const sharp = await mad(`${out}/hud-defold-${P.vp}.png`, board, 1)
    const soft = await mad(`${out}/closet-defold-${P.vp}.png`, board, 1)
    console.log(`closet HUD sharpness d1080: map defold sharp ${sharp.toFixed(2)} blurred ${soft.toFixed(2)}`)
    check(sharp > 0.5 && soft <= sharp * 0.65, 'the minimap is drawn blurred under the closet', `sharp ${sharp.toFixed(2)} -> ${soft.toFixed(2)}`)
    if (W && W.mapCloset) {
      const wsharp = await mad(`${out}/hud-web-${P.vp}.png`, W.mapCloset, 1)
      const wsoft = await mad(`${out}/closet-web-${P.vp}.png`, W.mapCloset, 1)
      console.log(`closet HUD sharpness d1080: web map sharp ${wsharp.toFixed(2)} blurred ${wsoft.toFixed(2)}`)
      check(wsharp > 0.5 && wsoft <= wsharp * 0.7, "web: the minimap is drawn blurred under the closet", `sharp ${wsharp.toFixed(2)} -> ${wsoft.toFixed(2)}`)
      check(soft / Math.max(0.01, sharp) <= (wsoft / Math.max(0.01, wsharp)) * 1.6 + 0.1,
        'the minimap is blurred about as much as the web\'s', `defold ${(soft / sharp).toFixed(2)} web ${(wsoft / wsharp).toFixed(2)}`)
    }
  }
  // NEW 3: the written title and plaque stay visible behind the close-up (the web keeps them).
  if (W && camCloset !== null) {
    const dw = { title: wordRect(WORDS.title, camCloset, r), plaque: wordRect(WORDS.plaque, camCloset, r) }
    const ww = { title: wordRect(WORDS.title, W.closet.cam, W.r), plaque: wordRect(WORDS.plaque, W.closet.cam, W.r) }
    const df = `${out}/closet-defold-${P.vp}.png`, wf = `${out}/closet-web-${P.vp}.png`
    for (const [name, key] of [['title', 'title'], ['description', 'plaque']]) {
      const dr = key === 'plaque' ? topLines(dw[key]) : dw[key]
      const wr = key === 'plaque' ? topLines(ww[key]) : ww[key]
      if (shown(wr, W.r) < 0.45) { console.log(`skip closet ${name} (${P.vp}): off screen on both`); continue }
      // Under the scrim and 6 px blur both labels are faint, so the threshold is tight: the title's
      // one line at +5, the description's block capitals at +4.
      const cut = name === 'title' ? 5 : 4
      const [di, wi] = [await ink(df, dr, VP[P.vp].deviceScaleFactor, cut), await ink(wf, wr, VP[P.vp].deviceScaleFactor, cut)]
      check(wi.ink >= 0.008 && di.ink >= wi.ink * 0.35,
        `the ${name} stays visible behind the closet (${P.vp}: defold ${(di.ink * 100).toFixed(1)}% web ${(wi.ink * 100).toFixed(1)}%)`)
    }
  }
  // NEW 4: the web's plaque is left-aligned; its four lines share a left edge, clear of the box below.
  if (P.vp === 'd1080' && W && camCloset !== null) {
    const dr = leftBand(wordRect(WORDS.plaque, camCloset, r)), wr = leftBand(wordRect(WORDS.plaque, W.closet.cam, W.r))
    const [ds, ws] = [await lineStarts(`${out}/plaque-defold-${P.vp}.png`, dr, 1, 4),
      await lineStarts(`${out}/plaque-web-${P.vp}.png`, wr, 1, 4)]
    // Each side's lines are measured from its own first line: the two cameras can settle a few
    // pixels apart, but a left-aligned plaque keeps every line's offset near zero.
    const rel = (s) => s.map((v) => v === null ? null : v - s[0])
    const aligned = (s) => s[0] !== null && rel(s).every((v) => v !== null && Math.abs(v) <= 6)
    const [rw, rd] = [rel(ws), rel(ds)]
    check(aligned(ws), `web: the plaque's four lines share a left edge (${rw.map((v) => v?.toFixed(1)).join(', ')})`)
    check(aligned(ds), `the plaque's four lines share a left edge (${rd.map((v) => v?.toFixed(1)).join(', ')})`)
    check(rd[3] !== null && rw[3] !== null && Math.abs(rd[3] - rw[3]) <= 6,
      `the last line starts where the web's does, relative to the first (${rd[3]?.toFixed(1)} vs ${rw[3]?.toFixed(1)})`)
  }
  const mapm = last(P, /TM_MAP rect board [\d.]+ [\d.]+ [\d.]+ [\d.]+ head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  check(!!mapm, 'the minimap reports its head rect')
  // M3: narrowing the window into the phone bucket under an open closet drops the blur, but the
  // atelier already zeroed its world dim for the blur path: the render script must still draw the scrim.
  if (P.vp === 'd1080') {
    const resized = P.lines.length
    const size = P.page.viewportSize()
    await P.page.setViewportSize({ width: 390, height: 844 })
    await P.page.waitForTimeout(500)
    check(await waitSince(P, resized, /^TM_RENDER phone scrim=([\d.]+)/, 3000),
      'a phone-sized window under the closet keeps its scrim', since(P, resized).slice(-3).join(' | ') || 'no lines')
    await P.page.setViewportSize(size)
    await P.page.waitForTimeout(700)
  }
  // M2: the gui_over scenes (toast, sheets, turn prompt) draw above the closet's controls, text included.
  // A sideways phone under the open closet: the turn card's #2b1f17 must cover the screen and its line show.
  if (P.vp === 'ph') {
    const turned = P.lines.length
    const size = P.page.viewportSize()
    await P.page.setViewportSize({ width: 844, height: 390 })
    const on = await waitSince(P, turned, /^TM_TURN on/, 3000)
    await P.page.waitForTimeout(900)
    const { data, info } = await sharp(await P.page.screenshot({ scale: 'css' })).raw().toBuffer({ resolveWithObject: true })
    let card = 0, cream = 0
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels, [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      if (Math.abs(r - 43) < 8 && Math.abs(g - 31) < 8 && Math.abs(b - 23) < 8) card++
      else if (y > 230 && y < 270 && r > 220 && g > 205 && b > 170) cream++
    }
    const cover = card / (info.width * info.height)
    check(on && cover > 0.85, 'a sideways phone under the closet: the turn card covers it (toast/sheet above the closet)', `${(cover * 100).toFixed(1)}% card`)
    check(cream > 60, 'the turn card over the closet draws its line', `${cream} cream px`)
    await P.page.setViewportSize(size)
    await P.page.waitForTimeout(700)
  }
  if (mapm) {
    const head = { x: Number(mapm[1]), y: Number(mapm[2]), w: Number(mapm[3]), h: Number(mapm[4]) }
    const at = { x: r.x + head.x + head.w / 2, y: r.y + head.y + head.h / 2 }
    const mm = P.lines.length
    // The map's fold control at the top-left is the only control there; the closet's modal takes the
    // outside tap and shuts (as the web's ClosetView does). The same point must fold the map once the
    // closet is gone, which proves this is a tap only the map could take.
    await tap(P, at.x, at.y)
    await P.page.waitForTimeout(500)
    const silent = !lastSince(P, mm, /TM_MAP (folded|open)/)
    await esc(P)
    const control = P.lines.length
    await tap(P, at.x, at.y)
    const folds = await waitSince(P, control, /TM_MAP (folded|open)/, 2000)
    check(silent && folds, 'the blurred minimap takes no taps',
      `${silent ? 'silent while covered' : 'folded while covered'}, ${folds ? 'folds when uncovered' : 'silent when uncovered'}; ${since(P, mm).filter((t) => /^TM_(MAP|ATELIER) /.test(t)).slice(-3).join(' | ')}`)
  }
  await esc(P)

  // Tab and shuffle stay open: all five points in one opening.
  for (const [key, re] of [['tab1', /TM_ATELIER tap tab costume/], ['tab2', /TM_ATELIER tap tab bow/], ['shuffle', /TM_ATELIER tap shuffle/]]) {
    check(await closetOpen(P, r), `closet open for ${key}`)
    for (const p of points(L.closet[key])) { const q = pg(p); await tapExpect(P, q.x, q.y, re, key) }
    const out = pg({ x: L.closet[key].x + L.closet[key].w + 10, y: L.closet[key].y + L.closet[key].h / 2 })
    await tapOutside(P, out.x, out.y, re, key)
    await esc(P)
  }
  // Close and Wear this shut the overlay: reopen for every point.
  for (const [key, re] of [['close', /TM_ATELIER tap close/], ['done', /TM_ATELIER tap done/]]) {
    for (const p of points(L.closet[key])) {
      check(await closetOpen(P, r), `closet open for ${key} ${p.label}`)
      const q = pg(p)
      await tapExpect(P, q.x, q.y, re, key)
      await esc(P)
    }
    check(await closetOpen(P, r), `closet open for ${key} outside`)
    const out = key === 'close'
      ? pg({ x: L.closet.close.x - 10, y: L.closet.close.y + L.closet.close.h / 2 })
      : pg({ x: L.closet.done.x + L.closet.done.w + 10, y: L.closet.done.y + L.closet.done.h / 2 })
    await tapOutside(P, out.x, out.y, re, key)
    await esc(P)
  }

  const camMirror = await defoldWalkTo(P, 1.914)
  check(await mirrorOpen(P, r), 'the mirror glass opens the mirror')
  check(last(P, /^TM_ATELIER mirror kept /) && last(P, /^TM_ATELIER mirror kept (\d+)/)[1] === '2',
    `the mirror marks only the two free characters kept: ${last(P, /^TM_ATELIER mirror kept .*/)?.[0]}`)
  await P.page.waitForTimeout(900)
  await shot(P, 'mirror-defold')
  // NEW 3: the title and plaque also stay visible behind the mirror (the web shows them dimmed, sharp).
  if (W && camMirror !== null) {
    for (const [name, key] of [['title', 'title'], ['description', 'plaque']]) {
      const dr = wordRect(WORDS[key], camMirror, r), wr = wordRect(WORDS[key], W.mirror.cam, W.r)
      const cut = name === 'title' ? 5 : 4
      const bandD = key === 'plaque' ? topLines(dr) : dr, bandW = key === 'plaque' ? topLines(wr) : wr
      if (shown(bandW, W.r) < 0.45) { console.log(`skip mirror ${name} (${P.vp}): off screen on both`); continue }
      const [di, wi] = [await ink(`${out}/mirror-defold-${P.vp}.png`, bandD, VP[P.vp].deviceScaleFactor, cut),
        await ink(`${out}/mirror-web-${P.vp}.png`, bandW, VP[P.vp].deviceScaleFactor, cut)]
      check(wi.ink >= 0.008 && di.ink >= wi.ink * 0.35,
        `the ${name} stays visible behind the mirror (${P.vp}: defold ${(di.ink * 100).toFixed(1)}% web ${(wi.ink * 100).toFixed(1)}%)`)
    }
  }
  for (const [key, re] of [['prev', /TM_ATELIER tap prev/], ['next', /TM_ATELIER tap next/]]) {
    check(await mirrorOpen(P, r), `mirror open for ${key}`)
    for (const p of points(L.mirror[key])) { const q = pg(p); await tapExpect(P, q.x, q.y, re, key) }
    const out = pg({ x: L.mirror[key].x + L.mirror[key].w + 10, y: L.mirror[key].y + L.mirror[key].h / 2 })
    await tapOutside(P, out.x, out.y, re, key)
    await esc(P)
  }
  for (const [key, re] of [['close', /TM_ATELIER tap close/], ['reflection', /TM_ATELIER tap reflection/]]) {
    for (const p of points(L.mirror[key])) {
      check(await mirrorOpen(P, r), `mirror open for ${key} ${p.label}`)
      const q = pg(p)
      await tapExpect(P, q.x, q.y, re, key)
      await esc(P)
    }
    check(await mirrorOpen(P, r), `mirror open for ${key} outside`)
    const out = key === 'close'
      ? pg({ x: L.mirror.close.x - 10, y: L.mirror.close.y + L.mirror.close.h / 2 })
      : pg({ x: L.mirror.reflection.x + L.mirror.reflection.w + 10, y: L.mirror.reflection.y + L.mirror.reflection.h / 2 })
    await tapOutside(P, out.x, out.y, re, key)
    await esc(P)
  }

  // The keep stamp's face centre is logged in CSS px next to the visitor.
  await esc(P)
  await P.page.waitForTimeout(400)
  check(await waitLine(P, /^TM_KEEPS at /, 5000), 'the Kiki dress offers a keep stamp')
  const ke = last(P, /^TM_KEEPS at (\d+) (\d+)/)
  if (ke) {
    const face = { x: Number(ke[1]) - 26, y: Number(ke[2]) - 26, w: 52, h: 52 }
    for (const p of points(face)) { const q = pg(p); await tapExpect(P, q.x, q.y, /TM_KEEPS press/, 'keep stamp') }
    const out = pg({ x: face.x + face.w + 10, y: face.y + face.h / 2 })
    await tapOutside(P, out.x, out.y, /TM_KEEPS press/, 'keep stamp')
  }
  // The outside stamp tap can land on the mirror's world button; give a late open a chance, then shut it.
  for (let i = 0; i < 3; i++) { await esc(P); await P.page.waitForTimeout(400) }

  // The heading shrinks when folded, so each point is taken from the rect as currently drawn.
  const mapHead = () => {
    const m = last(P, /TM_MAP rect board [\d.]+ [\d.]+ [\d.]+ [\d.]+ head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    return m ? { x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) } : null
  }
  check(!!mapHead(), 'the minimap logged its head rect')
  await P.page.waitForTimeout(300)
  for (const at of ['centre', 'left', 'right', 'top', 'bottom']) {
    const head = mapHead()
    if (!head) break
    const p = at === 'centre' ? { x: head.x + head.w / 2, y: head.y + head.h / 2 }
      : at === 'left' ? { x: head.x + 3, y: head.y + head.h / 2 }
      : at === 'right' ? { x: head.x + head.w - 3, y: head.y + head.h / 2 }
      : at === 'top' ? { x: head.x + head.w / 2, y: head.y + 3 }
      : { x: head.x + head.w / 2, y: head.y + head.h - 3 }
    const q = pg(p)
    await tapExpect(P, q.x, q.y, /TM_MAP (folded|open)/, `minimap fold ${at}`)
  }
  const head = mapHead()
  if (head) {
    const out = pg({ x: head.x + head.w + 10, y: head.y + head.h / 2 })
    await tapOutside(P, out.x, out.y, /TM_MAP (folded|open)/, 'minimap fold')
  }

  // A2-10: the booth's two paintings open the shared viewer in its fixed `works` mode, as the web's
  // atelier does, at the painting under the tap, with the room's title and the artist's links.
  for (const [which, wx, wy, index, id] of [
    ['left', 7.0152, 2.1162, 1, 'atelier:bruce.left'],
    ['right', 10.5859, 2.4242, 2, 'atelier:bruce.right'],
  ]) {
    await defoldWalkTo(P, wx)
    const mark = P.lines.length
    await defoldTapWorld(P, r, wx, wy)
    check(await waitSince(P, mark, new RegExp(`^TM_ATELIER painting ${index} of 2`), 3000),
      `the ${which} booth painting reaches the viewer (${lastSince(P, mark, /^TM_TAP .*painting/)?.[0] ?? lastSince(P, mark, /^TM_ATELIER painting/)?.[0] ?? 'no tap'})`)
    check(await waitSince(P, mark, new RegExp(`^TM_VIEWER works 2 index=${index}`), 5000),
      `the ${which} painting opens the viewer in works mode at ${index}`)
    check(await waitSince(P, mark, new RegExp(`^TM_VIEWER show ${id.replace('.', '\\.')}`), 4000),
      `the ${which} painting shows ${id}`)
    const imgRe = new RegExp(`^TM_VIEWER image ${id.replace('.', '\\.')} (\\d+)x(\\d+)`)
    const img = await waitSince(P, mark, imgRe, 4000) && lastSince(P, mark, imgRe)
    check(Boolean(img), `the ${which} painting's picture loads from the bundle with /assets/atelier/ blocked`,
      img ? `${img[1]}x${img[2]}` : `no image line; blocked requests: ${atelierHits.join(', ') || 'none'}`)
    check(await waitSince(P, mark, /^TM_VIEWER announce Bruce's Chronicles/, 4000),
      `the ${which} work carries the room's title`)
    check(await waitSince(P, mark, /^TM_VIEWER hits .* instagram:.* website:/, 4000),
      `the ${which} work draws Instagram and Website links (${lastSince(P, mark, /^TM_VIEWER hits .*/)?.[0] ?? 'no hits line'})`)
    const shows = (lastSince(P, mark, /^TM_VIEWER show \S+/) ?? [''])[0]
    // Review-8 (i): the keep stamps sit under the viewer (web .keep-stamps z 6 under .wt z 10), so a
    // press where a stamp is drawn reaches the viewer, never the stamp.
    const kat = last(P, /^TM_KEEPS at (\d+) (\d+)/)
    if (which === 'left' && kat) {
      await P.page.waitForTimeout(800)
      const km = P.lines.length
      const q = pg({ x: Number(kat[1]), y: Number(kat[2]) })
      await tap(P, q.x, q.y)
      await P.page.waitForTimeout(600)
      check(!lastSince(P, km, /^TM_KEEPS press/) && Boolean(lastSince(P, km, /^TM_VIEWER in /)),
        'a press on a keep stamp under the open viewer reaches the viewer, not the stamp', since(P, km).filter((t) => /^TM_(KEEPS|VIEWER) /.test(t)).join(' | ') || 'no lines')
    }
    await P.page.keyboard.down('ArrowRight'); await P.page.waitForTimeout(80); await P.page.keyboard.up('ArrowRight')
    const stepLines = since(P, mark).filter((t) => /^TM_VIEWER (slide|show|works)/.test(t)).join(' | ')
    check(await waitSince(P, mark, /^TM_VIEWER show atelier:bruce\./, 4000) &&
      (lastSince(P, mark, /^TM_VIEWER show \S+/) ?? [''])[0] !== shows,
      `the ${which} work steps to the room's other painting (${stepLines || 'no viewer lines'})`)
    await P.page.keyboard.down('Escape'); await P.page.waitForTimeout(120); await P.page.keyboard.up('Escape')
    check(await waitSince(P, mark, /^TM_VIEWER close$/, 4000), `the ${which} work's viewer closes on a 120 ms Escape`)
  }
}

async function webShots(vp) {
  const P = await openPage(vp, 'web')
  try {
    const loadingVisible = await P.page.waitForSelector('.atelier-loading', { timeout: 8000 }).then(() => true).catch(() => false)
    check(loadingVisible, `web loading curtain shows (${vp})`)
    // ScreenChrome enters with a 0.5 s delay + 0.6 s animation; sample once it is drawn, before the
    // direct (cold) load's 2.8 s curtain lifts.
    await P.page.waitForTimeout(1200)
    const loading = await P.page.screenshot({ path: `${out}/loading-web-${vp}.png` })
    const bad = await curtainOpaque(loading)
    check(bad.length === 0, `web loading curtain opaque (${vp})`, bad.join(' '))
    // .screen-chrome (z 30) is above .atelier-loading (z 4): Home and Settings stay bright over it.
    const wchrome = await chromePixels(loading)
    check(wchrome > 0, `web Home and Settings stay bright over the loading curtain (${vp})`, `${wchrome} bright pixels`)
    await P.page.waitForFunction(() => !document.querySelector('.atelier-loading'), null, { timeout: 30000 })
    await P.page.waitForTimeout(600)
    await shot(P, 'idle-web')
    // A direct atelier load has never seen the hall, so its map keeps the fallback's unknown gallery
    // (rooms/minimap.ts `seen`); the Defold path enters through the hall and must show the seen plan.
    const unknown = await P.page.evaluate(() => !!document.querySelector('.map-room.is-unknown'))
    check(unknown, `web direct atelier map keeps the unseen hall room (${vp})`)
    const r = await rectOf(P)
    const mapBox = () => P.page.evaluate(() => {
      const e = document.querySelector('.minimap')
      if (!e) return null
      const b = e.getBoundingClientRect()
      return { x: b.x, y: b.y, w: b.width, h: b.height }
    })
    await webGoto(P, 4.055)
    const camCloset = await webCam(P)
    const mapCloset = await mapBox()
    await shot(P, 'hud-web') // the HUD and the written title/plaque sharp, at the closet's camera
    await shot(P, 'plaque-web')
    await webTapWorld(P, r, 4.055, 1.4)
    const opened = await P.page.waitForSelector('.closet-view', { timeout: 5000 }).then(() => true).catch(() => false)
    check(opened, `web closet opens (${vp})`)
    let css = null
    if (opened) {
      css = await P.page.evaluate(() => {
        const s = getComputedStyle(document.querySelector('.closet-view'))
        return { backdrop: s.backdropFilter || s.webkitBackdropFilter, background: s.backgroundColor }
      })
      await P.page.waitForTimeout(700)
      await shot(P, 'closet-web')
      await P.page.keyboard.press('Escape')
      await P.page.waitForTimeout(500)
    }
    await webGoto(P, 1.914)
    const camMirror = await webCam(P)
    await webTapWorld(P, r, 1.914, 1.13)
    const mirror = await P.page.waitForSelector('.mirror-view', { timeout: 5000 }).then(() => true).catch(() => false)
    check(mirror, `web mirror opens (${vp})`)
    if (mirror) { await P.page.waitForTimeout(700); await shot(P, 'mirror-web'); await P.page.keyboard.press('Escape'); await P.page.waitForTimeout(500) }
    WEBSTATE[vp] = { r, mapCloset, css, closet: { cam: camCloset, rect: r }, mirror: { cam: camMirror, rect: r } }
    // The web's own CSS, the radius and coverage this lab matches: .closet-view's backdrop-filter.
    if (css) {
      check(/blur\(6px\)/.test(css.backdrop), `web closet backdrop-filter is blur(6px) (${vp}: ${css.backdrop})`)
      check(/rgba?\(30, 4, 4/.test(css.background.replace(/\s+/g, ' ')), `web closet scrim is rgb(30 4 4 / 0.8) (${vp}: ${css.background})`)
    }
    // The booth's right painting: the web opens it among the room's works, titled after the room.
    await webGoto(P, 10.586)
    await webTapWorld(P, r, 10.586, 2.424)
    const worked = await P.page.waitForSelector('.wt-title', { timeout: 5000 }).then(() => true).catch(() => false)
    const title = worked ? (await P.page.textContent('.wt-title')).trim() : ''
    check(worked && title === "Bruce's Chronicles", `web booth painting opens in works mode (${JSON.stringify(title)})`)
    const links = worked ? await P.page.$$eval('.wt-actions a', (as) => as.map((a) => a.textContent.trim())) : []
    check(links.includes('Instagram') && links.includes('Website'), `web booth painting has the artist's links (${links.join(', ')})`)
    if (worked) { await P.page.waitForTimeout(700); await shot(P, 'booth-web'); await P.page.keyboard.press('Escape'); await P.page.waitForTimeout(500) }
  } finally { await P.ctx.close() }
}

for (const vp of SIZES) {
  console.log(`== ${vp}`)
  if (process.env.SKIP_WEB !== '1') { try { await webShots(vp) } catch (e) { check(false, `web ${vp} ran`, String(e)) } }
  const P = await openPage(vp, 'defold')
  try { await defoldChecks(P) } catch (error) { check(false, `defold ${vp} ran`, String(error)) }
  await P.ctx.close()
}
await browser.close()
server.close()
wss.close()
console.log(passed ? `ok: ${checks} checks, screenshots in ${out}` : `FAILED: ${checks} checks`)
if (!passed) process.exit(1)
