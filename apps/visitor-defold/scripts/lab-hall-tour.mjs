// A visit round the two-storey hall in a test-hooks bundle, with the labs' fixture paintings. Everything is walked by real
// keys (a desktop) or real touches (a phone); the "goto:" hook only sets the visitor down where a check starts.
//   node scripts/lab-hall-tour.mjs <bundle> <outdir> <WIDTHxHEIGHT> [part,...]
// Parts: walk, loop1, loop2, loop3 (or loop: all three), still, view, things, floors, props, people, map, mapkeys, links, doors, home, slots1,
// slots8, slots26, slots27. Each stands alone, so they can run side by side. SHOTS=1 also pictures every arrival.
// Rooms, ways and stairs are read from lua/hall_plan.lua (scripts/fixture-hall.mjs hallPlan). Lengths below are room units:
// `rx` from a room's left end, `up` above its floor.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serve } from './staged-server.mjs'
import { artistPieces, bootstrap, guestNotes, hallPage, hallPlace, hallPlan, pieceAt } from './fixture-hall.mjs'

const [bundle, out, size, parts = 'walk,loop,still,view,things,floors,props,people,map,mapkeys,links,doors,home,slots1,slots8,slots26,slots27'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
const app = fileURLToPath(new URL('..', import.meta.url)), live = mkdtempSync(join(tmpdir(), 'hall-tour-'))
cpSync(resolve(bundle), live, { recursive: true })
for (const d of ['assets/pieces', 'out/fixture-media/pieces']) if (existsSync(join(app, d))) cpSync(join(app, d), join(live, 'pieces'), { recursive: true, force: false })
const site = await serve(live)
const MEMBER = '11111111-1111-4111-8111-111111111111', ROOM = 'r-tour'
let member = false, slots = 26, plan = hallPlan(slots)
const U = plan.U, UP = plan.UPSTAIRS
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
let failed = 0
mkdirSync(out, { recursive: true })
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); return !!ok }

// Runs in the page: keeps the "world" hook's lines (main/hall.script) together as one frame, and asks for one every frame
// while `on`, so a crossing is seen as the visitor sees it. The scene's lines never leave the page: there are too many.
function keep(on) {
  const lab = window.__lab = { on, frames: [], waits: [] }, log = console.log.bind(console)
  let f = null
  console.log = (...a) => {
    const t = String(a[0]).trim()
    if (!t.startsWith('TM_WORLD ')) return log(...a)
    const [, kind, ...r] = t.split(' '), n = r.map(Number)
    if (kind === 'camera') {
      f = { at: performance.now(), camera: n, strips: [], items: {} }
      const done = f
      queueMicrotask(() => { // the game's whole frame is over: every line is in
        const b = document.getElementById('canvas').getBoundingClientRect()
        done.c = { x: b.x, y: b.y, w: b.width, h: b.height, k: b.width / (window.__tmLayout?.w || b.width) }
        for (const ok of lab.waits.splice(0)) ok(done)
        if (lab.on) { lab.frames.push({ ...done, items: undefined }); window.__tmHook ||= 'world' }
      })
    } else if (kind === 'character') f.me = n
    else if (kind === 'strip') f.strips.push({ room: r[0], dx: n[1], x0: n[2], x1: n[3], alpha: n[4], over: r[5] === 'over' })
    else if (kind === 'item') { const [x, y, w, h] = n.slice(-5); f.items[r[0]] = { name: r[1], x, y, w, h } }
  }
  setInterval(() => { if (lab.on || lab.waits.length) window.__tmHook ||= 'world' }, 10)
}

async function open(on = false, still = false) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 1, reducedMotion: still ? 'reduce' : 'no-preference' })
  await context.addInitScript(() => { for (const [k, v] of [['tiny-museum:peanut-welcome', '1'], ['tm-chat-open', '0']]) sessionStorage.setItem(k, v); localStorage.setItem('tm.account.nudge', '1') })
  await context.addInitScript(keep, on)
  const page = await context.newPage(), lines = []
  page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR:SCRIPT|TM_HALL_FAIL|traceback/.test(t)) check(false, `script error ${t.slice(0, 300)}`) })
  page.on('pageerror', (e) => check(false, `page error ${e.message}`))
  return { context, page, lines, cdp: await context.newCDPSession(page) }
}
let { context, page, lines, cdp } = await open()
async function reopen(on, still) { await context.close(); ({ context, page, lines, cdp } = await open(on, still)) }

const wait = (ms) => page.waitForTimeout(ms)
const seen = async (re, from, ms = 4000, all = lines) => { for (const end = Date.now() + ms; ;) { const l = all.slice(from).find((t) => re.test(t)); if (l || Date.now() > end) return l; await wait(30) } }
const shot = (name) => page.screenshot({ path: join(out, `${name}-${size}.png`) })
// The game takes a hook on its next frame, which a slow machine may be a while in drawing; "world" may be waiting there.
const hook = async (h, on = page) => {
  await on.evaluate((v) => { const send = () => { if (window.__tmHook && window.__tmHook !== 'world') return setTimeout(send, 5); window.__tmHook = v }; send() }, h)
  await on.waitForFunction((v) => window.__tmHook !== v, h, { timeout: 15000 }).catch(() => {})
}

// A frame of the "world" hook, with where the visitor is. Null when the hall is not running.
const roomAt = (x) => plan.rooms.find((r) => x >= r.x0 - 1e-3 && x <= r.x1 + 1e-3)
function placed(f) {
  if (!f?.me) return null
  const r = roomAt(f.me[0]), [x, y, foot] = f.me
  return Object.assign(f, { x, y, foot, room: r?.id, rx: (x - r?.x0) / U, up: (y - r?.y0) / U, over: f.strips.filter((s) => s.over) })
}
const ask = (on) => on.evaluate(() => new Promise((ok) => { window.__lab.waits.push(ok); setTimeout(ok, 3000) })).catch(() => null)
const world = async (on = page) => placed(await ask(on))
// Every frame while `run` runs, and what it gave back.
async function filmed(run) {
  await page.evaluate(() => { window.__lab.frames = []; window.__lab.on = true })
  const got = await run()
  const film = await page.evaluate(() => { window.__lab.on = false; return window.__lab.frames.splice(0) })
  return [film.map(placed).filter(Boolean), got]
}
const say = (w) => w ? `${w.room} ${w.rx.toFixed(0)},${w.up.toFixed(0)}` : 'nowhere'
const is = (w, room, rx, up = 0, slack = 45) => !!w && w.room === room && Math.abs(w.rx - rx) <= slack && Math.abs(w.up - up) <= 2
const same = (a, b) => !!a && !!b && a.room === b.room && Math.abs(a.rx - b.rx) < 0.5 && Math.abs(a.up - b.up) < 0.5
const go = async (room, rx, up = 0) => { await hook(`goto:${hallPlace(room, rx, up)}`); await wait(500) }
const goTo = async (x, y) => { await hook(`goto:${x.toFixed(4)},${y.toFixed(4)}`); await wait(500) }
const dest = (id) => plan.destinations.find((d) => d.id === id)
const thing = (id) => { const list = ['stands', 'wall_art', 'signs'].flatMap((k) => plan[k]), t = list.find((s) => s.id === id); return (t.x - plan.rooms.find((r) => r.id === t.room).x0) / U }
const spot = (id) => { const p = plan.places[id]; return (p.x - plan.rooms.find((r) => r.id === p.room).x0) / U }

// Where a world place is on the page, through the strips that show its room (lua/hall_join.lua); `seen`: on the canvas, there.
function screen(w, x, y) {
  const r = roomAt(x), mine = w.strips.filter((s) => s.room === r?.id)
  const s = mine.find((s) => s.over ? s.alpha >= 0.5 : !(w.over[0]?.alpha >= 0.5)) ?? mine[0] ?? (r?.id === w.room ? { dx: 0, x0: -1e9, x1: 1e9 } : null)
  const [cx, cy, vw, vh] = w.camera, sx = x + (s?.dx ?? 0)
  const at = { x: w.c.x + ((sx - cx) / vw + 0.5) * w.c.w, y: w.c.y + (0.5 - (y - cy) / vh) * w.c.h }
  at.seen = !!s && sx >= s.x0 - 1e-3 && sx <= s.x1 + 1e-3 && at.x >= w.c.x && at.x <= w.c.x + w.c.w && at.y >= w.c.y && at.y <= w.c.y + w.c.h
  return at
}
// The first of these points with nothing of the page's own (toolbar, stick) over the canvas.
const bare = (points) => page.evaluate((ps) => ps.find((p) => document.elementFromPoint(p.x, p.y)?.id === 'canvas') ?? null, points)

// Input ------------------------------------------------------------------------------------------------

async function press(key, ms = 90) { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); await wait(60) }
// Holds keys until `until` says so (or `ms` is up), and returns where the visitor was all the while.
async function hold(keys, until, ms = 9000) {
  const trace = [await world()]
  for (const k of keys) await page.keyboard.down(k)
  for (const end = Date.now() + ms; Date.now() < end;) { const w = await world(); trace.push(w); if (w && until?.(w)) { trace.done = true; break } }
  for (const k of keys) await page.keyboard.up(k)
  await wait(150)
  return trace
}
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
async function tapAt(x, y) {
  if (phone) { await touch('touchStart', x, y); await wait(90); await touch('touchEnd') } else { await page.mouse.move(x, y); await page.mouse.down(); await wait(90); await page.mouse.up() }
}
// Drags the view by this share of it, y down: the visitor walks after it.
async function swipe(dx, dy) {
  const { c } = await world(), at = (i) => [c.x + c.w * (0.5 - dx / 2 + dx * i / 10), c.y + c.h * (0.45 - dy / 2 + dy * i / 10)]
  await touch('touchStart', ...at(0))
  for (let i = 1; i <= 10; i++) { await touch('touchMove', ...at(i)); await wait(30) }
  await touch('touchEnd')
}
const picked = (from) => lines.slice(from).filter((l) => /^TM_(PICK|TAP|WALK|TALK)/.test(l)).join(' ; ') || 'nothing picked'
// The points of a box that are on view, its middle first.
function points(w, it, u, v) {
  const list = []
  for (const du of u === undefined ? [0.5, 0.3, 0.7, 0.15, 0.85, 0.04, 0.96] : [u]) for (const dv of v === undefined ? [0.5, 0.7, 0.3] : [v]) list.push(screen(w, it.x + (du - 0.5) * it.w, it.y + (dv - 0.5) * it.h))
  return list.filter((p) => p.seen)
}
// Taps the item, at (u, v) of its art when given: u from its left, v up from its foot. Returns the line count from before.
async function tap(key, u, v) {
  const w = await world(), it = w?.items[key], from = lines.length
  if (!check(it, `${key} is on view from ${say(w)}`)) return from
  const at = await bare(points(w, it, u, v))
  if (check(at, `${key} can be tapped from ${say(w)}`)) await tapAt(at.x, at.y)
  return from
}
async function tapFor(key, re, what, u, v, ms) { const from = await tap(key, u, v), l = await seen(re, from, ms); return check(l, `${what}: ${l ?? picked(from)}`) }
async function settle(ms = 9000) {
  let last = await world()
  for (const end = Date.now() + ms; Date.now() < end;) { await wait(150); const w = await world(); if (same(last, w) && Math.abs(w.camera[0] - last.camera[0]) < 0.5 * U && !w.over.length) return w; last = w }
  return last
}
// Along the floor to world x, by keys.
async function keysTo(x) {
  let w = await world()
  const room = w.room
  for (let i = 0; i < 5 && Math.abs(w.x - x) > 30 * U && w.room === room; i++) {
    const right = w.x < x
    await hold([right ? 'ArrowRight' : 'ArrowLeft'], (n) => n.room !== room || (right ? n.x >= x - 20 * U : n.x <= x + 20 * U))
    w = await world()
  }
  return w
}
// One view further left (-1) or right (1), by a swipe or by a tap on the floor as far that way as the view shows, clear of
// what a tap there would take instead.
const ways = () => [...plan.portals.filter((p) => p.kind === 'runner').map((p) => [p.x, p.y, 125]), ...plan.stairs.flatMap((s) => [[s.x, s.y, 170], [s.top_x, s.top_y, 170]])]
async function onward(way, swiping) {
  if (swiping) await swipe(-0.6 * way, 0)
  else {
    const w = await world(), list = []
    for (let px = way > 0 ? w.c.w - 28 : 28; way * (px - (screen(w, w.x, w.y).x - w.c.x)) > 40; px -= way * 24) {
      const sx = w.camera[0] + (px / w.c.w - 0.5) * w.camera[2], s = w.strips.find((s) => sx >= s.x0 && sx <= s.x1), x = sx - (s?.dx ?? 0)
      if (roomAt(x) && !ways().some(([wx, wy, half]) => Math.abs(wx - x) < half * U && Math.abs(wy - w.y) < U)) list.push(screen(w, x, w.y - 20 * U))
    }
    const at = await bare(list.filter((p) => p.seen)), from = lines.length
    if (!at) return swipe(-0.6 * way, 0)
    await tapAt(at.x, at.y)
    if (!await seen(/^TM_WALK/, from, 1500) && /TM_TALK/.test(picked(from))) { await wait(400); await press('Escape') }
  }
  await settle()
}
// Within reach of rx in this room.
async function walkTo(rx) {
  const w = await world(), x = roomAt(w.x).x0 + rx * U
  if (!phone) { const n = await keysTo(x); return Object.assign([n], { done: Math.abs(n.x - x) <= 45 * U }) }
  for (let i = 0; i < 8; i++) {
    const n = await world(), at = screen(n, x, n.y - 20 * U), from = lines.length
    if (Math.abs(n.x - x) <= 45 * U) return Object.assign([n], { done: true })
    if (at.seen && await bare([at])) { await tapAt(at.x, at.y); await seen(/^TM_WALK/, from, 1500); if (/TM_TALK/.test(picked(from))) await press('Escape'); await settle() } else await onward(Math.sign(x - n.x), i % 2)
  }
  return [await world()]
}

// Ways -------------------------------------------------------------------------------------------------

// From destination a to b: where to go for it, the key that takes it, and where it leads.
function wayOf(a, b) {
  const p = plan.portals.find((p) => p.room === a.room && plan.portals.find((q) => q.id === p.to).room === b.room && (p.kind === 'stair' || Math.abs(p.y - a.y) < 1e-3) && a.room !== b.room)
  const climb = (s, up) => ({ name: `stair ${s.n} ${up ? 'up' : 'down'}`, link: `stair ${s.n}`, kind: 'stair', key: up ? 'ArrowUp' : 'ArrowDown', from: a.room, to: b.room,
    x: up ? s.x : s.top_x, y: up ? s.y : s.top_y, end: up ? { x: s.top_x, y: s.top_y } : { x: s.x, y: s.y }, mark: up ? [s.x, s.y + 180 * U] : [s.top_x, s.top_y - 25 * U] })
  if (!p) return climb(plan.stairs.find((s) => s.room === s.to && s.room === a.room), b.y > a.y)
  if (p.kind === 'stair') return climb(plan.stairs.find((s) => p.id.startsWith(`stair-${s.n}-`)), p.side === 'up')
  const q = plan.portals.find((q) => q.id === p.to)
  return { name: p.id, link: [p.id, q.id].sort().join(' '), kind: p.kind, key: { back: 'ArrowUp', front: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[p.side], side: p.side,
    from: a.room, to: b.room, x: p.x, y: p.y, end: q.arrive, mark: p.kind === 'arch' ? [p.x, p.y + 0.55 * p.h] : [p.x, p.y - 18 * U] }
}
// Between two frames nothing on the screen goes further than a walk of that time: not the visitor, nor any room. With
// `swiped` a finger moved the view: then the visitor goes no further than that through the hall, whenever they show.
function smooth(film, what, swiped) {
  const bad = []
  film.slice(1).forEach((b, i) => {
    const a = film[i], ms = Math.max(b.at - a.at, a.at - (film[i - 1]?.at ?? a.at)), most = 0.3 * ms * 1.5 + 15
    if (swiped) {
      const shown = [a, b].every((w) => Math.abs(w.x - w.camera[0]) < w.camera[2] / 2), far = (b.x - a.x) / U
      if (shown && a.room === b.room && Math.abs(far) > most) bad.push(`the visitor by ${far.toFixed(0)} in ${ms.toFixed(0)} ms at ${say(b)}`)
      return
    }
    const dx = ((b.x - b.camera[0]) - (a.x - a.camera[0])) / U, dy = ((b.foot - b.camera[1]) - (a.foot - a.camera[1])) / U
    if (!(Math.abs(dx) <= most && Math.abs(dy) <= most)) bad.push(`the visitor by ${dx.toFixed(0)},${dy.toFixed(0)} in ${ms.toFixed(0)} ms at ${say(b)}`)
    for (const s of b.strips) {
      const was = a.strips.filter((t) => t.room === s.room).map((t) => Math.abs((s.dx - b.camera[0]) - (t.dx - a.camera[0])) / U)
      if (was.length && Math.min(...was) > 2 * most) bad.push(`${s.room} by ${Math.min(...was).toFixed(0)} in ${ms.toFixed(0)} ms at ${say(b)}`)
    }
  })
  check(film.length > 3 && !bad.length, `${what}: nothing jumps on screen in ${film.length} frames${bad.length ? `: ${bad.slice(0, 3).join(' ; ')}` : ''}`)
}
// The far room comes in evenly, never at a cut, and what fades together is one picture. Returns how long that took.
function fades(film, way, slow = 1) {
  const over = film.filter((w) => w.over.length), ms = over.length ? over.at(-1).at - over[0].at : 0
  // Through an arch the next room grows out of the opening; with reduced motion, and on a stair, it fades in.
  if (way.kind !== 'stair' && slow === 1) { check(over.length > 3, `${way.name} opens (${over.length} frames)`); return ms }
  const mix = (w) => { const o = w.over[0]?.alpha ?? 0; return w.over.some((s) => s.room === way.to) ? o : w.over.some((s) => s.room === way.from) ? 1 - o : w.room === way.to ? 1 : 0 }
  const cut = film.slice(1).find((b, i) => Math.abs(mix(b) - mix(film[i])) > (b.at - film[i].at) / 600 / slow * 1.6 + 0.15)
  const uneven = film.find((w) => w.over.some((s) => Math.abs(s.alpha - w.over[0].alpha) > 0.011)), half = film.filter((w) => mix(w) > 0.02 && mix(w) < 0.98)
  check(!cut && half.length && !uneven, `${way.name} fades (${half.length} mixed frames)${cut ? `, cut to ${mix(cut).toFixed(2)} at ${say(cut)}` : ''}${uneven ? `, unevenly at ${say(uneven)}` : ''}`)
  return ms
}

const covered = new Set()
// Takes the way from one destination to the next, as a visitor would, watching every frame.
async function cross(a, b, n = 0, slow = 1) {
  const way = wayOf(dest(a), dest(b)), what = `${a} to ${b} (${way.name})`
  const there = (w) => w && w.room === way.to && Math.abs(w.y - way.end.y) < 2 * U
  const inside = { left: -1, right: 1 }[way.side] * 90 * U
  let film, end
  if (!phone && way.kind === 'side') {
    await keysTo(way.x - 2 * inside);
    [film] = await filmed(() => hold([way.key], (w) => there(w) && (w.x - way.end.x) * inside > 90 * U * Math.abs(inside), 6000))
    end = await world()
  } else if (!phone) {
    const near = await keysTo(way.x)
    check(Math.abs(near.x - way.x) <= 60 * U && near.room === way.from, `${what}: walked to it: ${say(near)}`);
    [film, end] = await filmed(async () => {
      await page.keyboard.down(way.key)
      for (const t = Date.now() + 7000; Date.now() < t;) { const w = await world(); if (there(w) && !w.over.length) break }
      await wait(400)
      const w = await world()
      await wait(600)
      const later = await world()
      await page.keyboard.up(way.key)
      check(there(w) && same(w, later), `${what}: ${way.key} still held does no more there: ${say(w)} then ${say(later)}`)
      return later
    })
  } else {
    // Until the way is on view (or, side to side, until past the join) view by view: swipes and taps in turn.
    const dir = way.side === 'left' || way.side === 'right' ? Math.sign(inside) : 0;
    [film] = await filmed(async () => {
      for (let i = 0; i < 16; i++) {
        const w = await world()
        if (dir ? there(w) : (await bare([screen(w, ...way.mark)].filter((p) => p.seen && p.x > w.c.x + 14 && p.x < w.c.x + w.c.w - 14)))) break
        if (w.room !== way.from) break
        await onward(dir || Math.sign(way.x - w.x) || 1, (i + n) % 2)
      }
    })
    if (!dir) {
      if (film.length > 3) smooth(film, `${what}, on the way`, true); // else the way was on view from the start
      [film] = await filmed(async () => {
        const at = screen(await world(), ...way.mark), from = lines.length
        await tapAt(at.x, at.y)
        for (const t = Date.now() + 12000; Date.now() < t;) { const w = await world(); if (there(w) && !w.over.length) return }
        console.log(`     ${picked(from)} at ${at.x.toFixed(0)},${at.y.toFixed(0)}: ${lines.slice(from).filter((l) => !/^TM_(NPC|ART|IN|PIECE|ADVENT_CAM|STATS|PLACARD)/.test(l)).slice(0, 12).join(' ; ')}`)
      })
    }
    end = await settle()
  }
  const slack = way.kind === 'side' ? 900 : 70
  const ok = check(there(end) && Math.abs(end.x - way.end.x) <= slack * U, `${what}: there: ${say(end)}`)
  smooth(film, what, phone && way.kind === 'side')
  const across = film.findIndex((w) => w.room === way.to)
  if (way.from !== way.to && way.kind !== 'side') {
    const ms = fades(film, way, slow)
    if (way.kind !== 'stair') check(ms >= 350 * slow && ms <= 3000 * slow, `${what}: an unhurried step, ${ms.toFixed(0)} ms`)
  } else if (ok) check(across > 0 || way.from === way.to, `${what}: seen from one side to the other`)
  covered.add(way.link)
  if (process.env.SHOTS) await shot(`${n}-${a}-${b}`)
  if (!ok) await goTo(way.end.x, way.end.y) // the next one starts where this should have led
  return film
}

// Every doorway and stair at least once.
const LOOP = ['foyer', 'cafe', 'pond', 'east', 'west', 'balcony', 'fun', 'cafe', 'foyer', 'great', 'pond', 'great', 'balcony', 'great', 'foyer']
async function legs(list) {
  // Each stretch starts where the one before it left the visitor.
  const before = LOOP.findIndex((id, i) => id === list[0] && LOOP[i + 1] === list[1]), from = before > 0 ? wayOf(dest(LOOP[before - 1]), dest(LOOP[before])).end : null
  const at = from ?? plan.places.entrance
  await goTo(at.x, at.y)
  for (let i = 0; i + 1 < list.length; i++) await cross(list[i], list[i + 1], i).catch((e) => check(false, `${list[i]} to ${list[i + 1]} stopped: ${e.message}`))
}
const CUTS = [[0, 5], [5, 9], [9, 14]]
const stretch = (i) => async () => { await legs(LOOP.slice(CUTS[i][0], CUTS[i][1] + 1)) }
async function loop() {
  for (const i of [0, 1, 2]) await stretch(i)()
  const all = new Set([...plan.portals.filter((p) => p.kind !== 'stair').map((p) => [p.id, p.to].sort().join(' ')), ...plan.stairs.map((s) => `stair ${s.n}`)])
  check(all.size === 10 && [...all].every((l) => covered.has(l)), `all ${all.size} links were taken${[...all].filter((l) => !covered.has(l)).map((l) => `, not ${l}`).join('')}`)
}

async function load(query = '') {
  const from = lines.length
  await page.goto(`${site.base}/museum?nodebug${query}`)
  const ready = check(await seen(/^TM_READY/, from, 60000), `the hall loads${query}`)
  if (!query) await seen(/^TM_INTRO done/, from, 15000)
  await wait(1000)
  await turned()
  return ready
}
async function turned() {
  const v = page.viewportSize(), hint = page.getByText('Keep playing sideways')
  if (phone && v.width > v.height && await hint.isVisible().catch(() => false)) { await hint.tap(); await wait(800) }
}
async function resize(width, height) { await page.setViewportSize({ width, height }); await wait(1200); await turned() }

// Paintings --------------------------------------------------------------------------------------------

async function closeViewer(from) {
  if (phone) {
    const hits = await seen(/^TM_VIEWER hits .*close:/, from), { c } = await world()
    const [x, y, w, h] = (/close:([-\d.,]+)/.exec(hits ?? '')?.[1] ?? '').split(',').map(Number)
    if (!check(h > 0, 'the viewer has a close button')) return
    await tapAt(c.x + (x + w / 2) * c.k, c.y + (y + h / 2) * c.k)
  } else await press('Escape')
  check(await seen(/^TM_VIEWER close/, from), 'the viewer closes')
  await wait(400)
}
const stance = (n) => { const s = plan.stances[n], r = roomAt(s.x); return [r.id, (s.x - r.x0) / U, (s.y - r.y0) / U] }
const shows = (from) => lines.slice(from).some((l) => /^TM_VIEWER show/.test(l))
// Opens the painting of slot `n` (E, or a tap on it); the visitor looks at it from its own spot, and is there after.
async function painting(n, byKey, from = lines.length) {
  const { id } = pieceAt(n), name = `painting ${n}`
  if (byKey) await press('KeyE'); else from = await tap(`p${n + 1}`)
  const show = await seen(new RegExp(`^TM_VIEWER show ${id}`), from, 14000)
  if (!check(show, `${name} opens by ${byKey ? 'E' : 'a tap'}${show ? '' : `: ${picked(from)}, visitor at ${say(await world())}`}`)) { await press('Escape'); return }
  const before = await world()
  check(is(before, ...stance(n), 91), `${name} is looked at from its own spot: ${say(before)} for ${stance(n).map((v) => v.toFixed?.(0) ?? v)}`)
  await closeViewer(from)
  check(same(before, await world()), `closing ${name} leaves the visitor there: ${say(await world())}`)
}
// The whole picture is on view from where the visitor stands.
async function whole(n) {
  const w = await world(), it = w.items[`p${n + 1}`]
  if (!check(it, `painting ${n} hangs by its spot: ${say(w)}`)) return
  const corners = [[-1, -1], [1, 1]].map(([i, j]) => screen(w, it.x + i * it.w / 2, it.y + j * it.h / 2)), feet = screen(w, w.x, w.y)
  check([...corners, feet].every((p) => p.seen), `the whole of painting ${n} and the visitor are in view from its spot: ${corners.map((p) => `${p.x | 0},${p.y | 0}`)}`)
  return [w, it]
}

// Parts ------------------------------------------------------------------------------------------------

// The ends of each floor: { room, rx, up, side, closed }.
const ends = () => plan.surfaces.filter((s) => !s.stair).flatMap((s) => {
  const r = plan.rooms.find((r) => r.id === s.room)
  return ['left', 'right'].map((side) => ({ r, side, x: side === 'left' ? s.x0 : s.x1, y: s.y0,
    closed: !plan.joins.some((j) => Math.abs(j.y - s.y0) < 1e-3 && j[side === 'left' ? 'right' : 'left'] === r.id) }))
}).filter((e) => e.closed)

async function walk() {
  // In from the front door: filmed from the first frame, from below the view up to the floor, once the curtain is up.
  await reopen(true)
  await load()
  // A software renderer runs the game's clock slow: film until the feet are on the floor.
  for (const end = Date.now() + 20000; Date.now() < end;) { const f = await world(); if (f && f.foot >= f.y - U) break; await wait(200) }
  const film = (await page.evaluate(() => { window.__lab.on = false; return window.__lab.frames.splice(0) })).map(placed).filter(Boolean)
  const w = await world(), door = spot('entrance'), low = (f) => (f.foot - f.camera[1] + f.camera[3] / 2) / U
  check(Number.isFinite(film[0]?.foot), 'the "world" hook gives the drawn feet')
  check(film[0]?.room === 'foyer' && film[0].rx >= door - 5 && film[0].rx <= door + 105, `a visit starts at the front door: ${say(film[0])}`)
  check(film.some((f) => low(f) < -100) && film.some((f) => low(f) > 0 && low(f) < 38), `the visitor comes in from below the front edge: ${film.filter((_, i) => i % 5 === 0).map((f) => low(f).toFixed(0)).slice(0, 24).join(' ')}`)
  check(w.room === 'foyer' && w.up === 0 && w.rx >= door - 5 && w.rx <= door + 300 && low(w) >= 39, `and stands in the Foyer: ${say(w)}, feet ${low(w).toFixed(0)} up`)
  smooth(film.filter((f) => low(f) > -100), 'the way in')
  await shot('arrived')

  // An arch wants a push: neither a brush past it nor a touch of the key takes it.
  const arch = plan.portals.find((p) => p.room === 'foyer' && p.kind === 'arch'), ax = (arch.x - plan.rooms[0].x0) / U
  if (!phone) {
    await go('foyer', ax)
    await press('ArrowUp', 20); await wait(900)
    check(is(await world(), 'foyer', ax), `a touch of Up at the arch does nothing: ${say(await world())}`)
    await go('foyer', ax - 250)
    const past = await hold(['ArrowRight'], (n) => n.rx > ax + 200)
    check(past.done && past.every((n) => n.room === 'foyer' && n.up === 0), `walking past the arch stays in the Foyer: ${say(past.at(-1))}`)
    await go('west', 640)
    await hold(['ArrowUp'], null, 900); await wait(300)
    check(is(await world(), 'west', 640), `Up at a bare wall only walks to it: ${say(await world())}`)
    await go('foyer', 1400)
    const from = await world(); await press('Space'); await wait(900)
    check(same(from, await world()), 'Space only jumps')
  }
  // Sideways past either end of each stair.
  for (const s of plan.stairs) for (const [end, x, y] of [['foot', s.x, s.y], ['top', s.top_x, s.top_y]]) {
    const r = roomAt(x), wall = ends().find((e) => e.r === r && Math.abs(e.y - y) < 1e-3 && e.side === (x > (r.x0 + r.x1) / 2 ? 'right' : 'left'))
    const right = !wall || wall.side === 'right', far = wall ? wall.x : x + 200 * U, dir = right ? 1 : -1
    await goTo(x - dir * 230 * U, y)
    let trace
    if (phone) { trace = (await filmed(async () => { for (let i = 0; i < 2; i++) { await swipe(-0.6 * dir, 0); await settle() } }))[0] } else trace = await hold([right ? 'ArrowRight' : 'ArrowLeft'], (n) => dir * (n.x - far) > -8 * U, 4000)
    check(trace.every((n) => n.room === r.id && Math.abs(n.y - y) < U) && (phone ? dir * (trace.at(-1).x - trace[0].x) > 100 * U : dir * (trace.at(-1).x - far) > -26 * U), `sideways past the ${end} of stair ${s.n} stays on the floor: ${say(trace.at(-1))}`)
  }
  // Closed walls: the visitor stops with the whole body on view, however long they push.
  for (const e of ends()) {
    const dir = e.side === 'right' ? 1 : -1
    await goTo(e.x - dir * 200 * U, e.y)
    if (phone) { await swipe(-0.7 * dir, 0); await settle(); await onward(dir, false) } else await hold([dir > 0 ? 'ArrowRight' : 'ArrowLeft'], null, 1300)
    const n = await settle(3000), side = screen(n, n.x + dir * 45 * U, n.y + 80 * U)
    check(n.room === e.r.id && Math.abs(n.y - e.y) < U && Math.abs(n.x - e.x) < 6 * U && side.x >= n.c.x && side.x <= n.c.x + n.c.w, `the ${e.side} wall of ${e.r.id}${e.y > e.r.y0 ? "'s balcony" : ''} is closed: ${say(n)}`)
  }
}

// Reduced motion: a slow fade, twice as long, and not a cut.
async function still() {
  await reopen(false, true); await load()
  const { x, y } = wayOf(dest('foyer'), dest('cafe'))
  await goTo(x, y); await cross('foyer', 'cafe', 0, 2); await cross('cafe', 'foyer', 1, 2)
}

// How the view stands at every destination and wall, and at the joins.
async function view() {
  // The whole run of rooms beside this one at the visitor's height, in the main camera's coordinates.
  const run = (w) => {
    const r = roomAt(w.x), y = w.y >= UP / 2 ? UP : 0
    let [x0, x1, dx, id] = [r.x0, r.x1, 0, r.id]
    for (let j; (j = plan.joins.find((j) => j.right === id && Math.abs(j.y - y) < 1e-3)); id = j.left) { const l = plan.rooms.find((q) => q.id === j.left); x0 -= l.x1 - l.x0 }
    for (id = r.id; (dx = plan.joins.find((j) => j.left === id && Math.abs(j.y - y) < 1e-3)); id = dx.right) { const q = plan.rooms.find((q) => q.id === dx.right); x1 += q.x1 - q.x0 }
    return [x0, x1]
  }
  const framed = (w, what) => {
    const [cx, cy, vw, vh] = w.camera, least = Math.min(page.viewportSize().width, page.viewportSize().height) < 500 ? 470 : 660, [x0, x1] = run(w), floor = w.y >= UP / 2 ? UP : 0
    const bad = [], no = (ok, t) => { if (!ok) bad.push(t) }, u = (v) => (v / U).toFixed(0)
    no(vh >= 780 * U - 0.01 && vw >= least * U - 0.01, `${u(vw)} x ${u(vh)} is too close`)
    no(Math.min(vh / U / 780, vw / U / least) <= 1.02, `${u(vw)} x ${u(vh)} is too far off`)
    no(Math.abs(cy + vh / 2 - floor - plan.WALL) <= 3 * U, `its top is ${u(cy + vh / 2 - floor)} up, not the cornice`)
    if (x1 - x0 >= vw) no(cx - vw / 2 >= x0 - 2 * U && cx + vw / 2 <= x1 + 2 * U, `it runs past a closed wall by ${u(Math.max(x0 - cx + vw / 2, cx + vw / 2 - x1))}`)
    else no(Math.abs(cx - (x0 + x1) / 2) <= 2 * U, `the narrow rooms are ${u(cx - (x0 + x1) / 2)} off the middle`)
    no(screen(w, w.x, w.y).seen, 'the visitor is out of view')
    const base = w.strips.filter((s) => !s.over).sort((a, b) => a.x0 - b.x0)
    no(base.length && base[0].x0 <= cx - vw / 2 + U && base.at(-1).x1 >= cx + vw / 2 - U, 'the strips do not fill the screen')
    base.slice(1).forEach((s, i) => {
      const l = base[i], j = plan.joins.find((j) => j.left === l.room && j.right === s.room), a = plan.rooms.find((r) => r.id === l.room), b = plan.rooms.find((r) => r.id === s.room)
      no(j && Math.abs(l.x1 - s.x0) < U && Math.abs(a.x1 + l.dx - b.x0 - s.dx) < U && Math.abs(a.x1 + l.dx - l.x1) < U, `${l.room} and ${s.room} do not meet at their join`)
    })
    check(!bad.length, `${what}: the view is right (${say(w)}, ${w.strips.map((s) => s.room).join(' ')})${bad.length ? `: ${bad.join(' ; ')}` : ''}`)
  }
  for (const d of plan.destinations) { const at = arrival(d.id); await goTo(at.x, at.y); framed(await settle(4000), d.id) }
  for (const e of ends()) { await goTo(e.x, e.y); framed(await settle(4000), `the ${e.side} wall of ${e.r.id}`) }
  await go('great', 500); await shot('great')
  // A signpost's board walks the visitor to its place.
  const post = plan.posts.find((p) => p.room === 'foyer'), board = post.to.findIndex((b) => b.place === 'pond') + 1
  await goTo(post.x, 0); await settle(); await tapFor(`${post.id}-${board}`, /^TM_PICK signpost/, "a signpost's board is tapped", 0.5, 0.5, 4000)
  for (const end = Date.now() + 40000; Date.now() < end && !is(await world(), 'pond', spot('pond'));) await wait(500)
  check(is(await world(), 'pond', spot('pond')), `and leads to its place: ${say(await world())}`)
  // Up stair 1: the same room all the way, no fade, the view climbing with the visitor.
  const s = plan.stairs[0]
  await goTo(s.x, 0)
  const film = await cross('great', 'balcony', 1)
  check(film.every((w) => w.room === 'great' && screen(w, w.x, w.y).seen), 'stair 1 stays in the Great hall and in view')
  // The rail by the visitor, the join and the arch of the balcony, both ways: on 21:9 the Fun Zone is seen beside it.
  await go('great', 800, UP / U); await settle(); await shot('balcony')
  const { x: edge } = wayOf(dest('balcony'), dest('fun'))
  await goTo(edge + 60 * U, UP); await settle(); await shot('join')
  await cross('balcony', 'fun', 0); await cross('fun', 'balcony', 1)
  const arch = wayOf(dest('balcony'), dest('west'))
  await goTo(arch.x, UP); await cross('balcony', 'west', 0); await shot('west'); await cross('west', 'balcony', 1)
  // Turned, the phone or window reframes at once and keeps the visitor's place.
  await go('pond', 1300)
  const a = await world()
  await resize(H, W)
  const b = await world()
  check(same(a, b), `turning the screen keeps the visitor's place: ${say(b)}`); framed(b, 'turned')
  await page.screenshot({ path: join(out, `turned-${size}.png`) })
  await resize(W, H)
  framed(await settle(), 'and back')
}

// BRIEF.md section 5: the middle of the floor, then a third, two thirds, a quarter, three quarters; the first 60 clear of every
// way. Its table counts from 34 inside a closed wall.
function arrival(id) {
  const d = dest(id), shut = (side) => ends().some((e) => e.r.id === d.room && e.side === side && Math.abs(e.y - d.y) < 1e-3) ? 34 * U : 0
  const s = { x0: d.x0 + shut('left'), x1: d.x1 - shut('right') }
  const taken = [...plan.portals.filter((p) => p.room === d.room && p.kind !== 'stair' && Math.abs(p.y - d.y) < 1e-3).map((p) => [p.x, p.w / 2]),
    ...plan.stairs.flatMap((t) => [[t.room, t.x, t.y], [t.to, t.top_x, t.top_y]].filter(([room, , y]) => room === d.room && Math.abs(y - d.y) < 1e-3).map(([, x]) => [x, t.half]))]
  for (const k of [1 / 2, 1 / 3, 2 / 3, 1 / 4, 3 / 4]) { const x = s.x0 + k * (s.x1 - s.x0); if (taken.every(([wx, half]) => Math.abs(x - wx) >= half + 60 * U)) return { x, y: d.y, room: d.room } }
}
const at = (w, id) => { const p = arrival(id); return !!w && w.room === p.room && Math.abs(w.y - p.y) < 2 * U && Math.abs(w.x - p.x) <= 45 * U }

async function things() {
  // Eight works: each opens from its own spot, and from across the room.
  for (let n = 0; n < 8; n++) {
    const [room, rx, up] = stance(n), r = plan.rooms.find((r) => r.id === room)
    await go(room, rx, up); await whole(n)
    await painting(n, !phone)
    const it = (await world()).items[`p${n + 1}`]
    if (!it) continue
    // From the painting's far side where it hangs off its spot (a phone's view leans that way), else from where the room is longer.
    const off = phone ? 165 : 380, dir = Math.abs(it.x - r.x0 - rx * U) > 60 * U ? Math.sign(it.x - r.x0 - rx * U) : rx > r.w / 2 ? -1 : 1
    await go(room, Math.max(70, Math.min(r.w - 70, rx + dir * off)), up); await settle(3000)
    await painting(n, false)
  }
}

// Only the visitor's own floor answers, and across the join what is drawn there does.
async function floors() {
  const quiet = async (what, act) => { const from = lines.length; await act(); await wait(2500); check(!shows(from), `${what}: ${picked(from)}`) }
  const high = stance(7), low = stance(2)
  await go('great', high[1]); await settle(3000)
  if (!phone) await quiet('E under the balcony painting opens nothing', () => press('KeyE'))
  await quiet('the balcony painting does not answer from below', () => tap('p8'))
  await go('great', low[1], UP / U); await settle(3000)
  if (!phone) await quiet('E above the lower painting opens nothing', () => press('KeyE'))
  const w = await world(), it = w.items.p3, under = it && await bare(points(w, it))
  if (under) await quiet('the lower painting does not answer from the balcony', () => tapAt(under.x, under.y)); else console.log('     the lower painting is out of view from the balcony at this size')
  // As wide as it takes to see the balcony painting from the Fun Zone.
  const fun = plan.rooms.find((r) => r.id === 'fun')
  if (phone) { if (W < H) await resize(H, W) } else if (W / H < 2) await resize(2560, 1080)
  await go('fun', fun.w - 120); await settle(3000); await shot('across')
  const p8 = await world().then((w) => w.items.p8 && bare(points(w, w.items.p8)))
  if (!p8) return console.log('     the balcony painting is out of view from the Fun Zone at this size')
  await painting(7, false)
  await shot('across-after')
  if (page.viewportSize().width !== W) await resize(W, H)
}

const close = async () => { for (let i = 0; i < 2; i++) { await press('Escape'); await wait(500) } }
// Set down at `from`, walks within reach of `rx` by itself.
async function come(room, from, rx) { await go(room, from); const t = await walkTo(rx); check(t.done, `a walk to ${room} ${rx.toFixed(0)}: ${say(t.at(-1))}`) }
// Tapped from out of reach, a thing is walked to before it answers.
async function walked(rx, slack = 100) { const w = await settle(); check(Math.abs(w.rx - rx) <= slack && w.up === 0, `the visitor walked to it: ${say(w)}`) }

async function props() {
  const cat = thing('cafe-cat-1'), counter = thing('cafe-front'), bag = thing('guestboard-sit-area'), shop = thing('gift-shop')
  await go('cafe', cat - (phone ? 200 : 420)); if (!phone) { await tapFor('c6', /^TM_PICK walk/, 'the cafe cat, out of reach, is walked to', 0.45, 0.7); await walked(cat, 170) } // a phone shows nothing out of reach
  await tapFor('c6', /^TM_PICK cafe-cat/, 'and answers')
  await go('cafe', counter - (phone ? 130 : 200)); await tapFor('c7', /^TM_CUP held/, 'the matcha comes to the paw', 0.5, 0.5, 8000); await walked(counter, 130)
  await walkTo((await world()).rx - 90); await tapFor('c7', /^TM_CUP away/, 'and goes home')
  await come('fun', bag - 420, bag - 240)
  if (await tapFor('b3', /^TM_SIT seated/, 'the beanbag seats the visitor', 0.22, 0.3, 8000)) { await wait(800); await shot('seated'); await tapFor('b3', /^TM_SIT standing/, 'and lets them up', 0.22, 0.3) }
  await go('fun', thing('booth-bow') + 150); await tapFor('booth-bow', /^TM_BOOTH props [1-9]/, 'a photo booth prop is walked to and worn', 0.5, 0.5, 8000)
  await come('cafe', shop - 250, shop - 40)
  const popup = context.waitForEvent('page', { timeout: 5000 }).catch(() => null)
  await tapFor('g6', /^TM_PICK gift-shop-button/, 'the gift shop button')
  const opened = await popup
  check(opened, 'and opens the shop'); await opened?.close()
  // The first statue, the helmet and the hidden coin, wherever this visit put them ("where" gives world units).
  const statue = thing('stand-2')
  await go('pond', statue - (phone ? 170 : 300))
  const key = Object.entries((await world()).items).find(([k, it]) => /^s\d+$/.test(k) && it.name.startsWith('pedestal'))?.[0]
  if (check(key, 'a statue is in view')) { await tapFor(key, /^TM_PICK walk/, 'the statue, out of reach, is walked to', 0.5, 0.6); await walked(statue, 170); await tapFor(key, /^TM_PICK pedestal/, 'and answers', 0.5, 0.6) }
  const from = lines.length
  await hook('where'); await seen(/^TM_WHERE character/, from)
  const spotOf = (name) => { const l = lines.slice(from).find((t) => t.startsWith(`TM_WHERE ${name} `)); return l && l.split(' ').slice(2).map(Number) }
  const beside = async ([x], by) => { const r = roomAt(x), floor = r.balcony && spotOf('coin')?.[0] === x && spotOf('coin')[1] > UP ? UP : r.y0; await goTo(Math.min(r.x1 - 70 * U, x + by * U), floor); await wait(500) }
  const stand = spotOf('helm-stand'), coin = spotOf('coin')
  if (check(stand, 'a statue place holds the helmet')) {
    await beside(stand, 100)
    const k = Object.entries((await world()).items).find(([, it]) => Math.abs(it.x - stand[0]) < 0.6 && it.name.startsWith('pedestal-4'))?.[0]
    if (check(k, 'its stand is in view') && await tapFor(k, /^TM_HELM held/, 'the helmet goes on', 0.5, 0.75, 6000)) await tapFor(k, /^TM_HELM away/, 'and goes back', 0.5, 0.6)
  }
  if (check(coin, 'the coin is hidden somewhere')) {
    await beside(coin, 130)
    const w = await world(), k = ['kh', 'k'].find((k) => w.items[k])
    if (check(k, `the coin is in view from ${say(w)}`)) await tapFor(k, /^TM_COIN found/, 'the coin is found', 0.5, 0.5, 9000)
    await wait(1200); await shot('coin'); await close()
  }
}

async function people() {
  const help = thing('help-center'), x = (plan.people.percy.x - plan.rooms[0].x0) / U
  await come('foyer', help - 380, help - 140); await tapFor('help-cat-1', /^TM_SHEET help/, 'the help cat opens the guide', 0.5, 0.5); await wait(800); await shot('help'); await close()
  // Percy, from too far to talk and then from beside him. His face is drawn by main/npcs, so he is tapped by place.
  const percy = async () => { const w = await world(), p = screen(w, plan.people.percy.x, 60 * U), from = lines.length; if (check(p.seen, `Percy is in view from ${say(w)}`)) await tapAt(p.x, p.y); return from }
  await go('foyer', x - (phone ? 200 : 306))
  let from
  if (!phone) { from = await percy(); await wait(1200); check(!lines.slice(from).some((l) => /^TM_TALK npc/.test(l)), `Percy does not talk from across the room: ${picked(from)}`) }
  await go('foyer', x - 110)
  from = await percy(); check(await seen(/^TM_TALK npc percy/, from), `Percy talks beside him: ${picked(from)}`); await wait(1200); await shot('percy'); await close()
  const board = thing('guestboard-board'), sit = thing('guestboard-sit-area'), desk = thing('sothebys-desk'), tree = thing('christmas-tree')
  await go('fun', board + 10); await tapFor('b1', /^TM_GB screen/, 'the guest board is walked to and opens', 0.5, 0.5, 8000); await wait(1200); await close()
  from = lines.length
  await come('fun', sit - 380, sit - 60); await tapFor('b3', /^TM_PICK computer/, 'the computer opens the games', 0.7, 0.5); check(await seen(/^TM_MINIGAME/, from, 5000), 'its desktop is up'); await wait(1200); await close()
  await come('fun', desk - 330, desk - 110); await tapFor('sothebys-desk', /^TM_TALK npc sprig/, 'Sothebys answers at the desk', 0.5, 1.15); await wait(1200); await close()
  from = lines.length
  await come('foyer', tree - 340, tree - 100); await tapFor('hall-christmas-tree', /^TM_PICK hall-christmas-tree/, 'the tree answers', 0.5, 0.6); check(await seen(/^TM_ADVENT_UI/, from, 4000), 'with its hunt'); await wait(800); await close()
  // Who is where: the four always there, the two of this shift, and never anyone in a room that is not theirs.
  const HOME = { ...Object.fromEntries(Object.entries(plan.people).map(([id, p]) => [id, p.room])), bun: 'cafe', sprig: 'fun' }, LOCALS = Object.keys(plan.people).filter((id) => plan.people[id].live === 'one-per-visit')
  for (const room of new Set(Object.values(HOME))) { await goTo(arrival(room).x, arrival(room).y); await wait(1500) }
  for (const at of [...Object.values(plan.people).flatMap((p) => p.walk ?? [p]), plan.places.ochre]) { await goTo(at.x, at.y); await wait(1100) } // off to one side of long rooms
  const met = new Map()
  for (const l of lines) { const m = /^TM_NPC shown (\w+) ([-\d.]+)/.exec(l); if (m) met.set(m[1], [...met.get(m[1]) ?? [], roomAt(+m[2])?.id]) }
  for (const id of ['percy', 'moss', 'bun', 'sprig']) check(met.has(id), `${id} is there`)
  const shift = (s) => Object.keys(plan.people).filter((id) => plan.people[id].live === s && met.has(id)).length
  check([shift('shift-A'), shift('shift-B')].sort().join().endsWith('2'), `a whole shift is in: ${[...met.keys()].join(' ')}`)
  check(LOCALS.filter((id) => met.has(id)).length <= 1, 'and at most one of the three locals')
  for (const [id, rooms] of met) if (HOME[id] && !LOCALS.includes(id)) check(rooms.every((r) => r === HOME[id]), `${id} keeps to ${HOME[id]}: ${[...new Set(rooms)]}`)
}

// The map card's tiles, as it logs them in the page's own px: { id: { x, y, w, h } } in CSS px.
async function openMap() {
  const from = lines.length
  await page.evaluate(() => { window.__tmMapCmd = 'open' })
  if (!check(await seen(/^TM_MAPCARD open/, from, 6000), 'the map opens')) return null
  await wait(500)
  const { c } = await world(), tiles = {}
  for (const l of lines.slice(from)) { const m = /^TM_MAPCARD (?:room|tile) (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(l); if (m && dest(m[1])) { const [x, y, w, h] = m.slice(2).map((v) => v * c.k); tiles[m[1]] = { x: c.x + x, y: c.y + y, w, h } } }
  return tiles
}
const pin = (from = 0) => { const m = /^TM_MAPCARD pin (\S+) ([-\d.]+) ([-\d.]+)/.exec(lines.slice(from).findLast((l) => /^TM_MAPCARD pin/.test(l)) ?? ''); return m && { id: m[1], x: +m[2], y: +m[3] } }
const shut = (from) => seen(/^TM_MAPCARD close/, from, 3000)
const arrived = async (id) => { for (const end = Date.now() + 6000; Date.now() < end;) { if (at(await world(), id)) break; await wait(80) } return settle(3000) }

async function map() {
  await go('foyer', 1600)
  let tiles = await openMap()
  if (!tiles) return
  await shot('map')
  const ids = Object.keys(tiles), main = plan.destinations.filter((d) => !d.extra).map((d) => d.id), least = Math.min(...Object.values(tiles).flatMap((t) => [t.w, t.h]))
  if (!check(main.length === 8 && main.every((id) => ids.includes(id)), `the map has the 8 tiles: ${ids.length}`)) return
  check(least >= 40, `every tile is at least 40 px each way: ${least.toFixed(1)}`)
  const floors = [2, 1].map((f) => main.filter((id) => dest(id).floor === f).map((id) => tiles[id])), low = Math.max(...floors[0].map((t) => t.y + t.h)), top = Math.min(...floors[1].map((t) => t.y))
  if (W < H) check(low <= top + 1, 'Upstairs is above the ground floor')
  else check(Math.max(...floors[1].map((t) => t.x + t.w)) <= Math.min(...floors[0].map((t) => t.x)) + 1, 'the ground floor is left of Upstairs')
  for (const f of [1, 2]) { const on = main.map(dest).filter((d) => d.floor === f); check(on.every((a) => on.every((b) => (a.column >= b.column || tiles[a.id].x < tiles[b.id].x) && (a.row >= b.row || tiles[a.id].y + tiles[a.id].h > tiles[b.id].y + tiles[b.id].h))), `floor ${f} is drawn as the plan has it: the back up, the front down`) }
  // A drag never travels, on a tile or off it.
  const middle = (t) => [t.x + t.w / 2, t.y + t.h / 2]
  let from = lines.length
  const [dx, dy] = middle(tiles.pond)
  for (const [mx, my] of [[14, 0], [0, 40]]) {
    if (phone) { await touch('touchStart', dx, dy); for (let i = 1; i <= 5; i++) { await touch('touchMove', dx + mx * i / 5, dy + my * i / 5); await wait(40) } await touch('touchEnd') } else { await page.mouse.move(dx, dy); await page.mouse.down(); for (let i = 1; i <= 5; i++) { await page.mouse.move(dx + mx * i / 5, dy + my * i / 5); await wait(40) } await page.mouse.up() }
    await wait(700)
    check(!lines.slice(from).some((l) => /^TM_MAPCARD (close$|travel)/.test(l)) && (await world()).room === 'foyer', `a drag of ${mx},${my} goes nowhere: ${say(await world())} ${lines.slice(from).filter((l) => /^TM_MAPCARD (close$|travel)/.test(l))}`)
  }
  await press('Escape'); check(await shut(from), 'Escape closes the map')
  // Every room, by a tap; the pin is on the tile of the room the visitor is in.
  for (const id of main) {
    await wait(300)
    tiles = await openMap()
    if (!tiles?.[id]) { check(false, `${id} is on the map`); continue }
    from = lines.length
    await tapAt(...middle(tiles[id]))
    const closed = await shut(from), w = await arrived(id)
    check(closed && at(w, id), `a tap goes to ${id}: ${say(w)}`)
    const open = lines.length, t = await openMap(), p = pin(open), { c } = await world()
    const box = t?.[id]
    check(p && box && c.x + p.x * c.k >= box.x - 12 && c.x + p.x * c.k <= box.x + box.w + 12 && c.y + p.y * c.k >= box.y - 24 && c.y + p.y * c.k <= box.y + box.h + 12, `the pin is in ${id}: ${JSON.stringify(p)}`)
    await press('Escape'); await wait(200)
  }
}
// The same by keyboard, and the pin on the stairs.
async function mapkeys() {
  if (phone) return console.log('     not run: a phone has no keys')
  const main = plan.destinations.filter((d) => !d.extra).map((d) => d.id), gone = new Set()
  await go('west', 640)
  for (let i = 0; i < main.length + 1; i++) {
    const began = lines.length
    if (!await openMap()) return
    for (let t = 0; t < 60 && lines.slice(began).filter((l) => l.startsWith('TM_MAPCARD focus')).length < i + 1; t++) { await press('Tab', 60); await wait(250) }
    const from = lines.length, was = await world()
    await press(i % 2 ? 'Space' : 'Enter'); await shut(from); await wait(900)
    const w = await settle(3000), d = plan.destinations.find((d) => at(w, d.id))
    console.log(`     ${i + 1}: ${lines.slice(began).filter((l) => /^TM_MAPCARD (focus|travel|close$)/.test(l)).map((l) => l.split(' ').slice(1).join(' ')).join(', ')} -> ${say(w)}`)
    if (d && !same(w, was)) gone.add(d.id)
    await press('Escape')
  }
  check(main.every((id) => gone.has(id)), `Tab, Enter and Space reach every tile${main.filter((id) => !gone.has(id)).map((id) => `, not ${id}`).join('')}`)
  for (const s of plan.stairs) {
    const spots = []
    for (const k of [0, 0.25, 0.75, 1]) {
      const lowHalf = s.room === s.to || k < 0.5
      await goTo((lowHalf ? s.x : s.top_x) + (lowHalf ? k : k - 1) * (s.top_x - s.x - s.shift), k * UP)
      const from = lines.length; await openMap(); spots.push(pin(from)); await press('Escape'); await wait(250)
    }
    const steps = spots.slice(1).map((p, i) => p && spots[i] ? Math.hypot(p.x - spots[i].x, p.y - spots[i].y) : 0)
    check(spots.every(Boolean) && steps.every((d) => d > 1), `the pin moves along stair ${s.n}: ${spots.map((p) => p && `${p.x},${p.y}`).join(' ')}`)
  }
}

// /museum?hallRoom=<id>, several visits at a time.
async function links() {
  slots = 27; plan = hallPlan(slots)
  const visit = async (id) => {
    const v = await open(true), from = v.lines.length
    await v.page.goto(`${site.base}/museum?nodebug&hallRoom=${id}`)
    check(await seen(/^TM_READY/, from, 60000, v.lines), `?hallRoom=${id} loads`)
    const first = placed((await v.page.evaluate(() => window.__lab.frames)).at(-1) ?? null)
    await wait(2500)
    return Object.assign(v, { first, w: await world(v.page) })
  }
  const ids = [...plan.destinations.map((d) => d.id)]
  check(ids.length === 9 && ids.includes('annex-0'), `27 works open one more gallery: ${ids.length} places`)
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let id = ids.shift(); id; id = ids.shift()) {
      const v = await visit(id)
      check(at(v.w, id) && !v.lines.some((l) => /^TM_INTRO walk/.test(l)), `?hallRoom=${id} opens there, with no walk in: ${say(v.w)}`)
      check(same(v.first, v.w), `and the visitor is not moved once the curtain lifts: ${say(v.first)}`)
      await v.context.close()
    }
  }))
  const lost = await visit('no-such-room'), door = spot('entrance')
  check(lost.w?.room === 'foyer' && lost.w.rx >= door - 5 && lost.w.rx <= door + 300, `an unknown room opens the Foyer's entrance: ${say(lost.w)}`)
  await lost.context.close()
  // The link counts once: out to the Atelier and back is an ordinary return.
  const once = await visit('west')
  let from = once.lines.length
  await once.page.evaluate(() => { window.__tmRoom = 'atelier' }); await seen(/^TM_ROOM enter atelier/, from, 25000, once.lines); await wait(3000)
  from = once.lines.length
  await once.page.evaluate(() => { window.__tmRoom = 'hall' })
  check(await seen(/^TM_ROOM enter hall/, from, 25000, once.lines) && await seen(/^TM_READY/, from, 25000, once.lines), 'back in the hall from the Atelier')
  await wait(2500)
  const w = await world(once.page)
  check(w?.room === 'foyer', `and not in the linked room again: ${say(w)}`)
  await once.context.close()
}

// Back in the hall by the other room's own way out: beside the door, clear of it, on its floor.
async function back(from, room, rx, name) {
  if (!check(await seen(/^TM_ROOM enter hall/, from, 15000) && await seen(/^TM_READY/, from, 25000), `back in the hall from ${name}`)) return
  await seen(/^TM_PASSAGE arrive (done|still)/, from, 6000)
  const w = await settle()
  check(is(w, room, rx, 0, 200) && Math.abs(w.rx - rx) > 60, `beside ${name}'s door again, clear of it: ${say(w)} (door ${rx})`)
  await shot(`back-${name}`)
  const step = await walkTo(w.rx + (w.rx > 1500 ? -120 : 120)); check(step.done, `and free to walk: ${say(step.at(-1))}`)
}
// A side doorway's name is walked through; and a room picked on the map wins over a walk to a door.
async function wishes() {
  const right = plan.rooms.find((r) => r.id === 'foyer')
  for (const off of phone ? [60] : [60, 420]) {
    await go('foyer', right.w - off); await settle(3000)
    const w = await world(), [key] = Object.entries(w.items).find(([, it]) => it.name === 'way' && Math.abs(it.x - right.x1) < 400 * U && it.x < right.x1 && it.y > 200 * U) ?? []
    const plate = key ?? Object.keys(w.items).find((k) => /foyer-great/.test(k))
    if (check(plate, `the great hall's name is in view: ${Object.entries(w.items).map(([k, i]) => k + '=' + i.name).join(' ').slice(0, 300)}`)) { await tap(plate, 0.5, 0.5); await wait(600); const end = await settle(); check(end.room === 'great', `a tap on it from ${off} off walks through: ${say(end)}`) }
  }
  if (phone) return
  await go('foyer', spot('atelier') + 560); await settle(3000)
  let from = await tap('d1', 0.5, 0.4); await wait(500)
  const tiles = await openMap(); if (!tiles) return
  await tapAt(tiles.east.x + tiles.east.w / 2, tiles.east.y + tiles.east.h / 2); await arrived('east'); await wait(3000)
  check((await world()).room === 'east' && !lines.slice(from).some((l) => /^TM_DOOR .* enter/.test(l)), `the map wins over the walk to the door: ${say(await world())}`)
}

async function doors() {
  const canvas = () => page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  // The other rooms' cameras, from their own probe: x y height.
  const elsewhere = async (x, y) => { const [cx, cy, vh] = lines.filter((l) => /^TM_ADVENT_CAM/.test(l)).at(-1).split(' ').slice(1).map(Number), c = await canvas(); await tapAt(c.x + c.w / 2 + (x - cx) * c.h / vh, c.y + c.h / 2 - (y - cy) * c.h / vh) }
  await come('foyer', spot('atelier') + 330, spot('atelier') + 110)
  let from = await tap('d1', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR atelier enter/, from, 8000) && await seen(/^TM_ATELIER (loaded|curtain lift)/, from, 25000), `the Atelier's door leads there: ${picked(from)}`)) {
    await wait(3500); await shot('in-atelier'); from = lines.length; await elsewhere(-3.1, 1.3); await back(from, 'foyer', spot('atelier'), 'atelier')
  }
  await come('pond', spot('pond') - 280, spot('pond') - 60)
  from = await tap('d2', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR pond enter/, from, 8000) && await seen(/^TM_POND ready/, from, 25000), `the pond's door leads there: ${picked(from)}`)) {
    await wait(4000); await shot('in-pond'); from = lines.length; await elsewhere(-5.6, 1.2)
    check(await seen(/^TM_POND leave hall/, from, 8000), 'the forest gate leads out of the pond'); await back(from, 'pond', spot('pond'), 'pond')
  }
}
async function home() {
  const dash = spot('odyssey'), own = spot('home')
  await come('pond', dash - 330, dash - 110)
  let from = await tap('od', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR odyssey enter/, from, 8000) && await seen(/^TM_ODYSSEY open/, from, 20000), `The Odyssey Dash opens at its door: ${picked(from)}`)) {
    const a = await world(); await wait(1500); await shot('odyssey')
    await press('Escape'); check(await seen(/^TM_ODYSSEY close/, from, 5000), 'Escape leaves the game'); await wait(800)
    const b = await world(); check(is(b, 'pond', dash) && same(a, b), `at its door still: ${say(b)}`)
  }
  await come('foyer', own + 330, own + 110)
  from = await tap('md', 0.5, 0.4)
  check(await seen(/^TM_DOOR home locked/, from, 8000) && await seen(/^TM_SHEET/, from, 4000), 'a guest finds their room locked, with the way to sign in'); await wait(600); await close()
  check(is(await world(), 'foyer', own, 0, 60), `at its door still: ${say(await world())}`)
  member = true
  await load()
  await come('foyer', own + 330, own + 110)
  from = await tap('md', 0.5, 0.4)
  if (check(await seen(/^TM_DOOR home enter/, from, 8000) && await seen(/^TM_PERSONAL r-tour/, from, 25000), `a member's door leads to their room: ${picked(from)}`)) {
    await wait(2500); await shot('in-home')
    // The way out is the door at the room's left end, where the visitor came in.
    from = lines.length
    const c = await page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    for (const u of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) { await tapAt(c.x + c.w * u, c.y + c.h * 0.65); if (await seen(/^TM_DOOR hall enter/, from, 700)) break }
    if (check(await seen(/^TM_DOOR hall enter/, from, 1000), "their room's door leads out")) await back(from, 'foyer', own, 'home')
  }
  member = false
}

// A hall of `n` works: which hang where, all whole, and nothing where there is none.
async function grown(n) {
  check(await seen(new RegExp(`^TM_PAGE 0 .*total=${n}$`), 0, 8000), `the hall knows its ${n} works`)
  const base = hallPlan(26), moved = base.destinations.filter((d) => { const m = dest(d.id); return !m || m.x0 !== d.x0 || m.y !== d.y || m.column !== d.column || m.row !== d.row })
  check(!moved.length && base.portals.every((p) => plan.portals.some((q) => q.id === p.id && q.x === p.x)), 'no room or way has moved')
  const bare_ = [...Array(26).keys()].filter((i) => i >= n)
  if (n > 26) {
    // On from the pond bay's right end, by foot, to the last painting of all; and back.
    const p = plan.portals.find((p) => p.room === 'pond' && p.side === 'right')
    await goTo(p.x - 250 * U, p.y)
    if (phone) for (let i = 0; i < 6 && (await world()).room !== 'annex-0'; i++) await onward(1, i % 2); else await hold(['ArrowRight'], (w) => w.room === 'annex-0' && w.rx > 200)
    check((await world()).room === 'annex-0', `the pond bay runs on into the new gallery: ${say(await world())}`)
    await walkTo(stance(n - 1)[1]); await settle(); await whole(n - 1); await painting(n - 1, !phone); await shot('annex')
    if (phone) for (let i = 0; i < 8 && (await world()).room !== 'pond'; i++) await onward(-1, i % 2); else await hold(['ArrowLeft'], (w) => w.room === 'pond' && w.rx < 3000)
    check((await world()).room === 'pond', `and back: ${say(await world())}`)
    return
  }
  for (let i = 0; i < n; i++) {
    await go(...stance(i)); await settle(3000)
    const got = await whole(i)
    if (!got) continue
    const [w, it] = got
    check(it.name === `piece-${pieceAt(i).id}` && roomAt(it.x).id === stance(i)[0], `slot ${i} is in ${stance(i)[0]}: ${it.name}`)
    // Clear of doors, statues and furniture. The coin peeks from behind a frame, and a glimpse is seen through an arch.
    const over = Object.entries(w.items).filter(([k, o]) => !/^(p\d+|q\d+|kh?|glimpse-.*)$/.test(k) && Math.abs(o.x - it.x) < (o.w + it.w) / 2 - 12 * U && Math.abs(o.y - it.y) < (o.h + it.h) / 2 - 12 * U).map(([k]) => k)
    check(!over.length, `painting ${i} is clear of everything else${over.length ? `, not of ${over.join(' ')}` : ''}`)
    if (n <= 8) { await painting(i, !phone); check((await world()).room === stance(i)[0], `and closes in ${stance(i)[0]}`) }
  }
  // An empty place opens nothing.
  for (const i of bare_.slice(0, 7)) {
    await go(...stance(i))
    const w = await world(), it = w.items[`p${i + 1}`], from = lines.length
    check(!it || !it.name.startsWith('piece-'), `slot ${i} is empty: ${it?.name ?? 'nothing'}`)
    const p = it && await bare(points(w, it))
    if (p) await tapAt(p.x, p.y)
    if (!phone) await press('KeyE')
    await wait(700)
    check(!shows(from), `and opens nothing: ${picked(from)}`)
    await press('Escape')
  }
  await shot(`last-${n}`)
}

const PARTS = { walk, loop, loop1: stretch(0), loop2: stretch(1), loop3: stretch(2), still, view, things, floors, props, people, map, mapkeys, links, wishes, doors, home,
  slots1: () => grown(1), slots8: () => grown(8), slots26: () => grown(26), slots27: () => grown(27) }
const WORKS = { things: 8, floors: 8, slots1: 1, slots8: 8, slots27: 27 }, OWN = ['walk', 'still', 'links'] // these open the hall themselves
const started = Date.now()
let loaded = null
for (const name of parts.split(',')) {
  if (!PARTS[name]) throw new Error(`no part ${name}`)
  console.log(`-- ${name}`)
  const t = Date.now()
  slots = WORKS[name] ?? 26; plan = hallPlan(slots)
  try {
    if (OWN.includes(name)) loaded = null
    else if (loaded !== slots) { await reopen(); await load(); loaded = slots }
    await PARTS[name]()
  } catch (e) { check(false, `${name} stopped: ${e.stack.split('\n').slice(0, 3).join(' ')}`); await shot(`stopped-${name}`).catch(() => {}) }
  console.log(`     ${name} took ${((Date.now() - t) / 1000).toFixed(0)} s`)
}
await shot('end').catch(() => {})
console.log(`${failed ? `FAILED ${failed}` : 'PASSED'} ${size} ${parts} in ${((Date.now() - started) / 1000).toFixed(0)} s`)
await browser.close()
rmSync(live, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
