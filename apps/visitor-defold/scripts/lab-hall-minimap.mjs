// The hall's minimap against the web's at 1920x1080, 375x667 and 390x844, driving the real dev server
// (the Defold bundle is served under /__defold and its /api is proxied), the way the int5 replay did.
// H2-30 (joined gallery icons, their place and colour), NEW 5 (the pin tip and the current bar) and
// NEW 6 (the atelier's map of a hall already seen). Usage: node scripts/lab-hall-minimap.mjs [bundle-dir] [out-dir]
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-hall-minimap')
const WEB = 'http://localhost:3000'
await mkdir(out, { recursive: true })

const SIZES = [
  { id: 'd1080', w: 1920, h: 1080, dpr: 1, touch: false },
  { id: 'se', w: 375, h: 667, dpr: 3, touch: true },
  { id: 'ph', w: 390, h: 844, dpr: 3, touch: true },
]
const STOPS = [10, 14, 22, 36]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
let checks = 0, failed = 0
function check(ok, line) {
  checks++
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`)
  return ok
}
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n
const within = (a, b, tol = 0.75) => Math.abs(a - b) <= tol
const rgb255 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255)
const colorStr = (c) => `rgb(${rgb255(c[0])}, ${rgb255(c[1])}, ${rgb255(c[2])})`
const panOf = (transform) => { const m = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(transform ?? ''); return m ? { x: +m[1], y: +m[2] } : null }
const iconCenter = (transform) => { const m = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(transform ?? ''); return m ? { x: +m[1] + 5, y: +m[2] + 5 } : null }
const TINTS = ['entrance', 'gallery', 'cafe', 'giftShop', 'atelierEntrance', 'collection']
const tintOf = (room) => room.tint ?? (room.tints ?? []).find((t) => TINTS.includes(t))

function newContext(size) {
  return browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch })
}
async function routeDefold(ctx) {
  // The pieces the build asks for are local; /api goes to the dev server, as verify-lib does for the replay.
  await ctx.route('**/__defold**', async (route) => {
    const u = new URL(route.request().url())
    let path = decodeURIComponent(u.pathname.replace(/^\/__defold/, ''))
    if (path.startsWith('/api/')) return route.continue({ url: WEB + path + u.search })
    if (path === '/' || path === '') path = '/index.html'
    let file = join(root, normalize(path))
    if (path.startsWith('/pieces/')) file = [join(app, 'assets/pieces', path.slice(8)), join(app, 'out/fixture-media/pieces', path.slice(8))].find((f) => existsSync(f))
    if (!file) return route.fulfill({ status: 404, body: '' })
    try { return route.fulfill({ status: 200, contentType: types[extname(path)] ?? 'application/octet-stream', body: await readFile(file) }) }
    catch { return route.fulfill({ status: 404, body: '' }) }
  })
}
async function tap(page, touch, x, y) {
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await page.waitForTimeout(90)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(90); await page.mouse.up() }
  await page.waitForTimeout(400)
}
// A drag that starts at (x1, y1) and releases at (x2, y2): touch for the phones, mouse on the desktop.
async function drag(page, touch, x1, y1, x2, y2) {
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] })
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / 10, y: y1 + (y2 - y1) * i / 10 }] })
      await page.waitForTimeout(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await page.mouse.move(x1, y1)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10, { steps: 1 })
    await page.mouse.up()
  }
  await page.waitForTimeout(1500)
}
// The drawn minimap border, read from the page. The gold frame is a long straight line on each
// edge, so count gold pixels per row/column inside the edge strips: garland sprites above the panel
// and map walls inside it are patchy and lose to the continuous border (and are outside the strips).
async function borderEdges(page, panel) {
  const clip = { x: Math.max(0, panel.x - 3), y: Math.max(0, panel.y - 3), width: panel.w + 6, height: panel.h + 6 }
  const buf = await page.screenshot({ clip })
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  const sx = info.width / clip.width, sy = info.height / clip.height
  const gold = (i) => { const r = data[i], g = data[i + 1], b = data[i + 2]; return r >= 150 && r <= 255 && g >= 100 && g <= 205 && b >= 20 && b <= 120 && r > g && g >= b + 40 }
  const rows = new Map(), cols = new Map()
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (!gold((y * info.width + x) * info.channels)) continue
      const px = clip.x + x / sx, py = clip.y + y / sy
      if (px >= panel.x + 8 && px <= panel.x + panel.w - 8) rows.set(py, (rows.get(py) ?? 0) + 1)
      if (py >= panel.y + 8 && py <= panel.y + panel.h - 8) cols.set(px, (cols.get(px) ?? 0) + 1)
    }
  }
  const pick = (map, lo, hi, need, lower) => {
    const hits = [...map].filter(([v, n]) => v >= lo && v <= hi && n >= need).map(([v]) => v)
    if (hits.length === 0) return null
    return lower ? Math.min(...hits) : Math.max(...hits)
  }
  const left = pick(cols, panel.x - 2, panel.x + 5, panel.h * sy * 0.5, true)
  const right = pick(cols, panel.x + panel.w - 5, panel.x + panel.w + 2, panel.h * sy * 0.5, false)
  const top = pick(rows, panel.y - 2, panel.y + 5, panel.w * sx * 0.5, true)
  const bottom = pick(rows, panel.y + panel.h - 5, panel.y + panel.h + 2, panel.w * sx * 0.5, false)
  if ([left, right, top, bottom].some((v) => v == null)) return null
  return { left, right, top, bottom }
}
const translateOf = (transform) => { const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(transform ?? ''); return m ? { x: +m[1], y: +m[2] } : null }
async function canvasRect(page) {
  return page.evaluate(() => { const c = document.getElementById('canvas')?.getBoundingClientRect(); const s = document.querySelector('.screen')?.getBoundingClientRect(); return { x: c?.x ?? s?.x ?? 0, y: c?.y ?? s?.y ?? 0, w: c?.width ?? s?.width ?? 0, h: c?.height ?? s?.height ?? 0 } })
}
const toScreen = (p, cameraX, st, w, h) => {
  const fh = Math.max(6.4, 3.6 / (w / h)), cameraY = fh * (0.7766 - 0.5)
  return { x: st.x + w / 2 + (p.x - cameraX) * h / fh, y: st.y + h / 2 - (p.y - cameraY) * h / fh }
}

async function openDefold(size) {
  const ctx = await newContext(size)
  await routeDefold(ctx)
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => lines.push(m.text().trim()))
  page.on('pageerror', (e) => lines.push('pageerror ' + String(e)))
  await page.goto(`${WEB}/__defold/?tm=1`, { waitUntil: 'domcontentloaded', timeout: 120000 })
  const has = (re) => lines.find((l) => re.test(l))
  const waitFor = async (re, ms = 60000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = has(re); if (l) return l; await page.waitForTimeout(150) } }
  await waitFor(/^TM_BOOT/); await waitFor(/^TM_STATS/); await waitFor(/^TM_MAP drawn/)
  const camera = () => { const l = [...lines].reverse().find((x) => /^TM_STATS .* camera=/.test(x)); return l ? Number(/camera=(-?[\d.]+)/.exec(l)[1]) : NaN }
  async function walkTo(x) {
    for (let i = 0; i < 30; i++) {
      const c = camera()
      if (Number.isFinite(c) && Math.abs(c - x) < 0.25) break
      const key = Number.isFinite(c) && c > x ? 'ArrowLeft' : 'ArrowRight'
      await page.keyboard.down(key)
      await page.waitForTimeout(Math.min(900, Math.max(180, Math.abs(x - (Number.isFinite(c) ? c : 0)) * 220)))
      await page.keyboard.up(key)
      await page.waitForTimeout(1400)
    }
    return camera()
  }
  async function measure() {
    const roomMap = new Map(), icons = []; let pin, pintip, view, here, box, head, hint
    const marks = new Map()
    for (const l of lines) {
      let m
      if ((m = /^TM_MAP room (\S+) (\S+) (\S+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (\S+) (\d+)/.exec(l))) {
        // The web's floor rect is inset 1.5 px from the room's wall rect; compare like for like.
        roomMap.set(m[1] + ':' + m[3], { place: m[1], tint: m[2], key: m[3], x: +m[4] + 1.5, y: +m[5] + 1.5, w: +m[6] - 3, h: +m[7] - 3, unknown: m[8] === 'true', keys: +m[9] })
      } else if ((m = /^TM_MAP icon (\S+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) icons.push({ tint: m[1], x: +m[2], y: +m[3] })
      else if ((m = /^TM_MAP pin (-?[\d.]+) (-?[\d.]+)/.exec(l))) pin = { x: +m[1], y: +m[2] }
      else if ((m = /^TM_MAP pintip (-?[\d.]+) (-?[\d.]+)/.exec(l))) pintip = { x: +m[1], y: +m[2] }
      else if ((m = /^TM_MAP view (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) view = { panX: +m[1], panY: +m[2], x: +m[3], y: +m[4], w: +m[5], h: +m[6] }
      else if ((m = /^TM_MAP here (.+)/.exec(l))) here = m[1]
      else if ((m = /^TM_MAP box panel (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) title (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) fold (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) well (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
        const n = m.slice(1).map(Number)
        box = { panel: { x: n[0], y: n[1], w: n[2], h: n[3] }, title: { x: n[4], y: n[5], w: n[6], h: n[7] }, fold: { x: n[8], y: n[9], w: n[10], h: n[11] }, well: { x: n[12], y: n[13], w: n[14], h: n[15] } }
      } else if ((m = /^TM_MAP rect board (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) head (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
        head = { x: +m[5], y: +m[6], w: +m[7], h: +m[8] }
      } else if ((m = /^TM_HINT rect (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) hint = { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
      else if ((m = /^TM_MAP mark (\S+) (\d) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
        marks.set(m[1], { on: m[2] === '1', icon: [+m[6], +m[7], +m[8]] })
      }
    }
    return { camera: camera(), rooms: [...roomMap.values()], icons, pin, pintip, view, here, box, head, hint, marks: Object.fromEntries(marks), stage: await canvasRect(page) }
  }
  async function snap(name) {
    const m = await measure(); if (!m.view) return
    const st = await canvasRect(page)
    await page.screenshot({ path: join(out, `${size.id}-defold-${name}.png`), clip: { x: Math.max(0, st.x + m.view.x - 10), y: Math.max(0, st.y + m.view.y - 10), width: 280, height: 190 } })
  }
  async function visitorX() {
    const from = lines.length
    await page.evaluate(() => { window.__tmHook = 'world' })
    await page.waitForTimeout(400)
    const l = lines.slice(from).find((t) => /^TM_WORLD character /.test(t))
    return l ? Number(/^TM_WORLD character (-?[\d.]+)/.exec(l)[1]) : NaN
  }
  return { page, ctx, lines, camera, walkTo, measure, snap, visitorX }
}

async function openWeb(size) {
  const ctx = await newContext(size)
  const page = await ctx.newPage()
  page.on('pageerror', () => {})
  await page.goto(`${WEB}/museum`, { waitUntil: 'load', timeout: 120000 })
  // The first visit's hint is up for 4.5 s and the minimap is above it (z-index 6 vs 3), so record
  // its resting box as soon as it appears, before the intro and the minimap settle.
  await page.waitForSelector('.swipe-hint', { timeout: 45000 }).catch(() => {})
  await page.waitForTimeout(500)
  const webHint = await page.evaluate(() => {
    const e = document.querySelector('.swipe-hint')
    if (!e) return null
    const r = e.getBoundingClientRect(), st = document.querySelector('.screen')?.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, text: e.textContent, stage: st ? { x: st.x, y: st.y, w: st.width, h: st.height } : null }
  })
  await page.waitForFunction(() => document.querySelector('.minimap') && window.__tmPerf, null, { timeout: 90000 }).catch(() => {})
  await page.waitForTimeout(9000)
  const camera = () => page.evaluate(() => window.__tmPerf?.snapshot().cameraX).catch(() => NaN)
  async function walkTo(x) {
    for (let i = 0; i < 40; i++) {
      const c = await camera()
      if (Number.isFinite(c) && Math.abs(c - x) < 0.25) break
      const key = Number.isFinite(c) && c > x ? 'ArrowLeft' : 'ArrowRight'
      await page.keyboard.down(key)
      const end = Date.now() + 5000
      while (Date.now() < end) {
        const n = await camera()
        if (key === 'ArrowRight' ? n >= x - 0.15 : n <= x + 0.15) break
        await page.waitForTimeout(25)
      }
      await page.keyboard.up(key)
      await page.waitForTimeout(1000)
    }
    return camera()
  }
  async function measure() {
    const m = await page.evaluate(() => {
      const bb = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
      const win = document.querySelector('.minimap-window')?.getBoundingClientRect()
      const root = document.querySelector('.minimap')
      const st = document.querySelector('.screen')?.getBoundingClientRect()
      const rooms = [...document.querySelectorAll('.map-room')].map((g) => {
        const f = g.querySelector('.map-floor'); const icon = g.querySelector('.map-icon')
        const line = icon?.querySelector('path.is-line'), fill = icon?.querySelector('path:not(.is-line)')
        return {
          place: g.classList.contains('is-hall') ? 'hall' : 'atelier',
          tints: [...g.classList].filter((c) => c.startsWith('is-') && !['is-hall', 'is-atelier', 'is-current', 'is-unknown'].includes(c)).map((c) => c.slice(3)),
          current: g.classList.contains('is-current'), unknown: g.classList.contains('is-unknown'),
          x: f ? +f.getAttribute('x') : 0, y: f ? +f.getAttribute('y') : 0, w: f ? +f.getAttribute('width') : 0, h: f ? +f.getAttribute('height') : 0,
          icon: icon ? { transform: icon.getAttribute('transform'), fill: fill ? getComputedStyle(fill).fill : null, stroke: line ? getComputedStyle(line).stroke : null } : null,
        }
      })
      return { camera: window.__tmPerf?.snapshot().cameraX, root: bb('.minimap'), place: bb('.minimap-place'), title: bb('.minimap-title'), fold: bb('.minimap-fold'), win: win ? { x: win.x, y: win.y, w: win.width, h: win.height } : null, pan: document.querySelector('.minimap-plan > g')?.getAttribute('transform'), atelier: root?.classList.contains('is-atelier'), here: document.querySelector('.minimap-here')?.textContent, rooms, you: document.querySelector('.minimap-you')?.style.transform ?? null, stage: { x: st?.x ?? 0, y: st?.y ?? 0, w: st?.width ?? 0, h: st?.height ?? 0 } }
    })
    m.you = translateOf(m.you)
    m.hint = webHint
    return m
  }
  async function snap(name) {
    const m = await measure(); if (!m.win) return
    await page.screenshot({ path: join(out, `${size.id}-web-${name}.png`), clip: { x: Math.max(0, m.win.x - 10), y: Math.max(0, m.win.y - 10), width: 280, height: 190 } })
  }
  return { page, ctx, camera, walkTo, measure, snap }
}

function visible(rooms, pan, width) {
  if (!pan) return rooms
  const left = -pan.x + 0.01, right = -pan.x + width - 0.01
  return rooms.filter((r) => r.x + r.w > left && r.x < right).sort((a, b) => a.x - b.x)
}
function desc(m) {
  return m.rooms.map((r) => `${r.place}/${tintOf(r)} x${round(r.x)} w${round(r.w)}${r.unknown ? ' unknown' : ''}${r.icon == null ? '' : ' icon'}`).join('; ')
}
async function compareVisible(label, d, w) {
  const wPan = panOf(w.pan), dPan = d.view
  const wVis = visible(w.rooms.filter((r) => r.place === 'hall'), wPan, w.win?.w ?? 0)
  const dVis = visible(d.rooms.filter((r) => r.place === 'hall'), dPan ? { x: dPan.panX } : null, dPan?.w ?? 0)
  // Only what the window shows: a room running past its edge is clipped there, so its off-window end
  // (which follows the page stream) is not part of the comparison.
  const left = wPan ? -wPan.x : 0, right = wPan ? -wPan.x + (w.win?.w ?? 0) : Infinity
  const shown = (r, l, rt) => Math.min(r.x + r.w, rt) - Math.max(r.x, l)
  const same = wVis.length === dVis.length && wVis.every((wr, i) => {
    const dr = dVis[i]
    return tintOf(wr) === tintOf(dr) && within(wr.x, dr.x) && within(wr.y, dr.y) && within(shown(wr, left, right), shown(dr, left, right)) && within(wr.h, dr.h) && wr.unknown === dr.unknown
  })
  check(same, `${label}: the visible plan matches web (defold ${desc({ rooms: dVis })} | web ${desc({ rooms: wVis })})`)
  if (!same) return false
  // An icon is drawn at the centre of every known floor room at least 14 map px wide, clipped by the
  // window: the web draws it off-window, so its centre must match even when the pin hides it.
  for (let i = 0; i < wVis.length; i++) {
    const wr = wVis[i], dr = dVis[i]
    if (wr.unknown || wr.w < 11) continue
    const wc = iconCenter(wr.icon?.transform), dc = { x: dr.x + dr.w / 2, y: dr.y + dr.h / 2 }
    const di = d.icons.find((n) => n.tint === tintOf(dr) && within(n.x, dc.x) && within(n.y, dc.y))
    check(wc && di && within(wc.x, dc.x) && within(wc.y, dc.y), `${label}: ${tintOf(dr)} icon at the web's place (defold ${di ? 'drawn' : 'missing'} ${round(dc.x)},${round(dc.y)} | web ${wc ? round(wc.x) + ',' + round(wc.y) : 'none'})`)
    if (wc) check((wc.x + (wPan?.x ?? 0)) > 0 === (dc.x + (dPan?.panX ?? 0)) > 0, `${label}: ${tintOf(dr)} icon visible on the same side (defold ${round(dc.x + (dPan?.panX ?? 0))} web ${round(wc.x + (wPan?.x ?? 0))})`)
  }
  // The web marks the current floor room brighter and its icon pink; a joined room's last key wins the
  // class loop, so only the last gallery of a merged run ever stays marked.
  const wOn = w.rooms.filter((r) => r.current).map((r) => tintOf(r))
  const dOn = Object.entries(d.marks).filter(([, v]) => v.on).map(([k]) => { const r = d.rooms.find((x) => x.place + ':' + x.key === k); return r ? tintOf(r) : k })
  check(wOn.length === dOn.length && wOn.every((t) => dOn.includes(t)), `${label}: current room highlighted like web (defold ${dOn.join(',') || 'none'} | web ${wOn.join(',') || 'none'})`)
  const wCurrent = w.rooms.find((r) => r.current)
  const dCurrent = d.rooms.find((r) => d.marks[r.place + ':' + r.key]?.on)
  if (wCurrent && dCurrent) {
    const dm = d.marks[dCurrent.place + ':' + dCurrent.key]
    check(colorStr(dm.icon) === wCurrent.icon?.fill || colorStr(dm.icon) === wCurrent.icon?.stroke, `${label}: current icon colour ${colorStr(dm.icon)} vs web ${wCurrent.icon?.fill ?? wCurrent.icon?.stroke}`)
  }
  return true
}

const only = process.env.LAB_SIZES ? new Set(process.env.LAB_SIZES.split(',')) : null
for (const size of SIZES.filter((s) => !only || only.has(s.id))) {
  console.log(`note ${size.id}: ${size.w}x${size.h} dpr${size.dpr}`)
  const web = await openWeb(size)
  const webHall = {}
  for (const x of STOPS) { await web.walkTo(x); await web.page.waitForTimeout(1200); webHall[x] = await web.measure(); await web.snap(`hall-x${x}`) }
  const d = await openDefold(size)
  const dHall = {}
  for (const x of STOPS) {
    const cam = await d.walkTo(x); await d.page.waitForTimeout(1600)
    dHall[x] = await d.measure()
    console.log(`note ${size.id} x${x}: defold camera ${round(cam, 2)} web camera ${round(webHall[x].camera, 2)}; defold pages ${d.lines.filter((l) => l.startsWith('TM_PAGE ')).map((l) => l.slice(8)).join(' | ')}`)
    await d.snap(`hall-x${x}`)
  }
  // NEW 7: the heading names the room under the visitor. The walk stops on the camera, and the web's
  // camera-correction steps can leave the visitor a little off-centre, so put the Defold visitor on the
  // web's pin before comparing the name: the room cut itself must agree.
  {
    const wm = webHall[22], dm = dHall[22]
    if (wm?.you && dm?.pin) {
      const dx = (wm.you.x - dm.pin.x) / 5
      let aligned = dm
      if (Math.abs(dx) > 0.4) {
        const x0 = await d.visitorX()
        await d.page.evaluate((h) => { window.__tmHook = h }, `goto:${x0 + dx}`)
        await d.page.waitForTimeout(2500)
        aligned = await d.measure()
      }
      check(aligned.here === wm.here, `${size.id} x22: the minimap names the room under the visitor like web (defold ${aligned.here} | web ${wm.here}, pin dx ${round(dx)}px)`)
    } else check(false, `${size.id} x22: the minimap room name measured`)
  }
  for (const x of [STOPS[0], STOPS[1]]) await compareVisible(`${size.id} x${x}`, dHall[x], webHall[x])
  for (const [label, m] of [[`${size.id} x10`, dHall[10]], [`${size.id} x14`, dHall[14]], [`${size.id} x36`, dHall[36]]]) {
    check(m.pintip && m.pin && within(m.pintip.x, m.pin.x, 1.5) && within(m.pintip.y, m.pin.y, 2.5), `${label}: pin tip on the visitor's spot (tip ${m.pintip ? round(m.pintip.x) + ',' + round(m.pintip.y) : 'none'} | spot ${m.pin ? round(m.pin.x) + ',' + round(m.pin.y) : 'none'})`)
  }

  // D2-6: the panel, heading, chevron and well in the web's CSS boxes, and the board's gold border
  // actually drawn on the panel's edge. The unsliced 755 px board pulled the panel in at 1920 wide,
  // which also put the heading and chevron on (or past) the border and let the plan strip poke out.
  {
    const wm = webHall[STOPS[0]], dm = dHall[STOPS[0]], st = dm.stage, b = dm.box
    const rel = (v) => v && { x: v.x - wm.stage.x, y: v.y - wm.stage.y, w: v.w, h: v.h }
    const wr = rel(wm.root), wT = rel(wm.title), wF = rel(wm.fold), wW = rel(wm.win)
    check(b && wr && within(b.panel.x, wr.x, 0.75) && within(b.panel.y, wr.y, 0.75) && within(b.panel.w, wr.w, 0.75) && within(b.panel.h, wr.h, 0.75),
      `${size.id}: minimap panel the web's border-box (defold ${b ? [b.panel.x, b.panel.y, b.panel.w, b.panel.h].map((v) => round(v)).join(',') : 'none'} | web ${wr ? [wr.x, wr.y, wr.w, wr.h].map((v) => round(v)).join(',') : 'none'})`)
    check(b && wT && within(b.title.x, wT.x, 0.75) && within(b.title.y, wT.y, 0.75),
      `${size.id}: "The hall" inset like web (defold ${b ? round(b.title.x) + ',' + round(b.title.y) : 'none'} | web ${wT ? round(wT.x) + ',' + round(wT.y) : 'none'})`)
    check(b && wF && within(b.fold.x + b.fold.w, wF.x + wF.w, 0.75) && within(b.fold.y, wF.y, 0.75),
      `${size.id}: chevron inset like web (defold right ${b ? round(b.fold.x + b.fold.w) : 'none'} | web ${wF ? round(wF.x + wF.w) : 'none'})`)
    check(b && wW && within(b.well.x, wW.x, 0.75) && within(b.well.y, wW.y, 0.75) && within(b.well.w, wW.w, 0.75) && within(b.well.h, wW.h, 0.75),
      `${size.id}: map well the web's box (defold ${b ? [b.well.x, b.well.y, b.well.w, b.well.h].map((v) => round(v)).join(',') : 'none'} | web ${wW ? [wW.x, wW.y, wW.w, wW.h].map((v) => round(v)).join(',') : 'none'})`)
    check(b && dm.view && dm.view.x >= b.panel.x + 8 && dm.view.x + dm.view.w <= b.panel.x + b.panel.w - 8,
      `${size.id}: map well stays inside the panel (well ${dm.view ? round(dm.view.x) + '..' + round(dm.view.x + dm.view.w) : 'none'} | panel ${b ? round(b.panel.x) + '..' + round(b.panel.x + b.panel.w) : 'none'})`)
    const panelAbs = b ? { x: st.x + b.panel.x, y: st.y + b.panel.y, w: b.panel.w, h: b.panel.h } : null
    const edges = panelAbs ? await borderEdges(d.page, panelAbs).catch(() => null) : null
    const exp = wr ? { l: st.x + wr.x, t: st.y + wr.y, r: st.x + wr.x + wr.w, b: st.y + wr.y + wr.h } : null
    check(edges && exp && within(edges.left, exp.l, 1.5) && within(edges.top, exp.t, 1.5) && within(edges.right, exp.r, 1.5) && within(edges.bottom, exp.b, 1.5),
      `${size.id}: drawn panel border on the web's box (defold ${edges ? [edges.left, edges.top, edges.right, edges.bottom].map((v) => round(v)).join(',') : 'none'} | web ${exp ? [exp.l, exp.t, exp.r, exp.b].map((v) => round(v)).join(',') : 'none'})`)
  }

  // D2-9: the web's hint is 2.4em of padding wide, centred at the top 8%. It is behind the minimap
  // too (z-index 3 vs 6): the same left part is hidden at these sizes, so match its box, not a move.
  {
    const wh = webHall[STOPS[0]].hint, dh = dHall[STOPS[0]].hint
    const wc = wh && wh.x - wh.stage.x + wh.w / 2, dc = dh && dh.x + dh.w / 2
    check(wh && dh && within(dc, wc, 1) && within(dh.y, wh.y - wh.stage.y, 1.5) && within(dh.w, wh.w, 6) && within(dh.h, wh.h, 2),
      `${size.id}: swipe hint centred in the web's box (defold ${dh ? [round(dc), round(dh.y), round(dh.w), round(dh.h)].join(',') : 'none'} | web ${wh ? [round(wc), round(wh.y - wh.stage.y), round(wh.w), round(wh.h)].join(',') : 'none'})`)
  }

  // D2-7: the heading is a button (it folds the map) and does not pan; the body has no pointer
  // events on the web, so a drag there reaches the hall's canvas and pans it.
  {
    await web.walkTo(STOPS[0]); await web.page.waitForTimeout(600)
    const wm = await web.measure()
    const wx = wm.win.x + wm.win.w * 0.65, wy = wm.win.y + wm.win.h * 0.6
    const w0 = await web.camera()
    await drag(web.page, size.touch, wx, wy, wx - 150, wy)
    await web.page.waitForTimeout(1000)
    const wBody = (await web.camera()) - w0
    await d.walkTo(STOPS[0]); await d.page.waitForTimeout(600)
    const dm = await d.measure(), st = dm.stage
    const dx = st.x + dm.view.x + dm.view.w * 0.65, dy = st.y + dm.view.y + dm.view.h * 0.6
    const d0 = await d.camera()
    await drag(d.page, size.touch, dx, dy, dx - 150, dy)
    await d.page.waitForTimeout(1000)
    const dBody = (await d.camera()) - d0
    check(Math.abs(dBody - wBody) <= 0.7 && (!size.touch || Math.abs(wBody) > 0.8),
      `${size.id}: a drag from the map body pans the hall like web (defold ${round(dBody, 2)} | web ${round(wBody, 2)})`)

    await web.walkTo(STOPS[0]); await web.page.waitForTimeout(900)
    const wh2 = await web.measure()
    const hx = wh2.place.x + wh2.place.w / 2, hy = wh2.place.y + wh2.place.h / 2
    const w1 = await web.camera()
    await drag(web.page, size.touch, hx, hy, hx - 150, hy)
    await web.page.waitForTimeout(900)
    const wHead = (await web.camera()) - w1
    await d.walkTo(STOPS[0]); await d.page.waitForTimeout(600)
    const dm2 = await d.measure(), st2 = dm2.stage
    const dhx = st2.x + dm2.head.x + dm2.head.w / 2, dhy = st2.y + dm2.head.y + dm2.head.h / 2
    const d1 = await d.camera()
    await drag(d.page, size.touch, dhx, dhy, dhx - 150, dhy)
    await d.page.waitForTimeout(900)
    const dHead = (await d.camera()) - d1
    check(Math.abs(dHead) <= 0.35 && Math.abs(wHead) <= 0.35 && Math.abs(dHead - wHead) <= 0.35,
      `${size.id}: a drag from the map heading does not pan (defold ${round(dHead, 2)} | web ${round(wHead, 2)})`)
  }

  // NEW 6: leave the hall through the atelier door; the map must keep the hall as seen (cream, icons).
  try {
    await web.walkTo(-2.9)
    await web.page.keyboard.down('ArrowLeft'); await web.page.waitForTimeout(900); await web.page.keyboard.up('ArrowLeft'); await web.page.waitForTimeout(700)
    const wLeft = await web.measure()
    await d.walkTo(-2.9)
    await d.page.keyboard.down('ArrowLeft'); await d.page.waitForTimeout(900); await d.page.keyboard.up('ArrowLeft'); await d.page.waitForTimeout(900)
    const dLeft = await d.measure()
    check(dLeft.pintip && wLeft.you && wLeft.win && within(dLeft.pintip.x, wLeft.win.x - wLeft.stage.x + wLeft.you.x, 1.5) && within(dLeft.pintip.y, wLeft.win.y - wLeft.stage.y + wLeft.you.y, 2.5),
      `${size.id}: left-end pin tip on the web's point (defold ${dLeft.pintip ? round(dLeft.pintip.x) + ',' + round(dLeft.pintip.y) : 'none'} | web ${wLeft.you ? round(wLeft.win.x - wLeft.stage.x + wLeft.you.x) + ',' + round(wLeft.win.y - wLeft.stage.y + wLeft.you.y) : 'none'})`)
    check(dLeft.pintip && dLeft.view && dLeft.pintip.x >= dLeft.view.x && dLeft.pintip.x <= dLeft.view.x + dLeft.view.w && dLeft.pintip.y >= dLeft.view.y && dLeft.pintip.y <= dLeft.view.y + dLeft.view.h,
      `${size.id}: left-end pin tip stays on the map (tip ${dLeft.pintip ? round(dLeft.pintip.x) + ',' + round(dLeft.pintip.y) : 'none'} | well ${dLeft.view ? round(dLeft.view.x) + '..' + round(dLeft.view.x + dLeft.view.w) + ' x ' + round(dLeft.view.y) + '..' + round(dLeft.view.y + dLeft.view.h) : 'none'})`)
    let st = await canvasRect(web.page)
    let s = toScreen({ x: -3.6, y: 1.0 }, await web.camera(), st, size.w, size.h)
    await tap(web.page, size.touch, s.x, s.y)
    await web.page.waitForFunction(() => document.querySelector('.minimap')?.classList.contains('is-atelier'), null, { timeout: 30000 })
    await web.page.waitForTimeout(3500)
    const wAtelier = await web.measure(); await web.snap('atelier')
    st = await canvasRect(d.page)
    s = toScreen({ x: -3.6, y: 1.0 }, await d.camera(), st, size.w, size.h)
    await tap(d.page, size.touch, s.x, s.y)
    const entered = await (async () => { const end = Date.now() + 30000; while (Date.now() < end) { const l = d.lines.find((x) => x === 'TM_MAP place atelier'); if (l) return l; await d.page.waitForTimeout(200) } })()
    check(!!entered, `${size.id}: atelier minimap opened (defold ${entered ? 'yes' : 'no'} | web ${wAtelier.atelier})`)
    await d.page.waitForTimeout(2500)
    const dAtelier = await d.measure(); await d.snap('atelier')
    const dHall = dAtelier.rooms.filter((r) => r.place === 'hall')
    const wHall = wAtelier.rooms.filter((r) => r.place === 'hall')
    const wG = wHall.filter((r) => tintOf(r) === 'gallery'), dG = dHall.filter((r) => tintOf(r) === 'gallery')
    check(dHall.length > 0 && dHall.every((r) => !r.unknown), `${size.id}: atelier hall wing known, not the greyed sketch (defold ${dHall.map((r) => r.key + (r.unknown ? ' unknown' : '') + ' w' + round(r.w)).join(', ')} | web ${wHall.map((r) => tintOf(r) + ' w' + round(r.w)).join(', ')})`)
    const dGIcon = dG.some((r) => dAtelier.icons.some((i) => i.tint === 'gallery' && within(i.x, r.x + r.w / 2) && within(i.y, r.y + r.h / 2)))
    check(wG.some((r) => r.icon) === dGIcon && dGIcon, `${size.id}: atelier hall wing has the cream gallery icon like web (defold ${dGIcon ? 'icon' : 'no icon'} | web ${wG.some((r) => r.icon) ? 'icon' : 'no icon'})`)
    check(wG.length > 0 && dG.length > 0 && within(wG[0].x, dG[0].x), `${size.id}: atelier hall gallery starts where web's does (defold ${dG[0] ? round(dG[0].x) : 'none'} | web ${wG[0] ? round(wG[0].x) : 'none'})`)
  } catch (e) {
    check(false, `${size.id}: atelier minimap reachable (${String(e).split('\n')[0]})`)
  }
  await d.ctx.close(); await web.ctx.close()
}

console.log(`${checks} checks, ${failed} failed`)
console.log(failed ? 'FAILED' : 'ALL')
await browser.close()
process.exit(failed ? 1 : 0)
