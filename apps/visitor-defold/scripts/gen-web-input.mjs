// HTML5-only input for the split download (Line A). Nothing here is used by a native build:
// main/rooms.go stays the single source of truth, and scripts/build.sh points the web build at the
// generated bootstrap collection in web-input/.
//
// The generated rooms component is main/rooms.go with `exclude: true` on every pack room's proxy and a
// non-loaded logic proxy beside each room. A logic proxy keeps that room's scripts, GUI scripts and Lua
// modules in the main archive while its art and GUIs are shipped in the pack (a resource only reachable
// through an excluded proxy would otherwise be deferred too). scripts/pack-shape.mjs names the rooms
// and the pack each one belongs to.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACKS } from './pack-shape.mjs'

const app = fileURLToPath(new URL('..', import.meta.url))
const out = join(app, 'web-input')

// One entry per room that gets a pack (scripts/pack-shape.mjs): the collection is the proxy target; the
// logic collection holds the room's executable resources and must never be loaded (a collection proxy is
// only a reference). Several rooms may share one pack.

const dataLine = (collection, exclude) =>
  `  data: "collection: \\"${collection}\\"\\n${exclude ? 'exclude: true\\n' : ''}"\n`

function roomsFile(source) {
  const blocks = source.split('embedded_components {')
  const kept = [blocks[0]]
  for (const block of blocks.slice(1)) {
    const id = block.match(/\n  id: "([^"]+)"/)?.[1]
    const pack = PACKS[id]
    if (!pack) {
      kept.push(block)
      continue
    }
    const collection = block.match(/collection: \\"([^"]+)\\"/)?.[1]
    if (!collection) throw new Error(`no collection in the ${id} proxy`)
    // Rebuild only the data line; keep the rest of the proxy block (formatting/order) intact.
    const excluded = block.replace(/  data: "collection: \\"[^"]+\\"\\n"\n/, dataLine(collection, true))
    if (excluded === block) throw new Error(`could not add exclude to the ${id} proxy`)
    kept.push(excluded)
    kept.push(`
  id: "${pack.proxy}"
  type: "collectionproxy"
${dataLine(pack.logic, false)}  ""
}
`)
  }
  return kept.join('embedded_components {')
}

const rooms = readFileSync(join(app, 'main/rooms.go'), 'utf8')
const bootstrap = readFileSync(join(app, 'main/bootstrap.collection'), 'utf8')
if (!bootstrap.includes('/main/rooms.go')) throw new Error('bootstrap.collection does not load main/rooms.go')

mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'rooms_web.go'), roomsFile(rooms))
writeFileSync(join(out, 'bootstrap.collection'), bootstrap.replace('/main/rooms.go', '/web-input/rooms_web.go'))
writeFileSync(join(out, 'bootstrap.settings'), '[bootstrap]\nmain_collection = /web-input/bootstrap.collectionc\n')

const names = Object.keys(PACKS)
console.log(`web input: ${names.join(', ')} excluded (packs: ${[...new Set(names.map((n) => PACKS[n].pack))].join(', ')}); logic proxies kept`)
