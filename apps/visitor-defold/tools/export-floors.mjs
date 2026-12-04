// Placeholder floor finishes: tinted copies of the room's floor.png, until real carpet and tile art
// exists. The five non-default finishes are written beside the floor and listed in room.atlas.
// Run from anywhere: node apps/visitor-defold/tools/export-floors.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const assetDir = join(app, 'assets/room')
const floor = join(assetDir, 'floor.png')

const FLOORS = {
  'floor-honey': (image) =>
    image.modulate({ brightness: 1.42, saturation: 0.55 }).tint({ r: 232, g: 190, b: 126 }),
  'floor-walnut': (image) =>
    image.modulate({ brightness: 0.55, saturation: 0.6 }).tint({ r: 96, g: 58, b: 34 }),
  'floor-slate': (image) =>
    image.modulate({ brightness: 1.05, saturation: 0.2 }).tint({ r: 126, g: 136, b: 148 }),
  // Carpets are the same boards softened and blurred, so a placeholder still reads as fabric.
  'carpet-rose': (image) =>
    image
      .modulate({ brightness: 1.25, saturation: 0.4 })
      .tint({ r: 214, g: 154, b: 160 })
      .blur(1.25),
  'carpet-sage': (image) =>
    image
      .modulate({ brightness: 1.2, saturation: 0.4 })
      .tint({ r: 154, g: 178, b: 140 })
      .blur(1.25),
}

const source = readFileSync(floor)
for (const [id, tint] of Object.entries(FLOORS)) {
  const png = await tint(sharp(source)).png({ compressionLevel: 9 }).toBuffer()
  writeFileSync(join(assetDir, `${id}.png`), png)
  console.log(`${id}.png`)
}

// Keep room.atlas in step with the pictures just written, in the same entry format as the others.
const atlasPath = join(app, 'main/room/room.atlas')
let atlas = readFileSync(atlasPath, 'utf8')
for (const id of Object.keys(FLOORS)) {
  const image = `/assets/room/${id}.png`
  if (atlas.includes(`image: "${image}"`)) continue
  const block = `images {\n  image: "${image}"\n}\n`
  const at = atlas.indexOf('margin: 0')
  atlas = at < 0 ? atlas + block : atlas.slice(0, at) + block + atlas.slice(at)
}
writeFileSync(atlasPath, atlas)
console.log(`${Object.keys(FLOORS).length} floors`)
