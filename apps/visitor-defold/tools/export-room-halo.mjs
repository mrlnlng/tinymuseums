// The tidy-mode halo the web bakes in cozy.ts haloTexture (R2-3): the mess drawing's silhouette,
// padded by GLOW_REACH 0.14 world units, cast as a blurred gold shadow (shadowBlur, drawn 3 times)
// and later drawn additively at 0.6-1.0 opacity. A Defold sprite cannot blur at runtime, so this bakes
// the same canvas for each ordinary mess from the room's own picture and the room draws it from
// room.atlas. The maths are the web's, in world units:
//   padX = round(0.14 / width * w), padY = round(0.14 / height * h)
//   shadowBlur = max(padX, padY) * 0.9, canvas 2D's sigma = shadowBlur / 2
//   three passes of the same shadow: alpha = 1 - (1 - blurred alpha)^3
//
// Run from the repo root: node apps/visitor-defold/tools/export-room-halo.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const out = join(app, 'assets/room')
const GOLD = { r: 255, g: 214, b: 110 }

// Messes whose whole surface wears: they get a repair badge instead of a halo (cozy.ts glow() skips
// covers, and lua/room.lua M.WEAR turns these two into covers).
const COVERS = new Set(['wall-wear', 'floor-wear'])
const { THEMES } = await import(join(repo, 'packages/core/src/rooms/themes.ts'))

const halos = []
for (const [ref, spec] of Object.entries(THEMES.cozy.messes)) {
  if (COVERS.has(ref)) continue
  const source = readFileSync(join(out, `prop-${ref}.png`))
  const meta = await sharp(source).metadata()
  const w = meta.width, h = meta.height
  const padX = Math.round((0.14 / spec.width) * w)
  const padY = Math.round((0.14 / spec.height) * h)
  const sigma = Math.max(padX, padY) * 0.9 / 2
  const margin = Math.ceil(3 * sigma)
  // The silhouette as a grey image, padded so the blur's tail is not clipped, blurred, then cropped
  // back to the web's padded canvas.
  const alpha = await sharp(source).ensureAlpha().extractChannel(3).toColourspace('b-w').png().toBuffer()
  const extended = await sharp(alpha)
    .extend({ top: padY + margin, bottom: padY + margin, left: padX + margin, right: padX + margin, background: { r: 0, g: 0, b: 0 } })
    .toBuffer()
  const blurred = await sharp(extended)
    .blur(sigma)
    .extract({ left: margin, top: margin, width: w + 2 * padX, height: h + 2 * padY })
    .raw().toBuffer({ resolveWithObject: true })
  const px = blurred.data, channels = blurred.info.channels
  const width = w + 2 * padX, height = h + 2 * padY, count = width * height
  const rgba = Buffer.alloc(count * 4)
  for (let i = 0; i < count; i++) {
    const a = px[i * channels] / 255
    const cover = 1 - (1 - a) ** 3
    rgba[i * 4] = GOLD.r
    rgba[i * 4 + 1] = GOLD.g
    rgba[i * 4 + 2] = GOLD.b
    rgba[i * 4 + 3] = Math.round(cover * 255)
  }
  const png = await sharp(rgba, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer()
  writeFileSync(join(out, `halo-prop-${ref}.png`), png)
  halos.push(ref)
  console.log(`halo-prop-${ref}.png ${w + 2 * padX}x${h + 2 * padY} pad=${padX},${padY} sigma=${sigma.toFixed(2)}`)
}

// Keep room.atlas in step: the export-room.mjs picture list, then the halos before the packing options.
const atlas = join(app, 'main/room/room.atlas')
let text = readFileSync(atlas, 'utf8')
for (const ref of halos) {
  const image = `/assets/room/halo-prop-${ref}.png`
  if (text.includes(`image: "${image}"`)) continue
  text = text.replace(/\nmargin: 0\n/, `\nimages {\n  image: "${image}"\n}\nmargin: 0\n`)
}
writeFileSync(atlas, text)
console.log(`${halos.length} halos`)
