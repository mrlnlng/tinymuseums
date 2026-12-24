// The Costume Atelier's bag at every standard size: tags, trying on, the bag, buying, short of stamps, a guest.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-atelier-bag.mjs <out-dir>   (ONLY=390x844,...)
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { chromium } from 'playwright'
import { bootstrap, hallPage, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.env.BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[2]
if (!out) throw new Error('an out dir is needed')
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const MEMBER = '11111111-1111-4111-8111-111111111111'

const PRICES = { 'costume:kiki': 120, 'bow:kiki': 60, 'bow:lure-hat': 60, 'bow:flower-crown': 60, 'costume:cowboy-boots': 60 }
let origin, state
function reset(o = {}) { state = { balance: 771, items: ['costume:cowboy-boots'], buys: [], member: true, slot: null, ...o } }
const wallet = () => ({ balance: state.balance, items: state.items, bait: {}, today: { coin: 0, games: 0, note: 0 } })

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  let raw = ''
  for await (const c of req) raw += c
  const body = raw.startsWith('{') ? JSON.parse(raw) : {}
  if (path === '/api/bootstrap') return json(200, JSON.parse(bootstrap()))
  if (path === '/api/me') return json(200, { member: state.member ? { id: MEMBER, email: 'lab@example.test' } : null })
  if (path === '/api/me/slots') return json(200, { slots: state.slot ? { outfit: state.slot } : {} })
  if (path === '/api/me/slots/outfit') { state.slot = { version: body.version, doc: body.doc }; return json(200, state.slot) }
  if (path === '/api/wallet') return state.member ? json(200, wallet()) : json(401, { error: 'signed_out' })
  if (path === '/api/wallet/buy') {
    const ids = body.itemIds ?? [body.itemId], total = ids.reduce((n, id) => n + PRICES[id], 0)
    state.buys.push(body)
    if (total > state.balance) return json(402, { error: 'insufficient' })
    if (body.maxPrice !== undefined && total > body.maxPrice) return json(409, { error: 'price_changed' })
    state.balance -= total; state.items = [...state.items, ...ids]
    return json(200, wallet())
  }
  if (path === '/api/hall') { const b = hallPage(req.url); return b ? res.writeHead(200, { 'content-type': 'application/json' }).end(b) : res.writeHead(400).end() }
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path === '/api/presence/ticket') return json(403, { error: 'no' })
  if (path === '/api/ping') return res.writeHead(204).end()
  if (path.startsWith('/api/')) return req.method === 'POST' ? res.writeHead(204).end() : json(200, {})
  for (const f of [join(root, path), join(app, 'assets', path)]) {
    try { const b = await readFile(f); return res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(b) } catch {}
  }
  res.writeHead(404).end()
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
origin = `http://127.0.0.1:${server.address().port}`

const SIZES = [[844, 280], [828, 309], [757, 283], [844, 390], [667, 375], [375, 667], [390, 844], [430, 932], [1180, 820], [1024, 768], [1366, 768], [1920, 1080]]
  .filter(([w, h]) => !process.env.ONLY || process.env.ONLY.split(',').includes(`${w}x${h}`))
const want = (part) => !process.env.PARTS || process.env.PARTS.split(',').includes(part)
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

async function run([w, h], guest) {
  reset(guest ? { member: false } : {})
  const id = `${w}x${h}`, touch = Math.min(w, h) < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  if (!guest) await ctx.addInitScript((m) => { try { localStorage.setItem('tm_member', m) } catch {} }, MEMBER)
  const page = await ctx.newPage()
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR/.test(t) && !/Empty resource path/.test(t)) errors.push(t) })
  page.on('pageerror', (e) => errors.push(String(e)))
  const wait = async (re, ms = 20000, from = 0) => { const end = Date.now() + ms; while (Date.now() < end) { const l = lines.slice(from).findLast((l) => re.test(l)); if (l) return l; await page.waitForTimeout(60) } return null }
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${guest ? 'guest-' : ''}${name}-${id}.png`) }) }
  const js = (code) => page.evaluate(code)
  // Probes speak the screen's own layout px; a sideways phone's stage is letterboxed in the window.
  const at = (x, y, W, H) => page.evaluate(([x, y, W, H]) => {
    const r = document.querySelector('canvas').getBoundingClientRect()
    return [r.x + x * r.width / (W || window.__tmLayout.w), r.y + y * r.height / (H || window.__tmLayout.h)]
  }, [x, y, W, H])
  const press = async (x, y, W, H, rest = 350) => {
    await page.mouse.move(...await at(x, y, W, H)); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(rest)
  }
  const until = (code, ms = 8000) => page.waitForFunction(code, undefined, { timeout: ms }).then(() => true, () => { if (errors.length) console.log('     ' + errors.slice(0, 3).join(' | ')); return false })
  const bag = () => js(`window.__tmBag`)
  const press_ = async (label, rest = 600) => {
    const s = await bag(), b = s?.buttons.find((b) => b.label.startsWith(label))
    if (!check(b, `${id} has "${label}" (${s?.buttons.map((b) => b.label).join(', ')})`)) return false
    await press(b.x, b.y, s.w, s.h, rest)
    return true
  }
  const openBag = async () => { const b = (await bag()).bag; await press(b.x, b.y, b.w, b.h, 700); return check((await bag()).view === 'confirm', `${id} the bag opens`) }
  // Walks until a stand's tag is well in view, then presses the tag itself.
  const tag = async (tap) => {
    const find = async () => { await js(`window.__tmBagTagsAsk = 1`); await page.waitForFunction(`!window.__tmBagTagsAsk`, undefined, { timeout: 4000 }); const t = await js(`window.__tmBagTags`); return [t, t.tags.find((x) => x.id === tap)] }
    let [t, x] = await find()
    for (let i = 0; i < 30 && (x.x < t.w * 0.2 || x.x > t.w * 0.8); i++) {
      const key = x.x < t.w / 2 ? 'ArrowLeft' : 'ArrowRight'
      await page.keyboard.down(key); await page.waitForTimeout(260); await page.keyboard.up(key); await page.waitForTimeout(550); [t, x] = await find()
    }
    await press(x.x, x.y, t.w, t.h, 900)
  }
  // The invitation to sign up comes with Wally's fourth letter.
  if (guest) await ctx.addInitScript(() => localStorage.setItem('tm.account.nudge', '1'))
  if (guest) await ctx.addInitScript(() => localStorage.setItem('tm:letters:guest', JSON.stringify({ delivered: [0, 1, 2, 3, 4], opened: [0, 1, 2, 3, 4], completed: [0, 1, 2, 3], counters: {}, seen: {} })))
  await ctx.addInitScript(() => { for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') })
  await page.goto(origin + '/?tm=1&nodebug=1')
  check(await wait(/^TM_ROOM enter hall/, 40000), `${id} hall`)
  await page.waitForTimeout(800)
  await js(`window.__tmRoom = 'atelier'`)
  check(await wait(/^TM_ATELIER loaded/, 30000), `${id} atelier`)
  await page.waitForTimeout(1500)
  await openBag(); await shot('0-empty'); await press_('Not yet')
  check((await bag()).view === '', `${id} Not yet closes it`)
  await tag('head:lure-hat'); await tag('head:flower-crown'); await tag('piece:kiki')
  const s = await bag()
  check(s.items === 'bow:lure-hat,bow:flower-crown*,costume:kiki*', `${id} the bag holds what was tried on: ${s.items}`)
  await shot('1-room')
  if (!await openBag()) return
  await shot('2-confirm')
  if (guest) {
    if (await press_('Sign up', 1500)) await shot('3-sign-up')
  } else {
    if (await press_('Purple dress')) { await shot('3-unticked'); await press_('Purple dress') }
    if (await press_('Buy for', 1500)) {
      check(JSON.stringify(state.buys.map((b) => b.itemIds)) === '[["bow:flower-crown","costume:kiki"]]', `${id} bought once: ${JSON.stringify(state.buys)}`)
      check((await bag()).view === 'done' && (await bag()).items === 'bow:lure-hat', `${id} All yours! ${(await bag()).items}`)
      await shot('4-yours')
      await press_('Open your backpack', 1200)
      check((await bag()).view === '', `${id} the bag closes for the backpack`)
      await shot('5-backpack')
      await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    }
    await shot('6-after')
    // Short of stamps: a fresh page also shows the bag was kept.
    state.balance = 20
    await page.reload(); await wait(/^TM_ROOM enter hall/, 40000); await page.waitForTimeout(1000)
    const from = lines.length
    await js(`window.__tmRoom = 'atelier'`); await wait(/^TM_ATELIER loaded/, 30000, from); await page.waitForTimeout(1500)
    check((await bag()).items === 'bow:lure-hat', `${id} the bag survives a reload: ${(await bag()).items}`)
    await tag('head:lure-hat')
    if (await openBag()) {
      await shot('7-short')
      const b = (await bag()).buttons
      check(!b.some((x) => x.label.startsWith('Buy for')), `${id} no buying when short`)
      await press_('Fishing hat'); await shot('8-none'); await press_('Close')
    }
    // Left through the door with an unbought hat on: it comes off, stays in the bag.
    const back = lines.length
    await js(`window.__tmAtelier = 'warp 0'`); await page.waitForTimeout(400)
    await js(`window.__tmRoom = 'hall'`); await wait(/^TM_ROOM enter hall/, 20000, back); await page.waitForTimeout(1500)
    check(await js(`localStorage.getItem('tm_atelier:bag')`) === 'bow:lure-hat*' || await js(`localStorage.getItem('tm_atelier:bag')`) === 'bow:lure-hat', `${id} it waits in the bag after leaving`)
    // A full bag scrolls, by finger and by wheel.
    await js(`localStorage.setItem('tm_atelier:bag', 'bow:lure-hat,costume:kiki,bow:kiki*,costume:tutu*,bow:hibiscus-pink,costume:cheese-outfit,bow:fish-cap,character:otter*,character:bruce')`)
    state.balance = 1200
    const again = lines.length
    await js(`window.__tmRoom = 'atelier'`); await wait(/^TM_ATELIER loaded/, 30000, again); await page.waitForTimeout(1500)
    if (await openBag()) {
      await shot('9-full')
      const s = await bag(), row = s.buttons[1]
      const [x, y] = await at(row.x, row.y, s.w, s.h)
      check(s.max > 0, `${id} the list scrolls (${s.max})`)
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 60, { steps: 8 }); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(200)
      check((await bag()).scroll > 20 && (await bag()).items === s.items, `${id} a drag scrolls and ticks nothing (${(await bag()).scroll})`)
      for (let i = 0; i < 30; i++) await page.mouse.wheel(0, 120)
      await page.waitForTimeout(300)
      check((await bag()).scroll > 100, `${id} the wheel scrolls (${(await bag()).scroll} of ${s.max})`)
      await shot('a-full-end')
      for (let i = 0; i < 12; i++) await press_('Otter', 120)
      await press_('Otter', 900); await shot('b-many-ticks')
      // The character still stands on its white card: its middle is not all white.
      const c = (await bag()).card, [cx, cy] = await at(c.x + c.w / 2, c.y + c.h / 2, s.w, s.h)
      const px = await sharp(await page.screenshot({ clip: { x: cx - 20, y: cy - 20, width: 40, height: 40 } })).stats()
      check(px.channels[0].stdev > 8, `${id} the character is still on its card (${px.channels[0].stdev.toFixed(1)})`)
      await press_('Close')
    }
  }
  // The mirror: becoming someone who is for sale puts them in the bag.
  if (!guest) {
    await js(`localStorage.setItem('tm_atelier:bag', '')`)
    const last = lines.length
    await js(`window.__tmRoom = 'hall'`); await wait(/^TM_ROOM enter hall/, 20000, last); await page.waitForTimeout(500)
    const again = lines.length
    await js(`window.__tmRoom = 'atelier'`); await wait(/^TM_ATELIER loaded/, 30000, again); await page.waitForTimeout(1200)
    await js(`window.__tmAtelier = 'mirror'`); await page.waitForTimeout(1500)
    for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight', { delay: 80 }); await page.waitForTimeout(700) }
    await page.keyboard.press('Enter', { delay: 80 }); await page.waitForTimeout(2500)
    check(/character:\w+\*/.test((await bag()).items), `${id} the mirror's character goes in the bag: ${(await bag()).items}`)
    await shot('c-mirror')
    if (await openBag()) await shot('d-character')
  }
  check(errors.length === 0, `${id} no errors ${errors.slice(0, 3).join(' | ')}`)
  await ctx.close()
}
for (const s of SIZES) {
  await run(s).catch((e) => check(false, `${s.join('x')} ${String(e).slice(0, 200)}`))
  if (['390x844', '844x390', '1366x768'].includes(s.join('x'))) await run(s, true).catch((e) => check(false, `guest ${s.join('x')} ${String(e).slice(0, 200)}`))
}
await browser.close()
server.close()
console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
