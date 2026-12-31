import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { anchorSpot, artRooms, HALL_ENTRANCE, HALL_STAIRS, hallMap, hallSpot } from './hall-map.ts'

const game = fileURLToPath(new URL('../../../../visitor-defold/', import.meta.url))

interface GamePlan {
  destinations: { id: string; name: string; floor: number; column: number; row: number; columns: number; rows: number; tint: string }[]
  widths: { id: string; left: number; width: number }[]
  ways: { from: string; to: string; side: boolean }[]
  stairs: { n: number; foot: string; top: string; end: string }[]
  entrance: { room: string; x: number }
  doors: Record<string, string>
}

// The game's real plan, run by the pinned LuaJIT its own tests use (built here when it is not there yet).
function gamePlan(slots: number, doors: number): GamePlan {
  execFileSync(`${game}toolchain/build-luajit.sh`)
  return JSON.parse(execFileSync(`${game}toolchain/luajit/bin/luajit`, ['-e', `
local Plan, Doors = require "lua.hall_plan", require "lua.hall_doors"
local plan = Plan.new { slots = ${slots}, doors = ${doors} }
local U = Plan.U
local function json(v)
  if type(v) == "string" then return '"' .. v .. '"' end
  if type(v) ~= "table" then return tostring(v) end
  local out = {}
  if v[1] ~= nil then
    for i, x in ipairs(v) do out[i] = json(x) end
    return "[" .. table.concat(out, ",") .. "]"
  end
  for k, x in pairs(v) do out[#out + 1] = json(k) .. ":" .. json(x) end
  return "{" .. table.concat(out, ",") .. "}"
end
local out = { destinations = {}, widths = {}, ways = {}, stairs = {}, doors = {} }
for i, d in ipairs(plan.destinations) do
  out.destinations[i] = { id = d.id, name = d.name, floor = d.floor, column = d.column, row = d.row, columns = d.columns, rows = d.rows, tint = d.tint }
end
for i, r in ipairs(plan.rooms) do
  out.widths[i] = { id = r.id, left = math.floor(r.x0 / U + 0.5), width = math.floor((r.x1 - r.x0) / U + 0.5) }
end
local by_id = {}
for _, p in ipairs(plan.portals) do by_id[p.id] = p end
local function at(p) return plan.destination_at(p.x, p.y).id end
for _, p in ipairs(plan.portals) do
  if p.side == "back" or p.side == "right" then
    out.ways[#out.ways + 1] = { from = at(p), to = at(by_id[p.to]), side = p.side == "right" }
  end
end
local function stair_end(room, x) return x > (plan.by_id[room].x0 + plan.by_id[room].x1) / 2 and "right" or "left" end
for i, s in ipairs(plan.stairs) do
  assert(stair_end(s.room, s.x) == stair_end(s.to, s.top_x))
  out.stairs[i] = { n = s.n, foot = plan.destination_at(s.x, s.y).id, top = plan.destination_at(s.top_x, s.top_y).id, end_ = stair_end(s.room, s.x) }
end
local entrance = plan.places.entrance
out.entrance = { room = entrance.room, x = math.floor((entrance.x - plan.by_id[entrance.room].x0) / U + 0.5) }
for _, anchor in ipairs { "atelier", "pond", "door-0", "door-2", "door-3" } do
  local room = plan.room_at(Doors.at(anchor).x * U)
  if room then out.doors[anchor] = room.id end
end
io.write((json(out):gsub('"end_"', '"end"')))
`], { cwd: game, encoding: 'utf8' }))
}

const sorted = <T>(list: T[]) => list.map((each) => JSON.stringify(each, Object.keys(each as object).sort())).sort()

for (const [slots, doors] of [[26, 0], [33, 3]]) {
  test(`the Studio's map is the game's plan with ${slots} paintings and ${doors} rooms of extra doors`, () => {
    const plan = gamePlan(slots, doors)
    const { rooms, ways } = hallMap(doors, artRooms(slots))
    // The game calls every extra room the same; the Studio numbers them.
    const named = plan.destinations.map((each) => {
      const n = Number(/-(\d+)$/.exec(each.id)?.[1] ?? 0)
      return n ? { ...each, name: `${each.name} ${n + 1}` } : each
    })
    assert.deepEqual(sorted(rooms), sorted(named))
    assert.deepEqual(sorted(ways.map(({ from, to, side }) => ({ from: from.id, to: to.id, side }))), sorted(plan.ways))
    assert.deepEqual(HALL_STAIRS, plan.stairs)
    assert.deepEqual(HALL_ENTRANCE, plan.entrance)
    assert.equal(Object.keys(plan.doors).length, doors ? 5 : 2)
    for (const [anchor, room] of Object.entries(plan.doors)) assert.equal(anchorSpot(anchor).room, room, anchor)
    // Art annexes hold no doors, so the Studio has no width for them.
    for (const { id, left, width } of plan.widths.filter((each) => !each.id.startsWith('annex-'))) {
      assert.deepEqual(hallSpot(left + width / 4), { room: id, across: 0.25 })
    }
  })
}

test('the museum has 13 rooms and 13 doorways, each in a wall its two rooms share', () => {
  const { rooms, ways } = hallMap()
  assert.equal(rooms.length, 13)
  assert.equal(ways.length, 13)
  for (const { from, to, x, y, side } of ways) {
    const name = `${from.id}-${to.id}`
    assert.equal(from.floor, to.floor, name)
    if (side) assert.ok(x === from.column + from.columns && x === to.column && y > to.row && y < to.row + to.rows, name)
    else assert.ok(y === from.row + from.rows && y === to.row && x > from.column && x < from.column + from.columns, name)
  }
})
