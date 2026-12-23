// Checks the exported rig GLBs' depth contract (tools/export-characters.mjs): every painted mesh's node
// world z is Z_PER_ORDER x its web draw order, every POSITION vertex lies at z = 0, and the under-top
// copies sit between DRESS_UNDER_TOP and the cardigan. Run from apps/visitor-defold:
//   node test/rig_depth.mjs
import { readFileSync } from 'node:fs'

const Z_PER_ORDER = 0.001
const DRESS_UNDER_TOP = 3.4
const LOWEST_TOP = 3.5
const trs = ([tx, ty, tz] = [0, 0, 0], [x, y, z, w] = [0, 0, 0, 1], [sx, sy, sz] = [1, 1, 1]) => [
  (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
  2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
  2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
  tx, ty, tz, 1,
]
const mul = (a, b) => Array.from({ length: 16 }, (_, k) => { const c = k >> 2, r = k & 3; let v = 0; for (let i = 0; i < 4; i++) v += a[i * 4 + r] * b[c * 4 + i]; return v })
const localOf = (n) => n.matrix ?? trs(n.translation, n.rotation, n.scale)

let checks = 0
const fail = (message) => { throw new Error(message) }
const near = (a, b, message) => { checks++; if (Math.abs(a - b) > 1e-6) fail(`${message}: expected ${b}, got ${a}`) }

for (const kind of ['bunny', 'cat', 'otter', 'bruce', 'cheese']) {
  const glb = readFileSync(`assets/characters/${kind}/rig.glb`)
  const len = glb.readUInt32LE(12)
  const json = JSON.parse(glb.subarray(20, 20 + len).toString())
  const bin = glb.subarray(28 + len)
  const parent = new Map()
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)))
  const world = (i) => (parent.has(i) ? mul(world(parent.get(i)), localOf(json.nodes[i])) : localOf(json.nodes[i]))
  for (const [i, node] of json.nodes.entries()) {
    if (node.mesh === undefined) continue
    const order = Number(node.extras?.draw_order ?? 0)
    near(world(i)[14], Z_PER_ORDER * order, `${kind} ${node.name} node z`)
    if (node.extras?.under_of) {
      checks++
      if (!(node.extras.draw_order >= DRESS_UNDER_TOP && node.extras.draw_order < LOWEST_TOP)) fail(`${kind} ${node.name} under order ${node.extras.draw_order}`)
    }
    for (const primitive of json.meshes[node.mesh].primitives) {
      const accessor = json.accessors[primitive.attributes.POSITION]
      const view = json.bufferViews[accessor.bufferView]
      for (let k = 0; k < accessor.count; k++) {
        const z = bin.readFloatLE((view.byteOffset ?? 0) + (accessor.byteOffset ?? 0) + k * (view.byteStride ?? 12) + 8)
        checks++
        if (z !== 0) fail(`${kind} ${node.name} vertex ${k} z ${z}`)
      }
      checks++
      if (accessor.min[2] !== 0 || accessor.max[2] !== 0) fail(`${kind} ${node.name} POSITION bounds keep z`)
    }
  }
}
console.log(`rig depth: ${checks} checks passed`)
