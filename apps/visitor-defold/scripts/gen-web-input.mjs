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

/** `file` with each of its packs' proxies excluded and that pack's logic proxy beside it. */
function proxiesFile(file) {
  const source = readFileSync(join(app, file), 'utf8')
  const expected = Object.keys(PACKS).filter((id) => (PACKS[id].source ?? 'main/rooms.go') === file)
  const found = []
  const blocks = source.split('embedded_components {')
  const kept = [blocks[0]]
  for (const block of blocks.slice(1)) {
    const id = block.match(/\n  id: "([^"]+)"/)?.[1]
    const pack = expected.includes(id) && PACKS[id]
    if (!pack) {
      kept.push(block)
      continue
    }
    const collection = block.match(/collection: \\"([^"]+)\\"/)?.[1]
    if (!collection) throw new Error(`no collection in the ${id} proxy`)
    // Rebuild only the data line; keep the rest of the proxy block (formatting/order) intact.
    const excluded = block.replace(/  data: "collection: \\"[^"]+\\"\\n"\n/, dataLine(collection, true))
    if (excluded === block) throw new Error(`could not add exclude to the ${id} proxy`)
    found.push(id)
    kept.push(excluded)
    kept.push(`
  id: "${pack.proxy}"
  type: "collectionproxy"
${dataLine(pack.logic, false)}  ""
}
`)
  }
  if (found.length !== expected.length) throw new Error(`${file} has proxies ${found.join(', ')}, expected ${expected.join(', ')}`)
  return kept.join('embedded_components {')
}

const bootstrap = readFileSync(join(app, 'main/bootstrap.collection'), 'utf8')
if (!bootstrap.includes('/main/rooms.go')) throw new Error('bootstrap.collection does not load main/rooms.go')

// The tracks the page plays as audio/music/<track>.ogg (main/audio/music_web.lua) are never played from
// a sound component on the web (main/audio/audio.script plays them as page audio), but their components
// kept each .ogg in the archive every first visit downloads before Start (6.6 MB). The web's audio game
// object leaves those components out; native keeps main/audio/audio.go and plays them offline.
function audioFile(source, webTracks) {
  const blocks = source.split('components {')
  const kept = [blocks[0]]
  const dropped = []
  for (const block of blocks.slice(1)) {
    const id = block.match(/\n  id: "([^"]+)"/)?.[1]
    if (id && webTracks.includes(id.replace(/^music-/, '')) && id.startsWith('music-')) { dropped.push(id); continue }
    kept.push(block)
  }
  if (dropped.length !== webTracks.length) throw new Error(`audio.go: dropped ${dropped.join(', ')}, expected music-${webTracks.join(', music-')}`)
  return kept.join('components {')
}
const webTracks = [...readFileSync(join(app, 'main/audio/music_web.lua'), 'utf8').matchAll(/"([^"]+)"/g)].map((m) => m[1])
const audio = readFileSync(join(app, 'main/audio/audio.go'), 'utf8')
if (!bootstrap.includes('/main/audio/audio.go')) throw new Error('bootstrap.collection does not load main/audio/audio.go')

mkdirSync(out, { recursive: true })
// The characters' costumes and other bodies (tools/split-characters.mjs): in no room, downloaded as they are worn.
const packGo = readFileSync(join(app, 'main/pack.go'), 'utf8')
const wardrobe = packGo.replace(dataLine('/main/characters/wardrobe.collection', false), dataLine('/main/characters/wardrobe.collection', true))
if (wardrobe === packGo || !bootstrap.includes('/main/pack.go')) throw new Error('main/pack.go has no wardrobe proxy')
writeFileSync(join(out, 'pack_web.go'), wardrobe)
for (const go of ['/main/odyssey/odyssey.go', '/main/bakery/bakery.go']) if (!bootstrap.includes(go)) throw new Error(`bootstrap.collection does not load ${go}`)
writeFileSync(join(out, 'rooms_web.go'), proxiesFile('main/rooms.go'))
writeFileSync(join(out, 'odyssey_web.go'), proxiesFile('main/odyssey/odyssey.go'))
writeFileSync(join(out, 'bakery_web.go'), proxiesFile('main/bakery/bakery.go'))
writeFileSync(join(out, 'audio_web.go'), audioFile(audio, webTracks))
writeFileSync(join(out, 'bootstrap.collection'),
  bootstrap.replace('/main/rooms.go', '/web-input/rooms_web.go').replace('/main/pack.go', '/web-input/pack_web.go').replace('/main/odyssey/odyssey.go', '/web-input/odyssey_web.go').replace('/main/bakery/bakery.go', '/web-input/bakery_web.go').replace('/main/audio/audio.go', '/web-input/audio_web.go'))
writeFileSync(join(out, 'bootstrap.settings'), '[bootstrap]\nmain_collection = /web-input/bootstrap.collectionc\n')

// The small build a game's link opens (GAME_LINK in scripts/build.sh): the pond and The Odyssey Dash with the cards, sounds
// and stamps they use, and main/doorstep.collection where the hall would be.
const small = join(out, 'game-link')
mkdirSync(small, { recursive: true })
const KEPT = ['rooms', 'pack', 'audio', 'a11y', 'account', 'sheets', 'odyssey', 'curtain', 'hud', 'economy', 'quests']
const web = readFileSync(join(out, 'bootstrap.collection'), 'utf8').split(/^(?=instances \{)/m)
const kept = web.slice(1).filter((block) => KEPT.includes(block.match(/id: "([^"]+)"/)[1]))
if (kept.length !== KEPT.length) throw new Error('the game link build misses one of its parts')
writeFileSync(join(small, 'bootstrap.collection'), (web[0] + kept.map((block) => block.slice(0, block.indexOf('\n}\n') + 3)).join('') + (/scale_along_z/.test(web[0]) ? '' : 'scale_along_z: 0\n'))
  .replace('/web-input/rooms_web.go', '/web-input/game-link/rooms.go').replace('/web-input/audio_web.go', '/web-input/game-link/audio.go'))
const only = (source, split, ids) => {
  const blocks = source.split(split)
  return blocks[0] + blocks.slice(1).filter((block) => ids(block.match(/\n  id: "([^"]+)"/)[1])).map((block) => split + block).join('')
}
writeFileSync(join(small, 'rooms.go'), only(readFileSync(join(out, 'rooms_web.go'), 'utf8'), 'embedded_components {', (id) => ['hall', 'pond', 'pond_logic'].includes(id))
  .replace('/main/hall.collection', '/main/doorstep.collection'))
writeFileSync(join(small, 'audio.go'), only(readFileSync(join(out, 'audio_web.go'), 'utf8'), 'components {', (id) => id !== 'music-hall'))
writeFileSync(join(small, 'bootstrap.settings'), '[bootstrap]\nmain_collection = /web-input/game-link/bootstrap.collectionc\n[tiny]\ngame_link = 1\n')

const names = Object.keys(PACKS)
console.log(`web input: ${names.join(', ')} excluded (packs: ${[...new Set(names.map((n) => PACKS[n].pack))].join(', ')}); logic proxies kept`)
