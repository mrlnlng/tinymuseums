// Measures the web's minimap at 390x844 DPR 3 and shoots it open and folded (read-only against the dev server).
// Usage: node scripts/minimap-web-ref.mjs <out-dir>
import { chromium } from 'playwright'
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.goto('http://localhost:3000/museum', { waitUntil: 'load' })
await page.waitForTimeout(9000)
await page.screenshot({ path: process.argv[2] + '/web-open.png' })
const r = await page.evaluate(() => {
  const b = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100) }
  return { root: b('.minimap'), place: b('.minimap-place'), title: b('.minimap-title'), here: b('.minimap-here'), fold: b('.minimap-fold'), win: b('.minimap-window'), you: b('.minimap-you'), here_text: document.querySelector('.minimap-here')?.textContent, layer: document.querySelector('.minimap-plan g')?.getAttribute('transform'), rects: [...document.querySelectorAll('.minimap-plan rect')].map(r => r.getAttribute('class') + ' ' + ['x','y','width','height'].map(a => r.getAttribute(a)).join(',')) }
})
console.log(JSON.stringify(r, null, 1))
await page.locator('.minimap-place').click()
await page.waitForTimeout(500)
await page.screenshot({ path: process.argv[2] + '/web-collapsed.png' })
console.log(await page.evaluate(() => { const r = document.querySelector('.minimap').getBoundingClientRect(); return [r.x, r.y, r.width, r.height] }))
await page.locator('.minimap-place').click()
await browser.close()
