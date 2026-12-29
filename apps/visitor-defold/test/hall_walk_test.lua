-- Walking the hall in two directions, and the camera that follows (lua/hall_walk.lua).
local Walk = require "lua.hall_walk"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Camera = require "lua.hall_camera"
local DT = 1 / 60

local function near(a, b, slack, msg)
  assert(math.abs(a - b) <= (slack or 1e-6), (msg or "") .. " expected " .. b .. ", got " .. a)
end
local function walker(place)
  local plan = Plan.new { slots = 26, doors = 0 }
  local t = Walk.new(plan)
  local vw, vh = Camera.view(1366, 768, 768)
  t:set_view(vh / 768, vw, vh)
  local p = plan.places[place or "entrance"]
  t:reset(p.x, p.y)
  return t, plan
end
local function run(t, seconds)
  for _ = 1, math.ceil(seconds / DT) do
    t:update(DT)
    assert(Floor.free(t.plan, t.x, t.y), ("left the floor at %.2f, %.2f"):format(t.x, t.y))
  end
end

test("hall walk: a key walks that way at full speed at once, and stops when let go", function()
  local t = walker()
  local x, y = t.x, t.y
  t:key("up", true)
  t:update(DT)
  assert(t.y > y, "the first frame already moves")
  run(t, 1)
  near(t.x, x)
  near(t.velocity_y, Walk.SPEED, 0.01)
  t:key("up", false)
  run(t, 0.4)
  near(t.velocity_y, 0)
end)

test("hall walk: two keys together are no faster than one", function()
  local t = walker("entrance")
  t:key("up", true) t:key("right", true)
  local x, y = t:direction()
  near(math.sqrt(x * x + y * y), 1)
end)

test("hall walk: the page's stick points down the page, the floor up it", function()
  local t = walker()
  t.analog_x, t.analog_y = 0, -0.5
  local _, y = t:direction()
  near(y, 0.5)
end)

test("hall walk: held against a wall for a while, in every direction, nobody leaves the floor", function()
  for _, name in ipairs { "entrance", "hero", "cafe", "gift", "odyssey" } do
    for _, keys in ipairs { { "up" }, { "down" }, { "left" }, { "right" }, { "up", "left" }, { "down", "right" } } do
      local t = walker(name)
      for _, k in ipairs(keys) do t:key(k, true) end
      run(t, 3)
    end
  end
end)

test("hall walk: a tap walks round the walls to the spot, even in another room", function()
  local t, plan = walker()
  local goal = plan.places.gift
  assert(t:go(goal.x, goal.y))
  run(t, 30)
  near(t.x, goal.x, 0.05) near(t.y, goal.y, 0.05)
  assert(not t.walking)
end)

test("hall walk: a key takes over from a tap", function()
  local t, plan = walker()
  t:go(plan.places.gift.x, plan.places.gift.y)
  run(t, 0.5)
  t:key("down", true)
  t:update(DT)
  assert(not t.walking and not t.legs)
end)

test("hall walk: a held visitor walks there, stays, and does not steer until let go", function()
  local t, plan = walker()
  local goal = plan.places.cafe
  t:hold(goal.x, goal.y, true)
  assert(not t:is_held())
  run(t, 30)
  assert(t:is_held())
  t:key("left", true)
  run(t, 0.5)
  near(t.x, goal.x, 0.05)
  t:hold()
  run(t, 0.5)
  assert(t.x < goal.x - 0.5)
end)

test("hall walk: dragging the view moves it with the finger, and the visitor comes after", function()
  local t, plan = walker("hero")
  local cx, x = t.camera_x, t.x
  t:press(700, 300)
  t:drag(500, 300)
  t:update(DT)
  near(t.camera_x, cx + 200 * t.world_per_pixel, 0.01)
  t:release()
  run(t, 3)
  assert(t.x > x + 0.5, "the visitor follows")
end)

test("hall walk: the opening walk keeps input off until it ends", function()
  local t, plan = walker()
  local p = plan.places.entrance
  t:play_intro(p.x, p.y, p.x, p.y + 6)
  t:key("left", true) t.introducing = true -- a key ends it, so put it back
  t:update(DT)
  near(t.x, p.x)
  t:release_keys()
  run(t, 5)
  assert(not t:locked())
  near(t.y, p.y + 6, 0.05)
end)

test("hall walk: the camera settles with the feet where they belong, away from the building's edges", function()
  local t, plan = walker("hero")
  run(t, 2)
  local wx, wy = Plan.world(t.x, t.y)
  local tx, ty = Camera.target(plan, wx, wy, t.view_width, t.view_height)
  near(t.camera_x, tx, 1e-3) near(t.camera_y, ty, 1e-3)
end)

test("hall walk: standing still counts as idle, walking does not", function()
  local t = walker()
  run(t, 1)
  assert(t.idle_seconds > 0.9)
  t:key("up", true)
  t:update(DT)
  near(t.idle_seconds, 0)
end)
