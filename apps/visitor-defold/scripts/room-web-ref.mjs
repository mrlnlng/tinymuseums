// The web's own room controls as reference for the game's (tools/room-web.mjs), at 390x844 DPR 3:
// screenshots, and the boxes the Lua layout is held to (getBoundingClientRect) as JSON.
// Usage (repo root, web dev server up): node apps/visitor-defold/scripts/room-web-ref.mjs [out-dir]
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
const wallet = { isMember: true, balance: 120, items: ['prop:armchair', 'prop:round-table', 'prop:mug', 'prop:plant', 'prop:painting'], bait: {}, today: null }
const page = await openRoomPage(browser, wallet)

const boxes = {}
async function measure(name, selectors) {
  boxes[name] = await page.evaluate((sels) => Object.fromEntries(sels.map((s) => {
    const el = document.querySelector(s)
    if (!el) return [s, null]
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return [s, { x: r.x, y: r.y, w: r.width, h: r.height, font: cs.fontFamily.split(',')[0], size: cs.fontSize, color: cs.color, bg: cs.backgroundColor, text: el.textContent.trim().slice(0, 60) }]
  })), selectors)
}

await page.evaluate((p) => window.__mount('idle', p), { ownerName: closet.ownerName })
await page.waitForTimeout(1500)
await page.screenshot({ path: join(out, 'web-idle.png') })
await measure('idle', ['.room-actions', '.decor-enter', '.letter-mailbox', '.letter-mailbox svg', '.letter-mailbox-label', '.letter-mailbox-badge'])

await page.evaluate(() => document.querySelector('.letter-mailbox').click())
await page.waitForTimeout(800)
await page.screenshot({ path: join(out, 'web-letter.png') })
await measure('letter', ['.letter-sheet', '.letter-sheet-close', '.letter-sheet-kicker', '.letter-sheet-title', '.letter-sheet-body', '.letter-sheet-body p', '.letter-sheet-signature', '.letter-quest', '.letter-quest-label', '.letter-quest-text', '.letter-quest-count', '.letter-sheet-next'])
boxes.letterBody = await page.evaluate(() => [...document.querySelectorAll('.letter-sheet-body p')].map((p) => { const r = p.getBoundingClientRect(); return { y: r.y, h: r.height, text: p.textContent.slice(0, 40) } }))

await page.evaluate((p) => window.__mount('decorate', p), { placements: closet.placements, width: closet.width })
await page.waitForTimeout(1500)
await page.screenshot({ path: join(out, 'web-drawer.png') })
await measure('drawer', ['.decor-drawer', '.decor-drawer-head', '.decor-meter', '.decor-meter-stars', '.decor-meter-name', '.decor-meter-caption', '.decor-meter-bar', '.decor-status', '.decor-icon-btn', '.decor-done', '.decor-hint', '.decor-chips', '.decor-chip', '.decor-chip.is-selected', '.decor-cards', '.decor-card', '.decor-card-art', '.decor-card-name'])
boxes.chips = await page.evaluate(() => [...document.querySelectorAll('.decor-chip')].map((c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: c.textContent.trim() } }))
boxes.cards = await page.evaluate(() => [...document.querySelectorAll('.decor-card')].map((c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, text: c.textContent.trim() } }))

writeFileSync(join(out, 'boxes.json'), JSON.stringify(boxes, null, 1))
console.log(`wrote ${out}/web-{idle,letter,drawer}.png and boxes.json`)
await browser.close()
