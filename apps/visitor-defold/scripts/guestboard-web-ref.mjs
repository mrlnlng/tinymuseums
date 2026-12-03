// Reference screenshots of the web hall's guest board with its pinned notes, and the visitor on the beanbag, at 390x844 DPR 3, the notes
// served from scripts/fixture-hall.mjs guestNotes() (read-only against the dev server).
// Usage: node scripts/guestboard-web-ref.mjs [out-dir]
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { guestNotes } from './fixture-hall.mjs'

const out = process.argv[2] ?? 'out/guestboard-web'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.route('**/api/guestboard*', (route) => route.fulfill({ json: guestNotes() }))
await page.goto(process.env.URL ?? 'http://localhost:3000/museum', { waitUntil: 'load' })
await page.waitForTimeout(9000)
const layer = () => page.evaluate(() => {
  const e = document.querySelector('.hall-guestboard-notes')
  const r = e.getBoundingClientRect()
  return { opacity: getComputedStyle(e).opacity, x: r.x, y: r.y, w: r.width, h: r.height }
})
for (let i = 0; i < 400; i++) {
  const l = await layer()
  if (l.opacity === '1' && l.x + l.w / 2 < 215) break
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(l.opacity === '1' ? 120 : 600); await page.keyboard.up('ArrowRight')
}
await page.waitForTimeout(2500)
console.log(JSON.stringify(await layer()))
console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.hall-guestboard-notes .sticky-note')].slice(0, 2).map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] }))))
await page.screenshot({ path: `${out}/board-pins.png` })
// The beanbag (config.ts guestBoard.sitArea, beanbag uv): a click there, then the visitor seated.
{
  const l = await layer()
  const ppu = l.w / 3.0, cx = l.x + l.w / 2, cy = l.y + l.h / 2
  const h = 2.47, w = h * 1349 / 760
  const wx = 0.072 - w / 2 + 0.22 * w, wy = 0.893 - h / 2 + 0.3 * h
  await page.mouse.click(cx + wx * ppu, cy - (wy - 1.93) * ppu)
  await page.waitForTimeout(3500)
  await page.screenshot({ path: `${out}/beanbag-seated.png` })
}
await browser.close()
