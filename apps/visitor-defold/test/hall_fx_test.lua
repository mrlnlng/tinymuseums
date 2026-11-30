local Fx = require "lua.hall_fx"

test("hall fx: the seeded random draws what ambience.ts's mulberry32 draws", function()
  local r = Fx.random(20261110)
  near(r(), 0.475855248049, 1e-11)
  near(r(), 0.437227838440, 1e-11)
  near(r(), 0.773696853779, 1e-11)
end)

test("hall fx: a painting's beam reaches from above the view to just over half its height (spotlight.ts)", function()
  local l = Fx.light({ x = 3, y = 0.47 + 1.5, w = 2, h = 3 })
  near(l.beam.w, 2.3)
  near(l.beam.y + l.beam.h / 2, 6.2)
  near(l.beam.y - l.beam.h / 2, 0.47 + 3 * 0.45)
  near(l.halo.w, 3.1); near(l.halo.h, 4.2); near(l.halo.y, 1.97)
  near(l.pool.y, -0.5); near(l.pool.z, -0.38)
  -- A painting hung higher (over a door) lifts its beam's top with it.
  near(Fx.light({ x = 3, y = 1.47 + 1.5, w = 2, h = 3 }).beam.y, l.beam.y + 1)
end)

test("hall fx: the light brightens near the camera and eases (scene.ts nearMargin, 0.6 s)", function()
  local p = { x = 10, w = 2 }
  local c = Fx.light_level(0, p, 10, 0.6)
  near(c, 1 - math.exp(-1))
  eq(Fx.light_level(0, p, 20, 0.6), 0)
  local beam, halo, pool = Fx.light_alpha(1)
  near(beam, 0.22); near(halo, 0.11); near(pool, 0.08)
  beam = Fx.light_alpha(0)
  near(beam, 0.22 * 0.8)
end)

test("hall fx: dust stays inside the view and fades over its life", function()
  local r = Fx.random(1)
  local motes = Fx.dust(r)
  eq(#motes, 14)
  for _ = 1, 600 do Fx.dust_step(motes, r, 1, 1 / 60, 100, 4, 5) end
  for _, m in ipairs(motes) do
    ok(m.x >= 99 and m.x <= 105, "x in view " .. m.x)
    ok(m.y >= 0.4 and m.y <= 5)
    ok(m.glow >= 0 and m.glow <= 0.22)
  end
end)

test("hall fx: a landing kicks four puffs out beside the feet that grow and fade in half a second", function()
  local r = Fx.random(2)
  local list = Fx.puffs()
  Fx.puff(list, r, 5, 0)
  local shown = 0
  for _, p in ipairs(list) do if p.visible then shown = shown + 1 end end
  eq(shown, 4)
  ok(list[1].x < 5 and list[3].x > 5)
  Fx.puff_step(list, 0.05)
  ok(list[1].size > 0.1 and list[1].alpha < 0.38)
  for _ = 1, 20 do Fx.puff_step(list, 0.05) end
  for _, p in ipairs(list) do eq(p.visible, false) end
end)

test("hall fx: petals fall across the pond door and start again above it", function()
  local s = Fx.petals({ x = 20, width = 2, base = 0, height = 2.8 })
  for i = 1, 3000 do Fx.petals_step(s, i / 60, 1 / 60) end
  for i = 1, 7 do
    local p = s[i]
    ok(math.abs(p.px - 20) < 1.35 + 0.2, "x " .. p.px)
    ok(p.y > -0.2 and p.y < 2.8 + 0.8, "y " .. p.y)
  end
end)

test("hall fx: contact shadows under pedestals, counters, the lobby door, booth and tree only", function()
  local s = Fx.shadow_for({ name = "pedestal-3", key = "s1", x = 5, y = 0.6, w = 1.14, h = 1.55 })
  near(s.w, 1.14 * 0.85); near(s.y, 0.6 - 0.775 + 0.03); near(s.h, 1.14 * 0.85 * 0.2); eq(s.z, -0.36)
  near(Fx.shadow_for({ key = "c1", name = "cafe-front", x = 0, y = 0.77, w = 4.96, h = 2.3 }).w, 4.96 * 0.9)
  near(Fx.shadow_for({ name = "door", x = 0, y = 1.165, w = 2, h = 2.81 }).y, 1.165 - 1.405 + 0.03)
  near(Fx.shadow_for({ name = "hall-christmas-tree", x = 2, y = 0.93, w = 2.26, h = 3.1 }).y, 0.93 - 1.55 + 0.186)
  eq(Fx.shadow_for({ key = "d1", name = "door", x = 0, y = 1, w = 1, h = 1 }), nil) -- a gallery door has none
  eq(Fx.shadow_for({ key = "p1", name = "piece-1", x = 0, y = 1, w = 1, h = 1 }), nil)
end)

test("hall fx: the statue's notes rise and fade over 3.2 s; the coin wiggles, then spins away", function()
  local n = Fx.notes({ x = 1, y = 0.6, z = 0.3 }, 1)
  near(n.alpha, 1); near(n.x, 1.46); near(n.y, 0.6 + 0.74 + 0.42 / 3.2)
  ok(Fx.notes({ x = 1, y = 0.6, z = 0.3 }, 0.1).alpha < 1)
  eq(Fx.notes({ x = 1, y = 0.6, z = 0.3 }, 3.2), nil)
  eq(Fx.coin_wiggle(1), 0)
  ok(math.abs(Fx.coin_wiggle(3.2 + 0.05)) > 0)
  local scale, turn = Fx.coin_vanish(0.175)
  near(scale, 0.5); near(turn, 0.175 * 9)
  eq((Fx.coin_vanish(0.35)), 0)
end)

test("hall fx: the cafe cat loops four frames, 200 ms each", function()
  eq(Fx.frame(0, 200, 4), 1)
  eq(Fx.frame(0.21, 200, 4), 2)
  eq(Fx.frame(0.79, 200, 4), 4)
  eq(Fx.frame(0.81, 200, 4), 1)
end)

test("hall fx: the tree's topper glow pulses between 0.22 and 0.34", function()
  local tree = { x = 2.02, y = 0.93, w = 2.26, h = 3.1, z = 0.3 }
  local g = Fx.tree_glow(tree, 0, false)
  near(g.alpha, 0.28); near(g.y, 0.93 + (0.5 - 0.063) * 3.1); near(g.z, 0.31)
  near(Fx.tree_glow(tree, math.pi / 2 / 0.35, false).alpha, 0.34)
end)

test("overlays: the room stands still while any overlay is open", function()
  local O = require "lua.overlays"
  eq(O.any(), false)
  O.set("viewer", true); O.set("coin", true)
  eq(O.any(), true)
  O.set("viewer", false)
  eq(O.any(), true)
  O.set("coin", false)
  eq(O.any(), false)
end)

test("?paintings=N repeats the first page's slots to N with nothing more to fetch (Museum.tsx)", function()
  local Hall = require "lua.hall"
  local page = { epochId = 1, slots = { { index = 0, display = { pieceId = "a" } }, { index = 1, display = { pieceId = "b" } } }, nextIndex = 2, totalSlots = 9 }
  local s = Hall.stretched(page, "5")
  eq(#s.slots, 5); eq(s.slots[5].index, 4); eq(s.slots[5].display.pieceId, "a"); eq(s.nextIndex, nil); eq(s.totalSlots, 5)
  eq(page.slots[1].index, 0) -- the page itself is left alone
  eq(Hall.stretched(page, "2"), page); eq(Hall.stretched(page, "x"), page); eq(Hall.stretched(page, "2.5"), page)
  eq(Hall.stretched(page, "1001"), page); eq(Hall.stretched(page, nil), page)
end)

test("hall input: an upward flick from the character hops; a tap on its middle jumps (flick.ts, character.ts)", function()
  local I = require "lua.hall_input"
  eq(I.is_upward_flick(5, -40, 200), true)
  eq(I.is_upward_flick(30, -40, 200), false) -- too sideways
  eq(I.is_upward_flick(0, -40, 400), false) -- too slow
  eq(I.is_upward_flick(0, -20, 100), false) -- too short
  eq(I.flick_direction(5), 0); eq(I.flick_direction(20), 1); eq(I.flick_direction(-20), -1)
  local f = { x = 2, y = 0.8, height = 1.36 }
  eq(I.under(f, 2.3, 0.8), true); eq(I.under(f, 2.4, 0.8), false); eq(I.under(f, 2.55, 0.8, 1.6), true)
  eq(I.pointer_over({ url = "x" }), true); eq(I.pointer_over({ name = "pedestal-1", interactive = true }), true); eq(I.pointer_over({ interactive = false }), false); eq(I.pointer_over(nil), false)
end)

test("traversal: a wheel notch nudges the camera and adds to its glide (traversal.ts wheel)", function()
  local T = require "lua.traversal"
  local t = T.new()
  t:reset(0)
  t:set_view(0.01, 3.6)
  t:wheel(100)
  near(t.camera_x, 100 * 0.01 * 0.4)
  near(t.velocity, 100 * 0.01 * 0.4 * 8)
  t:wheel(30000)
  eq(t.velocity, 7)
end)

test("the camera goes on past the floor's end to show the whole gift shop counter (room.ts cameraBounds)", function()
  local Hall = require "lua.hall"
  near(Hall.camera_max_x({ giftShopX = 100, totalLength = 100 }), 100 + 2.8 * 1104 / 836 / 2 + 0.15)
  eq(Hall.camera_max_x({ totalLength = 40 }), 40)
end)
