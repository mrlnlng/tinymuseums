// A visit round the branching hall in a test-hooks bundle, with the labs' fixture paintings: walks by key, tap and
// drag, then everything there is to tap, and the doors out and back.
//   node scripts/lab-hall-tour.mjs <bundle> <outdir> <WIDTHxHEIGHT> [walk,things,people,doors]
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serve } from './staged-server.mjs'
import { artistPieces, bootstrap, guestNotes, hallPage } from './fixture-hall.mjs'

const [bundle, out, size, parts = 'walk,things,doors'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
const app = fileURLToPath(new URL('..', import.meta.url)), live = mkdtempSync(join(tmpdir(), 'hall-tour-'))
cpSync(resolve(bundle), live, { recursive: true })
for (const d of ['assets/pieces', 'out/fixture-media/pieces']) if (existsSync(join(app, d))) cpSync(join(app, d), join(live, 'pieces'), { recursive: true, force: false })
const site = await serve(live)
site.api = async (path, req) => {
  if (path === '/api/bootstrap') return [200, JSON.parse(bootstrap())]
  if (path === '/api/me') return [200, { member: null }]
  if (path === '/api/guestboard') return [200, guestNotes()]
  if (path === '/api/hall') return [200, JSON.parse(hallPage(req.url))]
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  return artist ? [200, JSON.parse(artistPieces(artist[1]))] : [404, { error: 'off' }]
}
const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist'] })
const phone = Math.min(W, H) < 500
const context = await browser.newContext({ viewport: { width: W, height: H }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 })
await context.addInitScript(() => { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); localStorage.setItem('tm.account.nudge', '1') })
const page = await context.newPage()
const lines = []
let failed = 0
page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR:SCRIPT|TM_HALL_FAIL|traceback/.test(t)) { failed++; console.log('FAIL script error', t.slice(0, 300)) } })
page.on('pageerror', (e) => { failed++; console.log('FAIL page error', e.message) })
mkdirSync(out, { recursive: true })

const wait = (ms) => page.waitForTimeout(ms)
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); return ok }
const seen = async (re, from, ms = 4000) => { for (const end = Date.now() + ms; ;) { const l = lines.slice(from).find((t) => re.test(t)); if (l || Date.now() > end) return l; await wait(50) } }
const hook = (h) => page.evaluate((v) => { window.__tmHook = v }, h)
const shot = (name) => page.screenshot({ path: join(out, `${name}-${size}.png`) })
async function world() {
  const from = lines.length
  await hook('world')
  if (!await seen(/^TM_WORLD character/, from)) return null
  const w = { items: {} }
  for (const l of lines.slice(from)) {
    const [, kind, ...r] = l.split(' ')
    if (!l.startsWith('TM_WORLD')) continue
    if (kind === 'camera') w.camera = r.map(Number)
    else if (kind === 'character') w.me = { x: +r[0], y: +r[1] }
    else w.items[r[0]] = { name: r[1], x: +r[2], y: +r[3], w: +r[4], h: +r[5] }
  }
  return w
}
const go = async (place) => { await hook(`goto:${place}`); await wait(1200) }
// Taps the item at (u, v) of its art, u from its left and v up from its foot.
async function tap(key, u = 0.5, v = 0.5) {
  const w = await world(), it = w?.items[key]
  if (!it) { check(false, `${key} is on the wall`); return lines.length }
  const [cx, cy, vw, vh] = w.camera
  const c = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const x = c.x + ((it.x + (u - 0.5) * it.w - cx) / vw + 0.5) * c.w, y = c.y + (0.5 - (it.y + (v - 0.5) * it.h - cy) / vh) * c.h
  if (x < 0 || x > W || y < 0 || y > H) check(false, `${key} is in view (${x | 0}, ${y | 0})`)
  const from = lines.length
  if (phone) await page.touchscreen.tap(x, y); else { await page.mouse.move(x, y); await page.mouse.down(); await wait(60); await page.mouse.up() }
  return from
}
const picked = (from) => lines.slice(from).filter((l) => /^TM_(PICK|TAP|WALK)/.test(l)).join(' ; ') || 'nothing picked'
async function tapFor(key, re, what, u, v, ms) { const from = await tap(key, u, v); const l = await seen(re, from, ms); check(l, `${what}: ${l ?? picked(from)}`); return !!l }

await page.goto(`${site.base}/museum?nodebug`)
check(await seen(/^TM_READY/, 0, 60000), 'the hall loads')
await seen(/^TM_INTRO done/, 0, 15000)
await wait(1500)
const turn = page.getByText('Keep playing sideways')
if (W > H && phone && await turn.isVisible().catch(() => false)) { await turn.tap(); await wait(1000) }

if (parts.includes('walk')) {
  if (!phone) for (const [key, axis, sign] of [['ArrowUp', 'y', 1], ['ArrowRight', 'x', 1], ['ArrowDown', 'y', -1], ['ArrowLeft', 'x', -1], ['w', 'y', 1], ['d', 'x', 1], ['s', 'y', -1], ['a', 'x', -1]]) {
    await go('hero'); const a = (await world()).me
    await page.keyboard.down(key); await wait(500); await page.keyboard.up(key); await wait(300)
    const b = (await world()).me
    check((b[axis] - a[axis]) * sign > 1, `${key} walks: ${a.x.toFixed(1)},${a.y.toFixed(1)} to ${b.x.toFixed(1)},${b.y.toFixed(1)}`)
  }
  await go('hero'); let a = (await world()).me
  if (phone) await page.touchscreen.tap(W * 0.75, H * 0.82); else await page.mouse.click(W * 0.3, H * 0.85)
  await wait(2500); let b = (await world()).me
  check(Math.hypot(b.x - a.x, b.y - a.y) > 1, `a tap on the floor walks there: ${b.x.toFixed(1)},${b.y.toFixed(1)}`)
}

if (parts.includes('things')) {
  await go('cafe')
  await tapFor('c6', /^TM_PICK cafe-cat/, 'the café cat', 0.45, 0.7)
  await go('cafe')
  if (await tapFor('c7', /^TM_CUP held/, 'the matcha comes to the paw')) { await go('cafe'); await tapFor('c7', /^TM_CUP away/, 'and goes home') }
  await go('fun')
  if (await tapFor('b3', /^TM_SIT seated/, 'the beanbag seats the visitor', 0.22, 0.3, 6000)) { await wait(1000); await shot('seated'); await tapFor('b3', /^TM_SIT standing/, 'and lets them up', 0.22, 0.3) }
  await go('photo')
  await tapFor('booth-bow', /^TM_PICK booth prop/, 'a photo booth prop'); await wait(800); await shot('booth')
  await go('gift')
  await tapFor('g6', /^TM_PICK gift-shop-button/, 'the gift shop button')
  await go('hero')
  await tapFor('p3', /^TM_TAP_ART|^TM_VIEWER/, 'a painting opens large'); await wait(1500); await shot('viewer')
  await page.keyboard.press('Escape'); await wait(800)
  await go('46,68'); const w = await world()
  const statue = Object.keys(w.items).find((k) => /^s\d+$/.test(k) && Math.abs(w.items[k].x - w.camera[0] + w.camera[2] * 0.15) < w.camera[2] * 0.3 && Math.abs(w.items[k].y - w.camera[1]) < w.camera[3] * 0.45)
  if (check(statue, 'a statue is in view')) await tapFor(statue, /^TM_PICK pedestal/, 'the statue answers', 0.5, 0.6)
  // The helmet and the hidden coin, wherever this visit put them ("where" gives world units; the floor in front is lower).
  const from = lines.length
  await hook('where'); await seen(/^TM_WHERE character/, from)
  const spot = (name) => { const l = lines.slice(from).find((t) => t.startsWith(`TM_WHERE ${name} `)); return l && l.split(' ').slice(2).map(Number) }
  const stand = spot('helm-stand'), coin = spot('coin')
  if (check(stand, 'a statue place holds the helmet')) {
    await go(`${stand[0] + 1},${(stand[1] - stand[3] / 2) / 0.6427876 - 1.5}`)
    const key = Object.entries((await world()).items).find(([, it]) => Math.abs(it.x - stand[0]) < 0.6 && it.name.startsWith('pedestal-4'))?.[0]
    if (check(key, 'its stand is in view') && await tapFor(key, /^TM_HELM held/, 'the helmet goes on', 0.5, 0.75)) { await wait(500); await shot('helmet'); await tapFor(key, /^TM_HELM away/, 'and goes back', 0.5, 0.6) }
  }
  if (check(coin, 'the coin is hidden somewhere')) {
    await go(`${coin[0]},${(coin[1] - 2.5) / 0.6427876 - 2}`)
    const w2 = await world(), hit = Object.entries(w2.items).find(([k]) => k === 'kh') ?? Object.entries(w2.items).find(([k]) => k === 'k')
    if (check(hit, 'the coin is in view')) await tapFor(hit[0], /^TM_(PICK coin|COIN)/, 'the coin is found')
    await wait(1500); await page.keyboard.press('Escape'); await wait(500)
  }
  await go('home')
  await tapFor('md', /^TM_DOOR home locked/, "a guest finds the member's door locked", 0.5, 0.4, 8000)
}

if (parts.includes('people')) {
  const close = async () => { for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); await wait(600) } }
  await go('help'); await tapFor('help-cat-1', /^TM_SHEET help/, 'the help cat opens the guide', 0.5, 0.5); await wait(800); await shot('help'); await close()
  await go('fun'); await tapFor('b1', /^TM_GB screen/, 'the guest board opens', 0.5, 0.5, 8000); await wait(1500); await shot('guestboard'); await close()
  await go('fun'); await tapFor('b3', /^TM_PICK computer/, 'the computer opens the games', 0.7, 0.5); await wait(3000); await shot('computer'); await close()
  await go('auction'); await tapFor('sothebys-desk', /^TM_TALK npc sprig/, 'Sothebys answers at the desk', 0.5, 1.15); await wait(1500); await shot('sothebys'); await close()
  await go('entrance'); await tapFor('hall-christmas-tree', /^TM_PICK hall-christmas-tree/, 'the tree answers', 0.5, 0.6); await wait(1500); await shot('tree'); await close()
  // The museum map's own trips, each from the far end of the building.
  for (const spot of ['entrance', 'gallery', 'cafe', 'giftShop', 'odyssey', 'ochre']) {
    await go(spot === 'giftShop' || spot === 'ochre' ? 'entrance' : 'gift')
    let from = lines.length
    await page.evaluate(() => { window.__tmMapCmd = 'open' })
    if (!check(await seen(/^TM_MAPCARD open/, from, 6000), `the map opens for ${spot}`)) continue
    await wait(700)
    const box = [...lines].reverse().find((l) => l.startsWith(`TM_MAPCARD spot ${spot} `))
    if (!check(box, `${spot} is on the map`)) { await close(); continue }
    const [x, y, w, h] = box.split(' ').slice(3).map(Number)
    const c = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, k: r.width / (window.__tmLayout?.w || r.width) } })
    from = lines.length
    const px = c.x + (x + w / 2) * c.k, py = c.y + (y + h / 2) * c.k
    if (phone) await page.touchscreen.tap(px, py); else await page.mouse.click(px, py, { delay: 60 })
    const got = await seen(spot === "odyssey" ? /^TM_(ODYSSEY|DOOR odyssey|PASSAGE|OVERLAY)/ : new RegExp(`^TM_MAPTRIP (reach|arrive|set) ${spot}`), from, 15000)
    check(got, `the map takes the visitor to ${spot}: ${lines.slice(from).filter((l) => /^TM_MAP/.test(l)).slice(0, 4).join(' ; ')}`)
    await wait(1800); await shot(`map-${spot}`); await close()
  }
}

if (parts.includes('doors')) {
  // from=pond is not an address the site gives out; only the atelier's is.
  for (const [place, key, re, name] of [['atelier', 'd1', /^TM_DOOR atelier enter/, 'atelier'], ['pond', 'd2', /^TM_DOOR pond enter/, 'pond']]) {
    await page.keyboard.press('Escape'); await go(place)
    if (await tapFor(key, re, `the ${name} door opens`, 0.5, 0.4, 8000)) {
      await wait(6000); await shot(`in-${name}`)
      const from = lines.length
      await page.goto(`${site.base}/museum?nodebug&from=${name}`) // the address the room's own way out leads to
      check(await seen(/^TM_READY/, from, 25000), `back from the ${name}`); await wait(5000)
      const w = await world(), door = w?.items[key]
      if (name === 'atelier') check(door && Math.abs(door.x - w.me.x) < 4, `the visitor is at the ${name} door again: ${JSON.stringify(w?.me)} door ${door?.x}`)
      await shot(`back-${name}`)
    }
  }
  await go('odyssey')
  await tapFor('od', /^TM_DOOR odyssey enter|^TM_PICK odyssey-door/, 'The Odyssey Dash door', 0.5, 0.4, 8000)
}
await shot('end')
console.log(failed ? `FAILED ${failed}` : 'PASSED')
await browser.close()
rmSync(live, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
