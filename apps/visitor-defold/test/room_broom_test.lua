-- lua/room_broom.lua: the broom's pure geometry and words, held to the server's dust model
-- (packages/core/src/rooms/work.ts) and the room's own mess rules (lua/room.lua).
local B = require "lua.room_broom"
local COZY = require "lua.cozy_spec"
local Room = require "lua.room"

test("the chip names the remaining spots, and the six-spot cap is the server's", function()
  eq(B.MAX_SPOTS, 6)
  eq(B.spots_label(3), "3 spots left")
  eq(B.spots_label(1), "1 spot left")
  eq(B.spots_label(0), "All clean!")
  eq(B.count({ {}, {}, {} }), 3)
end)

test("dust sinks like the room's own dust; cobwebs keep to the wall's top corners", function()
  local dust = B.layout({ id = "dust-1", ref = "dust", zone = "floor", x = 4 }, 12)
  ok(dust)
  eq(dust.image, "prop-dust")
  near(dust.w, COZY.messes.dust.width)
  near(dust.x, 4)
  near(dust.y - dust.h / 2, COZY.floorY - 0.35 * dust.h)
  -- The owner's replacement is the tall 393x238 pile, not the old flat 2.67 pile.
  near(COZY.aspect.dust, 393 / 238, 1e-12)
  near(COZY.messes.dust.height, COZY.messes.dust.width / COZY.aspect.dust, 1e-12)

  local web = B.layout({ id = "dust-2", ref = "cobweb", zone = "wall", x = 0.1 }, 12)
  near(web.x, web.w / 2)
  near(web.y + web.h / 2, Room.CEILING)
  eq(web.flip, false)
  local right = B.layout({ id = "dust-2", ref = "cobweb", zone = "wall", x = 11.9 }, 12)
  near(right.x, 12 - right.w / 2)
  eq(right.flip, true)
end)

test("a spot is clamped inside the room, and a wall thing uses the server's bottom edge", function()
  local left = B.layout({ id = "dust-3", ref = "old-canvases", zone = "floor", x = -3 }, 12)
  near(left.x, left.w / 2)
  local wall = B.layout({ id = "dust-4", ref = "stain", zone = "wall", x = 5, y = 1.25 }, 12)
  near(wall.y - wall.h / 2, 1.25)
end)

test("the owner's broom and dustpan lean by the door; the dustpan stays as the target", function()
  local stand = B.broom_layout(false)
  near(stand.x, B.STAND.x)
  near(stand.y - stand.h / 2, COZY.floorY - 0.02, 1e-9)
  eq(stand.image, "broom-stand")
  near(stand.w / stand.h, B.STAND.aspect, 1e-12)
  near(B.STAND.aspect, 507 / 615, 1e-12)

  local pan = B.broom_layout(true)
  eq(pan.image, "broom-dustpan")
  near(pan.h, stand.h)
  near(pan.y, stand.y)
  near(pan.w, stand.w * (1 - B.DUSTPAN.x0))
  near(pan.x, stand.x - stand.w / 2 + stand.w * (B.DUSTPAN.x0 + 1) / 2)
  ok(B.hit(stand, stand.x + stand.w / 2 + 0.1, stand.y, 0.2))
  ok(not B.hit(stand, stand.x + stand.w / 2 + 0.4, stand.y, 0.2))
  ok(B.disc_hit(3, 1, 0.4, 3.2, 1.1))
  ok(not B.disc_hit(3, 1, 0.4, 3.5, 1))
end)

test("a spot is swept when the feet pass within its extent", function()
  local dust = { id = "dust-1", ref = "dust", zone = "floor", x = 4 }
  ok(B.underfoot(dust, 4, 12))
  ok(B.underfoot(dust, 4.35, 12)) -- half the dust plus the feet reach
  ok(not B.underfoot(dust, 4.7, 12))

  -- A cobweb is high on the wall, but its floor extent is the corner it hangs over.
  local web = { id = "dust-2", ref = "cobweb", zone = "wall", x = 0.1 }
  ok(B.underfoot(web, 0.6, 12))
  ok(not B.underfoot(web, 1.5, 12))

  -- A legacy spot clamped to the wall is still reachable at the room's walk limit.
  local old = { id = "legacy-a", ref = "dust", zone = "floor", x = -1 }
  ok(B.underfoot(old, Room.MIN_X, 12))
end)

test("arrows pick the nearest off-screen spot on each side", function()
  local spots = {
    { id = "far-left", ref = "dust", zone = "floor", x = 1 },
    { id = "near-left", ref = "dust", zone = "floor", x = 4 },
    { id = "shown", ref = "dust", zone = "floor", x = 9 },
    { id = "near-right", ref = "dust", zone = "floor", x = 17 },
    { id = "far-right", ref = "dust", zone = "floor", x = 19 },
  }
  -- Camera at 10, a 10-unit window: visible x is 5..15.
  local left, right = B.arrow_targets(spots, 10, 10, 20)
  eq(left.id, "near-left")
  eq(right.id, "near-right")

  -- Nothing off screen: no arrows.
  local none_left, none_right = B.arrow_targets({ { id = "a", ref = "dust", zone = "floor", x = 9 } }, 10, 10, 20)
  eq(none_left, nil)
  eq(none_right, nil)

  -- A spot just off the edge is still an arrow target, and a centre on the edge is not.
  local edge_left = B.arrow_targets({ { id = "edge", ref = "dust", zone = "floor", x = 4.9 } }, 10, 10, 20)
  eq(edge_left.id, "edge")
  local on_edge = B.arrow_targets({ { id = "edge", ref = "dust", zone = "floor", x = 5 } }, 10, 10, 20)
  eq(on_edge, nil)
end)

test("the broom glints only while there is dust, and carrying makes it brighter", function()
  eq(B.glint(0, false, false), 0)
  local idle = B.glint(0, false, true)
  local held = B.glint(0.35, true, true)
  ok(idle > 0 and idle < 1)
  ok(held > idle)
end)

test("the sparkle wave spreads out and fades", function()
  local start = B.wave(0, { x = 4, y = 1 }, 12)
  local end_wave = B.wave(B.WAVE_SECONDS, { x = 4, y = 1 }, 12)
  eq(#start, 14)
  ok(math.abs(start[1].x - 4) < 1.2)
  ok(end_wave[1].alpha < 0.05)
  ok(end_wave[1].x > start[1].x + 1)
end)

test("the stand tap picks the broom up or puts it back; walking keeps the pointer", function()
  eq(B.pointer("press", false, true, true, false), "toggle")
  eq(B.pointer("press", true, true, true, false), "toggle")
  eq(B.pointer("press", false, false, true, false), "click")
  eq(B.pointer("press", true, true, false, "left"), "arrow")
  eq(B.pointer("press", true, true, false, "right"), "arrow")
  eq(B.pointer("press", false, true, false, "left"), "pass")
  eq(B.pointer("press", true, false, false, "left"), "pass")
  eq(B.pointer("press", false, true, false, false), "pass")
  for _, kind in ipairs({ "drag", "release", "hold" }) do
    eq(B.pointer(kind, false, true, true, false), "pass")
    eq(B.pointer(kind, true, true, false, "left"), "pass")
  end
end)
