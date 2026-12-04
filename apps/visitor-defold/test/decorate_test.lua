-- lua/decorate.lua against the web's decorate logic.ts, sizes.ts and PersonalRoom.tsx helpers.
-- Expected values come from apps/web/src/features/rooms/decorate/logic.test.ts and the TS sources.
local M = require "lua.decorate"
local COZY = M.COZY

local function placement(overrides)
  local p = { id = "pl-1", kind = "prop", ref = "shelf", zone = "wall", x = 4 }
  for key, value in pairs(overrides or {}) do p[key] = value end
  return p
end

local function has(list, value)
  for _, entry in ipairs(list) do if entry == value then return true end end
  return false
end

test("newPlacementId makes 12 alphanumeric characters", function()
  eq(M.newPlacementId(function() return 0 end), "AAAAAAAAAAAA")
  eq(M.newPlacementId(function() return 0.999999 end), "999999999999")
  local id = M.newPlacementId()
  eq(#id, 12)
  ok(id:match("^[A-Za-z0-9]+$"))
end)

test("zoneFor chooses the first allowed zone unless another is preferred", function()
  eq(M.zoneFor(COZY, "shelf"), "wall")
  eq(M.zoneFor(COZY, "carpet"), "floor")
  eq(M.zoneFor(COZY, "shelf", "floor"), "wall")
  eq(M.zoneFor(COZY, "shelf", "wall"), "wall")
  eq(M.zoneFor(COZY, "throne"), nil)
end)

test("zoneAt uses the wall above 0.55 and the floor below", function()
  eq(M.zoneAt(COZY, "fish-koi", 2), "wall")
  eq(M.zoneAt(COZY, "fish-koi", 0.55), "wall")
  eq(M.zoneAt(COZY, "fish-koi", -0.4), "floor")
  eq(M.zoneAt(COZY, "cabinet", 3), "floor")
end)

test("clampX keeps a prop fully inside its zone", function()
  eq(M.clampX(COZY, "shelf", "wall", 0), 1)
  eq(M.clampX(COZY, "shelf", "wall", 99), 19)
  eq(M.clampX(COZY, "shelf", "wall", 5), 5)
  eq(M.clampX(COZY, "carpet", "floor", -10), 1.5)
  eq(M.clampX(COZY, "carpet", "floor", 99), 18.5)
  eq(M.clampX(COZY, "chair", "floor", -10), 0.69)
  eq(M.clampX(COZY, "shelf", "wall", 5.123456), 5.123)
end)

test("clampX leaves unknown props and zones alone", function()
  eq(M.clampX(COZY, "throne", "floor", 4), 4)
  eq(M.clampX(COZY, "shelf", "ceiling", 4), 4)
end)

test("clampX centres a prop wider than the zone", function()
  local theme = { zones = COZY.zones, props = {} }
  for ref, prop in pairs(COZY.props) do theme.props[ref] = prop end
  theme.props.huge = { zones = { "floor" }, width = 40, height = 1 }
  eq(M.clampX(theme, "huge", "floor", 3), (COZY.zones.floor.minX + COZY.zones.floor.maxX) / 2)
end)

test("a refused placement goes back to how it was saved, or away if it is new", function()
  local saved = {
    { id = "a", kind = "prop", ref = "shelf", zone = "wall", x = 4 },
    { id = "b", kind = "prop", ref = "cat", zone = "floor", x = 9 },
  }
  local draft = {
    { id = "a", kind = "prop", ref = "shelf", zone = "wall", x = 6 },
    { id = "b", kind = "prop", ref = "cat", zone = "floor", x = 11 },
    { id = "c", kind = "prop", ref = "broom", zone = "floor", x = 5 },
  }
  ok(M.samePlacements(M.withoutRejected(draft, saved, "a"), { saved[1], draft[2], draft[3] }))
  ok(M.samePlacements(M.withoutRejected(draft, saved, "c"), { draft[1], draft[2] }))
  ok(M.samePlacements(M.withoutRejected(draft, saved, nil), saved))
end)

test("freeX finds the nearest gap beside things already there", function()
  local pillow = { id = "free-1", kind = "prop", ref = "pillow-red", zone = "floor", x = 6 }
  eq(M.freeX(COZY, "pillow-blue", "floor", {}, 6), 6)
  local x = M.freeX(COZY, "pillow-blue", "floor", { pillow }, 6)
  ok(math.abs(x - 6) >= 0.8 + 0.05 - 1e-9)
  ok(math.abs(x - 6) < 1.1)
  for ref, prop in pairs(COZY.props) do
    if prop.floorCovering then
      local carpet = { id = "free-2", kind = "prop", ref = ref, zone = "floor", x = 6 }
      eq(M.freeX(COZY, "pillow-blue", "floor", { carpet }, 6), 6, ref)
      eq(M.freeX(COZY, ref, "floor", { pillow }, 6), 6, ref)
    end
  end
end)

test("trayPropIds shows owned props that are not placed, once, without removed fish", function()
  local items = {
    "prop:shelf", "prop:carpet", "prop:cat", "costume:kiki", "prop:cat", "prop:fish-koi",
  }
  local placements = {
    { id = "pl-1", kind = "prop", ref = "shelf", zone = "wall", x = 4 },
    { id = "pl-2", kind = "prop", ref = "fish-koi", zone = "floor", x = 4 },
  }
  local tray = M.trayPropIds(items, placements)
  eq(#tray, 2)
  eq(tray[1], "carpet")
  eq(tray[2], "cat")
  for ref in pairs(M.REMOVED_PROCEDURAL_FISH) do
    eq(#M.trayPropIds({ "prop:" .. ref }, {}), 0)
  end
end)

test("shopPropIds lists buyable props the member does not own", function()
  local shop = M.shopPropIds({ "prop:shelf", "prop:cat" })
  ok(not has(shop, "shelf"))
  ok(not has(shop, "cat"))
  ok(has(shop, "mirror"))
  ok(has(shop, "bare-bulb"))
  ok(not has(shop, "fish-koi"))
  ok(not has(shop, "prop:mirror"))
end)

test("samePlacements compares the full arrangement in order", function()
  local a = { placement(), placement({ id = "pl-2", ref = "carpet", zone = "floor", x = 8 }) }
  local copy = { placement(), placement({ id = "pl-2", ref = "carpet", zone = "floor", x = 8 }) }
  eq(M.samePlacements(a, copy), true)
  eq(M.samePlacements(a, { a[2], a[1] }), false)
  eq(M.samePlacements(a, { a[1] }), false)
  eq(M.samePlacements(a, { a[1], placement({ id = "pl-2", ref = "carpet", zone = "floor", x = 9 }) }), false)
  local flipped = { id = "flip-a", kind = "prop", ref = "mirror", zone = "wall", x = 3 }
  eq(M.samePlacements({ flipped }, { { id = "flip-a", kind = "prop", ref = "mirror", zone = "wall", x = 3 } }), true)
  eq(M.samePlacements({ flipped }, { { id = "flip-a", kind = "prop", ref = "mirror", zone = "wall", x = 3, flip = true } }), false)
end)

test("reasonLabel, propLabel and finishLabel give readable text", function()
  ok(M.reasonLabel("out_of_bounds"):find("fit", 1, true))
  ok(M.reasonLabel("not_owned"):find("own", 1, true))
  eq(M.reasonLabel("nonsense"), "That could not be saved.")
  eq(M.reasonLabel(nil), "That could not be saved.")
  eq(M.reasonLabel(""), "That could not be saved.")
  eq(M.propLabel("fish-golden-koi"), "Golden koi trophy")
  eq(M.propLabel("fish-star-snapper"), "Star snapper trophy")
  eq(M.propLabel("fish-crab"), "Crab trophy")
  eq(M.propLabel("fish-puffer"), "Pufferfish trophy")
  eq(M.propLabel("fish-blobfish"), "Sir Blobfish trophy")
  eq(M.propLabel("some-new-prop"), "some new prop")
  eq(M.finishLabel("baseboard-short"), "Skirting only")
  eq(M.finishLabel("wallpaper-peach-stripes"), "Peach stripes")
  eq(M.finishLabel("wallpaper-new-thing"), "new thing")
  eq(M.finishLabel("baseboard-weird-one"), "weird one")
end)

test("mess labels and notes", function()
  eq(M.messLabel("cobweb"), "Cobweb")
  eq(M.messLabel("nope"), "Junk")
  eq(M.messNote("wall-wear"), "Every crack, chip and scuff on the wall")
  eq(M.messNote("floor-wear"), "Every scratch, scuff and crack in the floor")
  eq(M.messNote("cobweb"), nil)
end)

test("drawer categories follow the prop zones", function()
  eq(M.categoryOf("mirror"), "wall")
  eq(M.categoryOf("cabinet"), "furniture")
  eq(M.categoryOf("window"), "wall")
  eq(M.categoryOf("mug"), "small")
  eq(M.categoryOf("pillow-red"), "small")
  eq(M.categoryOf("fish-koi"), "fish")
end)

test("the blobfish and golden koi are prized; other fish and floor coverings are not", function()
  eq(M.cozyWorth("fish-golden-koi"), 8)
  eq(M.cozyWorth("fish-blobfish"), 8)
  for _, ref in ipairs({ "fish-star-snapper", "fish-crab", "fish-puffer", "fish-koi" }) do
    eq(M.cozyWorth(ref), 4)
  end
  eq(M.cozyWorth("shelf"), 3)
  eq(M.cozyWorth("carpet"), 3)
  eq(M.cozyWorth("pillow-red"), 2)
  eq(M.cozyWorth("unknown"), 2)
end)

test("cozy level climbs as things are placed, and trophies count for more", function()
  local bare = M.cozyLevel({})
  eq(bare.name, "Bare")
  eq(bare.hearts, 0)
  eq(bare.score, 0)
  eq(bare.maxHearts, 5)
  eq(bare.progress, 0)
  eq(bare.next, "Settling in")
  local starters = {}
  for i, ref in ipairs({ "shelf", "carpet", "pillow-red" }) do
    starters[i] = { id = "cozy-" .. i, kind = "prop", ref = ref, zone = "floor", x = 4 }
  end
  local snug = M.cozyLevel(starters)
  eq(snug.score, 8)
  eq(snug.name, "Snug")
  eq(snug.hearts, 2)
  eq(snug.progress, 0)
  eq(snug.next, "Cozy")
  local prized = { starters[1], starters[2], starters[3], { id = "cozy-9", kind = "prop", ref = "fish-golden-koi", zone = "floor", x = 4 } }
  eq(M.cozyLevel(prized).name, "Cozy")
  local top = {}
  for i = 1, 20 do top[i] = { id = "cozy-" .. i, kind = "prop", ref = "cabinet", zone = "floor", x = 4 } end
  local legendary = M.cozyLevel(top)
  eq(legendary.name, "Legendary")
  eq(legendary.score, 60)
  eq(legendary.progress, 1)
  eq(legendary.next, nil)
end)

test("room stars map the six levels onto 1-5 and keep the score", function()
  local bare = M.cozyLevel({})
  local stars = M.roomStars(bare)
  eq(stars.stars, 1)
  eq(stars.maxStars, 5)
  eq(stars.progress, bare.progress)
  eq(stars.caption, "More stars when your room is clean and decorated.")
  local starters = {}
  for i, ref in ipairs({ "shelf", "carpet", "pillow-red" }) do
    starters[i] = { id = "star-" .. i, kind = "prop", ref = ref, zone = "floor", x = 4 }
  end
  local snug = M.cozyLevel(starters)
  eq(M.roomStars(snug).stars, 3)
  eq(M.roomStars({ hearts = 4, progress = 0.5 }).stars, 5)
  eq(M.roomStars({ hearts = 5, progress = 0.5 }).stars, 5)
  eq(M.roomStars({ hearts = 5, progress = 0.5 }).progress, 1)
end)

test("the procedurally drawn fish are gone; the artist-asset fish stay", function()
  eq(M.isRemovedProceduralFish("fish-koi"), true)
  eq(M.isRemovedProceduralFish("fish-star-snapper"), false)
  eq(M.isRemovedProceduralFish("shelf"), false)
  local tray = M.trayPropIds({ "prop:fish-koi", "prop:fish-star-snapper", "prop:fish-blobfish", "prop:shelf" }, {})
  eq(#tray, 3)
  eq(tray[1], "fish-star-snapper")
  eq(tray[2], "fish-blobfish")
  eq(tray[3], "shelf")
end)

test("propHeight and baseOf place things in world units", function()
  eq(M.propHeight("mirror"), 2.25)
  eq(M.propHeight("unknown"), 0)
  near(M.baseOf({ id = "m", kind = "prop", ref = "mirror", zone = "wall" }), 2.3 - 2.25 / 2)
  eq(M.baseOf({ id = "m", kind = "prop", ref = "mirror", zone = "wall", y = 1.2 }), 1.2)
  eq(M.baseOf({ id = "m", kind = "prop", ref = "mug", zone = "floor" }), -0.05)
  eq(M.baseOf({ id = "m", kind = "prop", ref = "mug", zone = "top" }), -0.05)
  eq(M.baseOf({ id = "m", kind = "prop", ref = "mug", zone = "top", y = 0.75 }), 0.75)
end)

local tableTop = math.floor((COZY.floorY + 0.86 * 0.93) * 1000 + 0.5) / 1000
local table = { id = "table-1", kind = "prop", ref = "round-table", zone = "floor", x = 5 }

test("surfacesIn finds resting lines, mirrors flipped spans and skips the excluded", function()
  local surface = M.surfacesIn({ table })[1]
  eq(surface.parentId, "table-1")
  eq(surface.y, tableTop)
  near(surface.minX, 5 - 1.38 / 2 + 0.14 * 1.38)
  near(surface.maxX, 5 - 1.38 / 2 + 0.86 * 1.38)
  eq(surface.clearance, nil)
  local chair = { id = "chair-1", kind = "prop", ref = "armchair", zone = "floor", x = 5 }
  local plain = M.surfacesIn({ chair })[1]
  local flipped = M.surfacesIn({ { id = "chair-1", kind = "prop", ref = "armchair", zone = "floor", x = 5, flip = true } })[1]
  ok(math.abs(plain.minX - 5 - (5 - flipped.maxX)) < 1e-9)
  ok(math.abs(plain.maxX - 5 - (5 - flipped.minX)) < 1e-9)
  eq(#M.surfacesIn({ table }, { ["table-1"] = true }), 0)
end)

test("a resting thing lands on the table under the pointer", function()
  local rest = M.restAt("mug", 5.1, tableTop + 0.1, { table })
  eq(rest.on, "table-1")
  eq(rest.y, tableTop)
  eq(rest.x, 5.1)
end)

test("a resting thing held away from any surface finds none", function()
  eq(M.restAt("mug", 5.1, tableTop + 1.5, { table }), nil)
  eq(M.restAt("mug", 9, tableTop, { table }), nil)
  eq(M.restAt("chair", 5, tableTop, { table }), nil)
end)

test("a resting thing is kept inside the surface span", function()
  local rest = M.restAt("mug", 5.49, tableTop, { table })
  local right = 5 - 1.38 / 2 + 0.86 * 1.38
  ok(rest and math.abs(rest.x - (right - 0.12)) < 0.002)
end)

test("a cubby shelf only takes things short enough to fit", function()
  local cubby = { id = "cubby-1", kind = "prop", ref = "cubby", zone = "floor", x = 3 }
  local shelfY = math.floor((COZY.floorY + 0.4 * 1.36) * 1000 + 0.5) / 1000
  local mug = M.restAt("mug", 3, shelfY + 0.05, { cubby })
  ok(mug)
  eq(mug.y, shelfY)
  local vase = M.restAt("tulip-vase", 3, shelfY + 0.1, { cubby })
  ok(not vase or vase.y ~= shelfY)
end)

test("tap to place finds a free spot on a surface in view", function()
  local mug = { id = "mug-1", kind = "prop", ref = "mug", zone = "top", x = 5, y = tableTop, on = "table-1" }
  local spot = M.restInView("tulip-vase", 2, 8, 5, { table, mug })
  ok(spot)
  eq(spot.on, "table-1")
  ok(math.abs(spot.x - 5) >= 0.12 + 0.17 - 1e-9)
  eq(M.restInView("tulip-vase", 10, 14, 12, { table }), nil)
end)

test("moving furniture carries what rests on it, and flipping mirrors it", function()
  local mug = { id = "mug-1", kind = "prop", ref = "mug", zone = "top", x = 5.2, y = tableTop, on = "table-1" }
  eq(#M.ridersOf("table-1", { table, mug }), 1)
  eq(M.ridersOf("table-1", { table, mug })[1].id, "mug-1")
  eq(#M.ridersOf("nope", { table, mug }), 0)
  local riders = M.ridersAfter(table, { id = "table-1", kind = "prop", ref = "round-table", zone = "floor", x = 7 }, { table, mug })
  eq(#riders, 1)
  eq(riders[1].x, 7.2)
  eq(riders[1].y, tableTop)
  local moved = M.moveWithRiders({ table, mug }, { id = "table-1", kind = "prop", ref = "round-table", zone = "floor", x = 7 })
  eq(moved[2].x, 7.2)
  eq(moved[2].y, tableTop)
  local flipped = M.moveWithRiders({ table, mug }, { id = "table-1", kind = "prop", ref = "round-table", zone = "floor", x = 5, flip = true })
  eq(flipped[2].x, 4.8)
end)

test("a wall shelf lifts what rests on it", function()
  local shelf = { id = "shelf-1", kind = "prop", ref = "wall-shelf", zone = "wall", x = 6, y = 1.4 }
  local vase = { id = "vase-1", kind = "prop", ref = "tulip-vase", zone = "top", x = 6, y = 1.58, on = "shelf-1" }
  local moved = M.moveWithRiders({ shelf, vase }, { id = "shelf-1", kind = "prop", ref = "wall-shelf", zone = "wall", x = 6, y = 2 })
  eq(moved[2].y, 2.18)
end)

test("putting furniture away drops what rested on it to the floor", function()
  local mug = { id = "mug-1", kind = "prop", ref = "mug", zone = "top", x = 5.2, y = tableTop, on = "table-1" }
  local away = M.putAwayWithRiders({ table, mug }, "table-1")
  eq(#away, 1)
  eq(away[1].id, "mug-1")
  eq(away[1].kind, "prop")
  eq(away[1].ref, "mug")
  eq(away[1].zone, "floor")
  eq(away[1].x, 5.2)
  eq(away[1].y, nil)
  eq(away[1].on, nil)
end)

test("wall things stay on the wall", function()
  eq(M.clampY("window", -3), 0.25)
  eq(M.clampY("window", 9), 1.96)
  eq(M.clampY("window", 1.5), 1.5)
end)

test("finishes: one per slot, the default when none is chosen", function()
  eq(#M.FINISH_SLOTS, 2)
  eq(M.FINISH_SLOTS[1], "wallpaper")
  eq(M.FINISH_SLOTS[2], "baseboard")
  eq(M.finishOf({}, "wallpaper"), "wallpaper-cream")
  eq(M.finishOf({}, "baseboard"), "baseboard-tall")
  local papered = M.withFinish(M.withFinish({}, "wallpaper", "wallpaper-ornate"), "wallpaper", "wallpaper-pink-stripes")
  eq(#papered, 1)
  eq(M.finishOf(papered, "wallpaper"), "wallpaper-pink-stripes")
  eq(M.finishOf(papered, "baseboard"), "baseboard-tall")
  eq(M.slotOf("wallpaper-ornate"), "wallpaper")
  eq(M.slotOf("baseboard-short"), "baseboard")
  eq(M.slotOf("nope"), nil)
end)

test("owned and shop finishes", function()
  local owned = M.ownedFinishIds({ "finish:wallpaper-ornate", "prop:shelf" })
  eq(owned["wallpaper-ornate"], true)
  eq(owned["prop:shelf"], nil)
  eq(owned["shelf"], nil)
  local shop = M.shopFinishIds({ "finish:wallpaper-ornate" })
  ok(has(shop, "wallpaper-pink-stripes"))
  ok(not has(shop, "wallpaper-ornate"))
  ok(not has(shop, "wallpaper-cream"))
  ok(not has(shop, "finish:wallpaper-pink-stripes"))
end)

test("a chosen wallpaper adds to coziness, the default does not", function()
  eq(M.cozyLevel(M.withFinish({}, "wallpaper", "wallpaper-cream")).score, 0)
  eq(M.cozyLevel(M.withFinish({}, "wallpaper", "wallpaper-ornate")).score, 3)
end)

test("thingsIn counts props; canPlaceNew refuses duplicates and a full room", function()
  eq(M.thingsIn({ { kind = "prop" }, { kind = "finish" }, { kind = "mess" }, { kind = "prop" } }), 2)
  eq(M.THING_LIMIT, 40)
  ok(M.canPlaceNew("shelf", {}))
  ok(not M.canPlaceNew("shelf", { { kind = "prop", ref = "shelf" } }))
  local many = {}
  for i = 1, 40 do many[i] = { id = "c" .. i, kind = "prop", ref = "chair" } end
  eq(M.thingsIn(many), 40)
  ok(not M.canPlaceNew("shelf", many))
  many[40] = nil
  ok(M.canPlaceNew("shelf", many))
end)

test("placeNew puts a new thing on a surface, wall or floor", function()
  local p = M.placeNew("shelf", {}, 5, nil, "new-1")
  eq(p.id, "new-1")
  eq(p.kind, "prop")
  eq(p.ref, "shelf")
  eq(p.zone, "wall")
  eq(p.x, 5)
  eq(p.y, 2.2)
  local window = M.placeNew("window", {}, 5, nil, "new-w")
  eq(window.y, 1.38)
  local onTable = M.placeNew("mug", { table }, 5, { left = 2, right = 8 }, "new-2")
  eq(onTable.zone, "top")
  eq(onTable.on, "table-1")
  eq(onTable.x, 5)
  eq(onTable.y, tableTop)
  local onFloor = M.placeNew("mug", {}, 5, nil, "new-3")
  eq(onFloor.zone, "floor")
  eq(onFloor.x, 5)
  eq(onFloor.y, nil)
  eq(M.placeNew("shelf", { p }, 5, nil, "new-4"), nil)
end)

test("room sizes and their helpers", function()
  eq(#M.ROOM_SIZES, 4)
  eq(M.ROOM_SIZES[1].id, "closet")
  eq(M.ROOM_SIZES[1].label, "Closet")
  eq(M.ROOM_SIZES[1].width, 12)
  eq(M.ROOM_SIZES[2].width, 15)
  eq(M.ROOM_SIZES[3].width, 17.5)
  eq(M.ROOM_SIZES[4].width, 20)
  eq(M.FULL_ROOM_WIDTH, 20)
  eq(M.roomSizeFor({}).id, "studio")
  eq(M.roomSizeFor({ "room:closet" }).id, "closet")
  eq(M.roomSizeFor({ "room:closet", "room:storeroom" }).id, "storeroom")
  eq(M.roomSizeFor({ "room:backroom", "room:closet" }).id, "backroom")
  eq(M.roomSizeFor({ "room:bogus" }).id, "studio")
  eq(M.nextRoomSize(M.ROOM_SIZES[1]).id, "storeroom")
  eq(M.nextRoomSize(M.ROOM_SIZES[3]).id, "studio")
  eq(M.nextRoomSize(M.ROOM_SIZES[4]), nil)
  eq(M.sizeOfWidth(12).id, "closet")
  eq(M.sizeOfWidth(12.5).id, "storeroom")
  eq(M.sizeOfWidth(0).id, "closet")
  eq(M.sizeOfWidth(20.1).id, "studio")
end)

test("sizedTheme moves the room's right wall to the size", function()
  local sized = M.sizedTheme(COZY, 12)
  near(sized.zones.wall.maxX, 11.7)
  near(sized.zones.floor.maxX, 11.7)
  near(sized.zones.top.maxX, 11.7)
  eq(sized.zones.wallpaper.maxX, 0)
  eq(sized.zones.wall.minX, 0.3)
  eq(COZY.zones.wall.maxX, 19.7)
  local shared = { kind = "shared" }
  eq(M.sizedTheme(shared, 12), shared)
end)

test("work: repair prices match the catalogue's clean items, and build times run 2 to 8 s", function()
  local Catalog = require "lua.catalog"
  -- Everyday junk is free to sweep now (core rooms/work.ts isFreeMess): only the big starting damage
  -- has a paid clean item.
  local closet = { { "mess-peeling", "peeling-paper" }, { "mess-stain", "stain" }, { "mess-boards", "boards" },
    { "mess-wall-wear", "wall-wear" }, { "mess-floor-wear", "floor-wear" } }
  for _, m in ipairs(closet) do eq(M.cleanupFor(m[2]).price, Catalog.price_of(M.cleanItemId(m[1])), m[2]) end
  ok(Catalog.price_of(M.cleanItemId("mess-dust")) == nil)
  ok(Catalog.price_of(M.cleanItemId("mess-cobweb-door")) == nil)
  eq(M.cleanupFor("cobweb").seconds, 9)
  eq(M.cleanupFor("dust").seconds, 4)
  eq(M.cleanupFor("boards").seconds, 16)
  eq(M.buildSecondsFor("mug"), 2)
  eq(M.buildSecondsFor("armchair"), 5)
  eq(M.buildSecondsFor("carpet"), 4)
  ok(M.isRepair("stain") and M.isRepair("wall-wear") and not M.isRepair("cobweb"))
end)

test("edge markers count props out of view and pan to the nearest", function()
  local list = { placement({ id = "a", x = 1 }), placement({ id = "b", x = 2.5 }), placement({ id = "c", x = 5 }),
    placement({ id = "d", x = 9 }), { id = "m", kind = "mess", ref = "dust", zone = "floor", x = 0.5 } }
  local l, r = M.offscreen(list, 3, 7)
  eq(l, 2); eq(r, 1)
  eq(M.panTarget(list, "left", 3, 7), 2.5)
  eq(M.panTarget(list, "right", 3, 7), 9)
  eq(M.panTarget(list, "right", 3, 10), nil)
end)

test("keyboard nudges: floor things slide, wall things also rise, resting things stay on their surface", function()
  local theme = M.sizedTheme(COZY, 12)
  local floor = placement({ ref = "cubby", zone = "floor", x = 4 })
  near(M.nudged(theme, { floor }, floor, "x", 0.1).x, 4.1, 1e-9)
  eq(M.nudged(theme, { floor }, floor, "y", 0.1), nil)
  local wall = placement({ ref = "shelf", zone = "wall", x = 4, y = 1.5 })
  near(M.nudged(theme, { wall }, wall, "y", 0.1).y, 1.6, 1e-9)
  local right = placement({ ref = "cubby", zone = "floor", x = 11.4 })
  ok(M.nudged(theme, { right }, right, "x", 0.1).x <= 12 - 0.3 - 1.07 / 2 + 1e-9)
  local tbl = placement({ id = "t", ref = "round-table", zone = "floor", x = 5 })
  local mug = placement({ id = "u", ref = "mug", zone = "top", x = 5, y = 0.8, on = "t" })
  local s = M.surfacesIn({ tbl }, {})[1]
  mug.y = s.y
  local moved = M.nudged(theme, { tbl, mug }, mug, "x", 5)
  near(moved.x, s.maxX - 0.12, 1e-3)
  eq(M.nudged(theme, { tbl, mug }, mug, "y", 0.1), nil)
end)
