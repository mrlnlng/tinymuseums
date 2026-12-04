// Splits Bob's one live-update zip into the web build's packs (Line A / scripts/pack-shape.mjs).
//
// Bob names zip entries by resource digest, not by path, so the graph is the source of truth: each
// excluded collection root is walked through game.graph.json and every node marked isInMainBundle:false
// belongs to that pack. The zip entries are copied verbatim (compressed bytes and local headers are not
// decoded), and a new central directory is written for each pack, so the result is a normal zip.
//
// Usage: node scripts/split-liveupdate-pack.mjs <bob.zip> <game.graph.json> <out-dir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { PACK_ORDER, PACK_ROOTS } from './pack-shape.mjs'

const [zipPath, graphPath, outDir] = process.argv.slice(2)
if (!zipPath || !graphPath || !outDir) {
  console.error('usage: split-liveupdate-pack.mjs <bob.zip> <game.graph.json> <out-dir>')
  process.exit(2)
}

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

function parseZip(buf) {
  let eocd = -1
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 0xffff; i--) {
    if (buf.readUInt32LE(i) === EOCD) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a zip: no end-of-central-directory')
  const count = buf.readUInt16LE(eocd + 10)
  const cdSize = buf.readUInt32LE(eocd + 12)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  const commentLen = buf.readUInt16LE(eocd + 20)
  const comment = buf.subarray(eocd + 22, eocd + 22 + commentLen)
  if (count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) throw new Error('zip64 is not supported by this splitter')
  const entries = []
  let p = cdOffset
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== CENTRAL) throw new Error('bad central directory header at ' + p)
    const flags = buf.readUInt16LE(p + 8)
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const compSize = buf.readUInt32LE(p + 20)
    const uncompSize = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const cmtLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    if (compSize === 0xffffffff || buf.readUInt32LE(p + 24) === 0xffffffff) throw new Error('zip64 entry: ' + name)
    if (buf.readUInt32LE(localOffset) !== LOCAL) throw new Error('bad local header for ' + name)
    const lNameLen = buf.readUInt16LE(localOffset + 26)
    const lExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    entries.push({
      name, flags, method, crc, compSize, uncompSize,
      central: Buffer.from(buf.subarray(p, p + 46 + nameLen + extraLen + cmtLen)),
      local: Buffer.from(buf.subarray(localOffset, dataStart)),
      data: buf.subarray(dataStart, dataStart + compSize),
    })
    p += 46 + nameLen + extraLen + cmtLen
  }
  return { entries, comment }
}

function writeZip(entries, comment) {
  const locals = []
  let offset = 0
  for (const e of entries) {
    e.newOffset = offset
    const local = Buffer.from(e.local)
    if (local.length < 30 || local.readUInt32LE(0) !== LOCAL) throw new Error('bad local header copy')
    // Bob streams entries (general-purpose bit 3, zero sizes in the local header, a 16-byte data
    // descriptor after the data). Write a plain local header instead: the central directory has the
    // real CRC and sizes, and the data bytes are copied verbatim.
    local.writeUInt16LE(e.flags & ~0x8, 6)
    local.writeUInt32LE(e.crc, 14)
    local.writeUInt32LE(e.compSize, 18)
    local.writeUInt32LE(e.uncompSize, 22)
    locals.push(local, e.data)
    offset += local.length + e.data.length
  }
  const cdParts = entries.map((e) => {
    const cd = Buffer.from(e.central)
    cd.writeUInt16LE(e.flags & ~0x8, 8)
    cd.writeUInt32LE(e.newOffset, 42)
    return cd
  })
  const cdSize = cdParts.reduce((n, b) => n + b.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(EOCD, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdSize, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(comment.length, 20)
  return Buffer.concat([...locals, ...cdParts, eocd, comment])
}

const graph = JSON.parse(readFileSync(graphPath, 'utf8'))
const byPath = new Map(graph.map((n) => [n.path, n]))

// The pack each deferred node belongs to, by walking only deferred nodes from each pack root.
const owner = new Map()
function claim(root, pack) {
  const node = byPath.get(root)
  if (!node) throw new Error(`graph has no ${root}`)
  if (node.isInMainBundle !== false) throw new Error(`${root} is not an excluded collection`)
  const stack = [node]
  while (stack.length) {
    const n = stack.pop()
    if (n.isInMainBundle !== false) continue // a base resource is not part of the pack
    const seen = owner.get(n.path)
    if (seen && seen !== pack) {
      throw new Error(`shared deferred resource ${n.path} is needed by packs ${seen} and ${pack}; reference it from a base logic collection`)
    }
    if (seen) continue
    owner.set(n.path, pack)
    for (const child of n.children ?? []) {
      const c = byPath.get(child)
      if (c) stack.push(c)
    }
  }
}
for (const pack of PACK_ORDER) {
  for (const root of PACK_ROOTS[pack] ?? []) claim(root, pack)
}

for (const n of graph) {
  if (n.isInMainBundle === false && !owner.has(n.path)) {
    throw new Error(`deferred resource ${n.path} belongs to no pack root; add it to a base logic collection or a PACK_ROOTS entry`)
  }
}

const zip = parseZip(readFileSync(zipPath))
const byHash = new Map()
for (const e of zip.entries) byHash.set(e.name, e)
// The engine reads this archive manifest from inside the zip to mount it. Every pack needs its own
// copy; it names the split's resources, and a pack's own entries are the ones that exist in it.
const archiveManifest = byHash.get('liveupdate.game.dmanifest')
if (!archiveManifest) throw new Error('bob zip has no liveupdate.game.dmanifest')
const buckets = Object.fromEntries(PACK_ORDER.map((p) => [p, []]))
const used = new Set()
for (const [path, pack] of owner) {
  const digest = byPath.get(path)?.hexDigest
  if (!digest) throw new Error(`deferred node ${path} has no digest`)
  const e = byHash.get(digest)
  if (!e) throw new Error(`zip has no entry ${digest} for ${path}`)
  if (used.has(digest)) throw new Error(`zip entry ${digest} assigned twice (${path})`)
  used.add(digest)
  buckets[pack].push(e)
}
// Bob writes its own copy of the liveupdate manifest; the client reads packs/manifest.json instead.
for (const e of zip.entries) {
  if (used.has(e.name)) continue
  if (e.name === 'liveupdate.game.dmanifest') continue
  throw new Error(`zip entry ${e.name} is not reachable from any pack root (${e.compSize} bytes)`)
}

mkdirSync(outDir, { recursive: true })
for (const pack of PACK_ORDER) {
  const entries = buckets[pack]
  if (!entries.length) throw new Error(`pack ${pack} has no entries`)
  entries.push(archiveManifest)
  entries.sort((a, b) => a.name.localeCompare(b.name))
  const out = join(outDir, `${pack}.zip`)
  writeFileSync(out, writeZip(entries, zip.comment))
  const bytes = entries.reduce((n, e) => n + e.compSize, 0)
  console.log(`${pack}.zip: ${entries.length} entries, ${bytes} compressed resource bytes`)
}
