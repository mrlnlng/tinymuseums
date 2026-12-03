// The hall arranger lab: serves an HTML5 bundle with a fake rooms API (scripts/fixture-arranger.json:
// the hall with three paintings hung and two more of the artist's) and drives it at 390x844, DPR 3:
//   - a visitor who may not edit the hall sees no "Arrange hall";
//   - the hall-owner artist opens the arranger, moves a painting down, removes one, adds one, saves a
//     draft ("Draft saved"), meets a refused save, publishes (the hall loads again) and closes it.
// Screenshots go to the out dir (beside out/arranger-web from scripts/arranger-web-ref.mjs).
// Usage: node scripts/arranger-lab.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { readFileSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/arranger-lab')
mkdirSync(out, { recursive: true })
// SIZE picks the window the lab drives; the default is the phone the web boxes were measured at.
// d1080 is the audit's 1920x1080 computer frame, se a 375x667 touch phone.
const SIZE = process.env.SIZE ?? 'ph'
const VIEWS = {
  ph: { w: 390, h: 844, dpr: 3, touch: true },
  se: { w: 375, h: 667, dpr: 2, touch: true },
  d1080: { w: 1920, h: 1080, dpr: 1, touch: false },
}
const V = VIEWS[SIZE] ?? VIEWS.ph
const W = V.w, H = V.h
// The html5 shell's computer frame: a rounded 16:9 stage inset 12 px, so CSS boxes start there.
const STAGE = SIZE === 'd1080' ? { x: (W - Math.max(430, Math.min(W - 24, (H - 24) * 16 / 9))) / 2, y: 12 } : { x: 0, y: 0 }
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-arranger.json'), 'utf8'))
const publicDir = join(app, '../web/public')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

const state = { owner: false, writes: [], refuse: false }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/rooms/hall') {
    return json(res, 200, state.owner ? fixture.hall : { slug: 'hall', theme: 'hall', kind: 'hall', published: fixture.hall.published, canEdit: false, open: true })
  }
  if (path === '/api/rooms/paintings') return state.owner ? json(res, 200, { paintings: fixture.paintings }) : json(res, 401, { error: 'unauthorized' })
  if (path === '/api/rooms/hall/draft' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req)) || '{}')
    state.writes.push({ action: 'draft', body })
    if (state.refuse) return json(res, 400, { error: 'invalid', reason: 'too_many' })
    return json(res, 200, { ok: true, version: state.writes.length + 1 })
  }
  if (path === '/api/rooms/hall/publish' && req.method === 'POST') {
    state.writes.push({ action: 'publish' })
    return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
  }
  if (path.startsWith('/assets/')) {
    try { const png = await readFile(join(publicDir, path)); return res.writeHead(200, { 'content-type': 'image/png' }).end(png) } catch { return res.writeHead(404).end() }
  }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let page, lines, errors
let failed = 0
function check(ok, line) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  if (!ok) { failed++; console.log('     seen: ' + lines.slice(-6).join(' | ').slice(0, 1200)) }
  return ok
}
async function open() {
  if (page) await page.close()
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: V.dpr, hasTouch: V.touch, isMobile: V.touch })
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (msg) => {
    const text = msg.text().trim()
    if (text.startsWith('TM_')) lines.push(text)
    else if (text === 'ERROR:RESOURCE: Empty resource path' || /status of (404|400|401)/.test(text)) return
    else if (msg.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.goto(base)
}
async function waitFor(re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = lines.find((l) => re.test(l))
    if (hit) return hit
    await page.waitForTimeout(100)
  }
  return null
}
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function press(x, y) {
  // Probes report CSS px from the stage's top left; the mouse works in page px.
  await page.mouse.move(STAGE.x + x, STAGE.y + y); await page.mouse.down(); await page.waitForTimeout(100); await frames(2)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
}
const view = () => [...lines].reverse().find((l) => l.startsWith('TM_ARRANGER view '))
const at = (name) => {
  const m = view()?.match(new RegExp(`\\b${name}@(-?\\d+),(-?\\d+)`))
  return m ? [+m[1], +m[2]] : null
}
const order = () => view()?.match(/order=(\S*)/)?.[1].split(',').filter(Boolean) ?? []
async function tap(name) {
  const p = at(name)
  if (!p) return false
  lines.length = 0
  await press(p[0], p[1])
  return true
}
const ids = fixture.paintings.map((p) => p.id)

// 1. A visitor who may not edit the hall.
await open()
await waitFor(/^TM_ROOM enter hall/)
check(Boolean(await waitFor(/^TM_ARRANGER hall 200 canEdit=false/)), 'the hall says this visitor may not arrange it')
await page.waitForTimeout(1500)
check(!lines.some((l) => l.startsWith('TM_ARRANGER view')), 'so no "Arrange hall" shows')

// 2. The hall-owner artist.
state.owner = true
await open()
await waitFor(/^TM_ROOM enter hall/)
check(Boolean(await waitFor(/^TM_ARRANGER hall 200 canEdit=true/)), 'the hall-owner artist may arrange the hall')
check(Boolean(await waitFor(/^TM_ARRANGER view .*\bopen@/, 5000)), '"Arrange hall" shows')
await page.waitForTimeout(2500)
await page.screenshot({ path: join(out, `${SIZE}-hall.png`) })
await tap('open')
check(Boolean(await waitFor(/^TM_ARRANGER open/, 3000)), 'it opens the arranger')
await waitFor(/^TM_ARRANGER view .*\badd-2@/, 5000)
check(order().join() === ids.slice(0, 3).join(), 'the hall\'s three paintings in order, the other two to add')
await page.waitForTimeout(1500)
await page.screenshot({ path: join(out, `${SIZE}-open.png`) })
await tap('down-1')
await waitFor(/^TM_ARRANGER view/, 2000)
check(order().join() === [ids[1], ids[0], ids[2]].join(), 'Down moves the first painting below the second')
await tap('save')
check(Boolean(await waitFor(/^TM_ARRANGER draft 200/, 4000)), 'Save draft PUTs the order')
const sent = state.writes.at(-1)?.body?.placements ?? []
check(sent.map((p) => p.ref).join() === order().join() && sent.every((p, i) => p.x === i * 10 && p.kind === 'painting' && p.zone === 'wall'),
  'as hallPlacements: a wall painting every 10')
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, `${SIZE}-saved.png`) })
await tap('remove-3')
await waitFor(/^TM_ARRANGER view/, 2000)
check(order().length === 2, 'Remove takes a painting down')
await tap('add-1')
await waitFor(/^TM_ARRANGER view/, 2000)
check(order().length === 3 && order().at(-1) === ids[2], 'Add hangs it again at the end')
state.refuse = true
await tap('save')
check(Boolean(await waitFor(/^TM_ARRANGER draft 400/, 4000)), 'a refused save')
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, `${SIZE}-refused.png`) })
state.refuse = false
const writes = state.writes.length
await tap('publish')
check(Boolean(await waitFor(/^TM_ARRANGER publish 200/, 5000)) && state.writes.slice(writes).map((w) => w.action).join() === 'draft,publish', 'Publish saves, then publishes')
check(Boolean(await waitFor(/^TM_ROOM enter hall/, 8000)), 'and the hall loads again')
await waitFor(/^TM_ARRANGER view .*\bopen@/, 8000)
await tap('open')
await waitFor(/^TM_ARRANGER view .*\bclose@/, 4000)
await tap('close')
check(Boolean(await waitFor(/^TM_ARRANGER close/, 3000)), 'the cross closes it')

check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)
