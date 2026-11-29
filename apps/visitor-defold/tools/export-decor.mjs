// The personal room's controls (the drawer, its chips and cards, the Decorate button, the mailbox and
// the letter sheet) as the web draws them: each element built from the web's own classes on the dev
// server (tools/room-web.mjs), its text hidden, and captured at DPR 3 with its shadow, for 9-slicing in
// main/room/decor.gui. Glyphs the game's fonts lack (stars, arrows) are captured the same way.
// Run from the repo root, with the web dev server up: node apps/visitor-defold/tools/export-decor.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { openRoomPage } from './room-web.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(app, 'assets/decor')
mkdirSync(out, { recursive: true })

const HIDE = 'color: transparent !important; -webkit-text-stroke: 0 !important; text-shadow: none !important; animation: none !important; transform: none !important;'
// name: [markup placed at (40, 300), the selector to capture, padding round it for the shadow]
const SPECIMENS = {
  drawer: ['<section class="decor-drawer" style="position:absolute;left:0;right:0;bottom:0;height:150px;animation:none"></section>', '.decor-drawer', [32, 0, 0, 0], true],
  chip: ['<button class="decor-chip" style="HIDE;height:30px">All</button>', '.decor-chip', 0],
  'chip-on': ['<button class="decor-chip is-selected" style="HIDE;height:30px">All</button>', '.decor-chip', 0],
  count: ['<span class="decor-chip-count" style="HIDE">4/40</span>', '.decor-chip-count', 0],
  'count-full': ['<span class="decor-chip-count is-full" style="HIDE">40/40</span>', '.decor-chip-count', 0],
  card: ['<div class="decor-cards"><button class="decor-card" style="HIDE;height:94px"></button></div>', '.decor-card', [0, 0, 4, 0]],
  'card-art': ['<div class="decor-card"><span class="decor-card-art"></span></div>', '.decor-card-art', 0],
  'card-art-wall': ['<div class="decor-card is-wall"><span class="decor-card-art"></span></div>', '.decor-card-art', 0],
  'card-art-fish': ['<div class="decor-card is-fish"><span class="decor-card-art"></span></div>', '.decor-card-art', 0],
  enter: ['<button class="button decor-enter" style="HIDE">✦ Decorate</button>', '.decor-enter', 28],
  done: ['<button class="button decor-done" style="HIDE">Done ✓</button>', '.decor-done', 16],
  dot: ['<span class="decor-status-dot" style="display:block;background:#fff"></span>', '.decor-status-dot', 0],
  'icon-btn': ['<button class="decor-icon-btn" style="HIDE">↶</button>', '.decor-icon-btn', 0],
  'bar-track': ['<span class="decor-meter-bar" style="display:block;width:200px"><span style="width:0"></span></span>', '.decor-meter-bar', 0],
  'bar-fill': ['<span class="decor-meter-bar" style="display:block;width:200px"><span style="width:100%"></span></span>', '.decor-meter-bar > span', 0],
  mailbox: ['<button class="letter-mailbox" style="position:absolute;left:60px;top:300px;animation:none"><svg viewBox="0 0 48 36" style="visibility:hidden"></svg><span class="letter-mailbox-label" style="HIDE">Letters</span></button>', '.letter-mailbox', 24],
  envelope: [`<button class="letter-mailbox" style="position:absolute;left:60px;top:300px;animation:none;background:transparent;border-color:transparent;box-shadow:none"><svg viewBox="0 0 48 36">
    <rect x="2" y="4" width="44" height="28" rx="5" fill="#fff6e5" stroke="#5b3a2a" stroke-width="2.5" />
    <path d="M4 8l20 15L44 8" fill="none" stroke="#5b3a2a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="38" cy="8" r="7" fill="#c22252" stroke="#fff6e5" stroke-width="2" />
    <path d="M38 4.5v4M38 11.2v.6" stroke="#fff6e5" stroke-width="2" stroke-linecap="round" /></svg><span class="letter-mailbox-label" style="HIDE">Letters</span></button>`, '.letter-mailbox svg', 0],
  badge: ['<button class="letter-mailbox" style="position:absolute;left:60px;top:300px;animation:none"><span class="letter-mailbox-badge" style="HIDE">1</span></button>', '.letter-mailbox-badge', 0],
  sheet: ['<style>.letter-sheet::before{display:none}</style><article class="letter-sheet" style="position:absolute;left:30px;top:0;width:200px;height:200px;transform:none;background:#fffaf0"></article>', '.letter-sheet', 70],
  tape: ['<div class="tm-tape" style="position:absolute;left:100px;top:300px;width:92px;height:22px;background:rgb(255 243 201 / 88%);box-shadow:0 1px 4px rgb(80 41 29 / 16%)"></div>', '.tm-tape', 6],
  'sheet-close': ['<article class="letter-sheet" style="position:absolute;left:40px;top:150px;width:300px;height:200px;transform:none;background:none;border-color:transparent;box-shadow:none"><style>.letter-sheet::before{display:none}</style><button class="letter-sheet-close" style="HIDE">×</button></article>', '.letter-sheet-close', 0],
  quest: ['<article class="letter-sheet" style="position:absolute;left:-30px;top:0;width:358px;transform:none;background:none;border-color:transparent;box-shadow:none"><style>.letter-sheet::before{display:none} .letter-quest *{visibility:hidden}</style><p class="letter-quest" style="HIDE"><span class="letter-quest-label">Quest</span><span class="letter-quest-text">Clean up your room</span></p></article>', '.letter-quest', 0],
  'quest-done': ['<article class="letter-sheet" style="position:absolute;left:-30px;top:0;width:358px;transform:none;background:none;border-color:transparent;box-shadow:none"><style>.letter-sheet::before{display:none} .letter-quest *{visibility:hidden}</style><p class="letter-quest is-done" style="HIDE"><span class="letter-quest-label">Quest</span><span class="letter-quest-text">Clean up your room</span></p></article>', '.letter-quest', 0],
  next: ['<button class="letter-sheet-next" style="HIDE">Next letter (1 waiting)</button>', '.letter-sheet-next', 0],
  toolbar: ['<div class="decor-toolbar" style="top:300px;left:60px;opacity:1"><button style="HIDE">⇄</button><button style="HIDE">⤵</button></div>', '.decor-toolbar', 20],
  toast: ['<p class="decor-toast" style="top:300px;HIDE">Saved!</p>', '.decor-toast', 26],
  edge: ['<button class="decor-edge" style="top:300px;left:60px;HIDE">‹ 2</button>', '.decor-edge', 4],
}
// Glyphs in the fonts the web falls back to: [markup, selector].
const GLYPHS = {
  'star-full': '<span class="decor-meter-stars"><span class="is-full" style="animation:none">★</span></span>',
  'star-empty': '<span class="decor-meter-stars"><span>☆</span></span>',
  undo: '<button class="decor-icon-btn" style="border:0;background:none"><span class="g">↶</span></button>',
  flip: '<div class="decor-toolbar" style="position:static;opacity:1;box-shadow:none;background:none"><button><span class="g">⇄</span></button></div>',
  away: '<div class="decor-toolbar" style="position:static;opacity:1;box-shadow:none;background:none"><button><span class="g">⤵</span></button></div>',
  sparkle: '<button class="button decor-enter" style="background:none;box-shadow:none"><span class="g">✦</span></button>',
  check: '<button class="button decor-done" style="background:none;box-shadow:none"><span class="g">✓</span></button>',
  close: '<article class="letter-sheet" style="background:none;border:0;box-shadow:none;transform:none"><style>.letter-sheet::before{display:none}</style><button class="letter-sheet-close" style="background:none"><span class="g">×</span></button></article>',
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await openRoomPage(browser, { isMember: true, balance: 0, items: [], bait: {}, today: null }, 'transparent')
await page.addStyleTag({ content: 'html, body { background: transparent !important }' })
const sizes = {}
async function capture(name, markup, selector, pad, bare) {
  await page.evaluate(([html, bare]) => {
    const root = document.getElementById('tm-ref')
    root.innerHTML = bare ? html : `<div style="position:absolute;left:40px;top:300px">${html}</div>`
  }, [markup.replaceAll('HIDE', HIDE), bare])
  await page.waitForTimeout(150)
  const box = await page.evaluate((sel) => {
    const r = document.querySelector('#tm-ref ' + sel).getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }, selector)
  const [t, r, b, l] = Array.isArray(pad) ? pad : [pad, pad, pad, pad]
  const clip = { x: box.x - l, y: box.y - t, width: box.w + l + r, height: box.h + t + b }
  writeFileSync(join(out, `${name}.png`), await page.screenshot({ clip, omitBackground: true }))
  // The element's own box inside the picture, in CSS px, for the slices and placement.
  sizes[name] = { w: box.w, h: box.h, pad: [t, r, b, l] }
}
for (const [name, [markup, selector, pad, bare]] of Object.entries(SPECIMENS)) await capture(name, markup, selector, pad, bare)
for (const [name, markup] of Object.entries(GLYPHS)) await capture(name, markup, markup.includes('class="g"') ? '.g' : 'span > span', 1)
await browser.close()

const names = Object.keys(sizes).sort()
writeFileSync(join(app, 'main/room/decor.atlas'), names.map((n) => `images {\n  image: "/assets/decor/${n}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
const lua = (o) => `{ ${Object.entries(o).map(([k, v]) => `["${k}"] = { w = ${v.w.toFixed(2)}, h = ${v.h.toFixed(2)}, pad = { ${v.pad.join(', ')} } }`).join(',\n  ')} }`
writeFileSync(join(app, 'lua/decor_art.lua'), `-- Generated by tools/export-decor.mjs: each picture's element box (CSS px) and the padding round it\n-- (top, right, bottom, left) that holds its shadow. The pictures are at 3x.\nreturn ${lua(Object.fromEntries(names.map((n) => [n, sizes[n]])))}\n`)
console.log(`${names.length} pictures: ${names.join(', ')}`)
