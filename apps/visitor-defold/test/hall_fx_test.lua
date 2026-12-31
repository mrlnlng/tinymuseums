local Fx = require "lua.hall_fx"
-- The hall as lua/hall_scene.lua builds it, with one painting and the two room doors.
local Plan = require "lua.hall_plan"
local plan = Plan.new { slots = 1, doors = 0 }
local scene = require("lua.hall_scene").build { plan = plan, total = 1, member = true, member_sign = { label = "Juniper and Otto's Den" },
  slots = { { display = { pieceId = "0123456789", title = "Jiji Learns to Fish", canvas = { w = 2.05, h = 2.9 } } } },
  doors = require("lua.hall_doors").place({ { id = "a", to = "atelier", label = "Costume Atelier" }, { id = "p", to = "pond", style = "forest" } }) }

test("hall fx: the seeded random draws what ambience.ts's mulberry32 draws", function()
  local r = Fx.random(20261110)
  near(r(), 0.475855248049, 1e-11)
  near(r(), 0.437227838440, 1e-11)
  near(r(), 0.773696853779, 1e-11)
end)

test("hall fx: dust stays inside the view, wherever it goes, and swells and fades over its life", function()
  local r = Fx.random(1)
  local motes = Fx.dust(r)
  eq(#motes, 14)
  for i = 1, 600 do
    local cam = { x = 40 + i / 20, y = 50 - i / 30, w = 26, h = 18 }
    if i > 300 then cam.x, cam.y = 5, 5 end
    Fx.dust_step(motes, r, i / 60, 1 / 60, cam)
    for _, m in ipairs(motes) do
      ok(math.abs(m.x - cam.x) <= 14 + 1e-9 and math.abs(m.y - cam.y) <= 10 + 1e-9)
      ok(m.drawn >= 0 and m.drawn <= Fx.DUST.maxSize)
    end
  end
end)

test("hall fx: a thing beside a join is in view through the strip that shows its room, and only there", function()
  local foyer, great = plan.by_id.foyer, plan.by_id.great
  local cam = { x = great.x0 + 1, y = 3, w = 10, h = 6 }
  local tree = { x = foyer.x1 - 2, y = 1, w = 2, h = 3 }
  local own = { room = "great", dx = 0, x0 = great.x0, x1 = cam.x + 5 }
  eq(Fx.in_view(tree, cam, { own }, plan), false)
  local beside = { room = "foyer", dx = great.x0 - foyer.x1, x0 = cam.x - 5, x1 = great.x0 }
  eq(Fx.in_view(tree, cam, { own, beside }, plan), true)
  eq(Fx.in_view({ x = foyer.x1 - 9, y = 1, w = 2, h = 3 }, cam, { own, beside }, plan), false)
  eq(Fx.in_view({ x = tree.x, y = 9, w = 2, h = 3 }, cam, { own, beside }, plan), false)
end)

test("hall fx: a landing kicks four puffs out beside the feet that grow and fade in half a second", function()
  local r = Fx.random(2)
  local list = Fx.puffs()
  Fx.puff(list, r, 5, 0, 3)
  local shown = 0
  for _, p in ipairs(list) do if p.visible then shown = shown + 1 end end
  eq(shown, 4)
  ok(list[1].x < 5 and list[3].x > 5); eq(list[1].z, 3)
  Fx.puff_step(list, 0.05)
  ok(list[1].size > Fx.PUFF.startSize and list[1].alpha < 0.38)
  for _ = 1, 20 do Fx.puff_step(list, 0.05) end
  for _, p in ipairs(list) do eq(p.visible, false) end
end)

test("hall fx: petals fall across the pond door and start again above it", function()
  local s = Fx.petals({ x = 20, width = 2, base = 0, height = 2.8 })
  for i = 1, 3000 do Fx.petals_step(s, i / 60, 1 / 60) end
  for i = 1, 7 do
    local p = s[i]
    ok(math.abs(p.px - 20) < 1 + 0.35 * 1.7 + 0.3, "x " .. p.px)
    ok(p.y > -0.2 and p.y < 2.8 + 1.3, "y " .. p.y)
  end
end)

test("hall fx: contact shadows lie at the feet of what stands, under it", function()
  local p = scene.by_key.s1
  local s = Fx.shadow_for(p)
  near(s.w, p.w * 0.85); near(s.h, s.w * 0.2)
  near(s.y, p.foot + 0.05)
  ok(s.z > Plan.Z.label and s.z < Plan.Z.prop)
  for _, key in ipairs({ "c1", "g1", "help-center", "hall-christmas-tree" }) do ok(Fx.shadow_for(scene.by_key[key]), key) end
  for _, key in ipairs({ "p1", "d1", "door", "c2" }) do eq(Fx.shadow_for(scene.by_key[key]), nil) end
end)

test("hall fx: a painting's light falls from its own ceiling onto its upper part", function()
  local room = { y1 = 9, balcony = 3.3 }
  local at = { by_id = { great = room } }
  local over, under = Fx.beam({ room = "great", x = 1, y = 6, w = 2, h = 3 }, at), Fx.beam({ room = "great", x = 1, y = 2, w = 2, h = 1 }, at)
  ok(over.y + over.h / 2 < 9 and over.y + over.h / 2 > 8); near(over.y - over.h / 2, 4.5 + 3 * 0.45); near(over.w, 2.3)
  ok(under.y + under.h / 2 < 3.3)
end)

test("hall fx: the statue's notes rise and fade over 3.2 s; the coin wiggles, then spins away", function()
  local stand = { x = 1, y = 0.6, z = 0.3, h = 2 }
  local n = Fx.notes(stand, 1)
  near(n.alpha, 1); near(n.x, 1 + 2 * 0.297); near(n.y, 0.6 + 2 * (0.477 + 0.271 / 3.2)); near(n.w, 2 * 0.594)
  ok(Fx.notes(stand, 0.1).alpha < 1)
  eq(Fx.notes(stand, 3.2), nil)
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
  near(g.alpha, 0.28); near(g.y, 0.93 + (0.5 - 0.063) * 3.1); near(g.z, 0.31); near(g.w, 0.2 * 2.26)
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

