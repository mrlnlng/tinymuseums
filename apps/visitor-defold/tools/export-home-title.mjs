// assets/sheets/home-title.png: the guest Home page's script heading as the web draws it (HomeSignIn.tsx,
// museum.css .personal-home-title) at 26 px, 3x, with 10 CSS px above and below the line box. The padding
// keeps Beth Ellen's ascenders (the 'y' of "your") and descenders inside the capture; tools/export-sheets.mjs
// draws the other sheet art. Run while the web app is up: node tools/export-home-title.mjs
import { chromium } from 'playwright'
import sharp from 'sharp'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(fileURLToPath(import.meta.url), '..', '..')
const WEB = process.env.TM_WEB ?? 'http://localhost:3000'
const PAD = 10

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.goto(WEB + '/museum/home', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(1500)
const box = await page.evaluate(() => {
  const t = document.querySelector('.personal-home-title')
  if (!t) throw new Error('no .personal-home-title: is /museum/home signed out?')
  const r = t.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
await page.evaluate(() => {
  const s = document.createElement('style')
  s.textContent = 'html,body{background:transparent!important}.personal-home{background:transparent!important}' +
    '.personal-home-card{background:transparent!important;border:0!important;box-shadow:none!important}' +
    '.personal-home-kicker,.personal-home-copy,.personal-home-actions{visibility:hidden!important}' +
    'nextjs-portal{display:none!important}'
  document.head.appendChild(s)
})
// main/sheets/sheets.gui_script's TITLE_W x TITLE_BOX_H (the web's line boxes at 26 px).
const clip = { x: Math.round(box.x + box.w / 2 - 294 / 2), y: Math.floor(box.y) - PAD, width: 294, height: 57 + PAD * 2 }
const png = await page.screenshot({ clip, omitBackground: true })
await browser.close()
await sharp(png).png().toFile(join(app, 'assets/sheets/home-title.png'))
console.log(`wrote assets/sheets/home-title.png from ${JSON.stringify(box)} + ${PAD}px padding (clip ${JSON.stringify(clip)})`)
