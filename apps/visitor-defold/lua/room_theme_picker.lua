-- The theme chooser and its two-row purchase pages. Prices come from the room's catalog.
local Catalog = require "lua.catalog"
local Decorate = require "lua.decorate"
local Packs = require "lua.room_packs"
local Room = require "lua.room"

local M = {}
local SLOTS = { "wallpaper", "baseboard", "flooring" }
local NAMES = {
  ["wallpaper-coastal"] = "Seafoam wallpaper", ["baseboard-coastal"] = "Driftwood trim",
  ["floor-coastal"] = "Sandy plank floor", ["coastal-armchair"] = "Seaside armchair",
  ["coastal-window"] = "Porthole window", ["coastal-lamp"] = "Sea glass lamp",
  ["coastal-tiered-table"] = "Tiered side table", ["coastal-sand-mat"] = "Shell sand rug",
  ["coastal-hanging-plant"] = "Hanging pothos",
}
local DOOR_NAMES = {
  ["coastal-door"] = "Starfish door", ["reading-door"] = "Reading nook door",
  ["cottage-door"] = "Garden door", ["space-door"] = "Starry door",
}
local COASTAL_FIRST = {
  "coastal-armchair", "coastal-window", "coastal-lamp", "coastal-tiered-table", "coastal-sand-mat", "coastal-hanging-plant",
}

function M.quote(id, items, picked)
  local pack = Packs.PACKS[id]
  local result = { pieces = {}, selected = {}, available = 0, owned = 0, total = 0, remaining = 0, count = 0 }
  if not pack then return result end
  local owned, seen = { ["finish:floor-oak"] = true }, {}
  for _, item in ipairs(items or {}) do owned[item] = true end
  local function add(kind, ref)
    local item = kind .. ":" .. ref
    if seen[item] then return end
    seen[item] = true
    local label = kind == "finish" and Decorate.finishLabel(ref) or Decorate.propLabel(ref)
    local price = Catalog.price_of(item) or 0
    local available = not owned[item] and Catalog.is_buyable(item)
    local selected = available and picked and picked[item]
    local art = (kind == "finish" and "surface-" or "prop-") .. ref
    result.pieces[#result.pieces + 1] = { id = item, ref = ref, texture = kind == "finish" and "editor" or "room",
      art = art, name = NAMES[ref] or label, price = price, owned = owned[item], available = available, selected = selected }
    result.count = result.count + 1
    if owned[item] then result.owned = result.owned + 1 end
    if available then
      result.available = result.available + 1
      result.remaining = result.remaining + price
      if selected then
        result.selected[#result.selected + 1] = item
        result.total = result.total + price
      end
    end
  end
  for _, slot in ipairs(SLOTS) do
    local ref = pack.finishes and pack.finishes[slot]
    if ref then add("finish", ref) end
  end
  if id == "ocean" then
    for _, ref in ipairs(COASTAL_FIRST) do add("prop", ref) end
  end
  for _, entry in ipairs(pack) do add("prop", entry.ref) end
  local paper = pack.finishes and pack.finishes.wallpaper
  local door = paper and Room.door_for(paper)
  -- The current room model uses the wallpaper's matching door as part of that finish.
  if door and DOOR_NAMES[door] then
    table.insert(result.pieces, math.min(5, #result.pieces + 1),
      { id = "door:" .. door, texture = "room", art = door, name = DOOR_NAMES[door],
        included = true, owned = owned["finish:" .. paper] })
  end
  return result
end

function M.page(count, columns, requested)
  local capacity = 2 * columns
  local pages = math.max(1, math.ceil(count / capacity))
  local page = math.max(1, math.min(requested or 1, pages))
  return page, pages, (page - 1) * capacity + 1, math.min(page * capacity, count)
end

return M
