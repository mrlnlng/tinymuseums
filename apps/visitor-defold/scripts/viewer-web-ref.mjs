// Reference screenshots of the web's Walkthrough at 390x844 DPR 3, for the pairs beside the Defold
// viewer. Read-only against the dev server: node scripts/viewer-web-ref.mjs [out-dir]
// Defaults: walk right 2.4 s, tap the first gallery painting at (230, 260). Override with WALK_MS,
// TAP_X, TAP_Y, URL. The artist wall is held back once for the loading line.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const out = process.argv[2] ?? 'out/w3'
for (const part of ['02-slide', '04-shadows', '05-loading']) mkdirSync(`${out}/${part}`, { recursive: true })
const W = 390, H = 844
const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })
let held = false
await page.route('**/api/artists/*/pieces', async (route) => {
  if (!held) { held = true; await new Promise((r) => setTimeout(r, 5000)) }
  await route.continue()
})
await page.goto(process.env.URL ?? 'http://localhost:3000/museum', { waitUntil: 'load' })
await page.waitForTimeout(10000)
await page.keyboard.down('ArrowRight')
await page.waitForTimeout(Number(process.env.WALK_MS ?? 2400))
await page.keyboard.up('ArrowRight')
await page.waitForTimeout(800)
await page.mouse.click(Number(process.env.TAP_X ?? 230), Number(process.env.TAP_Y ?? 260))
await page.waitForTimeout(800)
const loading = await page.evaluate(() => {
  const el = document.querySelector('.wt-loading')
  if (!el) return null
  const r = el.getBoundingClientRect(), s = getComputedStyle(el)
  return { x: r.x, y: r.y, w: r.width, h: r.height, font: s.fontFamily, size: s.fontSize, color: s.color,
    opacity: s.opacity, text: el.textContent, nodes: [...document.querySelectorAll('.wt > *')].map((e) => e.className || e.tagName) }
})
console.log('loading', JSON.stringify(loading))
await page.screenshot({ path: `${out}/05-loading/web-loading.png` })
await page.waitForTimeout(5000)
await page.screenshot({ path: `${out}/04-shadows/web-portrait.png` })
const boxes = await page.evaluate(() => {
  const pick = (sel) => { const e = document.querySelector(sel); if (!e) return null
    const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  return { title: pick('.wt-title'), frame: pick('.wt-frame'), plaque: pick('.wt-plaque'), column: pick('.wt-column') }
})
console.log('boxes', JSON.stringify(boxes))
const next = await page.evaluate(() => {
  const e = document.querySelector('.wt-nav.next'); const r = e.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
await page.mouse.click(next.x, next.y)
await page.waitForTimeout(120)
await page.screenshot({ path: `${out}/02-slide/web-slide.png` })
await page.waitForTimeout(900)
await page.screenshot({ path: `${out}/02-slide/web-next.png` })
console.log('title after next', await page.evaluate(() => document.querySelector('.wt-title')?.textContent))
await browser.close()
