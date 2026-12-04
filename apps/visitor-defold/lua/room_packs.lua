-- Starter theme packs for the personal room (MODEL-V2 §10): four arrangements authored for the
-- 12-unit closet from props and finishes that exist in the generated spec. apply() keeps messes and
-- finishes, puts every current prop back in the drawer, and places only what the member owns,
-- sliding each entry to its nearest free spot; entries that are unowned or do not fit are skipped.
local SPEC = require "lua.cozy_spec"
local Layout = require "lua.room_layout"

local M = {}

-- A pack is a list of { ref, zone, x, d?, y?, size?, flip?, on = <parent index>, o? } plus its label
-- and the finishes it would like ({ wallpaper, baseboard, flooring }; unowned ones are not applied).
M.PACKS = {
  cozy = {
    label = "Cozy",
    finishes = { wallpaper = "wallpaper-cream", baseboard = "baseboard-tall", flooring = "floor-oak" },
    { ref = "rug", zone = "floor", x = 6, d = 0.85 },
    { ref = "armchair", zone = "floor", x = 4.2, d = 0.25, size = 1.25 },
    { ref = "side-table", zone = "floor", x = 7.2, d = 0.3 },
    { ref = "reading-lamp", zone = "top", x = 7.2, on = 3, o = 0.5 },
    { ref = "mug", zone = "top", x = 4.2, on = 2, o = 0.5 },
    { ref = "pillow-red", zone = "floor", x = 9.2, d = 0.2 },
    { ref = "cat", zone = "floor", x = 10.4, d = 0.2 },
    { ref = "gold-frame", zone = "wall", x = 8.5, y = 2.3 },
    { ref = "shelf", zone = "wall", x = 3, y = 2.5 },
    { ref = "plant", zone = "floor", x = 1.2, d = 0.3 },
    { ref = "cubby", zone = "floor", x = 1.9, d = 0.2 },
  },
  ocean = {
    label = "Ocean",
    finishes = { wallpaper = "wallpaper-blue-floral", baseboard = "baseboard-short", flooring = "floor-slate" },
    { ref = "moonwake-rug", zone = "floor", x = 6, d = 0.85 },
    { ref = "cabinet", zone = "floor", x = 2.2, d = 0.3, size = 1.25 },
    { ref = "plant", zone = "floor", x = 9.7, d = 0.3 },
    { ref = "shelf", zone = "wall", x = 6, y = 2.4 },
    { ref = "fish-star-snapper", zone = "wall", x = 4, y = 2.5 },
    { ref = "fish-crab", zone = "wall", x = 8, y = 2.3 },
    { ref = "fish-puffer", zone = "wall", x = 5.5, y = 1.7 },
    { ref = "fish-blobfish", zone = "wall", x = 7, y = 1.3 },
    { ref = "column", zone = "floor", x = 10.7, d = 0.2 },
    { ref = "mug", zone = "top", x = 2.2, on = 2, o = 0.5 },
  },
  garden = {
    label = "Garden",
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
    label = "Museum",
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
  ocean = { "shells", "boat", "waves wallpaper" },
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
          local half = spec.width * k / 2
          local height = spec.height * k
          local surfaces = {}
          for _, surface in ipairs(Layout.surfaces(theme, new)) do
            if surface.parentId == parentId then surfaces[#surfaces + 1] = surface end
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
