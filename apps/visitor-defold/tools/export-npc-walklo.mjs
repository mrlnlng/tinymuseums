// Low-resolution walk cels for the downloaded NPCs, bundled in main/npcs/npcs.atlas so a walking NPC
// shows a real walk cycle while its full walk sheet (assets/pieces/npc-<id>-walk.png, streamed at
// runtime) has not arrived yet (main/npcs/npcs.script, lua/npc_sprite.lua).
// Each 256x224 cel is cut to one box shared by every character and centred on the cel's centre, so the
// sprite keeps the full cel's centre, feet and mirror axis and only its size shrinks; the box is then
// downscaled by FACTOR. Juno (id "button") is bundled at full size already and is skipped.
// Writes assets/npcs/walklo/<id>-walklo-<n>.png and the matching image entries at the end of npcs.atlas.
// Run from anywhere: node apps/visitor-defold/tools/export-npc-walklo.mjs
// lua/npc_sprite.lua holds the same BOX, FACTOR and FRAMES; change them together.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const sharp = createRequire(join(app, '../../package.json'))('sharp')

const CEL_W = 256, CEL_H = 224, CELS = 6
const BOX = { x0: 38, y0: 14, x1: 218, y1: 210 } // centred on (128, 112)
const FACTOR = 4
const FRAMES = [0, 2, 3, 5] // source cels kept; npc_sprite.lua maps the 6-cel cycle onto these
const ids = readdirSync(join(app, 'assets/pieces'))
  .map((f) => /^npc-(.+)-walk\.png$/.exec(f)?.[1]).filter((id) => id && id !== 'button').sort()

const out = join(app, 'assets/npcs/walklo')
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const bw = BOX.x1 - BOX.x0, bh = BOX.y1 - BOX.y0
if (bw % FACTOR || bh % FACTOR) throw new Error('box must divide by FACTOR')
const names = []
for (const id of ids) {
  const src = join(app, `assets/pieces/npc-${id}-walk.png`)
  for (const [n, cel] of FRAMES.entries()) {
    // Everything opaque in the cel must sit inside the box, or the low cel would clip the character.
    const { data, info } = await sharp(src).extract({ left: cel * CEL_W, top: 0, width: CEL_W, height: CEL_H })
      .ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    for (let y = 0; y < CEL_H; y++) for (let x = 0; x < CEL_W; x++) {
      if (data[(y * info.width + x) * 4 + 3] && (x < BOX.x0 || x >= BOX.x1 || y < BOX.y0 || y >= BOX.y1)) {
        throw new Error(`${id} cel ${cel}: pixel ${x},${y} outside the box`)
      }
    }
    const name = `${id}-walklo-${n}`
    await sharp(src).extract({ left: cel * CEL_W + BOX.x0, top: BOX.y0, width: bw, height: bh })
      .resize(bw / FACTOR, bh / FACTOR, { kernel: 'lanczos3' })
      .png({ compressionLevel: 9, palette: false }).toFile(join(out, `${name}.png`))
    names.push(name)
  }
}

const atlasPath = join(app, 'main/npcs/npcs.atlas')
const kept = readFileSync(atlasPath, 'utf8').split(/(?=images \{)/).filter((b) => !b.includes('/assets/npcs/walklo/'))
writeFileSync(atlasPath, kept.join('') + names.map((n) => `images {\n  image: "/assets/npcs/walklo/${n}.png"\n}\n`).join(''))
console.log(`${names.length} cels of ${bw / FACTOR}x${bh / FACTOR} for ${ids.join(' ')}`)
