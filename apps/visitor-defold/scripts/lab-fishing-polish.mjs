// Verify the cast, reel, bait pouch and catch reveal at desktop and phone sizes.
//
// Usage (through the shared browser gate):
//   bash .omc/gate/gate.sh node scripts/lab-fishing-polish.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-fishpolish/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/fishing-polish')
await mkdir(out, { recursive: true })

const SIZES = [
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true },
  // A narrow pointer, not a coarse one: the shell's turn card is for coarse phones, and this is the
  // portrait fishing layout the brief asks to see at 390x844.
  { id: '390x844', w: 390, h: 844, dpr: 3, touch: false },
]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
let state = FIX.state()
const answer = (method, path, query, body) => {
  if (path === '/api/events') return { status: 204 }
  if (path === '/api/pond/special') return { json: FIX.special }
  if (path === '/api/pond/feed') return { json: FIX.feed(true) }
  if (path === '/api/pond/leaderboard') return { json: FIX.leaderboard(query.get('board'), query.get('period'), true) }
  if (path === '/api/me') return { json: { member: { id: 'm-1', email: 'a@b.c' } } }
  if (path === '/api/me/slots') return { json: { slots: {} } }
  if (path === '/api/wallet') return { json: { balance: 5, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } } }
  if (path === '/api/pond/state') return { json: state }
  if (path === '/api/pond/bounties') return { json: FIX.bounties() }
  if (path === '/api/pond/dex') return { json: FIX.dex }
  if (path === '/api/pond/bait') { state = { ...state, stamps: state.stamps - 20, bait: { ...state.bait, [body.bait]: 5 } }; return { json: { state } } }
  if (path === '/api/pond/cast') return { json: { ticket: 't-1', shadow: 'big', nibbles: 1, fight: 0, treasure: false, wager: null, state } }
  if (path === '/api/pond/reel') return { json: { catch: { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 14.2, trophy: false, stamps: 7,
    breakdown: { base: 4, size: 1.1, variant: 2, streak: 1.25 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
    treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state } }
  if (path.startsWith('/api/pond/')) return { status: 404, json: { error: 'not_found' } }
  return null
}

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (path.endsWith('/')) path += 'index.html'
  try {
    if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c)
      let body = null; try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch {}
      if (path !== '/api/me' && req.headers['x-tm-member'] !== 'm-1') return json(res, 401, { error: 'signed_out' })
      const a = answer(req.method, path, new URL(req.url, 'http://x').searchParams, body)
      return a ? json(res, a.status ?? 200, a.json ?? {}) : json(res, 404, {})
    }
    let file = join(root, path)
    if (!existsSync(file) && path.startsWith('/assets/')) file = join(app, '../web/public', path)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file))
  } catch { if (!res.headersSent) res.writeHead(404); res.end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = `http://127.0.0.1:${server.address().port}/?tm=1&nodebug=1`

const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let failed = 0, passed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; else passed++ }

for (const size of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  const lines = [], all = []
  page.on('console', (m) => {
    const t = m.text().trim()
    if (/^(TM_|ERROR:(SCRIPT|GUI))/.test(t)) { lines.push(t); all.push(t) }
  })
  page.on('pageerror', (e) => { lines.push('PAGEERR ' + e.message); all.push('PAGEERR ' + e.message) })
  const waitLine = async (test, ms = 30000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
      if (hit) return hit
      await page.waitForTimeout(40)
    }
    return ''
  }
  const force = async (cmd) => {
    lines.length = 0
    await page.evaluate((c) => { window.__tmFishForce = c }, cmd)
    if (!await waitLine(`TM_FISH force ${cmd}`, 5000)) throw new Error(`${size.id}: force ${cmd} not taken`)
    await page.waitForTimeout(700)
  }

  await page.goto(url)
  if (!await waitLine('TM_ROOM enter hall', 40000)) throw new Error(`${size.id}: hall did not load`)
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  if (!await waitLine('TM_POND loaded', 40000)) throw new Error(`${size.id}: pond did not load`)
  if (!await waitLine('TM_POND state 230', 15000)) throw new Error(`${size.id}: the member's bait inventory did not load`)
  await page.waitForTimeout(1200)
  lines.length = 0
  await page.evaluate(() => { window.__tmPond = 'spot 1' })
  if (!await waitLine('TM_FISH open', 40000)) throw new Error(`${size.id}: fishing did not open`)
  await page.waitForTimeout(1200)

  await force('waiting')
  const float = [...lines].reverse().find((l) => l.startsWith('TM_FISH image float '))
  check(!!float && float.includes('bait-worm'), `${size.id}: the worm in the water is the shop's bait-worm art (${float ?? 'no probe'})`)
  const sign = [...all].reverse().find((l) => l.startsWith('TM_FISH image count.sign '))
  check(!!sign && sign.includes('fish-count-sign'), `${size.id}: the tally sign is the fish-count-sign art (${sign ?? 'no probe'})`)
  await page.screenshot({ path: join(out, `mid-cast-${size.id}.png`) })

  await force('reeling 0.55 0.6')
  check(lines.some((l) => l.startsWith('TM_FISH image reel.track fishing_ui balance-frame ')),
    `${size.id}: the reeling meter uses the fishing pack's painted track`)
  await page.screenshot({ path: join(out, `reeling-${size.id}.png`) })

  await force('pouch')
  check(!!(await waitLine('TM_FISH rect tile1 ', 3000)), `${size.id}: bait slots still have tap targets`)
  await page.screenshot({ path: join(out, `bait-pouch-${size.id}.png`) })

  await force('reveal crab uncommon shiny 14.2 no 7')
  await page.waitForTimeout(300)
  check(lines.some((l) => l.startsWith('TM_FISH image catch.frame fishing_ui card-wood ')),
    `${size.id}: the catch is shown in the fishing pack's pinned frame`)
  check(!!(await waitLine('TM_FISH card ', 3000)), `${size.id}: the catch reveal card is up`)
  await page.screenshot({ path: join(out, `catch-reveal-${size.id}.png`) })
  const errors = all.filter((line) => /^(TM_FISH err|ERROR:(SCRIPT|GUI)|PAGEERR)/.test(line))
  check(errors.length === 0, `${size.id}: no fishing layout errors${errors.length ? ` (${errors[0]})` : ''}`)
  await ctx.close()
  console.log(`captured ${size.id}`)
}
await browser.close(); server.close()
console.log(`${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
