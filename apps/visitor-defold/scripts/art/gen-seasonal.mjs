// Three simple, cozy stand-ins for the winter seasonal items Wally hid in the galleries: a wreath, a
// paper star and a little potted tree. Drawn from SVG at 3x like the other script-made art, then
// listed in main/gui/seasonal.atlas.
//
//   node scripts/art/gen-seasonal.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = fileURLToPath(new URL('../..', import.meta.url))
const out = join(app, 'assets/seasonal')
mkdirSync(out, { recursive: true })
const S = 3
const write = async (name, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${96 * S}" height="${96 * S}" viewBox="0 0 96 96">${body}</svg>`
  await sharp(Buffer.from(svg)).png().toFile(join(out, `${name}.png`))
  console.log(`${name}.png ${96 * S}x${96 * S}`)
}

// A holly wreath: a deep green ring, red berries and a small raspberry bow.
await write('wreath', `
  <defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#4a2e22" flood-opacity=".22"/></filter></defs>
  <g filter="url(#s)">
    <circle cx="48" cy="49" r="29" fill="#3f6b45"/>
    <circle cx="48" cy="49" r="20" fill="none"/>
    <circle cx="48" cy="49" r="20" fill="#fffaf0"/>
    <circle cx="48" cy="49" r="19" fill="none" stroke="#2f5335" stroke-width="2"/>
    ${Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2
      const x = 48 + Math.cos(a) * 25
      const y = 49 + Math.sin(a) * 25
      return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="6.2" ry="3.2" fill="${i % 3 ? '#4f8054' : '#5d9361'}" transform="rotate(${(a * 180 / Math.PI + 90).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`
    }).join('')}
    <circle cx="38" cy="32" r="3.2" fill="#c74072"/><circle cx="57" cy="34" r="2.8" fill="#c74072"/>
    <circle cx="64" cy="48" r="3.1" fill="#c74072"/><circle cx="30" cy="52" r="2.7" fill="#c74072"/>
    <path d="M41 66 Q48 59 55 66 Q48 73 41 66Z" fill="#c74072"/>
    <path d="M42 67 L38 74 M54 67 L58 74" stroke="#c74072" stroke-width="2.6" stroke-linecap="round"/>
  </g>`)

// A five-point paper star in warm cream-gold, with a soft folded centre.
await write('star', `
  <defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="2" stdDeviation="1.5" flood-color="#4a2e22" flood-opacity=".22"/></filter></defs>
  <g filter="url(#s)">
    <path d="M48 8 L58 36 L88 37 L64 55 L72 84 L48 67 L24 84 L32 55 L8 37 L38 36Z"
      fill="#f2c85b" stroke="#d6a448" stroke-width="3" stroke-linejoin="round"/>
    <path d="M48 18 L54 37 L48 51 L42 37Z" fill="#ffe9a8" opacity=".9"/>
    <path d="M48 67 L31 80 L38 58Z" fill="#e2b344" opacity=".7"/>
    <circle cx="48" cy="51" r="3.5" fill="#fff3c9"/>
  </g>`)

// A little potted evergreen, the tree Wally forgot in the Costume Gallery.
await write('tree', `
  <defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#4a2e22" flood-opacity=".22"/></filter></defs>
  <g filter="url(#s)">
    <path d="M32 66 L64 66 L60 86 L36 86Z" fill="#b3613c" stroke="#8c4528" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="29" y="62" width="38" height="8" rx="4" fill="#c9784f" stroke="#8c4528" stroke-width="2.5"/>
    <path d="M48 10 L64 38 L56 38 L68 58 L28 58 L40 38 L32 38Z" fill="#3f6b45"/>
    <path d="M48 20 L58 40 L51 40 L60 55 L36 55 L45 40 L38 40Z" fill="#4f8054"/>
    <path d="M48 10 L48 62" stroke="#2f5335" stroke-width="2" opacity=".55"/>
    <circle cx="35" cy="51" r="3" fill="#c74072"/><circle cx="61" cy="46" r="3" fill="#e9c46a"/>
    <circle cx="53" cy="34" r="2.6" fill="#e9c46a"/>
  </g>`)
