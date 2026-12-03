// The painting viewer, the computer (Sketch Guess / Color Recall) and the guest board at every window
// size, web and Defold side by side: every control is clicked at its centre, at all four edges 3 px in,
// and 10 px outside with real mouse (DPR 1) or touch (phones); open and close are captured as 100 ms
// frame bursts. Also checks the web's desktop column/backdrop and the guest board's note fields.
// Usage: node scripts/lab-views.mjs [bundle-dir] [out-dir]
// Web is the owner's dev server on http://localhost:3000 (never restarted here).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, open, WEB } from '/home/shan/tiny-museum/apps/visitor-defold/out/parity-fix-2/verify/lib.mjs'
import sharp from 'sharp'

// The verify helper's media route rejects when a context/page goes away with a piece still in flight;
// that aborted prefetch is not a check failure (the image checks still wait for a real request).
let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed/.test(String(e && e.message || e))) return
  console.error(e)
  fatal = true
})

const APP = process.cwd()
const bundle = process.argv[2] ?? join(APP, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(APP, 'out/parity-fix-2/V')
mkdirSync(out, { recursive: true })
const SIZES = (process.env.SIZES || 'd1080,se,ph').split(',')
const SECTIONS = (process.env.SECTIONS || 'viewer,computer,guestboard').split(',')
const PAINTING = { x: 11.8908, y: 2.326, slug: 'test-artist', id: '3a6206aa-a476-442b-a4f4-815d2796bab9', title: "Totoro's Starry Night" }
const COMPUTER = { x: 57.685, y: 0.936 }
const BOARD = { x: 56.736, y: 1.93 }
const WIDE = { x: 16.2604, y: 1.9736, id: '0df110f9-dd63-4d8c-80e3-c3c23e84df84', title: "Mononoke's Meadow" }
const GLYPH = { x: 64.677, y: 2.326, id: 'd4041c23-9ba6-4954-8e0d-4187a2c38109', title: 'Garden Symphony' }

const NOTES = { notes: [
  ['Ana', 'Loved the pond room!', 'pink'], ['Momo', 'So cozy here, thank you for making this.', 'green'],
  ['Lu', 'Hi from Lisbon :)', 'pink'], ['Kit', 'The cafe cat is my favourite. I come back every day just to say hello to it and the frogs.', 'green'],
  ['Bea', 'wow', 'pink'], ['Jun', 'Beautiful paintings, especially the meadow one with the wolves.', 'green'],
  ['Ola', 'Leaving a little note for whoever reads this next: have a lovely day!', 'pink'],
  ['Pip', 'more fish please', 'green'], ['Rae', 'This made my evening.', 'pink'], ['Sol', 'Tiny museum, big heart.', 'green'],
  ['Tam', 'See you next time!', 'pink'],
].map(([name, message, color], i) => ({ id: `n${i + 1}`, name, message, color, createdAt: '2026-11-01T10:00:00.000Z' })), nextCursor: null }

let passed = true
const failed = []
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; if (!ok) failed.push(line); return ok }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseHits(text) {
  const hits = {}
  for (const part of String(text || '').split(' ')) {
    const i = part.lastIndexOf(':')
    if (i <= 0) continue
    const v = part.slice(i + 1).split(',').map(Number)
    if (v.length === 4 && v.every(Number.isFinite)) hits[part.slice(0, i)] = { x: v[0], y: v[1], w: v[2], h: v[3] }
  }
  return hits
}
const lastLine = (P, re) => [...P.lines].reverse().find((l) => re.test(l[1]))?.[1]
const linesSince = (P, n) => P.lines.slice(n).map((l) => l[1])

async function until(fn, ms = 6000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(80) }
  return false
}

async function tapPoint(P, x, y, hold = 70, forceMouse = false) {
  if (P.vp === 'd1080' || forceMouse) {
    await P.page.mouse.move(x, y); await P.page.mouse.down(); await sleep(hold); await P.page.mouse.up()
  } else {
    // A real held touch (playwright's touchscreen.tap is a 0 ms down/up, which the engine drops).
    if (!Number.isFinite(x) || !Number.isFinite(y)) { console.log('BAD TAP', P.vp, P.side, x, y); return }
    try {
      P.cdp ??= await P.ctx.newCDPSession(P.page)
      await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await sleep(hold)
      await P.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } catch (e) {
      console.log('TOUCH FALLBACK', P.vp, P.side, e.message)
      await P.page.mouse.move(x, y); await P.page.mouse.down(); await sleep(hold); await P.page.mouse.up()
    }
  }
  await sleep(220)
}

async function camera(P) {
  if (P.side === 'defold') return P.cam
  return (await P.page.evaluate(() => window.__tmPerf?.snapshot().cameraX)) ?? 0
}
async function tapWorld(P, p) {
  const c = await camera(P)
  const s = P.toScreen(p.x, p.y, c)
  await tapPoint(P, s.x, s.y)
}
async function nav(P, x) {
  if (P.side !== 'defold') return P.goto(x)
  const steps = x > 45 ? [10, 20, 30, 40, 50, x] : [x]
  for (const sx of steps) { await P.page.evaluate((v) => { window.__tmHook = 'goto:' + v }, sx); await sleep(2500) }
  // The hook can clamp beyond what is streamed; finish the walk on the keys against the reported camera.
  await sleep(1200)
  for (let i = 0; i < 8 && Math.abs(P.cam - x) > 0.6; i++) {
    const d = x - P.cam, k = d > 0 ? 'ArrowRight' : 'ArrowLeft'
    await P.page.keyboard.down(k)
    await sleep(Math.min(1800, Math.max(250, Math.abs(d) / 3.2 * 1000)))
    await P.page.keyboard.up(k); await sleep(1200)
  }
  return P.cam
}

async function webRects(P, sels) {
  return P.page.evaluate((sels) => {
    const out = {}
    for (const [k, sel] of Object.entries(sels)) {
      const e = document.querySelector(sel)
      if (e) { const r = e.getBoundingClientRect(); out[k] = { x: r.x, y: r.y, w: r.width, h: r.height } }
    }
    return out
  }, sels)
}
// Web DOM rects are already page px; the Defold probes are canvas-relative.
const pageRect = (P, r) => P.side === 'web' ? { ...r } : { x: P.rect.x + r.x, y: P.rect.y + r.y, w: r.w, h: r.h }

// Web views are read from the page's own DOM; Defold from the probes it logs.
async function state(P) {
  if (P.side === 'web') return P.page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const gb = q('.sticky-note-field') ? 'compose' : q('.guestboard-carousel') ? 'read' : q('.guestboard-heading') ? 'board' : null
    const card = q('.sketchbook')
    const computer = !q('.sketch-guess') ? 'closed' : card?.classList.contains('gamedesktop') ? 'desktop' : q('.colorrecall-grid,.colorrecall-intro,.colorrecall-heading') ? 'color' : 'sketch'
    return { viewer: !!q('.wt'), title: q('.wt-title')?.textContent ?? '', computer, guestboard: q('.guestboard') ? (gb ?? 'board') : 'closed',
      opened: (window.__opened || []).slice(), fields: !!q('#tm-gb-message') }
  })
  const line = (re) => lastLine(P, re)
  const viewer = line(/^TM_VIEWER (show|anim close done)/)
  const mg = line(/^TM_MINIGAME (desktop|color|sketch|close)/)
  const gb = line(/^TM_GB screen (board|compose|read)/)
  return {
    viewer: viewer && !/close/.test(viewer) ? true : false,
    title: line(/^TM_VIEWER announce /)?.replace('TM_VIEWER announce ', '') ?? '',
    computer: mg ? (/desktop/.test(mg) ? 'desktop' : /color/.test(mg) ? 'color' : /sketch/.test(mg) ? 'sketch' : 'closed') : 'closed',
    guestboard: gb ? (/(board|open)$/.test(gb) ? 'board' : /compose/.test(gb) ? 'compose' : /read/.test(gb) ? 'read' : 'closed') : 'closed',
    opened: [], fields: P.lines.some((l) => /TM_GB compose/.test(l[1])),
  }
}

// Points: centre, the four edges 3 px in, and the four sides 10 px out (kept inside the window).
function points(r, vp) {
  if (!r) return []
  const W = vp === 'd1080' ? 1920 : vp === 'se' ? 375 : 390
  const H = vp === 'd1080' ? 1080 : vp === 'se' ? 667 : 844
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2
  const pts = [{ name: 'centre', x: cx, y: cy, inside: true },
    { name: 'left', x: r.x + 3, y: cy, inside: true }, { name: 'right', x: r.x + r.w - 3, y: cy, inside: true },
    { name: 'top', x: cx, y: r.y + 3, inside: true }, { name: 'bottom', x: cx, y: r.y + r.h - 3, inside: true }]
  const sides = [
    ['out-left', r.x - 10, cy], ['out-right', r.x + r.w + 10, cy],
    ['out-top', cx, r.y - 10], ['out-bottom', cx, r.y + r.h + 10],
  ]
  for (const [name, x, y] of sides) pts.push({ name, x, y, inside: false })
  return pts.filter((p) => p.x > 1 && p.y > 1 && p.x < W - 1 && p.y < H - 1)
}

async function shot(P, name) {
  await P.page.screenshot({ path: join(out, `${name}-${P.vp}-${P.side}.png`) })
}
// NEW 3: nothing white is drawn at the canvas's top-left corner, under the viewer's close X. The close
// starts at 9 CSS px, so sample 2..7 px in; the page's cream surround is outside the canvas.
async function whiteCorner(P, name) {
  const file = join(out, `${name}-${P.vp}-${P.side}.png`)
  const dpr = P.vp === 'se' ? 2 : P.vp === 'ph' ? 3 : 1
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  for (let y = 2; y < 7; y++) {
    for (let x = 2; x < 7; x++) {
      const px = Math.round((P.rect.x + x) * dpr), py = Math.round((P.rect.y + y) * dpr)
      const i = (py * info.width + px) * info.channels
      if (data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245) return true
    }
  }
  return false
}
async function burst(P, name, n = 6) {
  const files = []
  const t0 = Date.now()
  for (let i = 0; i < n; i++) {
    const file = join(out, `${name}-${P.vp}-${P.side}-${i}.png`)
    await P.page.screenshot({ path: file })
    files.push({ file, ms: Date.now() - t0 })
    await sleep(60)
  }
  return files
}
async function meanDiff(a, b) {
  const [x, y] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })])
  let sum = 0
  for (let i = 0; i < x.data.length; i++) sum += Math.abs(x.data[i] - y.data[i])
  return sum / x.data.length
}
const sidePair = async (name, vp) => {
  const a = join(out, `${name}-${vp}-web.png`), b = join(out, `${name}-${vp}-defold.png`)
  try {
    const [x, y] = await Promise.all([sharp(a).metadata(), sharp(b).metadata()])
    await sharp({ create: { width: x.width + y.width + 4, height: Math.max(x.height, y.height), channels: 3, background: '#111' } })
      .composite([{ input: a, left: 0, top: 0 }, { input: b, left: x.width + 4, top: 0 }]).png().toFile(join(out, `side-${name}-${vp}.png`))
  } catch { /* a side may be missing for an optional shot */ }
}

// The dev member sessions the replay harness uses (scripts/replay/lib-a3.mjs), local :3000 only.
const MEMBERS = JSON.parse(readFileSync('/home/shan/tiny-museum/apps/visitor-defold/out/parity-audit-2/room/members3.json', 'utf8'))

// A cream toast pill in the top strip (CSS px), as the screenshot shows it; the viewer's title is
// below this strip. Returns the count of cream pixels, so 0 means no visible toast.
async function toastPixels(file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const scale = info.width / 390
  let n = 0
  for (let y = Math.round(10 * scale); y < Math.round(60 * scale); y++) {
    for (let x = Math.round(60 * scale); x < Math.round(330 * scale); x++) {
      const i = (y * info.width + x) * info.channels
      if (data[i] > 235 && data[i + 1] > 205 && data[i + 2] > 170) n++
    }
  }
  return n
}

const WEB_LINES = {}
// The web's frame art is an <img> whose complete/naturalWidth says the painting is on screen; Defold
// logs TM_VIEWER image when its texture is created and the frame is enabled.
async function frameReady(P, from = 0) {
  if (P.side === 'web') return P.page.evaluate(() => {
    const e = document.querySelector('.wt-frame-art')
    return !!e && e.complete && e.naturalWidth > 0
  })
  return P.lines.slice(from).some((l) => /^TM_VIEWER image \S+ \d+x\d+ \d+ms/.test(l[1]))
}
async function imageFor(P, id, from = 0, title = '') {
  if (P.side === 'web') return P.page.evaluate((title) => {
    const t = document.querySelector('.wt-title')?.textContent || ''
    const el = document.querySelector('.wt-artwork')
    if (!t.includes(title) || !el) return false
    const m = getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/)
    if (!m) return false
    const im = (window.__tmArt = window.__tmArt || new Image())
    if (im.src !== m[1]) im.src = m[1]
    return im.complete && im.naturalWidth > 0
  }, title)
  return P.lines.slice(from).some((l) => l[1].startsWith('TM_VIEWER image ' + id + ' '))
}
async function titleLines(P) {
  if (P.side === 'web') return P.page.evaluate(() => {
    const t = document.querySelector('.wt-title'); if (!t) return 0
    const r = document.createRange(); r.selectNodeContents(t)
    return r.getClientRects().length
  })
  return Number((lastLine(P, /^TM_VIEWER title lines=\d+/) || '').match(/lines=(\d+)/)?.[1] || 0)
}
// One page per side and size, driven through the three screens.
async function run(browser, vp, side) {
  const newPage = async () => {
    const posts = []
    const P = await open(browser, side, vp, { bundle: side === 'defold' ? bundle : undefined, settle: side === 'defold' ? 15000 : 9000 })
    P.vp = vp; P.popups = []; P.webOpened = []; P.posts = posts
    await P.page.bringToFront()
    await P.page.evaluate(() => { const c = document.querySelector('#canvas, canvas'); if (c) c.focus() })
    if (side === 'web') await P.page.evaluate(() => {
      document.addEventListener('click', (e) => {
        const a = e.target?.closest?.('a[href]')
        if (!a) return
        e.preventDefault(); (window.__opened = window.__opened || []).push(a.href)
      }, true)
    })
    P.ctx.on('page', async (pp) => { P.popups.push(pp.url()); await pp.close().catch(() => {}) })
    if (side === 'web') {
      await P.ctx.route(/inspiratiq\.art|buymeacoffee\.com/, (route) => {
        P.webOpened.push(route.request().url())
        return route.abort()
      })
    }
    await P.ctx.route('**/api/guestboard*', async (route) => {
      if (route.request().method() === 'POST') {
        posts.push(route.request().postData() || '')
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ note: { id: 'new', name: 'Lab', message: 'Hello from the lab', color: 'pink' } }) })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTES) })
    })
    return P
  }
  let P = await newPage()
  const closeCtx = async () => {
    await P.page.waitForTimeout(400)
    // Stop the page's loops without disposing the context (the verify helper's media route rejects on
    // context close while a request is in flight). The page itself is left for process exit.
    await P.page.goto('about:blank').catch(() => {})
  }
  const openViewer = async () => {
    const st = await state(P)
    if (st.viewer) return
    await nav(P, PAINTING.x)
    const from = P.lines.length
    const checkTiming = P.checkTiming
    P.checkTiming = checkTiming
    const t0 = Date.now()
    await tapWorld(P, PAINTING)
    if (!(await until(async () => (await state(P)).viewer, 5000))) {
      await sleep(1200)
      await tapWorld(P, PAINTING)
      await until(async () => (await state(P)).viewer, 6000)
    }
    await until(() => lastLine(P, /^TM_VIEWER hits /), 5000)
    if (side === 'web') await until(async () => !!(await P.page.$('.wt-plaque')), 10000)
    await sleep(700)
    // The wall may still be loading (or a link-less piece opened): step to a piece with Shop print.
    for (let i = 0; i < 5; i++) {
      const r = await (side === 'web'
        ? webRects(P, { shop: '.wt-shop' })
        : Promise.resolve(parseHits(lastLine(P, /^TM_VIEWER hits /)?.split(' ').slice(5).join(' '))))
      if (r.shop) break
      await P.page.keyboard.down('ArrowRight'); await sleep(60); await P.page.keyboard.up('ArrowRight')
      await sleep(700)
    }
    if (P.needImage || checkTiming) {
      await until(() => imageFor(P, PAINTING.id, from, PAINTING.title), 16000)
      if (checkTiming) {
        const img = side === 'defold' ? [...P.lines].reverse().find((l) => l[1].startsWith('TM_VIEWER image ' + PAINTING.id + ' '))?.[1] : null
        const ms = side === 'defold' ? Number(img?.match(/(\d+)ms/)?.[1] ?? 99999) : Date.now() - t0
        check(Boolean(await imageFor(P, PAINTING.id, from, PAINTING.title)), `${vp} ${side} viewer painting visible (yes)`)
        if (side === 'defold') check(ms <= 3000, `${vp} ${side} painting visible in ${ms}ms (<=3000)`)
        const lines = await titleLines(P)
        if (side === 'web') WEB_LINES[vp] = lines
        else {
          check(lines === WEB_LINES[vp], `${vp} ${side} title lines ${lines} = web ${WEB_LINES[vp]}`)
          if (WEB_LINES[vp] === 2) check(lines === 2, `${vp} ${side} title has the web's 2 lines`)
        }
      }
      P.checkTiming = false
      P.needImage = false
      await sleep(2200) // let the art-stamp toast (not this dialog) clear, so both sides are settled
    }
  }
  const viewerRects = async () => {
    if (side === 'web') return webRects(P, { close: '.wt-icon', prev: '.wt-nav.prev', next: '.wt-nav.next', shop: '.wt-shop', wallpaper: '.wt-wallpaper' })
    return parseHits(lastLine(P, /^TM_VIEWER hits /)?.split(' ').slice(5).join(' '))
  }
  const reopenViewer = async () => {
    if (side === 'web') { if (await P.page.$('.wt')) { await P.page.keyboard.press('Escape'); await until(async () => !(await P.page.$('.wt')), 4000); await sleep(300) } }
    else if ((await state(P)).viewer) { await P.page.keyboard.press('Escape'); await until(async () => !(await state(P)).viewer, 4000); await sleep(300) }
    await openViewer()
  }

  // ---- the painting viewer ----
  P.checkTiming = true
  P.needImage = true
  await openViewer()
  const vr = await viewerRects()
  if (!vr.close) console.log('DEBUG', vp, side, 'viewer hits not parsed', lastLine(P, /^TM_VIEWER hits /))
  await shot(P, 'viewer')
  const expectedShop = /inspiratiq\.art\/product/
  const expectedWall = /buymeacoffee\.com/
  for (const [name, urlRe] of [['shop', expectedShop], ['wallpaper', expectedWall]]) {
    const r = vr[name]; if (!r) { check(false, `${vp} ${side} viewer ${name} exists`); continue }
    for (const pn of points(pageRect(P, r), vp).map((q) => q.name)) {
      const cur = (await viewerRects())[name]
      if (!cur) continue
      const p = points(pageRect(P, cur), vp).find((q) => q.name === pn)
      if (!p) { check(false, `${vp} ${side} viewer ${name} ${pn} point is on screen`); continue }
      await sleep(250)
      await P.page.evaluate(() => { window.__opened = [] })
      await tapPoint(P, p.x, p.y, 70, true)
      await sleep(500)
      let opened = await P.page.evaluate(() => window.__opened || [])
      if (p.inside && !opened.some((u) => urlRe.test(u))) {
        await tapPoint(P, p.x, p.y, 70, true); await sleep(500)
        opened = await P.page.evaluate(() => window.__opened || [])
      }
      const hit = opened.some((u) => urlRe.test(u))
      check(p.inside ? hit : !hit, `${vp} ${side} viewer ${name} ${p.name} ${p.inside ? 'opens' : 'misses'}`)
      if (side !== 'web') await P.page.evaluate(() => { window.__opened = [] })
    }
    await P.page.evaluate(() => { window.__opened = [] })
  }
  // prev / next / close: each inside click changes the piece or closes; outside does nothing.
  for (const name of ['prev', 'next']) {
    const r = vr[name]; if (!r) continue
    for (const pn of points(pageRect(P, r), vp).map((q) => q.name)) {
      const cur = (await viewerRects())[name]
      if (!cur) continue
      const p = points(pageRect(P, cur), vp).find((q) => q.name === pn)
      if (!p) { check(false, `${vp} ${side} viewer ${name} ${pn} point is on screen`); continue }
      const before = P.lines.length
      const beforeTitle = (await state(P)).title
      await tapPoint(P, p.x, p.y, 70, !p.inside)
      await sleep(500)
      const hit = side === 'web'
        ? (await P.page.evaluate(() => document.querySelector('.wt-title')?.textContent)) !== beforeTitle
        : linesSince(P, before).some((l) => /^TM_VIEWER show /.test(l))
      check(p.inside ? hit : !hit, `${vp} ${side} viewer ${name} ${p.name} ${p.inside ? 'steps' : 'misses'}`)
    }
  }
  if (vr.close) {
    const r = vr.close
    for (const pn of points(pageRect(P, r), vp).map((q) => q.name)) {
      await reopenViewer()
      const cur = (await viewerRects()).close
      if (!cur) continue
      const p = points(pageRect(P, cur), vp).find((q) => q.name === pn)
      if (!p) { check(false, `${vp} ${side} viewer close ${pn} point is on screen`); continue }
      await tapPoint(P, p.x, p.y, 70, !p.inside)
      await until(async () => !(await state(P)).viewer, 2500)
      const closed = !(await state(P)).viewer
      check(p.inside ? closed : !closed, `${vp} ${side} viewer close ${p.name} ${p.inside ? 'closes' : 'misses'}`)
    }
  }
  // A second tap during the close fade must stay with the fading viewer: it must not reach the hall
  // (which logs TM_TAP for every tap it receives).
  if (side === 'defold') {
    await reopenViewer()
    const zero = (await viewerRects()).close
    if (zero) {
      const zr = pageRect(P, zero)
      await P.page.mouse.move(zr.x + zr.w / 2, zr.y + zr.h / 2)
      await P.page.mouse.down(); await P.page.mouse.up()
      await sleep(800)
      check(!(await state(P)).viewer, `${vp} ${side} a zero-hold close tap closes the viewer`)
    }
    // Three back-to-back pairs: the failure is intermittent under load, and one pass could be luck.
    let fadeOk = true, fadeDetail = '3/3'
    for (let k = 0; k < 3 && fadeOk; k++) {
      await reopenViewer()
      const cur = (await viewerRects()).close
      if (!cur) { fadeOk = false; fadeDetail = 'no close rect'; break }
      const cr = pageRect(P, cur)
      const before = P.lines.length
      // Two real mouse taps back to back: the close press and the second press are queued for the
      // same input frame (or adjacent frames), so the viewer is still fading when the second lands.
      const closeAt = { x: cr.x + cr.w / 2, y: cr.y + cr.h / 2 }
      const againAt = { x: P.rect.x + P.rect.w / 2, y: P.rect.y + P.rect.h * 0.6 }
      await P.page.mouse.move(closeAt.x, closeAt.y); await P.page.mouse.down(); await P.page.mouse.up()
      await P.page.mouse.move(againAt.x, againAt.y); await P.page.mouse.down(); await P.page.mouse.up()
      await sleep(800)
      const closed = !(await state(P)).viewer
      const taps = linesSince(P, before).filter((l) => /^TM_TAP/.test(l))
      if (!closed || taps.length) {
        fadeOk = false
        const input = linesSince(P, before).filter((l) => /^TM_VIEWER (in|close|anim close)/.test(l)).join(' | ')
        fadeDetail = `try ${k + 1}: closed=${closed} TM_TAP ${taps.length} (${taps.join(' | ') || 'none'}) input ${input || 'none'}`
      }
    }
    check(fadeOk, `${vp} ${side} a second tap during the viewer close fade stays off the hall (${fadeDetail})`)
  }
  // Opening and closing motion, as a burst. The wall is cached now, so the piece shows at once; the
  // burst starts on the tap itself, before the 0.4 s spring has finished.
  await P.page.keyboard.press('Escape')
  await until(async () => !(await state(P)).viewer, 3000)
  await sleep(400)
  // The hall first: screenshot capture can outlast the 0.4 s spring under load, so the check compares
  // the settled viewer with the hall it replaced rather than two burst frames that may both be settled.
  const hallFile = join(out, `burst-viewer-hall-${vp}-${side}.png`)
  await P.page.screenshot({ path: hallFile })
  await tapWorld(P, PAINTING)
  const openBurst = await burst(P, 'burst-viewer-open')
  const openedBurst = Boolean((await state(P)).viewer)
  await P.page.keyboard.press('Escape')
  const closeBurst = await burst(P, 'burst-viewer-close')
  check(openedBurst, `${vp} ${side} the viewer opened for the open burst`)
  if (side === 'defold') {
    const o = lastLine(P, /^TM_VIEWER anim open done /)
    const d = lastLine(P, /^TM_VIEWER anim close done /)
    check(Boolean(o), `${vp} ${side} viewer open animates (${o ?? 'no open-done'})`)
    check(Boolean(d), `${vp} ${side} viewer close animates (${d ?? 'no close-done'})`)
  } else {
    check(openBurst.length > 2, `${vp} ${side} viewer open burst captured`)
  }
  if (openBurst.length > 1) {
    const diff = await meanDiff(hallFile, openBurst[openBurst.length - 1].file)
    check(diff > 0.01, `${vp} ${side} viewer open paints over the hall (diff ${diff.toFixed(2)})`)
    const first = await meanDiff(openBurst[0].file, openBurst[openBurst.length - 1].file)
    check(first > 0.01, `${vp} ${side} viewer open paints a different first frame (diff ${first.toFixed(2)})`)
  }
  await until(async () => !(await state(P)).viewer, 3000)
  // Stills of the wide (rope) and glyph pieces, in the same loaded state on both sides.
  for (const [name, p] of [['viewer-wide', WIDE], ['viewer-glyph', GLYPH]]) {
    await P.page.keyboard.down('Escape'); await sleep(80); await P.page.keyboard.up('Escape')
    await until(async () => !(await state(P)).viewer, 4000)
    await nav(P, p.x)
    const from = P.lines.length
    await tapWorld(P, p)
    const ok = await until(() => imageFor(P, p.id, from, p.title), 16000)
    check(ok, `${vp} ${side} ${name} painting visible`)
    await sleep(2200)
    await shot(P, name)
    if (P.side === 'defold') {
      check(!(await whiteCorner(P, name)), `${vp} ${side} ${name}: no white placeholder at the close corner`)
      if (name === 'viewer-wide') {
        const b = lastLine(P, /^TM_VIEWER body /)
        check(/more=false/.test(b || ''), `${vp} ${side} ${name}: the plaque text fits, no more arrow`, b ?? 'no body line')
      }
    } else if (name === 'viewer-wide') {
      const more = await P.page.evaluate(() => !!document.querySelector('.wt-plaque-more'))
      check(!more, `${vp} ${side} ${name}: the plaque text fits, no more arrow`)
    }
  }

  // ---- H2-41: a member's art stamp toast, over the viewer and after it closes ----
  // The report's member case is the 390x844 phone; this is a diagnostic for an observation that did
  // not reproduce, so it runs there and not at the other two sizes (where a slow wall would expire the
  // 1.6 s toast before the viewer opens, which is timing, not a game difference).
  if (SECTIONS.includes('viewer') && vp === 'ph') {
    const previous = P
    P = await open(browser, side, vp, { bundle: side === 'defold' ? bundle : undefined, settle: side === 'defold' ? 15000 : 9000 })
    P.vp = vp
    await P.page.bringToFront()
    await P.page.evaluate(() => { const c = document.querySelector('#canvas, canvas'); if (c) c.focus() })
    const m = MEMBERS[side], id = JSON.parse(m.body).id
    const claims = []
    await P.ctx.route('**/api/wallet/claim', async (route) => {
      const body = route.request().postData() || ''
      claims.push(body)
      // A carry batch is not the toast path: answer it, and answer the single claim the way the
      // server's earn reply looks. The dev member session still does the signing in.
      const batch = /"batch"\s*:/.test(body)
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify(batch ? { balance: 55, granted: 5 } : { granted: 5, balance: 55, capped: false, already: false }) })
    })
    await P.ctx.addCookies([{ name: 'tm_member', value: m.cookie, domain: 'localhost', path: '/' }])
    await P.page.evaluate((id) => { try { localStorage.setItem('tm_member', id) } catch { /* private mode */ } }, id)
    P.lines.length = 0
    await P.page.goto(side === 'web' ? WEB + '/museum' : WEB + '/__defold/?tm=1', { waitUntil: 'domcontentloaded', timeout: 120000 })
    await sleep(side === 'defold' ? 15000 : 9000)
    if (side === 'defold') await until(() => linesSince(P, 0).some((l) => /^TM_WALLET member /.test(l)), 12000)
    // Open at once (no settle sleep): the earn and its 1.6 s toast start on this tap, and H2-41 is
    // about the toast being there when the viewer closes, not only after it has already expired.
    await nav(P, PAINTING.x)
    await tapWorld(P, PAINTING)
    const openedMember = await until(async () => (await state(P)).viewer, 8000)
    check(openedMember, `${vp} ${side} the member's viewer opened on the painting`)
    const single = () => claims.filter((b) => !/"batch"\s*:/.test(b))
    check(await until(() => single().length > 0, 6000), `${vp} ${side} the member's art claim reaches the wallet (${claims[0] ?? 'none'})`)
    check(single().some((b) => /"source"\s*:\s*"art"/.test(b)), `${vp} ${side} the claim is for the artwork (${single()[0] ?? 'none'})`)
    const webToast = () => P.page.evaluate(() => {
      const status = [...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(' ')
      return { status, toasts: document.querySelectorAll('[class*="toast"]').length }
    })
    if (side === 'web') await until(async () => /\+5 stamps/.test((await webToast()).status), 3000)
    await sleep(150)
    const during = join(out, `member-toast-${vp}-${side}.png`)
    await P.page.screenshot({ path: during })
    const webDuring = side === 'web' ? await webToast() : null
    const duringText = webDuring ? webDuring.status : ''
    const duringOk = side === 'web' ? /\+5 stamps/.test(duringText) : (await toastPixels(during)) > 200
    if (side === 'web') console.log(`note ${vp} web toast over the viewer: ${JSON.stringify(webDuring)}`)
    else check(duringOk, `${vp} ${side} the +5 stamps toast is visible over the open viewer (${await toastPixels(during)} cream px)`)
    // Close with the web's 120 ms Escape while the toast is still in its 1.6 s life.
    await P.page.keyboard.down('Escape'); await sleep(120); await P.page.keyboard.up('Escape')
    await sleep(250)
    if (side === 'web') await until(async () => /\+5 stamps/.test((await webToast()).status), 1000)
    const after = join(out, `member-after-close-${vp}-${side}.png`)
    await P.page.screenshot({ path: after })
    const webAfter = side === 'web' ? await webToast() : null
    const afterOk = side === 'web' ? /\+5 stamps/.test(webAfter.status) : (await toastPixels(after)) > 200
    if (side === 'web') console.log(`note ${vp} web toast after the viewer: ${JSON.stringify(webAfter)}`)
    else check(afterOk, `${vp} ${side} the +5 stamps toast is still visible after the viewer closes (${await toastPixels(after)} cream px)`)
    check(!(await state(P)).viewer, `${vp} ${side} the member viewer closed on the 120 ms Escape`)
    await P.ctx.close()
    P = previous
  }

  await closeCtx()
  // ---- the computer ----
  if (SECTIONS.includes('computer')) {
  P = await newPage()
  const openComputer = async () => {
    if ((await state(P)).computer && (await state(P)).computer !== 'closed') return
    await nav(P, COMPUTER.x - 0.1)
    await tapWorld(P, COMPUTER)
    const opened = await until(async () => (await state(P)).computer === 'desktop', 5000)
    if (!opened) console.log('DEBUG', vp, side, 'computer did not open', JSON.stringify(await state(P)), 'cam', await camera(P))
    await sleep(500)
  }
  await openComputer()
  const mg = side === 'web'
    ? await webRects(P, { close: '.sketchbook-close', sketch: '.gamedesktop-app:nth-of-type(1)', color: '.gamedesktop-app:nth-of-type(2)', pond: '.gamedesktop-app:nth-of-type(3)' })
    : parseHits(lastLine(P, /^TM_MG desktop /)?.split(' ').slice(3).join(' '))
  await shot(P, 'computer')
  for (const app of ['sketch', 'color']) {
    const r = mg[app]; if (!r) { check(false, `${vp} ${side} computer ${app} row exists`); continue }
    // The rows are adjacent (10 px outside one is the next row), so only their own area is tested.
    for (const p of points(pageRect(P, r), vp).filter((q) => q.inside)) {
      if (side === 'web') { if (await P.page.$('.sketch-guess')) { await P.page.keyboard.press('Escape'); await until(async () => !(await P.page.$('.sketch-guess')), 3000) } }
      else if ((await state(P)).computer !== 'desktop') { await P.page.keyboard.press('Escape'); await until(async () => (await state(P)).computer === 'desktop', 3000) }
      if (!(await state(P)).computer || (await state(P)).computer === 'closed') await openComputer()
      await tapPoint(P, p.x, p.y)
      await sleep(450)
      let view = (await state(P)).computer
      if (p.inside && view !== app) { await tapPoint(P, p.x, p.y); await sleep(600); view = (await state(P)).computer }
      check(p.inside ? view === app : view !== app, `${vp} ${side} computer ${app} ${p.name} ${p.inside ? 'opens' : 'misses'}`)
    }
  }
  // The close X; re-open the desktop after each inside close.
  if (mg.close) {
    // The close point is the desktop card's. A sub-game left open by the app loop would consume the
    // first tap returning to the desktop, which is setup, not a close. Settle on the desktop first
    // (Escape a sub-game, open the desktop if the whole computer closed), without retrying the tap.
    const ensureDesktop = async () => {
      for (let i = 0; i < 8; i++) {
        const st = (await state(P)).computer
        if (st === 'desktop') return true
        if (st === 'closed') { await openComputer(); continue }
        await P.page.keyboard.press('Escape'); await sleep(500)
        await until(async () => ['desktop', 'closed'].includes((await state(P)).computer), 2500)
      }
      return (await state(P)).computer === 'desktop'
    }
    const r = mg.close
    // The card's edge: an app row is the content box, which sits 14 px inside the card. A point 10 px
    // outside the close target can still be on the card (it must not close) or past it on the scrim
    // (the web's MinigameFrame closes on the scrim, so that point must close).
    const row = mg.sketch || mg.color
    const rowPage = row && pageRect(P, row)
    const cardLeft = rowPage ? rowPage.x - 14 : -Infinity
    const cardRight = rowPage ? rowPage.x + rowPage.w + 14 : Infinity
    for (const p of points(pageRect(P, r), vp)) {
      const ready = await ensureDesktop()
      await tapPoint(P, p.x, p.y, 70, !p.inside)
      await sleep(900)
      // One tap only: a retry would hide a dropped press (the defect this lab exists to catch).
      const closed = (await state(P)).computer === 'closed'
      const stayed = (await state(P)).computer === 'desktop'
      const onCard = p.x >= cardLeft && p.x <= cardRight
      // On the card, a tap outside the close target must leave the computer open; on the scrim it
      // must close, as the web does.
      check(ready && (p.inside ? closed : (onCard ? stayed : closed)),
        `${vp} ${side} computer close ${p.name} ${ready ? (p.inside ? 'closes' : (onCard ? 'stays open (card)' : 'closes (scrim)')) : 'never started from the desktop'}`)
      if (closed) await openComputer()
    }
  }
  // The computer opening motion, then the close.
  if ((await state(P)).computer === 'closed') await openComputer()
  const cOpen = await burst(P, 'burst-computer-open')
  await P.page.keyboard.down('Escape'); await sleep(50); await P.page.keyboard.up('Escape')
  const cClose = await burst(P, 'burst-computer-close')
  if (side === 'defold') check(Boolean(lastLine(P, /^TM_MINIGAME anim close done /)), `${vp} ${side} computer close animates`)
  if (cOpen.length > 1) {
    const diff = await meanDiff(cOpen[0].file, cOpen[cOpen.length - 1].file)
    check(diff > 0.01, `${vp} ${side} computer open paints a different first frame (diff ${diff.toFixed(2)})`)
  }
  await until(async () => (await state(P)).computer === 'closed', 3000)
  }

  await closeCtx()
  // ---- the guest board ----
  if (SECTIONS.includes('guestboard')) {
  P = await newPage()
  await nav(P, BOARD.x)
  await tapWorld(P, BOARD)
  if (!(await until(async () => (await state(P)).guestboard === 'board', 5000))) {
    await sleep(1000); await tapWorld(P, BOARD)
    await until(async () => (await state(P)).guestboard === 'board', 6000)
  }
  await until(() => lastLine(P, /^TM_GB hits board /), 5000)
  await sleep(600)
  const gbHits = async () => side === 'web'
    ? webRects(P, { add: '.guestboard-button--add', pin1: '.guestboard-pin-button', board: '.guestboard-board--whole' })
    : parseHits(lastLine(P, /^TM_GB hits board /)?.split(' ').slice(3).join(' '))
  const board = await gbHits()
  await shot(P, 'guestboard-board')
  const addR = board.add, pinR = board.pin1
  if (side === 'web') for (const [name, r] of [['add', addR], ['pin1', pinR]]) {
    if (!r) { check(false, `${vp} ${side} guestboard ${name} exists`); continue }
    for (const p of points(pageRect(P, r), vp)) {
      if (name === 'pin1' && !p.inside) continue // pins are packed by design: 10 px down hits the next one
      if ((await state(P)).guestboard !== 'board') {
        await P.page.keyboard.press('Escape')
        await until(async () => (await state(P)).guestboard === 'board' || !(await state(P)).guestboard, 3000)
        if ((await state(P)).guestboard !== 'board') { await tapWorld(P, BOARD); await until(async () => (await state(P)).guestboard === 'board', 4000) }
      }
      await tapPoint(P, p.x, p.y, 70, !p.inside)
      await sleep(600)
      if (p.inside && name === 'pin1' && (await state(P)).guestboard !== 'read') {
        await tapPoint(P, p.x, p.y, 70, false); await sleep(600)
      }
      const st = (await state(P)).guestboard
      // Outside the Add button is the page's scrim, which closes the board; pins sit on the board art.
      const want = p.inside ? (name === 'add' ? 'compose' : 'read') : name === 'add' ? 'closed' : 'board'
      check(st === want, `${vp} ${side} guestboard ${name} ${p.name} ${p.inside ? (name === 'add' ? 'opens compose' : 'opens read') : (name === 'add' ? 'closes' : 'misses')}`)
    }
  }
  // Compose: the note's fields must sit on the drawn note (D2-3), and typing must reach them.
  await until(async () => (await state(P)).guestboard === 'board', 3000)
  for (let i = 0; i < 4 && (await state(P)).guestboard !== 'compose'; i++) {
    let st = (await state(P)).guestboard
    if (st === 'closed') { await tapWorld(P, BOARD); await until(async () => (await state(P)).guestboard === 'board', 4000); st = (await state(P)).guestboard }
    if (st !== 'board') { await P.page.keyboard.press('Escape'); await until(async () => (await state(P)).guestboard === 'board', 3000) }
    const cur = (await gbHits()).add
    if (cur) await tapPoint(P, pageRect(P, cur).x + cur.w / 2, pageRect(P, cur).y + cur.h / 2, 70, side !== 'web')
    await until(async () => (await state(P)).guestboard === 'compose', 3000)
  }
  await until(() => side === 'web' ? P.page.$('#tm-gb-message') : Promise.resolve(Boolean(lastLine(P, /^TM_GB hits compose /))), 4000)
  await sleep(400)
  const fieldSel = side === 'web' ? ['.sticky-note-field--message', '.sticky-note-field--name'] : ['#tm-gb-message', '#tm-gb-name']
  const fields = await P.page.evaluate((sels) => sels.map((sel) => {
    const e = document.querySelector(sel); if (!e) return null
    const r = e.getBoundingClientRect(); return { id: sel, x: r.x, y: r.y, w: r.width, h: r.height }
  }), fieldSel)
  const heldRaw = side === 'web' ? (await webRects(P, { held: '.guestboard-held--compose' })).held : parseHits(lastLine(P, /^TM_GB hits compose /)?.split(' ').slice(3).join(' ')).held
  const held = heldRaw && pageRect(P, heldRaw)
  await shot(P, 'guestboard-compose')
  const msg = fields[0], nam = fields[1]
  check(Boolean(held && msg && nam), `${vp} ${side} guestboard compose note and fields exist`)
  if (held && msg && nam) {
    const eps = 2
    check(msg.x >= held.x - eps && msg.x + msg.w <= held.x + held.w + eps && msg.y >= held.y - eps && msg.y + msg.h <= held.y + held.h + eps,
      `${vp} ${side} guestboard message field sits on the note (${msg.x.toFixed(1)},${msg.y.toFixed(1)} in ${held.x.toFixed(1)},${held.y.toFixed(1)},${held.w.toFixed(1)},${held.h.toFixed(1)})`)
    check(nam.x >= held.x - eps && nam.x + nam.w <= held.x + held.w + eps && nam.y >= held.y - eps && nam.y + nam.h <= held.y + held.h + eps,
      `${vp} ${side} guestboard name field sits on the note`)
    check(nam.y > msg.y, `${vp} ${side} guestboard name below the message`)
  }
  if (fields[0]) { await P.page.click(fieldSel[0]).catch(() => {}); await P.page.keyboard.type('Hello from the lab') }
  if (fields[1]) { await P.page.click(fieldSel[1]).catch(() => {}); await P.page.keyboard.type('Lab') }
  await sleep(600)
  const typed = await P.page.evaluate((sels) => sels.map((sel) => document.querySelector(sel)?.value ?? ''), fieldSel)
  check(typed[0].includes('Hello from the lab') && typed[1] === 'Lab', `${vp} ${side} guestboard fields take typing (${JSON.stringify(typed)})`)
  await shot(P, 'guestboard-typed')
  // The phone keyboard: visualViewport shrinks while the compose stage rises. On a phone size the
  // message/name HTML fields must stay on the drawn note while lifted, and the drawn button (now
  // lifted too) must still publish. This is the one check the old lift-unit and hit-test bugs fail.
  let liftedPublish = false
  if (side === 'defold' && (vp === 'se' || vp === 'ph')) {
    try {
      const overridden = await P.page.evaluate(() => {
        try {
          Object.defineProperty(window, 'visualViewport', {
            configurable: true,
            value: { width: innerWidth, height: 360, offsetTop: 0, pageTop: 0, scale: 1 },
          })
          return true
        } catch (e) { return false }
      })
      check(overridden, `${vp} ${side} visualViewport can be overridden for the keyboard lift`)
      const gotLift = await until(() => {
        const m = lastLine(P, /^TM_GB lift (\d+)/)
        return Boolean(m) && Number(m.match(/lift (\d+)/)[1]) > 120
      }, 5000)
      const lift = Number((lastLine(P, /^TM_GB lift (\d+)/) || '').match(/lift (\d+)/)?.[1] ?? 0)
      check(gotLift && lift > 120, `${vp} ${side} compose stage lifts for the keyboard (${lift} CSS px)`)
      // The lifted publish used to compare only computed rects, so a root that was never moved still
      // looked right. Read the node's actual position back: the frame's top-left is drawn at CSS
      // (0, -lift) in the canvas.
      const rootLine = lastLine(P, /^TM_GB root ([\d.-]+) ([\d.-]+) cs=([\d.]+)/)
      const screenLine = lastLine(P, /^TM_GB screen ([\d.]+)x([\d.]+) css=([\d.]+)/)
      if (rootLine && screenLine) {
        const [, rx, ry, cs] = rootLine.match(/^TM_GB root ([\d.-]+) ([\d.-]+) cs=([\d.]+)/).map(Number)
        const [, sw, sh] = screenLine.match(/^TM_GB screen ([\d.]+)x([\d.]+) css=([\d.]+)/).map(Number)
        const cssX = sw / 2 + (rx - 195) / cs
        const cssY = sh / 2 + (422 - ry) / cs
        check(Math.abs(cssX) <= 1.5 && Math.abs(cssY + lift) <= 1.5,
          `${vp} ${side} lifted root is drawn ${lift} px up (root ${rx.toFixed(1)},${ry.toFixed(1)} -> ${cssX.toFixed(1)},${cssY.toFixed(1)} CSS)`)
      } else {
        check(false, `${vp} ${side} lifted root position is measured`, `root=${rootLine ?? 'none'} screen=${screenLine ?? 'none'}`)
      }
      await sleep(250)
      const hitsLift = parseHits(lastLine(P, /^TM_GB hits compose /)?.split(' ').slice(3).join(' '))
      const composeHeld = hitsLift.held && { ...pageRect(P, hitsLift.held), y: pageRect(P, hitsLift.held).y - lift }
      const composeFoot = hitsLift.foot && { ...pageRect(P, hitsLift.foot), y: pageRect(P, hitsLift.foot).y - lift }
      const liftedFields = await P.page.evaluate((sels) => sels.map((sel) => {
        const e = document.querySelector(sel); if (!e) return null
        const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }
      }), fieldSel)
      const eps = 2
      const [lm, ln] = liftedFields
      check(Boolean(composeHeld && lm && ln), `${vp} ${side} lifted note and fields exist`)
      if (composeHeld && lm && ln) {
        check(lm.x >= composeHeld.x - eps && lm.x + lm.w <= composeHeld.x + composeHeld.w + eps && lm.y >= composeHeld.y - eps && lm.y + lm.h <= composeHeld.y + composeHeld.h + eps,
          `${vp} ${side} lifted message field sits on the note (${lm.x.toFixed(1)},${lm.y.toFixed(1)} in ${composeHeld.x.toFixed(1)},${composeHeld.y.toFixed(1)} lift ${lift})`)
        check(ln.x >= composeHeld.x - eps && ln.x + ln.w <= composeHeld.x + composeHeld.w + eps && ln.y >= composeHeld.y - eps && ln.y + ln.h <= composeHeld.y + composeHeld.h + eps,
          `${vp} ${side} lifted name field sits on the note (${ln.x.toFixed(1)},${ln.y.toFixed(1)})`)
        check(ln.y > lm.y, `${vp} ${side} lifted name below the message`)
      }
      if (composeFoot) {
        // The drawn "Pin it" button, where the lift actually drew it.
        await tapPoint(P, composeFoot.x + composeFoot.w / 2, composeFoot.y + composeFoot.h / 2)
        await until(() => P.posts.length > 0, 4000)
        await until(async () => (await state(P)).guestboard === 'board', 4000)
        liftedPublish = P.posts.length > 0
        check(liftedPublish && /Hello from the lab/.test(P.posts[0] || ''),
          `${vp} ${side} lifted Publish taps the drawn button and posts the note (${P.posts.length} POST)`)
      } else {
        check(false, `${vp} ${side} lifted Publish has a drawn foot rect`)
      }
    } finally {
      await P.page.evaluate(() => { delete window.visualViewport }).catch(() => {})
      await sleep(250)
    }
    check((await state(P)).guestboard === 'board', `${vp} ${side} lifted Publish returns to the board`)
  }
  // Publish through the drawn button (normal layout when no keyboard is up; the web side always).
  if (!liftedPublish) {
    const footRaw = side === 'web' ? (await webRects(P, { foot: '.guestboard-button--foot' })).foot : parseHits(lastLine(P, /^TM_GB hits compose /)?.split(' ').slice(3).join(' ')).foot
    const foot = footRaw && pageRect(P, footRaw)
    if (foot) {
      await tapPoint(P, foot.x + foot.w / 2, foot.y + foot.h / 2)
      await until(async () => (await state(P)).guestboard === 'board', 4000)
      check((await state(P)).guestboard === 'board', `${vp} ${side} guestboard Publish returns to the board`)
    }
  }
  // Read screen: next and back.
  await sleep(400)
  await tapWorld(P, BOARD); await sleep(300)
  if ((await state(P)).guestboard !== 'read') {
    const pinRaw = side === 'web' ? (await webRects(P, { pin1: '.guestboard-pin-button' })).pin1 : parseHits(lastLine(P, /^TM_GB hits board /)?.split(' ').slice(3).join(' ')).pin1
    const pin = pinRaw && pageRect(P, pinRaw)
    if (pin) await tapPoint(P, pin.x + pin.w / 2, pin.y + pin.h / 2)
    await until(async () => (await state(P)).guestboard === 'read', 3000)
  }
  await sleep(700)
  await shot(P, 'guestboard-read')
  const readRaw = side === 'web' ? await webRects(P, { next: '.guestboard-arrow--next', prev: '.guestboard-arrow--prev', foot: '.guestboard-button--foot' })
    : parseHits(lastLine(P, /^TM_GB hits read /)?.split(' ').slice(3).join(' '))
  const read = {}
  for (const [k, v] of Object.entries(readRaw || {})) read[k] = side === 'web' ? v : pageRect(P, v)
  if (side === 'web' && read.next) {
    await tapPoint(P, read.next.x + read.next.w / 2, read.next.y + read.next.h / 2)
    await sleep(600)
    check((await state(P)).guestboard === 'read', `${vp} ${side} guestboard next stays on read`)
  }
  if (side === 'web' && read.foot) {
    await tapPoint(P, read.foot.x + read.foot.w / 2, read.foot.y + read.foot.h / 2)
    await until(async () => (await state(P)).guestboard === 'board', 3000)
    check((await state(P)).guestboard === 'board', `${vp} ${side} guestboard Back returns to the board`)
  }
  await P.page.keyboard.press('Escape')
  await sleep(600)
  }
  await closeCtx()
}

const browser = await launch(true)
try {
  for (const vp of SIZES) {
    for (const side of ['web', 'defold']) await run(browser, vp, side)
    for (const name of ['viewer', 'viewer-wide', 'viewer-glyph', 'computer', 'guestboard-board', 'guestboard-compose', 'guestboard-read']) await sidePair(name, vp)
  }
} finally {
  // The verify helper's media route rejects if a context closes with a request in flight; the
  // screenshots and checks are done, so the browser is left to process exit.
}
console.log(`${passed ? 'PASS' : 'FAIL'} lab-views`)
if (failed.length) console.log(failed.map((f) => '  ' + f).join('\n'))
if (fatal) console.log('FAIL an unhandled rejection escaped the lab')
process.exit(passed && !fatal ? 0 : 1)
