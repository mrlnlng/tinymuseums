// Exports the web hall's character rigs (the "dressed" GLBs in the asset manifest, every costume inside)
// to Defold: assets/characters/<kind>/rig.glb, one half-size PNG per material (its painted, emissive
// texture, as rig.ts paintedMaterial draws it), main/characters/<kind>.model, <kind>.atlas,
// <kind>_rig.collection (what the hall's collection factory spawns) and <kind>_rig.lua.
// Run from anywhere: node apps/visitor-defold/tools/export-characters.mjs [bunny cat otter bruce cheese]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))
const kinds = process.argv.slice(2).length ? process.argv.slice(2) : ['bunny']
// The character is drawn about 440 device px tall on a DPR-3 phone from a 1914 px frame; half size
// still holds about twice that.
const SCALE = 0.5
// rig.ts renderOrder is the painting order of the whole rig; Defold's tile pass sorts model meshes by
// their node's z (no depth test), so every painted mesh gets one z step per draw order and its vertices
// are flattened to z = 0. The step is small enough that the hall's pinned chest-bow sprite, which sits at
// a fixed z + 0.01 (main/hall.script), stays above every mesh it can overlap: at the characters' scale
// (k = height / frame, about 0.71) the head, nose and near paw reach 0.0057-0.0085, below 0.01.
// lua/rig.lua M.Z_PER_ORDER must agree.
const Z_PER_ORDER = 0.001
// rig.ts DRESS_UNDER_TOP: a dress under a top drops to this order, keeping its fractional part, so the
// cardigan's body (3.5) and sleeves (3.7, 4.5) draw over it. Exported as a second mesh node.
const DRESS_UNDER_TOP = 3.4
// rig.ts SPECS chestBow: a painted piece pinned to a bone, placed in the 1668 x 2388 layer canvas.
// knotX/knotY: where it hangs from, the pivot of its spring.
// rig.ts SPECS feet.
const FEET = {
  bunny: [{ bone: 'leg_L', x: 660, y: 2110 }, { bone: 'leg_R', x: 1180, y: 2120 }],
  cat: [{ bone: 'leg_L', x: 720, y: 2120 }, { bone: 'leg_R', x: 1150, y: 2110 }],
  otter: [{ bone: 'leg_L', x: 705, y: 2150 }, { bone: 'leg_R', x: 1200, y: 2116 }],
  bruce: [{ bone: 'leg_L', x: 685, y: 2140 }, { bone: 'leg_R', x: 1133, y: 2080 }],
  cheese: [{ bone: 'leg_L', x: 715, y: 2175 }, { bone: 'leg_R', x: 1200, y: 2150 }],
}
const PINS = {
  bunny: [{ name: 'bowtie', image: 'bowtie', bone: 'chest', x: 809, y: 1146, width: 469, height: 581, knotX: 1005, knotY: 1262, drawOrder: 12 }],
  // Marlow's shopkeeper pieces (pond/shopkeeper.ts), pinned to the otter as rig.ts attachments. The
  // PNGs are in assets/characters/otter and are already half-size; the exporter includes them as-is so
  // a re-export reproduces the atlas instead of shrinking them again. The draw orders match the web:
  // the apron and rod are body clothing under the otter's head (8) and face (mouth 11); the hat is above.
  otter: [
    { name: 'marlow_apron', image: 'marlow_apron', bone: 'chest', x: 630, y: 1249, width: 623, height: 655, knotX: 941.5, knotY: 1576.5, drawOrder: 3.1 },
    { name: 'marlow_rod', image: 'marlow_rod', bone: 'arm_L', x: 85, y: 290, width: 283, height: 1340, knotX: 226.5, knotY: 960, drawOrder: 3.9 },
    { name: 'marlow_hat', image: 'marlow_hat', bone: 'head', x: 218, y: 250, width: 1133, height: 743, knotX: 784.5, knotY: 621.5, drawOrder: 12 },
  ],
}
// Parts that are not costume meshes in the web GLB but are hidden/revealed by lua/rig.lua's costume
// rule; Marlow's shopkeeper outfit is the otter's.
const EXTRA_PARTS = {
  otter: [
    { node: 'marlow_apron', costume: 'marlow', part: 'apron', hides: '', order: 3.1 },
    { node: 'marlow_rod', costume: 'marlow', part: 'rod', hides: '', order: 3.1 },
    { node: 'marlow_hat', costume: 'marlow', part: 'hat', hides: 'otter_star', order: 3.1 },
  ],
}
// Atlas images that are not a GLB material or a pin: the fishing angler's baked otter frame and the
// costume/bow/top layers fishing.gui_script draws over it (P2-9). angler-otter lives under assets/pond.
const EXTRA_ATLAS = {
  otter: ['angler-otter', 'kiki_body', 'costume_kiki__bow', 'blue-floral_body', 'gold-sequin_body', 'gold-cape_body',
    'gold-cape_cape', 'costume_tutu__skirt_m', 'costume_tutu__top_m', 'costume_cardigan__body_m',
    'costume_cardigan__sleeve_L_m', 'costume_cardigan__sleeve_R_m', 'hibiscus-blue_bow', 'hibiscus-pink_bow',
    'hibiscus-yellow_bow', 'blue-cap_bow', 'daisy-clip_bow', 'flower-crown_bow', 'otter_arm_L', 'otter_arm_R'],
}
const ATLAS_PATH = { 'angler-otter': '/assets/pond/angler-otter.png' }
// rig.ts SPECS blink groups: each group closes about the centre of its meshes' box.
const BLINK = {
  bunny: [['bunny_eye_L'], ['bunny_eye_R']],
  cat: [['cat_eye_L', 'cat_pupil_L'], ['cat_eye_R', 'cat_pupil_R']],
  otter: [['otter_eye_L'], ['otter_eye_R']],
  bruce: [['bruce_eye_L'], ['bruce_eye_R']],
  cheese: [['cheese_eye_L'], ['cheese_eye_R']],
}

// Column-major 4x4 matrices, as glTF stores them.
function trs([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}
const mul = (a, b) => Array.from({ length: 16 }, (_, k) => { const c = k >> 2, r = k & 3; let v = 0; for (let i = 0; i < 4; i++) v += a[i * 4 + r] * b[c * 4 + i]; return v })
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
const qmul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
// General 4x4 inverse (cofactors).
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
// Self-check: a matrix times its inverse is the identity.
{
  const m = trs([1, 2, 3], [0.1, 0.2, 0.3, Math.sqrt(1 - 0.14)], [2, 2, 2]), id = mul(m, invert(m))
  if (id.some((v, k) => Math.abs(v - (k % 5 === 0 ? 1 : 0)) > 1e-9)) throw new Error('matrix inverse self-check failed')
}

// The web export packs several vertex attributes into one buffer view with no byteStride. three.js reads
// that; Bob's glTF validator refuses it (MESH_PRIMITIVE_ACCESSOR_WITHOUT_BYTESTRIDE). Give each such
// accessor its own view over the same bytes; the binary chunk is unchanged. `j` is not modified.
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
function splitSharedViews(json) {
  const users = new Map()
  json.accessors.forEach((a) => a.bufferView !== undefined && users.set(a.bufferView, (users.get(a.bufferView) ?? 0) + 1))
  for (const a of json.accessors) {
    const view = json.bufferViews[a.bufferView]
    if (a.bufferView === undefined || users.get(a.bufferView) < 2 || view.byteStride) continue
    json.bufferViews.push({ buffer: view.buffer, byteOffset: (view.byteOffset ?? 0) + (a.byteOffset ?? 0), byteLength: a.count * WIDTH[a.type] * BYTES[a.componentType], ...(view.target ? { target: view.target } : {}) })
    a.bufferView = json.bufferViews.length - 1
    delete a.byteOffset
  }
}

const parents = (json) => {
  const p = new Map()
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => p.set(c, i)))
  return p
}
const localOf = (n) => n.matrix ?? trs(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1])
// World rest transform of a node (column-major 4x4).
const worldOf = (json, i, parent = parents(json)) => (parent.has(i) ? mul(worldOf(json, parent.get(i), parent), localOf(json.nodes[i])) : localOf(json.nodes[i]))
const floatsOf = (json, bin, acc) => { const a = json.accessors[acc], v = json.bufferViews[a.bufferView]; return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * WIDTH[a.type]) }
// The source rigs bake the painting order into each part's vertex z (and some rigid parts' node z),
// which Defold does not sort the same way. Flatten every POSITION to z = 0 so the node depth below is
// the only thing the tile pass sees; a painted part is a plane, so its thickness was never geometry.
function flattenVertexZ(json, bin) {
  for (const mesh of json.meshes) {
    for (const primitive of mesh.primitives) {
      const index = primitive.attributes.POSITION
      if (index === undefined) continue
      const accessor = json.accessors[index]
      if (accessor.componentType !== 5126 || accessor.type !== 'VEC3') throw new Error(`POSITION accessor ${index} is not float VEC3`)
      const view = json.bufferViews[accessor.bufferView]
      const stride = view.byteStride ?? 12
      for (let k = 0; k < accessor.count; k++) bin.writeFloatLE(0, (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0) + k * stride + 8)
      if (accessor.min) accessor.min[2] = 0
      if (accessor.max) accessor.max[2] = 0
    }
  }
}
// One node per mesh: its rest translation z is set so the node's world translation z is
// Z_PER_ORDER x draw_order, which is what Defold's tile pass sorts. A bone's rotation may map local z
// to world z, so solve for the local translation instead of assuming the parent is upright.
function setMeshDepths(json) {
  const parent = parents(json)
  json.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return
    const p = parent.get(i)
    const world = p === undefined ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : worldOf(json, p, parent)
    const local = node.matrix ?? trs(node.translation ?? [0, 0, 0], node.rotation ?? [0, 0, 0, 1], node.scale ?? [1, 1, 1])
    const tx = local[12], ty = local[13], tz = local[14]
    const worldZ = world[2] * tx + world[6] * ty + world[10] * tz + world[14]
    const scaleZ = world[10]
    if (Math.abs(scaleZ) < 1e-9) throw new Error(`${node.name || i} has no z axis to place its draw order on`)
    // Two parts can share a draw order (kiki's body is 9, exactly the bunny eye's 9). Three.js
    // breaks that tie by object id, i.e. the later scene node wins; Defold's tile sort has no such
    // tie-break and can flip equal-z meshes between frames. Give every node a step far below one
    // draw order (max 50 nodes x 1e-6 < the 5e-4 gap between the closest distinct orders).
    const target = Z_PER_ORDER * Number(node.extras?.draw_order ?? 0) + i * 1e-6
    const dz = (target - worldZ) / scaleZ
    if (node.matrix) node.matrix[14] = tz + dz
    else node.translation = [tx, ty, tz + dz]
  })
}
// rig.ts setCostume lowers the dress's own parts (not its bow) under a top. Defold cannot change a
// node's z from script, so every such part gets a copy at DRESS_UNDER_TOP plus its fractional order,
// toggled in lua/rig.lua. The copy shares accessors and material with its original.
function addUnderTopParts(json) {
  const parent = parents(json)
  const originals = json.nodes.map((node, i) => ({ node, i })).filter(({ node }) =>
    node.mesh !== undefined && node.extras?.costume && node.extras.part !== 'bow' &&
    !String(node.extras.costume).startsWith('cardigan-') && Number(node.extras.draw_order ?? 0) > DRESS_UNDER_TOP)
  for (const { node, i } of originals) {
    const name = `${node.name}__under_top`
    json.meshes.push({ ...json.meshes[node.mesh], name })
    const copy = structuredClone(node)
    copy.name = name
    copy.mesh = json.meshes.length - 1
    copy.extras = { ...node.extras, draw_order: DRESS_UNDER_TOP + (Number(node.extras.draw_order) % 1) / 100, under_of: node.name }
    delete copy.children
    json.nodes.push(copy)
    json.nodes[parent.get(i)].children.push(json.nodes.length - 1)
  }
}
// New float accessors go after the binary chunk; done() returns the grown chunk.
function appender(json, bin) {
  const chunks = []
  let offset = bin.length
  return {
    floats(values, type, count, extra = {}) {
      const b = Buffer.from(new Float32Array(values).buffer)
      chunks.push(b)
      json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length })
      offset += b.length
      json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count, type, ...extra })
      return json.accessors.length - 1
    },
    done() {
      const out = Buffer.concat([bin, ...chunks])
      json.buffers[0].byteLength = out.length
      return out
    },
  }
}

// Eyes are rigid meshes, not bones, and Defold cannot scale a mesh from script. Each blink group gets
// a joint of its own at the centre of its meshes' box (rig.ts's blink pivot), the meshes moved under
// it unchanged in the world, so a clip can close them. Returns the new joints' node indices.
function addBlinkJoints(json, bin, add, groups) {
  const skin = json.skins[0], joints = []
  for (const names of groups) {
    const meshes = names.map((name) => json.nodes.findIndex((n) => n.name === name)).filter((i) => i >= 0)
    if (meshes.length === 0) continue
    const parent = parents(json), up = parent.get(meshes[0])
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (const i of meshes) {
      const w = worldOf(json, i, parent)
      for (const p of json.meshes[json.nodes[i].mesh].primitives) {
        const { min, max } = json.accessors[p.attributes.POSITION]
        for (let c = 0; c < 8; c++) {
          const v = apply(w, [c & 1 ? max[0] : min[0], c & 2 ? max[1] : min[1], c & 4 ? max[2] : min[2]])
          v.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x) })
        }
      }
    }
    const at = apply(invert(worldOf(json, up, parent)), lo.map((x, k) => (x + hi[k]) / 2))
    json.nodes.push({ name: `${names[0]}_blink`, translation: at, children: meshes })
    const joint = json.nodes.length - 1
    const siblings = json.nodes[up].children
    json.nodes[up].children = [...siblings.filter((c) => !meshes.includes(c)), joint]
    for (const i of meshes) {
      const n = json.nodes[i]
      if (n.matrix) n.matrix = mul(trs(at.map((x) => -x), [0, 0, 0, 1], [1, 1, 1]), n.matrix)
      else n.translation = (n.translation ?? [0, 0, 0]).map((x, k) => x - at[k])
    }
    joints.push(joint)
  }
  if (joints.length) {
    const old = Array.from(floatsOf(json, bin, skin.inverseBindMatrices))
    const extra = joints.flatMap((i) => invert(worldOf(json, i)))
    skin.joints = [...skin.joints, ...joints]
    skin.inverseBindMatrices = add.floats([...old, ...extra], 'MAT4', skin.joints.length)
  }
  return joints
}

// rig.ts render() at rest, baked into an "idle" clip because Defold cannot drive bones from script:
// the walk clip's first frame, the hips breathing (y x (1 + 0.018 b), x x (1 - 0.008 b),
// b = sin(2 pi t / 2.8)), the head swaying 1.2 degrees in the picture's plane (sin(2 pi t / 2.8 - 0.6),
// premultiplied about z as rotateInPlane does), ear twitches (an 8 degree flick over 0.36 s) and blinks
// (the lids to 0.12 over 0.14 s). rig.ts draws the twitches and blinks at random times; here they sit at
// fixed times in a loop of six breaths, which the hall starts at a random point whenever the character
// stops.
const IDLE_SECONDS = 16.8
const TWITCHES = [[2.3, 0], [7.4, 1], [12.1, 0]] // start s, ear (0: ear_L)
const BLINKS = [1.0, 4.1, 7.9, 10.6, 14.6]
const TWITCH_SECONDS = 0.36, BLINK_SECONDS = 0.14
// rig.ts's gaps: a twitch every 3-8 s, a blink every 2.2-5.7 s, across the loop's seam too.
for (const [times, lo, hi] of [[TWITCHES.map(([t]) => t), 3, 8], [BLINKS, 2.2, 5.7]]) {
  const gaps = times.map((t, k) => (k ? t - times[k - 1] : t + IDLE_SECONDS - times[times.length - 1]))
  if (gaps.some((g) => g < lo || g > hi)) throw new Error(`idle schedule outside ${lo}-${hi} s: ${gaps}`)
}
const flick = (s) => (s < 0 || s >= TWITCH_SECONDS ? 0 : s < 0.2 ? Math.sin((Math.PI * s) / 0.2) : -0.5 * Math.sin((Math.PI * (s - 0.2)) / 0.16))
const lid = (s) => (s < 0 || s >= BLINK_SECONDS ? 1 : 1 - 0.88 * Math.sin((Math.PI * s) / BLINK_SECONDS))
const qz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)]
const DEG = Math.PI / 180

function addIdleClip(json, bin, add, blinkJoints) {
  const walk = json.animations.find((a) => a.name === 'walk')
  const first = new Map() // "node/path" -> first keyframe value
  for (const c of walk.channels) {
    const out = floatsOf(json, bin, walk.samplers[c.sampler].output), n = { translation: 3, rotation: 4, scale: 3 }[c.target.path]
    first.set(`${c.target.node}/${c.target.path}`, Array.from(out.subarray(0, n)))
  }
  const node = (name) => json.nodes.findIndex((n) => n.name === name)
  const restOf = (i, path) => first.get(`${i}/${path}`) ?? json.nodes[i][path] ?? (path === 'rotation' ? [0, 0, 0, 1] : path === 'scale' ? [1, 1, 1] : [0, 0, 0])
  const breath = (t) => Math.sin((t * Math.PI * 2) / 2.8)
  const moving = new Map() // "node/path" -> value at t, given the rest value
  moving.set(`${node('hips')}/scale`, (t, r) => [r[0] * (1 - 0.008 * breath(t)), r[1] * (1 + 0.018 * breath(t)), r[2]])
  moving.set(`${node('head')}/rotation`, (t, r) => qmul(qz(DEG * 1.2 * Math.sin((t * Math.PI * 2) / 2.8 - 0.6)), r))
  ;['ear_L', 'ear_R'].forEach((name, ear) => moving.set(`${node(name)}/rotation`, (t, r) => {
    const a = TWITCHES.reduce((sum, [at, e]) => sum + (e === ear ? flick(t - at) : 0), 0)
    return qmul(qz(DEG * 8 * a * (ear === 0 ? 1 : -1)), r)
  }))
  for (const j of blinkJoints) moving.set(`${j}/scale`, (t) => [1, BLINKS.reduce((v, at) => Math.min(v, lid(t - at)), 1), 1])
  // Every 0.1 s, and every 1/60 s through a twitch or a blink.
  const times = new Set(Array.from({ length: Math.round(IDLE_SECONDS * 10) + 1 }, (_, k) => k / 10))
  for (const [at, span] of [...TWITCHES.map(([t]) => [t, TWITCH_SECONDS]), ...BLINKS.map((t) => [t, BLINK_SECONDS])])
    for (let k = 0; k <= Math.ceil(span * 60); k++) times.add(Math.min(IDLE_SECONDS, at + k / 60))
  // Whole milliseconds, so no two keys meet as float32.
  const dense = [...new Set([...times].map((t) => Math.round(t * 1000) / 1000))].sort((a, b) => a - b)
  const input = add.floats(dense, 'SCALAR', dense.length, { min: [0], max: [IDLE_SECONDS] })
  const still = add.floats([0, IDLE_SECONDS], 'SCALAR', 2, { min: [0], max: [IDLE_SECONDS] })
  const idle = { name: 'idle', samplers: [], channels: [] }
  for (const key of new Set([...first.keys(), ...moving.keys()])) {
    const [i, path] = key.split('/'), n = Number(i), rest = restOf(n, path), at = moving.get(key)
    const keys = at ? dense : [0, IDLE_SECONDS]
    const values = keys.flatMap((t) => (at ? at(t, rest) : rest))
    idle.samplers.push({ input: at ? input : still, output: add.floats(values, path === 'rotation' ? 'VEC4' : 'VEC3', keys.length), interpolation: 'LINEAR' })
    idle.channels.push({ sampler: idle.samplers.length - 1, target: { node: n, path } })
  }
  json.animations.push(idle)
}

// The walk clip's value of channel c at time t (its samplers are STEP or LINEAR; rotations nlerp).
function walkAt(json, bin, walk, c, t) {
  const s = walk.samplers[c.sampler], times = floatsOf(json, bin, s.input), out = floatsOf(json, bin, s.output)
  const n = { translation: 3, rotation: 4, scale: 3 }[c.target.path]
  const value = (k) => Array.from(out.subarray(k * n, k * n + n))
  let k = 0
  while (k < times.length - 1 && times[k + 1] <= t) k++
  if (s.interpolation === 'STEP' || k === times.length - 1) return value(k)
  const u = (t - times[k]) / (times[k + 1] - times[k]), a = value(k), b = value(k + 1)
  if (n !== 4) return a.map((x, i) => x + (b[i] - x) * u)
  const dot = a.reduce((sum, x, i) => sum + x * b[i], 0), sign = dot < 0 ? -1 : 1
  const q = a.map((x, i) => x + (sign * b[i] - x) * u), len = Math.hypot(...q)
  return q.map((x) => x / len)
}

// Blinks while walking (rig.ts closes the lids on its own clock, walking or not). Defold plays one clip
// at a time, so "walk_blink" is the walk with the lids closing over phase BLINK_PHASE .. + 0.14 (the walk
// is 1 s, so its phase is clip seconds); lua/rig.lua switches to it for one stride when a blink is due.
const BLINK_PHASE = 0.5
// rig.ts poseJump at full air, for a character facing right, in degrees premultiplied about z: rise 1
// (leaving the floor) to -1 (coming down). A crouch's ear dip (squash < 0, on the floor) is not baked.
const jumpTurns = (rise) => ({
  ear_L: -(24 * rise + 6), ear_R: -(24 * rise - 4), tail: 18 * rise, head: -7 * rise,
  arm_R: -(32 + 14 * Math.max(0, -rise)), arm_L: 32 + 14 * Math.max(0, -rise),
  leg_R: -(18 + 8 * rise), leg_L: 22 + 10 * rise,
})
// "jump": the walk under poseJump at JUMP_LEVELS rises, each level a 1 s walk cycle, JUMP_STEP s apart, so
// lua/rig.lua can stand at (level, walk phase): cursor = (level * JUMP_STEP + phase) / duration.
const JUMP_LEVELS = 9, JUMP_STEP = 1.01
function addWalkClips(json, bin, add, blinkJoints) {
  const walk = json.animations.find((a) => a.name === 'walk')
  const D = Math.max(...walk.samplers.map((s) => json.accessors[s.input].max[0]))
  if (Math.abs(D - 1) > 1e-6) throw new Error(`the walk is ${D} s, not 1 s`)
  const keyTimes = new Set(Array.from({ length: 25 }, (_, k) => k / 24))
  for (let k = 0; k <= Math.ceil(BLINK_SECONDS * 60); k++) keyTimes.add(Math.min(1, BLINK_PHASE + k / 60))
  const dense = [...new Set([...keyTimes].map((t) => Math.round(t * 1000) / 1000))].sort((a, b) => a - b)
  // walk_blink: the walk as it is, plus the blink joints' scale.
  const blink = { name: 'walk_blink', samplers: [...walk.samplers], channels: [...walk.channels] }
  const input = add.floats(dense, 'SCALAR', dense.length, { min: [0], max: [1] })
  for (const j of blinkJoints) {
    blink.samplers.push({ input, output: add.floats(dense.flatMap((t) => [1, lid(t - BLINK_PHASE), 1]), 'VEC3', dense.length), interpolation: 'LINEAR' })
    blink.channels.push({ sampler: blink.samplers.length - 1, target: { node: j, path: 'scale' } })
  }
  json.animations.push(blink)
  // jump: every walk channel resampled per level, with the turns premultiplied on their bones.
  const node = (name) => json.nodes.findIndex((n) => n.name === name)
  const turned = new Map(Object.keys(jumpTurns(0)).map((name) => [node(name), name]))
  const cycle = Array.from({ length: 25 }, (_, k) => k / 24)
  const times = [], end = (JUMP_LEVELS - 1) * JUMP_STEP + 1
  for (let l = 0; l < JUMP_LEVELS; l++) for (const t of cycle) times.push(Math.round((l * JUMP_STEP + t) * 1000) / 1000)
  const jumpInput = add.floats(times, 'SCALAR', times.length, { min: [0], max: [end] })
  const rises = Array.from({ length: JUMP_LEVELS }, (_, l) => 1 - (2 * l) / (JUMP_LEVELS - 1))
  const jump = { name: 'jump', samplers: [], channels: [] }
  const channels = [...walk.channels]
  for (const [i] of turned) if (!channels.some((c) => c.target.node === i && c.target.path === 'rotation')) channels.push({ rest: true, target: { node: i, path: 'rotation' } })
  for (const c of channels) {
    const { node: i, path } = c.target
    const values = rises.flatMap((rise) => cycle.flatMap((t) => {
      const v = c.rest ? (json.nodes[i].rotation ?? [0, 0, 0, 1]) : walkAt(json, bin, walk, c, t)
      return path === 'rotation' && turned.has(i) ? qmul(qz(DEG * jumpTurns(rise)[turned.get(i)]), v) : v
    }))
    jump.samplers.push({ input: jumpInput, output: add.floats(values, path === 'rotation' ? 'VEC4' : 'VEC3', times.length), interpolation: 'LINEAR' })
    jump.channels.push({ sampler: jump.samplers.length - 1, target: { node: i, path } })
  }
  json.animations.push(jump)
  return { levels: JUMP_LEVELS, step: JUMP_STEP, duration: end, blink: BLINK_PHASE }
}

function serialize(json, bin) {
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const data = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)])
  const head = Buffer.alloc(20)
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + text.length + 8 + data.length, 8)
  head.writeUInt32LE(text.length, 12); head.write('JSON', 16, 'latin1')
  const binHead = Buffer.alloc(8)
  binHead.writeUInt32LE(data.length, 0); binHead.write('BIN\0', 4, 'latin1')
  return Buffer.concat([head, text, binHead, data])
}

for (const kind of kinds) {
  const src = join(repo, 'apps/web/public/immutable', manifest.models[`${kind}Rig`].src)
  const glb = readFileSync(src)
  const len = glb.readUInt32LE(12)
  const j = JSON.parse(glb.subarray(20, 20 + len).toString())
  const bin = glb.subarray(20 + len + 8, 20 + len + 8 + glb.readUInt32LE(20 + len))
  const dir = join(app, 'assets/characters', kind)
  mkdirSync(dir, { recursive: true })
  mkdirSync(join(app, 'main/characters'), { recursive: true })
  const out = structuredClone(j)
  const data = Buffer.from(bin)
  splitSharedViews(out)
  flattenVertexZ(out, data)
  addUnderTopParts(out)
  setMeshDepths(out)
  const add = appender(out, data)
  const blinkJoints = addBlinkJoints(out, data, add, BLINK[kind] ?? [])
  addIdleClip(out, data, add, blinkJoints)
  const clips = addWalkClips(out, data, add, blinkJoints)
  writeFileSync(join(dir, 'rig.glb'), serialize(out, add.done()))
  // Bob refuses a skinned material on a mesh without joints; rigid parts ride their bones.
  const skinned = new Set(j.meshes.flatMap((m) => m.primitives.filter((p) => p.attributes.JOINTS_0 !== undefined).map((p) => p.material)))
  let model = `mesh: "/assets/characters/${kind}/rig.glb"\nskeleton: "/assets/characters/${kind}/rig.glb"\nanimations: "/assets/characters/${kind}/rig.glb"\ndefault_animation: "walk"\nname: "{{NAME}}"\n`
  let bytes = 0
  for (const [i, m] of j.materials.entries()) {
    const t = j.textures[(m.emissiveTexture ?? m.pbrMetallicRoughness.baseColorTexture).index]
    const v = j.bufferViews[j.images[t.source].bufferView]
    const png = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    // The web serves these PNG bytes as they are and three.js samples their raw values. Some carry an
    // iCCP profile; letting sharp colour-manage them shifted the otter's head and arms apart.
    const meta = await sharp(png).metadata()
    const out = await sharp(png, { ignoreIcc: true }).resize(Math.max(1, Math.round(meta.width * SCALE))).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
    writeFileSync(join(dir, `${m.name}.png`), out)
    bytes += out.length
    model += `materials {\n  name: "${m.name}"\n  material: "/main/materials/painted_${skinned.has(i) ? 'model_skinned' : 'model'}.material"\n  textures {\n    sampler: "tex0"\n    texture: "/assets/characters/${kind}/${m.name}.png"\n  }\n}\n`
  }
  writeFileSync(join(app, `main/characters/${kind}.model`), model)
  // Pieces pinned to bones are placed through the bone's rest matrix, as rig.ts does with its inverse.
  const parent = parents(j), joints = new Set(j.skins[0].joints)
  const quat = (i) => {
    let q = [0, 0, 0, 1]
    for (let n = i; n !== undefined; n = parent.get(n)) q = qmul(j.nodes[n].rotation ?? [0, 0, 0, 1], q)
    return q
  }
  const pins = []
  for (const pin of PINS[kind] ?? []) {
    const bone = j.nodes.findIndex((n) => n.name === pin.bone)
    const w = worldOf(j, bone, parent), back = invert(w)
    const [x, y, z] = apply(back, [(pin.x + pin.width / 2 - 834) / 1000, (1194 - (pin.y + pin.height / 2)) / 1000, 0])
    const knot = apply(back, [(pin.knotX - 834) / 1000, (1194 - pin.knotY) / 1000, 0])
    const sx = Math.hypot(w[0], w[1], w[2]), sy = Math.hypot(w[4], w[5], w[6])
    const q = quat(bone)
    // rig.ts planeAngle sums the bone's and its parents' turns in the picture's plane.
    const chain = []
    for (let n = bone; n !== undefined && joints.has(n); n = parent.get(n)) chain.push(j.nodes[n].name)
    pins.push({ ...pin, lx: x, ly: y, lz: z, knot, chain, q: [-q[0], -q[1], -q[2], q[3]], w: pin.width / 1000 / sx, h: pin.height / 1000 / sy })
  }
  // rig.ts feet: each foot's canvas point in its bone's rest frame, so the shadow can shrink as it lifts.
  const feet = FEET[kind].map((foot) => {
    const bone = j.nodes.findIndex((n) => n.name === foot.bone)
    return { bone: foot.bone, at: apply(invert(worldOf(j, bone, parent)), [(foot.x - 834) / 1000, (1194 - foot.y) / 1000, 0]), restY: (1194 - foot.y) / 1000 }
  })
  // The chest bow is a separate image on the web (models.bunnyRigBow), pinned to the chest bone.
  const atlas = ['shadow']
  const bowKey = `${kind}RigBow`
  if (manifest.models[bowKey]) {
    const bow = readFileSync(join(repo, 'apps/web/public/immutable', manifest.models[bowKey].src))
    const meta = await sharp(bow).metadata()
    writeFileSync(join(dir, 'bowtie.png'), await sharp(bow, { ignoreIcc: true }).resize(Math.round(meta.width * SCALE)).png({ compressionLevel: 9 }).toBuffer())
    atlas.push('bowtie')
  }
  // rig.ts's floor shadow: a 128 x 32 canvas, a radial gradient squashed to a quarter of its height,
  // rgba(60, 30, 20) at 0.45, 0.28 at 60% of the radius, 0 at the edge.
  const shade = Buffer.alloc(128 * 32 * 4)
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 128; x++) {
      const r = Math.hypot(x + 0.5 - 64, (y + 0.5) * 4 - 64) / 64
      const a = r >= 1 ? 0 : r <= 0.6 ? 0.45 - (0.17 * r) / 0.6 : 0.28 * (1 - (r - 0.6) / 0.4)
      shade.set([60, 30, 20, Math.round(a * 255)], (y * 128 + x) * 4)
    }
  await sharp(shade, { raw: { width: 128, height: 32, channels: 4 } }).png().toFile(join(dir, 'shadow.png'))
  // Pin images and the fishing view's extra otter art join the atlas. Pins are already at their shipped
  // size (the Marlow PNGs are half-size), so a re-export does not shrink them again.
  for (const pin of PINS[kind] ?? []) if (!atlas.includes(pin.image)) atlas.push(pin.image)
  for (const n of EXTRA_ATLAS[kind] ?? []) if (!atlas.includes(n)) atlas.push(n)
  const atlasPath = (n) => ATLAS_PATH[n] ?? `/assets/characters/${kind}/${n}.png`
  writeFileSync(join(app, `main/characters/${kind}.atlas`), atlas.map((n) => `images {\n  image: "${atlasPath(n)}"\n}\n`).join(''))
  // Costume parts, for lua/rig.lua: node name, costume id, part (bow or body), what it hides and its
  // draw order; an under-top copy names the part it stands in for while a top is worn.
  const parts = out.nodes.filter((n) => n.mesh !== undefined && n.extras?.costume).map((n) => ({ node: n.name, costume: n.extras.costume, part: n.extras.part ?? 'body', hides: n.extras.hides ?? '', order: Number(n.extras.draw_order ?? 0), under_of: n.extras.under_of ?? null }))
  for (const p of EXTRA_PARTS[kind] ?? []) parts.push(p)
  // The fishing angler's 2D costume-layer rects are measured from this same GLB but are not a rig.ts
  // concept the exporter derives; keep the block a previous export wrote rather than dropping it.
  const layers = (() => {
    const file = join(app, `main/characters/${kind}_rig.lua`)
    if (!existsSync(file)) return ''
    const m = readFileSync(file, 'utf8').match(/\n  layers = \{[\s\S]*?\n  \},/)
    return m ? m[0] : ''
  })()
  writeFileSync(join(app, `main/characters/${kind}_rig.lua`), `-- Generated by tools/export-characters.mjs from ${manifest.models[`${kind}Rig`].src}.\nreturn {\n  parts = {\n${parts.map((p) => `    { node = ${JSON.stringify(p.node)}, costume = ${JSON.stringify(p.costume)}, part = ${JSON.stringify(p.part)}, hides = ${JSON.stringify(p.hides)}, order = ${p.order}${p.under_of ? `, under_of = ${JSON.stringify(p.under_of)}` : ''} },`).join('\n')}\n  },\n  pins = {\n${pins.map((p) => `    { name = ${JSON.stringify(p.name)}, image = ${JSON.stringify(p.image)}, bone = ${JSON.stringify(p.bone)}, x = ${p.lx}, y = ${p.ly}, z = ${p.lz}, knot = { ${p.knot.join(', ')} }, chain = { ${p.chain.map((n) => JSON.stringify(n)).join(', ')} }, q = { ${p.q.join(', ')} }, w = ${p.w}, h = ${p.h}, order = ${p.drawOrder} },`).join('\n')}\n  },\n${layers}\n  feet = {\n${feet.map((f) => `    { bone = ${JSON.stringify(f.bone)}, x = ${f.at[0]}, y = ${f.at[1]}, z = ${f.at[2]}, rest_y = ${f.restY} },`).join('\n')}\n  },\n  clips = { jump_levels = ${clips.levels}, jump_step = ${clips.step}, jump_duration = ${clips.duration}, blink_phase = ${clips.blink} },\n}\n`)
  // What the hall's collection factory spawns: the model, its floor shadow and its pinned pieces.
  const q = JSON.stringify
  const sprite = (image) => `embedded_components {\n  id: "sprite"\n  type: "sprite"\n  data: ${q(`default_animation: "${image}"\nmaterial: "/main/materials/clip_sprite.material"\nsize_mode: SIZE_MODE_MANUAL\ntextures {\n  sampler: "texture_sampler"\n  texture: "/main/characters/${kind}.atlas"\n}\n`)}\n}\n`
  const instance = (id, data) => `embedded_instances {\n  id: "${id}"\n  data: ${q(data)}\n}\n`
  writeFileSync(join(app, `main/characters/${kind}_rig.collection`), `name: "${kind}_rig"\n` +
    instance('rig', `components {\n  id: "model"\n  component: "/main/characters/${kind}.model"\n}\n`) +
    instance('shadow', sprite('shadow')) + pins.map((p) => instance(p.name, sprite(p.image))).join('') + 'scale_along_z: 0\n')
  console.log(`${kind}: ${j.materials.length} materials (${skinned.size} skinned), ${(bytes / 1e6).toFixed(2)} MB of textures, ${parts.length} costume parts`)
}

// The owner's closet pieces (assets/closet) are added to the rigs and the atelier atlas by
// tools/export-closet-pieces.mjs, which needs the rig exports above; run it after them.
if (!process.env.NO_CLOSET_PIECES) execFileSync(process.execPath, [join(app, 'tools/export-closet-pieces.mjs')], { stdio: 'inherit' })
