// The wallet toast's and the guest board's art for main/gui/economy.atlas, drawn from the web's own
// shapes at 3x: the stamp (economy/lib/stamp.ts STAMP_SVG), the toast pill (CoinToast.module.css: --wall,
// a 0 8px 24px shadow), a plain pill tinted per use (.guestboard-button), the sticky note's curled foot
// (.sticky-note::after clip-path), the guest board's arrow, and the board itself as a bundled resource
// (assets/guestboard, loaded only while the board is open). Noto Sans (the notes' font) comes from the
// system's fonts-noto-core (OFL). Run from anywhere: node apps/visitor-defold/tools/export-economy-ui.mjs
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { STAMP_SVG } from '../../web/src/features/economy/lib/stamp.ts'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const web = join(app, '../web/public/assets/guestboard')
const out = join(app, 'assets/economy')
mkdirSync(out, { recursive: true })
mkdirSync(join(app, 'assets/guestboard'), { recursive: true })

// 26 css px at 3x, the stamp kept to its own aspect (object-fit: contain).
await sharp(Buffer.from(STAMP_SVG.replace('<svg ', '<svg width="68" height="78" '))).png().toFile(join(out, 'stamp.png'))
// The toast: a cream pill (radius 999) over its soft shadow; sliced so only the middle stretches.
const S = 3, R = 21 * S, PAD = 30 * S
const pill = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * R + 2 * PAD + 6}" height="${2 * R + 2 * PAD}">
  <defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${12 * S / 2}"/></filter></defs>
  <rect x="${PAD}" y="${PAD + 8 * S}" width="${2 * R + 6}" height="${2 * R}" rx="${R}" fill="rgb(70,45,25)" fill-opacity="0.24" filter="url(#s)"/>
  <rect x="${PAD}" y="${PAD}" width="${2 * R + 6}" height="${2 * R}" rx="${R}" fill="#fff1d2"/>
</svg>`
await sharp(Buffer.from(pill)).png().toFile(join(out, 'toast.png'))
// A white pill, tinted by the node (the guest board's buttons, the error line).
const round = `<svg xmlns="http://www.w3.org/2000/svg" width="126" height="120"><rect width="126" height="120" rx="60" fill="#fff"/></svg>`
await sharp(Buffer.from(round)).png().toFile(join(out, 'pill.png'))
// The curl under a note: #ebe1e3, the clip-path's polygon over the note's width.
const curl = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="30" viewBox="0 0 100 100" preserveAspectRatio="none">
  <polygon fill="#ebe1e3" points="0,0 100,0 100,24 97.4,76 83.4,76 50,28 16.6,76 4.7,100 2.6,76 0,24"/></svg>`
await sharp(Buffer.from(curl)).png().toFile(join(out, 'curl.png'))
copyFileSync(join(web, 'arrow-left.png'), join(out, 'board-arrow.png'))
await sharp(join(web, 'board.png')).png().toFile(join(app, 'assets/guestboard/board.png'))
for (const [from, to] of [['NotoSans-Regular.ttf', 'NotoSans-Regular.ttf'], ['NotoSans-Bold.ttf', 'NotoSans-Bold.ttf']]) {
  copyFileSync(join('/usr/share/fonts/truetype/noto', from), join(app, 'assets/fonts', to))
  copyFileSync('/usr/share/doc/fonts-noto-core/copyright', join(app, 'assets/fonts/NotoSans-OFL.txt'))
}
// The hidden coin (hall/scene/coin.ts, the hall atlas's coin) and CoinFound's coin and faded urn, from the
// phone (@2x) pictures the page loads; the urn is drawn at 45% opacity, so 600 px wide is plenty.
const manifest = JSON.parse(readFileSync(join(app, '../web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = join(app, '../web/public/immutable')
copyFileSync(join(app, '../web/public/assets/coin.png'), join(app, 'assets/hall/coin.png'))
await sharp(join(immutable, manifest.images['coin-large'].x2.src)).png().toFile(join(out, 'coin-large.png'))
await sharp(join(immutable, manifest.images['pedestal-5-large'].x2.src)).resize({ width: 600 }).png().toFile(join(out, 'coin-urn.png'))
const images = ['stamp', 'toast', 'pill', 'curl', 'board-arrow', 'coin-large', 'coin-urn']
writeFileSync(join(app, 'main/gui/economy.atlas'), images.map((n) => `images {\n  image: "/assets/economy/${n}.png"\n}\n`).join(''))
console.log(`wrote assets/economy/{${images.join(',')}}.png, assets/guestboard/board.png, assets/hall/coin.png, main/gui/economy.atlas`)
