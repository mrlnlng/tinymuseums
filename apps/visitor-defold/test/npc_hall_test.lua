-- lua/npc_hall.lua: the hall's residents on the real floor plan.
local HallCast = require "lua.npc_hall"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local NpcHit = require "lua.npc_hit"

local U = Plan.U
local CLOCK = 1795000000000
local plan = Plan.new { slots = 26, doors = 0 }
local door = plan.places.entrance
local WADE = { npc = "moss", x = plan.people.moss.x, fx = plan.people.moss.x, fy = plan.people.moss.y, facing = -1 }

local function cast(rand)
  local c = HallCast.new(rand or function() return 0 end)
  c:set_plan(plan)
  c:set_guides({ WADE })
  return c
end

local function by_id(out)
  local t = {}
  for _, e in ipairs(out) do ok(not t[e.id], e.id .. " drawn twice"); t[e.id] = e end
  return t
end

local SHARED = { "percy", "bun", "sprig", "moss", "opal", "tuck", "sorrel", "kip" }

test("npc hall: two devices compute the same faces and places from one clock", function()
  local a, b = cast(), cast(function() return 0.99 end)
  a:update(0.1, 0, CLOCK - 60000, door.x, door.y)
  for i = 0, 400 do
    local clock = CLOCK + i * 330
    local pa = by_id(a:update(0.33, i * 330, clock, door.x, door.y))
    -- The second device opens the hall afresh each time, somewhere else.
    b = cast(function() return 0.99 end)
    local pb = by_id(b:update(0.016, 5, clock, plan.places.gift.x, 0))
    for _, id in ipairs(SHARED) do
      local e, o = pa[id], pb[id]
      if o then
        ok(e, id .. " missing on the first device")
        eq(e.x, o.x); eq(e.y, o.y)
        if e.sheet == "walk" then eq(o.sheet, "walk"); eq(e.facing, o.facing); eq(e.cel, o.cel) end
      end
    end
  end
end)

test("npc hall: the pairs take turns; one whose shift ends stays put; at most eight and one local face", function()
  local c, seen, stayed, most = cast(), {}, 0, 0
  local last = {}
  for i = 0, 20 * 60 do
    local clock = CLOCK + i * 1000
    local out = c:update(0.25, i * 1000, clock, door.x, door.y)
    local got, locals = by_id(out), 0
    most = math.max(most, #out)
    for id in pairs(last) do
      if not c.people[id].on and last[id].on == false then
        stayed = stayed + 1
        eq(got[id].x, last[id].x); eq(got[id].y, last[id].y); eq(got[id].sheet, "idle")
      end
    end
    last = {}
    for id, e in pairs(c.people) do last[id] = { x = e.x, y = e.y, on = e.on }; seen[id] = true end
    for _, id in ipairs({ "pip", "bram", "button" }) do if got[id] then locals = locals + 1 end end
    ok(locals <= 1)
    local fresh = by_id(cast():update(0.1, 0, clock, door.x, door.y))
    ok(not (fresh.opal and fresh.sorrel), "both pairs on shift")
    eq(fresh.opal ~= nil, fresh.tuck ~= nil); eq(fresh.sorrel ~= nil, fresh.kip ~= nil)
  end
  ok(seen.opal and seen.tuck and seen.sorrel and seen.kip, "both shifts came")
  ok(stayed > 0, "someone stayed on")
  eq(most, 8)
end)

test("npc hall: Opal strolls to and fro, facing the way she goes", function()
  local c, right, left = cast(), false, false
  local x
  for i = 0, 20 * 60 * 4 do
    local e = by_id(c:update(0.25, i * 250, CLOCK + i * 250, door.x, door.y)).opal
    if e and c.people.opal.on then
      if x and e.sheet == "walk" and math.abs(e.x - x) > 0.1 then
        right, left = right or e.x > x and e.facing == 1, left or e.x < x and e.facing == -1
      end
      x = e.x
    end
  end
  ok(right and left)
end)

-- Where each of them may stand still: their post, or the two ends of their stroll.
local function stops(p)
  local out = {}
  for id, who in pairs(p.people) do
    for i, at in ipairs(who.walk or { who }) do out[#out + 1] = { name = id .. " " .. i, x = at.x, y = at.y } end
  end
  return out
end

test("npc hall: every post and stroll is on one surface", function()
  for _, size in ipairs({ { slots = 26, doors = 0 }, { slots = 45, doors = 2 } }) do
    local p = Plan.new(size)
    for _, at in ipairs(stops(p)) do ok(p.surface_at(at.x, at.y), at.name) end
    for id, who in pairs(p.people) do
      if who.walk then
        local a, b = who.walk[1], who.walk[2]
        eq(p.surface_at(a.x, a.y), p.surface_at(b.x, b.y), id)
        near(Floor.reach(p, a.x, a.y, b.x, b.y), math.abs(b.x - a.x), 1e-6, id)
      end
    end
  end
end)

test("npc hall: nobody stops in front of a plaque, a door, a way through or a stair's foot", function()
  local doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } })
  local slots = {}
  for i = 1, 26 do slots[i] = { display = { pieceId = "0123456789", title = "Jiji Learns to Fish by the Old Lily Pond", canvas = { w = 2.05, h = 2.9 } } } end
  local scene = require("lua.hall_scene").build { plan = plan, slots = slots, total = 26, member = true, doors = doors }
  local HALF, HIGH = 35 * U, 82 * U
  for _, at in ipairs(stops(plan)) do
    for _, it in ipairs(scene.items) do
      if it.portal or it.to and not it.guide or it.name == "plaque" or it.key == "door" then
        ok(math.abs(it.x - at.x) >= it.w / 2 + HALF or it.y - it.h / 2 >= at.y + HIGH or it.y + it.h / 2 <= at.y, at.name .. " hides " .. it.key)
      end
    end
    for _, s in ipairs(plan.surfaces) do
      ok(not s.stair or math.abs(s.x0 - at.x) > HALF or s.y0 ~= at.y, at.name .. " blocks the stair")
    end
  end
end)

test("npc hall: the local face starts beside the visitor, walks to its stroll and never jumps but through a doorway", function()
  for n, at in ipairs({ plan.places.bluewest, plan.stances[7], plan.places.cafe }) do
    local c = cast(function() return (n - 1) / 3 end)
    local id = ({ "pip", "bram", "button" })[n]
    local e = by_id(c:update(0, 0, CLOCK, at.x, at.y))[id]
    ok(e, id .. " came")
    ok(math.abs(e.x - at.x) > 60 * U and math.abs(e.x - at.x) < 147 * U, "beside the visitor"); eq(e.y, at.y)
    local x, y, through, i, kinds = e.x, e.y, 0, 0, ""
    while e.t == 0 and i < 30 * 300 do
      i = i + 1
      c:update(1 / 30, i * 1000 / 30, CLOCK, plan.places.gift.x, 0)
      ok(Floor.contains(plan, e.x, e.y), id .. " off the floor")
      if math.abs(e.x - x) + math.abs(e.y - y) > 0.06 then
        through = through + 1
        local arrived
        for _, p in ipairs(plan.portals) do
          if p.arrive.x == e.x and p.arrive.y == e.y then
            for _, q in ipairs(plan.portals) do arrived = arrived or q.id == p.to and math.abs(q.x - x) + math.abs(q.y - y) < 0.06 end
            kinds = kinds .. p.kind .. " "
          end
        end
        ok(arrived, id .. " jumped")
      end
      x, y = e.x, e.y
    end
    ok(e.t > 0, id .. " reached the stroll"); ok(through > 0, id .. " came through a doorway")
    ok(e.facing == 1 or e.facing == -1, id .. " faces a way")
    -- Next door, over the balcony's join or the cafe's, the floor runs on: never by an arch, which would show as a jump.
    if n > 1 then eq(kinds, "side ") end
  end
end)

test("npc hall: near is measured on foot, and talking holds a face turned to the visitor", function()
  local c = cast()
  local p = plan.people.percy
  eq(by_id(c:update(0.1, 0, CLOCK, p.x + 400 * U, p.y)).percy.emote, nil)
  eq(c.posts[1].talks, false, "too far off to talk")
  local percy = by_id(c:update(0.1, 100, CLOCK, p.x + 90 * U, p.y)).percy
  eq(percy.emote, "👋"); eq(percy.facing, 1); eq(percy.talks, true)
  eq(by_id(c:update(0.1, 3000, CLOCK, p.x + 9, p.y)).percy.facing, -1, "turns back to the door")

  local e
  for _, id in ipairs({ "opal", "sorrel" }) do if c.people[id] then e = c.people[id] end end
  local x, y = e.x, e.y
  for i = 1, 20 do
    c:update(0.1, 4000 + i * 100, CLOCK + i * 100, e.x - 1, e.y, e.id)
    eq(e.x, x); eq(e.y, y); eq(e.facing, -1); eq(e.sheet, "idle"); eq(e.emote, nil)
  end
end)

test("npc hall: someone on the balcony and a visitor on the floor right below do not meet, and are drawn apart", function()
  local deck = plan.stances[7]
  ok(Floor.contains(plan, deck.x, 0), "there is floor below")
  local function percy_seen_from(y)
    local above = setmetatable({ people = setmetatable({ percy = { x = deck.x, y = deck.y } }, { __index = plan.people }) }, { __index = plan })
    local c = HallCast.new(function() return 0 end)
    c:set_plan(above)
    c.taken = { pip = true, bram = true, button = true }
    return by_id(c:update(0.1, 0, CLOCK, deck.x, y)).percy
  end
  local below = percy_seen_from(0)
  eq(below.talks, false); eq(below.emote, nil)
  local beside = percy_seen_from(deck.y)
  eq(beside.talks, true); eq(beside.emote, "👋")
  ok(beside.z > Plan.Z.stair and beside.z < Plan.Z.rail, "behind the rail")
  for _, e in ipairs(cast():update(0.1, 0, CLOCK, door.x, door.y)) do
    if not e.behind_desk then ok(e.z > Plan.Z.stair and e.z < Plan.Z.figure, e.id .. " is in front of the stair, behind the visitor") end
  end
end)

test("npc hall: across the Fun Zone's join with the balcony people are as near as they look", function()
  local fun, great, up = plan.by_id.fun, plan.by_id.great, Plan.UPSTAIRS
  local moved = setmetatable({ people = setmetatable({ percy = { x = fun.x1 - 40 * U, y = up } }, { __index = plan.people }) }, { __index = plan })
  local c = HallCast.new(function() return 0 end)
  c:set_plan(moved)
  c.taken = { pip = true, bram = true, button = true }
  local percy = by_id(c:update(0.1, 0, CLOCK, great.x0 + 40 * U, up)).percy
  eq(percy.talks, true); eq(percy.emote, "👋"); eq(percy.facing, 1, "turned to the visitor over the join")
  eq(by_id(c:update(0.1, 100, CLOCK, great.x0 + 40 * U, 0)).percy.talks, false, "not from the hall below")
end)

test("npc hall: Ochre and Sothebys stand behind their desks, and only show above them", function()
  local got = by_id(cast():update(0.1, 0, CLOCK, door.x, door.y))
  for id, desk in pairs({ bun = "gift-shop", sprig = "sothebys-desk" }) do
    local e = got[id]
    for _, s in ipairs(plan.stands) do
      if s.id == desk then ok(e.z < s.z and e.z > Plan.Z.label, id .. " in front of the desk") end
    end
    local _, feet = Plan.world(e.x, e.y, e.lift)
    ok(feet < e.counter_top and feet + e.scale * 0.68 > e.counter_top + 36 * U, id .. " shows above the counter")
    ok(e.hide_shadow)
  end
end)

test("npc hall: an update makes no garbage", function()
  local c = cast()
  for i = 1, 100 do c:update(1 / 60, i * 16, CLOCK, door.x, door.y) end
  collectgarbage("collect"); collectgarbage("stop")
  local before = collectgarbage("count")
  for i = 1, 10000 do c:update(1 / 60, 1600 + i * 16, CLOCK, door.x, door.y) end
  local made = collectgarbage("count") - before
  collectgarbage("restart")
  ok(made < 64, ("%.1f KB in 10000 updates"):format(made)) -- LuaJIT's own traces
end)

test("npc hit: where two faces meet, the nearer one takes the tap", function()
  NpcHit.begin()
  NpcHit.add("percy", 100, 100, 100, 100, nil, 5)
  NpcHit.add("kip", 110, 100, 100, 100, nil, 2)
  eq(NpcHit.pick(105, 100), "percy")
  NpcHit.begin()
  eq(NpcHit.pick(105, 100), nil)
end)

test("npc hit: the hall's boxes are in world units, picked through the camera that drew them", function()
  local S = { css_w = 390, css_h = 844 }
  for _, cy in ipairs({ 10, 55 }) do
    NpcHit.begin({ x = 40, y = cy, w = 16.5, h = 35.7 })
    NpcHit.add("percy", 44, cy + 5, 2, 2)
    local at = { screen_x = (4 / 16.5 + 0.5) * 780, screen_y = (5 / 35.7 + 0.5) * 1688 }
    eq(NpcHit.pick_screen(at, 780, 1688, S), "percy")
    at.screen_y = at.screen_y + 1.1 / 35.7 * 1688
    eq(NpcHit.pick_screen(at, 780, 1688, S), nil)
  end
  NpcHit.begin()
end)

test("npc hall: a new door assignment replaces the same local face", function()
  local c = cast()
  local first = by_id(c:update(0.1, 0, CLOCK, door.x, door.y))
  ok(first.pip and not first.pip.guide)
  c:set_guides({ WADE, { npc = "pip", fx = door.x, fy = door.y, facing = -1 } })
  local out = by_id(c:update(0.1, 100, CLOCK + 100, door.x, door.y))
  ok(out.pip and out.pip.guide)
  ok(out.bram and not out.bram.guide)
  eq(out.pip.x, door.x); eq(out.pip.y, door.y)
end)
