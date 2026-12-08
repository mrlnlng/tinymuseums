// Wade's pond trade lab: a member lands a fish (bucket +1, no stamps), talks to Wade, trades a boot
// (+8), sees the 409 line, trades the old tire (tire swing owned), empties the bucket (Wade's no-worries
// line), and checks the tire swing reaches the room Decorate drawer. Only Wade and Marlow are at the pond.
// Usage: node scripts/lab-wade-trade.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/wade-trade-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-wade-trade')
mkdirSync(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const prices = { 'star-snapper': 1, crab: 1, puffer: 1, blobfish: 4, boot: 8, 'tin-can': 5, 'old-tire': 15 }
let stamps = 40, bucket = { boot: 1, 'tin-can': 1, 'old-tire': 1 }, ownsTire = false, force409 = false
let ticket = null, castAt = 0, caught = 0
const junkOf = (b) => Object.fromEntries(Object.entries(b).filter(([id]) => ['boot', 'tin-can', 'old-tire'].includes(id)))
const pondState = () => ({ stamps, bait: { worm: 0 }, bucket: { ...bucket }, junk: junkOf(bucket), prices,
  streak: 0, chain: { level: 0, pot: 0 }, lucky: 0, pity: 0, wageredToday: 0, ownsNet: false, moon: 'other',
  odds: { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } } })

const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
const room = { view: structuredClone(fixture.closet), draft: structuredClone(fixture.closet.placements), version: 1 }

async function api(req, res, path, query) {
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots' && req.method === 'GET') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/wallet') return json(res, 200, { balance: stamps, items: ownsTire ? ['prop:tire-swing'] : [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-closet' })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/guestboard') return json(res, 200, { pins: [] })
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    const action = rm[2]
    if (!action && req.method === 'GET') return json(res, 200, { slug: 'r-closet', theme: 'cozy', kind: 'personal',
      published: room.view.placements, canEdit: true, open: true, draft: room.draft, draftVersion: room.version })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (action === 'draft') { room.draft = body.placements; room.version += 1; return json(res, 200, { ok: true, version: room.version }) }
    if (action === 'publish') { room.view.placements = structuredClone(room.draft); return json(res, 200, { ok: true, publishedAt: new Date().toISOString() }) }
    if (action === 'open') return json(res, 200, { open: true })
  }
  if (path === '/api/pond/state') return json(res, 200, pondState())
  if (path === '/api/pond/special') return json(res, 200, { day: '2026-12-08', species: 'crab', variant: 'golden', stamps: 10 })
  if (path === '/api/pond/feed') return json(res, 200, { catches: [] })
  if (path === '/api/pond/leaderboard') return json(res, 200, { rows: [] })
  if (path === '/api/pond/bounties') return json(res, 200, { day: '2026-12-08', bounties: [] })
  if (path === '/api/pond/dex') return json(res, 200, { entries: {} })
  if (path === '/api/pond/bait') { const b = JSON.parse((await readBody(req)) || '{}'); const pack = b.bait === 'cupcake' ? 3 : 5; return json(res, 200, { state: { ...pondState(), bait: { ...pondState().bait, [b.bait]: pack } } }) }
  if (path === '/api/pond/net') return json(res, 200, { state: { ...pondState(), ownsNet: true } })
  if (path === '/api/pond/cast' && req.method === 'POST') {
    ticket = `t-${Date.now()}`; castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: pondState() })
  }
  if (path === '/api/pond/reel' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}')
    if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
    ticket = null
    if (!body.landed) return json(res, 200, { lost: true, state: pondState() })
    bucket.crab = (bucket.crab || 0) + 1
    caught++
    return json(res, 200, { catch: { id: `c-${caught}`, species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4,
      trophy: false, stamps: 8, tradePrice: 1, breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true,
      isNewVariant: true, personalBest: true }, treasure: null, special: null, keepsake: null, wagerWon: null, chainPaid: null,
      trophyCollected: false, state: pondState() })
  }
  if (path === '/api/pond/trade' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}')
    const item = body.item
    const held = bucket[item] || 0
    if (!prices[item]) return json(res, 400, { error: 'unknown_item' })
    if (held <= 0) return json(res, 409, { error: 'no_item' })
    if (force409) return json(res, 409, { error: 'no_item' })
    const count = Math.min(held, body.count || 1)
    bucket[item] = held - count
    if (bucket[item] <= 0) delete bucket[item]
    let granted = null, paid = prices[item] * count
    if (item === 'old-tire' && !ownsTire) { ownsTire = true; granted = 'prop:tire-swing'; paid = 0 }
    stamps += paid
    return json(res, 200, { stamps, balance: stamps, bucket: { ...bucket }, junk: junkOf(bucket), item: granted,
      sold: { item, count, price: prices[item], stamps: paid }, state: pondState() })
  }
  if (path.startsWith('/api/')) return json(res, 404, { error: 'not_found' })
  return false
}

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = new URL(req.url, 'http://x').searchParams
  if (path === '/api/bootstrap') {
    if (query.get('room')) return json(res, 200, { v: 1, doors: [], room: { ...room.view, placements: room.draft, open: true, canEdit: true } })
    return json(res, 200, bootstrap())
  }
  if (path === '/api/hall') return json(res, 200, hallPage(req.url))
  if (path.startsWith('/api/')) {
    const answered = await api(req, res, path, query)
    if (answered !== false) return answered
  }
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (file) return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  try {
    const file = join(root, path)
    if (existsSync(file)) return res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch {}
  res.writeHead(404).end()
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
const VIEWS = { '1366x768': { width: 1366, height: 768 }, '390x844': { width: 390, height: 844 } }

for (const [vp, size] of Object.entries(VIEWS)) {
  bucket = { boot: 1, 'tin-can': 1, 'old-tire': 1 }; ownsTire = false; stamps = 40; caught = 0; force409 = false; ticket = null; room.draft = structuredClone(room.view.placements); room.version = 1
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 })
  await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, OWNER)
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => lines.push('PAGEERR ' + e.message))
  let frame = { x: 0, y: 0 }
  const waitLine = async (test, ms = 20000) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test instanceof RegExp ? test.test(l) : test(l)))
      if (hit || Date.now() > end) return hit
      await page.waitForTimeout(80)
    }
  }
  const waitAfter = async (from, test, ms = 12000) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.slice(from).find((l) => (typeof test === 'string' ? l.startsWith(test) : test.test(l)))
      if (hit || Date.now() > end) return hit
      await page.waitForTimeout(80)
    }
  }
  const lastLine = (re) => { for (let i = lines.length - 1; i >= 0; i--) if (re.test(lines[i])) return lines[i]; return '' }
  const rectOf = (line) => { const m = line.match(/-?\d+\.\d+/g)?.map(Number); return m && { x: m[0], y: m[1], w: m[2], h: m[3] } }
  const tapCanvas = async (x, y, hold = 120) => { await page.mouse.move(frame.x + x, frame.y + y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(450) }
  const tapTalkBox = async () => {
    const box = rectOf(lastLine(/^TM_TALK box /).replace(/^TM_TALK box /, ''))
    if (box) await tapCanvas(box.x + box.w / 2, box.y + box.h - 14)
  }
  const tapFace = async () => {
    for (let i = 0; i < 5; i++) {
      lines.length = 0
      await waitLine(/^TM_NPC face moss /, 12000)
      const face = rectOf(lastLine(/^TM_NPC face moss /).replace(/^TM_NPC face moss /, ''))
      if (!face) continue
      await tapCanvas(face.x, face.y)
      if (await waitLine('TM_TALK open moss', 2500)) return true
    }
    return false
  }
  const talkOpen = () => {
    let open = -1, closed = -1
    lines.forEach((l, i) => { if (l.startsWith('TM_TALK open moss')) open = i; if (l === 'TM_TALK closed') closed = i })
    return open > closed
  }
  const closeTalk = async () => {
    for (let i = 0; i < 3 && talkOpen(); i++) { await tapTalkBox(); await page.waitForTimeout(400) }
  }
  const nearWade = async () => {
    if (size.width >= 600) return
    for (const x of [1.2, 3.55, 5.92, 8.05, 2.0, 4.5, 7.0, 9.0]) {
      lines.length = 0
      await page.evaluate((v) => { window.__tmPond = `place ${v},0` }, x)
      await page.waitForTimeout(1200)
      lines.length = 0
      await page.waitForTimeout(900)
      if (await waitLine(/^TM_NPC face moss /, 2500)) return
    }
  }
  const tapChoice = async (label) => {
    const end = Date.now() + 8000
    while (Date.now() < end) {
      const line = lastLine(new RegExp(`^TM_TALK choice \\d+ [\\d.]+ [\\d.]+ [\\d.]+ [\\d.]+ ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
      if (line) { const r = rectOf(line.replace(/^TM_TALK choice \d+ /, '')); await tapCanvas(r.x + r.w / 2, r.y + r.h / 2); return line }
      await page.waitForTimeout(100)
    }
    return ''
  }
  const panelRect = (id, data = '-') => {
    const re = new RegExp('^TM_PANEL rect ' + id + ' ' + data.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ')
    return rectOf(lastLine(re).replace(/^TM_PANEL rect \S+ \S+ /, ''))
  }
  const shot = (name) => page.screenshot({ path: join(out, `${vp}-${name}.png`) })
  const hitPanel = async (id, data) => { const r = panelRect(id, data); if (!r) return false; await tapCanvas(r.x + r.w / 2, r.y + r.h / 2); return true }

  await page.goto(`${base}?tm=1`)
  await waitLine('TM_ROOM enter hall', 40000)
  frame = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(Boolean(await waitLine('TM_POND ready', 40000)), `${vp}: the pond starts`)
  await page.waitForTimeout(1800)
  const marlowSeen = lines.some((l) => l.startsWith('TM_POND marlow ready'))
  await nearWade()
  lines.length = 0
  await waitLine(/^TM_NPC face moss /, 20000)
  const faces = lines.filter((l) => l.startsWith('TM_NPC face ')).map((l) => l.split(' ')[2])
  check(faces.length > 0 && faces.every((id) => id === 'moss'), `${vp}: only Wade is in the pond NPC layer (${[...new Set(faces)].join(',')})`)
  check(marlowSeen, `${vp}: Marlow is still at the bait stall`)
  await shot('pond')
  check(await tapFace(), `${vp}: Wade's talk card opens`)
  await shot('wade-talk')

  // [Fish] shows his line, then the tap starts the minigame the pond's own entry uses.
  check(Boolean(await tapChoice('Fish')), `${vp}: [Fish] is a pill`)
  await page.waitForTimeout(300)
  await shot('wade-fish-line')
  await tapTalkBox()

  // Fish: land one catch; the server keeps the fish and does not pay stamps.
  const beforeStamps = stamps
  check(Boolean(await waitLine('TM_POND start_fishing', 5000)), `${vp}: [Fish] asks the pond to start fishing`)
  check(Boolean(await waitLine('TM_FISH open', 30000)), `${vp}: the fishing view opens`)
  await page.waitForTimeout(600)
  await tapCanvas(size.width / 2, size.height * 0.42)
  await waitLine('TM_FISH phase charging', 5000)
  await tapCanvas(size.width / 2, size.height * 0.42)
  check(Boolean(await waitLine('TM_FISH armed', 8000)), `${vp}: the line is armed`)
  await page.evaluate(() => { window.__tmFishAuto = 1 })
  const bite = await waitLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 16000)
  if (bite === 'TM_FISH bite') { await page.mouse.move(frame.x + size.width / 2, frame.y + size.height * 0.42); await page.mouse.down() }
  await waitLine('TM_FISH hooked', 4000)
  await page.mouse.up()
  check(Boolean(await waitLine(/^TM_FISH reveal /, 40000)), `${vp}: the fish is revealed`)
  await page.evaluate(() => { window.__tmFishAuto = 0 })
  await page.waitForTimeout(700)
  await shot('fish-reveal')
  check(stamps === beforeStamps, `${vp}: landing pays no stamps (${beforeStamps} -> ${stamps})`)
  check(bucket.crab === 1, `${vp}: the fish went into the bucket (${JSON.stringify(bucket)})`)
  await tapCanvas(size.width / 2, size.height * 0.42)
  if (!(await waitLine('TM_FISH kept 1', 700))) await tapCanvas(size.width / 2, size.height * 0.42)
  await waitLine('TM_FISH kept 1', 3000)
  await page.evaluate(() => { window.__tmFishClose = '1' })
  if (!(await waitLine('TM_FISH closed', 6000))) { await page.keyboard.press('Escape'); await waitLine('TM_FISH closed', 5000) }
  check(Boolean(await waitLine('TM_POND fishing closed', 8000)), `${vp}: the fishing view closes`)

  // Talk to Wade again, trade the boot, see the 409, then the tire.
  await page.waitForTimeout(1000)
  await nearWade()
  const afterFishTalk = await tapFace()
  if (!afterFishTalk) { await shot('talk-fail'); console.log('DBG no talk after fish', lines.slice(-30)) }
  check(afterFishTalk, `${vp}: Wade talks again after fishing`)
  await tapChoice('Trade')
  if (process.env.LAB_DEBUG) console.log('DBG after Trade', lines.slice(-12))
  check(Boolean(await waitLine('TM_PANEL show trade', 10000)), `${vp}: [Trade] opens the trade panel`)
  await page.waitForTimeout(900)
  await shot('trade-panel')
  let from = lines.length
  check(await hitPanel('trade_item', 'boot'), `${vp}: the boot row is drawn`)
  check(Boolean(await waitAfter(from, 'TM_PANEL trade boot', 10000)), `${vp}: the boot row trades`)
  check(stamps === beforeStamps + 8, `${vp}: the boot pays 8 stamps (${beforeStamps + 8} -> ${stamps})`)
  await page.waitForTimeout(500)
  await shot('trade-boot')
  force409 = true
  from = lines.length
  await hitPanel('trade_item', 'tin-can')
  check(Boolean(await waitAfter(from, 'TM_PANEL trade_failed tin-can', 10000)), `${vp}: a stale tin can shows the 409 path`)
  await page.waitForTimeout(500)
  await shot('trade-409')
  force409 = false
  lines.length = 0
  await page.evaluate(() => { window.__tmPanel = 'close' })
  await waitLine('TM_PANEL closed', 8000)
  check(Boolean(await waitLine('TM_TALK open moss', 8000)), `${vp}: the trade branch returns to Wade`)
  const tirePill = await tapChoice('Trade old tire')
  check(Boolean(tirePill), `${vp}: the secret [Trade old tire] is a dialogue pill`)
  check(ownsTire, `${vp}: the tire swing is granted to the wallet`)
  check(Boolean(await waitLine('TM_TALK node moss 0', 8000)), `${vp}: Wade's tire line is in the talk box`)
  await page.waitForTimeout(400)
  await shot('wade-tire-line')
  await closeTalk()
  await page.waitForTimeout(500)

  // Empty the last fish and tin can through Trade all, then the next [Trade] is his no-worries line.
  await page.waitForTimeout(700)
  await nearWade()
  check(await tapFace(), `${vp}: Wade still talks after the tire`)
  await tapChoice('Trade')
  await waitLine('TM_PANEL show trade', 10000)
  await page.waitForTimeout(700)
  from = lines.length
  await hitPanel('trade_all')
  check(Boolean(await waitAfter(from, 'TM_PANEL trade crab', 12000)), `${vp}: Trade all sells the last fish`)
  check(Boolean(await waitAfter(from, 'TM_PANEL trade tin-can', 12000)), `${vp}: Trade all sells the tin can`)
  await page.evaluate(() => { window.__tmPanel = 'close' })
  await waitLine('TM_PANEL closed', 8000)
  await page.waitForTimeout(700)
  await closeTalk()
  await page.waitForTimeout(700)
  await nearWade()
  check(await tapFace(), `${vp}: Wade talks with an empty bucket`)
  await tapChoice('Trade')
  check(!(await waitLine('TM_PANEL show trade', 2500)), `${vp}: an empty bucket does not open the panel`)
  check(Boolean(await waitLine('TM_TALK node moss 0', 3000)), `${vp}: it shows Wade's no-worries line`)
  await shot('trade-empty')

  // The tire swing is owned and must appear in the room Decorate drawer.
  await page.goto(`${base}?room=r-closet&tm=1`)
  check(Boolean(await waitLine(/^TM_PERSONAL r-closet /, 30000)), `${vp}: the personal room loads`)
  await page.waitForTimeout(500)
  frame = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
  const idle = rectOf(lastLine(/^TM_DECOR idle decorate=/).replace(/^TM_DECOR idle decorate=/, '').replace(/ .*/, ''))
  check(Boolean(idle), `${vp}: the Decorate button is drawn`)
  if (idle) {
    await tapCanvas(idle.x + 8, idle.y + 8)
    await waitLine('TM_DECOR edit', 12000)
    await waitLine(/^TM_TILES /, 10000)
    const tabs = lastLine(/^TM_TABS /).split(' ').filter((x) => x.includes('@'))
    const decor = tabs.find((x) => x.startsWith('decor@'))
    if (decor) { const [x, y] = decor.split('@')[1].split(',').map(Number); await tapCanvas(x, y); await waitLine('TM_SWITCH decor', 5000) }
    await waitLine(/^TM_TILES /, 5000)
    const tiles = lastLine(/^TM_TILES /)
    check(tiles.includes('prop:tire-swing@'), `${vp}: the tire swing is in the Decorate drawer`)
    await shot('drawer')
  }
  await ctx.close()
}
await browser.close()
server.close()
console.log(failed === 0 ? 'ALL OK' : `${failed} FAILED`)
process.exit(failed === 0 ? 0 : 1)
