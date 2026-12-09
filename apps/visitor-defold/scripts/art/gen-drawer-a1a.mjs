// The Decorate drawer's "A1a One piece" paper: the open page and its tab as one shape, the other
// categories' tabs tucked behind it, and the soft dotted paper.
//
// Every picture is drawn at 3x (the GUI's own art scale) from an SVG so the curves stay smooth: run
// this after changing the geometry, then check the names in main/room/decor.atlas.
//
//   node scripts/art/gen-drawer-a1a.mjs
//
// The CSS geometry is the owner's mock (drawer-mock.html: pagePath and dividers): 16 px page corners,
// 3 px page/tab outline, 12 px tab top corners, 9 px concave fillets and a 2 px inactive outline.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = fileURLToPath(new URL('../..', import.meta.url))
const out = join(app, 'assets/decor')
mkdirSync(out, { recursive: true })

const S = 3 // art texels per CSS px
const write = async (name, w, h, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * S}" height="${h * S}" viewBox="0 0 ${w} ${h}">${body}</svg>`
  await sharp(Buffer.from(svg)).png().toFile(join(out, `${name}.png`))
  console.log(`${name}.png ${w * S}x${h * S}`)
}

// --- paper -------------------------------------------------------------------------------------
// White so the GUI can tint it cream (#fffaf0); the nine-slice corners keep the 16 px radius.
await write('drawer-page-fill', 96, 96,
  `<rect width="96" height="96" rx="16" fill="#fff"/>`)

// A white blurred shadow, tinted dark by the GUI. The solid page stays under the page fill; the
// 24 px (left/right/top) and 40 px (bottom) padding hold the blur and the 6 px downward offset.
await write('drawer-page-shadow', 112, 128, `
  <defs><filter id="sh" x="-100%" y="-100%" width="300%" height="300%">
    <feGaussianBlur stdDeviation="8"/>
  </filter></defs>
  <rect x="24" y="30" width="64" height="64" rx="16" fill="#fff" filter="url(#sh)"/>`)

// --- tabs --------------------------------------------------------------------------------------
// The open tab: 88 px wide (the mock's 82 + the current slot's extra), 52 px above the page, 12 px
// top corners, 9 px concave fillets. The 3 px transparent margin is the outline's overflow.
await write('drawer-tab-fill-active', 112, 60, `
  <path d="M3,55 Q12,55 12,46 L12,15 Q12,3 24,3 L88,3 Q100,3 100,15 L100,46 Q100,55 109,55
           L109,57 L3,57 Z" fill="#fff"/>`)
await write('drawer-tab-line-active', 112, 60, `
  <path d="M3,55 Q12,55 12,46 L12,15 Q12,3 24,3 L88,3 Q100,3 100,15 L100,46 Q100,55 109,55"
        fill="none" stroke="#fff" stroke-width="3" stroke-linecap="butt"/>`)

// A closed tab: 88 px wide, 46 px above the page, tucked 6 px behind it and outlined 2 px. The fill
// carries the mock's faint shade toward the base; the GUI tints it with the category's pastel.
await write('drawer-tab-fill', 94, 58, `
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff"/><stop offset=".72" stop-color="#f4f4f4"/>
    <stop offset="1" stop-color="#e2e2e2"/>
  </linearGradient></defs>
  <path d="M3,15 Q3,3 15,3 L79,3 Q91,3 91,15 L91,55 L3,55 Z" fill="url(#g)"/>`)
await write('drawer-tab-line', 94, 58, `
  <path d="M3,49 L3,15 Q3,3 15,3 L79,3 Q91,3 91,15 L91,49"
        fill="none" stroke="#fff" stroke-width="2" stroke-linecap="butt"/>`)

// --- page corners ------------------------------------------------------------------------------
// 24 px pieces: 4 px of transparent breathing room around the 16 px arc, so the 3 px stroke's
// outside half is never clipped. They are placed 4 px outside the page's corner on both axes.
const corner = (name, d) => write(name, 24, 24,
  `<path d="${d}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="butt"/>`)
corner('drawer-corner-tl', 'M4,20 A16,16 0 0 1 20,4')
corner('drawer-corner-tr', 'M4,4 A16,16 0 0 1 20,20')
corner('drawer-corner-bl', 'M4,4 A16,16 0 0 0 20,20')
corner('drawer-corner-br', 'M20,4 A16,16 0 0 1 4,20')

// --- dots --------------------------------------------------------------------------------------
// An 8 x 8 tile of 18 px-spaced dots (#ead9bf, r 1.3). Tiled at 144 px so page and open tab share
// one lattice; the 9 px inset keeps every dot inside the 16 px page corners.
let dots = ''
for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) dots += `<circle cx="${9 + i * 18}" cy="${9 + j * 18}" r="1.3"/>`
await write('drawer-dots', 144, 144, `<g fill="#ead9bf">${dots}</g>`)
