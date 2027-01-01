// Draws the handheld The Odyssey Dash is played in on an upright window (lua/odyssey_ui.lua handheld), at 2x.
// Usage: node tools/make-odyssey-handheld.mjs
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
const out = fileURLToPath(new URL('../assets/odyssey/cozy/', import.meta.url))
const draw = (name, w, h, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}">${body}</svg>`)).png().toFile(`${out}cozy-hh-${name}.png`)
// The frame round the screen: nine slices of 50, its hole 12 in from the sides and the top and 32 up from the bottom.
// The shell's pink fills the corners outside it.
await draw('bezel', 120, 120, `<path fill="#f7a9bd" d="M0 60H120V120H0Z"/><path fill="#5a1730" fill-rule="evenodd" d="M0 0H120V76A44 44 0 0 1 76 120H14A14 14 0 0 1 0 106Z M24 12A12 12 0 0 0 12 24V76A12 12 0 0 0 24 88H96A12 12 0 0 0 108 76V24A12 12 0 0 0 96 12Z"/>
<path fill="#f7a9bd" d="M0 106V120H14A14 14 0 0 1 0 106ZM120 76V120H76A44 44 0 0 0 120 76Z"/>`)
// librsvg leaves the hole's pink from the first path: cut it again.
const hole = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 120 120"><rect x="12" y="12" width="96" height="76" rx="12"/></svg>')
const bezel = await sharp(`${out}cozy-hh-bezel.png`).composite([{ input: hole, blend: 'dest-out' }]).png().toBuffer()
await sharp(bezel).toFile(`${out}cozy-hh-bezel.png`)
await draw('shell', 8, 128, '<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#f7a9bd"/><stop offset="1" stop-color="#ee8ba6"/></linearGradient></defs><path fill="url(#g)" d="M0 0H8V128H0Z"/>')
const button = (arrow) => `<circle cx="79" cy="88" r="79" fill="#d9708d"/><circle cx="79" cy="88" r="73" fill="#8f183c"/><circle cx="79" cy="79" r="73" fill="#d9476f"/><path fill="#c22252" d="M6 79A73 73 0 0 1 152 79A73 73 0 0 1 6 79Z" transform="matrix(1 0 0 .95 0 7.6)"/><path d="${arrow}" fill="#fff1d2" stroke="#fff1d2" stroke-width="7" stroke-linejoin="round"/>`
await draw('up', 158, 167, button('M79 51L106 101Q79 92 52 101Z'))
await draw('down', 158, 167, button('M79 110L106 60Q79 69 52 60Z'))
await draw('pill', 96, 24, '<rect y="4" width="96" height="20" rx="10" fill="#571530"/><rect width="96" height="20" rx="10" fill="#7a2444"/>')
await draw('grille', 60, 44, `<g transform="rotate(-24 30 22)" fill="#d9708d">${[0, 1, 2, 3, 4].map((i) => `<rect x="${5 + i * 11}" y="5" width="5" height="34" rx="2.5"/>`).join('')}</g>`)
await draw('page', 60, 60, '<rect x="2.5" y="2.5" width="55" height="55" rx="13" fill="#fff1d2" stroke="#a4523f" stroke-width="5"/>') // nine slices of 20
