// The atelier, end to end in headless Chromium as a 390x844 phone at DPR 3: walks the hall to the
// gallery door and goes in (TM_ROOM enter atelier), opens the wardrobe and wears a piece, opens the
// mirror and becomes another character, then goes back out and checks the hall wears the new outfit.
// Run as a guest (the outfit kept on the device, worn again after a reload) and as a member (each
// change PUT to /api/me/slots/outfit, its body checked). Screenshots go to out-dir.
// Tap points come from lua/atelier.lua itself (run under the pinned LuaJIT).
// The probes are test-only (Session.hooks); the default bundle is the hooks build.
// Usage: node scripts/lab-atelier.mjs [bundle-dir] [out-dir]
// REDUCED_MOTION=1 LAB_ONLY=guest also checks the still sparkle and immediate fly-home return.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { bootstrap, hallPage, pieceFile } from './fixture-hall.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-atelier')
await mkdir(out, { recursive: true })
const W = 390
const H = 844
const reduced = process.env.REDUCED_MOTION === '1'

const L = JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local A = require "lua.atelier"
local items = A.entrance(3.6)
local function c(r) return string.format('{"x":%.3f,"y":%.3f}', r.x + r.w / 2, r.y + r.h / 2) end
local function w(name)
  for _, it in ipairs(items) do if it.tap == name then return string.format('{"x":%.3f,"y":%.3f}', it.x, it.y) end end
end
local cl, mi = A.closet(${W}, ${H}), A.mirror(${W}, ${H})
local b1 = A.bubble(cl.wheel, 1)
io.write('{"door":', w("door"), ',"mirror":', w("mirror"), ',"wardrobe":', w("wardrobe"),
  ',"lo":', (A.camera_bounds()), ',"bubble1":', c(b1), ',"done":', c(cl.done), ',"tab2":', c(cl.tabs[2]),
  ',"close":', c(cl.close), ',"tutu":', w("piece:tutu"), ',"hi":', select(2, A.camera_bounds()), ',"next":', c(mi.next), ',"reflection":', c(mi.reflection), '}')
`], { encoding: 'utf8' }))

const fh = Math.max(6.4, 3.6 / (W / H))
const cameraY = fh * (0.7766 - 0.5)
const toScreen = (p, cameraX) => ({ x: W / 2 + (p.x - cameraX) * H / fh, y: H / 2 - (p.y - cameraY) * H / fh })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' }
let member = null
let stored = null // the member's outfit slot row on the fixture server
const puts = []
const buys = []
const claims = []
let wallet = { balance: 300, items: ['costume:kiki'] }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path.endsWith('/')) path += 'index.html'
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path === '/api/bootstrap') return res.writeHead(200, { 'content-type': 'application/json' }).end(bootstrap())
  if (path === '/api/me') return json(200, { member: member ? { id: member, email: 'm@example.test' } : null })
  if (path === '/api/me/slots') {
    if (!member || req.headers['x-tm-member'] !== member) return res.writeHead(409).end()
    return json(200, { slots: stored ? { outfit: stored } : {} })
  }
  if (path === '/api/me/slots/outfit' && req.method === 'PUT') {
    let body = ''
    for await (const chunk of req) body += chunk
    puts.push(body)
    if (!member || req.headers['x-tm-member'] !== member) return res.writeHead(409).end()
    const input = JSON.parse(body)
    stored = { version: input.version, doc: input.doc }
    return json(200, stored)
  }
  if (path === '/api/wallet') {
    if (!member) return json(401, { error: 'signed_out' })
    return json(200, { ...wallet, bait: {}, today: { coin: 0, games: 0, note: 0 } })
  }
  if (path === '/api/wallet/buy' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    buys.push(body)
    const { itemId } = JSON.parse(body)
    const price = { 'character:otter': 250, 'character:bruce': 250, 'bow:kiki': 60 }[itemId] ?? 120
    if (wallet.balance < price) return json(402, { error: 'insufficient' })
    wallet = { balance: wallet.balance - price, items: [...wallet.items, itemId] }
    return json(200, { ...wallet, bait: {} })
  }
  if (path === '/api/wallet/claim' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    claims.push(body)
    return json(200, { ...wallet, bait: {}, results: [] })
  }
  if (path === '/api/events') return res.writeHead(204).end()
  if (path === '/api/hall') {
    const body = hallPage(req.url)
    return body ? res.writeHead(200, { 'content-type': 'application/json' }).end(body) : res.writeHead(400).end()
  }
  if (path.startsWith('/api/')) return res.writeHead(404).end()
  if (path.startsWith('/pieces/')) {
    const file = pieceFile(path)
    if (!file) return res.writeHead(404).end()
    return res.writeHead(200, { 'content-type': 'image/png' }).end(await readFile(file))
  }
  try {
    const body = await readFile(join(root, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, reducedMotion: reduced ? 'reduce' : 'no-preference' })
let page, lines, errors, taps
async function open() {
  page = await context.newPage()
  lines = []; errors = []; taps = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    const text = m.text().trim()
    if (process.env.LAB_DEBUG && !text.startsWith('TM_TAP')) console.log(`  | ${text}`)
    if (/^TM_/.test(text)) lines.push(text)
    if (text.startsWith('TM_TAP ')) taps.push(Number(text.split(' ')[1]))
    else if (/Failed to load resource/.test(text) || text === 'ERROR:RESOURCE: Empty resource path') return
    else if (m.type() === 'error' || /ERROR/.test(text)) errors.push(text)
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
}
async function waitFor(cond, ms) {
  const end = Date.now() + ms
  while (!cond() && Date.now() < end) await page.waitForTimeout(100)
  return cond()
}
const seen = (re) => lines.some((l) => re.test(l))
let passed = true
function check(ok, line) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  passed = ok && passed
  return ok
}
const frames = (n) => page.evaluate((n) => new Promise((done) => {
  const step = () => (n-- > 0 ? requestAnimationFrame(step) : done())
  step()
}), n)
async function press(x, y) {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(100)
  await frames(2)
  await page.mouse.up()
  await frames(2)
  await page.waitForTimeout(300)
}
async function cameraX() {
  const before = taps.length
  for (let i = 0; i < 3 && taps.length === before; i++) await press(W / 2, 30) // the first tap may only unlock audio
  if (taps.length === before) throw new Error('no TM_TAP for the calibration tap')
  return taps[taps.length - 1]
}
async function walkTo(x, slack) {
  for (let i = 0; i < 40; i++) {
    const at = await cameraX()
    if (process.env.LAB_DEBUG) console.log(`camera ${at} -> ${x}`)
    if (Math.abs(at - x) <= slack) return at
    const key = at < x ? 'ArrowRight' : 'ArrowLeft'
    await page.keyboard.down(key)
    await page.waitForTimeout(Math.min(800, 250 + Math.abs(at - x) * 150))
    await page.keyboard.up(key)
    await page.waitForTimeout(700)
  }
  return cameraX()
}
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` })

// In through the hall's gallery door (doors.json: x -3.6), as far left as the camera goes.
async function enter() {
  await waitFor(() => seen(/^TM_RIG ready/), 20000)
  await page.waitForTimeout(1500)
  const at = await walkTo(-3.6, 0.2)
  const door = toScreen({ x: -3.6, y: 1.2 }, at)
  await press(door.x, door.y)
  if (!check(await waitFor(() => seen(/^TM_ROOM enter atelier/), 10000), `the gallery door opens the atelier: ${lines.filter((l) => /TM_DOOR|TM_ROOM/.test(l)).join(' | ')}`)) {
    console.error(errors.join('\n'))
    process.exit(1)
  }
  // AtelierLoading: the curtain stands until the visitor does, then fades.
  check(await waitFor(() => seen(/^TM_ATELIER loading/), 5000), 'the loading curtain covers the atelier')
  if (!curtainShot) { curtainShot = true; await shot('loading') }
  await waitFor(() => seen(/^TM_RIG ready atelier/), 10000)
  check(await waitFor(() => seen(/^TM_ATELIER loaded/), 5000), 'the curtain lifts once the visitor stands')
  // A door entry is warm on the web (stage.ts skips minLoadingMs once the art is cached), so the curtain
  // lifts soon after the visitor stands, not after the cold 2.8 s (lab-atelier-2 measures the web).
  { const m = lines.map((l) => /^TM_ATELIER curtain lift after ([\d.]+)s/.exec(l)).find(Boolean)
    check(m && Number(m[1]) < 1.5, `the curtain lifts like the web's warm door entry (< 1.5 s): ${lines.filter((l) => /curtain lift/.test(l)).join(' | ')}`) }
  check(seen(/^TM_AUDIO music play atelier/), 'the atelier asks for its own track')
  check(await page.evaluate(() => window.__tmMusic && window.__tmMusic.track) === 'atelier', 'the page plays the atelier track')
  check(seen(/^TM_NPC room atelier/), 'the atelier mounts the room NPCs')
  if (!seen(/^TM_NPC shown /)) {
    // The schedule may keep the atelier's faces in the collection room; walk until one is in view.
    await page.focus('canvas')
    await page.keyboard.down('ArrowRight')
    await waitFor(() => seen(/^TM_NPC shown /), 8000)
    await page.keyboard.up('ArrowRight')
    await page.waitForTimeout(500)
    await walkTo(-3.6, 0.3)
  }
  check(await waitFor(() => seen(/^TM_NPC shown /), 8000), 'an NPC stands in the atelier')
  check(await page.evaluate(() => document.getElementById('tm-status')?.textContent) === 'The Costume Atelier Threading the needle',
    'the loading curtain is announced')
  await page.waitForTimeout(1500)
  check(seen(/^TM_CHAT rect button/), 'the chat button is present in the atelier')
}
let curtainShot = false

async function tapWorld(p) {
  const at = await walkTo(p.x, 0.6)
  const s = toScreen(p, at)
  await press(s.x, s.y)
}

// keeps: what the hall should wear after leaving (a guest keeps only the free characters; the
// member's wallet lists the Kiki dress).
async function visit(who, keeps) {
  await enter()
  await shot(`${who}-entrance`)
  const at0 = await cameraX()
  check(Math.abs(at0 - (L.lo + fh * W / H / 2)) < 0.3, `the camera starts at the door end: ${at0.toFixed(2)}`)
  // The wardrobe: the next outfit along, then wear it.
  await tapWorld(L.wardrobe)
  check(await waitFor(() => seen(/^TM_ATELIER open closet/), 5000), 'the wardrobe opens the closet')
  await page.waitForTimeout(800)
  await shot(`${who}-closet`)
  await press(L.bubble1.x, L.bubble1.y)
  await page.waitForTimeout(800)
  await shot(`${who}-closet-turned`)
  if (who === 'guest') {
    // ClosetView's keys: Down and Up switch the tab, Enter presses "Wear this" (focused on opening).
    const key = async (k) => { await page.keyboard.down(k); await frames(3); await page.keyboard.up(k); await frames(2) }
    await key('ArrowDown')
    check(await waitFor(() => seen(/^TM_ATELIER tab bow/), 2000), 'Down switches the closet to the headpieces')
    await key('ArrowUp')
    check(await waitFor(() => seen(/^TM_ATELIER tab costume/), 2000), 'Up switches it back to the outfits')
    await key('Enter')
  } else await press(L.done.x, L.done.y)
  check(await waitFor(() => seen(/^TM_ATELIER wear bunny kiki/), 5000), `"wear this" dresses the visitor: ${lines.filter((l) => /TM_ATELIER wear/.test(l)).join(' | ')}`)
  const sparkled = await waitFor(() => seen(/^TM_KEEPS sparkle/), reduced ? 1000 : 3000)
  check(reduced ? !sparkled : sparkled, reduced ? 'reduced motion suppresses the change sparkle' : 'the change sparkles about the visitor')
  await page.waitForTimeout(250)
  await shot(`${who}-sparkle`)
  await page.waitForTimeout(800)
  await shot(`${who}-dressed`)
  // The entrance mirror shows the visitor walking before it (mirror-reflection.ts).
  await walkTo(L.mirror.x, 0.6)
  check(await waitFor(() => seen(/^TM_REFLECTION on/), 3000), 'the visitor is reflected in the entrance mirror')
  await page.waitForTimeout(500)
  await shot(`${who}-reflection`)
  if (who === 'guest') {
    // A jump stands the rig in its jump pose; walking, it blinks every few strides.
    await page.keyboard.down('Space'); await frames(3); await page.keyboard.up('Space')
    check(await waitFor(() => seen(/^TM_RIG clip jump/), 3000), 'a jump poses the limbs')
    await page.waitForTimeout(150)
    await shot('guest-jump')
    await page.waitForTimeout(1000)
    for (let i = 0; i < 6 && !seen(/^TM_RIG clip walk_blink/); i++) {
      await page.keyboard.down(i % 2 ? 'ArrowRight' : 'ArrowLeft'); await page.waitForTimeout(1500); await page.keyboard.up(i % 2 ? 'ArrowRight' : 'ArrowLeft')
    }
    check(seen(/^TM_RIG clip walk_blink/), 'walking, the visitor blinks')
    await walkTo(L.mirror.x, 0.6)
  }
  // The mirror: one along, then become them.
  await tapWorld(L.mirror)
  check(await waitFor(() => seen(/^TM_ATELIER open mirror/), 5000), 'the glass opens the mirror')
  check(seen(/^TM_ATELIER hand/), 'the first mirror of the session shows the swipe hint')
  check(lines.filter((l) => /^TM_ATELIER mirror kept /.test(l)).at(-1) === 'TM_ATELIER mirror kept 2',
    `the mirror marks only the two free characters kept: ${lines.filter((l) => /mirror kept/.test(l)).at(-1)}`)
  await page.waitForTimeout(800)
  await press(L.next.x, L.next.y)
  await page.waitForTimeout(800)
  await shot(`${who}-mirror`)
  check(lines.filter((l) => /^TM_MIRROR /.test(l)).at(-1) === 'TM_MIRROR cheese bunny cat otter bruce',
    `the cat stands in the glass between its neighbours: ${lines.filter((l) => /^TM_MIRROR /.test(l)).at(-1)}`)
  // MirrorView focuses the centre reflection: Enter becomes them (the guest by key, the member by tap).
  if (who === 'guest') { await page.keyboard.down('Enter'); await frames(3); await page.keyboard.up('Enter') } else await press(L.reflection.x, L.reflection.y)
  check(await waitFor(() => seen(/^TM_ATELIER wear cat kiki/), 5000), `the reflection becomes the cat: ${lines.filter((l) => /TM_ATELIER wear/.test(l)).at(-1)}`)
  await page.waitForTimeout(1500)
  await shot(`${who}-cat`)
  // Back out: the hall wears it.
  const back = lines.length
  await tapWorld(L.door)
  if (who === 'guest') {
    // What a guest cannot keep comes off and flies home (the Kiki dress to the wardrobe) before the room goes.
    const flying = await waitFor(() => lines.slice(back).some((l) => /^TM_KEEPS fly [1-9]/.test(l)), reduced ? 500 : 3000)
    check(reduced ? !flying : flying, reduced ? 'reduced motion skips the fly-home animation' : `what is not kept flies home: ${lines.slice(back).filter((l) => /TM_KEEPS fly/.test(l)).join(' | ')}`)
    await page.waitForTimeout(250)
    await shot(`${who}-fly-home`)
  }
  check(await waitFor(() => seen(/^TM_ROOM enter hall [2-9]/), 10000), 'the door goes back to the hall')
  const after = () => lines.slice(back)
  check(await waitFor(() => after().includes(`TM_RIG outfit ${keeps}`) && after().includes('TM_RIG ready cat'), 10000), `the hall wears what was kept (${keeps}): ${after().filter((l) => /TM_RIG/.test(l)).join(' | ')}`)
  await page.waitForTimeout(1500)
  await shot(`${who}-hall`)
}

// The collections past the entrance: walk to the far end, then back to Bruce's booth, try the tutu on from its form, give it back.
async function booth() {
  await open()
  await enter()
  const camEnd = L.hi - fh * W / H / 2
  const at = await walkTo(camEnd, 0.3)
  check(Math.abs(at - camEnd) < 0.35, `the camera walks on through the collections and stops at their end: ${at.toFixed(2)} (end ${camEnd.toFixed(2)})`)
  const there = await walkTo(L.tutu.x + 0.5, 0.4)
  await page.waitForTimeout(1200)
  await shot('booth')
  const tutu = toScreen(L.tutu, there)
  await press(tutu.x, tutu.y)
  check(await waitFor(() => seen(/^TM_ATELIER wear bunny tutu/), 5000), `a tap on the form tries the tutu on: ${lines.filter((l) => /TM_ATELIER wear/.test(l)).at(-1)}`)
  await page.waitForTimeout(1200)
  await shot('booth-worn')
  await press(tutu.x, tutu.y)
  check(await waitFor(() => seen(/^TM_ATELIER wear bunny - /), 5000), `a second tap gives it back: ${lines.filter((l) => /TM_ATELIER wear/.test(l)).at(-1)}`)
  check(errors.length === 0, `no errors: ${errors.join(' | ')}`)
  await page.close()
}
await booth()
if (process.env.LAB_ONLY === 'booth') {
  await browser.close(); server.close()
  console.log(passed ? 'ok' : 'FAILED'); process.exit(passed ? 0 : 1)
}

// A guest: kept on the device.
await open()
await visit('guest', '- - -')
check(puts.length === 0, `a guest writes nothing to the server (${puts.length} PUTs)`)
check(errors.length === 0, `no errors: ${errors.join(' | ')}`)
await page.close()
await open()
check(await waitFor(() => seen(/^TM_RIG ready cat/), 20000), `after a reload the guest is still the cat: ${lines.filter((l) => /TM_RIG/.test(l)).join(' | ')}`)
await page.close()
if (process.env.LAB_ONLY === 'guest') {
  await browser.close(); server.close()
  console.log(passed ? 'ok' : 'FAILED'); process.exit(passed ? 0 : 1)
}

// Signing in, the guest's device outfit (the cat) joins the member's slot (store.ts claim) and is synced.
member = 'member-1'
const fresh = () => ({ version: 3, doc: { character: { v: 'bunny', at: 1 }, costume: { v: null, at: 0 }, bow: { v: null, at: 0 }, top: { v: null, at: 0 } } })
stored = fresh()
await open()
check(await waitFor(() => seen(/^TM_OUTFIT claimed 200 ok/), 15000) && puts.length === 1 && JSON.parse(puts[0]).doc.character.v === 'cat',
  `the guest's outfit is merged into the member's slot: ${puts[0]}`)
check(await waitFor(() => seen(/^TM_RIG ready cat/), 10000), 'the member wears the claimed cat')
check(await page.evaluate(() => localStorage.getItem('tm_slot:anon:outfit')) === null, 'the device copy is cleared once claimed')
await page.close()
puts.length = 0

// A member: written to the slot.
stored = fresh()
await open()
await visit('member', 'kiki - -')
check(claims.some((c) => /"secret"/.test(c) && /"atelier"/.test(c)), `entering earns the atelier secret: ${claims.filter((c) => /atelier/.test(c)).join(' | ')}`)
const last = puts.length ? JSON.parse(puts.at(-1)) : null
check(puts.length >= 2 && last.version === 3 && last.doc.character.v === 'cat' && last.doc.costume.v === 'kiki' && last.doc.character.at > 1,
  `each change PUTs the slot: ${puts.length} PUTs, last ${puts.at(-1)}`)
check(stored.doc.character.v === 'cat', `the server keeps the cat: ${JSON.stringify(stored.doc.character)}`)
check(errors.length === 0, `no errors: ${errors.join(' | ')}`)
await page.close()

// The member keeps the otter: in again, two along in the mirror, then hold the keep stamp.
await open()
await enter()
await tapWorld(L.mirror)
await waitFor(() => seen(/^TM_ATELIER open mirror/), 5000)
await page.waitForTimeout(600)
await press(L.next.x, L.next.y)
await press(L.reflection.x, L.reflection.y)
check(await waitFor(() => seen(/^TM_ATELIER wear otter/), 5000), 'the member becomes the otter')
check(await waitFor(() => seen(/^TM_KEEPS character:otter\/ready/), 5000), `a keep stamp offers the otter: ${lines.filter((l) => l.startsWith('TM_KEEPS')).join(' | ')}`)
check(seen(/^TM_KEEPS hint/), 'the first stamps of the session show how to keep')
await page.waitForTimeout(1500)
const at = lines.filter((l) => l.startsWith('TM_KEEPS at')).at(-1)?.split(' ').slice(2).map(Number)
await shot('member-keep')
if (at) {
  await page.mouse.move(at[0], at[1])
  await page.mouse.down()
  await page.waitForTimeout(400)
  await page.mouse.up() // let go early: nothing kept
  await page.waitForTimeout(600)
  check(buys.length === 0, 'letting go early keeps nothing')
  await page.mouse.down()
  await page.waitForTimeout(500)
  await shot('member-keep-holding')
  await page.waitForTimeout(1200)
  await page.mouse.up()
}
check(await waitFor(() => seen(/^TM_KEEPS kept character:otter ok/), 5000) && buys.length === 1, `holding it keeps the otter: ${buys.join(' | ')}; ${lines.filter((l) => l.startsWith('TM_KEEPS kept')).join(' | ')}`)
let keptAnnounced = false
for (let i = 0; i < 30 && !keptAnnounced; i++) {
  keptAnnounced = (await page.evaluate(() => document.getElementById('tm-status')?.textContent)) === 'Kept'
  if (!keptAnnounced) await page.waitForTimeout(100)
}
check(keptAnnounced, 'the keep stamp is announced')
await page.waitForTimeout(1000)
await shot('member-kept')
const back = lines.length
await tapWorld(L.door)
check(await waitFor(() => lines.slice(back).includes('TM_RIG ready otter'), 10000), 'the hall keeps the otter')
check(errors.length === 0, `no errors: ${errors.join(' | ')}`)
await page.close()

await browser.close()
server.close()
console.log(passed ? `ok: screenshots in ${out}` : 'FAILED')
if (!passed) process.exit(1)
