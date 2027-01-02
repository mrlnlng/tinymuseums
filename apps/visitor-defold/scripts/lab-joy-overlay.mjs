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
import { charX, check as checkResult, drag, last, makePage, shot, startJoyServer, state, waitJoy } from './lib/joy-lab.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const root = process.argv[2] ?? join(app, 'dist/html5-joy-overlay/TinyMuseums')
const outRoot = process.argv[3] ?? join(app, 'out/joy-overlay')
mkdirSync(outRoot, { recursive: true })

const SIZES = [
  { label: 'ipad-1024x1366', w: 1024, h: 1366, dpr: 2, touch: true, tablet: true, insets: '0,0,0,20' },
  { label: 'ipad-1366x1024', w: 1366, h: 1024, dpr: 2, touch: true, tablet: true, insets: '0,0,0,20' },
  { label: 'phone-390x844', w: 390, h: 844, dpr: 3, touch: true, phone: true, insets: '0,0,47,21' },
  { label: 'phone-844x390', w: 844, h: 390, dpr: 3, touch: true, phone: true, insets: '47,47,0,21' },
  { label: 'phone-narrow-gutter', w: 740, h: 390, dpr: 3, touch: true, phone: true, insets: '0,90,0,21', narrowGutter: true },
  { label: 'desktop-1366x768', w: 1366, h: 768, dpr: 1, touch: false },
]
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null

const { server, base } = await startJoyServer(app, root)
const rows = []
const check = checkResult.bind(null, rows)

function overlap(a, b, pad = 0) {
  return a.x + a.w + pad > b.x && a.x - pad < b.x + b.w && a.y + a.h + pad > b.y && a.y - pad < b.y + b.h
}

async function runSize(browser, size) {
  const dir = join(outRoot, size.label)
  mkdirSync(dir, { recursive: true })
  let P
  try {
    P = await makePage(browser, size, base, true)
    const wantJoy = !!size.tablet || !!(size.phone && size.w > size.h)
    const s0 = await waitJoy(P, wantJoy, wantJoy ? 10000 : 3000)
    await shot(P, dir, 'hall-rest')
    const label = size.label + ':'
    check(label + 'coarse pointer', s0.pointerCoarse === size.touch, { coarse: s0.pointerCoarse, want: size.touch })
    check(label + 'joystick visibility', s0.joyOn === wantJoy, { joyOn: s0.joyOn, want: wantJoy, overlay: s0.overlay })
    if (size.tablet) {
      check(label + 'overlay mode', s0.overlay === true, { overlayInfo: s0.overlayInfo })
      check(label + 'rest opacity 45-55%', s0.opacity >= 0.45 && s0.opacity <= 0.55, { opacity: s0.opacity })
      check(label + '120-160 CSS px base', s0.base.w >= 120 && s0.base.w <= 160, { size: s0.base.w })
      check(label + 'inside game bottom-right', s0.base.x >= s0.app.x && s0.base.right <= s0.app.right &&
        s0.base.y >= s0.app.y && s0.base.bottom <= s0.app.bottom &&
        s0.base.right > s0.app.x + s0.app.w * 0.6 && s0.base.bottom > s0.app.y + s0.app.h * 0.6,
        { base: s0.base, app: s0.app })
      check(label + 'clear of chat DOM', !s0.chatStripOn || !overlap(s0.base, s0.chatStrip, 2), { base: s0.base, strip: s0.chatStrip })
      const chatShown = last(P.lines, /TM_CHAT button (hidden|shown)/)
      const chatRect = last(P.lines, /TM_CHAT rect button ([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)/)
      check(label + 'clear of in-scene chat', !chatShown || chatShown[1] === 'hidden' || !overlap(s0.base, s0.synthChat, 2),
        { chatButton: chatShown ? chatShown[1] : 'unknown', chatRect: chatRect ? chatRect.slice(1).map(Number) : null,
          base: s0.base, synthChat: s0.synthChat, avoided: s0.overlayInfo && s0.overlayInfo.avoided })
      // Touch it: fully opaque, and the drag moves the character.
      const cdp = await P.ctx.newCDPSession(P.page)
      const a0 = await charX(P)
      const d = await drag(P, cdp, 0.75, { holdMs: 1100, shotPath: join(dir, 'hall-touched.png'), waitForStick: true })
      console.log(`SHOT ${size.label} hall-touched ${size.w}x${size.h}`)
      check(label + 'opaque while touched', d.held.opacity >= 0.95, { opacity: d.held.opacity, active: d.held.active })
      const movedRight = d.x !== null && a0 !== null && d.x > a0 + 0.2
      const stopped = d.xUp !== null && d.xSettle !== null && Math.abs(d.xSettle - d.xUp) < 0.05
      check(label + 'touch drag moves player right', movedRight, { before: a0, during: d.x, delta: d.x !== null && a0 !== null ? +(d.x - a0).toFixed(3) : null })
      check(label + 'release stops player', stopped, { afterRelease: d.xUp, settled: d.xSettle, held: d.x })
      // Left drag proves the sign is the same as the sidebar joystick.
      const a1 = await charX(P)
      const d2 = await drag(P, cdp, -0.75, { waitForStick: true })
      const movedLeft = d2.x !== null && a1 !== null && d2.x < a1 - 0.2
      check(label + 'touch drag moves player left', movedLeft, { before: a1, during: d2.x, delta: d2.x !== null && a1 !== null ? +(d2.x - a1).toFixed(3) : null })
    } else if (size.phone && size.w > size.h) {
      check(label + 'joystick leaves the bottom-right of the scene clear',
        s0.overlay === false && s0.joyOn === true && s0.base.w >= 44 &&
        (s0.base.x >= s0.app.right || (s0.base.right < s0.app.x + s0.app.w / 2 && s0.zone.w === 0)),
        { base: s0.base, zone: s0.zone, app: s0.app })
      const rightTarget = await P.page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, {
        x: s0.app.right - 24, y: s0.app.bottom - 24,
      })
      check(label + 'bottom-right tap hits the game or toolbar', !!rightTarget && !rightTarget.startsWith('tm-joy'), { rightTarget })
      if (size.narrowGutter) {
        check(label + 'narrow gutter uses the left-hand fallback', s0.base.right < s0.app.x + s0.app.w / 2, { base: s0.base, app: s0.app })
        await P.page.waitForFunction(() => {
          const base = document.getElementById('tm-joy-base')
          const r = base.getBoundingClientRect()
          return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#tm-joy-base')
        }, null, { timeout: 5000 })
        const cdp = await P.ctx.newCDPSession(P.page)
        const dragResult = await drag(P, cdp, 0.8, { waitForStick: true })
        check(label + 'fallback still steers the character', dragResult.held.active && dragResult.held.joystick.x > 0.5,
          { joystick: dragResult.held.joystick })
      }
    } else {
      check(label + 'no joystick', s0.joyOn === false && s0.overlay === false, { joyOn: s0.joyOn, overlay: s0.overlay })
    }
    const sEnd = await state(P)
    rows.push({ size: size.label, final: sEnd })
    writeFile(join(outRoot, 'report.json'), JSON.stringify(rows, null, 2), 'utf8')
    console.log(`SIZE ${size.label} done`)
  } catch (e) {
    console.log(`SIZE ${size.label} FAIL ${String(e && e.message || e)}`)
    if (P) console.log('  tail: ' + P.lines.slice(-12).join(' | '))
    rows.push({ size: size.label, error: String(e && e.message || e) })
    writeFile(join(outRoot, 'report.json'), JSON.stringify(rows, null, 2), 'utf8')
  } finally { if (P) await P.ctx.close() }
}

const browser = await chromium.launch()
try {
  for (const size of SIZES.filter((s) => !ONLY || ONLY.includes(s.label))) await runSize(browser, size)
} finally { await browser.close(); server.close() }
const failed = rows.filter((r) => r.pass === false)
console.log(`SUMMARY ${rows.filter((r) => r.pass === true).length} passed, ${failed.length} failed`)
if (failed.length) { console.log(JSON.stringify(failed, null, 2)); process.exit(1) }
