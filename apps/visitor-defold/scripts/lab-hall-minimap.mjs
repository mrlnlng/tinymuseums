// The hall's minimap against the web's at 1920x1080, 375x667 and 390x844, driving the real dev server
// (the Defold bundle is served under /__defold and its /api is proxied), the way the int5 replay did.
// H2-30 (joined gallery icons, their place and colour), NEW 5 (the pin tip and the current bar) and
// NEW 6 (the atelier's map of a hall already seen). Usage: node scripts/lab-hall-minimap.mjs [bundle-dir] [out-dir]
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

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
const STOPS = [8, 14, 22, 36]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg' }

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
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
    const roomMap = new Map(), icons = []; let pin, pintip, view, here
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
      else if ((m = /^TM_MAP mark (\S+) (\d) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(l))) {
        marks.set(m[1], { on: m[2] === '1', icon: [+m[6], +m[7], +m[8]] })
      }
    }
    return { camera: camera(), rooms: [...roomMap.values()], icons, pin, pintip, view, here, marks: Object.fromEntries(marks), stage: await canvasRect(page) }
  }
  async function snap(name) {
    const m = await measure(); if (!m.view) return
    const st = await canvasRect(page)
    await page.screenshot({ path: join(out, `${size.id}-defold-${name}.png`), clip: { x: Math.max(0, st.x + m.view.x - 10), y: Math.max(0, st.y + m.view.y - 10), width: 280, height: 190 } })
  }
  return { page, ctx, lines, camera, walkTo, measure, snap }
}

async function openWeb(size) {
  const ctx = await newContext(size)
  const page = await ctx.newPage()
  page.on('pageerror', () => {})
  await page.goto(`${WEB}/museum`, { waitUntil: 'load', timeout: 120000 })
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
    return page.evaluate(() => {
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
      return { camera: window.__tmPerf?.snapshot().cameraX, win: win ? { x: win.x, y: win.y, w: win.width, h: win.height } : null, pan: document.querySelector('.minimap-plan > g')?.getAttribute('transform'), atelier: root?.classList.contains('is-atelier'), here: document.querySelector('.minimap-here')?.textContent, rooms, stage: { x: st?.x ?? 0, y: st?.y ?? 0, w: st?.width ?? 0, h: st?.height ?? 0 } }
    })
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
  for (const x of [STOPS[0], STOPS[1]]) await compareVisible(`${size.id} x${x}`, dHall[x], webHall[x])
  for (const [label, m] of [[`${size.id} x8`, dHall[8]], [`${size.id} x14`, dHall[14]], [`${size.id} x36`, dHall[36]]]) {
    check(m.pintip && m.pin && within(m.pintip.x, m.pin.x, 1.5) && within(m.pintip.y, m.pin.y, 2.5), `${label}: pin tip on the visitor's spot (tip ${m.pintip ? round(m.pintip.x) + ',' + round(m.pintip.y) : 'none'} | spot ${m.pin ? round(m.pin.x) + ',' + round(m.pin.y) : 'none'})`)
  }

  // NEW 6: leave the hall through the atelier door; the map must keep the hall as seen (cream, icons).
  try {
    await web.walkTo(-2.9)
    let st = await canvasRect(web.page)
    let s = toScreen({ x: -3.6, y: 1.0 }, await web.camera(), st, size.w, size.h)
    await tap(web.page, size.touch, s.x, s.y)
    await web.page.waitForFunction(() => document.querySelector('.minimap')?.classList.contains('is-atelier'), null, { timeout: 30000 })
    await web.page.waitForTimeout(3500)
    const wAtelier = await web.measure(); await web.snap('atelier')
    await d.walkTo(-2.9)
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
