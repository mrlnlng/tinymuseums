// The page chrome and sheets pilot, beside the web at the three audit shapes:
//   1920x1080 DPR 1 (mouse), 375x667 DPR 2 (touch), 390x844 DPR 3 (touch).
// Hits the gear, Home, the minimap fold and the chat button at their centre, each edge inset 3 px and
// 10 px outside, with real mouse/touch; asserts the matching TM_ probe fires exactly for the inside
// points. Then: a 0 ms click/tap is never dropped (D2-2), a same-frame Escape is not dropped (H2-23),
// the bug report's Send enables and posts after typing (H2-6), the boot curtain is the web's red one
// (H2-26/D2-9), the room passage is fully dark before the swap and lifts (H2-7), and the swipe hint
// sits in the stage with two arrows (H2-34/D2-12). Screenshots (web left, Defold right) go to
// out/parity-fix-2/S/.
// Usage: node scripts/lab-chrome.mjs [bundle-dir] [out-dir]
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + '/dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + '/out/parity-fix-2/S'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, routeDefold, VP, WEB } = await import('./verify-lib.mjs')

// The verify helper's media route can reject when a page/context goes away with a request in flight;
// that aborted prefetch is not a check failure. Any other unhandled rejection still fails the lab.
let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed/.test(String(e && e.message || e))) return
  console.error(e)
  fatal = true
})

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const TOUCH = { se: true, ph: true, d1080: false }
const failures = []
let checks = 0
const check = (ok, what, detail = '') => {
  checks++
  if (ok) console.log('PASS ' + what)
  else { console.log('FAIL ' + what + (detail ? ' — ' + detail : '')); failures.push(what + (detail ? ' — ' + detail : '')) }
}
const lines = (P) => P.lines.map(([, t]) => t)
const last = (P, re) => { let m = null; for (const t of lines(P)) { const x = re.exec(t); if (x) m = x } return m }
const count = (P, re) => lines(P).filter((t) => re.test(t)).length
const rect = (P, re, n = 4) => { const m = last(P, re); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } }
function px(P, x, y) { return { x: P.rect.x + x, y: P.rect.y + y } }
async function tap(P, x, y, hold = 100) {
  const p = px(P, x, y)
  if (TOUCH[P.vp]) { await P.page.touchscreen.tap(p.x, p.y); await P.page.waitForTimeout(600) }
  else { await P.page.mouse.move(p.x, p.y); await P.page.mouse.down(); if (hold) await P.page.waitForTimeout(hold); await P.page.mouse.up(); await P.page.waitForTimeout(450) }
}
async function tapPage(P, x, y, hold = 100) {
  if (TOUCH[P.vp]) { await P.page.touchscreen.tap(x, y); await P.page.waitForTimeout(600) }
  else { await P.page.mouse.move(x, y); await P.page.mouse.down(); if (hold) await P.page.waitForTimeout(hold); await P.page.mouse.up(); await P.page.waitForTimeout(450) }
}
async function esc(P) { await P.page.keyboard.down('Escape'); await P.page.waitForTimeout(120); await P.page.keyboard.up('Escape'); await P.page.waitForTimeout(500) }
// A point inside each edge (3 px in) and 10 px outside each edge; the centre is added first.
const OFFSETS = (r) => [
  ['centre', r.x + r.w / 2, r.y + r.h / 2],
  ['left', r.x + 3, r.y + r.h / 2], ['right', r.x + r.w - 3, r.y + r.h / 2],
  ['top', r.x + r.w / 2, r.y + 3], ['bottom', r.x + r.w / 2, r.y + r.h - 3],
  ['left-out', r.x - 10, r.y + r.h / 2], ['right-out', r.x + r.w + 10, r.y + r.h / 2],
  ['top-out', r.x + r.w / 2, r.y - 10], ['bottom-out', r.x + r.w / 2, r.y + r.h + 10],
]
function side(r, p) { return Math.abs(p - r.x) <= 3 || Math.abs(p - (r.x + r.w)) <= 3 }

// --- boot curtain: the HTML curtain is up before the engine's first frame, then hands over ---------
async function boot(b) {
  for (const vp of SIZES) {
    const ctx = await b.newContext({ ...VP[vp] })
    await routeDefold(ctx, bundle, [])
    const page = await ctx.newPage()
    await page.goto('http://localhost:3000/__defold/?tm=1', { waitUntil: 'commit', timeout: 120000 })
    await page.waitForTimeout(280)
    const present = await page.evaluate(() => { const e = document.getElementById('tm-boot'); if (!e) return null; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { bg: c.backgroundColor, w: r.width, h: r.height, opacity: c.opacity } })
    await page.screenshot({ path: `${out}/boot-${vp}-defold.png` })
    // The centre is the drape (9c1a22) or the wall (741633), never the engine's white splash.
    // A drape body left of the centre seam (the centre holds the cream "Opening the doors…" note).
    const buf = await page.screenshot({ clip: { x: Math.round(VP[vp].viewport.width * 0.25), y: Math.round(VP[vp].viewport.height * 0.4), width: 40, height: 40 } })
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
    const [r0, g0, b0] = [data[0], data[1], data[2]]
    check(present && present.w > 0 && present.h > 0 && present.opacity !== '0', `${vp} boot curtain exists before the engine`, JSON.stringify(present))
    check(r0 > 90 && r0 < 200 && g0 < 60 && b0 < 70, `${vp} boot curtain is the hall's red, not the Defold splash`, `rgb(${r0},${g0},${b0})`)
    await page.waitForTimeout(9000)
    check(await page.evaluate(() => !document.getElementById('tm-boot')), `${vp} boot curtain handed over to the curtain GUI`)
    await ctx.close()
  }
}

// --- the governor: a ratio step must never swallow or move a tap in progress (item 4) ---------------
// Tap the gear ten times from the first moment its rect exists (inside the first 6 s of the load), so
// the run straddles the quality governor's first resolution steps. Every tap must toggle the panel.
async function governor(b) {
  for (const vp of SIZES) {
    const ctx = await b.newContext({ ...VP[vp] })
    await routeDefold(ctx, bundle, [])
    const page = await ctx.newPage()
    const seen = []
    page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) seen.push(t) })
    await page.goto('http://localhost:3000/__defold/?tm=1', { waitUntil: 'commit', timeout: 120000 })
    let gear = null
    const t0 = Date.now()
    while (!gear && Date.now() - t0 < 6000) {
      const m = [...seen].reverse().map((l) => /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(l)).find(Boolean)
      if (m) gear = { x: +m[1] + m[3] / 2, y: +m[2] + m[4] / 2 }
      else await page.waitForTimeout(100)
    }
    const before = seen.filter((t) => /TM_HUD panel (opened|closed)/.test(t)).length
    const tapGear = async () => {
      // Read the canvas rect now: before the first frame it is not laid out yet.
      const box = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
      const x = box.x + (gear?.x ?? 0), y = box.y + (gear?.y ?? 0)
      if (TOUCH[vp]) { await page.touchscreen.tap(x, y) } else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up() }
      await page.waitForTimeout(260)
    }
    let fired = 0
    if (gear) {
      await page.waitForTimeout(300)
      for (let i = 0; i < 10; i++) await tapGear()
      await page.waitForTimeout(400)
      fired = seen.filter((t) => /TM_HUD panel (opened|closed)/.test(t)).length - before
    }
    const steps = seen.filter((t) => /TM_QUALITY/.test(t)).map((t) => t.replace('TM_QUALITY ', '')).join(',')
    check(!!gear && fired === 10, `${vp} every tap during the first 6 s fires (${fired}/10)`, `quality=${steps || 'none'} gear=${JSON.stringify(gear)}`)
    await ctx.close()
  }
}

// --- N-gov: 20 taps at random moments in the first 8 s after TM_BOOT, each in place -----------------
// A tap made at any moment after boot must arrive as exactly one tap at the point that was pressed.
// The HUD logs the CSS point every press/release maps to (TM_HUD pointer, test hooks only), so this
// compares the input pipeline's answer with the real page point, not just that a panel toggled.
async function governorAfterBoot(b) {
  const parseProbe = (line) => {
    const m = /TM_HUD pointer (down|up) gx=([\d.-]+) gy=([\d.-]+) css=([\d.-]+),([\d.-]+) w=(\d+) h=(\d+) dpr=([\d.]+)/.exec(line)
    return m && { kind: m[1], gx: +m[2], gy: +m[3], cssX: +m[4], cssY: +m[5], w: +m[6], h: +m[7], dpr: +m[8] }
  }
  for (const vp of SIZES) {
    const ctx = await b.newContext({ ...VP[vp] })
    await routeDefold(ctx, bundle, [])
    const page = await ctx.newPage()
    const cdp = TOUCH[vp] ? await ctx.newCDPSession(page) : null
    const seen = []
    page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) seen.push(t) })
    await page.goto('http://localhost:3000/__defold/?tm=1', { waitUntil: 'commit', timeout: 120000 })
    const waitFor = async (re, ms) => {
      const end = Date.now() + ms
      while (!seen.some((t) => re.test(t)) && Date.now() < end) await page.waitForTimeout(20)
      return seen.find((t) => re.test(t))
    }
    const boot = await waitFor(/^TM_BOOT/, 25000)
    let gear = null
    const gEnd = Date.now() + 8000
    while (!gear && Date.now() < gEnd) {
      const m = [...seen].reverse().map((t) => /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/.exec(t)).find(Boolean)
      if (m) gear = { x: +m[1], y: +m[2], w: +m[3], h: +m[4] }
      else await page.waitForTimeout(20)
    }
    if (!boot || !gear) {
      check(false, `${vp} 20 taps after TM_BOOT have a boot line and a measured gear`, `boot=${boot ?? 'none'} gear=${JSON.stringify(gear)}`)
      await ctx.close()
      continue
    }
    const bootAt = Date.now()
    // Twenty uniformly random moments in the 8 s after boot, in time order, and a random point 3.5 px
    // inside the gear each time, so a 2 px coordinate error shows at the edges too.
    const moments = Array.from({ length: 20 }, () => Math.random() * 8000).sort((a, c) => a - c)
    // Every fifth tap straddles a real resolution step: the same assignment the governor makes, made
    // while the button is down (the guard must hold it), so the check does not depend on a slow machine.
    const ratios = vp === 'd1080' ? [] : vp === 'se' ? [1.5, 2] : [2, 1.5]
    const force = (r) => page.evaluate((r) => !!(window.__tmTestRatio && window.__tmTestRatio(r)), r).catch(() => false)
    let forced = 0
    const bad = []
    for (let i = 0; i < moments.length; i++) {
      const wait = bootAt + moments[i] - Date.now()
      if (wait > 0) await page.waitForTimeout(wait)
      const box = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
      const cssX = gear.x + 3.5 + Math.random() * (gear.w - 7)
      const cssY = gear.y + 3.5 + Math.random() * (gear.h - 7)
      const x = box.x + cssX, y = box.y + cssY
      const before = seen.length
      const togglesBefore = seen.filter((t) => /TM_HUD panel (opened|closed)/.test(t)).length
      const step = i % 5 === 0 && ratios.length ? ratios[(i / 5) % ratios.length] : null
      if (TOUCH[vp]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        if (step && await force(step)) forced++
        await page.waitForTimeout(40)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(20)
        if (step && await force(step)) forced++
        await page.waitForTimeout(20); await page.mouse.up()
      }
      await page.waitForTimeout(220)
      const probes = seen.slice(before).map(parseProbe).filter(Boolean)
      const down = probes.find((p) => p.kind === 'down')
      const up = probes.find((p) => p.kind === 'up')
      const toggles = seen.filter((t) => /TM_HUD panel (opened|closed)/.test(t)).length - togglesBefore
      const err = (p) => Math.max(Math.abs(p.cssX - cssX), Math.abs(p.cssY - cssY))
      if (toggles !== 1) bad.push(`#${i} toggles=${toggles}@${moments[i].toFixed(0)}ms down=${down ? err(down).toFixed(1) : '-'} up=${up ? err(up).toFixed(1) : '-'} ${probes.map((p) => p.kind + ':' + p.cssX.toFixed(1) + ',' + p.cssY.toFixed(1)).join('/')}`)
      else if (!down || !up) bad.push(`#${i} probes=${probes.map((p) => p.kind).join('+') || 'none'}`)
      else if (err(down) > 2 || err(up) > 2) bad.push(`#${i} off=(${err(down).toFixed(1)},${err(up).toFixed(1)})px expected=${cssX.toFixed(1)},${cssY.toFixed(1)} down=${down.cssX.toFixed(1)},${down.cssY.toFixed(1)} w=${down.w} h=${down.h} dpr=${down.dpr} up=${up.cssX.toFixed(1)},${up.cssY.toFixed(1)} w=${up.w} h=${up.h} dpr=${up.dpr} screens=${seen.filter((t) => /TM_HUD screen/.test(t)).slice(-2).join('|')}`)
    }
    const steps = seen.filter((t) => /TM_QUALITY/.test(t)).map((t) => t.replace('TM_QUALITY ', '')).join(',')
    check(bad.length === 0, `${vp} 20 random taps in the first 8 s after TM_BOOT land in place (${20 - bad.length}/20)`, `quality=${steps || 'none'} forced=${forced} ${bad.join(' ')}`)
    await ctx.close()
  }
}

// --- the canvas resize hold: a lost release must not stick, and a second finger must not end it ------
const canvasBox = (page) => page.evaluate(() => {
  const c = document.getElementById('canvas')
  const st = window.__tmStage && window.__tmStage()
  const dpr = (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : (window.devicePixelRatio || 1)
  return { w: c.width, h: c.height, ew: st ? Math.max(1, Math.floor(st.w * dpr)) : null, eh: st ? Math.max(1, Math.floor(st.h * dpr)) : null }
})
async function waitCanvas(page, want, ms = 2000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const c = await canvasBox(page)
    if (c.w === want.w && c.h === want.h) return c
    await page.waitForTimeout(50)
  }
  return canvasBox(page)
}
const resizedView = (vp) => vp === 'd1080' ? { width: 1600, height: 900 } : vp === 'se' ? { width: 390, height: 700 } : { width: 400, height: 800 }
async function deferral(b) {
  for (const vp of SIZES) {
    // Right button down, then a contextmenu with no mouseup: the release is lost. The frame must
    // still reach the new size (the old code held __tmPointerDown forever and never resized).
    {
      const P = await open(b, 'defold', vp, { bundle, settle: 10000 })
      P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
      const before = await canvasBox(P.page)
      await P.page.mouse.move(P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h / 2)
      await P.page.mouse.down({ button: 'right' })
      await P.page.evaluate(() => window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })))
      const view = resizedView(vp)
      await P.page.setViewportSize(view)
      const want = await P.page.evaluate(() => {
        const st = window.__tmStage()
        const dpr = (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : (window.devicePixelRatio || 1)
        return { w: Math.max(1, Math.floor(st.w * dpr)), h: Math.max(1, Math.floor(st.h * dpr)) }
      })
      const got = await waitCanvas(P.page, want, 2000)
      check(got.w === want.w && got.h === want.h, `${vp} right-button contextmenu does not hold the resize`, `canvas ${before.w}x${before.h} -> ${got.w}x${got.h}, want ${want.w}x${want.h}`)
      await P.page.mouse.up({ button: 'right' }).catch(() => {})
      await P.ctx.close()
    }
    // The same with a left press whose mouseup the context menu swallows: the contextmenu handler
    // must clear the hold, or the canvas stays at the old size.
    {
      const P = await open(b, 'defold', vp, { bundle, settle: 10000 })
      P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
      const before = await canvasBox(P.page)
      await P.page.mouse.move(P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h / 2)
      await P.page.mouse.down()
      await P.page.evaluate(() => window.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
      await P.page.setViewportSize(resizedView(vp))
      const want = await P.page.evaluate(() => {
        const st = window.__tmStage()
        const dpr = (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : (window.devicePixelRatio || 1)
        return { w: Math.max(1, Math.floor(st.w * dpr)), h: Math.max(1, Math.floor(st.h * dpr)) }
      })
      const got = await waitCanvas(P.page, want, 2000)
      check(got.w === want.w && got.h === want.h, `${vp} a contextmenu clears a lost left mouseup and the resize lands`, `canvas ${before.w}x${before.h} -> ${got.w}x${got.h}, want ${want.w}x${want.h}`)
      await P.page.mouse.up().catch(() => {})
      await P.ctx.close()
    }
    // No release at all (a lost mouseup with no contextmenu): the deferral cap must still let the
    // frame reach the new size within 2 s.
    {
      const P = await open(b, 'defold', vp, { bundle, settle: 10000 })
      P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
      const before = await canvasBox(P.page)
      await P.page.mouse.move(P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h / 2)
      await P.page.mouse.down()
      await P.page.setViewportSize(resizedView(vp))
      const want = await P.page.evaluate(() => {
        const st = window.__tmStage()
        const dpr = (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : (window.devicePixelRatio || 1)
        return { w: Math.max(1, Math.floor(st.w * dpr)), h: Math.max(1, Math.floor(st.h * dpr)) }
      })
      const got = await waitCanvas(P.page, want, 2000)
      check(got.w === want.w && got.h === want.h, `${vp} a lost mouseup is capped and the resize lands within 2 s`, `canvas ${before.w}x${before.h} -> ${got.w}x${got.h}, want ${want.w}x${want.h}`)
      await P.page.mouse.up().catch(() => {})
      await P.ctx.close()
    }
  }
  for (const vp of ['se', 'ph']) {
    const P = await open(b, 'defold', vp, { bundle, settle: 10000 })
    P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    const before = await canvasBox(P.page)
    const cdp = await P.ctx.newCDPSession(P.page)
    const x = P.rect.x + P.rect.w / 2, y = P.rect.y + P.rect.h * 0.6
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await P.page.waitForTimeout(120)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }, { x: x + 30, y: y + 20 }] })
    await P.page.waitForTimeout(120)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }) // the first finger stays; the second lifts
    await P.page.setViewportSize(resizedView(vp))
    await P.page.waitForTimeout(700)
    const held = await canvasBox(P.page)
    check(held.w === before.w && held.h === before.h, `${vp} a second finger lifting first does not resize the canvas`, `canvas ${before.w}x${before.h} -> ${held.w}x${held.h}`)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) // first finger lifts
    const want = await P.page.evaluate(() => {
      const st = window.__tmStage()
      const dpr = (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : (window.devicePixelRatio || 1)
      return { w: Math.max(1, Math.floor(st.w * dpr)), h: Math.max(1, Math.floor(st.h * dpr)) }
    })
    const got = await waitCanvas(P.page, want, 2000)
    check(got.w === want.w && got.h === want.h, `${vp} the canvas resizes after the first finger lifts`, `canvas ${held.w}x${held.h} -> ${got.w}x${got.h}, want ${want.w}x${want.h}`)
    await cdp.detach()
    await P.ctx.close()
  }
}

// --- the DOM down point: a right-button press must not move a later left tap ------------------------
async function downPoint(b) {
  for (const vp of SIZES) {
    const P = await open(b, 'defold', vp, { bundle, settle: 12000 })
    P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
    const gear = rect(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    if (!gear) { check(false, `${vp} right-click then left tap has a measured gear`, 'no gear rect'); await P.ctx.close(); continue }
    const ax = P.rect.x + 40, ay = P.rect.y + P.rect.h * 0.4
    const bx = P.rect.x + gear.x + gear.w / 2, by = P.rect.y + gear.y + gear.h / 2
    const wantX = gear.x + gear.w / 2, wantY = gear.y + gear.h / 2
    // A chorded press on a fresh page: left down on the gear, right mousedown elsewhere before the
    // next frame, then the left up. The right button must not overwrite the down point the left press
    // is tested at (the old code recorded every mousedown, so this tap landed at A). Dispatched in one
    // task so both mousedowns provably share a frame; the hold shim replays the release exactly as it
    // does for a real quick tap. The right press lands on the page, not the canvas: the same window
    // capture listener records it, but the engine does not see a chording right button.
    const beforeChord = P.lines.length
    await P.page.evaluate(({ bx, by, ax, ay }) => {
      const canvas = document.getElementById('canvas')
      const send = (target, type, x, y, button, buttons) => target.dispatchEvent(new MouseEvent(type, {
        bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button, buttons,
      }))
      send(canvas, 'mousedown', bx, by, 0, 1)
      send(document.body, 'mousedown', ax, ay, 2, 3)
      send(canvas, 'mouseup', bx, by, 0, 0)
    }, { bx, by, ax, ay })
    await P.page.waitForTimeout(700)
    const chordProbes = P.lines.slice(beforeChord).map(([, t]) => /TM_HUD pointer (down|up) gx=([\d.-]+) gy=([\d.-]+) css=([\d.-]+),([\d.-]+)/.exec(t)).filter(Boolean).map((m) => ({ kind: m[1], cssX: +m[4], cssY: +m[5] }))
    const chordDown = chordProbes.find((p) => p.kind === 'down')
    const chordErr = chordDown ? Math.max(Math.abs(chordDown.cssX - wantX), Math.abs(chordDown.cssY - wantY)) : Infinity
    const chordOpened = P.lines.slice(beforeChord).some(([, t]) => /TM_HUD panel opened/.test(t))
    // The engine may cancel a chorded gesture (a second button can release the first); what must not
    // change is the point the left press was tested at. Opened stays in the detail for diagnosis.
    check(Boolean(chordDown) && chordErr <= 2,
      `${vp} a right mousedown before the next frame does not move the left press point (down ${chordDown ? chordDown.cssX.toFixed(1) + ',' + chordDown.cssY.toFixed(1) : 'none'} want ${wantX.toFixed(1)},${wantY.toFixed(1)} off ${Number.isFinite(chordErr) ? chordErr.toFixed(1) : '-'}px, opened ${chordOpened} probes ${chordProbes.map((p) => p.kind + ':' + p.cssX.toFixed(1) + ',' + p.cssY.toFixed(1)).join('/') || 'none'})`)
    // A right click elsewhere (A), then a left tap on the gear (B), on a closed panel again.
    await esc(P)
    await P.page.mouse.move(ax, ay)
    await P.page.mouse.down({ button: 'right' }); await P.page.mouse.up({ button: 'right' })
    await P.page.waitForTimeout(250)
    const before = P.lines.length
    await P.page.mouse.move(bx, by); await P.page.mouse.down(); await P.page.waitForTimeout(100); await P.page.mouse.up()
    await P.page.waitForTimeout(600)
    const probes = P.lines.slice(before).map(([, t]) => /TM_HUD pointer (down|up) gx=([\d.-]+) gy=([\d.-]+) css=([\d.-]+),([\d.-]+)/.exec(t)).filter(Boolean).map((m) => ({ kind: m[1], cssX: +m[4], cssY: +m[5] }))
    const down = probes.find((p) => p.kind === 'down')
    const err = down ? Math.max(Math.abs(down.cssX - wantX), Math.abs(down.cssY - wantY)) : Infinity
    const opened = P.lines.slice(before).some(([, t]) => /TM_HUD panel opened/.test(t))
    check(Boolean(down) && err <= 2 && opened,
      `${vp} right-click then left tap hits where the left tap was (down ${down ? down.cssX.toFixed(1) + ',' + down.cssY.toFixed(1) : 'none'} want ${wantX.toFixed(1)},${wantY.toFixed(1)} off ${Number.isFinite(err) ? err.toFixed(1) : '-'}px, opened ${opened})`)
    await P.ctx.close()
  }
}

// --- the HUD controls: centre, edges and outside, with real mouse/touch ----------------------------
async function controls(b) {
  for (const vp of SIZES) {
    const P = await open(b, 'defold', vp, { bundle, settle: 12000 })
    P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
    await P.ctx.route('**/api/rooms/home', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' }))
    const gear = rect(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const home = () => rect(P, /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const board = last(P, /TM_MAP rect board ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const head = board && { x: +board[5], y: +board[6], w: +board[7], h: +board[8] }
    const chat = rect(P, /TM_CHAT rect button ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    check(!!gear && !!home() && !!head && !!chat, `${vp} controls have measured rects`, JSON.stringify({ gear, home: home(), head, chat }))
    if (!gear || !home() || !head || !chat) { await P.ctx.close(); continue }

    // gear: every inside point opens the panel; outside does nothing. Reset with Escape between.
    let bad = []
    for (const [name, x, y] of OFFSETS(gear)) {
      const before = count(P, /TM_HUD panel opened/)
      await tap(P, x, y)
      const opened = count(P, /TM_HUD panel opened/) > before
      const want = !name.endsWith('-out')
      if (opened !== want) bad.push(`${name}:${opened}`)
      // A point 10 px outside one control can land on its neighbour (the gear and Home are 8 px
      // apart); close whatever that opened before the next point.
      await P.page.waitForTimeout(400)
      await esc(P)
    }
    check(bad.length === 0, `${vp} gear hits centre/edges and not 10 px outside`, bad.join(' '))

    // Home: the probe fires (a 401 then opens the account notice; close it).
    bad = []
    for (const [name, x, y] of OFFSETS(home())) {
      const before = count(P, /TM_HOME tap/)
      await tap(P, x, y)
      const fired = count(P, /TM_HOME tap/) > before
      const want = !name.endsWith('-out')
      if (fired !== want) bad.push(`${name}:${fired}`)
      await P.page.waitForTimeout(600)
      await esc(P)
    }
    check(bad.length === 0, `${vp} Home hits centre/edges and not 10 px outside`, bad.join(' '))

    // Minimap fold (the map's header): toggles folded/open; outside leaves it. The board shrinks when
    // folded, so the rect is read again after each toggle.
    bad = []
    for (const name of ['centre', 'left', 'right', 'top', 'bottom', 'left-out', 'right-out', 'top-out', 'bottom-out']) {
      const m = last(P, /TM_MAP rect board ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
      const r = m ? { x: +m[5], y: +m[6], w: +m[7], h: +m[8] } : head
      const pt = OFFSETS(r).find((o) => o[0] === name)
      const before = count(P, /TM_MAP (folded|open)/)
      await tap(P, pt[1], pt[2])
      const fired = count(P, /TM_MAP (folded|open)/) > before
      const want = !name.endsWith('-out')
      if (fired !== want) bad.push(`${name}:${fired}`)
      if (fired) {
        const m2 = last(P, /TM_MAP rect board ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) head ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
        const r2 = m2 ? { x: +m2[5], y: +m2[6], w: +m2[7], h: +m2[8] } : r
        await tap(P, r2.x + r2.w / 2, r2.y + r2.h / 2)
        await P.page.waitForTimeout(400)
      }
    }
    check(bad.length === 0, `${vp} minimap fold hits centre/edges and not 10 px outside`, bad.join(' '))

    // Chat button: opens the panel; outside does nothing; close again.
    bad = []
    for (const [name, x, y] of OFFSETS(chat)) {
      const before = count(P, /TM_CHAT open/)
      await tap(P, x, y)
      const opened = count(P, /TM_CHAT open/) > before
      const want = !name.endsWith('-out')
      if (opened !== want) bad.push(`${name}:${opened}`)
      if (opened) await tap(P, x, y) // the button toggles it shut
    }
    check(bad.length === 0, `${vp} chat hits centre/edges and not 10 px outside`, bad.join(' '))

    // D2-2: five 0 ms clicks are never dropped. Five toggles -> three opens.
    for (let i = 0; i < 5; i++) { await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2, 0) }
    const opens = count(P, /TM_HUD panel opened/)
    check(opens >= 3, `${vp} five 0 ms gear clicks open it (${opens} opens)`, `opens=${opens}`)
    for (let i = 0; i < 4; i++) await esc(P)

    // H2-23: a keydown and keyup in the same JS task still reaches the game.
    await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
    check(/opened/.test((last(P, /TM_HUD panel (opened|closed)/) || [''])[0]), `${vp} the panel is open for the key test`)
    const closedBefore = count(P, /TM_HUD panel closed/)
    await P.page.evaluate(() => { const k = { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }; const c = document.getElementById('canvas'); c.dispatchEvent(new KeyboardEvent('keydown', k)); c.dispatchEvent(new KeyboardEvent('keyup', k)) })
    await P.page.waitForTimeout(500)
    check(count(P, /TM_HUD panel closed/) > closedBefore, `${vp} a same-frame Escape closes the settings panel`)

    // D2-11: a press that drags off the gear cancels instead of opening the panel.
    if (!TOUCH[vp]) {
      const gp = px(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
      const before = count(P, /TM_HUD cancel gear/)
      const from = lines(P).length
      await P.page.mouse.move(gp.x, gp.y); await P.page.mouse.down()
      await P.page.mouse.move(gp.x - 40, gp.y - 20); await P.page.waitForTimeout(80); await P.page.mouse.up()
      await P.page.waitForTimeout(400)
      const detail = lines(P).slice(from).filter((t) => /TM_HUD|TM_HOME|TM_SHEET|TM_AUDIO play (click|close)/.test(t)).join(' | ')
      check(count(P, /TM_HUD cancel gear/) > before, `${vp} a press dragged off the gear cancels (D2-11)`, detail)
    }

    // H2-19: the guest's Home is a full page, its Open account opens the account card.
    const hb = rect(P, /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    if (hb) {
      await tap(P, hb.x + hb.w / 2, hb.y + hb.h / 2)
      for (let i = 0; i < 12 && !last(P, /TM_SHEET home card=/); i++) await P.page.waitForTimeout(250)
      const card = last(P, /TM_SHEET home card=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/)
      check(!!card && +card[3] >= 300, `${vp} Home opens the full guest home page`, card && card.slice(1).join(','))
      // H2-19: the gear draws over the guest Home page on the web and stays tappable; the sheet must
      // not consume the press before the HUD sees it.
      const gearBefore = count(P, /TM_HUD panel opened/)
      await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
      await P.page.waitForTimeout(500)
      check(count(P, /TM_HUD panel opened/) > gearBefore, `${vp} the gear opens settings over the guest Home page`,
        lines(P).slice(-6).join(' | '))
      await esc(P)
      await P.page.waitForTimeout(400)
      if (card) {
        const cx = Math.round(P.rect.x + +card[1] + +card[3] / 2), cy = Math.round(P.rect.y + +card[2] + +card[4] / 2)
        const buf = await P.page.screenshot({ clip: { x: cx - 8, y: cy - 8, width: 16, height: 16 } })
        const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
        let r = 0, g = 0, b = 0
        for (let i = 0; i < data.length; i += info.channels) { r += data[i]; g += data[i + 1]; b += data[i + 2] }
        const n = data.length / info.channels
        r /= n; g /= n; b /= n
        check(g > 140 && r > 180 && b > 110, `${vp} the home card is drawn at its centre`, `rgb(${r.toFixed(0)},${g.toFixed(0)},${b.toFixed(0)})`)
      }
      await P.shot('home')
      const ff = (n) => { const m = last(P, new RegExp('TM_FONT home\\.' + n + ' (\\S+)')); return m && m[1] }
      check(ff('kicker') === 'ui' && ff('copy') === 'body' && ff('button') === 'ui' && ff('back') === 'ui',
        `${vp} home labels use the web fonts`, `kicker=${ff('kicker')} copy=${ff('copy')} button=${ff('button')} back=${ff('back')}`)
      const open = last(P, /TM_SHEET button 1 open_account ([\d.]+),([\d.]+)/)
      if (open) {
        const at = lines(P).length
        await tapPage(P, P.rect.x + +open[1], P.rect.y + +open[2])
        await P.page.waitForTimeout(1500)
        check(lines(P).slice(at).some((t) => /TM_SHEET account/.test(t)), `${vp} Open account opens the account card from Home`, lines(P).slice(at).filter((t) => /TM_SHEET/.test(t)).join(' | '))
      }
      await esc(P)
    }

    // Side-by-side stills: settings open.
    if (vp === 'd1080' || vp === 'ph') {
      await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
      await P.page.waitForTimeout(400)
      await P.shot('settings')
      await esc(P)
    }
    await P.ctx.close()
  }
}

// --- the labels' fonts: the web's computed families on the landing and home (font regression) ---------
async function fonts(b) {
  for (const vp of SIZES) {
    const P = await open(b, 'defold', vp, { bundle, settle: 12000 })
    P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
    const gm = last(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) panel ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const gear = gm && { x: +gm[1], y: +gm[2], w: +gm[3], h: +gm[4] }
    const panel = gm && { x: +gm[5], y: +gm[6], w: +gm[7], h: +gm[8] }
    if (!gear || !panel) { await P.ctx.close(); continue }
    await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
    await tap(P, panel.x + panel.w / 2, panel.y + 132 + 24)
    for (let i = 0; i < 40 && !lines(P).some((t) => /TM_LANDING open/.test(t)); i++) await P.page.waitForTimeout(250)
    const f = (n) => { const m = last(P, new RegExp('TM_FONT landing\\.' + n + ' (\\S+)')); return m && m[1] }
    check(f('start') === 'ui' && f('create') === 'ui' && f('login') === 'body', `${vp} landing labels use the web fonts`,
      `start=${f('start')} create=${f('create')} login=${f('login')}`)
    await P.ctx.close()
  }
}

// --- the bug report: typing enables Send, which posts (H2-6) ---------------------------------------
async function bugReport(b) {
  for (const vp of SIZES) {
    const P = await open(b, 'defold', vp, { bundle, settle: 12000 })
    P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
    const posts = []
    await P.ctx.route('**/api/bugs', async (route) => { posts.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }) })
    const gear = rect(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
    const row = (() => { const m = last(P, /TM_HUD rows account ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/); return m && { x: +m[5], y: +m[6], w: +m[7], h: +m[8] } })()
    check(!!gear && !!row, `${vp} bug row measured`)
    if (!gear || !row) { await P.ctx.close(); continue }
    await tap(P, gear.x + gear.w / 2, gear.y + gear.h / 2)
    await tap(P, row.x + row.w / 2, row.y + row.h / 2)
    await P.page.waitForTimeout(700)
    check(lines(P).some((t) => /TM_SHEET open bug/.test(t)), `${vp} the Bug Report row opens the report`)
    await P.page.waitForFunction(() => document.activeElement && document.activeElement.id === 'tm-sheet-message', null, { timeout: 4000 }).catch(() => {})
    await P.page.keyboard.type('chrome lab message', { delay: 25 })
    await P.page.waitForTimeout(500)
    const send = (() => { const m = last(P, /TM_SHEET button \d+ submit ([\d.]+),([\d.]+)/); return m && { x: +m[1], y: +m[2] } })()
    check(!!send, `${vp} Send has a drawn hit rect after typing`)
    if (send) {
      const pressSend = async () => { await P.page.evaluate(() => document.activeElement && document.activeElement.blur()); await P.page.waitForTimeout(200); await tapPage(P, P.rect.x + send.x, P.rect.y + send.y); await P.page.waitForTimeout(1000) }
      await pressSend()
      // The page's own field can keep the browser's focus for a frame after typing; a visitor whose
      // first tap only dismisses it taps again. Do the same once, then the report must have gone.
      if (!posts.length) { await P.page.waitForTimeout(700); await pressSend() }
    }
    const why = posts.length ? '' : JSON.stringify({ page: await P.page.evaluate(() => ({ typed: document.getElementById('tm-sheet-message')?.value, focus: document.activeElement?.id, down: [window.__tmDownGx, window.__tmDownGy, window.__tmDownW] })), log: lines(P).filter((t) => /TM_(SHEET|QUALITY)|TM_HUD (screen|pointer)/.test(t)).slice(-14) })
    check(posts.length === 1 && /chrome lab message/.test(posts[0] || ''), `${vp} Send posts the typed report`, `posts=${posts.length} at=${send ? send.x + ',' + send.y : 'none'} ${why}`)
    check(lines(P).some((t) => /TM_SHEET bug sent/.test(t)), `${vp} the report thanks the visitor`)
    await P.shot('bug-sent')
    await P.ctx.close()
  }
}

// --- the room passage: the web's floor dip against the Defold cover, 20 fps (H2-7/R2-17) -----------
// The web's room page covers the stage with its floor dip (#3a0707) when the visitor leaves by the
// door; the Defold hall's atelier door runs the same room passage and HUD cover. Both are recorded at
// 20 fps and measured over the stage; the darkest frames and the fade-to-dark times are compared.
function meansOf(video, stage, dir) {
  const framesDir = `${dir}/frames`; mkdirSync(dir, { recursive: true }); mkdirSync(framesDir, { recursive: true })
  execFileSync('ffmpeg', ['-loglevel', 'error', '-i', video, '-vf', 'fps=20', `${framesDir}/f%03d.png`])
  const list = readdirSync(framesDir).sort()
  return (async () => {
    const means = []
    for (const f of list) {
      const { data, info } = await sharp(`${framesDir}/${f}`).raw().toBuffer({ resolveWithObject: true })
      let sum = 0, n = 0
      for (let y = Math.round(stage.y) + 6; y < Math.round(stage.y + stage.h) - 6; y += 3)
        for (let x = Math.round(stage.x) + 6; x < Math.round(stage.x + stage.w) - 6; x += 3) {
          const k = (y * info.width + x) * info.channels
          sum += (data[k] + data[k + 1] + data[k + 2]) / 3; n++
        }
      means.push(sum / n)
    }
    return { list, means, framesDir }
  })()
}
async function webDip(b, vp) {
  const dir = `${out}/video-web-${vp}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  const ctx = await b.newContext({ ...VP[vp], recordVideo: { dir, size: VP[vp].viewport } })
  const page = await ctx.newPage()
  await page.goto(WEB + '/museum/r/r-6wpoeg1q', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForTimeout(15000)
  const stage = await page.evaluate(() => { const r = document.querySelector('.screen').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const [x, y] = vp === 'd1080' ? [185, 450] : [90, 420]
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up()
  await page.waitForTimeout(8000)
  await ctx.close()
  return { video: await page.video().path(), stage }
}
async function defoldDip(b, vp) {
  const dir = `${out}/video-defold-${vp}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  const P = await open(b, 'defold', vp, { bundle, settle: 12000, ctx: { recordVideo: { dir, size: VP[vp].viewport } } })
  const stage = P.rect
  await P.goto(-2.6)
  await P.tapWorld(-3.6, 1.4)
  await P.page.waitForTimeout(9000)
  await P.ctx.close()
  return { video: await P.page.video().path(), stage }
}
async function dip(b) {
  for (const vp of SIZES) {
    const web = await webDip(b, vp)
    const def = await defoldDip(b, vp)
    if (!web || !def) { check(false, `${vp} dip has both recordings`, 'no recording'); continue }
    const W = await meansOf(web.video, web.stage, `${out}/frames-web-${vp}`)
    const D = await meansOf(def.video, def.stage, `${out}/frames-defold-${vp}`)
    const stats = (r) => {
      const initial = [...r.means.slice(0, 5)].sort((a, b) => a - b)[2]
      const darkest = Math.min(...r.means)
      const darkIdx = r.means.findIndex((m, i) => i > 5 && m < 45)
      let brightIdx = -1, fullIdx = -1
      for (let i = darkIdx - 1; i >= 0; i--) if (r.means[i] > 55) { brightIdx = i; break }
      for (let i = darkIdx; i >= 0 && i < r.means.length; i++) if (r.means[i] <= darkest + 3) { fullIdx = i; break }
      // The 20 fps sample of the fade from the last pre-dip frame to the dark cover.
      const ms = brightIdx >= 0 && darkIdx >= 0 ? (darkIdx - brightIdx) * 50 : null
      return { initial, darkest, darkIdx, brightIdx, fullIdx, ms }
    }
    const w = stats(W), d = stats(D)
    const at = (r) => (i) => (i >= 0 && i < r.list.length ? r.means[i].toFixed(1) : '-')
    // A readable table: three frames before the first darkening to six after full dark.
    for (const [side, r, st] of [['web', W, w], ['defold', D, d]]) {
      const from = Math.max(0, (st.darkIdx >= 0 ? st.darkIdx : 0) - 3)
      const row = []
      for (let i = from; i < Math.min(r.means.length, from + 24); i++) row.push(`${i}:${r.means[i].toFixed(0)}`)
      console.log(`dip ${vp} ${side} ${row.join(' ')} | darkest=${st.darkest.toFixed(1)}@${st.darkIdx} bright@${st.brightIdx} full@${st.fullIdx} fade=${st.ms}ms`)
    }
    check(Math.abs(d.darkest - w.darkest) <= 10, `${vp} dip darkest matches the web (web ${w.darkest.toFixed(1)}, Defold ${d.darkest.toFixed(1)})`)
    check(w.ms !== null && d.ms !== null && Math.abs(d.ms - w.ms) <= 100, `${vp} dip fade matches the web (web ${w.ms}ms, Defold ${d.ms}ms)`)
    for (const [side, r, st] of [['web', W, w], ['defold', D, d]]) {
      for (const i of [st.darkIdx, st.fullIdx]) if (i >= 0 && i < r.list.length) await sharp(`${r.framesDir}/${r.list[i]}`).toFile(`${out}/dip-${vp}-${side}-${String(i).padStart(3, '0')}.png`)
    }
  }
}

// --- the swipe hint: in the stage, two arrows (H2-34/D2-12) ----------------------------------------
async function hint(b) {
  for (const vp of ['d1080', 'ph']) {
    const P = await open(b, 'defold', vp, { bundle, settle: 11000 })
    for (let i = 0; i < 30 && !lines(P).some((t) => /TM_SWIPE show/.test(t)); i++) await P.page.waitForTimeout(400)
    await P.page.waitForTimeout(900)
    await P.shot('hint')
    await P.ctx.close()
  }
}

const browser = await launch()
await boot(browser)
await governor(browser)
await governorAfterBoot(browser)
await deferral(browser)
await downPoint(browser)
await controls(browser)
await fonts(browser)
await bugReport(browser)
await dip(browser)
await hint(browser)
await browser.close()
console.log(failures.length ? `\n${failures.length} FAILED of ${checks}` : `\n${checks}/${checks} checks passed`)
if (fatal) console.log('FAIL an unhandled rejection escaped the lab')
if (failures.length || fatal) process.exit(1)
