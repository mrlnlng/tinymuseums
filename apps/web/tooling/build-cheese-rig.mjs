// Builds public/assets/cheese-rig.glb from the artist's Cheese layers (public/assets/cheese-layers/, drawn on
// the rigs' shared 1668 x 2388 canvas): Bruce's skeleton and walk clip, its joints moved to Cheese's own
// shoulders, hips, neck and ears, and one flat quad per layer riding its bone. Layers 1, 7-12 and 19 are
// Cheese's outfit and cap, which are clothes (apps/visitor-defold/tools/export-closet-pieces.mjs), not the body.
// Run: node apps/web/tooling/build-cheese-rig.mjs, then MODELS_ONLY=1 node apps/web/tooling/prepare-models.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { Matrix4, Quaternion, Vector3 } from 'three'

const assets = new URL('../public/assets/', import.meta.url)
const LAYERS = [
  { layer: 3, part: 'leg_L', order: 2 },
  { layer: 2, part: 'leg_R', order: 2.1 },
  { layer: 4, part: 'body', bone: 'hips', order: 3 },
  { layer: 5, part: 'arm_L', order: 3.2 },
  { layer: 6, part: 'arm_R', order: 4 },
  { layer: 13, part: 'head', order: 6 },
  { layer: 15, part: 'ear_L', order: 7 },
  { layer: 14, part: 'ear_R', order: 7.5 },
  { layer: 16, part: 'eye_L', bone: 'head', order: 9 },
  { layer: 17, part: 'eye_R', bone: 'head', order: 10 },
  { layer: 18, part: 'mouth', bone: 'head', order: 11 },
]
// Where each joint turns, in canvas px.
const JOINTS = { arm_L: [640, 1465], arm_R: [1215, 1335], head: [840, 1430], ear_L: [520, 830], ear_R: [1035, 650], leg_L: [715, 1780], leg_R: [1200, 1760] }
const model = ([x, y]) => new Vector3((x - 834) / 1000, (1194 - y) / 1000, 0)

const glb = readFileSync(new URL('bruce-rig.glb', assets))
const jsonLength = glb.readUInt32LE(12)
const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'))
const bin = Buffer.from(glb.subarray(28 + jsonLength, 28 + jsonLength + glb.readUInt32LE(20 + jsonLength)))

const node = (name) => json.nodes.findIndex((n) => n.name === name)
const parent = new Map()
json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)))
const local = (n) => (n.matrix ? new Matrix4().fromArray(n.matrix) : new Matrix4().compose(
  new Vector3(...(n.translation ?? [0, 0, 0])), new Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new Vector3(...(n.scale ?? [1, 1, 1]))))
const world = (i) => (parent.has(i) ? world(parent.get(i)).multiply(local(json.nodes[i])) : local(json.nodes[i]))
const floats = (index) => {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView]
  const size = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]
  if (a.componentType !== 5126 || (v.byteStride && v.byteStride !== size * 4)) throw new Error(`accessor ${index} is not packed floats`)
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  return { get: (k) => bin.readFloatLE(at + k * 4), set: (k, x) => bin.writeFloatLE(x, at + k * 4), count: a.count * size }
}

// Move the joints, parents first (head before its ears), carrying their translation keys along.
const moved = new Set()
for (const name of ['head', 'arm_L', 'arm_R', 'leg_L', 'leg_R', 'ear_L', 'ear_R']) {
  const i = node(name), n = json.nodes[i], was = new Vector3(...(n.translation ?? [0, 0, 0]))
  const now = model(JOINTS[name]).applyMatrix4(world(parent.get(i)).invert())
  now.z = was.z
  const delta = now.clone().sub(was)
  n.translation = now.toArray()
  for (const clip of json.animations) for (const c of clip.channels) {
    if (c.target.node !== i || c.target.path !== 'translation') continue
    const index = clip.samplers[c.sampler].output
    if (moved.has(index)) throw new Error(`${name} shares its translation keys`)
    moved.add(index)
    const keys = floats(index)
    for (let k = 0; k < keys.count; k++) keys.set(k, keys.get(k) + delta.getComponent(k % 3))
  }
}
const skin = json.skins[0], binds = floats(skin.inverseBindMatrices)
skin.joints.forEach((j, k) => world(j).invert().toArray().forEach((x, c) => binds.set(k * 16 + c, x)))

// Bruce's own drawing goes; the accessors the skeleton and the clip use stay.
const drawn = new Set(json.nodes.flatMap((n, i) => (n.mesh === undefined ? [] : [i])))
const kept = json.nodes.flatMap((_, i) => (drawn.has(i) ? [] : [i])), index = new Map(kept.map((old, i) => [old, i]))
json.nodes = kept.map((old) => json.nodes[old])
for (const n of json.nodes) if (n.children) { n.children = n.children.filter((c) => index.has(c)).map((c) => index.get(c)); if (!n.children.length) delete n.children }
json.scenes.forEach((s) => { s.nodes = s.nodes.map((i) => index.get(i)) })
skin.joints = skin.joints.map((i) => index.get(i))
if (skin.skeleton !== undefined) skin.skeleton = index.get(skin.skeleton)
for (const clip of json.animations) for (const c of clip.channels) c.target.node = index.get(c.target.node)
parent.clear()
json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)))
json.nodes.find((n) => n.name === 'BruceRig').name = 'CheeseRig'

const old = { accessors: json.accessors, views: json.bufferViews }
const chunks = []
let length = 0
const append = (bytes) => {
  const pad = (4 - (length % 4)) % 4
  chunks.push(Buffer.alloc(pad), bytes)
  length += pad
  json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length })
  length += bytes.length
  return json.bufferViews.length - 1
}
json.accessors = []
json.bufferViews = []
const copied = new Map()
const copy = (i) => {
  if (!copied.has(i)) {
    const a = old.accessors[i], v = old.views[a.bufferView], at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const size = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]
    const { byteOffset, ...rest } = a
    json.accessors.push({ ...rest, bufferView: append(bin.subarray(at, at + a.count * size * 4)) })
    copied.set(i, json.accessors.length - 1)
  }
  return copied.get(i)
}
skin.inverseBindMatrices = copy(skin.inverseBindMatrices)
for (const clip of json.animations) for (const s of clip.samplers) { s.input = copy(s.input); s.output = copy(s.output) }

json.meshes = []; json.materials = []; json.textures = []; json.images = []
const accessor = (values, type, componentType, extra = {}) => {
  const bytes = Buffer.from((componentType === 5123 ? new Uint16Array(values) : new Float32Array(values)).buffer)
  json.accessors.push({ bufferView: append(bytes), componentType, count: values.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type], type, ...extra })
  return json.accessors.length - 1
}

// The biggest connected shape's box, so a stray brush speck far from the drawing does not widen its quad.
async function shape(file) {
  const { data, info } = await sharp(file, { ignoreIcc: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H } = info, seen = new Uint8Array(W * H)
  let best = null
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || data[s * 4 + 3] < 8) continue
    const b = { n: 0, x0: W, y0: H, x1: 0, y1: 0 }, queue = [s]
    seen[s] = 1
    while (queue.length) {
      const p = queue.pop(), x = p % W, y = (p - x) / W
      b.n++; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = x + dx, v = y + dy, q = v * W + u
        if (u >= 0 && v >= 0 && u < W && v < H && !seen[q] && data[q * 4 + 3] >= 8) { seen[q] = 1; queue.push(q) }
      }
    }
    if (!best || b.n > best.n) best = b
  }
  return { left: best.x0, top: best.y0, width: best.x1 - best.x0 + 1, height: best.y1 - best.y0 + 1 }
}

for (const { layer, part, bone = part, order } of LAYERS) {
  const file = new URL(`cheese-layers/cheese-${layer}.png`, assets).pathname
  const box = await shape(file)
  const png = await sharp(file, { ignoreIcc: true }).extract(box).png({ compressionLevel: 9 }).toBuffer()
  const [x0, y1] = model([box.left, box.top]).toArray(), [x1, y0] = model([box.left + box.width, box.top + box.height]).toArray()
  const attributes = {
    POSITION: accessor([x0, y1, 0, x1, y1, 0, x0, y0, 0, x1, y0, 0], 'VEC3', 5126, { min: [x0, y0, 0], max: [x1, y1, 0] }),
    NORMAL: accessor([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 'VEC3', 5126),
    TEXCOORD_0: accessor([0, 0, 1, 0, 0, 1, 1, 1], 'VEC2', 5126),
  }
  const indices = accessor([0, 2, 1, 1, 2, 3], 'SCALAR', 5123)
  json.images.push({ bufferView: append(png), mimeType: 'image/png', name: `cheese_${part}` })
  json.textures.push({ source: json.images.length - 1, sampler: 0 })
  json.materials.push({ name: `mat_${part}`, alphaMode: 'BLEND', doubleSided: true, emissiveFactor: [1, 1, 1],
    emissiveTexture: { index: json.textures.length - 1 }, extensions: { KHR_materials_specular: { specularFactor: 0 } },
    pbrMetallicRoughness: { baseColorFactor: [0, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.5 } })
  json.meshes.push({ name: `cheese_${part}`, primitives: [{ attributes, indices, material: json.materials.length - 1 }] })
  const b = node(bone)
  json.nodes.push({ name: `cheese_${part}`, mesh: json.meshes.length - 1, matrix: world(b).invert().toArray(), extras: { part, draw_order: order, layer: 'character' } })
  json.nodes[b].children = [...(json.nodes[b].children ?? []), json.nodes.length - 1]
}

const body = Buffer.concat([...chunks, Buffer.alloc((4 - (length % 4)) % 4)])
json.buffers = [{ byteLength: body.length }]
let text = Buffer.from(JSON.stringify(json))
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
const head = Buffer.alloc(20), mid = Buffer.alloc(8)
head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + body.length, 8)
head.writeUInt32LE(text.length, 12); head.write('JSON', 16, 'latin1')
mid.writeUInt32LE(body.length, 0); mid.write('BIN\0', 4, 'latin1')
writeFileSync(new URL('cheese-rig.glb', assets), Buffer.concat([head, text, mid, body]))
console.log(`cheese-rig.glb: ${json.nodes.length} nodes, ${body.length} bytes`)
