// The art for main/sheets/ (the account and bug-report cards, the help guide) and the settings panel's
// Account and Bug Report icons, drawn from the web's own shapes and colours (globals.css .bug-report-*,
// .button, .account-*; SettingsMenu.tsx icons) at 3x, and the help-center booth as the web loads it.
// Run from anywhere: node apps/visitor-defold/tools/export-sheets.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const immutable = (name) => join(repo, 'apps/web/public/immutable', manifest.images[name].x2.src)
const SCRIPT = '#c22252', WALL = '#fff1d2'
const svg = (w, h, body, viewBox = `0 0 ${w / 3} ${h / 3}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}">${body}</svg>`

const art = {
  // .bug-report-card: --wall, 18 px corners. Sliced at 20 px.
  card: svg(120, 120, `<rect width="40" height="40" rx="18" fill="${WALL}"/>`),
  // Its shadow, 0 12px 40px rgba(70,45,25,.28): a 40 px blur is a gaussian of sd 20, laid 50 px round the card.
  'card-shadow': svg(480, 480, `<filter id="b" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="20"/></filter>
    <rect x="50" y="50" width="60" height="60" rx="18" fill="rgb(70,45,25)" fill-opacity="0.28" filter="url(#b)"/>`),
  // .bug-report-input: #fffaf0, a 2 px rgba(139,86,65,.22) border, 10 px corners; focused, the border is --script.
  input: svg(72, 72, `<rect x="1" y="1" width="22" height="22" rx="9" fill="#fffaf0" stroke="rgb(139,86,65)" stroke-opacity="0.22" stroke-width="2"/>`),
  'input-focus': svg(72, 72, `<rect x="1" y="1" width="22" height="22" rx="9" fill="#fffaf0" stroke="${SCRIPT}" stroke-width="2"/>`),
  // .button pills, 42 px tall: --pink; .quiet a 2 px rgba(139,86,65,.25) ring; .account-danger rgba(192,83,58,.55).
  'pill-pink': svg(252, 126, `<rect width="84" height="42" rx="21" fill="#ffa1bd"/>`),
  'pill-quiet': svg(252, 126, `<rect x="1" y="1" width="82" height="40" rx="20" fill="none" stroke="rgb(139,86,65)" stroke-opacity="0.25" stroke-width="2"/>`),
  'pill-danger': svg(252, 126, `<rect x="1" y="1" width="82" height="40" rx="20" fill="none" stroke="rgb(192,83,58)" stroke-opacity="0.55" stroke-width="2"/>`),
  // Scrims, the caret and the underlines are tinted from white.
  dot: svg(12, 12, `<rect width="4" height="4" fill="#fff"/>`),
  // SettingsMenu.tsx: the cat in a ring, and the beetle cut out of a disc, 28 px in --script.
  'icon-account': svg(84, 84, `<circle cx="37.5" cy="37.5" r="34.78" fill="none" stroke="${SCRIPT}" stroke-width="5.24"/>
    <path fill="${SCRIPT}" transform="translate(37.5 37.5) scale(0.8547) translate(-43.75 -43.75)" d="M 29.15625 22.6875 L 32.515625 23.730469 L 37.679688 30.441406 L 49.824219 30.441406 L 54.46875 24.246094 L 56.796875 22.6875 L 58.863281 22.953125 L 60.671875 25.015625 L 63.515625 31.738281 L 66.097656 44.136719 L 73.335938 43.101562 L 72.816406 44.398438 L 66.359375 45.429688 L 66.097656 48.527344 L 73.589844 48.527344 L 73.851562 49.558594 L 66.097656 49.824219 L 65.328125 52.921875 L 73.070312 54.46875 L 73.589844 55.765625 L 64.550781 54.46875 L 62.222656 58.34375 L 58.34375 61.453125 L 53.699219 63.515625 L 46.460938 64.8125 L 38.972656 64.550781 L 31.738281 62.738281 L 27.605469 60.417969 L 24.5 57.3125 L 22.953125 54.214844 L 14.167969 56.027344 L 14.429688 54.46875 L 22.171875 52.921875 L 21.402344 49.824219 L 13.648438 49.558594 L 13.914062 48.527344 L 21.402344 48.527344 L 21.140625 45.429688 L 14.683594 44.398438 L 14.167969 43.101562 L 21.402344 44.136719 L 24.5 30.441406 L 27.082031 24.761719 L 29.15625 22.953125 Z"/>`, '0 0 75 75'),
  'icon-bug': svg(84, 84, `<mask id="m"><rect width="75" height="75" fill="white"/>
    <g stroke="black" stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M33,19 L28,13 M42,19 L47,13"/>
    <path d="M25,33 L16,29 M24,42 L14,42 M25,51 L16,56 M50,33 L59,29 M51,42 L61,42 M50,51 L59,56"/></g>
    <circle cx="37.5" cy="23.5" r="6.5" fill="black"/><ellipse cx="37.5" cy="43" rx="13.5" ry="16" fill="black"/>
    <path d="M37.5,30 V58" stroke="white" stroke-width="2.4"/></mask>
    <circle cx="37.5" cy="37.5" r="37.5" fill="${SCRIPT}" mask="url(#m)"/>`, '0 0 75 75'),
}

mkdirSync(join(app, 'assets/sheets'), { recursive: true })
for (const [name, body] of Object.entries(art)) await sharp(Buffer.from(body)).png().toFile(join(app, `assets/sheets/${name}.png`))
// museum.css .help-band: the booth (811x1039) cut into awning, middle and counter bands at 46.2% and 72.5%.
const booth = sharp(immutable('help-center'))
const { width, height } = await booth.metadata()
const cut = [0, Math.round(0.462 * height), Math.round(0.725 * height), height]
const bands = ['help-awning', 'help-middle', 'help-counter']
for (let i = 0; i < 3; i++) {
  await sharp(immutable('help-center')).extract({ left: 0, top: cut[i], width, height: cut[i + 1] - cut[i] }).png()
    .toFile(join(app, `assets/sheets/${bands[i]}.png`))
}
const names = [...Object.keys(art), ...bands]
// Extruded edges: the booth's bands and the pills stretch, and would sample their neighbours.
writeFileSync(join(app, 'main/sheets/sheets.atlas'), names.map((n) => `images {\n  image: "/assets/sheets/${n}.png"\n}\n`).join('') + 'extrude_borders: 2\n')
console.log(`wrote assets/sheets/{${names.join(',')}}.png (booth ${width}x${height}, bands at ${cut.join(',')}), main/sheets/sheets.atlas`)
