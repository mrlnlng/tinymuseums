// The Odyssey Dash's art and numbers, from the artist's hand-off folder (odyssey_scene/: HANDOFF.md,
// scene.json, landing_scene.json, game_config.json, sprites/, landing/, ui/) into the Defold project:
//   assets/odyssey/*.png            the art. The 4804x2023 sea scene is halved (the screens it fills are
//                                   at most ~1000 px tall); the landing props and the UI are kept as drawn.
//   lua/odyssey_data.lua            game_config.json + the layer rects of scene.json and landing_scene.json,
//                                   as one Lua table (design px, unscaled), so no number lives in the game code.
//   main/odyssey/*.atlas            one atlas per big texture, so no atlas page has to hold the 2400 px layers.
// It also draws the placeholders the hand-off lists as missing (hermit crab, finish flag) and the app icon
// for the computer's desktop (assets/minigames/icon-odyssey.png).
// Run from anywhere: node apps/visitor-defold/tools/export-odyssey.mjs [path/to/odyssey_scene]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = process.argv[2] ?? process.env.ODYSSEY_SRC ?? join(process.env.HOME, 'Downloads/mocks/2026-12-11/odyssey_scene_with_landing/odyssey_scene')
const out = join(app, 'assets/odyssey')
const atlasDir = join(app, 'main/odyssey')
mkdirSync(out, { recursive: true })
mkdirSync(atlasDir, { recursive: true })
const read = (f) => JSON.parse(readFileSync(join(src, f), 'utf8'))

// The sea scene's art is drawn on a 4804x2023 canvas; the game never shows it taller than ~1000 CSS px.
const HALF = 0.5
const png = (name) => join(out, `${name}.png`)
const half = async (from, name) => {
  const m = await sharp(join(src, from)).metadata()
  await sharp(join(src, from)).resize({ width: Math.round(m.width * HALF) }).png().toFile(png(name))
}
const keep = (from, name) => sharp(join(src, from)).png().toFile(png(name))

const sea = ['01_bg_sky', '04_wave_back', '05_wave_mid', '10_wave_front']
const props = ['02_island_small_far', '03_island_large_flower', '06_boat_sail', '07_char_bunny', '08_outfit_helmet_greek', '09_boat_hull']
for (const n of sea) await half(`sprites/${n}.png`, n)
for (const n of props) await half(`sprites/${n}.png`, n)
for (let i = 1; i <= 5; i++) await half(`sprites/stars/star_0${i}.png`, `star_0${i}`)
const landing = ['landing_bg_beach_sand', 'landing_wave_crest_right', 'landing_prop_sandcastle_bucket', 'landing_prop_message_bottle',
  'landing_prop_sand_mound_starfish', 'landing_prop_fishing_net']
for (const n of landing) await keep(`landing/${n}.png`, n)
await keep('ui/ui_title_scroll.png', 'ui_title_scroll')
await keep('ui/ui_life_ring.png', 'ui_life_ring')

// Placeholders for art the hand-off says is still to come (HANDOFF.md section 10).
const svgs = {
  // A white disc every rounded box is sliced from (the same one the other mini-games use).
  round: '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><circle cx="72" cy="72" r="72" fill="#fff"/></svg>',
  // Landing: the hermit crab, "a small red circle with a pink shell shape".
  crab: `<svg xmlns="http://www.w3.org/2000/svg" width="170" height="150" viewBox="0 0 85 75">
    <g stroke="#a3281f" stroke-width="3" stroke-linecap="round"><path d="M22 52 L10 64 M30 56 L22 70 M62 52 L74 64 M54 56 L62 70" fill="none"/></g>
    <ellipse cx="42" cy="52" rx="24" ry="14" fill="#e0412f"/>
    <path d="M30 40 C28 14 56 8 62 30 C66 42 56 48 46 46 Z" fill="#f6b3c6" stroke="#e58aa6" stroke-width="2"/>
    <path d="M40 38 C44 28 52 28 54 36" fill="none" stroke="#e58aa6" stroke-width="2"/>
    <circle cx="26" cy="40" r="4" fill="#fff"/><circle cx="36" cy="40" r="4" fill="#fff"/>
    <circle cx="26" cy="40" r="1.8" fill="#27304f"/><circle cx="36" cy="40" r="1.8" fill="#27304f"/></svg>`,
  // The finish line marker: "a flag or a line of sparkles".
  flag: `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="480" viewBox="0 0 80 160">
    <rect x="14" y="8" width="6" height="148" rx="3" fill="#8a5a3c"/>
    <path d="M20 12 L72 24 L20 54 Z" fill="#ffd45e" stroke="#f0a830" stroke-width="3" stroke-linejoin="round"/>
    <path d="M20 12 L46 18 L20 33 Z" fill="#fff4c7" opacity=".8"/></svg>`,
  // The timer pill's clock face (the mock's is a plain ring).
  clock: '<svg xmlns="http://www.w3.org/2000/svg" width="66" height="66" viewBox="0 0 22 22"><circle cx="11" cy="11" r="8.2" fill="#bcd9ee" stroke="#4a3a35" stroke-width="2.2"/><path d="M11 6.5V11l3 2" fill="none" stroke="#4a3a35" stroke-width="1.6" stroke-linecap="round"/></svg>',
  // Placeholder wind gust: three soft white swirls.
  gust: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120" viewBox="0 0 100 40">
    <g fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3" stroke-linecap="round">
      <path d="M4 10 H62 C74 10 74 22 66 22"/><path d="M14 22 H50"/><path d="M0 32 H78 C90 32 90 20 82 20"/></g></svg>`,
}
for (const [name, svg] of Object.entries(svgs)) await sharp(Buffer.from(svg)).png().toFile(join(out, name === 'round' ? 'round.png' : `ph_${name}.png`))
const placeholders = ['ph_crab', 'ph_flag', 'ph_clock', 'ph_gust']

// The computer's app icon: the same 56 px rounded tile as the other three, a sail on a blue sea.
const sail = await sharp(join(src, 'sprites/06_boat_sail.png')).resize({ height: 120 }).png().toBuffer()
const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="168" height="168">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfe6fb"/><stop offset="1" stop-color="#4aa3e0"/></linearGradient></defs>
  <rect width="168" height="168" rx="42" fill="url(#g)"/><path d="M0 134 Q21 116 42 134 T84 134 T126 134 T168 134 V168 H0Z" fill="#2f7fcf"/>
  <rect x="3" y="3" width="162" height="162" rx="40" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="6"/></svg>`)
const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="168" height="168"><rect width="168" height="168" rx="42"/></svg>')
const composed = await sharp(tile).composite([{ input: sail, top: 14, left: 40 }]).png().toBuffer()
await sharp(composed).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(join(app, 'assets/minigames/icon-odyssey.png'))

// ---- the numbers: one Lua table, as the artist's JSON gives them.
const lua = (v, pad = '') => {
  if (v === null) return 'nil'
  if (Array.isArray(v)) return v.length ? `{\n${v.map((x) => `${pad}  ${lua(x, pad + '  ')},`).join('\n')}\n${pad}}` : '{}'
  if (typeof v === 'object') {
    const keys = Object.keys(v).filter((k) => !k.startsWith('_') && v[k] !== null)
    return `{\n${keys.map((k) => `${pad}  ${/^[A-Za-z_]\w*$/.test(k) ? k : `["${k}"]`} = ${lua(v[k], pad + '  ')},`).join('\n')}\n${pad}}`
  }
  return typeof v === 'string' ? JSON.stringify(v) : String(v)
}
const cfg = read('game_config.json')
const scene = read('scene.json')
const land = read('landing_scene.json')
const layers = Object.fromEntries(scene.layers.map((l) => [l.name, { x: l.x, y: l.y, w: l.w, h: l.h }]))
const stars = scene.pickups.map((p) => ({ id: p.id, w: p.w, h: p.h }))
const elements = land.elements.map((e) => {
  const { _comment, note, sprite, ...rest } = e
  return { ...rest, file: sprite ? sprite.split('/').pop().replace('.png', '') : null }
})
// The landing and UI files are kept at the size they were drawn; the landing layout scales them from it.
const sizes = {}
for (const n of [...landing, 'ui_title_scroll', 'ui_life_ring']) {
  const m = await sharp(png(n)).metadata()
  sizes[n] = { w: m.width, h: m.height }
}
const data = { config: cfg, layers, stars, sizes, landing: { screen: land.screen, elements }, half: HALF }
writeFileSync(join(app, 'lua/odyssey_data.lua'),
  `-- GENERATED by tools/export-odyssey.mjs from the artist's game_config.json, scene.json and landing_scene.json.\n` +
  `-- Design px unless noted: the sea scene is 4804x2023 (sprites in assets/odyssey are drawn at \`half\` of it);\n` +
  `-- the landing screen is in mock px (1366x768). Edit the JSON and re-run the tool, not this file.\nreturn ${lua(data)}\n`)

// ---- atlases: every big texture alone, everything else together.
const writeAtlas = (name, files) => writeFileSync(join(atlasDir, `${name}.atlas`), files.map((n) => `images {\n  image: "/assets/odyssey/${n}.png"\n}\n`).join(''))
for (const n of sea) writeAtlas(n.replace(/^\d+_/, ''), [n])
// The endless run's loot and warning signs are drawn by tools/odyssey-placeholders.py (not from the hand-off),
// and kept in the same atlas.
const endless = ['loot_shell', 'loot_pearl', 'loot_gem', 'loot_chest', 'warn_big', 'warn_minor']
writeAtlas('sprites', [...props.slice(0), 'star_01', 'star_02', 'star_03', 'star_04', 'star_05', 'ui_life_ring', 'round', ...placeholders, ...endless])
writeAtlas('landing', [...landing, 'ui_title_scroll'])
console.log(`wrote assets/odyssey/*.png, lua/odyssey_data.lua and main/odyssey/*.atlas from ${src}`)
