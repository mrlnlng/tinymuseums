-- lua/seasonal.lua: Wally's hidden winter things. They are world sprites (main/gui/seasonal_world.script)
-- tucked behind the entrance bay's fixtures, and the hunt starts only when the visitor taps the hall's tree.
local Seasonal = require "lua.seasonal"
-- The hall as lua/hall_scene.lua builds it, with one painting and the two room doors.
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = 1, doors = 0 }
local scene = require("lua.hall_scene").build { plan = plan, total = 1, member = true, member_sign = { label = "Juniper and Otto's Den" },
  slots = { { display = { pieceId = "0123456789", title = "Jiji Learns to Fish", canvas = { w = 2.05, h = 2.9 } } } },
  doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } }) }
local AT = { x = 27.5, y = 8 } -- the lobby's left half

local function fresh() Seasonal.reset() end
local S = { css_w = 390, css_h = 844 }

test("seasonal: nothing is hidden before the tree is tapped", function()
  fresh()
  local items = Seasonal.hall_items(scene.by_key)
  eq(#Seasonal.active(items), 0, "no things before the hunt")
  eq(#Seasonal.rects(items, S, AT, 18.3), 0, "and nothing to tap")
  eq(Seasonal.start(), true, "the first tap starts it")
  eq(Seasonal.start(), false, "later taps do not start it again")
  eq(#Seasonal.active(items), 3, "all three are out once it starts")
end)

test("seasonal: the atelier hides no thing openly on its floor", function()
  eq(#Seasonal.ATELIER, 0)
end)

test("seasonal: each thing sits behind a lobby fixture, not over it", function()
  fresh()
  local tops = { scene.by_key["hall-christmas-tree"], scene.by_key.pl }
  for _, item in ipairs(Seasonal.hall_items(scene.by_key)) do
    local behind = false
    for _, f in ipairs(tops) do
      local overlaps = math.abs(item.x - f.x) < (item.w + f.w) / 2 and math.abs(item.y - f.y) < (item.h + f.h) / 2
      if overlaps and f.z > item.z then behind = true end
    end
    ok(behind, item.id .. " is partly behind a fixture")
    for _, f in ipairs(tops) do
      local overlaps = math.abs(item.x - f.x) < (item.w + f.w) / 2 and math.abs(item.y - f.y) < (item.h + f.h) / 2
      ok(not (overlaps and f.z == item.z), item.id .. " shares no depth with " .. f.name)
    end
  end
end)

test("seasonal: taps land on the part that shows, at least 44 css px", function()
  fresh()
  Seasonal.start()
  local items = Seasonal.hall_items(scene.by_key)
  local rects = Seasonal.rects(items, S, AT, 18.3)
  eq(#rects, 3)
  for _, r in ipairs(rects) do
    ok(r.w >= 44 and r.h >= 44, r.id .. " is a big enough target")
    local hit = Seasonal.pick(rects, r.x + r.w / 2, r.y + r.h / 2)
    eq(hit and hit.id, r.id)
  end
  eq(Seasonal.pick(rects, -50, -50), nil)
end)

test("seasonal: a found thing stops being a target", function()
  fresh()
  Seasonal.start()
  local items = Seasonal.hall_items(scene.by_key)
  eq(Seasonal.take("star"), true)
  eq(Seasonal.take("star"), false)
  eq(#Seasonal.active(items), 2)
  for _, a in ipairs(Seasonal.active(items)) do ok(a.id ~= "star") end
  fresh()
  eq(Seasonal.started, false, "a new session starts with no hunt")
end)

test("seasonal: the tree swings about its foot and settles", function()
  local S = require "lua.seasonal"
  local r, dt = 1.55, 1 / 60
  local s, peak, t = S.tree_push(nil, false), 0, 0
  while true do
    local turn, dx, dy, glow, done = S.tree_step(s, dt, r)
    t = t + dt; peak = math.max(peak, math.abs(turn))
    -- the foot (centre minus r along the tilted axis) never leaves its place
    near(dx + r * math.sin(turn), 0, 1e-9); near(dy + r - r * math.cos(turn), 0, 1e-9); eq(glow, 0)
    if done then break end
    ok(t < 2, "it settles within two seconds")
  end
  ok(peak > 0.05, "a visible tilt (over 3 degrees at the top)")
end)

test("seasonal: tapping the swinging tree again never makes it jump", function()
  local S = require "lua.seasonal"
  local dt, last = 1 / 60, 0
  local s = nil
  local most = S.TREE.amp * S.TREE.freq * dt * 1.1
  for i = 0, 240 do
    if i % 7 == 0 then s = S.tree_push(s, false) end
    local turn = S.tree_step(s, dt, 1.55)
    ok(math.abs(turn - last) <= most, "one frame moves it no more than a full-speed swing")
    ok(math.abs(turn) <= S.TREE.amp * 1.1, "many taps do not swing it wider")
    last = turn
  end
end)

test("seasonal: a still device only brightens the tree, softly, however often it is tapped", function()
  local S = require "lua.seasonal"
  local s, last, top = nil, 0, 0
  for i = 0, 40 do
    if i % 5 == 0 then s = S.tree_push(s, true) end
    local turn, dx, dy, glow, done = S.tree_step(s, 1 / 60, 1.55)
    eq(turn, 0); eq(dx, 0); eq(dy, 0)
    ok(math.abs(glow - last) < 0.01, "no flash"); last, top = glow, math.max(top, glow)
  end
  ok(top > 0.05 and top <= S.TREE.glow)
end)

test("seasonal: the gifts under the tree wiggle in turn, rest between, and keep still for reduced motion", function()
  local most = { 0, 0 }
  for step = 0, 400 do
    for i = 1, 2 do
      local turn = math.abs(Seasonal.gift_turn(step / 100, i, false))
      most[i] = math.max(most[i], turn)
      ok(turn <= Seasonal.GIFT.amp)
      eq(Seasonal.gift_turn(step / 100, i, true), 0)
    end
  end
  ok(most[1] > 0.05 and most[2] > 0.05)
  eq(Seasonal.gift_turn(2, 1, false), 0)
end)
