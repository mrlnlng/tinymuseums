// The personal room's art (rooms/themes/cozy.ts), drawn by the web player's own loadCozyArt() in a
// browser: the drawn props and messes, the finishes, the floor, the wear, the ceiling and the door, and
// the room's signs. esbuild bundles cozy.ts with its private canvas functions exported; Playwright runs it
// on the dev server's origin (read-only: it only fetches /immutable assets), and sharp sizes the PNGs.
// Run from the repo root, with the web dev server up: node apps/visitor-defold/tools/export-room.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web/src')
const ORIGIN = process.env.WEB ?? 'http://localhost:3000'
const out = join(app, 'assets/room')
// Pixels per world unit: the hall's art is @2x of a ~120 css px unit.
const PX = 240

const entry = `
import { loadCozyArt, ceilingTexture, glowTexture } from '@/features/rooms/themes/cozy'
import { assetUrl } from '@/shared/lib/assets'
window.__room = async () => {
  const art = await loadCozyArt()
  const png = (image) => {
    const c = document.createElement('canvas')
    c.width = image.naturalWidth || image.width; c.height = image.naturalHeight || image.height
    c.getContext('2d').drawImage(image, 0, 0)
    return c.toDataURL('image/png')
  }
  const all = {}
  for (const [k, t] of Object.entries(art.props)) if (!/^easel-[3-6]$/.test(k)) all['prop-' + k] = png(t.image)
  for (const [k, t] of Object.entries(art.finishes)) all[k] = png(t.image)
  for (const [k, t] of Object.entries(art.wear)) all[k] = png(t.image)
  all.floor = png(art.floor.image)
  all.door = png(art.door)
  // The ceiling as seen from straight ahead (cozy.ts ceilingGeometry): one 2.2-unit tile across, from
  // the wall's top (4.55) to y 9, each row taking the board row at its depth, shaded as it nears.
  const boards = ceilingTexture().image, src = boards.getContext('2d').getImageData(0, 0, 256, 256).data
  const view = document.createElement('canvas'); view.width = 256; view.height = 512
  const vc = view.getContext('2d'), out = vc.createImageData(256, 512)
  for (let row = 0; row < 512; row++) {
    const y = 9 - ((row + 0.5) / 512) * (9 - 4.55)
    const depth = Math.min(4.6, 6 - 6 / ((y - 1.4) / (4.55 - 1.4)))
    const shade = 0.82 - 0.25 * (depth / 4.6)
    const v = Math.floor(((depth / 1.1) % 1) * 256)
    for (let col = 0; col < 256; col++) {
      const a = (row * 256 + col) * 4, b = (v * 256 + col) * 4
      out.data[a] = src[b] * shade; out.data[a + 1] = src[b + 1] * shade * 0.96; out.data[a + 2] = src[b + 2] * shade * 0.92; out.data[a + 3] = 255
    }
  }
  vc.putImageData(out, 0, 0)
  all.ceiling = view.toDataURL('image/png')
  all.glow = png(glowTexture().image)
  const load = (name) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = assetUrl(name) })
  for (const name of ['home/name-sign', 'home/door-sign-open', 'home/door-sign-closed']) all[name.slice(5)] = png(await load(name))
  return all
}`

const bundle = await build({
  stdin: { contents: entry, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser',
  alias: { '@': web },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  plugins: [{
    name: 'export-private',
    setup(b) {
      b.onLoad({ filter: /themes[\\/]cozy\.ts$/ }, async (args) => {
        const { readFileSync } = await import('node:fs')
        return { contents: readFileSync(args.path, 'utf8') + '\nexport { ceilingTexture, glowTexture }\n', loader: 'ts' }
      })
    },
  }],
})

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`${ORIGIN}/api/bootstrap`)
await page.addScriptTag({ content: bundle.outputFiles[0].text })
const images = await page.evaluate(() => window.__room())
await browser.close()

// World size of each picture, for its pixel budget; tiles keep their own size (they repeat).
const { FRAMED_ORIGINALS } = await import(join(repo, 'packages/core/src/economy/originals.ts'))
const { THEMES } = await import(join(repo, 'packages/core/src/rooms/themes.ts'))
const cozy = THEMES.cozy
// The procedurally drawn fish left the room (decorate/logic.ts REMOVED_PROCEDURAL_FISH).
for (const fish of ['minnow', 'perch', 'carp', 'koi', 'golden-koi']) delete images[`prop-fish-${fish}`]
mkdirSync(out, { recursive: true })
const aspect = {}
// Hand-drawn props the web art loader does not produce (Wade's earned tire swing) keep their aspect.
const KEPT_ASPECT = { 'tire-swing': 280 / 1094, 'disco-ball': 300 / 542, 'pond-venus': 450 / 406, 'pond-pearl-bear': 374 / 450, 'pond-mona-lisa': 371 / 450, 'advent-tree': 434 / 624 }
const sizes = {} // the other pictures, for the door's width and the wallpaper's tile height
for (const [name, uri] of Object.entries(images)) {
  if (name === 'glow') continue
  const buf = Buffer.from(uri.split(',')[1], 'base64')
  if (name.startsWith('prop-original-')) continue
  const ref = name.startsWith('prop-') ? name.slice(5) : null
  const spec = ref && (cozy.props[ref] ?? cozy.messes?.[ref])
  const meta = await sharp(buf).metadata()
  if (ref) aspect[ref] = meta.width / meta.height
  else sizes[name] = [meta.width, meta.height]
  let img = sharp(buf)
  const longest = spec ? Math.ceil(Math.max(spec.width, spec.height) * PX) : name === 'door' ? Math.ceil(2.8 * PX) : 512
  if (Math.max(meta.width, meta.height) > longest) img = img.resize({ width: meta.width >= meta.height ? longest : null, height: meta.height > meta.width ? longest : null })
  writeFileSync(join(out, `${name}.png`), await img.png({ compressionLevel: 9 }).toBuffer())
  console.log(name, meta.width, meta.height)
}
const easel = await sharp(join(out, 'prop-easel.png')).metadata()
aspect.easel = easel.width / easel.height
for (let slot = 3; slot <= 6; slot++) aspect[`easel-${slot}`] = easel.width / easel.height
for (const [ref, ratio] of Object.entries(KEPT_ASPECT)) if (aspect[ref] == null) aspect[ref] = ratio
// A white square (cords and flat shapes, tinted) and the glow as white with its light as alpha
// (cozy.ts uses the glow as an alpha map: contact shadows and the bulbs' halo).
writeFileSync(join(out, 'white.png'), await sharp({ create: { width: 8, height: 8, channels: 4, background: '#ffffff' } }).png().toBuffer())
const glow = Buffer.from(images.glow.split(',')[1], 'base64')
const alpha = await sharp(glow).extractChannel(0).toBuffer()
writeFileSync(join(out, 'soft.png'), await sharp({ create: { width: 128, height: 128, channels: 3, background: '#ffffff' } }).joinChannel(alpha).png().toBuffer())
delete images.glow
images.white = images.soft = true
// The house button (ScreenChrome.tsx icon-home), for main/gui/home.atlas: the 40 px icon on the corner
// buttons' cream disc and its 3 px ring (globals.css .screen-chrome .chrome-button), 144 px like settings.png.
const manifest = JSON.parse((await import('node:fs')).readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const icon = await sharp(join(repo, 'apps/web/public/immutable', manifest.images['icon-home'].x2.src)).resize(122, 122).png().toBuffer()
const disc = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><circle cx="72" cy="72" r="72" fill="#fff1d2"/></svg>')
writeFileSync(join(app, 'assets/ui/icon-home.png'), await sharp(disc).composite([{ input: icon, left: 11, top: 11 }]).png().toBuffer())
const atlasPath = join(app, 'main/room/room.atlas')
// Keep hand-supplied art the exporter does not draw itself (the owner's broom, the window layers).
const kept = existsSync(atlasPath)
  ? [...readFileSync(atlasPath, 'utf8').matchAll(/image: "\/assets\/room\/([^"]+)\.png"/g)].map((m) => m[1])
  : []
for (const door of ['reading-door', 'coastal-door', 'cottage-door', 'space-door']) {
  if (kept.includes(door)) {
    const { width, height } = await sharp(join(out, `${door}.png`)).metadata()
    sizes[door] = [width, height]
  }
}
const names = Object.keys(images).sort()
for (const name of kept) if (!images[name]) names.push(name)
writeFileSync(atlasPath, names.map((n) => `images {\n  image: "/assets/room/${n}.png"\n}\n`).join('') + 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n')
// The theme's numbers (packages/core/src/rooms/themes.ts) and each picture's aspect, for lua/room.lua.
const lua = (v) => Array.isArray(v) ? `{ ${v.map(lua).join(', ')} }`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `[${JSON.stringify(k)}] = ${lua(x)}`).join(', ')} }`
  : JSON.stringify(v)
const originalRefs = new Set(FRAMED_ORIGINALS.map(({ ref }) => ref))
const props = Object.fromEntries(Object.entries(cozy.props).filter(([ref]) => !originalRefs.has(ref)))
const spec = { zones: cozy.zones, props, messes: cozy.messes, finishes: cozy.finishes, floorY: cozy.floorY, maxPlacements: cozy.maxPlacements, layout: cozy.layout, aspect, sizes }
writeFileSync(join(app, 'lua/cozy_spec.lua'), `-- Generated by tools/export-room.mjs from packages/core/src/rooms/themes.ts (THEMES.cozy) and the room's art.\nlocal room = ${lua(spec).replace(/\], \[/g, '],\n  [')}
for ref, prop in pairs(require("lua.paint_originals").props) do
  room.props[ref] = prop
  room.aspect[ref] = prop.width / prop.height
end
return room
`)
console.log(`${names.length} images`)

// The tidy-mode halos are baked from the pictures just written and added to room.atlas (R2-3).
await import('./export-room-halo.mjs')
// The placeholder floor finishes are tinted from floor.png and added to room.atlas too.
await import('./export-floors.mjs')


// The editor shows a rounded square cover crop of the same textures used in the room.
const swatchMask = Buffer.from('<svg width="148" height="148"><rect width="148" height="148" rx="24" fill="white"/></svg>')
for (const { ids } of Object.values(cozy.finishes)) {
  for (const ref of ids) {
    const tile = ref === 'floor-oak' ? 'floor' : ref
    await sharp(join(out, `${tile}.png`)).resize(148, 148, { fit: 'cover' }).ensureAlpha()
      .composite([{ input: swatchMask, blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toFile(join(app, 'assets/decor/editor', `surface-${ref}.png`))
  }
}
