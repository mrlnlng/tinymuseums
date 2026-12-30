// The loft stair's two layers (main/hall/stair.go): the body, and the rail that is drawn in front of whoever climbs it.
// Painted from the game's own floor boards and carpet; drawn in the hall's room units (y down, floor feet at 900),
// two pixels to a unit, the pictures' top left at (556, 568). Run from anywhere:
//   node apps/visitor-defold/tools/export-loft-stair.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const assets = join(dirname(fileURLToPath(import.meta.url)), '../assets')
const BOX = { x: 556, y: 568, w: 876, h: 348 }
const OUTLINE = '#543425', RAIL = '#b17b50', LIGHT = '#dfb180', DEEP = '#8c5a38'
const SAGE = '#96a27b', SAGE_LOW = '#86916d', SAGE_DARK = '#66714f', SAGE_LIGHT = '#bcc49d'
const FLOOR = 900
// Where feet stand on each step, left to right: x from, x to, y.
const STEPS = [
  [616, 657, 872], [657, 698, 844], [698, 739, 816], [739, 780, 788], [780, 878, 760],
  [878, 919, 732], [919, 960, 704], [960, 1001, 676], [1001, 1042, 648], [1042, 1406, 620],
]
// A step's top is seen from a little above and to the left: its back edge lies up and left of its front one, and feet
// stand a third of the way back.
const BACK = [-11, -20], FRONT = 6.5
const SLOPE = 28 / 41

// A steady hand, not a ruler: the same wobble on every run.
let seed = 7
const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const n = (v) => v.toFixed(2)
function hand(points, closed = true, wobble = 0.55) {
  const out = []
  const last = closed ? points.length : points.length - 1
  for (let i = 0; i < last; i++) {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length]
    const long = Math.hypot(bx - ax, by - ay)
    const bends = Math.max(1, Math.round(long / 26))
    out.push([ax, ay])
    for (let k = 1; k < bends; k++) {
      const off = (random() - 0.5) * 2 * wobble
      out.push([ax + ((bx - ax) * k) / bends - ((by - ay) / long) * off, ay + ((by - ay) * k) / bends + ((bx - ax) / long) * off])
    }
  }
  if (!closed) out.push(points.at(-1))
  return 'M' + out.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + (closed ? 'Z' : '')
}
const shape = (points, fill, line = 1.7, extra = '') => {
  const d = hand(points)
  return `<path d="${d}" fill="${fill}" ${line ? `stroke="${OUTLINE}" stroke-width="${line}"` : ''} ${extra}/>`
}
const stroke = (points, colour, width, extra = '') => `<path d="${hand(points, false, 0.35)}" fill="none" stroke="${colour}" stroke-width="${width}" ${extra}/>`
// A filled shape with a texture over the colour, and its outline over both.
function painted(points, fill, texture, line = 1.7) {
  const d = hand(points)
  return `<path d="${d}" fill="${fill}"/><path d="${d}" fill="url(#${texture})" stroke="${OUTLINE}" stroke-width="${line}"/>`
}
const deep = ([x, y], t) => [x + BACK[0] * t, y + BACK[1] * t] // t: how far back, 0 the front edge, 1 the back
const ellipse = (x, y, rx, ry, a) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#shade)" opacity="${a}"/>`

// The board's lower edge: it and the handrail bend together, `up` above it. Each bend is eased over a few units.
const BENDS = [[668.3, 894], [811, 797], [868, 797], [1073, 657]]
const foot = (x) => 902 - SLOPE * (x - 657)
function along(x) {
  if (x <= BENDS[1][0]) return foot(x)
  if (x <= BENDS[2][0]) return 797
  if (x <= BENDS[3][0]) return 797 - SLOPE * (x - BENDS[2][0])
  return 657
}
function line(from, to, up) {
  const out = []
  for (let x = from; ; x = Math.min(to, x + 4)) {
    let y = 0
    for (const dx of [-9, -4.5, 0, 4.5, 9]) y += along(x + dx) / 5
    out.push([x, y - up])
    if (x === to) return out
  }
}
const smooth = (points, closed) => 'M' + points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + (closed ? 'Z' : '')

function post(x, top, bottom, w) {
  const h = w / 2
  return painted([[x - h, top], [x + h, top], [x + h, bottom], [x - h, bottom]], RAIL, 'grain-up', 1.6)
    + stroke([[x - h + 1.9, top + 3], [x - h + 1.9, bottom - 2]], LIGHT, 1.5, 'opacity="0.85"')
    + stroke([[x + h - 1.5, top + 3], [x + h - 1.5, bottom - 2]], DEEP, 1.6, 'opacity="0.55"')
}

function body() {
  let out = ''
  // On the floor under the open side, and at the foot.
  out += ellipse(720, 903, 118, 8, 0.5) + ellipse(845, 902, 26, 5, 0.6) + ellipse(1092, 902, 28, 5, 0.6) + ellipse(1392, 902, 28, 5, 0.6)
  // The slender legs, with a curved brace at each side of their heads.
  const legs = [[845, 790], [1092, 652], [1392, 652]]
  for (const [x, top] of legs) {
    for (const side of [-1, 1]) {
      if (x === 1392 && side === 1) continue
      const at = (r, a) => [x + side * (4 + 38 - r * Math.cos(a)), top + 35 - r * Math.sin(a)]
      const arc = (r) => [0, 1, 2, 3, 4, 5, 6].map((i) => at(r, (i / 6) * (Math.PI / 2)))
      if (x !== 845) out += painted([...arc(38), ...arc(32).reverse()], DEEP, 'grain', 1.4)
    }
    out += post(x, top, FLOOR - 4, 9)
    out += painted([[x - 9, FLOOR - 6], [x + 9, FLOOR - 6], [x + 10, FLOOR + 2], [x - 10, FLOOR + 2]], RAIL, 'grain', 1.6)
    out += stroke([[x - 7, FLOOR - 4], [x + 7, FLOOR - 4]], LIGHT, 1.3)
  }

  // Risers and tops, the runner over both.
  const R0 = 0.17, R1 = 0.86
  STEPS.forEach(([x0, x1, y], i) => {
    const top = y + FRONT, below = i ? STEPS[i - 1][2] + FRONT : FLOOR + FRONT - 1
    const riser = (a, b) => [deep([x0, below], a), deep([x0, top], a), deep([x0, top], b), deep([x0, below], b)]
    const tread = (a, b, end = x1) => [deep([x0, top], a), deep([end, top], a), deep([end, top], b), deep([x0, top], b)]
    out += painted(riser(0, 1), DEEP, 'grain-up', 1.5)
    out += painted(tread(0, 1), LIGHT, 'grain', 1.5)
    out += painted(riser(R0, R1), SAGE_LOW, 'cloth', 1.1)
    const last = i === STEPS.length - 1, end = last ? x1 - 3 : x1 - 0.5
    out += painted(tread(R0, R1, end), SAGE, 'cloth', 1.1)
    // The runner's woven borders, on over the edge of each step.
    for (const t of [R0 + 0.14, R1 - 0.13]) {
      out += stroke([deep([x0 + 0.4, top], t), deep([end - 1, top], t)], SAGE_LIGHT, 1.25, 'opacity="0.95"')
      out += stroke([deep([x0, below - 1], t), deep([x0, top], t)], SAGE_LIGHT, 1.1, 'opacity="0.6"')
    }
    // Where the step above shades this one, and the light on the fold.
    if (!last) out += `<path d="${smooth([deep([x1 - 9, top], R0), deep([x1, top], R0), deep([x1, top], R1), deep([x1 - 9, top], R1)], true)}" fill="${SAGE_DARK}" opacity="0.38"/>`
    out += stroke([deep([x0 + 1.2, top], R0 + 0.03), deep([x0 + 1.2, top], R1 - 0.03)], '#cfd6b4', 1.7, 'opacity="0.8"')
  })

  // One warm board along the whole front: its top is cut to the steps, its lower edge one eased line.
  const cut = [[610, FLOOR + 4]]
  for (const [x0, x1, y] of STEPS) cut.push([x0 - 0.5, cut.at(-1)[1]], [x0 - 0.5, y + FRONT], [x1, y + FRONT])
  cut.shift()
  cut[0] = [615.5, FLOOR + 4]
  const under = line(655, 1406, 0).reverse()
  const board = [...cut, ...under, [654, FLOOR + 4]]
  const d = smooth(board, true)
  out += `<path d="${d}" fill="url(#board)"/><path d="${d}" fill="url(#grain-slope)" mask="url(#slopes)"/><path d="${d}" fill="url(#grain)" mask="url(#flats)"/>`
  out += `<path d="${smooth(line(672, 1403, 3.6), false)}" fill="none" stroke="${DEEP}" stroke-width="4.4" opacity="0.5"/>`
  out += `<path d="${smooth(line(672, 1403, 8.6), false)}" fill="none" stroke="${LIGHT}" stroke-width="1.5" opacity="0.75"/>`
  out += `<path d="${d}" fill="none" stroke="${OUTLINE}" stroke-width="2.1"/>`
  // A step's own edge: a light lip a little past the board, with its shadow on it.
  for (const [x0, x1, y] of STEPS) {
    const t = y + FRONT
    out += `<path d="${smooth([[x0 + 1, t + 6], [x1 - 1, t + 6]], false)}" stroke="${OUTLINE}" stroke-width="3" opacity="0.28"/>`
    out += shape([[x0 - 3, t - 0.8], [x1 + 0.6, t - 0.8], [x1 + 0.6, t + 4.4], [x0 - 2.4, t + 4.4]], LIGHT, 1.5)
    out += stroke([[x0 - 0.6, t + 0.9], [x1 - 1.5, t + 0.9]], '#f0cf9f', 1.2)
  }
  return out
}

const UP = 73 // the handrail over the board's lower edge
function rail() {
  let out = ''
  const handrail = (x) => line(x, x, UP)[0][1]
  // Spindles: one to a step, evenly on along the flats, each with a turned bead.
  const spindles = STEPS.flatMap(([x0, x1, y]) => {
    const count = Math.max(1, Math.round((x1 - x0) / 41))
    return Array.from({ length: count }, (_, i) => [x0 + ((x1 - x0) * (i + 0.5)) / count, y + FRONT])
  })
  for (const [x, y] of spindles) {
    if (Math.abs(x - 1396) < 14 || x < 630) continue
    const top = handrail(x), mid = (top + y) / 2 + 1
    out += `<ellipse cx="${n(x + 2)}" cy="${n(y + 0.3)}" rx="5" ry="1.5" fill="${OUTLINE}" opacity="0.35"/>`
    out += shape([[x - 1.9, top], [x + 1.9, top], [x + 2.1, y + 0.5], [x - 2.1, y + 0.5]], RAIL, 1.35)
    out += stroke([[x - 0.7, top + 4], [x - 0.7, y - 1]], LIGHT, 1.1)
    out += `<ellipse cx="${n(x)}" cy="${n(mid)}" rx="3.6" ry="4.6" fill="${RAIL}" stroke="${OUTLINE}" stroke-width="1.3"/>`
    out += `<ellipse cx="${n(x - 1)}" cy="${n(mid - 1.3)}" rx="1.1" ry="1.7" fill="${LIGHT}"/>`
  }
  // One handrail from the first post to the last.
  const over = line(626, 1396, UP + 4.6), below = line(626, 1396, UP - 4.6).reverse()
  const d = smooth([...over, ...below], true)
  out += `<path d="${d}" fill="${RAIL}"/><path d="${d}" fill="url(#grain-slope)" mask="url(#slopes)"/><path d="${d}" fill="url(#grain)" mask="url(#flats)"/>`
  out += `<path d="${smooth(line(628, 1394, UP - 2.7), false)}" fill="none" stroke="${DEEP}" stroke-width="2.6" opacity="0.55"/>`
  out += `<path d="${smooth(line(628, 1394, UP + 2.4), false)}" fill="none" stroke="${LIGHT}" stroke-width="2.2"/>`
  out += `<path d="${d}" fill="none" stroke="${OUTLINE}" stroke-width="1.9" stroke-linejoin="round"/>`
  // The two posts: at the foot, and the finished one at the end of the deck.
  for (const [x, top, bottom] of [[626, handrail(626) - 5, 899], [1396, 582, 652]]) {
    out += post(x, top, bottom, 12.5)
    out += shape([[x - 8.6, top - 2.6], [x + 8.6, top - 2.6], [x + 7.6, top + 3], [x - 7.6, top + 3]], LIGHT, 1.6)
    out += shape([[x - 8, bottom - 9], [x + 8, bottom - 9], [x + 8.4, bottom], [x - 8.4, bottom]], RAIL, 1.5)
    out += `<circle cx="${x}" cy="${n(top - 6)}" r="5.4" fill="${RAIL}" stroke="${OUTLINE}" stroke-width="1.7"/>`
    out += `<ellipse cx="${x - 1.6}" cy="${n(top - 7.8)}" rx="1.9" ry="1.5" fill="#f0cf9f"/>`
  }
  return out
}

// A picture's dark marks alone, in `ink`, as a data url: how far each pixel is below the picture's light tone.
async function marks(file, crop, ink, strength, width, height) {
  const { data, info } = await sharp(join(assets, file)).extract(crop).flatten({ background: '#fff' }).greyscale().normalise()
    .raw().toBuffer({ resolveWithObject: true })
  const out = Buffer.alloc(info.width * info.height * 4)
  const colour = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16))
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * info.channels, o = (y * info.width + x) * 4
    const ends = Math.min(1, x / 5, (info.width - 1 - x) / 5) // so a tile's ends meet
    out.set(colour, o)
    out[o + 3] = Math.round((255 - data[i]) * strength * ends)
  }
  const png = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()
  return `<image href="data:image/png;base64,${png.toString('base64')}" width="${width}" height="${height}" preserveAspectRatio="none"/>`
}

// One board of the honey floor between its joints; the runner's weave is the sage carpet's own grain, much closer.
const wood = await marks('room/floor-honey.png', { left: 32, top: 162, width: 236, height: 18 }, OUTLINE, 0.3, 190, 15)
const cloth = await marks('room/carpet-sage.png', { left: 20, top: 94, width: 120, height: 14 }, SAGE_DARK, 0.42, 34, 5)
const slope = (Math.atan(SLOPE) * 180) / Math.PI
const pattern = (id, picture, w, h, turn) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse" patternTransform="rotate(${n(turn)})">${picture}</pattern>`
// The grain turns with the board: from the slopes' to the flats' across each bend.
const turns = [[797, 0], [825, 1], [854, 1], [882, 0], [1059, 0], [1087, 1]]
  .map(([x, flat]) => `<stop offset="${n(((x - BOX.x) / BOX.w) * 100)}%" stop-color="${flat ? '#fff' : '#000'}"/>`).join('')
const defs = `<defs>
  ${pattern('grain', wood, 190, 15, 0)}${pattern('grain-up', wood, 190, 15, 90)}${pattern('grain-slope', wood, 190, 15, -slope)}${pattern('cloth', cloth, 34, 5, 0)}
  <linearGradient id="board" x1="0" y1="620" x2="0" y2="905" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#be8759"/><stop offset="1" stop-color="${RAIL}"/></linearGradient>
  <radialGradient id="shade"><stop offset="0" stop-color="#2a1410" stop-opacity="0.75"/><stop offset="0.55" stop-color="#2a1410" stop-opacity="0.38"/><stop offset="1" stop-color="#2a1410" stop-opacity="0"/></radialGradient>
  <linearGradient id="turns" x1="${BOX.x}" y1="0" x2="${BOX.x + BOX.w}" y2="0" gradientUnits="userSpaceOnUse">${turns}</linearGradient>
  <mask id="flats" maskUnits="userSpaceOnUse" x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}"><rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" fill="url(#turns)"/></mask>
  <mask id="slopes" maskUnits="userSpaceOnUse" x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}"><rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" fill="#fff"/><rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" fill="url(#turns)" style="mix-blend-mode:difference"/></mask>
</defs>`

for (const [name, draw] of [['loft-body', body], ['loft-rail', rail]]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}" width="${BOX.w * 2}" height="${BOX.h * 2}" stroke-linejoin="round" stroke-linecap="round">${defs}${draw()}</svg>`
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(join(assets, `hall/${name}.png`))
  console.log(`wrote assets/hall/${name}.png ${BOX.w * 2}x${BOX.h * 2}`)
}
