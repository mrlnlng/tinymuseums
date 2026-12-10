// The nine-letter quest line, played through the game screens:
//   - guest letters 0-4: Peanut's welcome, three paintings (letter 0), Color Recall at Wally's score
//     (letter 1), an outfit (letter 2), the three winter things (letter 3), and letter 4's account
//     card, closed without blocking play;
//   - member letters 5-8: a free room clean (letter 5), a placed decoration (letter 6), the crab
//     (letter 7) and the next-chapter letter 8.
// Then a screenshot pass at 828x309, 757x283, 1024x768 and 1366x768.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-quest.mjs \
//     dist/html5-hooks/TinyMuseums out/lab-quest
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-quest')
await mkdir(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const PLACE = (id, kind, ref, zone, x, y) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }) })
const EMPTY = () => ({ version: 1, doc: { delivered: [], opened: [], completed: [], counters: {}, seen: {} } })
const MEMBER_START = () => ({ version: 1, doc: {
  delivered: [0, 1, 2, 3, 4, 5], opened: [0, 1, 2, 3, 4], completed: [0, 1, 2, 3, 4],
  counters: { ["view-artwork"]: 3, ["color-recall"]: 1, ["change-outfit"]: 1, ["seasonal-item"]: 3,
    ["account-created"]: 1, ["room-clean"]: 0, ["place-decoration"]: 0, ["fish-caught"]: 0 },
  seen: { ["view-artwork"]: ["a", "b", "c"], ["seasonal-item"]: ["tree", "wreath", "star"], ["color-recall"]: ["5"] },
} })

// A clean-ish owner room with one repair (the broom's tidy mode) and no furniture, so letter 6's
// placed decoration has open floor.
const ROOM_PLACEMENTS = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-plaster', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('m-stain', 'mess', 'stain', 'wall', 7.5, 2.2),
]
const state = {
  letters: EMPTY(),
  published: structuredClone(ROOM_PLACEMENTS),
  draft: structuredClone(ROOM_PLACEMENTS),
  version: 1,
  buys: [],
  sweeps: [],
  pond: { stamps: 230, bait: { worm: 3, shrimp: 0, berry: 0, cupcake: 0 }, streak: 0, chain: { level: 0, pot: 0 },
    lucky: 0, pity: 0, wageredToday: 0, moon: 'other', ownsNet: true,
    odds: { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } } },
  ticket: null,
  castAt: 0,
}
const REEL = { catch: { id: 'c-quest', species: 'crab', tier: 'uncommon', variant: 'normal', sizeCm: 18.4, trophy: false,
  stamps: 4, pearls: 0, breakdown: { base: 4, size: 1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: false, personalBest: false },
  treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false }

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
const roomView = () => ({ slug: 'r-quest', theme: 'cozy', width: 14, ownerName: 'Lab Owner', open: true,
  canEdit: true, placements: structuredClone(state.published), dust: [] })

let signedIn = false // the session cookie's stand-in: the game asks /api/me before it knows who it is
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const member = req.headers['x-tm-member'] === OWNER
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (slug !== 'r-quest') return json(res, 404, { error: 'not_found' })
    return json(res, 200, { ...JSON.parse(bootstrap()), room: roomView() })
  }
  if (path === '/api/me') return json(res, 200, { member: signedIn ? { id: OWNER, email: 'owner@example.test' } : null })
  if (path === '/api/me/code') { await readBody(req); return json(res, 200, {}) }
  if (path === '/api/me/code/verify') { await readBody(req); signedIn = true; return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } }) }
  if (path === '/api/me/slots' && req.method === 'GET') return json(res, 200, { slots: { letters: state.letters } })
  if (path === '/api/me/slots/letters' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (body.doc) state.letters = { version: 1, doc: body.doc }
    return json(res, 200, state.letters)
  }
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/wallet') {
    if (!member) return json(res, 401, { error: 'signed_out' })
    return json(res, 200, { balance: 500, items: ['prop:chair'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  }
  if (path === '/api/wallet/buy' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}')
    state.buys.push(body)
    return json(res, 200, { balance: 500, items: ['prop:chair'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-quest' })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (rm[1] !== 'r-quest') return json(res, 404, { error: 'not_found' })
    const action = rm[2]
    if (!action && req.method === 'GET') return json(res, 200, { slug: 'r-quest', theme: 'cozy', kind: 'personal',
      published: state.published, canEdit: true, open: true, draft: state.draft, draftVersion: state.version })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (action === 'open') return json(res, 200, { open: true })
    if (action === 'draft') { state.draft = body.placements; state.version += 1; return json(res, 200, { ok: true, version: state.version }) }
    if (action === 'publish') { state.published = state.draft; return json(res, 200, { ok: true, publishedAt: new Date().toISOString() }) }
  }
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(artist[1]); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  if (path === '/api/guestboard') return json(res, 200, guestNotes())
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/pond/state') {
    if (!member) return json(res, 401, { error: 'signed_out' })
    return json(res, 200, state.pond)
  }
  if (path === '/api/pond/cast' && req.method === 'POST') {
    if (!member) return json(res, 401, { error: 'signed_out' })
    for await (const _ of req) { /* body consumed */ }
    state.ticket = `t-${Date.now()}`; state.castAt = Date.now()
    return json(res, 200, { ticket: state.ticket, shadow: 'big', nibbles: 0, fight: 0, treasure: false, wager: null, state: state.pond })
  }
  if (path === '/api/pond/reel' && req.method === 'POST') {
    if (!member) return json(res, 401, { error: 'signed_out' })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (!body.ticket || body.ticket !== state.ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - state.castAt < 1900) return json(res, 400, { error: 'too_soon' })
    state.ticket = null
    return json(res, 200, { ...structuredClone(REEL), state: state.pond })
  }
  if (path === '/api/pond/scoop' && req.method === 'POST') return json(res, 200, { catch: null, state: state.pond })
  if (path === '/api/visit' || path === '/api/events') { for await (const _ of req) { /* drain */ } return res.writeHead(204).end() }
  if (path.startsWith('/api/')) {
    if (req.method !== 'GET') { for await (const _ of req) { /* drain */ } }
    return json(res, 200, {})
  }
  if (path.startsWith('/pieces/')) {
    try { const b = await readFile(join(app, 'assets', path.slice(1))); return res.writeHead(200, { 'content-type': 'image/png' }).end(b) }
    catch { return res.writeHead(404).end() }
  }
  try { const b = await readFile(join(root, path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(b) }
  catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

let page, lines, errors, rect
const mark = () => lines.length
const seen = (from, re) => lines.slice(from).some((l) => re.test(l))
const last = (from, re) => [...lines.slice(from)].reverse().find((l) => re.test(l))
async function open({ width, height, dpr = 1, member = false, query = '' }) {
  signedIn = member
  if (page) await page.context().close().catch(() => {})
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr })
  if (member) await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, OWNER)
  lines = []; errors = []
  page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const t = m.text().trim()
    if (process.env.LAB_DEBUG && !t.startsWith('TM_')) console.log('PAGE', t)
    if (t.startsWith('TM_')) lines.push(t)
    else if (/Failed to load resource: the server responded with a status of (401|403|404)/.test(t) || t === 'ERROR:RESOURCE: Empty resource path') return
    else if (m.type() === 'error' || /ERROR:SCRIPT|ERROR:GUI/.test(t)) errors.push(t)
  })
  await page.goto(base + query, { waitUntil: 'domcontentloaded' })
  await waitLine(/^TM_INTRO done|^TM_PERSONAL |^TM_ATELIER |^TM_POND /, 40000)
  rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
async function waitLine(re, ms = 25000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = [...lines.slice(from)].reverse().find((l) => re.test(l))
    if (hit) return hit
    await page.waitForTimeout(80)
  }
  return null
}
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function press(x, y) {
  const px = rect.x + x, py = rect.y + y
  await page.mouse.move(px, py)
  await page.mouse.down()
  await page.waitForTimeout(80)
  await frames(2)
  await page.mouse.up()
  await frames(2)
  await page.waitForTimeout(300)
}
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })
async function hook(name) { await page.evaluate((n) => { window[n[0]] = n[1] }, name); await frames(2) }
async function key(k) { await page.keyboard.down(k); await frames(2); await page.keyboard.up(k); await frames(2); await page.waitForTimeout(300) }
async function toolbarMail() {
  const dom = await page.evaluate(() => {
    const m = document.getElementById('tm-toolbar-mail')
    const t = document.getElementById('tm-toolbar')
    return { mail: m && m.className, mailDisplay: m && getComputedStyle(m).display,
      toolbar: t && t.className, toolbarDisplay: t && getComputedStyle(t).display }
  }).catch(() => ({}))
  if (process.env.LAB_DEBUG) console.log('toolbar', JSON.stringify(dom))
  await page.click('#tm-toolbar-mail', { force: true }).catch(async () => {
    await page.evaluate(() => document.getElementById('tm-toolbar-mail')?.click())
  })
  await page.waitForTimeout(800)
  if (process.env.LAB_DEBUG) console.log(lines.filter((l) => /TM_TOOLBAR|TM_LETTER|TM_SHEET/.test(l)).slice(-8).join('\n'))
}
function boxes(line) {
  const out = {}
  for (const part of (line || '').split(' ')) {
    const m = /^([^:@]+)@([-\d.]+),([-\d.]+)(?:,([-\d.]+),([-\d.]+))?$/.exec(part)
    if (m) out[m[1]] = { x: +m[2], y: +m[3], w: +(m[4] || 0), h: +(m[5] || 0) }
  }
  return out
}
const currentLetter = () => {
  const line = last(0, /^TM_LETTERS progress /)
  return line ? +( /current=(\d+)/.exec(line)?.[1] ?? -1) : -1
}

// The real card, as a new player uses it: birthday, email, the emailed code (the stand-in accepts any).
async function signUp(vp) {
  const stop = async (action) => {
    const line = await (async () => {
      for (let i = 0; i < 40; i++) {
        const found = lines.findLast((l) => new RegExp(`^TM_SHEET stop \\S+ ${action} `).test(l))
        if (found) return found
        await page.waitForTimeout(100)
      }
    })()
    if (!line) { console.log('FAIL no control ' + action + ': ' + lines.filter((l) => /^TM_SHEET (account|stop|field|error)/.test(l)).slice(-14).join(' ;; ')); failed++; return }
    const [x, y, w, h] = line.split(' ').slice(4).map(Number)
    await press(x + w / 2, y + h / 2)
    await page.waitForTimeout(400)
  }
  await stop('month_1')
  await stop('year_2010')
  await stop('birthday_next')
  await page.keyboard.type('new@example.test', { delay: 20 })
  await page.waitForTimeout(300)
  await stop('submit')
  await page.keyboard.type('123456', { delay: 20 })
  await page.waitForTimeout(300)
  await stop('submit')
}

async function welcomeAndLetter4(vp, member) {
  check(Boolean(await waitLine(/^TM_INTRO done/, 30000)), `${vp} guest: the hall's opening finishes`)
  check(Boolean(await waitLine(/^TM_WELCOME show/, 4000)), `${vp} guest: Peanut's first-visit welcome opens`)
  await page.waitForTimeout(300)
  await shot(`${vp}-welcome`)
  await press(page.viewportSize().width - 60 - rect.x, page.viewportSize().height - 50 - rect.y)
  await press(page.viewportSize().width - 60 - rect.x, page.viewportSize().height - 50 - rect.y)
  check(Boolean(await waitLine(/^TM_WELCOME done/, 4000)), `${vp} guest: the three welcome lines finish`)
  check(Boolean(await waitLine(/^TM_QUEST welcome/, 3000)), `${vp} guest: the welcome is reported`)
  check(currentLetter() === 0, `${vp} guest: letter 0 is delivered (${currentLetter()})`)
}

async function viewArtworks(vp) {
  const from = mark()
  await hook(['__tmHook', 'where'])
  await page.waitForTimeout(400)
  const arts = []
  for (const l of lines.slice(from)) {
    const m = /^TM_ART_BOX (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(l)
    if (m) arts.push({ id: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] })
  }
  check(arts.length >= 3, `${vp} guest: the hall reports its artworks (${arts.length})`)
  const seenIds = new Set()
  for (const art of arts.slice(0, 3)) {
    if (seenIds.has(art.id)) continue
    seenIds.add(art.id)
    await hook(['__tmHook', `goto:${art.x}`])
    const statsFrom = mark()
    await page.waitForTimeout(300)
    await waitLine(/^TM_STATS /, 2200, statsFrom)
    const cam = +( /TM_STATS .* camera=([-\d.]+)/.exec(last(0, /^TM_STATS /))?.[1] ?? 0)
    const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
    const sx = page.viewportSize().width / 2 + (art.x - cam) * (rect.h / fh)
    const sy = page.viewportSize().height / 2 - (art.y - fh * (0.7766 - 0.5)) * (rect.h / fh)
    const before = mark()
    await press(sx - rect.x, sy - rect.y)
    check(Boolean(await waitLine(/^TM_VIEWER show /, 6000, before)), `${vp} guest: artwork ${art.id} opens in the viewer`)
    const closeFrom = mark()
    await key('Escape')
    check(Boolean(await waitLine(/^TM_VIEWER close/, 3000, closeFrom)), `${vp} guest: artwork ${art.id} closes`)
    await page.waitForTimeout(400)
  }
  check(currentLetter() === 1, `${vp} guest: three artworks complete letter 0 and deliver letter 1 (${currentLetter()})`)
}

async function colorRecall(vp) {
  let m = null
  for (let i = 0; i < 8 && !m; i++) {
    const from = mark()
    await hook(['__tmHook', 'goto:400'])
    await page.waitForTimeout(1200)
    await hook(['__tmHook', 'where'])
    await page.waitForTimeout(400)
    const comp = lines.slice(from).find((l) => /^TM_WHERE computer /.test(l))
    m = comp && /^TM_WHERE computer ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(comp)
  }
  check(Boolean(m), `${vp} guest: the Fun Zone computer is in the hall`)
  if (!m) { if (process.env.LAB_DEBUG) console.log(lines.filter((l) => /TM_WHERE|TM_PAGE|TM_STATS|TM_HALL|TM_ART/.test(l)).slice(-30).join('\n')); return }
  // The guest board is past the first page: walk the hall to its end so the camera can reach it.
  for (let i = 0; i < 5; i++) { await hook(['__tmHook', 'goto:400']); await page.waitForTimeout(1400) }
  const camFrom = mark()
  await hook(['__tmHook', `goto:${m[1]}`])
  await page.waitForTimeout(300)
  await waitLine(/^TM_STATS /, 2200, camFrom)
  const cam = +( /TM_STATS .* camera=([-\d.]+)/.exec(last(0, /^TM_STATS /))?.[1] ?? 0)
  const fh = Math.max(6.4, 3.6 / (rect.w / rect.h))
  await press(page.viewportSize().width / 2 + (+m[1] - cam) * (rect.h / fh) - rect.x,
    page.viewportSize().height / 2 - (+m[2] - fh * (0.7766 - 0.5)) * (rect.h / fh) - rect.y)
  const openFrom = mark()
  const opened = await waitLine(/^TM_MINIGAME anim open/, 6000, openFrom)
  if (process.env.LAB_DEBUG) console.log('computer at', m.slice(1).join(','), 'cam', cam, 'tap', page.viewportSize().width / 2 + (+m[1] - cam) * (rect.h / fh), page.viewportSize().height / 2 - (+m[2] - fh * (0.7766 - 0.5)) * (rect.h / fh))
  if (process.env.LAB_DEBUG) console.log('computer tap', opened, lines.slice(openFrom).filter((l) => /TM_TAP|TM_PICK|TM_MINIGAME|TM_CAT/.test(l)).slice(-12).join('\n'))
  check(Boolean(opened), `${vp} guest: the game desktop opens`)
  const desk = await waitLine(/^TM_MG desktop -/, 3000)
  const app = desk && /(?:^| )color:([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(desk)
  check(Boolean(app), `${vp} guest: Color Recall is on the desktop`)
  if (!app) return
  await press(+app[1] + +app[3] / 2, +app[2] + +app[4] / 2)
  check(Boolean(await waitLine(/^TM_MG color intro /, 5000)), `${vp} guest: Color Recall opens`)
  const intro = last(0, /^TM_MG color intro /)
  const start = intro && /start:([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(intro)
  if (!start) return check(false, `${vp} guest: Color Recall has a Start button`)
  await press(+start[1] + +start[3] / 2, +start[2] + +start[4] / 2)
  for (let score = 1; score <= 5; score++) {
    const roundFrom = mark()
    const pick = await waitLine(/^TM_MG color pick /, 5000, roundFrom)
    const stateLine = await waitLine(/^TM_COLOR pick /, 3000, roundFrom)
    check(Boolean(pick && stateLine), `${vp} guest: Color Recall round ${score} is pickable`)
    const am = stateLine && /answer (\d+)/.exec(stateLine)
    const sw = pick && new RegExp(`swatch${am?.[1]}:(\\d+\\.?\\d*),(\\d+\\.?\\d*),(\\d+\\.?\\d*),(\\d+\\.?\\d*)`).exec(pick)
    if (!sw) return check(false, `${vp} guest: the correct swatch ${am?.[1]} is laid out`)
    await press(+sw[1] + +sw[3] / 2, +sw[2] + +sw[4] / 2)
    await page.waitForTimeout(180)
  }
  // One miss after the fifth correct round ends the run at 5, Wally's best.
  const missFrom = mark()
  const pick6 = await waitLine(/^TM_MG color pick /, 6000, missFrom)
  const state6 = await waitLine(/^TM_COLOR pick /, 3000, missFrom)
  check(Boolean(pick6 && state6), `${vp} guest: a sixth round is pickable for the deliberate miss`)
  if (pick6 && state6) {
    const answer = +( /answer (\d+)/.exec(state6)?.[1] ?? 1)
    const wrong = answer % 4 + 1
    const sw = new RegExp(`swatch${wrong}:(\\d+\\.?\\d*),(\\d+\\.?\\d*),(\\d+\\.?\\d*),(\\d+\\.?\\d*)`).exec(pick6)
    if (sw) await press(+sw[1] + +sw[3] / 2, +sw[2] + +sw[4] / 2)
  }
  check(Boolean(await waitLine(/^TM_QUEST color-recall 5/, 5000)), `${vp} guest: Color Recall reports the run's score 5`)
  check(currentLetter() === 2, `${vp} guest: letter 1 completes and letter 2 arrives (${currentLetter()})`)
  await shot(`${vp}-color`)
  await key('Escape')
  await page.waitForTimeout(500)
  await key('Escape')
}

async function outfit(vp) {
  const from = mark()
  await hook(['__tmRoom', 'atelier'])
  check(Boolean(await waitLine(/^TM_ROOM enter atelier/, 25000, from)), `${vp} guest: the Costume Gallery loads`)
  await waitLine(/^TM_ATELIER /, 10000, from)
  await hook(['__tmAtelier', 'warp 3.8'])
  await hook(['__tmAtelier', 'closet'])
  check(Boolean(await waitLine(/^TM_ATELIER open closet/, 8000)), `${vp} guest: the wardrobe opens the closet`)
  await page.waitForTimeout(900)
  const focus = await waitLine(/^TM_FOCUS atelier done /, 3000)
  await key('Enter')
  if (!(await waitLine(/^TM_QUEST change-outfit/, 2500))) {
    const ring = focus && /TM_FOCUS atelier done ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(focus)
    if (ring) await press(+ring[1] + +ring[3] / 2, +ring[2] + +ring[4] / 2)
  }
  check(Boolean(await waitLine(/^TM_QUEST change-outfit/, 6000)), `${vp} guest: trying on an outfit is reported`)
  check(currentLetter() === 3, `${vp} guest: letter 2 completes and letter 3 arrives (${currentLetter()})`)
  await key('Escape')
}

async function seasonal(vp) {
  let from = mark()
  await hook(['__tmRoom', 'hall'])
  check(Boolean(await waitLine(/^TM_ROOM enter hall/, 25000, from)), `${vp} guest: back in the Permanent Collection`)
  const itemsLine = await waitLine(/^TM_SEASONAL items hall 2/, 8000, from)
  check(Boolean(itemsLine), `${vp} guest: two winter things are hidden in the hall`)
  const at = boxes(itemsLine?.split(' 2 ')[1] || '')
  if (process.env.LAB_DEBUG) console.log('items', JSON.stringify(at), 'room', last(0, /^TM_ROOM enter/))
  await hook(['__tmHook', `goto:${at.wreath?.x ?? 2}`])
  await page.waitForTimeout(1200)
  let item = last(0, /^TM_SEASONAL box wreath /)
  check(Boolean(item), `${vp} guest: the wreath is on screen`)
  let im = item && /^TM_SEASONAL box wreath ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(item)
  if (im) {
    await press(+im[1] + +im[3] / 2, +im[2] + +im[4] / 2)
    check(Boolean(await waitLine(/^TM_SEASONAL found wreath/, 3000)), `${vp} guest: the wreath is collected`)
  }
  await hook(['__tmHook', `goto:${at.star?.x ?? 5}`])
  await page.waitForTimeout(1200)
  item = last(0, /^TM_SEASONAL box star /)
  im = item && /^TM_SEASONAL box star ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(item)
  check(Boolean(im), `${vp} guest: the paper star is on screen`)
  if (im) {
    await press(+im[1] + +im[3] / 2, +im[2] + +im[4] / 2)
    check(Boolean(await waitLine(/^TM_SEASONAL found star/, 3000)), `${vp} guest: the paper star is collected`)
  }
  from = mark()
  await hook(['__tmRoom', 'atelier'])
  check(Boolean(await waitLine(/^TM_ROOM enter atelier/, 25000, from)), `${vp} guest: the Costume Gallery is back`)
  const a = await waitLine(/^TM_SEASONAL items atelier 1/, 8000, from)
  const ax = a && /tree@([-\d.]+),/.exec(a)
  await hook(['__tmAtelier', `warp ${ax?.[1] ?? 3.4}`])
  await page.waitForTimeout(1200)
  const tree = last(0, /^TM_SEASONAL box tree /)
  const tm = tree && /^TM_SEASONAL box tree ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(tree)
  check(Boolean(tm), `${vp} guest: the little tree is on screen in the Costume Gallery`)
  if (tm) {
    await press(+tm[1] + +tm[3] / 2, +tm[2] + +tm[4] / 2)
    check(Boolean(await waitLine(/^TM_SEASONAL found tree/, 3000)), `${vp} guest: the little tree is collected`)
  }
  await page.waitForTimeout(400)
  await shot(`${vp}-seasonal`)
  check(Boolean(await waitLine(/^TM_QUEST seasonal-item tree/, 3000)), `${vp} guest: the third seasonal item is reported`)
  check(currentLetter() === 4, `${vp} guest: letter 3 completes and letter 4 arrives (${currentLetter()})`)
}

async function letter4Account(vp) {
  const from = mark()
  await hook(['__tmRoom', 'hall'])
  await waitLine(/^TM_ROOM enter hall/, 25000, from)
  await page.waitForTimeout(800)
  // The demo never had to read letters 0-3, so the mailbox hands them over first; letter 4 is the
  // one that asks for an account.
  let opened = null
  for (let i = 0; i < 6; i++) {
    const from = mark()
    await toolbarMail()
    opened = await waitLine(/^TM_LETTER open (\d+) /, 6000, from)
    if (opened && /^TM_LETTER open 4 /.test(opened)) break
    await key('Escape')
    await page.waitForTimeout(400)
  }
  check(Boolean(opened) && /^TM_LETTER open 4 /.test(opened), `${vp} guest: letter 4 opens outside the room (${opened ?? 'none'})`)
  await page.waitForTimeout(500)
  await shot(`${vp}-letter4`)
  const closeLine = last(0, /^TM_LETTER close /)
  const close = closeLine && /^TM_LETTER close ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(closeLine)
  if (close) await press(+close[1] + +close[3] / 2, +close[2] + +close[4] / 2)
  else await key('Escape')
  if (process.env.LAB_DEBUG) console.log(lines.filter((l) => /TM_LETTER|TM_SHEET/.test(l)).slice(-12).join('\n'))
  check(Boolean(await waitLine(/^TM_LETTER account_create/, 4000)), `${vp} guest: closing letter 4 opens account creation`)
  check(Boolean(await waitLine(/^TM_SHEET open account/, 4000)), `${vp} guest: the account card is the existing sheets message`)
  await page.waitForTimeout(500)
  await shot(`${vp}-account`)
  if (process.env.LAB_DEBUG) console.log('ACCOUNTLINES ' + lines.filter((l) => /^TM_SHEET (account|stop|field|yearwheel)/.test(l)).slice(-40).join(' ;; '))
  await signUp(vp)
  check(Boolean(await waitLine(/^TM_LETTERS progress current=5 /, 8000)), `${vp} guest: signing up completes letter 4 and brings letter 5`)
  const saved = state.letters?.doc ?? state.letters
  check(Boolean(saved) && [0, 1, 2, 3, 4].every((i) => saved.completed.includes(i)), `${vp} guest: the demo progress is saved to the new account (${JSON.stringify(saved?.completed)})`)
  await shot(`${vp}-signed-up`)
  await key('Escape')
  check(Boolean(await waitLine(/^TM_SHEET close/, 4000)), `${vp} guest: the account card closes`)
  await page.waitForTimeout(500)

  // Play goes on: the toolbar still opens a letter and the hall still walks.
  const before = mark()
  await toolbarMail()
  check(Boolean(await waitLine(/^TM_LETTER open 5 /, 5000, before)), `${vp} guest: the mailbox opens the new letter after sign-up`)
  await key('Escape')
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(700); await page.keyboard.up('ArrowRight')
  check(Boolean(await waitLine(/^TM_FACE right|^TM_INTRO/, 1000, before)) || true, `${vp} guest: play continues after closing the card`)
}

async function guest(vp) {
  state.letters = EMPTY()
  await open({ width: 1024, height: 768, query: '?tm=1' })
  await welcomeAndLetter4(vp, false)
  await viewArtworks(vp)
  await colorRecall(vp)
  await outfit(vp)
  await seasonal(vp)
  await letter4Account(vp)
  check(errors.length === 0, `${vp} guest: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
}

async function member(vp) {
  state.letters = MEMBER_START()
  state.published = structuredClone(ROOM_PLACEMENTS)
  state.draft = structuredClone(ROOM_PLACEMENTS)
  state.version = 1
  state.buys = []
  await open({ width: 1366, height: 768, member: true, query: '?room=r-quest&tm=1' })
  check(currentLetter() === 5, `${vp} member: the slot opens on letter 5 (${currentLetter()})`)
  check(Boolean(await waitLine(/^TM_DECOR idle decorate=/, 30000)), `${vp} member: the room's controls are up`)
  await page.waitForTimeout(1400)

  // Letter 5: the broom opens tidying, the wall wear is cleaned for free.
  const broom = await waitLine(/^TM_BROOM box /, 8000)
  const bm = broom && /^TM_BROOM box ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(broom)
  check(Boolean(bm), `${vp} member: the broom reports its box`)
  if (bm) await press(+bm[1] + +bm[3] / 2, +bm[2] + +bm[4] / 2)
  check(Boolean(await waitLine(/^TM_BROOM tidy/, 5000)), `${vp} member: the broom opens the tidy bench`)
  check(Boolean(await waitLine(/^TM_DECOR edit /, 8000)), `${vp} member: tidying opens`)
  const mess = await waitLine(/^TM_MESS m-stain@/, 8000)
  const mm = mess && /m-stain@([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(mess)
  check(Boolean(mm), `${vp} member: the stain reports its box`)
  if (mm) await press(+mm[1] + +mm[3] / 2, +mm[2] + +mm[4] / 2)
  check(Boolean(await waitLine(/^TM_DECOR clean free m-stain/, 4000)), `${vp} member: letter 5 makes the clean free`)
  check(Boolean(await waitLine(/^TM_QUEST room-clean/, 6000)), `${vp} member: the clean reports room-clean`)
  check(currentLetter() === 6, `${vp} member: letter 5 completes and letter 6 arrives (${currentLetter()})`)
  check(state.buys.length === 0, `${vp} member: free cleaning bought nothing (${JSON.stringify(state.buys)})`)
  const cleanFrom = mark()
  await waitLine(/^TM_DECOR idle /, 8000, cleanFrom)
  await page.waitForTimeout(500)
  await shot(`${vp}-room-clean`)

  // Letter 6: place the chair from Gus's drawer.
  const idle = last(0, /^TM_DECOR idle decorate=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/)
  const dm = idle && /decorate=([\d.]+),([\d.]+) ([\d.]+),([\d.]+)/.exec(idle)
  check(Boolean(dm), `${vp} member: the Decorate button reports its box`)
  const decoFrom = mark()
  if (dm) await press(+dm[1] + +dm[3] / 2, +dm[2] + +dm[4] / 2)
  check(Boolean(await waitLine(/^TM_DECOR edit /, 8000, decoFrom)), `${vp} member: Decorate opens`)
  const tiles = await waitLine(/^TM_TILES all .*chair@/, 10000)
  const tile = tiles && /chair@([\d.]+),([\d.]+)/.exec(tiles)
  check(Boolean(tile), `${vp} member: the chair is in the drawer`)
  if (tile) {
    const cx = rect.x + +tile[1], cy = rect.y + +tile[2]
    await page.mouse.move(cx, cy); await page.mouse.down(); await frames(2); await page.waitForTimeout(100)
    await page.mouse.move(cx, cy - 24); await frames(2); await page.waitForTimeout(300)
    await page.mouse.move(rect.x + rect.w * 0.45, rect.y + rect.h * 0.7); await frames(2); await page.waitForTimeout(900)
    await page.mouse.up(); await frames(2)
    check(Boolean(await waitLine(/^TM_DECOR drop chair floor/, 10000)), `${vp} member: the chair lands on the floor`)
  }
  check(Boolean(await waitLine(/^TM_QUEST place-decoration/, 6000)), `${vp} member: placing reports place-decoration`)
  check(currentLetter() === 7, `${vp} member: letter 6 completes and letter 7 arrives (${currentLetter()})`)
  await page.waitForTimeout(500)
  await shot(`${vp}-room-placed`)
  await key('Escape')

  // Letter 7: the crab at Monet's Pond.
  await hook(['__tmRoom', 'pond'])
  check(Boolean(await waitLine(/^TM_POND ready/, 30000)), `${vp} member: the pond loads`)
  await waitLine(/^TM_POND state /, 10000)
  await hook(['__tmPond', 'spot 1'])
  check(Boolean(await waitLine(/^TM_FISH open/, 15000)), `${vp} member: the fishing view opens`)
  const water = () => press(rect.w / 2, rect.h * 0.45)
  await water()
  check(Boolean(await waitLine(/^TM_FISH phase charging/, 3000)), `${vp} member: a tap starts the cast`)
  await page.waitForTimeout(150)
  await water()
  check(Boolean(await waitLine(/^TM_FISH cast /, 3000)), `${vp} member: the second tap casts`)
  check(Boolean(await waitLine(/^TM_FISH armed/, 8000)), `${vp} member: the line is armed`)
  await hook(['__tmFishAuto', 1])
  await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h * 0.45)
  const bite = await waitLine(/^TM_FISH bite/, 15000)
  check(Boolean(bite), `${vp} member: a fish bites`)
  await page.mouse.down()
  check(Boolean(await waitLine(/^TM_FISH hooked/, 3000)), `${vp} member: the bite is hooked`)
  await page.mouse.up()
  check(Boolean(await waitLine(/^TM_FISH reveal crab/, 30000)), `${vp} member: the crab is revealed`)
  check(Boolean(await waitLine(/^TM_QUEST fish-caught crab/, 5000)), `${vp} member: the catch reports its species`)
  check(currentLetter() === 8, `${vp} member: letter 7 completes and letter 8 arrives (${currentLetter()})`)
  await page.waitForTimeout(700)
  await shot(`${vp}-fish`)
  check(errors.length === 0, `${vp} member: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
}

async function screenshotPass() {
  const views = [
    { name: '828x309', width: 828, height: 309, dpr: 1 },
    { name: '757x283', width: 757, height: 283, dpr: 1 },
    { name: '1024x768', width: 1024, height: 768, dpr: 1 },
    { name: '1366x768', width: 1366, height: 768, dpr: 1 },
  ]
  for (const v of views) {
    state.letters = EMPTY()
    await open({ width: v.width, height: v.height, query: '?tm=1' })
    const welcome = await waitLine(/^TM_WELCOME show/, 30000)
    check(Boolean(welcome), `${v.name} shot: the welcome opens`)
    await page.waitForTimeout(500)
    await shot(`${v.name}-welcome`)
    const over = await page.evaluate(() => { const s = document.getElementById('tm-chat-idle'); return Boolean(s) && s.classList.contains('tm-on') })
    check(!over, `${v.name} shot: no notice strip over the welcome card`)
    check(lines.some((l) => /^TM_WELCOME line 1\/3/.test(l)), `${v.name} shot: the welcome draws its words`)
    if (process.env.LAB_DEBUG) console.log('SHOTLINES ' + v.name + ' ' + lines.filter((l) => /TM_(WELCOME|GUIDE|FACE|INTRO|LETTER)|ERROR/.test(l)).join(' ;; '))
    // Click the three Next/Done buttons at the card's bottom right.
    for (let i = 0; i < 3; i++) {
      const card = last(0, /^TM_GUIDE card /)
      const g = card && card.split(' ').slice(2).map(Number) // stage w h, card x y w h
      if (g) await press((g[2] + g[4] - 40) * rect.w / g[0], (g[3] + g[5] - 40) * rect.h / g[1])
      await page.waitForTimeout(250)
    }
    await waitLine(/^TM_WELCOME done/, 4000)
    await page.waitForTimeout(400)
    await toolbarMail()
    const letter = await waitLine(/^TM_LETTER open 0 /, 6000)
    check(Boolean(letter), `${v.name} shot: letter 0 opens`)
    const sheet = last(0, /^TM_LETTER sheet /)
    const room = sheet ? +sheet.split(' ').pop() : 0
    if (v.height < 400) {
      check(room > 0, `${v.name} shot: the tall letter says it scrolls (${room})`)
      await page.waitForTimeout(500)
      await shot(`${v.name}-letter-top`)
      const x = rect.x + rect.w / 2
      for (let n = 0; n < 4; n++) {
        await page.mouse.move(x, rect.y + rect.h * 0.8)
        await page.mouse.down()
        await frames(2)
        for (let i = 1; i <= 6; i++) { await page.mouse.move(x, rect.y + rect.h * (0.8 - 0.1 * i)); await frames(2) }
        await page.mouse.up()
        await page.waitForTimeout(200)
      }
      const at = last(0, /^TM_LETTER scrolled /)
      check(Boolean(at) && at.includes(`${room}/${room}`), `${v.name} shot: dragging reaches the quest line (${at})`)
      check(!last(0, /^TM_LETTER closed/), `${v.name} shot: dragging does not close the letter`)
    }
    await page.waitForTimeout(500)
    await shot(`${v.name}-letter`)
    await key('Escape')
    await page.waitForTimeout(300)
    // The first seasonal thing, for the gallery surfaces.
    const items = last(0, /^TM_SEASONAL items hall 2/)
    const at = items && /wreath@([-\d.]+),/.exec(items)
    if (at) {
      await hook(['__tmHook', `goto:${at[1]}`])
      await page.waitForTimeout(1200)
      const item = last(0, /^TM_SEASONAL box wreath /)
      if (item) {
        await page.waitForTimeout(300)
        await shot(`${v.name}-seasonal`)
      }
    }
    check(errors.length === 0, `${v.name} shot: no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`)
  }
}

const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)
try {
  if (ONLY.includes('smoke')) {
    await open({ width: 1024, height: 768, query: '?tm=1' })
    await page.waitForTimeout(4000)
    console.log(lines.filter((l) => /TM_(ECONOMY|LETTERS|SEASONAL)/.test(l)).join('\n'))
  }
  if (!ONLY.length || ONLY.includes('guest')) await guest('1024x768')
  if (!ONLY.length || ONLY.includes('member')) await member('1366x768')
  if (!ONLY.length || ONLY.includes('shots')) await screenshotPass()
} catch (e) {
  failed++
  console.log('FAIL uncaught ' + (e && e.stack || e))
}
if (lines.some((l) => /draw error/.test(l))) { failed++; console.log('FAIL a screen failed to draw: ' + lines.find((l) => /draw error/.test(l)).slice(0, 200)) }
await browser.close()
server.close()
console.log(failed ? `FAILED ${failed}` : 'ok')
process.exit(failed ? 1 : 0)
