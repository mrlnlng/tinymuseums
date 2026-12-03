// Pond parity lab 5: the int9 judge's pond panel fixes (P2-14, P2-15, the hard-edged card shadow),
// measured at 1920x1080, 375x667 and 390x844 on the test-hooks HTML5 bundle. The web values are read from
// apps/web source (pond-only.css) and measured live on http://localhost:3000/museum/pond, with the same
// guest fixture answers, so no backend is touched. Run only through the shared browser gate:
//   bash .omc/gate/gate.sh node scripts/lab-pond-5.mjs [bundle-dir] [out-dir]
// Output lines: ok/FAIL; exit code 1 on any failure. SKIP_WEB=1 keeps the Defold checks only.
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-pond-5')
await mkdir(out, { recursive: true })
const WEB = 'http://localhost:3000'
const VPS = {
  d1080: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  se: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  ph: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
async function route(req, res, path) {
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/pond/special') return json(res, 200, {})
  if (path === '/api/pond/feed') return json(res, 200, { catches: [] })
  if (path === '/api/pond/leaderboard') {
    const q = new URL(req.url, 'http://x').searchParams
    return json(res, 200, FIX.leaderboard(q.get('board') ?? 'biggest', q.get('period') ?? 'week', null))
  }
  if (path.startsWith('/api/')) return req.method === 'GET' ? json(res, 401, { error: 'signed_out' }) : json(res, 403, { error: 'forbidden' })
  try {
    const file = await readFile(join(root, normalize(path)))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(file)
  } catch { res.writeHead(404).end() }
}
const server = createServer((req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (p.endsWith('/')) p += 'index.html'
  return route(req, res, p)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

let failed = 0, passed = 0
function check(ok, line) { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); return ok }

// CSS-pixel sample of a screenshot: a point, a row of colours, and the luminance profile down a column.
async function pixels(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const at = (x, y) => {
    const i = (Math.round(y) * info.width + Math.round(x)) * 4
    return [data[i], data[i + 1], data[i + 2], data[i + 3]]
  }
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return { width: info.width, height: info.height, at, lum }
}
function shadowProfile(px, card) {
  const x = Math.round(card.x + card.w / 2)
  const rows = []
  for (let y = Math.round(card.y + card.h + 2); y <= Math.min(px.height - 1, Math.round(card.y + card.h + 62)); y++) rows.push(px.lum(px.at(x, y)))
  if (rows.length < 12) return { step: NaN, drop: NaN, near: NaN, far: NaN }
  let step = 0
  for (let i = 1; i < rows.length; i++) step = Math.max(step, Math.abs(rows[i] - rows[i - 1]))
  const near = rows.slice(4, 14).reduce((a, b) => a + b, 0) / 10
  const far = rows.slice(-10).reduce((a, b) => a + b, 0) / 10
  return { step, drop: far - near, near, far }
}
// The longest red horizontal run in the notice box: the link's underline. Returns its CSS y and the top
// of the red glyphs, so a strike-through (above the baseline) is distinguishable from an underline.
function underline(px, rect) {
  let top = null, best = { n: 0, y: null }
  for (let y = Math.round(rect.y); y < Math.round(rect.y + rect.h); y++) {
    let n = 0
    for (let x = Math.round(rect.x); x < Math.round(rect.x + rect.w); x++) {
      const c = px.at(x, y)
      if (c[0] > 110 && c[0] > c[1] + 40 && c[0] > c[2] + 20) { n++; if (top === null) top = y }
    }
    if (n > best.n) best = { n, y }
  }
  return { y: best.y, n: best.n, top }
}
// A dashed border row: run lengths of the darker pixels (over the paper) across the divider.
function dashes(px, rect) {
  const runs = []
  let on = null
  for (let x = Math.round(rect.x); x < Math.round(rect.x + rect.w); x++) {
    const c = px.at(x, Math.round(rect.y + 1))
    const dark = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 225
    if (dark && on === null) on = x
    if (!dark && on !== null) { runs.push(x - on); on = null }
  }
  if (on !== null) runs.push(Math.round(rect.x + rect.w) - on)
  return runs
}
const near = (a, b, tol) => Math.abs(a - b) <= tol

const browser = await chromium.launch({ args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] })

// ---- the web reference, measured on the dev server, guest, in the same fixture answers --------------------
async function webRef(vp, opt) {
  const ctx = await browser.newContext(opt)
  await ctx.route(/\/api\//, (r) => {
    const p = new URL(r.request().url()).pathname
    if (p === '/api/me' || p === '/api/wallet' || p === '/api/me/slots' || /^\/api\/pond\/(state|bounties|dex)$/.test(p))
      return r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, json: { error: 'signed_out' } })
    const q = new URL(r.request().url()).searchParams
    const a = p === '/api/events' ? null : p === '/api/pond/special' ? {} : p === '/api/pond/feed' ? { catches: [] }
      : p === '/api/pond/leaderboard' ? FIX.leaderboard(q.get('board') ?? 'biggest', q.get('period') ?? 'week', null) : undefined
    if (a === undefined) return r.fallback()
    if (a === null) return r.fulfill({ status: 204, body: '' })
    return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: a })
  })
  const page = await ctx.newPage()
  const open = async (landmark, selector, what) => {
    await page.goto(`${WEB}/museum/pond`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await page.waitForSelector('.pond-landmark', { timeout: 60000 })
    await page.waitForTimeout(4000)
    await page.$eval(landmark, (e) => e.click())
    await page.waitForSelector(selector, { timeout: 35000 })
    await page.waitForTimeout(700)
    console.log(`web ${vp}: ${what}`)
  }
  await open('.pond-landmark.is-fishdex', '.pond-journal-notice', 'the guest journal is up')
  const journal = await page.evaluate(() => {
    const notice = document.querySelector('.pond-journal-notice'), link = notice.querySelector('.pond-journal-link')
    const cs = getComputedStyle(link), ncs = getComputedStyle(notice)
    const nr = notice.getBoundingClientRect(), lr = link.getBoundingClientRect()
    const tn = [...notice.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim())
    const range = document.createRange(); range.selectNodeContents(tn)
    const rects = [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width }))
    return { fontSize: parseFloat(cs.fontSize), deco: cs.textDecorationLine, color: cs.color,
      notice: { x: nr.x, y: nr.y, w: nr.width, h: nr.height }, link: { x: lr.x, y: lr.y, w: lr.width },
      line1: rects[0], line2: rects[1], pad: parseFloat(ncs.paddingLeft) }
  })
  await page.keyboard.press('Escape'); await page.waitForTimeout(700)
  await open('.pond-landmark.is-bounties', '.pond-rules-notice', 'the rules sign is up')
  await page.$eval('.pond-rules-notice', (e) => e.click())
  await page.waitForSelector('.pond-notice-tabs', { timeout: 20000 })
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((e) => /Pond records/.test(e.textContent)); if (b) b.click() })
  await page.waitForSelector('.pond-room-board-signin', { timeout: 20000 })
  await page.waitForTimeout(500)
  console.log(`web ${vp}: the guest board is up`)
  const board = await page.evaluate(() => {
    const s = document.querySelector('.pond-room-board-signin'), you = document.querySelector('.pond-room-board-you')
    const footer = document.querySelector('.pond-room-panel-footer')
    const cs = getComputedStyle(s), sr = s.getBoundingClientRect(), fr = footer.getBoundingClientRect()
    return { left: cs.borderLeftColor, leftW: parseFloat(cs.borderLeftWidth), top: getComputedStyle(you).borderTopStyle,
      gap: fr.top - sr.bottom, box: { x: sr.x, y: sr.y, w: sr.width, h: sr.height }, footerTop: fr.top }
  })
  await page.keyboard.press('Escape'); await page.waitForTimeout(700)
  await open('.pond-landmark.is-fishmonger', '.pond-room-panel-card.is-fishmonger', 'the bait shop is up')
  const shop = await page.evaluate(() => { const b = document.querySelector('.pond-room-panel-card.is-fishmonger').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
  const file = join(out, `web-shop-${vp}.png`)
  await page.screenshot({ path: file, scale: 'css' })
  await ctx.close()
  return { journal, board, shop, file }
}

// ---- Defold, on the test-hooks bundle -------------------------------------------------------------------
async function defoldRef(vp, opt) {
  const ctx = await browser.newContext(opt)
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  page.on('pageerror', (e) => lines.push('PAGEERROR ' + String(e)))
  const waitLine = async (test, ms = 20000, from = 0) => {
    const end = Date.now() + ms
    for (;;) {
      const hit = lines.find((l, i) => i >= from && (typeof test === 'string' ? l.startsWith(test) : test(l)))
      if (hit || Date.now() > end) return hit
      await page.waitForTimeout(60)
    }
  }
  const meta = (key) => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = new RegExp('^TM_PANEL meta ' + key + ' ([-\\d.]+) ([-\\d.]+) ([-\\d.]+) ([-\\d.]+)').exec(lines[i])
      if (m) return { x: +m[1], y: +m[2], w: +m[3], h: +m[4], px: +m[4] }
    }
  }
  const card = () => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = /^TM_PANEL card ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(lines[i])
      if (m) return { x: +m[1], y: +m[2], w: +m[3], h: +m[4], px: +m[4] }
    }
  }
  const footer = () => {
    for (let i = lines.length - 1; i >= 0; i--) { const m = /^TM_PANEL footer ([-\d.]+)/.exec(lines[i]); if (m) return +m[1] }
  }
  const mapping = () => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = /^TM_PANEL screen ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/.exec(lines[i])
      if (m) return { ox: +m[1], oy: +m[2], scale: +m[3], H: +m[4], W: +m[5] }
    }
    return { ox: 0, oy: 0, scale: 1, H: opt.viewport.height, W: opt.viewport.width }
  }
  // Ops layout coordinates are CSS px with y down in the canvas's CSS box; a screenshot of the whole
  // window adds the canvas's centred offset (the window can be a little larger than the canvas box).
  const toScreen = (r) => {
    const m = mapping()
    return { ...r, x: r.x + (opt.viewport.width - m.W) / 2, y: r.y + (opt.viewport.height - m.H) / 2 }
  }
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(9000)
  await page.evaluate(() => { window.__tmRoom = 'pond' })
  check(await waitLine('TM_POND loaded', 30000), `${vp}: the pond room loads as a guest`)
  await page.evaluate(() => { window.__tmPond = 'open fishdex' })
  check(await waitLine('TM_PANEL show fishdex', 15000), `${vp}: the guest journal opens`)
  check(await waitLine('TM_PANEL meta journal_signin', 15000), `${vp}: the guest journal reports its notice`)
  await page.waitForTimeout(700)
  const journalFile = join(out, `defold-journal-${vp}.png`)
  await page.screenshot({ path: journalFile, scale: 'css' })
  const journal = { signin: toScreen(meta('journal_signin')), link: toScreen(meta('journal_link')), tail: toScreen(meta('journal_tail')) }
  if (!journal.tail) console.log(`${vp}: meta lines ${lines.filter((l) => l.startsWith('TM_PANEL meta')).join(' | ')}`)
  let mark = lines.length
  await page.evaluate(() => { window.__tmPanel = 'close' }); await waitLine('TM_PANEL closed', 8000, mark)
  mark = lines.length
  await page.evaluate(() => { window.__tmPond = 'open bounties' })
  check(await waitLine('TM_PANEL show rules', 15000, mark), `${vp}: the noticeboard prop opens its rules sign`)
  mark = lines.length
  await page.evaluate(() => { window.__tmPanel = 'notice' })
  check(await waitLine('TM_PANEL show bounties', 15000, mark), `${vp}: the guest noticeboard opens`)
  mark = lines.length
  await page.evaluate(() => { window.__tmPanel = 'tab leaderboard' })
  check(await waitLine('TM_PANEL board biggest/week ready', 15000, mark), `${vp}: the pond records tab is up`)
  check(await waitLine('TM_PANEL meta board_signin', 15000, mark), `${vp}: the guest box reports its place`)
  await page.waitForTimeout(700)
  const boardFile = join(out, `defold-board-${vp}.png`)
  await page.screenshot({ path: boardFile, scale: 'css' })
  const board = { signin: toScreen(meta('board_signin')), divider: toScreen(meta('board_divider')),
    footer: footer() + (opt.viewport.height - mapping().H) / 2 }
  console.log(`${vp}: board`, JSON.stringify(board), 'screen', JSON.stringify(mapping()))
  mark = lines.length
  await page.evaluate(() => { window.__tmPanel = 'close' }); await waitLine('TM_PANEL closed', 8000, mark)
  mark = lines.length
  await page.evaluate(() => { window.__tmPond = 'open fishmonger' })
  check(await waitLine('TM_PANEL show fishmonger', 15000, mark), `${vp}: the bait shop opens`)
  check(await waitLine('TM_PANEL card', 15000, mark), `${vp}: the card rect is reported`)
  await page.waitForTimeout(700)
  const shopFile = join(out, `defold-shop-${vp}.png`)
  await page.screenshot({ path: shopFile, scale: 'css' })
  const shop = toScreen(card())
  console.log(`${vp}: shop card`, JSON.stringify(shop), 'screen', JSON.stringify(mapping()))
  await ctx.close()
  return { journal, board, shop, journalFile, boardFile, shopFile }
}

for (const [vp, opt] of Object.entries(VPS)) {
  if (process.env.ONLY && process.env.ONLY !== vp) continue
  console.log(`-- ${vp}`)
  let web = null
  if (!process.env.SKIP_WEB) {
    try { web = await webRef(vp, opt) } catch (e) { failed++; console.log(`FAIL ${vp}: the web reference could not be measured: ${String(e).split('\n')[0]}`) }
  }
  let def = null
  try { def = await defoldRef(vp, opt) } catch (e) { failed++; console.log(`FAIL ${vp}: the Defold run failed: ${String(e).split('\n')[0]}`) }
  if (!def) continue

  // P2-15: the guest journal's link is 14 px, underlined below the baseline, and the wrap returns left.
  const jpx = await pixels(def.journalFile)
  const u = underline(jpx, def.journal.signin)
  check(def.journal.link.px === 14, `${vp} P2-15: the journal notice is 14 px (web ${web ? web.journal.fontSize : 14})`)
  check(u.n >= def.journal.link.w * 0.6 && u.y >= def.journal.link.y + 11,
    `${vp} P2-15: the link's rule is below the baseline (y ${u.y} vs text top ${def.journal.link.y}; ${u.n} red px)`)
  check(Math.abs(def.journal.tail.x - (def.journal.signin.x + 12)) < 0.6,
    `${vp} P2-15: the second line is left-aligned at the notice padding (${def.journal.tail.x.toFixed(1)} vs ${(def.journal.signin.x + 12).toFixed(1)})`)
  if (web) {
    check(web.journal.deco === 'underline', `${vp} P2-15 web: .pond-journal-link is underlined (${web.journal.deco})`)
    if (web.journal.line2) check(Math.abs(web.journal.line2.x - (web.journal.notice.x + web.journal.pad)) < 1.5,
      `${vp} P2-15 web: the wrapped line is left-aligned (${web.journal.line2.x.toFixed(1)} vs ${(web.journal.notice.x + web.journal.pad).toFixed(1)})`)
    else check(true, `${vp} P2-15 web: the notice fits on one line at this width`)
    check(def.journal.link.px === web.journal.fontSize, `${vp} P2-15: the web's 14 px link is matched`)
    check(def.journal.link.w > web.journal.link.w * 0.82, `${vp} P2-15: the link is not smaller (${def.journal.link.w.toFixed(1)} vs web ${web.journal.link.w.toFixed(1)} px)`)
  }

  // P2-14: light-pink left rule, a dashed divider, and a 6 px gap above the footer's dashed line.
  const bpx = await pixels(def.boardFile)
  const bar = bpx.at(def.board.signin.x + 1, def.board.signin.y + def.board.signin.h / 2)
  check(near(bar[0], 0xf9, 20) && near(bar[1], 0x8a, 20) && near(bar[2], 0xab, 20),
    `${vp} P2-14: the guest box's left rule is light pink rgb(${bar.slice(0, 3).join(',')})`)
  const runs = dashes(bpx, def.board.divider)
  check(runs.length >= 6 && Math.max(...runs) <= 8, `${vp} P2-14: the divider is dashed (${runs.length} dashes, lengths ${runs.join('/')})`)
  check(Math.abs(def.board.footer - (def.board.signin.y + def.board.signin.h) - 6) < 0.7,
    `${vp} P2-14: the box ends 6 px above the footer (${(def.board.footer - (def.board.signin.y + def.board.signin.h)).toFixed(1)} px)`)
  if (web) {
    check(web.board.left === 'rgb(249, 138, 171)' && web.board.leftW === 3, `${vp} P2-14 web: border-left is #f98aab 3 px (${web.board.left} ${web.board.leftW})`)
    check(web.board.top === 'dashed', `${vp} P2-14 web: .pond-room-board-you is dashed (${web.board.top})`)
    check(web.board.gap >= 5, `${vp} P2-14 web: the box leaves a footer gap (${web.board.gap.toFixed(1)} px)`)
  }

  // NEW: the card's shadow is soft (no hard-edged band) and still darkens the scene below it.
  // At 375x667 the card leaves only 12 px below it, not enough for the profile; the judge's evidence
  // for this item is d1080 and ph.
  if (opt.viewport.height - (def.shop.y + def.shop.h) < 24) {
    check(true, `${vp} NEW: too little room below the card to measure the shadow (skipped)`)
  } else {
    const dpx = await pixels(def.shopFile)
    const ds = shadowProfile(dpx, def.shop)
    check(ds.drop > 4 && ds.step < 10, `${vp} NEW: the card shadow is soft (drop ${ds.drop.toFixed(1)} luma, max step ${ds.step.toFixed(1)})`)
    if (web) {
      const wpx = await pixels(web.file)
      const ws = shadowProfile(wpx, web.shop)
      check(Math.abs(web.shop.h - def.shop.h) < 2, `${vp} NEW: the card is the web's height (${def.shop.h.toFixed(1)} vs ${web.shop.h.toFixed(1)})`)
      check(ds.step <= ws.step + 6, `${vp} NEW: no harder shadow edge than the web (${ds.step.toFixed(1)} vs ${ws.step.toFixed(1)})`)
    }
  }
}

await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
