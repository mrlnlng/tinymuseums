local Sitting = require "lua.hall_sitting"
local Traversal = require "lua.traversal"

local function run(t, s, seconds, can_sit)
  local events = {}
  for _ = 1, math.floor(seconds * 60) do
    t:update(1 / 60, -10, 200)
    local e = s:update(1 / 60, t, t.camera_x, 2, can_sit ~= false)
    if e then events[#events + 1] = e end
  end
  return events
end

test("sitting: a tap walks to the beanbag, hops on and sits; a second tap gets up (sitting.ts)", function()
  local t = Traversal.new(); t:reset(100)
  local s = Sitting.new(100)
  eq(s:tap(t, false), false)
  eq(s:tap(t, true), true); eq(s.state, "approaching"); eq(t.held_at, 100 - 1.119)
  eq(t:jump(), false)
  local events = run(t, s, 3)
  eq(events[1], "hop"); eq(s.state, "seated"); eq(s:seated(), true)
  near(s.perch.y, 0.893); near(s.perch.height, 1.455); near(t.x, 100 - 1.119)
  eq(s:tap(t, true), true); eq(s.state, "leaving")
  run(t, s, 1)
  eq(s.state, "free"); eq(s.perch, nil); eq(t.held_at, nil)
end)

test("sitting: resting near the board sits down by itself, with the camera on the visitor; a key gets up", function()
  local t = Traversal.new(); t:reset(95)
  local s = Sitting.new(100)
  run(t, s, 9)
  eq(s.state, "free")
  run(t, s, 4)
  eq(s.state, "seated"); eq(t.following, true); near(t.camera_x, t.x)
  t:key("right", true)
  run(t, s, 1)
  eq(s.state, "free")
end)

test("sitting: someone else on the seat keeps the visitor off it; the beanbag's art (guestboard.ts)", function()
  local t = Traversal.new(); t:reset(100)
  local s = Sitting.new(100, { taken = function() return true end, claim = function() end })
  eq(s:tap(t, true), true); eq(s.state, "free")
  ok(s:on_beanbag(0.2, 0.5)); ok(not s:on_beanbag(0.2, 0.7)); ok(not s:on_beanbag(0.5, 0.3))
end)

test("sitting: the cup sits in the paw on the sitting art (config.ts matcha.held.sit)", function()
  local c = Sitting.cup_on({ x = 10, y = 0.893, height = 1.455 })
  local k = 1.455 / 632
  near(c.x, 10 + (455 - 257.5) * k); near(c.y, 0.893 - (405 - 316) * k); near(c.width, 146 * k); eq(c.rotation, -10)
end)
