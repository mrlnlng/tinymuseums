// The interface art for main/gui/, drawn from the web player's own shapes and colours
// (SettingsMenu.tsx gear, globals.css --script #c22252 and --wall #fff1d2) at 3x.
// Run from anywhere: node apps/visitor-defold/tools/export-ui.mjs
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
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
for (const [name, svg] of Object.entries({ settings: button, panel })) {
  await sharp(Buffer.from(svg)).png().toFile(join(app, `assets/ui/${name}.png`))
}
writeFileSync(join(app, 'main/gui/ui.atlas'), ['settings', 'panel'].map((n) => `images {\n  image: "/assets/ui/${n}.png"\n}\n`).join(''))
console.log('wrote assets/ui/settings.png, assets/ui/panel.png, main/gui/ui.atlas')
