// Overlay joystick round: a coarse-pointer tablet/iPad (portrait 1024x1366 and landscape 1366x1024)
// gets the same analog joystick overlaid in the game's bottom-right; phones (390x844 upright and
// 844x390 sideways) keep their current behaviour and a 1366x768 desktop never shows it.
// Checks:
//   - overlay visible only on the two tablet sizes, 50% at rest, 100% while a thumb is down;
//   - the base is inside the game rect, clear of the in-scene chat toggle / DOM chat strip;
//   - a scripted CDP touch drag moves the hall character right, and release stops it;
//   - 390x844 shows no joystick, 844x390 still uses the sidebar joystick, 1366x768 shows none.
// Screenshots: out/joy-overlay/<size>/<scene>.png and report.json.
//
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-joy-overlay.mjs \
//     dist/html5-joy-overlay/TinyMuseums
import { writeFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import {
  check as checkResult, drag, joyGeom, makePage, shot, sleep, startJoyServer, state, touchPoint, waitFor, waitJoy,
} from './lib/joy-lab.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-joy-overlay/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/joy-pond')
mkdirSync(outRoot, { recursive: true })

const SIZES = [
  { label: 'ipad-1024x1366', w: 1024, h: 1366, dpr: 2, touch: true, tablet: true, insets: '0,0,0,20' },
  { label: 'ipad-1366x1024', w: 1366, h: 1024, dpr: 2, touch: true, tablet: true, insets: '0,0,0,20' },
  { label: 'phone-390x844', w: 390, h: 844, dpr: 3, touch: true, phone: true, insets: '0,0,47,21' },
  { label: 'phone-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null

const { server, base } = await startJoyServer(app, root)
const rows = []
const check = checkResult.bind(null, rows)

// lab-joy-pond: the joystick's vertical axis walks the pond's depth (up = further back).
async function depth(P) {
  const hit = P.lines.filter((l) => l.startsWith('TM_POND at ')).pop()
  const m = hit && hit.match(/^TM_POND at (-?[\d.]+) (-?[\d.]+)/)
  return m ? { x: +m[1], d: +m[2] } : null
}
async function vdrag(P, cdp, fy, holdMs = 1600) {
  const g = await joyGeom(P)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(g.cx, g.cy)] })
  await sleep(60)
  for (let i = 1; i <= 7; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchPoint(g.cx, g.cy + g.travel * fy * (i / 7))] })
    await sleep(30)
  }
  await sleep(holdMs)
  const held = await state(P)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(2200) // TM_POND at is probed once a second
  return held
}
async function runSize(browser, size) {
  const dir = join(outRoot, size.label)
  mkdirSync(dir, { recursive: true })
  let P
  try {
    P = await makePage(browser, size, base)
    await P.page.evaluate(() => { window.__tmRoom = 'pond' })
    if (!await waitFor(P, /TM_POND loaded/, 40000)) throw new Error('pond did not load')
    await sleep(2500)
    await waitJoy(P, true, 10000)
    const cdp = await P.ctx.newCDPSession(P.page)
    const label = size.label + ':'
    // Off the gate first: the bank there is shallow, so walk right onto the open bank.
    await drag(P, cdp, 1, { holdMs: 2600 })
    await sleep(1300)
    const d0 = await depth(P)
    const up = await vdrag(P, cdp, -1)
    const d1 = await depth(P)
    await shot(P, dir, 'pond-up')
    const down = await vdrag(P, cdp, 1)
    const d2 = await depth(P)
    console.log('DOWN joystick', JSON.stringify(down.joystick), 'walkable', down.walkable)
    console.log('POND LINES', P.lines.filter((l) => /^TM_POND (at|walk|arrive|path)|TM_PANEL|TM_FISH/.test(l)).slice(-12).join(' | '))
    check(label + 'joystick y published', up.joystick && up.joystick.y < -0.5, up.joystick)
    check(label + 'push up walks further back', d0 && d1 && d1.d > d0.d + 0.05, { d0, d1 })
    check(label + 'push down walks forward', d1 && d2 && d2.d < d1.d - 0.05, { d1, d2 })
    check(label + 'straight up/down barely moves x', d0 && d1 && Math.abs(d1.x - d0.x) < 0.3, { d0, d1 })
    writeFile(join(outRoot, 'report.json'), JSON.stringify(rows, null, 2), 'utf8')
    console.log(`SIZE ${size.label} done`)
  } catch (e) {
    console.log(`SIZE ${size.label} FAIL ${String(e && e.message || e)}`)
    if (P) console.log('  tail: ' + P.lines.slice(-12).join(' | '))
    rows.push({ size: size.label, error: String(e && e.message || e), pass: false })
  } finally { if (P) await P.ctx.close() }
}

const browser = await chromium.launch()
try {
  for (const size of SIZES.filter((s) => !ONLY || ONLY.includes(s.label))) await runSize(browser, size)
} finally { await browser.close(); server.close() }
const failed = rows.filter((r) => r.pass === false)
console.log(`SUMMARY ${rows.filter((r) => r.pass === true).length} passed, ${failed.length} failed`)
if (failed.length) { console.log(JSON.stringify(failed, null, 2)); process.exit(1) }
