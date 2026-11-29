// The atelier's art for main/atelier/: the entrance's pictures from apps/web/public/assets/atelier (scaled
// to about 1.2-1.6x the mock's pixels, which is what a 3x phone shows them at, never above the source),
// the hall's gallery door, and the closet's and mirror's controls drawn from styles/museum.css .closet-*
// and .mirror-view-* at 3x. Writes assets/atelier/*.png and main/atelier/atelier.atlas.
// Run from anywhere: node apps/visitor-defold/tools/export-atelier.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { STAMP_SVG } from '../../web/src/features/economy/lib/stamp.ts'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const src = (name) => join(repo, 'apps/web/public/assets/atelier', `${name}.png`)
const out = join(app, 'assets/atelier')
mkdirSync(out, { recursive: true })
const names = []

async function picture(name, width, from = src(name)) {
  const meta = await sharp(from).metadata()
  await sharp(from).resize({ width: Math.min(width, meta.width) }).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  names.push(name)
}

// Width in px: the mock's width times the scale noted.
await picture('wallpaper', 563)       // 2.2 units = 352 mock px, x1.6
await picture('carpet', 978)          // the source (201 px tall for 1.25 units)
await picture('curtains', 546)        // 455 x1.2
await picture('curtain-swag', 918)    // 574 x1.6
await picture('curtain-drape', 546)   // the source is narrower
await picture('shelf', 678)
await picture('cabinet', 740)
await picture('jewelry-box', 275)
await picture('perfume', 206)
await picture('mirror', 400)          // the source is 190 wide; the web scales it up too
await picture('wardrobe-closed', 743) // 619 x1.2
await picture('wardrobe-open', 743)
await picture('spotlight', 717)
await picture('platform-blue', 219)
await picture('door', 448, join(app, 'assets/pieces/scenery-gallery-door@640.png'))
// Bruce's booth (atelier-layout.ts COLLECTIONS), x1.6; its hibiscus reuse the closet's head-* pictures.
await picture('bruce-tag', 650)
await picture('bruce-frame-blue', 560)
await picture('bruce-frame-cream', 322)
await picture('bruce-painting-garden', 414)
await picture('bruce-painting-pond', 232)
await picture('mannequin-bare', 410)
await picture('mannequin-tutu', 410)
await picture('flower-bush', 594)
await picture('column', 314)
await picture('pillow-red', 336)
await picture('ribbon-blue', 96)
// What the closet's bubbles show (scene/piece-art.ts): 72% of an 84 px bubble at 3x.
const PIECES = {
  'hanger-kiki': 'hanger-kiki', 'hanger-cardigan-red': 'hanger-cardigan-red', 'hanger-blue-floral': 'hanger-blue-floral',
  'hanger-gold-sequin': 'hanger-gold-sequin', 'hanger-gold-cape': 'hanger-gold-cape', 'hanger-tutu': 'hanger-tutu',
  'head-kiki': 'bow', 'head-flower-crown': 'flower-crown-trimmed', 'head-hibiscus-blue': 'hibiscus-blue-trimmed',
  'head-hibiscus-yellow': 'hibiscus-yellow-trimmed', 'head-hibiscus-pink': 'hibiscus-pink-trimmed',
  'head-blue-cap': 'blue-cap-trimmed', 'head-daisy-clip': 'daisy-clip-trimmed',
}
// The keep stamps' character portraits: 64% of a 52 px face at 3x.
for (const name of ['portrait-otter', 'portrait-bruce', 'portrait-jiji']) {
  await sharp(src(name)).resize({ width: 100, height: 100, fit: 'inside' }).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  names.push(name)
}
for (const [name, file] of Object.entries(PIECES)) {
  await sharp(src(file)).resize({ width: 182, height: 182, fit: 'inside' }).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  names.push(name)
}

// Controls, at 3x their CSS size.
// The price tag's width for a two- and a three-digit price, measured on the web at 390x844.
const PILL_W = { 2: 46, 3: 49 }
const CREAM = '#fbe8c8', PINK = '#c43a6b', DARK = 'rgb(58,7,7)'
const svg = (w, h, body, view = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 3}" height="${h * 3}" viewBox="${view}">${body}</svg>`
const round = (size, fill, border, icon, iconPart, opacity = 1) => svg(size, size,
  `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - border / 2}" fill="${fill}" fill-opacity="${opacity}" stroke="${CREAM}" stroke-width="${border}"/>` +
  `<svg x="${size * (1 - iconPart) / 2}" y="${size * (1 - iconPart) / 2}" width="${size * iconPart}" height="${size * iconPart}" ${icon}</svg>`)
const stroke = (color, width) => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`
const CONTROLS = {
  close: round(44, PINK, 3, `viewBox="0 0 24 24"><path ${stroke(CREAM, 3.5)} d="M6 6l12 12M18 6 6 18"/>`, 0.45),
  'turn-back': round(44, PINK, 3, `viewBox="0 0 16 24"><path ${stroke(CREAM, 3.5)} d="M12 3 3 12l9 9"/>`, 0.45),
  'turn-next': round(44, PINK, 3, `viewBox="0 0 16 24"><path ${stroke(CREAM, 3.5)} d="M4 3l9 9-9 9"/>`, 0.45),
  done: round(60, PINK, 3, `viewBox="0 0 24 24"><path ${stroke(CREAM, 3.5)} d="M5 12.5l4.5 4.5L19 7.5"/>`, 0.5),
  shuffle: round(48, DARK, 3, `viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3.5" ${stroke(CREAM, 1.8)}/>` +
    [[8.5, 8.5], [15.5, 15.5], [12, 12], [15.5, 8.5], [8.5, 15.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="${CREAM}"/>`).join(''), 0.58, 0.9),
  'tab-off': svg(64, 42, `<rect x="1" y="1" width="62" height="40" rx="20" fill="${DARK}" fill-opacity="0.88" stroke="#c8954f" stroke-width="2"/>`),
  'tab-on': svg(64, 42, `<rect x="1" y="1" width="62" height="40" rx="20" fill="${PINK}" stroke="${CREAM}" stroke-width="2"/>`),
  bubble: svg(84, 84, `<circle cx="42" cy="42" r="42" fill="${CREAM}"/>`),
  // .is-here: 4 px of pink then 3 px of cream round the bubble.
  ring: svg(98, 98, `<circle cx="49" cy="49" r="47.5" fill="${CREAM}" fill-opacity="0.9"/><circle cx="49" cy="49" r="46" fill="${PINK}"/>`),
  none: svg(40, 40, `<circle cx="20" cy="20" r="18.1" fill="none" stroke="rgb(75,35,17)" stroke-opacity="0.45" stroke-width="2.5" stroke-dasharray="6 4.5"/>`),
  worn: svg(31, 31, `<circle cx="15.5" cy="15.5" r="15.5" fill="${CREAM}"/><circle cx="15.5" cy="15.5" r="13" fill="${PINK}"/>` +
    `<svg x="7.5" y="7.5" width="16" height="16" viewBox="0 0 24 24"><path ${stroke('#fff', 3)} d="M5.5 12.5l4 4L18.5 7.5"/></svg>`),
  gem: svg(24, 24, `<circle cx="12" cy="12" r="11" fill="#7a1f3a" stroke="#d9a441" stroke-width="2"/>`),
  'gem-lit': svg(36, 36, `<defs><radialGradient id="g"><stop offset="0.55" stop-color="#ffe7a3" stop-opacity="0.9"/><stop offset="1" stop-color="#ffe7a3" stop-opacity="0"/></radialGradient></defs>` +
    `<circle cx="18" cy="18" r="18" fill="url(#g)"/><circle cx="18" cy="18" r="11" fill="#ffd9ec" stroke="#d9a441" stroke-width="2"/>`),
  // What is kept and what is for sale: the closet's seal and price tag, the mirror's kept dot.
  seal: svg(23, 23, `<defs><radialGradient id="s" cx="0.35" cy="0.3" r="0.75"><stop offset="0" stop-color="#ffe7a3"/><stop offset="0.55" stop-color="#f2c14e"/><stop offset="1" stop-color="#b07a1c"/></radialGradient></defs>` +
    `<circle cx="11.5" cy="11.5" r="11.5" fill="#8a5a12"/><circle cx="11.5" cy="11.5" r="10" fill="url(#s)"/>`),
  'gem-kept': svg(14, 14, `<circle cx="7" cy="7" r="7" fill="#8a5a12"/><circle cx="7" cy="7" r="5.5" fill="#f2c14e"/>`),
  // .keep-stamp-price without its words, stretched to .closet-price's 24 px.
  ...Object.fromEntries([2, 3].map((digits) => {
    const w = PILL_W[digits]
    return [`price-${digits}`, svg(w, 24, `<rect x="0.5" y="0.5" width="${w - 1}" height="23" rx="11.5" fill="${DARK}" fill-opacity="0.88" stroke="#c8954f" stroke-width="1"/>`)]
  })),
  // The keep stamps: the face with its shadow (0 3px 8px) in a 72 px square, short of stamps paler.
  ...Object.fromEntries([['keep-face', '#fbe8c8'], ['keep-face-short', '#e9d6bb']].map(([name, fill]) => [name, svg(72, 72,
    `<defs><filter id="d" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter></defs>` +
    `<circle cx="36" cy="39" r="26" fill="rgb(30,4,4)" fill-opacity="0.45" filter="url(#d)"/><circle cx="36" cy="36" r="26" fill="${fill}"/>`)])),
  'keep-lock': svg(22, 22, `<circle cx="11" cy="11" r="11" fill="#4b2311"/><svg x="3" y="3" width="16" height="16" viewBox="0 0 24 24">` +
    `<rect x="5" y="10.5" width="14" height="10" rx="2.5" ${stroke(CREAM, 2.4)}/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" ${stroke(CREAM, 2.4)}/></svg>`),
  // Pills drawn at 3x for a slice-9 node (the purse, the stamp's 'Sign in'): ends of half the height.
  'purse-pill': svg(34, 34, `<rect x="0.5" y="0.5" width="33" height="33" rx="16.5" fill="${DARK}" fill-opacity="0.82" stroke="#c8954f" stroke-width="1"/>`),
  'signin-pill': svg(12, 12, `<rect width="12" height="12" rx="6" fill="rgb(75,35,17)" fill-opacity="0.86"/>`),
  'prompt-pill': svg(38, 38, `<rect x="1" y="1" width="36" height="36" rx="18" fill="#fff3c9" stroke="#e5ccb4" stroke-width="2"/>`),
  // .atelier-glint span: the four-point star with its glow; .atelier-beacon's halo.
  star: svg(16, 16, `<defs><filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1"/></filter></defs>` +
    `<g transform="translate(2 2) scale(0.75)"><polygon points="8,0 9.6,6.4 16,8 9.6,9.6 8,16 6.4,9.6 0,8 6.4,6.4" fill="rgb(255,236,180)" fill-opacity="0.95" filter="url(#g)"/>` +
    `<polygon points="8,0 9.6,6.4 16,8 9.6,9.6 8,16 6.4,9.6 0,8 6.4,6.4" fill="#fff6dc"/></g>`),
  beacon: svg(64, 64, `<defs><radialGradient id="b" cx="0.5" cy="0.52" r="0.5"><stop offset="0" stop-color="rgb(255,240,190)" stop-opacity="0.42"/>` +
    `<stop offset="0.52" stop-color="rgb(255,228,160)" stop-opacity="0.12"/><stop offset="0.76" stop-color="rgb(255,228,160)" stop-opacity="0"/></radialGradient></defs>` +
    `<ellipse cx="32" cy="33.3" rx="34.6" ry="29.4" fill="url(#b)"/>`),
  // .closet-pop: rgb(255 236 170 / 0.4) fading out by 70% of an ellipse (drawn round, stretched to it).
  pop: svg(64, 64, `<defs><radialGradient id="p" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="rgb(255,236,170)" stop-opacity="0.4"/>` +
    `<stop offset="0.7" stop-color="rgb(255,236,170)" stop-opacity="0"/></radialGradient></defs><rect width="64" height="64" fill="url(#p)"/>`),
  white: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#fff"/></svg>',
}
const HANGER = 'M12 5.5a1.8 1.8 0 1 1 1.8 1.8c-.9 0-1.8.6-1.8 1.5v.7M12 9.5 3 16.5h18z'
const BOW = 'M12 12 5 8v8zM12 12l7-4v8zM10.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0'
for (const [name, d] of [['icon-outfits', HANGER], ['icon-headpieces', BOW]]) {
  CONTROLS[`${name}-off`] = svg(26, 26, `<path ${stroke('#fbd99a', 1.8)} d="${d}"/>`, '0 0 24 24')
  CONTROLS[`${name}-on`] = svg(26, 26, `<path ${stroke(CREAM, 1.8)} d="${d}"/>`, '0 0 24 24')
}
CONTROLS.stamp = STAMP_SVG.replace('<svg ', '<svg width="42" height="48" ')
for (const [name, body] of Object.entries(CONTROLS)) {
  await sharp(Buffer.from(body)).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  names.push(name)
}

mkdirSync(join(app, 'main/atelier'), { recursive: true })
writeFileSync(join(app, 'main/atelier/atelier.atlas'), names.map((n) => `images {\n  image: "/assets/atelier/${n}.png"\n}\n`).join(''))
console.log(`wrote ${names.length} images to assets/atelier and main/atelier/atelier.atlas`)
