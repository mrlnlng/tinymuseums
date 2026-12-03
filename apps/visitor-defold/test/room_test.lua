-- lua/room.lua against the web room: room-light.ts darknessAt (values from the TS), cozy.ts placement rules.
local Room = require "lua.room"

local dirty = { gloom = 0.86, suns = { { x = 4.2, y = 1.6, width = 1.05, height = 1.3 } }, lamps = { { x = 3.3, y = 2.5 } } }

test("the dark matches room-light.ts darknessAt", function()
  local cases = {
    { 4.4, 1.5, 0.212990641493 }, { 0.2, 4, 0.723292836615 }, { -2, 2, 0.850226604348 }, { 3, 4.8, 0.610731497796 },
    { 3, -1.5, 0.658895212450 }, { 5.9, 0.05, 0.569018221492 }, { 12, 1, 0.903793961004 },
  }
  for _, c in ipairs(cases) do near(Room.darkness(dirty, 6, c[1], c[2]), c[3], 1e-9, c[1] .. "," .. c[2]) end
  local clean = { gloom = 0, suns = dirty.suns, lamps = dirty.lamps }
  for x = 0.5, 5.5, 0.5 do ok(Room.darkness(clean, 6, x, 1) < 0.15) end
end)

test("the visitor's shade is personal/room.ts setShade at its feet", function()
  -- 1 - 0.72*dark and the sepia matrix's row sums at (3, 0.1), from the web's room-light.ts.
  local r, g, b, d = Room.character_shade(dirty, 6, 3)
  near(d, 0.4375775864, 1e-9); near(r, 0.8596895476, 1e-9); near(g, 0.7860077224, 1e-9); near(b, 0.6535795771, 1e-9)
  local clean = { gloom = 0, suns = dirty.suns, lamps = dirty.lamps }
  local cr, cg, cb, cd = Room.character_shade(clean, 6, 3)
  ok(cd < d and cr > r and cg > g and cb > b, "a clean room is lighter and less warm")
end)

test("the shade plane covers the floor Decorate uncovers below the room", function()
  -- main/room/decor.lua extends the floor by two tiles from -2.6: -7.8 (R2-9).
  ok(Room.SHADE.bottom <= -7.8, "the shaded plane reaches the extended floor")
  ok(Room.SHADE.bottom < -3 and Room.SHADE.top == 7)
end)

test("gloom counts dirt but not wear, and light finds windows and bulbs", function()
  eq(Room.gloom({ { kind = "mess", ref = "wall-wear" }, { kind = "prop", ref = "mug" } }), 0)
  near(Room.gloom({ { kind = "mess", ref = "dust" }, { kind = "mess", ref = "stain" } }), 0.54)
  near(Room.gloom({}) + Room.gloom({ { kind = "mess", ref = "dust" } }), 0.47)
  local l = Room.light({ { kind = "prop", ref = "attic-window", x = 8, y = 2.25 }, { kind = "prop", ref = "bare-bulb", x = 6.2 } })
  eq(#l.suns, 1); eq(l.suns[1].y, 2.25); eq(l.lamps[1].y, 2.5)
end)

test("a room is clean once no mess is left, wear included", function()
  ok(Room.is_clean({ { kind = "prop", ref = "mug" } })); ok(Room.is_clean({}))
  ok(not Room.is_clean({ { kind = "mess", ref = "wall-wear" } }))
end)

test("placements stand where cozy.ts puts them", function()
  local feet = 0.12 - 1.36 / 2
  eq(Room.base_y({ zone = "wall", ref = "mirror", y = 1.2 }, 2), 1.2)
  near(Room.base_y({ zone = "wall", ref = "mirror" }, 2), 1.3)
  eq(Room.base_y({ zone = "floor", ref = "cubby" }, 1), -0.05)
  near(Room.base_y({ zone = "floor", ref = "rug" }, 0.5), feet - 0.35)
  near(Room.base_y({ zone = "floor", ref = "dust" }, 0.2), feet - 0.07)
  local all = { { id = "t", zone = "floor", ref = "round-table", kind = "prop", x = 3 }, { id = "m", zone = "top", on = "t", ref = "mug", kind = "prop", x = 3, y = 0.8 } }
  near(Room.depth(all[2], 0.24, all), 0.16 + (3 - 1.38) * 0.09 + 0.04)
  eq(Room.depth({ zone = "wall", kind = "mess" }, 1, all), 0.03)
end)

test("cobwebs keep to the corners, boards to the far end, wear covers its surface", function()
  local items = Room.items({
    { id = "a", kind = "mess", ref = "cobweb", zone = "wall", x = 0.6, y = 2.85 },
    { id = "b", kind = "mess", ref = "cobweb", zone = "wall", x = 11.4, y = 2.85, flip = true },
    { id = "c", kind = "mess", ref = "boards", zone = "wall", x = 3, y = 0.1 },
    { id = "d", kind = "mess", ref = "wall-wear", zone = "wall", x = 6, y = 1 },
    { id = "e", kind = "prop", ref = "fish-koi", zone = "wall", x = 6, y = 1 },
  }, 12)
  eq(#items, 4, "a removed procedural fish has no picture")
  near(items[1].x, 0.55); eq(items[1].flip, false); near(items[1].y + items[1].h / 2, Room.CEILING)
  near(items[2].x, 12 - 0.55); eq(items[2].flip, true)
  near(items[3].x, 12 - 0.65 - 0.05)
  eq(items[4].cover, true); eq(items[4].x1, 12)
  eq(#Room.kept({ { ref = "fish-koi" }, { ref = "mug" } }), 1)
end)

test("finishes fall back to the theme's default and the panelling strip comes and goes", function()
  eq(Room.finish_in({}, "wallpaper"), "wallpaper-cream")
  eq(Room.finish_in({ { kind = "finish", zone = "wallpaper", ref = "wallpaper-ornate" } }, "wallpaper"), "wallpaper-ornate")
  eq(Room.finish_in({ { kind = "finish", zone = "wallpaper", ref = "nope" } }, "wallpaper"), "wallpaper-cream")
  local size = function() return 100, 100 end
  eq(#Room.backdrop({}, 12, size), 5)
  eq(#Room.backdrop({ { kind = "finish", zone = "baseboard", ref = "baseboard-short" } }, 12, size), 4)
  local tiles = Room.tiles({ x0 = -14, x1 = 26, bottom = 0, top = 9, tile_w = 1, tile_h = 1 }, -0.5, 1.5)
  eq(#tiles, 3 * 9); eq(tiles[1].x, -0.5)
end)

test("room: signs take the dark once, above the shade; the open sign turns with an overshoot", function()
  ok(Room.SIGN_Z > Room.SHADE.z, "the shade must not darken the signs a second time")
  local r, g, b = Room.sign_tint(0)
  eq(r, 1); eq(g, 1); eq(b, 1)
  r, g, b = Room.sign_tint(0.5)
  near(r, 0.65, 1e-9); ok(g < r and b < g)
  near(Room.bezier(0.34, 1.4, 0.5, 1, 0.5), 1.1, 0.1)
  local w0, new0 = Room.flip_at(0)
  near(w0, 1, 1e-9); ok(not new0)
  local w1, new1 = Room.flip_at(Room.FLIP_SECONDS)
  near(w1, 1, 1e-9); ok(new1)
  local wm = Room.flip_at(Room.FLIP_SECONDS * 0.2)
  ok(wm < 0.9)
end)

test("room: bulbs breathe and stutter with the web's opacity formula", function()
  near(Room.bulb_opacity(0.35, 0, 0), 0.315)
  near(Room.bulb_opacity(0.35, math.pi / 2 - 0.2, 100), 0.35)
  local phase = math.pi / 2 - 0.013 * 100
  near(Room.bulb_opacity(0.35, phase, 100), 0.35 * (0.9 + 0.1 * math.sin(0.2 + phase)) * 0.6)
end)

test("room: dirty-air motes are seeded, bounded and drift with time", function()
  local a, seed = Room.drift(3, 70)
  local b = Room.drift(3, 70)
  eq(#a, 70); eq(a[1].along, b[1].along); eq(a[70].phase, b[70].phase)
  ok(seed ~= 3)
  local x0, y0 = Room.mote_at(a[1], 12, 0)
  local x1, y1 = Room.mote_at(a[1], 12, 10000)
  ok(x0 >= -0.01 and x0 <= 12.01); ok(y0 >= -0.69 and y0 <= 3.89)
  ok(math.abs(x1 - x0) + math.abs(y1 - y0) > 0.001)
end)

test("room: tidy halos breathe from 0.6 to full opacity and warm their drawing", function()
  near(Room.tidy_breath(0), 0.5)
  near(Room.tidy_breath(420 * math.pi / 2), 1)
  near(Room.tidy_breath(420 * math.pi * 3 / 2), 0)
  near(0.6 + 0.4 * Room.tidy_breath(0), 0.8)
  near(1 + 0.18 * Room.tidy_breath(420 * math.pi / 2), 1.18)
end)

test("room: the landing band is a faint breathing tint, stronger on a surface", function()
  near(Room.band_opacity(false, 0), 0.14)
  near(Room.band_opacity(false, 260 * math.pi / 2), 0.20)
  near(Room.band_opacity(true, 260 * math.pi * 3 / 2), 0.36)
end)

test("a vertical-stripe paper is one tall tile per column, not a stack of squares", function()
  local size = function(name)
    local s = Room.SPEC.sizes[name]
    return s and s[1] or 1, s and s[2] or 1
  end
  local strips = Room.backdrop({ { kind = "finish", zone = "wallpaper", ref = "wallpaper-peach-stripes" } }, 20, size)
  local paper = strips[1]
  eq(paper.image, "wallpaper-peach-stripes")
  eq(paper.tile_w, 0.62)
  near(paper.tile_h, 9, 1e-9)
  -- -9..9 world units: 30 columns, one row (a square stack would be 30 x 15 = 450 sprites).
  eq(#Room.tiles(paper, -9, 9), 30)
  eq(Room.tiles(paper, -9, 9)[1].row, 0)
  local cream = Room.backdrop({ { kind = "finish", zone = "wallpaper", ref = "wallpaper-cream" } }, 20, size)[1]
  near(cream.tile_h, 9, 1e-9)
  -- A patterned paper keeps its rows, and its picture's scale.
  local blue = Room.backdrop({ { kind = "finish", zone = "wallpaper", ref = "wallpaper-blue-floral" } }, 20, size)[1]
  ok(blue.tile_h < 3, "blue floral keeps its 2.05-unit tile height")
  ok(#Room.tiles(blue, -9, 9) > 18, "blue floral needs more than one row")
end)
