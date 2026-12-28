local Catalog = require "lua.bakery_catalog"
local Icing = require "lua.bakery_icing"
local Tuning = require "lua.bakery_tuning"

local function draw(trace, points, reverse, offset)
  local first, last, step = 1, #points, 1
  if reverse then first, last, step = last, first, -1 end
  for i = first, last, step do
    local x, y = unpack(points[i])
    if offset then x, y = x + offset, y + 2 * math.sin(i * 0.3) end
    if i == first then trace:down(x, y) else trace:move(x, y) end
  end
  trace:up()
end

test("every bakery motif is exact in both directions within the icing cap", function()
  for _, id in ipairs(Catalog.ORDER) do
    local motif = Catalog.get(id)
    for _, reverse in ipairs({ false, true }) do
      local trace = Icing.new(id)
      for _, path in ipairs(motif.paths) do
        for _, pt in ipairs(path.pts) do
          ok(pt[1]^2 + pt[2]^2 <= 125^2, id .. " fits the pastry")
        end
        draw(trace, path.pts, reverse)
      end
      ok(trace:score().accuracy > 99, id)
      ok(not trace.full, id)
    end
  end
end)

test("bakery payout uses the raw score and rounds base and tip separately", function()
  local expected = { 8, 15, 24 }
  local partial = { 5, 10, 15 }
  for tier = 1, 3 do
    local base, tip = Icing.pay(tier, 100)
    eq(base + tip, expected[tier])
    base, tip = Icing.pay(tier, 75)
    eq(base + tip, partial[tier])
    base, tip = Icing.pay(tier, 0)
    eq(base + tip, 0)
  end
end)

test("a half trace stays half when retraced in either direction", function()
  for _, id in ipairs({ "heart", "star", "flower" }) do
    local trace = Icing.new(id)
    local pts = Catalog.get(id).paths[1].pts
    local half = { unpack(pts, 1, math.floor(#pts/2) + 1) }
    draw(trace, half)
    local score, n = trace:score().accuracy, #trace.segments
    ok(score >= 35 and score <= 65, id .. " half score " .. score)
    draw(trace, half)
    draw(trace, half, true)
    near(trace:score().accuracy, score)
    eq(#trace.segments, n)
  end
end)

test("blank scores zero and stray scribbles score little", function()
  local trace = Icing.new("star")
  trace:move(0, 0)
  eq(trace:score().accuracy, 0)
  for i = 1, 24 do
    local y = 153 - 13*i
    draw(trace, {{-158,y},{158,y+6}})
  end
  ok(trace:score().accuracy < 35, "scribble score " .. trace:score().accuracy)
end)

test("wide nozzle helps wobble without completing missing petals", function()
  local plain, wide = Icing.new("flower"), Icing.new("flower", true)
  local petals = Catalog.get("flower").paths[1].pts
  draw(plain, petals, false, 10)
  draw(wide, petals, false, 10)
  ok(wide:score().accuracy > plain:score().accuracy + 10)
  wide:clear()
  local one_petal = { unpack(petals, 1, 9) }
  draw(wide, one_petal)
  ok(wide:score().coverage < 0.25)
  ok(wide:score().hint:find("the center", 1, true))
end)

test("flower has two independent strokes and undo restores the first", function()
  local trace = Icing.new("flower")
  local paths = Catalog.get("flower").paths
  draw(trace, paths[1].pts)
  local petals_score = trace:score().accuracy
  draw(trace, paths[2].pts)
  eq(trace.segments[#trace.segments][5], 2)
  ok(trace:score().accuracy > 99)
  local version = trace.version
  ok(trace:undo())
  eq(trace.version, version + 1)
  near(trace:score().accuracy, petals_score)
  trace:clear()
  eq(trace:score().total, 0)
  ok(not trace:undo())
end)

test("maximum stray ink leaves room to finish every guide", function()
  for _, id in ipairs(Catalog.ORDER) do
    local trace = Icing.new(id)
    for x = -158, 158, 4 do
      draw(trace, {{x,158},{x,130}})
    end
    eq(trace.strays, Tuning.stray_segments, id)
    for _, path in ipairs(Catalog.get(id).paths) do draw(trace, path.pts) end
    ok(trace:score().coverage > 0.99, id)
  end
end)
