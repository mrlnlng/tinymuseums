// The Peanut help desk (helpdesk-mock.png): the three target shapes, the stream mid-page and complete,
// tap-to-complete, NEXT-while-streaming, reduced motion, and the screenshots side by side with the mock.
// Usage: node scripts/lab-helpdesk.mjs [bundle-dir] [out-dir]
// Default bundle: dist/html5-hooks-helpdesk/TinyMuseums (test hooks build).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-helpdesk/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-helpdesk')
const mock = process.env.HELPDESK_MOCK ?? join(process.env.HOME ?? '', 'Downloads/mocks/2026-12-07/pasted/helpdesk-mock.png')
mkdirSync(out, { recursive: true })
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf',
}
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return res.writeHead(body ? 200 : 400, { 'content-type': 'application/json' }).end(body ?? '{"error":"bad_request"}')
  }
  if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"member":null}')
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"notes":[],"nextCursor":null}')
  if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"slug":"hall","kind":"hall","published":[],"canEdit":false,"open":true}')
  if (path === '/api/presence/ticket') return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"off"}')
  if (path === '/api/wallet') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"balance":0,"items":{},"bait":{},"today":{}}')
  if (path.startsWith('/api/')) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not_found"}')
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(root)) return res.writeHead(403).end()
  let data
  try { data = await readFile(file) } catch { return res.writeHead(404).end() }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const url = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch()
let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
const errors = []
const shots = {}

function last(probes, re) {
  for (let i = probes.length - 1; i >= 0; i--) if (re.test(probes[i].text)) return probes[i].text
  return ''
}
function rect(line, key) {
  const m = new RegExp(`${key}=([\\d.]+),([\\d.]+),([\\d.]+),([\\d.]+)`).exec(line)
  return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
}
async function waitFor(page, probes, re, timeout = 30000) {
  const at = Date.now()
  while (Date.now() - at < timeout) {
    if (probes.some((p) => re.test(p.text))) return last(probes, re)
    await page.waitForTimeout(100)
  }
  return null
}

async function openPage(viewport, dpr, touch, reduced = false) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  })
  const page = await context.newPage()
  const probes = []
  page.on('console', (m) => {
    const text = m.text().trim()
    if (text.startsWith('TM_SHEET')) probes.push({ at: Date.now(), text })
    if (/^ERROR:SCRIPT|^ERROR:GUI/.test(text)) errors.push(text)
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${url}?help=1&nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  // The presence strip is page chrome outside the canvas; the desk's shots are about the desk.
  await page.addStyleTag({ content: '#tm-chat-strip{display:none!important}' }).catch(() => {})
  const cdp = touch ? await context.newCDPSession(page) : null
  async function tap(x, y) {
    if (cdp) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await page.waitForTimeout(90)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else {
      await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up()
    }
    await page.waitForTimeout(250)
  }
  async function shot(name) {
    await page.screenshot({ path: join(out, `${name}.png`) })
    shots[name] = join(out, `${name}.png`)
  }
  return { context, page, probes, tap, shot, dpr }
}

// Desktop 1366x768: mid-stream, NEXT while streaming completes (not advance), complete, then NEXT turns
// the page, and EXIT closes.
const desk = await openPage({ width: 1366, height: 768 }, 1, false)
const deskOpen = await waitFor(desk.page, desk.probes, /^TM_SHEET help page=1\/3/)
check(!!deskOpen, `desktop opens the help desk: ${last(desk.probes, /help page=/)}`)
const deskButtons = rect(last(desk.probes, /^TM_SHEET help buttons/), 'next')
const deskText = rect(last(desk.probes, /^TM_SHEET help page=/), 'text')
check(!!deskButtons && !!deskText, 'desktop reports the NEXT pill and copy box')
await desk.page.waitForTimeout(1200)
check(!desk.probes.some((p) => /^TM_SHEET help complete/.test(p.text)), 'the page is still streaming after 1.2 s')
await desk.shot('desktop-mid')
await desk.tap(deskButtons.x + deskButtons.w / 2, deskButtons.y + deskButtons.h / 2)
const deskTap = await waitFor(desk.page, desk.probes, /^TM_SHEET help complete page=1\/3 tap/, 2000)
check(!!deskTap, `NEXT while streaming completes the page: ${deskTap ?? '(no probe)'}`)
check(!desk.probes.some((p) => /^TM_SHEET help next page=2\/3/.test(p.text)), 'NEXT while streaming does not turn the page')
await desk.shot('desktop-complete')
await desk.tap(deskButtons.x + deskButtons.w / 2, deskButtons.y + deskButtons.h / 2)
check(!!(await waitFor(desk.page, desk.probes, /^TM_SHEET help next page=2\/3/, 2000)), 'NEXT after completion turns to page 2')
await desk.shot('desktop-page-2')
const deskExit = rect(last(desk.probes, /^TM_SHEET help buttons/), 'exit')
await desk.tap(deskExit.x + deskExit.w / 2, deskExit.y + deskExit.h / 2)
check(!!(await waitFor(desk.page, desk.probes, /^TM_SHEET close/, 2000)), 'EXIT CHAT closes the desk')
await desk.context.close()

// Sideways phone 844x390: mid-stream, a tap on the copy completes it, complete.
const side = await openPage({ width: 844, height: 390 }, 2, true)
check(!!(await waitFor(side.page, side.probes, /^TM_SHEET help page=1\/3/)), 'sideways phone opens the help desk')
const sideText = rect(last(side.probes, /^TM_SHEET help page=/), 'text')
await side.page.waitForTimeout(1200)
check(!side.probes.some((p) => /^TM_SHEET help complete/.test(p.text)), 'sideways: still streaming after 1.2 s')
await side.shot('sideways-mid')
await side.tap(sideText.x + sideText.w / 2, sideText.y + 30)
check(!!(await waitFor(side.page, side.probes, /^TM_SHEET help complete page=1\/3 tap/, 2000)), 'tapping the copy completes the page')
await side.shot('sideways-complete')
await side.context.close()

// Portrait phone 390x844: mid-stream, then the natural end of the stream.
const port = await openPage({ width: 390, height: 844 }, 2, true)
check(!!(await waitFor(port.page, port.probes, /^TM_SHEET help page=1\/3/)), 'portrait phone opens the help desk')
const portText = rect(last(port.probes, /^TM_SHEET help page=/), 'text')
await port.page.waitForTimeout(1200)
check(!port.probes.some((p) => /^TM_SHEET help complete/.test(p.text)), 'portrait: still streaming after 1.2 s')
await port.shot('portrait-mid')
const natural = await waitFor(port.page, port.probes, /^TM_SHEET help complete page=1\/3/, 20000)
check(!!natural, `the stream finishes on its own: ${natural ?? '(timeout)'}`)
await port.shot('portrait-complete')
await port.context.close()

// Reduced motion at the portrait shape: the whole page at once, pixel-identical to the completed page.
const still = await openPage({ width: 390, height: 844 }, 2, true, true)
const stillLine = await waitFor(still.page, still.probes, /^TM_SHEET help still page=1\/3/, 30000)
check(!!stillLine, `reduced motion shows the page at once: ${stillLine ?? '(no still probe)'}`)
check(!still.probes.some((p) => /^TM_SHEET help complete/.test(p.text)), 'reduced motion does not stream')
await still.page.waitForTimeout(400)
await still.shot('portrait-reduced')
await still.context.close()

// The reduced-motion copy should be the completed copy. Count crimson ink in the copy column: a
// partial stream has far fewer glyph pixels, while a pixel-perfect comparison would fail on the
// one-pixel layout difference two fresh loads can have.
async function inkCount(file, r, dpr) {
  const crop = {
    left: Math.max(0, Math.round(r.x * dpr)), top: Math.max(0, Math.round(r.y * dpr)),
    width: Math.round(r.w * dpr), height: Math.round(r.h * dpr),
  }
  const { data, info } = await sharp(file).extract(crop).raw().toBuffer({ resolveWithObject: true })
  let n = 0
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i] > 140 && data[i + 1] < 130 && data[i + 2] < 150) n++
  }
  return n
}
const inkDone = await inkCount(shots['portrait-complete'], portText, 2)
const inkStill = await inkCount(shots['portrait-reduced'], portText, 2)
const inkDelta = Math.abs(inkStill - inkDone) / Math.max(1, inkDone)
check(inkDelta < 0.05, `reduced motion shows the completed copy (ink ${inkStill} vs ${inkDone}, ${(inkDelta * 100).toFixed(1)}%)`)

// A side-by-side sheet with the owner's mock, and a grid of all six target states.
function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }
async function tile(file, w, h, label) {
  const img = await sharp(file).resize({ width: w, height: h, fit: 'contain', background: { r: 24, g: 10, b: 16, alpha: 1 } }).png().toBuffer()
  const pad = 8, head = 30
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 2 * pad}" height="${h + head}">
    <rect width="100%" height="100%" fill="#180a10"/>
    <text x="${pad}" y="21" font-family="sans-serif" font-size="15" fill="#fdf2df">${esc(label)}</text></svg>`
  return sharp({ create: { width: w + 2 * pad, height: h + head, channels: 4, background: { r: 24, g: 10, b: 16, alpha: 1 } } })
    .composite([{ input: Buffer.from(svg), left: 0, top: 0 }, { input: img, left: pad, top: head }]).png().toBuffer()
}
const sideA = await tile(mock, 1366, 768, 'OWNER MOCK 1366x768')
const sideB = await tile(shots['desktop-complete'], 1366, 768, 'DEFOLD 1366x768 complete')
await sharp({ create: { width: 2 * (1366 + 16) + 16, height: 768 + 30 + 16, channels: 4, background: { r: 12, g: 6, b: 9, alpha: 1 } } })
  .composite([{ input: sideA, left: 16, top: 8 }, { input: sideB, left: 16 + 1366 + 16, top: 8 }]).png().toFile(join(out, 'compare-mock-desktop.png'))
const grid = [
  [mock, 'OWNER MOCK 1366x768'],
  [shots['desktop-complete'], 'desktop 1366x768 complete'],
  [shots['desktop-mid'], 'desktop 1366x768 mid-stream'],
  [shots['sideways-complete'], 'sideways 844x390 complete'],
  [shots['sideways-mid'], 'sideways 844x390 mid-stream'],
  [shots['portrait-complete'], 'portrait 390x844 complete'],
  [shots['portrait-mid'], 'portrait 390x844 mid-stream'],
  [shots['portrait-reduced'], 'portrait 390x844 reduced motion'],
]
const cells = []
for (const [file, label] of grid) cells.push(await tile(file, 683, 384, label))
const cw = 683 + 16, ch = 384 + 30 + 8
await sharp({ create: { width: 2 * cw + 16, height: 4 * ch + 16, channels: 4, background: { r: 12, g: 6, b: 9, alpha: 1 } } })
  .composite(cells.map((buf, i) => ({ input: buf, left: 16 + (i % 2) * cw, top: 8 + Math.floor(i / 2) * ch })))
  .png().toFile(join(out, 'compare-all.png'))

check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
await browser.close()
server.close()
console.log(`screenshots: ${out}`)
console.log(passed ? 'ok: help desk lab passed' : 'FAILED')
process.exit(passed ? 0 : 1)
