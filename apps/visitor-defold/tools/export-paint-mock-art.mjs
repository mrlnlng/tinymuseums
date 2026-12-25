// The paint tubes, mixing dish, blob and little easel picture of the owner's painting handoff, cut into the layers the
// game tints. Run from apps/visitor-defold: node tools/export-paint-mock-art.mjs <handoff folder>
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const handoff = process.argv[2]
if (!handoff) throw new Error('Pass the painting handoff folder')
const OUT = 'assets/art-store/'
const png = (name, w, h, box, body) => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}">${body}</svg>`)).png().toFile(`${OUT}${name}.png`)

// Tube: base (white body, neck, cap outline), a tinted layer, then the lines on top. Drawn in that order.
const stall = await readFile(join(handoff, 'design-source/Stall.dc.html'), 'utf8')
const svg = stall.match(/<svg width="31" height="62"[\s\S]*?<\/svg>/)[0]
const [body, band, marks, neck, cap, ridges] = [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1])
if (!ridges) throw new Error('The tube drawing changed')
const PLUM = '#70243A', TUBE = [198, 378, '90.95 10 134.1 256']
const path = (d, more) => `<path d="${d}" stroke-linejoin="round" ${more}/>`
await png('tube_base', ...TUBE, path(body, `fill="none" stroke="${PLUM}" stroke-width="7"`) + path(body, 'fill="#FEFAF1"')
  + path(neck, 'fill="#5A4A44"') + path(cap, `fill="${PLUM}" stroke="${PLUM}" stroke-width="6"`))
const tinted = (fill) => [band, marks, cap].map((d) => path(d, `fill="${fill}"`)).join('')
await png('tube_fill', ...TUBE, tinted('#fff'))
await png('tube_line', ...TUBE, path(band, `fill="none" stroke="${PLUM}" stroke-width="3"`) + path(ridges, 'fill="#5A4A44"'))
const pigments = await readFile('lua/paint_pigments.lua', 'utf8')
for (const [, id, a, b, c] of pigments.matchAll(/id = (\d+),[^\n]*?sheen = \{ "(#\w+)", "(#\w+)", "(#\w+)" \}/g)) {
  await png(`irid_${id}`, ...TUBE, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/>
    <stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>${tinted('url(#g)')}`)
}

// Dish: 236x196 with its 6 px lip.
await png('dish', 708, 606, '0 0 236 202', `<defs>
  <radialGradient id="g" gradientUnits="userSpaceOnUse" cx="94" cy="69" r="133"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#F3E9DC"/></radialGradient>
  <mask id="m"><rect width="236" height="202" fill="#fff"/><ellipse cx="118" cy="90" rx="114" ry="94" fill="#000"/></mask></defs>
  <ellipse cx="118" cy="104" rx="118" ry="98" fill="#CFA584"/><ellipse cx="118" cy="98" rx="118" ry="98" fill="${PLUM}"/>
  <ellipse cx="118" cy="98" rx="114" ry="94" fill="url(#g)"/><ellipse cx="118" cy="98" rx="114" ry="94" fill="${PLUM}" fill-opacity=".08" mask="url(#m)"/>`)

// Blob: CSS corners 55% 45% 52% 48% / 48% 56% 44% 52% as four arcs.
const blob = (x, y, w, h) => `M${x} ${y + h * .48}A${w * .55} ${h * .48} 0 0 1 ${x + w * .55} ${y}A${w * .45} ${h * .56} 0 0 1 ${x + w} ${y + h * .56}
  A${w * .52} ${h * .44} 0 0 1 ${x + w * .48} ${y + h}A${w * .48} ${h * .52} 0 0 1 ${x} ${y + h * .48}Z`
const BLOB = [420, 354, '0 0 140 118']
await png('mix_fill', ...BLOB, `<path d="${blob(2, 2, 136, 114)}" fill="#fff"/>`)
await png('mix_line', ...BLOB, `<defs><mask id="m"><rect width="140" height="118" fill="#fff"/><path d="${blob(-6, -6, 132, 110)}" fill="#000"/></mask></defs>
  <path d="${blob(4, 4, 132, 110)}" fill="#000" fill-opacity=".12" mask="url(#m)"/>
  <path d="${blob(2, 2, 136, 114)}" fill="none" stroke="#4A2C22" stroke-width="4"/>
  <rect x="30" y="24" width="34" height="9" rx="4.5" fill="#fff" fill-opacity=".55" transform="rotate(-24 47 28.5)"/>
  <rect x="24" y="42" width="18" height="7" rx="3.5" fill="#fff" fill-opacity=".45" transform="rotate(-24 33 45.5)"/>`)

const hills = stall.match(/<svg width="76" height="80"[^>]*>([\s\S]*?)<\/svg>/)[1]
await png('start_hills', 228, 240, '0 0 76 80', hills)
