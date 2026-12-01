// Exports the entrance bay's committed hall art to PNG, the Defold atlas, the hit masks and SOURCES.md.
// Run from anywhere: node apps/visitor-defold/tools/export-fixture.mjs
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp' // already in node_modules (via next); no new dependency

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const immutable = join(repo, 'apps/web/public/immutable')
const manifestPath = join(repo, 'apps/web/src/generated/asset-manifest.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

// The hall's sprite masks and file stems share names like "help/cat-1"; Defold ids cannot hold "/".
const flat = (name) => name.replaceAll('/', '-')
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const rel = (p) => relative(repo, p)

// The entrance bay at @2x, the density phones load (shared/lib/assets.ts PHONE_MEDIA).
// Atlas sprites are cut from the sheet the hall draws them from; the rest are standalone images.
// plaque and pedestal-1 are drawn by the first gallery bay (scene.ts mount, pedestal.ts).
// frame and frame-landscape are the empty painted frames (the same aspect as the pieces): a slot's placeholder.
const HALF = new Set(['frame', 'frame-landscape'])
const BAY = ['hall/wallpaper', 'hall/baseboard', 'floor', 'door', 'hall/christmas-tree', 'help-center', 'help/cat-1', 'bunny-left', 'bunny-right', 'plaque', 'pedestal-1', 'pedestal-2', 'pedestal-3', 'pedestal-4', 'pedestal-5', 'frame', 'frame-landscape']

// The first gallery bay's paintings (gallery-1 in layout.ts cutRooms): hall slots 0-3 of epoch 33, as
// GET /api/hall returns them (core domain/epoch.ts getHallSlice). Read once with this SELECT-only
// query against the local tiny-museum-db; shortcut: frozen here, re-run it if the local epoch changes.
//   with visible as (select (row_number() over (order by s.index) - 1)::int as index, p.id, p.title,
//     p.flattened_key, p.flattened_width, p.flattened_height, p.flattened_version
//     from epoch_slots s join pieces p on p.id = s.piece_id join artists a on a.id = p.artist_id
//     where s.epoch_id = 33 and a.status = 'live' and p.flattened_key is not null and not exists (...suppressions))
//   select * from visible where index >= 0 order by index limit 4
// The hall draws image.avifUrl when the browser decodes AVIF (scene.ts beginLoad, prefersAvif) and
// uploads it at full size (assets.ts bitmapTexture); version 6 >= FRAME_AVIF_SINCE, so the .avif key.
const PIECES = [
  { slot: 0, id: 'af5e9007-78f3-401e-bc52-78dc3e339f50', title: 'Jiji Learns to Fish', w: 821, h: 1160 },
  { slot: 1, id: '3a6206aa-a476-442b-a4f4-815d2796bab9', title: "Totoro's Starry Night", w: 821, h: 1160 },
  { slot: 2, id: '0df110f9-dd63-4d8c-80e3-c3c23e84df84', title: "Mononoke's Meadow", w: 1160, h: 821 },
  { slot: 3, id: 'd4e24f47-9655-4390-a0aa-70cb1b8c6505', title: 'Kiki on an Art Retreat', w: 821, h: 1160 },
]
const media = join(repo, '.data/media') // STORAGE_DIR in the repo-root .env
// Display tiers by long edge (lua/art.lua TIERS). Lossless: a palette PNG moved 7% of colour channels by
// more than 8 levels. sharp premultiplies alpha while resizing, so soft frame edges gain no fringe.
const TIERS = [640, 1024]
const DETAIL = 320 // side of the 1:1 detail crop in each reference image

function atlasRect(name) {
  for (const group of Object.values(manifest.atlases)) {
    for (const sheet of group.x2) if (sheet.sprites[name]) return { file: sheet.src, rect: sheet.sprites[name] }
  }
  return null
}

async function exportPng(file, rect, id, dir = 'hall') {
  const source = readFileSync(file)
  let image = sharp(source)
  if (rect) {
    const [left, top, width, height] = rect
    image = image.extract({ left, top, width, height })
  }
  // Placeholders show only until a painting arrives; half size keeps 0.7 MB out of the first download.
  if (HALF.has(id)) image = image.resize({ width: Math.round((rect ? rect[2] : (await sharp(source).metadata()).width) / 2) })
  const png = await image.png().toBuffer({ resolveWithObject: true })
  const out = join(app, `assets/${dir}/${id}.png`)
  writeFileSync(out, png.data)
  const meta = await sharp(source).metadata()
  return { source, png, out, meta }
}

const rows = []
const ids = []
mkdirSync(join(app, 'assets/hall'), { recursive: true })
mkdirSync(join(app, 'assets/pieces'), { recursive: true })
for (const name of BAY) {
  const packed = atlasRect(name)
  const file = join(immutable, packed ? packed.file : manifest.images[name].x2.src)
  const { source, png, out, meta } = await exportPng(file, packed?.rect, flat(name))
  ids.push(flat(name))
  rows.push(
    `| ${flat(name)} | \`${rel(file)}\`${packed ? ` rect ${packed.rect.join(',')}` : ''} | ${meta.width}x${meta.height} | \`${sha(source)}\` | \`${rel(out)}\` ${png.info.width}x${png.info.height} | \`${sha(png.data)}\` |`,
  )
}

// The lobby pillar and the red cushion resting on it (lobby-gallery-door.ts createLobbyPillar). The web
// keeps both in CONFIG.atelier; they are not part of the entrance's atlas sheet, so export them directly.
const EXTRA = [
  ['atelier-column', manifest.atelier.column],
  ['atelier-pillow-red', manifest.atelier.pillowRed],
]
for (const [id, entry] of EXTRA) {
  const file = join(immutable, entry.src)
  const { source, png, out, meta } = await exportPng(file, null, id)
  ids.push(id)
  rows.push(
    `| ${id} | \`${rel(file)}\` | ${meta.width}x${meta.height} | \`${sha(source)}\` | \`${rel(out)}\` ${png.info.width}x${png.info.height} | \`${sha(png.data)}\` |`,
  )
}

const pieceRows = []
const tierRows = []
for (const piece of PIECES) {
  const id = `piece-${piece.id.slice(0, 8)}`
  const file = join(media, `pieces/${piece.id}/frame/v6.avif`)
  // Not in the atlas: the game streams these at runtime from pieces/<id>.png, as the web hall streams its frames.
  const { source, png, out, meta } = await exportPng(file, null, id, 'pieces')
  if (png.info.width !== piece.w || png.info.height !== piece.h) throw new Error(`${file} is not ${piece.w}x${piece.h}`)
  for (const tier of TIERS) {
    const out = join(app, `assets/pieces/${id}@${tier}.png`)
    const t = await sharp(png.data).resize({ width: tier, height: tier, fit: 'inside' }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer({ resolveWithObject: true })
    writeFileSync(out, t.data)
    tierRows.push(`| ${id} | ${tier} | ${t.info.width}x${t.info.height} | ${t.data.length} | ${t.info.width * t.info.height * 4} | \`${rel(out)}\` | \`${sha(t.data)}\` |`)
  }
  tierRows.push(`| ${id} | original (close-up only) | ${png.info.width}x${png.info.height} | ${png.data.length} | ${png.info.width * png.info.height * 4} | \`${rel(out)}\` | \`${sha(png.data)}\` |`)
  // Reference: the same 1:1 detail of the original and of each tier scaled back up to the original's size.
  const left = Math.round((png.info.width - DETAIL) / 2), top = Math.round(png.info.height * 0.4)
  const crops = [await sharp(png.data).extract({ left, top, width: DETAIL, height: DETAIL }).png().toBuffer()]
  for (const tier of TIERS) {
    const up = await sharp(join(app, `assets/pieces/${id}@${tier}.png`)).resize(png.info.width, png.info.height).png().toBuffer()
    crops.push(await sharp(up).extract({ left, top, width: DETAIL, height: DETAIL }).png().toBuffer())
  }
  mkdirSync(join(app, 'bench/art-tiers'), { recursive: true })
  await sharp({ create: { width: DETAIL * crops.length, height: DETAIL, channels: 4, background: '#00000000' } })
    .composite(crops.map((input, i) => ({ input, left: i * DETAIL, top: 0 }))).png().toFile(join(app, `bench/art-tiers/${id}.png`))
  pieceRows.push(
    `| ${piece.slot} | ${id} | \`${piece.id}\` | ${piece.title} | \`.data/media/pieces/${piece.id}/frame/v6.avif\` ${meta.width}x${meta.height} | \`${sha(source)}\` | \`${rel(out)}\` ${png.info.width}x${png.info.height}, ${png.info.channels} channels | \`${sha(png.data)}\` |`,
  )
}

// Scenery past the entrance (cafe.ts, giftshop.ts, guestboard.ts, the hall's doors): streamed through the
// art queue like the paintings, as the web loads it behind the hall, so the atlas stays one 4096x2048 page.
const SCENERY = ['gift-shop', 'cafe/front', 'cafe/sign-removebg', 'cafe/menu', 'cafe/buy-matcha', 'cafe/thanks-board', 'cafe/cat-1', 'guestboard/board-hall', 'guestboard/sit-area', 'pond/forest-door', 'gallery-door']
const sceneryRows = []
for (const name of SCENERY) {
  const packed = atlasRect(name)
  const src = name === 'gallery-door' ? manifest.galleryDoor.src : packed ? packed.file : manifest.images[name].x2.src
  const file = join(immutable, src)
  let image = sharp(readFileSync(file))
  if (packed) image = image.extract({ left: packed.rect[0], top: packed.rect[1], width: packed.rect[2], height: packed.rect[3] })
  const full = await image.png().toBuffer({ resolveWithObject: true })
  const id = `scenery-${flat(name)}`
  for (const tier of TIERS) {
    const out = join(app, `assets/pieces/${id}@${tier}.png`)
    const t = await sharp(full.data).resize({ width: tier, height: tier, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer({ resolveWithObject: true })
    writeFileSync(out, t.data)
    sceneryRows.push(`| ${id} | \`${rel(file)}\`${packed ? ` rect ${packed.rect.join(',')}` : ''} | ${tier} | ${t.info.width}x${t.info.height} | ${t.data.length} | \`${rel(out)}\` | \`${sha(t.data)}\` |`)
  }
}

// The plaque cut where board.ts stretchedBoard cuts it (CUTS), so a sign stretches only its middle.
const plaquePng = readFileSync(join(app, 'assets/hall/plaque.png'))
const plaqueW = (await sharp(plaquePng).metadata()).width
const CUTS = [0, 0.28, 0.72, 1]
for (const [i, part] of ['l', 'm', 'r'].entries()) {
  const left = Math.round(CUTS[i] * plaqueW), right = Math.round(CUTS[i + 1] * plaqueW)
  const out = join(app, `assets/hall/plaque-${part}.png`)
  const png = await sharp(plaquePng).extract({ left, top: 0, width: right - left, height: (await sharp(plaquePng).metadata()).height }).png().toBuffer({ resolveWithObject: true })
  writeFileSync(out, png.data)
  ids.push(`plaque-${part}`)
  rows.push(`| plaque-${part} | \`${rel(join(app, 'assets/hall/plaque.png'))}\` x ${left}-${right} | ${plaqueW} wide | \`${sha(plaquePng)}\` | \`${rel(out)}\` ${png.info.width}x${png.info.height} | \`${sha(png.data)}\` |`)
}

// Drawn by tools/export-economy-ui.mjs (the hidden coin) and tools/export-hall-labels.mjs (the gift shop's
// and the fun zone's HTML labels); kept in the atlas here.
const OTHERS = ['coin', 'gift-shop-note', 'gift-shop-sign', 'gift-shop-button', 'fun-zone-sign']
writeFileSync(
  join(app, 'assets/hall/hall.atlas'),
  [...ids, ...OTHERS].map((id) => `images {\n  image: "/assets/hall/${id}.png"\n}\n`).join('') +
    'margin: 0\nextrude_borders: 2\ninner_padding: 0\n',
)

// Masks: the same committed mask sheet hall/scene/assets.ts loadMasks() reads (red channel per sprite
// rect, already at hit.ts's mask resolution), thresholded at hit.ts OPAQUE_ALPHA and spread by REACH.
// Format (little endian): "TMK1", u16 width, u16 height, exact bit plane, expanded bit plane.
// Pixel p = y * width + x with y = 0 the image's top row; bit p % 8 (LSB first) of byte floor(p / 8).
const OPAQUE_ALPHA = 32
const REACH = 3
const maskFile = join(immutable, manifest.masks.file)
const maskSource = readFileSync(maskFile)
const sheet = await sharp(maskSource).raw().toBuffer({ resolveWithObject: true })
mkdirSync(join(app, 'assets/masks'), { recursive: true })
const maskRows = []
for (const [name, [mx, my, w, h]] of Object.entries(manifest.masks.sprites)) {
  const exact = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) exact[y * w + x] = sheet.data[((my + y) * sheet.info.width + mx + x) * sheet.info.channels] >= OPAQUE_ALPHA ? 1 : 0
  // max-then-threshold equals threshold-then-dilate, so spreading the bits matches hit.ts spread().
  const expanded = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let on = 0
      for (let ky = Math.max(0, y - REACH); !on && ky <= Math.min(h - 1, y + REACH); ky++)
        for (let kx = Math.max(0, x - REACH); kx <= Math.min(w - 1, x + REACH); kx++) if (exact[ky * w + kx]) { on = 1; break }
      expanded[y * w + x] = on
    }
  const plane = Math.ceil((w * h) / 8)
  const buf = Buffer.alloc(8 + plane * 2)
  buf.write('TMK1', 0, 'latin1')
  buf.writeUInt16LE(w, 4)
  buf.writeUInt16LE(h, 6)
  for (let p = 0; p < w * h; p++) {
    if (exact[p]) buf[8 + (p >> 3)] |= 1 << (p & 7)
    if (expanded[p]) buf[8 + plane + (p >> 3)] |= 1 << (p & 7)
  }
  const out = join(app, `assets/masks/${flat(name)}.mask`)
  writeFileSync(out, buf)
  maskRows.push(`| ${flat(name)} | ${mx},${my},${w},${h} | \`${rel(out)}\` | \`${sha(buf)}\` |`)
}

writeFileSync(
  join(app, 'assets/SOURCES.md'),
  `# Sources

Generated by \`node apps/visitor-defold/tools/export-fixture.mjs\` from committed files only.
Inputs: \`${rel(manifestPath)}\` (sha256 \`${sha(readFileSync(manifestPath))}\`).

## Hall bay sprites (@2x)

| Id | Source | Source size | Source sha256 | Output | Output sha256 |
| --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## First gallery bay paintings (epoch 33, slots 0-3): the additive PNG derivative, served at runtime

Not in hall.atlas: the game loads each \`assets/pieces/<id>.png\` at runtime (fixture.lua \`remote\`).
The PNG is an additive derivative of the frame image under \`.data/media\` (STORAGE_DIR), chosen from the
local tiny-museum-db. Each frame already has its painted frame baked in; titles and artist names are
drawn at runtime (DOM overlay) and are not exported.

| Slot | Id | DB piece id | Title | Source | Source sha256 | Output | Output sha256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
${pieceRows.join('\n')}

## Painting tiers

The hall loads the smallest tier at least as long as the painting is drawn on screen, and never the
original (lua/art.lua). Decoded is width x height x 4 bytes. Reference images, the same 1:1 detail of the
original then each tier scaled back up (left to right: original, ${TIERS.join(', ')}): \`apps/visitor-defold/bench/art-tiers/<id>.png\`.

| Id | Tier (long edge) | Size | Bytes | Decoded bytes | Output | Output sha256 |
| --- | --- | --- | --- | --- | --- | --- |
${tierRows.join('\n')}

## Scenery past the entrance: streamed like the paintings

The cafe, gift shop, guest board and door art, cut from the scenery sheets at @2x and never enlarged.

| Id | Source | Tier | Size | Bytes | Output | Output sha256 |
| --- | --- | --- | --- | --- | --- | --- |
${sceneryRows.join('\n')}

## Hit masks

All from \`${rel(maskFile)}\` (${sheet.info.width}x${sheet.info.height}, sha256 \`${sha(maskSource)}\`), the mask sheet the
web hall loads for atlas sprites. Rect is x,y,w,h in that sheet.

| Id | Rect | Output | Output sha256 |
| --- | --- | --- | --- |
${maskRows.join('\n')}

## Tools

- sharp 0.33.5: already in the repo's node_modules (pulled in by next); not added as a dependency.
- LuaJIT 2.1 at commit 63c8f1a9b479ba5518cf6a170ff7729178bc3cfd (2026-11-11), built from source by
  \`tools/parity.mjs\` into \`apps/visitor-defold/tools/.luajit/\` (gitignored) on first run.
`,
)
console.log(`wrote ${rows.length} sprites, ${pieceRows.length} paintings, ${tierRows.length} painting tiers, ${maskRows.length} masks`)
