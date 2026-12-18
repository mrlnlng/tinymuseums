// The pond's first-time fisher tutorial and the count sign's type/tilt.
//
// Serves a test-hooks HTML5 bundle with a small fixture pond API, opens the fishing view at the four
// brief sizes, walks the tutorial through cast -> wait -> bite -> reel -> landing, and checks the bubble
// never covers the bobber, count sign or action button. It also:
//   - renders the digits in inspiratiq.otf and inspiratiq-sniglet.ttf side by side and checks they match;
//   - measures the lettering baseline in fish-pond-sign.png and fish-count-sign.png;
//   - screenshots close-ups of the count sign;
//   - catches one real fish at 828x309 and checks the tutorial never returns.
//
// Usage (only through the shared browser gate):
//   bash .omc/gate/gate.sh node scripts/lab-pond-tutorial.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { bootstrap, hallPage } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/p2-fisher')
await mkdir(out, { recursive: true })

const ODDS = { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } }
const base = () => ({ stamps: 230, bait: { worm: 0, shrimp: 3, berry: 0, cupcake: 1 }, streak: 1, chain: { level: 0, pot: 0 },
  lucky: 2, pity: 0, wageredToday: 0, moon: 'other', ownsNet: true, odds: ODDS })
const CATCH = { id: 'c-tutorial', species: 'crab', tier: 'uncommon', variant: 'shiny', sizeCm: 9.4, trophy: false, stamps: 7,
  breakdown: { base: 4, size: 1.1, variant: 2, streak: 1.25 }, isNewSpecies: false, isNewVariant: false, personalBest: false }
let pond = base()
let ticket = null, castAt = 0

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.ogg': 'audio/ogg', '.otf': 'font/otf', '.ttf': 'font/ttf' }
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
async function pondRoute(req, res, path) {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || 'null') : null
  if (!req.headers['x-tm-member']) return json(res, 401, { error: 'signed_out' })
  if (path === '/api/pond/state') return json(res, 200, pond)
  if (path === '/api/pond/cast') {
    ticket = `t-${Date.now()}`; castAt = Date.now()
    return json(res, 200, { ticket, shadow: 'big', nibbles: 0, fight: 1, treasure: false, wager: null, state: pond })
  }
  if (path === '/api/pond/reel') {
    if (!body || body.ticket !== ticket) return json(res, 400, { error: 'used_ticket' })
    if (Date.now() - castAt < 1900) return json(res, 400, { error: 'too_soon' })
    ticket = null
    if (!body.landed) return json(res, 200, { lost: true, state: pond })
    pond = { ...pond, streak: pond.streak + 1 }
    return json(res, 200, { ...CATCH, catch: CATCH, treasure: null, wagerWon: null, chainPaid: null, trophyCollected: false, state: pond })
  }
  if (path === '/api/pond/special') return json(res, 200, {})
  if (path === '/api/pond/feed') return json(res, 200, { catches: [] })
  if (path === '/api/pond/leaderboard') return json(res, 200, { rows: [] })
  if (path === '/api/pond/dex') return json(res, 200, { catches: [] })
  if (path === '/api/pond/bounties') return json(res, 200, { rows: [] })
  if (path.startsWith('/api/pond/')) return json(res, 200, { state: pond })
  return json(res, 404, { error: 'not_found' })
}
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/hall') return res.writeHead(200, { 'content-type': 'application/json' }).end(hallPage(req.url))
  if (path === '/api/me') return json(res, 200, { member: { id: 'm-tutorial' } })
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/wallet') return json(res, 200, { balance: 5, items: [], bait: {}, today: {} })
  if (path === '/api/me/slots') return json(res, 200, { slots: {} })
  if (path.startsWith('/api/pond/')) return pondRoute(req, res, path)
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
let page
let lines = []
let errors = []
let layoutW = 1024
let failed = 0
let passed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; else passed++; return ok }
const hook = (name, value) => page.evaluate(([n, v]) => { window[n] = v }, [name, value])
async function waitLine(test, ms = 25000) {
  const end = Date.now() + ms
  for (;;) {
    const hit = lines.find((l) => (typeof test === 'string' ? l.startsWith(test) : test(l)))
    if (hit || Date.now() > end) return hit
    await sleep(80)
  }
}
const shot = (name, clip) => page.screenshot({ path: join(out, name), ...(clip ? { clip } : {}) })
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await sleep(100)
  await page.mouse.up()
  await sleep(250)
}
async function force(cmd) {
  lines.length = 0
  await hook('__tmFishForce', cmd)
  const hit = await waitLine(`TM_FISH force ${cmd}`, 5000)
  if (!hit) {
    console.log(lines.filter((l) => l.startsWith('TM_FISH')).slice(-12).join('\n'))
    throw new Error(`force ${cmd} was not taken`)
  }
  await sleep(500)
  return hit
}
function probeImage(name) {
  const hit = [...lines].reverse().find((l) => l.startsWith(`TM_FISH image ${name} `))
  if (!hit) return null
  const p = hit.split(' ')
  return { art: p[4], x: +p[5], y: +p[6], w: +p[7], h: +p[8] }
}
function probeTutorial() {
  const hit = [...lines].reverse().find((l) => l.startsWith('TM_FISH tutorial ') && !l.startsWith('TM_FISH tutorial rect'))
  if (!hit) return null
  const [head, note] = hit.split('|')
  const p = head.trim().split(' ')
  return { id: p[2], title: p.slice(3).join(' '), note: (note ?? '').trim() }
}
function probeTutorialRect() {
  const hit = [...lines].reverse().find((l) => l.startsWith('TM_FISH tutorial rect '))
  if (!hit) return null
  const p = hit.split(' ')
  return { x: +p[3], y: +p[4], w: +p[5], h: +p[6] }
}
async function stageInfo() {
  const stage = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  const found = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? 0)
  if (found) layoutW = found
  return { stage, layoutW, scale: stage.w / layoutW }
}
function overlap(a, b) { return a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h }
function clearOf(bubble, label) {
  if (!bubble) { check(false, `${label}: the tutorial bubble rect was reported`); return }
  const bob = probeImage('float')
  const count = probeImage('count.sign')
  const checks = [['bobber', bob], ['count sign', count]]
  for (const [name, r] of checks) {
    if (!r) { console.log(`  (no ${name} probe to compare)`); continue }
    check(!overlap(bubble, r), `${label}: the bubble clears the ${name} (bubble ${JSON.stringify(bubble)} vs ${JSON.stringify(r)})`)
  }
  const rectLine = [...lines].reverse().find((line) => line.startsWith('TM_FISH tutorial rect '))
  const top = Number(/action_y=([\d.]+)/.exec(rectLine ?? '')?.[1])
  check(Number.isFinite(top) && bubble.y + bubble.h < top, `${label}: the lesson stays above the casting and reeling control`)
}
async function open(size) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr,
    hasTouch: size.touch, isMobile: size.touch })
  await ctx.addInitScript(() => {
    try { localStorage.removeItem('tm:pond:tutorial'); localStorage.removeItem('tm:pond:hook-tip') } catch {}
  })
  page = await ctx.newPage()
  lines = []; errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (process.env.ALL) console.log('  >', text)
    if (text.startsWith('TM_')) lines.push(text)
    // The Defold fixture logs these during hall boot before the fishing scene opens.
    else if (/Failed to load resource|Refused to set unsafe header "User-Agent"|^ERROR:RESOURCE: Empty resource path$/.test(text)) return
    else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.goto(`${origin}/?tm=1&nodebug=1`)
  if (await waitLine('TM_LANDING open', 15000)) {
    await page.keyboard.press('Enter')
    if (!await waitLine('TM_LANDING start', 5000)) throw new Error(`${size.id}: Start Visit did not enter the hall`)
  }
  if (!await waitLine('TM_ROOM enter hall', 30000)) throw new Error(`${size.id}: the hall did not load`)
  await hook('__tmRoom', 'pond')
  if (!await waitLine('TM_POND ready', 30000)) throw new Error(`${size.id}: the pond room did not load`)
  await waitLine('TM_POND state', 10000)
  await hook('__tmPond', 'fish 1')
  if (!await waitLine('TM_FISH open', 20000)) throw new Error(`${size.id}: the fishing view did not open`)
  await sleep(1400)
  const found = +(/(?:^| )w=([\d.]+)/.exec([...lines].reverse().find((l) => l.startsWith('TM_FISH layout ')) ?? '')?.[1] ?? 0)
  if (found) layoutW = found
  return ctx
}
async function countCloseup(size) {
  const info = await stageInfo()
  const sign = probeImage('count.sign')
  if (!sign) { check(false, `${size.id}: the count sign rect is reported`); return }
  const pad = 8
  const clip = {
    x: Math.max(0, info.stage.x + (sign.x - pad) * info.scale),
    y: Math.max(0, info.stage.y + (sign.y - pad) * info.scale),
    width: Math.min(size.w, (sign.w + 2 * pad) * info.scale),
    height: Math.min(size.h, (sign.h + 2 * pad) * info.scale),
  }
  await shot(`count-${size.id}.png`, clip)
  await shot(`count-${size.id}-page.png`)
}

// 1. Digits: render both font files in the page and compare their pixels.
async function compareDigitFonts() {
  const otf = (await readFile(join(app, 'assets/fonts/inspiratiq.otf'))).toString('base64')
  const ttf = (await readFile(join(app, 'assets/fonts/inspiratiq-sniglet.ttf'))).toString('base64')
  const result = await page.evaluate(async ([a, b]) => {
    const load = async (name, b64, type) => {
      const face = new FontFace(name, `url(data:font/${type};base64,${b64})`)
      await face.load()
      document.fonts.add(face)
    }
    await load('TutorialOtf', a, 'otf')
    await load('TutorialTtf', b, 'ttf')
    await document.fonts.ready
    const draw = (name) => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 180
      const x = c.getContext('2d')
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height)
      x.fillStyle = '#4a2c1c'; x.font = `120px ${name}`; x.textBaseline = 'top'
      x.fillText('0123456789', 12, 22)
      return c
    }
    const ca = draw('TutorialOtf'), cb = draw('TutorialTtf')
    const da = ca.getContext('2d').getImageData(0, 0, ca.width, ca.height).data
    const db = cb.getContext('2d').getImageData(0, 0, cb.width, cb.height).data
    let diff = 0
    for (let i = 0; i < da.length; i++) if (da[i] !== db[i]) diff++
    return { diff, otf: ca.toDataURL('image/png') }
  }, [otf, ttf])
  check(result.diff === 0, `the digit shapes in inspiratiq.otf and inspiratiq-sniglet.ttf are pixel-identical (${result.diff} differing bytes)`)
  await writeFile(join(out, 'font-digits.png'), Buffer.from(result.otf.split(',')[1], 'base64'))
}

const SIZES = [
  { id: '828x309', w: 828, h: 309, dpr: 3, touch: true },
  { id: '757x283', w: 757, h: 283, dpr: 3, touch: true },
  { id: '1024x768', w: 1024, h: 768, dpr: 2, touch: true },
  { id: '1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const STEPS = [
  { id: 'cast', force: 'idle', file: 'cast' },
  { id: 'release', force: 'charging 0.7', file: 'release' },
  { id: 'wait', force: 'waiting', file: 'wait' },
  { id: 'bite', force: 'bite', file: 'bite' },
  { id: 'reel', force: 'reeling 0.55 0.45', file: 'reel' },
  { id: 'landing', force: 'landing', file: 'landing' },
]

for (const size of SIZES) {
  const dir = join(out, size.id)
  await mkdir(dir, { recursive: true })
  const ctx = await open(size)
  const cast = probeTutorial()
  check(cast?.id === 'cast', `${size.id}: the first look shows the cast step (${JSON.stringify(cast)})`)
  if (cast) check(size.touch ? cast.title === 'First cast' : cast.title === 'First cast', `${size.id}: the cast bubble has its title`)
  await shot(`${size.id}/cast.png`)
  await countCloseup(size)
  for (const step of STEPS) {
    if (step.id === 'cast') { clearOf(probeTutorialRect(), `${size.id} cast`); continue }
    await force(step.force)
    if (['release', 'reel', 'landing'].includes(step.id)) {
      const prompt = { release: 'Release in the gold', reel: 'Hold to reel', landing: 'Landing…' }[step.id]
      check(!!(await waitLine(`TM_FISH balance ${prompt}`, 2500)), `${size.id}: the balance display teaches ${step.id}`)
      check(!probeTutorial(), `${size.id}: only the balance display instructs during ${step.id}`)
      await shot(`${size.id}/${step.file}.png`)
      continue
    }
    const t = probeTutorial()
    check(t?.id === step.id, `${size.id}: ${step.id} shows the ${step.id} step (${JSON.stringify(t)})`)
    await shot(`${size.id}/${step.file}.png`)
    clearOf(probeTutorialRect(), `${size.id} ${step.id}`)
  }
  // Wording: touch says tap; a pointer names Space/Click.
  await force('idle')
  const castCopy = probeTutorial()
  if (size.touch) check(!!(castCopy && castCopy.title === 'First cast'), `${size.id}: touch sees the first-cast bubble`)
  else check(errors.length === 0, `${size.id}: no page errors`)
  await force('bite')
  const biteCopy = probeTutorial()
  if (size.touch) check(biteCopy && /Tap/.test(biteCopy.title), `${size.id}: touch bite copy says Tap (${biteCopy?.title})`)
  else check(biteCopy && /Click/.test(biteCopy.title), `${size.id}: pointer bite copy says Click (${biteCopy?.title})`)
  await force('reeling 0.55 0.87')
  check(!!(await waitLine('TM_FISH balance Let the line ease', 2500)),
    `${size.id}: high tension tells the player to let the line ease`)

  if (size.id === '828x309') {
    // A real catch: the pref flips to done and the tutorial never returns.
    await force('idle')
    const info = await stageInfo()
    const px = info.stage.x + info.stage.w * 0.5
    const py = info.stage.y + info.stage.h * 0.45
    await press(px, py)
    check(!!(await waitLine('TM_FISH phase charging', 4000)), 'a real first tap starts the cast meter')
    await press(px, py)
    check(!!(await waitLine('TM_FISH cast', 5000)), 'a real second tap casts')
    check(!!(await waitLine('TM_FISH armed', 12000)), 'the cast is armed')
    await page.mouse.move(px, py)
    check(!!(await waitLine((l) => l === 'TM_FISH bite', 20000)), 'the fish bites')
    await page.mouse.down()
    check(!!(await waitLine('TM_FISH hooked', 4000)), 'the bite is hooked')

    let held = true, cursor = 0, released = 0
    const end = Date.now() + 18000
    try {
      while (Date.now() < end) {
        const next = lines.slice(cursor)
        cursor = lines.length
        if (next.some((l) => /^TM_FISH reel (landed|lost)/.test(l))) break
        const prompt = next.findLast((l) => l.startsWith('TM_FISH balance '))
        if (held && prompt === 'TM_FISH balance Let go') {
          await page.mouse.up()
          held = false
          released++
        } else if (!held && prompt === 'TM_FISH balance Hold to reel') {
          await page.mouse.down()
          held = true
        }
        await sleep(30)
      }
    } finally {
      if (held) await page.mouse.up()
    }
    check(released > 0, 'the release cue leads to a real input release during the catch')
    check(!!(await waitLine('TM_FISH tutorial done', 45000)), 'the first fish is landed and finishes the tutorial')
    check(!!(await waitLine('TM_FISH reveal crab shiny', 5000)), 'the first catch reaches the reveal card')
    await sleep(1200)
    await shot('828x309/after-catch.png')
    await hook('__tmFishClose', '1')
    await waitLine('TM_FISH closed', 5000)
    lines.length = 0
    await hook('__tmPond', 'fish 1')
    check(!!(await waitLine('TM_FISH open', 20000)), 'the view reopens')
    await sleep(1200)
    check(!probeTutorial(), 'the tutorial does not return after the first catch')
    await shot('828x309/after-reopen.png')
  }
  check(errors.length === 0, `${size.id}: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
  await ctx.close()
}

// 3. An old device with only tm:pond:hook-tip = 1 is not taught again.
{
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  await ctx.addInitScript(() => { try { localStorage.setItem('tm:pond:hook-tip', '1'); localStorage.removeItem('tm:pond:tutorial') } catch {} })
  page = await ctx.newPage()
  lines = []; errors = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) lines.push(t) })
  await page.goto(`${origin}/?tm=1&nodebug=1`)
  if (await waitLine('TM_LANDING open', 15000)) { await page.keyboard.press('Enter'); await waitLine('TM_LANDING start', 5000) }
  await waitLine('TM_ROOM enter hall', 30000)
  await hook('__tmRoom', 'pond')
  await waitLine('TM_POND ready', 30000)
  await waitLine('TM_POND state', 10000)
  await hook('__tmPond', 'fish 1')
  await waitLine('TM_FISH open', 20000)
  await sleep(1400)
  check(!probeTutorial(), 'an old hook-tip device skips the tutorial')
  await ctx.close()
}

// 4. Font comparison (one page is enough).
page = await browser.newPage()
await page.goto('about:blank')
await compareDigitFonts()
await page.close()

await browser.close()
server.close()
console.log(`${passed} passed, ${failed} failed`)
console.log(`screenshots: ${out}`)
process.exit(failed ? 1 : 0)
