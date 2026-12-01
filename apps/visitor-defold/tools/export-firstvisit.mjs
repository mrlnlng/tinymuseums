// The first-visit art, from the dev server's pages and the asset manifest. Needs http://localhost:3000.
// - The hall's opening curtain (HallSkeleton): its two drapes (.hall-skeleton-drape, globals.css), each with
//   the 26 px hem that hangs past its inner edge at 390 px wide, at 1.5x (main/gui/curtain.atlas).
// - The landing page at 390x844 DPR 2 once its entrance has played: the stage, portraits, props, plaque,
//   title and tagline as one picture. The buttons, the Log in link, the otter and the glints (LandingFx)
//   are drawn live by main/landing/landing.gui_script, so they are hidden here.
// - The otter's walk (landing/otter-walk, 8 frames) and the bunny that peeks (landing/peek-bunny), halved.
// - The settings rows' icons and slider, the swipe hint and the upright prompt, drawn from the web's SVG
//   and CSS into assets/ui/ and their own atlas, main/gui/firstvisit.atlas.
// Run from anywhere: node apps/visitor-defold/tools/export-firstvisit.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
const SCRIPT = '#c22252'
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

// The short phone mock (375x667, --slack = 0): its own picture, so the live landing can fill the width
// instead of scaling the tall 390x844 one into a narrower column (S5).
{
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  await page.goto('http://localhost:3000/', { waitUntil: 'load' })
  await page.addStyleTag({ content: '.landing-button,.landing-login,.landing-walker,.landing-fx,.screen-chrome,.chat-dock,nextjs-portal{visibility:hidden!important}' })
  await page.waitForTimeout(3000)
  await page.screenshot({ path: join(landing, 'scene-short.png') })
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
// SettingsMenu.tsx: the entrance row's arched door, ajar, and SoundToggle.tsx's speaker.
const entrance = `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 75 75">
  <mask id="m"><rect width="75" height="75" fill="white"/><path fill="black" d="M22 60V33a15.5 15.5 0 0 1 31 0v27Z"/><path fill="white" d="M27 60V34a10.5 10.5 0 0 1 21 0v26Z"/><path fill="black" d="M27 60V31l16 4v25Z"/><circle cx="39" cy="47" r="2.2" fill="white"/></mask>
  <circle cx="37.5" cy="37.5" r="37.5" fill="${SCRIPT}" mask="url(#m)"/>
</svg>`
const speaker = (on) => `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="84" viewBox="0 0 24 24" fill="none">
  <path d="M11 4 5 9H2v6h3l6 5V4Z" fill="${SCRIPT}"/>
  <path d="${on ? 'M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14' : 'm16 9 5 6m0-6-5 6'}" fill="none" stroke="${SCRIPT}" stroke-width="1.7" stroke-linecap="round"/>
</svg>`
const knob = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="${SCRIPT}"/></svg>`
// Chrome's range track at 3x (8 px, a 1 px border), grey and pink, 9-sliced; .settings-state's pill.
const bar = (fill, edge) => `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"><rect x="1.5" y="1.5" width="45" height="21" rx="10.5" fill="${fill}" stroke="${edge}" stroke-width="3"/></svg>`
const statePill = `<svg xmlns="http://www.w3.org/2000/svg" width="51" height="51"><rect width="51" height="51" rx="25.5" fill="${SCRIPT}" fill-opacity="0.1"/></svg>`
// SwipeHint.tsx: the card (.swipe-hint: 3 px --plaque border, 1.2em = 17.6 px corners, 88% cream), and
// the hand between its two chevrons.
const hintCard = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect x="4.5" y="4.5" width="135" height="135" rx="48.3" fill="#fffaf0" fill-opacity="0.88" stroke="#f3ddba" stroke-width="9"/></svg>`
const hand = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="240" viewBox="0 0 64 80">
  <g fill="#fffaf0" stroke="#6d402e" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M24 44V12a5 5 0 0 1 10 0v23a4.5 4.5 0 0 1 9 0v2a4.5 4.5 0 0 1 9 0v21c0 9-7 16-16 16h-2c-7 0-11-3-15-8L7 53a4.5 4.5 0 0 1 6.5-6L24 55Z"/>
    <path d="M34 35v7M43 37v6" fill="none"/>
  </g>
</svg>`
const chevron = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="72" viewBox="0 0 16 24">
  <path d="M12 3 3 12l9 9" fill="none" stroke="#9a7361" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`
// ScreenChrome.tsx's sideways-phone prompt icon.
const turnPhone = `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 64 64">
  <rect x="20" y="8" width="24" height="48" rx="5" fill="none" stroke="#fff3d9" stroke-width="3"/>
  <circle cx="32" cy="50" r="2.2" fill="#fff3d9" stroke="none"/>
</svg>`
const icons = { entrance, 'speaker-on': speaker(true), 'speaker-off': speaker(false), 'slider-knob': knob, 'slider-track': bar('#efefef', '#b2b2b2'), 'slider-fill': bar(SCRIPT, '#9c4c64'), pill: statePill, 'hint-card': hintCard, 'swipe-hand': hand, 'swipe-chevron': chevron, 'screen-turn-phone': turnPhone }
for (const [name, svg] of Object.entries(icons)) await sharp(Buffer.from(svg)).png().toFile(join(app, `assets/ui/${name}.png`))
writeFileSync(join(app, 'main/gui/firstvisit.atlas'), Object.keys(icons).map((n) => `images {\n  image: "/assets/ui/${n}.png"\n}\n`).join(''))
console.log('wrote assets/firstvisit/drape-{left,right}.png, assets/landing/{scene,otter-1..8,peek-bunny,button-start,button-create}.png, assets/ui/{' + Object.keys(icons).join(',') + '}.png, main/gui/firstvisit.atlas')
