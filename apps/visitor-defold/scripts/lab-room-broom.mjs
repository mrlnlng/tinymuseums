// The owner's broom, now carried: tap the broom by the door, walk over every dust spot, and the last
// one gives the existing reward and puts the broom back. A fake rooms API serves one owner room with
// six spots, three of them beyond the camera at the start, so the off-screen arrows are exercised too.
//
// Captures at 1920x1080, 390x844 @3x touch and 844x390 @3x touch:
//   - the stand before the sweep, and the character holding the broom with the right edge arrow;
//   - midway, with the left and right arrows pointing at the dust still off screen;
//   - the last-spot reward sparkle, and the broom back by the door afterwards;
//   - a visitor's tap on the broom does nothing (one size).
//
// Usage from apps/visitor-defold (through the browser gate):
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-room-broom.mjs [bundle] [out]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-broom/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/broom')
mkdirSync(out, { recursive: true })

const OWNER = '11111111-1111-4111-8111-111111111111'
const ROOM = 'r-broom'
const WIDTH = 26
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const PLACE = (id, kind, ref, zone, x, y) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }) })
const PLACEMENTS = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('finish-floor', 'finish', 'floor-oak', 'flooring', 0),
  PLACE('p-window', 'prop', 'window', 'wall', 6, 1.64672),
  PLACE('p-rug', 'prop', 'rug', 'floor', 8.4),
  PLACE('p-plant', 'prop', 'plant', 'floor', 13),
  PLACE('p-table', 'prop', 'round-table', 'floor', 17),
  PLACE('p-shelf', 'prop', 'shelf', 'wall', 20, 2.2),
]
// Six spots, the left three behind the start and the right three spread down the room.
const DUST = [
  { id: 'dust-1', ref: 'dust', zone: 'floor', x: 0.8 },
  { id: 'dust-2', ref: 'cobweb', zone: 'wall', x: 0.55, y: 3.55 },
  { id: 'dust-3', ref: 'dust', zone: 'floor', x: 1.2 },
  { id: 'dust-4', ref: 'dust', zone: 'floor', x: 10 },
  { id: 'dust-5', ref: 'dust', zone: 'floor', x: 20 },
  { id: 'dust-6', ref: 'dust', zone: 'floor', x: 24 },
]
const DUST_IDS = DUST.map((s) => s.id).sort()
const state = { member: OWNER, sweeps: [] }

const view = () => ({
  slug: ROOM, theme: 'cozy', width: WIDTH, ownerName: 'Broom Lab', open: true,
  canEdit: state.member === OWNER, placements: structuredClone(PLACEMENTS), dust: DUST,
})
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    if (slug !== ROOM) return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: view() })
  }
  if (path === `/api/rooms/${ROOM}/sweep` && req.method === 'POST') {
    let body = {}
    try { body = JSON.parse((await readBody(req)) || '{}') } catch {}
    state.sweeps.push(body)
    return json(res, 200, { ok: true, swept: (body.ids || []).length, reward: { granted: 5, capped: false } })
  }
  if (path === '/api/me') return json(res, 200, { member: state.member ? { id: state.member, email: 'owner@example.test' } : null })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/wallet') return json(res, 200, { balance: 500, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  if (path === `/api/rooms/${ROOM}`) return json(res, 200, { slug: ROOM, theme: 'cozy', kind: 'personal', published: PLACEMENTS, canEdit: state.member === OWNER, open: true, draft: PLACEMENTS })
  if (path.startsWith('/api/')) return json(res, 200, {})
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const VIEW = {
  '1920x1080': { width: 1920, height: 1080, dpr: 1, touch: false },
  '390x844': { width: 390, height: 844, dpr: 3, touch: true },
  '844x390': { width: 844, height: 390, dpr: 3, touch: true },
}
const ORDER = process.env.ONLY ? [process.env.ONLY] : ['1920x1080', '390x844', '844x390']

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

// The game probes are in layout CSS px and the page runs at the device scale; map between the two.
async function layoutOf(page) {
  for (let i = 0; i < 60; i++) {
    const L = await page.evaluate(() => {
      const c = document.getElementById('canvas')
      if (!c) return null
      const r = c.getBoundingClientRect()
      const l = window.__tmLayout
      return { lw: l && l.w > 0 ? l.w : 0, lh: l && l.h > 0 ? l.h : 0, cx: r.x, cy: r.y, cw: r.width, ch: r.height }
    })
    if (L && L.lw > 0 && L.lh > 0 && L.cw > 0 && L.ch > 0) return L
    await sleep(50)
  }
  return page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { lw: r.width, lh: r.height, cx: r.x, cy: r.y, cw: r.width, ch: r.height }
  })
}
const mapPoint = (L, x, y) => ({ x: L.cx + x * L.cw / L.lw, y: L.cy + y * L.ch / L.lh })

function parseBox(line) {
  const m = /^TM_BROOM box ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) glint=(\w+)/.exec(line || '')
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4], glint: m[5] } : null
}
function parseArrow(line) {
  const out = {}
  for (const m of (line || '').matchAll(/(left|right)=([-\d.]+),([-\d.]+)/g)) out[m[1]] = { x: +m[2], y: +m[3] }
  return out
}

let page, ctx, lines, L
async function open(vp, owner) {
  state.member = owner ? OWNER : null
  const v = VIEW[vp]
  ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.dpr,
    hasTouch: v.touch, isMobile: v.touch })
  // The Defold turn-card asks for a coarse pointer and covers an upright phone. This lab is about the
  // room at 390x844, so report a fine pointer there while the browser still sends touches. Landscape
  // keeps the real sideways-phone layout.
  if (v.width <= v.height) await ctx.addInitScript(() => {
    const real = window.matchMedia.bind(window)
    const stub = (q) => /pointer:\s*coarse/.test(q)
      ? { matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false } }
      : real(q)
    window.matchMedia = stub
  })
  lines = []
  page = await ctx.newPage()
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => lines.push('pageerror ' + e))
  await page.goto(base + `?room=${ROOM}&tm=1&nodebug=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!(await waitFor(/^TM_PERSONAL r-broom things=/, 45000))) throw new Error('the room did not load: ' + lines.slice(-6).join(' | '))
  if (!owner && !(await waitFor(/^TM_ARRIVAL done /, 8000))) throw new Error('the visitor arrival did not finish')
  await waitFor(/^TM_BROOM box /, 10000)
  if (owner) await waitFor(/^TM_DECOR idle enter=/, 20000)
  await page.waitForTimeout(700)
  L = await layoutOf(page)
}
const last = (re) => [...lines].reverse().find((l) => re.test(l)) || ''
const count = (re) => lines.filter((l) => re.test(l)).length
async function waitFor(re, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hit = last(re)
    if (hit) return hit
    await sleep(60)
  }
  return null
}
async function waitNew(re, before, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const hits = lines.filter((l) => re.test(l))
    if (hits.length > before) return hits[hits.length - 1]
    await sleep(60)
  }
  return null
}
async function walkX() {
  return page.evaluate(() => (window.__tmWalk && typeof window.__tmWalk.x === 'number') ? window.__tmWalk.x : null)
}
async function waitNear(x, ms = 25000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const got = await walkX()
    if (got !== null && Math.abs(got - x) < 0.12) return true
    if (last(/^TM_BROOM finish spots=/)) return true
    await sleep(60)
  }
  return false
}
async function tap(cssX, cssY, hold = 60) {
  const p = mapPoint(L, cssX, cssY)
  if (VIEW[tag].touch) {
    await page.touchscreen.tap(p.x, p.y)
  } else {
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    await page.waitForTimeout(hold)
    await page.mouse.up()
  }
  await page.waitForTimeout(250)
}
async function shots(name) { await page.screenshot({ path: join(out, name) }) }

let tag = ''
try {
  for (const vp of ORDER) {
    tag = vp
    console.log(`\n-- ${vp}`)
    state.sweeps = []
    await open(vp, true)
    const idle = parseBox(last(/^TM_BROOM box /))
    if (!check(Boolean(idle), `${vp} the stand reports its box (${idle ? `${idle.w.toFixed(1)}x${idle.h.toFixed(1)}` : 'none'})`)) continue
    check(/^TM_BROOM arrow none/.test(last(/^TM_BROOM arrow/)), `${vp} no arrows before the broom is picked up`)
    await shots(`${vp}-01-before.png`)

    const boxCount = count(/^TM_BROOM box /)
    await tap(idle.x + idle.w / 2, idle.y + idle.h / 2)
    if (!check(Boolean(await waitFor(/^TM_BROOM start spots=6/, 6000)), `${vp} tapping the broom starts the carried sweep`)) continue
    const held = parseBox(await waitNew(/^TM_BROOM box /, boxCount, 3000))
    check(Boolean(held) && held.w < idle.w * 0.7, `${vp} the broom leaves its spot; only the dustpan stays as the target (${held ? `${held.w.toFixed(1)} px wide vs ${idle.w.toFixed(1)}` : 'none'})`)
    const pickupArrow = await waitFor(/^TM_BROOM arrow .*right=/, 5000)
    check(Boolean(pickupArrow), `${vp} a right-edge arrow points at the first off-screen dust`)
    check(Boolean(pickupArrow) && !/left=/.test(pickupArrow), `${vp} nothing is off the left edge yet`)
    await page.waitForTimeout(350)
    await shots(`${vp}-02-pickup-arrow.png`)

    let mid = false
    let sweptBefore = 0
    let sawLeft = false
    let sawRight = false
    for (let step = 0; step < 10 && !last(/^TM_BROOM finish spots=/); step++) {
      const arrows = parseArrow(last(/^TM_BROOM arrow/))
      if (arrows.left) sawLeft = true
      if (arrows.right) sawRight = true
      const side = arrows.right ? 'right' : (arrows.left ? 'left' : null)
      if (!side) {
        // Everything still left is on screen now: the player walks the last few feet as usual.
        const here = await walkX()
        const done = new Set(lines.map((l) => /^TM_BROOM swept (\S+) left=/.exec(l)?.[1]).filter(Boolean))
        const rem = DUST.filter((d) => !done.has(d.id)).sort((a, b) => Math.abs(a.x - (here ?? 0)) - Math.abs(b.x - (here ?? 0)))
        if (last(/^TM_BROOM finish spots=/)) break
        if (rem.length && here !== null) {
          await page.keyboard.down(rem[0].x < here ? 'ArrowLeft' : 'ArrowRight')
          await page.waitForTimeout(1300)
          await page.keyboard.up(rem[0].x < here ? 'ArrowLeft' : 'ArrowRight')
          await page.waitForTimeout(350)
        } else {
          await page.waitForTimeout(400)
        }
        continue
      }
      const walkCount = count(/^TM_BROOM walk /)
      await tap(arrows[side].x, arrows[side].y)
      const walkLine = await waitNew(/^TM_BROOM walk (left|right) x=/, walkCount, 4000)
      if (!walkLine) { check(false, `${vp} the ${side} arrow starts a walk`); break }
      const target = +(/x=([-\d.]+)/.exec(walkLine)?.[1] ?? 0)
      const arrived = await waitNear(target)
      check(arrived, `${vp} the arrow walks the character to the dust at x ${target.toFixed(2)}`)
      await page.waitForTimeout(450)
      const sweptNow = count(/^TM_BROOM swept /)
      if (sweptNow > sweptBefore) sweptBefore = sweptNow
      if (!mid && sweptNow > 0 && !last(/^TM_BROOM finish spots=/)) {
        await page.waitForTimeout(250)
        const rest = parseArrow(last(/^TM_BROOM arrow/))
        if (rest.left || rest.right) { mid = true; await shots(`${vp}-03-midway-arrows.png`) }
      }
    }
    check(mid, `${vp} midway, an edge arrow still points at the dust off screen`)
    check(sawLeft && sawRight, `${vp} both a left-edge and a right-edge arrow led the way (${sawLeft ? 'left ' : ''}${sawRight ? 'right' : ''})`)
    const finish = await waitFor(/^TM_BROOM finish spots=6/, 15000)
    check(Boolean(finish), `${vp} the last spot finishes the sweep (${finish || 'no finish'})`)
    const reward = await waitFor(/^TM_BROOM reward granted=5/, 10000)
    check(Boolean(reward), `${vp} the server's existing reward comes back after the last spot (${reward || 'no reward'})`)
    await page.waitForTimeout(500)
    await shots(`${vp}-04-finish-reward.png`)
    if (!check(Boolean(await waitFor(/^TM_BROOM stop/, 8000)), `${vp} the broom goes back automatically`)) continue
    await page.waitForTimeout(500)
    const back = parseBox(last(/^TM_BROOM box /))
    check(Boolean(back) && Math.abs(back.w - idle.w) < 2, `${vp} the stand is back by the door (${back ? `${back.w.toFixed(1)} px wide vs ${idle.w.toFixed(1)}` : 'none'})`)
    check(/^TM_BROOM arrow none/.test(last(/^TM_BROOM arrow/)), `${vp} the arrows go away once nothing is off screen`)
    await shots(`${vp}-05-back-at-door.png`)

    const sweptIds = [...new Set(lines.map((l) => /^TM_BROOM swept (\S+) left=/.exec(l)?.[1]).filter(Boolean))].sort()
    check(JSON.stringify(sweptIds) === JSON.stringify(DUST_IDS), `${vp} every spot was swept by the feet (${sweptIds.join(',')})`)
    const sweep = state.sweeps[0]
    const ids = sweep && Array.isArray(sweep.ids) ? [...sweep.ids].sort() : []
    check(state.sweeps.length === 1 && JSON.stringify(ids) === JSON.stringify(DUST_IDS) && sweep.done === true && typeof sweep.tzOffset === 'number',
      `${vp} one finishing server call with every id, as today (${state.sweeps.length} call, ${ids.length} ids, done=${sweep ? sweep.done : '?'})`)
    await ctx.close()
  }

  // Putting it down early: the dustpan keeps the stand as the target; no finishing call goes out.
  tag = '390x844'
  console.log('\n-- put back early at 390x844')
  state.sweeps = []
  await open(tag, true)
  const early = parseBox(last(/^TM_BROOM box /))
  const earlyBoxes = count(/^TM_BROOM box /)
  await tap(early.x + early.w / 2, early.y + early.h / 2)
  check(Boolean(await waitFor(/^TM_BROOM start spots=6/, 6000)), 'the broom is picked up again')
  const panLine = await waitNew(/^TM_BROOM box /, earlyBoxes, 3000)
  const pan = parseBox(panLine)
  check(Boolean(pan) && pan.w < early.w * 0.7, 'the dustpan is the only thing left at the stand')
  await tap(pan.x + pan.w / 2, pan.y + pan.h / 2)
  check(Boolean(await waitFor(/^TM_BROOM stop/, 5000)), 'tapping the dustpan puts the broom back')
  await page.waitForTimeout(500)
  const restored = parseBox(last(/^TM_BROOM box /))
  check(Boolean(restored) && Math.abs(restored.w - early.w) < 2, 'the whole stand leans by the door again')
  check(state.sweeps.length === 0, 'putting the broom down early sends no sweep to the server')
  await shots('390x844-07-put-back.png')
  await ctx.close()

  // A visitor sees the dust and the stand, but the broom does not answer.
  tag = '390x844'
  console.log('\n-- visitor at 390x844')
  await open(tag, false)
  const vbox = parseBox(last(/^TM_BROOM box /))
  check(Boolean(vbox), 'the visitor sees the stand')
  const starts = count(/^TM_BROOM start /)
  await tap(vbox.x + vbox.w / 2, vbox.y + vbox.h / 2)
  await page.waitForTimeout(700)
  check(count(/^TM_BROOM start /) === starts, 'a visitor tapping the broom does not pick it up')
  check(/^TM_BROOM arrow none/.test(last(/^TM_BROOM arrow/)), 'a visitor gets no off-screen sweep arrows')
  await shots('390x844-06-visitor.png')
  await ctx.close()
} finally {
  await browser.close()
  server.close()
}
console.log(failed ? `\n${failed} FAIL` : '\nok')
if (failed) process.exitCode = 1
