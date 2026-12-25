// The owner's chosen left-bar app ad (393x840 @3x = 131:280 CSS): screenshots at every acceptance
// size, a labelled contact sheet, a 2x left-bar crop beside the approved design, and the geometry /
// link checks. It also proves the badge links work by serving a copy of index.html whose
// TM_APP_LINKS constant is replaced in the response only (the file is never touched).
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-app-ad.mjs \
//     dist/html5/TinyMuseums
//
// Output defaults to /home/shan/tiny-museum/.omc/handoffs/app-card/build; when that path is not
// writable (the worker sandbox is read-only outside its worktree) it falls back to
// apps/visitor-defold/out/app-card/build. Override with OUT=<dir>.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5/TinyMuseums')
const HANDOFF = '/home/shan/tiny-museum/.omc/handoffs/app-card/build'
const LOCAL = join(app, 'out/app-card/build')
let out = process.env.OUT || HANDOFF
try {
  mkdirSync(out, { recursive: true })
  const probe = join(out, `.write-probe-${process.pid}`)
  await writeFile(probe, 'ok')
  await import('node:fs/promises').then((fs) => fs.unlink(probe))
} catch (e) {
  console.log(`NOTE ${out} is not writable here (${e.code || e.message}); using ${LOCAL} instead`)
  out = LOCAL
  mkdirSync(out, { recursive: true })
}
console.log('OUTPUT ' + out)

// --- sizes -----------------------------------------------------------------------------------------
const SIZES = [
  { label: '844x280', w: 844, h: 280, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '828x309', w: 828, h: 309, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '757x283', w: 757, h: 283, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '776x328-toolbars', w: 776, h: 328, dpr: 3, touch: true, phone: true, insets: '0,0,0,0' },
  { label: '844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '667x375', w: 667, h: 375, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: '390x844-upright', w: 390, h: 844, dpr: 3, touch: true, phone: true, portrait: true, insets: '47,47,0,21' },
  { label: '1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { label: '1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { label: '1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { label: '1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
]
const OWNER = SIZES[0]
const FAKE = {
  ios: 'https://example.test/tiny-museum-app-store',
  android: 'https://example.test/tiny-museum-google-play',
}

// --- fixture server --------------------------------------------------------------------------------
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }
let castAt = 0, ticket = null

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = url.searchParams
  // Lab-only: the response (never the file) has the ad switched on, and the fake links when asked.
  if (path === '/index.html') {
    try {
      let html = await readFile(join(root, path), 'utf8')
      html = html.replace('const SHOW_APP_AD = false;', 'const SHOW_APP_AD = true;')
      if (query.get('fakeLinks') === '1') html = html.replace(/const TM_APP_LINKS = \{[^}]*\};/, `const TM_APP_LINKS = { ios: '${FAKE.ios}', android: '${FAKE.android}' };`)
      return res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(html)
    } catch { return res.writeHead(404).end() }
  }
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(res, 200, { member: null })
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], pins: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: false, balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/atelier/keeps' || path === '/api/atelier') return json(res, 200, { stamps: [], kept: 0, purse: 0 })
  if (path === '/api/pond/special') return json(res, 200, GUEST_SPECIAL)
  if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
  if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', null))
  if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
  if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
  if (path === '/api/pond/dex') return json(res, 200, GUEST_DEX)
  if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
  if (path === '/api/pond/cast') { ticket = 't-' + Date.now(); castAt = Date.now(); return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: GUEST_STATE }) }
  if (path === '/api/pond/reel') return json(res, 400, { error: 'used_ticket' })
  if (path.startsWith('/api/pond/')) return json(res, 404, { error: 'not_found' })
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path.startsWith('/api/studio/')) return json(res, 200, {})
  const file = pieceMap[path] ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

// --- helpers ---------------------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) }
  return null
}
async function openPage(browser, size, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  const page = await ctx.newPage()
  const P = { size, ctx, page, lines: [] }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  const q = `?tm=1&nodebug=1${size.insets ? '&insets=' + size.insets : ''}${opts.fakeLinks ? '&fakeLinks=1' : ''}`
  await page.goto(`${base}/${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error(`${size.label}: game did not start (no TM_HUD screen). lines: ${P.lines.slice(-10).join(' | ')}`)
  if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error(`${size.label}: no TM_STATS. lines: ${P.lines.slice(-10).join(' | ')}`)
  await sleep(1800)
  return P
}

// --- page-side measurement --------------------------------------------------------------------------
async function measure(P) {
  return P.page.evaluate(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2), right: +r.right.toFixed(2), bottom: +r.bottom.toFixed(2) } }
    const card = document.getElementById('tm-app-card')
    const art = card && card.querySelector('.tm-app-art.tm-shown')
    const ios = document.getElementById('tm-app-ios')
    const goo = document.getElementById('tm-app-android')
    const iosImg = ios // the badges are painted in the art now; the links are its hit boxes
    const gooImg = goo
    const canvas = document.getElementById('canvas')
    const app = document.getElementById('app-container')
    if (!card || !art || !ios || !goo || !iosImg || !gooImg || !canvas || !app) return { absent: true }
    const s = window.get_safe_area ? window.get_safe_area() : { left: 0, right: 0, top: 0, bottom: 0 }
    const cs = getComputedStyle(card)
    return {
      shown: card.classList.contains('tm-on') && cs.display !== 'none',
      card: rect(card), art: rect(art), canvas: rect(canvas), app: rect(app),
      safe: s,
      gap: +(canvas.getBoundingClientRect().left - card.getBoundingClientRect().right).toFixed(2),
      insetGap: +(card.getBoundingClientRect().left - s.left).toFixed(2),
      ios: rect(ios), iosImg: rect(iosImg), goo: rect(goo), gooImg: rect(gooImg),
      iosHref: ios.getAttribute('href'), iosTarget: ios.getAttribute('target'), iosRel: ios.getAttribute('rel'),
      gooHref: goo.getAttribute('href'), gooTarget: goo.getAttribute('target'), gooRel: goo.getAttribute('rel'),
      iosLink: ios.matches('a[href]'), gooLink: goo.matches('a[href]'),
      artLoaded: art.complete && art.naturalWidth > 0,
      artNatural: art.naturalWidth + 'x' + art.naturalHeight,
      oldCopy: !!(document.getElementById('tm-app-ios-soon') || document.getElementById('tm-app-android-soon') || /Coming soon/.test(card.textContent)),
      viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
    }
  })
}

function check(m, size) {
  const rows = []
  const add = (id, ok, detail) => rows.push({ id, ok, detail })
  if (!m || m.absent) { add('present', false, 'controls missing'); return rows }
  add('present', true, `card ${m.shown ? 'on' : 'off'}`)
  if (m.shown) {
    add('gap>=5', m.gap >= 4.99, `canvas.left - ad.right = ${m.gap}`)
    add('left>=inset', m.insetGap >= -0.01, `ad.left - inset = ${m.insetGap}`)
    // A narrow bar shrinks the ad to 90 px wide, so the badge may drop under Apple's 40 px (owner's call).
    add('ios-height>=27', m.ios.h >= 26.99, `App Store ${m.ios.w}x${m.ios.h}`)
    const inside = (r, c, pad = 0.6) => r.x >= c.x - pad && r.right <= c.right + pad && r.y >= c.y - pad && r.bottom <= c.bottom + pad
    add('ios-inside-ad', inside(m.ios, m.card) && inside(m.iosImg, m.card), `ios ${JSON.stringify(m.ios)} card ${JSON.stringify(m.card)}`)
    add('google-inside-ad', inside(m.goo, m.card), `google visible ${JSON.stringify(m.goo)} card ${JSON.stringify(m.card)}`)
    add('art-loaded', m.artLoaded, `${m.artNatural}`)
    add('no-old-copy', !m.oldCopy, m.oldCopy ? 'old Coming soon / button copy still in the ad' : 'no Coming soon / old buttons')
  }
  if (size.label === '844x280') {
    add('empty-not-links', !m.iosHref && !m.gooHref && !m.iosLink && !m.gooLink,
      `ios href=${m.iosHref} google href=${m.gooHref}`)
  }
  return rows
}

// --- screenshots -----------------------------------------------------------------------------------
async function capture(browser, size) {
  const P = await openPage(browser, size)
  const file = join(out, size.label + '.png')
  await P.page.screenshot({ path: file })
  const m = await measure(P)
  const rows = check(m, size)
  console.log(`PROFILE ${size.label} ${size.w}x${size.h}@${size.dpr} insets=${size.insets || '-'} ` +
    `card=${m.shown ? 'ON' : 'off'} ad=${m.shown ? `${m.card.w}x${m.card.h}@${m.card.x},${m.card.y}` : '-'} ` +
    `gap=${m.gap ?? '-'} ios=${m.ios ? `${m.ios.w}x${m.ios.h}` : '-'} art=${m.artNatural || '-'}`)
  for (const r of rows) if (!r.ok) console.log(`  FAIL ${size.label} ${r.id}: ${r.detail}`)
  const meta = await sharp(file).metadata()
  await P.ctx.close()
  return { label: size.label, w: size.w, h: size.h, dpr: size.dpr, insets: size.insets || '', file, px: `${meta.width}x${meta.height}`, state: m, rows }
}

// --- fake links ------------------------------------------------------------------------------------
async function fakeLinks(browser) {
  const P = await openPage(browser, { ...OWNER, label: 'fake-links' }, { fakeLinks: true })
  const m = await measure(P)
  const rows = [
    { id: 'fake-ios-href', ok: m.iosHref === FAKE.ios, detail: String(m.iosHref) },
    { id: 'fake-google-href', ok: m.gooHref === FAKE.android, detail: String(m.gooHref) },
    { id: 'fake-ios-target', ok: m.iosTarget === '_blank', detail: String(m.iosTarget) },
    { id: 'fake-google-target', ok: m.gooTarget === '_blank', detail: String(m.gooTarget) },
    { id: 'fake-ios-rel', ok: (m.iosRel || '').split(/\s+/).includes('noopener'), detail: String(m.iosRel) },
    { id: 'fake-google-rel', ok: (m.gooRel || '').split(/\s+/).includes('noopener'), detail: String(m.gooRel) },
    { id: 'fake-both-links', ok: m.iosLink && m.gooLink, detail: `ios=${m.iosLink} google=${m.gooLink}` },
  ]
  // A tap on the art (not a badge) must not navigate. Use the centre of the ad's top area.
  const before = P.page.url()
  const pagesBefore = P.ctx.pages().length
  if (P.size.touch) await P.page.touchscreen.tap(m.card.x + m.card.w / 2, m.card.y + m.card.h * 0.15)
  else await P.page.mouse.click(m.card.x + m.card.w / 2, m.card.y + m.card.h * 0.15)
  await sleep(500)
  rows.push({ id: 'art-tap-does-nothing', ok: P.page.url() === before && P.ctx.pages().length === pagesBefore,
    detail: `url ${P.page.url() === before ? 'same' : 'changed'}, pages ${P.ctx.pages().length}` })
  console.log('FAKE LINKS ' + rows.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}=${r.detail}`).join(' | '))
  await P.ctx.close()
  return rows
}

// --- sheet and comparison --------------------------------------------------------------------------
async function makeSheet(results) {
  const margin = 18, labelH = 24, gap = 12, maxW = 900
  const cells = []
  for (const r of results) {
    if (!r.file || !existsSync(r.file)) { console.log(`SHEET skip missing ${r.label}`); continue }
    const meta = await sharp(r.file).metadata()
    const scale = Math.min(1, maxW / meta.width)
    const w = Math.round(meta.width * scale), h = Math.round(meta.height * scale)
    cells.push({ r, buf: await sharp(r.file).resize(w, h, { fit: 'fill' }).png().toBuffer(), w, h })
  }
  const sheetW = Math.max(...cells.map((c) => c.w)) + margin * 2
  const sheetH = margin + 40 + cells.reduce((a, c) => a + labelH + c.h + gap, 0)
  const text = cells.map((c, i) => {
    const y = margin + 40 + cells.slice(0, i).reduce((a, x) => a + labelH + x.h + gap, 0)
    const state = c.r.state.shown
      ? `AD ON ${c.r.state.card.w}x${c.r.state.card.h} gap ${c.r.state.gap} App Store ${c.r.state.ios.w}x${c.r.state.ios.h}`
      : 'ad hidden'
    return `<text x="${margin}" y="${y + 16}" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="14" font-weight="700">${c.r.label} · ${c.r.px} · ${state}</text>`
  }).join('')
  const bg = Buffer.from(`<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="#16120e"/>` +
    `<text x="${margin}" y="26" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="18" font-weight="700">Tiny Museum — left-bar app ad, every acceptance size</text>` +
    `<text x="${margin}" y="46" fill="#cbbba6" font-family="system-ui,sans-serif" font-size="11">owner design: 131x280 CSS (393x840 @3x), full bar height, official badges on top</text>` +
    text + '</svg>')
  let y = margin + 40
  const composites = []
  for (const c of cells) {
    composites.push({ input: c.buf, left: margin, top: y + labelH })
    y += labelH + c.h + gap
  }
  await sharp(bg).composite(composites).png().toFile(join(out, 'sheet.png'))
  const meta = await sharp(join(out, 'sheet.png')).metadata()
  console.log(`SHEET ${join(out, 'sheet.png')} ${meta.width}x${meta.height}`)
}

async function makeCompare() {
  const ourFile = join(out, '844x280.png')
  const design = '/home/shan/tiny-museum/.omc/handoffs/app-card/mine/ad-black.png'
  const cropW = 780, cropH = 840 // 260x280 CSS at 3x
  const ourCrop = await sharp(ourFile).extract({ left: 0, top: 0, width: cropW, height: cropH }).resize(520, 560).png().toBuffer()
  const designCrop = await sharp(design).extract({ left: 0, top: 0, width: cropW, height: cropH }).resize(520, 560).png().toBuffer()
  await sharp(ourCrop).toFile(join(out, 'crop-844x280-2x.png'))
  const W = 520 * 2 + 3 * 16, H = 560 + 2 * 16 + 34
  const bg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="100%" height="100%" fill="#16120e"/>` +
    `<text x="16" y="22" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="14" font-weight="700">OURS — 844x280 @3x, left bar at 2x</text>` +
    `<text x="${16 + 520 + 16}" y="22" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="14" font-weight="700">APPROVED — ad-black.png, same 2x crop</text>` +
    '</svg>')
  await sharp(bg).composite([{ input: ourCrop, left: 16, top: 34 }, { input: designCrop, left: 16 + 520 + 16, top: 34 }])
    .png().toFile(join(out, 'compare-844x280-2x.png'))
  const meta = await sharp(join(out, 'compare-844x280-2x.png')).metadata()
  console.log(`COMPARE ${join(out, 'compare-844x280-2x.png')} ${meta.width}x${meta.height}`)
}

// --- main ------------------------------------------------------------------------------------------
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const RUN = ONLY ? SIZES.filter((s) => ONLY.includes(s.label)) : SIZES
const results = []
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  for (const size of RUN) {
    try { results.push(await capture(browser, size)) }
    catch (e) {
      console.log(`PROFILE ${size.label} FAIL ${String(e && e.message || e)}`)
      results.push({ label: size.label, w: size.w, h: size.h, dpr: size.dpr, insets: size.insets || '', px: '-', state: { shown: false }, rows: [{ id: 'run', ok: false, detail: String(e && e.message || e) }] })
    }
  }
} finally { await browser.close() }

const fake = await (async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  try { return await fakeLinks(b) } catch (e) { return [{ id: 'fake-links', ok: false, detail: String(e && e.message || e) }] } finally { await b.close() }
})()

await makeSheet(results)
await makeCompare()

const failures = []
for (const r of results) for (const row of r.rows) if (!row.ok) failures.push(`${r.label} ${row.id}: ${row.detail}`)
for (const row of fake) if (!row.ok) failures.push(`fake-links ${row.id}: ${row.detail}`)
const lines = ['=== app ad: acceptance sizes and checks ===',
  'size\tpixels\tcard\tad box\tgap\tApp Store\tGoogle visible\tresult',
  ...results.map((r) => {
    const m = r.state
    const bad = r.rows.filter((x) => !x.ok)
    return `${r.label}\t${r.px}\t${m.shown ? 'ON' : 'off'}\t${m.shown ? `${m.card.w}x${m.card.h}@${m.card.x},${m.card.y}` : '-'}\t${m.gap ?? '-'}\t${m.ios ? `${m.ios.w}x${m.ios.h}` : '-'}\t${m.goo ? `${m.goo.w}x${m.goo.h}` : '-'}\t${bad.length ? 'FAIL ' + bad.map((x) => x.id).join(',') : 'PASS'}`
  }),
  '', '=== checks ===',
  ...results.flatMap((r) => r.rows.map((x) => `${r.label}\t${x.id}\t${x.ok ? 'PASS' : 'FAIL'}\t${x.detail}`)),
  ...fake.map((x) => `fake-links\t${x.id}\t${x.ok ? 'PASS' : 'FAIL'}\t${x.detail}`),
  '', `failures: ${failures.length}`,
  ...failures.map((f) => 'FAIL ' + f),
  '', `output: ${out}`]
const report = lines.join('\n')
console.log('\n' + report)
await writeFile(join(out, 'report.txt'), report, 'utf8')
await writeFile(join(out, 'report.json'), JSON.stringify({ out, sizes: results, fake }, null, 2), 'utf8')
server.close()
if (failures.length) process.exitCode = 1
