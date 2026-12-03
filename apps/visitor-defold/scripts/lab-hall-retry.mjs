// The hall's failing page policy (rooms/hall/room.ts fetchNextSlice): the next page answers 503 once,
// then the fixture page. The visitor keeps walking; the game must wait about 1 s (500 ms doubling) and
// ask again, not freeze and not depend on the camera moving on.
// Usage: node scripts/lab-hall-retry.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-hall-retry')
await mkdir(out, { recursive: true })
const W = 390, H = 844
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
let failedOnce = false
const requests = []
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') {
    const after = Number(url.searchParams.get('after') ?? 0)
    requests.push(after)
    if (!failedOnce && after > 0) {
      failedOnce = true
      return res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"busy"}')
    }
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path === '/api/me') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"member":null}')
  if (path === '/api/guestboard') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(guestNotes()))
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/presence/ticket') return res.writeHead(404).end()
  if (path === '/api/rooms/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end('{"canEdit":false,"open":true}')
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  try {
    const file = path.endsWith('/') ? `${path}index.html` : path
    const body = await readFile(join(root, file))
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
const page = await context.newPage()
const lines = []
page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
await page.goto(`http://127.0.0.1:${server.address().port}/`)
const waitLine = async (test, ms = 30000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit) return hit
    await page.waitForTimeout(100)
  }
  return null
}
let passed = true
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); passed = ok && passed }

check(await waitLine('TM_ROOM enter hall', 20000), 'the hall loads')
await page.focus('canvas')
await page.keyboard.down('ArrowRight')
const fail = await waitLine((l) => l.startsWith('TM_PAGE_FAIL '), 40000)
check(fail !== null, `the next page fails once: ${fail}`)
const failedAt = Date.now()
const pageLine = await waitLine((l) => l.startsWith('TM_PAGE ') && Number(l.split(' ')[1]) > 0, 10000)
const waited = Date.now() - failedAt
await page.keyboard.up('ArrowRight')
check(pageLine !== null, `the same page is asked again and lands: ${pageLine}`)
check(waited >= 850, `the retry waits about 1 s: ${waited} ms`)
// The live first page (H2-22) knows after=0's nextIndex, so once the retried 6 lands and the visitor
// is still at the end, the hall goes on to 12 in the same visit (as room.ts does). The failed page
// must still be asked exactly once more: 6,6, then any later page must be further along.
const positive = requests.filter((a) => a > 0)
check(positive.length >= 2 && positive[0] === positive[1] && (positive.length === 2 || positive[2] > positive[0]),
  `one failed request, one retry: ${requests.join(',')}`)
check(!lines.some((l) => l.startsWith('TM_PAGE_RESET')), 'the epoch did not reset')
await page.screenshot({ path: join(out, 'hall-retried.png') })
await browser.close()
server.close()
console.log(passed ? `ok: screenshot in ${out}` : 'FAILED')
if (!passed) process.exit(1)
