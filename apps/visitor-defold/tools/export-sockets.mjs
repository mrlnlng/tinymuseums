// Writes lua/hall_sockets.lua: where things held by the character sit on its bones (config.ts
// matcha.held.rig, helm.worn.rig), as rig.ts projectAttachment places them: the anchor and a point one
// width to its right, both in the bone's rest frame, so the game can carry them with the bone
// (go.get_world_transform(bone) * point). Reads the dressed rig GLBs named in the asset manifest.
// tall (optional) stretches the drawing's height against its width; hides (optional) is the character's own
// ornament that comes off while the thing is worn.
// Run from anywhere: node apps/visitor-defold/tools/export-sockets.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const manifest = JSON.parse(readFileSync(join(repo, 'apps/web/src/generated/asset-manifest.json'), 'utf8'))

// apps/web/src/features/hall/scene/config.ts (matcha.held.rig, helm.worn.rig)
const SOCKETS = {
  matcha: {
    bunny: { bone: 'arm_R', x: 1400, y: 1400, width: 360, rotation: 14 },
    cat: { bone: 'arm_R', x: 1430, y: 1250, width: 330, rotation: 14 },
    otter: { bone: 'arm_R', x: 1420, y: 1370, width: 330, rotation: 14 },
    bruce: { bone: 'arm_R', x: 1430, y: 1500, width: 330, rotation: 14 },
    cheese: { bone: 'arm_R', x: 1470, y: 1590, width: 330, rotation: 14 },
  },
  helm: {
    bunny: { bone: 'head', x: 620, y: 591, width: 1444, rotation: -1.9 },
    cat: { bone: 'head', x: 624, y: 606, width: 1377, rotation: -3.3 },
    otter: { bone: 'head', x: 557, y: 677, width: 1487, rotation: 5.8, hides: 'otter_star' },
    bruce: { bone: 'head', x: 811, y: 626, width: 1464, rotation: -12.6 },
    cheese: { bone: 'head', x: 663, y: 589, width: 1701, rotation: -9.2, tall: 0.9128 },
  },
  // The booth's props (tools/export-booth.mjs), where the owner fitted them on each character.
  santa: {
    bunny: { bone: 'head', x: 466.2, y: 614.7, width: 1364, rotation: 0 },
    cat: { bone: 'head', x: 471.7, y: 546.9, width: 1663, rotation: 9.6 },
    otter: { bone: 'head', x: 426.9, y: 611.7, width: 1439, rotation: 4 },
    bruce: { bone: 'head', x: 602.5, y: 587.2, width: 1607, rotation: 22 },
    cheese: { bone: 'head', x: 570.7, y: 586.9, width: 1492, rotation: 14 },
  },
  party: {
    bunny: { bone: 'head', x: 598.7, y: 463.8, width: 582, rotation: 0 },
    cat: { bone: 'head', x: 640, y: 420, width: 520, rotation: 6 },
    otter: { bone: 'head', x: 600, y: 440, width: 510, rotation: 4 },
    bruce: { bone: 'head', x: 939.1, y: 537.5, width: 530, rotation: 27 },
    cheese: { bone: 'head', x: 788.9, y: 476.3, width: 540, rotation: 20 },
  },
  glasses: {
    bunny: { bone: 'head', x: 975.7, y: 938.3, width: 872, rotation: 0 },
    cat: { bone: 'head', x: 854.7, y: 1012.4, width: 1010, rotation: -2 },
    otter: { bone: 'head', x: 809.4, y: 994.8, width: 960, rotation: -3 },
    bruce: { bone: 'head', x: 1052, y: 999.6, width: 850, rotation: 22 },
    cheese: { bone: 'head', x: 846.2, y: 1048, width: 1080, rotation: 15 },
  },
  bow: {
    bunny: { bone: 'chest', x: 973, y: 1456, width: 614, rotation: 0 },
    cat: { bone: 'chest', x: 980.1, y: 1463.8, width: 614, rotation: 2 },
    otter: { bone: 'chest', x: 927.8, y: 1490.6, width: 600, rotation: 3 },
    bruce: { bone: 'chest', x: 938.4, y: 1463.1, width: 600, rotation: 22 },
    cheese: { bone: 'chest', x: 943.8, y: 1540.7, width: 614, rotation: 14 },
  },
  moustache: {
    bunny: { bone: 'head', x: 1045.8, y: 1097, width: 575, rotation: 0 },
    cat: { bone: 'head', x: 927, y: 1178.2, width: 540, rotation: 2 },
    otter: { bone: 'head', x: 909.3, y: 1200.2, width: 520, rotation: 2 },
    bruce: { bone: 'head', x: 1062.2, y: 1176.7, width: 520, rotation: 27 },
    cheese: { bone: 'head', x: 856.4, y: 1218.1, width: 560, rotation: 18 },
  },
}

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
const parents = (json) => { const p = new Map(); json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => p.set(c, i))); return p }
const localOf = (n) => n.matrix ?? trs(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1])
const worldOf = (json, i, parent) => (parent.has(i) ? mul(worldOf(json, parent.get(i), parent), localOf(json.nodes[i])) : localOf(json.nodes[i]))
// rig.ts canvasToModel
const canvas = (x, y) => [(x - 834) / 1000, (1194 - y) / 1000, 0]
const round = (v) => Number(v.toFixed(6))

const out = {}
for (const kind of ['bunny', 'cat', 'otter', 'bruce', 'cheese']) {
  const glb = readFileSync(join(repo, 'apps/web/public/immutable', manifest.models[`${kind}Rig`].src))
  const len = glb.readUInt32LE(12)
  const j = JSON.parse(glb.subarray(20, 20 + len).toString())
  const parent = parents(j)
  out[kind] = {}
  for (const [what, byKind] of Object.entries(SOCKETS)) {
    const a = byKind[kind]
    const bone = j.nodes.findIndex((n) => n.name === a.bone)
    if (bone < 0) throw new Error(`${kind} has no bone ${a.bone}`)
    const back = invert(worldOf(j, bone, parent))
    out[kind][what] = { bone: a.bone, rotation: a.rotation, tall: a.tall, hides: a.hides, at: apply(back, canvas(a.x, a.y)).map(round), right: apply(back, canvas(a.x + a.width, a.y)).map(round) }
  }
}
const lua = (s) => `{ bone = "${s.bone}", rotation = ${s.rotation},${s.tall ? ` tall = ${s.tall},` : ''}${s.hides ? ` hides = "${s.hides}",` : ''} at = { ${s.at.join(', ')} }, right = { ${s.right.join(', ')} } }`
writeFileSync(join(app, 'lua/hall_sockets.lua'), `-- Generated by tools/export-sockets.mjs from config.ts matcha.held.rig and helm.worn.rig: each held
-- thing's anchor and a point one width to its right, in its bone's rest frame (rig.ts projectAttachment).
return {
${Object.entries(out).map(([kind, s]) => `  ${kind} = {\n${Object.entries(s).map(([w, v]) => `    ${w} = ${lua(v)},`).join('\n')}\n  },`).join('\n')}
}
`)
console.log('wrote lua/hall_sockets.lua')
