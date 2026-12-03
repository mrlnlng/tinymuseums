// The fishing view's lab (P2a): serves a test-hooks HTML5 bundle (tiny.test_hooks = 1) with a fixture pond API
// shaped like tools/pond-web-shots.mjs mocks it, opens it as a phone held upright (390x844 at DPR 3), and plays
// the member's fishing view through the bait pouch, buying a pack, the wager picker, the settings, the net and a
// scoop, a wagered cast on live bait with a treasure, the hook tip, the reveal's wager and chain bursts, today's
// special and a keepsake, the bucket, and chaining a catch as live bait; then a guest and a lost spot.
// Screenshots go to out/p2a/defold/<state>.png, named as the web's in out/p2a/web (tools/pond-web-shots.mjs).
// Usage: node scripts/pond-lab-fishing.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/p2a/defold')
await mkdir(out, { recursive: true })
const W = 390
const H = 844
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }

const ODDS = { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } }
const base = () => ({ pearls: 230, bait: { worm: 0, shrimp: 3, berry: 0, cupcake: 1 }, streak: 3, chain: { level: 0, pot: 0 }, lucky: 2, pity: 0,
  wageredToday: 20, moon: 'other', ownsNet: true, odds: ODDS })
const CATCH = { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, pearls: 7,
  breakdown: { base: 4, size: 1.1, variant: 2, streak: 1.25 }, isNewSpecies: true, isNewVariant: true, personalBest: true }
let member = 'm-1'
let pond = base()
let reel = null
let ticket = null, castAt = 0
const calls = []
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
async function pondRoute(req, res, path) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
  calls.push({ method: req.method, path, body })
  if (!member || req.headers['x-tm-member'] !== member) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, pond)
  if (path === '/api/pond/cast') {
    ticket = `t-${Date.now()}`; castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'big', nibbles: 0, fight: 0, treasure: Boolean(reel?.treasure),
      wager: body?.wager ? { ...body.wager, multiplier: ODDS.payouts[body.wager.tier] } : null, state: pond })
  }
  if (path === '/api/pond/reel') {
    if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
    ticket = null
    if (!body.landed) return json(res, 200, { lost: true, state: pond })
    const reply = { ...reel, state: { ...pond, streak: pond.streak + 1 } }
    pond = reply.state
    return json(res, 200, reply)
  }
  if (path === '/api/pond/bait') { pond = { ...pond, pearls: pond.pearls - 20, bait: { ...pond.bait, [body.bait]: 5 } }; return json(res, 200, { state: pond }) }
  if (path === '/api/pond/bait-chain') { pond = { ...pond, chain: { level: 1, pot: 7 } }; return json(res, 200, { state: pond }) }
  if (path === '/api/pond/scoop') {
    return json(res, 200, { catch: { ...CATCH, id: 'c-net', species: 'star-snapper', tier: 'common', variant: 'normal' }, treasure: null, wagerWon: null,
      chainPaid: null, trophyCollected: false, state: pond })
  }
  return json(res, 404, { error: 'not_found' })
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: member ? { id: member } : null })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/wallet') return member ? json(res, 200, { balance: 5, items: [], bait: {}, today: {} }) : json(res, 401, { error: 'signed_out' })
  if (path.startsWith('/api/pond/')) return pondRoute(req, res, path)
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  // 403, not 401: a refused write must not sign the member out.
  if (path.startsWith('/api/')) return req.method === 'GET' ? res.writeHead(404).end() : json(res, 403, { error: 'forbidden' })
  try {
    const file = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(file)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true }) // a phone: (pointer: coarse), so the reel starts easy (FishingView.tsx)
const lines = []
const errors = []
const t0 = Date.now()
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => {
  const text = m.text().trim()
  if (process.env.ALL) console.log('  >', text)
  // FISH_LOG=1: timestamped fishing state for diagnosing an intermittent dropped tap.
  if (process.env.FISH_LOG && text.startsWith('TM_FISH')) console.log(`  ${((Date.now() - t0) / 1000).toFixed(2)} ${text}`)
  if (text.startsWith('TM_')) lines.push(text)
  else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path') return
  else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
})
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
async function waitLine(test, ms = 20000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l, i) => (typeof test === 'string' ? l.startsWith(test) : test(l, i)))
    if (hit || Date.now() > end) return hit
    await page.waitForTimeout(100)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(100)
  await frames(2)
  await page.mouse.up()
  await frames(2)
  await page.waitForTimeout(250)
}
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) })
const water = () => press(W / 2, H * 0.45)
const lastCall = (path) => calls.filter((c) => c.path === path).at(-1)
// The first tap settles a card still revealing; the next keeps it.
async function keep(n) {
  await water()
  if (!(await waitLine(`TM_FISH kept ${n}`, 700))) await water()
  return waitLine(`TM_FISH kept ${n}`)
}

async function openView(who) {
  lines.length = 0
  await hook('__tmRoom', 'pond')
  check(await waitLine('TM_POND ready'), `${who}: the pond room starts`)
  if (who !== 'guest') await waitLine('TM_POND state', 10000)
  await hook('__tmPond', 'spot 1')
  check(await waitLine('TM_FISH open'), `${who}: the fishing view opens`)
  await page.waitForTimeout(1500)
}
// A slow screenshot can outlast the 1.25 s bite window: cast again once, without the shot.
async function castAndHook(label, tries = 3) {
  const from = lines.length
  const fresh = (test) => (l, i) => i >= from && test(l)
  // On a loaded host a retry's first tap can land during the lost-to-idle cooldown; tap again.
  let started = false, attempts = 0
  for (; attempts < 3 && !started; attempts++) {
    await water()
    started = !!(await waitLine(fresh((l) => l.startsWith('TM_FISH phase charging')), 2000))
  }
  // The retry exists only so the run can continue after a dropped tap; a tap that needs a second
  // try is the dropped-tap defect this step guards (D2-2/P2-3), so it fails here.
  check(started && attempts === 1, `a single tap starts the cast meter (tap ${attempts}, started=${started})`)
  await page.waitForTimeout(150)
  await water()
  check(await waitLine(fresh((l) => l.startsWith('TM_FISH cast '))), 'the second tap casts')
  check(await waitLine(fresh((l) => l.startsWith('TM_FISH armed')), 8000), 'the cast is armed')
  if (label) { await page.waitForTimeout(900); await shot(label) }
  await hook('__tmFishAuto', 1)
  await page.mouse.move(W / 2, H * 0.45)
  const bite = await waitLine(fresh((l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost')), 15000)
  await page.mouse.down()
  const hooked = await waitLine(fresh((l) => l.startsWith('TM_FISH hooked')), 3000)
  await page.mouse.up()
  if (!hooked && tries > 1) {
    console.log(`  (missed the bite: ${bite}; casting again)`)
    await waitLine(fresh((l) => l.startsWith('TM_FISH lost')), 5000)
    // The lost animation has to finish before the next single tap can start a cast; wait for the
    // view's idle phase rather than assuming a fixed pause (a tap during the transition is not a
    // dropped tap). Only idles after the lost line count: an idle probe emitted between the cast's
    // start and the first tap must not stand in for the post-lost reset.
    const idleFrom = lines.length
    await page.waitForTimeout(1500)
    const idle = await waitLine((l, i) => i >= idleFrom && l.startsWith('TM_FISH phase idle'), 10000)
    if (!idle) {
      // A late hook tap may have recast inside the lost animation (the web allows that after 350 ms);
      // the meter is already charging. Return to a fresh idle view so the single-tap check is still
      // measured from idle, not from a charge the hook tap already started.
      console.log('  (lost-phase recast left the meter charging; reopening for a clean single tap)')
      const closeFrom = lines.length
      await page.keyboard.down('Escape'); await page.waitForTimeout(180); await page.keyboard.up('Escape')
      await waitLine((l, i) => i >= closeFrom && l.startsWith('TM_FISH closed'), 10000)
      const openFrom = lines.length
      await hook('__tmPond', 'spot 1')
      await waitLine((l, i) => i >= openFrom && l.startsWith('TM_FISH open'), 20000)
      await page.waitForTimeout(1200)
      return castAndHook(null, tries - 1)
    }
    await page.waitForTimeout(500)
    return castAndHook(null, tries - 1)
  }
  check(bite === 'TM_FISH bite' && hooked, `a fish bites and is hooked (${bite}, ${hooked})`)
}

await page.goto(`http://127.0.0.1:${server.address().port}/`)
check(await waitLine('TM_ROOM enter hall'), 'the hall loads first')

// A member with the net, bait, a streak and a lucky charm.
await openView('member')
await shot('member-idle')
await press(83, 785)
await page.waitForTimeout(400)
await shot('member-pouch')
await press(185, 702)
check(await waitLine('TM_FISH picker'), 'call your shot opens the picker')
await page.waitForTimeout(400)
await shot('member-wager')
await press(326, 671.8)
check(await waitLine('TM_FISH wager common 20'), 'locking in calls common for 20')
await page.waitForTimeout(400)
await shot('member-locked')
await press(306, 32)
await page.waitForTimeout(400)
await shot('member-settings')
lines.length = 0
await press(200, 100)
check(await waitLine('TM_FISH easy false'), 'the settings row turns easy reel off')
await press(200, 100)
check(await waitLine('TM_FISH easy true'), 'and on again')
await press(306, 32)
await press(256, 768)
check(await waitLine('TM_FISH tool net'), 'the net tool comes out')
await page.waitForTimeout(1200)
await shot('member-net')
// The scoop opens at a catchable moment only on the first frames; wait for one to drift over the spot.
await press(W / 2, H * 0.45)
const scoop = await waitLine('TM_FISH scoop')
check(scoop, `the scoop is judged (${scoop})`)
if (scoop === 'TM_FISH scoop hit') {
  check(await waitLine('TM_FISH reveal star-snapper'), 'a hit reveals the scooped fish')
  check(lastCall('/api/pond/scoop')?.method === 'POST', 'the scoop reached POST /api/pond/scoop')
  await page.waitForTimeout(1500)
  check(await keep(1), 'the scooped fish is kept')
}
await press(W - 32, 32)
check(await waitLine('TM_FISH closed'), 'the close button leaves the view')

// Buying berries from an empty tile.
pond = base()
await hook('__tmPond', 'spot 1')
lines.length = 0
check(await waitLine('TM_FISH open'), 'buy: the view opens again')
await page.waitForTimeout(800)
await press(83, 785)
await page.waitForTimeout(300)
await press(225.5, 641)
check(await waitLine('TM_FISH bought berry'), 'an empty tile buys its pack')
check(lastCall('/api/pond/bait')?.body?.bait === 'berry', `POST /api/pond/bait sent the berry (${JSON.stringify(lastCall('/api/pond/bait')?.body)})`)
await page.waitForTimeout(500)
await shot('buy-bought')
await press(W - 32, 32)
await waitLine('TM_FISH closed')

// A legendary on live bait, called, with a treasure, today's special and the camera.
pond = { ...base(), chain: { level: 1, pot: 12 } }
reel = { catch: { ...CATCH, tier: 'legendary', species: 'blobfish', variant: 'normal', pearls: 60 }, treasure: { kind: 'pearls', pearls: 25 },
  special: { pearls: 30 }, keepsake: 'camera', wagerWon: 96, chainPaid: 24, trophyCollected: true }
lines.length = 0
await hook('__tmPond', 'spot 1')
await waitLine('TM_FISH open')
await page.waitForTimeout(1200)
await press(83, 785); await page.waitForTimeout(300)
await press(185, 702); await page.waitForTimeout(300)
await press(195, 590.8)
await press(326, 671.8)
check(await waitLine('TM_FISH wager legendary 20'), 'legendary is called for 20')
await castAndHook('reel-waiting')
const castBody = lines.find((l) => l.startsWith('TM_FISH cast_body'))
check(castBody === 'TM_FISH cast_body {"bait":"worm","chain":true,"wager":{"stake":20,"tier":"legendary"}}' ||
  /"chain":true/.test(castBody ?? '') && /"tier":"legendary"/.test(castBody ?? ''), `the cast carries the wager and the chain (${castBody})`)
await page.waitForTimeout(500)
await shot('reel-hooktip')
const revealed = await waitLine('TM_FISH reveal', 40000)
await hook('__tmFishAuto', 0)
check(revealed === 'TM_FISH reveal blobfish normal 9.4 60', `the legendary is revealed (${revealed})`)
await page.waitForTimeout(5000)
await shot('reel-reveal')
const buzz = await page.evaluate(() => window.__tmLastVibrate ?? '')
check(buzz === '[40,50,80,50,220]', `the legendary reveal buzzes as RevealCard.tsx's (${buzz})`)
check(await keep(1), 'the card keeps the catch')
check(await waitLine('TM_FISH found special'), "today's special card follows")
await page.waitForTimeout(800)
await shot('reel-special')
const tapFound = async () => {
  await waitLine('TM_FISH found_button', 5000)
  const at = (lines.filter((l) => l.startsWith('TM_FISH found_button')).at(-1) ?? 'x x 195 530').split(' ').slice(2).map(Number)
  lines.length = 0
  await press(at[0], at[1])
}
await tapFound()
check(await waitLine('TM_FISH found_closed'), 'Hooray! closes it')
await page.waitForTimeout(800)
await shot('reel-keepsake')
await waitLine('TM_FISH found_button')
await tapFound()
check(await waitLine('TM_FISH found_closed'), 'Lovely! closes the keepsake card')
await page.waitForTimeout(800)
await shot('reel-bucket')
await press(W - 32, 32)
await waitLine('TM_FISH closed')

// A common catch chained as live bait.
pond = base()
reel = { catch: { ...CATCH, tier: 'common', species: 'star-snapper', variant: 'normal' }, treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false }
lines.length = 0
await hook('__tmPond', 'spot 1')
await waitLine('TM_FISH open')
await page.waitForTimeout(1200)
await castAndHook()
check(await waitLine('TM_FISH reveal star-snapper', 40000), 'a common catch is revealed')
await hook('__tmFishAuto', 0)
await page.waitForTimeout(2500)
await shot('chain-reveal')
const offer = (await waitLine('TM_FISH chain_offer', 5000))?.split(' ').slice(2).map(Number)
check(offer, 'the card offers live bait')
await press(offer[0], offer[1])
check(await waitLine('TM_FISH chained 1'), 'use as live bait chains it')
check(lastCall('/api/pond/bait-chain')?.body?.catchId === 'c-1', `POST /api/pond/bait-chain sent the catch (${JSON.stringify(lastCall('/api/pond/bait-chain')?.body)})`)
await page.waitForTimeout(700)
await shot('chain-chained')
// Another visitor takes the spot: the view says so and the next press goes back to the bank.
lines.length = 0
await hook('__tmFishLost', 1)
check(await waitLine('TM_FISH spot_lost'), 'a lost spot is taken in')
await page.waitForTimeout(400)
await shot('spot-lost')
await water()
check(await waitLine('TM_FISH closed'), 'the next press goes back to the bank')
await hook('__tmPond', 'leave')
await waitLine('TM_ROOM enter hall', 20000)

// A guest: no purse, no pouch.
member = null
lines.length = 0
await page.reload()
check(await waitLine('TM_ROOM enter hall'), 'guest: the hall loads')
await openView('guest')
await shot('guest-idle')
check(errors.length === 0, `no script errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`)

if (failed) console.log(lines.filter((l) => !l.startsWith('TM_STATS') && !l.startsWith('TM_FISH phase')).slice(-20).join('\n'))
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
