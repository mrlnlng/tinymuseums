// Bakes the pond's living layer (apps/web/src/features/rooms/pond/ambience.ts) for the Defold player: every
// canvas texture the web paints at run time (tufts, glow, shadow, rays, vignette, the near grass strips,
// petal, wing, star, ring, the two fish), drawn by the web's own functions in a headless Chromium, plus the
// cattail clump and a mask of the water's outline for the glints shader. Writes assets/pond/amb-*.png and
// assets/pond/pond_ambience.atlas. Run from anywhere: node apps/visitor-defold/tools/export-pond-ambience.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web')
const source = join(web, 'src/features/rooms/pond/ambience.ts')
const out = join(app, 'assets/pond')
mkdirSync(out, { recursive: true })
const manifest = JSON.parse(readFileSync(join(web, 'src/generated/asset-manifest.json'), 'utf8'))
const layout = JSON.parse(readFileSync(join(web, 'public/assets/pond/layout.json'), 'utf8'))

// The module's painters are private: export them in memory (the file on disk is untouched), and stand
// three in with just what a painter touches (CanvasTexture keeps its canvas).
const EXPORTS = 'tuftTexture, glowTexture, shadowTexture, rayTexture, vignetteTexture, frontTexture, FRONT_ROWS, petalTexture, wingTexture, starTexture, ringTexture, fishTexture'
const bundle = await build({
  entryPoints: [source],
  absWorkingDir: web,
  tsconfig: join(web, 'tsconfig.json'),
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Amb',
  logLevel: 'error',
  plugins: [{
    name: 'ambience',
    setup(b) {
      b.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'export class CanvasTexture { constructor(c) { this.image = c } }\nexport const SRGBColorSpace = 1, LinearMipmapLinearFilter = 1, LinearFilter = 1\n',
        loader: 'js',
      }))
      b.onLoad({ filter: /rooms\/pond\/ambience\.ts$/ }, () => ({
        contents: readFileSync(source, 'utf8') + `\nexport { ${EXPORTS} }\n`,
        loader: 'ts',
      }))
    },
  }],
})

const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent('<!doctype html><html><body></body></html>')
await page.addScriptTag({ content: bundle.outputFiles[0].text })
const baked = await page.evaluate((water) => {
  const A = window.Amb
  const url = (t) => t.image.toDataURL('image/png')
  const out = {}
  ;[0, 0, 1, 2, 3, 0, 2].forEach((flowers, i) => { out[`amb-tuft-${i}`] = url(A.tuftTexture(41 + i * 17, flowers)) })
  out['amb-glow'] = url(A.glowTexture())
  out['amb-shadow'] = url(A.shadowTexture())
  out['amb-ray'] = url(A.rayTexture())
  out['amb-vignette'] = url(A.vignetteTexture())
  A.FRONT_ROWS.forEach((row, r) => [0, 1, 2].forEach((i) => { out[`amb-front-${r}-${i}`] = url(A.frontTexture(91 + r * 53 + i * 29, row.tone)) }))
  out['amb-petal'] = url(A.petalTexture())
  out['amb-wing'] = url(A.wingTexture())
  out['amb-star'] = url(A.starTexture())
  out['amb-ring'] = url(A.ringTexture())
  out['amb-fish'] = url(A.fishTexture('#1d5f86', null))
  out['amb-koi'] = url(A.fishTexture('#f3862f', '#fff6e4'))
  // The water's outline over its bounding box (layout.water, fractions of the painting), white inside.
  const xs = water.map((p) => p[0]), ys = water.map((p) => p[1])
  const box = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) }
  const W = 512, H = Math.round(W * ((box.b - box.t) * 2023) / ((box.r - box.l) * 2995))
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ink = c.getContext('2d')
  ink.fillStyle = '#fff'
  ink.beginPath()
  water.forEach(([x, y], i) => ink[i ? 'lineTo' : 'moveTo']((x - box.l) / (box.r - box.l) * W, (y - box.t) / (box.b - box.t) * H))
  ink.closePath()
  ink.fill()
  out['amb-water'] = c.toDataURL('image/png')
  return out
}, layout.water)
await browser.close()

const ids = []
// The tufts stand at most 0.8 units tall (~260 px on a 3x phone): 256 px keeps the atlas one 2048 page.
const WIDTH = { 'amb-petal': 64, 'amb-star': 96, 'amb-wing': 128, 'amb-ring': 256, 'amb-fish': 256, 'amb-koi': 256 }
// The flower tufts are hand-edited to remove the painted blooms; their owner-drawn blooms are separate sprites
// (flower-pink/blue/lilac), so leave these four PNGs as they are and add the blooms to the page.
const OWNER_BLOOMS = new Set(['amb-tuft-2', 'amb-tuft-3', 'amb-tuft-4', 'amb-tuft-6'])
for (const [id, data] of Object.entries(baked)) {
  if (OWNER_BLOOMS.has(id)) { ids.push(id); continue }
  let img = sharp(Buffer.from(data.split(',')[1], 'base64'))
  const width = id.startsWith('amb-tuft') ? 256 : WIDTH[id]
  if (width) img = img.resize({ width })
  const info = await img.png().toFile(join(out, `${id}.png`))
  console.log(`${id}.png ${info.width}x${info.height}`)
  ids.push(id)
}
ids.push('flower-pink', 'flower-blue', 'flower-lilac')
// The cattail clump is painted art (art.ts loadTexture 'pond/cattail'), at the @2x tier.
const cattailArt = manifest.images['pond/cattail']
const cattail = await sharp(join(web, 'public/immutable', (cattailArt.x3 ?? cattailArt.x2).src)).png().toFile(join(out, 'amb-cattail.png'))
console.log(`amb-cattail.png ${cattail.width}x${cattail.height}`)
ids.push('amb-cattail')
writeFileSync(join(out, 'pond_ambience.atlas'),
  ids.map((id) => `images {\n  image: "/assets/pond/${id}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
