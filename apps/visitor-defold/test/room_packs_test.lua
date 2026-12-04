-- lua/room_packs.lua against MODEL-V2 §10: four starter packs for the 12-unit closet, applying only
-- what the member owns, keeping messes/finishes, and sliding entries to free spots.
local P = require "lua.room_packs"
local L = require "lua.room_layout"
local SPEC = L.SPEC

local function allOwned()
  local owned = {}
  for ref in pairs(SPEC.props) do owned[#owned + 1] = "prop:" .. ref end
  for _, slot in pairs(SPEC.finishes) do
    for _, ref in ipairs(slot.ids) do owned[#owned + 1] = "finish:" .. ref end
  end
  return owned
end

-- The free starter set every member owns (plus both starter finishes).
local STARTER = {
  "prop:shelf", "prop:window", "prop:wall-hooks", "prop:wall-shelf", "prop:bare-bulb",
  "prop:attic-window", "prop:carpet", "prop:pillow-red", "prop:cubby", "prop:round-table",
  "prop:tulip-vase", "prop:fish-star-snapper", "prop:fish-crab", "prop:fish-puffer", "prop:fish-blobfish",
  "finish:wallpaper-cream", "finish:wallpaper-plaster", "finish:wallpaper-peach-stripes",
  "finish:baseboard-tall", "finish:baseboard-short",
}

local function has(list, value)
  for _, entry in ipairs(list) do if entry == value then return true end end
  return false
end

local function find(list, id)
  for _, entry in ipairs(list) do if entry.id == id then return entry end end
end

local function propRefs(list)
  local refs = {}
  for _, entry in ipairs(list) do if entry.kind == "prop" then refs[#refs + 1] = entry.ref end end
  return refs
end

test("four packs exist, use only real props and finishes, and name missing art", function()
  for _, packId in ipairs({ "cozy", "ocean", "garden", "museum" }) do
    local pack = P.PACKS[packId]
    ok(pack, packId)
    ok(pack.label and #pack.label > 0)
    ok(#pack > 0)
    for _, entry in ipairs(pack) do
      ok(SPEC.props[entry.ref], packId .. " prop " .. tostring(entry.ref))
      if entry.on == nil then
        ok(entry.zone and (entry.zone == "floor" or entry.zone == "wall" or entry.zone == "ceiling"), packId .. " zone")
      end
      ok(entry.x ~= nil, packId .. " x")
      if entry.on ~= nil then ok(pack[entry.on] ~= nil, packId .. " parent index") end
    end
    for slot, ref in pairs(pack.finishes or {}) do
      local finish = SPEC.finishes[slot]
      ok(finish, packId .. " finish slot " .. tostring(slot))
      ok(has(finish.ids, ref), packId .. " finish " .. ref)
    end
    ok(#P.MISSING_ART[packId] >= 2, packId .. " missing art")
    for _, name in ipairs(P.MISSING_ART[packId]) do ok(#name > 0 and #name < 30) end
  end
  local count = 0
  for _ in pairs(P.PACKS) do count = count + 1 end
  eq(count, 4)
  ok(has(P.MISSING_ART.ocean, "shells"))
  ok(has(P.MISSING_ART.ocean, "boat"))
  ok(has(P.MISSING_ART.ocean, "waves wallpaper"))
end)

test("apply puts every current prop back, keeps messes and replaces finishes with owned ones", function()
  local current = {
    { id = "old-prop", kind = "prop", ref = "window", zone = "wall", x = 3 },
    { id = "old-rug", kind = "prop", ref = "carpet", zone = "floor", x = 6 },
    { id = "dust-1", kind = "mess", ref = "dust", zone = "floor", x = 4 },
    { id = "paper", kind = "finish", ref = "wallpaper-ornate", zone = "wallpaper", x = 0 },
    { id = "floor", kind = "finish", ref = "carpet-rose", zone = "flooring", x = 0 },
  }
  local new, skipped = P.apply(current, "cozy", allOwned(), SPEC)
  eq(#skipped, 0)
  local refs = propRefs(new)
  ok(not has(refs, "window"))
  ok(not has(refs, "carpet"))
  ok(not find(new, "old-rug"))
  ok(has(refs, "rug"))
  ok(has(refs, "armchair"))
  ok(find(new, "dust-1"), "messes stay")
  local wallpaper, flooring
  for _, entry in ipairs(new) do
    if entry.kind == "finish" and entry.zone == "wallpaper" then wallpaper = entry.ref end
    if entry.kind == "finish" and entry.zone == "flooring" then flooring = entry.ref end
  end
  eq(wallpaper, "wallpaper-cream")
  eq(flooring, "floor-oak")
end)

test("apply skips props the member does not own", function()
  local current = { { id = "dust-1", kind = "mess", ref = "dust", zone = "floor", x = 4 } }
  local new, skipped = P.apply(current, "cozy", STARTER, SPEC)
  local refs = propRefs(new)
  ok(has(refs, "shelf"))
  ok(has(refs, "pillow-red"))
  ok(has(refs, "cubby"))
  ok(not has(refs, "armchair"))
  ok(not has(refs, "cat"))
  ok(not has(refs, "gold-frame"))
  ok(has(skipped, "armchair"))
  ok(has(skipped, "rug"))
  ok(has(skipped, "reading-lamp"))
  ok(has(skipped, "mug"))
  ok(find(new, "dust-1"))
end)

test("a rider whose parent is not owned is skipped", function()
  local owned = {}
  for _, item in ipairs(STARTER) do owned[#owned + 1] = item end
  owned[#owned + 1] = "prop:side-table"
  owned[#owned + 1] = "prop:reading-lamp"
  owned[#owned + 1] = "prop:mug"
  local new, skipped = P.apply({}, "cozy", owned, SPEC)
  local refs = propRefs(new)
  ok(has(refs, "side-table"))
  ok(has(refs, "reading-lamp"))
  ok(not has(refs, "armchair"))
  ok(not has(refs, "mug"))
  ok(has(skipped, "mug"))
  local lamp = find(new, "pack-cozy-4")
  ok(lamp)
  eq(lamp.zone, "top")
  eq(lamp.on, "pack-cozy-3")
end)

test("finishes are applied only when owned; the oak floor is always free", function()
  local current = { { id = "paper", kind = "finish", ref = "wallpaper-ornate", zone = "wallpaper", x = 0 } }
  local new, skipped = P.apply(current, "ocean", STARTER, SPEC)
  local wallpaper, baseboard, flooring
  for _, entry in ipairs(new) do
    if entry.kind == "finish" and entry.zone == "wallpaper" then wallpaper = entry.ref end
    if entry.kind == "finish" and entry.zone == "baseboard" then baseboard = entry.ref end
    if entry.kind == "finish" and entry.zone == "flooring" then flooring = entry.ref end
  end
  eq(wallpaper, "wallpaper-ornate", "an unowned wallpaper leaves the old one alone")
  eq(baseboard, "baseboard-short", "the free starter baseboard is applied")
  eq(flooring, nil, "an unowned floor leaves the old floor alone")
  ok(has(skipped, "wallpaper-blue-floral"))
  ok(has(skipped, "floor-slate"))

  local oak = P.apply({}, "cozy", {}, SPEC)
  local oakFloor
  for _, entry in ipairs(oak) do if entry.kind == "finish" and entry.zone == "flooring" then oakFloor = entry.ref end end
  eq(oakFloor, "floor-oak")
end)

test("every pack applies with no overlaps and leaves the messes", function()
  local current = {
    { id = "dust-1", kind = "mess", ref = "dust", zone = "floor", x = 4 },
    { id = "cobweb-1", kind = "mess", ref = "cobweb", zone = "wall", x = 1 },
  }
  for _, packId in ipairs({ "cozy", "ocean", "garden", "museum" }) do
    local new, skipped = P.apply(current, packId, allOwned(), SPEC)
    eq(#skipped, 0, packId)
    ok(find(new, "dust-1"), packId .. " keeps dust")
    ok(find(new, "cobweb-1"), packId .. " keeps cobweb")
    for _, placement in ipairs(new) do
      if placement.kind == "prop" then
        eq(#L.blockersAt(SPEC, new, placement), 0, packId .. " " .. placement.ref)
      end
    end
  end
end)

test("apply leaves the arrangement alone for an unknown pack", function()
  local current = { { id = "a", kind = "prop", ref = "window", zone = "wall", x = 3 } }
  local new, skipped = P.apply(current, "nope", allOwned(), SPEC)
  eq(#skipped, 0)
  eq(#new, 1)
  eq(new[1], current[1])
end)
