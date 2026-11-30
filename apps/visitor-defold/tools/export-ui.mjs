// The interface art for main/gui/, drawn from the web player's own shapes and colours
// (SettingsMenu.tsx gear, globals.css --script #c22252 and --wall #fff1d2) at 3x, and the painting viewer's
// (artwork/components/Walkthrough.tsx, styles/museum.css .wt-*).
// Run from anywhere: node apps/visitor-defold/tools/export-ui.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = (name) => join(repo, 'apps/web/public/immutable', manifest.images[name].x2.src)
const dataUri = async (file) => `data:image/png;base64,${(await sharp(file).png().toBuffer()).toString('base64')}`
const SCRIPT = '#c22252', WALL = '#fff1d2'
const GEAR = 'M32 14H43L45 22L49 24L57 22L63 32L57 38L57 42L63 48L57 58L49 55L45 57L43 65H32L30 57L26 55L18 58L12 48L18 42V38L12 32L18 22L26 24L30 22Z'

// The settings button: a cream ring round the pink face, the gear cut out of it showing cream.
const button = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 75 75">
  <mask id="m"><rect width="75" height="75" fill="white"/><path fill="black" d="${GEAR}" transform="translate(0 -2)"/><circle cx="37.5" cy="37.5" r="9" fill="white"/></mask>
  <circle cx="37.5" cy="37.5" r="37.5" fill="${WALL}"/>
  <circle cx="37.5" cy="37.5" r="33" fill="${SCRIPT}" mask="url(#m)"/>
</svg>`
// The settings panel, sliced 9 ways: cream with a faint pink edge and 18 px corners (x3).
const panel = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
  <rect x="1.5" y="1.5" width="141" height="141" rx="54" fill="${WALL}" stroke="${SCRIPT}" stroke-opacity="0.2" stroke-width="3"/>
</svg>`
// The viewer (museum.css): .wt-icon is a 34 px pink face in a 3 px cream ring with an 18 px cream X;
// .wt-nav the NavArrow polygon in --arrow #ffa75f; .wt-plaque-more MoreArrow in --script. Their round
// stroke runs past the viewBox, and inline SVG clips it there, so they fill their box edge to edge.
const close = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 40 40">
  <circle cx="20" cy="20" r="20" fill="${WALL}"/><circle cx="20" cy="20" r="17" fill="${SCRIPT}"/>
  <g transform="translate(11 11) scale(0.18)"><line x1="24" y1="24" x2="76" y2="76" stroke="${WALL}" stroke-width="18" stroke-linecap="round"/>
  <line x1="76" y1="24" x2="24" y2="76" stroke="${WALL}" stroke-width="18" stroke-linecap="round"/></g>
</svg>`
const arrow = `<svg xmlns="http://www.w3.org/2000/svg" width="168" height="246" viewBox="0 0 68 100">
  <polygon points="12,16 54,50 12,84" fill="#ffa75f" stroke="#ffa75f" stroke-width="22" stroke-linejoin="round"/>
</svg>`
const more = `<svg xmlns="http://www.w3.org/2000/svg" width="81" height="55" viewBox="0 0 100 68">
  <polygon points="16,12 50,54 84,12" fill="${SCRIPT}" stroke="${SCRIPT}" stroke-width="22" stroke-linejoin="round"/>
</svg>`
// The piece frame's soft drop shadow (.wt-frame filter: drop-shadow(0 10px 16px rgb(30 3 12 / 0.45))):
// a black square blurred 16 px, 9-sliced so it stretches to any framed piece. Its alpha is the shadow.
const shadow = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
  <defs><filter id="b" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter></defs>
  <rect x="40" y="40" width="48" height="48" fill="#000000" filter="url(#b)"/>
</svg>`
// .wt-backdrop over a 390x844 phone at 2x: --hall-wall under the wallpaper tile (240 px wide), the four
// gradients, the beam (.wt-beam, blurred 7 px) and the valance (.wt-valance, 13cqh tall, repeat-x).
const W = 390, H = 844
const wall = await sharp(immutable('hall/wallpaper')).metadata()
const curtain = await sharp(immutable('hall/curtain')).metadata()
const tileH = 240 * wall.height / wall.width, valH = Math.min(118, Math.max(60, 0.13 * H)), valW = valH * curtain.width / curtain.height
const beamW = Math.min(0.92 * W, 560), beamH = 0.64 * H, beamX = (W - beamW) / 2
const backdrop = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="wall" width="240" height="${tileH}" patternUnits="userSpaceOnUse"><image width="240" height="${tileH}" xlink:href="${await dataUri(immutable('hall/wallpaper'))}"/></pattern>
    <pattern id="val" x="${(W - valW) / 2}" width="${valW}" height="${valH}" patternUnits="userSpaceOnUse"><image width="${valW}" height="${valH}" xlink:href="${await dataUri(immutable('hall/curtain'))}"/></pattern>
    <radialGradient id="vig" cx="50%" cy="45%" r="70.7%"><stop offset="58%" stop-color="#16020a" stop-opacity="0"/><stop offset="100%" stop-color="#16020a" stop-opacity="0.42"/></radialGradient>
    <radialGradient id="warm" cx="50%" cy="46%" r="50%" gradientTransform="translate(0.5 0.46) scale(0.72 0.4) translate(-0.5 -0.46)"><stop offset="0" stop-color="#ffce8c" stop-opacity="0.22"/><stop offset="70%" stop-color="#ffce8c" stop-opacity="0"/></radialGradient>
    <linearGradient id="top" x2="0" y2="1"><stop offset="0" stop-color="#ffc480" stop-opacity="0.12"/><stop offset="0.4" stop-color="#ffc480" stop-opacity="0"/></linearGradient>
    <linearGradient id="bottom" x2="0" y2="1"><stop offset="0.78" stop-color="#260410" stop-opacity="0"/><stop offset="1" stop-color="#260410" stop-opacity="0.36"/></linearGradient>
    <linearGradient id="beam" x2="0" y2="1"><stop offset="0" stop-color="#fff4d6" stop-opacity="0.3"/><stop offset="0.55" stop-color="#fff4d6" stop-opacity="0.1"/><stop offset="1" stop-color="#fff4d6" stop-opacity="0"/></linearGradient>
    <filter id="blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3.5"/></filter>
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
for (const [name, svg] of Object.entries({ settings: button, panel, close, arrow, more, 'frame-shadow': shadow })) {
  await sharp(Buffer.from(svg)).png().toFile(join(app, `assets/ui/${name}.png`))
}
await sharp(join(app, 'assets/ui/arrow.png')).flop().toFile(join(app, 'assets/ui/arrow-left.png'))
// Opaque, so RGB: half the memory of the RGBA it would otherwise be.
await sharp(Buffer.from(backdrop)).removeAlpha().png({ compressionLevel: 9 }).toFile(join(app, 'assets/ui/viewer-backdrop.png'))
// The owl's column (.wt-column) and the no-photos mark (.wt-no-photos), as the web loads them.
await sharp(immutable('pedestal')).png().toFile(join(app, 'assets/ui/pedestal.png'))
await sharp(join(repo, 'apps/web/public/immutable', manifest.images['icon-no-photos'].x1?.src ?? manifest.images['icon-no-photos'].x2.src)).png().toFile(join(app, 'assets/ui/no-photos.png'))
const ui = ['settings', 'panel', 'close', 'arrow', 'arrow-left', 'more', 'frame-shadow', 'pedestal', 'no-photos']
writeFileSync(join(app, 'main/gui/ui.atlas'), ui.map((n) => `images {\n  image: "/assets/ui/${n}.png"\n}\n`).join('') +
  'images {\n  image: "/assets/hall/plaque.png"\n}\n')
// The backdrop alone in its own atlas: one 780x1688 page, drawn only while the viewer is open.
writeFileSync(join(app, 'main/gui/viewer.atlas'), 'images {\n  image: "/assets/ui/viewer-backdrop.png"\n}\n')
console.log(`wrote assets/ui/{${ui.join(',')},viewer-backdrop}.png, main/gui/ui.atlas, main/gui/viewer.atlas`)
