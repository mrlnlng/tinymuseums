// The painting viewer's own art: the web's backdrop (wallpaper, gradients, one soft beam), its
// drop-shadow ring, the .wt-actions pill, the velvet rope and the basket. Read-only against apps/web.
// Run from anywhere: node apps/visitor-defold/scripts/export-viewer-gui.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = (name, tier = 'x3') => join(repo, 'apps/web/public/immutable', manifest.images[name][tier].src)
const dataUri = async (file) => `data:image/png;base64,${(await sharp(file).png().toBuffer()).toString('base64')}`

// .wt-backdrop and .wt-beam at one screen (museum.css:426-465). W/H are CSS px; the 2x phone exports
// keep the web's 7 px blur at their device size. The beam is one soft cone: width min(92%,560 px), height
// 64%, polygon 41/59% at the top to the full width at the bottom. The warm glow's CSS "ellipse 72% 40%"
// gives radii, so the SVG gradient is r=100% scaled by 0.72 x 0.4 (r=50% drew it half size).
const wall = await sharp(immutable('hall/wallpaper')).metadata()
// The viewer's own swags (the owner's art), not the hall's curtain strip.
const curtainFile = join(app, 'assets/ui/viewer-curtain.png')
const curtain = await sharp(curtainFile).metadata()
async function backdrop(W, H, scale = 1) {
  const tileH = 240 * wall.height / wall.width
  // Twice the web's .wt-valance (13cqh, 60-118 px): the owner's swags read better large.
  const valH = Math.min(236, Math.max(120, 0.26 * H))
  const valW = valH * curtain.width / curtain.height
  const beamW = Math.min(0.92 * W, 560), beamH = 0.64 * H, beamX = (W - beamW) / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="wall" width="240" height="${tileH}" patternUnits="userSpaceOnUse"><image width="240" height="${tileH}" xlink:href="${await dataUri(immutable('hall/wallpaper'))}"/></pattern>
    <pattern id="val" x="${(W - valW) / 2}" width="${valW}" height="${valH}" patternUnits="userSpaceOnUse"><image width="${valW}" height="${valH}" xlink:href="${await dataUri(curtainFile)}"/></pattern>
    <radialGradient id="vig" cx="50%" cy="45%" r="70.7%"><stop offset="58%" stop-color="#16020a" stop-opacity="0"/><stop offset="100%" stop-color="#16020a" stop-opacity="0.42"/></radialGradient>
    <radialGradient id="warm" cx="50%" cy="46%" r="100%" gradientTransform="translate(0.5 0.46) scale(0.72 0.4) translate(-0.5 -0.46)"><stop offset="0" stop-color="#ffce8c" stop-opacity="0.22"/><stop offset="70%" stop-color="#ffce8c" stop-opacity="0"/></radialGradient>
    <linearGradient id="top" x2="0" y2="1"><stop offset="0" stop-color="#ffc480" stop-opacity="0.12"/><stop offset="0.4" stop-color="#ffc480" stop-opacity="0"/></linearGradient>
    <linearGradient id="bottom" x2="0" y2="1"><stop offset="0.78" stop-color="#260410" stop-opacity="0"/><stop offset="1" stop-color="#260410" stop-opacity="0.36"/></linearGradient>
    <linearGradient id="beam" x2="0" y2="1"><stop offset="0" stop-color="#fff4d6" stop-opacity="0.276"/><stop offset="0.55" stop-color="#fff4d6" stop-opacity="0.092"/><stop offset="1" stop-color="#fff4d6" stop-opacity="0"/></linearGradient>
    <filter id="blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${7}"/></filter>
    <filter id="drop" x="-5%" y="-5%" width="110%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#240410" flood-opacity="0.22"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#741633"/>
  <rect width="${W}" height="${H}" fill="url(#wall)"/>
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
  <rect width="${W}" height="${H}" fill="url(#warm)"/>
  <rect width="${W}" height="${H}" fill="url(#top)"/>
  <rect width="${W}" height="${H}" fill="url(#bottom)"/>
  <polygon filter="url(#blur)" fill="url(#beam)" points="${beamX + 0.41 * beamW},0 ${beamX + 0.59 * beamW},0 ${beamX + beamW},${beamH} ${beamX},${beamH}"/>
  <rect filter="url(#drop)" width="${W}" height="${valH}" fill="url(#val)"/>
</svg>`
  return sharp(Buffer.from(svg)).removeAlpha().png({ compressionLevel: 9 }).toBuffer()
}
await sharp(await backdrop(390, 844, 2)).toFile(join(app, 'assets/ui/viewer-backdrop.png'))
await sharp(await backdrop(1877.328125, 1056, 1)).toFile(join(app, 'assets/ui/viewer-backdrop-wide.png'))

// .wt-frame filter: drop-shadow(0 10px 16px rgb(30 3 12 / 0.45)), as a ring so the 9-slice centre is
// transparent and the shadow cannot show as a dark rectangle behind the frame.
const shadow = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
  <defs><filter id="b" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter></defs>
  <path fill="#000" fill-rule="evenodd" filter="url(#b)" d="M24 24 H104 V104 H24 Z M44 44 H84 V84 H44 Z"/>
</svg>`
await sharp(Buffer.from(shadow)).png().toFile(join(app, 'assets/ui/frame-shadow-ring.png'))

// .button's 999 px ground, drawn white so a node colour tints it (sliced 20 px corners at 3x).
const button = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" rx="72" fill="#fff"/></svg>`
await sharp(Buffer.from(button)).png().toFile(join(app, 'assets/ui/button.png'))
// .wt-rope::before: 80.37% wide, aspect 1.2427, over the rope's height; the web's rope@3x.
await sharp(immutable('rope')).png().toFile(join(app, 'assets/ui/rope.png'))
// .wt-shop-icon: the web's basket at 1.25em, ink.
await sharp(join(repo, 'apps/web/public/immutable', manifest.images['icon-basket'].x2.src))
  .resize(114, 102).png().toFile(join(app, 'assets/ui/basket.png'))

writeFileSync(join(app, 'main/gui/viewer.atlas'), [
  'viewer-backdrop', 'viewer-backdrop-wide', 'frame-shadow-ring', 'button', 'rope', 'basket',
].map((n) => `images {\n  image: "/assets/ui/${n}.png"\n}\n`).join(''))
console.log('wrote viewer backdrop (390/375/wide), frame-shadow-ring, button, rope, basket and viewer.atlas')
