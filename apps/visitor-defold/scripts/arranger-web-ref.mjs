// The web's hall arranger (rooms/decorate/HallArranger.tsx, opened by Museum.tsx's "Arrange hall") as
// reference for the game's (main/room/arranger.gui_script), at 390x844 DPR 3. The museum page is the dev
// server's; /api/rooms/hall and /api/rooms/paintings are answered here with scripts/fixture-arranger.json,
// and nothing is saved (the draft and publish calls are answered here too).
// Screenshots, and the boxes of the arranger's parts (getBoundingClientRect) as JSON.
// Usage (repo root, web dev server up): node apps/visitor-defold/scripts/arranger-web-ref.mjs [out-dir]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = process.argv[2] ?? join(app, 'out/arranger-web')
mkdirSync(out, { recursive: true })
const fixture = JSON.parse(readFileSync(join(app, 'scripts/fixture-arranger.json'), 'utf8'))
const ORIGIN = 'http://localhost:3000'

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
await page.route('**/api/rooms/hall', (route) => json(route, fixture.hall))
await page.route('**/api/rooms/paintings', (route) => json(route, { paintings: fixture.paintings }))
await page.route('**/api/rooms/hall/draft', (route) => json(route, { ok: true, version: 2 }))
await page.route('**/api/rooms/hall/publish', (route) => json(route, { ok: true }))
await page.goto(`${ORIGIN}/museum`)
await page.waitForSelector('.arranger-open', { timeout: 30000 })
await page.waitForTimeout(2500)
const boxes = {}
const measure = (name) => page.evaluate((name) => {
  const pick = (sel) => [...document.querySelectorAll(sel)].map((el) => {
    const r = el.getBoundingClientRect()
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), text: el.textContent.trim().slice(0, 40) }
  })
  return { open: pick('.arranger-open'), card: pick('.arranger-card'), header: pick('.sketchbook-round'), close: pick('.arranger-card button[aria-label^="Close"]'),
    columns: pick('.arranger-column'), headings: pick('.arranger-heading'), rows: pick('.arranger-row'), index: pick('.arranger-index'),
    thumbs: pick('.arranger-thumb'), names: pick('.arranger-name'), btns: pick('.arranger-btn'), status: pick('.arranger-status'),
    publish: pick('.arranger-publish'), empty: pick('.arranger-empty'), error: pick('.arranger-error') }
}, name)
boxes.hall = await measure()
await page.screenshot({ path: join(out, 'hall.png') })
await page.click('.arranger-open')
await page.waitForTimeout(2500) // the card's spring settles
boxes.open = await measure()
await page.screenshot({ path: join(out, 'open.png') })
await page.click('.arranger-row:first-child .arranger-btn:nth-child(2)')
await page.click('button.arranger-btn.button', { force: true })
await page.waitForTimeout(600)
boxes.saved = await measure()
await page.screenshot({ path: join(out, 'saved.png') })
writeFileSync(join(out, 'boxes.json'), JSON.stringify(boxes, null, 1))
console.log(JSON.stringify(boxes.open))
await browser.close()
