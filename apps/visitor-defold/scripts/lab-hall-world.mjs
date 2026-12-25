// The hall's world scene, checked against the web player's numbers: the left camera bound, the door signs
// and guides (including GET /api/bootstrap's missing label/guide), the lobby pillar and rule book, the
// Christmas garland, balanced two-line titles, plaque text that fits, the cafe cat's draw order, the door
// walk-in/fade/next-room order, and the first page coming from the live epoch.
// Usage: node scripts/lab-hall-world.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-hall-world')
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const VIEWPORTS = {
  ph: { width: 390, height: 844, deviceScaleFactor: 3 },
  se: { width: 375, height: 667, deviceScaleFactor: 2 },
  d1080: { width: 1920, height: 1080, deviceScaleFactor: 1 },
}

// The published doors the web page carries (the bootstrap answer omits their labels and guides).
const WEB_DOORS = [
  { id: 'atelier', room: 'hall', x: -9.1, to: 'atelier', label: 'Costume Atelier', style: 'gallery', scale: 1, under: false, toDoor: 'gallery', guide: null },
  { id: 'hall-pond-1', room: 'hall', x: 17.3, to: 'pond', label: '', style: 'forest', scale: 0.3, under: true, toDoor: 'pond-hall-1', guide: { npc: 'moss', lines: ['Hello there! This door leads to the pond.', 'Would you like me to show you the way?'] } },
]
const LIVE_EPOCH = 99
const hallRequests = []
const requests = []
const hallCalls = []
let failFirstArmed = false
let rscMode = null
// The boot-order check: a member /api/me answer held up by a delayed /api/bootstrap.
let memberMode = 'guest'
let bootstrapDelay = 0
// A door list where one label and one guide are React reference strings, not words.
const REFS_DOORS = [
  { ...WEB_DOORS[0], label: '$undefined' },
  { ...WEB_DOORS[1], label: 'Pond Door', guide: { npc: '$L1', lines: [] } },
]

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
  requests.push({ method: req.method, url: req.url, rsc: req.headers.rsc ?? null, host: req.headers.host ?? '', at: Date.now() })
  // The door payload is deliberately fetched from the API base origin (a different host alias here),
  // so the lab server has to answer the RSC preflight and allow the cross-origin read.
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'rsc', 'access-control-allow-methods': 'GET' })
    return res.end()
  }
  if (path === '/arm-first-fail') { failFirstArmed = true; return res.writeHead(204).end() }
  if (path === '/rsc-mode') { rscMode = u.searchParams.get('mode'); return res.writeHead(204).end() }
  // H2-31 boot order: ?member=1 makes /api/me answer with a member, delay holds /api/bootstrap back.
  if (path === '/boot-order') {
    memberMode = u.searchParams.get('member') === '1' ? 'member' : 'guest'
    bootstrapDelay = Number(u.searchParams.get('delay') ?? 0) || 0
    return res.writeHead(204).end()
  }
  // GET /api/bootstrap: geometry only, as the route sends it.
  if (path === '/api/bootstrap') {
    const body = JSON.stringify(JSON.parse(bootstrap()))
    if (bootstrapDelay > 0) return setTimeout(() => json(200, JSON.parse(body)), bootstrapDelay)
    return json(200, JSON.parse(body))
  }
  // The web page's flight payload: the full published doors (label, guide). Only the doors array is used.
  if (path === '/museum' && req.headers.rsc) {
    const headers = { 'content-type': 'text/x-component', 'access-control-allow-origin': '*' }
    if (rscMode === 'truncated') {
      rscMode = null
      return res.writeHead(200, headers).end('1:{"doors":[{"id":"atelier","room":"hall","x":-9.1,"to":"atelier","label":"Costume Atelier"')
    }
    const doors = rscMode === 'refs' ? REFS_DOORS : WEB_DOORS
    rscMode = null
    return res.writeHead(200, headers).end(`1:{"doors":${JSON.stringify(doors)}}`)
  }
  if (path === '/api/hall') {
    hallRequests.push(req.url)
    const after = Number(u.searchParams.get('after') ?? 0)
    if (failFirstArmed && after === 0) {
      failFirstArmed = false
      hallCalls.push({ url: req.url, at: Date.now(), failed: true })
      return res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"busy"}')
    }
    const body = hallPage(req.url)
    hallCalls.push({ url: req.url, at: Date.now(), failed: false })
    if (!body) return res.writeHead(400).end()
    const page = JSON.parse(body)
    page.epochId = LIVE_EPOCH
    // A live first page the bundled epoch does not have, so the lab can prove which one is drawn.
    for (const slot of page.slots) if (slot.index === 0 && slot.display) slot.display.title = 'Live Epoch Piece'
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(page))
  }
  if (path === '/api/me') {
    return json(200, memberMode === 'member'
      ? { member: { id: '11111111-1111-4111-8111-111111111111' } }
      : { member: null })
  }
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit' || path === '/api/events') { for await (const _ of req); return res.writeHead(204).end() }
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') { for await (const _ of req); return res.writeHead(401).end() }
  if (path === '/api/rooms/hall') return json(200, { canEdit: false, open: true })
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const file = path.startsWith('/pieces/') ? pieceFile(path) : path.startsWith('/hooks/') ? join(process.env.HOOKS, path.slice(7)) : join(root, path)
    if (!file) throw new Error('not mapped')
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { if (!res.headersSent) res.writeHead(404).end() }
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${server.address().port}/`

const allLines = []
const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] })
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
async function open(vp, query = '', requireBoot = true) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor })
  const lines = []
  const push = (t, at) => { lines.push({ t, at }); allLines.push({ t, at }) }
  page.on('console', (m) => push(m.text().trim(), Date.now()))
  page.on('pageerror', (e) => push('pageerror ' + e, Date.now()))
  await page.goto(base + query, { waitUntil: 'domcontentloaded' })
  const p = { page, lines, vp }
  const booted = await waitFor(p, /^TM_BOOT/, 0, requireBoot ? 30000 : 15000)
  if (requireBoot && !booted) throw new Error('no TM_BOOT')
  if (booted) await waitFor(p, /^TM_STATS/, 0, 15000)
  return p
}
const has = (p, re, from = 0) => p.lines.slice(from).find((l) => re.test(l.t))
async function waitFor(p, re, from = 0, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const l = has(p, re, from); if (l) return l; await p.page.waitForTimeout(100) }
  return null
}
async function goto(p, x) {
  await p.page.evaluate((h) => { window.__tmHook = h }, `goto:${x}`)
  await p.page.waitForTimeout(2000)
}
async function where(p) {
  const from = p.lines.length
  await p.page.evaluate(() => { window.__tmHook = 'where' })
  await waitFor(p, /^TM_WHERE /, from, 4000)
  await p.page.waitForTimeout(300)
  const at = {}
  for (const l of p.lines.slice(from)) {
    const m = /^TM_WHERE (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l.t)
    if (m) at[m[1]] = { x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }
  }
  return at
}
async function world(p) {
  const from = p.lines.length
  await p.page.evaluate(() => { window.__tmHook = 'world' })
  const first = await waitFor(p, /^TM_WORLD camera /, from, 4000)
  await p.page.waitForTimeout(300)
  return { first, lines: p.lines.slice(from).map((l) => l.t) }
}
const worldValues = (lines) => {
  const get = (re) => lines.map((t) => re.exec(t)).find(Boolean)
  return { camera: get(/^TM_WORLD camera (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$/), item: (key) => get(new RegExp(`^TM_WORLD item ${key} [^ ]+ (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+) (-?[\\d.]+)$`)), garland: get(/^TM_WORLD garland (\d+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)$/), sign: lines.filter((t) => t.startsWith('TM_WORLD sign ')), signlabel: lines.filter((t) => t.startsWith('TM_WORLD signlabel ')), cat: (key) => get(new RegExp(`^TM_WORLD item ${key} `)), pin: lines.find((t) => t.startsWith('TM_WORLD pin bowtie ')) }
}
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol
const cameraMin = (vp) => { const fh = Math.max(6.4, 3.6 / (vp.width / vp.height)); const vw = fh * vp.width / vp.height; return -12.6819 + vw / 2 } // the member door's left edge, 0.15 past (lua/hall.lua camera_min_x)

// Static scene checks at all three viewports.
for (const [name, vp] of Object.entries(VIEWPORTS)) {
  const p = await open(vp)
  await waitFor(p, /^TM_RIG ready bunny/, 0, 20000)
  await goto(p, -11.55)
  const w = await world(p)
  const v = worldValues(w.lines)
  const pin = v.pin && /^TM_WORLD pin (\S+) (\d+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(v.pin)
  check(Boolean(pin) && near(Number(pin[3]), Number(pin[4]) + Number(pin[5]) * 0.001 * Number(pin[2]), 1e-4),
    `${name}: the bowtie pin sits at k * Rig.depth(order) (${v.pin ?? 'no pin line'})`)
  check(!!v.camera, `${name}: the world answers with the camera bounds`)
  if (v.camera) {
    const [minX, floorMin, maxX, viewTop, visitor] = v.camera.slice(1).map(Number)
    check(near(minX, -12.6819, 1e-3), `${name}: cameraBounds.minX reaches past the member door, -12.6819 (got ${minX})`)
    check(near(floorMin, -11.55, 1e-3), `${name}: the visitor walks on the floor from the member door, -11.55 (got ${floorMin})`)
    check(maxX > 20, `${name}: the camera's right end is the hall's laid-out length (got ${maxX})`)
    const stats = [...p.lines].reverse().find((l) => /TM_STATS .* camera=/.test(l.t))
    const cam = stats ? Number(/camera=(-?[\d.]+)/.exec(stats.t)[1]) : NaN
    check(near(cam, cameraMin(vp), 0.02), `${name}: holding left reaches camera x ${cameraMin(vp).toFixed(2)} (got ${cam})`)
    const garland = v.garland
    check(!!garland, `${name}: the garland is in the scene`)
    if (garland) {
      const [count, x, y, gw, gh, gz] = garland.slice(1).map(Number)
      check(count >= 3, `${name}: garland loops span the view (${count})`)
      check(near(gz, -0.29, 1e-3), `${name}: garland draws behind the paintings at z -0.29 (got ${gz})`)
      check(near(gw, 5.85, 1e-3) && near(gh, 1.06, 1e-3), `${name}: one garland loop is 5.85 x 1.06 (got ${gw} x ${gh})`)
      check(near(y, viewTop - 0.05 - 0.4 / 2, 0.01), `${name}: the garland hangs from the view's top edge (y ${y}, view top ${viewTop})`)
      const rel = ((x + 60) / 5.85) % 1
      check(near(rel, 0.5, 0.01), `${name}: loops are anchored at pattern origin -60 (got ${x})`)
    }
  }
  const pillar = v.item('pl'), book = v.item('pc')
  check(!!pillar, `${name}: the lobby pillar is in the scene`)
  if (pillar) {
    const [, x, y, pw, ph, pz] = pillar.map(Number)
    check(near(x, -1.84, 1e-3) && near(pz, 0.3, 1e-3), `${name}: pillar at x -1.84, z 0.3 (got ${x}, ${pz})`)
    check(near(ph, 225 / 198, 1e-3) && near(pw, 225 / 198 * 549 / 629, 1e-3), `${name}: pillar sized as CONFIG.atelier.column (got ${pw} x ${ph})`)
    check(near(y, -0.26 + 225 / 198 / 2, 1e-3), `${name}: pillar foot on the hall's floor line (y ${y})`)
  }
  check(!!book && w.lines.some((line) => line.startsWith('TM_WORLD item pc atelier-rule-book ')), `${name}: the rule book rests on the pillar`)
  if (book) {
    const [, x, y, bw, bh, bz] = book.map(Number)
    check(near(x, -1.84, 1e-3) && near(bz, 0.32, 1e-3), `${name}: the book is centered on the pillar (got ${x}, ${bz})`)
    check(near(bw, 225 / 198 * 549 / 629 * 0.8, 1e-3), `${name}: the book fits the pillar (got ${bw})`)
    check(near(y, -0.26 + 225 / 198 - bh * 0.08 + bh / 2, 1e-3), `${name}: the book sits on the capital (y ${y})`)
  }
  // The sign and the guide arrive from the web page's published doors, not from the bootstrap answer.
  await waitFor(p, /^TM_DOORS web labels=/, 0, 8000)
  const labels = await waitFor(p, /^TM_SIGNS_DOORS /, 0, 8000)
  check(!!labels && /Costume Atelier/.test(labels.t), `${name}: the Costume Atelier sign is labelled (${labels?.t ?? 'none'})`)
  check(!!has(p, /^TM_SIGNS doors=[1-9]/), `${name}: the sign plaques are drawn (TM_SIGNS doors=N)`)
  const sign = v.signlabel.find((t) => /COSTUME ATELIER/.test(t))
  check(!!sign, `${name}: the sign text reads COSTUME ATELIER`)
  if (sign) {
    const [x, y, em] = sign.replace('TM_WORLD signlabel COSTUME ATELIER ', '').split(' ').map(Number)
    check(near(x, -9.1, 1e-3) && near(y, 3.007, 1e-3), `${name}: sign over the atelier door at the lobby sign's height (got ${x}, ${y})`)
    check(near(em, 1.977 * 0.76 * 0.12, 1e-3), `${name}: sign font sized as placeLabel's (got ${em})`)
  }
  check(!!has(p, /^TM_GUIDE talk moss pond/) || !!has(p, /^TM_DOORS web labels=\d+ guides=1/), `${name}: the pond door's guide came from the published door`)
  await p.page.screenshot({ path: join(out, `world-left-${name}.png`) })
  const art = (await where(p)).op
  check(!!art, `${name}: the sailing painting hangs beside the Odyssey door`)
  if (art) {
    await goto(p, art.x)
    const scale = vp.height / Math.max(6.4, 3.6 / (vp.width / vp.height))
    const x = vp.width / 2
    const y = vp.height * 0.7766 - art.y * scale
    const from = p.lines.length
    for (let i = 0; i < 3 && !has(p, /^TM_VIEWER anim open/, from); i++) {
      await p.page.mouse.click(x, y, { delay: 120 })
      await p.page.waitForTimeout(400)
    }
    const loaded = await waitFor(p, /^TM_VIEWER image \S+ \d+x\d+/, from, 8000)
    const trace = p.lines.slice(from).filter(({ t }) => /^TM_(TAP|PICK|VIEWER)|^ERROR/.test(t)).slice(-8).map(({ t }) => t)
    check(!!loaded, `${name}: tapping the sailing painting opens its image in the viewer${loaded ? '' : ` (${trace.join(' | ')})`}`)
    if (loaded) {
      const hits = await waitFor(p, /^TM_VIEWER hits /, from, 3000)
      const frame = /frame[=:]([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(hits?.t ?? '')
      await p.page.screenshot({ path: join(out, `odyssey-painting-${name}.png`) })
      if (frame) await p.page.mouse.click(+frame[1] + +frame[3] / 2, +frame[2] + +frame[4] / 2, { delay: 120 })
      check(!!(await waitFor(p, /^TM_VIEWER zoom on/, from, 5000)), `${name}: the sailing painting supports zoom`)
    }
  }
  await p.page.close()
}

// The live first page, the two long titles, the plaque text, the cat's order and the door passage.
{
  const port = server.address().port
  await fetch(`${base}arm-first-fail`)
  const p = await open(VIEWPORTS.ph, `?doorbase=localhost:${port}`)
  const failed = await waitFor(p, /^TM_PAGE_FAIL first 503/, 0, 20000)
  check(!!failed, `H1: the first live page fails once (${failed?.t ?? 'none'})`)
  const epoch = await waitFor(p, /^TM_EPOCH /, 0, 25000)
  check(!!epoch && epoch.t === `TM_EPOCH ${LIVE_EPOCH}`, `H1: a later retry brings the live epoch (${epoch?.t ?? 'none'})`)
  const failedAt = hallCalls.findIndex((c) => c.failed)
  const retry = failedAt >= 0 ? hallCalls.slice(failedAt + 1).find((c) => !c.failed && /after=0(&|$)/.test(c.url)) : null
  check(Boolean(retry) && retry.at - hallCalls[failedAt].at >= 900,
    `H1: the first page is retried with the page backoff (${failedAt >= 0 && retry ? retry.at - hallCalls[failedAt].at : 'no retry'} ms)`)
  check(requests.some((r) => r.url === '/museum' && r.rsc === '1' && r.host.startsWith(`localhost:${port}`)),
    'M6: the door payload is fetched from the API base origin, not location.origin')
  check(hallRequests.length > 0 && /after=0(&|$)/.test(hallRequests[0]) && !/epoch=/.test(hallRequests[0]),
    `the first page is asked for without a bundled epoch (${hallRequests[0] ?? 'no request'})`)
  check(!hallRequests.some((u) => /epoch=33/.test(u)), 'no page is ever fetched from the bundled epoch-33')
  const live = await waitFor(p, /TM_PLACARD_TEXT p1 .*title=Live Epoch Piece/, 0, 25000)
  check(!!live, `the first painting is the live epoch's (${live?.t ?? 'not p1'})`)

  // Titles and plaques after the later pages land.
  await goto(p, 60)
  await waitFor(p, /^TM_PAGE 12 /, 0, 20000)
  await goto(p, 95)
  await waitFor(p, /^TM_PAGE 18 /, 0, 20000)
  await waitFor(p, /^TM_PAGE 24 /, 0, 20000)
  for (const [x, key, wanted] of [[87.64, 'p18', 'Catbus by the / Cherry Blossoms'], [110.6, 'p24', 'Howl and the / Falling Star']]) {
    await goto(p, x)
    const line = await waitFor(p, new RegExp(`^TM_PLACARD_TEXT ${key} `), 0, 20000)
    check(!!line, `${key} title is written (${line?.t ?? 'none'})`)
    if (line) {
      const title = /title=(.*?) title_lines=/.exec(line.t)?.[1]
      check(title === wanted, `${key} breaks as the web's text-wrap: balance (${title})`)
    }
  }
  const plaques = p.lines.map((l) => l.t).filter((t) => t.startsWith('TM_PLACARD_TEXT '))
  check(plaques.length >= 3, `several plaques were laid out (${plaques.length})`)
  for (const line of plaques) {
    const h = Number(/plaque_h=([\d.]+)/.exec(line)?.[1])
    const box = Number(/plaque_box=([\d.]+)/.exec(line)?.[1])
    const lines = Number(/plaque_lines=(\d+)/.exec(line)?.[1])
    check(h <= box + 1e-4, `${line.split(' ')[1]}: plaque text fits its card (${h.toFixed(3)} <= ${box.toFixed(3)}, ${lines} lines)`)
    check(lines <= 5, `${line.split(' ')[1]}: plaque text clamped to five lines (${lines})`)
  }

  // Cafe cat: in front of the menu board, behind the counter, on every frame sampled.
  const landmarks = await where(p)
  check(!!landmarks.c1 && landmarks.c1.x < 51.6, 'the café and its games corner are earlier in the hall')
  await goto(p, landmarks.c1?.x ?? 51.6)
  const zs = []
  for (let i = 0; i < 6; i++) {
    const w = worldValues((await world(p)).lines)
    const cat = w.item('c6'), menu = w.item('c3'), counter = w.item('c1')
    if (cat && menu && counter) zs.push([Number(cat[5]), Number(menu[5]), Number(counter[5])])
    await p.page.waitForTimeout(120)
  }
  check(zs.length >= 4, `the cat, its menu and the counter were sampled on several frames (${zs.length})`)
  check(zs.every(([cat, menu]) => cat > menu), `the cat draws in front of the menu board on every frame (${zs.map((z) => z.join('/')).join(', ')})`)
  check(zs.every(([cat, , counter]) => cat < counter), 'the cat still draws behind the counter (0.4)')
  const catFrames = new Set(p.lines.map((l) => /^TM_CAT (\d)$/.exec(l.t)?.[1]).filter(Boolean))
  check(catFrames.size >= 2, `the cat's frames cycle (${[...catFrames].join(',')})`)

  // The door: walk -> fade -> next room, with the 0.45 s cover.
  await goto(p, -2.5)
  const before = p.lines.length
  const at = await where(p)
  const door = at['door-atelier']
  check(!!door, `the atelier door is in the window to tap (${JSON.stringify(door ?? null)})`)
  const w = worldValues((await world(p)).lines)
  const visitor = w.camera ? Number(w.camera[5]) : -2.5
  const W = 390, H = 844
  const fh = Math.max(6.4, 3.6 / (W / H)), camY = fh * (0.7766 - 0.5)
  let tapAt
  const sx = W / 2 + ((door?.x ?? -9.1) - visitor) * H / fh
  const sy = H / 2 - ((door?.y ?? 1.0) - camY) * H / fh
  for (let i = 0; i < 3 && !has(p, /^TM_PASSAGE approach atelier /, before); i++) {
    tapAt = Date.now()
    await p.page.mouse.click(sx, sy, { delay: 120 })
    await p.page.waitForTimeout(400)
  }
  const approach = await waitFor(p, /^TM_PASSAGE approach atelier /, before, 8000)
  const reach = await waitFor(p, /^TM_PASSAGE reach atelier$/, before, 8000)
  const fade = await waitFor(p, /^TM_PASSAGE fade atelier$/, before, 8000)
  const cover = await waitFor(p, /^TM_PASSAGE on$/, before, 8000)
  const room = await waitFor(p, /^TM_ROOM enter atelier /, before, 15000)
  const off = await waitFor(p, /^TM_PASSAGE off$/, before, 8000)
  check(!!approach && !!reach && !!fade && !!cover && !!room, `the door walks, fades, then changes room (${[approach, reach, fade, cover, room].map((l) => l?.t ?? '-').join(' | ')})`)
  if (approach) {
    const fromX = Number(approach.t.split(' ').pop())
    check(Math.abs(fromX - -9.1) > 0.5, `the visitor walks from where they stood (${fromX}) to the door (-9.10)`)
    check(reach.at - tapAt > 150, `the approach takes time, not a teleport (${reach.at - tapAt} ms)`)
    check(reach.at - tapAt < 4000, `the approach reaches the door promptly (${reach.at - tapAt} ms)`)
  }
  if (cover && room) {
    const span = room.at - cover.at
    check(span >= 350 && span <= 850, `the 0.45 s fade covers the room change (${span} ms)`)
    check(cover.at >= fade.at && room.at >= cover.at && (!off || off.at >= room.at), 'the order is walk, fade, cover, next room')
  }
  await p.page.screenshot({ path: join(out, 'door-approach-ph.png') })
  await p.page.close()
}

// M6: React reference strings in the flight payload are not labels or guides.
{
  const port = server.address().port
  await fetch(`${base}rsc-mode?mode=refs`)
  const p = await open(VIEWPORTS.ph, `?doorbase=localhost:${port}`)
  const web = await waitFor(p, /^TM_DOORS web labels=/, 0, 15000)
  const signLines = p.lines.map((l) => l.t).filter((t) => /^TM_SIGNS_DOORS /.test(t))
  const labels = signLines[signLines.length - 1]
  check(Boolean(web) && signLines.every((t) => !t.includes('$')), `M6: a $ reference is never used as a door label (${labels ?? 'none'})`)
  check(Boolean(web) && /labels=\d+ guides=0/.test(web.t) && /Pond Door/.test(labels ?? ''),
    `M6: a $ reference is never used as a guide, and the real label still lands (${web?.t ?? 'none'})`)
  await p.page.close()
}

// M6: a truncated flight payload says so (instead of ending without a failure probe).
{
  const port = server.address().port
  await fetch(`${base}rsc-mode?mode=truncated`)
  const p = await open(VIEWPORTS.ph, `?doorbase=localhost:${port}`)
  const truncated = await waitFor(p, /^TM_DOORS truncated/, 0, 15000)
  check(!!truncated, `M6: a truncated door payload is reported (${truncated?.t ?? 'none'})`)
  await p.page.close()
}

// H2-31 boot order: /api/me answers first (with a member) while /api/bootstrap is held back for 900 ms.
// Without Net's keep flag, the me callback's set_member bumps the generation and lua/net.lua drops the
// bootstrap answer, so TM_BOOT never logs and the live doors never apply.
{
  const port = server.address().port
  for (const [name, vp] of Object.entries(VIEWPORTS)) {
    await fetch(`${base}boot-order?member=1&delay=900`)
    const p = await open(vp, `?doorbase=localhost:${port}`, false)
    const member = await waitFor(p, /^TM_MEMBER /, 0, 8000)
    const boot = await waitFor(p, /^TM_BOOT doors=/, 0, 15000)
    check(!!boot, `${name}: the bootstrap doors are kept when /api/me answers first (${boot?.t ?? 'no TM_BOOT'})`)
    check(!!member && !/TM_MEMBER none/.test(member.t), `${name}: a member answered before the doors (${member?.t ?? 'none'})`)
    const live = await waitFor(p, /^TM_SIGNS doors=[1-9]|^TM_DOORS web labels=/, 0, 12000)
    check(!!live, `${name}: the live doors still apply (${live?.t ?? 'none'})`)
    await p.page.close()
  }
  await fetch(`${base}boot-order?member=0&delay=0`)
}

await browser.close()
server.close()
await writeFile(join(out, 'console.txt'), allLines.map((l) => l.t).join('\n'))
console.log(passed ? 'lab-hall-world: all checks passed' : 'lab-hall-world: FAILURES')
process.exit(passed ? 0 : 1)
