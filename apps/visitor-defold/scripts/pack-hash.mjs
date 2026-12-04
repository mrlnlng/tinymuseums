// Shared by scripts/liveupdate-manifest.mjs and scripts/lab-pack.mjs: the build-side twin of Defold's
// 64-bit hash() (dmHashBuffer64, MurmurHash2A, endian neutral) over a pack with NUL bytes replaced by
// 0x01, plus the manifest entry shape. The client (main/pack_driver.lua) does the same substitution
// because hash() takes a C string and stops at the first NUL.
const MASK = (1n << 64n) - 1n
const M = 0xc6a4a7935bd1e995n
const R = 47n

const mmix = (h, k) => {
  k = (k * M) & MASK
  k ^= k >> R
  k = (k * M) & MASK
  h = (h * M) & MASK
  h ^= k
  return h & MASK
}

export function hash64(buf) {
  const len = buf.length
  let h = 0n
  let i = 0
  while (i + 8 <= len) {
    let k = 0n
    for (let j = 0; j < 8; j++) k |= BigInt(buf[i + j]) << BigInt(8 * j)
    h = mmix(h, k)
    i += 8
  }
  let t = 0n
  for (let j = 0; i + j < len; j++) t |= BigInt(buf[i + j]) << BigInt(8 * j)
  h = mmix(h, t)
  h = mmix(h, BigInt(len))
  h ^= h >> R
  h = (h * M) & MASK
  h ^= h >> R
  return h & MASK
}

export function digestOf(bytes) {
  const nul1 = Buffer.from(bytes)
  for (let i = 0; i < nul1.length; i++) if (nul1[i] === 0) nul1[i] = 1
  return `murmur2a64-nul1:${hash64(nul1).toString(16).padStart(16, '0')}`
}

export function packEntry(name, bytes) {
  return {
    file: `packs/${name}.zip`,
    bytes: bytes.length,
    digest: digestOf(bytes),
  }
}
