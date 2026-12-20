// QA (Chromium emulation): one catch captured during the legendary flash, settled, and in the bucket.
// Usage: TIER=legendary VARIANT=normal SPECIES=blobfish SIZE=844x390 bash .omc/gate/gate.sh node scripts/qa-pond-reveal.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? '/home/shan/tiny-museum/.omc/handoffs/qa-2026-12-19/w3-pond/reveal'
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
import sharp from 'sharp'
const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let page, lines = [], errors = [], failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await sleep(40)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
const port = server.address().port
const size = { id: process.env.SIZE ?? '844x390', w: +(process.env.SIZE ?? '844x390').split('x')[0], h: +(process.env.SIZE ?? '844x390').split('x')[1], dpr: 2 }
const TIER = process.env.TIER ?? 'legendary', VARIANT = process.env.VARIANT ?? 'normal', SPECIES = process.env.SPECIES ?? 'blobfish'
reelCatch = { species: SPECIES, tier: TIER, variant: VARIANT }
member = 'm-1'; fix = null
const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: true, isMobile: true })
await ctx.addInitScript(() => { try { localStorage.setItem('tm:pond:tutorial', '1') } catch {} })
page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
await page.goto(`http://127.0.0.1:${port}/?tm=1&nodebug=1`)
if (await waitLine('TM_LANDING open', 12000)) { await page.keyboard.press('Enter'); await waitLine('TM_LANDING start', 5000) }
await waitLine('TM_ROOM enter hall', 40000)
const keep = page.getByRole('button', { name: 'Keep playing sideways' })
if (await keep.isVisible()) await keep.click()
await hook('__tmRoom', 'pond'); await waitLine('TM_POND loaded', 30000); await sleep(1200)
await hook('__tmPond', 'fish 1')
check(!!await waitLine('TM_FISH open', 20000), 'fishing view open')
await sleep(1500)
const stage = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })

if (process.env.PIN) {
  // Forced reveal with the card's age pinned: PIN="0.05,0.25,5" shots of the same catch at those ages.
  const tag = process.env.TAG ?? 'x'
  const layoutW0 = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? 0)
  const stats = []
  for (const age of process.env.PIN.split(',')) {
    lines.length = 0
    await hook('__tmFishForce', `reveal ${SPECIES} ${TIER} ${VARIANT} 9.4 - 7 ${age}`)
    await waitLine('TM_FISH force reveal', 5000)
    await sleep(700)
    const b = await page.screenshot({ path: join(out, `${tag}-${TIER}-${VARIANT}-${size.id}-age${age}.png`) })
    const rs = lines.find((l) => l.startsWith('TM_FISH reveal_settled'))
    const fm = /fish=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(rs ?? '')
    const lw = layoutW0
    if (fm && lw) {
      const k = stage.w / lw
      const clip = { left: Math.round((stage.x + +fm[1] * k) * size.dpr), top: Math.round((stage.y + +fm[2] * k) * size.dpr), width: Math.round(+fm[3] * k * size.dpr), height: Math.round(+fm[4] * k * size.dpr) }
      const { data, info } = await sharp(b).extract(clip).raw().toBuffer({ resolveWithObject: true })
      let r = 0, g = 0, bl = 0, n = 0
      for (let i = 0; i < data.length; i += info.channels) { r += data[i]; g += data[i + 1]; bl += data[i + 2]; n++ }
      stats.push({ age, meanRGB: [r / n, g / n, bl / n].map((v) => Math.round(v * 10) / 10) })
      await sharp(b).extract(clip).toFile(join(out, `${tag}-${TIER}-${VARIANT}-${size.id}-fish-age${age}.png`))
    } else stats.push({ age, note: 'no fish rect', rs })
  }
  console.log(JSON.stringify(stats))
  await ctx.close(); await browser.close(); server.close()
  process.exit(0)
}
const px = stage.x + stage.w * 0.5, py = stage.y + stage.h * 0.45
const press = async () => { await page.mouse.move(px, py); await page.mouse.down(); await sleep(100); await page.mouse.up(); await sleep(250) }
await press()
check(!!await waitLine('TM_FISH phase charging', 4000), 'charging')
await press()
check(!!await waitLine('TM_FISH cast', 5000), 'cast')
await waitLine('TM_FISH armed', 12000)
await page.mouse.move(px, py)
check(!!await waitLine((l) => l === 'TM_FISH bite', 25000), 'bite')
await page.mouse.down()
await waitLine('TM_FISH hooked', 4000)
await hook('__tmFishAuto', 1)
const revealed = await waitLine('TM_FISH reveal ', 40000)
const t0 = Date.now()
check(!!revealed, `reveal (${revealed})`)
await page.mouse.up()
const prefix = join(out, `${TIER}-${VARIANT}-${SPECIES}-${size.id}`)
// burst: three shots straight away while the flash fades, then after it settles.
const shots = []
for (let i = 0; i < 3; i++) { const t = Date.now() - t0; const b = await page.screenshot({ path: `${prefix}-flash${i}.png` }); shots.push({ n: `flash${i}`, t, b }) }
await sleep(2500)
const settled = await page.screenshot({ path: `${prefix}-settled.png` }); shots.push({ n: 'settled', t: Date.now() - t0, b: settled })
const rs = lines.find((l) => l.startsWith('TM_FISH reveal_settled'))
console.log(rs ?? 'no reveal_settled line')
const fm = /fish=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/.exec(rs ?? '')
const layoutW = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? 0)
if (fm && layoutW) {
  const k = stage.w / layoutW
  const clip = { left: Math.round((stage.x + +fm[1] * k) * size.dpr), top: Math.round((stage.y + +fm[2] * k) * size.dpr), width: Math.round(+fm[3] * k * size.dpr), height: Math.round(+fm[4] * k * size.dpr) }
  const stats = []
  for (const s of shots) {
    const { data, info } = await sharp(s.b).extract(clip).raw().toBuffer({ resolveWithObject: true })
    let r = 0, g = 0, b = 0, n = 0
    for (let i = 0; i < data.length; i += info.channels) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++ }
    stats.push({ shot: s.n, atMs: s.t, meanRGB: [r / n, g / n, b / n].map((v) => Math.round(v * 10) / 10) })
    await sharp(s.b).extract(clip).toFile(`${prefix}-fish-${s.n}.png`)
  }
  console.log(JSON.stringify(stats))
}
await page.screenshot({ path: `${prefix}-settled-full.png` })
// dismiss the card: back into the water scene where the catch stands in the bucket
lines.length = 0
await page.keyboard.press('Escape')
await sleep(1800)
await page.screenshot({ path: `${prefix}-bucket.png` })
console.log(lines.filter((l) => /TM_FISH (closed|bucket|kept)/.test(l)).join('\n'))
check(errors.length === 0, `no page errors ${errors.slice(0, 2)}`)
await ctx.close(); await browser.close(); server.close()
console.log(failed ? 'FAIL' : 'PASS')
process.exit(failed ? 1 : 0)
