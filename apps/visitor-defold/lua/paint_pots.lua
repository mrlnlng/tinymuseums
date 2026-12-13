-- Lua mirror of packages/core/src/paint/pots.ts (pigment catalogue data from pigments.ts).
-- Integer-only pot maths, checked against fixtures/pot-golden.json.
--
-- Recipe = { {pigment_id, parts}, ... } (1-4 distinct pigments, parts 1-10). A pot is
-- { recipe = <reduced+sorted recipe>, cu = <centi-units> }; an empty well is nil.
-- Error results are tables: { error = 'code' } with the same codes as the TS module:
-- bad_recipe, bad_units, bad_amount, well_busy, cap, empty, no_paint.
local M = {}

M.CU_PER_UNIT = 100
M.POT_CAP_CU = 500 * M.CU_PER_UNIT
M.MAX_MIX_UNITS = 200
M.MAX_RECIPE_PIGMENTS = 4
M.MAX_PARTS = 10

-- Indexed by pigment id + 1 (ids are stable row order in pigments.ts).
local PIGMENTS = {
  { price = 10, tube_units = 100 }, -- 0  Lemon Yellow
  { price = 10, tube_units = 100 }, -- 1  Warm Red
  { price = 10, tube_units = 100 }, -- 2  Sky Blue
  { price = 10, tube_units = 100 }, -- 3  Titanium White
  { price = 10, tube_units = 100 }, -- 4  Lamp Black
  { price = 10, tube_units = 100 }, -- 5  Yellow Ochre
  { price = 10, tube_units = 100 }, -- 6  Burnt Umber
  { price = 25, tube_units = 100 }, -- 7  Ultramarine
  { price = 25, tube_units = 100 }, -- 8  Rose Madder
  { price = 25, tube_units = 100 }, -- 9  Viridian
  { price = 25, tube_units = 100 }, -- 10 Cerulean
  { price = 25, tube_units = 100 }, -- 11 Cadmium Orange
  { price = 25, tube_units = 100 }, -- 12 Dioxazine Violet
  { price = 60, tube_units = 50 },  -- 13 Lapis Lazuli
  { price = 60, tube_units = 50 },  -- 14 Vermilion
  { price = 60, tube_units = 50 },  -- 15 Tyrian Purple
  { price = 60, tube_units = 50 },  -- 16 Malachite
}

local function is_int (v, lo, hi)
  return type(v) == 'number' and v == math.floor(v) and v >= lo and v <= hi
end

local function is_pigment_id (v)
  return is_int(v, 0, #PIGMENTS - 1)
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

-- Largest-remainder split of units*100 cu over the recipe, in the order given.
function M.mix_split (recipe, units)
  local total = units * M.CU_PER_UNIT
  local p = 0
  for i = 1, #recipe do p = p + recipe[i][2] end
  local split, order = {}, {}
  local sum = 0
  for i = 1, #recipe do
    local parts = recipe[i][2]
    split[i] = math.floor((total * parts) / p)
    sum = sum + split[i]
    order[i] = { index = i, rem = (total * parts) % p, id = recipe[i][1] }
  end
  local left = total - sum
  table.sort(order, function (a, b)
    if a.rem ~= b.rem then return a.rem > b.rem end
    return a.id < b.id
  end)
  for i = 1, #order do
    if left == 0 then break end
    split[order[i].index] = split[order[i].index] + 1
    left = left - 1
  end
  return split
end

function M.stamps_per_cu_e6 (recipe)
  local sum, parts = 0, 0
  for i = 1, #recipe do
    local id, p = recipe[i][1], recipe[i][2]
    local pig = PIGMENTS[id + 1]
    -- stamps per 10000 cu; 10000 divides every tube size (10000 or 5000 cu).
    local tube_cu = pig.tube_units * M.CU_PER_UNIT
    sum = sum + p * pig.price * math.floor(10000 / tube_cu)
    parts = parts + p
  end
  return math.floor((100 * sum) / parts)
end

function M.top_up (pot, recipe, units)
  if not M.valid_recipe(recipe) then return err('bad_recipe') end
  if not is_int(units, 1, M.MAX_MIX_UNITS) then return err('bad_units') end
  local key = M.reduce_recipe(recipe)
  if pot and M.recipe_key(pot.recipe) ~= M.recipe_key(key) then return err('well_busy') end
  local cu = (pot and pot.cu or 0) + units * M.CU_PER_UNIT
  if cu > M.POT_CAP_CU then return err('cap') end
  return { pot = { recipe = key, cu = cu }, split = M.mix_split(recipe, units) }
end

function M.draw (pot, cu)
  if not is_int(cu, 1, M.POT_CAP_CU) then return err('bad_amount') end
  if not pot or pot.cu == 0 then return err('empty') end
  if cu > pot.cu then return err('no_paint') end
  return { pot = { recipe = pot.recipe, cu = pot.cu - cu } }
end

-- Undo puts a stroke's cu back; the pot keeps its recipe.
function M.refund (pot, cu)
  if not is_int(cu, 1, M.POT_CAP_CU) then return err('bad_amount') end
  if not pot then return err('empty') end
  if pot.cu + cu > M.POT_CAP_CU then return err('cap') end
  return { pot = { recipe = pot.recipe, cu = pot.cu + cu } }
end

function M.run_case (op, input)
  if op == 'mixSplit' then
    if not M.valid_recipe(input.recipe) then return err('bad_recipe') end
    if not is_int(input.units, 1, M.MAX_MIX_UNITS) then return err('bad_units') end
    return { split = M.mix_split(input.recipe, input.units) }
  elseif op == 'recipeKey' then
    if not M.valid_recipe(input.recipe) then return err('bad_recipe') end
    return { key = M.recipe_key(input.recipe), recipe = M.reduce_recipe(input.recipe) }
  elseif op == 'topUp' then
    return M.top_up(input.pot, input.recipe, input.units)
  elseif op == 'draw' then
    return M.draw(input.pot, input.cu)
  elseif op == 'refund' then
    return M.refund(input.pot, input.cu)
  elseif op == 'stampsPerCu' then
    if not M.valid_recipe(input.recipe) then return err('bad_recipe') end
    return { e6 = M.stamps_per_cu_e6(input.recipe) }
  end
  error('unknown op ' .. tostring(op))
end

return M
