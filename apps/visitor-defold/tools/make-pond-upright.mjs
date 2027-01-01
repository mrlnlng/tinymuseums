// Draws the art of upright fishing (main/pond/upright.lua) from the pond's own pictures: the far bank and the
// pond seen from its edge, each character's paw on the rod, and the round button. Usage: node tools/make-pond-upright.mjs
import { readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const pond = new URL('../assets/pond/', import.meta.url), out = fileURLToPath(new URL('upright/', pond))
mkdirSync(out, { recursive: true })
const uri = (f) => `data:image/png;base64,${readFileSync(new URL(`${f}.png`, pond)).toString('base64')}`
const im = (f, x, y, w, h, c = '') => `<image href="${uri(f)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" ${c}/>`
const draw = (name, w, h, k, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * k}" height="${h * k}" viewBox="0 0 ${w} ${h}">${body}</svg>`), { unlimited: true }).png().toFile(`${out}${name}.png`)

// The far bank, and the pond in its grass: main/pond/upright.lua stretches the second down to the window's bottom edge.
await draw('up-back', 366, 312, 2, im('scene', -216, -62, 958.6, 647.5))
// The pond room's water strokes, stretched over this pond.
const strokes = await sharp(fileURLToPath(new URL('scene.png', pond))).extract({ left: 560, top: 915, width: 900, height: 190 }).resize(852, 1000, { fit: 'fill' }).png().toBuffer()
const grass = await sharp(fileURLToPath(new URL('scene.png', pond))).extract({ left: 0, top: 760, width: 350, height: 589 }).png().toBuffer()
const png = (b) => `data:image/png;base64,${b.toString('base64')}`
const edge = 'M183 46C262 44 330 62 348 130C366 210 364 330 340 410C318 474 250 494 183 494S48 474 26 410C2 330 0 210 18 130C36 62 104 44 183 46Z'
await draw('up-pond', 366, 620, 2, `<defs><linearGradient id="w" x2="0" y2="1"><stop stop-color="#9be6fa"/><stop offset=".55" stop-color="#5cc9ee"/><stop offset="1" stop-color="#3b9fd6"/></linearGradient><linearGradient id="f" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".07" stop-color="#fff"/></linearGradient><mask id="m"><rect width="366" height="620" fill="url(#f)"/></mask><clipPath id="c"><path d="${edge}"/></clipPath></defs>
<image href="${png(grass)}" width="366" height="620" preserveAspectRatio="none" mask="url(#m)"/><path d="${edge}" fill="#47702b" transform="translate(0 -7)"/>
<g clip-path="url(#c)"><rect width="366" height="620" fill="url(#w)"/><image href="${png(strokes)}" x="-30" y="46" width="426" height="450" preserveAspectRatio="none" opacity=".55"/></g>
${im('lily-variety', 60, 84, 48, 21)}${im('lily-pad', 262, 92, 62, 37)}${im('lily-variety', 286, 300, 74, 36)}${im('lily-pad', 8, 232, 84, 52)}
${im('amb-cattail', 0, 36, 50, 70)}${im('amb-cattail', 318, 352, 54, 84)}${im('amb-cattail', -8, 380, 54, 84)}`)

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
