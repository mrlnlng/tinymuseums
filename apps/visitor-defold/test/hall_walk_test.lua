-- Walking the hall (lua/hall_walk.lua): every way between rooms, by keys and by tap, with nothing leaping on screen.
local Walk = require "lua.hall_walk"
local Plan = require "lua.hall_plan"
local Floor = require "lua.hall_floor"
local Camera = require "lua.hall_camera"
local Join = require "lua.hall_join"
local U, UP = Plan.U, Plan.UPSTAIRS
local plan = Plan.new { slots = 26, doors = 0 }
local R = plan.by_id
local SCREENS = { { 390, 844 }, { 844, 390 }, { 1366, 768 }, { 3440, 1440 } }
local portals = {}
for _, p in ipairs(plan.portals) do portals[p.id] = p end

local function view(t, size)
  local vw, vh = Camera.view(size[1], size[2], size[2])
  t:set_view(vh / size[2], vw, vh)
end
local function walker(x, y, size, in_plan)
  local t = Walk.new(in_plan or plan)
  view(t, size or SCREENS[3])
  t:reset(x, y or 0)
  return t
end
local function in_room(id, rx, up, size) return walker(R[id].x0 + rx * U, R[id].y0 + (up or 0) * U, size) end

-- What is on screen: how much of it is each room's, and where the room is.
local function rooms_seen(t)
  local strips = Join.strips(t.plan, { x = t.camera_x, y = t.camera_y, w = t.view_width, h = t.view_height }, t, t.crossing)
  if not strips.door then eq(strips[1].room, t.plan.room_at(t.x).id) eq(strips[1].dx, 0) end
  local over, out = 0, {}
  for _, s in ipairs(strips) do if s.over then over = s.alpha end end
  -- Through an arch the next room is only seen in the opening.
  local door = strips.door
  if door then over = door.alpha * math.min(1, 2 * door.half / t.view_width) end
  for _, s in ipairs(strips) do
    local seen = out[s.room] or { share = 0, at = s.dx - t.camera_x }
    out[s.room] = seen
    seen.share = seen.share + (s.over and over or 1 - over)
  end
  return out
end

local most = { visitor = 0, room = 0, share = 0 }
-- One frame, with everything that could be seen to leap checked: the visitor moves on screen no more than walking does,
-- the rooms slide no more than twice that and only the way the visitor walks, and no room appears or goes at once.
local function frame(t, dt)
  dt = dt or 1 / 60
  local walk = Walk.SPEED * dt + 1e-9
  local x, y, cx, up, sx, sy = t.x, t.y, t.camera_x, t.y + t.depth, t.x - t.camera_x, t.y + t.depth - t.camera_y
  local cy, seen, shift = t.camera_y, rooms_seen(t), 0
  local was = t.on_enter
  t.on_enter = function(p) shift = shift + portals[p.to].x - p.x if was then was(p) end end
  t:update(dt)
  t.on_enter = was
  local across, high = math.abs(t.x - t.camera_x - sx), math.abs(t.y + t.depth - t.camera_y - sy)
  ok(across <= walk, ("the visitor slips %.2f U across the view"):format(across / U))
  ok(high <= walk, ("the visitor slips %.2f U up the view"):format(high / U))
  ok(math.abs(t.y + t.depth - up) <= walk, "leaps up or down")
  local moved, scrolled = t.x - x - shift, t.camera_x - cx - shift
  ok(scrolled * moved >= -1e-9, "the view goes against the walk")
  ok(math.abs(scrolled) <= 2 * math.abs(moved) + 1e-9, ("the view moves %.2f U for %.2f U of walking"):format(scrolled / U, moved / U))
  near(t.camera_y - cy, t.y - y, 1e-9, "the view climbs with the feet")
  ok(math.abs(sx) <= t.view_width / 2 and math.abs(t.x - t.camera_x) <= t.view_width / 2, "out of view")
  for id, now in pairs(rooms_seen(t)) do
    local before = seen[id]
    if before then
      ok(math.abs(now.at - before.at) <= 2 * walk, id .. " leaps")
      ok(math.abs(now.share - before.share) <= 0.07 * 60 * dt, ("%s flashes %.3f"):format(id, math.abs(now.share - before.share)))
      most.room, most.share = math.max(most.room, math.abs(now.at - before.at)), math.max(most.share, math.abs(now.share - before.share))
    end
  end
  most.visitor = math.max(most.visitor, across)
end
-- How much dark past a closed wall is in view, in a room wide enough to fill it.
local function dark(t)
  local room = t.plan.room_at(t.x)
  local x0, x1 = Join.span(t.plan, room, Join.floor(room, t.y))
  if x1 - x0 < t.view_width then return 0 end
  return math.max(0, x0 - t.camera_x + t.view_width / 2, t.camera_x + t.view_width / 2 - x1)
end
local function run(t, seconds) for _ = 1, math.floor(seconds * 60 + 0.5) do frame(t) end end
local function still(t, seconds)
  local x, y, cx, cy, depth = t.x, t.y, t.camera_x, t.camera_y, t.depth
  for _ = 1, math.floor(seconds * 60) do
    frame(t)
    eq(t.x, x) eq(t.y, y) eq(t.camera_x, cx, "the view drifts") eq(t.camera_y, cy) eq(t.depth, depth)
  end
end
local KEY = { arch = "up", runner = "down", left = "left", right = "right" }

test("hall walk: every doorway both ways by a held key, which then does nothing until let go", function()
  local count = 0
  for _, size in ipairs(SCREENS) do
    for _, p in ipairs(plan.portals) do
      if p.kind ~= "stair" then
        count = count + 1
        local side = p.kind == "side"
        local entered = {}
        local x = p.x + (p.side == "left" and 100 or p.side == "right" and -100 or 60) * U
        local t = walker(x, p.y, size)
        t.on_enter = function(q) entered[#entered + 1] = q.id end
        local key = side and KEY[p.side] or KEY[p.kind]
        t:key(key, true)
        run(t, side and 1 or 1.2)
        eq(table.concat(entered, " "), p.id)
        eq(plan.room_at(t.x).id, portals[p.to].room) eq(t.y, p.y) eq(t.crossing, nil)
        if not side then
          near(t.x, portals[p.to].x, 1e-9) eq(t.depth, 0)
          still(t, 2)
          t:key(key, false) still(t, 0.5)
          -- Walking on eases the view back to its place.
          local away = t.x - plan.room_at(t.x).x0 < plan.room_at(t.x).x1 - t.x and "right" or "left"
          local past = dark(t)
          t:key(away, true)
          for _ = 1, 150 do frame(t) ok(dark(t) <= past + 1e-9, p.id .. " shows more past the wall") past = dark(t) end
          local want = Camera.target(plan, t.x, t.y, t.view_width, t.view_height)
          ok(math.abs(t.camera_x - want) < 60 * U, ("%s leaves the view %.0f U aside at %d px"):format(p.id, (t.camera_x - want) / U, size[1]))
        end
        t:release_keys() still(t, 0.5)
      end
    end
  end
  eq(count, 14 * #SCREENS)
end)

test("hall walk: every stair both ways by a held key, stopping half-way too", function()
  for _, size in ipairs(SCREENS) do
    for _, s in ipairs(plan.stairs) do
      local entered = 0
      local t = walker(s.x - 40 * U, 0, size)
      t.on_enter = function() entered = entered + 1 end
      t:key("up", true) run(t, 1)
      ok(t.y > UP / 2 and t.y < UP) eq(t.crossing ~= nil, s.room ~= s.to)
      t:key("up", false) still(t, 1)
      t:key("up", true) run(t, 1.5)
      eq(t.y, UP) near(t.x, s.top_x, 1e-9) eq(t.crossing, nil) eq(entered, s.room == s.to and 0 or 1)
      still(t, 1) eq(t.depth, 0, "the key held at the top does no more")
      t:key("up", false) t:key("down", true) run(t, 2)
      eq(t.y, 0) near(t.x, s.x, 1e-9) eq(t.crossing, nil) eq(entered, s.room == s.to and 0 or 2)
      still(t, 1)
    end
  end
end)

test("hall walk: every way by a tapped path, entered once", function()
  for _, size in ipairs(SCREENS) do
    for _, p in ipairs(plan.portals) do
      local q = portals[p.to]
      local taken = {}
      local t = walker(p.x + (p.side == "right" and -300 or 300) * U, p.kind == "stair" and (p.side == "up" and 0 or UP) or p.y, size)
      t.on_enter = function(e) taken[#taken + 1] = e.id end
      local gx, gy = Floor.nearest(plan, q.x + (q.side == "right" and -250 or 250) * U, p.kind == "stair" and (p.side == "up" and UP or 0) or p.y)
      ok(t:go(gx, gy))
      local frames = 0
      while t.walking do frame(t) frames = frames + 1 ok(frames < 900, p.id) end
      eq(table.concat(taken, " "), p.id) near(t.x, gx, 1e-9) near(t.y, gy, 1e-9) eq(t.depth, 0)
      still(t, 0.3)
    end
    local s = plan.stairs[1]
    for _, up in ipairs { true, false } do
      local t = walker(R.great.x0 + 300 * U, up and 0 or UP, size)
      ok(t:go(R.great.x0 + 590 * U, up and UP or 0))
      while t.walking do frame(t) end
      eq(t.y, up and UP or 0) eq(plan.room_at(s.x), plan.room_at(t.x))
    end
  end
end)

test("hall walk: one long tapped walk through the whole museum never leaps", function()
  for _, size in ipairs(SCREENS) do
    local t = in_room("foyer", 1190, 0, size)
    for _, id in ipairs { "cafe", "gift", "pond", "west", "east", "fun", "photo", "ochre", "hero", "entrance" } do
      local to = plan.places[id]
      ok(t:go(to.x, to.y), id)
      local frames = 0
      while t.walking do frame(t) frames = frames + 1 ok(frames < 6000, id) end
      near(t.x, to.x, 1e-9)
    end
  end
  ok(most.visitor <= Walk.SPEED / 60 + 1e-9 and most.share <= 0.07)
end)

test("hall walk: closed walls stop the whole body, in view, on every screen", function()
  for _, size in ipairs(SCREENS) do
    for _, d in ipairs(plan.destinations) do
      for name, side in pairs { left = -1, right = 1 } do
        local open = false
        for _, j in ipairs(plan.joins) do open = open or j.y == d.y and (side == 1 and j.left or side == -1 and j.right) == d.room end
        if not open then
          local edge = side == 1 and d.x1 or d.x0
          local t = walker(edge - side * 300 * U, d.y, size)
          t:key(name, true) run(t, 2)
          near(t.x, edge - side * 60 * U, 1e-9, d.id)
          ok(math.abs(t.x - t.camera_x) + 55 * U <= t.view_width / 2 + 1e-9, d.id .. " cut off")
          still(t, 0.3)
        end
      end
    end
  end
end)

test("hall walk: brushing past an arch or a stair does nothing, nor does a short push", function()
  local entered = 0
  local function watch(t) t.on_enter = function() entered = entered + 1 end return t end
  local t = watch(in_room("foyer", 200))
  t:key("right", true) run(t, 2)
  eq(entered, 0) eq(t.depth, 0)
  t = watch(in_room("foyer", 300)) t:key("right", true) t:key("up", true) run(t, 1.5)
  eq(entered, 0, "a slant past the arch")
  t = watch(in_room("foyer", 490)) t:key("up", true) run(t, 0.1) t:key("up", false) run(t, 0.5)
  eq(entered, 0) ok(t.depth > 0 and not t.crossing) still(t, 0.5)
  t = in_room("great", 1430) t:key("right", true) t:key("up", true) run(t, 1.5)
  eq(t.y, 0, "a slant past the stair")
end)

test("hall walk: up and down only move where the visitor is drawn", function()
  local t = in_room("west", 2210) t:key("up", true) run(t, 1)
  near(t.depth, 48 * U, 1e-9) eq(t.y, UP) ok(t.behind) ok(t.pace == 0)
  t:key("up", false) t:key("down", true) run(t, 0.1) ok(t.pace > 0) run(t, 1)
  near(t.depth, -7 * U, 1e-9) ok(not t.behind)
  t = in_room("cafe", 1600) t:key("up", true) run(t, 1)
  eq(t.depth, 0, "in front of the counter")
  t = in_room("cafe", 1080) t:key("up", true) run(t, 1) ok(t.behind) t:key("up", false) t:key("right", true) run(t, 1)
  eq(t.depth, 0, "comes forward to pass the counter")
end)

test("hall walk: an arch takes 0.95 s, and twice that with reduced motion", function()
  for _, slow in ipairs { false, true } do
    local t = in_room("foyer", 490)
    t.still = slow
    ok(t:use_portal("foyer-cafe") and t.crossing and t.crossing.k == 0) eq(t.crossing.from, "foyer-cafe") eq(t.crossing.to, "cafe-foyer")
    near(t.crossing.shift, portals["cafe-foyer"].x - portals["foyer-cafe"].x)
    ok(not t:use_portal("foyer-cafe") and not t:jump())
    run(t, slow and 1.85 or 0.9) ok(t.crossing)
    run(t, 0.1) eq(t.crossing, nil)
  end
end)

test("hall walk: the stick takes arches and stairs too, once each", function()
  local entered = 0
  local t = in_room("great", 1030)
  t.on_enter = function() entered = entered + 1 end
  t.analog_y = -1 run(t, 3)
  eq(entered, 1) eq(plan.room_at(t.x).id, "pond") eq(t.depth, 0)
  t = in_room("great", 1634)
  t.analog_y = -1 run(t, 0.4)
  ok(t.y > 60 * U, "climbs")
end)

-- Swipes the view by dx pixels in one go (the finger the other way), and lets go.
local function swipe(t, dx, dy) t:press(300, 300) t:drag(300 - dx, 300 + (dy or 0)) t:release() end

test("hall walk: a swipe moves the view under the finger at once, and the visitor walks after it at one speed", function()
  for _, size in ipairs(SCREENS) do
    for _, way in ipairs { -1, 1 } do
      local t = in_room("foyer", 1700, 0, size)
      local x, cx = t.x, t.camera_x
      swipe(t, way * 180)
      near(t.camera_x - cx, way * 180 * t.world_per_pixel, 1e-9) eq(t.x, x)
      local goal, frames = t.camera_x, 0
      while t.panned do
        local was = t.x
        t:update(1 / 60)
        frames = frames + 1
        eq(t.camera_x, goal, "the view stays where it was put")
        if t.panned then near(t.x - was, way * Walk.SPEED / 60, 1e-9, "one speed") end
        ok(frames < 600)
      end
      near(t.x, goal, 1e-9) still(t, 0.3)
    end
  end
end)

test("hall walk: a flick glides on and rests; a visitor left far behind waits just out of view", function()
  local t = in_room("foyer", 1000, 0, SCREENS[1])
  t:press(300, 300)
  for i = 1, 12 do t:drag(300 - 20 * i, 300) t:update(1 / 60) end
  local cx = t.camera_x
  t:release() ok(t:gliding() > 1)
  for _ = 1, 240 do
    t:update(1 / 60)
    ok(math.abs(t.x - t.camera_x) <= t.view_width / 2 + 70 * U + 1e-9, "too far behind")
    ok(math.abs(t.vx) <= Walk.SPEED + 1e-9, "never seen to run")
  end
  ok(t.camera_x > cx + 20 * U) eq(t:gliding(), 0) near(t.x, t.camera_x, 1e-9)
  -- On through a side doorway, and no further than the floor's end.
  local first = plan.room_at(t.x).id
  for _ = 1, 60 do swipe(t, 300) for _ = 1, 30 do t:update(1 / 60) end end
  for _ = 1, 300 do t:update(1 / 60) end
  ok(plan.room_at(t.x).id ~= first) eq(dark(t), 0) near(t.x, t.camera_x, 1e-9)
end)

test("hall walk: the wheel moves the view too; up and down swipes, and any inside an arch or on a stair, do nothing", function()
  local t = in_room("foyer", 1000)
  local cx = t.camera_x
  t:wheel(0, 200) ok(t.camera_x > cx) for _ = 1, 240 do t:update(1 / 60) end
  ok(t.x > R.foyer.x0 + 1050 * U) near(t.x, t.camera_x, 0.7)
  t = in_room("great", 1030) swipe(t, 0, -200) still(t, 1)
  t = in_room("foyer", 490) t:use_portal("foyer-cafe") run(t, 0.2) swipe(t, 200) run(t, 1)
  eq(plan.room_at(t.x).id, "cafe") near(t.x, portals["cafe-foyer"].x, 1e-9)
  t = in_room("great", 1634) t:go(R.great.x0 + 1000 * U, UP) run(t, 1)
  ok(t.y > 0 and t.y < UP) swipe(t, 200) ok(t.walking) run(t, 5) eq(t.y, UP)
end)

test("hall walk: one speed along the floor, by a key, a slant or a stick however far it is pushed, and the hall slides by at it", function()
  local ways = {
    function(t) t:key("right", true) end,
    function(t) t:key("right", true) t:key("down", true) end,
    function(t) t:analog(0.3) end,
    function(t) t:analog(1) t.analog_y = 0.4 end,
    function(t) t:go(R.foyer.x0 + 2900 * U, 0) end,
  }
  for i, act in ipairs(ways) do
    local t = in_room("foyer", 900, 0, SCREENS[1])
    act(t)
    for _ = 1, 300 do
      local x, cx = t.x, t.camera_x
      frame(t)
      near(t.x - x, Walk.SPEED / 60, 1e-9, "way " .. i) near(t.camera_x - cx, t.x - x, 1e-9, "the hall, way " .. i)
    end
  end
end)

test("hall walk: a stick held through an arch must come back to the middle", function()
  local t = in_room("foyer", 490)
  t:analog(1)
  assert(t:use_portal("foyer-cafe"))
  run(t, 1.5) near(t.x, portals["cafe-foyer"].x, 1e-9)
  t:analog(0) frame(t) t:analog(1) run(t, 0.1)
  assert(t.x > portals["cafe-foyer"].x)
end)

test("hall walk: a key pressed after a crossing works while the old one is still held", function()
  local t = in_room("foyer", 490)
  t:key("up", true) run(t, 1.2)
  t:key("right", true) run(t, 0.2)
  ok(t.x > portals["cafe-foyer"].x + 40 * U) eq(t.depth, 0)
end)

test("hall walk: stick, drag and a quick key press cancel a pending tap; so does a key inside an arch, which ends first", function()
  for _, mode in ipairs { "stick", "drag", "key" } do
    local t = in_room("great", 1634)
    local pending = true
    t.on_cancel = function() pending = false end
    assert(t:go(R.great.x0 + 300 * U, 0))
    if mode == "stick" then t.analog_y = -1
    elseif mode == "drag" then t:press(300, 300) t:drag(500, 300) t:release()
    else t:key("left", true) t:key("left", false) end
    for _ = 1, 12 do t:update(1 / 60) end
    assert(not pending and not t.walking)
    if mode == "key" then near(t.x, R.great.x0 + 1634 * U) elseif mode == "drag" then assert(t.x < R.great.x0 + 1634 * U) else assert(t.y > 0) end
  end
  local t = in_room("foyer", 490)
  t:go(R.cafe.x0 + 1500 * U, 0) run(t, 0.2)
  t:key("left", true) t:key("left", false) run(t, 2)
  near(t.x, portals["cafe-foyer"].x, 1e-9) eq(t.crossing, nil) ok(not t.walking)
end)

test("hall walk: a walk asked for inside an arch goes on from its far side", function()
  for _, at in ipairs { 0.2, 0.5 } do
    local t = in_room("foyer", 490)
    t:use_portal("foyer-cafe") run(t, at)
    t:hold(R.cafe.x0 + 900 * U, 0, true)
    run(t, 7)
    near(t.x, R.cafe.x0 + 900 * U, 1e-9) ok(t:is_held())
  end
end)

test("hall walk: the same tapped route at 30 and 120 Hz", function()
  local function travel(hz)
    local t = in_room("foyer", 700)
    t:go(R.cafe.x0 + 1200 * U, 0)
    for _ = 1, 2 * hz do frame(t, 1 / hz) end
    return t
  end
  local a, b = travel(30), travel(120)
  near(a.x, b.x, 1e-6) near(a.depth, b.depth, 1e-6) near(a.camera_x, b.camera_x, 0.05)
end)

test("hall walk: intro, hold, seat nudge, suspension and background gap", function()
  local t = in_room("great", 200)
  local goal = R.great.x0 + 400 * U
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

test("hall walk: a fresh hall or the canvas's own rounding never moves the view; a turned phone is framed at once", function()
  local t = in_room("fun", 2770)
  t:use_portal("fun-party") run(t, 1)
  local cx = t.camera_x
  t:set_plan(Plan.new { slots = 40, doors = 1 }) frame(t) eq(t.camera_x, cx)
  t:set_view(t.world_per_pixel, t.view_width * 1.001, t.view_height) frame(t) eq(t.camera_x, cx)
  view(t, SCREENS[1]) t:update(0)
  near(t.camera_x, (Camera.target(t.plan, t.x, t.y, t.view_width, t.view_height)))
end)

test("hall walk: a new tap or a direction drops what the last tap was for, and a hall without this room starts over", function()
  local big, small = Plan.new { slots = 27, doors = 0 }, plan
  local t, dropped = walker(big.places.entrance.x, 0, nil, big), 0
  t.on_cancel = function() dropped = dropped + 1 end
  local e = big.places.entrance
  ok(t:go(e.x + 1, e.y)); eq(dropped, 1)
  t:set_plan(small); eq(dropped, 1); near(t.x, e.x)
  local far = big.stances[26]
  t:set_plan(big); t:reset(far.x, far.y); t:set_plan(small)
  eq(dropped, 2); near(t.x, e.x); near(t.y, e.y)
end)
