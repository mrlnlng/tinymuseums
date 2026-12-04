// Owner QA: the atelier mirror and costume drawing.
//   mirror: the close-up reflection matches the web player's (same character, outfit, colours,
//           framing and the side its cheek star is on), and the entrance mirror only draws its live
//           reflection when the visitor overlaps the glass (no clipped sliver or full-size ghost).
//   costume: 70 idle and 30 turning frames with a Kiki dress never lose the dress's pixels to the
//            base body (the tile pass's equal-z mesh order used to flip).
// Run with a preview of a build on :8105 (release, or the release-variant hooks build) and the web
// dev server on :3000. If :8105 is not up the lab starts the handoff preview for dist/html5 and
// stops it again. GPU args are passed for the gate.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-qa-atelier.mjs
// Out: out/lab-qa-atelier/*.png.
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, existsSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import sharp from 'sharp'

const app = new URL('..', import.meta.url).pathname
const out = `${app}out/lab-qa-atelier`
mkdirSync(out, { recursive: true })
const WEB = 'http://localhost:3000'
const DEFOLD = 'http://localhost:8105'
const W = 390, H = 844, DPR = 2
const BOX = { x: 127.3, y: 247.1, w: 139.7, h: 420.7 }

let preview = null
if (!(await fetch(DEFOLD + '/').then((r) => r.ok).catch(() => false))) {
  const root = `${app}dist/html5/TinyMuseums`
  if (!existsSync(root + '/index.html')) { console.error(`FAIL no bundle at ${root}`); process.exit(1) }
  preview = spawn(process.execPath, ['/home/shan/tiny-museum/.omc/handoffs/parity-2/run/serve-preview.mjs', root, '8105'], { stdio: 'ignore' })
  for (let i = 0; i < 60; i++) { if (await fetch(DEFOLD + '/').then((r) => r.ok).catch(() => false)) break; await sleep(200) }
}
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit', '--disable-http-cache'] })
let failed = 0
const ok = (pass, line) => { if (!pass) failed++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${line}`) }
const look = (costume) => ({ version: 3, doc: { character: { v: 'bunny', at: 9 }, costume: { v: costume, at: 9 }, bow: { v: null, at: 9 }, top: { v: null, at: 9 } } })

async function page(costume) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR })
  await ctx.addInitScript((doc) => { try { localStorage.clear(); localStorage.setItem('tm_slot:anon:outfit', JSON.stringify(doc)) } catch {} }, look(costume))
  const p = await ctx.newPage(); const lines = []
  p.on('console', (m) => lines.push(m.text()))
  p.on('pageerror', (e) => lines.push('pageerror ' + e))
  return { ctx, p, lines }
}
async function waitFor(lines, re, ms = 30000, from = 0) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const m = lines.slice(from).map((l) => re.exec(l)).find(Boolean)
    if (m) return m
  }
  return null
}
const frames = (p, n) => p.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step() }), n)

// A saved outfit: both players read the same guest slot key, so the mirror comparison uses one look.
async function defold(costume) {
  const D = await page(costume)
  await D.p.goto(DEFOLD + '/', { waitUntil: 'domcontentloaded' })
  await D.p.waitForTimeout(3000)
  // A release build opens on the landing page; the hooks build is already in the hall.
  if (!D.lines.some((l) => /^TM_ROOM enter hall/.test(l))) {
    await D.p.mouse.click(W / 2, 430) // START VISIT
    await waitFor(D.lines, /^TM_ROOM enter hall/, 15000)
  }
  await waitFor(D.lines, /^TM_RIG outfit |^TM_MEMBER none/, 15000)
  // Test builds open the room directly; a release bundle walks in like a visitor.
  let hooks = false
  for (let i = 0; i < 5 && !hooks; i++) {
    await D.p.evaluate(() => { window.__tmRoom = 'atelier' })
    hooks = !!(await waitFor(D.lines, /^TM_ATELIER enter /, 1200))
  }
  if (!hooks) {
    await D.p.keyboard.down('ArrowLeft'); await D.p.waitForTimeout(5200); await D.p.keyboard.up('ArrowLeft')
    await D.p.waitForTimeout(500)
    await D.p.mouse.click(W / 2, 520) // the gallery door, centred on the visitor at the left end
    await waitFor(D.lines, /^TM_ROOM enter atelier/, 12000)
  }
  await waitFor(D.lines, /^TM_ATELIER loaded/, 15000)
  await D.p.waitForTimeout(1200)
  D.hooks = hooks
  return D
}
async function defoldMirror(D) {
  if (D.hooks) await D.p.evaluate(() => { window.__tmAtelier = 'mirror' })
  else {
    await D.p.keyboard.down('ArrowRight'); await D.p.waitForTimeout(900); await D.p.keyboard.up('ArrowRight'); await D.p.waitForTimeout(350)
    // Walk until the live mirror is in front of the glass; it then sits just right of the visitor.
    for (let i = 0; i < 12 && !D.lines.some((l) => /^TM_REFLECTION on/.test(l)); i++) {
      await D.p.keyboard.down('ArrowRight'); await D.p.waitForTimeout(100); await D.p.keyboard.up('ArrowRight'); await D.p.waitForTimeout(140)
    }
    const from = D.lines.length
    // Tap the glass itself: the mirror is the only large blue area in the red room.
    const roomFile = `${out}/room-before-mirror.png`
    await D.p.screenshot({ path: roomFile })
    const room = await rawFile(roomFile)
    let x0 = room.w, y0 = room.h, x1 = -1, y1 = -1
    for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
      const i = (y * room.w + x) * 3, r = room.data[i], g = room.data[i + 1], b = room.data[i + 2]
      if (b > r + 12 && g > r + 4 && g > 150 && b > 160) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    }
    if (x1 - x0 > 20) await D.p.mouse.click((x0 + x1) / 2 / DPR, (y0 + y1) / 2 / DPR)
    else await D.p.mouse.click(W / 2 + 35, H / 2)
    if (!(await waitFor(D.lines, /^TM_ATELIER open mirror/, 2500, from))) await D.p.mouse.click(W / 2, H / 2)
  }
  await waitFor(D.lines, /^TM_ATELIER open mirror/, 10000)
  await D.p.waitForTimeout(4200) // the once-a-session hand ring (2.8 s)
}
async function webMirror(costume) {
  const Wp = await page(costume)
  await Wp.p.goto(WEB + '/museum/atelier', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await Wp.p.waitForTimeout(9000)
  await Wp.p.evaluate(() => document.querySelector('.atelier-mirror')?.click())
  await Wp.p.waitForTimeout(4200)
  return Wp
}
async function shot(P, name) { await P.p.screenshot({ path: `${out}/${name}.png` }); return `${out}/${name}.png` }
async function raw(file, box) {
  const i = await sharp(file).extract({ left: Math.round(box.x * DPR), top: Math.round(box.y * DPR), width: Math.round(box.w * DPR), height: Math.round(box.h * DPR) }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: i.data, w: i.info.width, h: i.info.height }
}
async function rawFile(file) {
  const i = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: i.data, w: i.info.width, h: i.info.height }
}
// The bunny's warm white body (the focus ring is pink and the glass is blue), and its gold star.
function whiteBBox(img) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1, n = 0, rs = 0, gs = 0, bs = 0
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const i = (y * img.w + x) * 3, r = img.data[i], g = img.data[i + 1], b = img.data[i + 2]
    if (r > 228 && g > 215 && b > 205 && Math.abs(r - b) < 24) {
      n++; rs += r; gs += g; bs += b
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    }
  }
  return { n, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1) / 2, r: rs / n, g: gs / n, b: bs / n }
}
function star(img) {
  let x0 = img.w, x1 = -1, y0 = img.h, y1 = -1, n = 0
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    const i = (y * img.w + x) * 3, r = img.data[i], g = img.data[i + 1], b = img.data[i + 2]
    if (r > 235 && g > 175 && g < 235 && b < 135) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  }
  return { n, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
}
function purple(img) {
  let n = 0, r = 0, g = 0, b = 0
  for (let i = 0; i < img.data.length; i += 3) {
    const rr = img.data[i], gg = img.data[i + 1], bb = img.data[i + 2]
    if (bb > rr && bb > gg + 18 && rr > 40 && rr < 170 && bb > 50) { n++; r += rr; g += gg; b += bb }
  }
  return n ? { n, r: r / n, g: g / n, b: b / n } : { n: 0 }
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }

try {
  // 1. The close-up mirror, web and Defold, in the same Kiki look.
  const Dm = await defold('kiki'); await defoldMirror(Dm)
  const Wm = await webMirror('kiki')
  const dFile = await shot(Dm, 'defold-mirror'); const wFile = await shot(Wm, 'web-mirror')
  const dImg = await raw(dFile, BOX), wImg = await raw(wFile, BOX)
  const db = whiteBBox(dImg), wb = whiteBBox(wImg), ds = star(dImg), ws = star(wImg)
  ok(db.n > 500 && wb.n > 500, `the reflection draws the dressed bunny (web ${wb.n} px, Defold ${db.n} px)`)
  ok(Math.abs(db.w - wb.w) / wb.w < 0.1 && Math.abs(db.h - wb.h) / wb.h < 0.1,
    `reflection framing matches the web (web ${wb.w}x${wb.h}, Defold ${db.w}x${db.h})`)
  ok(Math.abs((db.x0 + db.x1) - (wb.x0 + wb.x1)) / 2 < 12 && Math.abs((db.y0 + db.y1) - (wb.y0 + wb.y1)) / 2 < 18,
    `reflection position matches the web (web ${wb.cx.toFixed(0)},${((wb.y0 + wb.y1) / 2).toFixed(0)}, Defold ${db.cx.toFixed(0)},${((db.y0 + db.y1) / 2).toFixed(0)})`)
  ok(Math.abs(db.r - wb.r) < 12 && Math.abs(db.g - wb.g) < 12 && Math.abs(db.b - wb.b) < 12,
    `reflection colours match the web (web ${wb.r.toFixed(0)},${wb.g.toFixed(0)},${wb.b.toFixed(0)}, Defold ${db.r.toFixed(0)},${db.g.toFixed(0)},${db.b.toFixed(0)})`)
  ok(ds.n > 20 && ws.n > 20 && Math.sign(ds.cx - db.cx) === Math.sign(ws.cx - wb.cx),
    `reflection is flipped the web's way (star side web ${Math.sign(ws.cx - wb.cx)}, Defold ${Math.sign(ds.cx - db.cx)})`)
  const dp = purple(dImg), wp = purple(wImg)
  ok(dp.n > 100 && wp.n > 100, `the Kiki dress shows in both reflections (web ${wp.n} px, Defold ${dp.n} px)`)
  ok(Math.abs(dp.r - wp.r) < 15 && Math.abs(dp.g - wp.g) < 15 && Math.abs(dp.b - wp.b) < 15,
    `reflection costume colours match the web (web ${wp.r.toFixed(0)},${wp.g.toFixed(0)},${wp.b.toFixed(0)}, Defold ${dp.r.toFixed(0)},${dp.g.toFixed(0)},${dp.b.toFixed(0)})`)
  await Dm.ctx.close(); await Wm.ctx.close()

  // 2. The entrance mirror: off beside the glass, on in front, and no full-size ghost.
  const Dr = await defold('kiki')
  const before = Dr.lines.length
  await Dr.p.keyboard.down('ArrowRight'); await Dr.p.waitForTimeout(480); await Dr.p.keyboard.up('ArrowRight')
  await Dr.p.waitForTimeout(400)
  ok(!(await waitFor(Dr.lines, /^TM_REFLECTION on/, 800, before)), 'the entrance mirror stays clear while the visitor is beside it')
  const onFrom = Dr.lines.length
  await Dr.p.keyboard.down('ArrowRight'); await Dr.p.waitForTimeout(780); await Dr.p.keyboard.up('ArrowRight')
  ok(!!(await waitFor(Dr.lines, /^TM_REFLECTION on/, 3000, onFrom)), 'the entrance mirror shows the reflection in front of the glass')
  await Dr.ctx.close()

  // 3. Kiki frames: every frame keeps the dress over the body, idle and turning.
  const Df = await defold('kiki')
  const clip = { x: 140, y: 555, width: 110, height: 155 }
  const idle = []
  for (let i = 0; i < 70; i++) {
    const f = `${out}/kiki-${String(i).padStart(2, '0')}.png`
    await Df.p.screenshot({ path: f, clip }); idle.push(purple(await rawFile(f)).n)
    await Df.p.waitForTimeout(20)
  }
  await Df.p.keyboard.down('ArrowRight'); await Df.p.waitForTimeout(120); await Df.p.keyboard.up('ArrowRight')
  const turn = []
  for (let i = 0; i < 30; i++) {
    const f = `${out}/kiki-turn-${String(i).padStart(2, '0')}.png`
    await Df.p.screenshot({ path: f, clip }); turn.push(purple(await rawFile(f)).n)
    await Df.p.waitForTimeout(20)
  }
  const im = median(idle), tm = median(turn)
  ok(idle.every((n) => n > 0.5 * im), `70 idle frames keep the Kiki dress (min ${Math.min(...idle)}, median ${im})`)
  ok(turn.every((n) => n > 0.35 * tm), `30 turning frames keep the Kiki dress (min ${Math.min(...turn)}, median ${tm})`)
  await Df.ctx.close()
} catch (e) {
  console.error('FAIL ' + (e?.stack ?? e))
  failed++
} finally {
  await browser.close()
  if (preview) preview.kill('SIGTERM')
}
console.log(failed ? 'FAILED' : 'PASS')
process.exit(failed ? 1 : 0)
