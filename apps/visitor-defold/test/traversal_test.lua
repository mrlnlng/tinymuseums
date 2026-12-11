-- Ported from apps/web/src/features/hall/scene/traversal.test.ts and rooms/frame-clock.test.ts.
local Traversal = require "lua.traversal"
local C = require "lua.config"

local DT = 1 / 120

local function fixture(direction)
  direction = direction or 1
  local t = Traversal.new()
  local function tick(seconds, max)
    for _ = 1, math.ceil(seconds / DT) do t:update(DT, -1000, max or 1000) end
  end
  if direction ~= 0 then t:key(direction > 0 and "right" or "left", true) end
  tick(0.3)
  return t, tick
end

local function jump(t, mash, external_velocity)
  local start_x, peak, flip, launches = t.x, 0, 0, 0
  ok(t:jump(), "jump allowed")
  for _ = 1, 240 do
    t:update(DT, -1000, 1000, external_velocity)
    if t:take_jump() then launches = launches + 1 end
    peak = math.max(peak, t.height)
    local angle = t:jump_pose().flip
    if math.abs(angle) > math.abs(flip) then flip = angle end
    if launches > 0 and not t:is_airborne() then
      eq(t:jump_pose().flip, 0)
      eq(t:jump_speed_multiplier(), 1)
      return { peak = peak, flip = flip, distance = math.abs(t.x - start_x), launches = launches }
    end
    if mash and t:is_airborne() then eq(t:jump(), false) end
  end
  error("jump did not land")
end

test("the fourth moving jump is higher, travels farther, flips once and resets for the fifth", function()
  for _, direction in ipairs({ 1, -1 }) do
    local t = fixture(direction)
    local jumps = {}
    for i = 1, 5 do jumps[i] = jump(t) end
    for _, i in ipairs({ 1, 2, 3, 5 }) do eq(jumps[i].flip, 0) end
    ok(jumps[4].peak > jumps[1].peak * 1.25)
    ok(jumps[4].distance > jumps[1].distance * 1.2)
    ok(jumps[4].flip * direction > 350 and jumps[4].flip * direction < 360)
    ok(math.abs(jumps[5].peak - jumps[1].peak) < 0.01)
  end
end)

test("stationary hops and repeated airborne presses cannot build a flip chain", function()
  local standing = fixture(0)
  for _ = 1, 5 do eq(jump(standing).flip, 0) end
  local moving = fixture()
  for _ = 1, 3 do
    local r = jump(moving, true)
    eq(r.launches, 1)
    eq(r.flip, 0)
  end
  ok(jump(moving, true).flip > 350)
end)

test("stopping, turning, waiting, suspension and room changes break the chain", function()
  for _, interrupt in ipairs({ "stop", "turn", "wait", "suspend", "reset" }) do
    local t, tick = fixture()
    for _ = 1, 3 do jump(t) end
    if interrupt == "stop" or interrupt == "turn" then
      t:key("right", false)
      if interrupt == "turn" then t:key("left", true) end
      tick(0.5)
      if interrupt == "stop" then t:key("right", true) end
    elseif interrupt == "wait" then tick(C.jump.combo.windowSeconds + 0.1)
    elseif interrupt == "suspend" then
      t:set_suspended(true)
      tick(0.1)
      t:set_suspended(false)
      t:key("right", true)
    else t:reset(0) end
    tick(0.3)
    eq(jump(t).flip, 0, interrupt)
  end
end)

test("a boosted jump still respects walking bounds", function()
  local t = fixture()
  for _ = 1, 3 do jump(t) end
  local stop = t.x + 0.2
  t:jump()
  for _ = 1, 160 do
    t:update(DT, -1000, stop)
    ok(t.x <= stop)
  end
end)

test("depth-room movement can build the same chain using its own walking speed", function()
  local t = fixture(0)
  for _ = 1, 3 do eq(jump(t, false, 2).flip, 0) end
  ok(jump(t, false, 2).flip > 350)
end)

test("tapping or dragging to walk is as fast as walking with the keys", function()
  local function cruise(t, tick)
    tick(0.2)
    local from = t.x
    tick(0.4)
    return math.abs(t.x - from) / 0.4
  end
  local by_keys = cruise(fixture(1))
  local tapped, tick = fixture(0)
  tapped.camera_x = 40
  local by_tap = cruise(tapped, tick)
  ok(math.abs(by_keys - C.move.walkSpeed) < 0.05, "keys walk at " .. by_keys)
  ok(math.abs(by_tap - by_keys) < 0.05, "taps walk at " .. by_tap)
end)

test("four sideways flick-hops in a row walk the bunny and flip on the fourth, then it stops", function()
  local t, tick = fixture(0)
  local start_x, flip = t.x, 0
  for hop = 1, 4 do
    ok(t:hop(1), "hop " .. hop .. " should be allowed")
    local launched = false
    for _ = 1, 240 do
      t:update(DT, -1000, 1000)
      if t:take_jump() then launched = true end
      if hop == 4 then flip = math.max(flip, math.abs(t:jump_pose().flip)) end
      if launched and not t:is_airborne() then break end
    end
    tick(0.15)
  end
  ok(flip > 300, "the fourth hop flips")
  ok(t.x - start_x > 2, "the hops carried the bunny along")
  tick(1.5)
  local resting = t.x
  tick(0.5)
  ok(math.abs(t.x - resting) < 0.01, "with no more flicks the bunny stops")
end)

test("a straight-up flick hops in place", function()
  local t, tick = fixture(0)
  local start_x = t.x
  ok(t:hop(0))
  tick(1)
  ok(math.abs(t.x - start_x) < 0.01)
end)

test("slow frames are moved in short steps; a pause is not caught up", function()
  local n, dt = Traversal.steps(0.15); eq(n, 3); near(dt, 0.15 / 3)
  n, dt = Traversal.steps(1 / 60); eq(n, 1); near(dt, 1 / 60)
  n, dt = Traversal.steps(5); eq(n, 1); eq(dt, 0.05)
  n, dt = Traversal.steps(0); eq(n, 1); eq(dt, 0)
end)

local function walker()
  local t = Traversal.new()
  local wall = 1000
  local function run(frame_ms, seconds)
    local elapsed = 0
    while elapsed < seconds * 1000 - 1e-6 do
      local n, dt = Traversal.steps(frame_ms / 1000)
      for _ = 1, n do t:update(dt, -1000, wall) end
      elapsed = elapsed + frame_ms
    end
  end
  return t, run, function(x) wall = x end
end

test("eight seconds of walking covers the same ground at 60, 30, 20 and 7 frames a second", function()
  local function distance(frame_ms)
    local t, run = walker()
    t:key("right", true)
    run(frame_ms, 8)
    return t.x
  end
  local reference = distance(1000 / 60)
  ok(reference > 5)
  for _, frame_ms in ipairs({ 1000 / 30, 50, 150 }) do
    -- Within 3%: speed ramps up over the first frames, which slower frames sample more coarsely.
    ok(math.abs(distance(frame_ms) - reference) / reference < 0.03, frame_ms .. "ms")
  end
end)

test("a pause is not replayed as a leap, and walls still stop the visitor", function()
  local t, run, set_wall = walker()
  t:key("right", true)
  run(150, 1)
  local before = t.x
  local _, dt = Traversal.steps(5)
  t:update(dt, -1000, 1000)
  t:key("right", false)
  ok(t.x - before < 0.5)
  local wall = t.x + 1
  set_wall(wall)
  t:key("right", true)
  run(150, 4)
  ok(t.x <= wall)
end)

test("the bunny first faces right and turns only when really moving", function()
  eq(Traversal.FIRST_FACING, 1)
  eq(Traversal.face(1, -0.1), 1)
  eq(Traversal.face(1, -0.5), -1)
  eq(Traversal.face(-1, 0.13), 1)
end)


test("the opening intro starts the bunny at the door and walks it to the entrance", function()
  local t = Traversal.new()
  t:play_intro(0, 1.9)
  eq(t.camera_x, 1.9)
  eq(t.x, 0)
  ok(t:is_intro(), "the intro is running")
  for _ = 1, 600 do t:update(DT, -1000, 1000) end
  ok(math.abs(t.x - 1.9) < 0.01, "the bunny walks to the entrance: " .. t.x)
  eq(t:is_intro(), false)
  eq(t.camera_x, 1.9)
  -- While it walks in, the visitor's input does not steer; a press ends the intro (traversal.ts locked).
  t:play_intro(0, 1.9)
  t:key("right", true)
  t:update(DT, -1000, 1000)
  eq(t:is_intro(), false)
  t:key("right", false)
  t:play_intro(0, 1.9)
  t:press(100)
  eq(t:is_intro(), false)
  t:play_intro(0, 1.9)
  eq(t:jump(), false)
  -- A reset ends any intro in progress.
  t:play_intro(0, 1.9)
  t:reset(4)
  eq(t:is_intro(), false)
  eq(t.x, 4)
end)

test("after stepping clear of a door the bunny stays there, even when the camera cannot centre on it", function()
  -- The hall's view is wider than the room's left end allows: the camera stays at 1.0 while the
  -- visitor comes in through the atelier door at -3.6 and steps clear of it to -2.75.
  local function arrive(let_go)
    local t = Traversal.new()
    t:reset(-3.6)
    t:hold(-2.75, true)
    for _ = 1, 600 do
      t:update(DT, -4.5, 40)
      t.camera_x = math.max(1.0, t.camera_x) -- Camera.bounded_x, as main/hall.script applies it
      if t:is_held() then break end
    end
    ok(t:is_held(), "reached the spot clear of the door")
    let_go(t)
    for _ = 1, 600 do
      t:update(DT, -4.5, 40)
      t.camera_x = math.max(1.0, t.camera_x)
    end
    return t
  end
  local drifted = arrive(function(t) t:hold(nil) end)
  ok(drifted.x > 0, "a bare let-go walks to the middle of the view: " .. drifted.x)
  local t = arrive(function(t) t:stand() end)
  ok(math.abs(t.x + 2.75) < 1e-9, "stays clear of the door: " .. t.x)
  eq(t.held_at, nil)
  eq(t.following, false)
  -- A press hands the bunny back to the camera, which it follows again.
  t:press(100)
  t:release()
  for _ = 1, 600 do
    t:update(DT, -4.5, 40)
    t.camera_x = math.max(1.0, t.camera_x)
  end
  ok(t.x > 0, "follows the camera after a press: " .. t.x)
  -- Keys still walk it from where it stands.
  local k = arrive(function(t) t:stand() end)
  k:key("right", true)
  for _ = 1, 60 do k:update(DT, -4.5, 40) end
  k:key("right", false)
  ok(k.x > -2.75, "keys walk it on: " .. k.x)
end)

test("a bunny left standing out of a narrowed view walks back into it", function()
  local t = Traversal.new()
  t:reset(-2.75)
  t:stand()
  t.camera_x = 1.0
  t:keep_in_view(1.0, 5) -- a wide view still shows it: it stays
  for _ = 1, 240 do t:update(DT, -4.5, 40) end
  eq(t.x, -2.75)
  t:keep_in_view(1.0, 2) -- the window narrowed: the camera pulls it back
  for _ = 1, 600 do t:update(DT, -4.5, 40) end
  ok(math.abs(t.x - 1.0) < 0.05, "back in view: " .. t.x)
  -- A held key is never taken over.
  local k = Traversal.new()
  k:reset(0)
  k:key("left", true)
  for _ = 1, 30 do k:update(DT, -4.5, 40) end
  k:keep_in_view(5, 1)
  eq(k.steering, true)
end)
