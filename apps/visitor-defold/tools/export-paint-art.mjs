// Hand-painted paint-feature art (warm uneven brown outlines, gouache grain, honey-wood palette, daubs with two highlight
// dashes; see apps/web/public/assets/home/paint-stained-palette.png and pond/forest-noticeboard.png).
// Renders assets/paint-art/*.png at 3x, writes assets/paint-art/paintart.atlas and lua/paint_art.lua.
// Fill layers are white so a GUI node's colour tints them; line layers are static. Run: node tools/export-paint-art.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(app, 'assets/paint-art')
mkdirSync(OUT, { recursive: true })
const S = 3
const BR = '#6b3f2b', BR2 = '#8a5a3c', CREAM = '#fff6e2', CREAM2 = '#ffe9c2', HONEY = '#e9a94d', HONEY2 = '#d98f33'
const CRIM = '#c22252', CRIME = '#8e1438', PINK = '#ffa0be', PINKE = '#e0709a', YEL = '#ffef83', YELE = '#d8a41c', GRN = '#cfe8d6', GRNE = '#7fb38f'
let sd = 7
const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 }
const f = (n) => n.toFixed(1)
function blob(cx, cy, r, { n = 9, j = .13, sx = 1, sy = .92 } = {}) {
  const pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + rnd() * .25, rr = r * (1 + (rnd() - .5) * 2 * j); return [cx + Math.cos(a) * rr * sx, cy + Math.sin(a) * rr * sy] })
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n]
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`
  }
  return d + 'Z'
}
const defs = (seed = 4, w = 3.2) => `<defs>
  <filter id="wob" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="${seed}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${w}"/></filter>
  <filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/></filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .26  0 0 0 0 .15  0 0 0 .5 -.18"/></filter>
</defs>`
const hl = (cx, cy, r, o = .55) => `<path d="M${f(cx - r * .55)} ${f(cy - r * .4)}l${f(r * .38)} ${f(-r * .16)}M${f(cx - r * .7)} ${f(cy - r * .05)}l${f(r * .26)} ${f(-r * .1)}" stroke="#fff" stroke-width="${f(Math.max(1.6, r * .13))}" stroke-linecap="round" opacity="${o}" fill="none"/>`
const rrect = (x, y, w, h, r, fill, stroke, sw, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${stroke ? `stroke="${stroke}" stroke-width="${sw}"` : ''} ${extra}/>`
const grainOver = (w, h, r) => `<rect width="${w}" height="${h}" rx="${r}" filter="url(#grain)" opacity=".5"/>`

const ASSETS = {}   // name -> { w, h, slice?, svg }
const add = (name, w, h, body, o = {}) => { ASSETS[name] = { w, h, ...o, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * (o.px || S)}" height="${h * (o.px || S)}">${defs(o.seed || 4, o.wob || 3.2)}${body}</svg>` } }

// ---- 9-slice frames ----
add('sheet9', 120, 120, `<g filter="url(#wob)">${rrect(6, 6, 108, 108, 40, CREAM, BR, 5)}</g><clipPath id="c"><rect x="6" y="6" width="108" height="108" rx="40"/></clipPath><g clip-path="url(#c)">${grainOver(120, 120, 0)}</g>`, { slice: 44 })
{ // honey-wood palette board with grain
  const grain = Array.from({ length: 7 }, (_, i) => `<path d="M14 ${20 + i * 13}q20 -5 36 0t34 0 22 2" stroke="${HONEY2}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".55"/>`).join('')
  add('board9', 120, 120, `<g filter="url(#wob)">${rrect(6, 6, 108, 108, 30, HONEY, BR, 4.6)}${grain}</g>`, { slice: 36 })
}
add('cradle9', 80, 96, `<g filter="url(#wob)">${rrect(5, 5, 70, 86, 24, CREAM2, BR, 3.8)}<path d="M18 80h44" stroke="#e6cf9f" stroke-width="3.2" stroke-linecap="round"/></g>`, { slice: 28 })
add('card9', 80, 80, `<g filter="url(#wob)">${rrect(4, 4, 72, 72, 22, CREAM2, BR, 3.4)}</g>`, { slice: 24 })
add('card9_light', 80, 80, `<g filter="url(#wob)">${rrect(4, 4, 72, 72, 22, '#fffaf0', '#d8b98c', 3)}</g>`, { slice: 24 })
for (const [n, fill, edge, sw] of [['pill_crimson', CRIM, CRIME, 3.6], ['pill_cream', CREAM2, BR, 3.6], ['pill_pink', PINK, PINKE, 3.4], ['pill_yellow', YEL, YELE, 3.4], ['pill_green', GRN, GRNE, 3.2]]) {
  add(n, 120, 60, `<g filter="url(#wob)">${rrect(4, 4, 112, 52, 26, fill, edge, sw)}<path d="M26 16h36" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".3"/></g>`, { slice: 30 })
}

// ---- round things ----
add('disc_cream', 56, 56, `<g filter="url(#wob)"><path d="${blob(28, 31, 22, { n: 10, j: .03, sy: 1 })}" fill="#e6cf9f"/><path d="${blob(28, 28, 22, { n: 10, j: .03, sy: 1 })}" fill="${CREAM}" stroke="${BR}" stroke-width="3.4"/></g>`)
add('disc_crimson', 56, 56, `<g filter="url(#wob)"><path d="${blob(28, 31, 22, { n: 10, j: .03, sy: 1 })}" fill="${CRIME}"/><path d="${blob(28, 28, 22, { n: 10, j: .03, sy: 1 })}" fill="${CRIM}" stroke="${CRIME}" stroke-width="3.4"/></g>`)
add('x_brown', 28, 28, `<path d="M6 6l16 16M22 6L6 22" stroke="${BR}" stroke-width="4" stroke-linecap="round" filter="url(#wob)"/>`)
add('x_cream', 28, 28, `<path d="M6 6l16 16M22 6L6 22" stroke="#fff6e2" stroke-width="4" stroke-linecap="round" filter="url(#wob)"/>`)
add('check_white', 28, 24, `<path d="M4 13l6 6l14 -15" stroke="#fff" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`)
add('trash_brown', 32, 32, `<path d="M7 9h18l-2 17h-14zM12 9v-4h8v4" fill="none" stroke="${BR}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#wob)"/>`)
add('plus_brown', 28, 28, `<path d="M14 5v18M5 14h18" stroke="${BR}" stroke-width="4" stroke-linecap="round" filter="url(#wob)"/>`)
add('hole', 32, 24, `<g filter="url(#wob)"><ellipse cx="16" cy="12" rx="12" ry="8.5" fill="${CREAM}" stroke="${BR}" stroke-width="3.2"/></g>`)
add('handle', 64, 12, `<path d="M6 6q26 -5 52 0" stroke="#dcc7a0" stroke-width="7" stroke-linecap="round" fill="none"/>`)
add('sparkle', 28, 28, `<path d="M14 3q2 9 11 11q-9 2 -11 11q-2 -9 -11 -11q9 -2 11 -11Z" fill="#fff3b0" stroke="#e8b930" stroke-width="1.8" stroke-linejoin="round"/>`)
add('flower', 64, 52, `<g filter="url(#wob)"><ellipse cx="18" cy="38" rx="15" ry="8" transform="rotate(-30 18 38)" fill="#3d9a8a" stroke="${BR}" stroke-width="3"/><ellipse cx="46" cy="40" rx="15" ry="8" transform="rotate(25 46 40)" fill="#4aa898" stroke="${BR}" stroke-width="3"/>${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="32" cy="16" rx="6.5" ry="9" transform="rotate(${a} 32 24)" fill="#ffc2d4" stroke="${BR}" stroke-width="2.4"/>`).join('')}<circle cx="32" cy="24" r="4.6" fill="#ffd95a" stroke="${BR}" stroke-width="2"/></g>`)

// ---- daubs: white fill (tinted by the node), line, highlight, selection ring; four shapes ----
for (const [k, seed] of [['a', 11], ['b', 23], ['c', 37], ['d', 51]]) {
  sd = seed
  const p = blob(32, 28, 25, { j: .13 })
  add(`daub_${k}`, 64, 56, `<path d="${p}" fill="#fff" filter="url(#soft)"/>`, { wob: 2.2 })
  add(`daub_line_${k}`, 64, 56, `<path d="${p}" fill="none" stroke="${BR}" stroke-width="3" stroke-linejoin="round" filter="url(#soft)"/>`, { wob: 2.2 })
  sd = seed + 3
  add(`daub_ring_${k}`, 76, 68, `<path d="${blob(38, 34, 31, { j: .08 })}" fill="${PINK}" stroke="${CREAM}" stroke-width="3.4" filter="url(#soft)"/>`)
}
add('daub_hl', 64, 56, hl(32, 28, 25))
// daub b again for the mixing dish, where it is drawn about three times as big: clean edges, no wobble
const next = sd
sd = 23
const mixed = blob(32, 28, 25, { j: .13 })
sd = next
add('daub_mix', 64, 56, `<path d="${mixed}" fill="#fff"/>`, { px: 9 })
add('daub_line_mix', 64, 56, `<path d="${mixed}" fill="none" stroke="${BR}" stroke-width="2" stroke-linejoin="round"/>`, { px: 9 })
add('daub_hl_mix', 64, 56, hl(32, 28, 25), { px: 9 })
add('bowl_fill', 56, 56, `<path d="${blob(28, 28, 25, { n: 10, j: .035, sy: 1 })}" fill="#fff"/>`)
add('bowl_line', 56, 56, `<path d="${blob(28, 28, 25, { n: 10, j: .035, sy: 1 })}" fill="none" stroke="${BR}" stroke-width="3.2" stroke-linejoin="round" filter="url(#soft)"/>`)
add('bowl_ring', 68, 68, `<path d="${blob(34, 34, 31, { n: 10, j: .04, sy: 1 })}" fill="${PINK}" stroke="${CREAM}" stroke-width="3" filter="url(#soft)"/>`)
add('bowl_hl', 56, 56, hl(28, 28, 22, .42))
add('bowl_empty', 56, 56, `<path d="${blob(28, 28, 24, { n: 10, j: .03, sy: 1 })}" fill="none" stroke="#d2bb93" stroke-width="2.8" stroke-dasharray="5 5" stroke-linecap="round"/><path d="M21 28h14M28 21v14" stroke="#d2bb93" stroke-width="2.8" stroke-linecap="round"/>`)
add('pip_on', 12, 12, `<path d="${blob(6, 6, 4.2, { n: 6, j: .15, sy: 1 })}" fill="${BR}"/>`)
add('pip_off', 12, 12, `<path d="${blob(6, 6, 4.2, { n: 6, j: .15, sy: 1 })}" fill="#ecdcbc" stroke="#d9c49c" stroke-width="1.2"/>`)

// ---- tube: tinted body + static line layer + tinted label dot (viewBox centred on the tube) ----
const TV = (inner) => `<g transform="translate(22 44)" filter="url(#wob)">${inner}</g>`
add('tube_body', 44, 84, TV(`<path d="M-15 -26 L15 -26 L17 24 L-17 24Z" fill="#fff" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>`), { wob: 2.4 })
add('tube_line', 44, 84, TV(`<path d="M-15 -26 L15 -26 L17 24 L-17 24Z" fill="none" stroke="${BR}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M-10 -22 L-12 18" stroke="#fff" stroke-width="4.5" stroke-linecap="round" opacity=".38"/>
  <path d="M-18 24 L18 24 L15 36 L-15 36Z" fill="#f0dcb4" stroke="${BR}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M-9 28 v5 M0 28 v5 M9 28 v5" stroke="${BR2}" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="-10" y="-40" width="20" height="14" rx="4" fill="${CREAM}" stroke="${BR}" stroke-width="4"/>
  <ellipse cx="0" cy="-3" rx="9.5" ry="9" fill="${CREAM}" stroke="${BR}" stroke-width="2.6"/>`), { wob: 2.4 })
add('tube_dot', 44, 84, TV(`<ellipse cx="0" cy="-3" rx="4.2" ry="4" fill="#fff" stroke="${BR}" stroke-width="2"/>`), { wob: 2.4 })

// ---- render ----
const b = await chromium.launch()
const pg = await b.newPage({ deviceScaleFactor: 1 })
const meta = {}
for (const [name, a] of Object.entries(ASSETS)) {
  await pg.setContent(`<body style="margin:0;background:transparent">${a.svg}</body>`)
  await pg.locator('svg').screenshot({ path: join(OUT, name + '.png'), omitBackground: true })
  meta[name] = { w: a.w, h: a.h, ...(a.slice ? { slice: a.slice * S } : {}) }
}
await b.close()

// Examples for Ochre's canvas sizes, cropped from the museum's existing paintings.
const previews = [
  ['canvas_postcard', 'atelier/bruce-painting-garden.png', { left: 0, top: 215, width: 414, height: 310 }],
  ['canvas_study', 'atelier/bruce-painting-pond.png', { left: 0, top: 105, width: 232, height: 174 }],
  ['canvas_gallery', 'room/prop-midnight-study.png', { left: 28, top: 8, width: 108, height: 81 }],
]
for (const [name, source, crop] of previews) {
  await sharp(join(app, 'assets', source)).extract(crop).resize(192, 144).png().toFile(join(OUT, name + '.png'))
  meta[name] = { w: 64, h: 48 }
}

const names = Object.keys(meta)
writeFileSync(join(OUT, 'paintart.atlas'), names.map((n) => `images {\n  image: "/assets/paint-art/${n}.png"\n}\n`).join('') + 'extrude_borders: 2\n')
const lua = `-- Generated by tools/export-paint-art.mjs. Do not edit. Logical size (w, h in css px; textures are ${S}x) and the 9-slice border
-- in texture pixels for stretchable frames. Atlas: /assets/paint-art/paintart.atlas.
local M = { SCALE = ${S} }
M.art = {
${names.map((n) => `  ${n} = { w = ${meta[n].w}, h = ${meta[n].h}${meta[n].slice ? `, slice = ${meta[n].slice}` : ''} },`).join('\n')}
}
return M
`
writeFileSync(join(app, 'lua/paint_art.lua'), lua)
console.log(`wrote ${names.length} assets`)
