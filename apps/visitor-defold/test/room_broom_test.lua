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

test("grown dust lies forward of starter dust; cobwebs keep to the wall's top corners", function()
  local dust = B.layout({ id = "dust-1", ref = "dust", zone = "floor", x = 4 }, 12)
  ok(dust)
  eq(dust.image, "prop-dust")
  near(dust.w, COZY.messes.dust.width)
  near(dust.x, 4)
  near(dust.y - dust.h / 2, COZY.floorY - 0.98 * dust.h)
  local starter = B.layout({ id = "legacy-starter-dust-floor", ref = "dust", zone = "floor", x = 4 }, 12)
  near(starter.y - starter.h / 2, COZY.floorY - 0.22 * starter.h)
  ok(dust.y < starter.y)
  near(COZY.aspect.dust, 254 / 200, 1e-12)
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
  local authored = B.layout({ id = "legacy-starter-dust-left-web", ref = "cobweb", zone = "wall", x = 2.94, y = 1.87 }, 12)
  near(authored.x, 2.94)
  near(authored.y - authored.h / 2, 1.87)
end)

test("a pointer hit takes a padded box, an arrow a disc", function()
  local box = { x = 4, y = 0.3, w = 0.4, h = 0.2 }
  ok(B.hit(box, 4.3, 0.3, 0.12))
  ok(not B.hit(box, 4.6, 0.3, 0.12))
  ok(B.disc_hit(3, 1, 0.4, 3.2, 1.1))
  ok(not B.disc_hit(3, 1, 0.4, 3.5, 1))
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

test("the sparkle wave spreads out and fades", function()
  local start = B.wave(0, { x = 4, y = 1 }, 12)
  local end_wave = B.wave(B.WAVE_SECONDS, { x = 4, y = 1 }, 12)
  eq(#start, 14)
  ok(math.abs(start[1].x - 4) < 1.2)
  ok(end_wave[1].alpha < 0.05)
  ok(end_wave[1].x > start[1].x + 1)
end)

test("the owner's tap sweeps a spot, walks to an arrow's dust or opens the repair bench", function()
  eq(B.pointer("press", true, true, false, false), "dust")
  eq(B.pointer("press", true, false, "left", false), "arrow")
  eq(B.pointer("press", true, false, false, true), "repair")
  eq(B.pointer("press", true, true, "left", true), "dust")
  eq(B.pointer("press", true, false, false, false), "pass")
  -- A visitor never sweeps: the tap walks the room.
  eq(B.pointer("press", false, true, "left", true), "pass")
  for _, kind in ipairs({ "drag", "release", "hold" }) do
    eq(B.pointer(kind, true, true, "left", true), "pass")
  end
end)
