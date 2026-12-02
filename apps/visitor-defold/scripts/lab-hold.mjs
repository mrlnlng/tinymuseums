// Review-4 hold/resize lab: the four pointer-routing defects fixed after the routing worker.
// Real mouse/touch input at the three audit shapes (1920x1080 DPR 1, 375x667 DPR 2, 390x844 DPR 3):
//   M1 a focused text field's blur must not end a press on a canvas control or move its down point;
//   M2 a left drag held past the 1.2 s deferral cap must not resize the canvas before release, even
//      when the quality governor assigns a new pixel ratio mid-drag;
//   L1 a quick tap with a pending window resize must apply the resize within 300 ms of release;
//   L2 Android's long-press contextmenu while a finger is down must not end the hold;
//   R6-1 a quick click, then a mousemove before the next frame, keeps the press on its down point;
//   R6-10 a Mac ctrl+click's contextmenu (left button still down) ends the hold.
// Each check fails on the pre-fix engine_template.html. Usage: node scripts/lab-hold.mjs [bundle-dir]
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { VP } from './verify-lib.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const WEB = 'http://localhost:3000'
const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm',
  '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg',
  '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml',
}

if (!existsSync(join(bundle, 'index.html'))) {
  console.error(`no hooks bundle at ${bundle}; build it with SETTINGS=bench/defold/test-hooks.settings VARIANT=debug bash scripts/build.sh html5 dist/html5-hooks`)
  process.exit(2)
}

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|Target page, context or browser has been closed/.test(String(e && e.message || e))) return
  console.error(e)
  fatal = true
})

async function routeDefold(ctx) {
  await ctx.route('**/__defold/**', async (route) => {
    const u = new URL(route.request().url())
    let path = decodeURIComponent(u.pathname.replace(/^\/__defold/, ''))
    if (path.startsWith('/api/')) return route.continue({ url: WEB + path + u.search })
    if (path === '/' || path === '') path = '/index.html'
    let file = join(bundle, normalize(path))
    if (path.startsWith('/pieces/')) {
      file = [join(app, 'assets/pieces', path.slice(8)), join(app, 'out/fixture-media/pieces', path.slice(8))].find((f) => existsSync(f))
    }
    if (!file) return route.fulfill({ status: 404, body: '' })
    try {
      return route.fulfill({ status: 200, contentType: types[extname(path)] ?? 'application/octet-stream', body: await readFile(file) })
    } catch {
      return route.fulfill({ status: 404, body: '' })
    }
  })
}

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'],
})

const failures = []
let checks = 0
function check(ok, what, detail = '') {
  checks++
  if (ok) console.log('PASS ' + what)
  else {
    console.log('FAIL ' + what + (detail ? ' — ' + detail : ''))
    failures.push(what + (detail ? ' — ' + detail : ''))
  }
}

const canvasBox = (page) => page.evaluate(() => {
  const c = document.getElementById('canvas')
  return c ? { w: c.width, h: c.height } : { w: 0, h: 0 }
})
async function waitCanvas(page, want, ms = 2500) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const c = await canvasBox(page)
    if (c.w === want.w && c.h === want.h) return c
    await page.waitForTimeout(40)
  }
  return canvasBox(page)
}

async function open(vp) {
  // The touch checks need a touch-capable context at every shape; a mouse still drives the rest.
  const ctx = await browser.newContext({ ...VP[vp], hasTouch: true })
  await routeDefold(ctx)
  const page = await ctx.newPage()
  const seen = []
  page.on('console', (m) => { const t = m.text().trim(); if (t.startsWith('TM_')) seen.push(t) })
  page.on('pageerror', (e) => seen.push('TM_PAGEERROR ' + String(e)))
  await page.goto(WEB + '/__defold/?tm=1', { waitUntil: 'domcontentloaded', timeout: 120000 })
  const last = (re) => { for (let i = seen.length - 1; i >= 0; i--) { const m = re.exec(seen[i]); if (m) return m } return null }
  const waitRe = async (re, ms = 30000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const m = last(re)
      if (m) return m
      await page.waitForTimeout(50)
    }
    return null
  }
  const ready = await waitRe(/^TM_READY /)
  const gear = await waitRe(/TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  await page.waitForTimeout(1200)
  const rect = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  return { vp, ctx, page, seen, last, waitRe, ready, gear, rect }
}

const camp0 = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const parseDown = (line) => {
  const m = /TM_HUD pointer down .* css=([\d.-]+),([\d.-]+)/.exec(line)
  return m && { x: +m[1], y: +m[2] }
}

async function run(P) {
  const { vp, page, seen, rect } = P
  const gear = P.gear && { x: +P.gear[1], y: +P.gear[2], w: +P.gear[3], h: +P.gear[4] }
  const canvasAt = () => page.evaluate(() => {
    const c = document.getElementById('canvas')
    return c ? { w: c.width, h: c.height } : { w: 0, h: 0 }
  })

  // --- M1: a focused field's blur must not end the press --------------------------------
  // Chat's own field only exists while presence is open (it needs a ticket/websocket); this is a real
  // page text field over the same canvas, so the blur path is the one that field would take.
  await page.evaluate(() => {
    let e = document.getElementById('lab-hold-field')
    if (!e) {
      e = document.createElement('input')
      e.id = 'lab-hold-field'
      e.style.cssText = 'position:fixed;left:8px;top:8px;width:180px;height:28px;z-index:9999'
      document.body.appendChild(e)
    }
    e.focus()
  })
  await page.waitForTimeout(150)
  const fieldFocused = await page.evaluate(() => document.activeElement && document.activeElement.id)
  const gx = rect.x + gear.x + gear.w / 2, gy = rect.y + gear.y + gear.h / 2
  const wantX = gear.x + gear.w / 2, wantY = gear.y + gear.h / 2
  const m1From = seen.length
  await page.mouse.move(gx, gy)
  await page.mouse.down()
  // A move in the same frame as the press: the engine can coalesce it into the pressed action, so the
  // shell's recorded DOM down point is what must win. The old capture blur erased it first.
  await page.mouse.move(gx + 8, gy + 6)
  await page.waitForTimeout(120)
  const during1 = await page.evaluate(() => ({ down: window.__tmPointerDown, gx: window.__tmDownGx, gy: window.__tmDownGy }))
  await page.mouse.up()
  await page.waitForTimeout(700)
  const m1Lines = seen.slice(m1From)
  const down = m1Lines.map(parseDown).find(Boolean)
  const opened = m1Lines.some((t) => /TM_HUD panel opened/.test(t))
  const err = down ? Math.max(Math.abs(down.x - wantX), Math.abs(down.y - wantY)) : Infinity
  // __tmDownGx/Gy are GUI design units; their presence is what proves the DOM down point survived.
  const cached = Number.isFinite(during1.gx) && Number.isFinite(during1.gy)
  check(fieldFocused === 'lab-hold-field' && during1.down === true && cached && err <= 0.75 && opened,
    `${vp} a focused field's blur keeps the HUD press on its DOM down point`,
    `field=${fieldFocused} hold=${during1.down} cached=${cached ? 'yes' : `no(${during1.gx},${during1.gy})`} ` +
    `down=${down ? down.x.toFixed(1) + ',' + down.y.toFixed(1) : 'none'} want=${wantX.toFixed(1)},${wantY.toFixed(1)} ` +
    `off=${Number.isFinite(err) ? err.toFixed(2) : '-'}px opened=${opened}`)

  // Remove the lab field, and close whatever the gear opened.
  await page.evaluate(() => { const e = document.getElementById('lab-hold-field'); if (e) e.remove() })
  await page.keyboard.down('Escape'); await page.waitForTimeout(120); await page.keyboard.up('Escape')
  await page.waitForTimeout(700)

  // --- R6-1: a quick click, then a mousemove before the next frame ----------------------
  // Press and release inside one frame (the shim holds the release for a frame), then the pointer moves
  // away with no button down before the engine samples the press. That move must not be read as a lost
  // release: the press must still land on the gear's DOM down point, not where the pointer went.
  // Untrusted mouseups seen at the document are the shim's replays: they prove the click was held.
  await page.evaluate(() => {
    window.__labReplayed = 0
    if (!window.__labReplayWatch) {
      window.__labReplayWatch = true
      document.addEventListener('mouseup', (e) => { if (!e.isTrusted) window.__labReplayed++ }, true)
    }
  })
  const away = { x: Math.max(rect.x + 4, gx - 90), y: Math.min(rect.y + rect.h - 4, gy + 90) }
  await page.mouse.move(gx, gy)
  await page.waitForTimeout(150)
  const q1From = seen.length
  // Start right after a frame so all three events land before the next one.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))
  await Promise.all([page.mouse.down(), page.mouse.up(), page.mouse.move(away.x, away.y)])
  await page.waitForTimeout(700)
  const q1Lines = seen.slice(q1From)
  const q1Down = q1Lines.map(parseDown).find(Boolean)
  const q1Opened = q1Lines.some((t) => /TM_HUD panel opened/.test(t))
  const replayed = await page.evaluate(() => window.__labReplayed)
  const q1Err = q1Down ? Math.max(Math.abs(q1Down.x - wantX), Math.abs(q1Down.y - wantY)) : Infinity
  check(replayed > 0 && q1Err <= 0.75 && q1Opened,
    `${vp} a quick click then a mousemove before the next frame keeps the down point`,
    `held=${replayed > 0 ? 'yes' : 'no (click straddled a frame)'} down=${q1Down ? q1Down.x.toFixed(1) + ',' + q1Down.y.toFixed(1) : 'none'} ` +
    `want=${wantX.toFixed(1)},${wantY.toFixed(1)} off=${Number.isFinite(q1Err) ? q1Err.toFixed(2) : '-'}px opened=${q1Opened} ` +
    `hud: ${q1Lines.filter((t) => /^TM_HUD (pointer|cancel|panel)/.test(t)).map((t) => t.replace(/ w=.*$/, '')).join(' | ')}`)
  await page.keyboard.down('Escape'); await page.waitForTimeout(120); await page.keyboard.up('Escape')
  await page.waitForTimeout(700)

  // --- R6-10: a Mac ctrl+click's contextmenu (left button, buttons still 1) ends the hold --
  // Linux Chromium never turns a ctrl+click into a contextmenu, so the menu event is the one a Mac
  // sends, after a real press: the page never gets that click's mouseup.
  await page.mouse.move(camp0(rect).x, camp0(rect).y)
  await page.mouse.down()
  await page.waitForTimeout(60)
  const heldCtx = await page.evaluate(() => window.__tmPointerDown === true)
  await page.evaluate(() => {
    document.getElementById('canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0, buttons: 1, ctrlKey: true }))
  })
  await page.waitForTimeout(60)
  const afterCtx = await page.evaluate(() => window.__tmPointerDown === true)
  await page.mouse.up()
  await page.waitForTimeout(300)
  check(heldCtx && !afterCtx, `${vp} a Mac ctrl+click contextmenu ends the hold`, `held=${heldCtx} afterMenu=${afterCtx}`)

  // --- M2: a held drag survives the deferral cap and a governor ratio step --------------
  const before2 = await canvasAt()
  const camp = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
  await page.mouse.move(camp.x, camp.y)
  await page.mouse.down()
  const ratio = await page.evaluate(() => {
    const cur = (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : (window.devicePixelRatio || 1)
    const target = cur > 1.5 ? cur - 1 : cur * 0.75
    const ok = !!(window.__tmTestRatio && window.__tmTestRatio(target))
    return { cur, target, ok }
  })
  let mid2 = null, heldDown = true
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(camp.x + (i % 2 ? 2 : -2), camp.y + (i % 3 ? 1 : -1))
    await page.waitForTimeout(100)
    if (i === 14) {
      mid2 = await canvasAt()
      heldDown = await page.evaluate(() => window.__tmPointerDown === true)
    }
  }
  const late2 = await canvasAt()
  await page.mouse.up()
  const want2 = await page.evaluate((r) => {
    const st = window.__tmStage()
    return { w: Math.max(1, Math.floor(st.w * r)), h: Math.max(1, Math.floor(st.h * r)) }
  }, ratio.target)
  const after2 = await waitCanvas(page, want2, 2500)
  check(heldDown && mid2.w === before2.w && mid2.h === before2.h && late2.w === before2.w && late2.h === before2.h
      && after2.w === want2.w && after2.h === want2.h,
    `${vp} a 2 s drag keeps the canvas size until release, then applies the held ratio`,
    `ratio ${ratio.cur}->${ratio.target} (${ratio.ok ? 'forced' : 'unavailable'}) ` +
    `before=${before2.w}x${before2.h} mid=${mid2 ? mid2.w + 'x' + mid2.h : '-'} late=${late2.w}x${late2.h} hold=${heldDown} ` +
    `after=${after2.w}x${after2.h} want=${want2.w}x${want2.h}`)
  await page.waitForTimeout(500)

  // --- L1: a quick tap swaps the 1.2 s pending-resize timer for the 130 ms one ----------
  await page.evaluate(() => {
    window.__tmAppliedAt = 0
    if (!window.__labApplyWrapped) {
      const apply = window.__tmApply
      window.__tmApply = function () { window.__tmAppliedAt = performance.now(); return apply.apply(this, arguments) }
      window.__labApplyWrapped = true
    }
  })
  await page.mouse.move(gx, gy)
  await page.mouse.down()
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(80)
  const pending1 = await page.evaluate(() => window.__tmApplyPending === true)
  await page.mouse.up()
  const releasedAt = await page.evaluate(() => performance.now())
  let appliedAt = 0
  for (let i = 0; i < 30; i++) {
    appliedAt = await page.evaluate(() => window.__tmAppliedAt || 0)
    if (appliedAt) break
    await page.waitForTimeout(20)
  }
  const delay1 = appliedAt ? appliedAt - releasedAt : Infinity
  check(pending1 && appliedAt > releasedAt && delay1 <= 300,
    `${vp} a tap during a pending resize applies it within 300 ms of release`,
    `pending=${pending1} applied=${appliedAt ? delay1.toFixed(0) + 'ms after release' : 'not within 600 ms'}`)

  // --- L2: a touch contextmenu with the finger down is not a release -------------------
  await page.keyboard.down('Escape'); await page.waitForTimeout(100); await page.keyboard.up('Escape')
  await page.waitForTimeout(400)
  const cdp = await P.ctx.newCDPSession(page)
  const tx = rect.x + rect.w / 2, ty = rect.y + rect.h / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] })
  await page.waitForTimeout(120)
  const downBefore = await page.evaluate(() => ({ down: window.__tmPointerDown === true, touch: window.__tmTouchActive === true }))
  await page.evaluate(() => {
    const c = document.getElementById('canvas')
    c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, buttons: 1 }))
  })
  await page.waitForTimeout(120)
  const downAfter = await page.evaluate(() => ({ down: window.__tmPointerDown === true, touch: window.__tmTouchActive === true }))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(150)
  const downEnd = await page.evaluate(() => ({ down: window.__tmPointerDown === true, touch: window.__tmTouchActive === true }))
  check(downBefore.down && downBefore.touch && downAfter.down && downAfter.touch && !downEnd.down && !downEnd.touch,
    `${vp} a touch contextmenu does not end the hold`,
    `before=${JSON.stringify(downBefore)} after=${JSON.stringify(downAfter)} end=${JSON.stringify(downEnd)}`)
  await cdp.detach()

  if (seen.some((t) => /^TM_PAGEERROR /.test(t))) console.log(`     ${vp} page errors: ${seen.filter((t) => /^TM_PAGEERROR /.test(t)).slice(0, 2).join(' | ')}`)
  await P.ctx.close()
  return true
}

console.log(`bundle ${bundle}\n`)
for (const vp of SIZES) {
  try {
    const P = await open(vp)
    if (!P.ready || !P.gear) {
      check(false, `${vp} the hall reached TM_READY with a measured gear`, `ready=${P.ready ? 'yes' : 'no'} gear=${P.gear ? 'yes' : 'no'}`)
      await P.ctx.close()
      continue
    }
    await run(P)
  } catch (e) {
    console.error(`${vp}: ${e.stack || e.message}`)
    fatal = true
  }
}

await browser.close()
if (fatal) failures.push('harness error')
console.log(`\n${checks - (failures.length - (fatal ? 1 : 0))}/${checks} checks passed`)
if (failures.length) {
  console.log(`${failures.length} failure(s)`)
  process.exit(1)
}
console.log('ok')
