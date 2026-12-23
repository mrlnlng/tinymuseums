-- The "Mix a color" dish without any drawing: drops of paint, the Recipe guide and where a new color goes.
local Pots = require "lua.paint_pots"
local Strokes = require "lua.paint_strokes"

local M = {}
M.MAX_DROPS = 9
M.FIRST = { 1, 0, 2, 3, 4 } -- red, yellow, blue, white, black lead the tubes
M.RECIPES = {
  { name = "Orange", drops = { { 1, 1 }, { 0, 1 } } },
  { name = "Green", drops = { { 0, 1 }, { 2, 1 } } },
  { name = "Purple", drops = { { 1, 1 }, { 2, 1 } } },
  { name = "Brown", drops = { { 1, 1 }, { 0, 1 }, { 2, 1 } } },
  { name = "Pink", drops = { { 1, 1 }, { 3, 2 } } },
  { name = "Light blue", drops = { { 2, 1 }, { 3, 1 } } },
  { name = "Grey", drops = { { 3, 2 }, { 4, 1 } } },
}

local function owned(tubes, id)
  return ((tubes or {})[tostring(id)] or (tubes or {})[id] or 0) > 0
end

function M.count(drops, id)
  for _, d in ipairs(drops) do if d[1] == id then return d[2] end end
  return 0
end

-- One more drop. False (and no change) for a tenth drop of a paint or a ninth paint.
function M.add(drops, id)
  for _, d in ipairs(drops) do
    if d[1] == id then
      if d[2] >= M.MAX_DROPS then return false end
      d[2] = d[2] + 1
      return true
    end
  end
  if #drops >= Pots.MAX_RECIPE_PIGMENTS then return false end
  drops[#drops + 1] = { id, 1 }
  return true
end

function M.copy(drops)
  local out = {}
  for i, d in ipairs(drops) do out[i] = { d[1], d[2] } end
  return out
end

-- The paints the member owns, the five primaries first.
function M.tube_ids(tubes)
  local ids, rest, lead = {}, {}, {}
  for _, id in ipairs(M.FIRST) do
    lead[id] = true
    if owned(tubes, id) then ids[#ids + 1] = id end
  end
  for key, uses in pairs(tubes or {}) do
    local id = tonumber(key)
    if id and uses > 0 and not lead[id] then rest[#rest + 1] = id end
  end
  table.sort(rest)
  for _, id in ipairs(rest) do ids[#ids + 1] = id end
  return ids
end

function M.missing(drops, tubes)
  local out = {}
  for _, d in ipairs(drops) do if not owned(tubes, d[1]) then out[#out + 1] = d[1] end end
  return out
end

-- The palette's colors in the order they were added: { { well = 0-based, recipe = }, ... }.
function M.filled(pots)
  local out = {}
  for well = 0, Strokes.WELL_COUNT - 1 do
    local pot = (pots or {})[well + 1]
    if type(pot) == "table" then out[#out + 1] = { well = well, recipe = pot.recipe } end
  end
  return out
end

-- What the palette offers: its colors, then every paint the member owns that is not there on its own yet
-- ({ tube = id, recipe = }), so a tube from the shop can be painted with straight away.
function M.choices(pots, tubes)
  local out, alone = M.filled(pots), {}
  for _, c in ipairs(out) do if #c.recipe == 1 then alone[c.recipe[1][1]] = true end end
  for _, id in ipairs(M.tube_ids(tubes)) do
    if not alone[id] then out[#out + 1] = { tube = id, recipe = { { id, 1 } } } end
  end
  return out
end

-- Where a mix goes: the well that already holds it ("have"), else after the last color, or in the first gap once
-- the last well is taken ("new"), or nil, "full".
function M.place(pots, recipe)
  local key, gap, last = Pots.recipe_key(recipe), nil, -1
  for well = 0, Strokes.WELL_COUNT - 1 do
    local pot = (pots or {})[well + 1]
    if type(pot) ~= "table" then gap = gap or well
    elseif Pots.recipe_key(pot.recipe) == key then return well, "have"
    else last = well end
  end
  if last < Strokes.WELL_COUNT - 1 then return last + 1, "new" end
  if gap then return gap, "new" end
  return nil, "full"
end

return M
