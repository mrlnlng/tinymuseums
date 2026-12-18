// The owner's big cast button, in the beige right bar of a sideways phone. Serves a test-hooks bundle,
// opens the pond's fishing view as a guest (so a cast needs no server round trip), and:
//   - screenshots ready / charging / reeling at every phone size the brief names;
//   - does a real hold-and-release through #tm-cast and asserts the cast happened;
//   - asserts the in-scene button is hidden while #tm-cast is shown, and still drawn where the bar is too
//     narrow (844x390, 667x375) or on a tablet / computer;
//   - saves 4x crops of the canvas to inspect sharpness;
//   - writes out/cast-bar/sheet.png: the approved mock next to 844x280 ready and charging.
//
// Usage (only through the shared browser gate):
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-cast-bar.mjs [bundle-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-fish/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/cast-bar')
const mockSheet = '/home/shan/tiny-museum/.omc/handoffs/fish-button/sheet.png'

// Phone rows: every one is a coarse touch device. The owner's exact game area carries the notch/home-bar
// insets. `dom` is the expected outcome of the page's own rule (sideways + fishing + bar >= 2*ring + 16).
const SIZES = [
  { id: '844x280', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21', dom: true },
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true, dom: true },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true, dom: true },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true, dom: false },
  { id: '667x375', w: 667, h: 375, dpr: 3, touch: true, dom: false },
  { id: '1180x820', w: 1180, h: 820, dpr: 2, touch: true, isMobile: false, dom: false },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false, dom: false },
]
const STATES = [
  { id: 'ready', force: 'idle' },
  { id: 'charging', force: 'charging 0.7' },
  { id: 'reeling', force: 'reeling 0.55 0.6' },
]

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const GUEST = { stamps: 0, bait: { worm: 8, shrimp: 0, berry: 0, cupcake: 0 }, streak: 0, chain: { level: 0, pot: 0 },
  lucky: 0, pity: 0, wageredToday: 0, moon: 'other', ownsNet: false,
  odds: { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } } }

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: null })
  if (path === '/api/events' || path === '/api/visit') return res.writeHead(204).end()
  if (path === '/api/wallet') return json(res, 200, { balance: 0, items: [], bait: {}, today: {} })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/guestboard') return json(res, 200, { notes: [], nextCursor: null })
  if (path === '/api/rooms/hall') return json(res, 200, { slug: 'hall', kind: 'hall', published: [], canEdit: false, open: true })
  if (path === '/api/presence/ticket') return json(res, 404, { error: 'off' })
  if (path === '/api/pond/state') return json(res, 200, { ...GUEST, member: null })
  if (path === '/api/pond/special') return json(res, 200, {})
  if (path === '/api/pond/feed') return json(res, 200, { catches: [] })
  if (path === '/api/pond/bounties') return json(res, 200, { day: '2026-12-06', bounties: [] })
  if (path === '/api/pond/dex') return json(res, 200, { entries: {}, totals: { found: 0, possible: 20 } })
  if (path === '/api/pond/photos') return json(res, 200, { photos: [], nextCursor: null })
  if (path === '/api/pond/leaderboard') return json(res, 200, { rows: [], me: null, week: '2026-W49', period: 'week' })
  if (path.startsWith('/api/pond/')) return json(res, 403, { error: 'guest' })
  if (path.startsWith('/api/')) return req.method === 'GET' ? json(res, 404, { error: 'not_found' }) : json(res, 403, { error: 'forbidden' })
  try {
    const file = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(file)
  } catch { res.writeHead(404).end() }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({ args: process.env.TM_GPU
  ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
let page, size, ctx, lines = [], pageErrors = [], lastThumb = null
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
async function waitLine(test, ms = 25000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await sleep(80)
  }
}
const rectKey = (line, key) => {
  const m = new RegExp(`${key}=(-?[\\d.]+),(-?[\\d.]+),(-?[\\d.]+),(-?[\\d.]+)`).exec(line ?? '')
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null
}
const canvasRect = () => page.evaluate(() => {
  const r = document.getElementById('canvas').getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
const domRect = () => page.evaluate(() => {
  const c = document.getElementById('tm-cast')
  const r = c.getBoundingClientRect()
  return { on: c.classList.contains('tm-on'), x: r.x, y: r.y, w: r.width, h: r.height }
})
const layoutW = () => {
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^TM_FISH layout .* w=([\d.]+)/.exec(lines[i])
    if (m) return +m[1]
  }
  return null
}

async function openSize(s) {
  size = s
  ctx = await browser.newContext({
    viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr,
    hasTouch: s.touch, isMobile: s.isMobile !== false && s.touch,
  })
  page = await ctx.newPage()
  lines = []; pageErrors = []; lastThumb = null
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (process.env.ALL) console.log('  >', text)
    if (text.startsWith('TM_')) lines.push(text)
    else if (/^ERROR:(SCRIPT|GUI)/.test(text)) pageErrors.push(text)
    if (text.startsWith('TM_FISH thumb ')) lastThumb = text
  })
  const query = '?tm=1&nodebug=1' + (s.insets ? `&insets=${s.insets}` : '')
  await page.goto(origin + query)
  if (await waitLine('TM_LANDING open', 15000)) {
    await sleep(800)
    await page.keyboard.press('Enter')
    if (!await waitLine('TM_LANDING start', 5000)) throw new Error(`${s.id}: Start Visit did not enter the hall`)
  }
  if (!await waitLine('TM_ROOM enter hall')) throw new Error(`${s.id}: the hall did not load`)
  await hook('__tmRoom', 'pond')
  if (!await waitLine('TM_POND ready')) throw new Error(`${s.id}: the pond room did not load`)
  await waitLine('TM_POND state', 10000)
  await hook('__tmPond', 'fish 1')
  if (!await waitLine('TM_FISH open')) throw new Error(`${s.id}: the fishing view did not open`)
  await sleep(1500)
}

async function force(forceCmd, ms = 700) {
  lines.length = 0
  await hook('__tmFishForce', forceCmd)
  const forced = await waitLine('TM_FISH force ', 5000)
  if (!forced) throw new Error(`${size.id}: the view did not take __tmFishForce = ${forceCmd}`)
  await sleep(ms)
  return forced
}

async function shot(name, dir = join(outRoot, size.id)) {
  await mkdir(dir, { recursive: true })
  const file = join(dir, `${name}.png`)
  await page.screenshot({ path: file })
  return file
}

// The in-scene button's face centre in CSS px, from the GUI's own layout probe.
async function inSceneCentre() {
  const stage = await canvasRect()
  const lw = layoutW() ?? 1024
  const b = rectKey(lastThumb, 'button')
  if (!b) return null
  const k = stage.w / lw
  return { x: stage.x + (b.x + b.w / 2) * k, y: stage.y + (b.y + b.h / 2) * k, r: (b.w / 2) * k }
}
// Sample the pink face above and beside its label. When it is hidden this pixel belongs to the scene.
async function inSceneVisible(file) {
  const c = await inSceneCentre()
  if (!c) return false
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const x = Math.max(0, Math.min(info.width - 1, Math.round((c.x + c.r * 0.38) * size.dpr)))
  const y = Math.max(0, Math.min(info.height - 1, Math.round((c.y - c.r * 0.30) * size.dpr)))
  const i = (y * info.width + x) * info.channels
  const r = data[i], g = data[i + 1], b = data[i + 2]
  if (process.env.ALL) console.log(`  pixel ${x},${y} rgb(${r},${g},${b})`)
  return r > 160 && r > g + 35 && b > g + 12
}

async function captureStates() {
  const dir = join(outRoot, size.id)
  await mkdir(dir, { recursive: true })
  const files = {}
  for (const st of STATES) {
    const forced = await force(st.force)
    await sleep(250)
    files[st.id] = await shot(st.id, dir)
    const text = lines.filter((l) => /^TM_FISH (layout|thumb|dom) /.test(l)).slice(-6)
    await writeFile(join(dir, `${st.id}.txt`), `${forced}\n${text.join('\n')}\n`, 'utf8')
    // A 4x CSS crop (upscaled without smoothing from the device pixels) shows whether the canvas is
    // really rendered at device resolution rather than stretched from a 1x bitmap.
    const live = await domRect()
    if (live.on) {
      const buf = await page.locator('#tm-cast').screenshot()
      await sharp(buf).resize({ width: Math.round(live.w * 4), kernel: 'nearest' }).png().toFile(join(dir, `crop-${st.id}.png`))
    }
  }
  const r = await domRect()
  const inScene = await inSceneVisible(files.ready)
  if (size.dom) {
    check(r.on, `${size.id}: #tm-cast is shown`)
    check(!inScene, `${size.id}: the in-scene button is hidden while #tm-cast is shown`)
    if (size.id === '844x280') check(Math.abs(r.w - 100.8) < 1.5, `${size.id}: #tm-cast is 2x the 50.4px in-scene ring (${r.w.toFixed(1)}px)`)
    const geo = await page.evaluate(() => {
      const c = document.getElementById('canvas').getBoundingClientRect()
      const s = window.get_safe_area ? window.get_safe_area() : { right: 0, bottom: 0 }
      return { canvasRight: c.right, safe: s, w: window.innerWidth, h: window.innerHeight }
    })
    const ml = r.x - geo.canvasRight, mr = geo.w - geo.safe.right - (r.x + r.w)
    const mb = geo.h - geo.safe.bottom - (r.y + r.h)
    check(ml >= 8 && mr >= 8, `${size.id}: 8px bar margins (${ml.toFixed(1)} left, ${mr.toFixed(1)} right)`)
    check(Math.abs(ml - mr) < 0.6, `${size.id}: centred in the usable bar`)
    check(mb >= 8, `${size.id}: 8px above the bottom safe edge (${mb.toFixed(1)}px)`)
  } else {
    check(!r.on, `${size.id}: #tm-cast is not shown`)
    check(inScene, `${size.id}: the in-scene button is still drawn`)
  }
  return { files, dom: r, inScene }
}

// A real touch hold through the page button, with the release timed to land in the charge (not a tap).
async function fullCast(outside = false) {
  await force('idle', 500)
  await page.waitForFunction(() => document.getElementById('tm-cast').classList.contains('tm-on'), null, { timeout: 5000 }).catch(() => {})
  const r = await domRect()
  if (!check(r.on, `${size.id}: the page button is up for a real cast`)) return
  const cdp = await ctx.newCDPSession(page)
  const x = r.x + r.w / 2, y = r.y + r.h / 2
  const how = outside ? 'a release outside the button' : 'a hold-and-release'
  lines.length = 0
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] })
  check(!!(await waitLine('TM_FISH phase charging', 2500)), `${size.id}: a real touch press starts the charge (${how})`)
  await sleep(outside ? 500 : 750)
  if (outside) {
    // Slide off the button before lifting: pointer capture keeps the release attached to the same press.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.max(4, x - 90), y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] })
    await sleep(120)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const cast = await waitLine('TM_FISH cast ', 3000)
  check(!!cast, `${size.id}: ${how} casts (${cast ?? 'no TM_FISH cast'})`)
  check(!!(await waitLine('TM_FISH armed guest', 3000)), `${size.id}: the cast arms the line`)
  await sleep(500)
}

// --- sheet: the approved mock (bottom image) next to our 844x280 ready and charging ----------------
async function holdReel() {
  await force('reeling 0.45 0.45')
  const r = await domRect()
  check(r.on && r.w >= 44, `${size.id}: the reel has a reachable touch target`)
  const stage = await canvasRect()
  const width = layoutW()
  const prompt = [...lines].reverse().find((line) => line.startsWith('TM_FISH text ') && line.includes('"Hold to reel"'))
  const promptPx = Number(prompt?.split(' ').at(-1)) * stage.w / width
  check(promptPx >= 13, `${size.id}: the reel instruction is readable in CSS pixels (${promptPx.toFixed(1)}px)`)
  const meter = [...lines].reverse().find((line) => line.startsWith('TM_FISH rect balance '))
  const [x, , w] = meter?.split(' ').slice(3).map(Number) ?? []
  check(Number.isFinite(x) && stage.x + (x + w) * stage.w / width + 20 < r.x,
    `${size.id}: the held thumb stays clear of the separate meter`)
  const pointer = { x: r.x + r.w / 2, y: r.y + r.h / 2, id: 1, radiusX: 14, radiusY: 14 }
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pointer] })
  const drewPressed = () => window.__tmCast?.wheel && window.__tmCast.pressed
  const waitState = (fn) => page.waitForFunction(fn, null, { timeout: 2500 }).then(() => true).catch(() => false)
  check(await waitState(drewPressed), `${size.id}: the wheel responds immediately to a real touch hold`)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...pointer, x: r.x - 10 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(await waitState(() => window.__tmCast?.wheel && !window.__tmCast.pressed),
    `${size.id}: releasing outside the wheel eases the tension`)
}

async function buildSheet(shots) {
  const mock = await sharp(mockSheet).extract({ left: 0, top: 430, width: 1266, height: 430 }).resize(844, 280, { fit: 'cover' }).png().toBuffer()
  const files = [['owner mock — 2x', mock], ['ready', await sharp(shots.ready).resize(844, 280).png().toBuffer()], ['charging 70%', await sharp(shots.charging).resize(844, 280).png().toBuffer()]]
  const pad = 16, head = 40, cap = 26, w = 844, h = 280
  const W = pad + files.length * (w + pad)
  const H = head + pad + h + cap
  const labels = []
  const cells = []
  for (let i = 0; i < files.length; i++) {
    const x = pad + i * (w + pad), y = head + pad
    cells.push({ input: files[i][1], left: x, top: y })
    labels.push(`<text x="${x}" y="${y + h + 19}" fill="#fff8ee" font-family="system-ui,sans-serif" font-size="16" font-weight="600">${files[i][0]}</text>`)
  }
  const bg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="${W}" height="${H}" fill="#151311"/>` +
    `<text x="${pad}" y="26" fill="#fff8ee" font-family="system-ui,sans-serif" font-size="20" font-weight="700">Tiny Museum — cast button in the right bar — 844x280 @3x, insets 47,47,0,21</text>` +
    labels.join('') + '</svg>')
  await sharp(bg).composite(cells).png().toFile(join(outRoot, 'sheet.png'))
}

await mkdir(outRoot, { recursive: true })
const report = []
const shotsBySize = {}
for (const s of SIZES) {
  await openSize(s)
  // Wait for the page's own decision, or prove it never comes.
  const domUp = await page.waitForFunction(() => document.getElementById('tm-cast').classList.contains('tm-on'), null, { timeout: 4000 }).then(() => true).catch(() => false)
  if (s.dom) {
    check(domUp, `${s.id}: the page button comes up`)
    await waitLine('TM_FISH dom on', 4000)
  } else {
    await sleep(700)
  }
  const { files, dom, inScene } = await captureStates()
  shotsBySize[s.id] = files
  if (s.dom) {
    await fullCast()
    if (s.id === '844x280') {
      await fullCast(true)
      await holdReel()
    }
  }
  else {
    check(!domUp, `${s.id}: no page button`)
    check(!(await waitLine('TM_FISH dom on', 500)), `${s.id}: the GUI never hands the button to the page`)
  }
  const bad = pageErrors.filter((e) => !/Failed to load resource/.test(e) && !/Empty resource path/.test(e) && !/^INFO:GRAPHICS/.test(e))
  report.push({ size: s.id, dom, inScene, files, errors: bad })
  console.log(`ok   ${s.id}: ${s.dom ? 'DOM button' : 'in-scene button'}${bad.length ? ` (${bad.length} page errors)` : ''}`)
  if (bad.length) console.log(bad.slice(0, 4).join('\n'))
  await ctx.close()
}

if (shotsBySize['844x280']) await buildSheet(shotsBySize['844x280'])
await writeFile(join(outRoot, 'report.json'), JSON.stringify(report, null, 2), 'utf8')
console.log(`shots: ${outRoot}/<size>/*.png; sheet: ${outRoot}/sheet.png`)
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
