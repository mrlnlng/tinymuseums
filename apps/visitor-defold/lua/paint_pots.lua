-- Lua mirror of packages/core/src/paint/pots.ts (the "uses" model).
-- A pot is only a recipe: { recipe = <reduced+sorted recipe> }; an empty well is nil/false. A bought colour covers
-- PAINTINGS_PER_TUBE paintings; tubes[pid] counts the paintings left. Nothing is used up inside a painting.
local Data = require "lua.paint_pigments"
local Designer = require "lua.paint_designer"

local M = {}

M.PAINTINGS_PER_TUBE = Data.PAINTINGS_PER_TUBE
M.MAX_RECIPE_PIGMENTS = 4
M.MAX_PARTS = 10

local function is_int (v, lo, hi)
  return type(v) == 'number' and v == math.floor(v) and v >= lo and v <= hi
end

local function is_pigment_id (v)
  return Designer.is_pigment_id(v)
end

local function gcd (a, b)
  while b ~= 0 do a, b = b, a % b end
  return a
end

local function err (code) return { error = code } end

function M.valid_recipe (recipe)
  if type(recipe) ~= 'table' then return false end
  local n = #recipe
  if n < 1 or n > M.MAX_RECIPE_PIGMENTS then return false end
  local seen = {}
  for i = 1, n do
    local e = recipe[i]
    if type(e) ~= 'table' or #e ~= 2 then return false end
    if not is_pigment_id(e[1]) or not is_int(e[2], 1, M.MAX_PARTS) then return false end
    if seen[e[1]] then return false end
    seen[e[1]] = true
  end
  return true
end

-- Reduced by GCD and sorted by pigment id. The recipe must be valid.
function M.reduce_recipe (recipe)
  local g = 0
  for i = 1, #recipe do g = gcd(g, recipe[i][2]) end
  local out = {}
  for i = 1, #recipe do
    out[i] = { recipe[i][1], math.floor(recipe[i][2] / g) }
  end
  table.sort(out, function (a, b) return a[1] < b[1] end)
  return out
end

function M.recipe_key (recipe)
  local reduced = M.reduce_recipe(recipe)
  local parts = {}
  for i = 1, #reduced do
    parts[i] = string.format('%d:%d', reduced[i][1], reduced[i][2])
  end
  return table.concat(parts, ',')
end

-- The pot a Mix button makes from a recipe (overwrites the well), or { error = ... }.
function M.mix (recipe)
  if not M.valid_recipe(recipe) then return err('bad_recipe') end
  return { pot = { recipe = M.reduce_recipe(recipe) } }
end

-- Pigment ids in a recipe whose tubes have no paintings left. tubes[id] or tubes[tostring(id)] = paintings left;
-- a pigment missing from a loaded tubes table has none. No tubes table yet (not loaded): nothing is refused.
function M.missing (recipe, tubes)
  local out = {}
  if type(recipe) ~= 'table' or type(tubes) ~= 'table' then return out end
  for _, part in ipairs(recipe) do
    local id = part[1]
    local uses = tubes[id] or tubes[tostring(id)] or 0
    if uses <= 0 then out[#out + 1] = id end
  end
  return out
end

function M.run_case (op, input)
  if op == 'recipeKey' then
    if not M.valid_recipe(input.recipe) then return err('bad_recipe') end
    return { key = M.recipe_key(input.recipe), recipe = M.reduce_recipe(input.recipe) }
  end
  error('unknown op ' .. tostring(op))
end

return M
