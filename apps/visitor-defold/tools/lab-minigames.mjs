// Plays the Defold mini-games in an HTML5 bundle at 390x844 (DPR 3) and screenshots each screen, for
// comparing with tools/measure-web-games.mjs. The hall is the bundled fixture (scripts/fixture-hall.mjs);
// GET /api/sketch and the sketch media are passed through, read-only, to the web dev server, with the
// round's media URLs made same-origin and a JPEG named beside each WebP, as this branch's server does.
// Walks right to the guest board's computer and taps it, then drives the games through the hit boxes the
// GUI logs (TM_MG). Usage: node tools/lab-minigames.mjs [bundle-dir] [out-dir] [web-base]
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from '../scripts/fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-minigames')
const WEB = process.argv[4] ?? 'http://localhost:3000'
const MODE = process.env.SKETCH_MODE ?? 'sketch'
const W = 390, H = 844
await mkdir(out, { recursive: true })

// The computer's centre in world units, from lua/hall.lua over the whole fixture hall.
const toLua = (v) => v === null || v === undefined ? 'nil' : typeof v === 'string' ? JSON.stringify(v) : typeof v !== 'object' ? String(v)
  : Array.isArray(v) ? `{${v.map(toLua).join(',')}}` : `{${Object.entries(v).map(([k, x]) => `[${JSON.stringify(k)}]=${toLua(x)}`).join(',')}}`
const pages = []
for (let after = 0; after !== null;) {
  const p = JSON.parse(hallPage(`/api/hall?after=${after}&limit=12`))
  pages.push(p)
  after = p.nextIndex
}
const computer = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local Hall = require "lua.hall"
local h = Hall.new(${toLua(JSON.parse(bootstrap()).doors)})
for _, p in ipairs(${toLua(pages)}) do h:add_page(p) end
local _, items = h:build()
for _, it in ipairs(items) do
  if it.key == "b3" then io.write(('{"x":%.4f,"y":%.4f}'):format(it.x - it.w / 2 + 0.7 * it.w, it.y - it.h / 2 + 0.5175 * it.h)) end
end`], { encoding: 'utf8' }))
const fh = Math.max(6.4, 3.6 / (W / H))

let liveEpoch = null
const visitPosts = [], audienceEvents = []
const readBody = async (req) => { let body = ''; for await (const chunk of req) body += chunk; return body }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const send = (status, type, body) => res.writeHead(status, type ? { 'content-type': type } : {}).end(body)
  if (path === '/api/bootstrap') return send(200, 'application/json', bootstrap())
  if (path === '/api/me') return send(200, 'application/json', JSON.stringify({ member: null }))
  if (path === '/api/events') { const raw = await readBody(req); if (raw) audienceEvents.push(JSON.parse(raw)); return send(204) }
  if (path === '/api/visit') { visitPosts.push(JSON.parse(await readBody(req))); return send(204) }
  if (path === '/api/hall') { const b = hallPage(req.url); return b ? send(200, 'application/json', b) : send(400) }
  if (path === '/api/sketch') {
    // The fixture hall is epoch 33; the dev server's hall has moved on, so ask for its current one.
    liveEpoch ??= (await (await fetch(`${WEB}/api/hall?stable=1&limit=1`)).json()).epochId
    const r = await fetch(`${WEB}/api/sketch?epoch=${liveEpoch}&round=${url.searchParams.get('round')}`)
    if (!r.ok) return send(r.status)
    const dto = await r.json()
    const local = (u) => u && new URL(u).pathname
    const a = dto.answer
    a.sketch.url = local(a.sketch.url)
    for (const k of ['image', 'detail']) if (a[k]) a[k] = { url: local(a[k].url), jpgUrl: local(a[k].url).replace(/\.webp$/, '.jpg') }
    return send(200, 'application/json', JSON.stringify(dto))
  }
  if (path.startsWith('/api/media/')) {
    const r = await fetch(`${WEB}${path}`)
    return send(r.status, r.headers.get('content-type'), Buffer.from(await r.arrayBuffer()))
  }
  try {
    const file = path.startsWith('/pieces/') ? pieceFile(path) : join(root, path)
    send(200, types[extname(path)] ?? 'application/octet-stream', await readFile(file))
  } catch { send(404) }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: ['--use-gl=angle', ...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] })
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
await context.grantPermissions(['clipboard-read', 'clipboard-write'])
const page = await context.newPage()
const lines = []
let last = null // the newest TM_MG: { view, phase, hits }
page.on('console', (m) => {
  const t = m.text()
  if (/ERROR/.test(t)) console.log(t)
  if (!t.startsWith('TM_')) return
  lines.push(t)
  if (t.startsWith('TM_MG ')) {
    const [, view, phase, ...rest] = t.split(' ')
    const hits = {}
    for (const part of rest.join(' ').split(' ')) {
      const i = part.lastIndexOf(':')
      if (i > 0) hits[part.slice(0, i)] = part.slice(i + 1).split(',').map(Number)
    }
    last = { view, phase, hits }
  }
  if (!t.startsWith('TM_MG') && !t.startsWith('TM_ART')) console.log(t)
})
page.on('pageerror', (e) => console.log('PAGEERROR', e.message))
const wait = (ms) => page.waitForTimeout(ms)
const until = async (fn, what, ms = 20000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return; await wait(100) }
  throw new Error(`timed out waiting for ${what}; last ${JSON.stringify(last && { view: last.view, phase: last.phase })}`)
}
// A press and its release must each span a whole engine frame (scripts/smoke-html5.mjs press).
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await wait(100); await frames(2)
  await page.mouse.up()
  await frames(2); await wait(150)
}
const tapHit = async (label) => {
  const box = last?.hits[label] ?? Object.entries(last?.hits ?? {}).find(([k]) => k.startsWith(label))?.[1]
  if (!box) throw new Error(`no ${label} in ${last && Object.keys(last.hits)}`)
  await press(box[0] + box[2] / 2, box[1] + box[3] / 2)
}
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })

await page.goto(base)
await until(() => lines.some((l) => l.startsWith('TM_RIG ready')), 'the hall', 120000)
await wait(1500)

// Walk right until the computer is well on screen; a tap on the ceiling says where the camera is.
let at = null
for (let i = 0; i < 200; i++) {
  const n = lines.length
  await press(W / 2, 30)
  await until(() => lines.slice(n).some((l) => l.startsWith('TM_TAP')), 'a tap')
  const [, wx] = lines.slice(n).find((l) => l.startsWith('TM_TAP')).split(' ').map(Number)
  const camX = wx
  const cameraY = fh * (0.7766 - 0.5)
  at = { x: W / 2 + (computer.x - camX) * H / fh, y: H / 2 - (computer.y - cameraY) * H / fh }
  if (at.x > 80 && at.x < 310) break
  await page.keyboard.down('ArrowRight'); await wait(Math.min(2500, 250 + Math.abs(at.x - W / 2) * 2)); await page.keyboard.up('ArrowRight')
  await wait(300)
}
await wait(800)
await shot('hall-computer')
await press(at.x, at.y)
await until(() => last?.view === 'desktop', 'the desktop')
await wait(700)
await shot('desktop')

await tapHit('color')
await until(() => last?.view === 'color', 'Color Recall')
await wait(500); await shot('color-intro')
await wait(350); await shot('color-pulse-1')
await wait(350); await shot('color-pulse-2')
await tapHit('start')
await until(() => last?.phase === 'show', 'show'); await wait(150); await shot('color-show')
await until(() => last?.phase === 'pick', 'pick'); await wait(100); await shot('color-pick')
for (let i = 1; i <= 20 && last.phase === 'pick'; i++) {
  await tapHit('swatch1')
  await wait(900)
  if (last.phase === 'show') await until(() => last.phase === 'pick', 'pick')
}
await until(() => last?.phase === 'over', 'over'); await wait(400); await shot('color-over')
await tapHit('back')
await until(() => last?.view === 'desktop', 'the desktop again')

await tapHit('sketch')
await until(() => last?.view === 'sketch', 'Sketch Guess')
await wait(900); await shot('sketch-choose')
if (MODE !== 'sketch') await tapHit(`mode-${MODE}`)
await tapHit('level-medium')
await until(() => last?.phase === 'guessing', 'a round', 30000)
if (MODE === 'sketch') { await wait(250); await shot('sketch-drawing'); await wait(1350) }
else await wait(1600)
await shot(`sketch-guess${MODE === 'sketch' ? '' : '-' + MODE}`)
await tapHit('more')
if (MODE === 'sketch') await wait(1400)
else { await wait(500); await shot(`sketch-easing-${MODE}`); await wait(900) }
await shot(`sketch-more${MODE === 'sketch' ? '' : '-' + MODE}`)
// Three right answers in a row: the third earns the bonus star and its star burst.
const rightHit = () => Object.keys(last.hits).find((k) => k.endsWith('-right'))
await tapHit(rightHit())
await until(() => last?.phase === 'answered', 'answered'); await wait(900); await shot('sketch-answered')
for (let r = 2; r <= 3; r++) {
  await tapHit('next')
  await until(() => last?.phase === 'guessing', `round ${r}`, 30000)
  await wait(400)
  await tapHit(rightHit())
  if (r === 3) { await until(() => lines.includes('TM_BURST'), 'the star burst'); for (let k = 0; k < 6; k++) { await shot('sketch-burst' + k); await wait(60) } }
  await until(() => last?.phase === 'answered', 'answered')
}
await wait(600); await shot('sketch-answered-3')
await tapHit('next')
await until(() => last?.phase === 'done', 'done'); await wait(900); await shot('sketch-done')
// Share: headless Chromium has no system share sheet, so the text first goes to the clipboard ("Copied!").
await tapHit('share')
await until(() => lines.some((l) => l.startsWith('TM_SHARE')), 'the clipboard outcome')
await wait(300); await shot('sketch-shared')
const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')
// Then drive the system-sheet result and both failure branches without needing a native share sheet.
await page.evaluate(() => {
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
  Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ text }) => { window.__tmNativeShareText = text } })
})
await tapHit('share')
await until(() => lines.includes('TM_SHARE shared'), 'the system share outcome')
const nativeShared = await page.evaluate(() => window.__tmNativeShareText ?? '')
await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('cancelled', 'AbortError') } }))
await tapHit('share')
await until(() => lines.includes('TM_SHARE cancelled'), 'the cancelled share outcome')
await page.evaluate(() => {
  Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new Error('unavailable') } })
  Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async () => { throw new Error('denied') } })
})
await tapHit('share')
await until(() => lines.includes('TM_SHARE failed'), 'the failed share outcome')
await wait(300); await shot('sketch-share-failed')
await wait(1500) // the visit body follows the features
const visit = JSON.parse(await page.evaluate(() => window.__tmVisitBody ?? '{}'))
await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')))
await until(() => visitPosts.some((v) => v.features?.sketch_share === 4), 'the visit POST with all four shares')
const posted = visitPosts.findLast((v) => v.features?.sketch_share === 4)
console.log(lines.filter((l) => /TM_(CLAIM|QUEST|SKETCH|MINIGAME|TOAST)/.test(l)).join('\n'))
// Each finished game is a quest step for the letters; a guest's stamps go to the economy (carried, and
// the join invite shown once).
const finished = lines.filter((l) => l === 'TM_QUEST finish-minigame').length
const checks = [
  [finished === 2, `both games report finish-minigame (${finished})`],
  [lines.some((l) => /^TM_CLAIM sketch \d+/.test(l)), 'Sketch Guess earns through the economy'],
  [lines.some((l) => l.startsWith('TM_TOAST invite')), 'the guest is invited to join'],
  [lines.includes('TM_BURST'), 'three in a row bursts the stars'],
  [lines.includes('TM_SHARE copied') && copied.startsWith('Guess the Painting'), `sharing copies the stars (${lines.find((l) => l.startsWith('TM_SHARE'))}, ${JSON.stringify(copied.slice(0, 40))})`],
  [lines.includes('TM_SHARE shared') && nativeShared === copied, 'navigator.share receives the same stars'],
  [lines.includes('TM_SHARE cancelled'), 'cancelling the system sheet stays cancelled'],
  [lines.includes('TM_SHARE failed'), 'share and clipboard failure shows Could not share'],
  [posted?.id === visit.id && posted?.page === visit.page && posted?.device === visit.device && ['sketch_open', 'sketch_start', 'sketch_finish'].every((f) => posted?.features?.[f] === 1) && posted?.features?.sketch_share === 4,
    `POST /api/visit carries the game's features (${JSON.stringify(posted?.features)})`],
  [!audienceEvents.some((e) => String(e?.kind).startsWith('sketch_')), 'sketch features stay out of the artist-only /api/events route'],
]
for (const [ok, line] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
console.log(`wrote screenshots to ${out}`)
await browser.close()
server.close()
if (checks.some(([ok]) => !ok)) process.exit(1)
