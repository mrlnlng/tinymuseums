// A visit round the side-on hall in a test-hooks bundle, with the labs' fixture paintings. Everything is walked by real
// keys (a desktop) or real touches (a phone); the "goto:" hook only sets the visitor down where a check starts.
//   node scripts/lab-hall-tour.mjs <bundle> <outdir> <WIDTHxHEIGHT> [walk,loop,view,things,people,map,doors,slots1,slots26,slots45]
// Places are in a room's own units (lua/hall_plan_data.lua): `rx` from its left end, `up` above its floor.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serve } from './staged-server.mjs'
import { artistPieces, bootstrap, guestNotes, hallPage, hallPlace, HALL_ROOMS, HALL_UNIT as U } from './fixture-hall.mjs'

const [bundle, out, size, parts = 'walk,loop,view,things,people,map,doors,slots1,slots26,slots45'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
const app = fileURLToPath(new URL('..', import.meta.url)), live = mkdtempSync(join(tmpdir(), 'hall-tour-'))
cpSync(resolve(bundle), live, { recursive: true })
for (const d of ['assets/pieces', 'out/fixture-media/pieces']) if (existsSync(join(app, d))) cpSync(join(app, d), join(live, 'pieces'), { recursive: true, force: false })
const site = await serve(live)
const MEMBER = '11111111-1111-4111-8111-111111111111', ROOM = 'r-tour'
let member = false, slots = 26
site.api = async (path, req) => {
  const url = new URL(req.url, 'http://x')
  if (path === '/api/bootstrap') return [200, { ...JSON.parse(bootstrap()), ...(url.searchParams.get('room') === ROOM && { room: { slug: ROOM, theme: 'cozy', width: 12, ownerName: 'Lab', open: true, canEdit: true, placements: [] } }) }]
  if (path === '/api/me') return [200, { member: member ? { id: MEMBER, email: 'm@example.test' } : null }]
  if (member && path === '/api/me/slots') return [200, { slots: {} }]
  if (member && path === '/api/wallet') return [200, { balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } }]
  if (member && path === '/api/rooms/home') return [200, { slug: ROOM }]
  if (member && path === `/api/rooms/${ROOM}`) return [200, { slug: ROOM, theme: 'cozy', kind: 'personal', published: [], canEdit: true, open: true, draft: [], draftVersion: 1 }]
  if (path === '/api/guestboard') return [200, guestNotes()]
  if (path === '/api/hall') return [200, JSON.parse(hallPage(req.url, slots))]
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  return artist ? [200, JSON.parse(artistPieces(artist[1]))] : [404, { error: 'off' }]
}
const browser = await chromium.launch({ args: [...(process.env.TM_GPU ? ['--use-angle=gl-egl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist'] })
const phone = Math.min(W, H) < 500
const context = await browser.newContext({ viewport: { width: W, height: H }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 })
await context.addInitScript(() => { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); localStorage.setItem('tm.account.nudge', '1') })
const page = await context.newPage()
const cdp = await context.newCDPSession(page)
const lines = []
let failed = 0
page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR:SCRIPT|TM_HALL_FAIL|traceback/.test(t)) { failed++; console.log('FAIL script error', t.slice(0, 300)) } })
page.on('pageerror', (e) => { failed++; console.log('FAIL page error', e.message) })
mkdirSync(out, { recursive: true })

const wait = (ms) => page.waitForTimeout(ms)
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); return !!ok }
const seen = async (re, from, ms = 4000) => { for (const end = Date.now() + ms; ;) { const l = lines.slice(from).find((t) => re.test(t)); if (l || Date.now() > end) return l; await wait(30) } }
// The game takes the hook on its next frame, which a slow machine may be a while in drawing.
const hook = async (h) => { await page.evaluate((v) => { window.__tmHook = v }, h); await page.waitForFunction(() => !window.__tmHook, null, { timeout: 15000 }).catch(() => {}) }
const shot = (name) => page.screenshot({ path: join(out, `${name}-${size}.png`) })
const canvas = () => page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, k: r.width / (window.__tmLayout?.w || r.width) } })

// Where the visitor is and what is drawn near them, or null when the hall is not running.
async function world(ms = 3000) {
  const from = lines.length
  await hook('world')
  if (!await seen(/^TM_WORLD character/, from, ms)) return null
  const w = { items: {}, at: Date.now() }
  for (const l of lines.slice(from)) {
    const [, kind, ...r] = l.split(' ')
    if (!l.startsWith('TM_WORLD')) continue
    if (kind === 'camera') w.camera = r.map(Number)
    else if (kind === 'character') {
      const i = Math.floor(+r[0] / U / 4000)
      Object.assign(w, { x: +r[0], y: +r[1], room: HALL_ROOMS[i], rx: +r[0] / U - i * 4000, up: +r[1] / U })
    } else w.items[r[0]] = { name: r[1], x: +r[2], y: +r[3], w: +r[4], h: +r[5] }
  }
  return w
}
const say = (w) => w ? `${w.room} ${w.rx.toFixed(0)},${w.up.toFixed(0)}` : 'nowhere'
const face = () => lines.filter((l) => /^TM_FACE (left|right)/.test(l)).at(-1)?.slice(8)
const is = (w, room, rx, up = 0, slack = 45) => !!w && w.room === room && Math.abs(w.rx - rx) <= slack && Math.abs(w.up - up) <= 2
const same = (a, b) => !!a && !!b && a.room === b.room && Math.abs(a.rx - b.rx) < 0.5 && Math.abs(a.up - b.up) < 0.5
const go = async (room, rx, up = 0) => { await hook(`goto:${hallPlace(room, rx, up)}`); await wait(500) }

// Input ------------------------------------------------------------------------------------------------

async function press(key) { await page.keyboard.down(key); await wait(90); await page.keyboard.up(key); await wait(60) }
// Holds keys until `until` says so (or `ms` is up), and returns where the visitor was all the while.
async function hold(keys, until, ms = 9000) {
  const trace = [await world()]
  for (const k of keys) await page.keyboard.down(k)
  for (const end = Date.now() + ms; Date.now() < end;) { const w = await world(); trace.push(w); if (until?.(w)) { trace.done = true; break } }
  for (const k of keys) await page.keyboard.up(k)
  await wait(150)
  return trace
}
async function touch(type, x, y) { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }) }
async function tapAt(x, y) {
  if (phone) { await touch('touchStart', x, y); await wait(90); await touch('touchEnd') } else { await page.mouse.move(x, y); await page.mouse.down(); await wait(90); await page.mouse.up() }
}
// The page's stick, by a thumb: x right, y down. Returns the trace, as hold does.
async function stick(x, y, until, ms = 9000) {
  const b = await page.locator('#tm-joy-base').boundingBox()
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2, trace = [await world()]
  await touch('touchStart', cx, cy); await wait(60); await touch('touchMove', cx + x * b.width / 2, cy + y * b.height / 2)
  for (const end = Date.now() + ms; Date.now() < end;) { const w = await world(); trace.push(w); if (until?.(w)) { trace.done = true; break } }
  await touch('touchEnd'); await wait(150)
  return trace
}
// Where a world point is on the page, and whether it is on the canvas.
async function screen(w, x, y) {
  const c = await canvas(), [cx, cy, vw, vh] = w.camera
  const at = { x: c.x + ((x - cx) / vw + 0.5) * c.w, y: c.y + (0.5 - (y - cy) / vh) * c.h, c }
  at.seen = at.x >= c.x && at.x <= c.x + c.w && at.y >= c.y && at.y <= c.y + c.h
  return at
}
// Taps the item at (u, v) of its art, u from its left and v up from its foot. Returns the line count from before.
async function tap(key, u = 0.5, v = 0.5) {
  const w = await world(), it = w?.items[key]
  if (!it) { check(false, `${key} is on view from ${say(w)}`); return lines.length }
  const at = await screen(w, it.x + (u - 0.5) * it.w, it.y + (v - 0.5) * it.h)
  if (!at.seen) check(false, `${key} is in view from ${say(w)} (${at.x | 0}, ${at.y | 0})`)
  const from = lines.length
  await tapAt(at.x, at.y)
  return from
}
const picked = (from) => lines.slice(from).filter((l) => /^TM_(PICK|TAP|WALK|TALK)/.test(l)).join(' ; ') || 'nothing picked'
async function tapFor(key, re, what, u, v, ms) { const from = await tap(key, u, v), l = await seen(re, from, ms); return check(l, `${what}: ${l ?? picked(from)}`) }
async function settle(ms = 9000) {
  let last = await world()
  for (const end = Date.now() + ms; Date.now() < end;) { await wait(180); const w = await world(); if (same(last, w)) return w; last = w }
  return last
}
// Taps the bare floor (or, `up`, the stair or the deck) at rx in this room, or as far that way as the view shows,
// again from each new view until there.
async function tapTo(rx, up = 0) {
  const trace = []
  for (let i = 0; i < 8; i++) {
    const w = await world()
    trace.push(w)
    if (Math.abs(w.rx - rx) <= 25 && Math.abs(w.up - up) <= 2) { trace.done = true; break }
    const base = HALL_ROOMS.indexOf(w.room) * 4000, [cx, , vw] = w.camera
    const left = (cx - vw / 2) / U - base + 30, right = (cx + vw / 2) / U - base - 30
    const x = Math.max(left, Math.min(right, rx)), high = up || w.up > 0 && !up && x > STAIR[w.room][0][0] ? stairUp(w.room, x) : 0
    const at = await screen(w, (base + x) * U, (high ? high - 12 : -45) * U)
    if (!at.seen) { trace.why = `${x},${high} is out of view from ${say(w)}`; break }
    const from = lines.length
    await tapAt(at.x, at.y)
    if (!await seen(/^TM_WALK/, from, 1500)) { trace.why = `the tap at ${x.toFixed(0)},${up}: ${picked(from)}`; if (!/TM_TALK/.test(trace.why)) break; await press('Escape') }
    for (const end = Date.now() + 9000; Date.now() < end;) { await wait(120); const n = await world(); trace.push(n); if (same(n, trace.at(-2))) break }
  }
  return trace
}
// To rx along the floor the visitor is on, by key or by touch.
async function walkTo(rx) {
  if (phone) return tapTo(rx)
  const w = await world()
  if (Math.abs(w.rx - rx) <= 20) return Object.assign([w], { done: true })
  const right = w.rx < rx
  return hold([right ? 'ArrowRight' : 'ArrowLeft'], (n) => right ? n.rx >= rx - 20 : n.rx <= rx + 20)
}
const enters = async (room, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end;) { const w = await world(); if (w?.room === room) return w; await wait(60) } return world() }
// Through a passage: E beside it, or a tap on its opening, over the head of a visitor who may stand before it.
async function through(portal, to) {
  if (phone) await tap(`way-${portal}`, 0.5, 0.8); else await press('KeyE')
  await enters(to)
  return settle()
}

// Paths ------------------------------------------------------------------------------------------------

// The main stair as BRIEF.md draws it, and the back stair, which has the same rise from rx 1295.
const STAIR = { great: [[616, 0], [780, 140], [878, 140], [1042, 280]], green: [[1295, 0], [1459, 140], [1557, 140], [1721, 280]] }
// How high the stair or its deck is at rx.
function stairUp(room, rx) {
  const line = STAIR[room], i = line.findIndex(([x]) => x > rx)
  if (i < 1) return i ? 280 : 0
  const [x0, u0] = line[i - 1], [x1, u1] = line[i]
  return u0 + (u1 - u0) * (rx - x0) / (x1 - x0)
}
function on(w) {
  const line = STAIR[w.room]
  if (Math.abs(w.up) < 2 || line && Math.abs(w.up - 280) < 2 && w.rx >= line[3][0] - 2) return true
  return !!line && line.slice(1).some(([x1, u1], i) => { const [x0, u0] = line[i]; return w.rx >= x0 - 2 && w.rx <= x1 + 2 && Math.abs(w.up - u0 - (u1 - u0) * (w.rx - x0) / (x1 - x0)) < 3 })
}
// Every step of a walk in one room is on a surface, and none is longer than a walk of that time.
function steady(trace, what) {
  const t = trace.filter(Boolean), off = t.find((w) => !on(w))
  const jump = t.slice(1).find((w, i) => w.room === t[i].room && Math.hypot(w.rx - t[i].rx, w.up - t[i].up) > 0.3 * (w.at - t[i].at) * 1.3 + 60)
  check(!off && !jump, `${what}: feet stay on the floor and the stair, with no jump${off ? `: off at ${say(off)}` : ''}${jump ? `: a jump to ${say(jump)}` : ''}`)
}
// A fixed camera: only a few positions, and none again once left on a walk one way.
function fixed(trace, what, most) {
  const views = trace.filter(Boolean).map((w) => w.camera[0].toFixed(2)).filter((v, i, all) => v !== all[i - 1])
  check(views.length <= most && new Set(views).size === views.length, `${what}: the view holds still but for ${views.length - 1} cuts (at most ${most - 1}, none back)`)
}

async function load(query = '') {
  const from = lines.length
  await page.goto(`${site.base}/museum?nodebug${query}`)
  const ready = check(await seen(/^TM_READY/, from, 60000), `the hall loads${query}`)
  if (!query) await seen(/^TM_INTRO done/, from, 15000)
  await wait(1200)
  const turn = page.getByText('Keep playing sideways')
  if (W > H && phone && await turn.isVisible().catch(() => false)) { await turn.tap(); await wait(1000) }
  return ready
}
async function closeViewer(from) {
  if (phone) {
    const hits = await seen(/^TM_VIEWER hits .*close:/, from), c = await canvas()
    const [x, y, w, h] = (/close:([-\d.,]+)/.exec(hits ?? '')?.[1] ?? '').split(',').map(Number)
    if (!check(h > 0, 'the viewer has a close button')) return
    await tapAt(c.x + (x + w / 2) * c.k, c.y + (y + h / 2) * c.k)
  } else await press('Escape')
  check(await seen(/^TM_VIEWER close/, from), 'the viewer closes')
  await wait(500)
}
// Opens the painting of mount `n` where the visitor stands (E), or by a tap on it; checks the walk there and the way back.
async function painting(n, piece, title, stance, byKey) {
  const from = lines.length
  // The view before the viewer opens; opening zooms it, so a walk's last whole view is the one to come back to.
  let rest = (await world()).camera
  if (byKey) await press('KeyE'); else await tap(`p${n + 1}`)
  const opened = new RegExp(`^TM_VIEWER show ${piece}`)
  for (const end = Date.now() + 12000; !byKey && Date.now() < end && !lines.slice(from).some((l) => opened.test(l));) {
    const c = (await world())?.camera
    if (c && !lines.slice(from).some((l) => opened.test(l)) && Math.abs(c[2] - rest[2]) < 0.01) rest = c
  }
  const show = await seen(opened, from)
  if (!check(show, `${title} opens by ${byKey ? 'E' : 'a tap'}${show ? '' : `: ${picked(from)}, visitor at ${say(await world())}`}`)) return
  const before = await world()
  check(is(before, ...stance, byKey ? 91 : 2), `${title} is looked at from its own spot: ${say(before)}`)
  const facing = face()
  if (!phone) { await hold(['ArrowLeft'], null, 500); check(same(before, await world()), 'the visitor stays put while the viewer is open') }
  await seen(/^TM_VIEWER image /, from, 8000)
  await shot(`viewer-${n}`)
  await closeViewer(from)
  const after = await world()
  check(same(before, after) && rest.every((v, i) => Math.abs(v - after.camera[i]) < 0.02) && facing === face(),
    `closing ${title} leaves the same spot, view and facing: ${say(before)} ${facing} then ${say(after)} ${face()}, view ${rest.map((v) => v.toFixed(3))} then ${after.camera.map((v) => v.toFixed(3))}`)
}

// Parts ------------------------------------------------------------------------------------------------

async function walk() {
  await go('great', 400)
  if (!phone) for (const [right, left] of [['ArrowRight', 'ArrowLeft'], ['d', 'a']]) {
    const a = await world(); await hold([right], null, 400); const b = await world(); await hold([left], null, 400); const c = await world()
    check(b.rx > a.rx + 40 && c.rx < b.rx - 40, `${right} and ${left} walk: ${say(a)}, ${say(b)}, ${say(c)}`)
  }
  // Past the stair's foot along the floor.
  await go('great', 400)
  const past = phone ? await tapTo(1300) : await hold(['ArrowRight'], (w) => w.rx > 1300)
  check(past.done && past.every((w) => w.up === 0), `walking right past the stair's foot stays downstairs: ${say(past.at(-1))}`)
  steady(past, 'the floor under the loft')
  if (!phone) fixed(past, 'the great hall', W > 1000 ? 1 : 3)
  await shot('under-ponyo')

  // Up and down the whole stair, by one held direction.
  const up = (until, ms) => phone ? stick(0, -1, until, ms) : hold(['ArrowUp'], until, ms)
  const down = (until, ms) => phone ? stick(0, 1, until, ms) : hold(['ArrowDown'], until, ms)
  if (!phone || await page.locator('#tm-joy-base').isVisible()) {
    await go('great', 580)
    const climb = await up((w) => w.up > 279.9), top = await settle()
    check(climb.done && is(top, 'great', 1042, 280), `holding Up from the foot ends on the deck: ${say(top)}`)
    check(climb.some((w) => w.rx > 782 && w.rx < 876 && Math.abs(w.up - 140) < 1), `and crosses the half landing: ${climb.map((w) => `${w.rx.toFixed(0)},${w.up.toFixed(0)}`).join(' ')}`)
    check(climb.slice(1).every((w, i) => w.rx >= climb[i].rx - 0.5 && w.up >= climb[i].up - 0.5), 'without a step back')
    check(climb.slice(3, -1).every((w, i) => w.rx > climb[i + 2].rx), 'and without a stall')
    steady(climb, 'the climb')
    const descent = await down((w) => w.up === 0), foot = await settle()
    check(descent.done && is(foot, 'great', 616) && descent.some((w) => w.rx > 782 && w.rx < 876 && Math.abs(w.up - 140) < 1), `holding Down from the top crosses it again to the floor: ${say(foot)}`)
    steady(descent, 'the way down')
    // Stop and turn on the half landing, and on the upper flight.
    for (const [name, when] of [['the half landing', (w) => w.rx >= 800], ['the upper flight', (w) => w.rx >= 920]]) {
      await go('great', 580)
      await up(when)
      const a = await world(); await wait(900); const b = await world()
      check(a.up >= 139 && a.up < 280 && same(a, b), `the visitor can stop on ${name}: ${say(a)} then ${say(b)}`)
      if (name === 'the half landing') await shot('half-landing')
      await down((w) => w.up === 0)
      check(is(await settle(), 'great', 616), `and turn back down: ${say(await world())}`)
    }
  }
  if (!phone) {
    await go('great', 400)
    const slant = await hold(['w', 'd'], (w) => w.up > 279.9)
    check(slant.done, `up and right together take the stair too: ${say(slant.at(-1))}`)
    steady(slant, 'the slanting climb')
    await go('great', 616)
    const from = await world(); await press('Space'); await wait(900)
    check(same(from, await world()), 'Space at the foot only jumps')
  } else {
    // A finger's drag: the hall follows it, so left walks right and down climbs.
    const drag = async (from, to) => {
      const c = await canvas(), at = (i) => [c.x + c.w * (from[0] + (to[0] - from[0]) * i / 10), c.y + c.h * (from[1] + (to[1] - from[1]) * i / 10)]
      await touch('touchStart', ...at(0))
      for (let i = 1; i <= 10; i++) { await touch('touchMove', ...at(i)); await wait(30) }
      await touch('touchEnd')
      return settle()
    }
    await go('great', 300)
    const b = await drag([0.8, 0.9], [0.4, 0.9])
    check(b.rx > 340 && b.up === 0, `a drag to the left walks right: great 300,0 to ${say(b)}`)
    await go('great', 580)
    const d = await drag([0.5, 0.3], [0.5, 0.9])
    check(d.up > 140, `a drag down from the foot climbs: ${say(d)}`)
    // Taps a thumb's width in from the screen's edge must bring the next view on, again and again.
    await go('foyer', 2940)
    const first = await world(), ground = await screen(first, first.x, -45 * U), edge = await canvas()
    for (let i = 0; i < 4; i++) { await tapAt(edge.x + 30, ground.y); await settle() }
    const on = await world()
    check(on.camera[0] < first.camera[0] - 0.5 || first.camera[2] / U > 3100, `four taps 30 px from the left edge walk on past the first view: ${say(first)} to ${say(on)}, view ${first.camera[0].toFixed(2)} to ${on.camera[0].toFixed(2)}`)
    await shot('edge-taps')
  }
  // Turned on the half landing, the phone or window keeps the visitor's place.
  await go('great', 829, 140)
  const a = await world()
  await page.setViewportSize({ width: H, height: W }); await wait(1500)
  const turned = await world(), at = turned && await screen(turned, turned.x, turned.y)
  check(same(a, turned) && at.seen, `turning the screen keeps the visitor on the half landing and in view: ${say(turned)}`)
  await page.screenshot({ path: join(out, `turned-${size}.png`) })
  await page.setViewportSize({ width: W, height: H }); await wait(1500)
}

// Both ways round: the arch, the green gallery and the back stair; and the same again in reverse.
async function loop() {
  // The key that brought the visitor through may stay down: it must do nothing on the other side.
  const WAY = { 'great-arch': 1570, 'green-back': 1850, 'great-back': 1120, 'green-arch': 95 }
  const crossing = async (key, portal, room, rx, up) => {
    if (phone) {
      const from = lines.length, w = await through(portal, room)
      if (!check(is(w, room, rx, up), `a tap goes through ${portal}: ${say(w)}`)) throw new Error(`not through ${portal}: ${picked(from)}`)
      return
    }
    const near = WAY[portal], from = lines.length
    await page.keyboard.down(key)
    for (const end = Date.now() + 4000; Date.now() < end && Math.abs((await world()).rx - near) > 75;);
    await page.keyboard.down('KeyE'); const a = await enters(room, 3000)
    const t = []; for (let i = 0; i < 8; i++) { await wait(100); t.push(await world()) }
    const b = t.at(-1)
    await page.keyboard.up('KeyE'); await page.keyboard.up(key); await wait(200)
    if (!check(is(a, room, rx, up), `E goes through ${portal}: ${say(a)}`) && a.room !== room) throw new Error(`not through ${portal}`)
    check(same(a, b) && !lines.slice(from).some((l) => /^TM_VIEWER show/.test(l)), `${key} and E still held do not move on or go back: ${[a, ...t].map(say).join(' ; ')}`)
  }
  const along = async (rx, up, what) => {
    const t = phone ? await tapTo(rx, up) : await walkTo(rx)
    check(t.done, `${what}: ${say(t.at(-1))}${t.why ? ` (${t.why})` : ''}`); steady(t, what)
    return t
  }
  const climb = async (room, dir) => {
    const line = STAIR[room], [end, up] = dir === 'up' ? line[3] : line[0]
    if (!phone) { const t = await hold([dir === 'up' ? 'ArrowUp' : 'ArrowDown'], (w) => Math.abs(w.up - up) < 0.1); check(t.done, `${dir} the ${room} stair: ${say(t.at(-1))}`); steady(t, `${dir} the ${room} stair`); return }
    // By taps on the steps themselves: the half landing, then the deck or the floor.
    await along((line[1][0] + line[2][0]) / 2, 140, `a tap on the ${room} stair's half landing`)
    await along(dir === 'up' ? end + 15 : end - 60, up, `a tap past its ${dir === 'up' ? 'top' : 'foot'}`)
  }
  await go('great', 332)
  await along(1400, 0, 'right along the floor toward the cream arch')
  await crossing('ArrowRight', 'great-arch', 'green', 245, 0)
  await shot('green-entry')
  await along(490, 0, 'to Sophie'); await along(990, 0, 'to Chihiro'); await along(1265, 0, "to the back stair's foot")
  await climb('green', 'up')
    await crossing('ArrowRight', 'green-back', 'great', 1212, 280)
  await shot('deck')
  await along(1075, 280, "along the loft's deck")
  await climb('great', 'down')
  await along(332, 0, 'back to the Meadow')
  console.log('     and in reverse')
  await along(585, 0, "to the stair's foot"); await climb('great', 'up')
    await crossing('ArrowRight', 'great-back', 'green', 1740, 280)
  await climb('green', 'down')
  await along(990, 0, 'to Chihiro'); await along(490, 0, 'to Sophie'); await along(280, 0, 'toward the lower arch')
  await crossing('ArrowLeft', 'green-arch', 'great', 1420, 0)
  await along(332, 0, 'left under the loft to the Meadow')
}

// The four reference works, and what is above or below another thing.
async function view() {
  // Below Ponyo nothing upstairs answers.
  for (const rx of [1120, 1212, 1366]) {
    await go('great', rx)
    const from = lines.length, a = await world()
    if (phone) break
    await press('KeyE'); await wait(1200)
    check(same(a, await world()) && !lines.slice(from).some((l) => /^TM_VIEWER (show|open)/.test(l)), `on the floor at ${rx}, under the deck, E opens nothing: ${say(await world())}`)
  }
  // Tapped from downstairs, Ponyo is walked up to and opens there. A narrow phone sees it from the floor beyond the stair.
  await go('great', W < H ? 1330 : 400)
  await painting(7, '8f71ec7a', 'Ponyo', ['great', 1212, 280])
  await shot('ponyo')
  const whole = async (key, name) => {
    const w = await world(), it = w.items[key], a = await screen(w, it.x - it.w / 2, it.y + it.h / 2), b = await screen(w, it.x + it.w / 2, it.y - it.h / 2), feet = await screen(w, w.x, w.y)
    check(a.seen && b.seen && feet.seen, `the whole of ${name} and the visitor are in view from its spot`)
  }
  await whole('p8', 'Ponyo')
  // A tap on the way there, then a change of mind.
  if (!phone) {
    await go('great', 400)
    const from = await tap('p8')
    await wait(700); await hold(['ArrowLeft'], null, 250)
    const a = await world(); await wait(3500)
    check(same(a, await world()) && !lines.slice(from).some((l) => /^TM_VIEWER show/.test(l)), `a key press gives up a tapped painting: ${say(a)} then ${say(await world())}`)
    await go('great', 1212, 280); await painting(7, '8f71ec7a', 'Ponyo', ['great', 1212, 280], true)
  }
  for (const [n, piece, title, room, rx, off] of [[2, '0df110f9', 'Meadow', 'great', 332, 200], [22, '49f35f21', 'Sophie', 'green', 490, -180], [8, '97d7e035', 'Chihiro', 'green', 990, -180]]) {
    await go(room, rx + off)
    await painting(n, piece, title, [room, rx, 0])
    await whole(`p${n + 1}`, title)
    if (!phone) await painting(n, piece, title, [room, rx, 0], true)
  }
}

const close = async () => { for (let i = 0; i < 2; i++) { await press('Escape'); await wait(500) } }
// Set down at `from`, walks within reach of `rx` by itself.
async function come(room, from, rx) { await go(room, from); const t = await walkTo(rx); check(t.done, `a walk to ${room} ${rx}: ${say(t.at(-1))}${t.why ? ` (${t.why})` : ''}`) }
// Tapped from out of reach, a thing is walked to before it answers.
async function walked(rx, slack = 100) { const w = await settle(); check(Math.abs(w.rx - rx) <= slack && w.up === 0, `the visitor walked to it: ${say(w)}`) }

async function things() {
  await go('cafe', 1500); await tapFor('c6', /^TM_PICK walk/, 'the café cat, out of reach, is walked to', 0.45, 0.7); await walked(1300, 170)
  await tapFor('c6', /^TM_PICK cafe-cat/, 'and answers')
  await go('cafe', 800); await tapFor('c7', /^TM_CUP held/, 'the matcha comes to the paw', 0.5, 0.5, 8000); await walked(1185, 100)
  await walkTo((await world()).rx - 90); await tapFor('c7', /^TM_CUP away/, 'and goes home')
  await come('fun', 600, 780)
  if (await tapFor('b3', /^TM_SIT seated/, 'the beanbag seats the visitor', 0.22, 0.3, 8000)) { await wait(800); await shot('seated'); await tapFor('b3', /^TM_SIT standing/, 'and lets them up', 0.22, 0.3) }
  await go('party', 380); await tapFor('booth-bow', /^TM_BOOTH props [1-9]/, 'a photo booth prop is walked to and worn', 0.5, 0.5, 8000); await wait(600); await shot('booth')
  await come('gift', 400, 600)
  const popup = context.waitForEvent('page', { timeout: 5000 }).catch(() => null)
  await tapFor('g6', /^TM_PICK gift-shop-button/, 'the gift shop button')
  const shop = await popup
  check(shop, 'and opens the shop'); await shop?.close()
  await go('green', 500)
  const statue = Object.entries((await world()).items).find(([k, it]) => /^s\d+$/.test(k) && it.name.startsWith('pedestal'))?.[0]
  if (check(statue, 'a statue is in view')) { await tapFor(statue, /^TM_PICK walk/, 'the statue, out of reach, is walked to', 0.5, 0.6); await walked(740, 170); await tapFor(statue, /^TM_PICK pedestal/, 'and answers', 0.5, 0.6) }
  // The helmet and the hidden coin, wherever this visit put them ("where" gives world units).
  const from = lines.length
  await hook('where'); await seen(/^TM_WHERE character/, from)
  const spot = (name) => { const l = lines.slice(from).find((t) => t.startsWith(`TM_WHERE ${name} `)); return l && l.split(' ').slice(2).map(Number) }
  const place = async (x, y) => { await hook(`goto:${x.toFixed(4)},${Math.max(0, y).toFixed(4)}`); await wait(900) }
  const stand = spot('helm-stand'), coin = spot('coin')
  if (check(stand, 'a statue place holds the helmet')) {
    await place(stand[0] + 100 * U, 0)
    const key = Object.entries((await world()).items).find(([, it]) => Math.abs(it.x - stand[0]) < 0.6 && it.name.startsWith('pedestal-4'))?.[0]
    if (check(key, 'its stand is in view') && await tapFor(key, /^TM_HELM held/, 'the helmet goes on', 0.5, 0.75, 6000)) { await wait(500); await shot('helmet'); await tapFor(key, /^TM_HELM away/, 'and goes back', 0.5, 0.6) }
  }
  if (check(coin, 'the coin is hidden somewhere')) {
    await place(coin[0] + 130 * U, coin[1] - 300 * U)
    const w = await world(), key = ['kh', 'k'].find((k) => w.items[k])
    if (check(key, `the coin is in view from ${say(w)}`)) await tapFor(key, /^TM_COIN found/, 'the coin is found', 0.5, 0.5, 9000)
    await wait(1200); await shot('coin'); await close()
  }
}

async function people() {
  await come('foyer', 1500, 1750); await tapFor('help-cat-1', /^TM_SHEET help/, 'the help cat opens the guide', 0.5, 0.5); await wait(800); await shot('help'); await close()
  // Percy, from too far to talk and then from beside him. His face is drawn by main/npcs, so he is tapped by place.
  const percy = async () => { const w = await world(), at = await screen(w, 1710 * U, 60 * U), from = lines.length; if (!check(at.seen, `Percy is in view from ${say(w)}`)) return from; await tapAt(at.x, at.y); return from }
  await go('foyer', 1404)
  let from = await percy(); await wait(1200)
  check(!lines.slice(from).some((l) => /^TM_TALK npc/.test(l)), `Percy does not talk from across the room: ${picked(from)}`)
  await go('foyer', 1500); await walkTo(1600)
  from = await percy(); check(await seen(/^TM_TALK npc percy/, from), `Percy talks beside him: ${picked(from)}`); await wait(1200); await shot('percy'); await close()
  await go('fun', 830); await tapFor('b1', /^TM_GB screen/, 'the guest board is walked to and opens', 0.5, 0.5, 8000); await wait(1200); await shot('guestboard'); await close()
  await come('fun', 700, 1010); await tapFor('b3', /^TM_PICK computer/, 'the computer opens the games', 0.7, 0.5); check(await seen(/^TM_MINIGAME/, 0, 5000), 'its desktop is up'); await wait(1500); await shot('computer'); await close()
  await come('fun', 1050, 1250); await tapFor('sothebys-desk', /^TM_TALK npc sprig/, 'Sothebys answers at the desk', 0.5, 1.15); await wait(1200); await shot('sothebys'); await close()
  await come('foyer', 2000, 2240); await tapFor('hall-christmas-tree', /^TM_PICK hall-christmas-tree/, 'the tree answers', 0.5, 0.6); check(await seen(/^TM_ADVENT_UI/, 0, 4000), 'with its hunt'); await wait(1000); await shot('tree'); await close()
}

// The museum map's own trips, each from another room.
async function map() {
  const ends = { entrance: ['great', 240], gallery: ['great', 332], cafe: ['cafe', 970], giftShop: ['gift', 640], odyssey: ['pond', 760], ochre: ['gift', 651] }
  for (const [spot, end] of Object.entries(ends)) {
    await go(spot === 'giftShop' || spot === 'ochre' ? 'great' : 'gift', 400)
    let from = lines.length
    await page.evaluate(() => { window.__tmMapCmd = 'open' })
    if (!check(await seen(/^TM_MAPCARD open/, from, 6000), `the map opens for ${spot}`)) continue
    await wait(600)
    const box = [...lines].reverse().find((l) => l.startsWith(`TM_MAPCARD spot ${spot} `))
    if (!check(box, `${spot} is on the map`)) { await close(); continue }
    const [x, y, w, h] = box.split(' ').slice(3).map(Number), c = await canvas()
    from = lines.length
    await tapAt(c.x + (x + w / 2) * c.k, c.y + (y + h / 2) * c.k)
    const got = await seen(spot === 'odyssey' ? /^TM_DOOR odyssey enter/ : new RegExp(`^TM_MAPTRIP (reach|set) ${spot}`), from, 15000)
    const at = await world()
    check(got && is(at, ...end, 0, 60), `the map takes the visitor to ${spot}: ${say(at)}; ${lines.slice(from).filter((l) => /^TM_MAP/.test(l)).slice(0, 4).join(' ; ')}`)
    await wait(1000); await shot(`map-${spot}`); await close()
  }
}

async function doors() {
  // Back in the hall by the other room's own way out: beside the door, clear of it, on its floor.
  const back = async (from, room, rx, name) => {
    if (!check(await seen(/^TM_ROOM enter hall/, from, 15000) && await seen(/^TM_READY/, from, 25000), `back in the hall from ${name}`)) return
    await seen(/^TM_PASSAGE arrive (done|still)/, from, 6000)
    const w = await settle()
    check(is(w, room, rx, 0, 200) && Math.abs(w.rx - rx) > 60, `beside ${name}'s door again, clear of it: ${say(w)} (door ${rx})`)
    await shot(`back-${name}`)
    const step = await walkTo(w.rx + (w.rx > 1500 ? -120 : 120)); check(step.done, `and free to walk: ${say(step.at(-1))}`)
  }
  // The other rooms' cameras, from their own probe: x y height.
  const elsewhere = async (x, y) => { const [cx, cy, vh] = lines.filter((l) => /^TM_ADVENT_CAM/.test(l)).at(-1).split(' ').slice(1).map(Number), c = await canvas(); await tapAt(c.x + c.w / 2 + (x - cx) * c.h / vh, c.y + c.h / 2 - (y - cy) * c.h / vh) }
  await come('foyer', 1100, 860)
  let from = await tap('d1', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR atelier enter/, from, 8000) && await seen(/^TM_ATELIER (loaded|curtain lift)/, from, 25000), `the Atelier's door leads there: ${picked(from)}`)) {
    await wait(3500); await shot('in-atelier'); from = lines.length; await elsewhere(-3.1, 1.3); await back(from, 'foyer', 750, 'atelier')
  }
  await come('pond', 1500, 1720)
  from = await tap('d2', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR pond enter/, from, 8000) && await seen(/^TM_POND ready/, from, 25000), `the pond's door leads there: ${picked(from)}`)) {
    await wait(4000); await shot('in-pond'); from = lines.length; await elsewhere(-5.6, 1.2)
    check(await seen(/^TM_POND leave hall/, from, 8000), 'the forest gate leads out of the pond'); await back(from, 'pond', 1780, 'pond')
  }
  await come('pond', 1000, 860)
  from = await tap('od', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR odyssey enter/, from, 8000) && await seen(/^TM_ODYSSEY open/, from, 20000), `The Odyssey Dash opens at its door: ${picked(from)}`)) {
    const a = await world(); await wait(1500); await shot('odyssey')
    await press('Escape'); check(await seen(/^TM_ODYSSEY close/, from, 5000), 'Escape leaves the game'); await wait(800)
    const b = await world(); check(is(b, 'pond', 760) && same(a, b), `at its door still: ${say(b)}`)
    const step = await walkTo(980); check(step.done, `and free to walk: ${say(step.at(-1))}`)
  }
  await come('foyer', 300, 400)
  from = await tap('md', 0.5, 0.4)
  check(await seen(/^TM_DOOR home locked/, from, 8000) && await seen(/^TM_SHEET/, from, 4000), 'a guest finds their room locked, with the way to sign in'); await wait(600); await shot('home-locked'); await close()
  check(is(await world(), 'foyer', 480, 0, 60), `at its door still: ${say(await world())}`)
  member = true
  await load()
  await come('foyer', 700, 600)
  from = await tap('md', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR home enter/, from, 8000) && await seen(/^TM_PERSONAL r-tour/, from, 25000), `a member's door leads to their room: ${picked(from)}`)) {
    await wait(2500); await shot('in-home')
    // The way out is the door at the room's left end, where the visitor came in.
    from = lines.length
    const c = await canvas()
    for (const [u, v] of [[0.1, 0.65], [0.2, 0.65], [0.3, 0.65], [0.4, 0.65], [0.5, 0.65], [0.6, 0.65]]) { await tapAt(c.x + c.w * u, c.y + c.h * v); if (await seen(/^TM_DOOR hall enter/, from, 700)) break }
    if (check(await seen(/^TM_DOOR hall enter/, from, 1000), "their room's door leads out")) await back(from, 'foyer', 480, 'home')
  }
  member = false
}

// The passages and the last painting in a hall of `n`: one, today's 26, and a grown one.
async function grown(n) {
  slots = n
  const from = lines.length
  await load()
  check(await seen(new RegExp(`^TM_PAGE 0 .*total=${n}$`), from, 8000), `the hall knows its ${n} slots`)
  await go('great', 1450); await walkTo(1525)
  let w = await through('great-arch', 'green'); check(is(w, 'green', 245), `through the arch: ${say(w)}`)
  await go('green', 1800, 280)
  w = await through('green-back', 'great'); check(is(w, 'great', 1212, 280), `and back by the back stairs: ${say(w)}`)
  await shot(`deck-${n}`)
  if (n === 1) {
    const at = lines.length, a = await world()
    if (a.items.p8) await tap('p8'); else if (!phone) await press('KeyE')
    await wait(1200); check(!lines.slice(at).some((l) => /^TM_VIEWER show/.test(l)) && same(a, await world()), 'the empty place upstairs opens nothing')
  }
  await go('blueeast', 1400); await walkTo(1500)
  if (n > 26) {
    w = await through('blueeast-east', 'annex-0'); check(is(w, 'annex-0', 270), `an arch leads on to the new galleries: ${say(w)}`)
    await walkTo(170); w = await through('annex-0-west', 'blueeast'); check(is(w, 'blueeast', 1410), `and back: ${say(w)}`)
  } else check(!(await world()).items['way-blueeast-east'], 'there is no arch where there is no room beyond')
  // The last painting of all, from the floor beside it.
  const [room, rx, piece] = { 1: ['pond', 400, 'af5e9007'], 26: ['blueeast', 1180, '9c8051d2'], 45: ['annex-4', 1240, 'c3a83921'] }[n]
  await go(room, rx + 170); await wait(1500)
  await painting(n - 1, piece, `painting ${n}`, [room, rx, 0])
  await shot(`last-${n}`)
}

const PARTS = { walk, loop, view, things, people, map, doors, slots1: () => grown(1), slots26: () => grown(26), slots45: () => grown(45) }
const started = Date.now()
if (!parts.startsWith('slots')) await load()
for (const name of parts.split(',')) {
  if (!PARTS[name]) throw new Error(`no part ${name}`)
  console.log(`-- ${name}`)
  await PARTS[name]().catch(async (e) => { check(false, `${name} stopped: ${e.stack.split('\n').slice(0, 3).join(' ')}`); await shot(`stopped-${name}`).catch(() => {}) })
}
await shot('end').catch(() => {})
console.log(`${failed ? `FAILED ${failed}` : 'PASSED'} ${size} ${parts} in ${((Date.now() - started) / 1000).toFixed(0)} s`)
await browser.close()
rmSync(live, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
