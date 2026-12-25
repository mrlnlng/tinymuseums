// The personal room's controls (the drawer, its chips and cards, the Decorate button, the mailbox and
// the letter sheet) as the web draws them: each element built from the web's own classes on the dev
// server (tools/room-web.mjs), its text hidden, and captured at DPR 3 with its shadow, for 9-slicing in
// main/room/decor.gui. Glyphs the game's fonts lack (stars, arrows) are captured the same way.
// Run from the repo root, with the web dev server up: node apps/visitor-defold/tools/export-decor.mjs
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { openRoomPage } from './room-web.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(app, 'assets/decor')
mkdirSync(out, { recursive: true })

// Tab icons painted by hand after the first export. They are not captured from the web, so the exporter
// must never overwrite them and must always keep them in the atlas.
const HAND_DRAWN = ['basket', 'house', 'roller', 'themes', 'teal-ring']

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
  tape: ['<div class="tm-tape" style="position:absolute;left:100px;top:300px;width:92px;height:22px;background:rgb(255 243 201 / 88%);box-shadow:0 1px 4px rgb(80 41 29 / 16%)"></div>', '.tm-tape', 6],
  'sheet-close': ['<article class="letter-sheet" style="position:absolute;left:40px;top:150px;width:300px;height:200px;transform:none;background:none;border-color:transparent;box-shadow:none"><style>.letter-sheet::before{display:none}</style><button class="letter-sheet-close" style="HIDE">×</button></article>', '.letter-sheet-close', 0],
  quest: ['<article class="letter-sheet" style="position:absolute;left:-30px;top:0;width:358px;transform:none;background:none;border-color:transparent;box-shadow:none"><style>.letter-sheet::before{display:none} .letter-quest *{visibility:hidden}</style><p class="letter-quest" style="HIDE"><span class="letter-quest-label">Quest</span><span class="letter-quest-text">Clean up your room</span></p></article>', '.letter-quest', 0],
  'quest-done': ['<article class="letter-sheet" style="position:absolute;left:-30px;top:0;width:358px;transform:none;background:none;border-color:transparent;box-shadow:none"><style>.letter-sheet::before{display:none} .letter-quest *{visibility:hidden}</style><p class="letter-quest is-done" style="HIDE"><span class="letter-quest-label">Quest</span><span class="letter-quest-text">Clean up your room</span></p></article>', '.letter-quest', 0],
  next: ['<button class="letter-sheet-next" style="HIDE">Next letter (1 waiting)</button>', '.letter-sheet-next', 0],
  toolbar: ['<div class="decor-toolbar" style="top:300px;left:60px;opacity:1"><button style="HIDE">⇄</button><button style="HIDE">⤵</button></div>', '.decor-toolbar', 20],
  toast: ['<p class="decor-toast" style="top:300px;HIDE">Saved!</p>', '.decor-toast', 26],
  edge: ['<button class="decor-edge" style="top:300px;left:60px;HIDE">‹ 2</button>', '.decor-edge', 4],
  buy: ['<div class="decor-card is-shop"><button class="decor-buy" style="HIDE">Buy · 60 stamps</button></div>', '.decor-buy', 0],
  'buy-short': ['<div class="decor-card is-shop is-short"><button class="decor-buy" disabled style="HIDE">60 stamps</button></div>', '.decor-buy', 0],
  'new-badge': ['<div class="decor-card"><span class="decor-new" style="HIDE">New!</span></div>', '.decor-new', 0],
  try: ['<div class="decor-card is-shop is-swatch"><span class="decor-try-label" style="HIDE">Try</span></div>', '.decor-try-label', 0],
  'try-on': ['<div class="decor-card is-shop is-swatch is-trying"><span class="decor-try-label" style="HIDE">Trying</span></div>', '.decor-try-label', 0],
  'card-current': ['<div class="decor-cards"><button class="decor-card is-current" style="HIDE;height:94px"></button></div>', '.decor-card', [0, 0, 4, 0]],
  'card-trying': ['<div class="decor-cards"><div class="decor-card is-shop is-swatch is-trying" style="HIDE;height:94px"></div></div>', '.decor-card', [0, 0, 4, 0]],
  coins: ['<span class="decor-chip-coins" style="HIDE"><span class="decor-chip-stamp" style="display:inline-block"></span> 120</span>', '.decor-chip-coins', 0],
  bought: ['<div class="decor-cards" style="width:300px;height:100px"><p class="decor-bought" style="HIDE;transform:none;left:0">Mug is yours! Find it under All.</p></div>', '.decor-bought', 0],
  catch: ['<section class="decor-drawer" style="position:absolute;left:0;width:300px;bottom:auto;top:0;height:200px;animation:none;background:none;border:0;box-shadow:none"><div class="decor-catch" style="HIDE"></div></section>', '.decor-catch', 0],
  broom: ['<div class="room-actions" style="position:static"><button class="room-broom" style="animation:none"></button></div>', '.room-broom', 22],
  'broom-on': ['<div class="room-actions" style="position:static"><button class="room-broom is-active"></button></div>', '.room-broom', 26],
  // The arrival plaque over a visitor's way in.
  plaque: ['<span class="room-arrival-plaque" style="HIDE;position:static;display:inline-block">A</span>', '.room-arrival-plaque', 12],
  repair: [`<span class="room-repair-badge" style="visibility:visible;position:static"><svg viewBox="0 0 24 24"><g transform="rotate(-40 12 12)"><rect x="4.5" y="2.5" width="15" height="6.5" rx="1.8" /><rect x="10.4" y="8" width="3.2" height="13.5" rx="1.6" /></g></svg></span>`, '.room-repair-badge', 16],
}
for (const [id, w] of [['closet', 12], ['storeroom', 15], ['backroom', 17.5], ['studio', 20]]) {
  SPECIMENS[`size-${id}`] = [`<div class="decor-card is-size"><span class="decor-card-art decor-size-art"><span style="width:${(w / 20) * 100}%"></span></span></div>`, '.decor-size-art', 0]
}
for (const [id, w, n] of [['closet', 12, 15], ['storeroom', 15, 17.5], ['backroom', 17.5, 20]]) {
  SPECIMENS[`size-next-${id}`] = [`<div class="decor-card is-size is-shop"><span class="decor-card-art decor-size-art is-next"><span style="width:${(w / 20) * 100}%"></span><i style="width:${((n - w) / 20) * 100}%"></i></span></div>`, '.decor-size-art', 0]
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
  spark: '<button class="room-broom" style="animation:none"><span class="room-broom-spark" style="animation:none"><span class="g">✦</span></span></button>',
  'mess-sparkle': '<span class="room-mess-sparkle" style="visibility:visible;animation:none;position:static"><span class="g">✦</span></span>',
  tick: '<div class="decor-card is-current" style="border:0;box-shadow:none;background:none"><span class="decor-card-name"><span class="g" style="color:var(--script)">✓</span></span></div>',
  'edge-left': '<button class="decor-edge" style="position:static;background:none;border:0;box-shadow:none"><span class="g">‹</span></button>',
  'edge-right': '<button class="decor-edge" style="position:static;background:none;border:0;box-shadow:none"><span class="g">›</span></button>',
  close: '<article class="letter-sheet" style="background:none;border:0;box-shadow:none;transform:none"><style>.letter-sheet::before{display:none}</style><button class="letter-sheet-close" style="background:none"><span class="g">×</span></button></article>',
}

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await openRoomPage(browser, { isMember: true, balance: 0, items: [], bait: {}, today: null }, 'transparent')
await page.addStyleTag({ content: 'html, body { background: transparent !important }' })
const sizes = {}
async function capture(name, markup, selector, pad, bare) {
  await page.evaluate(([html, bare]) => {
    const root = document.getElementById('tm-ref')
    root.innerHTML = bare ? html : `<div style="position:absolute;left:40px;top:300px">${html}</div>`
  }, [markup.replaceAll('HIDE', HIDE), bare])
  await page.waitForTimeout(name.startsWith("swatch") ? 900 : 150)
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
for (const zone of ['wallpaper', 'baseboard']) {
  for (const id of zone === 'wallpaper' ? ['wallpaper-cream', 'wallpaper-plaster', 'wallpaper-peach-stripes', 'wallpaper-pink-stripes', 'wallpaper-blue-floral', 'wallpaper-ornate'] : ['baseboard-tall', 'baseboard-short']) {
    const url = await page.evaluate((id) => window.__finishImage(id), id)
    SPECIMENS[`swatch-${id}`] = [`<div class="decor-card is-swatch is-${zone}"><span class="decor-card-art decor-swatch" style="background-image:url(${url})"></span></div>`, '.decor-swatch', 0]
  }
}
for (const name of HAND_DRAWN) {
  if (Object.hasOwn(SPECIMENS, name) || Object.hasOwn(GLYPHS, name)) throw new Error(`hand-drawn ${name}.png would be overwritten`)
  if (!existsSync(join(out, `${name}.png`))) throw new Error(`hand-drawn ${name}.png is missing`)
}
for (const [name, [markup, selector, pad, bare]] of Object.entries(SPECIMENS)) await capture(name, markup, selector, pad, bare)
for (const [name, markup] of Object.entries(GLYPHS)) await capture(name, markup, markup.includes('class="g"') ? '.g' : 'span > span', 1)
await browser.close()
// The letter paper is the owner's torn sheet (assets/decor/sheet.png, 3x), slice-9'd by RADIUS.sheet.
if (!existsSync(join(out, 'sheet.png'))) throw new Error('hand-drawn sheet.png is missing')
sizes.sheet = { w: 270, h: 357.33, pad: [0, 0, 0, 0] }

const names = Object.keys(sizes).sort()
const images = [
  ...names.map((n) => `/assets/decor/${n}.png`),
  '/assets/economy/stamp.png',
  '/assets/room/prop-broom.png',
  ...HAND_DRAWN.map((n) => `/assets/decor/${n}.png`),
]
// Percy's letters are drawn with these few (main/gui/letter.gui_script META), outside a room.
const LETTER = ['chip', 'done', 'dot', 'quest', 'quest-done', 'sheet', 'tape']
writeFileSync(join(app, 'main/gui/letter.atlas'), LETTER.map((n) => `images {\n  image: "/assets/decor/${n}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
writeFileSync(join(app, 'main/room/decor.atlas'), images.map((p) => `images {\n  image: "${p}"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
const lua = (o) => `{ ${Object.entries(o).map(([k, v]) => `["${k}"] = { w = ${v.w.toFixed(2)}, h = ${v.h.toFixed(2)}, pad = { ${v.pad.join(', ')} } }`).join(',\n  ')} }`
writeFileSync(join(app, 'lua/decor_art.lua'), `-- Generated by tools/export-decor.mjs: each picture's element box (CSS px) and the padding round it\n-- (top, right, bottom, left) that holds its shadow. The pictures are at 3x.\nreturn ${lua(Object.fromEntries(names.map((n) => [n, sizes[n]])))}\n`)
console.log(`${names.length} pictures: ${names.join(', ')}`)
