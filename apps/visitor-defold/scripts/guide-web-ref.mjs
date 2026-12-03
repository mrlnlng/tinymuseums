// Reference screenshots of the web's guided door and GuideTalk at 390x844 DPR 3 (read-only against the dev
// server; the pond door is given Percy as its guide through a routed /api/bootstrap).
// Usage: node scripts/guide-web-ref.mjs [out-dir]
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const out = process.argv[2] ?? 'out/guide-web'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.route('**/api/bootstrap*', async (route) => {
  const r = await route.fetch()
  const body = await r.json()
  body.doors = body.doors.map((d) => (d.to === 'pond' ? { ...d, label: 'The pond', guide: { npc: 'percy', lines: ['The pond is just through here.', 'Mind the frogs!'] } } : d))
  await route.fulfill({ response: r, json: body })
})
await page.goto(process.env.URL ?? 'http://localhost:3000/museum', { waitUntil: 'load' })
await page.waitForTimeout(9000)
for (let i = 0; i < 40 && !(await page.locator('.door-guide-hint').isVisible().catch(() => false)); i++) {
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(250); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(250)
}
await page.waitForTimeout(1500)
await page.screenshot({ path: `${out}/guide-door.png` })
await page.locator('.door-guide').click({ force: true })
await page.waitForTimeout(800)
await page.screenshot({ path: `${out}/guide-talk-1.png` })
const box = async (sel) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10) })
console.log('card', await box('.guide-talk-card'), 'face', await box('.guide-talk-face'), 'line', await box('.guide-talk-line'), 'button', await box('.guide-talk-button'))
await page.locator('.guide-talk-button').click(); await page.waitForTimeout(400)
await page.locator('.guide-talk-button').click(); await page.waitForTimeout(800)
await page.screenshot({ path: `${out}/guide-talk-last.png` })
console.log('card', await box('.guide-talk-card'), 'face', await box('.guide-talk-face'), 'later', await box('.guide-talk-button.is-quiet'), 'go', await box('.guide-talk-button:not(.is-quiet)'))
await browser.close()
