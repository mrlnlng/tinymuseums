// The NPCs' art for the hall:
// - each walk and idle sheet as the web serves it (asset-manifest.json npcs/<id>-walk|idle, the @2x webp),
//   written as assets/pieces/npc-<id>-<walk|idle>.png: streamed at runtime like the scenery, not archived;
// - the talk boxes' faces in their own atlas, main/npcs/faces.atlas (assets/npcs/faces/*.png), loaded by
//   main/gui/npctalk.gui and main/gui/guidetalk.gui only. Each face is baked at the largest size it is
//   actually drawn, measured with the TM_FACE size probe on the two shipped shapes:
//     staff card 163.02 px square (844x390 DPR3), 83.59 (1920x1080 DPR1)
//     visitor card 134.42 px square (phone), 68.92 (desktop)
//     guide card 249.60 x 218.40 (phone), 127.98 x 111.98 (desktop)
//   so DRAW below is the phone maximum, floored, capped by the source crop (never upscale the bake). The
//   staff crop is 144x120 in the sheet, so it stays 144x120 although the card draws it 163 px wide; the
//   visitor bakes at 128 (95% of the drawn 134.42 px, never more). The eleven staff fit the 512x512
//   page; a visitor card crop is still supported for a future visitor.
//   profile premultiplies it at build time, as the old runtime image.load did;
// - the emote badges (museum.css .npc-emote: Sniglet 15 px in a cream pill) rendered by Chromium at 3x,
//   and the floor shadow (.hall-floor-shadow's radial gradient), into main/npcs/npcs.atlas (the atlas the
//   hall's sprites need every frame; faces must not grow it);
// - main/npcs/emotes.lua, emote glyph -> atlas image, with each badge's CSS size.
// Run from anywhere: node apps/visitor-defold/tools/export-npcs.mjs
// --check re-derives the faces in memory and compares them with the committed PNGs and atlases: no write,
// no Chromium. It also compares the baked result (premultiplied, as bob does) with the old runtime crop
// scaled to the same size.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const IDS = ['pip', 'bram', 'moss', 'percy', 'tuck', 'bun', 'sprig', 'button', 'kip', 'sorrel', 'opal']
// The owner's hand-drawn replacements: these two pieces are checked in as the source of truth (the
// web exports are the older Moss art), so a re-bake keeps them and crops the face from the local idle
// sheet. The table rows still name the web file for provenance; the output hash is the hand-drawn one.
const HAND_DRAWN = {
  moss: '601393e40ef234ce6a7e7366a8a0757a7a69e32f754145575cf62c20394242a5',
}
// Every job emote and meet (features/npcs/jobs.ts) and the greeting wave, as lua/npc_cast.lua emotes().
const EMOTES = ['📮', '😊', '🧳', '🎩', '🧵', '✂️', '🔨', '🔧', '✏️', '🎨', '🖼️', '📏', '✉️', '📬', '📋', '✅', '🔦', '👋',
  '👉', '📜', '📚', '📦', '🙂', '✨']

// The runtime crop rules (lua/npc_portrait.lua): FACE 176, STAFF 144x120 at y 4, GUIDE the whole first
// cel 256x224, the visitor's 1.6 px circle edge.
const SRC = {
  staff: { w: 144, h: 120, y: 4 },
  visitor: { w: 176, h: 176, y: 0 },
  guide: { w: 256, h: 224, y: 0 },
}
// Largest drawn size on the shipped shapes, floored from the TM_FACE size probe (see the header).
const DRAW = { staff: { w: 144, h: 120 }, visitor: { w: 128, h: 128 }, guide: { w: 249, h: 218 } }
// No door in the shipped bootstrap carries a guide (checked: /api/bootstrap doors have no guide field),
// so a guide face is never drawn in the museum; baking 4 of them would add ~0.2 MP and push the atlas
// page from 512x512 to 1024x512. The guide card keeps its existing placeholder. If a door is configured
// with a guide, add its id here (and a DRAW.guide budget) and rebuild; until then NpcPortrait.guide_image
// returns nil and guidetalk.gui_script disables the face node.
const GUIDE_IDS = []

const sheetPath = (id) => join(app, `assets/pieces/npc-${id}-idle.png`)
const facePath = (name) => join(app, `assets/npcs/faces/${name}.png`)

// The staff set is data, in lua/npc_talk.lua; read it so a change there fails the bake instead of
// silently baking the wrong card kind.
function staffIds() {
  const talk = readFileSync(join(app, 'lua/npc_talk.lua'), 'utf8')
  const m = /M\.STAFF = \{([^}]*)\}/.exec(talk)
  if (!m) throw new Error('lua/npc_talk.lua: M.STAFF not found')
  const ids = [...m[1].matchAll(/(\w+) = true/g)].map((x) => x[1]).sort()
  if (ids.join(',') !== 'bram,bun,button,kip,moss,opal,percy,pip,sorrel,sprig,tuck') throw new Error(`unexpected staff set: ${ids.join(',')}`)
  return new Set(ids)
}

// The sheet's straight RGBA, as sharp decodes the streamed PNG (image.load reads the same pixels).
async function sheet(id) {
  const { data, info } = await sharp(sheetPath(id)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

// Painted bounds of the first cel (alpha > 8), the scan the talk box did on its first 131 rows.
function bounds(px, width, height) {
  let minx, maxx
  for (let y = 0; y < Math.min(130, height); y++) {
    for (let x = 0; x < Math.min(255, width); x++) {
      if (px[(y * width + x) * 4 + 3] > 8) {
        minx = minx === undefined ? x : Math.min(minx, x)
        maxx = maxx === undefined ? x : Math.max(maxx, x)
      }
    }
  }
  return [minx ?? 40, maxx ?? 216]
}

function cropBox(width, height, minx, maxx, kind) {
  const { w, h, y } = SRC[kind]
  const tw = Math.min(w, width)
  const th = Math.min(h, Math.max(0, height - y))
  // The guide card took the whole first cel from x = 0; only the talk cards centre their crop.
  const x0 = kind === 'guide' ? 0 : Math.max(0, Math.min(width - tw, Math.floor((minx + maxx) / 2 - tw / 2)))
  return { x0, y0: y, tw, th }
}

function crop(px, width, { x0, y0, tw, th }) {
  const out = Buffer.alloc(tw * th * 4)
  for (let y = 0; y < th; y++) {
    px.copy(out, y * tw * 4, ((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + tw) * 4)
  }
  return out
}

// image.load(premultiply_alpha = true): r, g, b scaled by alpha.
function premultiply(buf) {
  const out = Buffer.from(buf)
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3]
    out[i] = Math.round(out[i] * a / 255)
    out[i + 1] = Math.round(out[i + 1] * a / 255)
    out[i + 2] = Math.round(out[i + 2] * a / 255)
  }
  return out
}

// The visitor circle: every straight channel keeps its colour, alpha fades over the last 1.6 px.
function circleAlpha(buf, tw, th) {
  const out = Buffer.from(buf)
  const c = (tw - 1) / 2
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      const d = Math.sqrt((x - c) ** 2 + (y - c) ** 2)
      const cover = Math.max(0, Math.min(1, (c - d) / 1.6))
      out[(y * tw + x) * 4 + 3] = Math.trunc(out[(y * tw + x) * 4 + 3] * cover)
    }
  }
  return out
}

// The card's full-resolution straight crop, before any visitor mask.
function fullCrop(s, kind) {
  const box = cropBox(s.width, s.height, ...bounds(s.data, s.width, s.height), kind)
  return { ...box, data: crop(s.data, s.width, box) }
}

// The full-resolution straight face. The build's premultiply then reproduces what the old talk box
// uploaded, up to rounding.
function straightFace(s, kind) {
  const full = fullCrop(s, kind)
  return { ...full, data: kind === 'visitor' ? circleAlpha(full.data, full.tw, full.th) : full.data }
}

// What the old talk box uploaded: image.load's premultiply, then (for a visitor) the mask on all four.
function runtimeFace(s, kind) {
  const full = fullCrop(s, kind)
  const out = premultiply(full.data)
  if (kind !== 'visitor') return { ...full, data: out }
  const c = (full.tw - 1) / 2
  for (let y = 0; y < full.th; y++) {
    for (let x = 0; x < full.tw; x++) {
      const d = Math.sqrt((x - c) ** 2 + (y - c) ** 2)
      const cover = Math.max(0, Math.min(1, (c - d) / 1.6))
      const i = (y * full.tw + x) * 4
      out[i] = Math.trunc(out[i] * cover)
      out[i + 1] = Math.trunc(out[i + 1] * cover)
      out[i + 2] = Math.trunc(out[i + 2] * cover)
      out[i + 3] = Math.trunc(out[i + 3] * cover)
    }
  }
  return { ...full, data: out }
}

// Premultiplied back to straight, so a resize matches what the old texture looked like on screen.
function toStraight(premult) {
  const out = Buffer.from(premult)
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3]
    out[i] = a ? Math.round(out[i] * 255 / a) : 0
    out[i + 1] = a ? Math.round(out[i + 1] * 255 / a) : 0
    out[i + 2] = a ? Math.round(out[i + 2] * 255 / a) : 0
  }
  return out
}

// Sharp premultiplies alpha while resizing, so soft edges do not fringe.
async function resizeStraight(buf, w, h, outW, outH) {
  return sharp(buf, { raw: { width: w, height: h, channels: 4 } })
    .resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer()
}

const boundsCache = {}
const sizeCache = {}

async function bakeAll() {
  const staff = staffIds()
  const out = []
  for (const id of IDS) {
    const s = await sheet(id)
    boundsCache[id] = bounds(s.data, s.width, s.height)
    sizeCache[id] = { w: s.width, h: s.height }
    const kind = staff.has(id) ? 'staff' : 'visitor'
    const full = straightFace(s, kind)
    const target = DRAW[kind]
    const data = await resizeStraight(full.data, full.tw, full.th, target.w, target.h)
    out.push({ name: `portrait-${id}`, id, kind, box: full, target, data })
  }
  for (const id of GUIDE_IDS) {
    const s = await sheet(id)
    const full = straightFace(s, 'guide')
    const target = DRAW.guide
    const data = await resizeStraight(full.data, full.tw, full.th, target.w, target.h)
    out.push({ name: `guide-${id}`, id, kind: 'guide', box: full, target, data })
  }
  return out
}

const faceName = (id) => `portrait-${id}`
const guideName = (id) => `guide-${id}`

function portraitsLua() {
  const staff = staffIds()
  const guides = new Set(GUIDE_IDS)
  const rows = []
  for (const id of IDS) {
    const kind = staff.has(id) ? 'staff' : 'visitor'
    const b = boundsCache[id]
    const box = {}
    for (const k of ['staff', 'visitor', 'guide']) {
      const c = cropBox(sizeCache[id].w, sizeCache[id].h, b[0], b[1], k)
      box[k] = `{ ${c.x0}, ${c.y0}, ${c.tw}, ${c.th} }`
    }
    const t = DRAW[kind]
    const g = guides.has(id) ? `, guide = "${guideName(id)}", guide_size = { ${DRAW.guide.w}, ${DRAW.guide.h} }` : ''
    rows.push(`  ${id} = { kind = "${kind}", talk = "${faceName(id)}", talk_size = { ${t.w}, ${t.h} }, ` +
      `bounds = { ${b[0]}, ${b[1]} }, size = { ${sizeCache[id].w}, ${sizeCache[id].h} }, ` +
      `crop = { staff = ${box.staff}, visitor = ${box.visitor}, guide = ${box.guide} }${g} },`)
  }
  return `-- Generated by tools/export-npcs.mjs: each NPC's baked face in main/npcs/faces.atlas, at the size\n` +
    `-- its card draws it (staff or visitor; a guide face only for the ids that appear as door guides).\n` +
    `-- Do not edit.\nreturn {\n${rows.join('\n')}\n}\n`
}

const faceImages = (baked) => baked.map((f) => f.name)

// --- --check: no writes, no browser ---------------------------------------------------------------
if (process.argv.includes('--check')) {
  let failures = 0
  let maxTolerance = 0, maxWrong = 0
  const baked = await bakeAll()
  const sheets = {}
  for (const id of IDS) sheets[id] = await sheet(id)
  for (const f of baked) {
    const file = facePath(f.name)
    let got
    try { got = await sharp(file).ensureAlpha().raw().toBuffer() } catch { console.log(`FAIL ${f.name}: missing ${file}`); failures++; continue }
    if (got.length !== f.data.length) { console.log(`FAIL ${f.name}: ${got.length} bytes, expected ${f.data.length}`); failures++; continue }
    let wrong = 0
    for (let i = 0; i < got.length; i++) wrong = Math.max(wrong, Math.abs(got[i] - f.data[i]))
    // bob's premultiply of the baked file against the old runtime crop, scaled the same way.
    const runtime = runtimeFace(sheets[f.id], f.kind)
    const scaled = await resizeStraight(toStraight(runtime.data), runtime.tw, runtime.th, f.target.w, f.target.h)
    const expected = premultiply(scaled)
    const built = premultiply(got)
    let delta = 0
    for (let i = 0; i < built.length; i++) delta = Math.max(delta, Math.abs(built[i] - expected[i]))
    maxWrong = Math.max(maxWrong, wrong); maxTolerance = Math.max(maxTolerance, delta)
    if (wrong > 0) { console.log(`FAIL ${f.name}: baked pixels differ from the crop by ${wrong}`); failures++ }
    if (delta > 4) { console.log(`FAIL ${f.name}: premultiplied bake differs from the scaled runtime crop by ${delta}`); failures++ }
  }
  const facesAtlas = readFileSync(join(app, 'main/npcs/faces.atlas'), 'utf8')
  const npcsAtlas = readFileSync(join(app, 'main/npcs/npcs.atlas'), 'utf8')
  const lua = readFileSync(join(app, 'lua/npc_portraits.lua'), 'utf8')
  for (const name of faceImages(baked)) {
    if (!facesAtlas.includes(`image: "/assets/npcs/faces/${name}.png"`)) { console.log(`FAIL faces atlas: ${name} missing`); failures++ }
    if (npcsAtlas.includes(name)) { console.log(`FAIL npcs atlas: ${name} must not be there`); failures++ }
  }
  if (lua !== portraitsLua()) { console.log('FAIL lua/npc_portraits.lua is stale'); failures++ }
  console.log(`${baked.length} faces: straight-pixel delta ${maxWrong}, premultiplied-vs-runtime delta ${maxTolerance} (tolerance 4)`)
  console.log(`${failures === 0 ? 'ok' : 'FAIL'} npc faces ${failures === 0 ? 'match' : `${failures} problems`}`)
  process.exit(failures === 0 ? 0 : 1)
}

// --- sheets, faces, atlases, emotes ----------------------------------------------------------------
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const rows = []
const faceRows = []
for (const id of IDS) {
  for (const kind of ['walk', 'idle']) {
    const src = manifest.images[`npcs/${id}-${kind}`].x2.src
    const input = readFileSync(join(repo, 'apps/web/public/immutable', src))
    const out = join(app, `assets/pieces/npc-${id}-${kind}.png`)
    if (!HAND_DRAWN[id]) await sharp(input).png({ compressionLevel: 9 }).toFile(out)
    const meta = await sharp(out).metadata()
    rows.push(`| npc-${id}-${kind} | \`apps/web/public/immutable/${src}\` | \`${sha(input)}\` | \`assets/pieces/npc-${id}-${kind}.png\` ${meta.width}x${meta.height} | \`${sha(readFileSync(out))}\` |`)
  }
}

mkdirSync(join(app, 'assets/npcs/faces'), { recursive: true })
const baked = await bakeAll()
for (const f of baked) {
  const out = facePath(f.name)
  await sharp(f.data, { raw: { width: f.target.w, height: f.target.h, channels: 4 } }).png({ compressionLevel: 9 }).toFile(out)
  faceRows.push(`| ${f.name} | \`assets/pieces/npc-${f.id}-idle.png\` | ${f.target.w}x${f.target.h} | \`${sha(readFileSync(out))}\` |`)
}
writeFileSync(join(app, 'lua/npc_portraits.lua'), portraitsLua())
writeFileSync(join(app, 'main/npcs/faces.atlas'), faceImages(baked).map((n) => `images {\n  image: "/assets/npcs/faces/${n}.png"\n}\n`).join(''))
console.log(`${baked.length} baked faces in their own atlas`)

const font = readFileSync(join(app, 'assets/fonts/Sniglet-Regular.ttf')).toString('base64')
const PAD = 10 // room for the badge's shadow (0 2px 6px), symmetric so the badge stays centred
const { chromium } = await import('playwright')
const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 3 })
await page.setContent(`<style>
  @font-face { font-family: Sniglet; src: url(data:font/ttf;base64,${font}); }
  body { margin: 0; background: transparent; }
  .wrap { display: inline-block; padding: ${PAD}px; }
  .npc-emote { display: block; width: max-content; padding: 3px 7px 2px; font-family: Sniglet, sans-serif; font-size: 15px;
    line-height: 1; color: #6d402e; white-space: nowrap; background: rgb(255 250 240 / 0.92);
    border: 1.5px solid rgb(109 64 46 / 0.42); border-radius: 999px; box-shadow: 0 2px 6px rgb(109 64 46 / 0.16); }
</style><div class="wrap"><div class="npc-emote"></div></div>`)
await page.evaluate(() => document.fonts.ready)
const sizes = []
for (const [i, emote] of EMOTES.entries()) {
  await page.evaluate((e) => { document.querySelector('.npc-emote').textContent = e }, emote)
  const box = await page.evaluate(() => { const r = document.querySelector('.wrap').getBoundingClientRect(); return { w: r.width, h: r.height } })
  await page.locator('.wrap').screenshot({ path: join(app, `assets/npcs/emote-${i + 1}.png`), omitBackground: true })
  sizes.push(`  ["${emote}"] = { image = "emote-${i + 1}", w = ${box.w.toFixed(2)}, h = ${box.h.toFixed(2)} },`)
}
await browser.close()

// museum.css .hall-floor-shadow::before, at the NPC's 0.6 x 0.18 cel-width ellipse.
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60">
  <defs><radialGradient id="g"><stop offset="0" stop-color="rgb(60,30,20)" stop-opacity="0.26"/>
  <stop offset="0.6" stop-color="rgb(60,30,20)" stop-opacity="0.14"/><stop offset="1" stop-color="rgb(60,30,20)" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="100" cy="30" rx="100" ry="30" fill="url(#g)"/></svg>`)).png().toFile(join(app, 'assets/npcs/npc-shadow.png'))

// The hall's sprite atlas: shadow and emote badges only. The faces have their own atlas.
// This rewrite drops Juno's cels and the small walk cels: run tools/export-npc-walklo.mjs again afterwards.
const images = ['npc-shadow', ...EMOTES.map((_, i) => `emote-${i + 1}`)]
writeFileSync(join(app, 'main/npcs/npcs.atlas'), images.map((n) => `images {\n  image: "/assets/npcs/${n}.png"\n}\n`).join(''))
writeFileSync(join(app, 'main/npcs/emotes.lua'), `-- Generated by tools/export-npcs.mjs: each emote's badge in npcs.atlas, its size in CSS px with a ${PAD} px\n` +
  `-- margin for the shadow on every side (the badge's centre is the image's centre).\nreturn {\n${sizes.join('\n')}\n}\n`)
writeFileSync(join(app, 'assets/npcs/SOURCES.md'), `# NPC sheets and faces\n\nGenerated by \`node apps/visitor-defold/tools/export-npcs.mjs\`. ` +
  `The emote badges and shadow in this folder are drawn by the same script (Chromium, Sniglet, Noto Color Emoji);\n` +
  `the talk faces are in \`assets/npcs/faces/\`, cropped from the sheets below, baked at the size their card\n` +
  `draws them (see tools/export-npcs.mjs) and premultiplied by the Defold build (default texture profile).\n\n` +
  `| Id | Source | Source sha256 | Output | Output sha256 |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n\n` +
  `| Face | Source | Size | Output sha256 |\n| --- | --- | --- | --- |\n${faceRows.join('\n')}\n\n` +
  `> **Moss re-art (owner hand-drawn sheet).** \`assets/pieces/npc-moss-idle.png\`, ` +
  `\`assets/pieces/npc-moss-walk.png\` and \`assets/npcs/faces/portrait-moss.png\` come from the ` +
  `owner's hand-drawn sheet \`moss-new-sheet.png\` (sha256 ` +
  `\`${HAND_DRAWN.moss}\`), not from the web exports named in the table above. The piece rows keep ` +
  `the last web source for provenance; the output hashes are the hand-drawn replacements. The ` +
  `portrait is now a staff 144x120 crop from y = 4 of the hand-drawn idle sheet.\n`)
console.log(`${rows.length} sheets, ${EMOTES.length} emotes, ${baked.length} faces`)
