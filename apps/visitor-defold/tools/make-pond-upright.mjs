// Draws the art of upright fishing (main/pond/upright.lua) from the pond's own pictures: the pond seen from its edge,
// each character's paw on the rod, and the handheld's round button. Usage: node tools/make-pond-upright.mjs
import { readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const pond = new URL('../assets/pond/', import.meta.url), out = fileURLToPath(new URL('upright/', pond))
mkdirSync(out, { recursive: true })
const uri = (f) => `data:image/png;base64,${readFileSync(new URL(`${f}.png`, pond)).toString('base64')}`
const im = (f, x, y, w, h, c = '') => `<image href="${uri(f)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" ${c}/>`
const draw = (name, w, h, k, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * k}" height="${h * k}" viewBox="0 0 ${w} ${h}">${body}</svg>`), { unlimited: true }).png().toFile(`${out}${name}.png`)

// The pond, 366 x 410: lua/pondupright.lua's points are in these px.
const shore = 'M0 156C40 134 110 130 183 130S326 134 366 156V410H0Z'
// The pond room's water strokes, stretched over this pond.
const strokes = await sharp(fileURLToPath(new URL('scene.png', pond))).extract({ left: 560, top: 915, width: 900, height: 190 }).resize(852, 568, { fit: 'fill' }).png().toBuffer()
await draw('up-pond', 366, 410, 2, `<defs><linearGradient id="w" x2="0" y2="1"><stop stop-color="#9be6fa"/><stop offset=".55" stop-color="#5cc9ee"/><stop offset="1" stop-color="#3b9fd6"/></linearGradient><clipPath id="c"><path d="${shore}"/></clipPath></defs>
${im('scene', -116, -128, 599, 405)}${im('bridge', 92, 48, 182, 84)}<path d="${shore}" fill="#47702b" transform="translate(0 -6)"/>
<g clip-path="url(#c)"><rect y="126" width="366" height="284" fill="url(#w)"/><image href="data:image/png;base64,${strokes.toString('base64')}" x="-30" y="126" width="426" height="284" preserveAspectRatio="none" opacity=".55"/></g>
${im('lily-variety', 46, 148, 44, 19)}${im('lily-pad', 248, 144, 62, 36)}${im('lily-variety', 300, 238, 78, 38)}${im('lily-pad', -34, 202, 104, 64)}
${im('amb-cattail', -12, 98, 50, 66)}${im('amb-cattail', 330, 98, 50, 66)}${im('amb-front-0-1', -30, 358, 426, 66)}`)

// Paws: the arm in each angler picture, cut off at the shoulder and turned to come up from the bottom of the screen.
// box: where the arm is in the picture; cut, tip and root are in px of that box drawn three times larger.
const PAWS = {
  bunny: { size: [412, 600], at: [225, 281], cut: '262,105 520,105 520,345 290,345 290,312 262,300', tip: [458, 275], root: [262, 205] },
  cat: { size: [487, 600], at: [275, 285], cut: '187,78 460,78 460,330 288,330 284,300 268,282 187,250', tip: [443, 265], root: [187, 165] },
  otter: { size: [451, 600], at: [261, 284], cut: '228,60 470,60 470,345 326,345 322,328 270,290 225,240', tip: [455, 265], root: [226, 150] },
  bruce: { size: [483, 600], at: [265, 296], cut: '222,98 460,98 460,360 322,360 308,350 262,328 250,310 222,200', tip: [440, 290], root: [235, 215] },
  cheese: { size: [479, 600], at: [272, 320], cut: '285,18 495,18 495,370 295,370 298,262 255,185 240,160', tip: [400, 355], root: [265, 95] },
}
for (const [kind, p] of Object.entries(PAWS)) {
  const turn = -130 - Math.atan2(p.tip[1] - p.root[1], p.tip[0] - p.root[0]) * 180 / Math.PI
  await draw(`up-paw-${kind}`, 150, 170, 3, `<clipPath id="a"><polygon points="${p.cut}"/></clipPath><g transform="translate(24 24) rotate(${turn}) scale(.45) translate(${-p.tip[0]} ${-p.tip[1]})"><g clip-path="url(#a)">${im(`angler-${kind}`, -3 * p.at[0], -3 * p.at[1], 3 * p.size[0], 3 * p.size[1])}</g></g>`)
}
await draw('up-button', 158, 167, 2, '<circle cx="79" cy="88" r="79" fill="#d9708d"/><circle cx="79" cy="88" r="73" fill="#8f183c"/><circle cx="79" cy="79" r="73" fill="#d9476f"/><path fill="#c22252" d="M6 79A73 73 0 0 1 152 79A73 73 0 0 1 6 79Z" transform="matrix(1 0 0 .95 0 7.6)"/>')
