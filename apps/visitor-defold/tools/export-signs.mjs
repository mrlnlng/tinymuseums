// The signposts' parts (lua/signs.lua POST) for main/signs/, at 2 px to a room unit.
// Run from anywhere: node apps/visitor-defold/tools/export-signs.mjs
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const INK = '#4b2a20', CREAM = '#fff6e0'
const save = (name, w, h, body) => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`,
)).png().toFile(join(app, `assets/signs/${name}.png`))

// A board that points right, and its twin: a coloured edge round a cream face. main/signs/blade.go stretches the middle.
const COLOURS = { red: ['#c8344f', '#8f1f38'], green: ['#3d9468', '#256546'], navy: ['#3f55a5', '#27366f'], yellow: ['#efae35', '#b87818'], pink: ['#ee7ba0', '#b94c73'], sky: ['#56b0dd', '#2f7ba6'] }
for (const [name, [face, side]] of Object.entries(COLOURS)) {
  const shape = (y) => `M10 ${8 + y}H198L232 ${50 + y}L198 ${92 + y}H10Z`
  const body = `<path d="${shape(8)}" fill="${side}" stroke="${INK}" stroke-width="6"/><path d="${shape(0)}" fill="${face}" stroke="${INK}" stroke-width="6"/>
    <path d="M22 20H192L216 50L192 80H22Z" fill="${CREAM}"/><path d="M22 20H192L196 25H22Z" fill="#fff"/>`
  await save(`blade-${name}-right`, 240, 108, body)
  await save(`blade-${name}-left`, 240, 108, `<g transform="translate(240 0) scale(-1 1)">${body}</g>`)
}

await save('pole', 32, 64, `<rect width="32" height="64" fill="${INK}"/><rect x="6" width="20" height="64" fill="#5c6fb8"/><rect x="9" width="5" height="64" fill="#93a3dd"/><rect x="21" width="5" height="64" fill="#41508f"/>`)
await save('pole-foot', 128, 44, `<path d="M34 6H94L98 24H120V40H8V24H30Z" fill="#41508f" stroke="${INK}" stroke-width="6"/><path d="M38 11H60L58 24H36Z" fill="#93a3dd"/>`)

// The marquee: a yellow arrow set with bulbs sweeps behind a blue frame whose cream face takes the room's name.
const bulbs = (from, to, n) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1), x = from[0] + (to[0] - from[0]) * t, y = from[1] + (to[1] - from[1]) * t
  return `<circle cx="${x}" cy="${y}" r="7" fill="#fff8d2" stroke="#b87818" stroke-width="3"/>`
}).join('')
await save('marquee', 560, 248, `
  <path d="M8 26L112 10L142 60L120 172L330 196L338 176L388 212L326 240L330 222L88 204Z" fill="#b87818" stroke="${INK}" stroke-width="7"/>
  <path d="M8 18L112 6L142 54L120 164L330 188L338 170L388 206L326 234L330 214L88 196Z" fill="#f4b73c" stroke="${INK}" stroke-width="6"/>
  ${bulbs([30, 34], [96, 178], 8)}${bulbs([120, 182], [318, 202], 10)}
  <rect x="222" y="196" width="116" height="42" rx="10" fill="#3f55a5" stroke="${INK}" stroke-width="6"/><path d="M226 210H334M226 224H334" stroke="#93a3dd" stroke-width="4"/>
  <path d="M84 36Q310 2 548 24L516 174Q300 196 110 174Z" fill="#27366f" stroke="${INK}" stroke-width="7"/>
  <path d="M84 28Q310 -4 548 16L516 166Q300 188 110 166Z" fill="#3f55a5" stroke="${INK}" stroke-width="6"/>
  <path d="M104 42Q310 14 526 32L500 152Q300 172 124 152Z" fill="${CREAM}" stroke="#93a3dd" stroke-width="4"/>`)

const images = ['dobo/label_cream', 'dobo/arrow_down_yellow', 'dobo/arrow_up_red', 'dobo/arrow_down_red', 'hall-fx/glow',
  ...['marquee', 'pole', 'pole-foot', ...Object.keys(COLOURS).flatMap((c) => [`blade-${c}-left`, `blade-${c}-right`])].map((n) => `signs/${n}`)]
writeFileSync(join(app, 'main/signs/signs.atlas'), images.map((n) => `images {\n  image: "/assets/${n}.png"\n}\n`).join('') + 'extrude_borders: 2\n')
console.log('wrote assets/signs sprites, main/signs/signs.atlas')
