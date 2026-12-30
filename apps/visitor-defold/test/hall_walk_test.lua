local Walk = require "lua.hall_walk"
local Plan = require "lua.hall_plan"
local U = Plan.U
local plan = Plan.new { slots = 26, doors = 0 }
local great, green = plan.rooms[2], plan.rooms[3]

local function walker(rx, height)
  local t = Walk.new(plan)
  t:reset(great.x0 + rx * U, (height or 0) * U)
  return t
end

local function run(t, seconds, rate)
  rate = rate or 60
  for i = 1, math.floor(seconds * rate + 0.5) do t:update(1 / rate) end
end

test("hall walk: the floor continues under the deck and only Space jumps", function()
  local t = walker(616)
  t:key("right", true)
  run(t, 2)
  near(t.x, great.x0 + 1216 * U)
  near(t.y, 0)
  assert(not t.at_portal)
  assert(t:jump())
  run(t, 0.2)
  assert(t.height > 0)
end)

test("hall walk: up and diagonal climb, pause and reverse across the landing", function()
  for _, diagonal in ipairs({false, true}) do
    local t = walker(616)
    t:key("right", diagonal)
    t:key("up", true)
    run(t, 0.8)
    assert(t.y > 0 and not t:take_jump())
    t:release_keys()
    local x, y = t.x, t.y
    run(t, 0.5)
    near(t.x, x)
    near(t.y, y)
    t:key("down", true)
    run(t, 1)
    near(t.y, 0)
    t:reset(great.x0 + 616 * U, 0)
    t:release_keys()
    t:key("up", true)
    run(t, 3)
    near(t.y, 280 * U)
    t:release_keys()
    t:key("down", true)
    run(t, 3)
    near(t.y, 0)
  end
end)

test("hall walk: stick, drag and a quick key press cancel a pending tap", function()
  for _, mode in ipairs({"stick", "drag", "key"}) do
    local t = walker(616)
    local pending = true
    t.on_cancel = function() pending = false end
    assert(t:go(great.x0 + 1400 * U, 0))
    if mode == "stick" then t.analog_y = -1
    elseif mode == "drag" then
      t:set_view(U, 1700 * U, 1000 * U)
      t:press(100, 200)
      t:drag(100, 100)
      t:release()
    else
      t:key("left", true)
      t:key("left", false)
    end
    run(t, 0.2)
    assert(not pending and not t.walking)
    if mode == "key" then near(t.x, great.x0 + 616 * U) else assert(t.y > 0) end
  end
end)

test("hall walk: a portal consumes held input until release", function()
  local t = walker(1570)
  local id = t.at_portal.id
  t:key("right", true)
  assert(t:use_portal(id))
  local x = t.x
  assert(x > green.x0 and not t:use_portal("green-arch"))
  run(t, 1)
  near(t.x, x)
  t:key("right", false)
  t:key("right", true)
  run(t, 0.1)
  assert(t.x > x)
end)

test("hall walk: a tapped route enters once and finishes in the next room", function()
  local t = walker(1440)
  local entries = 0
  t.on_enter = function(p) eq(p.id, "great-arch") entries = entries + 1 end
  local target = green.x0 + 490 * U
  assert(t:go(target, 0))
  run(t, 5)
  eq(entries, 1)
  near(t.x, target)
  assert(not t.walking)
end)

test("hall walk: same partial climb and portal route at 30 and 120 Hz", function()
  for _, tap in ipairs({false, true}) do
    local function travel(hz)
      local t = walker(tap and 1440 or 616)
      if tap then t:go(green.x0 + 490 * U, 0) else t:key("up", true) end
      run(t, 1.2, hz)
      return t
    end
    local a, b = travel(30), travel(120)
    near(a.x, b.x, 1e-6)
    near(a.y, b.y, 1e-6)
  end
end)

test("hall walk: intro, hold, seat nudge, suspension and background gap", function()
  local t = walker(200)
  local goal = great.x0 + 400 * U
  t:play_intro(t.x, t.y, goal, 0)
  assert(t:locked() and not t:jump())
  run(t, 1)
  near(t.x, goal)
  assert(not t:locked())
  t:hold(goal + 100 * U, 0, true)
  t:set_suspended(true)
  run(t, 1)
  near(t.x, goal)
  t:set_suspended(false)
  t:key("right", true)
  run(t, 1)
  assert(t:is_held() and not t:go(goal, 0) and t.nudged)
  near(t.x, goal + 100 * U)
  t:stand()
  local x = t.x
  t:update(20)
  assert(t.x > x and t.x - x <= Walk.SPEED * 0.051)
  t:release_keys()
  run(t, 1)
  assert(t.idle_seconds > 0)
end)

test("hall walk: stick must return to neutral after a portal", function()
  local t = walker(1570)
  t:analog(1)
  assert(t:use_portal("great-arch"))
  local x = t.x
  run(t, 0.5)
  near(t.x, x)
  t:analog(0)
  t:update(1 / 60)
  t:analog(1)
  run(t, 0.1)
  assert(t.x > x)
end)

test("hall walk: a drag cannot look beyond the current room", function()
  local t = walker(200)
  t:set_view(U, 660 * U, 1300 * U)
  t:press(0, 0)
  t:drag(-50000, 0)
  t:release()
  t:update(1 / 30)
  assert(t.camera_x >= great.x0 and t.camera_x <= great.x1)
  assert(math.abs(t.x - t.camera_x) < t.view_width / 2)
end)

test("hall walk: tap from below Ponyo climbs, the back door stays upstairs", function()
  local t = walker(1120)
  assert(not t.at_portal and not t:use_portal("great-back"))
  local stance = plan.stances[7]
  assert(t:go(stance.x, stance.y))
  run(t, 6)
  near(t.x, stance.x)
  near(t.y, stance.y)
  t:reset(great.x0 + 1120 * U, 280 * U)
  eq(t.at_portal.id, "great-back")
  assert(t:use_portal("great-back"))
  eq(t.room.id, "green")
  near(t.y, 280 * U)
end)

test("hall walk: a new tap or a direction drops what the last tap was for, and a hall without this room starts over", function()
  local Real = require "lua.hall_plan"
  local big, small = Real.new { slots = 27, doors = 0 }, Real.new { slots = 26, doors = 0 }
  local t, dropped = Walk.new(big), 0
  t.on_cancel = function() dropped = dropped + 1 end
  local e = big.places.entrance
  t:reset(e.x, e.y)
  ok(t:go(e.x + 1, e.y)); eq(dropped, 1)
  t:set_plan(small); eq(dropped, 1); near(t.x, e.x)
  local far = big.stances[26]
  t:set_plan(big); t:reset(far.x, far.y); t:set_plan(small)
  eq(dropped, 2); near(t.x, e.x); near(t.y, e.y)
end)
