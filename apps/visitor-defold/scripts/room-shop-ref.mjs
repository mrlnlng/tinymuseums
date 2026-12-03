// The web drawer's Shop and Room tabs as reference for the game's (tools/room-web.mjs), at 390x844 DPR 3:
// screenshots and the boxes of the cards, buy buttons, notes and chips as JSON.
// Usage (repo root, web dev server up): node apps/visitor-defold/scripts/room-shop-ref.mjs [out-dir]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { openRoomPage } from '../tools/room-web.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = process.argv[2] ?? join(app, 'out/room-web')
mkdirSync(out, { recursive: true })
const closet = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8')).closet

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
// The room lab's wallet: 100 stamps, a few things, the starter finishes.
const items = ['prop:mug', 'prop:plant', 'prop:chair', 'prop:round-table', 'finish:wallpaper-cream', 'room:closet']
const page = await openRoomPage(browser, { isMember: true, balance: 100, items, bait: {}, today: null })
const boxes = {}
async function measure(name) {
  boxes[name] = await page.evaluate(() => {
    const pick = (sel) => [...document.querySelectorAll(sel)].map((el) => {
      const r = el.getBoundingClientRect()
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), text: el.textContent.trim().slice(0, 40), cls: el.className }
    })
    return { chips: pick('.decor-chip'), coins: pick('.decor-chip-coins'), cards: pick('.decor-card'), art: pick('.decor-card-art'),
      names: pick('.decor-card-name'), buy: pick('.decor-buy'), labels: pick('.decor-group-label'), tries: pick('.decor-try-label'),
      empty: pick('.decor-empty'), bought: pick('.decor-bought'), news: pick('.decor-new') }
  })
}
await page.evaluate((p) => window.__mount('decorate', p), { placements: closet.placements, width: 12 })
await page.waitForTimeout(1200)
const tab = async (label) => { await page.locator('.decor-chip', { hasText: label }).first().click(); await page.waitForTimeout(500) }
await tab('Shop')
await page.locator('.decor-chips').evaluate((el) => { el.scrollLeft = 0 })
await measure('shop')
await page.screenshot({ path: join(out, 'shop.png') })
await page.locator('.decor-try').first().click()
await page.waitForTimeout(300)
await measure('shop-trying')
await page.screenshot({ path: join(out, 'shop-trying.png') })
await tab('Room')
await measure('walls')
await page.screenshot({ path: join(out, 'walls.png') })
writeFileSync(join(out, 'shop-boxes.json'), JSON.stringify(boxes, null, 1))
await browser.close()
console.log('wrote', out)
