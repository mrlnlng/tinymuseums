// Reduced motion: the game reads the page's prefers-reduced-motion setting (npc-layer.ts). With it on,
// the NPC layer holds its idle cels; with it off, they animate. The lab opens the same bundle twice.
// Usage: node scripts/lab-motion.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-motion')
await mkdir(out, { recursive: true })
const W = 390, H = 844
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') {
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
    // Read before answering: an unknown path (the hall now asks the web page for its door signs) is a
    // 404, not a write after the headers are already sent.
    const data = await readFile(join(root, file))
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(data)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let passed = true
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); passed = ok && passed }

for (const reducedMotion of ['reduce', 'no-preference']) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, reducedMotion })
  const page = await context.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  let still = ''
  const end = Date.now() + 20000
  while (!still && Date.now() < end) {
    still = lines.find((l) => l.startsWith('TM_NPC still ')) ?? ''
    if (!still) await page.waitForTimeout(100)
  }
  const want = reducedMotion === 'reduce' ? 'TM_NPC still true' : 'TM_NPC still false'
  check(still === want, `${reducedMotion}: the NPC layer reads it (${still || 'no line'})`)
  if (reducedMotion === 'reduce') {
    await page.focus('canvas')
    await page.keyboard.down('ArrowRight')
    let on = ''
    for (let end = Date.now() + 8000; !on && Date.now() < end;) {
      on = lines.find((l) => l.startsWith('TM_AUDIO walking on')) ?? ''
      if (!on) await page.waitForTimeout(100)
    }
    await page.keyboard.up('ArrowRight')
    let off = ''
    for (let end = Date.now() + 5000; !off && Date.now() < end;) {
      off = lines.find((l) => l.startsWith('TM_AUDIO walking off')) ?? ''
      if (!off) await page.waitForTimeout(100)
    }
    check(on !== '', 'walking starts the footsteps loop')
    check(off !== '', 'stopping ends the footsteps loop')
  }
  await page.screenshot({ path: join(out, reducedMotion === 'reduce' ? 'still.png' : 'moving.png') })
  await context.close()
}

// A metered, slow connection defers the optional NPC sheet warm-up (connection.ts deferPrefetch).
{
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  const page = await context.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '3g' }, configurable: true })
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  let line = ''
  const end = Date.now() + 20000
  while (!line && Date.now() < end) {
    line = lines.find((l) => l.startsWith('TM_NPC prefetch defer ')) ?? ''
    if (!line) await page.waitForTimeout(100)
  }
  check(line === 'TM_NPC prefetch defer true', `a metered connection defers the optional NPC prefetch (${line || 'no line'})`)
  await page.screenshot({ path: join(out, 'metered.png') })
  await context.close()
}
await browser.close()
server.close()
console.log(passed ? `ok: screenshots in ${out}` : 'FAILED')
if (!passed) process.exit(1)
