// Review 8 H3: getting up from a hall perch must not show pins the outfit hides. A guest bunny sits on
// the beanbag (a real tap), then wears a plain otter (the member's outfit arriving, test hook wear:otter):
// the otter cannot sit, so it stands, and none of Marlow's apron, hat or rod (the otter rig's pins,
// shown only for Marlow's costume) may come on with it. Checked from the rig's own pin state (TM_PINS)
// at 1920x1080 (mouse), 375x667 and 390x844 (touch), on a test-hooks build against the dev server.
// Usage: node scripts/lab-perch.mjs [hooks-bundle] [out-dir]   (ONLY=d1080,ph)
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const bundle = process.argv[2] ?? app + 'dist/html5-hooks/TinyMuseums'
const out = process.argv[3] ?? app + 'out/lab-perch'
mkdirSync(out, { recursive: true })
process.env.OUT = out
const { launch, open, VP } = await import('./verify-lib.mjs')

let fatal = false
process.on('unhandledRejection', (e) => {
  if (/ECONNRESET|Request context disposed|has been closed/.test(String(e?.message ?? e))) return
  console.error(e); fatal = true
})

const SIZES = process.env.ONLY?.split(',') ?? ['d1080', 'se', 'ph']
let failed = 0, total = 0
const check = (ok, what, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok || !detail ? '' : ' — ' + detail}`); return ok }
const lines = (P) => P.lines.map(([, t]) => t)
const waitLine = async (P, re, ms = 20000, from = 0) => {
  for (const end = Date.now() + ms; Date.now() < end; await P.page.waitForTimeout(100)) {
    const m = lines(P).slice(from).map((t) => re.exec(t)).find(Boolean)
    if (m) return m
  }
  return null
}
const hook = async (P, h) => { const from = P.lines.length; await P.page.evaluate((h) => { window.__tmHook = h }, h); return from }

const b = await launch()
for (const vp of SIZES) {
  const P = await open(b, 'defold', vp, { bundle, settle: 100 })
  check(!!(await waitLine(P, /^TM_RIG ready bunny/, 60000)), `${vp} the guest is the bunny`)
  await P.page.waitForTimeout(9000) // the opening walk and the quality governor's steps
  // The beanbag loads as the camera nears it: walk (hook) until the hall reports it.
  let from, bag = null
  for (let i = 0; i < 9 && !bag; i++) {
    if (i) await P.goto(i < 8 ? i * 12 - 4 : 400)
    from = await hook(P, 'where')
    bag = await waitLine(P, /^TM_WHERE b3 ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/, 3000, from)
  }
  if (!check(!!bag, `${vp} the beanbag is in the hall`)) { await P.ctx.close(); continue }
  const [x, y, w, h] = bag.slice(1).map(Number)
  await P.goto(x)
  await P.page.waitForTimeout(1000)
  const at = { x: x - w / 2 + 0.22 * w, y: y - h / 2 + 0.3 * h }
  from = P.lines.length
  const c = P.cam, s = P.toScreen(at.x, at.y, c)
  if (VP[vp].hasTouch) await P.page.touchscreen.tap(s.x, s.y)
  else await P.tap(s.x, s.y)
  check(!!(await waitLine(P, /^TM_SIT seated/, 8000, from)), `${vp} a tap on the beanbag sits the bunny on it`)
  await P.page.waitForTimeout(600)
  from = await hook(P, 'wear:otter')
  check(!!(await waitLine(P, /^TM_RIG ready otter/, 15000, from)), `${vp} the otter's rig loads while seated`)
  check(!!(await waitLine(P, /^TM_SIT standing/, 8000, from)), `${vp} the otter stands up (it cannot sit)`)
  await P.page.waitForTimeout(1200)
  await P.shot('otter-standing')
  from = await hook(P, 'pins')
  const pins = await waitLine(P, /^TM_PINS (\S+) (\S+) perched=(\S+) shown=(\S+)/, 5000, from)
  check(!!pins && pins[1] === 'otter' && pins[3] === 'false' && pins[4] === 'none',
    `${vp} no Marlow pins show on a plain otter after the perch`, pins ? pins[0] : 'no TM_PINS')
  await P.ctx.close()
}
await b.close()
console.log(`\n${total - failed}/${total} checks passed`)
process.exit(failed || fatal ? 1 : 0)
