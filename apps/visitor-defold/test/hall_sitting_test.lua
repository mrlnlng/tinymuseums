local Sitting = require "lua.hall_sitting"
local Walk = require "lua.hall_walk"
local Camera = require "lua.hall_camera"
-- The hall as lua/hall_scene.lua builds it, with one painting and the two room doors.
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = 1, doors = 0 }
local scene = require("lua.hall_scene").build { plan = plan, total = 1, member = true, member_sign = { label = "Juniper and Otto's Den" },
  slots = { { display = { pieceId = "0123456789", title = "Jiji Learns to Fish", canvas = { w = 2.05, h = 2.9 } } } },
  doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } }) }
local b3 = scene.by_key.b3
local at = b3.approach

local function visitor(x, y)
  local t = Walk.new(plan)
  local vw, vh = Camera.view(1366, 768, 768)
  t:set_view(vh / 768, vw, vh)
  t:reset(x, y)
  return t, { x = 0, y = 0, w = vw, h = vh }
end
local function run(t, s, view, seconds, can_sit)
  local events = {}
  for _ = 1, math.floor(seconds * 60) do
    t:update(1 / 60)
    view.x, view.y = t.camera_x, t.camera_y
    local e = s:update(1 / 60, t, view, can_sit ~= false)
    if e then events[#events + 1] = e end
  end
  return events
end

test("sitting: a tap walks to the beanbag, hops on and sits; a second tap gets up (sitting.ts)", function()
  local t, view = visitor(at.x - 5, at.y - 2)
  local s = Sitting.new(b3)
  eq(s:tap(t, false), false)
  eq(s:tap(t, true), true); eq(s.state, "approaching"); near(t.held_at.x, at.x); near(t.held_at.y, at.y)
  eq(t:jump(), false)
  local events = run(t, s, view, 4)
  eq(events[1], "hop"); eq(s.state, "seated"); eq(s:seated(), true)
  near(s.perch.x, b3.x + (0.228 - 0.5) * b3.w); near(s.perch.y, b3.y); near(s.perch.height, 0.589 * b3.h)
  ok(s.perch.z > b3.z, "in front of the beanbag")
  near(t.x, at.x); near(t.y, at.y)
  eq(s:tap(t, true), true); eq(s.state, "leaving")
  run(t, s, view, 1)
  eq(s.state, "free"); eq(s.perch, nil); eq(t.held_at, nil)
end)

test("sitting: the hop starts from the visitor's own feet", function()
  local t, view = visitor(at.x, at.y)
  local s = Sitting.new(b3)
  s:tap(t, true)
  t:update(1 / 60)
  s:update(1e-6, t, view, true)
  local x, y = Plan.world(at.x, at.y, Sitting.STAND_H / 2)
  near(s.perch.x, x, 1e-3); near(s.perch.y, y, 1e-3); near(s.perch.height, Sitting.STAND_H, 1e-3)
end)

test("sitting: resting near the board sits down by itself, with the camera on the visitor; a key gets up", function()
  local t, view = visitor(at.x - 5, at.y - 2)
  local s = Sitting.new(b3)
  run(t, s, view, 9)
  eq(s.state, "free")
  run(t, s, view, 4)
  eq(s.state, "seated"); eq(t.following, true)
  t:key("right", true)
  run(t, s, view, 1)
  eq(s.state, "free")
end)

test("sitting: resting far away does not; the seat going out of view gets the visitor up", function()
  local t, view = visitor(plan.places.entrance.x, plan.places.entrance.y)
  local s = Sitting.new(b3)
  run(t, s, view, 12)
  eq(s.state, "free")
  t, view = visitor(at.x, at.y)
  s:tap(t, true)
  run(t, s, view, 2)
  eq(s.state, "seated")
  view.y = view.y + 40
  s:update(1 / 60, t, view, true)
  eq(s.state, "leaving")
end)

test("sitting: resting in the room behind the wall does not sit down, and the seat is on a surface", function()
  ok(plan.surface_at(at.x, at.y))
  local cafe = plan.places.cafe
  local t, view = visitor(cafe.x, cafe.y)
  local s = Sitting.new(b3)
  run(t, s, view, 12)
  eq(s.state, "free")
end)

test("sitting: someone else on the seat keeps the visitor off it; the beanbag's art (guestboard.ts)", function()
  local t = visitor(at.x, at.y)
  local s = Sitting.new(b3, { taken = function() return true end, claim = function() end })
  eq(s:tap(t, true), true); eq(s.state, "free")
  ok(s:on_beanbag(0.2, 0.5)); ok(not s:on_beanbag(0.2, 0.7)); ok(not s:on_beanbag(0.5, 0.3))
end)

test("sitting: the cup sits in the paw on the sitting art (config.ts matcha.held.sit)", function()
  local c = Sitting.cup_on({ x = 10, y = 0.893, height = 1.455 })
  local k = 1.455 / 632
  near(c.x, 10 + (455 - 257.5) * k); near(c.y, 0.893 - (405 - 316) * k); near(c.width, 146 * k); eq(c.rotation, -10)
end)

test("hall sitting: a seated visitor gets up for a drag or a tap on the floor, and can then walk", function()
  for _, how in ipairs { "drag", "tap" } do
    local t, view = visitor(at.x, at.y)
    local s = Sitting.new(b3)
    ok(s:tap(t, true)); run(t, s, view, 2)
    eq(s.state, "seated")
    if how == "tap" then t:go(at.x - 5, at.y) else t:press(300, 300); t:drag(320, 300); t:release() end
    run(t, s, view, 1)
    eq(s.state, "free", how)
    ok(t:go(at.x - 5, at.y), "and the floor answers again")
  end
end)

test("hall sitting: a second tap on the way to the beanbag stops the walk", function()
  local t, view = visitor(at.x - 12, at.y)
  local s = Sitting.new(b3)
  s:tap(t, true); run(t, s, view, 0.3); s:tap(t, true)
  local x = t.x
  run(t, s, view, 1)
  near(t.x, x, 0.01); eq(s.state, "free")
end)

test("sitting: a door or map trip chosen from the beanbag, or on the way to it, is walked to its end", function()
  for _, seconds in ipairs { 4, 0.3 } do
    local t, view = visitor(at.x - 5, at.y - 2)
    local s = Sitting.new(b3)
    s:tap(t, true)
    run(t, s, view, seconds)
    local to = plan.places.pond
    t:hold(to.x, to.y, true)
    run(t, s, view, 0.1)
    eq(s.state, "free") eq(s.perch, nil)
    run(t, s, view, 60, false)
    near(t.x, to.x) near(t.y, to.y) eq(t:is_held(), true)
  end
end)

test("sitting: a wheel or a tap on the floor on the way calls the walk to the beanbag off", function()
  local t, view = visitor(at.x - 5, at.y - 2)
  local s = Sitting.new(b3)
  s:tap(t, true)
  run(t, s, view, 0.3)
  t:go(at.x - 8, at.y)
  run(t, s, view, 0.1)
  eq(s.state, "free") eq(t.held_at, nil)
end)

test("sitting: someone resting at either end of a stair, on it, or on another floor stays there", function()
  local s = plan.stairs[2]
  for _, place in ipairs { { s.top_x, s.top_y }, { s.top_x + 140 * Plan.U, s.top_y }, { s.x, 0 }, { plan.stairs[1].top_x, s.top_y } } do
    local t, view = visitor(place[1], place[2])
    local sit = Sitting.new(b3)
    run(t, sit, view, 12)
    eq(sit.state, "free") near(t.x, place[1], 1e-9)
  end
  local t, view = visitor(s.x, 0)
  t:key("up", true) run(t, Sitting.new(b3), view, 1) t:key("up", false)
  local sit, y = Sitting.new(b3), t.y
  run(t, sit, view, 12)
  eq(sit.state, "free") eq(t.y, y)
end)
