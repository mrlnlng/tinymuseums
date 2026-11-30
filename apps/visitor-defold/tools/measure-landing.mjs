// The landing page's boxes at 390x844 DPR 3, from the dev server (read only). Feeds lua/landing.lua (START,
// CREATE, LOGIN, WALKER) and test/landing_test.lua. Usage: node tools/measure-landing.mjs
import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
await page.goto('http://localhost:3000/', { waitUntil: 'load' })
await page.waitForTimeout(3000) // the entrance has played (the last part ends at 2.1 s)
const sels = ['.landing-button.is-start', '.landing-button.is-create', '.landing-login', '.landing-walker']
for (const sel of sels) {
  const b = await page.locator(sel).first().evaluate((e) => {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), fs: cs.fontSize, ff: cs.fontFamily.slice(0, 20), color: cs.color, display: cs.display, opacity: cs.opacity }
  }).catch(() => null)
  console.log(sel, JSON.stringify(b))
}
await browser.close()
