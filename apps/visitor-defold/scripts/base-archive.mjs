// What the first download of a web build carries, by name and compressed size.
//
// Bob's game.arci lists every resource in the archive (offset, size, compressed size) by content digest, and
// game.graph.json names the resource each digest is. Read together they say what a visitor downloads before
// the game can start, which a lazily loaded proxy does not: its art stays in the archive unless it is excluded.
//
// --check fails the build when art that belongs to a pack is back in the first download, or it outgrows its budget.
//
// Usage: node scripts/base-archive.mjs <bundle-dir> <game.graph.json> [--top N] [--json] [--check]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Folders whose pictures only a pack may carry. */
const PACKED_ART = [/^\/main\/(odyssey|bakery|landing)\/.*\.texturec$/, /^\/main\/room\/decor\.texturec$/,
  /^\/main\/characters\/wear\//, /^\/(assets|main)\/characters\/(cat|otter|bruce|cheese)[/._].*(texturec|meshsetc|animationsetc)$/]
/** The first download's ceiling in bytes. Raise it on purpose, not by accident. */
export const BUDGET = process.env.GAME_LINK ? 11_000_000 : 39_000_000 // GAME_LINK: the small build (scripts/build.sh)

const PLAIN = 0xffffffff // compressed size of an entry stored as it is

/** game.arci: a big-endian header, the digests, then one entry (flags, offset, size, compressed size) for each. */
export function readIndex(index) {
  if (index.readUInt32BE(0) !== 6) throw new Error(`archive index version ${index.readUInt32BE(0)}`)
  const count = index.readUInt32BE(16)
  const entries = index.readUInt32BE(20)
  const digests = index.readUInt32BE(24)
  const length = index.readUInt32BE(28)
  const stride = 64 // DMRESOURCE_MAX_HASH
  return Array.from({ length: count }, (_, i) => {
    const at = entries + i * 16
    const size = index.readUInt32BE(at + 8)
    const packed = index.readUInt32BE(at + 12)
    return {
      digest: index.toString('hex', digests + i * stride, digests + i * stride + length),
      offset: index.readUInt32BE(at + 4),
      size,
      bytes: packed === PLAIN ? size : packed,
    }
  })
}

/** The archive's named pieces joined in order: { 'game.arcd': Buffer, ... }. */
export function readArchive(bundle) {
  const files = JSON.parse(readFileSync(join(bundle, 'archive', 'archive_files.json'), 'utf8')).content
  return Object.fromEntries(files.map((file) => {
    const data = Buffer.alloc(file.size)
    for (const piece of file.pieces) readFileSync(join(bundle, 'archive', piece.name)).copy(data, piece.offset)
    return [file.name, data]
  }))
}

export function baseReport(bundle, graphPath) {
  const archive = readArchive(bundle)
  const graph = JSON.parse(readFileSync(graphPath, 'utf8'))
  const named = new Map()
  for (const node of graph) {
    if (node.isInMainBundle === false || !node.hexDigest) continue
    if (!named.has(node.hexDigest)) named.set(node.hexDigest, [])
    named.get(node.hexDigest).push(node.path)
  }
  const resources = readIndex(archive['game.arci'])
    .map((entry) => ({ ...entry, paths: named.get(entry.digest) ?? [] }))
    .sort((a, b) => b.bytes - a.bytes)
  const total = Object.values(archive).reduce((sum, data) => sum + data.length, 0)
  return { total, resources }
}

/** What is wrong with a build's first download, one line each. */
export function problems(report, budget = BUDGET) {
  const stray = report.resources.flatMap((r) => r.paths).filter((path) => PACKED_ART.some((art) => art.test(path)))
  const found = stray.map((path) => `${path} belongs to a pack but is in the first download (scripts/pack-shape.mjs)`)
  if (report.total > budget) found.push(`the first download is ${report.total} bytes, over its ${budget} byte budget`)
  return found
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const [bundle, graph] = args
  if (!bundle || !graph) {
    console.error('usage: base-archive.mjs <bundle-dir> <game.graph.json> [--top N] [--json]')
    process.exit(2)
  }
  const report = baseReport(bundle, graph)
  if (args.includes('--json')) console.log(JSON.stringify(report))
  else {
    const top = args.includes('--top') ? Number(args[args.indexOf('--top') + 1]) : 20
    console.log(`base archive ${report.total} bytes, ${report.resources.length} resources`)
    if (!args.includes('--check')) for (const r of report.resources.slice(0, top)) console.log(`${String(r.bytes).padStart(9)}  ${r.paths[0] ?? r.digest}`)
  }
  if (args.includes('--check')) {
    const found = problems(report)
    for (const line of found) console.error(line)
    if (found.length) process.exit(1)
  }
}
