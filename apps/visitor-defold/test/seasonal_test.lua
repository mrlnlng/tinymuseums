-- lua/seasonal.lua: Wally's hidden winter things. They are world sprites (main/gui/seasonal_world.script)
-- tucked behind the entrance bay's fixtures, and the hunt starts only when the visitor taps the hall's tree.
local Seasonal = require "lua.seasonal"
local Fixture = require "main.fixture"
local Hall = require "lua.hall"

local function fresh() Seasonal.reset() end
local S = { css_w = 390, css_h = 844 }

test("seasonal: nothing is hidden before the tree is tapped", function()
  fresh()
  local items = Seasonal.hall_items()
  eq(#Seasonal.active(items), 0, "no things before the hunt")
  eq(#Seasonal.rects(items, S, { x = 3, y = 1.5 }, 7.8), 0, "and nothing to tap")
  eq(Seasonal.start(), true, "the first tap starts it")
  eq(Seasonal.start(), false, "later taps do not start it again")
  eq(#Seasonal.active(items), 3, "all three are out once it starts")
end)

test("seasonal: the atelier hides no thing openly on its floor", function()
  eq(#Seasonal.ATELIER, 0)
end)

test("seasonal: each thing sits behind a lobby fixture, not over it", function()
  fresh()
  local tops = {}
  for _, it in ipairs(Fixture.items) do tops[#tops + 1] = it end
  local _, gallery = Hall.new({}):build()
  for _, it in ipairs(gallery) do if it.key == "pl" then tops[#tops + 1] = it end end
  for _, item in ipairs(Seasonal.hall_items()) do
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
  local items = Seasonal.hall_items()
  local rects = Seasonal.rects(items, S, { x = 3, y = 1.5 }, 7.8)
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
  local items = Seasonal.hall_items()
  eq(Seasonal.take("star"), true)
  eq(Seasonal.take("star"), false)
  eq(#Seasonal.active(items), 2)
  for _, a in ipairs(Seasonal.active(items)) do ok(a.id ~= "star") end
  fresh()
  eq(Seasonal.started, false, "a new session starts with no hunt")
end)
