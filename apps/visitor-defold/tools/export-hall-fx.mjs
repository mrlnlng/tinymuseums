// Exports the hall's painted light and air (spotlight.ts, ambience.ts, shadow.ts, petals.ts, lobby.ts tree
// glow), the statue's music notes, the matcha cup, the bunny on the beanbag, the helmet and its bare stand and the cafe cat's other frames.
// Run from anywhere: node apps/visitor-defold/tools/export-hall-fx.mjs
// The web paints most of these on a canvas at runtime; here the same pixel rules write PNGs once.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const immutable = join(repo, 'apps/web/public/immutable')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const out = join(app, 'assets/hall-fx')
mkdirSync(out, { recursive: true })
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const rows = []

async function raw(id, w, h, pixel, note) {
  const data = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, a] = pixel(x, y)
    const at = (y * w + x) * 4
    data[at] = r; data[at + 1] = g; data[at + 2] = b; data[at + 3] = Math.max(0, Math.min(255, Math.round(a * 255)))
  }
  const png = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()
  writeFileSync(join(out, `${id}.png`), png)
  rows.push(`| ${id} | ${note} | ${w}x${h} | \`${sha(png)}\` |`)
}

// Canvas radial gradient stops, linear between them.
function stops(list, t) {
  if (t >= 1) return list[list.length - 1][1]
  for (let i = 1; i < list.length; i++) {
    if (t <= list[i][0]) {
      const [t0, a0] = list[i - 1], [t1, a1] = list[i]
      return a0 + (a1 - a0) * (t - t0) / (t1 - t0)
    }
  }
  return list[list.length - 1][1]
}

// spotlight.ts / ambience.ts glowTexture: white, alpha 1 -> 0.55 at 0.25 -> 0 at the rim.
await raw('glow', 64, 64, (x, y) => [255, 255, 255, stops([[0, 1], [0.25, 0.55], [1, 0]], Math.hypot(x + 0.5 - 32, y + 0.5 - 32) / 32)], 'ambience.ts glowTexture')
// lobby.ts treeGlowTexture: the same with its middle stop at 0.3 / 0.5.
await raw('tree-glow', 64, 64, (x, y) => [255, 255, 255, stops([[0, 1], [0.3, 0.5], [1, 0]], Math.hypot(x + 0.5 - 32, y + 0.5 - 32) / 32)], 'lobby.ts treeGlowTexture')

// spotlight.ts getBeamMap (CONFIG.spotlight topWidth 0.55, spread 1.15; NOMINAL_WIDTH 2.6).
const BEAM = 256
const topFraction = 0.55 / (2.6 * 1.15)
await raw('beam', BEAM, BEAM, (x, y) => {
  const down = 1 - y / (BEAM - 1)
  const half = (topFraction + (1 - topFraction) * (y / (BEAM - 1))) / 2
  const left = (0.5 - half) * BEAM, width = 2 * half * BEAM
  const u = (x + 0.5 - left) / width
  const edge = Math.max(0, Math.min(1, u / 0.25, (1 - u) / 0.25))
  return [255, 244, 214, down * down * edge * edge * (3 - 2 * edge)]
}, 'spotlight.ts getBeamMap')

// ambience.ts vignetteTexture: shade gathered in the corners, then a warm bloom at the top centre.
await raw('vignette', 256, 256, (x, y) => {
  const dx = Math.abs(x - 127.5) / 127.5, dy = Math.abs(y - 127.5) / 127.5
  const edge = Math.hypot(dx, dy) / Math.SQRT2
  let a = 0
  if (edge > 0.6) { const t = (edge - 0.6) / 0.4; a = 0.08 * t * t * (3 - 2 * t) }
  let rgb = [22, 2, 10]
  const ba = 0.06 * Math.max(0, 1 - Math.hypot(x + 0.5 - 128, y + 0.5) / 150)
  // source-over of the bloom on the shade
  const oa = ba + a * (1 - ba)
  if (oa > 0) rgb = [0, 1, 2].map((i) => ([255, 214, 160][i] * ba + rgb[i] * a * (1 - ba)) / oa)
  return [...rgb, oa]
}, 'ambience.ts vignetteTexture')

// shadow.ts shadowTexture: a radial gradient squashed to half height, rgba(34, 9, 6).
await raw('ground-shadow', 128, 64, (x, y) => {
  const d = Math.hypot(x + 0.5 - 64, (y + 0.5 - 32) * 2) / 64
  return [34, 9, 6, stops([[0, 0.18], [0.55, 0.08], [1, 0]], d)]
}, 'shadow.ts shadowTexture')

// petals.ts petalTexture, as SVG (the same path, gradient and vein, turned -0.45 rad about the middle).
async function svg(id, text, w, h, note) {
  const png = await sharp(Buffer.from(text), { density: 72 }).resize(w, h).png().toBuffer()
  writeFileSync(join(out, `${id}.png`), png)
  rows.push(`| ${id} | ${note} | ${w}x${h} | \`${sha(png)}\` |`)
}
const deg = (-0.45 * 180) / Math.PI
await svg('petal', `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs><linearGradient id="w" gradientUnits="userSpaceOnUse" x1="0" y1="-24" x2="0" y2="26">
    <stop offset="0" stop-color="#ffd9e7"/><stop offset="0.55" stop-color="#f7a8c4"/><stop offset="1" stop-color="#e77aa2"/></linearGradient></defs>
  <g transform="translate(32 32) rotate(${deg})">
    <path d="M0 -24 C20 -19 24 4 0 25 C-24 4 -20 -19 0 -24 Z" fill="url(#w)"/>
    <path d="M0 -18 Q3 2 0 20" fill="none" stroke="rgba(190,80,120,0.28)" stroke-width="1.5"/>
  </g></svg>`, 64, 64, 'petals.ts petalTexture')

// pedestal.ts createNotes: public/assets/music-notes.svg at twice its size.
await svg('music-notes', readFileSync(join(repo, 'apps/web/public/assets/music-notes.svg'), 'utf8'), 576, 428, 'public/assets/music-notes.svg')

// matcha.ts: the cup carried in the paw, the @3x art (the web draws the cup over the canvas at device pixels).
{
  const src = join(immutable, manifest.images.matcha.x3.src)
  const png = await sharp(readFileSync(src)).png().toBuffer({ resolveWithObject: true })
  writeFileSync(join(out, 'matcha.png'), png.data)
  rows.push(`| matcha | \`${relative(repo, src)}\` | ${png.info.width}x${png.info.height} | \`${sha(png.data)}\` |`)
}

// sitting.ts and helm.ts: the bunny on the beanbag, plain and helmeted (scenery.bunnySit), the helmet
// (helm.png @3x) and its stand without it (pedestal-4-bare, from the scenery sheet).
for (const [id, tier] of [['bunny-sit', 'x2'], ['bunny-sit-helm', 'x2'], ['helm', 'x3']]) {
  const src = join(immutable, manifest.images[id][tier].src)
  const png = await sharp(readFileSync(src)).png().toBuffer({ resolveWithObject: true })
  writeFileSync(join(out, `${id}.png`), png.data)
  rows.push(`| ${id} | \`${relative(repo, src)}\` | ${png.info.width}x${png.info.height} | \`${sha(png.data)}\` |`)
}
{
  const sheet = Object.values(manifest.atlases).flatMap((g) => g.x2).find((sh) => sh.sprites['pedestal-4-bare'])
  const [left, top, width, height] = sheet.sprites['pedestal-4-bare']
  const src = join(immutable, sheet.src)
  const png = await sharp(readFileSync(src)).extract({ left, top, width, height }).png().toBuffer({ resolveWithObject: true })
  writeFileSync(join(out, 'pedestal-4-bare.png'), png.data)
  rows.push(`| pedestal-4-bare | \`${relative(repo, src)}\` rect ${[left, top, width, height].join(',')} | ${png.info.width}x${png.info.height} | \`${sha(png.data)}\` |`)
}

// cafe.ts: the cat's other three frames, streamed like cafe-cat-1 (tools/export-fixture.mjs SCENERY).
const pieceRows = []
for (const n of [2, 3, 4]) {
  let rect, file
  for (const group of Object.values(manifest.atlases)) for (const sheet of group.x2) if (sheet.sprites[`cafe/cat-${n}`]) { rect = sheet.sprites[`cafe/cat-${n}`]; file = join(immutable, sheet.src) }
  const full = await sharp(readFileSync(file)).extract({ left: rect[0], top: rect[1], width: rect[2], height: rect[3] }).png().toBuffer()
  for (const tier of [640, 1024]) {
    const dest = join(app, `assets/pieces/scenery-cafe-cat-${n}@${tier}.png`)
    const t = await sharp(full).resize({ width: tier, height: tier, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer({ resolveWithObject: true })
    writeFileSync(dest, t.data)
    pieceRows.push(`| scenery-cafe-cat-${n} | \`${relative(repo, file)}\` rect ${rect.join(',')} | ${tier} | ${t.info.width}x${t.info.height} | \`${sha(t.data)}\` |`)
  }
}

// museum.css .guide-talk-card, .guide-talk-button, .door-guide-hint, at 3x for 9-slicing in the GUI. The card
// carries its shadow in a 60 px margin (0 14px 40px), so its slices are 80 px.
await svg('talk-card', `<svg xmlns="http://www.w3.org/2000/svg" width="504" height="504" viewBox="0 0 168 168">
  <defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#fff7ea"/></linearGradient>
  <filter id="s" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="20"/></filter></defs>
  <rect x="60" y="74" width="48" height="48" rx="18" fill="rgb(20,8,14)" fill-opacity="0.45" filter="url(#s)"/>
  <rect x="61" y="61" width="46" height="46" rx="17" fill="url(#c)" stroke="#5b3a25" stroke-width="2"/></svg>`, 504, 504, 'museum.css .guide-talk-card')
await svg('talk-pill', `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="132" viewBox="0 0 44 44">
  <rect x="0" y="0" width="44" height="44" rx="22" fill="#ffa1bd"/></svg>`, 132, 132, 'museum.css .guide-talk-button')
await svg('talk-quiet', `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="132" viewBox="0 0 44 44">
  <rect x="1" y="1" width="42" height="42" rx="21" fill="none" stroke="#e5ccb4" stroke-width="2"/></svg>`, 132, 132, 'museum.css .guide-talk-button.is-quiet')
await svg('talk-hint', `<svg xmlns="http://www.w3.org/2000/svg" width="126" height="126" viewBox="0 0 42 42">
  <defs><filter id="s" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="3"/></filter></defs>
  <rect x="10" y="12" width="22" height="22" rx="11" fill="rgb(109,64,46)" fill-opacity="0.16" filter="url(#s)"/>
  <rect x="10.75" y="10.75" width="20.5" height="20.5" rx="10.25" fill="rgb(255,250,240)" fill-opacity="0.94" stroke="rgb(109,64,46)" stroke-opacity="0.42" stroke-width="1.5"/></svg>`, 126, 126, 'museum.css .door-guide-hint')
writeFileSync(join(out, 'talk.atlas'), ['talk-card', 'talk-pill', 'talk-quiet', 'talk-hint'].map((id) => `images {\n  image: "/assets/hall-fx/${id}.png"\n}\n`).join('') + 'margin: 2\nextrude_borders: 2\ninner_padding: 0\n')

// The minimap (museum.css .minimap.is-hall, .minimap-window, .map-icon, .minimap-you, .minimap-fold) at 3x.
// The board is drawn at its open size at 390 wide (171.59x137.83 CSS px) and 9-sliced for the folded one,
// its shadow in a 40 px margin; the icons are white, tinted in the GUI.
{
  const M = 40
  const board = async (id, w, h) => {
    const a = (160 * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), len = Math.abs(w * dx) + Math.abs(h * dy)
    const cx = M + w / 2, cy = M + h / 2
    const W = Math.round((w + 2 * M) * 3), H = Math.round((h + 2 * M) * 3)
    await svg(id, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W / 3} ${H / 3}">
  <defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${cx - dx * len / 2}" y1="${cy - dy * len / 2}" x2="${cx + dx * len / 2}" y2="${cy + dy * len / 2}">
    <stop offset="0" stop-color="rgb(98,22,44)" stop-opacity="0.9"/><stop offset="1" stop-color="rgb(58,10,26)" stop-opacity="0.92"/></linearGradient>
  <filter id="s" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="14"/></filter>
  <clipPath id="in"><rect x="${M + 1.5}" y="${M + 1.5}" width="${w - 3}" height="${h - 3}" rx="10.5"/></clipPath></defs>
  <rect x="${M}" y="${M + 10}" width="${w}" height="${h}" rx="12" fill="black" fill-opacity="0.38" filter="url(#s)"/>
  <rect x="${M}" y="${M}" width="${w}" height="${h}" rx="12" fill="url(#g)"/>
  <rect x="${M}" y="${M + 1.5}" width="${w}" height="1" fill="rgb(255,236,197)" fill-opacity="0.16" clip-path="url(#in)"/>
  <rect x="${M + 0.75}" y="${M + 0.75}" width="${w - 1.5}" height="${h - 1.5}" rx="11.25" fill="none" stroke="rgb(217,164,65)" stroke-opacity="0.7" stroke-width="1.5"/></svg>`, W, H, 'museum.css .minimap.is-hall')
  }
  await board('map-board', 171.59, 137.83)
  await svg('map-well', `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 32 32">
  <defs><clipPath id="c"><rect width="32" height="32" rx="7"/></clipPath><filter id="b"><feGaussianBlur stdDeviation="1.5"/></filter></defs>
  <rect width="32" height="32" rx="7" fill="black" fill-opacity="0.24"/>
  <g clip-path="url(#c)"><path d="M-10 -10H42V42H-10Z M0 1H32V33H0Z" fill-rule="evenodd" fill="black" fill-opacity="0.18" filter="url(#b)"/></g></svg>`, 96, 96, 'museum.css .minimap-window')
  const icons = {
    entrance: [['M1 5 5 1.2 9 5V9H6V6.5H4V9H1Z']],
    gallery: [['M1.5 2.5H8.5V7.5H1.5Z', true], ['M2.5 7 4.3 4.6 5.6 6 6.6 5 7.6 7Z']],
    cafe: [['M1.5 3.5H7V6A2.75 2.75 0 0 1 1.5 6Z'], ['M7 4.3H8A1.1 1.1 0 0 1 8 6.5H7', true]],
    giftShop: [['M1.8 4H8.2L7.6 9H2.4Z'], ['M3.5 4.5V3.2A1.5 1.5 0 0 1 6.5 3.2V4.5', true]],
    atelierEntrance: [['M2 9V5A3 3 0 0 1 8 5V9Z']],
    collection: [['M4 2.6A1 1 0 1 1 5 3.6V4.4L8.8 7.6H1.2L5 4.4', true]],
  }
  for (const [tint, parts] of Object.entries(icons)) {
    await svg(`map-${tint}`, `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="-1 -1 12 12">${parts.map(([d, line]) => line
      ? `<path d="${d}" fill="none" stroke="white" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="${d}" fill="white"/>`).join('')}</svg>`, 36, 36, 'minimap.ts ICONS')
  }
  await svg('map-pin', `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="54" viewBox="0 0 18 18">
  <defs><filter id="s" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="1"/></filter></defs>
  <g transform="translate(9 9) rotate(-45)"><path d="M-6.5 6.5V0A6.5 6.5 0 0 1 6.5 0A6.5 6.5 0 0 1 0 6.5Z" transform="translate(0 1.4)" fill="rgb(60,24,12)" fill-opacity="0.45" filter="url(#s)"/>
  <path d="M-5.75 5.75V0A5.75 5.75 0 0 1 5.75 0A5.75 5.75 0 0 1 0 5.75Z" fill="#f98aab" stroke="#fff" stroke-width="1.5"/></g></svg>`, 54, 54, 'museum.css .minimap-you::before')
  await svg('map-fold', `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 12 12">
  <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="#f3d9a4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`, 36, 36, 'museum.css .minimap-fold')
  const mapIds = ['map-board', 'map-well', ...Object.keys(icons).map((t) => `map-${t}`), 'map-pin', 'map-fold']
  writeFileSync(join(out, 'map.atlas'), mapIds.map((id) => `images {\n  image: "/assets/hall-fx/${id}.png"\n}\n`).join('') + 'margin: 2\nextrude_borders: 2\ninner_padding: 0\n')
}

const ids = ['glow', 'tree-glow', 'beam', 'vignette', 'ground-shadow', 'petal', 'music-notes', 'matcha', 'bunny-sit', 'bunny-sit-helm', 'helm', 'pedestal-4-bare']
writeFileSync(join(out, 'fx.atlas'), ids.map((id) => `images {\n  image: "/assets/hall-fx/${id}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
writeFileSync(join(out, 'SOURCES.md'), `# Hall light, air and props

Generated by \`node apps/visitor-defold/tools/export-hall-fx.mjs\`.

| Id | Source | Size | sha256 |
| --- | --- | --- | --- |
${rows.join('\n')}

## Streamed (assets/pieces)

| Id | Source | Tier | Size | sha256 |
| --- | --- | --- | --- | --- |
${pieceRows.join('\n')}
`)
console.log(`wrote ${ids.length} fx images and ${pieceRows.length} cat tiers`)
