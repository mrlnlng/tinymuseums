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
const pill = `<svg xmlns="http://www.w3.org/2000/svg" width="51" height="51"><rect width="51" height="51" rx="25.5" fill="${SCRIPT}" fill-opacity="0.1"/></svg>`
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
const phone = `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 64 64">
  <rect x="20" y="8" width="24" height="48" rx="5" fill="none" stroke="currentColor" stroke-width="3"/>
  <circle cx="32" cy="50" r="2.2" fill="currentColor" stroke="none"/>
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
for (const [name, svg] of Object.entries({ settings: button, panel, close, arrow, more, entrance, 'speaker-on': speaker(true), 'speaker-off': speaker(false), 'slider-knob': knob, 'slider-track': bar('#efefef', '#b2b2b2'), 'slider-fill': bar(SCRIPT, '#9c4c64'), pill, 'hint-card': hintCard, 'swipe-hand': hand, 'swipe-chevron': chevron, 'screen-turn-phone': phone })) {
  await sharp(Buffer.from(svg)).png().toFile(join(app, `assets/ui/${name}.png`))
}
await sharp(join(app, 'assets/ui/arrow.png')).flop().toFile(join(app, 'assets/ui/arrow-left.png'))
// Opaque, so RGB: half the memory of the RGBA it would otherwise be.
await sharp(Buffer.from(backdrop)).removeAlpha().png({ compressionLevel: 9 }).toFile(join(app, 'assets/ui/viewer-backdrop.png'))
// The owl's column (.wt-column) and the no-photos mark (.wt-no-photos), as the web loads them.
await sharp(immutable('pedestal')).png().toFile(join(app, 'assets/ui/pedestal.png'))
await sharp(join(repo, 'apps/web/public/immutable', manifest.images['icon-no-photos'].x1?.src ?? manifest.images['icon-no-photos'].x2.src)).png().toFile(join(app, 'assets/ui/no-photos.png'))
const ui = ['settings', 'panel', 'close', 'arrow', 'arrow-left', 'more', 'pedestal', 'no-photos', 'entrance', 'speaker-on', 'speaker-off', 'slider-knob', 'slider-track', 'slider-fill', 'pill', 'hint-card', 'swipe-hand', 'swipe-chevron', 'screen-turn-phone']
writeFileSync(join(app, 'main/gui/ui.atlas'), ui.map((n) => `images {\n  image: "/assets/ui/${n}.png"\n}\n`).join('') +
  'images {\n  image: "/assets/hall/plaque.png"\n}\n')
// The backdrop alone in its own atlas: one 780x1688 page, drawn only while the viewer is open.
writeFileSync(join(app, 'main/gui/viewer.atlas'), 'images {\n  image: "/assets/ui/viewer-backdrop.png"\n}\n')
console.log(`wrote assets/ui/{${ui.join(',')},viewer-backdrop}.png, main/gui/ui.atlas, main/gui/viewer.atlas`)
