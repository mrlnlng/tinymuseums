// R2-4 (letter), R2-8 (broom cursor), R2-16 (private / server-error card, and a direct room URL in the
// release build), R2-19 (failed Decorate notice) and the NEW drawer tab row and bunny fade, at
// 1920x1080, 375x667 and 390x844, held against the web's own components and CSS measured in the same
// run.
//   - the letter's paper height and body line count match the web, and its scrim dims the page
//     surround and the chat button;
//   - the broom is a pointer and the idle row's first focus stop, as the web's button is;
//   - the computer drawer's Shop tab is at the far right (margin-left:auto), the phone's overflows;
//   - a private room's card (via the test-hook direct-room path; the release build cannot open one
//     from the address) has the web's title, copy and box height/top;
//   - a 500 still shows the centred error card (the web's 500 is not comparable: the page is
//     server-rendered, so the API failure does not reach it), and a failed Decorate open says so
//     within the web's 0.8 s instead of after the retry backoff;
//   - the release bundle at /museum/r/<slug> lands in the hall and writes /museum (RELEASE=<dir>).
// Usage: node scripts/lab-room-4-ui.mjs [bundle-dir] [out-dir]   (default: dist/html5-hooks/TinyMuseums)
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { openRoomPage } from '../tools/room-web.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-room-4')
const releaseRoot = process.env.RELEASE ?? join(app, 'dist/html5/TinyMuseums')
mkdirSync(out, { recursive: true })
const OWNER = '11111111-1111-4111-8111-111111111111'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const PLACE = (id, kind, ref, zone, x, y, flip) => ({ id, kind, ref, zone, x, ...(y === undefined ? {} : { y }), ...(flip ? { flip: true } : {}) })
const placements = [
  PLACE('finish-wallpaper', 'finish', 'wallpaper-cream', 'wallpaper', 0),
  PLACE('finish-baseboard', 'finish', 'baseboard-short', 'baseboard', 0),
  PLACE('p-middle', 'prop', 'cubby', 'floor', 0.4),
  PLACE('m-stain', 'mess', 'stain', 'wall', 9, 2.2),
]
const LETTERS = { version: 1, doc: { delivered: [0], opened: [], completed: [], counters: {}, seen: {} } }
const state = { member: null, draft: structuredClone(placements), version: 1, writes: [], decorFail: false, bootstrapFail: false, letters: structuredClone(LETTERS), requests: [] }
const view = (slug = 'r-owner', ownerName = 'Lab Owner') => ({ slug, theme: 'cozy', width: 12, ownerName, open: true, canEdit: state.member === OWNER, placements: structuredClone(state.draft) })
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const readBody = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => ok(s)) })

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  state.requests.push(path)
  if (path === '/api/bootstrap') {
    const slug = url.searchParams.get('room')
    if (state.bootstrapFail) return json(res, 500, { error: 'boom' })
    if (!slug) return json(res, 200, { v: 1, doors: [] })
    if (slug === 'r-error') return json(res, 500, { error: 'boom' })
    if (slug === 'r-missing' || slug === 'r-private') return json(res, 404, { error: 'not_found' })
    return json(res, 200, { v: 1, doors: [], room: view(slug, slug === 'r-owner' ? 'Lab Owner' : 'Private Owner') })
  }
  if (path === '/api/rooms/home' && req.method === 'POST') return json(res, 200, { slug: 'r-owner' })
  if (path === '/api/me') { state.lastMe = state.member; return json(res, 200, { member: state.member ? { id: state.member, email: 'owner@example.test' } : null }) }
  if (path === '/api/me/slots') { state.lastSlots = state.member; return state.member ? json(res, 200, { slots: { letters: state.letters } }) : res.writeHead(409).end() }
  if (path === '/api/me/slots/outfit') return json(res, 200, { slots: {} })
  if (path === '/api/me/slots/letters' && req.method === 'PUT') { await readBody(req); return json(res, 200, state.letters) }
  if (path === '/api/wallet') return state.member ? json(res, 200, { balance: 500, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } }) : json(res, 401, { error: 'signed_out' })
  const rm = path.match(/^\/api\/rooms\/([^/]+)(?:\/(draft|publish|open))?$/)
  if (rm) {
    if (rm[1] !== 'r-owner') return json(res, 404, { error: 'not_found' })
    if (!rm[2] && req.method === 'GET') {
      state.roomGets = (state.roomGets || 0) + 1
      if (state.decorFail) { state.decorFail = false; return json(res, 500, { error: 'boom' }) }
      return json(res, 200, { slug: 'r-owner', theme: 'cozy', kind: 'personal', published: placements, canEdit: true, open: true, draft: state.draft, draftVersion: state.version })
    }
    await readBody(req)
    if (rm[2] === 'draft') { state.version += 1; return json(res, 200, { ok: true, version: state.version }) }
    return json(res, 200, { ok: true })
  }
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', canEdit: false, published: [], open: true })
  if (path === '/api/rooms/paintings') return json(res, 401, { error: 'unauthorized' })
  if (path === '/api/hall') return json(res, 200, { paintings: [], doors: [] })
  if (path === '/api/guestboard') return json(res, 200, { pins: [] })
  if (path === '/api/presence/ticket') return json(res, 403, { error: 'no' })
  if (path === '/api/visit' || path === '/api/events') return res.writeHead(204).end()
  if (path.startsWith('/api/')) return json(res, 200, {})
  try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body) }
  catch { res.writeHead(404).end() }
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
const close = (a, b, tol = 0.6) => Math.abs(a - b) <= tol

// ---- web reference -----------------------------------------------------------------------------
const wallet = { isMember: true, balance: 120, items: [], bait: {}, today: null }
const rangeLines = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((p) => {
  const r = document.createRange(); r.selectNodeContents(p); return r.getClientRects().length
}), sel)
async function webRef(vp) {
  const v = VIEW[vp]
  const page = await openRoomPage(browser, wallet)
  await page.setViewportSize({ width: v.viewport.width, height: v.viewport.height })
  await page.waitForTimeout(250)
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => { document.getElementById('tm-ref').style.background = '#e3d2b6'; window.__mount('idle', { ownerName: 'Lab Owner' }) })
  await page.waitForTimeout(900)
  // __mount clears #tm-ref, so the chat dock is appended afterwards. A stand-in for ChatButton's
  // dock: the same 56 px cream disc at the web's z-index 30.
  await page.evaluate(() => {
    const dock = document.createElement('div')
    dock.className = 'chat-dock'
    dock.innerHTML = '<button class="chat-toggle chrome-button" aria-label="Chat" style="width:56px;height:56px;border-radius:50%;background:#fff1d2"></button>'
    dock.insertAdjacentHTML('beforeend', '<button class="room-broom" aria-label="Tidy up with the broom" style="position:absolute;left:260px;top:600px"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></button>')
    document.getElementById('tm-ref').append(dock)
    window.__chat = () => { const r = dock.querySelector('.chat-toggle').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
    // R2-8: the broom is PersonalRoom.tsx's own button; the web's CSS (.room-broom) is cursor:pointer.
    window.__broom = () => { const b = document.querySelector('.room-broom'); return { cursor: getComputedStyle(b).cursor } }
  })
  const broom = await page.evaluate(() => window.__broom())
  const before = await page.screenshot({ scale: 'css' })
  const chat = await page.evaluate(() => window.__chat())
  await page.evaluate(() => document.querySelector('.letter-mailbox').click())
  await page.waitForSelector('.letter-sheet', { timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(600)
  const after = await page.screenshot({ scale: 'css' })
  const chatBefore = await mean(page, before, chat)
  const chatAfter = await mean(page, after, chat)
  const letter = await page.evaluate(() => {
    const sheet = document.querySelector('.letter-sheet'), scrim = document.querySelector('.letter-sheet-scrim')
    if (!sheet) return { open: false }
    const h = (el) => parseFloat(getComputedStyle(el).height)
    return {
      open: true,
      sheet: { w: parseFloat(getComputedStyle(sheet).width), h: h(sheet) },
      scrim: (() => { const r = scrim.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })(),
      scrimZ: getComputedStyle(scrim).zIndex,
      bodyLines: [...document.querySelectorAll('.letter-sheet-body p:not(.letter-sheet-signature)')].map((p) => { const r = document.createRange(); r.selectNodeContents(p); return r.getClientRects().length }),
      bodyPx: parseFloat(getComputedStyle(document.querySelector('.letter-sheet-body p')).fontSize),
      bodyW: parseFloat(getComputedStyle(document.querySelector('.letter-sheet-body p')).width),
    }
  })
  // NEW: the drawer's chip row. museum.css .decor-chip.is-shop { margin-left: auto } puts Shop at the
  // row's far right on a computer; on a phone the row overflows and it stays in document order.
  await page.evaluate(() => window.__mount('decorate', { placements: [], width: 12 }))
  await page.waitForSelector('.decor-chips [role=tab]', { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(400)
  const drawer = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('.decor-chips [role=tab]')].map((e) => {
      const r = e.getBoundingClientRect()
      return { text: e.textContent.trim(), x: r.x, w: r.width, right: r.right }
    }),
    row: (() => { const r = document.querySelector('.decor-chips')?.getBoundingClientRect(); return r ? { x: r.x, w: r.width } : null })(),
  }))
  // Private card: the room page is the full stage, so mount the real markup in a stage-sized box.
  const priv = await page.evaluate(({ stage }) => {
    const host = document.getElementById('tm-ref')
    host.innerHTML = `<div id="tm-private" style="position:absolute;left:${stage.x}px;top:${stage.y}px;width:${stage.w}px;height:${stage.h}px;background:#fff1d2;overflow:hidden;border-radius:20px"><main class="personal-home"><div class="personal-home-card"><p class="personal-home-kicker">Tiny Museum</p><h1 class="personal-home-title">This room is private</h1><p class="personal-home-copy">Its owner keeps it to themselves for now. If they shared a link with you, open that link to visit.</p><div class="personal-home-actions"><button class="button">Sign in</button><a class="personal-home-back" href="/museum">Back to the museum</a></div></div></main></div>`
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
    const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects().length }
    const card = host.querySelector('.personal-home-card'), title = host.querySelector('.personal-home-title'), copy = host.querySelector('.personal-home-copy')
    return { card: box(card), title: box(title), copy: box(copy), titleLines: lines(title), copyLines: lines(copy),
      titlePx: parseFloat(getComputedStyle(title).fontSize), copyW: parseFloat(getComputedStyle(copy).width) }
  }, { stage: v.stage })
  await page.screenshot({ path: join(out, `web-private-${vp}.png`), scale: 'css' })
  await page.context().close()
  return { before, after, chat, chatBefore, chatAfter, letter, private: priv, broom, drawer, vp }
}
const mean = async (page, png, r) => page.evaluate(async ({ src, r }) => {
  const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + src)).blob())
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
  const d = g.getImageData(0, 0, bmp.width, bmp.height).data
  let n = 0, s = 0
  for (let y = Math.max(0, Math.round(r.y)); y < Math.min(bmp.height, Math.round(r.y + r.h)); y++) for (let x = Math.max(0, Math.round(r.x)); x < Math.min(bmp.width, Math.round(r.x + r.w)); x++) {
    const i = (y * bmp.width + x) * 4; s += (d[i] + d[i + 1] + d[i + 2]) / 3; n++
  }
  return n ? s / n : 0
}, { src: png.toString('base64'), r })

// A screenshot as CSS-pixel RGB triples, for the private card's drawn glyph rows.
const shot = async (file) => { const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true }); return { data, info } }
const rgbAt = (img, x, y) => { const i = (Math.round(y) * img.info.width + Math.round(x)) * img.info.channels; return [img.data[i], img.data[i + 1], img.data[i + 2]] }

// ---- Defold ------------------------------------------------------------------------------------
let page, lines, cdp, mobile
async function open(slug, vp, { member = OWNER } = {}) {
  if (page) await page.context().close().catch(() => {})
  state.member = member
  const v = VIEW[vp]
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, ...(v.hasTouch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((id) => { try { if (id) localStorage.setItem('tm_member', id); else localStorage.removeItem('tm_member') } catch {} }, member)
  lines = []
  page = await ctx.newPage()
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push({ t, at: Date.now() }) })
  page.on('pageerror', (e) => lines.push({ t: 'pageerror ' + e, at: Date.now() }))
  mobile = Boolean(v.hasTouch)
  cdp = mobile ? await ctx.newCDPSession(page) : null
  await page.goto(base + (slug ? '?room=' + slug : ''))
}
const last = (re) => [...lines].reverse().find((l) => re.test(l.t))?.t
async function wait(re, ms = 30000) { const end = Date.now() + ms; while (Date.now() < end) { const l = last(re); if (l) return l; await page.waitForTimeout(80) } return null }
const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
async function down(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 4, radiusY: 4, force: 1 }] })
  else { await page.mouse.move(x, y); await page.mouse.down() }
}
async function up(x, y) {
  if (mobile) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.mouse.up()
}
async function press(x, y, hold = 100) { await down(x, y); await page.waitForTimeout(hold); await up(x, y); await frames(2); await page.waitForTimeout(250) }
const num = (s) => s.split(',').map(Number)
const sheetH = (line) => {
  const m = /paper=([\d.]+)/.exec(line ?? '')
  if (m) return +m[1]
  // The body/paper height is not on the old probe; derive it from the paragraph count.
  return null
}

// R2-16 release rule: a direct member-room URL is the hall. The hooks bundle may still open the room
// from the address (the room labs and replay harness do), so this serves the release bundle at the
// museum's own paths with the template's <base> and checks the address and the room boot count.
async function releaseDirectRoom() {
  if (!existsSync(join(releaseRoot, 'index.html'))) {
    console.log(`\n-- release skip (no ${join(releaseRoot, 'index.html')})`)
    return
  }
  console.log('\n-- release root and direct room URL')
  const index = await readFile(join(releaseRoot, 'index.html'), 'utf8')
  const html = index.replace('<head>', '<head>\n\t<base href="/__defold/">')
  let roomBoots = 0
  const rel = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const raw = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
    const path = raw.replace(/^\/__defold/, '') || '/'
    if (path === '/api/bootstrap') {
      if (url.searchParams.get('room') !== null) roomBoots++
      return json(res, 200, { v: 1, doors: [] })
    }
    if (path.startsWith('/api/')) return json(res, 200, {})
    if (path === '/' || path === '/index.html') return res.writeHead(200, { 'content-type': 'text/html' }).end(index)
    if (path === '/museum' || path.startsWith('/museum/')) return res.writeHead(200, { 'content-type': 'text/html' }).end(html)
    const file = join(releaseRoot, path)
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
    } catch { res.writeHead(404).end() }
  })
  await new Promise((ok) => rel.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${rel.address().port}`
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const p = await ctx.newPage()
  const seen = []
  p.on('console', (m) => {
    const t = m.text().trim()
    if (t.startsWith('TM_ROOM') || t.startsWith('TM_LANDING')) seen.push(t)
  })
  const until = async (re, ms = 90000) => {
    const end = Date.now() + ms
    while (Date.now() < end && !seen.some((t) => re.test(t))) await p.waitForTimeout(250)
    return seen.find((t) => re.test(t)) ?? null
  }
  try {
    // A direct room URL is still the hall in a release build.
    await p.goto(`${base}/museum/r/r-owner?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    const entered = await until(/^TM_ROOM enter hall/)
    await p.waitForTimeout(700)
    const addr = await p.evaluate(() => location.pathname + location.search)
    check(Boolean(entered), `release: a direct room URL lands in the hall (${entered ?? seen[0] ?? 'no TM_ROOM enter'})`)
    check(addr === '/museum' || addr.startsWith('/museum?'), `release: the room URL is replaced with the hall and keeps the harness switches (${addr})`)
    check(roomBoots === 0, `release: a direct room URL asks for no member room (${roomBoots} room boot${roomBoots === 1 ? '' : 's'})`)

    // The site root is the landing page; a reload keeps it, and Start visit (Enter) reaches the hall
    // through the same entrance fade. The preview is an unrouted plain bundle, so it keeps "/"; its
    // hall is not a separate browser entry and Back leaves the player rather than showing a room.
    seen.length = 0
    await p.goto(`${base}/`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    const landing = await until(/^TM_LANDING open/)
    await p.waitForTimeout(500)
    const landAddr = await p.evaluate(() => location.pathname + location.search)
    check(Boolean(landing), `release: the site root starts on the landing page (${landing ?? seen[0] ?? 'no TM_LANDING open'})`)
    check(landAddr === '/', `release: the plain bundle keeps the root address on the landing (${landAddr})`)
    seen.length = 0
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
    const again = await until(/^TM_LANDING open/)
    check(Boolean(again), `release: a reload on the landing page shows it again (${again ?? seen[0] ?? 'no TM_LANDING open'})`)
    const history = await p.evaluate(() => history.length)
    await p.keyboard.down('Enter'); await p.waitForTimeout(40); await p.keyboard.up('Enter')
    const hall = await until(/^TM_ROOM enter hall/)
    const started = seen.some((t) => /^TM_LANDING start/.test(t))
    await p.waitForTimeout(700)
    const hallAddr = await p.evaluate(() => location.pathname + location.search)
    check(Boolean(started) && Boolean(hall), `release: Start visit from the landing reaches the hall (${hall ?? seen[0] ?? 'no TM_ROOM enter'})`)
    check(hallAddr === '/', `release: the plain bundle keeps "/" in the hall (${hallAddr})`)
    const historyAfter = await p.evaluate(() => history.length)
    check(historyAfter === history, `release: Start visit adds no history entry in the plain bundle (${history} -> ${historyAfter})`)
    await p.goBack({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {})
    await p.waitForTimeout(400)
    const back = p.url()
    const backPath = back === 'about:blank' ? back : new URL(back).pathname
    check(backPath === 'about:blank' || backPath === '/' || backPath === '/museum',
      `release: Back from the unrouted hall returns to the landing/previous hall or leaves the player, never a room (${back})`)
  } finally {
    await ctx.close().catch(() => {})
    rel.close()
  }
}

try {
  for (const vp of (process.env.ONLY ? [process.env.ONLY] : ['d1080', 'se', 'ph'])) {
    console.log(`\n-- ${vp}`)
    const w = await webRef(vp)
    const S = stage(vp)
    check(w.chatBefore > 60 && w.chatAfter < w.chatBefore * 0.8, `the web's letter scrim dims its chat button (${w.chatBefore.toFixed(0)} -> ${w.chatAfter.toFixed(0)})`)
    // R2-4: the letter body wraps like the web and the scrim covers the whole page. Boot the
    // hall first and use the house, as a visitor does: a direct ?room= load leaves the letters'
    // recorder without the boot's shared /api/me answer on this branch.
    await open(null, vp)
    const homeLine = await wait(/TM_HOME rect /, 30000)
    check(Boolean(homeLine), 'the hall boots and shows the house')
    const hr = (homeLine ?? '').split(' ').slice(-4).map(Number)
    if (hr.length === 4 && hr.every(Number.isFinite)) await press(S.x + hr[0] + hr[2] / 2, S.y + hr[1] + hr[3] / 2)
    await wait(/TM_DECOR idle enter=/, 30000)
    const letters = await wait(/TM_LETTERS waiting=/, 20000)
    check(Boolean(letters) && /waiting=1/.test(letters), `the owner's letter arrives (${letters ?? 'no TM_LETTERS'})`)
    if (!letters) console.log('     debug', { lastMe: state.lastMe, lastSlots: state.lastSlots, requests: state.requests.slice(-12), lines: lines.slice(-12).map((l) => l.t) })
    const mail = /enter=([-\d.]+),([-\d.]+) ([\d.]+),([\d.]+)/.exec(last(/TM_DECOR idle enter=/) ?? '')
    await press(S.x + 43, S.y + 39)
    const opened = await wait(/TM_LETTER open 0 /, 6000)
    check(Boolean(opened), 'the mailbox opens letter 0')
    const sheet = await wait(/TM_SHEET /, 4000)
    const fm = /body=([\d.]+)\/([\d.]+).*sizes=(\S+) paper=([\d.]+)/.exec(sheet ?? '')
    const gotLines = Number((fm?.[3] ?? '0,0').split(',')[1])
    check(Boolean(fm) && w.letter.open && gotLines === w.letter.bodyLines[1] && close(+fm[1], w.letter.bodyPx, 0.1),
      `the letter body wraps like the web (${gotLines} ~ ${w.letter.bodyLines?.[1]} lines, ${fm?.[1]} ~ ${w.letter.bodyPx} px, web sheet ${w.letter.sheet?.w}x${w.letter.sheet?.h} body ${w.letter.bodyW})`)
    check(Boolean(fm) && w.letter.open && close(+fm[4], w.letter.sheet.h, 4),
      `the letter paper is the web's height (${fm?.[4]} ~ ${w.letter.sheet?.h?.toFixed(1)} px)`)
    const after = await page.screenshot({ scale: 'css' })
    const chatRect = /button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(last(/TM_CHAT rect button/) ?? '')
    const cr = chatRect ? { x: S.x + +chatRect[1], y: S.y + +chatRect[2], w: +chatRect[3], h: +chatRect[4] } : null
    if (cr) {
      const dark = await mean(page, after, cr)
      // Open the letter again on a fresh idle page to measure the undimmed chat.
      await open('r-owner', vp); await wait(/TM_DECOR idle enter=/, 20000); await wait(/TM_CHAT rect button/, 8000)
      const before = await page.screenshot({ scale: 'css' })
      const light = await mean(page, before, cr)
      check(light > 30 && dark < light * 0.85, `the letter scrim dims the chat button (${light.toFixed(0)} -> ${dark.toFixed(0)})`)
    }
    const margin = await mean(page, after, { x: 0, y: 0, w: 8, h: 8 })
    check(vp !== 'd1080' || margin < 160, `the letter scrim dims the page surround (${margin.toFixed(0)})`)
    await page.screenshot({ path: join(out, `defold-letter-${vp}.png`), scale: 'css' })

    // R2-8: the idle broom is PersonalRoom.tsx's own button: the web's CSS gives it cursor:pointer and
    // it is the first element of the row (before Decorate and the mailbox), so it must be a focus stop.
    // NEW: museum.css .decor-chip.is-shop { margin-left:auto } puts Shop at the row's far right on a
    // computer; on a phone the row overflows and it stays in document order.
    await open('r-owner', vp)
    await wait(/TM_DECOR idle enter=/, 30000)
    // The first idle layout can be the boot's phone column; the desktop layout lands with the room
    // arrival, so read the controls only once both have settled.
    await page.waitForTimeout(3200)
    const broomRect = /^TM_BROOM idle ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(last(/^TM_BROOM idle /) ?? '')
    check(w.broom.cursor === 'pointer', `the web's broom is cursor: pointer (${w.broom.cursor})`)
    check(Boolean(broomRect), `the Defold broom reports its box (${broomRect ? broomRect.slice(1).join(' ') : 'none'})`)
    if (broomRect) {
      await page.mouse.move(S.x + +broomRect[1] + +broomRect[3] / 2, S.y + +broomRect[2] + +broomRect[4] / 2)
      await page.waitForTimeout(350)
      const cursor = await page.evaluate(() => document.getElementById('canvas')?.style.cursor)
      check(cursor === 'pointer', `the pointer over the broom is pointer, not grab (${cursor || 'auto'})`)
      // The focus list is PersonalRoom.tsx's row order: broom, then Decorate, then the mailbox. (A
      // synthetic Tab press is not delivered reliably to the HTML5 canvas on a direct ?room= load.)
      const focus = last(/^TM_DECOR focus /)
      check(focus === 'TM_DECOR focus broom,decorate,letters', `the broom is the idle row's first focus stop (${focus ?? 'none'})`)
    }
    const em2 = /enter=([-\d.]+),([-\d.]+) ([\d.]+),([\d.]+)/.exec(last(/TM_DECOR idle enter=/) ?? '')
    if (em2) await press(S.x + +em2[1] + +em2[3] / 2, S.y + +em2[2] + +em2[4] / 2)
    else check(false, 'the idle Decorate box is drawn')
    await wait(/TM_CHIPS /, 8000)
    const chipLine = last(/TM_CHIPS /) ?? ''
    const chips = Object.fromEntries([...chipLine.matchAll(/([a-z]+):([\d.]+),([\d.]+)/g)].map((m) => [m[1], { cx: +m[2], w: +m[3] }]))
    const pad = vp === 'd1080' ? 12 : 8
    const rowW = S.w - 2 * pad
    const tabIds = ['all', 'furniture', 'wall', 'small', 'fish', 'walls', 'room', 'shop']
    let chipBad = []
    for (const id of ['room', 'shop']) {
      const wt = w.drawer.tabs[tabIds.indexOf(id)]
      if (!wt || !w.drawer.row) { chipBad.push(`${id}:no web tab`); continue }
      const expected = pad + ((wt.x + wt.w / 2 - w.drawer.row.x) / w.drawer.row.w) * rowW
      if (!chips[id] || Math.abs(chips[id].cx - expected) > 10) chipBad.push(`${id}:${chips[id]?.cx?.toFixed(0)}~${expected.toFixed(0)}`)
    }
    check(Boolean(w.drawer.row) && chips.room && chips.shop && chipBad.length === 0,
      `the drawer's In room/Shop tabs sit where the web's do (${chipBad.length ? chipBad.join(' ') : `In room ${chips.room?.cx.toFixed(0)}, Shop ${chips.shop?.cx.toFixed(0)}`}; screen ${last(/TM_DECOR screen /)})`)
    const shopRight = chips.shop ? chips.shop.cx + chips.shop.w / 2 : NaN
    if (vp === 'd1080') check(Math.abs(shopRight - (S.w - pad)) <= 2, `the computer drawer puts Shop at the far right (${shopRight.toFixed(1)} ~ ${(S.w - pad).toFixed(1)})`)
    else check(shopRight > S.w - 1 && chips.shop && chips.room && chips.shop.cx > chips.room.cx, `the phone drawer keeps Shop after In room as the web's overflow row does (${shopRight.toFixed(0)} > ${S.w})`)

    // R2-16: the private card's title and copy wrap like the web. This is the test-hook path: a
    // release build opened at the room address is the hall (checked at the end), and the labs load
    // rooms directly. A clicked private room reaches the same API 404 -> "private" card.
    await open('r-private', vp, { member: null })
    const pf = await wait(/TM_FAILED private/, 30000)
    const pm = /title=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) body=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) card=([-\d.]+) rect=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+) lines=(\d+),(\d+)/.exec(pf ?? '')
    const dLines = pm ? { title: +pm[14], copy: +pm[15] } : null
    check(Boolean(pm) && dLines.title === w.private.titleLines && dLines.copy === w.private.copyLines,
      `the private card wraps like the web (${dLines?.title}~${w.private.titleLines} title, ${dLines?.copy}~${w.private.copyLines} copy)`)
    check(Boolean(pm) && close(+pm[10] + +pm[12] / 2, w.private.card.x + w.private.card.w / 2 - S.x, 2), 'the private card is centred on the web card')
    check(Boolean(pm) && close(+pm[13], w.private.card.h, 2), `the private card is the web's height (${pm?.[13]} ~ ${w.private.card.h.toFixed(1)} px)`)
    check(Boolean(pm) && close(+pm[11], w.private.card.y - S.y, 2), `the private card starts where the web's does (${pm?.[11]} ~ ${(w.private.card.y - S.y).toFixed(1)})`)
    check(Boolean(pm) && close(+pm[2], w.private.title.y - S.y, 2), `the private title starts where the web's does (${pm?.[2]} ~ ${(w.private.title.y - S.y).toFixed(1)})`)
    check(Boolean(pm) && close(+pm[6], w.private.copy.y - S.y, 2), `the private body starts where the web's does (${pm?.[6]} ~ ${(w.private.copy.y - S.y).toFixed(1)})`)
    // A direct room load swaps in behind the boot curtain (main/gui/curtain.gui_script), which
    // opens over 1.15 s once rooms.script reports the proxy loaded. Screenshot after it: the failure
    // card is under it, so a 400 ms shot photographed the red drapes (it read as a blank/tan page).
    await page.waitForTimeout(2200)
    await page.screenshot({ path: join(out, `defold-private-${vp}.png`), scale: 'css' })
    // R2-16: the probes report the web's CSS boxes; the drawn glyphs need their own check. The title's
    // dark ink (#6d402e) must end above the body's first lighter row (#9a7361): the bundled title face
    // puts its ascent above PIVOT_N, and without the half-leading correction its second line ran into
    // the copy at every size.
    if (pm) {
      const img = await shot(join(out, `defold-private-${vp}.png`))
      const x0 = Math.round(+pm[1] - +pm[3] / 2), x1 = Math.round(+pm[1] + +pm[3] / 2)
      const y0 = Math.round(+pm[2]), y1 = Math.round(+pm[6] + +pm[8])
      // Count whole rows: a single anti-aliased title pixel can sit in the body's colour range, but
      // a body line is several rows of several glyph pixels.
      let titleBottom = -1, bodyTop = Infinity
      const bodyRows = []
      for (let y = y0; y < y1; y++) {
        let title = 0, body = 0
        for (let x = x0; x < x1; x++) {
          const [r, g, b] = rgbAt(img, x, y)
          if (r < 125 && g < 90 && b < 78) title++
          else if (r > 135 && r < 180 && g > 95 && g < 140 && b > 75 && b < 125) body++
        }
        if (title >= 3) titleBottom = y
        bodyRows.push(body)
      }
      // The body line starts after the title's last dark row; require a few clear rows between them.
      for (let i = Math.max(0, titleBottom - y0 + 3); i < bodyRows.length; i++) if (bodyRows[i] >= 5) { bodyTop = y0 + i; break }
      check(titleBottom >= 0 && bodyTop < Infinity && bodyTop - titleBottom >= 3,
        `the private card's title clears its body (${titleBottom} -> ${bodyTop}, ${bodyTop - titleBottom} px)`)
    }

    // A 500: the centred error card (the web's page is server-rendered, so not comparable).
    state.bootstrapFail = true
    await open('r-owner', vp)
    check(Boolean(await wait(/TM_FAILED error/, 30000)), 'a 500 shows the centred error card')
    await page.screenshot({ path: join(out, `defold-error-${vp}.png`), scale: 'css' })
    state.bootstrapFail = false

    // R2-19: a failed Decorate open says so within the web's 0.8 s.
    state.decorFail = true
    await open('r-owner', vp)
    await wait(/TM_DECOR idle enter=/, 30000)
    // The first idle layout can be the boot's phone column, and the room's 2.6 s arrival still
    // covers the controls; let both settle before reading the button.
    await page.waitForTimeout(3200)
    // The same message the Decorate button posts. Press its drawn box (the console's Tab focus is not
    // on the canvas on a direct ?room= load, and a synthetic click misses this GUI).
    const em3 = /enter=([-\d.]+),([-\d.]+) ([\d.]+),([\d.]+)/.exec(last(/TM_DECOR idle enter=/) ?? '')
    const gets = state.roomGets || 0
    const t0 = Date.now()
    if (em3) await press(S.x + +em3[1] + +em3[3] / 2, S.y + +em3[2] + +em3[4] / 2)
    else check(false, 'the idle Decorate box is drawn for the failed-open check')
    const toast = await wait(/TM_TOAST Your room could not be opened for decorating just now\./, 12000)
    const toastAt = [...lines].reverse().find((l) => /TM_TOAST Your room could not be opened for decorating just now\./.test(l.t))
    const attempts = (state.roomGets || 0) - gets
    check(Boolean(toast) && toastAt && toastAt.at - t0 < 800 && attempts === 1,
      `a failed Decorate open is one fetch and says so at once (${toastAt ? toastAt.at - t0 : 'no toast'} ms, ${attempts} request${attempts === 1 ? '' : 's'})`)
    await page.screenshot({ path: join(out, `defold-toast-${vp}.png`), scale: 'css' })
    // museum.css .decor-toast.is-error { animation: none }: the web still shows this at 10 s. The
    // failed Decorate notice must not disappear on the 2.6 s non-error timer (R2-19).
    await page.waitForTimeout(9500)
    const gone = toastAt ? [...lines].some((l) => l.t === 'TM_TOAST gone' && l.at > toastAt.at) : false
    check(Boolean(toast) && !gone, `the failed Decorate notice is still up at 10 s (${gone ? 'gone after the 2.6 s timer' : 'still shown'})`)
    await page.screenshot({ path: join(out, `defold-toast-10s-${vp}.png`), scale: 'css' })
    state.decorFail = false
  }
  await releaseDirectRoom()
} finally {
  if (page) await page.context().close().catch(() => {})
  await browser.close()
  server.close()
}
console.log(failed ? `\n${failed} failed` : '\nok')
process.exit(failed ? 1 : 0)
