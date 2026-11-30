// The first-visit art: the landing stage as the web draws it at 390x844 DPR 3, the HallSkeleton's two
// drapes (CSS backgrounds), and the plaque and peeking characters from the asset manifest. Sources are
// recorded here. Run from anywhere: node apps/visitor-defold/tools/export-firstvisit.mjs
import { mkdirSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const out = join(app, 'assets/firstvisit')
mkdirSync(out, { recursive: true })
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = (name) => join(repo, 'apps/web/public/immutable', manifest.images[name].x2.src)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
await page.goto('http://localhost:3000/', { waitUntil: 'load' })
await page.waitForTimeout(1400)
// The stage alone: the body's plaque and buttons are drawn live in the game.
await page.evaluate(() => {
  for (const sel of ['.landing-body', '.landing-fx', '.landing-vignette', '.landing-iris']) {
    const el = document.querySelector(sel)
    if (el) el.style.display = 'none'
  }
})
await page.waitForTimeout(150)
await page.locator('.landing-scene').screenshot({ path: join(out, 'landing-scene.png') })
// The opening curtain's two halves (.hall-skeleton-drape, globals.css), each with the 26 px hem that hangs
// past its inner edge at this width, on a transparent page.
await page.evaluate(() => {
  for (const el of document.body.children) el.style.display = 'none'
  document.documentElement.style.background = document.body.style.background = 'transparent'
  document.body.insertAdjacentHTML('beforeend', '<div id="tm-skeleton" style="position:fixed;inset:0;z-index:99999"><div class="hall-skeleton"><div class="hall-skeleton-drape is-left"></div><div class="hall-skeleton-drape is-right"></div></div></div>')
})
await page.waitForTimeout(100)
const drape = async (side, x) => {
  await page.evaluate((side) => { for (const el of document.querySelectorAll('#tm-skeleton .hall-skeleton-drape')) el.style.visibility = el.classList.contains(side) ? 'visible' : 'hidden' }, side)
  await page.screenshot({ path: join(out, `drape-${side.slice(3)}.png`), clip: { x, y: 0, width: 223, height: 844 }, omitBackground: true })
}
await drape('is-left', 0)
await drape('is-right', 390 - 223)
// Halved (1.5x): the pair then fits a 1024x2048 page (main/gui/curtain.atlas); soft folds lose nothing.
for (const side of ['left', 'right']) {
  const file = join(out, `drape-${side}.png`)
  const buf = await sharp(file).resize(335, 1266).png().toBuffer()
  await sharp(buf).toFile(file)
}
await browser.close()

await sharp(join(repo, 'apps/web/public/immutable', manifest.images.plaque.x2.src)).png().toFile(join(out, 'plaque.png'))
// The landing's two pill buttons (globals.css .landing-button at 390x844), 3x: fill, edge, 999 px corners.
const pill = (fill, edge) => `<svg xmlns="http://www.w3.org/2000/svg" width="504" height="135">
  <rect x="6.15" y="6.15" width="491.7" height="122.7" rx="61.35" fill="${fill}" stroke="${edge}" stroke-width="12.3"/>
</svg>`
await sharp(Buffer.from(pill('#ffc4ed', '#e67899'))).png().toFile(join(out, 'button-start.png'))
await sharp(Buffer.from(pill('#fae3c0', '#ebb375'))).png().toFile(join(out, 'button-create.png'))
for (const name of ['peek-bunny', 'peek-cat', 'peek-bruce']) {
  await sharp(immutable('landing/' + name)).png().toFile(join(out, name + '.png'))
}
console.log('wrote assets/firstvisit/{landing-scene,drape-left,drape-right,plaque,peek-*}.png')
