-- lua/room_layout.lua against MODEL-V2 §2-§7: depth scale, footprints, classes, collisions,
-- nearestFree, surfaces/riders, growth and size steps.
local L = require "lua.room_layout"
local COZY = L.SPEC

local function prop(id, ref, zone, overrides)
  local p = { id = id, kind = "prop", ref = ref, zone = zone, x = 5 }
  for key, value in pairs(overrides or {}) do p[key] = value end
  return p
end

local function customTheme()
  local theme = { zones = {}, props = {}, messes = COZY.messes, floorY = COZY.floorY, layout = COZY.layout }
  for key, value in pairs(COZY.zones) do theme.zones[key] = value end
  for key, value in pairs(COZY.props) do theme.props[key] = value end
  theme.zones.floor = { minX = 0.3, maxX = 11.7, accepts = { "prop", "mess" } }
  theme.zones.wall = { minX = 0.3, maxX = 11.7, minY = 0.25, maxY = 3.8, accepts = { "prop", "mess" } }
  return theme
end

test("depthScale runs 1 at the back wall to 1.15 at the front", function()
  near(L.depthScale(0), 1, 1e-12)
  near(L.depthScale(1.1), 1.15, 1e-12)
  near(L.depthScale(0.55), 1.075, 1e-12)
  near(L.depthScale(1.1 / 2), L.depthScale(0.55), 1e-12)
  eq(L.LAYOUT.depthMax, 1.1)
  eq(L.LAYOUT.playerD, 0.51)
end)

test("legacy depths: furniture 0, rugs sink by 0.7 of their height", function()
  eq(L.effectiveDepth(COZY, prop("f", "cubby", "floor")), 0)
  eq(L.effectiveDepth(COZY, prop("r", "rug", "floor", { d = 0.6 })), 0.6)
  near(L.effectiveDepth(COZY, prop("r", "rug", "floor")), 0.51 + 0.7 * 0.75, 1e-12)
  eq(L.effectiveDepth(COZY, prop("w", "mirror", "wall")), nil)
end)

test("footprints scale by size and depth", function()
  local cubby = prop("c", "cubby", "floor", { d = 0.55, size = 1.25 })
  local f = L.footprint(COZY, cubby, {})
  local k, ds = 1.25, L.depthScale(0.55)
  eq(f.class, "floor")
  near(f.x0, 5 - 1.07 * k * ds / 2, 1e-12)
  near(f.x1, 5 + 1.07 * k * ds / 2, 1e-12)
  near(f.d0, 0.55 - 0.35 * k, 1e-12)
  eq(f.d1, 0.55)
  local rect = L.rects(COZY, cubby, {})
  near(rect.y0, -0.05 - 0.55, 1e-12)
  near(rect.y1, rect.y0 + 1.36 * k * ds, 1e-12)

  local mirror = prop("m", "mirror", "wall", { size = 0.75, y = 1.2 })
  local wf = L.footprint(COZY, mirror, {})
  eq(wf.class, "wall")
  near(wf.x0, 5 - 0.9 * 0.75 / 2, 1e-12)
  near(wf.y0, 1.2, 1e-12)
  near(wf.y1, 1.2 + 2.25 * 0.75, 1e-12)

  local bulb = prop("b", "bare-bulb", "ceiling")
  local cf = L.footprint(COZY, bulb, {})
  eq(cf.class, "ceiling")
  near(cf.x0, 5 - 0.42 / 2, 1e-12)
  near(cf.y1, 4.55 - 0.4, 1e-12)
  near(cf.y0, 4.15 - 1.5, 1e-12)
end)

test("footprint depth defaults to height for rugs and 0.3*width for furniture", function()
  near(L.footDepth(COZY, prop("r", "rug", "floor")), 0.75, 1e-12)
  near(L.footDepth(COZY, prop("c", "chair", "floor")), 0.4, 1e-12)
  local mug = prop("m", "mug", "floor")
  near(L.footDepth(COZY, mug), math.max(0.15, math.min(0.5, 0.3 * 0.24)), 1e-12)
end)

test("classes: wall, ceiling, rug, floor, surface:<parent>:<s>, finish and mess", function()
  eq(L.classOf(COZY, prop("a", "mirror", "wall")), "wall")
  eq(L.classOf(COZY, prop("b", "bare-bulb", "ceiling")), "ceiling")
  eq(L.classOf(COZY, prop("c", "rug", "floor")), "rug")
  eq(L.classOf(COZY, prop("d", "chair", "floor")), "floor")
  eq(L.classOf(COZY, prop("e", "mug", "top", { on = "t", s = 2 })), "surface:t:2")
  eq(L.classOf(COZY, { id = "f", kind = "finish", ref = "floor-oak", zone = "flooring" }), "finish:flooring")
  eq(L.classOf(COZY, { id = "g", kind = "mess", ref = "dust", zone = "floor" }), "mess")
end)

test("a legacy rider's surface is found by matching its y", function()
  local table = prop("t", "round-table", "floor")
  local tableTop = L.surfaces(COZY, { table })[1].y
  local mug = prop("u", "mug", "top", { on = "t", y = tableTop, x = 5.1 })
  eq(L.surfaceIndex(COZY, { table }, "t", tableTop), 0)
  eq(L.classOf(COZY, mug, { table, mug }), "surface:t:0")
end)

test("a rug under a chair is fine; two rugs or two chairs are not", function()
  local chair = prop("c", "chair", "floor", { d = 0.8 })
  local rug = prop("r", "rug", "floor", { d = 0.8 })
  local rug2 = prop("r2", "rug", "floor", { x = 5.5, d = 0.85 })
  eq(L.overlaps(COZY, chair, rug, {}), false)
  eq(L.overlaps(COZY, rug, rug2, {}), true)
  local cat = prop("cat", "cat", "floor", { d = 0.8 })
  eq(L.overlaps(COZY, chair, cat, {}), true)
end)

test("floor footprints need both x and depth to overlap", function()
  local chair = prop("c", "chair", "floor", { d = 0.2 })
  local cat = prop("cat", "cat", "floor", { d = 1.0 })
  eq(L.overlaps(COZY, chair, cat, {}), false)
  local far = prop("far", "chair", "floor", { x = 9, d = 0.2 })
  eq(L.overlaps(COZY, chair, far, {}), false)
  local flat = prop("flat", "chair", "floor", { d = 0 })
  local touching = prop("touch", "chair", "floor", { x = 5 + 0.78, d = 0 })
  eq(L.overlaps(COZY, flat, touching, {}), false, "touching edges do not overlap")
end)

test("wall items never block floor things; wall items block each other", function()
  local mirror = prop("m", "mirror", "wall", { y = 1.5 })
  local shelf = prop("s", "shelf", "wall", { y = 1.6 })
  local cubby = prop("c", "cubby", "floor", { d = 0.3 })
  eq(L.overlaps(COZY, mirror, cubby, {}), false)
  eq(L.overlaps(COZY, mirror, shelf, {}), true)
  local low = prop("h", "shelf", "wall", { y = 0.25 })
  eq(L.overlaps(COZY, mirror, low, {}), false)
end)

test("ceiling things collide on x only", function()
  local a = prop("a", "bare-bulb", "ceiling")
  local b = prop("b", "bare-bulb", "ceiling", { x = 5.3 })
  local c = prop("c", "bare-bulb", "ceiling", { x = 5.5 })
  eq(L.overlaps(COZY, a, b, {}), true)
  eq(L.overlaps(COZY, a, c, {}), false)
  eq(L.overlaps(COZY, a, prop("w", "mirror", "wall")), false)
end)

test("surface riders collide along the same edge only", function()
  local table = prop("t", "round-table", "floor")
  local surface = L.surfaces(COZY, { table })[1]
  local a = prop("a", "mug", "top", { on = "t", s = 0, o = 0.5 })
  local b = prop("b", "mug", "top", { on = "t", s = 0, o = 0.5 })
  local pos = L.riderPos(surface, a, COZY)
  a.x, a.y = pos.x, pos.y
  b.x, b.y = pos.x, pos.y
  eq(L.overlaps(COZY, a, b, { table, a, b }), true)
  local far = prop("f", "mug", "top", { on = "t", s = 0, o = 0.1 })
  local farPos = L.riderPos(surface, far, COZY)
  far.x, far.y = farPos.x, farPos.y
  eq(L.overlaps(COZY, a, far, { table, a, far }), false)

  local cubby = prop("c", "cubby", "floor")
  local shelfA = prop("sa", "mug", "top", { on = "c", s = 0, x = 5 })
  local shelfB = prop("sb", "mug", "top", { on = "c", s = 1, x = 5 })
  eq(L.overlaps(COZY, shelfA, shelfB, { cubby, shelfA, shelfB }), false)
  local other = prop("o", "mug", "top", { on = "x", s = 0, x = 5 })
  eq(L.overlaps(COZY, shelfA, other, { shelfA, other }), false)
end)

test("messes and finishes never collide", function()
  local dust = { id = "d", kind = "mess", ref = "dust", zone = "floor", x = 5 }
  local dust2 = { id = "d2", kind = "mess", ref = "dust", zone = "floor", x = 5 }
  eq(L.overlaps(COZY, dust, dust2, {}), false)
  local finish = { id = "f", kind = "finish", ref = "floor-oak", zone = "flooring", x = 0 }
  local finish2 = { id = "f2", kind = "finish", ref = "floor-oak", zone = "flooring", x = 0 }
  eq(L.overlaps(COZY, finish, finish2, {}), false)
end)

test("blockersAt returns the ids a placement overlaps, not rugs or messes", function()
  local chair = prop("chair", "chair", "floor", { d = 0.3 })
  local cat = prop("cat", "cat", "floor", { d = 0.3 })
  local rug = prop("rug", "rug", "floor", { d = 0.3 })
  local dust = { id = "dust", kind = "mess", ref = "dust", zone = "floor", x = 5 }
  local p = prop("p", "chair", "floor", { d = 0.3 })
  local blocked = L.blockersAt(COZY, { chair, cat, rug, dust }, p)
  eq(#blocked, 2)
  eq(blocked[1], "chair")
  eq(blocked[2], "cat")
end)

test("nearestFree slides in x before it steps in depth", function()
  local blocker = prop("b", "chair", "floor", { d = 0.5 })
  local p = prop("p", "chair", "floor", { d = 0.5 })
  local free = L.nearestFree(COZY, { blocker }, p)
  ok(free)
  eq(free.d, 0.5)
  ok(free.x > 5)
  eq(#L.blockersAt(COZY, { blocker }, free), 0)
  eq(p.x, 5, "the original placement is not changed")
  eq(p.d, 0.5)
end)

test("nearestFree takes the nearest free depth when the drop depth is full", function()
  local theme = customTheme()
  theme.props.blocker = { zones = { "floor" }, width = 13, height = 1, footDepth = 0.15 }
  local blocker = prop("b", "blocker", "floor", { d = 0.5 })
  local p = prop("p", "chair", "floor", { d = 0.5 })
  local free = L.nearestFree(theme, { blocker }, p)
  ok(free)
  eq(free.d, 0.3)
  eq(free.x, 5)
  eq(#L.blockersAt(theme, { blocker }, free), 0)
end)

test("nearestFree returns nil when there is no free spot at all", function()
  local theme = customTheme()
  theme.props.blocker = { zones = { "floor" }, width = 20, height = 1, footDepth = 3 }
  local blocker = prop("b", "blocker", "floor", { x = 5, d = 1.1 })
  local p = prop("p", "chair", "floor", { d = 0.5 })
  eq(L.nearestFree(theme, { blocker }, p), nil)
end)

test("a drop tests its own footprint; nearestFree is a separate helper", function()
  local blocker = prop("b", "chair", "floor", { d = 0.5 })
  local taken = prop("p", "chair", "floor", { d = 0.5 })
  eq(#L.blockersAt(COZY, { blocker }, taken), 1)
  ok(L.nearestFree(COZY, { blocker }, taken), "the old slide target still exists")
  local empty = prop("p2", "chair", "floor", { d = 0.5, x = 8 })
  eq(#L.blockersAt(COZY, { blocker }, empty), 0)
end)

test("a wall thing slides in x at its height, then in y", function()
  local blocker = prop("b", "shelf", "wall", { y = 2 })
  local free = L.nearestFree(COZY, { blocker }, prop("p", "shelf", "wall", { y = 2 }))
  ok(free)
  eq(free.x, 6.4)
  eq(free.y, 2)
  eq(#L.blockersAt(COZY, { blocker }, free), 0)

  local theme = customTheme()
  theme.props.big = { zones = { "wall" }, width = 20, height = 0.2 }
  local wide = prop("wide", "big", "wall", { y = 2 })
  local down = L.nearestFree(theme, { wide }, prop("p", "shelf", "wall", { y = 2 }))
  ok(down)
  eq(down.x, 5)
  eq(down.y, 1.8)
end)

test("a ceiling thing slides in x only", function()
  local blocker = prop("b", "bare-bulb", "ceiling")
  local free = L.nearestFree(COZY, { blocker }, prop("p", "bare-bulb", "ceiling"))
  ok(free)
  eq(free.x, 5.45)
  eq(free.y, nil)
  eq(free.zone, "ceiling")
end)

test("a rider slides along its edge and keeps x/y derived from s/o", function()
  local table = prop("t", "round-table", "floor")
  local surface = L.surfaces(COZY, { table })[1]
  local blocker = prop("b", "mug", "top", { on = "t", s = 0, o = 0.5 })
  local pos = L.riderPos(surface, blocker, COZY)
  blocker.x, blocker.y = pos.x, pos.y
  local ghost = prop("p", "mug", "top", { on = "t", s = 0, o = 0.5 })
  ghost.x, ghost.y = pos.x, pos.y
  local free = L.nearestFree(COZY, { table, blocker }, ghost)
  ok(free)
  eq(free.s, 0)
  eq(free.on, "t")
  eq(free.y, surface.y)
  ok(free.o > 0.5)
  near(free.x, L.riderPos(surface, free, COZY).x, 1e-12)
  eq(#L.blockersAt(COZY, { table, blocker }, free), 0)
end)

test("a legacy rider gets its s from y and its o from x when it slides", function()
  local table = prop("t", "round-table", "floor")
  local surface = L.surfaces(COZY, { table })[1]
  local legacy = prop("p", "mug", "top", { on = "t", y = surface.y, x = 5.2 })
  local free = L.nearestFree(COZY, { table }, legacy)
  ok(free)
  eq(free.s, 0)
  ok(free.o ~= nil)
  near(free.y, surface.y, 1e-12)
end)

test("surfaces carry s, the parent's scale and the scaled clearance", function()
  local cubby = prop("c", "cubby", "floor", { x = 5, d = 0.4, size = 1.25 })
  local surfaces = L.surfaces(COZY, { cubby })
  eq(#surfaces, 4)
  eq(surfaces[1].parentId, "c")
  eq(surfaces[1].s, 0)
  near(surfaces[1].scale, 1.25 * L.depthScale(0.4), 1e-12)
  near(surfaces[2].clearance, 0.36 * 1.25 * L.depthScale(0.4), 1e-12)
  local legacy = L.surfaces(COZY, { prop("t", "round-table", "floor") })
  near(legacy[1].y, math.floor((-0.05 + 0.86 * 0.93) * 1000 + 0.5) / 1000, 1e-12)
end)

test("a rider sits at its o along the edge, or at the centre if it is wider", function()
  local table = prop("t", "round-table", "floor", { x = 5 })
  local surface = L.surfaces(COZY, { table })[1]
  local left = L.riderPos(surface, { ref = "mug", size = 1, o = 0 }, COZY)
  local right = L.riderPos(surface, { ref = "mug", size = 1, o = 1 }, COZY)
  local middle = L.riderPos(surface, { ref = "mug", size = 1, o = 0.5 }, COZY)
  eq(left.on, "t")
  eq(left.y, surface.y)
  near(middle.x, (left.x + right.x) / 2, 1e-9)
  near(left.x, surface.minX + 0.12, 1e-3)
  near(right.x, surface.maxX - 0.12, 1e-3)
  local wide = L.riderPos(surface, { ref = "armchair", size = 1.25, o = 0 }, COZY)
  near(wide.x, (surface.minX + surface.maxX) / 2, 1e-3)
end)

test("a flipped parent mirrors a rider's o", function()
  local plain = prop("t", "armchair", "floor", { x = 5 })
  local flipped = prop("t", "armchair", "floor", { x = 5, flip = true })
  local rider = { ref = "mug", size = 1, o = 0.2 }
  local a = L.riderPos(L.surfaces(COZY, { plain })[1], rider, COZY)
  local b = L.riderPos(L.surfaces(COZY, { flipped })[1], rider, COZY)
  near(L.riderPos(L.surfaces(COZY, { flipped })[1], { ref = "mug", size = 1, o = 0.8 }, COZY).x, 10 - a.x, 1e-9)
end)

test("growing: wall things re-centre in the wall band", function()
  local centred = prop("m", "mirror", "wall")
  eq(L.canGrow(COZY, { centred }, centred, 1), true)
  local high = prop("m2", "mirror", "wall", { y = 2.25 })
  eq(L.canGrow(COZY, { high }, high, 1), false)
  local biggest = prop("m3", "mirror", "wall", { size = 1.25 })
  eq(L.canGrow(COZY, { biggest }, biggest, 1), false)
end)

test("growing: floor tops stay under the ceiling and ceiling bottoms above the floor", function()
  local theme = customTheme()
  theme.props.tall = { zones = { "floor" }, width = 1, height = 4 }
  local tall = prop("t", "tall", "floor", { d = 0 })
  eq(L.canGrow(theme, { tall }, tall, 1), false)
  local chair = prop("c", "chair", "floor", { d = 0 })
  eq(L.canGrow(COZY, { chair }, chair, 1), true)

  theme.props.hanging = { zones = { "ceiling" }, width = 1, height = 4.5 }
  local short = prop("h", "bare-bulb", "ceiling")
  eq(L.canGrow(COZY, { short }, short, 1), true)
  local long = prop("h2", "hanging", "ceiling")
  eq(L.canGrow(theme, { long }, long, 1), false)
end)

test("growing: a rider must still fit its edge span and clearance", function()
  local table = prop("t", "round-table", "floor")
  local mug = prop("u", "mug", "top", { on = "t", s = 0, y = L.surfaces(COZY, { table })[1].y })
  eq(L.canGrow(COZY, { table, mug }, mug, 1), true)
  local column = prop("c", "column", "floor")
  local onColumn = prop("u2", "mug", "top", { on = "c", s = 0, y = L.surfaces(COZY, { column })[1].y })
  eq(L.canGrow(COZY, { column, onColumn }, onColumn, 1), false)
  local cubby = prop("k", "cubby", "floor")
  local shelfY = L.surfaces(COZY, { cubby })[3].y
  local tall = prop("v", "tulip-vase", "top", { on = "k", s = 2, y = shelfY })
  eq(L.canGrow(COZY, { cubby, tall }, tall, 1), false)
end)

test("sizeStep walks 0.75, 1 and 1.25 and stops at both ends", function()
  eq(L.sizeStep(nil, 1), 1.25)
  eq(L.sizeStep(nil, -1), 0.75)
  eq(L.sizeStep(1, 1), 1.25)
  eq(L.sizeStep(1, -1), 0.75)
  eq(L.sizeStep(0.75, -1), nil)
  eq(L.sizeStep(1.25, 1), nil)
  eq(L.sizeStepUp(nil), 1.25)
  eq(L.sizeStepDown(nil), 0.75)
  eq(L.sizeStep(1.1, 1), nil)
end)
