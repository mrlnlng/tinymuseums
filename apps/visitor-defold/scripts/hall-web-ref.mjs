// Reference screenshots of the web hall at 390x844 DPR 3, for the screenshot pairs beside the Defold hall.
// Read-only against the dev server: node scripts/hall-web-ref.mjs <out-dir> [walk-ms,walk-ms,...]
// Each walk holds the right arrow that long (0: stay), then waits and shoots web-<n>.png. Env URL overrides
// the page (default http://localhost:3000/museum); KEY=ArrowLeft walks the other way.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const out = process.argv[2] ?? 'out/hall-web'
const walks = (process.argv[3] ?? '0').split(',').map(Number)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.goto(process.env.URL ?? 'http://localhost:3000/museum', { waitUntil: 'load' })
await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 9000))
let i = 0
for (const ms of walks) {
  if (ms > 0) {
    await page.keyboard.down(process.env.KEY ?? 'ArrowRight')
    await page.waitForTimeout(ms)
    await page.keyboard.up(process.env.KEY ?? 'ArrowRight')
  }
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${out}/web-${i++}.png` })
}
await browser.close()
