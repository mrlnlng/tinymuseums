// H2-19: the house (Home) must show the guest home page within the web's 2 s, at 1920x1080,
// 375x667 and 390x844. The replay saw the hall still plain 2 s after the press at d1080.
// The press goes to the house's own measured rect (TM_HOME rect), so this lab is not a
// web-rect offset test: it answers whether the press reaches the house and whether the page
// (or the 401 that opens it) arrives in time. Real POST /api/rooms/home on the dev server,
// as the owner uses it; the web's own click is timed beside it.
// Usage: ONLY=d1080,se,ph node scripts/lab-hall-dead.mjs [bundle-dir] [out-dir]
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = resolve(process.argv[2] ?? join(app, 'dist/html5-hooks/TinyMuseums'))
const out = process.argv[3] ?? join(app, 'out/hall-dead')
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP, WEB } = await import('./verify-lib.mjs')

const SIZES = (process.env.ONLY ?? 'd1080,se,ph').split(',')
const LIMIT = Number(process.env.LIMIT ?? 2000)
let checks = 0
const failures = []
const check = (ok, what, detail = '') => {
  checks++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`)
  if (!ok) failures.push(what)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const probe = (P, re, from = 0) => { for (let i = from; i < P.lines.length; i++) { const m = re.exec(P.lines[i][1]); if (m) return m } return null }

// The gate sets TM_GPU=1 so the browser renders with the GPU; at d1080 software WebGL saturated the
// main thread and the POST's 401 callback missed the 2 s budget (TM_HOME no status), while the same
// request answered in about 2.1 s once the main thread was free. Same choice as verify-lib's open().
const b = await launch()
for (const vp of SIZES) {
  // Web: the same press on the DOM button, timed to the address changing.
  {
    const P = await open(b, 'web', vp, { settle: 9000 })
    // The dev server compiles /museum/home on its first request (about 5 s here); a production build is
    // built ahead, so that wait is the server's, not the web's press. Visit the page once, un-timed, and
    // come back with a fresh document, letting it hydrate like open()'s settle, so the control times the
    // press and not the dev server's first compile.
    await P.page.goto(WEB + '/museum/home', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {})
    await P.page.goto(WEB + '/museum', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {})
    await P.page.waitForTimeout(9000)
    const btn = await P.page.$('.chrome-button[aria-label="My room"]')
    check(Boolean(btn), `${vp} web has the house button`)
    if (btn) {
      const bb = await btn.boundingBox()
      const t0 = Date.now()
      await P.page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
      await P.page.mouse.down(); await P.page.waitForTimeout(80); await P.page.mouse.up()
      const ok = await P.page.waitForFunction(() => location.pathname === '/museum/home', null, { timeout: 5000 }).then(() => true).catch(() => false)
      check(ok, `${vp} web leaves for /museum/home on the press`, `after ${Date.now() - t0} ms`)
    }
    await P.ctx.close()
  }

  // Defold: the house's measured rect, real mouse press, the page's own request.
  const P = await open(b, 'defold', vp, { bundle, settle: 12000 })
  P.rect = await P.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x, y: r.y } })
  const home = probe(P, /^TM_HOME rect ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)/)
  check(Boolean(home), `${vp} the house reports its rect`, home ? home.slice(1).join(' ') : P.lines.slice(-5).map(([, t]) => t).join(' | '))
  if (!home) { await P.ctx.close(); continue }
  const r = { x: +home[1], y: +home[2], w: +home[3], h: +home[4] }
  const t0 = Date.now()
  const before = P.lines.length
  await P.page.mouse.move(P.rect.x + r.x + r.w / 2, P.rect.y + r.y + r.h / 2)
  await P.page.mouse.down(); await P.page.waitForTimeout(80); await P.page.mouse.up()
  let ms = null
  for (let i = 0; i < 60; i++) {
    if (probe(P, /^TM_SHEET open home/, before)) { ms = Date.now() - t0; break }
    await sleep(100)
  }
  const tapped = probe(P, /^TM_HOME tap/, before)
  const status = probe(P, /^TM_HOME (\d+)/, before)
  check(Boolean(tapped), `${vp} the press reaches the house`, P.lines.slice(before).map(([, t]) => t).slice(0, 8).join(' | '))
  check(ms !== null && ms <= LIMIT, `${vp} the guest home page opens within ${LIMIT} ms`, ms === null ? `never; TM_HOME ${status ? status[1] : 'no status'}` : `${ms} ms`)
  await P.page.screenshot({ path: join(out, `${vp}-home.png`), scale: 'css' })
  const shown = P.lines.slice(before).filter(([, t]) => /^(TM_SHEET|TM_HOME|TM_HUD)/.test(t)).map(([, t]) => t)
  console.log(`note ${vp} probes: ${shown.join(' | ') || 'none'}`)
  await P.ctx.close()
}
await b.close()
console.log(`${checks - failures.length}/${checks} passed`)
if (failures.length) { console.log('FAILED: ' + failures.join('; ')); process.exit(1) }
