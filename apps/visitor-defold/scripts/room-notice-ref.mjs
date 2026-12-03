// The web's room notices as reference for the game's (main/room/decor.gui_script), at 390x844 DPR 3:
// "This room could not open" (PersonalRoom.tsx error) and a visitor's arrival plaque halfway through its
// iris (1.3 s of 2.6 s).
// Screenshots, and the boxes of their parts (getBoundingClientRect) as JSON.
// Usage (repo root, web dev server up): node apps/visitor-defold/scripts/room-notice-ref.mjs [out-dir]
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { openRoomPage } from '../tools/room-web.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = process.argv[2] ?? join(app, 'out/room-web')
mkdirSync(out, { recursive: true })

const SCENES = {
  error: '<p class="hall-error" role="alert">This room could not open. <a href="#">Back to the museum</a></p>',
  arrival: '<div class="room-arrival" style="animation-play-state:paused;animation-delay:-1.3s"><span class="room-arrival-plaque" style="animation-play-state:paused;animation-delay:-1.3s">Bramble\'s room</span></div>',
}
const PARTS = ['.hall-error', '.hall-error a', '.room-arrival-plaque']

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await openRoomPage(browser, { isMember: true, balance: 0, items: [], bait: {}, today: null }, '#3a2418')
const boxes = {}
for (const [name, html] of Object.entries(SCENES)) {
  await page.evaluate((html) => { document.getElementById('tm-ref').innerHTML = html }, html)
  await page.waitForTimeout(400)
  boxes[name] = await page.evaluate((parts) => Object.fromEntries(parts.flatMap((sel) => {
    const el = document.querySelector('#tm-ref ' + sel)
    if (!el) return []
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return [[sel, { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), font: cs.fontFamily.split(',')[0], size: cs.fontSize, line: cs.lineHeight, color: cs.color }]]
  })), PARTS)
  await page.screenshot({ path: join(out, `notice-${name}.png`) })
}
writeFileSync(join(out, 'notice-boxes.json'), JSON.stringify(boxes, null, 1))
console.log(JSON.stringify(boxes))
await browser.close()
