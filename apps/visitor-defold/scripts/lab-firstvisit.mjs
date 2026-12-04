// Wave 3 "First visit and settings" lab: the Defold build beside the web player at 390x844 DPR 3.
// Checks the settings panel, the opening curtain and intro, the swipe hint, the room passage cover,
// the sideways-phone prompt and the landing page. Usage: node scripts/lab-firstvisit.mjs [bundle] [out]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/w3')
for (const p of ['part1', 'part2', 'part3', 'part4', 'part5', 'part6', 'part7']) await mkdir(join(out, p), { recursive: true })
const W = 390, H = 844
// PARTS=1,7 runs only those parts.
const want = (n) => !process.env.PARTS || process.env.PARTS.split(',').includes(String(n))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return json(200, JSON.parse(bootstrap()))
  if (path === '/api/me') return json(200, { member: null })
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/visit' || path === '/api/events') { for await (const _ of req); return res.writeHead(204).end() }
  if (path === '/api/presence/ticket') return json(404, { error: 'off' })
  if (path === '/api/wallet/claim') { for await (const _ of req); return res.writeHead(401).end() }
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(artist[1]); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  try {
    const file = path.startsWith('/pieces/') ? pieceFile(path) : path.startsWith('/hooks/') ? join(process.env.HOOKS, path.slice(7)) : join(root, path)
    if (!file) throw new Error('not mapped')
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(data)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let passed = true
function check(ok, line) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
const frames = (page, n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function press(page, x, y, x2 = x, y2 = y) {
  await page.mouse.move(x, y); await page.mouse.down(); await frames(page, 2)
  if (x2 !== x || y2 !== y) { await page.mouse.move(x2, y2, { steps: 6 }); await frames(page, 1) }
  await page.mouse.up(); await frames(page, 2); await page.waitForTimeout(300)
}
async function key(page, k) { await page.keyboard.down(k); await frames(page, 2); await page.keyboard.up(k); await frames(page, 2) }
async function shot(page, name) { await page.waitForTimeout(350); await page.screenshot({ path: join(out, name) }) }

async function openDefold(query = '') {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
  page.lines = []
  page.on('pageerror', (e) => page.lines.push('PAGEERROR ' + e))
  page.on('console', (m) => { page.lines.push(m.text().trim()); if (/ERROR:SCRIPT|ERROR:GUI/.test(m.text())) page.errors = (page.errors ?? 0) + 1 })
  await page.goto(`${origin}/${query}`)
  const end = Date.now() + 25000
  while (!page.lines.some((l) => /^TM_STATS/.test(l)) && Date.now() < end) await page.waitForTimeout(100)
  return page
}

// --- Part 1: the settings panel, beside the web's ------------------------------------------------
if (want(1)) {
  const web = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await web.goto('http://localhost:3000/museum', { waitUntil: 'load' })
  await web.waitForTimeout(3500)
  await web.evaluate(() => document.querySelector('.settings-toggle').click())
  await web.waitForTimeout(500)
  await shot(web, 'part1/web-settings.png')
  await web.close()

  const page = await openDefold()
  check(page.lines.some((l) => /^TM_BOOT/.test(l)), `the hall starts: ${page.lines.find((l) => /^TM_BOOT/.test(l)) ?? 'none'}`)
  check(page.lines.some((l) => /^TM_READY/.test(l)), `the ready gate lifts the curtain: ${page.lines.find((l) => /^TM_READY/.test(l)) ?? 'none'}`)
  check(await page.lines.some((l) => /^TM_INTRO walk/.test(l)), 'the opening intro walks in from the front door')
  await shot(page, 'part1/defold-intro.png')
  const introEnd = Date.now() + 8000
  while (!page.lines.some((l) => /^TM_INTRO done/.test(l)) && Date.now() < introEnd) await page.waitForTimeout(100)
  check(page.lines.some((l) => /^TM_INTRO done/.test(l)), 'the intro ends at the entrance')
  check(page.lines.some((l) => /^TM_SWIPE show/.test(l)), 'the swipe hint shows once after the intro')
  await shot(page, 'part1/defold-swipe-hint.png')
  const hintShown = page.lines.length
  await press(page, 300, 500, 100, 500)
  await page.waitForTimeout(300)
  check(page.lines.slice(hintShown).some((l) => /^TM_SWIPE hide/.test(l)), 'the hint goes on the first move')
  await press(page, 358, 32) // the gear
  await shot(page, 'part1/defold-settings.png')
  check(await page.lines.some((l) => /TM_AUDIO play click/.test(l)), 'the gear plays the click sound')
  const before = page.lines.length
  await press(page, 250, 129.5) // the Account row
  await page.waitForTimeout(600)
  check(page.lines.slice(before).some((l) => /^TM_SHEET open account/.test(l)), `the account row opens the sign-in card: ${page.lines.slice(before).find((l) => /^TM_SHEET open/.test(l)) ?? 'none'}`)
  check(page.lines.slice(before).some((l) => /TM_AUDIO play click/.test(l)), 'the account row plays the click sound')
  await key(page, 'Escape')
  await page.waitForTimeout(500)
  // Escape in the panel: reopen it, close it, then the Account row place must do nothing.
  await press(page, 358, 32)
  await key(page, 'Escape')
  const after = page.lines.length
  await press(page, 250, 129.5)
  await page.waitForTimeout(400)
  check(!page.lines.slice(after).some((l) => /^TM_SHEET open/.test(l)), 'Escape closes the settings panel')
  // The volume slider: a drag across the track sets it without an error.
  await press(page, 358, 32)
  await press(page, 206, 330, 353, 330)
  check(!(page.errors > 0), 'the volume slider drags without a script error')
  await shot(page, 'part1/defold-settings-volume.png')
  await page.close()
}

// --- Part 2: the opening curtain, beside the web's HallSkeleton -----------------------------------
if (want(2)) {
  const web = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await web.goto('http://localhost:3000/museum', { waitUntil: 'domcontentloaded' })
  await web.waitForTimeout(180)
  await shot(web, 'part2/web-curtain.png')
  await web.close()
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  page.lines = []
  page.on('console', (m) => page.lines.push(m.text().trim()))
  await page.goto(origin + '/')
  const boot = Date.now() + 15000
  while (!page.lines.some((l) => /^TM_BOOT/.test(l)) && Date.now() < boot) await page.waitForTimeout(50)
  await page.waitForTimeout(250)
  await shot(page, 'part2/defold-curtain.png')
  const end = Date.now() + 10000
  while (!page.lines.some((l) => /^TM_READY/.test(l)) && Date.now() < end) await page.waitForTimeout(100)
  await page.waitForTimeout(1400)
  await shot(page, 'part2/defold-open.png')
  check(page.lines.some((l) => /^TM_READY/.test(l)), 'the curtain opens once the hall is ready')
  await page.close()
}

// --- Part 4: the room passage and one trip at a time (needs a test-hooks build: HOOKS=<bundle>) -------
if (want(4) && process.env.HOOKS) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  page.lines = []
  page.on('console', (m) => page.lines.push(m.text().trim()))
  await page.goto(origin + '/hooks/')
  const end = Date.now() + 25000
  while (!page.lines.some((l) => /^TM_INTRO done/.test(l)) && Date.now() < end) await page.waitForTimeout(100)
  const from = page.lines.length
  // The same trip asked for three times in a row, as repeat taps on a door do.
  for (let i = 0; i < 3; i++) { await page.evaluate(() => { window.__tmRoom = 'atelier' }); await frames(page, 2) }
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(out, 'part4/defold-dip.png') })
  const done = Date.now() + 10000
  while (!page.lines.slice(from).some((l) => /^TM_ROOM enter atelier/.test(l)) && Date.now() < done) await page.waitForTimeout(100)
  await page.waitForTimeout(1500)
  const trips = page.lines.slice(from).filter((l) => /^TM_ROOM (enter|left)/.test(l))
  check(trips.length === 2 && /left hall/.test(trips[0]) && /enter atelier/.test(trips[1]), `one trip for three taps: ${JSON.stringify(trips)}`)
  check(page.lines.slice(from).some((l) => /^TM_PASSAGE on/.test(l)) && page.lines.slice(from).some((l) => /^TM_PASSAGE off/.test(l)), 'the dip covers the change and lifts on arrival')
  await page.close()
}

// --- Part 6: the hall fails to start (debug or test-hooks build: HOOKS=<bundle>) ------------------
if (want(6) && process.env.HOOKS) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  page.lines = []
  page.on('console', (m) => page.lines.push(m.text().trim()))
  await page.goto(origin + '/hooks/?fail=1')
  const end = Date.now() + 20000
  while (!page.lines.some((l) => /^TM_HALL_FAIL/.test(l)) && Date.now() < end) await page.waitForTimeout(100)
  await page.waitForTimeout(500)
  await shot(page, 'part6/defold-fail.png')
  check(page.lines.some((l) => /^TM_HALL_FAIL The hall was asked to fail/.test(l)), 'a hall that cannot start says why')
  check(await page.evaluate(() => document.querySelector('[role=alert]')?.textContent) === 'The hall was asked to fail', 'the reason is a role=alert for screen readers')
  await page.close()
}

// --- Part 7: the landing page, beside the web's --------------------------------------------------
if (want(7)) {
  const web = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await web.goto('http://localhost:3000/', { waitUntil: 'load' })
  await web.addStyleTag({ content: '.landing-walker,.landing-fx,nextjs-portal{visibility:hidden!important}' })
  await web.waitForTimeout(3000)
  await shot(web, 'part7/web-landing.png')
  await web.close()
  const page = await openDefold()
  // Owner QA: the release site root is the landing page, not the hall.
  let wait = Date.now() + 15000
  while (!page.lines.some((l) => /^TM_LANDING open/.test(l)) && Date.now() < wait) await page.waitForTimeout(100)
  check(page.lines.some((l) => /^TM_LANDING open/.test(l)), 'opening the site root shows the landing page first')
  check(new URL(page.url()).pathname === '/', `the release root keeps its / address on the landing (${new URL(page.url()).pathname})`)
  let from = page.lines.length
  await key(page, 'Enter') // Start visit
  wait = Date.now() + 20000
  while (!page.lines.slice(from).some((l) => /^TM_ROOM enter hall/.test(l)) && Date.now() < wait) await page.waitForTimeout(100)
  check(page.lines.slice(from).some((l) => /^TM_LANDING start/.test(l)) && page.lines.slice(from).some((l) => /^TM_ROOM enter hall/.test(l)), 'Start visit on the landing reaches the hall')
  const intro = Date.now() + 8000
  while (!page.lines.some((l) => /^TM_INTRO done/.test(l)) && Date.now() < intro) await page.waitForTimeout(100)
  await press(page, 300, 500, 340, 500) // past the swipe hint
  await page.waitForTimeout(400)
  from = page.lines.length
  await press(page, 185, 529) // the front door
  const open = Date.now() + 6000
  while (!page.lines.slice(from).some((l) => /^TM_LANDING open/.test(l)) && Date.now() < open) await page.waitForTimeout(100)
  check(page.lines.slice(from).some((l) => /^TM_DOOR leave/.test(l)) && page.lines.slice(from).some((l) => /^TM_ROOM enter landing/.test(l)), 'the front door leads to the landing page')
  await page.waitForTimeout(1100) // the otter rests 1.3 s at the edge; shoot before it walks
  await page.screenshot({ path: join(out, 'part7/defold-landing-otter.png') })
  await page.waitForTimeout(6000) // then it has walked off
  await shot(page, 'part7/defold-landing.png')
  from = page.lines.length
  await press(page, 195, 493) // Create your account
  await page.waitForTimeout(900)
  check(page.lines.slice(from).some((l) => /^TM_LANDING account create/.test(l)) && page.lines.slice(from).some((l) => /^TM_SHEET open account/.test(l)), 'Create your account opens the account card')
  await key(page, 'Escape')
  await page.waitForTimeout(800)
  from = page.lines.length
  await press(page, 358, 32) // the gear: no Entrance row here, and no house beside it
  await shot(page, 'part7/defold-landing-settings.png')
  await press(page, 30, 700) // closes it
  await press(page, 195, 438) // Start visit
  const back = Date.now() + 8000
  while (!page.lines.slice(from).some((l) => /^TM_ROOM enter hall/.test(l)) && Date.now() < back) await page.waitForTimeout(100)
  check(page.lines.slice(from).some((l) => /^TM_LANDING start/.test(l)) && page.lines.slice(from).some((l) => /^TM_ROOM enter hall/.test(l)), 'Start visit goes back into the hall')
  const intro2 = Date.now() + 8000
  while (page.lines.slice(from).filter((l) => /^TM_INTRO done/.test(l)).length < 1 && Date.now() < intro2) await page.waitForTimeout(100)
  check(page.lines.slice(from).some((l) => /^TM_INTRO walk/.test(l)), 'back in the hall, the bunny walks in from the front door again')
  from = page.lines.length
  await press(page, 358, 32) // the gear
  await press(page, 250, 222) // the Entrance row
  const ent = Date.now() + 6000
  while (!page.lines.slice(from).some((l) => /^TM_ROOM enter landing/.test(l)) && Date.now() < ent) await page.waitForTimeout(100)
  check(page.lines.slice(from).some((l) => /^TM_ROOM enter landing/.test(l)), 'the settings Entrance row leads to the landing page')
  await page.keyboard.down('Enter'); await frames(page, 2); await page.keyboard.up('Enter')
  const enter = Date.now() + 6000
  from = page.lines.length
  while (!page.lines.slice(from).some((l) => /^TM_ROOM enter hall/.test(l)) && Date.now() < enter) await page.waitForTimeout(100)
  check(page.lines.slice(from).some((l) => /^TM_ROOM enter hall/.test(l)), 'Enter on the landing page goes into the hall')
  check(!(page.errors > 0), 'no script errors on the way')
  await page.close()
}

// --- Part 5: the sideways-phone prompt (html5 only) ----------------------------------------------
if (want(5)) {
  const web = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await web.goto('http://localhost:3000/museum', { waitUntil: 'load' })
  await web.waitForTimeout(2500)
  await shot(web, 'part5/web-sideways.png')
  await web.close()
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  page.lines = []
  page.on('console', (m) => page.lines.push(m.text().trim()))
  await page.goto(origin + '/')
  await page.waitForTimeout(5000)
  await shot(page, 'part5/defold-sideways.png')
  check(!page.lines.some((l) => /ERROR:SCRIPT|ERROR:GUI/.test(l)), 'the sideways build has no script error')
  check(page.lines.includes('TM_TURN on'), 'a sideways phone is asked to turn upright')
  await page.setViewportSize({ width: W, height: H })
  await page.waitForTimeout(800)
  check(page.lines.includes('TM_TURN off'), 'turned upright, the prompt goes')
  await page.close()
}

await browser.close()
server.close()
console.log(passed ? 'ALL OK' : 'FAILURES')
process.exit(passed ? 0 : 1)
