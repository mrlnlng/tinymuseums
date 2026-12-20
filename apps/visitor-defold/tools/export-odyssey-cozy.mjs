// Export the selected dobo_ui Cozy Fishing art for Odyssey's own atlas.
// Usage: node tools/export-odyssey-cozy.mjs /path/to/Cozy_Fishing_doboui
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const [pack] = process.argv.slice(2)
if (!pack) throw new Error('Pass the path to the Cozy_Fishing_doboui pack.')
const app = fileURLToPath(new URL('..', import.meta.url))
const out = join(app, 'assets/odyssey/cozy')
await mkdir(out, { recursive: true })

const icon = (id) => `Icons/IconOutline/256px/icon_${id}.png`
const tube = 'FishBalanceBar/Horizontal/Outline/Short'
const assets = [
  ['bottle', icon(2), 176],
  ['lure', icon(6), 176],
  ['pearl', icon(27), 176],
  ['map', icon(39), 200],
  ['chest', icon(41), 256],
  ['anchor', icon(28), 112],
  ['life-ring', icon(18), 132],
  ['score-plaque', 'Containers/wooden_panel.png', 385],
  ['logbook', 'Containers/cozy_fish_book.png', 1140],
  ['find-card', 'Cards/card_pinned_default_wood.png', 256],
  ['stamp-tube', `${tube}/pipe_outline_short_horizontal_bar.png`, 488],
  ['stamp-tube-full', `${tube}/pipe_water_bubbles_outline_short_horizontal_bar.png`, 488],
  ['treasure-light', 'Effects/light_effect.png', 192],
]
for (const [name, source, max] of assets) {
  await sharp(join(pack, source)).resize(max, max, { fit: 'inside', withoutEnlargement: true })
    .png().toFile(join(out, `cozy-${name}.png`))
}

// Retain the fish shapes as alpha masks so the sea can tint them as silhouettes.
for (const [name, id] of [['sardine', 2], ['angler', 14], ['squid', 15]]) {
  const { data, info } = await sharp(join(pack, `FishIcons/FishIconDefault/256px/fish_icon_${id}.png`))
    .resize(128, 128, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) data.fill(255, i, i + 3)
  const file = `fish-${name}`
  await sharp(data, { raw: info }).png().toFile(join(out, `cozy-${file}.png`))
  assets.push([file])
}
await writeFile(join(app, 'main/odyssey/cozy.atlas'), assets.map(([name]) =>
  `images {\n  image: "/assets/odyssey/cozy/cozy-${name}.png"\n}\n`).join('') + 'margin: 2\nextrude_borders: 2\n')
