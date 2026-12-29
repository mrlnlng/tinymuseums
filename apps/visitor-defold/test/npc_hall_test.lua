-- lua/npc_hall.lua: the hall's residents on the real floor plan.
local HallCast = require "lua.npc_hall"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local NpcHit = require "lua.npc_hit"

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
    local pb = by_id(b:update(0.016, 5, clock, 20, 60))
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

test("npc hall: Opal walks straight up and down and keeps her side", function()
  local c, up, down = cast(), false, false
  local y
  for i = 0, 20 * 60 * 4 do
    local e = by_id(c:update(0.25, i * 250, CLOCK + i * 250, door.x, door.y)).opal
    if e and c.people.opal.on then
      eq(e.facing, 1)
      if y and e.sheet == "walk" then up, down = up or e.y > y, down or e.y < y end
      y = e.y
    end
  end
  ok(up and down)
end)

test("npc hall: every post and every step of a walk is on the floor", function()
  for _, size in ipairs({ { slots = 26, doors = 0 }, { slots = 45, doors = 2 } }) do
    local p = Plan.new(size)
    for id, who in pairs(p.people) do
      for k = 0, 40 do
        local a, b = who.walk and who.walk[1] or who, who.walk and who.walk[2] or who
        ok(Floor.free(p, a.x + (b.x - a.x) * k / 40, a.y + (b.y - a.y) * k / 40), id .. " at " .. k)
      end
    end
  end
end)

test("npc hall: the local face starts beside the visitor, reaches its stroll over free floor and never jumps", function()
  for n, at in ipairs({ door, plan.places.gift, plan.places.bluewest }) do
    local c = cast(function() return (n - 1) / 3 end)
    local id = ({ "pip", "bram", "button" })[n]
    local e = by_id(c:update(0, 0, CLOCK, at.x, at.y))[id]
    ok(e, id .. " came")
    ok(math.abs(e.x - at.x) >= 0.8 and math.abs(e.x - at.x) <= 2.01, "beside the visitor"); eq(e.y, at.y)
    local x, y = e.x, e.y
    for i = 1, 6000 do
      c:update(1 / 30, i * 1000 / 30, CLOCK, -100, -100)
      ok(Floor.free(plan, e.x, e.y), id .. " off the floor")
      ok(math.abs(e.x - x) + math.abs(e.y - y) < 0.06, id .. " jumped")
      x, y = e.x, e.y
    end
    ok(e.t > 0, id .. " reached the stroll")
  end
end)

test("npc hall: near is measured over the floor, and talking holds a face turned to the visitor", function()
  local c = cast()
  local p = plan.people.percy
  eq(by_id(c:update(0.1, 0, CLOCK, p.x, p.y - 4)).percy.emote, nil) -- same x, further down the floor
  local percy = by_id(c:update(0.1, 100, CLOCK, p.x + 1, p.y - 1)).percy
  eq(percy.emote, "👋"); eq(percy.facing, 1)
  eq(by_id(c:update(0.1, 3000, CLOCK, p.x + 9, p.y)).percy.facing, -1, "turns back to the door")

  local e
  for _, id in ipairs({ "opal", "sorrel" }) do if c.people[id] then e = c.people[id] end end
  local x, y = e.x, e.y
  for i = 1, 20 do
    c:update(0.1, 4000 + i * 100, CLOCK + i * 100, e.x - 3, e.y, e.id)
    eq(e.x, x); eq(e.y, y); eq(e.facing, -1); eq(e.sheet, "idle"); eq(e.emote, nil)
  end
end)

test("npc hall: Ochre and Sothebys stand behind their desks, and only show above them", function()
  local got = by_id(cast():update(0.1, 0, CLOCK, door.x, door.y))
  for id, desk in pairs({ bun = "gift-shop", sprig = "sothebys-desk" }) do
    local e = got[id]
    for _, s in ipairs(plan.stands) do
      if s.id == desk then ok(Plan.z(e.y) < Plan.z(s.y), id .. " in front of the desk") end
    end
    local _, feet = Plan.world(e.x, e.y, e.lift)
    ok(feet < e.counter_top and feet + e.scale * 0.68 > e.counter_top + 0.5, id .. " shows above the counter")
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
