// Pictures of the hall's places in a test-hooks bundle, with the labs' fixture paintings:
//   node bench/hall-shots.mjs <bundle> <outdir> <WIDTHxHEIGHT> <place|room_x_up>[,...]
// A place is a key of lua/hall_plan.lua places, or a point in a room's own units: great_829_140 is the half landing. Prints the page's errors.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { serve } from '../scripts/staged-server.mjs'
import { artistPieces, bootstrap, guestNotes, hallPage, hallPlace } from '../scripts/fixture-hall.mjs'

const [bundle, out, size, places = 'entrance'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const app = fileURLToPath(new URL('..', import.meta.url)), live = mkdtempSync(join(tmpdir(), 'hall-shots-'))
cpSync(resolve(bundle), live, { recursive: true })
for (const d of ['assets/pieces', 'out/fixture-media/pieces']) if (existsSync(join(app, d))) cpSync(join(app, d), join(live, 'pieces'), { recursive: true, force: false })
const site = await serve(live)
site.api = async (path, req) => {
  if (path === '/api/bootstrap') return [200, JSON.parse(bootstrap())]
  if (path === '/api/me') return [200, { member: null }]
  if (path === '/api/guestboard') return [200, guestNotes()]
  if (path === '/api/hall') return [200, JSON.parse(hallPage(req.url))]
  const artist = path.match(/^\/api\/artists\/([^/]+)\/pieces$/)
  return artist ? [200, JSON.parse(artistPieces(artist[1]))] : [404, { error: 'off' }]
}
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const phone = Math.min(width, height) < 500
const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 })
await context.addInitScript(() => { sessionStorage.setItem('tiny-museum:peanut-welcome', '1'); localStorage.setItem('tm.account.nudge', '1') })
const page = await context.newPage(), seen = new Set()
let ready = false
page.on('console', (m) => {
  const t = m.text()
  if (/TM_READY|TM_HALL_FAIL/.test(t)) ready = true
  if (process.env.ALL || /ERROR|TM_HALL_FAIL|traceback/.test(t) && !seen.has(t)) { seen.add(t); console.log(t.trim().slice(0, 400)) }
})
mkdirSync(out, { recursive: true })
await page.goto(`${site.base}/museum?nodebug`)
for (let i = 0; i < 240 && !ready; i++) await page.waitForTimeout(250)
await page.waitForTimeout(4000)
const turn = page.getByText('Keep playing sideways')
if (phone && width > height && await turn.isVisible().catch(() => false)) { await turn.tap(); await page.waitForTimeout(1000) }
for (const place of places.split(',')) {
  await page.evaluate((p) => { window.__tmHook = 'goto:' + p }, place.includes('_') ? hallPlace(...place.split('_').map((v, i) => i ? Number(v) : v)) : place)
  await page.waitForTimeout(3500)
  await page.screenshot({ path: join(out, `${place}-${size}.png`) })
}
await browser.close()
rmSync(live, { recursive: true, force: true })
process.exit(ready ? 0 : 1)
