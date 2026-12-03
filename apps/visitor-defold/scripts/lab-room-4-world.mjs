// The room world, web against Defold (R2-3 tidy halo, R2-7 the loading curtain, R2-9 the floor strip
// after Done, NEW a the visitor's room shade), at 1920x1080, 375x667 and 390x844. A fake rooms API
// serves the hall fixture (scripts/fixture-hall.mjs) and one owner room with every ordinary mess.
//   - entering the member room from the hall shows the red curtain (drapes and folds), not the flat
//     #3a0707 floor dip: the stage is mostly #9c1a22/#7f1420 cloth while the room loads;
//   - tidy mode draws a warm halo in each mess's shape (cozy.ts haloTexture, GLOW_REACH 0.14, additive
//     at 0.6-1.0): the tidy screenshot is warmer than the idle one where the halos are;
//   - the visitor is tinted with personal/room.ts shade() = character.setShade(1 - dark*0.72,
//     gloom>0 ? 0.12 + dark*0.35 : dark*0.3): the game's TM_ROOM shade matches the web's formula at
//     the visitor's x, so it is not the brightest thing in a dirty room;
//   - Done leaves no unshaded lighter floor strip at the bottom while the camera eases back (R2-9):
//     every post-idle frame's bottom floor is no lighter than the floor above it.
// Usage: node scripts/lab-room-4-world.mjs [bundle-dir] [out-dir]   (default: dist/html5-hooks/TinyMuseums)
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-room-4-world')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const PLACE = (id, kind, ref, zone, x, y, flip) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }), ...(flip ? { flip: true } : {}) })
// Every ordinary mess the web glows in tidy mode (wall-wear and floor-wear have repair badges, no halo).
const MESSES = [['m-stain', 'stain', 'wall', 4], ['m-peel', 'peeling-paper', 'wall', 9], ['m-cobweb', 'cobweb', 'wall', 0.7],
  ['m-boards', 'boards', 'wall', 13.5], ['m-dust', 'dust', 'floor', 3], ['m-canvases', 'old-canvases', 'floor', 10], ['m-paint', 'old-paint', 'floor', 11.5]]
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0), PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-window', 'prop', 'attic-window', 'wall', 8), PLACE('p-bulb', 'prop', 'bare-bulb', 'wall', 13),
  PLACE('p-table', 'prop', 'round-table', 'floor', 6),
  ...MESSES.map(([id, ref, zone, x]) => PLACE(id, 'mess', ref, zone, x)),
]
const state = { member: OWNER, open: true, draft: structuredClone(placements), version: 1 }
const view = () => ({ slug: 'r-lab2', theme: 'cozy', width: 14, ownerName: 'Lab Owner', open: true, canEdit: true, placements: structuredClone(state.draft) })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (!slug) return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
    if (slug !== 'r-lab2') return json(res, 404, { error: 'not_found' })
    return json(res, 200, { ...JSON.parse(bootstrap()), room: view() })
  }
  if (path === '/api/me') return json(res, 200, { member: { id: OWNER, email: 'owner@example.test' } })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/letters') return json(res, 200, {})
  if (path === '/api/wallet') return json(res, 200, { balance: 500, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (rm[1] !== 'r-lab2') return json(res, 404, { error: 'not_found' })
    const action = rm[2]
    if (!action && req.method === 'GET') return json(res, 200, { slug: 'r-lab2', theme: 'cozy', kind: 'personal', published: view().placements, canEdit: true, open: true, draft: state.draft, draftVersion: state.version })
    const body = JSON.parse((await readBody(req)) || '{}')
    if (action === 'open') return json(res, 200, { open: true })
    if (action === 'draft') { state.draft = body.placements; state.version += 1; return json(res, 200, { ok: true, version: state.version }) }
    if (action === 'publish') return json(res, 200, { ok: true, publishedAt: new Date().toISOString() })
  }
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/hall') { const body = hallPage(req.url); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end() }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) { const body = artistPieces(artist[1]); return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end() }
  if (path === '/api/guestboard') return json(res, 200, guestNotes())
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  if (path.startsWith('/api/')) return json(res, 200, {})
  if (path.startsWith('/pieces/')) {
    for (const dir of pieceDirs) {
      try { const b = await readFile(join(dir, path.slice(8))); return res.writeHead(200, { 'content-type': 'image/png' }).end(b) } catch {}
    }
    return res.writeHead(404).end()
  }
  try { const b = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(b) } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

const VIEW = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, stage: { x: 21.328125, y: 12, w: 1877.328125, h: 1056 } },
  se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, stage: { x: 0, y: 0, w: 375, h: 667 } },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, stage: { x: 0, y: 0, w: 390, h: 844 } },
}
const stage = (vp) => VIEW[vp].stage
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

// The web's room-light.ts and personal/room.ts shade(), copied for the expected visitor tint.
const smooth = (from, to, v) => { const t = Math.max(0, Math.min(1, (v - from) / (to - from))); return t * t * (3 - 2 * t) }
const pool = (dx, dy, rx, ry) => Math.exp(-((dx / rx) ** 2 + (dy / ry) ** 2))
function darknessAt(light, right, x, y) {
  const dirty = Math.max(0, Math.min(1, light.gloom)), ambient = dirty * 0.8
  const inside = Math.min(x, right - x)
  const corner = inside < 0 ? 0.42 + Math.min(0.3, -inside * 0.08) : 0.2 * (1 - smooth(0, 1.6, inside))
  const ceiling = y > 4.55 ? 0.5 + 0.25 * smooth(4.55, 6.05, y) : 0.3 * smooth(2.8, 4.55, y)
  const front = 0.22 * smooth(-0.4, -2.2, y)
  const skirting = 0.12 * Math.exp(-(((y - 0.04) / 0.22) ** 2))
  const occlusion = 1 - (1 - corner) * (1 - ceiling) * (1 - front) * (1 - skirting)
  let dark = 1 - (1 - ambient) * (1 - occlusion * (0.45 + 0.6 * dirty))
  let unlit = 1
  for (const sun of light.suns) unlit *= 1 - 0.62 * pool(x - sun.x, y - sun.y - sun.height / 2, 3.2, 2.8)
  for (const lamp of light.lamps) unlit *= 1 - 0.42 * pool(x - lamp.x, y - lamp.y + 0.4, 1.9, 1.9)
  return Math.max(0, Math.min(1, dark * unlit))
}
// THEMES.cozy: window 1.05x1.3 at wall y 2.3; bulb 0.42x1.5; the fixture's boots put the window at 8 and
// the bulb at 13, y 2.3 each. gloomFor: 7 ordinary messes -> min(0.86, 0.4 + 7*0.07).
const LIGHT = { gloom: Math.min(0.86, 0.4 + MESSES.length * 0.07),
  suns: [{ x: 8, y: 2.3 - 1.3 / 2, width: 1.05, height: 1.3 }], lamps: [{ x: 13, y: 2.3 + 0.2 }] }
function webShade(x) {
  const dark = darknessAt(LIGHT, 14, x, 0.1)
  const b = 1 - dark * 0.72
  const w = LIGHT.gloom > 0 ? 0.12 + dark * 0.35 : dark * 0.3
  const m = 1 - w
  return { r: Math.min(1, b * (1 + 0.351 * m)), g: Math.min(1, b * (1 + 0.203 * m)), bl: Math.min(1, b * (1 - 0.063 * m)), b, w, dark }
}

// Colour fractions over one PNG: the stage's middle, avoiding the chrome. scale = device px per CSS px.
async function frac(file, css, vw, pred, box = { x0: 0.01, y0: 0.08, x1: 0.99, y1: 0.9 }) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const s = info.width / vw
  let n = 0, m = 0
  for (let y = Math.round((css.y + css.h * box.y0) * s); y < Math.min(info.height, Math.round((css.y + css.h * box.y1) * s)); y += 2) {
    for (let x = Math.round((css.x + css.w * box.x0) * s); x < Math.min(info.width, Math.round((css.x + css.w * box.x1) * s)); x += 2) {
      const i = (y * info.width + x) * info.channels
      m++
      if (pred(data[i], data[i + 1], data[i + 2])) n++
    }
  }
  return m ? n / m : 0
}
// An image as CSS-pixel RGB triples, for the bottom-strip and halo diffs.
async function rgb(file, css, vw) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  return { data, info, s: info.width / vw }
}
const px = (img, x, y) => { const i = (Math.round(y) * img.info.width + Math.round(x)) * img.info.channels; return [img.data[i], img.data[i + 1], img.data[i + 2]] }
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const isFloor = ([r, g, b]) => r > g && g > b && r > 45 && r < 210 && b < 160

let page, lines, cdp, mobile
async function open(path, vp) {
  if (page) await page.context().close().catch(() => {})
  const v = VIEW[vp]
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, ...(v.hasTouch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((id) => { try { localStorage.setItem('tm_member', id) } catch {} }, OWNER)
  await ctx.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null } })
  lines = []
  page = await ctx.newPage()
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push({ t, at: Date.now() }) })
  page.on('pageerror', (e) => lines.push({ t: 'pageerror ' + e, at: Date.now() }))
  cdp = await ctx.newCDPSession(page)
  mobile = Boolean(v.hasTouch)
  await page.goto(base + path, { waitUntil: 'load' })
}
const last = (re) => [...lines].reverse().find((l) => re.test(l.t))?.t ?? ''
const wait = async (re, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = [...lines].reverse().find((l) => re.test(l.t)); if (l) return l; await page.waitForTimeout(80) } return null }
async function down(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }] })
  else { await page.mouse.move(x, y); await page.mouse.down() }
}
async function up() {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.mouse.up()
}
async function press(x, y, hold = 100) { await down(x, y); await page.waitForTimeout(hold); await up(); await page.waitForTimeout(300) }
async function screencast(fn) {
  const got = []
  const onFrame = (f) => { got.push({ at: f.metadata.timestamp * 1000, buf: Buffer.from(f.data, 'base64') }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) }
  cdp.on('Page.screencastFrame', onFrame)
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await fn()
  await cdp.send('Page.stopScreencast')
  cdp.off('Page.screencastFrame', onFrame)
  got.sort((a, b) => a.at - b.at)
  return got
}

try {
  for (const vp of (process.env.ONLY ? [process.env.ONLY] : ['d1080', 'se', 'ph'])) {
    console.log(`\n-- ${vp}`)
    const S = stage(vp)
    const VW = VIEW[vp].viewport.width
    await open('', vp)
    if (!check(Boolean(await wait(/^TM_ROOM enter hall/, 40000)), 'the hall boots')) continue
    await page.waitForTimeout(2500)

    // R2-7: hall -> member room. The curtain must be the cover, not the flat floor dip.
    const t0 = Date.now()
    const transition = await screencast(async () => {
      await page.evaluate(() => { window.__tmRoom = 'personal:r-lab2' })
      await wait(/^TM_ROOM enter personal/, 30000)
      await wait(/^TM_DECOR idle enter=/, 20000)
      await page.waitForTimeout(1200)
    })
    let red = 0, flat = 0, cloth = 0, kept = 0
    for (let i = 0; i < transition.length; i++) {
      const r = await frac(transition[i].buf, S, VW, (rr, gg, bb) => rr > 120 && rr - bb > 75 && gg < 55)
      const fl = await frac(transition[i].buf, S, VW, (rr, gg, bb) => Math.abs(rr - 58) < 10 && Math.abs(gg - 7) < 8 && Math.abs(bb - 7) < 8)
      if (r > 0.5) red++
      if (fl > 0.5) flat++
      if (r > 0.35) cloth++
      if (r > 0.5 && kept < 2) await writeFile(join(out, `enter-${vp}-cloth-${kept++}.png`), transition[i].buf)
    }
    check(transition.length >= 2 && red >= 1 && flat === 0,
      `a member room loads behind the web's red curtain, not the flat #3a0707 dip (${transition.length} frames: ${cloth} cloth, ${flat} flat, span ${Math.round((transition[transition.length - 1]?.at ?? t0) - t0)} ms)`)
    await page.screenshot({ path: join(out, `idle-${vp}.png`) })

    // NEW a: the visitor's own shade at the web's brightness/sepia.
    const sm = /^TM_ROOM shade ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) dark=([-\d.]+) x=([-\d.]+)/.exec(last(/^TM_ROOM shade /))
    const expected = sm ? webShade(+sm[6]) : null
    check(Boolean(sm) && Math.abs(+sm[1] - expected.r) < 0.02 && Math.abs(+sm[2] - expected.g) < 0.02 && Math.abs(+sm[3] - expected.bl) < 0.02,
      `the visitor takes the web's room shade, not the bare drawing (${sm ? `${sm[1]} ${sm[2]} ${sm[3]} ~ ${expected.r.toFixed(3)} ${expected.g.toFixed(3)} ${expected.bl.toFixed(3)} at x ${sm[6]}, dark ${sm[5]}` : 'no TM_ROOM shade'})`)
    check(Boolean(sm) && (+sm[1] + +sm[2] + +sm[3]) / 3 < 0.72, `the dirty room really dims the visitor (${sm ? (+sm[1] + +sm[2] + +sm[3]) / 3 : '?'} mean tint)`)

    // R2-3: the broom opens tidying on the same camera; the halos must warm the messes.
    const em = /\benter=([-\d.]+),([-\d.]+) ([-\d.]+),([-\d.]+)/.exec(last(/TM_DECOR idle enter=/))
    if (!check(Boolean(em), 'the idle controls report their boxes')) continue
    const idleShot = join(out, `idle-${vp}.png`)
    const br = /^TM_BROOM idle ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/.exec(last(/^TM_BROOM idle /))
    check(Boolean(br), `the broom reports its drawn box (${br ? br.slice(1).join(' ') : 'none'})`)
    if (!br) continue
    await press(S.x + +br[1] + +br[3] / 2, S.y + +br[2] + +br[4] / 2)
    if (!check(Boolean(await wait(/^TM_DECOR edit /, 8000)), 'the broom opens tidying')) continue
    const en = /^TM_DECOR enter tidy (\S+)/.exec(last(/^TM_DECOR enter tidy /))
    check(Boolean(en) && en[1] === 'r-lab2', `tidying asks for the room's slug, not nil (${en ? en[1] : 'no TM_DECOR enter'})`)
    await page.waitForTimeout(1500)
    const tidyShot = join(out, `tidy-${vp}.png`)
    await page.screenshot({ path: tidyShot })
    // R2-3/NEW 1: the web's character opacity belongs to its one composited layer, and its own tidy
    // frames draw the bunny solid. The probe reports the tint actually set on the rig: alpha 1, with
    // the web's shade colour. A per-mesh alpha here showed the body through the dress/cape (the ghost).
    const ts = /^TM_ROOM shade ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) dark=([-\d.]+) x=([-\d.]+)/.exec(last(/^TM_ROOM shade /))
    const wantT = ts ? webShade(+ts[6]) : null
    check(Boolean(ts) && Math.abs(+ts[4] - 1) < 0.01 && Math.abs(+ts[1] - wantT.r) < 0.02 && Math.abs(+ts[2] - wantT.g) < 0.02 && Math.abs(+ts[3] - wantT.bl) < 0.02,
      `the bunny is solid like the web, not a ghost (${ts ? `${ts[1]} ${ts[2]} ${ts[3]} @ ${ts[4]} ~ ${wantT.r.toFixed(3)} ${wantT.g.toFixed(3)} ${wantT.bl.toFixed(3)} @ 1` : 'no TM_ROOM shade'})`)
    const gm = /^TM_ROOM glows want=(\d+) got=(\d+) bulbs=(\d+) motes=(\d+) mess=(\d+)/.exec(last(/^TM_ROOM glows /))
    check(Boolean(gm) && +gm[5] >= MESSES.length, `every ordinary mess gets its halo sprite (${gm ? `${gm[5]}/${MESSES.length} mess glows, ${gm[2]}/${gm[1]} pool` : 'no TM_ROOM glows'})`)
    // R2-3: the halo is one baked gold silhouette (cozy.ts haloTexture) at GLOW_REACH 0.14 either
    // side, not the old wider radial spill plus a hard enlarged copy (0.72 / 0.16).
    const expectedHalo = new Map(MESSES.map(([id, ref]) => [id, ref]))
    const haloLine = last(/^TM_ROOM halos /) ?? ''
    const halos = haloLine.replace(/^TM_ROOM halos /, '').split(' ').filter(Boolean)
    const haloBad = []
    for (const entry of halos) {
      const [id, image, iw, ih, hw, hh] = entry.split('/')
      if (image !== `halo-prop-${expectedHalo.get(id)}`) haloBad.push(`${id}:${image}`)
      else if (Math.abs(+hw - +iw - 0.28) > 0.005 || Math.abs(+hh - +ih - 0.28) > 0.005) haloBad.push(`${id}:${(+hw - +iw).toFixed(2)}x${(+hh - +ih).toFixed(2)}`)
    }
    check(halos.length >= MESSES.length && haloBad.length === 0,
      `each tidy halo is the web's baked silhouette, 0.14 either side (${halos.length} halos${haloBad.length ? `; bad ${haloBad.join(' ')}` : ''})`)
    const pre = await rgb(idleShot, S, VW), post = await rgb(tidyShot, S, VW)
    let warm = 0
    for (let y = Math.round((S.y + S.h * 0.12) * pre.s); y < Math.min(pre.info.height, Math.round((S.y + S.h * 0.8) * pre.s)); y++) {
      for (let x = Math.round((S.x + S.w * 0.05) * pre.s); x < Math.min(pre.info.width, Math.round((S.x + S.w * 0.95) * pre.s)); x++) {
        const a = px(pre, x, y), b = px(post, x, y)
        if (b[0] - a[0] > 10 && b[0] - b[2] > 42 && b[0] > 95 && b[1] > 55) warm++
      }
    }
    check(warm > 100, `tidy's halos warm the messes against the idle room (${warm} warm px, web halo 0.6-1.0 additive)`)

    // R2-9: Done in Decorate, with the drawer's lowered view. Done in tidy alone would not lower the
    // camera, and the bug is the floor the drawer's rise uncovers; so leave tidy, open Decorate again,
    // wait for the rise, and watch the bottom floor while the camera eases back.
    // Tidy has no Done pill: the lit broom puts it away (decor.gui_script's show_broom comment).
    const tb = /^TM_BROOM tidy ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/.exec(last(/^TM_BROOM tidy /))
    if (!check(Boolean(tb), 'the tidy broom reports its box')) continue
    await press(S.x + +tb[1] + +tb[3] / 2, S.y + +tb[2] + +tb[4] / 2)
    if (!check(Boolean(await wait(/^TM_DECOR idle enter=/, 10000)), 'the broom puts tidying away')) continue
    await page.waitForTimeout(500)
    await press(S.x + +em[1] + +em[3] / 2, S.y + +em[2] + +em[4] / 2)
    if (!check(Boolean(await wait(/^TM_DECOR edit /, 8000)), 'Decorate opens again')) continue
    const lowered = async () => { const m = /^TM_RISE (-[\d.]+)/.exec(last(/^TM_RISE /)); return m ? +m[1] : 0 }
    for (let i = 0; i < 30 && (await lowered()) > -0.2; i++) await page.waitForTimeout(100)
    await page.waitForTimeout(700)
    check((await lowered()) < -0.2, `the drawer lowers the view before Done (${await lowered()})`)
    const bm = /done=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(last(/^TM_BUTTONS /))
    if (!check(Boolean(bm), 'the Decorate Done button is drawn')) continue
    const done = { x: +bm[1], y: +bm[2], w: +bm[3], h: +bm[4] }
    const doneFrames = await screencast(async () => {
      await press(S.x + done.x + done.w / 2, S.y + done.y + done.h / 2)
      await wait(/^TM_DECOR idle enter=/, 10000)
      await page.waitForTimeout(1100)
    })
    const idleAt = [...lines].reverse().find((l) => /^TM_DECOR idle enter=/.test(l.t))?.at ?? 0
    let strips = 0, looked = 0, keptStrip = 0
    for (let i = 0; i < doneFrames.length; i++) {
      if (doneFrames[i].at < idleAt - 40) continue
      const img = await rgb(doneFrames[i].buf, S, VW)
      const x = Math.round((S.x + 20) * img.s)
      const below = px(img, x, (S.y + S.h - 8) * img.s), above = px(img, x, (S.y + S.h - 150) * img.s)
      if (!isFloor(below) || !isFloor(above)) continue
      looked++
      if (luma(below) > luma(above) + 8) { strips++; if (keptStrip++ < 3) await writeFile(join(out, `done-${vp}-strip-${keptStrip}.png`), doneFrames[i].buf) }
    }
    check(looked >= 3 && strips === 0, `Done leaves no unshaded lighter floor strip at the bottom (${looked} floor frames after idle, ${strips} lighter)`)
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failed ? `\n${failed} FAIL` : '\nok')
if (failed) process.exitCode = 1
