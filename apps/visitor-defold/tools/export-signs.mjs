// The lobby's signpost (hall/scene/lobby.ts POST_SVG, the web draws it from this SVG) at 2x, and its arrow, for main/signs/.
// Run from anywhere: node apps/visitor-defold/tools/export-signs.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const lobby = readFileSync(join(app, '../web/src/features/hall/scene/lobby.ts'), 'utf8')
const svg = /const POST_SVG = `([\s\S]*?)`/.exec(lobby)[1].replace('width="240" height="233"', 'width="480" height="466"')
await sharp(Buffer.from(svg)).png().toFile(join(app, 'assets/signs/post.png'))
// .lobby-direction's arrow: Inspiratiq has no U+2192, so the web shows a fallback font's; drawn here as one
// em of a rounded arrow in --floor, 1 em = 100 px.
const arrow = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60" viewBox="0 0 100 60">
  <g fill="none" stroke="#623320" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 30H86M64 10l22 20-22 20"/></g></svg>`
await sharp(Buffer.from(arrow)).png().toFile(join(app, 'assets/signs/arrow.png'))
const images = ['signs/post', 'signs/arrow', 'dobo/label_cream', 'hall-fx/glow']
writeFileSync(join(app, 'main/signs/signs.atlas'), images.map((n) => `images {\n  image: "/assets/${n}.png"\n}\n`).join('') + 'extrude_borders: 2\n')
console.log('wrote assets/signs sprites, main/signs/signs.atlas')
