// The first-visit art, from the dev server's pages and the asset manifest. Needs http://localhost:3000.
// - The hall's opening curtain (HallSkeleton): its two drapes (.hall-skeleton-drape, globals.css), each with
//   the 26 px hem that hangs past its inner edge at 390 px wide, at 1.5x (main/gui/curtain.atlas).
// - The landing page at 390x844 DPR 2 once its entrance has played: the stage, portraits, props, plaque,
//   title and tagline as one picture. The buttons, the Log in link, the otter and the glints (LandingFx)
//   are drawn live by main/landing/landing.gui_script, so they are hidden here.
// - The otter's walk (landing/otter-walk, 8 frames) and the bunny that peeks (landing/peek-bunny), halved.
// Run from anywhere: node apps/visitor-defold/tools/export-firstvisit.mjs
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const curtain = join(app, 'assets/firstvisit')
const landing = join(app, 'assets/landing')
mkdirSync(curtain, { recursive: true })
mkdirSync(landing, { recursive: true })
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = (name) => join(repo, 'apps/web/public/immutable', manifest.images[name].x2.src)

const browser = await chromium.launch()
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

// The landing page, settled (its last entrance animation ends at 2.1 s).
{
  const page = await browser.newPage({ ...phone, deviceScaleFactor: 2 })
  await page.goto('http://localhost:3000/', { waitUntil: 'load' })
  await page.addStyleTag({ content: '.landing-button,.landing-login,.landing-walker,.landing-fx,.screen-chrome,.chat-dock,nextjs-portal{visibility:hidden!important}' })
  await page.waitForTimeout(3000)
  await page.screenshot({ path: join(landing, 'scene.png') })
  await page.close()
}

// The curtain's two halves on a transparent page.
{
  const page = await browser.newPage({ ...phone, deviceScaleFactor: 3 })
  await page.goto('http://localhost:3000/', { waitUntil: 'load' })
  await page.evaluate(() => {
    for (const el of document.body.children) el.style.display = 'none'
    document.documentElement.style.background = document.body.style.background = 'transparent'
    document.body.insertAdjacentHTML('beforeend', '<div id="tm-skeleton" style="position:fixed;inset:0;z-index:99999"><div class="hall-skeleton"><div class="hall-skeleton-drape is-left"></div><div class="hall-skeleton-drape is-right"></div></div></div>')
  })
  await page.waitForTimeout(100)
  for (const [side, x] of [['left', 0], ['right', 390 - 223]]) {
    await page.evaluate((side) => { for (const el of document.querySelectorAll('#tm-skeleton .hall-skeleton-drape')) el.style.visibility = el.classList.contains('is-' + side) ? 'visible' : 'hidden' }, side)
    const shot = await page.screenshot({ clip: { x, y: 0, width: 223, height: 844 }, omitBackground: true })
    await sharp(shot).resize(335, 1266).png().toFile(join(curtain, `drape-${side}.png`))
  }
  await page.close()
}
await browser.close()

// The otter's walk sheet, 8 frames of 640x718 side by side, and the bunny's peek, at half size.
const walk = immutable('landing/otter-walk')
for (let i = 0; i < 8; i++) {
  await sharp(walk).extract({ left: i * 640, top: 0, width: 640, height: 718 }).resize(320, 359).png().toFile(join(landing, `otter-${i + 1}.png`))
}
await sharp(immutable('landing/peek-bunny')).resize(320, 359).png().toFile(join(landing, 'peek-bunny.png'))
// .landing-button's flat pills at 2x: 43u x 11.5u, a 1.05u edge, round ends (u = 3.9 at 390 px wide).
const pill = (fill, edge) => `<svg xmlns="http://www.w3.org/2000/svg" width="336" height="90">
  <rect x="4.1" y="4.1" width="327.8" height="81.8" rx="40.9" fill="${fill}" stroke="${edge}" stroke-width="8.2"/>
</svg>`
await sharp(Buffer.from(pill('#ffc4ed', '#e67899'))).png().toFile(join(landing, 'button-start.png'))
await sharp(Buffer.from(pill('#fae3c0', '#ebb375'))).png().toFile(join(landing, 'button-create.png'))
console.log('wrote assets/firstvisit/drape-{left,right}.png, assets/landing/{scene,otter-1..8,peek-bunny,button-start,button-create}.png')
