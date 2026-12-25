// Cuts a build's downloads into pieces whose bytes, and so whose URLs, survive an unrelated change.
//
// Bob cuts the archive every 2 MiB, so one resource growing by a byte moves every later cut and a returning
// visitor downloads all of it again. Here a cut only ever falls between two resources, and whether it does
// depends on the resources beside it (their content digests), never on how far into the file they are: after a
// change the cuts fall back into step a resource or two later.
import { readIndex } from './base-archive.mjs'

const SMALLEST = 512 * 1024 // no cut before this, except around a big resource
const LARGEST = 2 * 1024 * 1024
const BIG = 1024 * 1024 // a resource this size is a piece of its own
const ONE_IN = 16 // how many resources, past SMALLEST, end a piece

/** Where to cut: `items` are { start, digest (hex) } in file order, `end` is the file's length. */
export function cuts(items, end) {
  const at = [0]
  const cut = (offset) => { if (offset > at.at(-1) && offset < end) at.push(offset) }
  items.forEach((item, i) => {
    const next = items[i + 1]?.start ?? end
    if (next - item.start >= BIG) {
      cut(item.start)
      return cut(next)
    }
    if (next - at.at(-1) > LARGEST) cut(item.start)
    if (next - at.at(-1) >= SMALLEST && parseInt(item.digest.slice(0, 8), 16) % ONE_IN === 0) cut(next)
  })
  return at
}

const slices = (data, at) => at.map((offset, i) => ({ offset, data: data.subarray(offset, at[i + 1] ?? data.length) }))

/** The archive's data file, cut between resources. */
export function archivePieces(index, data) {
  const items = readIndex(index).map((r) => ({ start: r.offset, digest: r.digest })).sort((a, b) => a.start - b.start)
  return slices(data, cuts(items, data.length))
}

/** The entries of a plain zip in file order, { start, digest }, and where its directory begins. */
function zipEntries(zip) {
  const end = zip.length - 22
  if (zip.readUInt32LE(end) !== 0x06054b50) throw new Error('a pack zip with a comment, or not a zip')
  const items = [], directory = zip.readUInt32LE(end + 16)
  let at = directory
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const name = zip.readUInt16LE(at + 28)
    items.push({ start: zip.readUInt32LE(at + 42), digest: zip.toString('utf8', at + 46, at + 46 + name) })
    at += 46 + name + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return { items, directory }
}

const SHARED = 4 * 1024 // a resource this size that several characters' packs carry is a piece of its own

/**
 * The characters' packs, { name: zip }, cut so that what several of them carry (Bob's list, a cape or a dress that is
 * the same picture on every body) is one piece with one URL, downloaded once.
 */
export function characterPieces(zips) {
  const packs = Object.entries(zips).map(([name, zip]) => ({ name, zip, ...zipEntries(zip) }))
  const carried = new Map()
  for (const { items } of packs) for (const { digest } of items) carried.set(digest, (carried.get(digest) ?? 0) + 1)
  return Object.fromEntries(packs.map(({ name, zip, items, directory }) => {
    const at = new Set([0])
    items.forEach((item, i) => {
      const next = items[i + 1]?.start ?? directory
      if (carried.get(item.digest) > 1 && next - item.start >= SHARED) at.add(item.start).add(next)
    })
    return [name, slices(zip, [...at].sort((a, b) => a - b))]
  }))
}

/**
 * A pack (scripts/split-liveupdate-pack.mjs writes a plain zip, its entries named by digest), cut between entries.
 * Bob's list of every deferred resource changes with any of them and is in every pack, so it, and the zip's own
 * directory after it, are a small last piece: the pictures before them keep their URLs.
 */
export function packPieces(zip) {
  const { items } = zipEntries(zip)
  const list = items.pop()
  if (list?.digest !== 'liveupdate.game.dmanifest') throw new Error('the resource list is not the last entry of the pack')
  const head = zip.subarray(0, list.start)
  return [...slices(head, cuts(items, head.length)), { offset: list.start, data: zip.subarray(list.start) }]
}
