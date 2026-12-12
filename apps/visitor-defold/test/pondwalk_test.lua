-- Ports rooms/pond/walk.test.ts and depth.test.ts (and a few floor.ts cases) against lua/pondwalk.lua.
local W = require "lua.pondwalk"
local Floor = require "lua.floor"

local area = W.FLOOR
local function inside(x, d) return Floor.contains(area, W.to_floor(x, d)) end

test("pond: the bank ends at the gate and the sea door while every landmark stays reachable", function()
  ok(not inside(W.FOREST_GATE.x - 0.1, 0))
  ok(not inside(W.MAX_X + 0.1, 0))
  ok(inside(W.ODYSSEY_DOOR.x, 0), "the sea door's step")
  ok(inside(W.FOREST_GATE.x, 0))
  for _, lm in ipairs(W.LANDMARKS) do
    if lm.stand_x then ok(inside(lm.stand_x, W.PROP_DEPTH * 0.86), lm.title) end
  end
end)

test("pond: the grass is walkable from bank to treeline, but not the pond", function()
  ok(inside(-3, W.PROP_DEPTH * 0.5))
  ok(inside(12, W.MAX_DEPTH - 0.01))
  ok(inside(W.SCENE_WIDTH / 2, 0))
  ok(not inside(W.SCENE_WIDTH / 2, 0.5))
  ok(not inside(0, W.MAX_DEPTH + 0.05))
  ok(not inside(-5.6, 0.4))
  ok(inside(-5.6, 0))
end)

test("pond: walks round the near shore to cross the pond", function()
  local w = W.walker(area, 1, W.MAX_DEPTH)
  w:walk_to(10, W.MAX_DEPTH)
  local seconds, shallowest = 0, 1
  while w:walking() and seconds < 30 do
    w:step(1 / 60, 2.4)
    if w:x() > 4 and w:x() < 7 then shallowest = math.min(shallowest, w:depth()) end
    seconds = seconds + 1 / 60
  end
  ok(not w:walking())
  near(w:x(), 10, 1e-6)
  near(w:depth(), W.MAX_DEPTH, 1e-6)
  ok(shallowest < 0.2)
end)

test("pond: keys steer into the picture and stop at the treeline", function()
  local w = W.walker(area, -3, 0)
  for _ = 1, 240 do w:steer(1 / 60, 0, 1, 3) end
  near(w:depth(), W.MAX_DEPTH, 1e-3)
  near(w:x(), -3, 1e-6)
end)

test("pond: a tap in the water walks to the shore instead", function()
  local w = W.walker(area, 0, 0)
  w:walk_to(W.SCENE_WIDTH / 2, 0.5)
  ok(Floor.contains(area, w.route[#w.route]))
end)

test("pond: strides with the walk, facing the way it goes", function()
  local w = W.walker(area, -3, 0.3)
  w:steer(1 / 60, -1, 0, 3)
  ok(w.stride < 0)
  w:steer(1 / 60, 0, 1, 3)
  ok(w.stride < 0)
end)

test("pond depth: bank at 0, treeline at 1, and back again", function()
  eq(W.scale_at(0), 1)
  eq(W.lift_at(0), 0)
  near(W.scale_at(1), W.FAR_SCALE, 1e-6)
  near(W.lift_at(1), W.FAR_LIFT, 1e-6)
  ok(W.lift_at(0.5) - W.lift_at(0) > W.lift_at(1) - W.lift_at(0.5))
  for _, d in ipairs({ 0, 0.25, 0.6, 1 }) do near(W.depth_at_lift(W.lift_at(d)), d, 1e-6) end
end)

test("pond depth: every path leads into its prop and stands the visitor clear beside it", function()
  for _, lm in ipairs(W.LANDMARKS) do
    if lm.path then
      near(W.path_x(lm.path, lm.depth), lm.x, 1e-6)
      ok(math.abs(lm.stand_x - lm.x) > lm.width * W.scale_at(lm.depth) / 2)
    end
  end
end)

test("pond: taps pick a prop, a ripple, or the ground", function()
  local board = W.LANDMARKS[2]
  local p = W.placement(board)
  eq(W.pick(board.x, p.bottom + p.height / 2).landmark.kind, "bounties")
  local s = W.SPOTS[2]
  local r = W.pick(s.water_x, s.water_y)
  eq(r.kind, "spot"); eq(r.index, 2)
  eq(W.pick(s.water_x, s.water_y, function() return false end).kind, "ground")
  eq(W.pick(-3.5, W.GROUND_Y + 0.05).kind, "ground")
  eq(W.pick(-3.5, W.GROUND_Y + 5), nil)
end)

test("pond: the nearest ripple from the bank, the gate, and none from back on the grass", function()
  eq(W.nearest(W.SPOTS[1].x + 0.3, 0).index, 1)
  eq(W.nearest(W.EXIT_X + 0.2, 0).kind, "exit")
  eq(W.nearest(W.SPOTS[1].x, 0.3), nil)
  eq(W.nearby_landmark(-1.6, 0).kind, "bounties")
end)

test("floor: a square with a hole; slide stops at walls and paths go round the hole", function()
  local a = { outline = { { x = 0, d = 0 }, { x = 4, d = 0 }, { x = 4, d = 4 }, { x = 0, d = 4 } },
    holes = { { { x = 1, d = 1 }, { x = 3, d = 1 }, { x = 3, d = 3 }, { x = 1, d = 3 } } } }
  ok(Floor.contains(a, { x = 0.5, d = 0.5 }))
  ok(not Floor.contains(a, { x = 2, d = 2 }))
  local s = Floor.slide(a, { x = 0.5, d = 0.5 }, { x = -1, d = 0.5 })
  ok(s.x >= 0 and s.x < 0.01)
  local route = Floor.find_path(a, { x = 2, d = 0.5 }, { x = 2, d = 3.5 })
  ok(#route >= 2)
  local last = route[#route]
  near(last.x, 2, 1e-9); near(last.d, 3.5, 1e-9)
  local q = Floor.nearest_inside(a, { x = 2, d = 2.2 })
  ok(Floor.contains(a, q))
end)

test("pond: studio-placed doors stand on the bank, pick, lead out and bring visitors in beside them", function()
  local n = #W.LANDMARKS
  local placed = W.set_doors({ { id = "hall", x = -5.6, to = "hall", style = "forest" },
    { id = "p-atelier", x = 5, to = "atelier", style = "gallery", scale = 1 }, { id = "edge", x = 12.4, to = "atelier", style = "front", scale = 1 } })
  eq(#placed, 2, "the gate is not placed twice")
  eq(#W.LANDMARKS, n + 2)
  eq(placed[1].image, "gallery-door"); eq(placed[2].image, "front-door")
  eq(placed[1].door.clear_x, 5.85); eq(placed[2].door.clear_x, 12.4 - 0.85, "near the far wall, in from it")
  eq(W.nearest(5.2, 0).door.id, "p-atelier")
  local p = W.placement(placed[1])
  eq(W.pick(5, p.bottom + p.height / 2).landmark, placed[1])
  eq(W.arrival_door("atelier"), placed[1])
  eq(W.arrival_door("hall"), nil)
  W.set_doors({})
  eq(#W.LANDMARKS, n, "a reload replaces them")
end)

test("pond: a dragged camera pulls an idle visitor along its leash (traversal.ts enforceLeash)", function()
  eq(W.leash(2, 4, 4.8), nil, "inside the leash, no pull")
  eq(W.leash(2, 10, 4.8), 10 - 4.8)
  eq(W.leash(9, 1, 4.8), 1 + 4.8)
  local w = W.walker(W.FLOOR, W.ARRIVE_X, 0)
  local x0 = w:x()
  ok(w:follow(x0 + 0.5, 1 / 60), "the walker moves")
  near(w:x(), x0 + 0.5, 1e-6); eq(w.facing, 1)
  eq(w:depth(), 0, "keeps to the bank")
end)

test("pond: the sea door stands past the journal, picks, and is what the bank beside it reaches", function()
  local door
  for _, lm in ipairs(W.LANDMARKS) do if lm.kind == "odyssey" then door = lm end end
  ok(door, "the sea door is a landmark")
  eq(door.image, "odyssey-door"); eq(door.depth, 0); eq(door.path, nil)
  local p = W.placement(door)
  eq(W.pick(door.x, p.bottom + p.height / 2).landmark, door)
  eq(W.nearest(W.ODYSSEY_DOOR.x + 0.2, 0).kind, "odyssey")
  eq(W.nearby_landmark(W.ODYSSEY_DOOR.x, 0), door)
  local journal
  for _, lm in ipairs(W.LANDMARKS) do if lm.kind == "fishdex" then journal = lm end end
  local jl, jr = W.extent(journal)
  ok(door.x - door.width / 2 > journal.x, "stands right of the journal")
  eq(W.nearby_landmark(journal.path.foot, 0), journal, "the journal's path foot still reaches the journal")
  -- The camera stops at the door's glow, inside the woodland edge painted past the garden (edge-right.json units 5.57).
  local _, right = W.extent(door)
  near(W.VIEW_RIGHT, right + 0.15, 1e-9)
  ok(W.VIEW_RIGHT <= W.SCENE_WIDTH - W.EDGE_REACH + 5.568 + 0.05, "view stays on painted woodland: " .. W.VIEW_RIGHT)
  ok(jr < W.VIEW_RIGHT)
end)
