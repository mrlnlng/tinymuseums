// The owner's closet pieces (yellow shirt body and sleeves, purple scarf, purple bow) on every rig:
// per-character textures from the masters in assets/closet/, the pins in main/characters/<kind>_rig.lua,
// their sprite instances in <kind>_rig.collection, their images in <kind>.atlas, and the closet bubbles
// in assets/atelier/ + main/atelier/atelier.atlas.
//
// The masters share one 1604 x 2296 canvas; the rigs' layer canvas is 1668 x 2388, the same aspect, so
// positions scale by 2388 / 2296. The cardigan's fitted meshes give each body's torso and sleeves:
// a piece keeps its place relative to the bunny's cardigan, mapped onto the other bodies' cardigans,
// so it follows the same fit as the cardigan while its own drawing stays proportional.
//
// Run from anywhere: node tools/export-closet-pieces.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const ART = join(app, 'assets/closet')
const KINDS = ['bunny', 'cat', 'otter', 'bruce', 'cheese']
// The rig texture scale: main/characters/<kind>/rig.glb materials are exported at half the layer canvas.
const TEXTURE_SCALE = 0.5
const SRC_W = 1604, SRC_H = 2296
const CANVAS_SCALE = 2388 / SRC_H
const BOW_ON_HEAD = true

const PIECES = {
  body: { file: 'shirt-body.png', name: 'shirt_yellow_body', part: 'body', bone: 'chest', order: 3.5 },
  // The sleeves are named by the screen side they are drawn on; which arm bone that is differs by body
  // (the cat's arm_L is on the screen left, the bunny's on the right).
  sleeve_a: { file: 'shirt-sleeve-a.png', name: 'shirt_yellow_sleeve_a', part: 'sleeve_R', side: 'left', bone: null, order: 4.5 },
  sleeve_b: { file: 'shirt-sleeve-b.png', name: 'shirt_yellow_sleeve_b', part: 'sleeve_L', side: 'right', bone: null, order: 4.4 },
  scarf: { file: 'scarf.png', name: 'scarf_purple', part: 'scarf', bone: 'chest', order: 4.8 },
  bow: { file: 'bow-purple.png', name: 'bow_purple', part: 'bow', bone: 'head', order: 18 },
}
const HIDES = {
  body: { bunny: 'bowtie', cat: 'cat_ribbon', otter: '', bruce: '', cheese: '' },
  scarf: { bunny: 'bowtie', cat: 'cat_ribbon', otter: '', bruce: '', cheese: '' },
  bow: { bunny: '', cat: '', otter: 'otter_star', bruce: '', cheese: '' },
}
// The owner's cowboy boots (2026-12-22), drawn as a pair on the bunny's canvas: each boot is its own pin on
// its own leg, so they step separately. They go over the body and under the arms and every dress. `fits` is
// each boot on each body's layer canvas, screen left then right: [x, y, scale, clockwise degrees], x and y the
// top left of the turned drawing. The shaft is centred on the leg and the boot just covers the foot.
const BOOTS = { file: 'cowboy-boots.png', costume: 'cowboy-boots', fits: {
  bunny: [[424, 1776, 0.92, -4], [948, 1780, 0.96, 0]],
  cat: [[480, 1820, 0.84, 0], [956, 1812, 0.8, -8]],
  otter: [[476, 1820, 0.92, 0], [944, 1792, 0.92, -8]],
  bruce: [[500, 1900, 0.68, 0], [1012, 1836, 0.68, -8]],
  cheese: [[473, 1795, 1.066, 0], [928, 1773, 1.045, 0]],
} }
// Marlow's fishing hat (assets/characters/otter/marlow_hat.png), the one on the atelier's shelf: [x, y, w] of
// its drawing on each body's layer canvas.
const LURE_HAT = { file: 'lure-hat.png', costume: 'lure-hat', name: 'lure_hat', boxes: {
  bunny: [221.4, 314.1, 1005.5], cat: [243.4, 148.1, 1005.5], otter: [245.8, 268.1, 1076.4], bruce: [224.9, 173.6, 1206.6], cheese: [310, 230, 1005.5],
} }
// The two sweaters, redrawn by the owner on the bunny's own 1668 x 2388 layer canvas (2026-12-21), one
// master per part. They go over both arms' shoulders, sleeves last, so no body shows at the seams. The bunny wears them exactly where they are drawn; the other bodies as the yellow shirt.
const SWEATERS = {
  'sweater-carrot': { name: 'sweater_carrot', body: 'sweater-body.png', sleeve_L: 'sweater-sleeve-a.png', sleeve_R: 'sweater-sleeve-b.png' },
  'sweater-bear': { name: 'sweater_bear', body: 'sweater2-body.png', sleeve_L: 'sweater2-sleeve-a.png', sleeve_R: 'sweater2-sleeve-b.png' },
}
const SWEATER_PARTS = {
  body: { part: 'body', bone: 'chest', order: 4.2 },
  sleeve_L: { part: 'sleeve_L', bone: 'arm_L', order: 4.4 },
  sleeve_R: { part: 'sleeve_R', bone: 'arm_R', order: 4.5 },
}
// A sweater hides the chest ribbon, as the shirt does: it would cover the bear and the carrots.
const SWEATER_HIDES = HIDES.body

// Cheese's own outfit and cap (@vensroom, 2026-12-22), drawn on Cheese's layers (tools/cheese-corner-art.py):
// the shark backpack behind everyone, then shorts, shirt, sleeves and the straps over them. Cheese wears them
// exactly as drawn; the other bodies as Cheese's cardigan maps onto theirs, the cap as their blue cap does.
const CHEESE_OUTFIT = 'cheese-outfit'
const CHEESE_PARTS = [
  { name: 'cheese_backpack', file: 'cheese-backpack.png', part: 'backpack', bone: 'chest', order: 0.5 },
  { name: 'cheese_shorts', file: 'cheese-shorts.png', part: 'shorts', bone: 'hips', order: 4.1 },
  { name: 'cheese_shirt', file: 'cheese-shirt.png', part: 'body', bone: 'chest', order: 4.2 },
  { name: 'cheese_sleeve_a', file: 'cheese-sleeve-a.png', part: 'sleeve_L', side: 0, order: 4.4 },
  { name: 'cheese_sleeve_b', file: 'cheese-sleeve-b.png', part: 'sleeve_R', side: 1, order: 4.5 },
  { name: 'cheese_straps', file: 'cheese-straps.png', part: 'straps', bone: 'chest', order: 4.6 },
]
const FISH_CAP = { file: 'cheese-cap.png', costume: 'fish-cap', name: 'fish_cap' }

// The owner's hand fits from the costume fitter: per body and node, on the layer canvas, a scale (sx, sy; flip
// mirrors it) and a clockwise turn about the piece's own box centre, then a move (dx, dy); and optionally its draw order,
// the bone it moves with and the character's own ornament it hides ('' for none). A glTF piece also
// keeps `base`, its box before the fit [x, y, w, h]: the other bodies' pieces are still placed from that box,
// and it tells an unfitted export from one already fitted, so running this twice changes nothing.
const FITS_FILE = join(app, 'tools/costume-fits.json')
const FITS = JSON.parse(readFileSync(FITS_FILE, 'utf8'))
const fitMatrix = (f, b) => {
  const a = (f.turn ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), sx = (f.sx ?? 1) * (f.flip ? -1 : 1), sy = f.sy ?? 1
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2
  return (x, y) => { const u = (x - cx) * sx, v = (y - cy) * sy; return [cx + c * u - s * v + (f.dx ?? 0), cy + s * u + c * v + (f.dy ?? 0)] }
}

// --- glTF helpers, as tools/export-characters.mjs uses them -------------------------------------
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const trs = ([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) => [
  (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
  2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
  2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
  tx, ty, tz, 1,
]
const mul = (a, b) => Array.from({ length: 16 }, (_, k) => { const c = k >> 2, r = k & 3; let v = 0; for (let i = 0; i < 4; i++) v += a[i * 4 + r] * b[c * 4 + i]; return v })
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
const qmul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
function invert(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06)
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ]
}
const localOf = (n) => n.matrix ?? trs(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1])

function rig(kind) {
  const b = readFileSync(join(app, 'assets/characters', kind, 'rig.glb'))
  const len = b.readUInt32LE(12)
  const j = JSON.parse(b.subarray(20, 20 + len).toString())
  const bin = b.subarray(20 + len + 8, 20 + len + 8 + b.readUInt32LE(20 + len))
  const parent = new Map()
  j.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)))
  const world = (i) => (parent.has(i) ? mul(world(parent.get(i)), localOf(j.nodes[i])) : localOf(j.nodes[i]))
  const floats = (acc) => {
    const a = j.accessors[acc], v = j.bufferViews[a.bufferView]
    return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * WIDTH[a.type])
  }
  const node = (name) => j.nodes.findIndex((n) => n.name === name)
  const box = (i) => {
    const n = j.nodes[i]
    if (n.mesh === undefined) throw new Error(`no mesh on ${n.name}`)
    const w = world(i), prim = j.meshes[n.mesh].primitives[0], a = j.accessors[prim.attributes.POSITION]
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
    for (let c = 0; c < 8; c++) {
      const v = apply(w, [c & 1 ? a.max[0] : a.min[0], c & 2 ? a.max[1] : a.min[1], 0])
      lo[0] = Math.min(lo[0], v[0]); hi[0] = Math.max(hi[0], v[0])
      lo[1] = Math.min(lo[1], v[1]); hi[1] = Math.max(hi[1], v[1])
    }
    return { x: 834 + lo[0] * 1000, y: 1194 - hi[1] * 1000, w: (hi[0] - lo[0]) * 1000, h: (hi[1] - lo[1]) * 1000 }
  }
  const drawn = box
  const based = (i) => { const b = FITS[kind]?.[j.nodes[i].name]?.base; return b ? { x: b[0], y: b[1], w: b[2], h: b[3] } : drawn(i) }
  const at = (i) => { const m = world(i); return { x: 834 + m[12] * 1000, y: 1194 - m[13] * 1000 } }
  const quat = (i) => { let q = [0, 0, 0, 1]; for (let n = i; n !== undefined; n = parent.get(n)) q = qmul(j.nodes[n].rotation ?? [0, 0, 0, 1], q); return q }
  const joints = new Set(j.skins?.[0]?.joints ?? [])
  return { b, bytes: j.buffers[0].byteLength, j, node, drawn, box: based, at, world, quat, parent, joints, floats }
}

// A body's cardigan, the fit the shirt follows.
const CARDIGAN = {}
for (const kind of KINDS) {
  const r = rig(kind)
  const body = r.box(r.node('costume_cardigan__body_cardigan-red'))
  const left = r.box(r.node('costume_cardigan__sleeve_L_cardigan-red'))
  const right = r.box(r.node('costume_cardigan__sleeve_R_cardigan-red'))
  const arms = ['arm_L', 'arm_R'].map((n) => ({ bone: n, ...r.at(r.node(n)) })).sort((a, b) => a.x - b.x)
  CARDIGAN[kind] = { body, left, right, arms }
}
const center = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h })
const fit = (from, to) => {
  // A uniform scale about the two cardigans' centres, so a piece keeps its proportions and relative place.
  const f = center(from), t = center(to)
  const s = Math.min(t.w / f.w, t.h / f.h)
  return { s, dx: t.x - f.x * s, dy: t.y - f.y * s, f, t }
}
const moving = (box, m) => ({ x: box.x * m.s + m.dx, y: box.y * m.s + m.dy, w: box.w * m.s, h: box.h * m.s })

// --- the masters ---------------------------------------------------------------------------------
async function master(file) {
  const meta = await sharp(join(ART, file)).metadata()
  const { data, info } = await sharp(join(ART, file)).trim().toBuffer({ resolveWithObject: true })
  const bbox = { x: -info.trimOffsetLeft, y: -info.trimOffsetTop, w: info.width, h: info.height }
  const k = 2388 / meta.height // a master may be drawn on the 1604 x 2296 canvas or on the layer canvas itself
  return { meta, data, info, bbox, canvas: { x: bbox.x * k, y: bbox.y * k, w: bbox.w * k, h: bbox.h * k } }
}

async function piecesFor(kind) {
  const c = CARDIGAN[kind]
  const bunny = CARDIGAN.bunny
  const m = fit(bunny.body, c.body)
  const out = []
  const body = await master(PIECES.body.file)
  out.push({ key: 'body', spec: PIECES.body, box: kind === 'bunny' ? body.canvas : moving(body.canvas, m), source: body })
  for (const key of ['sleeve_a', 'sleeve_b']) {
    const p = await master(PIECES[key].file)
    const box = kind === 'bunny' ? p.canvas : moving(p.canvas, m)
    // The screen-left source goes to the arm on the screen left of this body.
    const arm = CARDIGAN[kind].arms[PIECES[key].side === 'left' ? 0 : 1]
    out.push({ key, spec: { ...PIECES[key], bone: arm.bone, part: `sleeve_${arm.bone.endsWith('_L') ? 'L' : 'R'}` }, box, source: p })
  }
  const scarf = await master(PIECES.scarf.file)
  out.push({ key: 'scarf', spec: PIECES.scarf, box: kind === 'bunny' ? scarf.canvas : moving(scarf.canvas, m), source: scarf })
  const bow = await master(PIECES.bow.file)
  if (BOW_ON_HEAD) {
    const k = CARDIGAN[kind]
    const r = rig(kind)
    const kiki = r.box(r.node('costume_kiki__bow'))
    const kc = center(kiki)
    const h = kiki.h * 0.68
    const w = h * (bow.bbox.w / bow.bbox.h)
    out.push({ key: 'bow', spec: PIECES.bow, box: { x: kc.x - w / 2, y: kc.y - h / 2, w, h }, source: bow })
  } else out.push({ key: 'bow', spec: PIECES.bow, box: kind === 'bunny' ? bow.canvas : moving(bow.canvas, m), source: bow })
  return out
}

async function sweatersFor(kind) {
  const m = fit(CARDIGAN.bunny.body, CARDIGAN[kind].body)
  const out = []
  for (const [costume, set] of Object.entries(SWEATERS)) {
    for (const [key, spec] of Object.entries(SWEATER_PARTS)) {
      const source = await master(set[key])
      out.push({ costume, name: `${set.name}_${key}`, key, spec, source, box: kind === 'bunny' ? source.canvas : moving(source.canvas, m) })
    }
  }
  return out
}

async function cheeseFor(kind) {
  const m = fit(CARDIGAN.cheese.body, CARDIGAN[kind].body), own = kind === 'cheese'
  const out = []
  for (const p of CHEESE_PARTS) {
    const source = await master(p.file)
    const bone = p.bone ?? CARDIGAN[kind].arms[p.side].bone
    out.push({ source, box: own ? source.canvas : moving(source.canvas, m),
      spec: { name: p.name, costume: CHEESE_OUTFIT, part: p.part, bone, order: p.order, hides: p.part === 'body' ? HIDES.body[kind] : '' } })
  }
  const cap = await master(FISH_CAP.file)
  const blue = (k) => { const r = rig(k); return r.box(r.node('costume_blue-cap_bow')) }
  out.push({ source: cap, box: own ? cap.canvas : moving(cap.canvas, fit(blue('cheese'), blue(kind))),
    spec: { name: FISH_CAP.name, costume: FISH_CAP.costume, part: 'bow', bone: 'head', order: 18, hides: HIDES.bow[kind] } })
  return out
}

// The two boots of the master, screen left then right: the drawing's two big connected shapes (their boxes
// overlap, so a straight cut would take a slice of the other boot).
let boots
async function bootPair() {
  if (boots) return boots
  const { data, info } = await sharp(join(ART, BOOTS.file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H } = info, label = new Int32Array(W * H), shapes = []
  for (let start = 0; start < W * H; start++) {
    if (label[start] || !data[start * 4 + 3]) continue
    const s = { id: shapes.length + 1, n: 0, x0: W, y0: H, x1: 0, y1: 0 }, queue = [start]
    label[start] = s.id
    while (queue.length) {
      const p = queue.pop(), x = p % W, y = (p - x) / W
      s.n++; s.x0 = Math.min(s.x0, x); s.x1 = Math.max(s.x1, x); s.y0 = Math.min(s.y0, y); s.y1 = Math.max(s.y1, y)
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) {
        const q = yy * W + xx
        if (!label[q] && data[q * 4 + 3]) { label[q] = s.id; queue.push(q) }
      }
    }
    shapes.push(s)
  }
  const pair = shapes.sort((a, b) => b.n - a.n).slice(0, 2).sort((a, b) => a.x0 - b.x0)
  boots = await Promise.all(pair.map(async (s) => {
    const one = Buffer.from(data)
    for (let p = 0; p < W * H; p++) if (label[p] !== s.id) one[p * 4 + 3] = 0
    const w = s.x1 - s.x0 + 1, h = s.y1 - s.y0 + 1
    const png = await sharp(one, { raw: { width: W, height: H, channels: 4 } }).extract({ left: s.x0, top: s.y0, width: w, height: h }).png().toBuffer()
    return { data: png }
  }))
  return boots
}

async function bootsAndHatFor(kind) {
  const r = rig(kind)
  const legs = ['leg_L', 'leg_R'].map((bone) => ({ bone, x: r.at(r.node(bone)).x })).sort((a, b) => a.x - b.x)
  const out = await Promise.all((await bootPair()).map(async (boot, i) => {
    const [x, y, scale, turn] = BOOTS.fits[kind][i], side = legs[i].bone.slice(-1), k = scale * CANVAS_SCALE
    const turned = await sharp(boot.data).rotate(turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
    const { data, info } = await sharp(turned).trim().toBuffer({ resolveWithObject: true })
    return { source: { data }, box: { x, y, w: info.width * k, h: info.height * k }, spec: { name: `cowboy_boot_${side}`, costume: BOOTS.costume, part: 'shoe', bone: legs[i].bone, order: [3.05, 3.1][i], hides: '' } }
  }))
  const hat = await master(LURE_HAT.file), [x, y, w] = LURE_HAT.boxes[kind]
  out.push({ source: hat, box: { x, y, w, h: w * hat.bbox.h / hat.bbox.w }, spec: { name: LURE_HAT.name, costume: LURE_HAT.costume, part: 'bow', bone: 'head', order: 18, hides: HIDES.bow[kind] } })
  return out
}

// --- writing a pin texture ------------------------------------------------------------------------
async function texture(kind, spec, box, source) {
  const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h))
  const outW = Math.max(1, Math.round(w * TEXTURE_SCALE)), outH = Math.max(1, Math.round(h * TEXTURE_SCALE))
  mkdirSync(join(app, 'assets/characters', kind), { recursive: true })
  await sharp(source.data).resize(outW, outH, { fit: 'fill', kernel: 'lanczos3' })
    .png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(join(app, 'assets/characters', kind, `${spec.name}.png`))
  return { x: Math.round(box.x * 10) / 10, y: Math.round(box.y * 10) / 10, w, h }
}

// --- the generated rig files ----------------------------------------------------------------------
function insertBeforeBlock(text, header, lines) {
  const start = text.indexOf(header)
  if (start < 0) throw new Error(`missing ${header}`)
  const end = text.indexOf('\n  },', start)
  if (end < 0) throw new Error(`unterminated ${header}`)
  return text.slice(0, end) + '\n' + lines.join('\n') + text.slice(end)
}
function removeLines(text, prefix) {
  return text.split('\n').filter((line) => !new RegExp(`^\\s*\\{ (node|name) = "${prefix}`).test(line)).join('\n')
}
function updateLua(kind, pins) {
  const file = join(app, 'main/characters', `${kind}_rig.lua`)
  let text = readFileSync(file, 'utf8')
  const names = pins.map((p) => p.name)
  for (const n of names) text = removeLines(text, n)
  const parts = pins.map((p) => `    { node = ${JSON.stringify(p.name)}, costume = ${JSON.stringify(p.costume)}, part = ${JSON.stringify(p.part)}, hides = ${JSON.stringify(p.hides)}, order = ${p.order}${p.under_of ? `, under_of = ${JSON.stringify(p.under_of)}` : ''} },`)
  text = insertBeforeBlock(text, '  parts = {', parts)
  const pinLines = pins.map((p) => `    { name = ${JSON.stringify(p.name)}, image = ${JSON.stringify(p.name)}, bone = ${JSON.stringify(p.bone)}, x = ${p.lx}, y = ${p.ly}, z = ${p.lz}, knot = { ${p.knot.join(', ')} }, chain = { ${p.chain.map((n) => JSON.stringify(n)).join(', ')} }, q = { ${p.q.join(', ')} }, w = ${p.w}, h = ${p.h}, order = ${p.order}, rigid = true },`)
  text = insertBeforeBlock(text, '  pins = {', pinLines)
  writeFileSync(file, text)
}

function updateAtlas(kind, names) {
  const file = join(app, 'main/characters', `${kind}.atlas`)
  let text = readFileSync(file, 'utf8')
  for (const n of names) {
    const re = new RegExp(`images \\{\\n  image: "/assets/characters/${kind}/${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.png"\\n\\}\\n?`, 'g')
    text = text.replace(re, '')
  }
  text = text.replace(/margin: 0\nextrude_borders: 2\ninner_padding: 0\n/g, '')
  text += names.map((n) => `images {\n  image: "/assets/characters/${kind}/${n}.png"\n}\n`).join('')
  // The rig atlases keep the atelier atlas's 2 px extrusion so a tight pin's edge cannot sample its neighbour.
  text += 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n'
  writeFileSync(file, text)

}

function updateCollection(kind, pins) {
  const file = join(app, 'main/characters', `${kind}_rig.collection`)
  let text = readFileSync(file, 'utf8')
  for (const p of pins) {
    const re = new RegExp(`embedded_instances \\{\\n  id: "${p.name}"\\n  data: "[\\s\\S]*?"\\n\\}\\n`, 'g')
    text = text.replace(re, '')
  }
  const q = JSON.stringify
  const data = (image) => `embedded_components {\n  id: "sprite"\n  type: "sprite"\n  data: ${q(`default_animation: "${image}"\nmaterial: "/main/materials/clip_sprite.material"\nsize_mode: SIZE_MODE_MANUAL\ntextures {\n  sampler: "texture_sampler"\n  texture: "/main/characters/${kind}.atlas"\n}\n`)}\n}\n`
  const instances = pins.map((p) => `embedded_instances {\n  id: "${p.name}"\n  data: ${q(data(p.name))}\n}\n`).join('')
  text = text.replace(/scale_along_z: 0\n?$/, instances + 'scale_along_z: 0\n')
  writeFileSync(file, text)
}

// --- pins ----------------------------------------------------------------------------------------
function pinFor(kind, base, drawn) {
  const f = FITS[kind]?.[base.name] ?? {}
  const spec = { ...base, bone: f.bone ?? base.bone, order: f.order ?? base.order, hides: f.hides ?? base.hides }
  if (f.flip) throw new Error(`${kind} ${spec.name}: a pin cannot be mirrored, mirror its drawing`)
  const w1 = drawn.w * (f.sx ?? 1), h1 = drawn.h * (f.sy ?? 1), turn = -(f.turn ?? 0) * Math.PI / 360
  const box = { x: drawn.x + drawn.w / 2 - w1 / 2 + (f.dx ?? 0), y: drawn.y + drawn.h / 2 - h1 / 2 + (f.dy ?? 0), w: w1, h: h1 }
  const r = rig(kind)
  const bone = r.node(spec.bone)
  const w = r.world(bone), back = invert(w)
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const [lx, ly, lz] = apply(back, [(cx - 834) / 1000, (1194 - cy) / 1000, 0])
  const knot = apply(back, [(cx - 834) / 1000, (1194 - cy) / 1000, 0])
  const sx = Math.hypot(w[0], w[1], w[2]), sy = Math.hypot(w[4], w[5], w[6])
  const q = r.quat(bone)
  const chain = []
  for (let n = bone; n !== undefined && r.joints.has(n); n = r.parent.get(n)) chain.push(r.j.nodes[n].name)
  return { ...spec, lx, ly, lz, knot, chain, q: turn ? qmul([-q[0], -q[1], -q[2], q[3]], [0, 0, Math.sin(turn), Math.cos(turn)]) : [-q[0], -q[1], -q[2], q[3]], w: box.w / 1000 / sx, h: box.h / 1000 / sy }
}

// The catalog id each pin belongs to; the shirt is a top, the scarf a costume layer, the bow a headpiece.
const COSTUME = { body: 'shirt-yellow', sleeve_a: 'shirt-yellow', sleeve_b: 'shirt-yellow', scarf: 'scarf-purple', bow: 'bow-purple' }

// --- the closet bubbles ---------------------------------------------------------------------------
async function wardrobeArt() {
  const out = join(app, 'assets/atelier')
  mkdirSync(out, { recursive: true })
  const shirt = [await master('shirt-body.png'), await master('shirt-sleeve-a.png'), await master('shirt-sleeve-b.png')]
  // A hanger, as tools/export-atelier.mjs draws the costume hangers.
  const hanger = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><path d="M120 55a18 18 0 1 1 18 18c-9 0-18 6-18 15v7M120 95 30 165h180z" fill="none" stroke="rgb(75,35,17)" stroke-opacity="0.5" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>')
  const m = CANVAS_SCALE
  const shirtW = Math.max(...shirt.map((p) => p.bbox.x + p.bbox.w)) - Math.min(...shirt.map((p) => p.bbox.x))
  const shirtH = Math.max(...shirt.map((p) => p.bbox.y + p.bbox.h)) - Math.min(...shirt.map((p) => p.bbox.y))
  const scale = Math.min(220 / shirtW, 220 / shirtH)
  const sw = Math.round(shirtW * scale), sh = Math.round(shirtH * scale)
  const ox = Math.round((240 - sw) / 2), oy = Math.round(190 - sh)
  const layers = []
  for (const p of shirt) {
    const left = Math.round(ox + (p.bbox.x - Math.min(...shirt.map((q) => q.bbox.x))) * scale)
    const top = Math.round(oy + (p.bbox.y - Math.min(...shirt.map((q) => q.bbox.y))) * scale)
    layers.push({ input: await sharp(p.data).resize(Math.max(1, Math.round(p.bbox.w * scale)), Math.max(1, Math.round(p.bbox.h * scale)), { kernel: 'lanczos3' }).png().toBuffer(), left, top })
  }
  const shirtPng = await sharp({ create: { width: 240, height: 240, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: hanger, left: 0, top: 0 }, ...layers]).png({ compressionLevel: 9 }).toBuffer()
  const shirtTrim = await sharp(shirtPng).trim().toBuffer({ resolveWithObject: true })
  writeFileSync(join(out, 'hanger-shirt-yellow.png'), shirtTrim.data)
  // The sweater hangers use the same three-layer registration: body first, then its two sleeves.
  const sets = Object.entries(SWEATERS).map(([id, set]) => [id, [set.body, set.sleeve_L, set.sleeve_R]])
  for (const [id, files] of [...sets, [CHEESE_OUTFIT, CHEESE_PARTS.map((p) => p.file)]]) {
    const parts = await Promise.all(files.map(master))
    const x0 = Math.min(...parts.map((p) => p.bbox.x)), y0 = Math.min(...parts.map((p) => p.bbox.y))
    const w = Math.max(...parts.map((p) => p.bbox.x + p.bbox.w)) - x0
    const h = Math.max(...parts.map((p) => p.bbox.y + p.bbox.h)) - y0
    const k = Math.min(220 / w, 220 / h)
    const sw = Math.round(w * k), sh = Math.round(h * k)
    const ox = Math.round((240 - sw) / 2), oy = Math.round(190 - sh)
    const layers = []
    for (const p of parts) {
      layers.push({ input: await sharp(p.data).resize(Math.max(1, Math.round(p.bbox.w * k)), Math.max(1, Math.round(p.bbox.h * k)), { kernel: 'lanczos3' }).png().toBuffer(),
        left: Math.round(ox + (p.bbox.x - x0) * k), top: Math.round(oy + (p.bbox.y - y0) * k) })
    }
    const png = await sharp({ create: { width: 240, height: 240, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: hanger, left: 0, top: 0 }, ...layers]).png({ compressionLevel: 9 }).toBuffer()
    writeFileSync(join(out, `hanger-${id}.png`), (await sharp(png).trim().toBuffer({ resolveWithObject: true })).data)
  }
  for (const [name, file] of [['hanger-scarf-purple', 'scarf.png'], ['head-bow-purple', 'bow-purple.png'], ['hanger-cowboy-boots', BOOTS.file], ['head-lure-hat', LURE_HAT.file], ['head-fish-cap', FISH_CAP.file]]) {
    const p = await master(file)
    await sharp(p.data).resize({ width: 182, height: 182, fit: 'inside', kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(join(out, `${name}.png`))
  }
  const meta = {}
  for (const n of ['hanger-shirt-yellow', 'hanger-scarf-purple', 'head-bow-purple', 'hanger-cowboy-boots', 'head-lure-hat', 'head-fish-cap', `hanger-${CHEESE_OUTFIT}`, ...Object.keys(SWEATERS).map((id) => `hanger-${id}`)]) meta[n] = await sharp(join(out, `${n}.png`)).metadata()
  // main/atelier/atelier.atlas
  const file = join(app, 'main/atelier/atelier.atlas')
  let text = readFileSync(file, 'utf8')
  for (const n of Object.keys(meta)) {
    text = text.replace(new RegExp(`images \\{\\n  image: "/assets/atelier/${n}\\.png"\\n\\}\\n?`, 'g'), '')
  }
  text = text.replace(/margin: 0\nextrude_borders: 2\ninner_padding: 0\n/, '')
  text += Object.keys(meta).map((n) => `images {\n  image: "/assets/atelier/${n}.png"\n}\n`).join('')
  text += 'margin: 0\nextrude_borders: 2\ninner_padding: 0\n'
  writeFileSync(file, text)
  console.log('atelier bubbles', Object.fromEntries(Object.entries(meta).map(([n, m]) => [n, `${m.width}x${m.height}`])))
}

// Puts a glTF piece under the bone and at the draw order (rig.lua Z_PER_ORDER) its fit names, unmoved on the
// canvas; an under-top copy keeps its own order. Returns whether anything changed.
function place(r, i, f, under) {
  const n = r.j.nodes[i], w = r.world(i), up = f.bone ? r.node(f.bone) : r.parent.get(i)
  if (f.bone && (up < 0 || n.skin !== undefined)) throw new Error(`${n.name} cannot move with ${f.bone}`)
  const z = w[14], to = f.order === undefined || under ? z : f.order * 0.001
  if (up === r.parent.get(i) && Math.abs(to - z) < 1e-9) return false
  if (up !== r.parent.get(i)) {
    const old = r.j.nodes[r.parent.get(i)]
    old.children = old.children.filter((c) => c !== i)
    if (!old.children.length) delete old.children
    ;(r.j.nodes[up].children ??= []).push(i)
    r.parent.set(i, up)
  }
  w[14] = to
  for (const k of ['translation', 'rotation', 'scale']) delete n[k]
  n.matrix = up === undefined ? w : mul(invert(r.world(up)), w)
  return true
}

// Moves the fitted glTF pieces' vertices (an under-top copy shares its original's fit). Pieces of one shape share
// their bytes in the file, so each fitted piece gets vertices of its own at the end of the buffer.
function fitMeshes(kind) {
  const r = rig(kind), fits = FITS[kind] ?? {}, done = new Map(), added = []
  let placed = false, bytes = r.j.buffers[0].byteLength
  const plain = new Set(r.j.nodes.filter((n) => n.mesh !== undefined && !fits[n.name.replace(/__under_top$/, '')]).map((n) => r.j.meshes[n.mesh].primitives[0].attributes.POSITION))
  r.j.nodes.forEach((n, i) => {
    const f = n.mesh === undefined ? null : fits[n.name.replace(/__under_top$/, '')]
    if (!f) return
    if ((f.order !== undefined || f.bone) && place(r, i, f, n.name.endsWith('__under_top'))) placed = true
    if (f.dx === undefined && f.dy === undefined && f.sx === undefined && f.sy === undefined && !f.turn && !f.flip) return
    const prim = r.j.meshes[n.mesh].primitives[0], acc = prim.attributes.POSITION
    if (plain.has(acc) || (done.has(acc) && done.get(acc) !== f)) throw new Error(`${kind} ${n.name}: its vertices belong to another piece too`)
    if (done.has(acc)) return
    done.set(acc, f)
    const now = r.drawn(i), near = (b) => Math.abs(now.x - b.x) + Math.abs(now.y - b.y) + Math.abs(now.w - b.w) + Math.abs(now.h - b.h) < 1
    const base = f.base ? { x: f.base[0], y: f.base[1], w: f.base[2], h: f.base[3] } : now
    if (f.base && !near(base)) return // already fitted
    f.base = [now.x, now.y, now.w, now.h].map((v) => Math.round(v * 1e6) / 1e6)
    const to = fitMatrix(f, base), w = r.world(i), back = invert(w), v = Float32Array.from(r.floats(acc)), a = r.j.accessors[acc]
    a.min = [Infinity, Infinity, Infinity]; a.max = [-Infinity, -Infinity, -Infinity]
    for (let k = 0; k < v.length; k += 3) {
      const [x, y, z] = apply(w, [v[k], v[k + 1], v[k + 2]]), [cx, cy] = to(834 + x * 1000, 1194 - y * 1000)
      v.set(apply(back, [(cx - 834) / 1000, (1194 - cy) / 1000, z]), k)
      for (let c = 0; c < 3; c++) { a.min[c] = Math.min(a.min[c], v[k + c]); a.max[c] = Math.max(a.max[c], v[k + c]) }
    }
    const pad = (4 - bytes % 4) % 4
    a.bufferView = r.j.bufferViews.push({ buffer: 0, byteOffset: bytes + pad, byteLength: v.byteLength, target: 34962 }) - 1
    delete a.byteOffset
    added.push(Buffer.alloc(pad), Buffer.from(v.buffer))
    bytes += pad + v.byteLength
  })
  if (!added.length && !placed) return
  r.j.buffers[0].byteLength = bytes
  const len = r.b.readUInt32LE(12), text = Buffer.from(JSON.stringify(r.j)), json = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)])
  const head = Buffer.from(r.b.subarray(0, 20)), binHead = Buffer.from(r.b.subarray(20 + len, 28 + len)), old = r.b.subarray(28 + len, 28 + len + r.bytes)
  const bin = Buffer.concat([old, ...added, Buffer.alloc((4 - bytes % 4) % 4)])
  head.writeUInt32LE(28 + json.length + bin.length, 8); head.writeUInt32LE(json.length, 12); binHead.writeUInt32LE(bin.length, 0)
  writeFileSync(join(app, 'assets/characters', kind, 'rig.glb'), Buffer.concat([head, json, binHead, bin]))
}

const all = {}
for (const kind of KINDS) {
  const list = await piecesFor(kind)
  const pins = []
  for (const p of list) {
    const box = await texture(kind, p.spec, p.box, p.source)
    const hides = p.key.startsWith('sleeve') ? '' : (HIDES[p.key]?.[kind] ?? '')
    pins.push(pinFor(kind, { ...p.spec, costume: COSTUME[p.key], hides }, box))
  }
  for (const s of await sweatersFor(kind)) {
    const box = await texture(kind, s, s.box, s.source)
    pins.push(pinFor(kind, { name: s.name, costume: s.costume, part: s.spec.part, bone: s.spec.bone, order: s.spec.order, hides: SWEATER_HIDES[kind] }, box))
  }
  for (const p of await cheeseFor(kind)) pins.push(pinFor(kind, p.spec, await texture(kind, p.spec, p.box, p.source)))
  for (const p of await bootsAndHatFor(kind)) pins.push(pinFor(kind, p.spec, await texture(kind, p.spec, p.box, p.source)))
  updateLua(kind, pins)
  updateAtlas(kind, pins.map((p) => p.name))
  updateCollection(kind, pins)
  all[kind] = pins.map((p) => ({ name: p.name, bone: p.bone, part: p.part, box: [p.lx, p.ly], order: p.order }))
  console.log(kind, pins.map((p) => `${p.name}:${p.bone}@${p.order}`).join(' '))
}
for (const kind of KINDS) fitMeshes(kind)
writeFileSync(FITS_FILE, `{\n${Object.entries(FITS).map(([k, set]) => `  ${JSON.stringify(k)}: {\n${Object.entries(set).map(([n, f]) => `    ${JSON.stringify(n)}: ${JSON.stringify(f)}`).join(',\n')}\n  }`).join(',\n')}\n}\n`)
await wardrobeArt()
console.log(JSON.stringify(all, null, 1))
// Last: each body and each costume in files of its own.
await import('./split-characters.mjs')
