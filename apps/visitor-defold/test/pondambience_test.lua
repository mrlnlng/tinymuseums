-- lua/pondambience.lua against rooms/pond/ambience.ts.
local A = require "lua.pondambience"
local Fx = require "lua.hall_fx"
local W = require "lua.pondwalk"

test("pond ambience: the web's seed draws the same numbers (mulberry32)", function()
  local r = Fx.random(A.SEED)
  near(r(), 0.11049702181480825, 1e-12); near(r(), 0.19615646521560848, 1e-12); near(r(), 0.2422176143154502, 1e-12)
end)

local function count(state, img)
  local n = 0
  for _, it in ipairs(state.items) do if it.img == img then n = n + 1 end end
  return n
end

test("pond ambience: the garden's living things, as many as the web makes", function()
  local s = A.new(false)
  eq(#s.swimmers, 5); eq(#s.rings, 6); eq(#s.pads, 4)
  eq(#s.motes, 54); eq(#s.petals, 30); eq(#s.gate_motes, 7); eq(#s.gate_petals, 6); eq(#s.flutter, 5); eq(#s.stars, 14)
  eq(count(s, "amb-cattail"), 3, "three reed beds")
  ok(#s.plants > 60 and #s.plants <= 113, "tufts and reeds: " .. #s.plants)
  ok(#s.rays >= 6, "rays along the bank")
  for _, p in ipairs(s.plants) do
    local fx, fy = p.x / W.SCENE_WIDTH, W.LAYOUT.scene.feet - W.lift_at(p.depth) / W.SCENE_HEIGHT
    if p.mesh.img ~= "amb-cattail" then ok(not A.inside_polygon(A.WATER, fx, fy), "no tuft stands in the water") end
  end
  for i = 2, #s.plants do ok(s.plants[i - 1].depth >= s.plants[i].depth, "far plants first") end
end)

test("pond ambience: reduced motion keeps it still and drops what only moves", function()
  local s = A.new(true)
  eq(#s.motes, 0); eq(#s.petals, 0); eq(#s.flutter, 0); eq(#s.gate_motes, 0); eq(#s.gate_petals, 0)
  local view = { x = 0, y = 1, w = 3.6, h = 7.8 }
  A.update(s, 3, 1 / 60, view)
  local before = {}
  for i, it in ipairs(s.items) do before[i] = { it.x, it.y, it.rot, it.a } end
  A.update(s, 9, 1 / 60, view)
  for i, it in ipairs(s.items) do
    eq(it.x, before[i][1]); eq(it.y, before[i][2]); eq(it.rot, before[i][3]); eq(it.a, before[i][4])
  end
  eq(s.stars[1].mesh.a, 1, "the doorway's stars shine steadily")
end)

test("pond ambience: plants lean, petals fall, the koi leaps in time", function()
  local s = A.new(false)
  local view = { x = 2, y = 1, w = 3.6, h = 7.8 }
  A.update(s, 0, 1 / 60, view)
  local rot0, petal0 = s.plants[1].mesh.rot, s.petals[1].y
  for k = 1, 60 * 20 do A.update(s, k / 60, 1 / 60, view) end
  ok(s.plants[1].mesh.rot ~= rot0, "the breeze bends the plants")
  ok(s.petals[1].y ~= petal0, "petals drift")
  ok(s.leap.wait > 0 and s.leap.wait < 21, "a koi has leapt within 20 s")
  local cx, cy = A.centre({ rooted = true, x = 1, y = 2, h = 2, rot = 0 })
  eq(cx, 1); eq(cy, 3)
end)
