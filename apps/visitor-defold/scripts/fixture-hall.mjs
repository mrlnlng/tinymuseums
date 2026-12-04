// The fixture hall for local harnesses: GET /api/hall answered from assets/hall-pages (any after/limit,
// as the route slices), and piece images from assets/pieces, then out/fixture-media/pieces.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const dir = join(app, 'assets/hall-pages/epoch-33')
const pages = readdirSync(dir).filter((f) => f.startsWith('after-')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const baseSlots = pages.flatMap((p) => p.slots).sort((a, b) => a.index - b.index)
// HALL_SLOTS=N repeats the fixture's slots to N, so a lab can walk a long hall that pages in as the
// camera goes (scripts/lab-hall-cost.mjs). The default serves exactly the fixture epoch's 26 slots.
const wanted = Number(process.env.HALL_SLOTS ?? 0)
const slots = Number.isSafeInteger(wanted) && wanted > baseSlots.length
  ? Array.from({ length: wanted }, (_, i) => ({ ...baseSlots[i % baseSlots.length], index: i }))
  : baseSlots
const epochId = pages[0].epochId

// Body for GET /api/bootstrap (v1: the hall's doors), from the fixture's published doors.
export function bootstrap() {
  return JSON.stringify({ v: 1, doors: JSON.parse(readFileSync(join(dir, 'doors.json'), 'utf8')) })
}

// Body for a /api/hall request URL (as the route answers it: limit capped at 12), or null for 400.
export function hallPage(url) {
  const q = new URL(url, 'http://x').searchParams
  const after = Number(q.get('after') ?? 0), limit = Math.min(12, Number(q.get('limit') ?? 4))
  if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1) return null
  const page = slots.filter((s) => s.index >= after).slice(0, limit)
  const last = page.at(-1)
  return JSON.stringify({ epochId, slots: page, nextIndex: last && last.index + 1 < slots.length ? last.index + 1 : null, totalSlots: slots.length })
}

// Body for GET /api/artists/<slug>/pieces: the fixture artist's pieces in wall order, each framed piece
// named by its PNG tiers as the route names them (framePngUrls), or null for an unknown artist.
export function artistPieces(slug) {
  const mine = slots.filter((s) => s.display?.slug === slug)
  if (mine.length === 0) return null
  const pieces = mine.map((s, i) => {
    const d = s.display, stem = `/pieces/piece-${d.pieceId.slice(0, 8)}`
    return { id: d.pieceId, title: d.title, description: d.description, orderIndex: i + 1, frameWidth: d.image.width,
      frameHeight: d.image.height, shopUrl: null, wallpaperUrl: null, framePngUrls: { 640: `${stem}@640.png`, 1024: `${stem}@1024.png` } }
  })
  return JSON.stringify({ artistId: mine[0].display.artistId, artistName: mine[0].display.artistName, pieces })
}

const pieceDirs = [join(app, 'assets/pieces'), join(app, 'out/fixture-media/pieces')]
// File for a /pieces/<file> path, or null.
export function pieceFile(path) {
  const name = path.replace(/^\/pieces\//, '')
  if (name.includes('/') || name.includes('..')) return null
  for (const d of pieceDirs) if (existsSync(join(d, name))) return join(d, name)
  return null
}

const toLua = (v) => v === null || v === undefined ? 'nil' : typeof v === 'string' ? JSON.stringify(v) : typeof v !== 'object' ? String(v)
  : Array.isArray(v) ? `{${v.map(toLua).join(',')}}` : `{${Object.entries(v).map(([k, x]) => `[${JSON.stringify(k)}]=${toLua(x)}`).join(',')}}`

// Lua that redefines `fixture` as the hall at start: the lobby plus every gallery sprite up to
// gallery-1's end, laid out by lua/hall.lua from the bundled first page, in hall.script's draw order.
// Needs package.path on the app root and `local fixture = require "main.fixture"` before it.
export function fixtureLua() {
  const first = readFileSync(join(dir, 'after-0.json'), 'utf8')
  const doors = readFileSync(join(dir, 'doors.json'), 'utf8')
  return `
do
  local Hall = require "lua.hall"
  local hall = Hall.new(${toLua(JSON.parse(doors))})
  hall:add_page(${toLua(JSON.parse(first))})
  local layout, gallery = hall:build()
  local maxX
  for _, r in ipairs(layout.rooms) do if r.key == "gallery-1" then maxX = r.endX end end
  local items = {}
  for _, it in ipairs(fixture.items) do items[#items + 1] = it end
  for _, it in ipairs(gallery) do if it.x < maxX then items[#items + 1] = it end end
  table.sort(items, function(a, b) if a.z ~= b.z then return a.z < b.z end return a.x < b.x end)
  fixture = { items = items, bunny = fixture.bunny, backdrop = fixture.backdrop,
    world = setmetatable({ maxX = maxX, bay_width = maxX - fixture.world.minX }, { __index = fixture.world }) }
end
`
}

// GET /api/guestboard's first page for the hall's board: eleven notes, both colours, short to long.
export function guestNotes() {
  const words = ['Loved the pond room!', 'So cozy here, thank you for making this.', 'Hi from Lisbon :)', 'The cafe cat is my favourite. I come back every day just to say hello to it and the frogs.', 'wow', 'Beautiful paintings, especially the meadow one with the wolves.', 'Leaving a little note for whoever reads this next: have a lovely day!', 'more fish please', 'This made my evening.', 'Tiny museum, big heart.', 'See you next time!']
  return { notes: words.map((message, i) => ({ id: `n${i + 1}`, name: ['Ana', 'Momo', 'Lu', 'Kit', 'Bea', 'Jun', 'Ola', 'Pip', 'Rae', 'Sol', 'Tam'][i], message, color: i % 3 === 1 ? 'green' : 'pink', createdAt: '2026-11-01T10:00:00.000Z' })), nextCursor: null }
}
