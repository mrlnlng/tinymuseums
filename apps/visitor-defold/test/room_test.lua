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
  for x = 0.5, 5.5, 0.5 do
    ok(Room.darkness(clean, 6, x, 1) < 0.15)
    ok(Room.darkness(dirty, 6, x, 1) < 0.65, "no part is lost to the dark, x " .. x)
  end
  ok(Room.darkness(clean, 6, 3, 1) < Room.darkness(dirty, 6, 3, 1), "clean is lighter than dirty")
  ok(Room.darkness(dirty, 6, 3, 4.8) > Room.darkness(dirty, 6, 3, 4), "the ceiling is darker than the wall")
end)

test("the visitor dims in a dark room and keeps their own colours, with no yellow cast", function()
  -- One brightness for red, green and blue, from the web's room-light.ts dark at the feet (3, 0.1).
  local bright, dark = Room.character_shade(dirty, 6, 3)
  near(dark, 0.4375775864, 1e-9); near(bright, 0.8596895476, 1e-9)
  local clean = { gloom = 0, suns = dirty.suns, lamps = dirty.lamps }
  for x = 0.5, 5.5, 0.5 do eq((Room.character_shade(clean, 6, x)), 1) end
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
  eq(Room.light({ { kind = "mess", ref = "stain" } }).gloom, 0)
  eq(#l.suns, 1); eq(l.suns[1].y, 2.25); eq(l.lamps[1].y, 2.5)
  -- The owner's new windows light their own art, as the attic window does.
  local w = Room.light({ { kind = "prop", ref = "window", x = 4 }, { kind = "prop", ref = "arch-window", x = 8, y = 1.6 } })
  eq(#w.suns, 2); near(w.suns[1].width, Room.SPEC.props.window.width); eq(w.suns[2].y, 1.6)
end)

test("a room is clean once no mess is left, wear included", function()
  ok(Room.is_clean({ { kind = "prop", ref = "mug" } })); ok(Room.is_clean({}))
  ok(not Room.is_clean({ { kind = "mess", ref = "wall-wear" } }))
end)

test("the window has a still sky, a moving cloud tile, and a glass clip on one box", function()
  local A = Room.WINDOW_ART
  eq(A.frame, "prop-window-frame")
  eq(A.sky.image, "prop-window-sky")
  eq(A.clouds.image, "prop-window-clouds")
  ok(A.glass.x0 < A.glass.x1 and A.glass.y0 < A.glass.y1)
  near(A.clouds.y1 - A.clouds.y0, 383 / 1257, 1e-12)
  eq(A.period, 48)
  near(Room.cloud_offset(0), 0)
  near(Room.cloud_offset(12), 0.25)
  near(Room.cloud_offset(24), 0.5)
  near(Room.cloud_offset(48), 0)
  near(Room.cloud_offset(-12), 0.75)
  local it = Room.items({ { id = "w", kind = "prop", ref = "window", zone = "wall", x = 5, y = 1.5 } }, 12)[1]
  eq(it.image, "prop-window-frame")
  eq(#it.layers, 1)
  eq(it.layers[1].image, "prop-window-sky")
  eq(it.cloud.image, "prop-window-clouds")
  eq(it.preview_image, "prop-window")
  near(it.cloud.w, it.w)
  near((it.cloud.h / it.h), 383 / 1257, 1e-12)
  eq(it.silhouette, nil)
end)

test("the arched window is night from 19:00 to 06:00, day otherwise", function()
  ok(Room.is_night(19)); ok(Room.is_night(23.5)); ok(Room.is_night(0)); ok(Room.is_night(5.99))
  ok(not Room.is_night(6)); ok(not Room.is_night(12)); ok(not Room.is_night(18.99))
  local it = Room.items({ { id = "a", kind = "prop", ref = "arch-window", zone = "wall", x = 5, y = 1.5 } }, 12)[1]
  eq(it.image, "prop-arch-window")
  eq(it.night_image, "prop-arch-window-night")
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

test("cobwebs keep to the corners, wear covers its surface", function()
  local items = Room.items({
    { id = "a", kind = "mess", ref = "cobweb", zone = "wall", x = 0.6, y = 2.85 },
    { id = "b", kind = "mess", ref = "cobweb", zone = "wall", x = 11.4, y = 2.85, flip = true },
    { id = "d", kind = "mess", ref = "wall-wear", zone = "wall", x = 6, y = 1 },
    { id = "e", kind = "prop", ref = "fish-koi", zone = "wall", x = 6, y = 1 },
  }, 12)
  eq(#items, 3, "a removed procedural fish has no picture")
  near(items[1].x, 0.625); eq(items[1].flip, false); near(items[1].y + items[1].h / 2, Room.CEILING)
  near(items[2].x, 12 - 0.625); eq(items[2].flip, true)
  eq(items[3].cover, true); eq(items[3].x1, 12)
  eq(#Room.kept({ { ref = "fish-koi" }, { ref = "mug" } }), 1)
end)

test("finishes fall back to the theme's default and the panelling strip comes and goes", function()
  local door = Room.SPEC.sizes["reading-door"]
  eq(door[1], 423); eq(door[2], 672)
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

test("room: the old bare bulb is no longer kept or drawn, and old saves still load", function()
  local kept = Room.kept({ { kind = "prop", ref = "bare-bulb", x = 3 }, { kind = "prop", ref = "mug", x = 4 } })
  eq(#kept, 1); eq(kept[1].ref, "mug")
end)

test("room: the arched door stands in for the plain door and its lights glow only while open", function()
  eq(Room.arch_door(Room.door_for("wallpaper-cream")), "room-door")
  eq(Room.arch_door(Room.door_for("wallpaper-cottage")), "cottage-door")
  eq(Room.door_lights(false, 3), 0)
  ok(Room.door_lights(true, 0) >= 0.5 and Room.door_lights(true, 1.3) <= 1)
  ok(Room.door_lights(true, 0) ~= Room.door_lights(true, 0.7))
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

-- Placement v2 drawing: scaled sizes, feet lines, draw order, ceiling hanging and floor finishes.

local Layout = Room.Layout
local SPEC = Room.SPEC

test("legacy placements still draw exactly as before", function()
  local fixture = {
    { id = "wall-1", kind = "prop", ref = "mirror", zone = "wall", x = 2.2, y = 1.2 },
    { id = "paper-1", kind = "finish", ref = "wallpaper-cream", zone = "wallpaper", x = 0 },
    { id = "base-1", kind = "finish", ref = "baseboard-tall", zone = "baseboard", x = 0 },
    { id = "floor-1", kind = "prop", ref = "cubby", zone = "floor", x = 3 },
    { id = "rug-1", kind = "prop", ref = "rug", zone = "floor", x = 5 },
    { id = "table-1", kind = "prop", ref = "round-table", zone = "floor", x = 7 },
    { id = "mug-1", kind = "prop", ref = "mug", zone = "top", x = 7.1, y = 0.7498, on = "table-1" },
    { id = "mess-1", kind = "mess", ref = "cobweb", zone = "wall", x = 0.6, y = 2.85 },
    { id = "mess-2", kind = "mess", ref = "dust", zone = "floor", x = 9 },
    { id = "mess-3", kind = "mess", ref = "wall-wear", zone = "wall", x = 6, y = 1 },
  }
  local items = Room.items(fixture, 12)
  eq(#items, 8)
  local expected = {
    ["wall-1"] = { x = 2.2, y = 2.322632, z = 0.05, w = 0.9, h = 2.245263 },
    ["floor-1"] = { x = 3, y = 0.629869, z = 0.3352, w = 1.07, h = 1.359739 },
    ["rug-1"] = { x = 5, y = -0.710066, z = 0.082, w = 2.3, h = 0.750328 },
    ["table-1"] = { x = 7, y = 0.412771, z = 0.3083, w = 1.38, h = 0.925542 },
    ["mug-1"] = { x = 7.1, y = 0.84678, z = 0.3488, w = 0.24, h = 0.193959 },
    ["mess-1"] = { x = 0.625, y = 4.55 - 1.25 * 397 / 398 / 2, z = 0.0335, w = 1.25, h = 1.25 * 397 / 398 },
    ["mess-2"] = { x = 9, y = Room.base_y({ zone = "floor", ref = "dust" }, 0.9 * 200 / 254) + 0.9 * 200 / 254 / 2, z = 0.084, w = 0.9, h = 0.9 * 200 / 254 },
  }
  for _, item in ipairs(items) do
    if item.cover then
      eq(item.id, "mess-3")
      eq(item.x0, 0); eq(item.x1, 12); eq(item.bottom, 0.18); eq(item.top, 4.55); eq(item.z, -0.46)
    else
      local e = expected[item.id]
      ok(e, item.id)
      near(item.x, e.x, 1e-6, item.id .. " x")
      near(item.y, e.y, 1e-6, item.id .. " y")
      near(item.z, e.z, 1e-6, item.id .. " z")
      near(item.w, e.w, 1e-6, item.id .. " w")
      near(item.h, e.h, 1e-6, item.id .. " h")
    end
  end
  eq(items[6].flip, false)
end)

test("a v2 floor thing grows from its feet line and keeps its depth in z", function()
  local p = { id = "chair", kind = "prop", ref = "chair", zone = "floor", x = 5, d = 0.8, size = 1.25 }
  local it = Room.items({ p }, 12)[1]
  local ds = Layout.depthScale(0.8)
  local w = 0.78 * 1.25 * ds
  local h = w / SPEC.aspect.chair
  near(it.w, w, 1e-9)
  near(it.h, h, 1e-9)
  near(it.y, -0.05 - 0.8 + h / 2, 1e-9)
  near(it.y - it.h / 2, -0.85, 1e-9)
  near(it.z, 3.07 + 0.02 * (0.8 - 0.51) / (1.1 - 0.51), 1e-9)
  eq(it.silhouette, nil); eq(it.contact, nil) -- no furniture shadows
end)

test("a v2 rug sits at its depth and stays under the furniture", function()
  local p = { id = "rug", kind = "prop", ref = "rug", zone = "floor", x = 5, d = 0.8, size = 1.25 }
  local it = Room.items({ p }, 12)[1]
  local ds = Layout.depthScale(0.8)
  near(it.w, 2.3 * 1.25 * ds, 1e-9)
  near(it.y - it.h / 2, -0.05 - 0.8, 1e-9)
  near(it.z, 0.08 + 0.05 * 0.8 / 1.1, 1e-9)
  eq(it.silhouette, nil)
  eq(it.contact, nil)

  local nearChair = { id = "chair", kind = "prop", ref = "chair", zone = "floor", x = 5, d = 0.8 }
  eq(Room.items({ p, nearChair }, 12)[1].z < Room.items({ p, nearChair }, 12)[2].z, true)
end)

test("the walker's depth line still sorts the floor, but every thing stays under the visitor", function()
  local behind = Room.items({ { id = "b", kind = "prop", ref = "chair", zone = "floor", x = 5, d = 0.3 } }, 12)[1]
  local front = Room.items({ { id = "f", kind = "prop", ref = "chair", zone = "floor", x = 6, d = 1.0 } }, 12)[1]
  near(behind.z, 0.42 + 0.5 * 0.3 / 1.1, 1e-9)
  near(front.z, 3.07 + 0.02 * (1.0 - 0.51) / (1.1 - 0.51), 1e-9)
  ok(front.z > behind.z, "a front thing still draws over a thing behind it")
  ok(front.z < Room.CHARACTER_Z, "but not over the visitor")
  ok(Room.CHARACTER_Z - 0.02 > front.z, "nor over the visitor's floor shadow")

  -- Worst case: every allowed placement stands at the deepest floor depth and is drawn last, so the
  -- order tiebreak is at its largest; a rider on one adds its small depth offset too.
  local many = {}
  for i = 1, Room.SPEC.maxPlacements do
    many[i] = { id = "f" .. i, kind = "prop", ref = "chair", zone = "floor", x = 5, d = 1.1 }
  end
  local max = -math.huge
  for _, it in ipairs(Room.items(many, 12)) do max = math.max(max, it.z) end
  ok(max < Room.CHARACTER_Z - 0.02, ("the deepest allowed scene thing z=%s clears the visitor's shadow"):format(max))
end)

test("a scaled wall thing stays centred on the wall", function()
  local p = { id = "mirror", kind = "prop", ref = "mirror", zone = "wall", x = 5, size = 0.75 }
  local it = Room.items({ p }, 12)[1]
  near(it.w, 0.9 * 0.75, 1e-9)
  near(it.y, 2.3, 1e-9)
  eq(it.z, 0.05)
end)

test("a ceiling bulb hangs from ceilingY - hang with a cord into the ceiling", function()
  local p = { id = "bulb", kind = "prop", ref = "bare-bulb", zone = "ceiling", x = 5 }
  local it = Room.items({ p }, 12)[1]
  local h = 0.42 / SPEC.aspect["bare-bulb"]
  near(it.w, 0.42, 1e-9)
  near(it.h, h, 1e-9)
  near(it.y + h / 2, 4.55 - 0.4, 1e-9)
  eq(it.z, 0.11)
  ok(it.cord)
  near(it.cord.h, 0.4, 1e-9)
  near(it.cord.y + it.cord.h / 2, 4.55, 1e-9)
end)

test("v2 riders take their x/y from s/o and draw just over the parent", function()
  local table = { id = "t", kind = "prop", ref = "round-table", zone = "floor", x = 5, d = 0.3 }
  local surface = Layout.surfaces(SPEC, { table })[1]
  local mug = { id = "u", kind = "prop", ref = "mug", zone = "top", on = "t", s = 0, o = 0.25 }
  local pos = Layout.riderPos(surface, mug, SPEC)
  mug.x, mug.y = pos.x, pos.y
  local items = Room.items({ table, mug }, 12)
  local parent, rider = items[1], items[2]
  near(rider.x, pos.x, 1e-9)
  near(rider.y - rider.h / 2, surface.y, 1e-9)
  near(rider.z, parent.z + 0.004 + 0.0005, 1e-9)
  eq(rider.silhouette, nil)
end)

test("the floor strip uses the flooring finish's picture", function()
  local size = function() return 100, 100 end
  local names = {
    ["floor-oak"] = "floor", ["floor-honey"] = "floor-honey", ["floor-walnut"] = "floor-walnut",
    ["floor-slate"] = "floor-slate", ["carpet-rose"] = "carpet-rose", ["carpet-sage"] = "carpet-sage",
  }
  for ref, image in pairs(names) do
    local strips = Room.backdrop({ { kind = "finish", zone = "flooring", ref = ref } }, 12, size)
    local floor
    for _, strip in ipairs(strips) do if strip.z == -0.4 then floor = strip end end
    ok(floor, ref)
    eq(floor.image, image, ref)
    eq(floor.tile_w, 6)
    eq(floor.bottom, -2.6)
  end
  local plain
  for _, strip in ipairs(Room.backdrop({}, 12, size)) do if strip.z == -0.4 then plain = strip end end
  eq(plain.image, "floor")
end)

test("base_y and depth know v2 floor and ceiling placements", function()
  eq(Room.base_y({ zone = "floor", ref = "chair", d = 0.4 }, 1), -0.45)
  eq(Room.base_y({ zone = "floor", ref = "rug", d = 0.4 }, 0.5), -0.45)
  local h = 1.5
  near(Room.base_y({ zone = "ceiling", ref = "bare-bulb" }, h), 4.55 - 0.4 - h, 1e-9)
  eq(Room.depth({ zone = "floor", ref = "chair", d = 0.2 }, 1, {}), 0.42 + 0.5 * 0.2 / 1.1)
  eq(Room.depth({ zone = "ceiling", ref = "bare-bulb" }, 1, {}), 0.11)
  eq(Room.depth({ zone = "floor", ref = "rug", d = 0.8 }, 1, {}), 0.08 + 0.05 * 0.8 / 1.1)
end)
