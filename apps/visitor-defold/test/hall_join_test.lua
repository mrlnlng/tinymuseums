-- Which rooms are on screen, and where (lua/hall_join.lua).
local Join = require "lua.hall_join"
local Level = require "lua.hall_level"
local Plan = require "lua.hall_plan"
local U, UP = Plan.U, Plan.UPSTAIRS
local plan = Plan.new { slots = 34, doors = 2 }
local rooms = plan.by_id
local portals = {}
for _, p in ipairs(plan.portals) do portals[p.id] = p end
local WIDE = 780 * 3440 / 1440 -- a 21:9 view, in room units

local function camera(x, w) return { x = x, y = 0, w = w * U, h = 780 * U } end
local function names(strips)
  local base, over = {}, {}
  for _, s in ipairs(strips) do table.insert(s.over and over or base, s.room) end
  table.sort(base) table.sort(over)
  return table.concat(base, " ") .. (over[1] and " / " .. table.concat(over, " ") or "")
end
-- Every group in it covers the whole view: each span starts exactly where the last one ends.
local function whole(strips, cam, name)
  local groups = { [false] = {}, [true] = {} }
  for _, s in ipairs(strips) do table.insert(groups[s.over], s) end
  ok(groups[false][1], name)
  for _, list in pairs(groups) do
    table.sort(list, function(a, b) return a.x0 < b.x0 end)
    local z = list[1] and list[1].zoom or { 1, 0 }
    for i, s in ipairs(list) do
      if i == 1 then near(s.x0 * z[1] + z[2], cam.x - cam.w / 2, 1e-6, name) else eq(s.x0, list[i - 1].x1, name) end ok(s.x1 > s.x0, name)
      eq(s.alpha, list[1].alpha, name)
    end
    if list[1] then near(list[#list].x1 * z[1] + z[2], cam.x + cam.w / 2, 1e-6, name) end
  end
  return #groups[true]
end

test("hall join: every side join shows both rooms edge to edge, from either side", function()
  for _, j in ipairs(plan.joins) do
    local l, r = rooms[j.left], rooms[j.right]
    for _, w in ipairs { 470, 1387, 1849, WIDE } do
      for _, own in ipairs { l, r } do
        local x = own == l and l.x1 - U or r.x0 + U
        local edge = own == l and l.x1 or r.x0
        local cam = camera(x, w)
        local strips = Join.strips(plan, cam, { x = x, y = j.y })
        eq(strips[1].room, own.id) eq(strips[1].dx, 0)
        ok(Join.shows(strips, l.id) and Join.shows(strips, r.id), j.left .. "|" .. j.right)
        eq(whole(strips, cam, j.left .. "|" .. j.right), 0)
        near(Join.seen(strips, plan, l.x1 - U, j.y), edge - U, 1e-9)
        near(Join.seen(strips, plan, r.x0 + U, j.y), edge + U, 1e-9)
      end
    end
  end
end)

test("hall join: a room away from its ends is alone, and a closed wall's strip runs to the screen's edge", function()
  eq(names(Join.strips(plan, camera(rooms.fun.x0 + 1500 * U, 1387), { x = rooms.fun.x0 + 1500 * U, y = UP })), "fun")
  local cam = camera(rooms.west.x0 + 300 * U, WIDE)
  local strips = Join.strips(plan, cam, { x = cam.x, y = UP })
  eq(names(strips), "west") whole(strips, cam)
  eq(Join.world(strips, plan, rooms.west.x0 - U, 1), nil, "the dark past the wall")
  eq(#Join.strips(plan, cam, { x = -50, y = 0 }), 0)
end)

test("hall join: three rooms in a line, and the ends of the floor they make", function()
  local cam = camera(rooms["annex-0"].x0 + 1250 * U, 2800)
  eq(names(Join.strips(plan, cam, { x = cam.x, y = 0 })), "annex-0 annex-1 pond")
  local x0, x1 = Join.span(plan, rooms["annex-0"], 1)
  near(x0, rooms["annex-0"].x0 - (4270 + 4250 + 2 * 1700) * U, 1e-9) near(x1, rooms["annex-0"].x1 + 2500 * U, 1e-9)
  x0, x1 = Join.span(plan, rooms.cafe, 1)
  near(x0, rooms.cafe.x0 - 3400 * U, 1e-9) near(x1, rooms.cafe.x1 + (4270 + 2 * 2500) * U, 1e-9)
  local great = rooms.great
  near(Join.span(plan, great, 1), great.x0 - 4200 * U, 1e-9) near(Join.span(plan, great, 2), great.x0 - 4120 * U, 1e-9)
end)

test("hall join: on the great hall's stair a whole picture with the Fun Zone fades over one with the foyer", function()
  local great = rooms.great
  local cam = camera(great.x0 + 800 * U, WIDE)
  local function at(k) return Join.strips(plan, cam, { x = great.x0 + 1650 * U, y = k * UP }) end
  eq(names(at(0)), "foyer great") eq(names(at(0.09)), "foyer great") eq(names(at(0.4)), "foyer great / fun great") eq(names(at(1)), "fun great")
  local last = 0
  for i = 0, 100 do
    local strips, alpha = at(i / 100), 0
    for _, s in ipairs(strips) do if s.room == "fun" then alpha = s.alpha end end
    ok(alpha >= last and alpha - last < 0.02, "the fade leaps at " .. i)
    last = alpha
    whole(strips, cam, "stair 1 at " .. i)
    -- The great hall itself always answers, whichever picture is the stronger.
    local sx, _, strip = Join.seen(strips, plan, great.x0 + 400 * U, 0)
    near(sx, great.x0 + 400 * U, 1e-9) ok(Level.live(strips, strip, sx), "the great hall at " .. i)
  end
  eq(last, 1)
  eq(select(3, Join.world(at(0.3), plan, great.x0 - U, UP + 1)).room, "foyer")
  eq(select(3, Join.world(at(0.6), plan, great.x0 - U, UP + 1)).room, "fun")
  eq(#Join.strips(plan, camera(great.x0 + 1000 * U, 660), { x = great.x0 + 1650 * U, y = UP / 2 }), 1, "no fade when neither is in view")
end)

test("hall join: in every crossing, both pictures cover the whole of a 21:9 view", function()
  for _, p in ipairs(plan.portals) do
    if p.kind ~= "side" then
      local q = portals[p.to]
      for i = 0, 20 do
        local k = i / 20
        local here = k < 0.5 and p or q
        for _, off in ipairs { -500, 0, 600 } do
          local cam = camera(here.x + off * U, WIDE)
          local over = whole(Join.strips(plan, cam, { x = here.x, y = here.y }, { from = p.id, to = q.id, k = k, shift = q.x - p.x }), cam, p.id .. " at " .. k)
          if k > 0.3 and k < 0.69 then ok(over > 0, p.id) end
        end
      end
    end
  end
end)

-- How much of the picture at `sx` is each place's, as text.
local function picture(strips, sx)
  local over, out = 0, {}
  for _, s in ipairs(strips) do if s.over then over = s.alpha end end
  for _, s in ipairs(strips) do
    local at = s.zoom and (sx - s.zoom[2]) / s.zoom[1] or sx
    if at > s.x0 and at < s.x1 then out[#out + 1] = ("%s %.6f %.6f"):format(s.room, at - s.dx, s.over and over or 1 - over) end
  end
  table.sort(out)
  return table.concat(out, " ")
end

test("hall join: the picture is the same on either side of the moment the room changes", function()
  for _, p in ipairs(plan.portals) do
    if p.kind ~= "side" then
      local q = portals[p.to]
      for _, w in ipairs { 470, 1387, 1688, WIDE } do
        local crossing = { from = p.id, to = q.id, k = 0.5, shift = q.x - p.x }
        local before = Join.strips(plan, camera(p.x + 90 * U, w), { x = p.x, y = p.y }, crossing)
        local after = Join.strips(plan, camera(q.x + 90 * U, w), { x = q.x, y = q.y }, crossing)
        if p.kind == "stair" then eq(before[1].room, p.room) eq(after[1].room, q.room) eq(before[1].dx, 0) eq(after[1].dx, 0)
        else eq(before[1].room, after[1].room, "the front room is under the back one") end
        for i = 1, 40 do
          local off = (90 + (i / 41 - 0.5) * w) * U
          eq(picture(after, q.x + off), picture(before, p.x + off), p.id)
        end
      end
    end
  end
end)

test("hall join: the balcony arch on a 21:9 screen opens in front of two rooms", function()
  local p = portals["great-west"]
  local strips = Join.strips(plan, camera(p.x - 600 * U, WIDE), { x = p.x, y = UP }, { from = p.id, to = p.to, k = 0.05, shift = 0 })
  eq(names(strips), "fun great / west")
  ok(strips.door and strips.door.alpha < 1)
end)

test("hall join: world undoes seen, and the room the visitor is in takes the tap", function()
  local p = portals["foyer-cafe"]
  local q = portals[p.to]
  for _, k in ipairs { 0.3, 0.7 } do
    local mine = k < 0.5 and p or q
    local strips = Join.strips(plan, camera(mine.x, 660), { x = mine.x, y = 0 }, { from = p.id, to = q.id, k = k, shift = q.x - p.x })
    local x, y, s = Join.world(strips, plan, mine.x + 50 * U, 3)
    eq(s.room, mine.room) eq(y, 3) near(x, mine.x + 50 * U, 1e-9)
    near(Join.seen(strips, plan, x, y), mine.x + 50 * U, 1e-9)
  end
end)

test("hall join: walking in, the opening grows from the arch to past every corner, and the back room comes up to its size", function()
  local p = portals["foyer-cafe"]
  for _, w in ipairs { 361, 1387, 1688, WIDE } do
    for _, off in ipairs { -400, 0, 500 } do
      local cam = camera(p.x + off * U, w)
      cam.y = p.y + 300 * U
      local half, last = 0, 0
      for i = 0, 50 do
        local front, back, door, size = Join.doorway(cam, p.x, p.y, p.w, p.h, i / 50)
        ok(door.half > half or i == 0, "it only grows") half = door.half
        ok(back[1] >= last - 0.02 and back[1] < 1.1, "the back room too, all but") last = back[1]
        ok(size > 0.85 and size <= 1)
        if i == 0 then near(front[1], 1) near(door.x, p.x) near(door.half, p.w / 2) near(door.top, p.y + p.h, 1e-9) eq(door.alpha, 0) end
      end
      local front, back, door = Join.doorway(cam, p.x, p.y, p.w, p.h, 1)
      near(back[1], 1) near(back[2], 0, 1e-9) near(back[3], 0, 1e-9)
      ok(door.x - door.half < cam.x - w * U / 2 and door.x + door.half > cam.x + w * U / 2, "past both sides")
      ok(door.foot < cam.y - cam.h / 2 and door.top > cam.y + cam.h / 2, "past top and bottom")
    end
  end
end)

test("hall join: with reduced motion an arch is a fade with no opening", function()
  local p = portals["foyer-cafe"]
  local strips = Join.strips(plan, camera(p.x, 1387), { x = p.x, y = p.y }, { from = p.id, to = p.to, k = 0.4, shift = 0 }, true)
  eq(strips.door, nil)
  for _, s in ipairs(strips) do eq(s.zoom, nil) near(s.alpha, s.over and 0.352 or 1, 1e-9) end
end)
