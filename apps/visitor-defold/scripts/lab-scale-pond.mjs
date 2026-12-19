// Phone-scale step 2 lab, pond area. Serves the test-hooks bundle with the pond fixture API, opens it at
// every owner size and drives the pond screens: the room HUD/purse/toast, Marlow's shop (BAIT and TOOLS,
// scrolled), the fish journal (scrolled), the rules sign, today's bounties and the pond records, the photo
// album, and the fishing view through a real cast/reel/reveal. One screenshot and one contact sheet per
// size, with every cell scaled to fit (the whole screen visible).
//
// Usage: node scripts/lab-scale-pond.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-pond/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/scale-2/pond/before')
mkdirSync(out, { recursive: true })

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const SIZES = [
  { label: 'ph-828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true },
  { label: 'ph-757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true },
  { label: 'ph-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true },
  { label: 'ph-667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true },
  { label: 'ph-390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true },
  { label: 'tablet-1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: 'tablet-1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: 'desktop-1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
].filter((s) => !ONLY || ONLY.includes(s.label))

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
// A 1x1 white JPEG for the album thumbnails.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')
const photo = { id: 'p-1', url: '/api/media/p-1', at: '2026-11-28T09:00:00.000Z' }
let member = 'lab'
let castAt = 0, ticket = null, kept = 0
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = new URL(req.url, 'http://x').searchParams
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(res, 200, member ? { member: { id: member, email: 'lab@example.test' } } : { member: null })
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: true, balance: 1000, items: ['keepsake:camera'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/media/p-1') return res.writeHead(200, { 'content-type': 'image/jpeg' }).end(JPEG)
  if (path.startsWith('/api/pond/')) {
    // The pond routes carry the member id in x-tm-member on this client; the fixture answers for it.
    if (path === '/api/pond/special') return json(res, 200, FIX.special)
    if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
    if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', member))
    if (path === '/api/pond/state') return json(res, 200, FIX.state({ stamps: 230 + kept }))
    if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
    if (path === '/api/pond/dex') return json(res, 200, FIX.dex)
    if (path === '/api/pond/photos' && req.method === 'GET') return json(res, 200, { photos: [photo], nextCursor: null })
    if (path === '/api/pond/cast') { ticket = 't-' + Date.now(); castAt = Date.now(); return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: FIX.state({ stamps: 230 + kept }) }) }
    if (path === '/api/pond/reel') {
      const body = await new Promise((ok) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => ok(Buffer.concat(c))) })
      const parsed = (() => { try { return JSON.parse(body.toString() || 'null') } catch { return null } })()
      if (!parsed || parsed.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
      if (Date.now() - castAt < 1200) return json(res, 400, { error: 'too_soon' })
      ticket = null
      kept++
      return json(res, 200, { catch: { id: 'c-' + kept, species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, stamps: 1,
        breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
        treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: FIX.state({ stamps: 230 + kept }) })
    }
    return json(res, 404, { error: 'not_found' })
  }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const file = pieceMap[path] ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (P, re) => { for (let i = P.lines.length - 1; i >= 0; i--) { const m = re.exec(P.lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P, re); if (m) return m; await sleep(100) }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function tap(P, x, y) {
  if (P.size.touch) {
    const cdp = await P.ctx.newCDPSession(P.page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await frames(P, 3); await sleep(80)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await P.page.mouse.move(x, y); await P.page.mouse.down(); await frames(P, 2); await P.page.mouse.up()
  }
  await frames(P, 2); await sleep(350)
}
const shot = (P, name) => P.page.screenshot({ path: join(P.dir, name + '.png'), scale: 'css' })
async function esc(P) {
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape'); await frames(P, 2); await sleep(500)
}
async function rectOf(P) { return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }) }
async function wheelEnd(P, rect) {
  await P.page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h / 2)
  let prev = -1
  for (let i = 0; i < 8; i++) {
    await P.page.mouse.wheel(0, Math.max(240, Math.floor(rect.h * 0.8)))
    await sleep(350)
    const m = last(P, /TM_PANEL scroll ([\d.-]+)/)
    const cur = m ? num(m, 1) : 0
    if (cur === prev) break
    prev = cur
  }
}
const panelMeta = (P, report, name) => {
  const card = last(P, /TM_PANEL card ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
  if (card) report[name + 'Card'] = { x: num(card, 1), y: num(card, 2), w: num(card, 3), h: num(card, 4) }
  const box = last(P, /TM_PANEL scrollbox ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+) content ([\d.-]+)/)
  if (box) report[name + 'Scrollbox'] = { x: num(box, 1), y: num(box, 2), w: num(box, 3), h: num(box, 4), content: num(box, 5) }
  const sc = last(P, /TM_PANEL scroll ([\d.-]+)/)
  if (sc) report[name + 'Scroll'] = num(sc, 1)
}
async function openPanel(P, report, kind, name, showKind) {
  await P.page.evaluate((k) => { window.__tmPond = 'panel ' + k }, kind)
  const shown = await waitFor(P, new RegExp('TM_PANEL show ' + (showKind || kind)), 25000)
  report[name + 'Opened'] = !!shown
  if (!shown) return false
  await sleep(900)
  panelMeta(P, report, name)
  return true
}

const summary = []
for (const size of SIZES) {
  const dir = join(out, size.label)
  mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  if (size.touch && size.w > size.h) {
    await ctx.addInitScript(() => sessionStorage.setItem('tiny-museum:keep-sideways', '1'))
  }
  const page = await ctx.newPage()
  const P = { size, ctx, page, dir, lines: [] }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + e))
  const report = { size: size.label, viewport: `${size.w}x${size.h}`, dpr: size.dpr, touch: size.touch }
  try {
    const forced = size.portrait ? '&insets=0,0,59,34' : (size.phone ? '&insets=44,44,0,21' : '')
    await page.goto(`${base}/?tm=1&nodebug=1${forced}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await page.waitForFunction(() => window.__tmScreen && document.getElementById('canvas') && document.getElementById('canvas').width > 0, null, { timeout: 90000 }).catch(() => {})
    const booted = await waitFor(P, /TM_HUD screen /, 35000)
    if (size.portrait) {
      await sleep(4500)
      const turn = await waitFor(P, /TM_TURN on/, 8000)
      report.turnCard = !!turn
      report.hooks = !!booted
      await shot(P, '1-turn')
      summary.push(report)
      console.log(size.label + ' ' + JSON.stringify(report))
      await ctx.close()
      continue
    }
    if (!booted) { report.hooks = false; await sleep(5000); await shot(P, '0-no-hooks'); summary.push(report); await ctx.close(); continue }
    report.hooks = true
    if (!(await waitFor(P, /TM_STATS /, 60000))) throw new Error('no TM_STATS')
    await sleep(1800)
    const rect = await rectOf(P)
    report.canvas = { x: +rect.x.toFixed(2), y: +rect.y.toFixed(2), w: +rect.w.toFixed(2), h: +rect.h.toFixed(2) }
    const s = last(P, /TM_HUD screen ([\d.]+)x([\d.]+) dpr=([\d.]+) fit=([\d.]+) scale=([\d.]+) css=([\d.]+) phone=(\w+)/)
    if (s) report.screen = { w: num(s, 1), h: num(s, 2), dpr: num(s, 3), fit: num(s, 4), scale: num(s, 5), css: num(s, 6), phone: s[7] }

    await page.evaluate(() => { window.__tmRoom = 'pond' })
    if (!(await waitFor(P, /TM_POND ready/, 30000))) throw new Error('pond did not load')
    await sleep(2800)
    await shot(P, '1-pond')
    report.toast = !!(last(P, /TM_TICKER queued/) || last(P, /TM_TICKER show/))
    report.fishLayout = (() => { const m = last(P, /TM_FISH layout /); return m ? m[0] : null })()

    // Marlow's bait shop: BAIT and TOOLS, top and scrolled to the clamp.
    if (await openPanel(P, report, 'fishmonger', 'shop')) {
      await shot(P, '2-baitshop')
      await wheelEnd(P, rect); panelMeta(P, report, 'shop'); await shot(P, '2b-baitshop-scrolled')
      await page.evaluate(() => { window.__tmPanel = 'shop_tab tools' })
      await waitFor(P, /TM_PANEL tab tools/, 6000); await sleep(700)
      await shot(P, '2c-tools')
      await wheelEnd(P, rect); panelMeta(P, report, 'tools'); await shot(P, '2d-tools-scrolled')
      await page.evaluate(() => { window.__tmPanel = 'close' })
      await waitFor(P, /TM_PANEL closed/, 8000); await sleep(600)
    }

    // The fish journal.
    if (await openPanel(P, report, 'fishdex', 'journal')) {
      await shot(P, '3-journal')
      await wheelEnd(P, rect); panelMeta(P, report, 'journal'); await shot(P, '3b-journal-scrolled')
      await page.evaluate(() => { window.__tmPanel = 'close' })
      await waitFor(P, /TM_PANEL closed/, 8000); await sleep(600)
    }

    // The rules sign, its bounties and the pond records.
    if (await openPanel(P, report, 'bounties', 'rules', 'rules')) {
      await shot(P, '4-rules')
      await page.evaluate(() => { window.__tmPanel = 'notice' })
      if (await waitFor(P, /TM_PANEL show bounties/, 12000)) {
        await sleep(900); panelMeta(P, report, 'bounties'); await shot(P, '4b-bounties')
        await page.evaluate(() => { window.__tmPanel = 'tab leaderboard' })
        if (await waitFor(P, /TM_PANEL show leaderboard/, 12000)) {
          await sleep(900); panelMeta(P, report, 'records'); await shot(P, '4c-records')
          // The short phone clips the board's rows; prove the last row and the You block are reachable.
          await wheelEnd(P, rect); panelMeta(P, report, 'records'); await shot(P, '4d-records-scrolled')
        }
      }
      await page.evaluate(() => { window.__tmPanel = 'close' })
      await waitFor(P, /TM_PANEL closed/, 8000); await sleep(600)
    }

    // The photo album (one photo from the fixture).
    await page.evaluate(() => { window.__tmCamView = 'album' })
    if (await waitFor(P, /TM_CAM album open/, 10000)) { await sleep(1600); await shot(P, '5-album') }
    report.album = !!last(P, /TM_CAM album open/)
    await page.evaluate(() => { window.__tmCamView = 'close' }); await sleep(600)

    // The camera viewfinder and the polaroid the shutter produces (the photo viewer).
    await page.evaluate(() => { window.__tmCamView = 'camera' })
    await sleep(1400)
    await shot(P, '5b-camera')
    // pondphoto.album's viewfinder puts the 72 px shutter row inset + 18 px above the foot.
    const vfInset = Math.max(14, 0.03 * rect.w)
    await tap(P, rect.x + rect.w / 2, rect.y + rect.h - vfInset - 18 - 36)
    if (await waitFor(P, /TM_CAM shot /, 15000)) { await sleep(1200); await shot(P, '5c-polaroid') }
    report.polaroid = !!last(P, /TM_CAM shot /)
    await page.evaluate(() => { window.__tmCamView = 'close' }); await sleep(600)

    // Fishing: open a ripple, cast, reel with the auto-hold, reveal the catch card.
    await page.evaluate(() => { window.__tmPond = 'spot 1' })
    if (await waitFor(P, /TM_FISH layout /, 25000)) {
      await sleep(1500); await shot(P, '6-fishing')
      await tap(P, rect.x + rect.w / 2, rect.y + rect.h * 0.45)
      await waitFor(P, /TM_FISH phase charging/, 6000)
      await shot(P, '6b-charging')
      await tap(P, rect.x + rect.w / 2, rect.y + rect.h * 0.45)
      const cast = await waitFor(P, /TM_FISH cast /, 8000)
      report.fishCast = !!cast
      if (cast && await waitFor(P, /TM_FISH armed/, 12000)) {
        await page.evaluate(() => { window.__tmFishAuto = 1 })
        await page.mouse.move(rect.x + rect.w / 2, rect.y + rect.h * 0.45)
        const end = Date.now() + 25000
        let bite = false
        while (Date.now() < end) {
          if (last(P, /TM_FISH bite/)) { bite = true; break }
          if (last(P, /TM_FISH lost/)) break
          await sleep(100)
        }
        report.fishBite = bite
        if (bite) {
          await page.mouse.down(); await sleep(120); await page.mouse.up()
          await waitFor(P, /TM_FISH hooked/, 5000)
          const reveal = await waitFor(P, /TM_FISH reveal /, 45000)
          report.fishReveal = !!reveal
          if (reveal) { await page.evaluate(() => { window.__tmFishAuto = 0 }); await sleep(2200); await shot(P, '6c-reveal') }
        }
        await page.evaluate(() => { window.__tmFishAuto = 0 })
      }
    }
    await page.evaluate(() => { window.__tmFishClose = '1' })
    await waitFor(P, /TM_FISH closed|TM_POND fishing closed/, 8000)
    await sleep(600)
    await page.evaluate(() => { window.__tmRoom = 'hall' })
    await sleep(1200)
  } catch (e) {
    report.error = String(e && e.message || e)
    console.log('FAIL ' + size.label + ' - ' + report.error)
    try { await shot(P, '0-error') } catch {}
  }
  summary.push(report)
  console.log(size.label + ' ' + JSON.stringify(report))
  await ctx.close()
}

const ORDER = ['1-turn', '1-pond', '2-baitshop', '2b-baitshop-scrolled', '2c-tools', '2d-tools-scrolled',
  '3-journal', '3b-journal-scrolled', '4-rules', '4b-bounties', '4c-records', '4d-records-scrolled', '5-album', '5b-camera', '5c-polaroid', '6-fishing', '6b-charging', '6c-reveal']
for (const size of SIZES) {
  const dir = join(out, size.label)
  const names = size.portrait ? ['1-turn'] : ORDER
  const cells = []
  for (const n of names) {
    const b = await readFile(join(dir, n + '.png')).catch(() => null)
    if (b) cells.push(`<figure><img src="data:image/png;base64,${b.toString('base64')}"><figcaption>${n.replace(/^\d+[a-z]?-/, '')}</figcaption></figure>`)
  }
  const sheet = await browser.newPage({ viewport: { width: 1500, height: 900 } })
  await sheet.setContent(`<!doctype html><head><style>
    body{margin:0;background:#241b15;color:#f6ead7;font:16px system-ui;padding:18px}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
    figure{margin:0;min-width:0;background:#160f0b;padding:8px;border-radius:8px}
    figure img{display:block;width:100%;height:auto;border-radius:5px}
    figcaption{font-size:13px;opacity:.8;margin:5px 0 0}
  </style></head><body>
    <h1 style="font-size:20px;margin:0 0 12px">${size.label} - ${size.w}x${size.h} CSS - DPR ${size.dpr}${size.touch ? ' - coarse touch' : ''}</h1>
    <div class="grid">${cells.join('')}</div></body>`)
  await sheet.screenshot({ path: join(dir, 'contact-sheet.png'), fullPage: true })
  await sheet.close()
}

console.log('\n=== geometry ===')
for (const r of summary) {
  const p = (x) => x == null ? '-' : `${x.w.toFixed(1)}x${x.h.toFixed(1)}`
  console.log(`${r.size}: screen ${r.screen ? r.screen.w + 'x' + r.screen.h + ' fit=' + r.screen.fit + ' css=' + r.screen.css : '-'}` +
    ` | card shop ${p(r.shopCard)} journal ${p(r.journalCard)}` +
    ` | scroll shop ${r.shopScroll ?? '-'}/${r.shopScrollbox?.content ?? '-'} journal ${r.journalScroll ?? '-'}/${r.journalScrollbox?.content ?? '-'}` +
    ` | toast ${r.toast} album ${r.album} cast ${r.fishCast} bite ${r.fishBite} reveal ${r.fishReveal}`)
}
await browser.close()
server.close()
console.log('screenshots: ' + out)
