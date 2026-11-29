// The hall's HTML labels as sprites (hall/scene/overlay.ts GiftShopSigns, FunZoneSign): the web's own
// elements, classes and fonts, rendered by the web dev server's page at 390x844 DPR 3 and sized as
// placeLabel sizes them there. Prints each label's world size for lua/hall.lua LABELS.
// Needs the web dev server (read-only). Run: node apps/visitor-defold/tools/export-hall-labels.mjs [url]
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const url = process.argv[2] ?? 'http://localhost:3000/museum'
const W = 390, H = 844
const perUnit = H / Math.max(6.4, 3.6 / (W / H)) // lua/camera.lua frustum_height

// config.ts giftShop noteText / signText / button, guestBoard signText; the fontRatio each sync() passes.
const NOTE = 'You have reached the end of the exhibit! Exit through the gift shop to grab a print of your favorite piece. Thank you for coming, see you next time!'
const LABELS = [
  { id: 'gift-shop-note', tag: 'p', cls: 'gift-shop-note', width: 2.0, ratio: 0.065, text: NOTE },
  { id: 'gift-shop-sign', tag: 'div', cls: 'gift-shop-sign', width: 1.515, ratio: 0.134, text: 'Gift shop' },
  { id: 'gift-shop-button', tag: 'a', cls: 'gift-shop-button', width: 1.327, ratio: 0.09, height: 0.31,
    html: '<img class="gift-shop-basket" src="/assets/icon-basket.svg" alt=""><span>View gift shop</span>' },
  { id: 'fun-zone-sign', tag: 'div', cls: 'fun-zone-sign', width: 1.515, ratio: 0.134, text: 'Fun zone' },
]

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
await page.goto(url, { waitUntil: 'networkidle' })
await page.evaluate(async ({ labels, perUnit }) => {
  const style = document.createElement('style')
  style.textContent = `html, body { background: transparent !important; } body * { visibility: hidden !important; }
    #tm-labels, #tm-labels * { visibility: visible !important; animation: none !important; }`
  document.head.appendChild(style)
  const host = document.createElement('div')
  host.id = 'tm-labels'
  host.style.cssText = 'position: fixed; inset: 0; z-index: 999999'
  document.body.appendChild(host)
  let y = 20
  for (const l of labels) {
    const node = document.createElement(l.tag)
    node.className = l.cls
    node.id = `tm-${l.id}`
    if (l.html) node.innerHTML = l.html
    else node.textContent = l.text
    const widthPx = l.width * perUnit
    node.style.width = `${widthPx.toFixed(1)}px`
    node.style.fontSize = `${Math.max(8, widthPx * l.ratio).toFixed(1)}px`
    if (l.height) node.style.height = `${(l.height * perUnit).toFixed(1)}px`
    node.style.transform = `translate3d(20px, ${y}px, 0)`
    host.appendChild(node)
    y += node.getBoundingClientRect().height + 24
  }
  await document.fonts.ready
  await Promise.all([...host.querySelectorAll('img')].map((img) => img.decode().catch(() => {})))
}, { labels: LABELS, perUnit })
for (const l of LABELS) {
  const node = page.locator(`#tm-${l.id}`)
  const box = await node.boundingBox()
  await node.screenshot({ path: join(app, `assets/hall/${l.id}.png`), omitBackground: true })
  console.log(`${l.id}: w ${(box.width / perUnit).toFixed(4)} h ${(box.height / perUnit).toFixed(4)} (${box.width.toFixed(1)}x${box.height.toFixed(1)} css px)`)
}
await browser.close()
