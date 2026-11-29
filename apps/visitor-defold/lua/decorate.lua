-- The personal room's pure decorating rules, ported from
-- apps/web/src/features/rooms/decorate/logic.ts, packages/core/src/rooms/sizes.ts and the pure
-- placement helpers in apps/web/src/features/hall/components/PersonalRoom.tsx.
-- Placements are plain tables with the web's field names: id, kind, ref, zone, x, y, flip, on.
local COZY = require "lua.cozy_spec"
local Catalog = require "lua.catalog"
local M = { COZY = COZY }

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
  local wanted = worldY >= WALL_FROM_Y and "wall" or "floor"
  if contains(zones, wanted) then return wanted end
  return zones[1]
end

function M.clampX(theme, ref, zone, x)
  local prop = theme.props[ref]
  local band = theme.zones[zone]
  if not prop or not band then return x end
  local min = band.minX + prop.width / 2
  local max = band.maxX - prop.width / 2
  if min > max then return tidy((band.minX + band.maxX) / 2) end
  return tidy(math.min(max, math.max(min, x)))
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

function M.freeX(theme, ref, zone, placements, preferred)
  local prop = theme.props[ref]
  local start = M.clampX(theme, ref, zone, preferred)
  if not prop or prop.floorCovering then return start end
  local others = {}
  for _, placement in ipairs(placements) do
    if placement.zone == zone then
      local other = theme.props[placement.ref]
      if not (other and other.floorCovering) then
        others[#others + 1] = { x = placement.x, half = (other and other.width or 0) / 2 }
      end
    end
  end
  local function fits(x)
    for _, other in ipairs(others) do
      if math.abs(other.x - x) < other.half + prop.width / 2 + 0.05 then return false end
    end
    return true
  end
  for step = 0, 400 do
    local signs = step == 0 and { 1 } or { 1, -1 }
    for _, sign in ipairs(signs) do
      local x = M.clampX(theme, ref, zone, start + sign * step * 0.1)
      if fits(x) then return x end
    end
  end
  return start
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
    if not placed[ref] and not seen[ref] and not M.isRemovedProceduralFish(ref) then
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
    if startsWith(itemId, "prop:") and Catalog.is_buyable(itemId) and not owned[itemId] then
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
      or placement.on ~= other.on or (placement.flip or false) ~= (other.flip or false) then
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
  duplicate_prop = "That is already out in your room.",
  unknown_game = "That game is not available.",
  unknown_theme = "This room has an unknown theme.",
  unknown_finish = "That wallpaper is not available.",
  invalid_rest = "That has nothing to rest on there.",
}

local MESS_NAMES = {
  cobweb = "Cobweb",
  stain = "Damp stain",
  ["peeling-paper"] = "Peeling paper",
  dust = "Dust",
  ["old-canvases"] = "Old canvases",
  ["old-paint"] = "Old paint tin",
  boards = "Old boards",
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
  painting = "Little painting",
  ["portrait-bunny"] = "Bunny portrait",
  ["portrait-jiji"] = "Jiji portrait",
  ["portrait-otter"] = "Otter portrait",
  ["portrait-wink"] = "Winking portrait",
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
  sketchbooks = "Sketchbooks",
  ["ammonite-display"] = "Ammonite display",
  ["pressed-fern"] = "Pressed fern",
  ["patchwork-mat"] = "Patchwork mat",
  ["gallery-runner"] = "Gallery runner",
  ["moonwake-rug"] = "Moonwake rug",
  ["lily-stitch-rug"] = "Lily stitch rug",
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

function M.propLabel(ref)
  return PROP_NAMES[ref] or (ref:gsub("-", " "))
end

local FINISH_NAMES = {
  ["wallpaper-cream"] = "Cream",
  ["wallpaper-peach-stripes"] = "Peach stripes",
  ["wallpaper-pink-stripes"] = "Pink stripes",
  ["wallpaper-blue-floral"] = "Blue floral",
  ["wallpaper-ornate"] = "Ornate",
  ["baseboard-tall"] = "Panelled",
  ["baseboard-short"] = "Skirting only",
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

local WORTH = {
  cabinet = 3,
  cat = 3,
  shelf = 3,
  mirror = 3,
  window = 3,
  cubby = 3,
  ["round-table"] = 3,
  ["side-table"] = 3,
  chair = 3,
  armchair = 4,
  plant = 3,
  ["gold-frame"] = 3,
}

function M.cozyWorth(ref)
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

function M.surfacesIn(placements, exclude)
  exclude = exclude or {}
  local surfaces = {}
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" and not exclude[placement.id] then
      local prop = COZY.props[placement.ref]
      if prop and prop.surfaces then
        local left = placement.x - prop.width / 2
        local base = M.baseOf(placement)
        for _, surface in ipairs(prop.surfaces) do
          local from = placement.flip and (1 - surface.to) or surface.from
          local to = placement.flip and (1 - surface.from) or surface.to
          local entry = {
            parentId = placement.id,
            y = tidy(base + surface.y * prop.height),
            minX = left + from * prop.width,
            maxX = left + to * prop.width,
          }
          if surface.clearance ~= nil then entry.clearance = surface.clearance end
          surfaces[#surfaces + 1] = entry
        end
      end
    end
  end
  return surfaces
end

local function intoSpan(surface, half, x)
  if surface.maxX - surface.minX <= half * 2 then
    return tidy((surface.minX + surface.maxX) / 2)
  end
  return tidy(math.min(surface.maxX - half, math.max(surface.minX + half, x)))
end

local REST_BELOW = 0.25
local REST_ABOVE = 0.45

function M.restAt(ref, x, y, placements, exclude)
  local prop = COZY.props[ref]
  if not prop or not prop.rests then return nil end
  local best
  for _, surface in ipairs(M.surfacesIn(placements, exclude)) do
    if x >= surface.minX and x <= surface.maxX
      and y >= surface.y - REST_BELOW and y <= surface.y + prop.height + REST_ABOVE
      and not (surface.clearance ~= nil and prop.height > surface.clearance + 1e-9) then
      local distance = math.abs(y - (surface.y + prop.height / 2))
      if not best or distance < best.distance then best = { surface = surface, distance = distance } end
    end
  end
  if not best then return nil end
  return {
    on = best.surface.parentId,
    y = best.surface.y,
    x = intoSpan(best.surface, prop.width / 2, x),
  }
end

function M.restInView(ref, left, right, center, placements)
  local prop = COZY.props[ref]
  if not prop or not prop.rests then return nil end
  local half = prop.width / 2
  local resting = {}
  for _, placement in ipairs(placements) do
    if placement.zone == "top" then resting[#resting + 1] = placement end
  end
  local options = {}
  local order = 0
  for _, surface in ipairs(M.surfacesIn(placements)) do
    local wide = surface.maxX - surface.minX >= prop.width * 0.8
    local clears = surface.clearance == nil or prop.height <= surface.clearance + 1e-9
    if surface.maxX > left and surface.minX < right and clears and wide then
      local others = {}
      for _, other in ipairs(resting) do
        if other.on == surface.parentId and math.abs((other.y or 0) - surface.y) < 0.01 then
          local otherProp = COZY.props[other.ref]
          others[#others + 1] = { x = other.x, half = (otherProp and otherProp.width or 0) / 2 }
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
  return { on = pick.surface.parentId, y = pick.surface.y, x = pick.x }
end

function M.clampY(ref, y)
  local wall = COZY.zones.wall
  local height = M.propHeight(ref)
  local min = wall.minY or 0
  local max = (wall.maxY or (min + height)) - height
  return tidy(math.min(math.max(min, max), math.max(min, y)))
end

function M.ridersOf(id, placements)
  local out = {}
  for _, placement in ipairs(placements) do
    if placement.zone == "top" and placement.on == id then out[#out + 1] = placement end
  end
  return out
end

function M.ridersAfter(before, after, placements)
  local dx = after.x - before.x
  local dy = (before.zone == "wall" and after.zone == "wall") and (M.baseOf(after) - M.baseOf(before)) or 0
  local flipped = (before.flip or false) ~= (after.flip or false)
  local out = {}
  for _, rider in ipairs(M.ridersOf(before.id, placements)) do
    local moved = {}
    for key, value in pairs(rider) do moved[key] = value end
    moved.x = tidy(flipped and (2 * after.x - (rider.x + dx)) or (rider.x + dx))
    moved.y = tidy((rider.y or 0) + dy)
    out[#out + 1] = moved
  end
  return out
end

function M.moveWithRiders(placements, nextPlacement)
  local before
  for _, placement in ipairs(placements) do
    if placement.id == nextPlacement.id then before = placement break end
  end
  if not before then return copy(placements) end
  local moved = {}
  for _, rider in ipairs(M.ridersAfter(before, nextPlacement, placements)) do moved[rider.id] = rider end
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

function M.putAwayWithRiders(placements, id)
  local out = {}
  for _, placement in ipairs(placements) do
    if placement.id ~= id then
      if placement.zone == "top" and placement.on == id then
        local dropped = {}
        for key, value in pairs(placement) do
          if key ~= "y" and key ~= "on" then dropped[key] = value end
        end
        dropped.zone = "floor"
        dropped.x = M.clampX(COZY, placement.ref, "floor", placement.x)
        out[#out + 1] = dropped
      else
        out[#out + 1] = placement
      end
    end
  end
  return out
end

M.FINISH_SLOTS = { "wallpaper", "baseboard" }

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
    if startsWith(itemId, "finish:") and Catalog.is_buyable(itemId) and item.price > 0 and not owned[itemId] then
      out[#out + 1] = itemId:sub(8)
    end
  end
  return out
end

function M.thingsIn(placements)
  local count = 0
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" then count = count + 1 end
  end
  return count
end

M.THING_LIMIT = 40

function M.canPlaceNew(ref, placements)
  for _, placement in ipairs(placements) do
    if placement.kind == "prop" and placement.ref == ref then return false end
  end
  return M.thingsIn(placements) < M.THING_LIMIT
end

-- PersonalRoom.placeNew without the controller or React: where a new thing goes.
function M.placeNew(ref, placements, center, view, id, theme)
  theme = theme or COZY
  local zone = M.zoneFor(theme, ref)
  if not zone or not M.canPlaceNew(ref, placements) then return nil end
  local rest = view and M.restInView(ref, view.left, view.right, center, placements) or nil
  id = id or M.newPlacementId()
  if rest then
    return { id = id, kind = "prop", ref = ref, zone = "top", x = rest.x, y = rest.y, on = rest.on }
  end
  local x = M.freeX(theme, ref, zone, placements, center)
  if zone == "wall" then
    return { id = id, kind = "prop", ref = ref, zone = zone, x = x,
      y = M.clampY(ref, 2.3 - M.propHeight(ref) / 2) }
  end
  return { id = id, kind = "prop", ref = ref, zone = zone, x = x }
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
local SET_WORK = { boards = { price = 40, seconds = 16 }, ["wall-wear"] = { price = 30, seconds = 15 }, ["floor-wear"] = { price = 30, seconds = 15 } }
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
  local out = {}
  for k, v in pairs(placement) do out[k] = v end
  if placement.zone == "top" then
    if axis == "y" or placement.y == nil then return nil end
    local surface
    for _, s in ipairs(M.surfacesIn(placements, { [placement.id] = true })) do
      if s.parentId == placement.on and s.y == placement.y then surface = s end
    end
    if not surface then return nil end
    local half = (COZY.props[placement.ref] and COZY.props[placement.ref].width or 0) / 2
    out.x = round(math.min(surface.maxX - half, math.max(surface.minX + half, placement.x + step)) * 1000) / 1000
    return out
  end
  if axis == "y" then
    if placement.zone ~= "wall" then return nil end
    out.y = M.clampY(placement.ref, (placement.y or 2.3 - M.propHeight(placement.ref) / 2) + step)
    return out
  end
  out.x = M.clampX(theme, placement.ref, placement.zone, placement.x + step)
  return out
end

return M
