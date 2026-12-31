// The hall's red stair, seen from the front (lua/hall_shell.lua stairs): assets/hall/red-stair.png, 373 x 491 room units
// at twice the size it is mostly shown. Drawn from plain shapes; one step is repeated twelve times. Run from anywhere:
//   node apps/visitor-defold/tools/export-red-stair.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const out = join(dirname(fileURLToPath(import.meta.url)), '../assets/hall/red-stair.png')
const W = 498, H = 656, TOP = 115, FOOT = 650, STEPS = 12, MID = W / 2
const WOOD = '#a5663a', LIGHT = '#d99a68', DEEP = '#6b3820'

const mix = (a, b, y) => a + ((b - a) * (y - TOP)) / (FOOT - TOP)
// Half the width at a height: the stair, its carpet, and the two edges of the rail beside it narrow as they rise.
const stair = (y) => mix(155.5, 212, y)
const carpet = (y) => mix(104, 143.5, y)
const gold = (y) => mix(112, 154.5, y)
const n = (v) => v.toFixed(2)
const shape = (points, fill, extra = '') => `<path d="M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z" fill="${fill}" ${extra}/>`
const rect = (x, y, w, h, fill) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"/>`
// Between two half-widths, each a function of the height, on both sides or right across.
const across = (half, y0, y1, fill) => shape([[MID - half(y0), y0], [MID + half(y0), y0], [MID + half(y1), y1], [MID - half(y1), y1]], fill)
const sides = (from, to, y0, y1, fill) => [-1, 1].map((d) => shape(
  [[MID + d * from(y0), y0], [MID + d * to(y0), y0], [MID + d * to(y1), y1], [MID + d * from(y1), y1]], fill)).join('')

let body = ''
const step = (FOOT - TOP) / STEPS
for (let i = 0; i < STEPS; i++) {
  const y = TOP + i * step, nose = y + 0.41 * step, riser = nose + 3.2, end = y + step + 0.3
  const wide = () => stair(y + step / 2) + 1
  body += across(wide, y, nose, '#edd3a7') + across(wide, riser - 0.3, end, '#a87850')
  body += across(gold, y, end, '#d8a23c') + across(carpet, y, nose, '#962e4b') + across(carpet, riser - 0.3, end, '#5c162b')
  body += rect(MID - carpet(end), end - 1.2, 2 * carpet(end), 1.2, '#7d3140')
  body += across(wide, nose, riser, '#f8e6c3')
  // The string beside the step: open above the tread, wood below it.
  const edge = stair(y + step / 2)
  for (const d of [-1, 1]) {
    const x = d < 0 ? MID - edge - 11 : MID + edge
    body += rect(x, y, 11, step + 0.3, '#d8bd8a') + rect(x + (d < 0 ? 5 : 0), y, 6, step + 0.3, DEEP) + rect(x, nose + 8, 11, end - nose - 8, DEEP)
  }
}
// The handrails, running up into the posts at the top.
const inner = (y) => mix(164, 219, y), outer = (y) => mix(182, 241, y)
const between = (t) => (y) => inner(y) + (outer(y) - inner(y)) * t
body += sides(inner, outer, 70, 548, WOOD) + sides(between(0.3), between(0.62), 70, 548, LIGHT) + sides(inner, between(0.1), 70, 548, '#8a5130')

function post(x, y0, y1, w) {
  return rect(x, y0, w, y1 - y0, DEEP) + rect(x, y0, 7.5, y1 - y0, WOOD) + rect(x, y0 + 11, w, 3, '#4d2616')
    + rect(x - 5.5, y0, w + 11, 12.5, LIGHT) + rect(x - 5.5, y0 + 10, w + 11, 2.5, WOOD)
}
for (const x of [70, W - 70 - 31.5]) body += post(x, 0.5, 121, 31.5)
for (const x of [6, W - 6 - 31.5]) body += post(x, 535.5, 655.5, 31.5)

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="702" height="924" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${body}</svg>`
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(out)
console.log(out)
