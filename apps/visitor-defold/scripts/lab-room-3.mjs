// Stream S5 checks (H2-37, R2-4, R2-9) on the test-hooks html5 build, at 1920x1080, 375x667 and
// 390x844, with real mouse (desktop) and touch (phones):
//   - the "View gift shop" pill is the web's size and sits on the web's mark, and a tap opens it;
//   - the letter body keeps the web's faces and line counts (5 at 1920, 7 on both phones);
//   - Done leaves no cream band at the bottom while the idle room is up (R2-9).
// A fake API serves the hall fixture (scripts/fixture-hall.mjs) and one owner room.
// Usage: node scripts/lab-room-3.mjs [bundle-dir] [out-dir]   (default: dist/html5-hooks/TinyMuseums)
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, artistPieces, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-room-3')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const GIFT_URL = 'https://www.inspiratiq.art/'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const PLACE = (id, kind, ref, zone, x, y, flip) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }), ...(flip ? { flip: true } : {}) })
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0), PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-middle', 'prop', 'cubby', 'floor', 0.4), PLACE('p-right', 'prop', 'chair', 'floor', 11.6),
  PLACE('m-stain', 'mess', 'stain', 'wall', 9, 2.2), PLACE('m-dust', 'mess', 'dust', 'floor', 3),
]
const state = { member: OWNER, open: true, draft: structuredClone(placements), version: 1, letters: null, requests: [] }
const view = () => ({ slug: 'r-lab2', theme: 'cozy', width: 12, ownerName: 'Lab Owner', open: true, canEdit: true, placements: structuredClone(state.draft) })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })
const pieceDirs = [join(app, 'out/fixture-media/pieces'), join(app, 'assets/pieces')]

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  state.requests.push(path)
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
  if (path === '/api/wallet') return json(res, 200, { balance: 500, items: ['prop:mug', 'prop:plant', 'prop:chair', 'prop:cubby', 'finish:wallpaper-cream'], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/wallet/buy') { await readBody(req); return json(res, 200, { balance: 400, items: [], bait: {} }) }
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (rm[1] !== 'r-lab2') return json(res, 404, { error: 'not_found' })
    const action = rm[2]
    if (!action && req.method === 'GET') return json(res, 200, { slug: 'r-lab2', theme: 'cozy', kind: 'personal', published: view().placements, canEdit: true, open: true, draft: state.draft, draftVersion: state.version })
    if (req.method !== (action === 'draft' ? 'PUT' : 'POST')) return res.writeHead(405).end()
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
  mobile = Boolean(v.hasTouch)
  cdp = await ctx.newCDPSession(page)
  await page.goto(base + path, { waitUntil: 'load' })
}
const wait = async (re, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = [...lines].reverse().find((l) => re.test(l.t)); if (l) return l.t; await page.waitForTimeout(80) } return null }
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
const rect = () => page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
async function down(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }] })
  else { await page.mouse.move(x, y); await page.mouse.down() }
}
async function up(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.mouse.up()
}
async function press(x, y, hold = 100) { await down(x, y); await page.waitForTimeout(hold); await up(x, y); await frames(2); await page.waitForTimeout(300) }
const hook = async (h) => { await page.evaluate((h) => { window.__tmHook = h }, h); await page.waitForTimeout(400) }
const where = async () => {
  const from = lines.length
  await hook('where')
  await page.waitForTimeout(300)
  const at = {}
  for (const l of lines.slice(from)) { const m = /^TM_WHERE (\S+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(l.t); if (m) at[m[1]] = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] } }
  return at
}

// A screenshot's pill: the web's #ffef83 fill and #d8a41c edge, scanned through the mark's centre.
async function pillBox(shot, cx, cy, scale) {
  return page.evaluate(async ({ src, cx, cy, scale }) => {
    const bmp = await createImageBitmap(await (await fetch(src)).blob())
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data
    const at = (x, y) => { const i = (Math.round(y) * bmp.width + Math.round(x)) * 4; const r = d[i], gg = d[i + 1], b = d[i + 2]; return r > 175 && gg > 110 && b < 205 && r - b > 45 && gg - b > 25 }
    const halfX = 0.8 * scale, halfY = 0.22 * scale
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1
    for (let x = Math.max(0, cx - halfX); x <= Math.min(bmp.width - 1, cx + halfX); x++) if (at(x, cy)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
    for (let y = Math.max(0, cy - halfY); y <= Math.min(bmp.height - 1, cy + halfY); y++) if (at(cx, y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    if (x1 < 0 || y1 < 0) return null
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0 + 1, h: y1 - y0 + 1 }
  }, { src: `data:image/png;base64,${(await readFile(shot)).toString('base64')}`, cx, cy, scale })
}

try {
  for (const vp of (process.env.ONLY ? [process.env.ONLY] : ['d1080', 'se', 'ph'])) {
    console.log(`\n-- ${vp}`)
    // H2-37: the gift shop pill. This lab needs the hall drawn, not its doors payload: TM_STATS is
    // the hall's own frame probe, while TM_BOOT only follows the /api/bootstrap answer. That answer
    // is dropped by lua/net.lua when the shared /api/me sets the member (main/hall.script load_member
    // asks bootstrap first, then Session.me), so a TM_BOOT gate here fails for a hall-side race this
    // room lab does not measure.
    await open('', vp)
    const boot = Boolean(await wait(/^TM_STATS .*camera=/, 40000))
    check(boot, 'the hall boots')
    if (!boot) console.log('     no hall stats', lines.slice(-8).map((l) => l.t), state.requests)
    let at = {}
    for (let i = 0; i < 8 && !at.g6; i++) { await hook('goto:400'); await page.waitForTimeout(900); at = await where() }
    if (!check(Boolean(at.g6), `the hall reaches the gift shop (${Object.keys(at).join(' ')})`)) continue
    await hook(`goto:${at.g6.x}`); await page.waitForTimeout(1600)
    const c = await rect()
    const fh = Math.max(6.4, 3.6 / (c.w / c.h))
    const perUnit = c.h / fh
    const camY = fh * (0.7766 - 0.5)
    const stats = [...lines].reverse().find((l) => /^TM_STATS .* camera=/.test(l.t))
    const camera = stats ? Number(/camera=(-?[\d.]+)/.exec(stats.t)[1]) : at.g6.x
    const expect = { x: c.x + c.w / 2 + (at.g6.x - camera) * perUnit, y: c.y + c.h / 2 - (at.g6.y - camY) * perUnit }
    console.log(`     camera ${camera} ~ g6 ${at.g6.x}, pill at ${expect.x.toFixed(1)},${expect.y.toFixed(1)}`)
    const dpr = VIEW[vp].deviceScaleFactor
    await page.screenshot({ path: join(out, `gift-shop-${vp}.png`) })
    const box = await pillBox(join(out, `gift-shop-${vp}.png`), expect.x * dpr, expect.y * dpr, perUnit * dpr)
    check(Boolean(box), 'the gift shop pill is drawn')
    if (box) {
      const w = box.w / dpr, h = box.h / dpr, ratio = w / h
      const wantRatio = 1.3274 / 0.31
      check(Math.abs(ratio - wantRatio) / wantRatio < 0.025 && Math.abs(h - 0.31 * perUnit) / (0.31 * perUnit) < 0.03,
        `the pill is the web's size, not squashed (${w.toFixed(1)}x${h.toFixed(1)} css px, ratio ${ratio.toFixed(2)} ~ ${wantRatio.toFixed(2)})`)
      check(Math.abs(box.x / dpr - expect.x) <= 2 && Math.abs(box.y / dpr - expect.y) <= 2,
        `the pill sits on the web's mark (${(box.x / dpr).toFixed(1)},${(box.y / dpr).toFixed(1)} ~ ${expect.x.toFixed(1)},${expect.y.toFixed(1)})`)
      // giftshop.ts marks.button at rest: config.ts giftShop.button 1.327x0.31 centred at x+dx, 2.152
      // (143.8x33.6 css px at 390). The drawn pill, not the padded texture, must be that rect.
      const webW = 1.3274 * perUnit, webH = 0.31 * perUnit
      check(Math.abs(w - webW) <= 1.5 && Math.abs(h - webH) <= 1.5,
        `the pill is the web's at-rest rect (${w.toFixed(1)}x${h.toFixed(1)} ~ ${webW.toFixed(1)}x${webH.toFixed(1)} css px)`)
    }
    // The tap target and TM_WHERE rect are the web's box; the padded sprite is a separate draw item.
    check(Math.abs(at.g6.w - 1.3274) <= 0.002 && Math.abs(at.g6.h - 0.31) <= 0.002 && Math.abs(at.g6.y - 2.152) <= 0.002,
      `the gift shop button's rect is the web's at rest (${at.g6.w.toFixed(4)}x${at.g6.h.toFixed(4)} at ${at.g6.x.toFixed(4)},${at.g6.y.toFixed(4)} ~ 1.3274x0.31 at 2.152)`)
    await press(expect.x, expect.y, 80)
    await page.waitForTimeout(400)
    const opened = await page.evaluate(() => window.__opened)
    check(opened.includes(GIFT_URL), `a real ${mobile ? 'touch' : 'mouse'} tap opens the gift shop (${opened.join(', ')})`)

    // R2-4: the letter body's faces and line counts.
    await open('?room=r-lab2', vp)
    check(Boolean(await wait(/TM_DECOR idle enter=/, 30000)), 'the owner enters the room')
    await press(stage(vp).x + 43, stage(vp).y + 39)
    check(Boolean(await wait(/TM_LETTER open 0 /, 5000)), 'the mailbox opens letter 0')
    const sheet = await wait(/TM_SHEET /, 4000)
    const fm = /title=([\d.]+)\/([\d.]+) body=([\d.]+)\/([\d.]+) sig=([\d.]+) kicker=([\d.]+) quest=([\d.]+) sizes=(\S+)/.exec(sheet ?? '')
    const want = vp === 'd1080' ? { b: 16, bl: 22.4, lines: 5 } : { b: vp === 'se' ? 14.25 : 14.82, bl: vp === 'se' ? 19.95 : 20.75, lines: 7 }
    const gotLines = Number((fm?.[8] ?? '0,0').split(',')[1])
    check(Boolean(fm) && Math.abs(+fm[3] - want.b) <= 0.05 && Math.abs(+fm[4] - want.bl) <= 0.05 && gotLines === want.lines,
      `the letter body keeps the web's face and wrap (${sheet?.replace('TM_SHEET ', '')})`)
    await page.screenshot({ path: join(out, `letter-${vp}.png`), scale: 'css' })
    await press(stage(vp).x + 16, stage(vp).y + 16); await page.waitForTimeout(400) // tap outside closes the letter

    // R2-9: Done must not leave the cream below the room while the idle controls are up.
    const em = /\benter=([-\d.]+),([-\d.]+) ([-\d.]+),([-\d.]+)/.exec(await wait(/TM_DECOR idle enter=/, 8000))
    const S = stage(vp)
    await press(S.x + +em[1] + +em[3] / 2, S.y + +em[2] + +em[4] / 2)
    check(Boolean(await wait(/TM_DECOR edit/, 6000)), 'Decorate opens')
    const btn = await wait(/TM_BUTTONS /, 8000)
    const dm = /done=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(btn ?? '')
    if (!check(Boolean(dm), 'the Done button is drawn')) continue
    const done = { x: +dm[1], y: +dm[2], w: +dm[3], h: +dm[4] }
    const got = []
    const onFrame = (f) => { got.push({ at: f.metadata.timestamp * 1000, buf: Buffer.from(f.data, 'base64') }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) }
    cdp.on('Page.screencastFrame', onFrame)
    await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
    const since = lines.length
    const t0 = Date.now()
    await press(S.x + done.x + done.w / 2, S.y + done.y + done.h / 2)
    const idle = await (async () => {
      const end = Date.now() + 10000
      while (Date.now() < end) { const l = lines.slice(since).find((l) => /TM_DECOR idle enter=/.test(l.t)); if (l) return l; await page.waitForTimeout(40) }
      return null
    })()
    await page.waitForTimeout(900)
    await cdp.send('Page.stopScreencast')
    cdp.off('Page.screencastFrame', onFrame)
    got.sort((a, b) => a.at - b.at)
    const idleAt = idle ? idle.at : t0 + 5000
    const after = got.filter((f) => f.at >= idleAt - 80)
    let cream = 0, checked = 0
    const S2 = stage(vp)
    const Wcss = VIEW[vp].viewport.width
    for (const f of after) {
      const r = await page.evaluate(async ({ src, sx, sy, sw, sh, Wcss }) => {
        const bmp = await createImageBitmap(await (await fetch(src)).blob())
        const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
        const scale = bmp.width / Wcss
        const d = g.getImageData(0, 0, bmp.width, bmp.height).data
        const px = (x, y) => { const i = (Math.round(y) * bmp.width + Math.round(x)) * 4; return [d[i], d[i + 1], d[i + 2]] }
        const frac = (x0, y0, x1, y1, pred) => {
          let n = 0, m = 0
          for (let y = Math.max(0, Math.round(y0)); y < Math.min(bmp.height, Math.round(y1)); y += 2) for (let x = Math.max(0, Math.round(x0)); x < Math.min(bmp.width, Math.round(x1)); x += 2) {
            const [r, gg, b] = px(x, y); m++; if (pred(r, gg, b)) n++
          }
          return m ? n / m : 0
        }
        const cream = frac(sx * scale, (sy + sh - 6) * scale, (sx + sw) * scale, (sy + sh - 5) * scale, (r, gg, b) => r > 220 && gg > 200 && b > 170)
        const pink = frac((sx + sw * 0.45) * scale, (sy + sh - 75) * scale, (sx + sw * 0.95) * scale, (sy + sh - 18) * scale, (r, gg, b) => r > 245 && gg > 145 && gg < 180 && b > 175 && b < 210)
        return { cream, pink }
      }, { src: `data:image/png;base64,${f.buf.toString('base64')}`, sx: S2.x, sy: S2.y, sw: S2.w, sh: S2.h, Wcss })
      checked++
      if (r.cream > 0.7 && r.pink > 0.1) { cream++; if (cream <= 3) await writeFile(join(out, `band-${vp}-${checked}.png`), f.buf) }
    }
    check(Boolean(idle) && checked >= 2 && cream === 0, `Done leaves no cream band under the idle room (${checked} frames after idle, ${cream} cream)`)

    // The web eases the camera back after Done (controller.ts tick: rise += (target - rise) * dt * 7).
    // The room probes each value it feeds the camera; a snap leaves none between the lowered view and 0.
    const rises = lines.flatMap((l) => { const m = /^TM_RISE (-?[\d.]+)/.exec(l.t); return m ? [{ at: l.at, v: +m[1] }] : [] })
    const before = [...rises].filter((r) => r.at < idleAt).pop()?.v ?? 0
    const afterRise = rises.filter((r) => r.at >= idleAt - 5)
    const steps = [...new Set(afterRise.map((r) => Math.abs(r.v).toFixed(2)))].filter((v) => +v > 0.02 && +v < Math.abs(before) - 0.02)
    check(Boolean(idle) && Math.abs(before) > 0.2 && steps.length >= 3 && afterRise.some((r) => Math.abs(r.v) <= 0.02),
      `Done eases the camera back like the web (${before.toFixed(2)} -> ${afterRise.map((r) => r.v.toFixed(2)).slice(0, 12).join(' ')}; ${steps.length} steps)`)
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failed ? `\n${failed} FAIL` : '\nok')
if (failed) process.exitCode = 1
