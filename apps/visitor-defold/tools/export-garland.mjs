// The Christmas garland as one tileable loop (hall/scene/backdrop.ts hangGarland, garland.ts garlandRibbon):
// the web bends its painted lengths along a sine sag and tiles them across the view. Defold draws sprites,
// so bake one loop of the same ribbon into a PNG and repeat it at CONFIG.garland.loop. Run from anywhere:
//   node apps/visitor-defold/tools/export-garland.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const GARLAND = { height: 0.66, loop: 5.85, dip: 0.4, lengthsPerLoop: 2 } // config.ts garland
const PX = 350 // canvas pixels per world unit: 2048 px across one loop
const WIDTH = Math.round(PX * GARLAND.loop)
const HEIGHT = Math.round(PX * (GARLAND.height + GARLAND.dip))
const src = join(repo, 'apps/web/public/immutable', manifest.images['hall/garland'].x2.src)
const dataUrl = `data:image/webp;base64,${readFileSync(src).toString('base64')}`

const browser = await chromium.launch()
const page = await browser.newPage()
const png = await page.evaluate(async ({ dataUrl, G, WIDTH, HEIGHT }) => {
  const img = await new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = reject
    i.src = dataUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ink = canvas.getContext('2d')
  const scale = WIDTH / G.loop
  const topWorld = G.height / 2
  const X = (x) => x * scale
  const Y = (y) => (topWorld - y) * scale
  const sag = (x) => -G.dip * Math.sin((Math.PI * ((((x % G.loop) + G.loop) % G.loop) / G.loop)))
  // The arc length at each sample of one loop (garlandRibbon's ss).
  const SAMPLES = 256
  const xs = new Float64Array(SAMPLES + 1)
  const ss = new Float64Array(SAMPLES + 1)
  for (let i = 1; i <= SAMPLES; i++) {
    xs[i] = (i / SAMPLES) * G.loop
    ss[i] = ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], sag(xs[i]) - sag(xs[i - 1]))
  }
  const arc = ss[SAMPLES]
  const step = arc / G.lengthsPerLoop
  const width = Math.max(step, G.height * (img.naturalWidth / img.naturalHeight))
  function at(s) {
    const k = Math.floor(s / arc)
    const local = s - k * arc
    let lo = 0
    let hi = SAMPLES
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (ss[mid] <= local) lo = mid
      else hi = mid
    }
    const t = (local - ss[lo]) / (ss[hi] - ss[lo] || 1)
    const x = xs[lo] + t * (xs[hi] - xs[lo])
    const dx = xs[hi] - xs[lo]
    const dy = sag(xs[hi]) - sag(xs[lo])
    const length = Math.hypot(dx, dy) || 1
    return [x + k * G.loop, sag(x), -dy / length, dx / length]
  }
  const SEGMENTS = 80
  function length(i, shift) {
    const start = (i + 0.5) * step - width / 2 + shift
    const flipped = i % 2 === 1
    for (let j = 0; j < SEGMENTS; j++) {
      // Half a segment of overlap each side hides the anti-aliased edge of the clip.
      const t0 = j / SEGMENTS - 0.5 / SEGMENTS
      const t1 = (j + 1) / SEGMENTS + 0.5 / SEGMENTS
      const p0 = at(start + t0 * width)
      const p1 = at(start + t1 * width)
      const quad = [
        [X(p0[0] + p0[2] * G.height / 2), Y(p0[1] + p0[3] * G.height / 2)],
        [X(p1[0] + p1[2] * G.height / 2), Y(p1[1] + p1[3] * G.height / 2)],
        [X(p1[0] - p1[2] * G.height / 2), Y(p1[1] - p1[3] * G.height / 2)],
        [X(p0[0] - p0[2] * G.height / 2), Y(p0[1] - p0[3] * G.height / 2)],
      ]
      const u0 = flipped ? 1 - t0 : t0
      const u1 = flipped ? 1 - t1 : t1
      // The painted length keeps the same face when turned round (the web flips its u, not its pixels).
      const left = u0 * img.naturalWidth
      const right = (u1 - u0) * img.naturalWidth
      ink.save()
      ink.beginPath()
      ink.moveTo(quad[0][0], quad[0][1])
      for (let k = 1; k < 4; k++) ink.lineTo(quad[k][0], quad[k][1])
      ink.closePath()
      ink.clip()
      // The affine map from the source slice (left .. left+right, full height) to the quad.
      const a = (quad[1][0] - quad[0][0]) / right
      const b = (quad[1][1] - quad[0][1]) / right
      const c = (quad[3][0] - quad[0][0]) / img.naturalHeight
      const d = (quad[3][1] - quad[0][1]) / img.naturalHeight
      ink.setTransform(a, b, c, d, quad[0][0] - a * left, quad[0][1] - b * left)
      ink.drawImage(img, 0, 0)
      ink.restore()
    }
  }
  for (let i = 0; i < G.lengthsPerLoop; i++) {
    // Copies either side keep the painted lengths running through the tile's edges.
    length(i, -G.loop)
    length(i, 0)
    length(i, G.loop)
  }
  return canvas.toDataURL('image/png')
}, { dataUrl, G: GARLAND, WIDTH, HEIGHT })
await browser.close()

mkdirSync(join(app, 'assets/hall'), { recursive: true })
const out = join(app, 'assets/hall/garland.png')
writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'))
writeFileSync(join(app, 'assets/hall/garland.atlas'), 'images {\n  image: "/assets/hall/garland.png"\n}\nmargin: 0\nextrude_borders: 2\ninner_padding: 0\n')
console.log(`wrote assets/hall/garland.png ${WIDTH}x${HEIGHT} and assets/hall/garland.atlas`)
