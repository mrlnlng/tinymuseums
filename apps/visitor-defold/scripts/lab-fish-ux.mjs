// The pond fishing view's thumb-dock lab. Serves a test-hooks HTML5 bundle, opens the fishing view through
// window.__tmPond = 'fish 1', forces each presentation state through the hooks-only window.__tmFishForce,
// and screenshots it at every phone, tablet and desktop size the brief names. One captioned contact sheet
// per size lands in out/fish-ux/<before|after>/<size>/contact.png.
//
// Usage (only through the shared browser gate):
//   bash .omc/gate/gate.sh node scripts/lab-fish-ux.mjs [bundle-dir] [before|after]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks-fish/TinyMuseums')
const label = process.argv[3] ?? 'after'
const outRoot = join(app, 'out/fish-ux', label)

// The sizes the brief asks for. dpr 3 coarse touch for every phone; tablets are coarse too; desktops are not.
const SIZES = [
  { id: '844x280', w: 844, h: 280, dpr: 3, touch: true, insets: '47,47,0,21' }, // the owner's exact game area
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true },
  { id: '844x390', w: 844, h: 390, dpr: 3, touch: true },
  { id: '667x375', w: 667, h: 375, dpr: 3, touch: true },
  { id: '1180x820', w: 1180, h: 820, dpr: 2, touch: true },
  { id: '1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false },
  { id: '1920x1080', w: 1920, h: 1080, dpr: 1, touch: false },
]
const STATES = [
  { id: 'ready', force: 'idle' },
  { id: 'charging', force: 'charging 0.7' },
  { id: 'bite', force: 'bite' },
  { id: 'reeling', force: 'reeling 0.55 0.6' },
  { id: 'caught', force: 'reveal crab uncommon shiny 14.2 no 7' },
  { id: 'bait-pouch', force: 'pouch' },
  { id: 'net-mode', force: 'net' },
]

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
const POND = { stamps: 230, bait: { worm: 0, shrimp: 5, berry: 2, cupcake: 0 }, streak: 3, chain: { level: 0, pot: 0 },
  lucky: 2, pity: 42, wageredToday: 0, moon: 'other', ownsNet: true,
  odds: { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } } }
const member = 'm-fish-ux'
let pageErrors = []
let lines = []

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: { id: member } })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/wallet') return json(res, 200, { balance: 5, items: [], bait: {}, today: {} })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path === '/api/pond/state') return json(res, 200, { ...POND, member })
  if (path === '/api/pond/special') return json(res, 200, {})
  if (path === '/api/pond/feed') return json(res, 200, { catches: [] })
  if (path.startsWith('/api/pond/')) return json(res, 200, {})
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
async function waitLine(test, ms = 25000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await sleep(80)
  }
}
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])

let page
let failed = 0
let lastThumb = null
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }
const rectKey = (line, key) => {
  const m = new RegExp(`${key}=(-?[\\d.]+),(-?[\\d.]+),(-?[\\d.]+),(-?[\\d.]+)`).exec(line ?? '')
  return m ? { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } : null
}
const rectLine = (name) => {
  const hit = [...lines].reverse().find((l) => l.startsWith(`TM_FISH rect ${name} `))
  if (!hit) return null
  const m = hit.match(/-?\d+\.\d+/g)
  return m ? { x: +m[0], y: +m[1], w: +m[2], h: +m[3] } : null
}
// CSS position and scale of the stage canvas: the engine lays out at its desktop stage size (1024x576
// on a shrunk phone) and the page scales that stage into the viewport.
const canvasOffset = () => page.evaluate(() => {
  const r = document.getElementById('canvas').getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
const clickRect = async (r, off) => {
  await page.mouse.click(off.x + (r.x + r.w / 2) * off.scale, off.y + (r.y + r.h / 2) * off.scale)
}
async function openSize(size) {
  const ctx = await browser.newContext({
    viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch,
  })
  page = await ctx.newPage()
  pageErrors = []
  lines = []
  lastThumb = null
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (process.env.ALL) console.log('  >', text)
    if (text.startsWith('TM_')) lines.push(text)
    else if (/ERROR|SCRIPT|lua/i.test(text)) pageErrors.push(text)
    if (text.startsWith('TM_FISH thumb ')) lastThumb = text
  })
  // Test-hook pages open straight into the room; the safe-area override needs ?tm=1 too.
  const query = '?tm=1&nodebug=1' + (size.insets ? `&insets=${size.insets}` : '')
  await page.goto(origin + query)
  // Gamma's bundle opens on the landing page; Enter is the same Start Visit path the smoke test uses.
  if (await waitLine('TM_LANDING open', 15000)) {
    await sleep(1000)
    await page.keyboard.press('Enter')
    if (!await waitLine('TM_LANDING start', 5000)) throw new Error(`${size.id}: Start Visit did not enter the hall`)
  }
  if (!await waitLine('TM_ROOM enter hall')) throw new Error(`${size.id}: the hall did not load`)
  await hook('__tmRoom', 'pond')
  if (!await waitLine('TM_POND ready')) throw new Error(`${size.id}: the pond room did not load`)
  await waitLine('TM_POND state', 10000)
  await hook('__tmPond', 'fish 1')
  if (!await waitLine('TM_FISH open')) throw new Error(`${size.id}: the fishing view did not open`)
  await sleep(1200)
  if (!lines.some((l) => l.startsWith('TM_FISH phase'))) {
    console.log(`${size.id}: no TM_FISH phase probes after open; last fishing lines:`)
    console.log(lines.filter((l) => l.startsWith('TM_FISH')).slice(-12).join('\n'))
    console.log(lines.slice(-8).join('\n'))
  }
  return ctx
}

async function force(force, ms = 650) {
  lines.length = 0
  await hook('__tmFishForce', force)
  const forced = await waitLine('TM_FISH force ', 4000)
  if (!forced) {
    console.log(`force failed: ${force}`)
    console.log(lines.filter((l) => l.startsWith('TM_FISH')).slice(-20).join('\n'))
    console.log(lines.slice(-10).join('\n'))
    console.log('page errors:', pageErrors.slice(0, 5).join(' | '))
    throw new Error(`the view did not take __tmFishForce = ${force}`)
  }
  await sleep(ms)
  return forced
}

async function shotState(size, state, dir) {
  const forced = await force(state.force)
  const probe = lines.filter((l) => /^TM_FISH (layout|rect|thumb|gauge) /.test(l)).slice(-12)
  const file = join(dir, `${state.id}.png`)
  await page.screenshot({ path: file })
  await writeFile(join(dir, `${state.id}.txt`), `${forced}\n${probe.join('\n')}\n`, 'utf8')
  return file
}

// A captioned contact sheet: every state scaled to fit its cell, two columns, dark museum paper.
async function contact(size, dir, files) {
  const cols = 2
  const pad = 18, header = 34, caption = 24
  const maxW = cols === 1 ? 900 : 860
  const cellW = Math.min(maxW, Math.floor((1760 - pad * (cols + 1)) / cols))
  const cellH = Math.round(cellW * size.h / size.w)
  const rows = Math.ceil(files.length / cols)
  const W = pad + cols * (cellW + pad)
  const H = header + pad + rows * (cellH + caption + pad)
  const cells = []
  const labels = []
  for (let i = 0; i < files.length; i++) {
    const col = i % cols, row = Math.floor(i / cols)
    const x = pad + col * (cellW + pad), y = header + pad + row * (cellH + caption + pad)
    const buf = await sharp(files[i]).resize({ width: cellW, height: cellH, fit: 'inside', background: '#1f1c19' }).png().toBuffer()
    const meta = await sharp(buf).metadata()
    cells.push({ input: buf, left: x + Math.round((cellW - meta.width) / 2), top: y + Math.round((cellH - meta.height) / 2) })
    labels.push(`<text x="${x}" y="${y + cellH + 18}" fill="#fff8ee" font-family="system-ui,sans-serif" font-size="15" font-weight="600">${STATES[i].id}</text>`)
  }
  const bg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">` +
    `<rect width="${W}" height="${H}" fill="#151311"/>` +
    `<text x="${pad}" y="24" fill="#fff8ee" font-family="system-ui,sans-serif" font-size="20" font-weight="700">` +
    `pond fishing thumb dock — ${label} — ${size.id} (${size.w}x${size.h} @${size.dpr}x${size.touch ? ', touch' : ''})</text>` +
    labels.join('') + '</svg>')
  const out = join(dir, 'contact.png')
  await sharp(bg).composite(cells).png().toFile(out)
  return out
}

await mkdir(outRoot, { recursive: true })
const report = []
// Real input on the new dock, at the smallest phone: the action casts, the bait button opens the pouch,
// "Bait shop" hands over to the pond's shop, and the catch card's Journal opens the fish journal.
async function verifyInputs(size) {
  const thumbLine = () => lines.filter((l) => l.startsWith('TM_FISH thumb')).at(-1) || lastThumb
  const stage = await canvasOffset()
  await force('rod'); await waitLine('TM_FISH thumb', 2500)
  const tl = thumbLine()
  const layoutW = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? stage.w)
  const off = { x: stage.x, y: stage.y, scale: stage.w / layoutW }
  const button = rectKey(tl, 'button')
  check(!!button, `${size.id}: the action button rect is reported`)
  if (button) {
    lines.length = 0
    await clickRect(button, off)
    check(!!(await waitLine('TM_FISH phase charging', 3000)), `${size.id}: a real click on the cast button starts the meter`)
    await force('rod'); await waitLine('TM_FISH thumb', 2500)
    lines.length = 0
    await page.touchscreen.tap(off.x + (button.x + button.w / 2) * off.scale, off.y + (button.y + button.h / 2) * off.scale)
    check(!!(await waitLine('TM_FISH phase charging', 3000)), `${size.id}: a real touch tap on the cast button starts the meter`)
  }
  await force('rod'); await waitLine('TM_FISH thumb', 2500)
  const bait = rectKey(thumbLine(), 'bait')
  check(!!bait, `${size.id}: the bait button rect is reported`)
  if (bait) {
    lines.length = 0
    await clickRect(bait, off)
    check(!!(await waitLine('TM_FISH pouch true', 3000)), `${size.id}: the bait button opens the pouch`)
    await sleep(250)
    const shot = rectLine('shot')
    check(!!shot, `${size.id}: the Call your shot link rect is reported`)
    if (shot) {
      await clickRect(shot, off)
      check(!!(await waitLine('TM_FISH picker', 3000)), `${size.id}: Call your shot opens the wager picker`)
      await sleep(500)
      await page.screenshot({ path: join(outRoot, size.id, 'wager.png') })
      await page.keyboard.press('Escape')
      await sleep(500)
      lines.length = 0
      await clickRect(bait, off)
      await waitLine('TM_FISH pouch true', 3000)
      await sleep(250)
    }
    const shop = rectLine('shop')
    check(!!shop, `${size.id}: the Bait shop link rect is reported`)
    if (shop) {
      console.log(`  shop rect ${JSON.stringify(shop)} scale ${off.scale} -> click ${off.x + (shop.x + shop.w / 2) * off.scale},${off.y + (shop.y + shop.h / 2) * off.scale}`)
      await clickRect(shop, off)
      const reached = await waitLine('TM_FISH open_panel fishmonger', 4000)
      if (!reached) console.log('  after shop click:', lines.filter((l) => /^TM_FISH (at|tap|pouch|open_panel)/.test(l)).slice(-12).join(' | '))
      check(!!reached, `${size.id}: Bait shop hands over to the pond's shop`)
      check(!!(await waitLine('TM_POND panel fishmonger', 4000)), `${size.id}: the bait shop panel opens`)
    }
  }
  await page.keyboard.press('Escape')
  await sleep(700)
  await hook('__tmPond', 'fish 1')
  if (!await waitLine('TM_FISH open', 20000)) { check(false, `${size.id}: the fishing view reopens after the shop`); return }
  await sleep(800)
  await force('reveal crab uncommon shiny 14.2 no 7')
  const journal = rectLine('journal')
  check(!!journal, `${size.id}: the Journal button rect is reported`)
  if (journal) {
    console.log(`  journal rect ${JSON.stringify(journal)} scale ${off.scale} -> click ${off.x + (journal.x + journal.w / 2) * off.scale},${off.y + (journal.y + journal.h / 2) * off.scale}`)
    await clickRect(journal, off)
    const reached = await waitLine('TM_FISH open_panel fishdex', 4000)
    if (!reached) console.log('  after journal click:', lines.filter((l) => /^TM_FISH (at|tap|open_panel|kept)/.test(l)).slice(-12).join(' | '))
    check(!!reached, `${size.id}: the catch card's Journal hands over to the journal`)
    check(!!(await waitLine('TM_POND panel fishdex', 4000)), `${size.id}: the fish journal panel opens`)
  }
}

const sizes = process.env.SIZES ? SIZES.filter((s) => process.env.SIZES.split(',').includes(s.id)) : SIZES
for (const size of sizes) {
  const dir = join(outRoot, size.id)
  await mkdir(dir, { recursive: true })
  const ctx = await openSize(size)
  const files = []
  for (const state of STATES) files.push(await shotState(size, state, dir))
  const sheet = await contact(size, dir, files)
  if (size.id === '828x309' || size.id === '757x283') await verifyInputs(size)
  const bad = pageErrors.filter((e) => !/Failed to load resource/.test(e))
  report.push({ size: size.id, states: STATES.map((s) => s.id), contact: sheet, errors: bad })
  console.log(`ok   ${label} ${size.id}: ${STATES.length} states -> ${sheet}${bad.length ? ` (${bad.length} page errors)` : ''}`)
  if (bad.length) console.log(bad.slice(0, 3).join('\n'))
  await ctx.close()
}
await writeFile(join(outRoot, 'report.json'), JSON.stringify(report, null, 2), 'utf8')
console.log(`contact sheets: ${outRoot}/<size>/contact.png`)
await browser.close()
server.close()
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
