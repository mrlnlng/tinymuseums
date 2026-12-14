-- Checks lua/paint_pots.lua against the recipeKey golden cases generated from
-- packages/core/src/paint/fixtures/pot-golden.json.
local P = require "lua.paint_pots"
local CASES = dofile("test/paint_pot_golden.lua")

local function same (a, b)
  if a == b then return true end
  if type(a) ~= 'table' or type(b) ~= 'table' then return false end
  for k, v in pairs(a) do if not same(v, b[k]) then return false end end
  for k in pairs(b) do if a[k] == nil then return false end end
  return true
end

local function repr (v)
  if type(v) ~= 'table' then return tostring(v) end
  local n, is_array = #v, true
  for k in pairs(v) do
    if type(k) ~= 'number' or k < 1 or k > n or k ~= math.floor(k) then
      is_array = false
      break
    end
  end
  local parts = {}
  if is_array then
    for i = 1, n do parts[i] = repr(v[i]) end
  else
    for k, x in pairs(v) do parts[#parts + 1] = tostring(k) .. ' = ' .. repr(x) end
    table.sort(parts)
  end
  return '{ ' .. table.concat(parts, ', ') .. ' }'
end

test('pot golden has every case', function()
  eq(#CASES, 20)
end)

for i, case in ipairs(CASES) do
  test(('pot golden %d %s'):format(i, case.op), function()
    local got = P.run_case(case.op, case.input)
    if not same(got, case.expect) then
      error(('case %d %s: expected %s, got %s'):format(i, case.op, repr(case.expect), repr(got)), 2)
    end
  end)
end

test('mix makes a recipe-only pot (reduced, sorted, no amount)', function()
  local res = P.mix({ { 2, 4 }, { 0, 2 } })
  eq(#res.pot.recipe, 2)
  eq(res.pot.recipe[1][1], 0); eq(res.pot.recipe[1][2], 1)
  eq(res.pot.recipe[2][1], 2); eq(res.pot.recipe[2][2], 2)
  eq(res.pot.cu, nil)
  eq(P.mix({}).error, 'bad_recipe')
  eq(P.PAINTINGS_PER_TUBE, 5)
end)

test('missing lists the pigments with no paintings left', function()
  local m = P.missing({ { 0, 1 }, { 3, 2 }, { 5, 1 } }, { [0] = 5, ['3'] = 0 })
  eq(#m, 2); eq(m[1], 3); eq(m[2], 5)
  eq(#P.missing({ { 0, 1 } }, { ['0'] = 1 }), 0)
end)
