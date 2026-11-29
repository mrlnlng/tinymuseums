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
for (const name of catches) await save(`catch-${name}`, sharp(join(pond, `catch/${name}.png`)), 300)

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
// A plain white square, tinted for fills (the grass below the painting, meters, panels).
await save('white', sharp({ create: { width: 8, height: 8, channels: 4, background: '#ffffff' } }))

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
  ...catches.map((c) => `catch-${c}`), 'white'])
