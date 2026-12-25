// Puts a web bundle's archive in one fixed order. Bob writes it from several threads, so two builds of the same
// sources hold the same resources in different places, and no piece of one build could be reused in the next.
//
// The code and the small descriptions come first, as they change with every release; then the pictures, sounds and
// shapes, by path. Only places move: every resource's bytes, digest and flags stay, and the index's own checksum
// is written again (MD5 of all after its header, as Bob writes it).
//
// Usage: node scripts/order-archive.mjs <bundle-dir> <game.graph.json>
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readArchive, readIndex } from './base-archive.mjs'

const HEADER = 48, CHECKSUM = 32
const PIECE = 2 * 1024 * 1024 // Bob's own, for hosts that take the bundle as it is
const HEAVY = /\.(texturec|oggc|wavc|opusc|meshsetc|skeletonc|animationsetc|glyph_bankc)$/

const sum = (index) => createHash('md5').update(index.subarray(HEADER)).digest()

/** { index, data } in the fixed order; `paths` names a resource by its digest. */
export function ordered(index, data, paths) {
  if (!sum(index).equals(index.subarray(CHECKSUM, HEADER))) throw new Error('the archive index does not match its checksum')
  // One without a path (a custom resource) is a file of ours as it is: mostly pictures.
  const key = (r) => { const path = paths.get(r.digest); return `${!path || HEAVY.test(path) ? 1 : 0} ${path ?? ''} ${r.digest}` }
  const resources = readIndex(index).map((r, i) => ({ ...r, i, key: key(r) })).sort((a, b) => (a.key < b.key ? -1 : 1))
  const next = Buffer.from(index), parts = []
  const entries = index.readUInt32BE(20)
  let at = 0
  for (const r of resources) {
    const pad = -at & 3 // entries start on 4 bytes
    parts.push(Buffer.alloc(pad), data.subarray(r.offset, r.offset + r.bytes))
    at += pad
    next.writeUInt32BE(at, entries + r.i * 16 + 4)
    at += r.bytes
  }
  sum(next).copy(next, CHECKSUM)
  return { index: next, data: Buffer.concat(parts) }
}

if (process.argv[1]?.endsWith('order-archive.mjs')) {
  const [bundle, graphPath] = process.argv.slice(2)
  if (!bundle || !graphPath) throw new Error('Usage: order-archive.mjs <bundle-dir> <game.graph.json>')
  const folder = join(bundle, 'archive'), listPath = join(folder, 'archive_files.json')
  const archive = readArchive(bundle)
  const paths = new Map()
  for (const node of JSON.parse(readFileSync(graphPath, 'utf8'))) {
    if (node.hexDigest && (!paths.has(node.hexDigest) || node.path < paths.get(node.hexDigest))) paths.set(node.hexDigest, node.path)
  }
  const next = ordered(archive['game.arci'], archive['game.arcd'], paths)
  const list = JSON.parse(readFileSync(listPath, 'utf8'))
  for (const [name, data] of [['game.arci', next.index], ['game.arcd', next.data]]) {
    const file = list.content.find((f) => f.name === name)
    for (const piece of file.pieces) rmSync(join(folder, piece.name))
    file.size = data.length
    file.pieces = []
    for (let offset = 0; offset < data.length; offset += PIECE) {
      const piece = name.replace('.', `${file.pieces.length}.`)
      writeFileSync(join(folder, piece), data.subarray(offset, offset + PIECE))
      file.pieces.push({ name: piece, offset })
    }
  }
  writeFileSync(listPath, JSON.stringify(list))
  console.log(`archive in order: ${paths.size} named resources, ${next.data.length} bytes`)
}
