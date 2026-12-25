// The hall's meet and greet booth against the real room server: walking into its depth and out again, the props on the
// visitor and as another visitor receives them, visitors in front and behind, and the photo of the whole booth.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-booth.mjs <out-dir>
// ONLY=390x844 runs one size; give sizes run at once a ROOM_PORT each, or their visitors meet.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { signTicket } from '../../../packages/core/src/presence/ticket.ts'
import { bootstrap, hallPage, guestNotes } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.env.BUNDLE ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[2]
if (!out) throw new Error('an out dir is needed')
await mkdir(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }
const MEMBER = '11111111-1111-4111-8111-111111111111'
const SECRET = 'lab-booth-secret', PORT = Number(process.env.ROOM_PORT ?? 8791)
const BOOTH = { x: -4.4, foot: -0.26 }
const PROP = { santa: [-0.23, 3.06, 1], party: [-1.9, 0.34, 2], glasses: [-1.68, 0.06, 4], bow: [-2.25, -0.12, 8], moustache: [-1.42, -0.1, 16] }

const photos = {}
const ticketFor = async (room, name, kind) => {
  const exp = Date.now() + 60_000 * (kind ? 1 : 10)
  const pid = Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
  return { ticket: await signTicket({ pid, name, room, exp, own: ['character:otter', 'character:bruce', 'character:cheese'], ...(kind ? { kind } : {}) }, SECRET), exp, url: `http://127.0.0.1:${PORT}`, name }
}
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  let path = normalize(decodeURIComponent(u.pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(typeof body === 'string' ? body : JSON.stringify(body))
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks)
  if (path === '/api/presence/ticket') return json(200, await ticketFor(JSON.parse(raw).room, 'Peanut Biscuit'))
  if (path === '/api/bootstrap') return json(200, bootstrap())
  if (path === '/api/me') return json(200, { member: { id: MEMBER, email: 'lab@example.test' } })
  if (path === '/api/me/slots') return json(200, { slots: {} })
  if (path === '/api/wallet') return json(200, { balance: 900, items: [], bait: {}, today: { coin: 0, games: 0, note: 0 } })
  if (path === '/api/pond/photos' && req.method === 'POST') { photos[req.headers['x-lab-size']]?.(raw); return json(201, { photo: { id: 'ph-1' } }) }
  if (path === '/api/hall') { const b = hallPage(req.url); return b ? json(200, b) : json(400, {}) }
  if (path === '/api/guestboard') return json(200, guestNotes())
  if (path.startsWith('/api/')) return req.method === 'POST' ? res.writeHead(204).end() : json(200, {})
  for (const f of [join(root, path), join(app, 'assets', path)]) {
    try { const b = await readFile(f); return res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(b) } catch {}
  }
  res.writeHead(404).end()
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const wranglerBin = join(createRequire(import.meta.url).resolve('wrangler/package.json'), '../bin/wrangler.js')
const wrangler = spawn(process.execPath, [wranglerBin, 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', String(PORT + 1),
  '--persist-to', join(out, `rooms-${PORT}`), '--var', `PRESENCE_SECRET:${SECRET}`, '--var', `ALLOWED_ORIGINS:${origin}`], { cwd: join(app, '../presence'), stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
for (const s of [wrangler.stdout, wrangler.stderr]) s.on('data', (d) => { log += d })
for (const end = Date.now() + 60_000; ;) {
  if (await fetch(`http://127.0.0.1:${PORT}/room/hall-e0-s0`).then((r) => r.status === 426, () => false)) break
  if (Date.now() > end) { wrangler.kill('SIGINT'); throw new Error('the room server did not start\n' + log) }
  await new Promise((r) => setTimeout(r, 300))
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
async function bot(bots, room, name, state) {
  const { ticket } = await ticketFor(room, name, 'native')
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/room/${room}-s0`)
  const b = { ws, state: { x: 0, vx: 0, facing: 1, look: { kind: 'cat', costume: null, bow: null }, sit: false, helm: false, cup: false, ...state }, heard: null }
  await new Promise((ok, no) => {
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: 1, ticket }))
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'welcome') { b.heard = m.peers.find((p) => p.name === 'Peanut Biscuit') ?? null; ok() } if (m.t === 'state' && m.name === 'Peanut Biscuit') b.heard = m }
    setTimeout(() => no(new Error('no welcome')), 10_000)
  })
  b.send = (more) => { Object.assign(b.state, more); ws.send(JSON.stringify({ t: 'state', ...b.state, seq: Date.now() })) }
  b.send(); b.beat = setInterval(b.send, 3000)
  bots.push(b)
  return b
}
const dismiss = (bots) => { for (const b of bots.splice(0)) { clearInterval(b.beat); b.ws.close() } }

const SIZES = [[1366, 768], [390, 844], [844, 390]].filter(([w, h]) => !process.env.ONLY || process.env.ONLY.split(',').includes(`${w}x${h}`))
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] })
let failed = 0
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed++; return ok }

async function run([w, h]) {
  const id = `${w}x${h}`, touch = Math.min(w, h) < 700
  let photo = null
  photos[id] = (raw) => { photo = raw }
  const bots = []
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: { 'x-lab-size': id }, deviceScaleFactor: touch ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript((m) => { try { localStorage.setItem('tm_member', m) } catch {} for (const k of ['peanut-welcome', 'swipe-hint', 'keep-sideways']) sessionStorage.setItem('tiny-museum:' + k, '1') }, MEMBER)
  const page = await ctx.newPage()
  const lines = [], errors = []
  page.on('console', (m) => { const t = m.text().trim(); lines.push(t); if (/ERROR/.test(t) && !/Empty resource path/.test(t)) { errors.push(t); if (process.env.LAB_DEBUG) console.log(t.slice(0, 500)) } })
  page.on('pageerror', (e) => errors.push(String(e)))
  const wait = async (re, ms = 20000, from = 0) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) { const l = lines.slice(from).findLast((l) => re.test(l)); if (l) return l } return null }
  const until = async (ok, ms = 4000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) if (ok()) return true; return false }
  const shot = async (name) => { await sleep(350); await page.screenshot({ path: join(out, `${name}-${id}.png`) }) }
  const x = () => page.evaluate(() => window.__tmWalk?.x)
  const hold = async (key, done, ms = 6000) => { await page.keyboard.down(key); const ok = await until(done, ms); await page.keyboard.up(key); return ok }
  const walkTo = async (to) => { const from = await x(); let at = from; const key = to < from ? 'ArrowLeft' : 'ArrowRight'; await page.keyboard.down(key)
    for (const end = Date.now() + 9000; Date.now() < end && (to < from ? at > to : at < to); await sleep(15)) at = await x()
    await page.keyboard.up(key); await sleep(500) }
  const tapWorld = async (wx, wy, again = 2) => {
    await sleep(1200)
    const cam = Number(lines.findLast((l) => /^TM_STATS .*camera=/.test(l)).match(/camera=([-\d.]+)/)[1])
    const r = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })
    const fh = Math.max(6.4, 3.6 * r[3] / r[2])
    const px = [r[0] + r[2] / 2 + (wx - cam) * r[3] / fh, r[1] + r[3] / 2 - (wy - fh * 0.2766) * r[3] / fh]
    if (px[0] < 0 || px[0] > w) return check(false, `${id} ${wx} is off the page (camera ${cam})`)
    const x0 = await x(), n = lines.length
    if (touch) await page.touchscreen.tap(...px); else { await page.mouse.move(...px); await page.mouse.down(); await sleep(80); await page.mouse.up() }
    await sleep(350)
    const talk = lines.slice(n).find((l) => /^TM_TALK npc/.test(l))
    if (talk && again) { // a museum character was walking through just there
      console.log(`note ${id} ${talk}`)
      await page.keyboard.press('Escape'); await sleep(2500)
      return tapWorld(wx, wy, again - 1)
    }
    if (process.env.LAB_DEBUG) console.log(`tap ${wx.toFixed(2)},${wy.toFixed(2)} at ${px.map(Math.round)} camera ${cam} from x ${x0}: ${lines.slice(n).filter((l) => /TM_(PICK|TAP|MAPTRIP|PASSAGE|TALK|PRESENCE card|DOOR)/.test(l)).join(' | ')}`)
  }
  const tapProp = (name) => tapWorld(BOOTH.x + PROP[name][0], BOOTH.foot + PROP[name][1])

  await page.goto(origin + '/?tm=1&nodebug=1')
  if (!check(await wait(/^TM_INTRO done/, 40000), `${id} hall`)) { errors.forEach((e) => console.log(e.slice(0, 400))); return ctx.close() }
  await wait(/^TM_PRESENCE open/)
  const room = lines.findLast((l) => l.startsWith('TM_PRESENCE join ')).split(' ')[2]
  const cat = await bot(bots, room, 'Mochi Pebble', { x: 1.4 })
  await sleep(600); await shot('1-entrance')

  // In, back, forward, a jump.
  if (w > 1000) { // the table is in view from beyond the pillar
    await walkTo(-1.3)
    await tapProp('santa')
    check(await until(() => cat.heard?.props === 1), `${id} a prop tapped from outside: walks in and puts it on (${cat.heard?.props}, x ${cat.heard?.x})`)
    await sleep(800); await tapProp('santa')
  }
  await walkTo(BOOTH.x)
  check(await until(() => Math.abs(cat.heard?.x - BOOTH.x) < 1.5 && !cat.heard.props), `${id} in the booth, nothing worn (x ${cat.heard?.x}, here ${await x()}, props ${cat.heard?.props})`)
  await shot('2-booth')
  const jumps = cat.heard.jump ?? 0
  check(await hold('ArrowUp', () => cat.heard.d > 0.97), `${id} up walks back (d ${cat.heard.d})`)
  check((cat.heard.jump ?? 0) === jumps, `${id} up does not jump in the booth`)
  await shot('3-back')
  await page.keyboard.press('Space', { delay: 60 })
  check(await until(() => (cat.heard.jump ?? 0) === jumps + 1), `${id} space jumps in the booth`)
  await sleep(700)
  // Forward as a hand does it: the stick on a sideways phone, a tap on the carpet elsewhere (an upright phone has no stick).
  const stick = await page.evaluate(() => { const r = document.getElementById('tm-joy-base').getBoundingClientRect(); return r.width ? [r.x + r.width / 2, r.y + r.height / 2] : null })
  check(!!stick === (touch && w > h), `${id} the stick is ${stick ? 'shown' : 'not shown'}`)
  if (stick) {
    const cdp = await ctx.newCDPSession(page), at = (y) => [{ x: stick[0], y: stick[1] + y }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(38) })
    check(await until(() => cat.heard.d < 0.03), `${id} the stick walks forward (d ${cat.heard.d})`)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await tapWorld(BOOTH.x + 1.1, -1.12)
    check(await until(() => cat.heard.d < 0.06 && Math.abs(cat.heard.x - BOOTH.x - 1.1) < 0.1), `${id} a tap on the front of the carpet walks there (d ${cat.heard.d}, x ${cat.heard.x})`)
  }
  await tapWorld(BOOTH.x + 0.35, -0.14)
  check(await until(() => cat.heard.d > 0.9 && Math.abs(cat.heard.x - BOOTH.x - 0.35) < 0.1), `${id} a tap at the back walks there (d ${cat.heard.d}, x ${cat.heard.x})`)
  await tapWorld(BOOTH.x - 0.4, -1.12)
  await until(() => cat.heard.d < 0.06)
  await shot('4-front')

  // Props.
  await hold('w', () => cat.heard.d > 0.45)
  await walkTo(BOOTH.x - (w < 500 ? 1.7 : 1))
  cat.send({ x: BOOTH.x - 1.6, d: 0.5 }); await sleep(1200) // another visitor behind the table takes none of the taps
  const spot = await x()
  let worn = 0
  for (const name of ['glasses', 'moustache', 'bow', 'santa']) {
    await tapProp(name); worn += PROP[name][2]
    check(await until(() => cat.heard.props === worn), `${id} ${name} on (${cat.heard.props} of ${worn})`)
  }
  check(Math.abs((await x()) - spot) < 0.1, `${id} taps on the props leave the visitor in place (${spot.toFixed(2)} to ${(await x()).toFixed(2)})`)
  await shot('5-worn')
  await tapProp('party')
  check(await until(() => cat.heard.props === worn - 1 + 2), `${id} the party hat replaces the red one (${cat.heard.props})`)
  if (touch) { // a swipe still walks
    const cdp = await ctx.newCDPSession(page), from = await x(), at = (k) => [{ x: w / 2 + 40 - k * 20, y: h * 0.3 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    for (let k = 1; k <= 6; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(k) }); await sleep(30) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await sleep(1500)
    check((await x()) > from + 0.3, `${id} a swipe walks in the booth (${from.toFixed(2)} to ${(await x()).toFixed(2)})`)
  }
  await walkTo(BOOTH.x + 0.4); await shot('6-party')

  // Company: behind, in front and beside, all in props.
  const kinds = ['cat', 'otter', 'bruce', 'cheese']
  cat.send({ x: BOOTH.x + 1.1, d: 0.98, facing: -1, props: 1 + 4 + 8 + 16 })
  await bot(bots, room, 'Otter Drift', { look: { kind: 'otter', costume: null, bow: null }, x: BOOTH.x - 0.3, d: 0.02, props: 1 + 8 })
  await bot(bots, room, 'Bruce Button', { look: { kind: 'bruce', costume: null, bow: null }, x: BOOTH.x + 1.7, d: 0.1, facing: -1, props: 2 + 4 + 8 })
  await bot(bots, room, 'Cheese Pocket', { look: { kind: 'cheese', costume: null, bow: null }, x: BOOTH.x - 1.2, d: 0.9, props: 1 + 16 + 8 })
  await sleep(2500); await shot('7-company')

  // The photo.
  const from = lines.length
  await page.evaluate(() => { window.__tmCameraCmd = 'snap' })
  check(await wait(/^TM_CAMTOOL saved/, 8000, from), `${id} photo saved`)
  if (photo) {
    const at = photo.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
    await writeFile(join(out, `photo-${id}.jpg`), photo.subarray(at))
    const m = await sharp(photo.subarray(at)).metadata()
    check(Math.abs(m.width / m.height - 6.15 / 5.55) < 0.02, `${id} the photo is the booth's shape (${m.width}x${m.height})`)
  }
  await sleep(500); await shot('8-after-photo')

  // Every character in every prop, both ways, once in each hat.
  if (w > 1000) {
    for (const b of bots.splice(1)) { clearInterval(b.beat); b.ws.close() }
    cat.send({ x: 1, d: undefined, props: undefined })
    await walkTo(BOOTH.x - 0.6)
    for (const hat of ['party', 'santa']) {
      if (hat === 'santa') await tapProp(hat)
      const cells = []
      for (const kind of ['bunny', ...kinds]) {
        await page.evaluate((k) => { window.__tmHook = 'wear:' + k }, kind); await sleep(1200)
        for (const key of ['ArrowRight', 'ArrowLeft']) {
          await page.keyboard.down(key); await sleep(160); await page.keyboard.up(key); await sleep(500)
          const cam = Number(lines.findLast((l) => /^TM_STATS .*camera=/.test(l)).match(/camera=([-\d.]+)/)[1])
          const left = Math.round(w / 2 + ((await x()) - cam) * 744 / 6.4) - 100
          cells.push(await page.screenshot({ clip: { x: left, y: 455, width: 200, height: 225 } }))
        }
      }
      await sharp({ create: { width: 1000, height: 450, channels: 3, background: '#000' } })
        .composite(cells.map((input, i) => ({ input, left: Math.floor(i / 2) * 200, top: (i % 2) * 225 }))).png().toFile(join(out, `characters-${hat}.png`))
    }
  }

  // Out at full depth with the key still down: back on the line, props off, on to the doors.
  await walkTo(BOOTH.x - 1)
  await hold('ArrowDown', () => cat.heard.d < 0.03)
  await page.keyboard.down('ArrowDown'); await page.keyboard.down('ArrowLeft')
  check(await until(() => cat.heard.x < BOOTH.x - 2.7), `${id} walks out to the left`)
  await sleep(300)
  check(cat.heard.d === undefined && !cat.heard.props, `${id} out: on the line, props off (d ${cat.heard.d}, props ${cat.heard.props})`)
  await page.keyboard.up('ArrowDown'); await until(() => cat.heard.x < -9.2); await page.keyboard.up('ArrowLeft')
  await sleep(600); await shot('9-doors')
  if (w > 1000) { await page.mouse.click(1028, 52); await sleep(1500); await shot('11-map'); await page.keyboard.press('Escape'); await sleep(800) }
  // Through a door: from the very front of the booth on a computer, the member's own door on an upright phone.
  if (w > 1000) { await walkTo(BOOTH.x - 1.4); await hold('ArrowDown', () => cat.heard.d < 0.03); await sleep(300) }
  if (w < 500) await walkTo(-11)
  const before = lines.length, [door, x0] = w < 500 ? ['home', -11.4] : ['atelier', -9.1]
  await tapWorld(x0, 1)
  check(await wait(new RegExp(`^TM_DOOR ${door} enter`), 8000, before), `${id} the ${door} door opens`)
  if (door === 'atelier') { check(await wait(/^TM_ATELIER loaded/, 15000, before), `${id} the atelier loads`); await sleep(1500); await shot('10-atelier') }
  check(errors.length === 0, `${id} no errors ${errors.slice(0, 3).join(' | ').slice(0, 400)}`)
  dismiss(bots)
  await ctx.close()
}

try { for (const size of SIZES) await run(size) } catch (e) { console.log(e); failed++ } finally {
  await browser.close(); wrangler.kill('SIGINT'); server.close()
}
console.log(failed ? `FAIL ${failed}` : 'PASS')
process.exit(failed ? 1 : 0)
