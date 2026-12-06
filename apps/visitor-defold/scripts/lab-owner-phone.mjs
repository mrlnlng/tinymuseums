// Scale round 3, step 0-A: reproduce the owner's iPhone in Safari landscape (game area, browser bars
// hidden) and capture the same four pond screens the owner sent, in WebKit (Safari's engine) and
// Chromium. Also runs the step-0-B checks (scripts/lib/scale-checks.mjs) on every capture, and the
// same checks at every size in lab-phone-scale.mjs's list for the four pond screens.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-owner-phone.mjs \
//     dist/html5-hooks-s3/TinyMuseums
//
// Output: out/scale-3/owner/<engine>/<screen>.png + compare.png (owner left, ours right, one row per
// screen) and out/scale-3/sizes/<label>/<screen>.png. No game file is touched.
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import sharp from 'sharp'
import { artistPieces, bootstrap, hallPage } from './fixture-hall.mjs'
import { FIX } from './pond-fixture.mjs'
import { runChecks, printChecks, latest, readPanel } from './lib/scale-checks.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-s3/TinyMuseums')
const outRoot = join(app, 'out/scale-3')
const ownerRoot = join(outRoot, 'owner')
const sizesRoot = join(outRoot, 'sizes')
const ownerShots = '/home/shan/tiny-museum/.omc/handoffs/scale-3/owner'
mkdirSync(ownerRoot, { recursive: true })
mkdirSync(sizesRoot, { recursive: true })

// The owner's game area: 2000x924 scaled screenshot, browser chrome ends at y=260/924. In the
// 2532x1170 files the last red chrome row is 328 and the game starts on 330.
const OWNER_CROP_Y = 330

// The owner profile. 932x309 CSS = an iPhone 14 Pro Max (932x430) with 121 px of Safari bars, the game
// edge to edge under the notch. The notch side inset is 59 px on the landscape left; the right is also
// 59 for a symmetrical hold (the owner's screenshot shows the pond drawn under the left notch only).
const DEFAULT_OWNER = { label: 'owner-iphone', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21' } // matched to the owner's screenshots (iPhone 844x390, Safari bars 110 px)
// A profile is "w,h,dpr,left,right,top,bottom"; PROFILE=... makes the lab the candidate run.
function parseProfile(text, label) {
  const p = String(text).trim().split(/[x,\s]+/).map(Number)
  if (p.length !== 7 || p.some((n) => !Number.isFinite(n))) throw new Error('profile must be w,h,dpr,left,right,top,bottom: ' + text)
  return { label: label || ('w' + p[0] + 'xh' + p[1] + '-dpr' + p[2] + '-i' + p.slice(3).join('-')), w: p[0], h: p[1], dpr: p[2], touch: true, insets: p.slice(3).join(',') }
}
const OWNER = process.env.PROFILE ? parseProfile(process.env.PROFILE, 'owner-iphone') : DEFAULT_OWNER
const CANDIDATE_LIST = [
  '932,309,3,59,59,0,0',
  '844,280,3,59,59,0,0',
  '844,280,3,59,59,21,21',
  '844,280,3,59,59,17,28',
  '844,280,3,59,59,0,45',
  '844,280,3,47,47,0,21',
  '844,280,3,47,47,21,21',
  '844,280,3,47,47,0,0',
  '844,280,3,65,65,17,28',
  '844,290,3,59,59,0,21',
  '844,300,3,59,59,0,21',
  '852,290,3,59,59,21,21',
]

// Import the size list from lab-phone-scale.mjs without editing or executing the lab. The module has
// top-level side effects, so read the SIZES literal out of its source instead of import().
function readSizeList() {
  const src = readFileSync(new URL('./lab-phone-scale.mjs', import.meta.url), 'utf8')
  const m = src.match(/const SIZES = (\[[\s\S]*?\])\s*\.filter/)
  if (!m) throw new Error('could not read SIZES from lab-phone-scale.mjs')
  return Function(`"use strict";return (${m[1]})`)()
}
const SIZES = readSizeList().filter((s) => !s.portrait)

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const pieces = join(app, 'assets/pieces')
const fixtureMedia = join(app, 'out/fixture-media/pieces')
const pieceMap = Object.fromEntries([fixtureMedia, pieces].flatMap((d) => (existsSync(d) ? readdirSync(d) : []).map((f) => [`/pieces/${f}`, join(d, f)])))
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const GUEST_STATE = FIX.state({ stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, ownsNet: false, wageredToday: 0 })
const GUEST_DEX = { entries: {}, totals: { found: 0, possible: 20 } }
// The server's special names the journal FAMILY KEY (blobfish), not the catch id; M.catch maps
// blobfish + normal to Anglerfish, so the owner's "TODAY: ANGLERFISH · BASIC DEEP SEA CREATURES".
const GUEST_SPECIAL = { day: new Date().toISOString().slice(0, 10), species: 'blobfish', variant: 'normal', stamps: 10 }
let castAt = 0, ticket = null

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const query = new URL(req.url, 'http://x').searchParams
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(res, 200, { member: null })
  if (path === '/api/me/slots') return res.writeHead(409).end()
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/wallet') return json(res, 200, { is_member: false, balance: 0, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path.startsWith('/api/pond/')) {
    if (path === '/api/pond/special') return json(res, 200, GUEST_SPECIAL)
    if (path === '/api/pond/feed') return json(res, 200, FIX.feed(true))
    if (path === '/api/pond/leaderboard') return json(res, 200, FIX.leaderboard(query.get('board') || 'biggest', query.get('period') || 'week', null))
    if (path === '/api/pond/state') return json(res, 200, GUEST_STATE)
    if (path === '/api/pond/bounties') return json(res, 200, FIX.bounties())
    if (path === '/api/pond/dex') return json(res, 200, GUEST_DEX)
    if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
    if (path === '/api/pond/cast') { ticket = 't-' + Date.now(); castAt = Date.now(); return json(res, 200, { ticket, shadow: 'small', nibbles: 1, fight: 0, treasure: false, wager: null, state: GUEST_STATE }) }
    if (path === '/api/pond/reel') {
      const body = await new Promise((ok) => { const c = []; req.on('data', (x) => c.push(x)); req.on('end', () => ok(Buffer.concat(c))) })
      const parsed = (() => { try { return JSON.parse(body.toString() || 'null') } catch { return null } })()
      if (!parsed || parsed.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
      if (Date.now() - castAt < 1200) return json(res, 400, { error: 'too_soon' })
      ticket = null
      return json(res, 200, { catch: { id: 'c-1', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, stamps: 1,
        breakdown: { base: 6, size: 1.1, variant: 1, streak: 1 }, isNewSpecies: true, isNewVariant: true, personalBest: true },
        treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: GUEST_STATE })
    }
    return json(res, 404, { error: 'not_found' })
  }
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  if (artist) {
    const body = artistPieces(decodeURIComponent(artist[1]))
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(404).end()
  }
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  const file = pieceMap[path] ?? join(root, path)
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }).end(body)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

// --- driving helpers (copied from lab-scale-pond.mjs / lab-fish-ux.mjs; those files are unchanged) --

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const num = (m, i) => Number(m[i])
const last = (lines, re) => { for (let i = lines.length - 1; i >= 0; i--) { const m = re.exec(lines[i]); if (m) return m } return null }
async function waitFor(P, re, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const m = last(P.lines, re); if (m) return m; await sleep(100) }
  return null
}
async function frames(P, n) {
  await P.page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)
}
async function shot(P, name, dir = P.dir) {
  mkdirSync(dir, { recursive: true })
  await P.page.screenshot({ path: join(dir, name + '.png'), scale: 'css' })
}
async function pageRect(P) {
  return P.page.evaluate(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
}
async function canvasInfo(P) {
  return P.page.evaluate(() => {
    const c = document.getElementById('canvas')
    const r = c.getBoundingClientRect()
    return { width: c.width, height: c.height, cssW: r.width, cssH: r.height, dpr: window.devicePixelRatio, env: getComputedStyle(document.documentElement).getPropertyValue('--tm-insets') }
  })
}
async function openPanel(P, kind, show = kind) {
  P.lines.length = 0
  await P.page.evaluate((k) => { window.__tmPond = 'open ' + k }, kind)
  const shown = await waitFor(P, new RegExp('TM_PANEL show ' + show), 20000)
  if (shown) await waitFor(P, /TM_PANEL card/, 6000)
  if (!shown) console.log('  open warning ' + kind + ': last lines ' + P.lines.filter((l) => /^TM_(PANEL|POND)/.test(l)).slice(-8).join(' | '))
  return !!shown
}
async function closePanel(P) {
  // The rules sign has no close button (the owner's screenshot has none either), so Escape is the
  // one close that works for every pond panel.
  await P.page.keyboard.down('Escape'); await frames(P, 2); await P.page.keyboard.up('Escape')
  let closed = await waitFor(P, /TM_PANEL closed/, 5000)
  if (!closed) {
    await P.page.evaluate(() => { window.__tmPanel = 'close' })
    closed = await waitFor(P, /TM_PANEL closed/, 5000)
  }
  if (!closed) console.log('  close warning: the panel did not report TM_PANEL closed; last: ' + P.lines.filter((l) => l.startsWith('TM_PANEL')).slice(-4).join(' | '))
  await sleep(600)
}
async function openFishing(P) {
  P.lines.length = 0
  await P.page.evaluate(() => { window.__tmPond = 'fish 1' })
  const opened = await waitFor(P, /TM_FISH open/, 25000)
  if (!opened) return false
  await waitFor(P, /TM_FISH thumb /, 8000)
  await waitFor(P, /TM_FISH angler /, 8000)
  return true
}
async function forceWaiting(P) {
  // Keep the lines from openFishing: the angler frame and the first hit rects print on the view's
  // first layout only, before the force command.
  await P.page.evaluate(() => { window.__tmFishForce = 'waiting' })
  const forced = await waitFor(P, /TM_FISH force waiting/, 5000)
  await waitFor(P, /TM_FISH thumb /, 5000)
  await sleep(1200)
  return !!forced
}

// The four screens in the owner's order; rules is the fresh-visit screen.
async function captureAll(P, dirFor, opts = {}) {
  const results = []
  const capture = async (screen, name, checkScreen) => {
    const lines = P.lines.slice()
    const rect = await pageRect(P)
    const canvas = await canvasInfo(P)
    const dir = dirFor(name)
    await shot(P, name, dir)
    const card = opts.cards ? ((readPanel(lines).card) || null) : null
    let checks = null
    if (opts.checks !== false) {
      checks = runChecks({ screen: checkScreen, w: Math.round(rect.w), h: Math.round(rect.h), dpr: P.size.dpr,
        touch: P.size.touch, lines, canvas, atlasDir: join(app, 'assets/pond') })
      printChecks(checks, `${P.label} ${name}`)
    }
    results.push({ screen: name, checks, card, file: join(dir, name + '.png'), w: Math.round(rect.w), h: Math.round(rect.h) })
    return checks
  }

  if (!await openPanel(P, 'bounties', 'rules')) throw new Error('pond rules panel did not open')
  await sleep(900)
  await capture('rules', 'rules', 'panel:rules')
  await closePanel(P)

  if (!await openPanel(P, 'fishmonger')) throw new Error('bait shop panel did not open')
  await sleep(900)
  await capture('bait-shop', 'bait-shop', 'panel:fishmonger')
  await closePanel(P)

  if (!await openFishing(P)) throw new Error('fishing view did not open')
  if (!await forceWaiting(P)) throw new Error('fishing waiting state did not take')
  await capture('fishing', 'fishing', 'fishing')
  await P.page.evaluate(() => { window.__tmFishClose = '1' })
  await waitFor(P, /TM_FISH closed|TM_POND fishing closed/, 8000)
  await sleep(600)

  if (!await openPanel(P, 'fishdex')) throw new Error('fish journal panel did not open')
  await sleep(900)
  await capture('journal', 'journal', 'panel:fishdex')
  await closePanel(P)
  return results
}


// --- candidate profile sweep (step 2) ---------------------------------------------------------------

// The owner's panels, measured on the 932x309-normalised game area: the cream page/card box. Scoring by
// the same measurement on our captures keeps the comparison apples to apples.
const OWNER_CARD_TARGET = {
  rules: { x: 116, y: 13, w: 700, h: 283 },
  'bait-shop': { x: 129, y: 19, w: 674, h: 242 },
  journal: { x: 76, y: 28, w: 780, h: 234 },
}
const ownSheetCache = new Map()
async function ownerSheet(name) {
  if (!ownSheetCache.has(name)) {
    const buf = await sharp(join(ownerShots, OWNER_FILES[name] + '.png'))
      .extract({ left: 0, top: OWNER_CROP_Y, width: 2532, height: 1170 - OWNER_CROP_Y })
      .resize(932, 309, { fit: 'fill' }).png().toBuffer()
    ownSheetCache.set(name, buf)
  }
  return ownSheetCache.get(name)
}

// A large cream page/card on a dark game scene: row/column dominance, not a single-colour match.
async function creamBounds(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const W = info.width, H = info.height, C = info.channels
  const mask = new Uint8Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * C, r = data[i], g = data[i + 1], b = data[i + 2]
    mask[y * W + x] = (r > 240 && g > 225 && b > 200 && r - b < 55 && r - g < 30) ? 1 : 0
  }
  const rows = new Int32Array(H)
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) n += mask[y * W + x]; rows[y] = n }
  const max = Math.max(...rows)
  let y0 = 0; while (y0 < H && rows[y0] < max * 0.4) y0++
  let y1 = H - 1; while (y1 > y0 && rows[y1] < max * 0.4) y1--
  const cols = new Int32Array(W)
  for (let x = 0; x < W; x++) { let n = 0; for (let y = y0; y <= y1; y++) n += mask[y * W + x]; cols[x] = n }
  const hh = y1 - y0 + 1
  let x0 = 0; while (x0 < W && cols[x0] < hh * 0.4) x0++
  let x1 = W - 1; while (x1 > x0 && cols[x1] < hh * 0.4) x1--
  return { x: x0, y: y0, w: x1 - x0 + 1, h: hh }
}
const norm = (r, w, h) => ({ x: r.x * 932 / w, y: r.y * 309 / h, w: r.w * 932 / w, h: r.h * 309 / h })
const cardErr = (a, b) => a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) : 999
async function grayOf(buf) {
  return (await sharp(buf).resize(932, 309, { fit: 'fill' }).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true })).data
}
function mae(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

async function runCandidates(browser) {
  const list = process.env.CANDIDATES && process.env.CANDIDATES !== '1'
    ? process.env.CANDIDATES.split(';').map((x, i) => parseProfile(x, 'cand-' + i))
    : CANDIDATE_LIST.map((x) => parseProfile(x))
  const outDir = join(outRoot, 'candidates')
  mkdirSync(outDir, { recursive: true })
  const ownerGray = {}
  for (const n of ['rules', 'bait-shop', 'fishing', 'journal']) ownerGray[n] = await grayOf(await ownerSheet(n))
  const results = []
  for (const size of list) {
    const dir = join(outDir, size.label)
    mkdirSync(dir, { recursive: true })
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    const P = { label: size.label, size, ctx, page, lines: [], dir }
    page.on('console', (m) => P.lines.push(m.text()))
    page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
    const row = { profile: size.label, w: size.w, h: size.h, dpr: size.dpr, insets: size.insets, screens: {}, creamErr: 0, mae: 0 }
    try {
      await page.goto(`${base}/?tm=1&nodebug=1&insets=${size.insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error('game did not start')
      if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error('no TM_STATS')
      await page.evaluate(() => { window.__tmRoom = 'pond' })
      if (!await waitFor(P, /TM_POND ready/, 40000)) throw new Error('pond did not load')
      await waitFor(P, /TM_PANEL special ready/, 12000)
      await sleep(1400)
      const caps = await captureAll(P, () => dir, { checks: false, cards: true })
      for (const cap of caps) {
        const cream = await creamBounds(await readFile(cap.file))
        const n = norm(cream, cap.w, cap.h)
        const target = OWNER_CARD_TARGET[cap.screen]
        const err = target ? cardErr(n, target) : 0
        if (target) row.creamErr += err
        const g = await grayOf(await readFile(cap.file))
        const m = mae(g, ownerGray[cap.screen])
        row.mae += m
        row.screens[cap.screen] = { cream: n, card: cap.card ? norm(cap.card, cap.w, cap.h) : null, cardErr: target ? +err.toFixed(1) : null, mae: +m.toFixed(2) }
      }
      row.creamErr = +row.creamErr.toFixed(1)
      row.mae = +(row.mae / 4).toFixed(2)
      row.score = +(row.creamErr + row.mae * 8).toFixed(1)
      console.log(`CAND ${size.label} creamErr=${row.creamErr} mae=${row.mae} score=${row.score} ` +
        ['rules', 'bait-shop', 'fishing', 'journal'].map((n) => `${n}:${row.screens[n]?.cream ? `${row.screens[n].cream.w.toFixed(0)}x${row.screens[n].cream.h.toFixed(0)}/${row.screens[n].mae}` : '-'}`).join(' '))
    } catch (e) {
      row.error = String(e && e.message || e)
      console.log(`CAND ${size.label} FAIL ${row.error}`)
    } finally { await ctx.close() }
    results.push(row)
  }
  results.sort((a, b) => (a.score ?? 1e9) - (b.score ?? 1e9))
  const lines = ['=== candidate profiles (normalised to the owner 932x309 sheet) ===',
    'profile\tw\th\tdpr\tinsets\tcreamErr\tmae\tscore\t' + ['rules', 'bait-shop', 'fishing', 'journal'].map((n) => n + '.cream').join('\t')]
  for (const r of results) {
    lines.push([r.profile, r.w, r.h, r.dpr, r.insets, r.creamErr, r.mae, r.score,
      ...['rules', 'bait-shop', 'fishing', 'journal'].map((n) => r.screens[n]?.cream ? `${r.screens[n].cream.x.toFixed(0)},${r.screens[n].cream.y.toFixed(0)},${r.screens[n].cream.w.toFixed(0)},${r.screens[n].cream.h.toFixed(0)}` : '-')].join('\t'))
  }
  lines.push('', 'owner target\t-\t-\t-\t-\t-\t-\t-\t' + ['rules', 'bait-shop', 'fishing', 'journal'].map((n) => OWNER_CARD_TARGET[n] ? `${OWNER_CARD_TARGET[n].x},${OWNER_CARD_TARGET[n].y},${OWNER_CARD_TARGET[n].w},${OWNER_CARD_TARGET[n].h}` : '-').join('\t'))
  const text = lines.join('\n')
  console.log(text)
  await writeFile(join(outDir, 'report.txt'), text, 'utf8')
  await writeFile(join(outDir, 'scores.json'), JSON.stringify(results, null, 2), 'utf8')
  console.log('candidate screenshots: ' + outDir)
}

// --- one browser run --------------------------------------------------------------------------------

const summary = []
const engineRuns = []

async function runEngine(engine, outName = engine) {
  const launch = engine === 'webkit'
    ? () => (process.env.WEBKIT_WS ? webkit.connect(process.env.WEBKIT_WS) : webkit.launch({ args: ['--no-sandbox'] }))
    : () => chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let browser
  try {
    browser = await launch()
  } catch (e) {
    const err = `${engine}: launch failed — ${String(e && e.message || e)}${e && e.stack ? '\n' + String(e.stack).split('\n').slice(1, 6).join('\n') : ''}`
    console.log('ENGINE FAIL ' + err)
    engineRuns.push({ engine: outName, ok: false, error: err })
    return
  }
  const dir = join(ownerRoot, outName)
  mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({ viewport: { width: OWNER.w, height: OWNER.h }, deviceScaleFactor: OWNER.dpr,
    hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const P = { label: outName, size: OWNER, ctx, page, lines: [], dir }
  page.on('console', (m) => P.lines.push(m.text()))
  page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
  try {
    await page.goto(`${base}/?tm=1&nodebug=1&insets=${OWNER.insets}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
    const booted = await waitFor(P, /TM_HUD screen /, 45000)
    if (!booted) {
      const errs = P.lines.filter((l) => /error|fail|webgl|context/i.test(l)).slice(-6)
      throw new Error(`no TM_HUD screen in ${engine} (game did not start). console: ${errs.join(' | ') || '(none)'}`)
    }
    if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error('no TM_STATS (hall did not load)')
    await page.evaluate(() => { window.__tmRoom = 'pond' })
    if (!await waitFor(P, /TM_POND ready/, 40000)) throw new Error('pond did not load')
    await waitFor(P, /TM_PANEL special ready/, 12000)
    await sleep(1800)
    const rect = await pageRect(P)
    console.log(`${engine}: canvas ${rect.w}x${rect.h} CSS @${OWNER.dpr} insets ${OWNER.insets}`)
    const results = await captureAll(P, () => dir)
    const r = await makeCompare(engine, dir)
    engineRuns.push({ engine: outName, ok: true, results, compare: r })
    for (const res of results) summary.push({ engine: outName, label: 'owner-iphone', screen: res.screen, rows: res.checks })
  } catch (e) {
    const err = `${engine}: ${String(e && e.message || e)}`
    console.log('ENGINE FAIL ' + err)
    engineRuns.push({ engine: outName, ok: false, error: err })
    try { await shot(P, '0-error', dir) } catch {}
  } finally {
    await ctx.close()
    await browser.close()
  }
}

// --- size sweep (the lab-phone-scale.mjs list) ------------------------------------------------------

async function runSizes(browser) {
  for (const size of SIZES) {
    const dir = join(sizesRoot, size.label)
    mkdirSync(dir, { recursive: true })
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
      hasTouch: size.touch, isMobile: size.touch })
    const page = await ctx.newPage()
    const P = { label: size.label, size, ctx, page, lines: [], dir }
    page.on('console', (m) => P.lines.push(m.text()))
    page.on('pageerror', (e) => P.lines.push('pageerror ' + String(e)))
    try {
      const forced = size.phone ? '&insets=44,44,0,21' : ''
      await page.goto(`${base}/?tm=1&nodebug=1${forced}`, { waitUntil: 'domcontentloaded', timeout: 120000 })
      if (!await waitFor(P, /TM_HUD screen /, 45000)) throw new Error('game did not start')
      if (!await waitFor(P, /TM_STATS /, 60000)) throw new Error('no TM_STATS')
      await page.evaluate(() => { window.__tmRoom = 'pond' })
      if (!await waitFor(P, /TM_POND ready/, 40000)) throw new Error('pond did not load')
      await waitFor(P, /TM_PANEL special ready/, 12000)
      await sleep(1400)
      const results = await captureAll(P, () => dir)
      for (const res of results) summary.push({ engine: 'chromium', label: size.label, screen: res.screen, rows: res.checks })
      console.log(`SIZE ${size.label} done`)
    } catch (e) {
      console.log(`SIZE ${size.label} FAIL ${String(e && e.message || e)}`)
      await shot(P, '0-error', dir).catch(() => {})
      summary.push({ engine: 'chromium', label: size.label, screen: '*', rows: [{ id: 'run', status: 'FAIL', detail: String(e && e.message || e), offenders: [] }] })
    } finally { await ctx.close() }
  }
}

// --- owner-vs-ours sheet ----------------------------------------------------------------------------

const OWNER_FILES = { rules: '1-rules', 'bait-shop': '2-bait-shop', fishing: '3-fishing', journal: '4-journal' }
async function ownerCell(name, H, W) {
  const file = join(ownerShots, (OWNER_FILES[name] || name) + '.png')
  return sharp(file).extract({ left: 0, top: OWNER_CROP_Y, width: 2532, height: 1170 - OWNER_CROP_Y })
    .resize({ width: W, height: H, fit: 'fill' }).png().toBuffer()
}
async function makeCompare(engine, dir) {
  const order = ['rules', 'bait-shop', 'fishing', 'journal']
  const H = 309, W = 932, gap = 10, left = 24, top = 26
  const sheetW = left * 2 + W * 2 + gap
  const sheetH = top + order.length * (H + gap) + 4
  const bg = Buffer.from(`<svg width="${sheetW}" height="${sheetH}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="${sheetW}" height="${sheetH}" fill="#16120e"/>` +
    `<text x="${left}" y="18" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="13" font-weight="700">OWNER (iPhone Safari landscape, game area cropped y=${OWNER_CROP_Y})</text>` +
    `<text x="${left + W + gap}" y="18" fill="#f8efe2" font-family="system-ui,sans-serif" font-size="13" font-weight="700">OURS — ${engine} ${OWNER.w}x${OWNER.h} @${OWNER.dpr}x insets ${OWNER.insets}</text>` +
    order.map((n, i) => `<text x="${left}" y="${top + i * (H + gap) - 5}" fill="#cbbba6" font-family="system-ui,sans-serif" font-size="11">${n}</text>`).join('') +
    '</svg>')
  const cells = []
  for (let i = 0; i < order.length; i++) {
    const y = top + i * (H + gap)
    const own = await ownerCell(order[i], H, W)
    const ours = await sharp(join(dir, order[i] + '.png')).resize(W, H, { fit: 'fill' }).png().toBuffer()
    cells.push({ input: own, left, top: y }, { input: ours, left: left + W + gap, top: y })
  }
  const file = join(dir, 'compare.png')
  await sharp(bg).composite(cells).png().toFile(file)
  return file
}

// --- main -------------------------------------------------------------------------------------------

async function main() {
  // ENGINE=webkit: the exact WebKit failure only (used after the full run to capture the error).
  if (process.env.ENGINE === 'webkit') {
    await runEngine('webkit')
    server.close()
    return
  }
  if (process.env.CANDIDATES) {
    const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    await runCandidates(browser)
    await browser.close()
    server.close()
    return
  }
  const engines = process.env.ENGINES ? process.env.ENGINES.split(',') : ['webkit', 'chromium']
  // WebKit first: Safari is the owner's engine, and whether it starts here is part of the report.
  if (engines.includes('webkit')) {
    await runEngine('webkit')
    // A second try with the one reasonable headless-compositing flag, only if the first failed.
    const wk = engineRuns.find((r) => r.engine === 'webkit')
    if (wk && !wk.ok) {
      console.log('webkit: one retry with LIBGL_ALWAYS_SOFTWARE=1 / --no-sandbox')
      const saved = process.env.LIBGL_ALWAYS_SOFTWARE
      process.env.LIBGL_ALWAYS_SOFTWARE = '1'
      await runEngine('webkit', 'webkit')
      if (saved === undefined) delete process.env.LIBGL_ALWAYS_SOFTWARE
    }
  }
  if (engines.includes('chromium')) await runEngine('chromium')

  // Sizes use Chromium only (the owner reproduction is the WebKit/Chromium pair above).
  if (process.env.OWNER_ONLY !== '1') {
    const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    await runSizes(browser)
    await browser.close()
  }

  // The table: row = label + screen, column = check.
  const ids = ['text-overlap', 'clipped', 'min-text', 'min-target', 'panel-in-view', 'fishing-framing', 'sharpness']
  const lines = []
  const head = `\n=== PASS/FAIL table (${OWNER.w}x${OWNER.h} owner + lab-phone-scale.mjs sizes, four pond screens) ===`
  lines.push(head)
  lines.push(['label', 'screen', ...ids].join('\t'))
  for (const s of summary) {
    const by = Object.fromEntries(s.rows.map((r) => [r.id, r.status]))
    lines.push([s.label, s.screen, ...ids.map((id) => by[id] ?? '-')].join('\t'))
  }
  // Per-check offending detail for the size sweep (numbers behind the table).
  lines.push('\n=== size-sweep failures with numbers ===')
  for (const s of summary) {
    if (s.label === 'owner-iphone') continue
    const fails = s.rows.filter((r) => r.status === 'FAIL')
    if (!fails.length) continue
    lines.push(`[${s.label} ${s.screen}]`)
    for (const r of fails) {
      lines.push(`${r.status} ${r.id}: ${r.detail}`)
      for (const o of r.offenders.slice(0, 4)) lines.push(`   - ${o}`)
    }
  }
  // Per-check offending detail for the owner capture.
  for (const run of engineRuns) {
    if (!run.ok) { lines.push(`\n${run.engine}: DID NOT RUN — ${run.error}`); continue }
    for (const res of run.results) {
      lines.push(`\n[${run.engine} owner-iphone ${res.screen}]`)
      for (const r of res.checks) {
        lines.push(`${r.status} ${r.id}: ${r.detail}`)
        for (const o of r.offenders.slice(0, 6)) lines.push(`   - ${o}`)
      }
    }
  }
  lines.push('\n=== missing hooks (needed for a full-page PASS) ===')
  lines.push('TM_PANEL text / TM_FISH text — per-text-node rect + font px (text-overlap, clipped, min-text)')
  lines.push('TM_PANEL cue — whether a scrollable panel draws a scroll cue')
  lines.push('TM_PANEL image / TM_FISH image — texture px for every image node (only the angler layer is exposed)')
  lines.push('TM_FISH ring — how the gauge stroke is built (the box-segment count is inferred from lua/pondthumb.lua arc_segments)')
  const table = lines.join('\n')
  console.log(table)
  await writeFile(join(outRoot, 'report.txt'), table, 'utf8')
  await writeFile(join(outRoot, 'report.json'), JSON.stringify({ owner: OWNER, engines: engineRuns.map((r) => ({ engine: r.engine, ok: r.ok, error: r.error, compare: r.compare })), summary }, null, 2), 'utf8')
  console.log('\nscreenshots: ' + ownerRoot + ' and ' + sizesRoot)
  console.log('checks: ' + join(app, 'scripts/lib/scale-checks.mjs'))
  server.close()
}

await main()
