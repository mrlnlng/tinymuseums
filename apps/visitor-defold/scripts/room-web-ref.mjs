// The web's own room controls as reference for the game's: the real DecorDrawer and LetterMailbox
// components (and the Decorate button's markup), mounted by esbuild on the dev server's /museum page so
// its stylesheets and fonts apply, at 390x844 DPR 3. Read-only against the dev server: the wallet hook is
// a stub and the letters live in this browser's localStorage. Writes screenshots and the boxes the Lua
// layout is held to (getBoundingClientRect) as JSON.
// Usage (repo root, web dev server up): node apps/visitor-defold/scripts/room-web-ref.mjs [out-dir]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web/src')
const ORIGIN = process.env.WEB ?? 'http://localhost:3000'
const out = process.argv[2] ?? join(app, 'out/room-web')
mkdirSync(out, { recursive: true })
const closet = JSON.parse(readFileSync(join(app, 'scripts/fixture-rooms.json'), 'utf8')).closet

const entry = `
import { createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import DecorDrawer from '@/features/rooms/decorate/DecorDrawer'
import LetterMailbox from '@/features/letters/components/LetterMailbox'
import { ROOM_SIZES, nextRoomSize } from '@tiny/core/rooms'
window.__mount = (what, props) => {
  const root = document.getElementById('tm-ref')
  root.innerHTML = ''
  const host = document.createElement('div')
  root.append(host)
  if (what === 'idle') {
    root.insertAdjacentHTML('beforeend', '<div class="room-actions"><button type="button" class="button decor-enter"><span aria-hidden="true">✦</span> Decorate</button></div>')
    createRoot(host).render(h(LetterMailbox, { ownerName: props.ownerName }))
  } else {
    const size = ROOM_SIZES.find((s) => s.width === props.width) ?? ROOM_SIZES[ROOM_SIZES.length - 1]
    createRoot(host).render(h(DecorDrawer, {
      slug: 'r-closet', placements: props.placements, saveState: 'saved', saveLabel: 'Saved', maxPlacements: 40,
      notice: null, saving: false, canUndo: false, dropActive: false, dropHover: false, newRefs: new Set(),
      onCardPointerDown() {}, onCardKey() {}, onFocusPlaced() {}, onUndo() {}, onDone() {}, onBought() {},
      onFinish() {}, onPreviewFinish() {}, roomSize: size, nextSize: nextRoomSize(size),
      dirt: props.placements.filter((p) => p.kind === 'mess').length,
    }))
  }
}`

const economyStub = `
export const useWallet = () => window.__wallet
export const buy = async () => 'ok'
export const STAMP_URL = ''
export const stampLabel = (n) => n + ' stamps'
`

const bundle = await build({
  stdin: { contents: entry, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  alias: { '@': web },
  nodePaths: [join(repo, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  plugins: [{
    name: 'stub-wallet',
    setup(b) {
      b.onResolve({ filter: /^@\/features\/economy$/ }, () => ({ path: 'economy-stub', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: economyStub, loader: 'js' }))
    },
  }],
})

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.goto(`${ORIGIN}/museum`)
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const style = document.createElement('style')
  style.textContent = 'body > *:not(#tm-ref) { display: none !important } #tm-ref { position: fixed; inset: 0; z-index: 9999; background: #3a2418 }'
  document.head.append(style)
  const root = document.createElement('div')
  root.id = 'tm-ref'
  document.body.append(root)
  localStorage.clear()
})
const wallet = { isMember: true, balance: 120, items: ['prop:armchair', 'prop:round-table', 'prop:mug', 'prop:plant', 'prop:painting'], bait: {}, today: null }
await page.evaluate((w) => { window.__wallet = w }, wallet)
await page.addScriptTag({ content: bundle.outputFiles[0].text })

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
