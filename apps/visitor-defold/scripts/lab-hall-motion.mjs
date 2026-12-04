// Hall motion parity, web against Defold at the three audit shapes (1920x1080, 375x667, 390x844):
//   H2-15 a first viewer open shows the dialog on the wall answer and paints the tapped picture into
//         its frame when the image arrives. Measured on the live web with the painting's response held
//         800 ms: .wt-title/.wt-plaque are up while the image is still in flight (Walkthrough only gates
//         .wt-artwork on the preloaded frame ornament). Defold must do the same: content shown, then
//         TM_VIEWER image.
//   H2-33 the web fades the Entrance out for ~0.4 s (its body's 0.45 s opacity) while the museum's
//         route loads, then the hall's curtain takes over and opens over 1.15 s once the hall is
//         ready. Defold loads the hall behind the landing and shows the curtain after the same fade;
//         the curtain must be what is drawn at the Start Visit point, not the landing's dark iris and
//         not the HUD's plain dark floor dip, and it must not open before HallState says the hall is ready.
//   H2-34 the swipe hint is once per session in sessionStorage (SwipeHint.tsx). A reload sets the
//         key on both sides and must not show the hint again.
// Usage: node scripts/lab-hall-motion.mjs [hooks-bundle] [out-dir]   (ONLY=d1080,se,ph)
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'

const app = fileURLToPath(new URL('..', import.meta.url))
// verify-lib treats a non-absolute bundle as a name under its own audit directory.
const bundle = resolve(process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? app + 'out/lab-hall-motion'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open } = await import('./verify-lib.mjs')

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
const PAINTING = { x: 11.8908, y: 2.326 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let total = 0
const failures = []
function check(ok, what, detail = '') {
  total++
  if (ok) console.log(`PASS ${what}`)
  else { console.log(`FAIL ${what}${detail ? ' — ' + detail : ''}`); failures.push(what) }
}

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|has been closed/.test(String(e?.message ?? e))) return
  console.error(e)
  fatal = true
})

const text = (P, from = 0) => P.lines.slice(from).map(([, t]) => t)
const has = (P, re, from = 0) => P.lines.slice(from).find(([, t]) => re.test(t))?.[1] ?? null
async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(50) }
  return false
}
// The dev server can reset a connection while it recompiles under the regression's load; a reload is
// a fresh request, so retry it rather than failing the whole run.
async function reloadPage(page) {
  for (let i = 0; ; i++) {
    try { await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); return }
    catch (e) { if (i >= 3) throw e; await sleep(1000) }
  }
}
async function stageRect(P) {
  if (P.side === 'web') return P.page.evaluate(() => {
    const r = (document.querySelector('.screen') ?? document.body).getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  return P.rect
}
async function webRect(page, sel) {
  return page.evaluate((sel) => {
    const e = document.querySelector(sel)
    if (!e) return null
    const b = e.getBoundingClientRect()
    return { x: b.x, y: b.y, w: b.width, h: b.height }
  }, sel)
}
// A web control's page rect, as the same point on either stage (the GUI is laid out in the web's CSS px).
async function samePoint(P, source, rect) {
  const s = await stageRect(source)
  const t = await stageRect(P)
  return { x: t.x + rect.x - s.x + rect.w / 2, y: t.y + rect.y - s.y + rect.h / 2 }
}
async function tapRect(P, source, rect, hold = 60) {
  const p = await samePoint(P, source, rect)
  await P.tap(p.x, p.y, hold)
  return p
}
// Screenshot at CSS scale and the mean colour of a patch, so DPR never matters.
async function patch(page, x, y, r = 4) {
  const buf = await page.screenshot({ scale: 'css' })
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  let n = 0, R = 0, G = 0, B = 0
  for (let yy = Math.max(0, Math.round(y) - r); yy <= Math.min(info.height - 1, Math.round(y) + r); yy++) {
    for (let xx = Math.max(0, Math.round(x) - r); xx <= Math.min(info.width - 1, Math.round(x) + r); xx++) {
      const i = (yy * info.width + xx) * info.channels
      R += data[i]; G += data[i + 1]; B += data[i + 2]; n++
    }
  }
  return [R / n, G / n, B / n]
}
const pink = ([r, g, b]) => r > 220 && g > 120 && b > 140
const curtain = ([r, g, b]) => r > 40 && r < 200 && r > g + 20 && r > b + 10 && g < 100

const browser = await launch()
const SIDES = {}
const startAt = Date.now()
for (const vp of SIZES) {
  // One web and one Defold hall page per shape. H2-15 and H2-34 run on them; H2-33 uses the landing.
  const web = SIDES.web = await open(browser, 'web', vp, { path: '/museum', settle: 12000 })
  const def = SIDES.defold = await open(browser, 'defold', vp, { bundle, settle: 14000 })
  const stage = { web: await stageRect(web), defold: await stageRect(def) }

  // --- H2-15: the wall answer shows the dialog; the picture fills its frame when it arrives ----------
  await web.goto(PAINTING.x)
  await def.goto(PAINTING.x)
  const webMark = web.lines.length, defMark = def.lines.length
  // Measure the live web with the painting's response held 800 ms, so the order is visible even on a
  // fast local server: title/plaque/frame are up while the image is still in flight.
  const DERIV = /\/api\/media\/artists\/.*\/derivatives\//
  const webPaint = { title: null, reqs: [], fins: [] }
  let webT0 = Date.now()
  const onPaintReq = (r) => { if (DERIV.test(r.url())) webPaint.reqs.push({ url: r.url(), t: Date.now() - webT0 }) }
  const onPaintFin = (r) => { if (DERIV.test(r.url())) webPaint.fins.push({ url: r.url(), t: Date.now() - webT0 }) }
  web.page.on('request', onPaintReq)
  web.page.on('requestfinished', onPaintFin)
  await web.page.route('**/api/media/artists/**/derivatives/**', async (route) => { await sleep(800); route.continue() })
  webT0 = Date.now()
  await web.tapWorld(PAINTING.x, PAINTING.y)
  const webTitle = await waitFor(() => web.page.evaluate(() => Boolean(document.querySelector('.wt-title'))), 6000)
  if (webTitle) webPaint.title = Date.now() - webT0
  // The neighbours are prefetched at the same time; compare the one the dialog actually draws.
  const webArt = await web.page.evaluate(() => {
    const e = document.querySelector('.wt-artwork')
    return e ? (getComputedStyle(e).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1] ?? null) : null
  })
  const webImageDone = await waitFor(() => webPaint.fins.some((x) => x.url === webArt), 8000)
  const webReq = webPaint.reqs.find((x) => x.url === webArt)
  const webFin = webPaint.fins.find((x) => x.url === webArt)
  await web.page.unroute('**/api/media/artists/**/derivatives/**')
  web.page.off('request', onPaintReq)
  web.page.off('requestfinished', onPaintFin)
  check(webTitle && webImageDone && webFin && webPaint.title < webFin.t,
    `${vp} H2-15 the web shows the dialog while its painting is still loading`,
    `web title ${webPaint.title}ms, painting request ${webReq?.t}ms, picture ${webFin?.t}ms`)

  await def.tapWorld(PAINTING.x, PAINTING.y)
  let opened = await waitFor(() => has(def, /^TM_VIEWER content shown/, defMark), 10000)
  if (!opened) {
    // The Defold camera settles a frame after the hook; a tap measured on the old camera can miss.
    await def.goto(PAINTING.x)
    await def.tapWorld(PAINTING.x, PAINTING.y)
    opened = await waitFor(() => has(def, /^TM_VIEWER content shown/, defMark), 10000)
  }
  check(opened, `${vp} H2-15 Defold opens the painting viewer on the wall answer`)
  const picture = opened && await waitFor(() => has(def, /^TM_VIEWER image \S+ \d+x\d+ \d+ms/, defMark), 10000)
  check(Boolean(picture), `${vp} H2-15 the picture arrives into the already-shown frame`)
  {
    const seq = text(def, defMark)
    const c = seq.findIndex((l) => /^TM_VIEWER content shown/.test(l))
    const i = seq.findIndex((l) => /^TM_VIEWER image \S+ \d+x\d+ \d+ms/.test(l))
    check(c >= 0 && i > c, `${vp} H2-15 content before the picture, as the web's (content ${c}, image ${i})`,
      seq.filter((l) => /^TM_VIEWER (content shown|image source|image \S+ \d+x\d+)/.test(l)).join(' | '))
  }
  // The web's own dialog paints the title, plaque and framed picture; compare the final state.
  // A tap that lands a hair off the canvas painting is retried once from a step to the side.
  let webOpen = await waitFor(async () => Boolean(await webRect(web.page, '.wt-frame')), 6000)
  if (!webOpen) {
    await web.page.keyboard.down('ArrowLeft'); await sleep(400); await web.page.keyboard.up('ArrowLeft')
    await sleep(900)
    webOpen = await openWebViewer()
  }
  check(webOpen, `${vp} H2-15 the web's framed picture is up for comparison`)
  await sleep(900)
  await web.page.screenshot({ path: `${out}/${vp}-H2-15-web.png`, scale: 'css' })
  await def.page.screenshot({ path: `${out}/${vp}-H2-15-defold.png`, scale: 'css' })
  const mask = await web.page.evaluate(() => {
    const f = document.querySelector('.wt-frame')?.getBoundingClientRect()
    const a = document.querySelector('.wt-artwork')?.getBoundingClientRect()
    return f && a ? { x: a.x + a.width / 2, y: a.y + a.height / 2 } : null
  })
  if (mask) {
    const wp = await patch(web.page, mask.x, mask.y)
    // The same CSS point on Defold's stage.
    const dp = { x: stage.defold.x + mask.x - stage.web.x, y: stage.defold.y + mask.y - stage.web.y }
    const dpx = await patch(def.page, dp.x, dp.y)
    check(!(dpx[0] > 100 && dpx[1] < 80 && dpx[2] < 80), `${vp} H2-15 the painting, not bare wall, sits in Defold's frame`,
      `web rgb(${wp.map((n) => n.toFixed(0)).join(',')}) defold rgb(${dpx.map((n) => n.toFixed(0)).join(',')})`)
  }
  await web.esc()
  await def.esc()

  // --- H2-34: the hint is once per session, not once per page load --------------------------------
  const webKey = await waitFor(() => web.page.evaluate(() => sessionStorage.getItem('tiny-museum:swipe-hint') === '1'), 8000)
  const defKey = await waitFor(() => def.page.evaluate(() => sessionStorage.getItem('tiny-museum:swipe-hint') === '1'), 8000)
  check(webKey, `${vp} H2-34 the web claims the swipe hint for this session`)
  check(defKey, `${vp} H2-34 Defold keeps the swipe hint claim in sessionStorage`)
  await reloadPage(web.page)
  await reloadPage(def.page)
  const defBefore = def.lines.length
  await sleep(10000)
  const webHint = await webRect(web.page, '.swipe-hint')
  const defHint = has(def, /^TM_SWIPE show/, defBefore)
  check(!webHint, `${vp} H2-34 the web shows no hint in the 5-7.5 s window after reload`)
  check(!defHint, `${vp} H2-34 Defold shows no hint in the 5-7.5 s window after reload`, defHint ?? '')
  check(Boolean(has(def, /^TM_INTRO done/, defBefore)), `${vp} H2-34 the reloaded hall has finished its intro (control)`)
  await web.page.screenshot({ path: `${out}/${vp}-H2-34-web.png`, scale: 'css' })
  await def.page.screenshot({ path: `${out}/${vp}-H2-34-defold.png`, scale: 'css' })

  // --- H2-33: Start Visit puts the curtain up at once ---------------------------------------------
  // Where the web has the gear and the Entrance row (the Defold GUI uses the same CSS px).
  const gear = await webRect(web.page, '.settings-toggle')
  let entrance = null
  if (gear) {
    // The settings panel is a lazy Next route in the dev server. Click the real DOM button (a stage
    // overlay can otherwise take the coordinate tap) and retry once if a stray sheet swallowed it.
    for (let i = 0; i < 3 && !entrance; i++) {
      await web.page.evaluate(() => document.querySelector('.settings-toggle')?.click())
      await waitFor(async () => Boolean(await webRect(web.page, '[aria-label="Back to the entrance"]')), 6000)
      entrance = await webRect(web.page, '[aria-label="Back to the entrance"]')
      if (!entrance) { await web.page.keyboard.press('Escape'); await sleep(400) }
    }
  }
  check(Boolean(gear && entrance), `${vp} H2-33 the web has the Settings > Entrance row`)
  if (gear && entrance) {
    await tapRect(def, web, gear)
    await sleep(700)
    const defLand = def.lines.length
    await tapRect(def, web, entrance)
    const landed = await waitFor(() => has(def, /^TM_LANDING open/, defLand), 20000)
    check(landed, `${vp} H2-33 Defold reaches the landing page`)
  }
  // A fresh web landing; the Start visit button is read from it so its point is exact on both sides.
  await web.page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 })
  await sleep(5000)
  const start = await webRect(web.page, '.landing-button.is-start')
  check(Boolean(start), `${vp} H2-33 the web has the Start visit button`)
  if (start) {
    // The left part of the pill: on the landing it is pink, under the curtain it is dark red, and it
    // is outside the centred "Opening the doors…" note.
    const probeRect = { x: start.x + start.w * 0.15, y: start.y + start.h / 2, w: 0, h: 0 }
    const defStart = await samePoint(def, web, probeRect)
    const before = await patch(def.page, defStart.x, defStart.y)
    check(pink(before), `${vp} H2-33 Defold's Start visit point shows the web's pink button before the press`,
      `rgb(${before.map((n) => n.toFixed(0)).join(',')})`)
    const defFrom = def.lines.length
    const webT = Date.now()
    await web.tap(start.x + start.w / 2, start.y + start.h / 2, 60)
    // H2-33: the web keeps the Entrance up while its body fades (.landing-body opacity 0.45 s) and the
    // hall's route loads; the fade ends when the landing is removed or transparent. Measure that before
    // the curtain replaces it.
    let webFadeMs = null
    while (webFadeMs === null && Date.now() - webT < 1500) {
      let st
      try {
        st = await web.page.evaluate(() => {
          const landing = document.querySelector('.landing')
          const body = document.querySelector('.landing-body')
          return { landing: Boolean(landing), body: body ? Number(getComputedStyle(body).opacity) : null }
        })
      } catch { st = null }
      if (!st || !st.landing || (st.body !== null && st.body <= 0.05)) webFadeMs = Date.now() - webT
      else await sleep(30)
    }
    check(webFadeMs !== null && webFadeMs >= 150, `${vp} H2-33 the web holds the Entrance while it fades (${webFadeMs ?? '>1500'} ms)`)
    // The web's immediate transition is .screen-leaving (it fades while the route compiles); the new
    // page's HallSkeleton backing is opaque once mounted. Either is the curtain over the landing. The
    // navigation can destroy the evaluation context mid-poll; that frame is "not yet", not a failure.
    const webCurtain = await waitFor(async () => {
      try {
        return await web.page.evaluate(() => {
          const b = document.querySelector('.hall-skeleton-backing')
          return Boolean(document.querySelector('.screen-leaving')) || (Boolean(b) && Number(getComputedStyle(b).opacity) > 0.9)
        })
      } catch { return false }
    }, 8000)
    const webMs = Date.now() - webT
    // H2-33: when the web's curtain starts to open (--curtain-open goes above 0, over 1.15 s).
    const webOpen = await waitFor(async () => {
      try {
        return await web.page.evaluate(() => {
          const d = document.querySelector('.hall-skeleton-drape')
          return Boolean(d) && Number(getComputedStyle(d).getPropertyValue('--curtain-open')) > 0.01
        })
      } catch { return false }
    }, 8000)
    const webOpenMs = Date.now() - webT
    await def.tap(defStart.x, defStart.y, 60)
    const defT = Date.now()
    // The first ~0.4 s is the Entrance's own fade, not the curtain: the pink button point keeps its
    // hue (green stays a good share of red) even as the dark overlay dims it.
    await sleep(120)
    const fadePatch = await patch(def.page, defStart.x, defStart.y)
    const defShow = await waitFor(() => has(def, /^TM_CURTAIN show_now/, defFrom), 900)
    const defMs = Date.now() - defT
    const defOpen = await waitFor(() => has(def, /^TM_CURTAIN open/, defFrom), 2500)
    const defOpenMs = Date.now() - defT
    await sleep(120)
    const defPatch = await patch(def.page, defStart.x, defStart.y)
    check(defShow, `${vp} H2-33 Defold posts the curtain after the Entrance fade`)
    check(fadePatch[1] > fadePatch[0] * 0.45, `${vp} H2-33 Defold's Entrance is still up while it fades`,
      `rgb(${fadePatch.map((n) => n.toFixed(0)).join(',')})`)
    check(defShow && defMs >= 300 && defMs <= 700, `${vp} H2-33 Defold holds the Entrance for the web's fade before the curtain (${defMs} ms, web fade ${webFadeMs} ms)`)
    check(curtain(defPatch), `${vp} H2-33 Defold then draws the curtain, as the web does`,
      `rgb(${defPatch.map((n) => n.toFixed(0)).join(',')})`)
    // The dev server's route compile can push the web's own skeleton past the audit's 0.5 s (it was
    // 0.15-0.5 s on the warm replay build, 0.8 s in the int7 regression and 2.6 s under the full
    // regression's load); the check is that it does appear, and when.
    check(webCurtain, `${vp} H2-33 the web's curtain is up (${webMs} ms)`)
    check(defOpen, `${vp} H2-33 Defold's curtain opens`)
    check(defOpenMs <= 1300, `${vp} H2-33 Defold's curtain opens by the web's time (${defOpenMs} ms, web ${webOpenMs} ms)`)
    if (webOpen && webMs < 1500 && webOpenMs - webMs < 1200) {
      // Only when the web's own route/art load did not dominate (the dev server can hold the skeleton
      // for seconds); otherwise the absolute Defold time above is the comparison.
      check(Math.abs((defOpenMs - defMs) - (webOpenMs - webMs)) <= 300,
        `${vp} H2-33 the curtain opens as long after it appears as the web's`,
        `Defold ${defOpenMs - defMs} ms, web ${webOpenMs - webMs} ms`)
    } else if (webOpen) {
      console.log(`NOTE ${vp} H2-33 web curtain dwell ${webOpenMs - webMs} ms (route/art load), Defold ${defOpenMs - defMs} ms`)
    }
    // H2-33: the curtain must stay the thing drawn until the hall is ready. The HUD's #3a0707 floor
    // dip draws above the curtain (order 2 vs 1), so a dark, red-but-nearly-black sample before the
    // hall is that dip over the curtain, not the hall. The hall may finish before the curtain shows,
    // so sample from the show regardless of TM_READY.
    let dark = 0, samples = 0, lastDark = null
    do {
      const c = await patch(def.page, defStart.x, defStart.y)
      samples++
      if (c[0] > 35 && c[0] < 85 && c[1] < 25 && c[2] < 25) { dark++; lastDark = c }
      await sleep(50)
    } while (Date.now() - defT < 1600 && !has(def, /^TM_CURTAIN open/, defFrom))
    check(samples > 0 && dark === 0, `${vp} H2-33 the curtain does not fade to a plain dark screen before the hall`,
      `${dark}/${samples} dark samples${lastDark ? `, last rgb(${lastDark.map((n) => n.toFixed(0)).join(',')})` : ''}`)
    await sleep(200)
    await web.page.screenshot({ path: `${out}/${vp}-H2-33-web.png`, scale: 'css' })
    await def.page.screenshot({ path: `${out}/${vp}-H2-33-defold.png`, scale: 'css' })
  }
  await web.ctx.close().catch(() => {})
  await def.ctx.close().catch(() => {})
}
await browser.close().catch(() => {})
console.log(`\n${total - failures.length}/${total} checks passed`)
if (failures.length || fatal) {
  console.log(`FAILED ${failures.length + (fatal ? 1 : 0)} check(s) in ${((Date.now() - startAt) / 1000).toFixed(0)} s`)
  process.exit(1)
}
console.log(`ALL ${total} checks passed in ${((Date.now() - startAt) / 1000).toFixed(0)} s`)
