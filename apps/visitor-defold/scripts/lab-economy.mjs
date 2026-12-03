// The economy and the guest board, end to end in headless Chromium as a 390x844 phone at DPR 3, on a
// test-hooks build (SETTINGS=bench/defold/test-hooks.settings): window.__tmHook "where" logs where the
// hall's coin, café cat, matcha, guest board and gift shop button stand, "goto:<x>" moves the visitor.
//   - as a guest: finds the coin (CoinFound's card, the join invite), taps the café cat and the matcha,
//     follows the gift shop's link, opens the guest board, reads a note, writes one (the page's own
//     fields) and pins it up (POST /api/guestboard), and has one turned away (the server's reason shown);
//   - as a member: the coin's claim reaches POST /api/wallet/claim and its stamps toast shows.
// Screenshots go to out-dir. Usage: node scripts/lab-economy.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-economy')
await mkdir(out, { recursive: true })
const W = 390, H = 844
const fh = Math.max(6.4, 3.6 / (W / H))
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const pieceMap = Object.fromEntries(pieceDirs.flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))

let member = null
const claims = []
const posts = []
const NOTES = Array.from({ length: 16 }, (_, i) => ({ id: `n${i}`, name: ['Mira', 'Theo', 'June', 'Ola'][i % 4] + (i > 3 ? ` ${i}` : ''),
  message: i === 0 ? 'What a lovely little museum! The cat in the café made my day.' : i === 1 ? 'Kiki on an art retreat is my favourite. I keep coming back to look at the colours in the sky, and the tiny paint brushes.' : `Note number ${i}, left with love.`,
  color: i % 2 ? 'green' : 'pink', createdAt: '2026-11-01T00:00:00Z' }))
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  const read = async () => { let b = ''; for await (const c of req) b += c; try { return JSON.parse(b) } catch { return null } }
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: member ? { id: member, email: 'm@example.test' } : null })
  if (path === '/api/me/slots') return member ? json(200, { slots: {} }) : res.writeHead(409).end()
  if (path === '/api/events') return res.writeHead(204).end()
  // Presence off, as smoke-html5.mjs answers it (scripts/lab-presence.mjs tests it on).
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  if (path === '/api/wallet') return member ? json(200, { balance: 40, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } }) : res.writeHead(401).end()
  if (path === '/api/wallet/claim') {
    const body = await read()
    claims.push(body)
    if (!member) return res.writeHead(401).end()
    return json(200, { granted: body?.source === 'coin' ? 10 : 5, balance: 50, capped: false, already: false })
  }
  if (path === '/api/guestboard' && req.method === 'POST') {
    const body = await read()
    posts.push(body)
    if (/mean/.test(body?.message ?? '')) return json(400, { error: 'Please keep notes kind.' })
    return json(201, { note: { id: `p${posts.length}`, name: body.name.trim(), message: body.message.trim(), color: body.color, createdAt: '2026-11-29T00:00:00Z' } })
  }
  if (path === '/api/guestboard') {
    const cursor = Number(u.searchParams.get('cursor') ?? 0)
    const limit = Number(u.searchParams.get('limit') ?? 50)
    const page = NOTES.slice(cursor, cursor + Math.min(limit, 10))
    return json(200, { notes: page, nextCursor: cursor + 10 < NOTES.length ? String(cursor + 10) : null })
  }
  try {
    const file = path.startsWith('/pieces/') ? pieceMap[path] : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let page, lines, errors, camera
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
async function waitFor(cond, ms = 8000) {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}
const has = (re) => lines.find((l) => re.test(l))
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function press(x, y) {
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(100); await frames(2)
  await page.mouse.up(); await frames(2); await page.waitForTimeout(300)
}
async function hook(h) { await page.evaluate((h) => { window.__tmHook = h }, h); await frames(3) }
async function shot(name) { await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}.png`) }) }
async function open() {
  page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    lines.push(text)
    const cam = /TM_STATS .* camera=(-?[\d.]+)/.exec(text)
    if (cam) camera = Number(cam[1])
    // 404: art this checkout has no file for; 400: the note the fixture server turns away, on purpose.
    if (text === 'ERROR:RESOURCE: Empty resource path' || /status of (404|400)/.test(text)) return
    if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.addInitScript(() => { window.__opened = []; window.open = (url) => { window.__opened.push(url); return null } })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await waitFor(() => has(/^TM_BOOT/), 20000)
  await waitFor(() => has(/^TM_STATS/), 10000)
}
// Moves the visitor, waits for the camera to settle there, and returns where it is.
async function goTo(x) {
  await hook(`goto:${x}`)
  await page.waitForTimeout(1300)
  return camera
}
async function where() {
  const from = lines.length
  await hook('where')
  await page.waitForTimeout(300)
  const at = {}
  for (const l of lines.slice(from)) {
    const m = /^TM_WHERE (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(l)
    if (m) at[m[1]] = { x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }
  }
  return at
}
async function tapWorld(p, dy = 0) {
  const s = toScreen({ x: p.x, y: p.y + dy }, camera)
  await press(s.x, s.y)
}
const lastPick = () => [...lines].reverse().find((l) => l.startsWith('TM_PICK'))

// Guest -----------------------------------------------------------------------------------------------
await open()
// The far end, again as each page arrives: every page loads, so the coin's painting and the gift shop are known.
async function walkToEnd() {
  let at = {}
  for (let i = 0; i < 8 && !(at.g6 && at.coin); i++) { await goTo(400); await page.waitForTimeout(800); at = await where() }
  return at
}
let at = await walkToEnd()
check(at.coin && at.c6 && at.c7 && at.b1 && at.g6, `the hall's tap targets: ${Object.keys(at).join(' ')}`)

await goTo(at.coin.x + (at.coin.y < 1.4 ? 1.5 : 0)) // a coin on the floor: stand clear, a tap on the character jumps
at = await where()
await tapWorld(at.coin)
check(/TM_PICK coin/.test(lastPick() ?? ''), `the coin is tapped: ${lastPick()}`)
check(await waitFor(() => has(/^TM_COIN found/)), 'CoinFound opens')
check(await waitFor(() => has(/^TM_TOAST invite/)), 'a guest is invited to join for the stamps')
// The invite lives 1.6 s (SHOW_MS), so tap it before the 3x screenshot: the shot's own wait and capture can outlast it.
await press(W / 2, 38) // the invite, two lines under the top at 390 px
check(await waitFor(() => has(/^TM_SHEET open account/)), `tapping the invite opens the account card: ${lines.filter((l) => /TM_ACCOUNT|TM_SHEET/.test(l)).join(' | ')}`)
await shot('invite-account')
await page.keyboard.down('Escape'); await frames(2); await page.keyboard.up('Escape'); await frames(2)
check(await waitFor(() => has(/^TM_SHEET close/)), 'Escape closes the card, back to CoinFound')
await page.waitForTimeout(300)
await shot('coin-found')
await press(W / 2, H * 0.8)
check(await waitFor(() => has(/^TM_COIN closed/)), 'a tap closes the card')
at = await where()
check(!at.coin, 'the coin has left the wall')

await goTo(at.c6.x)
await tapWorld(at.c6, at.c6.h * 0.3)
check(/TM_PICK cafe-cat/.test(lastPick() ?? ''), `the café cat: ${lastPick()}`)
await tapWorld(at.c7)
check(/TM_PICK matcha/.test(lastPick() ?? ''), `the matcha: ${lastPick()}`)
await shot('cafe')

await goTo(at.b1.x)
await shot('guest-board-hall')
await tapWorld(at.b1, at.b1.h * 0.3)
check(await waitFor(() => has(/^TM_GB open/)), 'the guest board opens')
check(await waitFor(() => has(/^TM_GB notes 10/)), 'its first page of notes arrives')
await shot('guest-board')
// The first pin: lua/guestboard.lua pins[1] at 390x844.
await press(54.58 + 21, 357.1 + 20)
check(await waitFor(() => has(/^TM_GB read 1$/)), 'a pinned note opens up close')
await page.waitForTimeout(400) // the screens fade (GuestBoard.tsx AnimatePresence)
await shot('guest-board-read')
await press(330.41 + 20, 443.27 + 11)
check(await waitFor(() => has(/^TM_GB read 2$/)), 'the next note')
await page.waitForTimeout(500)
await shot('guest-board-read-2')
{
  const from = lines.length
  await page.keyboard.down('ArrowLeft'); await frames(2); await page.keyboard.up('ArrowLeft'); await frames(2)
  check(await waitFor(() => lines.slice(from).some((l) => /^TM_GB read 1$/.test(l))), 'the left arrow steps back a note')
  await page.keyboard.down('ArrowRight'); await frames(2); await page.keyboard.up('ArrowRight'); await frames(2)
  check(await waitFor(() => lines.slice(from).filter((l) => /^TM_GB read 2$/.test(l)).length > 0), 'the right arrow steps on')
  await page.waitForTimeout(500)
}
await press(128.53 + 77, 674.77 + 27) // Back
await page.waitForTimeout(500)
await press(112.66 + 77, 635.05 + 27) // Add a note
check(await waitFor(() => has(/^TM_GB compose/)), 'the note to write')
await page.waitForTimeout(400)
await shot('guest-board-compose-empty')
await page.fill('#tm-gb-message', 'Thank you for the tiny museum!')
await page.fill('#tm-gb-name', 'Lab')
await page.waitForTimeout(300)
await shot('guest-board-compose')
// A phone keyboard (iOS shrinks only the visual viewport): the note and its button rise into what is left.
await page.evaluate(() => Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => ({ height: 480, offsetTop: 0, width: 390 }) }))
check(await waitFor(() => has(/^TM_GB lift [1-9]\d*/)), `the card rises over the keyboard: ${[...lines].reverse().find((l) => l.startsWith('TM_GB lift')) ?? 'none'}`)
await shot('guest-board-compose-keyboard')
await page.evaluate(() => { delete window.visualViewport })
check(await waitFor(() => has(/^TM_GB lift 0/)), 'and settles back when it closes')
await page.waitForTimeout(300)
await press(128.53 + 77, 674.77 + 27) // Publish
check(await waitFor(() => has(/^TM_GB posted p1/)), 'the note is pinned up')
check(posts[0]?.message === 'Thank you for the tiny museum!' && posts[0]?.name === 'Lab' && typeof posts[0]?.tzOffset === 'number', `POST /api/guestboard ${JSON.stringify(posts[0])}`)
await page.waitForTimeout(400)
await shot('guest-board-posted')
await press(112.66 + 77, 635.05 + 27)
await waitFor(() => lines.filter((l) => l === 'TM_GB compose').length === 2)
await page.fill('#tm-gb-message', 'a mean note')
await page.fill('#tm-gb-name', 'Lab')
await page.waitForTimeout(300)
await press(128.53 + 77, 674.77 + 27)
check(await waitFor(() => has(/^TM_GB rejected 400 Please keep notes kind\./)), 'the server turns a note away and says why')
await page.waitForTimeout(400)
await shot('guest-board-rejected')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await page.keyboard.press('Escape')
check(await waitFor(() => has(/^TM_GB closed/)), 'Escape closes the board')

await goTo(at.g6.x)
await shot('gift-shop')
await tapWorld(at.g6)
const opened = await page.evaluate(() => window.__opened)
check(opened.includes('https://www.inspiratiq.art/'), `the gift shop's link opens: ${opened}`)
await writeFile(join(out, 'console-guest.txt'), lines.join('\n'))
check(errors.length === 0, `guest run errors: ${errors.join(' | ') || 'none'}`)
await page.close()

// Member ----------------------------------------------------------------------------------------------
member = 'member-1'
claims.length = 0
await open()
check(await waitFor(() => has(/^TM_WALLET balance 40/)), 'the member\'s wallet arrives')
at = await walkToEnd()
await goTo(at.coin.x + (at.coin.y < 1.4 ? 1.5 : 0)) // a coin on the floor: stand clear, a tap on the character jumps
at = await where()
await tapWorld(at.coin)
check(await waitFor(() => claims.some((c) => c?.source === 'coin')), `the coin's claim: ${JSON.stringify(claims.find((c) => c?.source === 'coin'))}`)
check(await waitFor(() => has(/^TM_TOAST earned \+10 stamps/)), 'the stamps toast')
await page.waitForTimeout(300)
await shot('coin-found-member')
await writeFile(join(out, 'console-member.txt'), lines.join('\n'))
check(errors.length === 0, `member run errors: ${errors.join(' | ') || 'none'}`)

await browser.close()
server.close()
if (!passed) process.exit(1)
