// The atelier's art for main/atelier/: the entrance's pictures from apps/web/public/assets/atelier (scaled
// to about 1.2-1.6x the mock's pixels, which is what a 3x phone shows them at, never above the source),
// the hall's gallery door, and the closet's and mirror's controls drawn from styles/museum.css .closet-*
// and .mirror-view-* at 3x. Writes assets/atelier/*.png and main/atelier/atelier.atlas.
// Run from anywhere: node apps/visitor-defold/tools/export-atelier.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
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

// The booth's paintings open in the shared Walkthrough viewer. Its gold frame is a separate image over
// a window in the frame (artwork/lib/frame.ts): .wt-artwork sits at frame.window of the frame, covers
// it and is scaled 1.1, and frame.png draws over it. The hall viewer gets pre-framed PNGs from the API;
// the atelier's two fixed works have no framed tier, so bake the same composite here (A2-10): the raw
// painting in that window, the ornate frame over it, at the frame's own 1480:2091 aspect.
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/public/assets/manifest.json'), 'utf8'))
const FRAME_PNG = join(repo, 'apps/web/public/assets/frame.png')
async function framedPicture(name, width) {
  const [frameW, frameH] = manifest.frame.size
  const [wx, wy, ww, wh] = manifest.frame.window
  const outW = width, outH = Math.round(outW * frameH / frameW)
  const win = { x: wx * outW, y: wy * outH, w: ww * outW, h: wh * outH }
  const meta = await sharp(src(name)).metadata()
  // background-size: cover on the window, then the whole element scaled 1.1 about its centre.
  const boxW = win.w * 1.1, boxH = win.h * 1.1
  const scale = Math.max(boxW / meta.width, boxH / meta.height)
  const scaledW = Math.max(Math.ceil(boxW), Math.round(meta.width * scale))
  const scaledH = Math.max(Math.ceil(boxH), Math.round(meta.height * scale))
  const cropW = Math.round(boxW), cropH = Math.round(boxH)
  const art = await sharp(src(name)).resize(scaledW, scaledH, { fit: 'fill' }).extract({
    left: Math.floor((scaledW - cropW) / 2), top: Math.floor((scaledH - cropH) / 2), width: cropW, height: cropH,
  }).png().toBuffer()
  const frame = await sharp(FRAME_PNG).resize(outW, outH, { fit: 'fill' }).png().toBuffer()
  await sharp({ create: { width: outW, height: outH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: art, left: Math.round(win.x - (cropW - win.w) / 2), top: Math.round(win.y - (cropH - win.h) / 2) },
      { input: frame, left: 0, top: 0 },
    ])
    .png({ compressionLevel: 9, palette: true, quality: 96, effort: 10 }).toFile(join(out, `${name}-framed.png`))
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
names.push('mirror')                   // the owner's oval mirror (2026-12-10) is kept as drawn: see assets/SOURCES.md
names.push('mirror-rug')               // the owner's rug under it (2026-12-10), kept as drawn too
await picture('wardrobe-closed', 743) // 619 x1.2
await picture('wardrobe-open', 743)
await picture('spotlight', 717)
await picture('platform-blue', 219)
names.push('atelier-door')             // Owner-supplied artwork, kept at its native size
// Bruce's booth (atelier-layout.ts COLLECTIONS), x1.6; its hibiscus reuse the closet's head-* pictures.
await picture('bruce-tag', 650)
await picture('bruce-frame-blue', 560)
await picture('bruce-frame-cream', 322)
await picture('bruce-painting-garden', 414)
await picture('bruce-painting-pond', 232)
// The viewer's copies: the frame is baked in, so the dialog reveals painting and frame in one texture.
await framedPicture('bruce-painting-garden', 900)
await framedPicture('bruce-painting-pond', 900)
await picture('mannequin-bare', 410)
await picture('mannequin-tutu', 410)
await picture('flower-bush', 594)
await picture('column', 314)
await picture('pillow-red', 336)
await picture('ribbon-blue', 96)
// Cheese's Corner (tools/cheese-corner-art.py draws the masters), x2; the viewer opens the full-size frames.
await picture('cheese-tag', 650)
await picture('cheese-card', 213)
await picture('cheese-shark-framed', 400)
await picture('cheese-pigeons-framed', 560)
await picture('mannequin-cheese-trimmed', 380)
await picture('cheese-cap', 260)
await picture('portrait-cheese', 391)
for (const name of ['shark', 'pigeons']) await sharp(src(`cheese-${name}-framed`)).png({ compressionLevel: 9 }).toFile(join(out, `cheese-${name}-viewer.png`))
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
  // The entrance mirror uses the web's 64 px cells from its 256 px canvas strip.
  'room-gem': svg(64, 64, '<circle cx="32" cy="32" r="15" fill="#7a1f3a" stroke="#d9a441" stroke-width="5"/>'),
  'room-gem-lit': svg(64, 64, '<defs><radialGradient id="h"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="64" height="64" fill="url(#h)"/><circle cx="32" cy="32" r="20" fill="#ffd9ec" stroke="#d9a441" stroke-width="5"/>'),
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
  // The oval mirror's glass (0.7911 wide per high, lua/atelier.lua M.MIRROR.glass): the blue wash and two soft
  // streaks along the art's own stripes, inside the ellipse.
  'glass-sheen': svg(79.11, 100, `<defs><linearGradient id="m" gradientUnits="userSpaceOnUse" x1="91.21" y1="24.81" x2="-12.10" y2="75.19"><stop offset="0.18" stop-color="#fff" stop-opacity="0"/><stop offset="0.24" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.31" stop-color="#fff" stop-opacity="0"/><stop offset="0.58" stop-color="#fff" stop-opacity="0"/><stop offset="0.62" stop-color="#fff" stop-opacity="0.18"/><stop offset="0.67" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><ellipse cx="39.555" cy="50" rx="39.555" ry="50" fill="rgb(190,220,245)" fill-opacity="0.18"/><ellipse cx="39.555" cy="50" rx="39.555" ry="50" fill="url(#m)"/>`),
  // .atelier-door-glow: an ellipse 50% x 42% at 50% 34% fading out by 72%, in the door's arched box.
  'door-glow': svg(70, 100, `<defs><radialGradient id="d" gradientUnits="userSpaceOnUse" cx="35" cy="34" r="35" gradientTransform="translate(35 34) scale(1 1.2) translate(-35 -34)">` +
    `<stop offset="0" stop-color="rgb(255,236,170)" stop-opacity="0.55"/><stop offset="0.72" stop-color="rgb(255,236,170)" stop-opacity="0"/></radialGradient></defs>` +
    `<path d="M0 34A35 34 0 0 1 70 34L70 92A5.6 8 0 0 1 64.4 100L5.6 100A5.6 8 0 0 1 0 92Z" fill="url(#d)"/>`),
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
// .atelier-sparkle span: an eight-point star in each SPARKLE_TINTS colour (its drop-shadow is clipped
// away by its own clip-path, so none is drawn), 24 px, scaled down for the smaller ones.
;['#fbd99a', '#f7a8c4', '#fff4dc'].forEach((tint, i) => {
  CONTROLS[`sparkle-${i}`] = svg(24, 24, `<polygon points="12,0 14.88,9.12 24,12 14.88,14.88 12,24 9.12,14.88 0,12 9.12,9.12" fill="${tint}"/>`, '0 0 24 24')
})
CONTROLS.stamp = STAMP_SVG.replace('<svg ', '<svg width="42" height="48" ')
for (const [name, body] of Object.entries(CONTROLS)) {
  await sharp(Buffer.from(body)).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  names.push(name)
}

mkdirSync(join(app, 'main/atelier'), { recursive: true })
// Extruded borders: filtering at a picture's edge reads its own edge colour, not a neighbour's (the
// hairlines across the mirror and closet) or the gap (the 8 px white quad stretched to a whole close-up
// faded towards its edges, leaving brighter strips round the dim).
writeFileSync(join(app, 'main/atelier/atelier.atlas'), names.map((n) => `images {\n  image: "/assets/atelier/${n}.png"\n}\n`).join('') +
  'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
console.log(`wrote ${names.length} images to assets/atelier and main/atelier/atelier.atlas`)

// AtelierLoading.tsx's curtain, for main/atelier/loading.gui (its own atlas): the maroon ground with its
// glow, the dress form (viewBox 240 x 300, drawn 202.8 css px wide at 390 x 844), the bow, the needle and
// the stitches' marching dashes (stroke-dasharray 7 6, -26 every 1.4 s) as a flipbook of 13 frames.
const SEAM = 'M 96 74 C 84 96 82 122 96 150 C 101 160 101 168 94 178 L 70 238 Q 120 252 170 238 L 146 178 C 139 168 139 160 144 150 C 158 122 156 96 144 74 Q 120 66 96 74 Z'
const loading = join(out, 'loading')
mkdirSync(loading, { recursive: true })
const loadingNames = []
const art = (name, w, h, view, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${view}">${body}</svg>`))
  .png({ compressionLevel: 9 }).toFile(join(loading, `${name}.png`)).then(() => loadingNames.push(name))
// radial-gradient(ellipse 55% 45% at 50% 18%, rgb(255 236 226 / 16%), transparent 70%), #3a0707
await art('ground', 195, 422, '0 0 390 844', `<defs><radialGradient id="g" gradientUnits="userSpaceOnUse" cx="195" cy="151.92" r="214.5" gradientTransform="translate(195 151.92) scale(1 ${379.8 / 214.5}) translate(-195 -151.92)">` +
  `<stop offset="0" stop-color="rgb(255,236,226)" stop-opacity="0.16"/><stop offset="0.7" stop-color="rgb(255,236,226)" stop-opacity="0"/></radialGradient></defs>` +
  `<rect width="390" height="844" fill="#3a0707"/><rect width="390" height="844" fill="url(#g)"/>`)
const PX = 3 * 202.8 / 240 // px per viewBox unit at 3x
await art('form', Math.round(240 * PX), Math.round(300 * PX), '0 0 240 300', `<g fill="#fbe3d3" stroke="#e8c4ad" stroke-width="1.5">` +
  `<circle cx="120" cy="42" r="8"/><rect x="114" y="48" width="12" height="20" rx="4"/><path d="${SEAM}"/><rect x="117" y="244" width="6" height="34" rx="2"/>` +
  `<path d="M 120 274 L 94 292 M 120 274 L 146 292 M 120 274 L 120 294" fill="none" stroke="#c9905f" stroke-width="5" stroke-linecap="round"/></g>`)
// The bow about its knot (120, 62): drawn in a 60 x 30 box from (90, 47).
await art('bow', Math.round(60 * PX), Math.round(30 * PX), '90 47 60 30', `<g fill="#d7322f"><path d="M 120 62 L 100 52 Q 94 62 100 72 Z M 120 62 L 140 52 Q 146 62 140 72 Z"/><circle cx="120" cy="62" r="4.5"/></g>`)
// The needle points along +x from its eye; drawn in a 32 x 8 box from (-16, -4).
await art('needle', Math.round(32 * PX), Math.round(8 * PX), '-16 -4 32 8', `<path d="M -14 0 L 12 -1.6 L 15 0 L 12 1.6 Z" fill="#e7e7ef"/><ellipse cx="-9" cy="0" rx="2.6" ry="0.9" fill="#3a0707"/>`)
// The stitches over the seam's box (66..174 x 62..256), at 2x.
const SPX = 2 * 202.8 / 240
for (let i = 0; i < 13; i++) {
  await art(`stitch-${i}`, Math.round(108 * SPX), Math.round(194 * SPX), '66 62 108 194',
    `<path d="${SEAM}" fill="none" stroke="#f7a8c4" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="7 6" stroke-dashoffset="${-2 * i}"/>`)
}
writeFileSync(join(app, 'main/atelier/loading.atlas'),
  loadingNames.filter((n) => !n.startsWith('stitch-')).map((n) => `images {\n  image: "/assets/atelier/loading/${n}.png"\n}\n`).join('') +
  `animations {\n  id: "stitches"\n${Array.from({ length: 13 }, (_, i) => `  images {\n    image: "/assets/atelier/loading/stitch-${i}.png"\n  }\n`).join('')}  playback: PLAYBACK_LOOP_FORWARD\n  fps: 9\n}\n`)
console.log(`wrote the loading curtain's ${loadingNames.length} images and main/atelier/loading.atlas`)

// The owner's closet pieces (assets/closet) are added to the rigs and the atelier atlas by
// tools/export-closet-pieces.mjs, which needs the rig exports above; run it after them.
if (!process.env.NO_CLOSET_PIECES) execFileSync(process.execPath, [join(app, 'tools/export-closet-pieces.mjs')], { stdio: 'inherit' })
