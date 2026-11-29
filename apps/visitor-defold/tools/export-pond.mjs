// Exports the pond's art for the Defold player: the painted garden, its props, the woodland past its right
// edge (baked as rooms/pond/art.ts edgeTexture draws it), the ripple marker, and the fishing view's pieces,
// into assets/pond/*.png and the atlases that draw them. Run from anywhere: node apps/visitor-defold/tools/export-pond.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp' // already in node_modules (via next); no new dependency

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const immutable = join(repo, 'apps/web/public/immutable')
const pond = join(repo, 'apps/web/public/assets/pond')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const layout = JSON.parse(readFileSync(join(pond, 'layout.json'), 'utf8'))
const out = join(app, 'assets/pond')
mkdirSync(out, { recursive: true })

// The @2x tier phones load (scene ~169 px per world unit); props are cut to about 260 px per unit as drawn.
const x2 = (name) => join(immutable, manifest.images[`pond/${name}`].x2.src)
const SCENE_W = (8 * layout.scene.width) / layout.scene.height
const PX_PER_UNIT = 260

async function save(id, image, width) {
  let img = image
  if (width) img = img.resize({ width: Math.round(width), withoutEnlargement: true })
  const info = await img.png().toFile(join(out, `${id}.png`))
  console.log(`${id}.png ${info.width}x${info.height}`)
  return info
}

// `--panels` exports only the room's panel art (pond_panels.atlas, below), which needs the dev server.
if (process.argv.includes('--panels')) {
  await exportPanels()
  process.exit(0)
}

// The garden and its left continuation.
await save('scene', sharp(x2('scene')))
await save('scene-left', sharp(x2('scene-left')))

// Props, sized for their drawn width in world units (landmarks.ts, shrunk at PROP_DEPTH 0.5 by depth.ts).
const PROP = 1 / (1 + (1 / 0.72 - 1) * 0.5)
const props = [
  ['forest-door', 1.95], ['notice-sign', 2.05 * PROP], ['bait-shop', 3.7 * PROP], ['forest-journal-signed', 2.8 * PROP],
  ['bridge', layout.bridge.w * SCE_W()], ['lily', layout.lily.w * SCE_W()], ['sparkles', 1100 / PX_PER_UNIT],
  ['stone-path-baked', 2.4], ['forest-door-sign', (400 / 920) * 1.95],
]
function SCE_W() { return SCENE_W }
for (const [name, units] of props) await save(name, sharp(x2(name)), units * PX_PER_UNIT)

// The fishing view (pondgame Water.tsx): drawn at most ~1.3 screen widths, so 1x-of-@3x sizes suffice.
for (const [name, w] of [['pond-sign', 330], ['score-sign', 180], ['bucket', 180], ['float', 60], ['float-hook', 60],
  ['rod', 420], ['fishing-hat', 200], ['splash', 200], ['net', 200]]) {
  await save(`fish-${name}`, sharp(join(pond, `${name}.png`)), w)
}
for (const name of ['star-snapper', 'crab', 'puffer', 'blobfish']) await save(`species-${name}`, sharp(join(pond, `fish-${name}.png`)), 300)
const catches = ['anglerfish', 'blobfish', 'camera', 'crab', 'deep-fine', 'deep-masterpiece', 'deep-sashimi', 'hermit-crab',
  'mp3-player', 'painter-shrimp', 'party-clownfish', 'puffer', 'salmon-nigiri', 'star-snapper', 'starry-goldfish',
  'sunken-crown', 'tempura-shrimp', 'treasure-chest', 'treasure-sashimi', 'venus-cat']
for (const name of catches) await save(`catch-${name}`, sharp(join(pond, `catch/${name}.png`)), 450)

// The ripple marker (room.ts RIPPLE_SVG, pond-only.css): each arc and the bobber apart, so they animate.
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -10 128 58" width="${128 * 3}" height="${58 * 3}">${body}</svg>`)
const arc = (d) => svg(`<path d="${d}" fill="none" stroke="#e6fbff" stroke-width="3.6" stroke-linecap="round"/>`)
await save('ripple-a', sharp(arc('M14 26 C 30 40, 90 40, 106 26')))
await save('ripple-b', sharp(arc('M30 20 C 44 30, 76 30, 90 20')))
await save('ripple-c', sharp(arc('M44 16 C 54 22, 66 22, 76 16')))
await save('ripple-bobber', sharp(svg(`<path d="M60 -6 L60 4" stroke="#50291d" stroke-width="2.4" stroke-linecap="round" />
  <path d="M50 14 C 50 6, 70 6, 70 14 Z" fill="#fff8ea" /><path d="M50 14 C 50 24, 70 24, 70 14 Z" fill="#e0564f" />
  <ellipse cx="60" cy="14" rx="10" ry="9.5" fill="none" stroke="#50291d" stroke-width="2.6" />
  <path d="M50.5 14 L69.5 14" stroke="#50291d" stroke-width="1.8" />`)))
// GUI shapes at 3x, tinted in the view: a rounded box (radius 16 CSS px, slice-9), a disc, the rod icon
// (pondroom/lib/icons.tsx rod) and the pearl.
const shape = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)
await save('round', sharp(shape(144, 144, '<rect width="144" height="144" rx="48" fill="#fff"/>')))
await save('disc', sharp(shape(120, 120, '<circle cx="60" cy="60" r="60" fill="#fff"/>')))
await save('icon-rod', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="#fff">
  <path d="M6 18.5 17.5 5" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" />
  <path d="M17.5 5c.6 4.4.4 7.6-.6 10.2" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round" />
  <circle cx="8.6" cy="15.6" r="1.7" /><path d="M15.6 16.4a1.4 1.4 0 0 1 2.6 0v1.4a1.3 1.3 0 0 1-2.6 0Z" /></svg>`)))
await save('pearl', sharp(shape(60, 60, `<defs><radialGradient id="g" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffffff"/>
  <stop offset="0.6" stop-color="#f1ecf7"/><stop offset="1" stop-color="#c9bfd8"/></radialGradient></defs><circle cx="30" cy="30" r="27" fill="url(#g)" stroke="#8e7aa5" stroke-width="3"/>`)))
// The reveal card's rays (RevealCard.tsx pond-reveal-rays): white wedges fading out from the middle, tinted per tier.
const wedges = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2, b = a + Math.PI / 18
  return `<path d="M150 150 L${150 + 150 * Math.cos(a)} ${150 + 150 * Math.sin(a)} L${150 + 150 * Math.cos(b)} ${150 + 150 * Math.sin(b)} Z"/>`
}).join('')
await save('rays', sharp(shape(300, 300, `<defs><radialGradient id="f"><stop offset="0.15" stop-color="#fff" stop-opacity="1"/>
  <stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="m"><rect width="300" height="300" fill="url(#f)"/></mask></defs>
  <g mask="url(#m)" fill="#fff">${wedges}</g>`)))
// The gadget button's tool (Gadgets.tsx ToolIcon), and line icons standing in for the album's emoji.
const icon = (body, fill = '#c22252') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="${fill}">${body}</svg>`)
await save('icon-tool', sharp(icon('<path d="M21.7 18.6 13.3 10.2a5.5 5.5 0 0 0-7-7.1l3.4 3.4-2.8 2.8-3.4-3.4a5.5 5.5 0 0 0 7.1 7l8.4 8.4a1.9 1.9 0 0 0 2.7 0l.1-.1a1.9 1.9 0 0 0 0-2.6Z"/>')))
await save('icon-album', sharp(icon('<rect x="3" y="4" width="18" height="16" rx="2" fill="#fffaf0" stroke="#50291d" stroke-width="1.8"/><path d="M5.5 17 10 11.5l3 3.5 2.2-2.5L19 17Z" fill="#7bb661"/><circle cx="15.5" cy="8.5" r="1.8" fill="#f2c23a"/>')))
await save('icon-camera', sharp(icon('<path d="M4 8h3.2l1.6-2.2h6.4L16.8 8H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8Z" fill="none" stroke="#8a6249" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.4" fill="none" stroke="#8a6249" stroke-width="1.8"/>')))
await save('icon-close', sharp(icon('<path d="M7 7l10 10M17 7 7 17" fill="none" stroke="#50291d" stroke-width="2.6" stroke-linecap="round"/>')))
await save('ring', sharp(shape(120, 120, '<circle cx="60" cy="60" r="56" fill="none" stroke="#fff" stroke-width="8"/>')))
// A plain white square, tinted for fills (the grass below the painting, meters, panels).
await save('white', sharp({ create: { width: 8, height: 8, channels: 4, background: '#ffffff' } }))

// The fishing view's HUD, bait tray and reel bar (pondgame Hud.tsx, BaitTray.tsx, ReelMeter.tsx, Water.tsx).
// The web shows emoji for the baits and chips; the game's fonts are ASCII, so they are drawn here as pictures
// by the repo's Chromium (Noto Color Emoji on Linux, as the web shows them there), with ★ and ∞ in white to tint.
const EMOJI = { worm: '🪱', shrimp: '🦐', berry: '🫐', cupcake: '🧁', fire: '🔥', hook: '🪝', target: '🎯', clover: '🍀', toolbox: '🧰', star: '★', infinity: '∞' }
{
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 120, height: 120 } })
  for (const [id, glyph] of Object.entries(EMOJI)) {
    await page.setContent(`<html><body style="margin:0;background:transparent"><span id="e" style="display:inline-block;font:96px/1 sans-serif;color:#fff">${glyph}</span></body></html>`)
    const png = await page.locator('#e').screenshot({ omitBackground: true })
    await save(`emoji-${id}`, sharp(png).trim({ threshold: 0 }), 96)
  }
  await browser.close()
}
const disc24 = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96"><circle cx="12" cy="12" r="12" fill="#c22252"/><g fill="#fff">${body}</g></svg>`)
await save('icon-gear', sharp(disc24('<path fill-rule="evenodd" d="M10.6 4h2.8l.4 2.1 1.5.8 2-.8 1.4 2.4-1.6 1.4v1.8l1.6 1.4-1.4 2.4-2-.8-1.5.8-.4 2.1h-2.8l-.4-2.1-1.5-.8-2 .8-1.4-2.4 1.6-1.4v-1.8L5.3 8.5l1.4-2.4 2 .8 1.5-.8ZM12 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z"/>')))
await save('icon-target', sharp(disc24('<circle cx="12" cy="12" r="6.6" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12" r="3.4" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="12" cy="12" r="1.2"/>')))
await save('icon-rod-disc', sharp(disc24('<path d="M6 18.5 17.5 5" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/><path d="M17.5 5c.6 4.4.4 7.6-.6 10.2" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/><circle cx="8.6" cy="15.6" r="1.7"/><path d="M15.6 16.4a1.4 1.4 0 0 1 2.6 0v1.4a1.3 1.3 0 0 1-2.6 0Z"/>')))
// PearlIcon (pondroom/lib/icons.tsx): the cream pearl on counters and prices.
await save('pearl-ui', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="60" height="60"><defs><radialGradient id="p" cx="38%" cy="34%" r="70%">
  <stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#f3ead8"/><stop offset="1" stop-color="#cdbb9c"/></radialGradient></defs>
  <circle cx="10" cy="10" r="8.4" fill="url(#p)" stroke="#8f6a4c" stroke-width="1.2"/><ellipse cx="7.4" cy="6.8" rx="2.2" ry="1.4" fill="#fff" opacity="0.9"/></svg>`)))
// The fish silhouette (museum.css pond-shadow mask), blurred as the web blurs it, tinted in the view.
const FISH = 'M29 9c-3.4-5-8.2-7.5-13-7.5S8.6 4 6.8 6.8L1 2.5v13l5.8-4.3c1.8 2.8 4.4 5.3 9.2 5.3s9.6-2.5 13-7.5Z'
await save('fish-shadow', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 36 24" width="216" height="144"><defs><filter id="b"><feGaussianBlur stdDeviation="0.9"/></filter></defs><path d="${FISH}" fill="#fff" filter="url(#b)"/></svg>`)))
await save('reel-fish', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 32 20" width="96" height="60"><path d="${FISH}" fill="#5fb4ea" stroke="#6d402e" stroke-width="1.8" stroke-linejoin="round"/><circle cx="22.5" cy="7.4" r="1.5" fill="#6d402e"/></svg>`)))
await save('reel-goal', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 24 22" width="72" height="66"><g fill="#dfeaf2" stroke="#6d402e" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M3 5.5h16l-2 13H5Z"/><path d="M2 5.5c0-5 18-5 18 0" fill="none"/></g></svg>`)))
await save('check', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="60" height="60"><path d="M4.5 10.5l3.6 3.6 7.4-8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`)))
// The treasure bubble and the net's scoop ring (pond-only.css .pond-treasure-bubble, .pond-scoop-spot).
await save('bubble', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 48 48" width="144" height="144"><defs><radialGradient id="g" cx="35%" cy="30%" r="50%">
  <stop offset="0" stop-color="#fffae0" stop-opacity="0.95"/><stop offset="0.55" stop-color="#ffd25c" stop-opacity="0.4"/><stop offset="0.7" stop-color="#ffd25c" stop-opacity="0"/></radialGradient>
  <filter id="o"><feGaussianBlur stdDeviation="3.5"/></filter></defs><circle cx="12" cy="12" r="11" fill="#ffd24e" opacity="0.7" filter="url(#o)"/>
  <circle cx="12" cy="12" r="11" fill="url(#g)" stroke="#ffe280" stroke-opacity="0.92" stroke-width="2"/></svg>`)))
await save('scoop-spot', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 66 34.5" width="198" height="104"><ellipse cx="27" cy="11.25" rx="26" ry="10.25" fill="none" stroke="#e9f8f6" stroke-opacity="0.82" stroke-width="2" stroke-dasharray="6 4"/>
  <circle cx="27" cy="11.25" r="4.9" fill="#fffcee" fill-opacity="0.7"/></svg>`)))
await save('chest', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -10 50 44" width="150" height="132"><defs><filter id="o"><feGaussianBlur stdDeviation="4"/></filter>
  <linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0.42" stop-color="#efc35f"/><stop offset="0.42" stop-color="#b97e36"/></linearGradient></defs>
  <rect x="1" y="1" width="28" height="22" rx="5" fill="#ffd24e" opacity="0.8" filter="url(#o)"/><rect x="1" y="1" width="28" height="22" rx="4" fill="url(#c)" stroke="#5a3524" stroke-width="2"/></svg>`)))

// The woodland right of the painting (art.ts edgeTexture 'right'), only the part the camera can reach.
const scene = sharp(x2('scene'))
const meta = await scene.metadata()
const W = meta.width
const H = meta.height
const grassRaw = await sharp(x2('scene')).extract({ left: 0, top: Math.floor(0.995 * H), width: W, height: 2 }).resize(1, 1, { fit: 'fill' }).raw().toBuffer()
const grass = { r: grassRaw[0], g: grassRaw[1], b: grassRaw[2], alpha: 1 }
const forestPx = Math.round(W * 0.19 * 5)
const overlapPx = Math.round(W * 0.19 * 0.85)
const cw = forestPx + overlapPx
const foliageBottom = Math.min(...layout.water.map(([, y]) => y)) - 0.02
const fh = Math.round(H * foliageBottom)
const grassStrip = await sharp(x2('scene')).extract({ left: 0, top: Math.round(H * 0.89), width: W, height: H - Math.round(H * 0.89) })
  .resize(cw, Math.round(H * 0.4), { fit: 'fill' }).png().toBuffer()
// Foliage fades out over its last 8% of the picture's height (a linear mask on alpha).
const foliageRaw = await sharp(x2('scene')).extract({ left: 0, top: 0, width: W, height: fh }).resize(cw, fh, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
const fadeTop = H * (foliageBottom - 0.08)
for (let y = 0; y < fh; y++) {
  const a = y < fadeTop ? 1 : Math.max(0, 1 - (y - fadeTop) / (fh - fadeTop))
  for (let x = 0; x < cw; x++) foliageRaw[(y * cw + x) * 4 + 3] *= a
}
const seamRaw = await sharp(x2('scene')).extract({ left: W - overlapPx, top: 0, width: overlapPx, height: H }).ensureAlpha().raw().toBuffer()
for (let y = 0; y < H; y++) for (let x = 0; x < overlapPx; x++) seamRaw[(y * overlapPx + x) * 4 + 3] *= 1 - x / overlapPx
const edgeFull = await sharp({ create: { width: cw, height: H, channels: 4, background: grass } })
  .composite([
    { input: grassStrip, top: Math.round(H * 0.6), left: 0 },
    { input: foliageRaw, raw: { width: cw, height: fh, channels: 4 }, top: 0, left: 0 },
    { input: seamRaw, raw: { width: overlapPx, height: H, channels: 4 }, top: 0, left: 0 },
  ]).png().toBuffer()
// The canvas starts at world x SCENE_W - EDGE_REACH; keep up to world x 14.5 (the camera stops at about 13.9).
const reach = SCENE_W * 0.19 * 0.85
const keep = Math.round(((14.5 - (SCENE_W - reach)) / (SCENE_W * 0.19 * 5.85)) * cw)
await save('edge-right', sharp(edgeFull).extract({ left: 0, top: 0, width: keep, height: H }))
writeFileSync(join(out, 'edge-right.json'), JSON.stringify({ units: (keep / cw) * SCENE_W * 0.19 * 5.85, grass: '#' + [grass.r, grass.g, grass.b].map((v) => v.toString(16).padStart(2, '0')).join('') }) + '\n')

// Atlases: the painting alone (one 2048 page), the left garden, and everything else.
const atlas = (file, ids) => writeFileSync(join(out, file), ids.map((id) => `images {\n  image: "/assets/pond/${id}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
atlas('pond_scene.atlas', ['scene'])
atlas('pond_left.atlas', ['scene-left'])
atlas('pond_props.atlas', ['edge-right', 'forest-door', 'forest-door-sign', 'notice-sign', 'bait-shop', 'forest-journal-signed', 'bridge', 'lily',
  'sparkles', 'stone-path-baked', 'ripple-a', 'ripple-b', 'ripple-c', 'ripple-bobber', 'white'])
atlas('pond_fish.atlas', ['fish-pond-sign', 'fish-score-sign', 'fish-bucket', 'fish-float', 'fish-float-hook', 'fish-rod',
  'fish-fishing-hat', 'fish-splash', 'fish-net', 'species-star-snapper', 'species-crab', 'species-puffer', 'species-blobfish',
  ...catches.map((c) => `catch-${c}`), 'white', 'round', 'disc', 'icon-rod', 'pearl', 'rays', 'icon-tool', 'icon-album', 'icon-camera', 'icon-close', 'ring',
  ...Object.keys(EMOJI).map((e) => `emoji-${e}`), 'icon-gear', 'icon-target', 'icon-rod-disc', 'pearl-ui', 'fish-shadow', 'reel-fish', 'reel-goal',
  'check', 'bubble', 'scoop-spot', 'chest'])

// The room's panels (pondroom PondPanels.tsx and its panels): the rules board, the three cards' painted chrome
// as the web's CSS draws it (frame, wood header, rules and bands, with every word and control hidden), baked
// from the dev server at 2x and slice-9'd in the view, and a few glyphs. Needs http://localhost:3000.
async function exportPanels() {
  const { FIX } = await import('../scripts/pond-fixture.mjs')
  const { chromium } = await import('playwright')
  await save('rules-board', sharp(join(pond, 'rules-board.png')), 900)
  const glyph = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="#fff">${body}</svg>`)
  await save('icon-trophy', sharp(glyph('<path d="M8 5h8v4.5a4 4 0 0 1-8 0Z"/><path d="M8 6.5H5.6a2.4 2.4 0 0 0 2.6 3.9M16 6.5h2.4a2.4 2.4 0 0 1-2.6 3.9" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M11 13.2h2v2.6h-2zM8.6 16.2h6.8a.8.8 0 0 1 .8.8v1.4H7.8V17a.8.8 0 0 1 .8-.8Z"/>')))
  await save('icon-scroll', sharp(glyph('<path d="M7.5 5.5h9a2 2 0 0 1 2 2v.5h-2.2v9a2.5 2.5 0 0 1-2.5 2.5H7.8A2.3 2.3 0 0 1 5.5 17v-.5h2V7.5a2 2 0 0 1 0-2Z"/>')))
  await save('icon-scroll-lines', sharp(glyph('<path d="M9.6 9.6h4.6M9.6 12.2h4.6M9.6 14.8h3" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>')))
  // PondLoading's flower (a five-petal bloom with an open middle) and its glow.
  const petals = Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2
    return `<circle cx="${50 + 24 * Math.cos(a)}" cy="${50 + 24 * Math.sin(a)}" r="19"/>`
  }).join('')
  await save('flower', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="150" height="150"><mask id="m"><rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="13" fill="#000"/></mask><g fill="#fff" mask="url(#m)">${petals}</g></svg>`)))
  await save('glow', sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="128" height="128" fill="url(#g)"/></svg>`)))

  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.route('**/api/**', (r) => {
    const path = new URL(r.request().url()).pathname
    if (path === '/api/pond/feed') return r.fulfill({ json: [] })
    if (path === '/api/pond/special') return r.fulfill({ json: FIX.special })
    if (path === '/api/me') return r.fulfill({ json: { member: { id: 'm-1' } } })
    if (path === '/api/pond/state') return r.fulfill({ json: FIX.state() })
    if (path === '/api/pond/bounties') return r.fulfill({ json: FIX.bounties() })
    if (path === '/api/pond/dex') return r.fulfill({ json: FIX.dex })
    if (r.request().method() !== 'GET') return r.fulfill({ status: 403, json: { error: 'read_only' } })
    if (/^\/api\/(me|wallet|pond)/.test(path)) return r.fulfill({ status: 401, json: { error: 'signed_out' } })
    return r.fallback()
  })
  await page.addInitScript(() => localStorage.setItem('tm_member', 'm-1'))
  const fresh = async () => { await page.goto('http://localhost:3000/museum/pond', { waitUntil: 'networkidle' }); await page.waitForTimeout(2500) }
  const bake = async (id, kind, card, after) => {
    await fresh()
    await page.$eval(`.pond-landmark.is-${kind}`, (e) => e.click())
    await page.waitForSelector('.pond-room-panel', { timeout: 20000 })
    if (after) await after()
    await page.waitForSelector(card, { timeout: 20000 })
    await page.waitForTimeout(900)
    await page.addStyleTag({ content: `html, body { background: transparent !important } body * { visibility: hidden !important; animation: none !important }
      ${card}, ${card} > * { visibility: visible !important }` })
    await page.waitForTimeout(200)
    const r = await page.$eval(card, (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
    const pad = 6
    let png = await page.screenshot({ omitBackground: true, clip: { x: r.x - pad, y: r.y - pad, width: r.w + 2 * pad, height: r.h + 2 * pad } })
    if (id === 'card-journal') {
      // The journal's bands move with its content: painted out here (each band row takes the paper row above it), drawn in the view.
      const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const mid = (y) => (y * info.width + Math.floor(info.width / 2)) * 4
      for (let y = 1; y < info.height; y++) {
        const o = mid(y)
        if (data[o] === 216 && data[o + 1] === 184 && data[o + 2] === 146) data.copy(data, y * info.width * 4, (y - 1) * info.width * 4, y * info.width * 4)
      }
      png = await sharp(data, { raw: info }).png().toBuffer()
    }
    await save(id, sharp(png))
    console.log(`${id} card ${JSON.stringify(r)} pad ${pad}`)
  }
  await bake('card-notice', 'bounties', '.pond-room-panel-card', () => page.$eval('.pond-rules-notice', (e) => e.click()))
  await bake('card-shop', 'fishmonger', '.pond-room-panel-card')
  await bake('card-journal', 'fishdex', '.pond-journal-card')
  await browser.close()
  const ids = ['rules-board', 'icon-trophy', 'icon-scroll', 'icon-scroll-lines', 'flower', 'glow', 'card-notice', 'card-shop', 'card-journal']
  writeFileSync(join(out, 'pond_panels.atlas'), ids.map((id) => `images {\n  image: "/assets/pond/${id}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
}
