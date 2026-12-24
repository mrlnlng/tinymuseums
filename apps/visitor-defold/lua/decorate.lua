-- The personal room's pure decorating rules, ported from
-- apps/web/src/features/rooms/decorate/logic.ts, packages/core/src/rooms/sizes.ts and the pure
-- placement helpers in apps/web/src/features/hall/components/PersonalRoom.tsx.
-- Placements are plain tables with the web's field names: id, kind, ref, zone, x, y, flip, on.
local COZY = require "lua.cozy_spec"
local Catalog = require "lua.catalog"
local Layout = require "lua.room_layout"
local M = { COZY = COZY, Layout = Layout }

local ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

local function startsWith(s, prefix)
  return s:sub(1, #prefix) == prefix
end

local function tidy(x)
  return math.floor(x * 1000 + 0.5) / 1000
end

local function contains(list, value)
  for _, entry in ipairs(list) do if entry == value then return true end end
  return false
end

local function copy(list)
  local out = {}
  for index, entry in ipairs(list) do out[index] = entry end
  return out
end

local function copyRecord(p)
  local out = {}
  for key, value in pairs(p) do out[key] = value end
  return out
end

function M.newPlacementId(random)
  random = random or math.random
  local id = {}
  for i = 1, 12 do
    local index = math.min(#ID_CHARS - 1, math.floor(random() * #ID_CHARS))
    index = math.max(0, index)
    id[i] = ID_CHARS:sub(index + 1, index + 1)
  end
  return table.concat(id)
end

function M.zoneFor(theme, ref, preferred)
  local prop = theme.props[ref]
  if not prop then return nil end
  if preferred and contains(prop.zones, preferred) then return preferred end
  return prop.zones[1]
end

local WALL_FROM_Y = 0.55

function M.zoneAt(theme, ref, worldY)
  local prop = theme.props[ref]
  local zones = prop and prop.zones or {}
  if #zones <= 1 then return zones[1] end
  local nearCeiling = worldY >= ((theme.layout or Layout.LAYOUT).ceilingY - 0.75)
  if nearCeiling and contains(zones, "ceiling") then return "ceiling" end
  local wanted = worldY >= WALL_FROM_Y and "wall" or "floor"
  if contains(zones, wanted) then return wanted end
  return zones[1]
end

function M.clampX(theme, ref, zone, x, size, d)
  local prop = theme.props[ref]
  local band = theme.zones[zone]
  if not prop or not band then return x end
  local k = size or 1
  local ds = (zone == "floor" and d ~= nil) and Layout.depthScale(d) or 1
  local half = prop.width * k * ds / 2
  local min = band.minX + half
  local max = band.maxX - half
  if min > max then return tidy((band.minX + band.maxX) / 2) end
  local rounded = tidy(math.min(max, math.max(min, x)))
  if zone == "wall" then return math.min(max, math.max(min, rounded)) end
  return rounded
end

function M.withoutRejected(draft, saved, rejectedId)
  if rejectedId == nil then return copy(saved) end
  local before
  for _, placement in ipairs(saved) do
    if placement.id == rejectedId then before = placement break end
  end
  local out = {}
  if before then
    for _, placement in ipairs(draft) do
      out[#out + 1] = placement.id == rejectedId and before or placement
    end
    return out
  end
  for _, placement in ipairs(draft) do
    if placement.id ~= rejectedId then out[#out + 1] = placement end
  end
  return out
end

function M.freeX(theme, ref, zone, placements, preferred, size, d)
  local prop = theme.props[ref]
  local start = M.clampX(theme, ref, zone, preferred, size, d)
  if not prop or prop.floorCovering then return start end
  local k = size or 1
  local ds = (zone == "floor" and d ~= nil) and Layout.depthScale(d) or 1
  local others = {}
  for _, placement in ipairs(placements) do
    if placement.zone == zone then
      local other = theme.props[placement.ref]
      if not (other and other.floorCovering) then
        local otherK, otherDs = Layout.scaleOf(theme, placement, placements)
        others[#others + 1] = { x = placement.x, half = (other and other.width or 0) * otherK * otherDs / 2 }
      end
    end
  end
  local half = prop.width * k * ds / 2
  local function fits(x)
    for _, other in ipairs(others) do
      if math.abs(other.x - x) < other.half + half + 0.05 then return false end
    end
    return true
  end
  for step = 0, 400 do
    local signs = step == 0 and { 1 } or { 1, -1 }
    for _, sign in ipairs(signs) do
      local x = M.clampX(theme, ref, zone, start + sign * step * 0.1, size, d)
      if fits(x) then return x end
    end
  end
  return start
end

-- Furniture the room no longer offers, in the tray or the shop: the broom is a cleaning action now (not a
-- thing to place), the bare bulb is gone, five stock-vector pieces that clash with the hand-painted set are
-- retired (round-table, plant, chair, side-table, cubby), and every flat floor covering (rugs and carpets) is retired.
-- A room that already has one placed keeps drawing it; the owner can still put it away.
local RETIRED = {
  broom = true, ["bare-bulb"] = true,
  ["round-table"] = true, plant = true, chair = true, ["side-table"] = true, cubby = true,
  -- The owner's crossed-out pieces, 2026-12-22.
  ["ammonite-display"] = true, ["paint-stained-palette"] = true, sketchbooks = true, ["storeroom-letter"] = true,
  ["pillow-red"] = true, ["pillow-blue"] = true, shelf = true, ["midnight-study"] = true, ["gold-frame"] = true,
  ["attic-window"] = true, ["reading-lamp"] = true,
  ["cottage-stump-low"] = true, -- the second of two stumps that looked the same (2026-12-24)
}
-- Walls and floors taken out of the drawer the same day. A room wearing one keeps it, and the theme packs built
-- on the two floors still lay them.
local RETIRED_FINISHES = { ["wallpaper-plaster"] = true, ["floor-cottage"] = true, ["floor-space"] = true }
function M.isRetiredFinish(ref) return RETIRED_FINISHES[ref] == true end
function M.isRetired(ref)
  if RETIRED[ref] then return true end
  local spec = M.COZY.props[ref]
  return spec ~= nil and spec.floorCovering == true and ref ~= "coastal-sand-mat" and ref ~= "space-mat"
end

local function propIds(items)
  local out = {}
  for _, item in ipairs(items) do
    if startsWith(item, "prop:") then out[#out + 1] = item:sub(6) end
  end
  return out
end

function M.trayPropIds(items, placements)
  local placed = {}
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" then placed[placement.ref] = true end
  end
  local seen = {}
  local out = {}
  for _, ref in ipairs(propIds(items)) do
    if not placed[ref] and not seen[ref] and not M.isRemovedProceduralFish(ref) and not M.isRetired(ref) then
      seen[ref] = true
      out[#out + 1] = ref
    end
  end
  return out
end

function M.shopPropIds(items)
  local owned = {}
  for _, item in ipairs(items) do owned[item] = true end
  local out = {}
  for _, itemId in ipairs(Catalog.ORDER) do
    if startsWith(itemId, "prop:") and Catalog.is_buyable(itemId) and Catalog.ITEMS[itemId].collection ~= "originals"
      and not owned[itemId] and not M.isRetired(itemId:sub(6)) then
      out[#out + 1] = itemId:sub(6)
    end
  end
  return out
end

function M.samePlacements(a, b)
  if #a ~= #b then return false end
  for index, placement in ipairs(a) do
    local other = b[index]
    if placement.id ~= other.id or placement.kind ~= other.kind or placement.ref ~= other.ref
      or placement.zone ~= other.zone or placement.x ~= other.x or placement.y ~= other.y
      or placement.on ~= other.on or (placement.flip or false) ~= (other.flip or false)
      or placement.d ~= other.d or (placement.size or 1) ~= (other.size or 1)
      or placement.s ~= other.s or placement.o ~= other.o then
      return false
    end
  end
  return true
end

local REASONS = {
  not_found = "This room could not be found.",
  forbidden = "You cannot change this room.",
  invalid = "That arrangement could not be saved.",
  not_cleaned = "That junk has to be paid for before it can go.",
  too_many = "There are too many things in this room.",
  unknown_zone = "That spot is not part of the room.",
  zone_rejects_kind = "That does not belong there.",
  unknown_prop = "That thing is not available.",
  wrong_zone = "That thing does not belong in that zone.",
  out_of_bounds = "That does not fit there.",
  not_owned = "You do not own that yet.",
  unknown_painting = "That painting is not available.",
  duplicate_painting = "That painting is already hanging.",
  duplicate_prop = "Every one you have is already out in your room.",
  unknown_game = "That game is not available.",
  unknown_theme = "This room has an unknown theme.",
  unknown_finish = "That wallpaper is not available.",
  invalid_rest = "That has nothing to rest on there.",
  overlap = "Something is already there.",
  no_flip = "That has writing on it, so it cannot be flipped.",
  bad_size = "That size does not fit here.",
}

local MESS_NAMES = {
  cobweb = "Cobweb",
  stain = "Damp stain",
  ["peeling-paper"] = "Peeling paper",
  dust = "Dust",
  ["dust-shelf"] = "Dust",
  ["old-canvases"] = "Old canvases",
  ["old-paint"] = "Old paint tin",
  ["wall-wear"] = "Worn wall",
  ["floor-wear"] = "Worn floor",
}

function M.messLabel(ref)
  return MESS_NAMES[ref] or "Junk"
end

local MESS_NOTES = {
  ["wall-wear"] = "Every crack, chip and scuff on the wall",
  ["floor-wear"] = "Every scratch, scuff and crack in the floor",
}

function M.messNote(ref)
  return MESS_NOTES[ref]
end

function M.reasonLabel(reason)
  if not reason or reason == "" then return "That could not be saved." end
  return REASONS[reason] or "That could not be saved."
end

local PROP_NAMES = {
  mirror = "Mirror",
  ["advent-tree"] = "My Christmas tree",
  painting = "Little painting",
  ["portrait-bunny"] = "Bunny portrait",
  ["portrait-jiji"] = "Jiji portrait",
  ["portrait-otter"] = "Otter portrait",
  ["portrait-wink"] = "Winking portrait",
  ["pond-venus"] = "The Birth of Venus",
  ["pond-pearl-bear"] = "Girl with a Pearl Bear",
  ["pond-mona-lisa"] = "Mona Lisa Cat",
  shelf = "Shelf",
  cabinet = "Cabinet",
  carpet = "Carpet",
  ["pillow-blue"] = "Blue pillow",
  ["pillow-red"] = "Red pillow",
  column = "Column",
  ["jewelry-box"] = "Jewelry box",
  perfume = "Perfume",
  broom = "Broom",
  cat = "Standing cat",
  window = "Window",
  ["arch-window"] = "Arched window",
  ["attic-window"] = "Attic window",
  ["wall-hooks"] = "Wall hooks",
  ["wall-shelf"] = "Wall shelf",
  ["gold-frame"] = "Gold frame",
  hanger = "Hanger",
  cubby = "Cubby",
  ["round-table"] = "Round table",
  ["side-table"] = "Side table",
  chair = "Chair",
  armchair = "Armchair",
  rug = "Rug",
  plant = "Potted plant",
  mug = "Mug",
  ["tulip-vase"] = "Tulip vase",
  ["reading-lamp"] = "Reading lamp",
  ["reading-table"] = "Carved reading table",
  ["reading-armchair"] = "Reading armchair",
  ["reading-wall-books"] = "Books on the wall",
  ["reading-book-stack"] = "Stack of books",
  ["reading-cabinet"] = "Reading cabinet",
  ["reading-nook-lamp"] = "Brass table lamp",
  ["cottage-tulips"] = "Yellow tulips",
  ["cottage-stump"] = "Tree stump stool",
  ["cottage-stump-low"] = "Short stump stool",
  ["cottage-mushroom-table"] = "Mushroom table",
  ["cottage-vine-shelf"] = "Ivy shelf",
  ["space-moon"] = "Glowing moon",
  ["space-window"] = "Moonrise window",
  ["space-beanbag"] = "Stargazer beanbag",
  ["space-constellation"] = "Constellation decal",
  ["space-lamp"] = "Moon and stars lamp",
  ["space-books"] = "Stargazing books",
  ["space-mat"] = "Midnight star mat",
  ["coastal-armchair"] = "Coastal armchair",
  ["coastal-hanging-plant"] = "Hanging ivy",
  ["coastal-window"] = "Porthole window",
  ["coastal-tiered-table"] = "Three-tier display table",
  ["coastal-wicker-table"] = "Wicker side table",
  ["coastal-sand-mat"] = "Seashell doormat",
  ["coastal-lamp"] = "Sea-glass lamp",
  ["coastal-potted-plant"] = "Terracotta succulent",
  ["starter-window"] = "Sunburst window",
  ["starter-cupboard"] = "Wooden cupboard",
  ["starter-succulent"] = "Potted succulent",
  ["coastal-shell"] = "Spiral seashell",
  sketchbooks = "Sketchbooks",
  ["ammonite-display"] = "Ammonite display",
  ["pressed-fern"] = "Pressed fern",
  ["patchwork-mat"] = "Patchwork mat",
  ["gallery-runner"] = "Gallery runner",
  ["moonwake-rug"] = "Moonwake rug",
  ["lily-stitch-rug"] = "Lily stitch rug",
  ["lily-pond-rug"] = "Lily pond rug",
  ["lily-patch-rug"] = "Lily patch rug",
  ["lily-pad-rug"] = "Lily pad rug",
  ["apple-rug"] = "Apple rug",
  ["studio-stripe-carpet"] = "Studio stripe carpet",
  ["faded-floral-carpet"] = "Faded floral carpet",
  ["opening-night-invite"] = "Opening night invitation",
  ["paint-stained-palette"] = "Paint-stained palette",
  ["storeroom-letter"] = "Storeroom letter",
  ["midnight-study"] = "Midnight study",
  ["fish-minnow"] = "Minnow trophy",
  ["fish-perch"] = "Perch trophy",
  ["fish-carp"] = "Carp trophy",
  ["fish-koi"] = "Koi trophy",
  ["fish-golden-koi"] = "Golden koi trophy",
  ["fish-star-snapper"] = "Star snapper trophy",
  ["fish-crab"] = "Crab trophy",
  ["fish-puffer"] = "Pufferfish trophy",
  ["fish-blobfish"] = "Sir Blobfish trophy",
}

M.EASEL = "easel" -- the way into My Studio: movable, never bought or put away

function M.propLabel(ref)
  if ref == "easel" or ref:match("^easel%-[3-6]$") then return "Easel" end
  local spec = COZY.props[ref]
  return PROP_NAMES[ref] or (spec and spec.title) or (ref:gsub("-", " "))
end

local FINISH_NAMES = {
  ["wallpaper-cream"] = "Cream",
  ["wallpaper-starter-cream"] = "Warm cream",
  ["wallpaper-peach-stripes"] = "Peach stripes",
  ["wallpaper-pink-stripes"] = "Pink stripes",
  ["wallpaper-blue-floral"] = "Blue floral",
  ["wallpaper-ornate"] = "Ornate",
  ["wallpaper-reading-floral"] = "Reading nook floral",
  ["wallpaper-cottage"] = "Mint floral",
  ["wallpaper-space"] = "Purple starfield",
  ["baseboard-cottage"] = "Golden wood trim",
  ["floor-cottage"] = "Moss floor",
  ["floor-space"] = "Plum tufted floor",
  ["wallpaper-coastal"] = "Coastal blue floral",
  ["baseboard-coastal"] = "Natural pine trim",
  ["floor-coastal"] = "Pale plank floor",
  ["baseboard-tall"] = "Panelled",
  ["baseboard-short"] = "Skirting only",
  ["floor-oak"] = "Oak",
  ["floor-honey"] = "Honey",
  ["floor-walnut"] = "Walnut",
  ["floor-slate"] = "Slate",
  ["carpet-rose"] = "Rose carpet",
  ["carpet-sage"] = "Sage carpet",
}

function M.finishLabel(ref)
  if FINISH_NAMES[ref] then return FINISH_NAMES[ref] end
  local name = ref:gsub("^wallpaper%-", "")
  name = name:gsub("^baseboard%-", "")
  return (name:gsub("-", " "))
end

function M.categoryOf(ref)
  if startsWith(ref, "fish-") then return "fish" end
  local prop = COZY.props[ref]
  if prop and prop.zones[1] == "wall" then return "wall" end
  if prop and prop.rests then return "small" end
  return "furniture"
end

local PLANTS = { plant = true, ["cottage-tulips"] = true, ["starter-succulent"] = true, ["coastal-hanging-plant"] = true, ["coastal-potted-plant"] = true, ["tulip-vase"] = true, ["pressed-fern"] = true }
local LIGHTS = { ["space-lamp"] = true, ["space-moon"] = true, ["coastal-lamp"] = true, ["reading-nook-lamp"] = true, ["reading-lamp"] = true, ["bare-bulb"] = true }

-- The picture-tab drawer's tab for a prop (plants, lights and trophies win over their zone).
function M.tabOf(ref)
  if PLANTS[ref] then return "plants" end
  if LIGHTS[ref] then return "lights" end
  if startsWith(ref, "fish-") then return "trophies" end
  local prop = COZY.props[ref]
  if prop and prop.floorCovering then return "rugs" end
  local category = M.categoryOf(ref)
  if category == "wall" then return "wall" end
  if category == "small" then return "small" end
  return "furniture"
end

function M.canFlip(ref)
  local prop = COZY.props[ref]
  return not (prop and prop.words)
end

local WORTH = {
  cabinet = 3,
  cat = 3,
  shelf = 3,
  mirror = 3,
  window = 3,
  ["arch-window"] = 3,
  cubby = 3,
  ["round-table"] = 3,
  ["side-table"] = 3,
  chair = 3,
  armchair = 4,
  plant = 3,
  ["gold-frame"] = 3,
  ["advent-tree"] = 4,
}

function M.cozyWorth(ref)
  if ref == M.EASEL then return 0 end -- everyone has one
  if startsWith(ref, "fish-") then
    return (ref == "fish-golden-koi" or ref == "fish-blobfish") and 8 or 4
  end
  local prop = COZY.props[ref]
  return WORTH[ref] or ((prop and prop.floorCovering) and 3 or 2)
end

local LEVELS = {
  { name = "Bare", at = 0 },
  { name = "Settling in", at = 3 },
  { name = "Snug", at = 8 },
  { name = "Cozy", at = 15 },
  { name = "Dreamy", at = 24 },
  { name = "Legendary", at = 36 },
}

function M.cozyLevel(placements)
  local score = 0
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" then
      score = score + M.cozyWorth(placement.ref)
    elseif placement.kind == "finish" then
      local slot = COZY.finishes[placement.zone]
      score = score + ((slot and slot.default == placement.ref) and 0 or 3)
    end
  end
  local index = 1
  for i = 1, #LEVELS do if score >= LEVELS[i].at then index = i end end
  local current = LEVELS[index]
  local following = LEVELS[index + 1]
  return {
    score = score,
    name = current.name,
    hearts = index - 1,
    maxHearts = #LEVELS - 1,
    progress = following and (score - current.at) / (following.at - current.at) or 1,
    next = following and following.name or nil,
  }
end

function M.roomStars(level)
  local stars = math.min(5, math.max(1, level.hearts + 1))
  return {
    stars = stars,
    maxStars = 5,
    progress = stars >= 5 and 1 or level.progress,
    caption = "More stars when your room is clean and decorated.",
  }
end

M.REMOVED_PROCEDURAL_FISH = {
  ["fish-minnow"] = true,
  ["fish-perch"] = true,
  ["fish-carp"] = true,
  ["fish-koi"] = true,
  ["fish-golden-koi"] = true,
  -- The standing black cat left the furniture on 2026-12-08 (the owner asked).
  cat = true,
  -- The bare hanging bulb is retired (lua/room.lua REMOVED hides it): a room that still carries one drops it
  -- when the editor opens, so Save writes it out of the room for good.
  ["bare-bulb"] = true,
}

function M.isRemovedProceduralFish(ref)
  return M.REMOVED_PROCEDURAL_FISH[ref] == true
end

local LEGACY_WALL_CENTER = 2.3

function M.propHeight(ref)
  local prop = COZY.props[ref]
  return prop and prop.height or 0
end

function M.baseOf(placement)
  if placement.zone == "wall" then
    return placement.y or (LEGACY_WALL_CENTER - M.propHeight(placement.ref) / 2)
  end
  if placement.zone == "top" then return placement.y or COZY.floorY end
  return COZY.floorY
end

function M.surfacesIn(placements, exclude, theme)
  return Layout.surfaces(theme or COZY, placements, exclude)
end

local function intoSpan(surface, half, x)
  if surface.maxX - surface.minX <= half * 2 then
    return tidy((surface.minX + surface.maxX) / 2)
  end
  return tidy(math.min(surface.maxX - half, math.max(surface.minX + half, x)))
end

local REST_BELOW = 0.25
local REST_ABOVE = 0.45

local function riderSpan(surface, ref, size)
  local prop = COZY.props[ref]
  local k = size or 1
  return prop.width * k * surface.ds / 2, prop.height * k * surface.ds
end

function M.restAt(ref, x, y, placements, exclude, theme, size)
  theme = theme or COZY
  local prop = theme.props[ref]
  if not prop or not prop.rests then return nil end
  local onFloor = y <= (theme.floorY or Layout.FLOOR_Y)
  local best
  for _, surface in ipairs(M.surfacesIn(placements, exclude, theme)) do
    local half, height = riderSpan(surface, ref, size)
    -- Deep furniture can project a shelf over the floor. Aim at the actual edge there.
    local overEdge = onFloor and math.abs(y - surface.y) <= 0.05
    local overHeight = not onFloor and y >= surface.y - REST_BELOW and y <= surface.y + height + REST_ABOVE
    if x >= surface.minX and x <= surface.maxX
      and (overEdge or overHeight)
      and not (surface.clearance ~= nil and height > surface.clearance + 1e-9) then
      local distance = math.abs(y - (surface.y + height / 2))
      if not best or distance < best.distance then best = { surface = surface, distance = distance, half = half } end
    end
  end
  if not best then return nil end
  return {
    on = best.surface.parentId,
    s = best.surface.s,
    y = best.surface.y,
    x = intoSpan(best.surface, best.half, x),
  }
end

function M.restInView(ref, left, right, center, placements, theme, size)
  theme = theme or COZY
  local prop = theme.props[ref]
  if not prop or not prop.rests then return nil end
  local resting = {}
  for _, placement in ipairs(placements) do
    if placement.zone == "top" then resting[#resting + 1] = placement end
  end
  local options = {}
  local order = 0
  for _, surface in ipairs(M.surfacesIn(placements, nil, theme)) do
    local half, height = riderSpan(surface, ref, size)
    local wide = surface.maxX - surface.minX >= (prop.width * (size or 1) * surface.ds) * 0.8
    local clears = surface.clearance == nil or height <= surface.clearance + 1e-9
    if surface.maxX > left and surface.minX < right and clears and wide then
      local others = {}
      for _, other in ipairs(resting) do
        if other.on == surface.parentId
          and (other.s == surface.s or (other.s == nil and math.abs((other.y or 0) - surface.y) < 0.01)) then
          local otherProp = theme.props[other.ref]
          local otherK = (other.size or 1) * surface.ds
          others[#others + 1] = { x = other.x, half = (otherProp and otherProp.width or 0) * otherK / 2 }
        end
      end
      local function fits(x)
        for _, other in ipairs(others) do
          if math.abs(other.x - x) < other.half + half then return false end
        end
        return true
      end
      local mid = (surface.minX + surface.maxX) / 2
      local found
      for step = 0, 40 do
        local signs = step == 0 and { 1 } or { 1, -1 }
        for _, sign in ipairs(signs) do
          local x = intoSpan(surface, half, mid + sign * step * 0.05)
          if fits(x) then found = x break end
        end
        if found then break end
      end
      if found then
        order = order + 1
        options[#options + 1] = { surface = surface, x = found, order = order }
      end
    end
  end
  table.sort(options, function(a, b)
    local da = math.abs(a.x - center)
    local db = math.abs(b.x - center)
    if da ~= db then return da < db end
    return a.order < b.order
  end)
  local pick = options[1]
  if not pick then return nil end
  local surface = pick.surface
  local o
  local span = surface.maxX - surface.minX
  local half = riderSpan(surface, ref, size)
  if span <= 2 * half then o = 0.5
  else o = math.min(1, math.max(0, (pick.x - (surface.minX + half)) / (span - 2 * half))) end
  return {
    on = surface.parentId, s = surface.s, y = surface.y, x = pick.x, o = tidy(o),
  }
end

function M.clampY(ref, y, size, theme)
  local wall = (theme or COZY).zones.wall
  local height = M.propHeight(ref) * (size or 1)
  local min = wall.minY or 0
  local max = math.max(min, (wall.maxY or (min + height)) - height)
  return math.min(max, math.max(min, tidy(y)))
end

function M.ridersOf(id, placements)
  local out = {}
  for _, placement in ipairs(placements) do
    if placement.zone == "top" and placement.on == id then out[#out + 1] = placement end
  end
  return out
end

-- Where a rider sits along an edge, as 0..1: its o, or found from its saved x (legacy saves).
local function riderOffset(surface, ref, size, x)
  local prop = COZY.props[ref]
  local k = size or 1
  local half = (prop and prop.width or 0) * k * surface.ds / 2
  local span = surface.maxX - surface.minX
  if span <= 2 * half then return 0.5 end
  return math.min(1, math.max(0, (x - (surface.minX + half)) / (span - 2 * half)))
end

-- Which surface of a parent a rider is on: its s, or the surface whose y it matches (legacy saves).
local function riderSurface(theme, parent, rider)
  local surfaces = Layout.surfaces(theme, { parent })
  local s = rider.s
  if s ~= nil then
    for _, surface in ipairs(surfaces) do if surface.s == s then return surface, surfaces end end
  end
  for _, surface in ipairs(surfaces) do
    if math.abs(surface.y - (rider.y or 0)) < 0.01 then return surface, surfaces end
  end
  if s == nil and #surfaces == 1 and parent.zone == "wall" then return surfaces[1], surfaces end
  return nil, surfaces
end

function M.ridersAfter(before, after, placements, theme)
  theme = theme or COZY
  local flipped = (before.flip or false) ~= (after.flip or false)
  local out = {}
  for _, rider in ipairs(M.ridersOf(before.id, placements)) do
    local moved = copyRecord(rider)
    local oldSurface = riderSurface(theme, before, rider)
    local s = rider.s
    if s == nil and oldSurface then s = oldSurface.s end
    local newSurface
    if s ~= nil then
      for _, surface in ipairs(Layout.surfaces(theme, { after })) do
        if surface.s == s then newSurface = surface end
      end
    end
    if oldSurface and newSurface then
      local o = rider.o
      if o == nil then o = riderOffset(oldSurface, rider.ref, rider.size, rider.x) end
      if flipped then o = 1 - o end
      moved.o, moved.s, moved.on = tidy(o), s, after.id
      local pos = Layout.riderPos(newSurface, moved, theme)
      moved.x, moved.y = pos.x, pos.y
    else
      local dx = after.x - before.x
      local dy = (before.zone == "wall" and after.zone == "wall") and (M.baseOf(after) - M.baseOf(before)) or 0
      moved.x = tidy(flipped and (2 * after.x - (rider.x + dx)) or (rider.x + dx))
      moved.y = tidy((rider.y or 0) + dy)
    end
    out[#out + 1] = moved
  end
  return out
end

function M.moveWithRiders(placements, nextPlacement, theme)
  local before
  for _, placement in ipairs(placements) do
    if placement.id == nextPlacement.id then before = placement break end
  end
  if not before then return copy(placements) end
  local moved = {}
  for _, rider in ipairs(M.ridersAfter(before, nextPlacement, placements, theme)) do moved[rider.id] = rider end
  local out = {}
  for _, placement in ipairs(placements) do
    if placement.id == nextPlacement.id then
      out[#out + 1] = nextPlacement
    else
      out[#out + 1] = moved[placement.id] or placement
    end
  end
  return out
end

function M.putAwayWithRiders(placements, id, theme)
  theme = theme or COZY
  local layout = theme.layout or Layout.LAYOUT
  local out = {}
  for _, placement in ipairs(placements) do
    if placement.id ~= id then
      if placement.zone == "top" and placement.on == id then
        local dropped = {}
        for key, value in pairs(placement) do
          if key ~= "y" and key ~= "on" and key ~= "s" and key ~= "o" then dropped[key] = value end
        end
        dropped.zone = "floor"
        dropped.d = layout.newFloorD
        dropped.x = M.clampX(theme, placement.ref, "floor", placement.x, dropped.size, dropped.d)
        out[#out + 1] = dropped
      else
        out[#out + 1] = placement
      end
    end
  end
  return out
end

M.FINISH_SLOTS = { "wallpaper", "baseboard", "flooring" }

function M.finishOf(placements, zone)
  local chosen
  for _, placement in ipairs(placements) do
    if placement.kind == "finish" and placement.zone == zone then chosen = placement.ref break end
  end
  local slot = COZY.finishes[zone]
  if chosen and slot and contains(slot.ids, chosen) then return chosen end
  return slot and slot.default or ""
end

function M.withFinish(placements, zone, ref)
  local out = {}
  for _, placement in ipairs(placements) do
    if not (placement.kind == "finish" and placement.zone == zone) then out[#out + 1] = placement end
  end
  out[#out + 1] = { id = "finish-" .. zone, kind = "finish", ref = ref, zone = zone, x = 0 }
  return out
end

function M.slotOf(ref)
  for _, slot in ipairs(M.FINISH_SLOTS) do
    local finish = COZY.finishes[slot]
    if finish and contains(finish.ids, ref) then return slot end
  end
  return nil
end

function M.ownedFinishIds(items)
  local out = {}
  for _, item in ipairs(items) do
    if startsWith(item, "finish:") then out[item:sub(8)] = true end
  end
  return out
end

function M.shopFinishIds(items)
  local owned = {}
  for _, item in ipairs(items) do owned[item] = true end
  local out = {}
  for _, itemId in ipairs(Catalog.ORDER) do
    local item = Catalog.ITEMS[itemId]
    if startsWith(itemId, "finish:") and Catalog.is_buyable(itemId) and item.price > 0 and not owned[itemId]
      and not M.isRetiredFinish(itemId:sub(8)) then
      out[#out + 1] = itemId:sub(8)
    end
  end
  return out
end

-- Compare the final room with the published one, so saved drafts, undo, and presets all behave
-- like manual placement. Surface decorations are installed after their supports.
function M.buildChanges(before, after, theme)
  local queue, riders = {}, {}
  -- Each piece is compared with itself, or (a theme lays everything out anew) with a copy of it that left.
  local kept, by_id, left = {}, {}, {}
  for _, p in ipairs(after) do if p.kind == "prop" then kept[p.id] = p.ref end end
  for _, p in ipairs(before) do
    if p.kind == "prop" then
      if kept[p.id] == p.ref then by_id[p.id] = p
      else left[p.ref] = left[p.ref] or {}; table.insert(left[p.ref], p) end
    end
  end
  for _, p in ipairs(after) do
    if p.kind == "prop" and p.ref ~= M.EASEL then
      local old = by_id[p.id] or left[p.ref] and table.remove(left[p.ref], 1)
      local moved = not old or p.zone ~= old.zone
      if not moved then
        local from = Layout.footprint(theme, old, before)
        local to = Layout.footprint(theme, p, after)
        if from and to then
          local dx = math.abs((from.x0 + from.x1) - (to.x0 + to.x1)) / 2
          local fromY = from.y0 or Layout.baseOf(theme, old, before)
          local toY = to.y0 or Layout.baseOf(theme, p, after)
          moved = dx > 0.005 or math.abs(fromY - toY) > 0.005
        end
      end
      if moved then
        local list = p.zone == "top" and riders or queue
        list[#list + 1] = p
      end
    end
  end
  for _, p in ipairs(riders) do queue[#queue + 1] = p end
  return queue
end

function M.thingsIn(placements)
  local count = 0
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" and placement.ref ~= M.EASEL then count = count + 1 end
  end
  return count
end

M.THING_LIMIT = 40

-- have: how many of it the player owns (one when not said); each stands in one spot.
function M.canPlaceNew(ref, placements, have)
  local out = 0
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" and placement.ref == ref then out = out + 1 end
  end
  if out >= (have or 1) then return false end
  return M.thingsIn(placements) < M.THING_LIMIT
end

-- PersonalRoom.placeNew without the controller or React: where a new thing goes.
function M.placeNew(ref, placements, center, view, id, theme, have)
  theme = theme or COZY
  local zone = M.zoneFor(theme, ref)
  if not zone or not M.canPlaceNew(ref, placements, have) then return nil end
  local rest = view and M.restInView(ref, view.left, view.right, center, placements, theme) or nil
  id = id or M.newPlacementId()
  if rest then
    return { id = id, kind = "prop", ref = ref, zone = "top", x = rest.x, y = rest.y,
      on = rest.on, s = rest.s, o = rest.o }
  end
  local prop = theme.props[ref]
  local layout = theme.layout or Layout.LAYOUT
  local trial = { id = id, kind = "prop", ref = ref, zone = zone, x = center }
  if zone == "floor" then
    local d = (prop and prop.floorCovering) and layout.newRugD or layout.newFloorD
    trial.d = d
    trial.x = M.clampX(theme, ref, zone, center, trial.size, d)
  elseif zone == "wall" then
    trial.x = M.clampX(theme, ref, zone, center, trial.size)
    trial.y = M.clampY(ref, 2.3 - M.propHeight(ref) / 2, trial.size, theme)
  elseif zone == "ceiling" then
    trial.x = M.clampX(theme, ref, zone, center, trial.size)
  else
    return nil
  end
  return Layout.nearestFree(theme, placements, trial)
end

-- The easel stands in its corner, or the nearest free spot, until its owner moves it. Second result: whether it fits.
function M.withEasel(theme, placements)
  for _, p in ipairs(placements) do if p.ref == M.EASEL then return placements, true end end
  local x = M.finishOf(placements, "wallpaper") == "wallpaper-starter-cream" and 8.35 or 4.75
  local home = { id = "the-easel", kind = "prop", ref = M.EASEL, zone = "floor", x = M.clampX(theme, M.EASEL, "floor", x, nil, 0), d = 0 }
  local free = Layout.nearestFree(theme, placements, home)
  local out = copy(placements)
  out[#out + 1] = free or home
  return out, free ~= nil
end

-- Whether a placement can take the next size step with the riders following; nil when it cannot.
function M.canGrow(theme, placements, placement, dir)
  return Layout.canGrow(theme or COZY, placements, placement, dir)
end

function M.withSize(placements, id, dir, theme)
  theme = theme or COZY
  local before
  for _, placement in ipairs(placements) do if placement.id == id then before = placement break end end
  if not before then return nil end
  if not Layout.canGrow(theme, placements, before, dir) then return nil end
  local nextSize = Layout.sizeStep(before.size, dir)
  if not nextSize then return nil end
  local after = copyRecord(before)
  after.size = nextSize
  local prop = theme.props[before.ref]
  if before.zone == "floor" then
    after.d = before.d or Layout.effectiveDepth(theme, before)
    after.x = M.clampX(theme, before.ref, "floor", before.x, nextSize, after.d)
  elseif before.zone == "wall" then
    local oldH = M.propHeight(before.ref) * (before.size or 1)
    local center = Layout.baseOf(theme, before, placements) + oldH / 2
    local newH = M.propHeight(before.ref) * nextSize
    after.y = M.clampY(before.ref, center - newH / 2, nextSize, theme)
    after.x = M.clampX(theme, before.ref, "wall", before.x, nextSize)
  elseif before.zone == "ceiling" then
    after.x = M.clampX(theme, before.ref, "ceiling", before.x, nextSize)
  elseif before.zone == "top" then
    local s = before.s
    if s == nil then s = Layout.surfaceIndex(theme, placements, before.on, before.y) end
    local surface = Layout.surfaceFor(theme, placements, before.on, s)
    if surface then
      local o = before.o
      if o == nil then o = riderOffset(surface, before.ref, before.size, before.x) end
      after.s, after.o = surface.s, o
      local pos = Layout.riderPos(surface, after, theme)
      after.x, after.y = pos.x, pos.y
    end
  end
  return M.moveWithRiders(placements, after, theme)
end

-- What a carried placement would do where it is now: the spot it would land on, the ids it blocks,
-- and whether letting go would place it. Wall drops can snap to the edge of a nearby picture.
-- A surface thing still slides along its edge to the nearest gap.
function M.landing(theme, placements, p)
  theme = theme or COZY
  local blocked = Layout.blockersAt(theme, placements, p)
  if p.zone == "wall" then
    local placement = Layout.wallLanding(theme, placements, p, 0.18)
    return { placement = placement or p, blocked = blocked, valid = placement ~= nil }
  end
  if p.zone == "top" then
    local placement = Layout.nearestFree(theme, placements, p)
    return { placement = placement, blocked = blocked, valid = placement ~= nil }
  end
  return { placement = p, blocked = blocked, valid = #blocked == 0 }
end

-- Letting go: place exactly where the thing is, or send it back. `source` is "move" for a thing that
-- was already in the room (it goes back to where it was) and "new" for one from the drawer (it goes
-- back to the drawer).
function M.drop(theme, placements, p, source)
  local landing = M.landing(theme, placements, p)
  return {
    action = landing.valid and "place" or (source == "move" and "stay" or "drawer"),
    placement = landing.placement,
    blocked = landing.blocked,
  }
end

M.ROOM_SIZES = {
  { id = "closet", label = "Closet", width = 12 },
  { id = "storeroom", label = "Storeroom", width = 15 },
  { id = "backroom", label = "Back room", width = 17.5 },
  { id = "studio", label = "Studio", width = 20 },
}
M.FULL_ROOM_WIDTH = M.ROOM_SIZES[#M.ROOM_SIZES].width
local END_GAP = 0.3

function M.roomSizeFor(items)
  local best
  for _, item in ipairs(items) do
    if startsWith(item, "room:") then
      for _, size in ipairs(M.ROOM_SIZES) do
        if "room:" .. size.id == item and (not best or size.width > best.width) then best = size end
      end
    end
  end
  return best or M.ROOM_SIZES[#M.ROOM_SIZES]
end

function M.nextRoomSize(current)
  for index, size in ipairs(M.ROOM_SIZES) do
    if size.id == current.id then return M.ROOM_SIZES[index + 1] end
  end
  return nil
end

-- PersonalRoom.sizeOfWidth: the size a given room width belongs to.
function M.sizeOfWidth(width)
  for _, size in ipairs(M.ROOM_SIZES) do
    if size.width >= width - 1e-6 then return size end
  end
  return M.ROOM_SIZES[#M.ROOM_SIZES]
end

function M.sizedTheme(theme, width)
  -- The generated cozy_spec has no kind field; only a non-personal kind is passed through.
  if theme.kind and theme.kind ~= "personal" then return theme end
  local maxX = width - END_GAP
  local out = {}
  for key, value in pairs(theme) do out[key] = value end
  out.zones = {}
  for id, zone in pairs(theme.zones) do
    if zone.maxX > maxX then
      local sized = {}
      for key, value in pairs(zone) do sized[key] = value end
      sized.maxX = maxX
      out.zones[id] = sized
    else
      out.zones[id] = zone
    end
  end
  return out
end

-- core rooms/work.ts: what clearing junk or repairing damage costs and takes, and how long a new thing
-- takes to put together.
M.WEAR = { ["wall-wear"] = "wall", ["floor-wear"] = "floor" }
local DAMAGE = { stain = true, ["peeling-paper"] = true, ["wall-wear"] = true, ["floor-wear"] = true }
local SET_WORK = { ["wall-wear"] = { price = 30, seconds = 15 }, ["floor-wear"] = { price = 30, seconds = 15 } }
local function round(x) return math.floor(x + 0.5) end
local function area_of(spec) return spec and spec.width * spec.height or 1 end

function M.isRepair(ref) return DAMAGE[ref] == true end
function M.cleanItemId(id) return "clean:" .. id end

function M.cleanupFor(ref)
  if SET_WORK[ref] then return SET_WORK[ref] end
  local area = area_of(COZY.messes[ref])
  return { price = 5 * math.max(1, round(area * 4)), seconds = round(3 + area * 6) }
end

function M.buildSecondsFor(ref)
  return math.max(2, math.min(8, round(2 + area_of(COZY.props[ref]) * 1.5)))
end

-- PersonalRoom.tsx's edge markers: props out of view to the left and right.
function M.offscreen(placements, left, right)
  local l, r = 0, 0
  for _, p in ipairs(placements) do
    if p.kind == "prop" then
      if p.x < left + 0.3 then l = l + 1 elseif p.x > right - 0.3 then r = r + 1 end
    end
  end
  return l, r
end

-- panToward: the nearest prop out of view on that side, or nil.
function M.panTarget(placements, side, left, right)
  local best
  for _, p in ipairs(placements) do
    if p.kind == "prop" then
      if side == "left" and p.x < left + 0.3 and (not best or p.x > best) then best = p.x end
      if side == "right" and p.x > right - 0.3 and (not best or p.x < best) then best = p.x end
    end
  end
  return best
end

-- PersonalRoom.nudged: a placement moved one keyboard step; a resting thing stays on its surface.
function M.nudged(theme, placements, placement, axis, step)
  theme = theme or COZY
  local out = {}
  for k, v in pairs(placement) do out[k] = v end
  if placement.zone == "top" then
    if axis == "y" or placement.y == nil then return nil end
    local surface = placement.s ~= nil and
      Layout.surfaceFor(theme, placements, placement.on, placement.s, { [placement.id] = true }) or nil
    if not surface then
      for _, s in ipairs(M.surfacesIn(placements, { [placement.id] = true }, theme)) do
        if s.parentId == placement.on and s.y == placement.y then surface = s end
      end
    end
    if not surface then return nil end
    local half = (COZY.props[placement.ref] and COZY.props[placement.ref].width or 0) * (placement.size or 1) * surface.ds / 2
    local x = intoSpan(surface, half, placement.x + step)
    out.x, out.y, out.s = x, surface.y, surface.s
    out.o = tidy(riderOffset(surface, placement.ref, placement.size, x))
    return out
  end
  if placement.zone == "ceiling" then
    if axis ~= "x" then return nil end
    out.x = M.clampX(theme, placement.ref, "ceiling", placement.x + step, placement.size)
    return out
  end
  if axis == "y" then
    if placement.zone ~= "wall" then return nil end
    out.y = M.clampY(placement.ref, (placement.y or 2.3 - M.propHeight(placement.ref) / 2) + step, placement.size, theme)
    return out
  end
  out.x = M.clampX(theme, placement.ref, placement.zone, placement.x + step, placement.size, placement.d)
  return out
end

-- Arrow up/down on a floor thing: one depth step, clamped to the floor's range, x re-clamped at the
-- new depth (MODEL-V2 §2). Size and flip stay.
function M.nudgedDepth(theme, placements, placement, step)
  theme = theme or COZY
  if not placement or placement.zone ~= "floor" then return nil end
  local layout = theme.layout or Layout.LAYOUT
  local out = copyRecord(placement)
  out.d = tidy(math.max(0, math.min(layout.depthMax, (placement.d or Layout.effectiveDepth(theme, placement) or 0) + (step or 0))))
  out.x = M.clampX(theme, placement.ref, "floor", placement.x, placement.size, out.d)
  return out
end

return M
