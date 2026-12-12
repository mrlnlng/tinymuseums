// The mini-games' art for main/gui/minigames.atlas (minigames/, sketchguess/, colorgame/ in apps/web):
// the bunny, computer and dice from the web's own images, the pencil from BunnyArtist.tsx, the star,
// tick and cross the web draws as text, the desktop's three app icons (.gamedesktop-icon, rendered by
// Chromium from the same CSS so the gradients and glyphs match), and one white disc that every rounded
// box is sliced from. All at 3x.
// Run from anywhere: node apps/visitor-defold/tools/export-minigames.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const out = join(app, 'assets/minigames')
mkdirSync(out, { recursive: true })
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = (name, tier = 'x3') => join(repo, 'apps/web/public/immutable', (manifest.images[name][tier] ?? manifest.images[name].x2).src)

const png = (name) => join(out, `${name}.png`)
// Widths in CSS px (museum.css): .bunny-artist 70, .sketchbook-computer 112, .sketchbook-dice 34.
await sharp(immutable('sketchguess/bunny')).resize({ width: 210 }).png().toFile(png('bunny'))
await sharp(immutable('bunny-right', 'x2')).resize({ width: 210 }).png().toFile(png('bunny-cheer'))
await sharp(immutable('sketchguess/computer')).resize({ width: 336 }).png().toFile(png('computer'))
await sharp(immutable('sketchguess/dice')).resize({ width: 102 }).png().toFile(png('dice'))

const svgs = {
  // A 144 px disc: sliced 9 ways at 72 px, then scaled per node so its corners take any radius.
  round: '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><circle cx="72" cy="72" r="72" fill="#fff"/></svg>',
  pencil: `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="27" viewBox="0 0 40 12">
    <rect x="6" y="2" width="28" height="8" rx="1.5" fill="#f2b233" stroke="#5d3218" stroke-width="1.4"/>
    <rect x="30" y="2" width="6" height="8" rx="1.5" fill="#f5a3b8" stroke="#5d3218" stroke-width="1.4"/>
    <path d="M6 2 L0 6 L6 10 Z" fill="#fae3c0" stroke="#5d3218" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M0 6 L2.4 4.6 L2.4 7.4 Z" fill="#5d3218"/></svg>`,
  star: '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24"><path fill="#fff" d="M12 1.8l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.6l-6.3 3.6 1.5-7.1L1.8 9.2 9 8.4z"/></svg>',
  tick: '<svg xmlns="http://www.w3.org/2000/svg" width="78" height="78" viewBox="0 0 26 26"><path d="M5 13.5l5 5L21 7" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cross: '<svg xmlns="http://www.w3.org/2000/svg" width="78" height="78" viewBox="0 0 26 26"><path d="M6.5 6.5l13 13M19.5 6.5l-13 13" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>',
}
for (const [name, svg] of Object.entries(svgs)) await sharp(Buffer.from(svg)).png().toFile(png(name))

// .gamedesktop-icon, as the web draws it, with each app's glyph (minigames/registry.ts).
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 400, height: 120 }, deviceScaleFactor: 3 })
await page.setContent(`<style>
  body { margin: 0; background: transparent; display: flex; gap: 10px; padding: 10px; }
  i { width: 56px; height: 56px; border-radius: 14px; display: grid; place-items: center; font-style: normal;
      background: linear-gradient(145deg, #ffd9e4, #ffa1bd); color: #fff; font-size: 28px; line-height: 1;
      box-shadow: inset 0 0 0 2px rgb(255 255 255 / 50%); font-family: system-ui, sans-serif; }
  i.color { background: conic-gradient(from 210deg, #f7b267, #f4845f, #d95d81, #8e7dbe, #5aa9b5, #f7b267); }
</style><i id="sketch">✎</i><i id="color" class="color">◐</i><i id="pond">\u{1F3A3}</i>`)
for (const id of ['sketch', 'color', 'pond']) {
  await page.locator(`#${id}`).screenshot({ path: png(`icon-${id}`), omitBackground: true })
}
await browser.close()

// icon-odyssey.png is drawn by tools/export-odyssey.mjs (it needs the artist's sail art), but listed here so the
// atlas keeps it when this script rewrites the file.
const names = ['round', 'bunny', 'bunny-cheer', 'pencil', 'computer', 'dice', 'star', 'tick', 'cross', 'icon-sketch', 'icon-color', 'icon-pond', 'icon-odyssey']
writeFileSync(join(app, 'main/gui/minigames.atlas'), names.map((n) => `images {\n  image: "/assets/minigames/${n}.png"\n}\n`).join(''))
console.log(`wrote assets/minigames/{${names.join(',')}}.png and main/gui/minigames.atlas`)
