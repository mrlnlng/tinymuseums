// The hall's atelier door, the guide's "…" and Color Recall's START, against the web at d1080 / se / ph.
// The door is sampled over several frames because a pooled game object used to come back turned; the
// guide hint and the start card are measured where the web draws them (DOM) and where the Defold build
// paints them. Usage: node scripts/lab-hall-art.mjs [bundle-dir] [out-dir] [vp,list]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-hall-art')
const only = process.argv[4]?.split(',')
const sides = (process.env.SIDES ?? 'web,defold').split(',')
// The judge's arch bug was seen on the release bundle, which has no test hooks: check it separately.
const releaseBundle = process.env.RELEASE_BUNDLE ?? join(app, 'dist/html5/TinyMuseums')
const release = existsSync(join(releaseBundle, 'index.html'))
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP } = await import('./verify-lib.mjs')

const CAM_Y = (fh) => fh * (0.7766 - 0.5)
const DOOR = { x: -3.6, base: -0.26, w: 2.8 * 1112 / 1590, h: 2.8 }
const GUIDE = { x: 17.3, floor: -0.26 }
const computer = { x: 57.685, y: 0.936 }
let passed = true
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); passed &&= !!ok; return ok }

// A screenshot's rgba bytes.
async function pixels(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { w: info.width, h: info.height, d: data }
}
const at = (px, x, y) => { const i = (Math.round(y) * px.w + Math.round(x)) * 4; return [px.d[i], px.d[i + 1], px.d[i + 2]] }
function count(px, x0, y0, x1, y1, fn) {
  let n = 0
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(px.h, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(px.w, Math.ceil(x1)); x++) if (fn(...at(px, x, y))) n++
  return n
}
const red = (r, g, b) => r > 150 && g < 80 && b < 80
const cream = (r, g, b) => r > 235 && g > 228 && b > 212
const pink = (r, g, b) => r > 228 && g > 135 && g < 195 && b > 155 && b < 220
// Moss's idle art is khaki (r ~= g, blue well below), not green-dominant: r/g 188/185, b 140.
const olive = (r, g, b) => r > 95 && g > 95 && Math.abs(r - g) < 45 && b < g - 25
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b

// Two crops, resized the same, as mean-centred unit vectors: 1 means identical, ~0 unrelated.
async function gray(file, r) {
  const { data } = await sharp(file).extract({ left: Math.max(0, Math.round(r.x)), top: Math.max(0, Math.round(r.y)), width: Math.round(r.w), height: Math.round(r.h) })
    .resize(32, 28, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true })
  let m = 0
  for (const v of data) m += v
  m /= data.length
  const u = Float64Array.from(data, (v) => v - m)
  let n = 0
  for (const v of u) n += v * v
  n = Math.sqrt(n) || 1
  for (let i = 0; i < u.length; i++) u[i] /= n
  return u
}
function corr(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }
const flipRows = (a, w = 32) => { const b = new Float64Array(a.length); for (let y = 0; y < a.length / w; y++) b.set(a.subarray(y * w, (y + 1) * w), (a.length / w - 1 - y) * w); return b }

async function where(P) {
  const from = P.lines.length
  await P.page.evaluate(() => { window.__tmHook = 'where' })
  const end = Date.now() + 3000
  while (Date.now() < end && !P.lines.slice(from).some(([, t]) => /^TM_WHERE character /.test(t))) await P.page.waitForTimeout(100)
  const map = {}
  for (const [, t] of P.lines.slice(from)) {
    const m = /^TM_WHERE (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(t)
    if (m) map[m[1]] = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }
  }
  return map
}
const camOf = async (P) => P.side === 'web' ? await P.page.evaluate(() => window.__tmPerf?.snapshot().cameraX ?? 0) : P.cam
const toScreen = (P, x, y, cam) => {
  const { x: ox, y: oy, w, h } = P.rect
  const fh = Math.max(6.4, 3.6 / (w / h))
  return { x: ox + w / 2 + (x - cam) * h / fh, y: oy + h / 2 - (y - CAM_Y(fh)) * h / fh, ppu: h / fh }
}

// Short arrow holds on the web (the page may sit in a background context), the hook on Defold.
async function nav(P, x) {
  if (P.side === 'defold') {
    // The hall streams a page in as the camera reaches it; a single far teleport lands before the
    // computer's bay is known, so step through the pages as lab-views does.
    // Step in 10-unit page-sized hops: a single far teleport is clamped to the known layout and the
    // next page never streams in.
    const steps = x > 20 ? [...Array(Math.floor(x / 10)).keys()].map((i) => (i + 1) * 10).concat(x) : [x]
    for (const sx of steps) {
      await P.page.evaluate((h) => { window.__tmHook = h }, `goto:${sx}`)
      await P.page.waitForTimeout(2200)
    }
    return
  }
  // verify-lib's goto holds the key until the camera reaches the target (the hall streams pages in
  // on the way), so it can cross the whole hall; the old 10 x 1.6 s loop stopped after ~50 units.
  await P.goto(x)
}

// se/ph are touch devices: a mouse press in a mobile context misses the engine's touch handling.
async function tapAt(P, x, y) {
  if (P.vp === 'd1080') {
    await P.page.mouse.move(x, y); await P.page.mouse.down(); await P.page.waitForTimeout(90); await P.page.mouse.up()
    return
  }
  const cdp = await P.ctx.newCDPSession(P.page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await P.page.waitForTimeout(90)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

// 1. The atelier door's red bow stays at the top over several frames.
async function doorCheck(P, vp) {
  await nav(P, -2.9)
  const cam = await camOf(P)
  const c = toScreen(P, DOOR.x, DOOR.base + DOOR.h / 2, cam)
  const r = { x: c.x - DOOR.w * c.ppu / 2, y: c.y - DOOR.h * c.ppu / 2, w: DOOR.w * c.ppu, h: DOOR.h * c.ppu }
  let bad = 0
  for (let i = 0; i < 6; i++) {
    const f = join(out, `door-${vp}-${P.side}-${i}.png`)
    await P.page.screenshot({ path: f, scale: 'css' })
    const px = await pixels(f)
    const top = count(px, r.x + r.w * 0.32, r.y + r.h * 0.02, r.x + r.w * 0.68, r.y + r.h * 0.14, red)
    const bottom = count(px, r.x + r.w * 0.32, r.y + r.h * 0.86, r.x + r.w * 0.68, r.y + r.h * 0.98, red)
    // The arch's red curtain reaches the foot too, so a bottom count is not zero even upright; the bow
    // still has to out-red the bottom (an upside-down arch has the bow there instead).
    if (!(top > 30 && top > bottom)) bad++
    await P.page.waitForTimeout(120)
  }
  check(bad === 0, `${vp} ${P.side} atelier door bow at the top in every frame (${6 - bad}/6)`)
}

// 2. The guide's "…" is a 28 x 22 rounded cream pill, not a square with a cross seam.
async function hintCheck(P, vp) {
  await nav(P, GUIDE.x - 0.7)
  const web = P.side === 'web' ? await P.page.evaluate(() => {
    const e = document.querySelector('.door-guide-hint:not([hidden])')
    if (!e) return null
    const r = e.getBoundingClientRect(), s = getComputedStyle(e)
    return { x: r.x, y: r.y, w: r.width, h: r.height, bg: s.backgroundColor, radius: s.borderRadius }
  }) : null
  if (P.side === 'web') {
    globalThis.webHint = web
    // The web only creates a door's guide once its published door arrives; a phone-sized first load
    // can miss it. The pill is still measured on Defold; without a web hint there is nothing to match.
    if (!web) { console.log(`note ${vp} web has no door guide to measure`); return }
  } else {
    const end = Date.now() + 9000
    while (Date.now() < end && !P.lines.some(([, t]) => /^TM_GUIDE hint /.test(t))) await P.page.waitForTimeout(100)
    check(P.lines.some(([, t]) => /^TM_GUIDE hint /.test(t)), `${vp} defold guide hint shows near the pond door`)
  }
  const f = join(out, `hint-${vp}-${P.side}.png`)
  await P.page.screenshot({ path: f, scale: 'css' })
  const px = await pixels(f)
  const cam = await camOf(P)
  const g = toScreen(P, GUIDE.x, GUIDE.floor, cam)
  // The hint sits over the guide's head. Its cream pill is a separate small component; a plaque or a
  // painting's light patch nearby is much larger, so pick the 18-40 x 14-32 component nearest the guide.
  const box = { x: g.x - 120, y: g.y - 260, w: 240, h: 230 }
  const seen = new Set(), comps = []
  for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(px.h, box.y + box.h); y++)
    for (let x = Math.max(0, Math.floor(box.x)); x < Math.min(px.w, box.x + box.w); x++) {
      const key = y * px.w + x
      if (seen.has(key) || !cream(...at(px, x, y))) continue
      const stack = [[x, y]], cells = []
      seen.add(key)
      while (stack.length) {
        const [cx, cy] = stack.pop(); cells.push([cx, cy])
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy, nk = ny * px.w + nx
          if (nx < box.x || ny < box.y || nx >= box.x + box.w || ny >= box.y + box.h || seen.has(nk) || !cream(...at(px, nx, ny))) continue
          seen.add(nk); stack.push([nx, ny])
        }
      }
      const xs = cells.map(([cx]) => cx), ys = cells.map(([, cy]) => cy)
      const c = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1, n: cells.length }
      if (c.w >= 18 && c.w <= 40 && c.h >= 14 && c.h <= 32) comps.push(c)
    }
  comps.sort((a, b) => Math.abs((a.x + a.w / 2) - g.x) - Math.abs((b.x + b.w / 2) - g.x))
  const got = comps[0] ?? null
  check(!!got, `${vp} ${P.side} guide hint is a cream pill (${got ? `${got.w}x${got.h}` : 'none'})`)
  if (got) {
    // The exact bbox corners are wall in a rounded pill; a square (the old 9-slice bug) is cream there.
    const corners = [[got.x, got.y], [got.x + got.w - 1, got.y], [got.x, got.y + got.h - 1], [got.x + got.w - 1, got.y + got.h - 1]]
    const square = corners.filter(([x, y]) => cream(...at(px, x, y))).length
    check(square === 0, `${vp} ${P.side} guide hint corners are rounded (${square}/4 square)`)
    if (web) check(Math.abs(got.w - web.w) <= 5 && Math.abs(got.h - web.h) <= 5, `${vp} guide hint matches web ${web.w.toFixed(0)}x${web.h.toFixed(0)} (defold ${got.w}x${got.h})`)
    else if (globalThis.webHint) check(Math.abs(got.w - globalThis.webHint.w) <= 5 && Math.abs(got.h - globalThis.webHint.h) <= 5,
      `${vp} guide hint matches web ${globalThis.webHint.w.toFixed(0)}x${globalThis.webHint.h.toFixed(0)} (defold ${got.w}x${got.h})`)
  }
}

// H2-8. The pond door's guide and its talk card: the frog stands by the door before the tap (not hidden
// behind an NPC or waiting on a sheet), the card is the web's CSS box with the same wrapped line and font
// size, the portrait is upright, the scrim covers the window, and the guide's tap target is the web's.
async function guideTalkCheck(P, vp) {
  // Stand just past the door (not at H2-8's 16.8, where a resident bunny can stand over the guide on the
  // web too): from here the frog is beside the door on both sides and no NPC hides it.
  await nav(P, GUIDE.x + 1.2)
  await P.page.waitForTimeout(900)
  const stage = P.rect
  if (P.side === 'web') {
    const ok = await P.page.waitForFunction(() => {
      const e = document.querySelector('.door-guide')
      const b = e?.getBoundingClientRect()
      return !!b && !e.hidden && b.width > 0 && b.height > 0
    }, null, { timeout: 6000 }).then(() => true).catch(() => false)
    if (!ok) { console.log(`note ${vp} web has no door-guide to measure`); return }
    const guide = await P.page.evaluate(() => {
      const e = document.querySelector('.door-guide'), b = e.getBoundingClientRect()
      return { x: b.x, y: b.y, w: b.width, h: b.height, bg: getComputedStyle(e.querySelector('.door-guide-sprite')).backgroundImage }
    })
    const ppu = guide.w / (256 * 0.68 / 192) // the cel's world width, so a phone's exact frustum
    const cam = await camOf(P)
    const camY = (stage.h / ppu) * (0.7766 - 0.5)
    const wx = cam + (guide.x + guide.w / 2 - (stage.x + stage.w / 2)) / ppu
    const wy = camY + ((stage.y + stage.h / 2) - (guide.y + guide.h / 2)) / ppu
    const before = join(out, `talk-before-${vp}-web.png`)
    await P.page.screenshot({ path: before, scale: 'css' })
    const bp = await pixels(before)
    const seen = count(bp, guide.x + 6, guide.y + 6, guide.x + guide.w - 6, guide.y + guide.h - 6, olive)
    check(/moss-idle/.test(guide.bg), `${vp} web guide is Moss's idle art`)
    check(seen > 80, `${vp} web shows the frog beside the pond door before the tap (${seen} px)`)
    await tapAt(P, guide.x + guide.w / 2, guide.y + guide.h / 2)
    const open = await P.page.waitForFunction(() => {
      const e = document.querySelector('.guide-talk-card')
      const b = e?.getBoundingClientRect()
      return !!b && b.width > 0 && b.height > 0
    }, null, { timeout: 5000 }).then(() => true).catch(() => false)
    check(open, `${vp} web guide tap opens the talk card`)
    if (!open) return
    const talk = await P.page.evaluate(() => {
      const box = (sel) => {
        const e = document.querySelector(sel)
        if (!e) return null
        const b = e.getBoundingClientRect(), s = getComputedStyle(e)
        return { x: b.x, y: b.y, w: b.width, h: b.height, fs: parseFloat(s.fontSize), lh: s.lineHeight }
      }
      const line = document.querySelector('.guide-talk-line')
      const range = document.createRange(); if (line) range.selectNodeContents(line)
      const lines = line ? new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size : 0
      return { card: box('.guide-talk-card'), face: box('.guide-talk-face'), line: box('.guide-talk-line'), lines,
        scrim: box('.guide-talk-scrim'), text: line?.textContent }
    })
    const after = join(out, `talk-${vp}-web.png`)
    await P.page.screenshot({ path: after, scale: 'css' })
    globalThis.webTalk = globalThis.webTalk ?? {}
    globalThis.webTalk[vp] = { guide, talk, wx, wy, ppu, cam, before, after }
    check(Math.abs(talk.scrim.x) < 1 && Math.abs(talk.scrim.y) < 1 && Math.abs(talk.scrim.w - P.W) < 1 && Math.abs(talk.scrim.h - P.H) < 1,
      `${vp} web scrim covers the whole window (${talk.scrim.w}x${talk.scrim.h} of ${P.W}x${P.H})`)
    await P.page.keyboard.press('Escape')
    await P.page.waitForTimeout(400)
    return
  }

  const web = globalThis.webTalk?.[vp]
  const map = await where(P)
  const g = map['guide-pond']
  check(!!g, `${vp} defold has a door-guide tap target for the pond door`)
  if (web && g) {
    const celW = 256 * 0.68 / 192, celH = 224 * 0.68 / 192
    check(Math.abs(g.x - web.wx) < 0.035 && Math.abs(g.y - web.wy) < 0.035 && Math.abs(g.w - celW) < 0.035 && Math.abs(g.h - celH) < 0.035,
      `${vp} defold guide tap target matches the web's world box (${g.x.toFixed(3)},${g.y.toFixed(3)} ${g.w.toFixed(3)}x${g.h.toFixed(3)} vs ${web.wx.toFixed(3)},${web.wy.toFixed(3)})`)
  }
  const before = join(out, `talk-before-${vp}-defold.png`)
  await P.page.screenshot({ path: before, scale: 'css' })
  const bp = await pixels(before)
  if (web) {
    const seen = count(bp, web.guide.x + 6, web.guide.y + 6, web.guide.x + web.guide.w - 6, web.guide.y + web.guide.h - 6, olive)
    check(seen > 80, `${vp} defold shows the frog beside the pond door before the tap (${seen} px)`)
  }
  // Tap the guide's own world point with the Defold camera, not the web's screen rect: that is what the
  // replay's ev.find does, and its camera differs (H2-8 d1080).
  const world = web ? { x: web.wx, y: web.wy } : { x: GUIDE.x, y: GUIDE.floor }
  const point = toScreen(P, world.x, world.y, await camOf(P))
  await tapAt(P, point.x, point.y)
  const end = Date.now() + 5000
  let line = null
  while (Date.now() < end && !line) {
    line = P.lines.map(([, t]) => t).filter((t) => /^TM_GUIDE card /.test(t)).pop() ?? null
    if (!line) await P.page.waitForTimeout(100)
  }
  check(!!line, `${vp} defold guide tap opens the talk card`)
  if (!line) return
  const m = /^TM_GUIDE card ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) (\d+)/.exec(line)
  const card = { cssW: +m[1], cssH: +m[2], x: +m[3], y: +m[4], w: +m[5], h: +m[6], px: +m[7], lh: +m[8], lines: +m[10] }
  const after = join(out, `talk-${vp}-defold.png`)
  await P.page.screenshot({ path: after, scale: 'css' })
  if (web) {
    const W = web.talk
    const centered = Math.abs(card.x + card.w / 2 - card.cssW / 2) <= 6
    const bottom = Math.abs(card.cssH - (card.y + card.h) - 20) <= 6
    check(Math.abs(card.w - W.card.w) <= 6 && Math.abs(card.h - W.card.h) <= 7 && centered && bottom,
      `${vp} defold card ${card.w.toFixed(0)}x${card.h.toFixed(0)} centred at ${card.x.toFixed(0)} with 20 px below vs web ${W.card.w.toFixed(0)}x${W.card.h.toFixed(0)} at ${W.card.x.toFixed(0)}`)
    check(card.px === W.line.fs, `${vp} defold line is the web's ${W.line.fs}px (${card.px}px)`)
    check(card.lines === W.lines, `${vp} defold line wraps to ${W.lines} line(s) like the web (${card.lines})`)
    // The canvas can be letterboxed inside the window (d1080's is 1877x1056 in a 1920x1080 page), but the
    // card is centred in it, so the face lands at the web's page box; crop there on both screenshots.
    const dface = W.face
    const upright = await gray(after, { x: dface.x - 4, y: dface.y - 4, w: dface.w + 8, h: dface.h + 8 })
    const webFace = await gray(web.after, { x: W.face.x - 4, y: W.face.y - 4, w: W.face.w + 8, h: W.face.h + 8 })
    const same = corr(upright, webFace), mirror = corr(upright, flipRows(webFace))
    check(same > mirror + 0.05, `${vp} defold portrait is upright like the web (match ${same.toFixed(2)} vs flipped ${mirror.toFixed(2)})`)
    const scrim = P.lines.map(([, t]) => t).filter((t) => /^TM_GUIDE scrim /.test(t)).pop()
    const sm = scrim && /^TM_GUIDE scrim (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) ([\d.]+)/.exec(scrim)
    if (sm) {
      const dw = card.cssW * +sm[5], dh = card.cssH * +sm[5]
      check(+sm[2] - +sm[1] >= dw - 0.5 && +sm[4] - +sm[3] >= dh - 0.5,
        `${vp} defold scrim covers the window (${(+sm[2] - +sm[1]).toFixed(0)}x${(+sm[4] - +sm[3]).toFixed(0)} of ${dw.toFixed(0)}x${dh.toFixed(0)})`)
    }
    if (vp !== 'd1080') {
      // The old band left the CSS margins undimmed: the wall at x 8 stayed bright while x 100 dimmed.
      const ap = await pixels(after)
      const y = Math.round(P.H * 0.3), left = [bp, ap], x1 = 8, x2 = 100
      const r1 = lum(...at(left[1], x1, y)) / Math.max(1, lum(...at(left[0], x1, y)))
      const r2 = lum(...at(left[1], x2, y)) / Math.max(1, lum(...at(left[0], x2, y)))
      check(Math.abs(r1 - r2) < 0.06 && r1 < 0.95, `${vp} defold scrim dims the side margin like the hall (${r1.toFixed(2)} vs ${r2.toFixed(2)})`)
    }
  }
  await P.page.keyboard.press('Escape')
  await P.page.waitForTimeout(400)
}

// 4. The release build's arch: no hooks, so the camera is the web's left bound and the door rect is
// projected from it. The gold frame says the arch is on screen; the red bow must be at the top then.
async function releaseDoorCheck(P, vp) {
  const fh = Math.max(6.4, 3.6 / (P.W / P.H))
  const cam = -4.7385 + (fh * P.W / P.H) / 2
  const c = toScreen(P, DOOR.x, DOOR.base + DOOR.h / 2, cam)
  const r = { x: c.x - DOOR.w * c.ppu / 2, y: c.y - DOOR.h * c.ppu / 2, w: DOOR.w * c.ppu, h: DOOR.h * c.ppu }
  let seen = 0, bad = 0
  const snap = async (tag) => {
    const f = join(out, `release-door-${vp}-${tag}.png`)
    await P.page.screenshot({ path: f, scale: 'css' })
    const px = await pixels(f)
    const gold = count(px, r.x, r.y, r.x + r.w, r.y + r.h, (rr, gg, bb) => rr > 150 && rr < 255 && gg > 100 && gg < 210 && bb < 120 && rr > gg && gg > bb + 40)
    if (gold < 300) return false
    seen++
    const top = count(px, r.x + r.w * 0.32, r.y + r.h * 0.02, r.x + r.w * 0.68, r.y + r.h * 0.14, red)
    const bottom = count(px, r.x + r.w * 0.32, r.y + r.h * 0.86, r.x + r.w * 0.68, r.y + r.h * 0.98, red)
    if (!(top > 30 && top > bottom)) bad++
    return true
  }
  // At 1920 the arch is on screen from the first frame (the camera is already at its left bound, 0.95),
  // so sample the first 20 s every 100 ms. On the phones the camera starts at 0 and the arch is off
  // screen until the judge's held-left walk, so sample it there.
  if (vp === 'd1080') {
    for (let i = 0; i < 200; i++) {
      await snap(`boot-${String(i).padStart(3, '0')}`)
      await P.page.waitForTimeout(100)
    }
  } else {
    await P.page.waitForTimeout(11000)
  }
  await P.page.keyboard.down('ArrowLeft'); await P.page.waitForTimeout(4000); await P.page.keyboard.up('ArrowLeft')
  await P.page.waitForTimeout(500)
  for (let i = 0; i < 6; i++) { await snap(`left-${i}`); await P.page.waitForTimeout(120) }
  check(seen > 0, `${vp} release arch is visible (${seen} frames)`)
  check(bad === 0, `${vp} release atelier door bow at the top in every arch frame (${seen - bad}/${seen})`)
}

// 5. Color Recall's intro card draws its START button.
async function colorCheck(P, vp) {
  await nav(P, computer.x)
  const webRow = P.side === 'web' ? await P.page.evaluate(() => {
    const rows = [...document.querySelectorAll('.gamedesktop-app')]
    const e = rows.find((n) => /Color Recall/i.test(n.textContent ?? ''))
    if (!e) return null
    const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }
  }) : null
  let start = null
  for (let attempt = 0; attempt < 4 && !start; attempt++) {
    const cam = await camOf(P)
    const c = toScreen(P, computer.x, computer.y, cam)
    await tapAt(P, c.x, c.y)
    await P.page.waitForTimeout(700)
    let row = webRow
    // The desktop is opened by the tap above, so the web row only exists now, not in webRow.
    if (!row && P.side === 'web') {
      row = await P.page.evaluate(() => {
        const e = [...document.querySelectorAll('.gamedesktop-app')].find((n) => /Color Recall/i.test(n.textContent ?? ''))
        if (!e) return null
        const r = e.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height }
      })
    }
    if (!row && P.side === 'defold') {
      const line = [...P.lines].reverse().find(([, t]) => /^TM_MG desktop /.test(t))?.[1]
      row = Object.fromEntries((line ?? '').split(' ').slice(3).map((p) => { const [k, v] = p.split(':'); const [x, y, w, h] = v.split(',').map(Number); return [k, { x, y, w, h }] })).color
    }
    if (row) {
      const { x: ox, y: oy } = P.rect
      await tapAt(P, ox + row.x + row.w / 2, oy + row.y + row.h / 2)
      await P.page.waitForTimeout(900)
    }
    if (P.side === 'web') {
      start = await P.page.evaluate(() => {
        const e = document.querySelector('.colorrecall-intro .button')
        if (!e) return null
        const r = e.getBoundingClientRect(), s = getComputedStyle(e)
        return { x: r.x, y: r.y, w: r.width, h: r.height, label: (e.textContent ?? '').trim(), bg: s.backgroundColor }
      })
    } else {
      const line = [...P.lines].reverse().find(([, t]) => /^TM_MG color intro /.test(t))?.[1]
      const m = line && /(?:^| )start:(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(line)
      if (m) start = { x: +m[1] + P.rect.x, y: +m[2] + P.rect.y, w: +m[3], h: +m[4] }
      if (!m) { const c = toScreen(P, computer.x, computer.y, await camOf(P)); await tapAt(P, c.x, c.y) }
    }
  }
  check(!!start, `${vp} ${P.side} Color Recall start card opens with a START hit (${start ? 'yes' : 'no'})`)
  if (!start) return
  if (P.side === 'web') check(/start/i.test(start.label) && /255,\s*161,\s*189/.test(start.bg), `${vp} web START is a pink button (${start.label}, ${start.bg})`)
  else {
    const f = join(out, `color-${vp}-${P.side}.png`)
    await P.page.screenshot({ path: f, scale: 'css' })
    const px = await pixels(f)
    const painted = count(px, start.x, start.y, start.x + start.w, start.y + start.h, pink)
    check(painted > 200, `${vp} defold START is painted pink (${painted} px in ${start.w.toFixed(0)}x${start.h.toFixed(0)})`)
  }
  if (P.side === 'web') globalThis.webStart = start
  else if (globalThis.webStart) check(Math.abs(start.w - globalThis.webStart.w) <= 6 && Math.abs(start.h - globalThis.webStart.h) <= 6,
    `${vp} defold START matches web ${globalThis.webStart.w.toFixed(0)}x${globalThis.webStart.h.toFixed(0)} (${start.w.toFixed(0)}x${start.h.toFixed(0)})`)
}

const browser = await launch()
for (const vp of Object.keys(VP).filter((v) => (!only || only.includes(v)) && ['d1080', 'se', 'ph'].includes(v))) {
  globalThis.webHint = null
  globalThis.webStart = null
  globalThis.webTalk = {}
  for (const side of sides) {
    let P
    try {
      P = await open(browser, side, vp, { bundle, settle: side === 'web' ? 15000 : 12000 })
      if (side === 'web') {
        // The hall's own overlay text means the scene is up. .door-guide is not a readiness signal: the
        // web creates it only once the published doors land, and a phone-sized first load can miss it.
        const ok = await P.page.waitForFunction(() => /THE ENTRANCE|VISITOR CENTER/.test(document.body.innerText), null, { timeout: 30000 })
          .then(() => true).catch(() => false)
        check(ok, `${vp} web hall is ready`)
        if (!ok) { await P.ctx.close(); continue }
      }
      await doorCheck(P, vp)
      await hintCheck(P, vp)
      await guideTalkCheck(P, vp)
      await colorCheck(P, vp)
    } catch (e) {
      check(false, `${vp} ${side} lab error: ${String(e).slice(0, 160)}`)
    } finally { await P?.ctx.close() }
  }
  if (release) {
    let R
    try {
      R = await open(browser, 'defold', vp, { bundle: releaseBundle, settle: 1000 })
      await releaseDoorCheck(R, vp)
    } catch (e) {
      check(false, `${vp} release arch lab error: ${String(e).slice(0, 160)}`)
    } finally { await R?.ctx.close() }
  }
}
await browser.close()
writeFileSync(join(out, 'result.txt'), passed ? 'ALL OK\n' : 'FAILED\n')
console.log(passed ? 'ALL ok' : 'FAILED')
if (!passed) process.exit(1)
