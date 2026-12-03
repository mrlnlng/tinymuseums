// The quality governor's ratio step must not move the interface's CSS layout.
//
// The shell installs a new Module.getPixelRatio, then defers the canvas backing resize while a
// pointer is down or a release is still being consumed (web/engine_template.html). For that whole
// window window.get_size() is still the old backing size while window.get_display_scale() already
// reports the new ratio, so deriving CSS px as w/dpr is wrong. lua/screen.lua used to accept that
// wrong size after 25 ms (stable_css), and every GUI laid out in CSS px jumped: the audited trace
// has Home's rect x at 290 -> 368 -> 290 after a 1.5 -> 1.25 step. The canvas element's CSS box
// never moves during such a step, so Screen.live() must use it.
//
// For each size this lab forces a real 1.5 -> 1.25 governor step on the mouseup of a real tap (the
// exact assignment main/hall.script makes), samples the canvas/ratio every frame, and checks every
// Screen.live() value the GUI logs: Home's CSS rect and the HUD's reported css scale. All fail on
// the pre-fix screen.lua even when the step is held for over a second.
// Usage: node scripts/lab-governor.mjs [bundle-dir] [out-dir]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { VP } from './verify-lib.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums')
const out = process.argv[3] ?? join(app, 'out/lab-governor')
mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.css': 'text/css', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml' }

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (!file.startsWith(normalize(root))) { res.writeHead(403).end(); return }
  let data
  try { data = await readFile(file) } catch { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const URL0 = `http://127.0.0.1:${server.address().port}/?tm=1`

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|Target page, context or browser has been closed/.test(String(e && e.message || e))) return
  console.error(e)
  fatal = true
})

const SIZES = process.env.ONLY ? process.env.ONLY.split(',') : ['d1080', 'se', 'ph']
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
const num = (m, i) => Number(m[i])

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'],
})

const HOME_RE = /TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/
const HUD_RE = /TM_HUD screen (\d+)x(\d+) dpr=([\d.]+) fit=([\d.]+) scale=([\d.]+) css=([\d.]+) phone=(\w+)/
// Home's x comes straight from S.css_w: css_w - margin - 1.5 buttons - gap - half a button.
const homeCssW = (phone) => (phone ? 12 + 1.5 * 40 + 8 + 20 : 12 + 1.5 * 32 + 8 + 16)

async function canvasNow(page) {
  return page.evaluate(() => {
    const c = document.getElementById('canvas')
    const r = c.getBoundingClientRect()
    return {
      cw: c.width, ch: c.height, rw: r.width, rh: r.height,
      dpr: (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : 0,
      pubW: window.__tmScreen ? window.__tmScreen.cssW : 0,
    }
  })
}

// Wait until the canvas backing is the element's CSS box times the ratio: the engine has taken up
// the size. Several frames quiet, so a second automatic governor step cannot look settled.
async function settled(page, ratio, timeout = 6000) {
  const end = Date.now() + timeout
  let quiet = 0
  let last = null
  while (Date.now() < end) {
    const c = await canvasNow(page)
    const ok = Math.abs(c.cw - c.rw * ratio) <= 2 && Math.abs(c.ch - c.rh * ratio) <= 2
    if (ok) quiet++
    else quiet = 0
    last = c
    if (quiet >= 6) return c
    await page.waitForTimeout(80)
  }
  return last
}

for (const vp of SIZES) {
  const phone = vp !== 'd1080'
  const ctx = await browser.newContext({ ...VP[vp] })
  const page = await ctx.newPage()
  const lines = []
  page.on('console', (m) => {
    const text = m.text().trim()
    if (text.startsWith('TM_')) lines.push({ at: Date.now(), text })
  })
  page.on('pageerror', (e) => lines.push({ at: Date.now(), text: 'TM_PAGEERROR ' + String(e) }))
  await page.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 120000 })
  // The hall must be up and Home drawn from Screen.live(); wait for its first rect.
  const home = async (ms = 40000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (lines.some((l) => HOME_RE.test(l.text))) return true
      await page.waitForTimeout(100)
    }
    return false
  }
  const ready = await home()
  check(ready, `${vp} the hall's Home rect is published from Screen.live()`)
  if (!ready) { await ctx.close(); continue }
  await page.waitForTimeout(1200)
  // Let the first governor burst finish, then take the ratio to the step the trace had before the
  // 1.5 -> 1.25 change: lower the canvas to 1.5 and wait for the engine to see it.
  await page.evaluate(() => !!(window.__tmTestRatio && window.__tmTestRatio(1.5)))
  const base = await settled(page, 1.5)
  await page.waitForTimeout(500)
  const baseOk = base && Math.abs(base.cw - base.rw * 1.5) <= 2
  check(baseOk, `${vp} the canvas settles at a forced ratio of 1.5`, JSON.stringify(base))

  // Sample the raw canvas / ratio every frame while the step is forced.
  await page.evaluate(() => {
    window.__tmGovFrames = []
    window.__tmGovStop = false
    const tick = (ts) => {
      if (window.__tmGovStop) return
      const c = document.getElementById('canvas')
      if (c) {
        const r = c.getBoundingClientRect()
        window.__tmGovFrames.push({
          t: ts, cw: c.width, ch: c.height, rw: r.width, rh: r.height,
          dpr: (window.Module && Module.getPixelRatio) ? Module.getPixelRatio(true) : 0,
        })
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })

  // Force the next ratio on the mouseup of a real tap. The template's release handler runs
  // pointerUp first, so __tmUpAt is fresh and the canvas resize is deferred while the ratio is
  // installed: the same ordering the governor produces when it steps just after a tap.
  await page.evaluate((ratio) => {
    window.__tmGovForced = null
    const once = () => {
      window.removeEventListener('mouseup', once, true)
      const ok = !!(window.__tmTestRatio && window.__tmTestRatio(ratio))
      window.__tmGovForced = { ratio, ok, at: performance.now() }
    }
    window.addEventListener('mouseup', once, true)
  }, 1.25)
  const box = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  const from = lines.length
  await page.mouse.move(box.x + 2, box.y + 2)
  await page.mouse.down()
  // Longer than any one frame, so the template samples the release on its own frame path (not the
  // same-frame replay, which would stop propagation before our one-shot sees the mouseup).
  await page.waitForTimeout(400)
  await page.mouse.up()
  const forced = await page.evaluate(() => window.__tmGovForced)
  check(!!forced && forced.ok && forced.ratio === 1.25, `${vp} a real tap forces the governor's 1.5 -> 1.25 step`, JSON.stringify(forced))

  // Wait for the deferred resize to land and the layout to settle again.
  const final = await settled(page, 1.25, 8000)
  await page.waitForTimeout(400)
  await page.evaluate(() => { window.__tmGovStop = true })
  const frames = await page.evaluate(() => window.__tmGovFrames)
  const slice = lines.slice(from)
  // Home is laid out from S.css_w. At a fixed viewport its x must be the same before and after the
  // forced step; a wrong CSS width is the 290 -> 368 -> 290 trace. Keep the last rect before the
  // tap as the baseline, so the check does not depend on whether a correct frame logs at all.
  const baseline = lines.slice(0, from).map((l) => HOME_RE.exec(l.text)).filter(Boolean).pop()
  const homes = (baseline ? [baseline] : []).concat(slice.map((l) => HOME_RE.exec(l.text)).filter(Boolean))
  const huds = slice.map((l) => HUD_RE.exec(l.text)).filter(Boolean)
  const f0 = forced ? forced.at : 0
  const after = frames.filter((f) => f.t >= f0)
  const leadFrame = after.find((f) => Math.abs(f.dpr - 1.25) < 0.01)
  const resizedFrame = leadFrame && after.find((f) => f.t >= leadFrame.t && Math.abs(f.cw / f.rw - 1.25) < 0.01)
  const leadMs = leadFrame && resizedFrame ? Math.max(0, resizedFrame.t - leadFrame.t) : 0
  check(leadMs > 25, `${vp} the ratio leads the canvas resize past stable_css's 25 ms window (${leadMs.toFixed(0)} ms)`,
    `forcedAt=${f0.toFixed(0)} ratioAt=${leadFrame ? leadFrame.t.toFixed(0) : 'none'} resizedAt=${resizedFrame ? resizedFrame.t.toFixed(0) : 'none'}`)

  // Home is laid out from S.css_w; during the step it must not move at all.
  const wantHome = box.w - homeCssW(phone)
  const homeBad = homes.filter((m) => Math.abs(num(m, 1) - wantHome) > 0.75)
  check(homes.length > 0 && homeBad.length === 0,
    `${vp} a governor step never moves Home's CSS rect (expected x ${wantHome.toFixed(1)})`,
    `x=${homes.map((m) => num(m, 1).toFixed(1)).join(' -> ')}`)

  // The HUD reports S.css (= effective ratio / fit). The CSS width implied by that scale must still
  // be the canvas element's CSS width once the canvas takes up the new backing; a stale CSS width
  // divided into the new backing shows up here as a smaller effective ratio.
  const hudBad = huds.filter((m) => {
    const w = num(m, 1), h = num(m, 2), css = num(m, 6)
    const k = Math.min(w / 390, h / 844)
    const implied = css > 0 ? w / (css * k) : 0
    return Math.abs(implied - box.w) > 0.75
  })
  check(huds.length > 0 && hudBad.length === 0,
    `${vp} Screen.live()'s CSS scale still implies the canvas's CSS width after the resize`,
    hudBad.map((m) => {
      const w = num(m, 1), h = num(m, 2), css = num(m, 6)
      const implied = w / (css * Math.min(w / 390, h / 844))
      return `implied css_w=${implied.toFixed(1)} wanted=${box.w.toFixed(1)} (w=${w} css=${css.toFixed(6)})`
    }).join(' | '))

  const finalOk = final && Math.abs(final.cw - final.rw * 1.25) <= 2
  check(finalOk, `${vp} the canvas reaches the forced 1.25 ratio`, JSON.stringify(final))
  const lastHome = homes.length ? num(homes[homes.length - 1], 1) : NaN
  check(Math.abs(lastHome - wantHome) <= 0.75, `${vp} the final Home rect is back at the canvas's CSS width`,
    `home=${lastHome.toFixed(1)} want=${wantHome.toFixed(1)}`)

  // One line of evidence for the report: the Home x values the GUI logged, and the raw lead.
  console.log(`TRACE ${vp} forced 1.5->1.25 lead=${leadMs.toFixed(0)}ms homeX=${homes.map((m) => num(m, 1).toFixed(1)).join('->') || 'none'} css=${huds.map((m) => num(m, 6).toFixed(6)).join(',') || 'none'}`)
  await page.screenshot({ path: `${out}/after-${vp}.png` })
  await ctx.close()
}

await browser.close()
server.close()
console.log(failures.length ? `${failures.length} FAILED of ${checks}` : `${checks} checks passed; screenshots in ${out}`)
process.exit(failures.length || fatal ? 1 : 0)
