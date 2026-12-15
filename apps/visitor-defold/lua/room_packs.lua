-- Starter theme packs for the personal room (MODEL-V2 §10): four arrangements authored for the
-- 12-unit closet from props and finishes that exist in the generated spec. apply() keeps messes and
-- finishes, puts every current prop back in the drawer, and places only what the member owns,
-- sliding each entry to its nearest free spot; entries that are unowned or do not fit are skipped.
local SPEC = require "lua.cozy_spec"
local Layout = require "lua.room_layout"

local M = {}

-- A pack is a list of placements with a label and optional finishes.
-- Riders can specify a parent (on), tier (s), and offset (o).
M.PACKS = {
  cozy = {
    label = "Grandma’s Reading Nook",
    finishes = { wallpaper = "wallpaper-reading-floral", baseboard = "baseboard-short", flooring = "floor-oak" },
    { ref = "reading-cabinet", zone = "floor", x = 3.05, d = 0.18 },
    { ref = "reading-nook-lamp", zone = "top", x = 3.05, on = 1, o = 0.5 },
    { ref = "reading-wall-books", zone = "wall", x = 5.1, y = 1.79 },
    { ref = "arch-window", zone = "wall", x = 8.3, y = 0.95 },
    { ref = "reading-table", zone = "floor", x = 6.15, d = 0.30 },
    { ref = "tulip-vase", zone = "top", x = 6.15, on = 5, o = 0.22 },
    { ref = "reading-book-stack", zone = "top", x = 6.15, on = 5, o = 0.80 },
    { ref = "reading-armchair", zone = "floor", x = 8.85, d = 0.46 },
  },
  ocean = {
    label = "Coastal Beach House",
    finishes = { wallpaper = "wallpaper-coastal", baseboard = "baseboard-coastal", flooring = "floor-coastal" },
    { ref = "coastal-sand-mat", zone = "floor", x = 1.30, d = 0.43 },
    { ref = "wall-shelf", zone = "wall", x = 3.75, y = 1.88 },
    { ref = "reading-wall-books", zone = "wall", x = 3.75, y = 2.07 },
    { ref = "coastal-tiered-table", zone = "floor", x = 3.28, d = 0.28 },
    { ref = "coastal-potted-plant", zone = "top", x = 3.28, on = 4, s = 0, o = 0.5 },
    { ref = "coastal-shell", zone = "top", x = 3.28, on = 4, s = 1, o = 0.60 },
    { ref = "reading-book-stack", zone = "top", x = 3.28, on = 4, s = 2, o = 0.40 },
    { ref = "coastal-window", zone = "wall", x = 5.64, y = 1.16 },
    { ref = "coastal-wicker-table", zone = "floor", x = 5.75, d = 0.36 },
    { ref = "coastal-lamp", zone = "top", x = 5.75, on = 9, o = 0.5 },
    { ref = "coastal-hanging-plant", zone = "wall", x = 7.10, y = 1.18 },
    { ref = "coastal-armchair", zone = "floor", x = 7.65, d = 0.33 },
  },
  garden = {
    label = "Cottagecore Garden",
    finishes = { wallpaper = "wallpaper-peach-stripes", baseboard = "baseboard-short", flooring = "floor-honey" },
    { ref = "lily-stitch-rug", zone = "floor", x = 6, d = 0.85 },
    { ref = "round-table", zone = "floor", x = 6, d = 0.35, size = 1.25 },
    { ref = "tulip-vase", zone = "top", x = 6, on = 2, o = 0.5 },
    { ref = "chair", zone = "floor", x = 8.2, d = 0.35, size = 1.25 },
    { ref = "plant", zone = "floor", x = 2.8, d = 0.3, size = 1.25 },
    { ref = "pressed-fern", zone = "wall", x = 9.4, y = 2.4 },
    { ref = "window", zone = "wall", x = 2.2, y = 2.0 },
    { ref = "wall-shelf", zone = "wall", x = 4.5, y = 2.65 },
  },
  museum = {
    label = "Gallery of Olympus",
    finishes = { wallpaper = "wallpaper-ornate", baseboard = "baseboard-tall", flooring = "floor-walnut" },
    { ref = "gallery-runner", zone = "floor", x = 6, d = 0.85 },
    { ref = "cabinet", zone = "floor", x = 6, d = 0.3, size = 1.25 },
    { ref = "column", zone = "floor", x = 2.2, d = 0.25 },
    { ref = "gold-frame", zone = "wall", x = 4, y = 2.2, size = 1.25 },
    { ref = "painting", zone = "wall", x = 8, y = 2.1 },
    { ref = "portrait-bunny", zone = "wall", x = 1.8, y = 2.5 },
    { ref = "portrait-jiji", zone = "wall", x = 10.2, y = 2.5 },
    { ref = "portrait-otter", zone = "wall", x = 3.0, y = 1.2 },
    { ref = "ammonite-display", zone = "top", x = 6, on = 2, o = 0.35 },
    { ref = "sketchbooks", zone = "top", x = 6, on = 2, o = 0.75 },
  },
}

-- Short names of the art a fuller pack would want (shown as lines, not used by apply()).
M.MISSING_ART = {
  cozy = { "fireplace", "rocking chair", "wall clock", "a framed photo" },
  ocean = {},
  garden = { "watering can", "trellis", "flower boxes", "garden arch" },
  museum = { "marble bust", "velvet rope", "spotlights", "a bench" },
}

local SLOTS = { "wallpaper", "baseboard", "flooring" }

local function copy(list)
  local out = {}
  for index, entry in ipairs(list) do out[index] = entry end
  return out
end

local function ownedSet(items)
  local set = {}
  for _, item in ipairs(items or {}) do set[item] = true end
  return set
end

local function packFinishAllowed(ref, owned)
  return ref == "floor-oak" or owned["finish:" .. ref] == true
end

-- New placements and the refs not placed (unowned or with no room).
function M.apply(placements, packId, ownedItems, theme)
  theme = theme or SPEC
  local pack = M.PACKS[packId]
  local owned = ownedSet(ownedItems)
  local new = {}
  local skipped = {}
  if not pack then return copy(placements), skipped end
  local layout = theme.layout or Layout.LAYOUT

  -- Messes and finishes stay; every prop goes back to the drawer.
  for _, placement in ipairs(placements) do
    if placement.kind ~= "prop" then new[#new + 1] = placement end
  end

  local placedByIndex = {}
  local placedRefs = {}
  for index, entry in ipairs(pack) do
    local spec = theme.props[entry.ref]
    if not spec then
      skipped[#skipped + 1] = entry.ref
    elseif not owned["prop:" .. entry.ref] then
      skipped[#skipped + 1] = entry.ref
    elseif placedRefs[entry.ref] then
      -- One prop ref per room, as the server requires.
      skipped[#skipped + 1] = entry.ref
    else
      local id = "pack-" .. packId .. "-" .. index
      local placement
      if entry.on ~= nil then
        local parentId = placedByIndex[entry.on]
        if parentId then
          local k = entry.size or 1
          local surfaces = {}
          for _, surface in ipairs(Layout.surfaces(theme, new)) do
            if surface.parentId == parentId and (entry.s == nil or surface.s == entry.s) then
              surfaces[#surfaces + 1] = surface
            end
          end
          for _, surface in ipairs(surfaces) do
            local halfScaled = spec.width * k * surface.ds / 2
            local heightScaled = spec.height * k * surface.ds
            local fits = (surface.maxX - surface.minX) + 1e-6 >= halfScaled * 2
              and (surface.clearance == nil or heightScaled <= surface.clearance + 1e-6)
            if fits then
              local trial = {
                id = id, kind = "prop", ref = entry.ref, zone = "top", on = parentId,
                s = surface.s, o = entry.o or 0.5, size = entry.size, flip = entry.flip,
              }
              local pos = Layout.riderPos(surface, trial, theme)
              trial.x, trial.y = pos.x, pos.y
              placement = Layout.nearestFree(theme, new, trial)
              if placement then break end
            end
          end
          if not placement then skipped[#skipped + 1] = entry.ref end
        else
          skipped[#skipped + 1] = entry.ref
        end
      else
        local zone = entry.zone or "floor"
        local trial = {
          id = id, kind = "prop", ref = entry.ref, zone = zone, x = entry.x,
          y = entry.y, size = entry.size, flip = entry.flip,
        }
        if zone == "floor" then
          trial.d = entry.d
          if trial.d == nil then
            trial.d = spec.floorCovering and layout.newRugD or layout.newFloorD
          end
        end
        placement = Layout.nearestFree(theme, new, trial)
        if not placement then skipped[#skipped + 1] = entry.ref end
      end
      if placement then
        new[#new + 1] = placement
        placedByIndex[index] = placement.id
        placedRefs[entry.ref] = true
      end
    end
  end

  -- The finishes the pack asks for, but only the ones the member owns (the oak floor is free).
  local finishes = pack.finishes or {}
  for _, slot in ipairs(SLOTS) do
    local ref = finishes[slot]
    if ref then
      if packFinishAllowed(ref, owned) then
        local kept = {}
        for _, placement in ipairs(new) do
          if not (placement.kind == "finish" and placement.zone == slot) then kept[#kept + 1] = placement end
        end
        kept[#kept + 1] = { id = "finish-" .. slot, kind = "finish", ref = ref, zone = slot, x = 0 }
        new = kept
      else
        skipped[#skipped + 1] = ref
      end
    end
  end

  return new, skipped
end

return M
