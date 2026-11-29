// Reference screenshot of the web hall's guest board with its pinned notes at 390x844 DPR 3, the notes
// served from scripts/fixture-hall.mjs guestNotes() (read-only against the dev server).
// Usage: node scripts/guestboard-web-ref.mjs [out-dir]
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { guestNotes } from './fixture-hall.mjs'

const out = process.argv[2] ?? 'out/guestboard-web'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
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
await browser.close()
