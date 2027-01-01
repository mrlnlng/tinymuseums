// Splits Bob's one live-update zip into the web build's packs (Line A / scripts/pack-shape.mjs).
//
// Bob names zip entries by resource digest, not by path, so the graph is the source of truth: each
// excluded collection root is walked through game.graph.json and every node marked isInMainBundle:false
// belongs to that pack. The zip entries are copied verbatim (compressed bytes and local headers are not
// decoded), and a new central directory is written for each pack, so the result is a normal zip.
//
// The characters are packs too, one for each body but the default bunny's and one for each costume on each body, in
// <out-dir>/characters, with a list for each character beside it (characters-<kind>.json, lua/character_packs.lua).
//
// Usage: node scripts/split-liveupdate-pack.mjs <bob.zip> <game.graph.json> <out-dir> <engine-version> [<pack>,<pack>]
// With packs named (the build a game's link opens) only those are made, and what two of them use is in both: that page
// opens one of them.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { digestOf } from './pack-hash.mjs'
import { join } from 'node:path'
import { PACK_ORDER, PACK_ROOTS } from './pack-shape.mjs'

const [zipPath, graphPath, outDir, engine, named] = process.argv.slice(2)
const order = named?.split(',') ?? PACK_ORDER
if (!zipPath || !graphPath || !outDir || !engine) {
  console.error('usage: split-liveupdate-pack.mjs <bob.zip> <game.graph.json> <out-dir> <engine-version>')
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
const owner = new Map() // path -> its packs
function claim(root, pack) {
  const node = byPath.get(root)
  if (!node) throw new Error(`graph has no ${root}`)
  if (node.isInMainBundle !== false) throw new Error(`${root} is not an excluded collection`)
  const stack = [node]
  while (stack.length) {
    const n = stack.pop()
    if (n.isInMainBundle !== false) continue // a base resource is not part of the pack
    const seen = owner.get(n.path)
    if (seen && !seen.includes(pack) && !named) {
      throw new Error(`shared deferred resource ${n.path} is needed by packs ${seen} and ${pack}; reference it from a base logic collection`)
    }
    if (seen?.includes(pack)) continue
    owner.set(n.path, [...(seen ?? []), pack])
    for (const child of n.children ?? []) {
      const c = byPath.get(child)
      if (c) stack.push(c)
    }
  }
}
for (const pack of order) {
  for (const root of PACK_ROOTS[pack] ?? []) claim(root, pack)
}

// The deferred resources under `path`, itself included.
function under(path) {
  const found = new Set(), stack = [path]
  while (stack.length) {
    const n = byPath.get(stack.pop())
    if (!n || n.isInMainBundle !== false || found.has(n.path)) continue
    found.add(n.path)
    stack.push(...(n.children ?? []))
  }
  return found
}
const characters = new Map() // pack -> its resources
for (const root of under('/main/characters/wardrobe.collectionc')) {
  const name = root.match(/^\/main\/characters\/(?:wear\/([\w-]+)|(\w+)_rig|(otter)_(angler))\.collectionc$/)
  if (name) characters.set(name[1] ?? name[2] ?? `${name[3]}-${name[4]}`, under(root))
}
if (characters.size < 100) throw new Error(`only ${characters.size} character packs`)
const worn = new Set()
for (const [name, found] of characters) {
  const body = name.includes('-') && characters.get(name.split('-')[0])
  for (const path of found) {
    if (body && body.has(path)) { found.delete(path); continue } // a costume is only ever put on its own body
    if (owner.has(path) && !named) throw new Error(`${path} is in the ${owner.get(path)} pack and in the character ${name}`)
    worn.add(path)
  }
}
// What only lists them (the proxy's collection and its factories): nothing loads that.
const listing = new Set([...under('/main/characters/wardrobe.collectionc')].filter((path) => !worn.has(path)))
for (const path of listing) if (!/\.(collectionc|goc|collectionfactoryc)$/.test(path)) throw new Error(`${path} is in no character pack`)

for (const n of graph) {
  if (n.isInMainBundle === false && !owner.has(n.path) && !worn.has(n.path) && !listing.has(n.path)) {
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
const buckets = Object.fromEntries(order.map((p) => [p, []]))
const used = new Set()
for (const [path, packs] of owner) {
  const digest = byPath.get(path)?.hexDigest
  if (!digest) throw new Error(`deferred node ${path} has no digest`)
  const e = byHash.get(digest)
  if (!e) throw new Error(`zip has no entry ${digest} for ${path}`)
  if (used.has(digest)) throw new Error(`zip entry ${digest} assigned twice (${path})`)
  used.add(digest)
  for (const pack of packs) buckets[pack].push(e)
}
const wornEntries = new Map([...characters].map(([name, paths]) => {
  const digests = [...new Set([...paths].map((path) => byPath.get(path).hexDigest))].sort()
  return [name, digests.map((digest) => {
    if (!byHash.has(digest)) throw new Error(`zip has no entry ${digest} for the character ${name}`)
    used.add(digest)
    return byHash.get(digest)
  })]
}))
for (const path of listing) used.add(byPath.get(path).hexDigest)
// Bob writes its own copy of the liveupdate manifest; the client reads packs/manifest.json instead.
for (const e of zip.entries) {
  if (used.has(e.name)) continue
  if (e.name === 'liveupdate.game.dmanifest') continue
  throw new Error(`zip entry ${e.name} is not reachable from any pack root (${e.compSize} bytes)`)
}

mkdirSync(outDir, { recursive: true })
for (const pack of order) {
  const entries = buckets[pack]
  if (!entries.length) throw new Error(`pack ${pack} has no entries`)
  entries.push(archiveManifest)
  entries.sort((a, b) => a.name.localeCompare(b.name))
  const out = join(outDir, `${pack}.zip`)
  writeFileSync(out, writeZip(entries, zip.comment))
  const bytes = entries.reduce((n, e) => n + e.compSize, 0)
  console.log(`${pack}.zip: ${entries.length} entries, ${bytes} compressed resource bytes`)
}

mkdirSync(join(outDir, 'characters'), { recursive: true })
const lists = {}
let largest = 0
for (const [name, entries] of [...wornEntries].sort(([a], [b]) => (a < b ? -1 : 1))) {
  // Bob's list first: it is the same in every one of these, so it is one download for all of them.
  const zipped = writeZip([archiveManifest, ...entries], zip.comment)
  writeFileSync(join(outDir, 'characters', `${name}.zip`), zipped)
  const list = (lists[name.split('-')[0]] ??= { format: 1, engine, packs: {} })
  list.packs[name] = { file: `packs/characters/${name}.zip`, bytes: zipped.length, digest: digestOf(zipped) }
  largest = Math.max(largest, zipped.length)
}
for (const [kind, list] of Object.entries(lists)) writeFileSync(join(outDir, `characters-${kind}.json`), JSON.stringify(list) + '\n')
console.log(`characters: ${wornEntries.size} packs, the largest ${largest} bytes`)
