// Draws the art of upright fishing (main/pond/upright.lua) from the pond's own pictures: the far bank and the
// pond seen from its edge, each character's paw on the rod, the round button and the catch's board. Usage: node tools/make-pond-upright.mjs
import { readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const pond = new URL('../assets/pond/', import.meta.url), out = fileURLToPath(new URL('upright/', pond))
mkdirSync(out, { recursive: true })
const uri = (f) => `data:image/png;base64,${readFileSync(new URL(`${f}.png`, pond)).toString('base64')}`
const im = (f, x, y, w, h, c = '') => `<image href="${uri(f)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" ${c}/>`
const draw = (name, w, h, k, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * k}" height="${h * k}" viewBox="0 0 ${w} ${h}">${body}</svg>`), { unlimited: true }).png().toFile(`${out}${name}.png`)

// The far bank, and the pond in its grass: main/pond/upright.lua stretches the second down to the window's bottom edge.
const flowers = (id, x, w, at) => `<linearGradient id="${id}" ${at}><stop stop-color="#fff"/><stop offset=".6" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="m${id}"><rect x="${x}" width="${w}" height="215" fill="url(#${id})"/><rect x="${x}" y="130" width="${w}" height="86" fill="url(#low)"/></mask>`
await draw('up-back', 366, 312, 2, `<defs><linearGradient id="low" x2="0" y2="1"><stop stop-color="#000" stop-opacity="0"/><stop offset=".9" stop-color="#000"/></linearGradient>${flowers('l', 0, 150, '')}${flowers('r', 226, 140, 'x1="1" x2="0"')}</defs>${im('scene', -216, -62, 958.6, 647.5)}
<g mask="url(#ml)">${im('scene', -30, -30, 640, 432.3)}</g><g mask="url(#mr)">${im('scene', -274, -30, 640, 432.3)}</g>`)
// The pond room's water strokes, stretched over this pond.
const strokes = await sharp(fileURLToPath(new URL('scene.png', pond))).extract({ left: 560, top: 915, width: 900, height: 190 }).resize(852, 1000, { fit: 'fill' }).png().toBuffer()
const grass = await sharp(fileURLToPath(new URL('scene.png', pond))).extract({ left: 0, top: 760, width: 350, height: 589 }).png().toBuffer()
const png = (b) => `data:image/png;base64,${b.toString('base64')}`
const edge = 'M183 46C262 44 330 62 348 130C366 210 364 330 340 410C318 474 250 494 183 494S48 474 26 410C2 330 0 210 18 130C36 62 104 44 183 46Z'
await draw('up-pond', 366, 620, 2, `<defs><linearGradient id="w" x2="0" y2="1"><stop stop-color="#9be6fa"/><stop offset=".55" stop-color="#5cc9ee"/><stop offset="1" stop-color="#3b9fd6"/></linearGradient><linearGradient id="f" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".07" stop-color="#fff"/></linearGradient><mask id="m"><rect width="366" height="620" fill="url(#f)"/></mask><clipPath id="c"><path d="${edge}"/></clipPath></defs>
<image href="${png(grass)}" width="366" height="620" preserveAspectRatio="none" mask="url(#m)"/><path d="${edge}" fill="#47702b" transform="translate(0 -7)"/>
<g clip-path="url(#c)"><rect width="366" height="620" fill="url(#w)"/><image href="${png(strokes)}" x="-30" y="46" width="426" height="450" preserveAspectRatio="none" opacity=".55"/></g>
${im('lily-variety', 60, 84, 48, 21)}${im('lily-pad', 262, 92, 62, 37)}${im('lily-variety', 286, 300, 74, 36)}${im('lily-pad', 8, 232, 84, 52)}
${im('forest-journal-stump', 2, 36, 78, 62)}${im('amb-cattail', 318, 352, 54, 84)}${im('amb-cattail', -8, 380, 54, 84)}`)

// Paws: one drawing in each character's coat, coming up from the bottom left. The mitt's middle is at (104, 50).
const PAWS = { bunny: ['#ffffff', '#f3dfe0'], cat: ['#34303a', '#4a4552'], otter: ['#a96a4b', '#c98d6b'], bruce: ['#f7e8c3', '#ecd19c'], cheese: ['#fbf4f0', '#8a5f4b'] }
const arm = 'M74 30C88 6 126 6 138 32C148 56 136 84 110 92C96 122 84 160 74 214H-14C-6 164 20 92 58 62C60 50 66 40 74 30Z'
for (const [kind, [coat, patch]] of Object.entries(PAWS)) {
  await draw(`up-paw-${kind}`, 156, 200, 3, `<clipPath id="a"><path d="${arm}"/></clipPath><path d="${arm}" fill="${coat}"/>
<g clip-path="url(#a)"><path d="M${kind === 'cheese' ? '6 130C36 106 72 122 66 160S10 190 -6 170Z' : '-20 214C0 150 24 104 56 78C44 120 30 170 26 214Z'}" fill="${patch}" opacity="${kind === 'cheese' ? 0.9 : 0.55}"/></g>
<g fill="none" stroke="#3a2622" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="${arm}"/><path d="M104 13C100 22 101 30 106 36M124 20C118 27 117 35 120 42M137 40C129 43 125 50 126 56" stroke-width="4.5"${kind === 'cat' ? ' stroke="#15121a"' : ''}/></g>`)
}
// The button: a turned wooden ring round a gold face.
await draw('up-button', 158, 167, 2, `<defs><linearGradient id="w" x2="0" y2="1"><stop stop-color="#d79a5b"/><stop offset="1" stop-color="#9c5f31"/></linearGradient><linearGradient id="g" x2="0" y2="1"><stop stop-color="#ffe08a"/><stop offset="1" stop-color="#f2b23a"/></linearGradient></defs>
<circle cx="79" cy="88" r="78" fill="#5b3420"/><circle cx="79" cy="79" r="78" fill="#6d3f26"/><circle cx="79" cy="79" r="74" fill="url(#w)"/>
<g fill="none" stroke="#8a522b" stroke-width="2" opacity=".6"><path d="M12 62A69 69 0 0 1 60 13M146 96A69 69 0 0 1 98 145M20 112A68 68 0 0 0 52 141M112 18A68 68 0 0 1 140 48"/></g>
<circle cx="79" cy="79" r="57" fill="#7a4526"/><circle cx="79" cy="79" r="53" fill="url(#g)"/><path d="M38 62A45 45 0 0 1 84 32" fill="none" stroke="#fff3c4" stroke-width="6" stroke-linecap="round" opacity=".8"/>`)
// The catch's board, hanging from the top of the window by the pond sign's chains.
await draw('up-card', 300, 350, 2, `<defs><linearGradient id="w" x2="1" y2="1"><stop stop-color="#d9a066"/><stop offset="1" stop-color="#b0713c"/></linearGradient><clipPath id="c"><rect width="300" height="62"/></clipPath></defs>
<g clip-path="url(#c)">${im('fish-pond-sign', 18, -50, 264, 223.2)}</g><rect x="4" y="44" width="292" height="302" rx="26" fill="#6d3f26"/><rect x="8" y="44" width="284" height="295" rx="23" fill="url(#w)"/>
<g fill="none" stroke="#96592c" stroke-width="2" opacity=".5"><path d="M30 52H150M170 54H262M40 332H130M160 334H270M14 90V200M286 120V260"/></g><rect x="21" y="57" width="258" height="269" rx="16" fill="#8a522b"/><rect x="23" y="60" width="254" height="266" rx="14" fill="#fff6e4"/>`)
