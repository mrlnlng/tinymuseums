// Draw-order QA: who is in front of the visitor at the hall's door guide, props and NPCs, the pond's
// ripples/step mark, and a personal room's shade, motes and NPCs. The web draws the character in its own
// HTML layer above the canvas; Defold draws every sprite by z. The lab reads the web's layer stack and
// the Defold scene's z (test hooks), screenshots both at the same spots, and fails when a world sprite is
// above the visitor that the web has below it.
// Usage: node scripts/lab-qa-depth.mjs [bundle-dir] [out-dir] [vp,list]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-qa-depth')
const only = process.argv[4]?.split(',')
// The Defold half is self-contained; the web half needs the Next dev app on :3000 (a preview build there
// is the game, not the web player). LAB_SKIP_WEB=1 runs the draw-order checks against Defold alone.
const skipWeb = process.env.LAB_SKIP_WEB === '1'
const WEB = 'http://localhost:3000'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.css': 'text/css' }
const VP = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8'))
const ROOM = fixture.cozy
await mkdir(out, { recursive: true })

// The test bundle plus its runtime media (pieces/ is not in the archive) and the real dev server's API.
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const file = p.startsWith('/pieces/') ? join(app, 'assets', p.slice(1)) : p === '/' || p === '' ? join(bundle, 'index.html') : join(bundle, p)
  try {
    const body = await readFile(file)
    return res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch { /* not a bundle file: the hall's door payload comes from the web app's /museum */ }
  // As serve-preview: proxy anything else to the web dev server with the web's origin, so the RSC door
  // payload (guides included) is readable from the bundle's own address and /api stays same-origin.
  const headers = { ...req.headers, host: 'localhost:3000' }
  if (headers.origin) headers.origin = WEB
  if (headers.referer) headers.referer = headers.referer.replace(/^https?:\/\/[^/]+/, WEB)
  if (p === '/api/presence/ticket') { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"error":"off"}') }
  const up = (await import('node:http')).request({ host: '127.0.0.1', port: 3000, path: req.url, method: req.method, headers }, r => {
    res.writeHead(r.statusCode, r.headers); r.pipe(res)
  })
  up.on('error', e => { if (!res.headersSent) res.writeHead(502); res.end(String(e)) })
  return req.pipe(up)
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}/`

let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }
const at = (re, lines) => [...lines].reverse().find(t => re.test(t))
const nums = (line) => (line?.match(/-?\d+\.\d+/g) ?? []).map(Number)
const box = (line) => { const n = nums(line); return n.length >= 4 ? { x: n[0], y: n[1], w: n[2], h: n[3] } : null }

function launch() {
  return chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit', '--disable-http-cache', '--autoplay-policy=no-user-gesture-required'] })
}

async function open(b, side, vp, query = '', routes = null) {
  const ctx = await b.newContext({ ...VP[vp] })
  const page = await ctx.newPage(); const lines = []
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  page.on('console', m => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', e => lines.push('pageerror ' + e))
  if (routes) await routes(page)
  const bust = `${query.includes('?') ? '&' : '?'}qa=${Date.now()}`
  const url = side === 'web' ? WEB + query + bust : base + query + bust
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForTimeout(side === 'web' ? 12000 : 12000)
  const P = { side, vp, ctx, page, lines, shot: (n) => page.screenshot({ path: join(out, `${n}-${vp}-${side}.png`), scale: 'css' }) }
  P.hook = async (h, ms = 2500) => { await page.evaluate(v => { window.__tmHook = v }, h); await page.waitForTimeout(ms) }
  P.where = async () => { const from = lines.length; await P.hook('where', 900); return lines.slice(from) }
  P.world = async () => { const from = lines.length; await P.hook('world', 900); return lines.slice(from) }
  return P
}

const waitFor = async (P, re, from = 0, ms = 20000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { const hit = P.lines.slice(from).find(l => re.test(l)); if (hit) return hit; await P.page.waitForTimeout(100) }
  return null
}

// The visible local character: the sprite image or the painted rig canvas.
const CHAR_SEL = '.hall-bunny:not([hidden]), .hall-bunny-rig:not([hidden]), canvas.visitor-layer:not([hidden])'
async function webBoxes(page) {
  return page.evaluate((sel) => {
    const rect = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null }
    const host = document.querySelector('.hall-character')
    const char = rect(host?.querySelector(sel))
    const guides = [...document.querySelectorAll('.door-guide:not([hidden])')].map(rect).filter(Boolean)
    const npcs = [...document.querySelectorAll('.npc-sprite:not([hidden])')].map(rect).filter(Boolean)
    const hostStyle = host ? getComputedStyle(host) : null
    const overlay = document.querySelector('.hall-overlay')
    const canvas = document.querySelector('.hall-canvas')
    return { char, guides, npcs,
      z: { character: hostStyle?.zIndex, overlay: overlay && getComputedStyle(overlay).zIndex, canvas: canvas && getComputedStyle(canvas).zIndex,
        npc: document.querySelector('.npc-layer') && getComputedStyle(document.querySelector('.npc-layer')).zIndex } }
  }, CHAR_SEL)
}
const overlap = (a, b) => a && b ? Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) : 0
const center = (a) => a && { x: a.x + a.w / 2, y: a.y + a.h / 2 }

// Who paints on top at a point: the character layer is z-index 2, everything in the canvas/overlay is 0.
async function webTop(page, p) {
  return page.evaluate(({ x, y }) => {
    const els = document.elementsFromPoint(x, y)
    const name = (e) => e.classList?.contains('door-guide') ? 'guide' : e.classList?.contains('npc-sprite') ? 'npc'
      : e.classList?.contains('hall-bunny') || e.classList?.contains('hall-bunny-rig') || (e.tagName === 'CANVAS' && e.classList.contains('visitor-layer'))
        ? 'character' : e.classList?.contains('hall-canvas') ? 'canvas' : (e.className || e.tagName)
    return { top: els.length ? name(els[0]) : 'none', stack: els.slice(0, 4).map(name) }
  }, p)
}

async function webWalkToOverlap(page, sel) {
  for (let i = 0; i < 40; i++) {
    const b = await webBoxes(page)
    const target = sel === 'guide' ? b.guides[0] : b.npcs[0]
    if (!b.char || !target) return false
    if (overlap(b.char, target) > 400) return true
    const key = center(b.char).x < center(target).x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key); await page.waitForTimeout(120); await page.keyboard.up(key); await page.waitForTimeout(80)
  }
  return false
}

async function webWalkTo(page, x) {
  const cam = () => page.evaluate(() => window.__tmPerf?.snapshot().cameraX)
  for (let attempt = 0; attempt < 6; attempt++) {
    let c = await cam(); if (c === undefined) { await page.waitForTimeout(300); continue }
    if (Math.abs(c - x) < 0.2) return c
    const key = c < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key)
    const end = Date.now() + 45000
    while (Date.now() < end) {
      c = await cam()
      if (key === 'ArrowRight' ? c >= x - 0.2 : c <= x + 0.2) break
      await page.waitForTimeout(30)
    }
    await page.keyboard.up(key); await page.waitForTimeout(500)
  }
  return cam()
}

async function webHallGuide(P) {
  await webWalkTo(P.page, 17.2)
  await P.page.waitForTimeout(600)
  const b0 = await webBoxes(P.page)
  if (!b0.char || !b0.guides.length) return check(false, `${P.vp} web has a guide and the visitor to compare`)
  const moved = await webWalkToOverlap(P.page, 'guide')
  const b = await webBoxes(P.page)
  const o = b.char && b.guides[0] ? { x: Math.max(b.char.x, b.guides[0].x) + 2, y: Math.max(b.char.y, b.guides[0].y) + 2 } : null
  await P.shot('hall-guide')
  const stacked = Number(b.z.character) > Math.max(Number(b.z.overlay) || 0, Number(b.z.canvas) || 0)
  check(moved && stacked, `${P.vp} web: the visitor's layer (z=${b.z.character}) paints over the pond-door guide (overlay z=${b.z.overlay}) at the overlap`)
  return b
}

async function webPond(P) {
  const b = await webBoxes(P.page)
  const step = await P.page.evaluate(() => {
    const m = document.querySelector('.pond-step-mark')
    return !!m
  })
  await P.shot('pond')
  check(/^2$/.test(b.z.character ?? ''), `${P.vp} web pond: character layer z=${b.z.character} over the canvas (NPC layer z=${b.z.npc}; step mark ${step ? 'present' : 'not visible'})`)
  return b
}

// A private personal room exists only in the fixture: the live web page has no public r-cozy to read.
// Defold still proves its own order; the web rule is the hall's character layer (same MuseumStage).
// The extra deepest-floor chair is the fixture's stand-in for the owner's front-row furniture: it is
// drawn at z ~3.09, so before the visitor layer rose to 3.20 it covered the visitor's legs.
const FRONT = { id: 'lab-front-chair', kind: 'prop', ref: 'chair', zone: 'floor', x: 5.9, d: 1.05, size: 1 }
const ROOM_PLACEMENTS = [...ROOM.placements, FRONT]
const roomRoutes = (page) => page.route('**/api/**', async (route) => {
  const u = new URL(route.request().url()), p = u.pathname
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  if (p === '/api/bootstrap') return json(200, { v: 1, doors: [], room: { ...ROOM, placements: ROOM_PLACEMENTS, open: true, canEdit: false } })
  if (p === `/api/rooms/${ROOM.slug}`) return json(200, { slug: ROOM.slug, theme: 'cozy', kind: 'personal', published: ROOM_PLACEMENTS, canEdit: false, open: true })
  if (p === '/api/me') return json(200, { member: null })
  if (p === '/api/wallet') return json(401, { error: 'signed_out' })
  if (p === '/api/events' || p === '/api/visit') return route.fulfill({ status: 204, body: '' })
  if (p === '/api/presence/ticket') return json(404, { error: 'off' })
  return json(404, { error: 'not_found' })
})

const browser = await launch()
for (const vp of Object.keys(VP).filter(v => !only || only.includes(v))) {
  // Web: hall + pond. The room is private, so its rule is read from the same character host.
  if (!skipWeb) {
    const W = await open(browser, 'web', vp, '/museum')
    await W.page.waitForFunction(() => /THE ENTRANCE|VISITOR CENTER/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {})
    await W.page.waitForTimeout(4000)
    const wb = await webHallGuide(W)
    if (wb) check(wb.z.character === '2' && wb.z.npc === '-1', `${vp} web hall: character z=${wb.z.character} over canvas z=${wb.z.canvas}, overlay z=${wb.z.overlay}, NPC z=${wb.z.npc}`)
    await W.ctx.close()

    const WP = await open(browser, 'web', vp, '/museum/pond')
    await WP.page.waitForFunction(() => /THE POND|POND|Noticeboard|Bait shop/i.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {})
    await webPond(WP)
    await WP.ctx.close()
  }

  // Defold: hall.
  const D = await open(browser, 'defold', vp, '')
  await waitFor(D, /^TM_BOOT/, 0, 30000)
  await waitFor(D, /^TM_INTRO done/, 0, 20000)
  await waitFor(D, /^TM_PAGE 0 /, 0, 20000)
  await D.page.waitForTimeout(8000)
  await D.hook('goto:17.4', 3000)
  const where = await D.where()
  const guide = box(at(/^TM_WHERE guide-pond /, where))
  const char = box(at(/^TM_WHERE character /, where))
  const world = await D.world()
  const depth = nums(at(/^TM_WORLD depth /, world) ?? '')
  const sceneMax = nums(at(/^TM_WORLD scene_max /, world) ?? '')
  const labelZ = nums(at(/^TM_WORLD label_z /, world) ?? '')
  const [playerZ, guideZ, npcZ, ambienceZ] = depth
  await D.shot('hall-guide')
  // A hall page need not keep a guided door; when it has one, the visitor must cover it (z below 0.70).
  check(!guide || (!!char && playerZ > guideZ), `${vp} defold hall: ${guide ? `visitor z=${playerZ} over the guide z=${guideZ} at the overlap` : 'no guided door on this page (the guide layer is checked by layers/signs tests)'} (character ${char ? char.x : 'none'}; pages ${D.lines.filter(l => /^TM_PAGE/.test(l)).slice(-1)})`)
  check(playerZ > sceneMax[0], `${vp} defold hall: visitor z=${playerZ} over every scene item (max z=${sceneMax[0]}, ${at(/^TM_WORLD scene_max /, world)?.split(' ').pop()})`)
  check(playerZ > npcZ, `${vp} defold hall: visitor z=${playerZ} over the NPC layer z=${npcZ}`)
  check(playerZ - 0.02 > labelZ[0], `${vp} defold hall: visitor z=${playerZ} (shadow ${(playerZ - 0.02).toFixed(2)}) over the sign overlay z=${labelZ[0]}`)
  // Stand on the signpost/"To Exhibition" arrow, the overlay that used to cover the visitor's legs.
  await D.hook('goto:6.1', 2200)
  await D.shot('hall-signpost')
  await D.hook('goto:57', 2500)
  await D.shot('hall-props')
  await D.ctx.close()

  // Defold: atelier. The entrance's scenery tops out at 0.5, below the visitor's 0.70; the close-up
  // stage (z 2) is the full-screen overlay the owner keeps above the visitor.
  const DA = await open(browser, 'defold', vp, '')
  await waitFor(DA, /^TM_BOOT/, 0, 30000)
  await waitFor(DA, /^TM_INTRO done/, 0, 20000)
  await waitFor(DA, /^TM_PAGE 0 /, 0, 20000)
  await DA.page.waitForTimeout(3000)
  await DA.page.evaluate(() => { window.__tmRoom = 'atelier' })
  await waitFor(DA, /^TM_ROOM enter atelier/, 0, 15000)
  const ad = await waitFor(DA, /^TM_ATELIER depth /, 0, 20000)
  await DA.page.waitForTimeout(2500)
  await DA.shot('atelier')
  await DA.page.focus('canvas')
  await DA.page.keyboard.down('ArrowRight'); await DA.page.waitForTimeout(900); await DA.page.keyboard.up('ArrowRight')
  await DA.page.waitForTimeout(700)
  await DA.shot('atelier-prop')
  if (ad) {
    const [ap, ascene, anpc] = nums(ad)
    check(ap > ascene, `${vp} defold atelier: visitor z=${ap} over every entrance thing (max z=${ascene})`)
    check(ap > anpc, `${vp} defold atelier: visitor z=${ap} over the NPC layer z=${anpc}`)
  } else check(false, `${vp} defold atelier: depth probe answered`)
  await DA.ctx.close()

  // Defold: pond (the room's own markers and landed props). ?room= is a member-room slug on the web
  // and in Route.parse, so the test hook asks the room controller for the pond, as pond-lab does.
  const DP = await open(browser, 'defold', vp, '')
  await waitFor(DP, /^TM_BOOT/, 0, 30000)
  await waitFor(DP, /^TM_INTRO done/, 0, 20000)
  await waitFor(DP, /^TM_PAGE 0 /, 0, 20000)
  await DP.page.waitForTimeout(3000)
  await DP.page.evaluate(() => { window.__tmRoom = 'pond' })
  if (!await waitFor(DP, /^TM_ROOM enter pond/, 0, 15000)) {
    await DP.page.evaluate(() => { window.__tmRoom = 'pond' })
    await waitFor(DP, /^TM_ROOM enter pond/, 0, 15000)
  }
  if (!await waitFor(DP, /^TM_POND ready/, 0, 45000)) {
    // A slow bootstrap can leave the room waiting on its doors; asking again mounts it cleanly.
    await DP.page.evaluate(() => { window.__tmRoom = 'pond' })
    await waitFor(DP, /^TM_POND ready/, 0, 30000)
  }
  const pd = await waitFor(DP, /^TM_POND z /, 0, 10000) || at(/^TM_POND depth /, DP.lines)
  await DP.page.waitForTimeout(3500)
  await DP.shot('pond')
  if (pd) {
    const [pp, pa, pl, pr] = nums(pd)
    check(pp > pa && pp > pl, `${vp} defold pond: visitor z=${pp} over the step mark/bobber z=${pa} and landmarks z=${pl}`)
    check(pp > pr, `${vp} defold pond: visitor z=${pp} over the ripple rings z=${pr} (the water scenery that used to cover it)`)
  } else check(false, `${vp} defold pond: depth probe answered (${DP.lines.filter(l => /TM_POND|TM_ROOM enter/.test(l)).slice(-3).join(' | ')})`)
  // Stand in the ripples by the first fishing spot: rings are scenery and must not cover the visitor.
  await DP.page.evaluate(() => { window.__tmPond = 'place 4.3,0.1' })
  await DP.page.waitForTimeout(1200)
  await DP.shot('pond-ripple')
  await DP.ctx.close()

  // Defold: a personal room, with the same fixture the room lab serves.
  const DR = await open(browser, 'defold', vp, '', roomRoutes)
  await waitFor(DR, /^TM_BOOT/, 0, 30000)
  await waitFor(DR, /^TM_INTRO done/, 0, 20000)
  await DR.page.waitForTimeout(3000)
  await DR.page.evaluate((slug) => { window.__tmRoom = 'personal:' + slug }, ROOM.slug)
  if (!await waitFor(DR, /^TM_ROOM enter personal/, 0, 15000)) {
    await DR.page.evaluate((slug) => { window.__tmRoom = 'personal:' + slug }, ROOM.slug)
    await waitFor(DR, /^TM_ROOM enter personal/, 0, 15000)
  }
  const rd = await waitFor(DR, /^TM_ROOM depth /, 0, 20000)
  await DR.page.waitForTimeout(3500)
  await DR.shot('room')
  if (rd) {
    const [rp, shade, motes, npc, rscene, rx] = nums(rd)
    check(shade < motes && motes < npc && npc < rp, `${vp} defold room: shade ${shade} < motes ${motes} < NPC ${npc} < visitor ${rp} (visitor x=${rx})`)
    check(rp > rscene, `${vp} defold room: visitor z=${rp} over the deepest front-row thing z=${rscene}`)
    check(rp - 0.02 > rscene, `${vp} defold room: the visitor's floor shadow z=${(rp - 0.02).toFixed(3)} clears it too`)
  } else check(false, `${vp} defold room: depth probe answered`)
  // The fixture puts the deepest chair where the visitor arrives (x 1.8): before the fix its z ~3.09
  // painted over the visitor at the door.
  await DR.shot('room-front-chair')
  await DR.ctx.close()
}
await browser.close()
server.close()
console.log(passed ? 'ALL ok' : 'FAILED')
if (!passed) process.exit(1)
