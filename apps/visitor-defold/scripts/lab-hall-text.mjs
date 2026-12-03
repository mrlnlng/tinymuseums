// Hall text parity: the two-line painting titles (H2-13), the guest Home script heading (H2-19), the
// HTML boot curtain's font (NEW 7) and the bug report's contact placeholder (NEW 8), beside the web at
// 1920x1080, 375x667 and 390x844. Uses the test-hooks bundle for TM_PLACARD_TEXT and the sheet probes.
// Usage: node scripts/lab-hall-text.mjs [bundle-dir]
import { launch, open, VP, WEB } from './verify-lib.mjs'
import sharp from 'sharp'
import { readFileSync } from 'node:fs'

const app = process.cwd()
const bundle = process.argv[2] ?? app + '/dist/html5-hooks/TinyMuseums'
const SIZES = (process.env.ONLY ?? 'd1080,se,ph').split(',')
const ink = (r, g, b) => r > 215 && g > 180 && b > 150 // --hall-ink fdebc8 on --hall-wall
let checks = 0, failed = 0
const check = (ok, what, detail = '') => {
  checks++
  if (ok) console.log('ok   ' + what)
  else { failed++; console.log('FAIL ' + what + (detail ? ' — ' + detail : '')) }
}
const lines = (P) => P.lines.map(([, t]) => t)
const last = (P, re) => { let m = null; for (const t of lines(P)) { const x = re.exec(t); if (x) m = x } return m }
const rectOf = (P, re) => { const m = last(P, re); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } }
const pxPerWorld = (P, x = 0, y = 0, cam = P.cam) => {
  const a = P.toScreen(x, y, cam), b = P.toScreen(x + 1, y, cam)
  return b.x - a.x
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// The lowest cream ink row in a clip of the page, or null.
async function inkBottom(page, clip, dark = false) {
  const buf = await page.screenshot({ clip, scale: 'css' })
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  let lo = -1, hi = -1
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * info.channels
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (dark ? (r < 180 && g < 140 && b < 120) : ink(r, g, b)) { if (lo < 0) lo = y; hi = y }
  }
  return { top: lo < 0 ? null : clip.y + lo, bottom: hi < 0 ? null : clip.y + hi, h: hi < 0 ? 0 : hi - lo + 1 }
}

async function tapRect(page, base, r, touch, hold = 100) {
  const x = base.x + r.x + r.w / 2, y = base.y + r.y + r.h / 2
  if (touch) await page.touchscreen.tap(x, y)
  else { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up() }
}

async function openBug(P, touch) {
  const out = { ok: false }
  if (P.side === 'web') {
    const click = async (sel) => {
      const r = await P.page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } }, sel)
      if (!r) return false
      await P.page.mouse.click(r.x + r.w / 2, r.y + r.h / 2)
      await P.page.waitForTimeout(700)
      return true
    }
    const has = (sel) => P.page.evaluate((s) => !!document.querySelector(s), sel)
    for (let i = 0; i < 3 && !(await has('.settings-row[aria-label="Report a problem"]')); i++) await click('.settings-toggle')
    for (let i = 0; i < 3 && !(await has('.bug-report-card')); i++) await click('.settings-row[aria-label="Report a problem"]')
    await P.page.waitForTimeout(400)
    out.input = await P.page.evaluate(() => {
      const e = document.querySelector('input.bug-report-input[placeholder]')
      if (!e) return null
      const c = getComputedStyle(e), r = e.getBoundingClientRect()
      const cv = document.createElement('canvas').getContext('2d')
      cv.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`
      return { font: c.fontFamily, size: c.fontSize, pad: parseFloat(c.paddingLeft) + parseFloat(c.paddingRight),
        client: e.clientWidth, text: cv.measureText(e.placeholder).width, placeholder: e.placeholder, rect: { x: r.x, y: r.y, w: r.width, h: r.height } }
    })
    out.ok = !!out.input
    return out
  }
  const gear = rectOf(P, /TM_HUD rect gear ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  const row = (() => { const m = last(P, /TM_HUD rows account ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) bug ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/); return m && { x: +m[5], y: +m[6], w: +m[7], h: +m[8] } })()
  if (!gear || !row) return out
  await tapRect(P.page, P.rect, gear, touch)
  await P.page.waitForTimeout(900)
  await tapRect(P.page, P.rect, row, touch)
  await P.page.waitForTimeout(1200)
  out.input = await P.page.evaluate(() => {
    const e = document.querySelector('#tm-sheet-contact')
    if (!e) return null
    const c = getComputedStyle(e), r = e.getBoundingClientRect()
    const cv = document.createElement('canvas').getContext('2d')
    cv.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`
    return { font: c.fontFamily, size: c.fontSize, pad: 0, client: e.clientWidth,
      text: cv.measureText(e.placeholder).width, placeholder: e.placeholder, rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      loaded: document.fonts.check(`${c.fontWeight} ${c.fontSize} "Sniglet"`) }
  })
  out.ok = !!out.input
  return out
}

const browser = await launch()

// NEW 7: the HTML curtain's note is the web's script face from its first paint, not a fallback sans.
for (const vp of SIZES) {
  const ctx = await browser.newContext({ ...VP[vp] })
  await ctx.route('**/__defold**', async (route) => {
    const u = new URL(route.request().url())
    if (u.pathname.startsWith('/api/')) return route.continue({ url: WEB + u.pathname + u.search })
    let p = decodeURIComponent(u.pathname.replace(/^\/__defold/, '')) || '/index.html'
    if (p === '/') p = '/index.html'
    try {
      const body = readFileSync(bundle + p)
      const type = p.endsWith('.html') ? 'text/html' : p.endsWith('.js') ? 'text/javascript' : p.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream'
      return route.fulfill({ status: 200, contentType: type, body })
    } catch { return route.fulfill({ status: 404, body: '' }) }
  })
  const page = await ctx.newPage()
  await page.goto(WEB + '/__defold/?tm=1', { waitUntil: 'commit', timeout: 120000 })
  await page.waitForSelector('#tm-boot .tm-boot-note', { timeout: 30000 }).catch(() => {})
  await page.evaluate(() => document.fonts.ready)
  const boot = await page.evaluate(() => {
    const n = document.querySelector('.tm-boot-note')
    if (!n) return null
    const c = getComputedStyle(n)
    return { family: c.fontFamily, weight: c.fontWeight, insp: document.fonts.check(`700 20px "Inspiratiq"`), text: n.textContent }
  })
  check(boot && /Inspiratiq/i.test(boot.family) && boot.insp,
    `${vp} boot note uses the loaded script face (NEW 7)`, JSON.stringify(boot))
  await ctx.close()
}

// H2-13, H2-19, NEW 8: web and Defold at the same shape.
for (const vp of SIZES) {
  const touch = !!VP[vp].hasTouch
  const web = await open(browser, 'web', vp, { settle: 5000 })
  const def = await open(browser, 'defold', vp, { bundle, settle: 9000 })
  const stage = { x: web.rect.x, y: web.rect.y }

  // H2-13: a two-line title from the Defold probes, with no descender (the Beth Ellen atlas clips a
  // swash 'J'/'g'), moved to its own world x and compared with the web's title ink at the same place.
  await web.goto(26)
  await def.goto(26)
  await sleep(2200)
  const parseProbe = (t) => {
    const m = /^TM_PLACARD_TEXT (\S+) x=([\d.-]+) title=(.*?) title_lines=(\d+).*title_h=([\d.]+) text_h=([\d.]+) em=([\d.]+)/.exec(t)
    return m && { key: m[1], x: +m[2], text: m[3].replace(/ \/ /g, ' ').replace(/\s+/g, ' ').trim(), lines: +m[4], title_h: +m[5], text_h: +m[6], em: +m[7] }
  }
  const all = lines(def).map(parseProbe).filter(Boolean)
  const p = all.find((q) => q.lines > 1 && !/[gjpqy]/i.test(q.text)) || all.find((q) => q.lines > 1)
  check(!!p, `${vp} a two-line painting title is built`, all.map((q) => `${q.key}:${q.lines}:${q.text}`).join(' | '))
  if (p) {
    const W = VP[vp].viewport.width, H = VP[vp].viewport.height
    const ppw = H / Math.max(6.4, 3.6 / (W / H)) // CSS px per world unit
    await web.goto(p.x)
    await def.goto(p.x)
    await sleep(2400)
    const w = (await web.page.evaluate(() => [...document.querySelectorAll('.placard-title')].map((e) => {
      const r = e.getBoundingClientRect()
      return { text: e.textContent.replace(/\s+/g, ' ').trim(), x: r.x, y: r.y, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(e).fontSize), lh: parseFloat(getComputedStyle(e).lineHeight) }
    }))).find((t) => t.text === p.text)
    check(!!w, `${vp} the same two-line title is on the web (${p.text})`)
    if (w) {
      check(Math.abs(p.title_h * ppw - w.h) <= 1.5, `${vp} two-line title box height matches the web`,
        `def=${(p.title_h * ppw).toFixed(1)} web=${w.h.toFixed(1)} lines=${p.lines}`)
      const at = last(def, new RegExp(`TM_PLACARD_AT ${p.key} x=([\\d.]+) bottom=([\\d.]+) ink_bottom=([\\d.]+)`))
      check(!!at, `${vp} the title revealed at the centre (${p.key})`, at ? '' : lines(def).filter((t) => /TM_PLACARD/.test(t)).slice(-4).join(' | '))
      if (at) {
        const tx = +at[1]
        const bottom = def.toScreen(tx, +at[2], def.cam).y
        const predicted = def.toScreen(tx, +at[3], def.cam).y
        const half = 2.02 * ppw / 2 + 10
        const clipWeb = { x: Math.max(0, w.x - 6), y: Math.max(0, w.y - w.h * 0.9), width: Math.min(w.w + 12, W - Math.max(0, w.x - 6)), height: Math.min(w.h * 1.9 + 5, H) }
        // The same stage-relative rows on the Defold side: if the ink sits high, the top of the crop
        // cuts it and the check fails, which is the H2-13 regression.
        const clipDef = { x: Math.max(0, def.toScreen(tx, 0, def.cam).x - half), y: def.rect.y + (clipWeb.y - stage.y),
          width: Math.min(2 * half, W), height: clipWeb.height }
        const wb = await inkBottom(web.page, clipWeb)
        const db = await inkBottom(def.page, clipDef)
        check(wb.h > 0 && db.h > 0 && Math.abs(db.h - wb.h) <= 2.5, `${vp} two-line title ink height matches the web`,
          `web=${wb.h} def=${db.h} webTop=${wb.top} defTop=${db.top} clips=${JSON.stringify([clipWeb, clipDef])}`)
        check(db.bottom !== null && Math.abs((db.bottom - def.rect.y) - (wb.bottom - stage.y)) <= 2,
          `${vp} two-line title ink sits at the web's height`,
          `web=${(wb.bottom - stage.y).toFixed(1)} def=${db.bottom === null ? null : (db.bottom - def.rect.y).toFixed(1)} predicted=${(predicted - def.rect.y).toFixed(1)} boxBottom=${(bottom - def.rect.y).toFixed(1)}`)
      }
    }
  }

  // H2-19: the guest Home page's script heading keeps the 'y' ascender and descender.
  await web.page.goto(WEB + '/museum/home', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await web.page.evaluate(() => document.fonts.ready)
  await web.page.waitForTimeout(900)
  const wh = await web.page.evaluate(() => {
    const t = document.querySelector('.personal-home-title'); const r = t.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(t).fontSize) }
  })
  const wClip = { x: Math.max(0, wh.x), y: Math.max(0, wh.y - 10), width: Math.min(VP[vp].viewport.width - Math.max(0, wh.x), wh.w), height: wh.h + 20 }
  const whInk = await inkBottom(web.page, wClip, true)

  const hb = rectOf(def, /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  check(!!hb, `${vp} guest Home button measured`)
  if (hb) {
    await tapRect(def.page, def.rect, hb, touch)
    await def.page.waitForTimeout(400)
    for (let i = 0; i < 20 && !last(def, /TM_SHEET home title=/); i++) await def.page.waitForTimeout(250)
    const tr = (() => { const m = last(def, /TM_SHEET home title=([\d.]+),([\d.]+),([\d.]+),([\d.]+)/); return m && { x: +m[1], y: +m[2], w: +m[3], h: +m[4] } })()
    check(!!tr, `${vp} guest Home title measured`)
    if (tr) {
      const dClip = { x: Math.max(0, def.rect.x + tr.x), y: Math.max(0, def.rect.y + tr.y), width: Math.min(VP[vp].viewport.width - (def.rect.x + tr.x), tr.w), height: tr.h }
      const dhInk = await inkBottom(def.page, dClip, true)
      const titleS = wh.fs / 26 // the asset is captured at 26 px
      check(whInk.h > 0 && dhInk.h > 0 && Math.abs(dhInk.h - whInk.h) <= 2.5,
        `${vp} guest Home heading is not clipped (H2-19)`, `web=${whInk.h}px def=${dhInk.h}px clip=${JSON.stringify(dClip)}`)
      check(dhInk.top !== null && dhInk.top - dClip.y > 8 * titleS && dClip.y + dClip.height - dhInk.bottom > 0.5 * titleS,
        `${vp} guest Home heading keeps its overhang above and below`, `top=${dhInk.top} bottom=${dhInk.bottom} box=${dClip.y}..${dClip.y + dClip.height}`)
    }
  }
  await def.page.keyboard.press('Escape')
  await def.page.waitForTimeout(700)
  await web.page.goto(WEB + '/museum', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await web.page.waitForTimeout(3500)
  await web.page.keyboard.press('Escape')
  await web.page.waitForTimeout(400)

  // NEW 8: the contact placeholder fits its field in the web's own body face (Sniglet).
  const wb = await openBug(web, touch).catch(() => ({ ok: false }))
  const db = await openBug(def, touch).catch(() => ({ ok: false }))
  check(wb.ok && db.ok, `${vp} the bug report opens on both sides`, `web=${wb.ok} def=${db.ok}`)
  if (wb.ok && db.ok) {
    check(/Sniglet/i.test(db.input.font) && db.input.loaded, `${vp} fields use the web's body face (Sniglet)`, JSON.stringify({ font: db.input.font, loaded: db.input.loaded }))
    check(db.input.text <= db.input.client - 1, `${vp} contact placeholder fits its field (NEW 8)`,
      `text=${db.input.text.toFixed(1)} field=${db.input.client} font=${db.input.font}`)
    check(wb.input.text <= wb.input.client - wb.input.pad + 1, `${vp} web contact placeholder fits its field`,
      `text=${wb.input.text.toFixed(1)} field=${wb.input.client - wb.input.pad}`)
    check(Math.abs(db.input.text - wb.input.text) <= 2.5, `${vp} contact placeholder width matches the web`,
      `web=${wb.input.text.toFixed(1)} def=${db.input.text.toFixed(1)}`)
  }
  await web.ctx.close(); await def.ctx.close()
}

await browser.close()
console.log(failed ? `FAILED ${failed}/${checks} checks` : `ALL ${checks} checks passed`)
process.exit(failed ? 1 : 0)
