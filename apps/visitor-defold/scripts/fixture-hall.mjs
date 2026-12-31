// The fixture hall for local harnesses: GET /api/hall answered from assets/hall-pages (any after/limit,
// as the route slices), and piece images from assets/pieces, then out/fixture-media/pieces.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('..', import.meta.url))
const dir = join(app, 'assets/hall-pages/epoch-33')
const pages = readdirSync(dir).filter((f) => f.startsWith('after-')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const baseSlots = pages.flatMap((p) => p.slots).sort((a, b) => a.index - b.index)
// HALL_SLOTS=N cuts or repeats the fixture's slots to N, so a lab can walk a bare hall, or a long one that pages
// in as the camera goes (scripts/lab-hall-cost.mjs). The default serves exactly the fixture epoch's 26 slots.
const sized = (n) => Number.isSafeInteger(n) && n > 0 ? Array.from({ length: n }, (_, i) => ({ ...baseSlots[i % baseSlots.length], index: i })) : baseSlots
const slots = sized(Number(process.env.HALL_SLOTS ?? 0))
const epochId = pages[0].epochId

// What hangs in slot `index`, as the first 8 characters of its piece's id and its title.
export const pieceAt = (index) => { const d = slots[index % slots.length]?.display; return d && { id: d.pieceId.slice(0, 8), title: d.title } }

// Body for GET /api/bootstrap (v1: the hall's doors), from the fixture's published doors.
export function bootstrap() {
  return JSON.stringify({ v: 1, doors: JSON.parse(readFileSync(join(dir, 'doors.json'), 'utf8')) })
}

// Body for a /api/hall request URL (as the route answers it: limit capped at 12), or null for 400.
// `count`: a hall of that many slots, whatever HALL_SLOTS says.
export function hallPage(url, count) {
  const all = count ? sized(count) : slots
  const q = new URL(url, 'http://x').searchParams
  const after = Number(q.get('after') ?? 0), limit = Math.min(12, Number(q.get('limit') ?? 4))
  if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1) return null
  const page = all.filter((s) => s.index >= after).slice(0, limit)
  const last = page.at(-1)
  return JSON.stringify({ epochId, slots: page, nextIndex: last && last.index + 1 < all.length ? last.index + 1 : null, totalSlots: all.length })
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

// Lua that gives `fixture` the hall at start, `fixture.items`: every sprite of lua/hall_scene.lua's build of the
// bundled first page, back to front as main/hall.script draws them, and `fixture.plan`, its lua/hall_plan.lua.
// Needs package.path on the app root and `local fixture = require "main.fixture"` before it.
export function fixtureLua() {
  const first = readFileSync(join(dir, 'after-0.json'), 'utf8')
  const doors = readFileSync(join(dir, 'doors.json'), 'utf8')
  return `
do
  local Doors, Plan = require "lua.hall_doors", require "lua.hall_plan"
  local page = ${toLua(JSON.parse(first))}
  local hall = require("lua.hall").new(${toLua(JSON.parse(doors))})
  hall:add_page(page)
  local placed = Doors.place(hall.door_defs)
  local plan = Plan.new { slots = page.totalSlots, doors = Doors.columns(placed) }
  local scene = require("lua.hall_scene").build { plan = plan, slots = hall.slots, total = page.totalSlots, doors = placed, member = false }
  local items = {}
  for i, it in ipairs(scene.items) do items[i] = it end
  table.sort(items, function(a, b) if a.z ~= b.z then return a.z < b.z end return a.x < b.x end)
  fixture = { items = items, plan = plan, bunny = fixture.bunny, world = fixture.world }
end
`
}

// The hall's own plan (lua/hall_plan.lua, run by the pinned LuaJIT) for this many painting slots and rooms of extra
// doors: { U, UPSTAIRS, WALL, rooms, destinations, portals, joins, stairs, surfaces, stances, places, people, stands, ... }.
// Every x and y is in world units, U of them to a room unit; stances are keyed by slot index.
const plans = new Map()
export function hallPlan(count = 26, doors = 0) {
  const key = `${count},${doors}`
  if (!plans.has(key)) plans.set(key, JSON.parse(execFileSync(join(app, 'toolchain/luajit/bin/luajit'), ['-e', `
package.path = "${app}?.lua;" .. package.path
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = ${count}, doors = ${doors} }
plan.by_id, plan.U, plan.UPSTAIRS, plan.WALL = nil, Plan.U, Plan.UPSTAIRS, Plan.WALL
local function json(v)
  local kind = type(v)
  if kind == "string" then return '"' .. v:gsub('[%c"\\\\\\\\]', function(c) return ("\\\\\\\\u%04x"):format(c:byte()) end) .. '"' end
  if kind == "number" then return ("%.17g"):format(v) end
  if kind ~= "table" then return tostring(v) end
  local out, list = {}, v[0] == nil and (#v > 0 or next(v) == nil)
  if list then for i, x in ipairs(v) do out[i] = json(x) end return "[" .. table.concat(out, ",") .. "]" end
  for k, x in pairs(v) do if type(x) ~= "function" then out[#out + 1] = json(tostring(k)) .. ":" .. json(x) end end
  return "{" .. table.concat(out, ",") .. "}"
end
io.write(json(plan))
`], { encoding: 'utf8', maxBuffer: 1 << 26 })))
  return plans.get(key)
}
// A place `rx` from a room's left end and `up` above its floor, in room units, as [x, y] in the shared world.
function hallAt(room, rx, up = 0) {
  const plan = hallPlan(), r = plan.rooms.find((r) => r.id === room) ?? hallPlan(200, 8).rooms.find((r) => r.id === room)
  return [r.x0 + rx * plan.U, r.y0 + up * plan.U]
}
// The same as "x,y", for window.__tmHook "goto:".
export const hallPlace = (...at) => hallAt(...at).map((v) => v.toFixed(4)).join(',')

// GET /api/guestboard's first page for the hall's board: eleven notes, both colours, short to long.
export function guestNotes() {
  const words = ['Loved the pond room!', 'So cozy here, thank you for making this.', 'Hi from Lisbon :)', 'The cafe cat is my favourite. I come back every day just to say hello to it and the frogs.', 'wow', 'Beautiful paintings, especially the meadow one with the wolves.', 'Leaving a little note for whoever reads this next: have a lovely day!', 'more fish please', 'This made my evening.', 'Tiny museum, big heart.', 'See you next time!']
  return { notes: words.map((message, i) => ({ id: `n${i + 1}`, name: ['Ana', 'Momo', 'Lu', 'Kit', 'Bea', 'Jun', 'Ola', 'Pip', 'Rae', 'Sol', 'Tam'][i], message, color: i % 3 === 1 ? 'green' : 'pink', createdAt: '2026-11-01T10:00:00.000Z' })), nextCursor: null }
}
