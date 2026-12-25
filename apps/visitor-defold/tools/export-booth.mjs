// The hall's meet and greet booth from the owner's drawings, and its props as drawn for wearing. Where the worn ones
// sit on each character is in tools/export-sockets.mjs. Writes assets/booth/*.png, booth.atlas and lua/booth_art.lua.
//   node apps/visitor-defold/tools/export-booth.mjs "<second booth folder>" "<first booth folder, for the separate props>"
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const [src, first] = process.argv.slice(2)
if (!src || !first) throw new Error('the folders of both drawings are needed')
const out = join(app, 'assets/booth')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const PX = 208 // pixels per world unit
const UNIT = 0.535 / 116 // world units per pixel of the new files, from their size in mock.png
const W = 1131, H = 1011 // backdrop.png; the first drawing is the same canvas at 6503 x 5809
const MID = 540, FOOT = 966 // the posts' middle and feet on it
const TRIM = { background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 2 }
const n = (v) => Number(v.toFixed(4))
const layer = (i) => sharp(join(first, `Untitled_Artwork-${i}.png`)).resize({ width: W, height: H, fit: 'fill' }).ensureAlpha()

const pieces = []
// at(x, y): the world place, from the booth's middle and feet, of a point of the picture; unit: world units per pixel.
async function piece(name, input, unit, at) {
  const { data, info } = await sharp(input).trim(TRIM).png().toBuffer({ resolveWithObject: true })
  const w = Math.round(info.width * unit * PX), h = Math.round(info.height * unit * PX)
  await sharp(data).resize(w, h, { fit: 'fill' }).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  const [x, y] = at(-info.trimOffsetLeft + info.width / 2, -info.trimOffsetTop + info.height / 2)
  pieces.push({ name, x: n(x), y: n(y), w: n(w / PX), h: n(h / PX) })
}
const onBackdrop = (x, y) => [(x - MID) * UNIT, (FOOT - y) * UNIT]

// The backdrop: the wall showed through thin slits in its curtain, and the red hat is painted on. The slits are filled,
// and the hat, a prop, is taken off: the curtain above it runs on down, with the portrait from the first drawing.
const back = await sharp(join(src, 'backdrop.png')).ensureAlpha().raw().toBuffer()
const px = (x, y) => (y * W + x) * 4
for (let y = 150; y < 930; y++) {
  for (let x = 90; x < 960; x++) {
    if (back[px(x, y) + 3] >= 250) continue
    let end = x
    while (end < 960 && back[px(end, y) + 3] < 250) end++
    if (end - x > 16) { x = end; continue }
    const l = px(x - 1, y), r = px(end, y)
    for (let i = x; i < end; i++) {
      const p = px(i, y), a = back[p + 3] / 255, t = (i - x + 1) / (end - x + 1)
      for (let c = 0; c < 3; c++) back[p + c] = back[p + c] * a + (back[l + c] * (1 - t) + back[r + c] * t) * (1 - a)
      back[p + 3] = 255
    }
    x = end
  }
}
const hat = await layer(11).raw().toBuffer()
const covered = (x, y) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (hat[px(x + dx, y + dy) + 3] > 0) return true; return false }
for (let y = 230; y < 420; y++) for (let x = 390; x < 600; x++) if (covered(x, y)) back.copy(back, px(x, y), px(x, y - 1), px(x + 1, y - 1))
const lights = await sharp(join(src, 'starry_lights.png')).toBuffer()
await piece('stage', await sharp(back, { raw: { width: W, height: H, channels: 4 } })
  .composite([{ input: await layer(7).png().toBuffer() }, { input: lights, left: 115, top: 79 }]).png().toBuffer(), UNIT, onBackdrop)
await piece('santa', await layer(11).png().toBuffer(), UNIT, onBackdrop)

// The rug is only in the mock: its colours and outline, drawn deeper than there so that visitors can walk up and down it.
const RUG = { w: 5.78, top: 0.2, bottom: -1.02 }
const wave = (rx, ry, seed) => Array.from({ length: 180 }, (_, i) => {
  const a = i / 90 * Math.PI, k = 1 + 0.003 * (Math.sin(a * 11 + seed) + Math.sin(a * 17 + seed * 2)) * Math.abs(Math.sin(a))
  const round = (v) => Math.sign(v) * Math.abs(v) ** 0.92
  return `${(620 + round(Math.cos(a)) * rx * k).toFixed(1)},${(150 + round(Math.sin(a)) * ry * k).toFixed(1)}`
}).join(' ')
const rw = RUG.w * PX / 2, rh = (RUG.top - RUG.bottom) * PX / 2
await piece('rug', Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="300"><polygon points="${wave(rw, rh, 1)}" fill="#820e0f"/>
  <polygon points="${wave(rw - 13, rh - 7, 3)}" fill="none" stroke="#b02a55" stroke-width="3.2" stroke-linejoin="round"/></svg>`), 1 / PX, (x, y) => [(x - 620) / PX, (RUG.top + RUG.bottom) / 2 + (150 - y) / PX])

// The table and what is tied to it stand at the rug's front left, in front of everyone: DOWN from where the mock has them.
const DOWN = 0.74
const props = { table: 10, party: 12, glasses: 13, bow: 14, moustache: 15 }
for (const [name, i] of Object.entries(props)) await piece(name, await layer(i).png().toBuffer(), UNIT, onBackdrop)
const table = pieces.find((p) => p.name === 'table')
const dx = -1.86 - table.x, dy = -0.185 - DOWN - (table.y - table.h / 2)
for (const p of pieces) if (p.name in props) { p.x = n(p.x + dx); p.y = n(p.y + dy) }
await piece('balloon_yellow', await sharp(join(src, 'balloon_yellow.png')).toBuffer(), UNIT, (x, y) => [-2.12 + (x - 64.5) * UNIT, 1.55 - DOWN + (166 - y) * UNIT])
await piece('balloon_pink', await sharp(join(src, 'ballon_pink.png')).toBuffer(), UNIT, (x, y) => [2.31 + (x - 64) * UNIT, 2.45 + (160 - y) * UNIT])

const WORN = { santa: 6426, party: 6425, glasses: 6422, bow: 6423, moustache: 6424 }
const worn = []
for (const [name, i] of Object.entries(WORN)) {
  const { data, info } = await sharp(join(first, 'costumes+ mock', `IMG_${i}.PNG`)).trim(TRIM).png().toBuffer({ resolveWithObject: true })
  await sharp(data).resize(300).png({ compressionLevel: 9 }).toFile(join(out, `worn-${name}.png`))
  worn.push({ name, aspect: info.width / info.height })
}

writeFileSync(join(out, 'booth.atlas'), [...pieces.map((p) => p.name), ...worn.map((w) => `worn-${w.name}`)]
  .map((name) => `images {\n  image: "/assets/booth/${name}.png"\n}\n`).join('') + 'margin: 2\nextrude_borders: 2\ninner_padding: 0\n')
writeFileSync(join(app, 'lua/booth_art.lua'), `-- Generated by tools/export-booth.mjs: each picture's centre from the booth's middle and its posts' feet, in world units.
return {
  pieces = {
${pieces.map((p) => `    ["${p.name}"] = { x = ${p.x}, y = ${p.y}, w = ${p.w}, h = ${p.h} },`).join('\n')}
  },
  -- The props as worn: width / height.
  worn = { ${worn.map((w) => `${w.name} = ${w.aspect.toFixed(4)}`).join(', ')} },
}
`)
