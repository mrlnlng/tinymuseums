// Owner-QA fishing lab on the release bundle, as a guest and as a signed-in member.
//
// It opens the pond at the release bundle's deep link (the page is served at the root by the preview, so an
// init script puts /museum/pond in the address before the engine boots), opens the rules sign, watches
// today's special fish arrive, then uses "Start fishing"/the ripple, casts, waits for a bite, hooks, reels,
// keeps the catch card, recasts, and loses a fish. It runs against a preview already serving the release
// bundle on :8102 (serve-preview.mjs, proxying /api to :3000) and reports every step that differs from the
// web or gets stuck.
//
// Why the release bundle: the test-hooks bundle can force states; this one only has the always-on TM_*
// probes that ship in the release build, so the check is as close to a visitor as the probes allow.
//
// Usage: node scripts/lab-qa-pond.mjs [http://localhost:8102] [out-dir]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const base = (process.argv[2] ?? 'http://localhost:8102').replace(/\/$/, '')
const out = process.argv[3] ?? join(app, 'out/qa-pond')
mkdirSync(out, { recursive: true })
const WEB = 'http://localhost:3000'
const W = 390
const H = 844
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit', '--autoplay-policy=no-user-gesture-required'] })

// A throwaway member on the dev server. The preview forwards the browser's cookie to :3000, and cookies
// ignore the port, so the player booted at :8102 is signed in as this member.
let member = null
async function signUp() {
  const email = `qa-pond-${Date.now()}@example.test`
  const password = `qa-pond-${Math.random().toString(36).slice(2)}-Pw1`
  const r = await fetch(WEB + '/api/me/sign-up', { method: 'POST', headers: { origin: WEB, 'content-type': 'application/json', 'x-forwarded-for': `10.${Math.floor(Math.random()*200)}.${Math.floor(Math.random()*200)}.${Math.floor(Math.random()*200)}` }, body: JSON.stringify({ email, password }) })
  const body = await r.json().catch(() => null)
  const cookie = /tm_member=([^;]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1]
  if (!r.ok || !cookie || !body?.id) throw new Error(`sign-up ${r.status} ${JSON.stringify(body)}`)
  member = { id: body.id, cookie }
}

async function openPage(specialDelay = 0) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true })
  if (member) await ctx.addCookies([{ name: 'tm_member', value: member.cookie, domain: 'localhost', path: '/' }, { name: 'tm_member', value: member.cookie, domain: '127.0.0.1', path: '/' }])
  const page = await ctx.newPage()
  // A cold special response on a real network. The prefetch starts it while the room loads, so the
  // board's first paint still has today's fish (the route delay is set before the engine boots).
  if (specialDelay) await page.route('**/api/pond/special', async (route) => { await sleep(specialDelay); await route.continue() })
  const lines = [], errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (text.startsWith('TM_')) lines.push({ t: Date.now(), text })
    else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path') return
    else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  // The release bundle is served at the preview's root; boot it at the pond's real route.
  await page.addInitScript(() => { try { history.replaceState({}, '', '/museum/pond') } catch {} })
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 120000 })
  return { ctx, page, lines, errors }
}

async function waitLine(P, test, ms = 20000, from = 0) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = P.lines.slice(from).find((l) => (typeof test === 'string' ? l.text.startsWith(test) : test(l.text)))
    if (hit) return hit
    await sleep(20)
  }
  return null
}
async function tap(P, x, y) {
  await P.page.mouse.move(x, y)
  await P.page.mouse.down()
  await sleep(90)
  await P.page.mouse.up()
  await sleep(250)
}
const shot = (P, name) => P.page.screenshot({ path: join(out, `${name}.png`) })
const since = (P, from) => P.lines.slice(from).map((l) => l.text)

// The rules sign stands left of Marlow, a short walk from the gate. "Start fishing" is on the board.
const RULES_SIGN = [50, 470]
const START_FISHING = [243, 731]
async function openRules(P, who) {
  const from = P.lines.length
  await tap(P, ...RULES_SIGN)
  const show = await waitLine(P, 'TM_PANEL show rules', 10000, from)
  check(Boolean(show), `${who}: the rules sign opens the board`)
  // The special is fetched while the room loads; the board must have it as it first paints. A hit line
  // is logged by ensure_special just before enter_kind draws, a ready line by the prefetch.
  const fish = await waitLine(P, (l) => /^TM_PANEL special (hit|ready) /.test(l), 3000, from)
  const at = fish && Math.max(0, fish.t - (show?.t ?? fish.t))
  check(Boolean(fish) && at < 150, `${who}: today's fish is on the board at open (${fish ? fish.text : 'missing'}, +${at} ms)`)
  await shot(P, `${who}-rules`)
  return { show, fish, at }
}

async function fullRound(P, who) {
  // The rules sign stands a short walk right of the gate; the visitor walks up to it.
  await P.page.keyboard.down('ArrowRight'); await sleep(1300); await P.page.keyboard.up('ArrowRight')
  await sleep(500)
  // Open the rules and take the board's own "Start fishing" route to the water.
  const from = P.lines.length
  await openRules(P, who)
  // The board's first paint used the prefetch; no second request was needed to show the fish.
  check(P.lines.filter((l) => l.text === 'TM_PANEL special fetch').length === 1, `${who}: today's fish took one fetch, not one per open`)
  await tap(P, ...START_FISHING)
  const opened = await waitLine(P, 'TM_FISH open', 12000, from)
  check(Boolean(opened), `${who}: Start fishing walks to the water and opens the view (${opened?.text ?? 'stuck'})`)
  if (!opened) {
    // The board did not yield a free spot; walk and tap the nearest ripple as a visitor would.
    await P.page.keyboard.down('ArrowRight'); await sleep(3500); await P.page.keyboard.up('ArrowRight')
    await sleep(800)
    await tap(P, 300, 600)
    check(Boolean(await waitLine(P, 'TM_FISH open', 10000, from)), `${who}: the ripple opens the view instead`)
  }
  await sleep(1200)

  // Cast 1: tap to charge, tap again to release. The armed line names the member/guest.
  let fromCast = P.lines.length
  await tap(P, W / 2, H * 0.45)
  await sleep(350)
  // The release bundle has no phase probe; a charge that has not cast is the web's first tap.
  check(!P.lines.slice(fromCast).some((l) => l.text.startsWith('TM_FISH cast ')), `${who}: the first tap charges and does not cast`)
  await sleep(150)
  await tap(P, W / 2, H * 0.45)
  const cast1 = await waitLine(P, 'TM_FISH cast ', 5000, fromCast)
  check(Boolean(cast1), `${who}: the second tap casts (${cast1?.text ?? 'no cast'})`)
  const armed1 = await waitLine(P, 'TM_FISH armed', 20000, fromCast)
  const waitMs = armed1 && cast1 ? armed1.t - cast1.t : -1
  check(Boolean(armed1) && (who === 'guest' ? armed1.text.includes('guest') : armed1.text.includes('member')),
    `${who}: the cast is armed (${armed1?.text ?? 'stuck'}; ${waitMs} ms after the cast)`)
  if (who === 'member' && waitMs > 2000) console.log(`  (member cast waited ${waitMs} ms for POST /api/pond/cast)`)

  // Bite: press and hold at the centre; the first press hooks, the hold is the reel.
  const fromBite = P.lines.length
  const bite = await waitLine(P, (l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 15000, fromBite)
  check(bite?.text === 'TM_FISH bite', `${who}: a fish bites (${bite?.text ?? 'no bite'})`)
  await P.page.mouse.move(W / 2, H * 0.45)
  await P.page.mouse.down()
  const hooked = await waitLine(P, 'TM_FISH hooked', 2500, fromBite)
  check(Boolean(hooked), `${who}: the bite is hooked (${hooked?.text ?? 'missed'})`)
  // Reel: 260 ms on, 240 ms off, easing the tension while the progress climbs.
  const fromReel = P.lines.length
  let down = true, outcome = null
  for (let i = 0; i < 90 && !outcome; i++) {
    await sleep(down ? 260 : 240)
    if (down) await P.page.mouse.up(); else await P.page.mouse.down()
    down = !down
    outcome = P.lines.slice(fromReel).find((l) => /^TM_FISH (reveal|reel lost|lost )/.test(l.text))
  }
  await P.page.mouse.up()
  check(outcome?.text.startsWith('TM_FISH reveal'), `${who}: the fish is landed and revealed (${outcome?.text ?? 'stuck reeling'})`)
  await sleep(1300)
  await shot(P, `${who}-reveal`)

  // Keep the catch card: the first tap settles it, the next banks it. A card that needs the tap twice is
  // the web's RevealCard advance, not a dropped press.
  const fromKeep = P.lines.length
  await tap(P, W / 2, H * 0.45)
  if (!(await waitLine(P, 'TM_FISH kept 1', 900, fromKeep))) await tap(P, W / 2, H * 0.45)
  check(Boolean(await waitLine(P, 'TM_FISH kept 1', 2500, fromKeep)), `${who}: a tap keeps the catch`)
  await shot(P, `${who}-kept`)

  // Recast after the card.
  const fromRecast = P.lines.length
  await tap(P, W / 2, H * 0.45)
  await sleep(250)
  await tap(P, W / 2, H * 0.45)
  const recast = await waitLine(P, 'TM_FISH armed', 12000, fromRecast)
  check(Boolean(recast), `${who}: a fresh cast starts after the catch (${recast?.text ?? 'stuck'})`)

  // Lose one: wait out the bite window and check the lost toast, then cast again after it.
  const fromLost = P.lines.length
  const miss = await waitLine(P, (l) => l === 'TM_FISH bite' || l.startsWith('TM_FISH lost'), 15000, fromLost)
  const lost = await waitLine(P, 'TM_FISH lost', 5000, fromLost)
  check(Boolean(lost), `${who}: a fish gets away (${lost?.text ?? 'no lost banner'}; bite ${miss?.text ?? 'none'})`)
  await shot(P, `${who}-lost`)
  await sleep(600)
  const fromAgain = P.lines.length
  await tap(P, W / 2, H * 0.45)
  await sleep(250)
  await tap(P, W / 2, H * 0.45)
  check(Boolean(await waitLine(P, 'TM_FISH armed', 12000, fromAgain)), `${who}: a cast after a lost fish works`)

  // Close the view.
  await tap(P, W - 32, 32)
  check(Boolean(await waitLine(P, 'TM_FISH closed', 5000, fromAgain)), `${who}: the close button leaves the view`)
  return { lines: since(P, 0), errors: P.errors }
}

// ---- guest ----
{
  const P = await openPage(1500)
  check(Boolean(await waitLine(P, 'TM_POND loaded', 30000)), 'guest: the pond room opens')
  const ready = await waitLine(P, 'TM_PANEL special ready', 30000)
  const fetch = P.lines.find((l) => l.text === 'TM_PANEL special fetch')
  check(Boolean(ready) && Boolean(fetch) && fetch.t <= ready.t, `guest: today's fish is fetched while the room loads (${ready && fetch ? ready.t - fetch.t : -1} ms)`)
  const r = await fullRound(P, 'guest')
  check(r.errors.length === 0, `guest: no script errors${r.errors.length ? ': ' + r.errors.slice(0, 4).join(' | ') : ''}`)
  await P.ctx.close()
}

// ---- member ----
try {
  await signUp()
  const P = await openPage(1500)
  check(Boolean(await waitLine(P, 'TM_POND member ' + member.id, 30000)), 'member: the pond knows the member')
  const readyM = await waitLine(P, 'TM_PANEL special ready', 30000)
  const fetchM = P.lines.find((l) => l.text === 'TM_PANEL special fetch')
  check(Boolean(readyM) && Boolean(fetchM) && fetchM.t <= readyM.t, `member: today's fish is fetched while the room loads (${readyM && fetchM ? readyM.t - fetchM.t : -1} ms)`)
  // The member's /api/me set_member must not drop the prefetch: it is retried if it is.
  check(!P.lines.some((l) => l.text.startsWith('TM_PANEL special failed')), 'member: the sign-in reset does not drop today\'s fish')
  const r = await fullRound(P, 'member')
  const calls = r.lines.filter((l) => /TM_FISH cast_body|TM_FISH armed member/.test(l))
  check(calls.some((l) => l.includes('cast_body')), `member: the cast posts to the pond (${calls[0] ?? 'no cast_body'})`)
  check(r.errors.length === 0, `member: no script errors${r.errors.length ? ': ' + r.errors.slice(0, 4).join(' | ') : ''}`)
  await P.ctx.close()
} catch (e) {
  check(false, `member: sign-in and round (${e instanceof Error ? e.message : String(e)})`)
}

await browser.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
