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
    "prop:shelf", "prop:carpet", "prop:cat", "costume:kiki", "prop:cat", "prop:fish-koi", "prop:broom", "prop:bare-bulb",
  }
  local placements = {
    { id = "pl-1", kind = "prop", ref = "shelf", zone = "wall", x = 4 },
    { id = "pl-2", kind = "prop", ref = "fish-koi", zone = "floor", x = 4 },
  }
  local tray = M.trayPropIds(items, placements)
  -- The carpet (a flat floor covering), the broom and the bare bulb are retired from the tray.
  eq(#tray, 0)
  eq(#M.trayPropIds({ "prop:wall-shelf", "prop:plant" }, {}), 1) -- plant is retired (stock-vector look)
  for ref in pairs(M.REMOVED_PROCEDURAL_FISH) do
    eq(#M.trayPropIds({ "prop:" .. ref }, {}), 0)
  end
end)

test("shopPropIds lists buyable props the member does not own", function()
  local shop = M.shopPropIds({ "prop:shelf", "prop:cat" })
  ok(not has(shop, "shelf"))
  ok(not has(shop, "cat"))
  ok(has(shop, "mirror"))
  ok(not has(shop, "bare-bulb"))
  ok(not has(shop, "broom"))
  ok(not has(shop, "rug"))
  ok(not has(shop, "carpet"))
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
  eq(M.isRemovedProceduralFish("bare-bulb"), true, "the retired bare bulb leaves a room at the next save")
  local tray = M.trayPropIds({ "prop:fish-koi", "prop:fish-star-snapper", "prop:fish-blobfish", "prop:wall-shelf" }, {})
  eq(#tray, 3)
  eq(tray[1], "fish-star-snapper")
  eq(tray[2], "fish-blobfish")
  eq(tray[3], "wall-shelf")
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
  eq(moved[2].y, M.surfacesIn({ { id = "shelf-1", kind = "prop", ref = "wall-shelf", zone = "wall", x = 6, y = 2 } })[1].y)
  eq(moved[2].s, 0)
  near(moved[2].o, 0.5, 1e-9)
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
  eq(M.clampY("window", -3), 0.18)
  near(M.clampY("window", 9) + M.propHeight("window"), 4.55, 1e-9)
  eq(M.clampY("window", 1.5), 1.5)
end)

test("finishes: one per slot, the default when none is chosen", function()
  eq(#M.FINISH_SLOTS, 3)
  eq(M.FINISH_SLOTS[1], "wallpaper")
  eq(M.FINISH_SLOTS[2], "baseboard")
  eq(M.FINISH_SLOTS[3], "flooring")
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

test("buildChanges follows each copy of a piece by itself", function()
  local function chair(id, x) return { id = id, kind = "prop", ref = "armchair", zone = "floor", x = x, d = 0.3 } end
  local function ids(before, after)
    local out = ""
    for _, p in ipairs(M.buildChanges(before, after, M.COZY)) do out = out .. p.id end
    return out
  end
  local a, b = chair("a", 3), chair("b", 7)
  eq(ids({ a }, { a, b }), "b", "only the new one is built")
  eq(ids({ a, b }, { a, b }), "")
  eq(ids({ a, b }, { a, chair("b", 8) }), "b")
  eq(ids({ a, b }, { b }), "")
  eq(ids({ a }, { chair("pack-1", 3) }), "", "a theme's new id in the same spot is the same chair")
end)

test("thingsIn counts props; canPlaceNew refuses duplicates and a full room", function()
  eq(M.thingsIn({ { kind = "prop" }, { kind = "finish" }, { kind = "mess" }, { kind = "prop" } }), 2)
  eq(M.THING_LIMIT, 40)
  ok(M.canPlaceNew("shelf", {}))
  ok(not M.canPlaceNew("shelf", { { kind = "prop", ref = "shelf" } }))
  ok(M.canPlaceNew("shelf", { { kind = "prop", ref = "shelf" } }, 2)); ok(not M.canPlaceNew("shelf", {}, 0))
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
  eq(window.y, 1.647)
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
  local closet = { { "mess-peeling", "peeling-paper" }, { "mess-stain", "stain" },
    { "mess-wall-wear", "wall-wear" }, { "mess-floor-wear", "floor-wear" } }
  for _, m in ipairs(closet) do eq(M.cleanupFor(m[2]).price, Catalog.price_of(M.cleanItemId(m[1])), m[2]) end
  ok(Catalog.price_of(M.cleanItemId("mess-dust")) == nil)
  ok(Catalog.price_of(M.cleanItemId("mess-cobweb-door")) == nil)
  eq(M.cleanupFor("cobweb").seconds, 12)
  eq(M.cleanupFor("dust").seconds, 7)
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

test("nudgedDepth moves a floor thing back and forward, clamped, keeping size", function()
  local p = { id = "f", kind = "prop", ref = "cubby", zone = "floor", x = 5, d = 0.5, size = 1.25 }
  local back = M.nudgedDepth(COZY, { p }, p, -0.1)
  near(back.d, 0.4, 1e-9)
  near(back.x, 5, 1e-9)
  eq(back.size, 1.25)
  local edge = { id = "e", kind = "prop", ref = "cubby", zone = "floor", x = 0, d = 0.05 }
  near(M.nudgedDepth(COZY, { edge }, edge, -0.1).d, 0, 1e-9)
  near(M.nudgedDepth(COZY, { edge }, edge, 2).d, 1.1, 1e-9)
  local legacy = { id = "l", kind = "prop", ref = "cubby", zone = "floor", x = 5 }
  near(M.nudgedDepth(COZY, { legacy }, legacy, 0.1).d, 0.1, 1e-9)
  eq(M.nudgedDepth(COZY, { p }, { id = "w", kind = "prop", ref = "shelf", zone = "wall", x = 4 }, 0.1), nil)
end)

-- Placement v2: scaled sizes, depth, surfaces with s/o, sizes, landing and the picture tabs.

local L = M.Layout

test("projected shelves only take a floor-level drop aimed at the edge", function()
  local cabinet = { id = "cabinet", kind = "prop", ref = "cabinet", zone = "floor", x = 5, d = 0.95 }
  local edge = M.surfacesIn({ cabinet })[1]
  ok(edge.y < COZY.floorY)
  eq(M.restAt("mug", 5, edge.y - 0.12, { cabinet }), nil)
  eq(M.restAt("mug", 5, edge.y + 0.07, { cabinet }), nil)
  eq(M.restAt("mug", 5, edge.y + 0.03, { cabinet }).on, cabinet.id)
  eq(M.restAt("mug", 5, edge.y, { cabinet }, { [cabinet.id] = true }), nil)
end)

test("zoneAt picks the ceiling near it for props that allow the ceiling", function()
  eq(M.zoneAt(COZY, "bare-bulb", 4.0), "ceiling")
  eq(M.zoneAt(COZY, "bare-bulb", 3.79), "wall")
  eq(M.zoneAt(COZY, "bare-bulb", 2.0), "wall")
  eq(M.zoneAt(COZY, "shelf", 4.0), "wall")
end)

test("clampX scales by size and depth", function()
  local half = 1.07 * 1.25 / 2
  near(M.clampX(COZY, "cubby", "floor", 0, 1.25, 0), 0.3 + half, 1e-3)
  local dHalf = 1.07 * 1.25 * L.depthScale(1.1) / 2
  near(M.clampX(COZY, "cubby", "floor", 99, 1.25, 1.1), 19.7 - dHalf, 1e-3)
  eq(M.clampX(COZY, "cubby", "floor", 0), 0.835)
end)

test("surfacesIn scales a parent's size, depth and clearance", function()
  local cubby = { id = "cubby-v2", kind = "prop", ref = "cubby", zone = "floor", x = 5, d = 0.5, size = 1.25 }
  local surfaces = M.surfacesIn({ cubby })
  local s = surfaces[1]
  local k, ds = 1.25, L.depthScale(0.5)
  near(s.maxX - s.minX, (0.96 - 0.04) * 1.07 * k * ds, 1e-9)
  near(s.y, -0.05 - 0.5 + 0.97 * 1.36 * k * ds, 1e-3)
  near(surfaces[2].clearance, 0.36 * k * ds, 1e-9)
  eq(L.riderPos(s, { ref = "mug", size = 1 }, COZY).on, "cubby-v2")
end)

test("a rider's s/o follow a moved, resized and flipped parent", function()
  local parent = { id = "t", kind = "prop", ref = "round-table", zone = "floor", x = 5, d = 0.3, size = 1.25 }
  local surface = M.surfacesIn({ parent })[1]
  local rider = { id = "u", kind = "prop", ref = "mug", zone = "top", on = "t", s = 0, o = 0.25 }
  local pos = L.riderPos(surface, rider, COZY)
  rider.x, rider.y = pos.x, pos.y
  local moved = M.moveWithRiders({ parent, rider },
    { id = "t", kind = "prop", ref = "round-table", zone = "floor", x = 7, d = 0.3, size = 1.25 })
  local movedSurface = M.surfacesIn({ moved[1] })[1]
  eq(moved[2].s, 0)
  near(moved[2].o, 0.25, 1e-9)
  near(moved[2].x, L.riderPos(movedSurface, moved[2], COZY).x, 1e-9)
  local flipped = M.moveWithRiders({ parent, rider },
    { id = "t", kind = "prop", ref = "round-table", zone = "floor", x = 5, d = 0.3, size = 1.25, flip = true })
  near(flipped[2].o, 0.75, 1e-9)
  near(flipped[2].x, L.riderPos(M.surfacesIn({ flipped[1] })[1], flipped[2], COZY).x, 1e-9)
end)

test("withSize steps 75/100/125, keeps a wall thing's centre, and carries riders", function()
  local table = { id = "t", kind = "prop", ref = "round-table", zone = "floor", x = 5, d = 0.3 }
  local surface = M.surfacesIn({ table })[1]
  local mug = { id = "u", kind = "prop", ref = "mug", zone = "top", on = "t", s = 0, o = 0.3 }
  local pos = L.riderPos(surface, mug, COZY)
  mug.x, mug.y = pos.x, pos.y
  local grown = M.withSize({ table, mug }, "t", 1)
  ok(grown)
  eq(grown[1].size, 1.25)
  eq(grown[2].s, 0)
  near(grown[2].o, 0.3, 1e-9)
  near(grown[2].x, L.riderPos(M.surfacesIn({ grown[1] })[1], grown[2], COZY).x, 1e-9)
  eq(M.withSize(grown, "t", 1), nil)

  local mirror = { id = "m", kind = "prop", ref = "mirror", zone = "wall", x = 5 }
  local bigger = M.withSize({ mirror }, "m", 1)
  eq(bigger[1].size, 1.25)
  near(bigger[1].y + 2.25 * 1.25 / 2, 2.3, 1e-3)
  local high = { id = "m2", kind = "prop", ref = "mirror", zone = "wall", x = 5, y = 2.25 }
  eq(M.withSize({ high }, "m2", 1), nil)
  eq(M.withSize({ { id = "s", kind = "prop", ref = "mug", zone = "floor", x = 5, size = 0.75 } }, "s", -1), nil)
end)

test("floor things get a depth when they are placed or resized", function()
  local chair = { id = "c", kind = "prop", ref = "chair", zone = "floor", x = 5, d = 0.4 }
  local grown = M.withSize({ chair }, "c", 1)
  eq(grown[1].size, 1.25)
  eq(grown[1].d, 0.4)
  local legacy = { id = "l", kind = "prop", ref = "chair", zone = "floor", x = 5 }
  eq(M.withSize({ legacy }, "l", 1)[1].d, 0)
end)

test("placeNew uses the new depths, finds a free spot, and returns nil when nothing fits", function()
  local chair = M.placeNew("chair", {}, 5, nil, "new-c")
  eq(chair.zone, "floor")
  eq(chair.d, L.LAYOUT.newFloorD)
  eq(chair.x, 5)
  local rug = M.placeNew("rug", {}, 5, nil, "new-r")
  eq(rug.d, L.LAYOUT.newRugD)
  local shelf = M.placeNew("shelf", {}, 5, nil, "new-s")
  eq(shelf.zone, "wall")
  eq(shelf.y, 2.2)
  local noRoom = {
    floorY = COZY.floorY, layout = L.LAYOUT, messes = COZY.messes,
    zones = { floor = { minX = 0.3, maxX = 1 }, wall = COZY.zones.wall },
    props = {
      chair = COZY.props.chair,
      blocker = { zones = { "floor" }, width = 20, height = 1, footDepth = 3 },
    },
  }
  local blocked = { { id = "b", kind = "prop", ref = "blocker", zone = "floor", x = 0.65, d = 1.1 } }
  eq(M.placeNew("chair", blocked, 0.65, nil, "new-x", noRoom), nil)
end)

test("landing: blocked floor and wall centers stay put, surfaces still slide", function()
  -- A taken floor spot is not slid aside: landing keeps the ghost where it is, so drop can return it.
  local chair = { id = "c", kind = "prop", ref = "chair", zone = "floor", x = 5, d = 0.5 }
  local ghost = { id = "g", kind = "prop", ref = "chair", zone = "floor", x = 5, d = 0.5 }
  local landing = M.landing(COZY, { chair }, ghost)
  eq(landing.valid, false)
  eq(#landing.blocked, 1)
  eq(landing.blocked[1], "c")
  eq(landing.placement.x, ghost.x)
  eq(landing.placement.d, ghost.d)
  eq(#L.blockersAt(COZY, { chair }, landing.placement), 1)
  ok(L.nearestFree(COZY, { chair }, ghost), "nearestFree can still find a free spot")
  eq(M.drop(COZY, { chair }, ghost, "new").action, "drawer")
  eq(M.drop(COZY, { chair }, ghost, "move").action, "stay")

  -- An empty floor spot lands exactly where it was dropped.
  local free = { id = "f", kind = "prop", ref = "chair", zone = "floor", x = 9, d = 0.8 }
  local good = M.landing(COZY, { chair }, free)
  eq(good.valid, true)
  eq(#good.blocked, 0)
  eq(good.placement.x, free.x)
  eq(good.placement.d, free.d)
  local drop = M.drop(COZY, { chair }, free, "new")
  eq(drop.action, "place")
  eq(drop.placement.x, free.x)
  eq(drop.placement.d, free.d)

  -- A wall drop fully over an existing item is too far from any free gap.
  local mirror = { id = "m", kind = "prop", ref = "mirror", zone = "wall", x = 5, y = 1.5 }
  local wallGhost = { id = "wg", kind = "prop", ref = "mirror", zone = "wall", x = 5, y = 1.5 }
  local wall = M.landing(COZY, { mirror }, wallGhost)
  eq(wall.valid, false)
  eq(wall.placement.x, wallGhost.x)
  eq(wall.placement.y, wallGhost.y)
  eq(M.drop(COZY, { mirror }, wallGhost, "move").action, "stay")

  -- A surface thing keeps F9: the edge finds the nearest free gap.
  local table = { id = "t", kind = "prop", ref = "round-table", zone = "floor", x = 5 }
  local surface = M.surfacesIn({ table })[1]
  local mug = { id = "u", kind = "prop", ref = "mug", zone = "top", on = "t", s = 0, o = 0.5 }
  local pos = L.riderPos(surface, mug, COZY)
  mug.x, mug.y = pos.x, pos.y
  local topGhost = { id = "g2", kind = "prop", ref = "mug", zone = "top", on = "t", s = 0, o = 0.5, x = mug.x, y = mug.y }
  local top = M.landing(COZY, { table, mug }, topGhost)
  eq(top.valid, true)
  eq(#top.blocked, 1)
  eq(top.blocked[1], "u")
  ok(top.placement)
  eq(#L.blockersAt(COZY, { table, mug }, top.placement), 0)
  eq(M.drop(COZY, { table, mug }, topGhost, "new").action, "place")
end)

test("putAwayWithRiders drops a rider at the new floor depth without its s/o", function()
  local surface = M.surfacesIn({ table })[1]
  local mug = { id = "u", kind = "prop", ref = "mug", zone = "top", on = "table-1", s = 0, o = 0.4, y = surface.y }
  local pos = L.riderPos(surface, mug, COZY)
  mug.x = pos.x
  local away = M.putAwayWithRiders({ table, mug }, "table-1")
  eq(#away, 1)
  eq(away[1].zone, "floor")
  eq(away[1].d, L.LAYOUT.newFloorD)
  eq(away[1].on, nil)
  eq(away[1].s, nil)
  eq(away[1].o, nil)
  eq(away[1].y, nil)
end)

test("nudged keeps a scaled thing in bounds and updates a rider's o", function()
  local cubby = { id = "c", kind = "prop", ref = "cubby", zone = "floor", x = 5, d = 0.5, size = 1.25 }
  local moved = M.nudged(COZY, { cubby }, cubby, "x", 0.05)
  near(moved.x, 5.05, 1e-9)
  eq(M.nudged(COZY, { cubby }, cubby, "y", 0.05), nil)
  local wall = { id = "w", kind = "prop", ref = "mirror", zone = "wall", x = 5, y = 1.2, size = 1.25 }
  near(M.nudged(COZY, { wall }, wall, "y", 0.05).y, M.clampY("mirror", 1.25, 1.25), 1e-9)
  local surface = M.surfacesIn({ table })[1]
  local mug = { id = "u", kind = "prop", ref = "mug", zone = "top", on = "table-1", s = 0, o = 0.5 }
  local pos = L.riderPos(surface, mug, COZY)
  mug.x, mug.y = pos.x, pos.y
  local nudged = M.nudged(COZY, { table, mug }, mug, "x", 0.05)
  eq(nudged.s, 0)
  ok(nudged.o > mug.o)
  near(nudged.x, L.riderPos(surface, nudged, COZY).x, 1e-9)
end)

test("canFlip stops the things with words", function()
  eq(M.canFlip("mirror"), true)
  eq(M.canFlip("opening-night-invite"), false)
  eq(M.canFlip("storeroom-letter"), false)
end)

test("the paintings fished from the pond are named wall pictures", function()
  for ref, name in pairs({ ["pond-venus"] = "The Birth of Venus", ["pond-pearl-bear"] = "Girl with a Pearl Bear", ["pond-mona-lisa"] = "Mona Lisa Cat" }) do
    eq(M.tabOf(ref), "wall")
    eq(M.propLabel(ref), name)
    eq(M.cozyWorth(ref), M.cozyWorth("painting"))
    eq(M.trayPropIds({ "prop:" .. ref }, {})[1], ref)
    ok(not has(M.shopPropIds({}), ref))
  end
end)

test("the picture tabs group plants, lights, rugs and trophies", function()
  eq(M.tabOf("cabinet"), "furniture")
  eq(M.tabOf("cat"), "furniture")
  eq(M.tabOf("gold-frame"), "wall")
  eq(M.tabOf("mirror"), "wall")
  eq(M.tabOf("mug"), "small")
  eq(M.tabOf("jewelry-box"), "small")
  eq(M.tabOf("plant"), "plants")
  eq(M.tabOf("tulip-vase"), "plants")
  eq(M.tabOf("pressed-fern"), "plants")
  eq(M.tabOf("reading-lamp"), "lights")
  eq(M.tabOf("bare-bulb"), "lights")
  eq(M.tabOf("rug"), "rugs")
  eq(M.tabOf("gallery-runner"), "rugs")
  eq(M.tabOf("fish-star-snapper"), "trophies")
  -- categoryOf keeps its old buckets for the other drawer.
  eq(M.categoryOf("plant"), "small")
  eq(M.categoryOf("reading-lamp"), "small")
  eq(M.categoryOf("plant"), "small")
end)

test("v2 finish slots and labels", function()
  eq(M.finishOf({}, "flooring"), "floor-oak")
  eq(M.finishLabel("floor-oak"), "Oak")
  eq(M.finishLabel("floor-honey"), "Honey")
  eq(M.finishLabel("floor-walnut"), "Walnut")
  eq(M.finishLabel("floor-slate"), "Slate")
  eq(M.finishLabel("carpet-rose"), "Rose carpet")
  eq(M.finishLabel("carpet-sage"), "Sage carpet")
  eq(M.slotOf("carpet-rose"), "flooring")
  local floored = M.withFinish({}, "flooring", "carpet-sage")
  eq(M.finishOf(floored, "flooring"), "carpet-sage")
  eq(M.cozyLevel(floored).score, 3)
  eq(M.cozyLevel(M.withFinish({}, "flooring", "floor-oak")).score, 0)
end)

test("samePlacements compares d, size, s and o", function()
  local a = { { id = "a", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.8, on = "t", s = 1, o = 0.5, d = 0.3, size = 1.25 } }
  local b = { { id = "a", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.8, on = "t", s = 1, o = 0.5, d = 0.3, size = 1.25 } }
  eq(M.samePlacements(a, b), true)
  eq(M.samePlacements(a, { { id = "a", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.8, on = "t", s = 1, o = 0.5, d = 0.4, size = 1.25 } }), false)
  eq(M.samePlacements(a, { { id = "a", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.8, on = "t", s = 1, o = 0.5, d = 0.3, size = 0.75 } }), false)
  eq(M.samePlacements(a, { { id = "a", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.8, on = "t", s = 1, o = 0.6, d = 0.3, size = 1.25 } }), false)
  eq(M.samePlacements(a, { { id = "a", kind = "prop", ref = "mug", zone = "top", x = 2, y = 0.8, on = "t", s = 2, o = 0.5, d = 0.3, size = 1.25 } }), false)
  eq(M.samePlacements({ { id = "n", kind = "prop", ref = "mug", zone = "floor", x = 2, size = 1 } },
    { { id = "n", kind = "prop", ref = "mug", zone = "floor", x = 2 } }), true)
  eq(M.samePlacements({ { id = "n", kind = "prop", ref = "mug", zone = "floor", x = 2, d = 0 } },
    { { id = "n", kind = "prop", ref = "mug", zone = "floor", x = 2 } }), false)
end)

test("reasonLabel explains overlap, no_flip and bad_size", function()
  eq(M.reasonLabel("overlap"), "Something is already there.")
  eq(M.reasonLabel("no_flip"), "That has writing on it, so it cannot be flipped.")
  eq(M.reasonLabel("bad_size"), "That size does not fit here.")
end)

test("restInView says which surface a rider landed on", function()
  local spot = M.restInView("tulip-vase", 2, 8, 5, { table })
  ok(spot)
  eq(spot.s, 0)
  ok(spot.o >= 0 and spot.o <= 1)
  eq(spot.on, "table-1")
end)

test("wall drops use the wall up to the ceiling and snap into narrow gaps between frames", function()
  local left = { id = "left", kind = "prop", ref = "portrait-jiji", zone = "wall", x = 4.6, y = 3.6 }
  local right = { id = "right", kind = "prop", ref = "portrait-otter", zone = "wall", x = 6.219, y = 3.6 }
  local portrait = { id = "new", kind = "prop", ref = "portrait-bunny", zone = "wall", x = 5.31, y = 3.67 }
  local landed = M.landing(COZY, { left, right }, portrait)
  eq(landed.valid, true)
  near(landed.placement.x, 5.4, 1e-9)
  eq(landed.placement.y, 3.67)
  eq(#L.blockersAt(COZY, { left, right }, landed.placement), 0)
  eq(M.drop(COZY, { left, right }, portrait, "new").placement.x, landed.placement.x)
  portrait.x = 5.41
  eq(M.landing(COZY, { left, right }, portrait).placement.x, 5.41)
end)

test("a save queues only newly added or relocated props and puts supports before their riders", function()
  local before = {
    { id = "old", kind = "prop", ref = "armchair", zone = "floor", x = 8, d = 0.3 },
    { id = "still", kind = "prop", ref = "portrait-bunny", zone = "wall", x = 4, y = 2 },
  }
  local after = {
    { id = "rider", kind = "prop", ref = "mug", zone = "top", x = 2, on = "support", s = 0, o = 0.5 },
    { id = "support", kind = "prop", ref = "wall-shelf", zone = "wall", x = 2, y = 1 },
    { id = "old", kind = "prop", ref = "armchair", zone = "floor", x = 8, d = 0.7 },
    { id = "still", kind = "prop", ref = "portrait-bunny", zone = "wall", x = 4, y = 2, flip = true },
    { id = "finish", kind = "finish", ref = "wallpaper-plaster", zone = "wallpaper", x = 0 },
  }
  local queue = M.buildChanges(before, after, COZY)
  eq(#queue, 3)
  eq(queue[1].id, "support")
  eq(queue[2].id, "old")
  eq(queue[3].id, "rider")
  eq(#M.buildChanges(after, after, COZY), 0)
end)

test("the owner's crossed-out pieces are in neither the tray nor the shop; placed ones stay", function()
  local gone = { "ammonite-display", "paint-stained-palette", "sketchbooks", "storeroom-letter", "pillow-red", "pillow-blue",
    "shelf", "midnight-study", "gold-frame", "attic-window", "reading-lamp" }
  local items = {}
  for _, ref in ipairs(gone) do items[#items + 1] = "prop:" .. ref end
  eq(#M.trayPropIds(items, {}), 0)
  local sold = {}
  for _, ref in ipairs(M.shopPropIds({})) do sold[ref] = true end
  for _, ref in ipairs(gone) do ok(not sold[ref], ref) end
  ok(not M.isRetired("wall-shelf") and not M.isRetired("reading-nook-lamp") and not M.isRetired("starter-window"))
  for _, ref in ipairs(M.shopFinishIds({})) do ok(ref ~= "floor-cottage" and ref ~= "floor-space" and ref ~= "wallpaper-plaster", ref) end
  eq(#require("lua.room").kept({ { kind = "prop", ref = "gold-frame" } }), 1)
end)

test("decorate: the easel is always in the room, free, and never counted", function()
  local M = require "lua.decorate"
  local room = M.sizedTheme(M.COZY, 12)
  local with, fits = M.withEasel(room, {})
  eq(fits, true); eq(#with, 1); eq(with[1].ref, "easel"); eq(with[1].x, 4.75)
  eq(M.withEasel(room, with), with)
  eq(M.thingsIn(with), 0); eq(M.cozyLevel(with).score, 0); eq(#M.buildChanges({}, with, room), 0)
  -- Something already in its corner: it stands beside it.
  local taken = { { id = "chair-1", kind = "prop", ref = "armchair", zone = "floor", x = 4.75, d = 0 } }
  local both, ok2 = M.withEasel(room, taken)
  eq(ok2, true); eq(#require("lua.room_layout").blockersAt(room, taken, both[2]), 0)
  eq(M.zoneFor(room, "easel"), "floor")
end)
