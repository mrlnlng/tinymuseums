// Exports the web hall's character rigs (the "dressed" GLBs in the asset manifest, every costume inside)
// to Defold: assets/characters/<kind>/rig.glb, one half-size PNG per material (its painted, emissive
// texture, as rig.ts paintedMaterial draws it), and main/characters/<kind>.model.
// Run from anywhere: node apps/visitor-defold/tools/export-characters.mjs [bunny cat otter bruce]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
// rig.ts SPECS chestBow: a painted piece pinned to a bone, placed in the 1668 x 2388 layer canvas.
const PINS = { bunny: [{ name: 'bowtie', image: 'bowtie', bone: 'chest', x: 809, y: 1146, width: 469, height: 581 }] }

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

// rig.ts render() at rest: the walk clip's first frame, the hips breathing (y x (1 + 0.018 b), x x
// (1 - 0.008 b), b = sin(2 pi t / 2.8)) and the head swaying 1.2 degrees in the picture's plane
// (sin(2 pi t / 2.8 - 0.6), premultiplied about z as rotateInPlane does). Defold cannot drive bones from
// script, so this is baked into an "idle" clip. Returns the new binary chunk; adds to json in place.
const IDLE_SECONDS = 2.8, IDLE_STEPS = 28
function addIdleClip(json, bin) {
  const walk = json.animations.find((a) => a.name === 'walk')
  const floats = (acc) => { const a = json.accessors[acc], v = json.bufferViews[a.bufferView]; return new Float32Array(bin.buffer, bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * WIDTH[a.type]) }
  const first = new Map() // "node/path" -> first keyframe value
  for (const c of walk.channels) {
    const out = floats(walk.samplers[c.sampler].output), n = { translation: 3, rotation: 4, scale: 3 }[c.target.path]
    first.set(`${c.target.node}/${c.target.path}`, Array.from(out.subarray(0, n)))
  }
  const node = (name) => json.nodes.findIndex((n) => n.name === name)
  const hips = node('hips'), head = node('head')
  const restOf = (i, path) => first.get(`${i}/${path}`) ?? json.nodes[i][path] ?? (path === 'rotation' ? [0, 0, 0, 1] : path === 'scale' ? [1, 1, 1] : [0, 0, 0])
  const chunks = [], add = (arr) => { const b = Buffer.from(new Float32Array(arr).buffer); chunks.push(b); return b }
  let offset = bin.length
  const accessor = (values, type, count, extra = {}) => {
    const b = add(values)
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length })
    offset += b.length
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5126, count, type, ...extra })
    return json.accessors.length - 1
  }
  const times = Array.from({ length: IDLE_STEPS + 1 }, (_, k) => (k * IDLE_SECONDS) / IDLE_STEPS)
  const input = accessor(times, 'SCALAR', times.length, { min: [0], max: [IDLE_SECONDS] })
  const idle = { name: 'idle', samplers: [], channels: [] }
  const track = (i, path, valueAt) => {
    const values = times.flatMap((t) => valueAt(t))
    idle.samplers.push({ input, output: accessor(values, path === 'rotation' ? 'VEC4' : 'VEC3', times.length), interpolation: 'LINEAR' })
    idle.channels.push({ sampler: idle.samplers.length - 1, target: { node: i, path } })
  }
  for (const key of first.keys()) {
    const [i, path] = key.split('/'), n = Number(i)
    const rest = restOf(n, path)
    if (n === hips && path === 'scale') {
      track(n, path, (t) => { const b = Math.sin((t * Math.PI * 2) / IDLE_SECONDS); return [rest[0] * (1 - 0.008 * b), rest[1] * (1 + 0.018 * b), rest[2]] })
    } else if (n === head && path === 'rotation') {
      track(n, path, (t) => { const a = (Math.PI / 180) * 1.2 * Math.sin((t * Math.PI * 2) / IDLE_SECONDS - 0.6); return qmul([0, 0, Math.sin(a / 2), Math.cos(a / 2)], rest) })
    } else {
      track(n, path, () => rest)
    }
  }
  if (hips >= 0 && !first.has(`${hips}/scale`)) track(hips, 'scale', (t) => { const r = restOf(hips, 'scale'), b = Math.sin((t * Math.PI * 2) / IDLE_SECONDS); return [r[0] * (1 - 0.008 * b), r[1] * (1 + 0.018 * b), r[2]] })
  json.animations.push(idle)
  const out = Buffer.concat([bin, ...chunks])
  json.buffers[0].byteLength = out.length
  return out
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
  splitSharedViews(out)
  const outBin = addIdleClip(out, Buffer.from(bin))
  writeFileSync(join(dir, 'rig.glb'), serialize(out, outBin))
  // Bob refuses a skinned material on a mesh without joints; rigid parts ride their bones.
  const skinned = new Set(j.meshes.flatMap((m) => m.primitives.filter((p) => p.attributes.JOINTS_0 !== undefined).map((p) => p.material)))
  let model = `mesh: "/assets/characters/${kind}/rig.glb"\nskeleton: "/assets/characters/${kind}/rig.glb"\nanimations: "/assets/characters/${kind}/rig.glb"\ndefault_animation: "walk"\nname: "{{NAME}}"\n`
  let bytes = 0
  for (const [i, m] of j.materials.entries()) {
    const t = j.textures[(m.emissiveTexture ?? m.pbrMetallicRoughness.baseColorTexture).index]
    const v = j.bufferViews[j.images[t.source].bufferView]
    const png = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    const meta = await sharp(png).metadata()
    const out = await sharp(png).resize(Math.max(1, Math.round(meta.width * SCALE))).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
    writeFileSync(join(dir, `${m.name}.png`), out)
    bytes += out.length
    model += `materials {\n  name: "${m.name}"\n  material: "/main/materials/painted_${skinned.has(i) ? 'model_skinned' : 'model'}.material"\n  textures {\n    sampler: "tex0"\n    texture: "/assets/characters/${kind}/${m.name}.png"\n  }\n}\n`
  }
  writeFileSync(join(app, `main/characters/${kind}.model`), model)
  // World rest transform of every node (column-major 4x4), to pin pieces to bones as rig.ts does with
  // its inverse rest matrix.
  const parent = new Map()
  j.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)))
  const world = (i) => {
    const n = j.nodes[i]
    const m = n.matrix ?? trs(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1])
    return parent.has(i) ? mul(world(parent.get(i)), m) : m
  }
  const quat = (i) => {
    let q = [0, 0, 0, 1]
    for (let n = i; n !== undefined; n = parent.get(n)) q = qmul(j.nodes[n].rotation ?? [0, 0, 0, 1], q)
    return q
  }
  const pins = []
  for (const pin of PINS[kind] ?? []) {
    const bone = j.nodes.findIndex((n) => n.name === pin.bone)
    const w = world(bone)
    const [x, y, z] = apply(invert(w), [(pin.x + pin.width / 2 - 834) / 1000, (1194 - (pin.y + pin.height / 2)) / 1000, 0])
    const sx = Math.hypot(w[0], w[1], w[2]), sy = Math.hypot(w[4], w[5], w[6])
    const q = quat(bone)
    pins.push({ ...pin, lx: x, ly: y, lz: z, q: [-q[0], -q[1], -q[2], q[3]], w: pin.width / 1000 / sx, h: pin.height / 1000 / sy })
  }
  // The chest bow is a separate image on the web (models.bunnyRigBow), pinned to the chest bone.
  const atlas = ['shadow']
  const bowKey = `${kind}RigBow`
  if (manifest.models[bowKey]) {
    const bow = readFileSync(join(repo, 'apps/web/public/immutable', manifest.models[bowKey].src))
    const meta = await sharp(bow).metadata()
    writeFileSync(join(dir, 'bowtie.png'), await sharp(bow).resize(Math.round(meta.width * SCALE)).png({ compressionLevel: 9 }).toBuffer())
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
  writeFileSync(join(app, `main/characters/${kind}.atlas`), atlas.map((n) => `images {\n  image: "/assets/characters/${kind}/${n}.png"\n}\n`).join(''))
  // Costume parts, for lua/rig.lua: node name, costume id, part (bow or body) and what it hides.
  const parts = j.nodes.filter((n) => n.mesh !== undefined && n.extras?.costume).map((n) => ({ node: n.name, costume: n.extras.costume, part: n.extras.part ?? 'body', hides: n.extras.hides ?? '' }))
  writeFileSync(join(app, `main/characters/${kind}_rig.lua`), `-- Generated by tools/export-characters.mjs from ${manifest.models[`${kind}Rig`].src}.\nreturn {\n  parts = {\n${parts.map((p) => `    { node = ${JSON.stringify(p.node)}, costume = ${JSON.stringify(p.costume)}, part = ${JSON.stringify(p.part)}, hides = ${JSON.stringify(p.hides)} },`).join('\n')}\n  },\n  pins = {\n${pins.map((p) => `    { name = ${JSON.stringify(p.name)}, image = ${JSON.stringify(p.image)}, bone = ${JSON.stringify(p.bone)}, x = ${p.lx}, y = ${p.ly}, z = ${p.lz}, q = { ${p.q.join(', ')} }, w = ${p.w}, h = ${p.h} },`).join('\n')}\n  },\n}\n`)
  console.log(`${kind}: ${j.materials.length} materials (${skinned.size} skinned), ${(bytes / 1e6).toFixed(2)} MB of textures, ${parts.length} costume parts`)
}
