import { readFileSync, writeFileSync } from 'node:fs'

export function readGlb(file) {
  const glb = readFileSync(file)
  const binHeader = 20 + glb.readUInt32LE(12)
  return {
    json: JSON.parse(glb.subarray(20, binHeader).toString()),
    bin: glb.subarray(binHeader + 8, binHeader + 8 + glb.readUInt32LE(binHeader)),
  }
}

function pad(chunk, fill) {
  return Buffer.concat([chunk, Buffer.alloc((4 - chunk.length % 4) % 4, fill)])
}

export function writeGlb(file, json, bin) {
  const text = pad(Buffer.from(JSON.stringify(json)), 0x20)
  const data = pad(bin, 0)
  const head = Buffer.alloc(20), binHead = Buffer.alloc(8)
  head.write('glTF', 0, 'latin1')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + text.length + data.length, 8)
  head.writeUInt32LE(text.length, 12)
  head.write('JSON', 16, 'latin1')
  binHead.writeUInt32LE(data.length, 0)
  binHead.write('BIN\0', 4, 'latin1')
  writeFileSync(file, Buffer.concat([head, text, binHead, data]))
}

export const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

// Column-major 4x4 matrices, as glTF stores them.
export function trs([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]
}
export const mul = (a, b) => Array.from({ length: 16 }, (_, k) => { const c = k >> 2, r = k & 3; let v = 0; for (let i = 0; i < 4; i++) v += a[i * 4 + r] * b[c * 4 + i]; return v })
export const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
export const qmul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
// General 4x4 inverse (cofactors).
export function invert(m) {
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

export const parents = (json) => {
  const p = new Map()
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => p.set(c, i)))
  return p
}
const localOf = (n) => n.matrix ?? trs(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1])
// World rest transform of a node (column-major 4x4).
export const worldOf = (json, i, parent = parents(json)) => (parent.has(i) ? mul(worldOf(json, parent.get(i), parent), localOf(json.nodes[i])) : localOf(json.nodes[i]))
export function floatsOf(json, bin, accessor) {
  const a = json.accessors[accessor], view = json.bufferViews[a.bufferView]
  const offset = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
  return new Float32Array(bin.buffer, offset, a.count * WIDTH[a.type])
}
