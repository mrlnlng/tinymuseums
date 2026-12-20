// QA (Chromium emulation): pond shop, leaderboard and fish log at the six QA sizes, member and guest.
// Usage: bash .omc/gate/gate.sh node scripts/qa-pond-panels.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? '/home/shan/tiny-museum/.omc/handoffs/qa-2026-12-19/w3-pond/panels'
await mkdir(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

let member = null
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
// The fixture pond: one member, one ticket at a time.
const pondState = () => ({ stamps: 40 + kept, bait: { worm: 0 }, streak: 0, chain: { level: 0, pot: 0 }, lucky: 0, pity: 0, wageredToday: 0,
  moon: 'other', ownsNet: false, odds: { tiers: {}, payouts: {} } })
let reelCatch = { species: 'crab', tier: 'uncommon', variant: 'shiny' }
let kept = 0, ticket = null, castAt = 0
const pondCalls = []
const photos = [], photoPosts = []
let hasCamera = false, hasIpod = false
// The P2b pass answers from the web shots' fixture.
let fix = null, walletCalls = 0
const newFix = () => ({ state: FIX.state(), bounties: FIX.bounties(), wallet: 5, recent: true })
async function fixPond(req, res, path, query, body) {
  const f = fix
  if (path === '/api/pond/special') return json(res, 200, FIX.special)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(f.recent))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board'), query.get('period'), member))
  if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, query.get('bait') && query.get('bait') !== 'worm' ? { ...f.state, odds: { ...f.state.odds, tiers: { common: 0.5, uncommon: 0.34, rare: 0.11, legendary: 0.05 } } } : f.state)
  if (path === '/api/pond/bounties' && req.method === 'GET') return json(res, 200, f.bounties)
  if (path === '/api/pond/bounties/claim') {
    const b = f.bounties.bounties.find((x) => x.id === body?.id)
    if (!b || !b.done) return json(res, 400, { error: 'not_done' })
    if (b.claimed) return json(res, 409, { error: 'already_claimed' })
    const next = FIX.claim(f.bounties, f.state)
    f.bounties = next.bounties; f.state = next.state
    return json(res, 200, next)
  }
  if (path === '/api/pond/dex') return json(res, 200, FIX.dex)
  if (path === '/api/pond/bait') {
    const price = { shrimp: 2, berry: 2, cupcake: 4 }[body?.bait], pack = body?.bait === 'cupcake' ? 3 : 5
    if (!price) return json(res, 400, { error: 'invalid' })
    if (f.state.stamps < price) return json(res, 402, { error: 'insufficient' })
    f.state = { ...f.state, stamps: f.state.stamps - price, bait: { ...f.state.bait, [body.bait]: (f.state.bait[body.bait] ?? 0) + pack } }
    return json(res, 200, { state: f.state })
  }
  if (path === '/api/pond/net') {
    if (f.state.ownsNet) return json(res, 409, { error: 'owned' })
    if (f.state.stamps < 10) return json(res, 402, { error: 'insufficient' })
    f.state = { ...f.state, stamps: f.state.stamps - 10, ownsNet: true }
    return json(res, 200, { state: f.state })
  }
  return json(res, 404, { error: 'not_found' })
}
async function pond(req, res, path) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
  pondCalls.push(`${req.method} ${path}`)
  if (fix) return fixPond(req, res, path, new URL(req.url, 'http://x').searchParams, body)
  if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, pondState())
  if (path === '/api/pond/photos' && req.method === 'GET') return json(res, 200, { photos: photos.map(({ id, url, at }) => ({ id, url, at })) })
  const del = req.method === 'DELETE' && path.match(/^\/api\/pond\/photos\/([^/]+)$/)
  if (del) {
    const i = photos.findIndex((p) => p.id === del[1])
    if (i < 0) return json(res, 404, { error: 'not_found' })
    photos.splice(i, 1)
    return json(res, 200, { ok: true })
  }
  if (path === '/api/pond/photos' && req.method === 'POST') {
    const key = req.headers['idempotency-key']
    const jpeg = Buffer.concat(chunks)
    photoPosts.push({ key, type: req.headers['content-type'], bytes: jpeg.length, jpeg: jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff })
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(key ?? '')) return json(res, 400, { error: 'invalid' })
    const earlier = photos.find((p) => p.key === key)
    if (earlier) return json(res, 200, { photo: { id: earlier.id, url: earlier.url, at: earlier.at } })
    const id = `p-${photos.length + 1}`
    photos.unshift({ id, key, url: `http://127.0.0.1:${server.address().port}/api/media/${id}`, at: '2026-11-29T09:00:00.000Z', body: jpeg })
    // The first save's answer is lost on the way back, as a dropped connection would lose it.
    if (photos.length === 1 && photoPosts.length === 1) return res.writeHead(502).end()
    return json(res, 201, { photo: { id, url: photos[0].url, at: photos[0].at } })
  }
  if (path === '/api/pond/cast' && req.method === 'POST') {
    ticket = `t-${Date.now()}`; castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: pondState() })
  }
  if (path === '/api/pond/reel' && req.method === 'POST') {
    if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
    ticket = null
    if (!body.landed) return json(res, 200, { lost: true, state: pondState() })
    kept++
    return json(res, 200, { catch: { id: `c-${kept}`, species: reelCatch.species, tier: reelCatch.tier, variant: reelCatch.variant, sizeCm: 9.4, trophy: false, stamps: 1,
      breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
      treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: pondState() })
  }
  return json(res, 404, { error: 'not_found' })
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  // The pond's own doors (?pond=1): one placed from the studio, through to the atelier.
  if (path === '/api/bootstrap' && req.url.includes('pond=1')) {
    return json(res, 200, { ...JSON.parse(bootstrap()), pond: { doors: [{ id: 'hall', x: -5.6, to: 'hall', style: 'forest', scale: 1 },
      { id: 'pond-atelier', x: -3.4, to: 'atelier', style: 'gallery', scale: 1, width: 1.12, height: 1.6, under: false }] } })
  }
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: member ? { id: member } : null })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/wallet') walletCalls++
  if (path === '/api/wallet') return member ? json(res, 200, { balance: fix ? fix.wallet : 5, items: [...(hasCamera ? ['keepsake:camera'] : []), ...(hasIpod ? ['keepsake:mp3-player'] : [])], bait: {}, today: {} }) : json(res, 401, { error: 'signed_out' })
  const media = path.match(/^\/api\/media\/(p-\d+)$/)
  if (media) {
    const p = photos.find((x) => x.id === media[1])
    return p ? res.writeHead(200, { 'content-type': 'image/jpeg' }).end(p.body) : res.writeHead(404).end()
  }
  if (path.startsWith('/api/pond/')) return pond(req, res, path)
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const SIZES = [
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true },
  { id: '390x844', w: 390, h: 844, dpr: 3, touch: true },
  { id: '1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const only = process.env.SIZES ? process.env.SIZES.split(',') : null
const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let page, lines = [], errors = [], failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await page.waitForTimeout(100)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
const port = server.address().port
async function openPond(size, as) {
  member = as
  fix = newFix()
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
  page = await ctx.newPage()
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t); else if (m.type() === 'error' && !/Failed to load resource|Empty resource/.test(t)) errors.push(t) })
  await page.goto(`http://127.0.0.1:${port}/?tm=1&nodebug=1`)
  if (await waitLine('TM_LANDING open', 12000)) { await page.keyboard.press('Enter'); await waitLine('TM_LANDING start', 5000) }
  if (!await waitLine('TM_ROOM enter hall', 40000)) throw new Error(`${size.id} ${as}: hall did not load`)
  const keep = page.getByRole('button', { name: 'Keep playing sideways' })
  if (await keep.isVisible()) await keep.click()
  await hook('__tmRoom', 'pond')
  if (!await waitLine('TM_POND loaded', 30000)) throw new Error(`${size.id} ${as}: pond did not load`)
  await page.waitForTimeout(1500)
  return ctx
}
const tag = (size, as, name) => join(out, `${size.id}-${as ?? 'guest'}-${name}.png`)
const snap = async (size, as, name, ms = 900) => { await page.waitForTimeout(ms); await page.screenshot({ path: tag(size, as, name) }) }
const panel = async (cmd) => { await hook('__tmPanel', cmd) }

for (const size of SIZES) {
  if (only && !only.includes(size.id)) continue
  for (const as of ['m-1', null]) {
    const who = as ? 'member' : 'guest'
    const ctx = await openPond(size, as)
    const k = as ? 'm' : null
    const part = process.env.PART ?? 'all'
    if (part !== 'fishlog') {
      lines.length = 0
      await hook('__tmPond', 'panel fishmonger')
      const m = await waitLine('TM_PANEL show fishmonger', 20000)
      check(!!m, `${size.id} ${who}: the shop opens (${m})`)
      await snap(size, k, 'shop-bait', 1200)
      await panel('shop_tab tools'); await snap(size, k, 'shop-tools')
      await panel('shop_tab bait')
      await hook('__tmPanel', 'close'); await page.waitForTimeout(500)
      lines.length = 0
      await hook('__tmPond', 'panel bounties')
      await waitLine('TM_PANEL show', 15000)
      await panel('notice'); await waitLine('TM_PANEL bounties', 8000)
      await panel('tab leaderboard'); await waitLine('TM_PANEL board', 8000); await snap(size, k, 'leaderboard')
      await hook('__tmPanel', 'close'); await page.waitForTimeout(500)
    }
    if (part !== 'shop') {
      lines.length = 0
      await hook('__tmPond', 'panel fishdex')
      const d = await waitLine('TM_PANEL show', 20000)
      await waitLine('TM_PANEL dex', 8000)
      check(!!d, `${size.id} ${who}: the fish log opens (${d})`)
      await snap(size, k, 'fishlog', 1200)
      await panel('hint blobfish|normal'); await snap(size, k, 'fishlog-hint', 600)
    }
    check(errors.length === 0, `${size.id} ${who}: no page errors ${errors.slice(0, 2).join(' | ')}`)
    await ctx.close()
  }
}
await browser.close()
server.close()
console.log(failed ? 'FAIL' : 'PASS')
process.exit(failed ? 1 : 0)
