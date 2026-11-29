// Opens the web museum's mini-games at 390x844 (DPR 3) and records what the Defold overlays copy:
// screenshots of the computer, Color Recall and Sketch Guess, and the DOM boxes (getBoundingClientRect)
// that test/minigames_test.lua holds lua/sketchbook.lua to. Walks right to the guest board's computer
// and taps it, as a visitor would. Read-only against the dev server.
// Usage: node apps/visitor-defold/tools/measure-web-games.mjs [base-url] [out-dir]
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const BASE = process.argv[2] ?? 'http://localhost:3000'
const OUT = process.argv[3] ?? 'out/web-games'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
await page.goto(`${BASE}/museum?perf`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__tmPerf?.snapshot().view && !document.querySelector('.hall-curtain'), null, { timeout: 120000 })
await page.waitForTimeout(1500)

// The computer sits at the sit area's u 0.6-0.8, v 0.355-0.68 (scene/config.ts guestBoard.sitArea),
// 0.949 units right of the board's centre, which the sign (.fun-zone-sign) is drawn over.
const computer = async () => page.evaluate(() => {
  const sign = document.querySelector('.fun-zone-sign')
  const view = window.__tmPerf.snapshot().view
  if (!sign || !view) return null
  const r = sign.getBoundingClientRect()
  if (r.width === 0 || (r.x === 0 && r.y === 0)) return null // not placed until it is in view
  const cv = document.querySelector('canvas').getBoundingClientRect()
  const perX = (view.right - view.left) / cv.width
  const signX = view.left + (r.x + r.width / 2 - cv.x) * perX
  const sitLeft = signX + 0.072 - (2.47 * 1349 / 760) / 2
  const wx = sitLeft + 0.7 * 2.47 * 1349 / 760
  const wy = 0.893 - 2.47 / 2 + 0.5175 * 2.47
  return { x: cv.x + (wx - view.left) / perX, y: cv.y + (view.top - wy) / ((view.top - view.bottom) / cv.height) }
})
let at = null
for (let i = 0; i < 400 && !(at && at.x > 60 && at.x < 330); i++) {
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(120)
  await page.keyboard.up('ArrowRight')
  at = await computer()
}
if (!at) throw new Error('never reached the guest board')
await page.waitForTimeout(800)
at = await computer()
await page.screenshot({ path: `${OUT}/hall-computer.png` })
await page.mouse.click(at.x, at.y)
await page.waitForSelector('.gamedesktop', { timeout: 10000 })
await page.waitForTimeout(700)

const boxes = {}
const measure = async (name, selectors) => {
  boxes[name] = await page.evaluate((sel) => {
    const out = {}
    for (const [key, s] of Object.entries(sel)) {
      out[key] = [...document.querySelectorAll(s)].map((e) => {
        const r = e.getBoundingClientRect()
        return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10)
      })
    }
    return out
  }, selectors)
  await page.screenshot({ path: `${OUT}/${name}.png` })
}
const frame = { card: '.sketchbook', header: '.sketchbook-header', close: '.sketchbook-close', round: '.sketchbook-round' }
await measure('desktop', { ...frame, greeting: '.gamedesktop-greeting', app: '.gamedesktop-app', icon: '.gamedesktop-icon',
  name: '.gamedesktop-app-name', blurb: '.gamedesktop-app-blurb', hint: '.gamedesktop-hint' })

await page.click('.gamedesktop-app:nth-child(2)', { force: true })
await page.waitForSelector('.colorrecall-intro')
await page.waitForTimeout(700)
await measure('color-intro', { ...frame, logo: '.colorrecall-logo', title: '.sketchbook-title', note: '.sketchbook-note',
  best: '.colorrecall-best', start: '.colorrecall-intro .button' })
await page.click('.colorrecall-intro .button', { force: true })
await page.waitForSelector('.colorrecall-panel')
await page.waitForTimeout(150)
await measure('color-show', { ...frame, streak: '.colorrecall-streak', panel: '.colorrecall-panel', prompt: '.sketchbook-prompt' })
await page.waitForSelector('.colorrecall-grid', { timeout: 5000 })
await page.waitForTimeout(100)
await measure('color-pick', { ...frame, streak: '.colorrecall-streak', prompt: '.sketchbook-prompt', swatch: '.colorrecall-swatch' })
// A wrong pick ends the run: any swatch but the answer (the verdict names it afterwards).
await page.click('.colorrecall-swatch:nth-child(1)', { force: true })
await page.waitForTimeout(700)
if (await page.$('.colorrecall-result') === null) {
  await page.waitForSelector('.colorrecall-grid:not(.is-over) .colorrecall-swatch:not(:disabled)', { timeout: 5000 })
  await page.click('.colorrecall-swatch:nth-child(2)', { force: true })
  await page.waitForTimeout(700)
}
await measure('color-over', { ...frame, streak: '.colorrecall-streak', swatch: '.colorrecall-swatch', verdict: '.colorrecall-verdict',
  title: '.sketchbook-title', note: '.sketchbook-note', button: '.sketchbook-actions .button' })
await page.click('.sketchbook-actions .button.secondary', { force: true })
await page.waitForSelector('.gamedesktop')
await page.waitForTimeout(500)

await page.click('.gamedesktop-app:nth-child(1)', { force: true })
await page.waitForSelector('.sketchbook-modes')
await page.waitForTimeout(900)
await measure('sketch-choose', { ...frame, bunny: '.bunny-artist', computer: '.sketchbook-computer', title: '.sketchbook-title',
  modes: '.sketchbook-modes', mode: '.sketchbook-modes button', note: '.sketchbook-note', level: '.sketchbook-level',
  levelName: '.sketchbook-level-name', levelHint: '.sketchbook-level-hint', surprise: '.sketchbook-surprise', dice: '.sketchbook-dice' })
await page.click('.sketchbook-level:nth-child(1)', { force: true })
await page.waitForSelector('.sketchbook-choice', { timeout: 15000 })
await page.waitForTimeout(1600)
await measure('sketch-guess', { ...frame, bunny: '.bunny-artist', stars: '.sketchbook-header .sketchbook-stars', page: '.sketchbook-page',
  canvas: '.sketchbook-page canvas', prompt: '.sketchbook-prompt', reveal: '.sketchbook-reveal', worth: '.sketchbook-worth',
  more: '.sketchbook-more', choice: '.sketchbook-choice' })
await page.click('.sketchbook-choice:nth-child(1)', { force: true })
await page.waitForTimeout(900)
await measure('sketch-answered', { ...frame, prompt: '.sketchbook-prompt', choice: '.sketchbook-choice', next: '.sketchbook-next' })
for (let i = 0; i < 2; i++) {
  await page.click('.sketchbook-next', { force: true })
  await page.waitForSelector('.sketchbook-choice:not(:disabled)', { timeout: 15000 })
  await page.waitForTimeout(300)
  await page.click('.sketchbook-choice:nth-child(2)', { force: true })
  await page.waitForTimeout(500)
}
await page.click('.sketchbook-next', { force: true })
await page.waitForTimeout(900)
await measure('sketch-done', { ...frame, title: '.sketchbook-title', note: '.sketchbook-note', button: '.sketchbook-actions .button' })

writeFileSync(`${OUT}/boxes.json`, JSON.stringify(boxes, null, 1))
console.log(`wrote ${OUT}/boxes.json and ${Object.keys(boxes).length + 1} screenshots`)
await browser.close()
