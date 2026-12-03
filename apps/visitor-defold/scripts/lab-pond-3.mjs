// Pond stream S4 lab: the golden reveal (P2-7), the angler's pose, shadow and paw (P2-9), and Marlow's
// shopkeeper hat/apron/rod, at 1920x1080 mouse, 375x667 touch and 390x844 touch. Test-hooks build only:
// the checks read TM_ probes and the real screenshots. Inputs are real Playwright mouse/keyboard/touch;
// the member's reel fixture returns a golden 9.4 cm trophy blobfish.
// Usage: node scripts/lab-pond-3.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-pond-3')
const t0 = Date.now()
await mkdir(out, { recursive: true })
const VPS = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const ODDS = { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } }
const base = () => ({ pearls: 230, bait: { worm: 0, shrimp: 3, berry: 0, cupcake: 1 }, streak: 3, chain: { level: 0, pot: 0 }, lucky: 2, pity: 0,
  wageredToday: 20, moon: 'other', ownsNet: true, odds: ODDS })
const CATCH = { id: 'c-gold', species: 'blobfish', tier: 'legendary', variant: 'golden', sizeCm: 9.4, trophy: true, pearls: 60,
  breakdown: { base: 40, size: 1.1, variant: 5, streak: 1.25 }, isNewSpecies: true, isNewVariant: true, personalBest: true }
let pond = base(), ticket = null, castAt = 0
let lookKind = 'bunny', lookDress = null
// P2-3: a lost report the server answers slowly, so its request is still in flight when the view is idle.
let lostDelay = 0
const lookDoc = (kind, dress) => ({ version: 3, doc: { character: { v: kind, at: 5 },
  costume: { v: dress?.costume ?? null, at: 5 }, bow: { v: dress?.bow ?? null, at: 5 }, top: { v: dress?.top ?? null, at: 5 } } })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const reel = { catch: CATCH, treasure: null, special: null, keepsake: null, wagerWon: null, chainPaid: null, trophyCollected: false }
async function route(req, res, path) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: { id: 'm-1', email: 'a@b.c' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: { outfit: lookDoc(lookKind, lookDress) } })
  if (path === '/api/wallet') return json(res, 200, { balance: 5, items: ['character:cat', 'character:otter', 'character:bruce',
    'costume:kiki', 'costume:cardigan-red', 'bow:flower-crown'], bait: {}, today: {} })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/pond/state') return json(res, 200, pond)
  if (path === '/api/pond/cast') {
    ticket = 't-' + Date.now(); castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'big', nibbles: 0, fight: 0, treasure: false, wager: null, state: pond })
  }
  if (path === '/api/pond/reel') {
    if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    // The real route refuses a report sooner than 1.9 s after the cast reply.
    if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
    const lost = !body.landed
    ticket = null
    // A slow server answer leaves the lost report in flight while the view is already idle (P2-3).
    if (lost && lostDelay) await new Promise((ok) => setTimeout(ok, lostDelay))
    return json(res, 200, lost ? { lost: true, state: pond } : { ...reel, state: pond })
  }
  if (path.startsWith('/api/')) return req.method === 'GET' ? res.writeHead(404).end() : json(res, 403, { error: 'forbidden' })
  try {
    const file = await readFile(join(root, normalize(path)))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(file)
  } catch { res.writeHead(404).end() }
}
const server = createServer((req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (p.endsWith('/')) p += 'index.html'
  return route(req, res, p)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })

let failed = 0, passed = 0
function check(ok, line) {
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  return ok
}
const clampRect = (r, W, H) => {
  const x = Math.max(0, Math.min(W - 1, r.x)), y = Math.max(0, Math.min(H - 1, r.y))
  return { x, y, w: Math.max(1, Math.min(W - x, r.w)), h: Math.max(1, Math.min(H - y, r.h)) }
}
// Mean RGB and a few colour counts inside a screenshot rect (CSS pixels; the shots are taken at scale css).
async function sample(file, rect, kind) {
  const img = sharp(file)
  const { width, height } = await img.metadata()
  const r = clampRect(rect, width, height)
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let n = 0, sr = 0, sg = 0, sb = 0, teal = 0, blue = 0, gold = 0, purple = 0
  for (let y = Math.floor(r.y); y < Math.floor(r.y + r.h); y++) {
    for (let x = Math.floor(r.x); x < Math.floor(r.x + r.w); x++) {
      const at = (y * info.width + x) * info.channels
      const R = data[at], G = data[at + 1], B = data[at + 2]
      n++; sr += R; sg += G; sb += B
      if (G >= 90 && B >= 90 && Math.abs(G - B) <= 30 && R < G - 20) teal++
      if (B > G + 15 && G > R + 15 && B > 105) blue++
      if (R > 170 && G > 85 && G < 200 && B < 125) gold++
      // The kiki dress's plum: blue clearly over green, not the cardigan's red or the otter's brown.
      if (B > G + 12 && B > 45 && B > R - 30) purple++
    }
  }
  return { n, r: sr / n, g: sg / n, b: sb / n, teal, blue, gold, purple, ...r, iw: info.width, ih: info.height }
}
const lum = (p) => 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b

for (const [vp, opt] of Object.entries(VPS)) {
  if (process.env.ONLY && process.env.ONLY !== vp) continue
  const { width: W, height: H } = opt.viewport
  const ctx = await browser.newContext(opt)
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => {
    const t = m.text().trim()
    if (t.startsWith('TM_')) {
      lines.push(t)
      if (process.env.DEBUG && /marlow pin/.test(t)) console.log('  ' + t)
      if (process.env.FISH_LOG && t.startsWith('TM_FISH')) console.log(`  ${((Date.now() - t0) / 1000).toFixed(2)} ${t}`)
    }
  })
  page.on('pageerror', (e) => lines.push('PAGEERROR ' + String(e)))
  const isTouch = Boolean(opt.hasTouch)
  const cdp = isTouch ? await ctx.newCDPSession(page) : null
  const frames = (n = 2) => page.evaluate((n) => new Promise((done) => {
    const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
    step()
  }), n)
  const waitLine = async (test, ms = 20000, from = 0) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.find((l, i) => i >= from && (typeof test === 'string' ? l.startsWith(test) : test(l)))
      if (hit || Date.now() > end) return hit
      await page.waitForTimeout(100)
    }
  }
  const latest = (re) => {
    for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m }
    return null
  }
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${vp}.png`), scale: 'css' })
  const touch = async (type, x, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 2, radiusY: 2, force: 1, id: 1 }] })
  }
  const down = async (x, y) => {
    if (isTouch) await touch('touchStart', x, y)
    else { await page.mouse.move(x, y); await page.mouse.down() }
    // Let the engine sample the press before the release, as a real tap does: a 70 ms hold alone can sit
    // inside one frame on a loaded host, and the shell then holds/replays the release (P2-3 labs).
    await frames(1)
    await page.waitForTimeout(70)
  }
  const up = async (x, y) => {
    if (isTouch) await touch('touchEnd', x, y)
    else await page.mouse.up()
    await frames(2)
    await page.waitForTimeout(120)
  }
  const tap = async (x, y) => { await down(x, y); await up(x, y) }
  // A shorter real tap for the lost-phase timing checks: the press is sampled, but the post-release
  // frames are skipped so the 0.6 s tap lands before the 1.9 s auto-reset on a loaded host.
  const quickTap = async (x, y) => {
    if (isTouch) { await touch('touchStart', x, y); await frames(1); await page.waitForTimeout(70); await touch('touchEnd', x, y) }
    else { await page.mouse.move(x, y); await page.mouse.down(); await frames(1); await page.waitForTimeout(70); await page.mouse.up() }
    await page.waitForTimeout(120)
  }
  lookKind = vp === 'se' ? 'cat' : vp === 'ph' ? 'otter' : 'bunny'
  lookDress = null
  lostDelay = 0
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(12000)
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(await waitLine('TM_POND ready', 20000), `${vp}: the pond room starts`)
  check(await waitLine('TM_POND loaded', 30000), `${vp}: the pond curtain lifts`)
  check(await waitLine('TM_POND marlow outfit', 30000), `${vp}: Marlow's shopkeeper outfit reports`)

  // P2-9: Marlow's hat, apron and rod. Stand at the bait shop deterministically (the room's own hook),
  // then sample the figure as drawn.
  await page.evaluate(() => { window.__tmPond = 'place 0.5,0' })
  await page.waitForTimeout(1600)
  let mb = null
  for (let i = 0; i < 50 && !mb; i++) {
    mb = latest(/TM_POND marlow box (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/)
    if (!mb) await page.waitForTimeout(100)
  }
  const outfit = latest(/TM_POND marlow outfit apron=(\w+) rod=(\w+) hat=(\w+)/)
  check(Boolean(outfit), `${vp}: Marlow's outfit probe is present`)
  if (outfit) check(outfit[1] === 'true' && outfit[2] === 'true' && outfit[3] === 'true',
    `${vp}: Marlow wears apron=${outfit[1]} rod=${outfit[2]} hat=${outfit[3]}`)
  let marlow = null
  if (mb) {
    const box = { x: +mb[1], y: +mb[2], w: +mb[3], h: +mb[4] }
    marlow = await shot('marlow')
    const px = await sample(join(out, `marlow-${vp}.png`), box)
    check(px.teal >= 30, `${vp}: Marlow's apron is drawn (teal pixels ${px.teal}, box ${box.w.toFixed(0)}x${box.h.toFixed(0)})`)
    check(px.blue >= 30, `${vp}: Marlow's hat is drawn (blue pixels ${px.blue})`)
  } else {
    check(false, `${vp}: Marlow's screen box is reported`)
  }

  // P2-9: the angler's own standing rig, floor shadow and paw over the rod.
  await page.evaluate(() => { window.__tmPond = 'spot 1' })
  check(await waitLine('TM_FISH open', 20000), `${vp}: the fishing view opens`)
  const angler = latest(/TM_FISH angler (\S+) look=(\S+) frame=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+) shadow=([\d.]+),([\d.]+) paw=(-?[\d.]+),(-?[\d.]+)/)
  check(Boolean(angler), `${vp}: the angler probe is present`)
  if (angler) {
    const wantArt = vp === 'se' ? 'angler-cat' : vp === 'ph' ? 'angler-otter' : 'angler-bunny'
    const wantKind = vp === 'se' ? 'cat' : vp === 'ph' ? 'otter' : 'bunny'
    const wantAspect = { bunny: 1520 / 2214, cat: 1740 / 2145, otter: 1640 / 2180 }[wantKind]
    check(angler[1] === wantArt, `${vp}: the angler is the visitor's baked standing rig (${angler[1]})`)
    check(angler[2] === wantKind, `${vp}: the room sent look=${wantKind} (${angler[2]})`)
    const frame = { x: +angler[3], y: +angler[4], w: +angler[5], h: +angler[6] }
    // Angler.tsx draws the rig at the kind's own frame aspect in CSS pixels; a world-aspect division squashes it.
    const ar = frame.w / frame.h
    check(Math.abs(ar - wantAspect) < 0.02, `${vp}: the angler keeps the ${wantKind} rig aspect (${ar.toFixed(3)} vs ${wantAspect.toFixed(3)})`)
    const sh = { w: +angler[7], h: +angler[8] }
    await shot('angler')
    // The feet cover the middle of the shadow, so measure the shadow alone: the test hook hides the
    // angler, rod and hat for one frame and the same real draw call shows the floor shadow over grass.
    await page.evaluate(() => { window.__tmFishShadowOnly = 1 })
    await page.waitForTimeout(450)
    await shot('angler-shadow')
    const shadowRect = { x: frame.x + frame.w / 2 - sh.w / 2, y: frame.y + frame.h * 0.945 - sh.h / 2, w: sh.w, h: sh.h }
    const right = shadowRect.x + shadowRect.w + 24 + shadowRect.w <= W
    const control = { x: right ? shadowRect.x + shadowRect.w + 24 : Math.max(0, shadowRect.x - shadowRect.w - 24), y: shadowRect.y, w: shadowRect.w, h: shadowRect.h }
    const sPx = await sample(join(out, `angler-shadow-${vp}.png`), shadowRect)
    const cPx = await sample(join(out, `angler-shadow-${vp}.png`), control)
    await page.evaluate(() => { window.__tmFishShadowOnly = 0 })
    await page.waitForTimeout(250)
    if (process.env.DEBUG) console.log('  angler', angler[0], 'shadowRect', JSON.stringify(shadowRect), 'control', JSON.stringify(control))
    check(lum(sPx) < lum(cPx) - 12, `${vp}: the angler's floor shadow is drawn (shadow luma ${lum(sPx).toFixed(1)} vs grass ${lum(cPx).toFixed(1)})`)
  }

  // FishingView.tsx RECAST_GUARD_MS: a press within 350 ms of a loss is ignored; after that it resets
  // to idle and starts charging, and that press's own release must not cast a second fish.
  lostDelay = 0
  {
    const lrFrom = lines.length
    await page.waitForTimeout(300)
    await tap(W / 2, H * 0.45)
    check(await waitLine((l) => l.startsWith('TM_FISH phase charging'), 5000, lrFrom), `${vp}: recast check: the first tap starts the meter`)
    await page.waitForTimeout(150)
    await tap(W / 2, H * 0.45)
    check(await waitLine('TM_FISH cast ', 8000, lrFrom), `${vp}: recast check: the second tap casts`)
    check(await waitLine('TM_FISH armed', 12000, lrFrom), `${vp}: recast check: the cast is armed`)
    const lrBite = await waitLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 20000, lrFrom)
    check(lrBite === 'TM_FISH bite', `${vp}: recast check: the cast bites (${lrBite})`)
    const lrLost = await waitLine('TM_FISH lost', 12000, lrFrom)
    check(Boolean(lrLost), `${vp}: recast check: the bite is missed (${lrLost})`)
    await page.waitForTimeout(100)
    const earlyFrom = lines.length
    await quickTap(W / 2, H * 0.45)
    const earlyPress = lines.slice(earlyFrom).find((l) => /^TM_FISH press lost/.test(l))
    const earlyAge = Number(/lost=([\d.]+)/.exec(earlyPress ?? '')?.[1] ?? 99)
    check(Boolean(earlyPress) && earlyAge < 0.35,
      `${vp}: recast check: the 0.15 s tap is inside the 350 ms guard (age=${earlyAge.toFixed(3)})`)
    check(!lines.slice(earlyFrom).some((l) => l.startsWith('TM_FISH phase charging')),
      `${vp}: recast check: a tap at 0.15 s after the loss does nothing`)
    const lateFrom = lines.length
    await quickTap(W / 2, H * 0.45)
    check(await waitLine('TM_FISH phase charging', 3000, lateFrom),
      `${vp}: recast check: a tap at 0.6 s after the loss starts the meter`)
    const latePress = lines.slice(lateFrom).find((l) => /^TM_FISH press lost/.test(l))
    const lateAge = Number(/lost=([\d.]+)/.exec(latePress ?? '')?.[1] ?? 0)
    check(Boolean(latePress) && lateAge >= 0.35,
      `${vp}: recast check: the 0.6 s tap is past the 350 ms guard (age=${lateAge.toFixed(3)})`)
    await page.waitForTimeout(500)
    check(!lines.slice(lateFrom).some((l) => l.startsWith('TM_FISH cast ')),
      `${vp}: recast check: releasing that tap does not cast a second fish`)
    await page.keyboard.down('Escape'); await page.waitForTimeout(180); await page.keyboard.up('Escape')
    await waitLine('TM_FISH closed', 10000)
    await page.evaluate(() => { window.__tmPond = 'spot 1' })
    check(await waitLine('TM_FISH open', 20000), `${vp}: recast check: the view reopens`)
    lines.length = 0
    await page.waitForTimeout(800)
  }

  // P2-3: a single real tap after a missed bite starts the next cast. The fixture answers the lost
  // report slowly (3.5 s), so a request still in flight must not swallow the tap once the view is idle.
  lostDelay = 3500
  const from = lines.length
  await page.waitForTimeout(300)
  await tap(W / 2, H * 0.45)
  check(await waitLine((l) => l.startsWith('TM_FISH phase charging'), 5000, from), `${vp}: a single tap starts the cast meter`)
  await page.waitForTimeout(150)
  await tap(W / 2, H * 0.45)
  check(await waitLine('TM_FISH cast ', 8000, from), `${vp}: the second tap casts`)
  check(await waitLine('TM_FISH armed', 12000, from), `${vp}: the cast is armed`)
  const missBite = await waitLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 20000, from)
  check(missBite === 'TM_FISH bite', `${vp}: the missed-bite cast bites (${missBite})`)
  const missLost = await waitLine('TM_FISH lost', 12000, from)
  check(Boolean(missLost), `${vp}: the bite is deliberately missed (${missLost})`)
  // Only idles after the lost line count: an idle probe emitted between `from` and the first tap must
  // not stand in for the post-lost reset (that made the retry tap land during the lost animation).
  const idleFrom = lines.length
  check(await waitLine('TM_FISH phase idle', 15000, idleFrom), `${vp}: the view returns to idle after the miss`)
  await page.waitForTimeout(500)
  const retry = lines.length
  await tap(W / 2, H * 0.45)
  check(await waitLine((l) => l.startsWith('TM_FISH phase charging'), 3000, retry),
    `${vp}: a single tap after a missed bite starts the cast meter (P2-3)`)
  lostDelay = 0
  // Back to a clean idle view for the golden catch.
  await page.keyboard.down('Escape'); await page.waitForTimeout(180); await page.keyboard.up('Escape')
  await waitLine('TM_FISH closed', 10000)
  await page.evaluate(() => { window.__tmPond = 'spot 1' })
  check(await waitLine('TM_FISH open', 20000), `${vp}: the view reopens for the golden catch`)
  lines.length = 0
  await page.waitForTimeout(1200)

  // P2-7: a golden trophy catch. Quick taps cast; a held touch hooks the bite.
  await page.waitForTimeout(500)
  await tap(W / 2, H * 0.45)
  await page.waitForTimeout(150)
  await tap(W / 2, H * 0.45)
  check(await waitLine('TM_FISH cast ', 8000), `${vp}: a real tap casts`)
  check(await waitLine('TM_FISH armed', 8000), `${vp}: the cast is armed`)
  await page.evaluate(() => { window.__tmFishAuto = 1 })
  const bite = await waitLine((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 20000)
  await down(W / 2, H * 0.45)
  const hooked = await waitLine((l) => l.startsWith('TM_FISH hooked'), 4000)
  await up(W / 2, H * 0.45)
  check(bite === 'TM_FISH bite' && Boolean(hooked), `${vp}: a fish bites and is hooked (${bite}, ${hooked})`)
  const reveal = await waitLine('TM_FISH reveal blobfish golden', 45000)
  check(Boolean(reveal), `${vp}: the golden catch is revealed (${reveal})`)
  await page.waitForTimeout(80)
  const ui = latest(/TM_FISH reveal_ui \S+ variant=(\w+) gold=(\w+) premium=(\w+) crown=(\w+) confetti=(\d+) card=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+) pop=([\d.]+) fish=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+) gold_alpha=([\d.]+) pill=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+) crown_rect=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)/)
  check(Boolean(ui), `${vp}: the reveal UI probe is present`)
  let lastFish = null
  if (ui) {
    const [, variant, gold, premium, crown, confetti, cx, cy, cw, ch, pop, fx, fy, fw, fh, goldAlpha, pillX, pillY, pillW, pillH, crownX, crownY, crownW, crownH] = ui
    check(variant === 'golden', `${vp}: the reveal carries variant=golden (${variant})`)
    check(gold === 'true' && Number(goldAlpha) > 0.5, `${vp}: the golden overlay node is drawn (enabled=${gold}, alpha=${goldAlpha})`)
    check(premium === 'true', `${vp}: the Premium pill node is drawn`)
    check(crown === 'true', `${vp}: the trophy crown node is drawn`)
    check(Number(pop) < 0.9, `${vp}: the card scales in (pop=${pop})`)
    lastFish = { x: +fx + +fw * 0.2, y: +fy + +fh * 0.25, w: +fw * 0.6, h: +fh * 0.5 }
    await shot('reveal')
    const px = await sample(join(out, `reveal-${vp}.png`), lastFish)
    check(px.g > 105 && px.g > px.b + 40, `${vp}: the fish body is golden, not pink (mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)}; gold pixels ${px.gold})`)
  }
  const settled = await waitLine('TM_FISH reveal_settled', 15000)
  check(Boolean(settled), `${vp}: the card settles (${settled})`)
  if (settled) check(/pop=([\d.]+)/.exec(settled)?.[1] === '1.000', `${vp}: the settled card is full size`)
  if (settled) {
    // At settle every confetti delay has elapsed: only drawn (enabled) pieces count here.
    check(/premium=true/.test(settled) && /crown=true/.test(settled), `${vp}: the settled card still draws the pill and crown`)
    check(Number(/gold_alpha=([\d.]+)/.exec(settled)?.[1]) > 0.5, `${vp}: the settled card still draws the gold overlay`)
    const pillC = /pill_colour=([\d.]+),([\d.]+),([\d.]+)/.exec(settled)
    check(pillC && +pillC[1] > 0.9 && +pillC[2] > 0.8 && +pillC[3] > 0.5 && +pillC[3] < 0.8,
      `${vp}: the Premium pill has the golden variant colour (${pillC?.slice(1).join(',')})`)
    const crownC = /crown_colour=([\d.]+),([\d.]+),([\d.]+)/.exec(settled)
    check(crownC && +crownC[1] > 0.7 && +crownC[2] > 0.5 && +crownC[3] < 0.3,
      `${vp}: the crown has the gold tint (${crownC?.slice(1).join(',')})`)
    check(/confetti=(\d+)/.exec(settled)?.[1] === '26', `${vp}: 26 confetti pieces are drawn (${/confetti=(\d+)/.exec(settled)?.[1]})`)
  }
  await page.waitForTimeout(1500)
  await shot('reveal-settled')
  if (lastFish) {
    const px = await sample(join(out, `reveal-settled-${vp}.png`), lastFish)
    check(px.g > 105 && px.g > px.b + 40, `${vp}: the settled fish is still golden (mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)})`)
  }
  if (settled) {
    // At settle the card is full size, so the probe's rects are exactly what the card draws.
    const pm = /pill=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)/.exec(settled)
    const cm = /crown_rect=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)/.exec(settled)
    if (pm) {
      const px = await sample(join(out, `reveal-settled-${vp}.png`), { x: +pm[1], y: +pm[2], w: +pm[3], h: +pm[4] })
      check(px.r > px.b + 25 && px.g > px.b + 10,
        `${vp}: the golden Premium pill is drawn (mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)})`)
    } else check(false, `${vp}: the Premium pill rect is reported`)
    if (cm) {
      // The crown art is dark gold tinted by gui.set_color; the card behind it is cream (r~255), so a
      // missing crown leaves only near-white pixels in the rect.
      const px = await sample(join(out, `reveal-settled-${vp}.png`), { x: +cm[1], y: +cm[2], w: +cm[3], h: +cm[4] })
      check(px.r < 245 && px.r > 50 && px.r > px.b + 15 && px.g > px.b + 5,
        `${vp}: the trophy crown is drawn (mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)})`)
    } else check(false, `${vp}: the crown rect is reported`)
  }

  // P2-9: an otter's equipped costume, bow and top are drawn over the baked angler at this size. The same
  // dressed otter opens at all three viewports, so the layer rects are checked scaled to each window.
  lookKind = 'otter'
  lookDress = { costume: 'kiki', bow: 'flower-crown', top: 'cardigan-red' }
  const beforeReload = lines.length
  await page.reload()
  check(await waitLine('TM_ROOM enter hall', 40000, beforeReload), `${vp}: the hall reloads for the dressed otter`)
  lines.length = 0
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(await waitLine('TM_POND loaded', 40000), `${vp}: the pond reloads for the dressed otter`)
  await page.waitForTimeout(1200)
  await page.evaluate(() => { window.__tmPond = 'spot 1' })
  check(await waitLine('TM_FISH open', 20000), `${vp}: the dressed otter opens the fishing view`)
  const layers = await waitLine('TM_FISH angler_layers', 20000)
  check(Boolean(layers), `${vp}: the angler layer probe is present`)
  if (layers) {
    const m = /kind=(\S+) costume=(\S+) bow=(\S+) top=(\S+) hat=(\S+) n=(\d+) layers=(\S+) first=(\S+) rect=(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)/.exec(layers)
    check(m?.[1] === 'otter', `${vp}: the dressed angler is an otter (${m?.[1]})`)
    check(m?.[2] === 'kiki' && m?.[3] === 'flower-crown' && m?.[4] === 'cardigan-red',
      `${vp}: the room sent costume=${m?.[2]} bow=${m?.[3]} top=${m?.[4]}`)
    check(m?.[5] === 'false', `${vp}: a costume hides the pond hat (hat=${m?.[5]})`)
    check(Number(m?.[6]) === 7, `${vp}: seven otter costume layers are drawn (${m?.[6]}: ${m?.[7]})`)
    check(/costume_kiki__body__under_top/.test(m?.[7] ?? '') && /costume_cardigan__body_cardigan-red/.test(m?.[7] ?? '') &&
      /costume_flower-crown_bow/.test(m?.[7] ?? ''), `${vp}: the dress, top and bow layers are in the plan`)
  }
  const layerRects = [...new Map(lines.filter((l) => l.startsWith('TM_FISH angler_layer ')).map((l) => {
    const r = /^TM_FISH angler_layer (\S+) (\S+) (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)/.exec(l)
    return r && { node: r[1], image: r[2], x: +r[3], y: +r[4], w: +r[5], h: +r[6] }
  }).filter(Boolean).map((r) => [r.node, r])).values()]
  check(layerRects.length === 7, `${vp}: seven layer rects are reported (${layerRects.length})`)
  await shot('angler-costume')
  const shotFile = join(out, `angler-costume-${vp}.png`)
  const centre = (r) => ({ x: r.x + r.w * 0.3, y: r.y + r.h * 0.3, w: r.w * 0.4, h: r.h * 0.4 })
  const dress = layerRects.find((r) => r.image === 'kiki_body')
  const top = layerRects.find((r) => r.image === 'costume_cardigan__body_m')
  const bow = layerRects.find((r) => r.image === 'flower-crown_bow')
  if (dress) {
    // The dress is under the cardigan (the web's under-top rule): count its plum pixels across the whole
    // layer rect instead of averaging, which the cardigan could dominate.
    const px = await sample(shotFile, { x: dress.x, y: dress.y, w: dress.w, h: dress.h })
    check(px.purple >= 30, `${vp}: the kiki dress is drawn (purple pixels ${px.purple}, mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)})`)
  } else check(false, `${vp}: the kiki dress layer rect is reported`)
  if (top) {
    const px = await sample(shotFile, centre(top))
    check(px.r > px.g + 40 && px.r > px.b + 40, `${vp}: the cardigan top is drawn (mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)})`)
  } else check(false, `${vp}: the cardigan layer rect is reported`)
  if (bow) {
    // The crown is a garland with gaps; count its gold flowers across the whole layer instead of a mean.
    const px = await sample(shotFile, { x: bow.x, y: bow.y, w: bow.w, h: bow.h })
    check(px.gold >= 5, `${vp}: the flower-crown bow is drawn (gold pixels ${px.gold}, mean rgb ${px.r.toFixed(0)},${px.g.toFixed(0)},${px.b.toFixed(0)})`)
  } else check(false, `${vp}: the flower-crown bow rect is reported`)

  // H1/H2: the rod grip is on the angler's own paw for every body, not just the bunny. The probe's
  // paw/grip are both CSS px; the check allows 2 px for the rounded art.
  for (const rodKind of ['bunny', 'cat', 'otter', 'bruce']) {
    lookKind = rodKind
    lookDress = null
    const reloadFrom = lines.length
    await page.reload()
    check(await waitLine('TM_ROOM enter hall', 40000, reloadFrom), `${vp}/${rodKind}: the hall reloads for the rod check`)
    lines.length = 0
    await page.evaluate(() => { window.__tmRoom = 'pond' })
    check(await waitLine('TM_POND loaded', 40000), `${vp}/${rodKind}: the pond reloads for the rod check`)
    await page.waitForTimeout(1000)
    await page.evaluate(() => { window.__tmPond = 'spot 1' })
    check(await waitLine('TM_FISH open', 20000), `${vp}/${rodKind}: the fishing view opens for the rod check`)
    const tackle = await waitLine(`TM_FISH tackle kind=${rodKind}`, 15000)
    check(Boolean(tackle), `${vp}/${rodKind}: the rod grip probe is present`)
    if (tackle) {
      const m = /paw=(-?[\d.]+),(-?[\d.]+) grip=(-?[\d.]+),(-?[\d.]+) dx=(-?[\d.]+) dy=(-?[\d.]+)/.exec(tackle)
      check(Boolean(m) && Math.abs(+m[5]) <= 2 && Math.abs(+m[6]) <= 2,
        `${vp}/${rodKind}: the rod grip is in the paw (dx=${m?.[5]}, dy=${m?.[6]} px)`)
    }
    await shot(`rod-${rodKind}`)
  }
  await ctx.close()
}
await browser.close()
server.close()
console.log(`\n${failed === 0 ? 'ALL OK' : 'FAILURES'}: ${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
