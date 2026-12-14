local F = require "lua.paint_field"
local Pots = require "lua.paint_pots"

test("every cell of the field is a recipe the server accepts", function()
  for _, pair in ipairs({ { 0, 2 }, { 0, 1 }, { 1, 2 }, { 5, 6 } }) do
    for col = 1, F.COLS do
      for row = 1, #F.ROWS do
        local r = F.recipe(pair[1], pair[2], col, row)
        ok(r ~= nil and Pots.valid_recipe(r), "cell " .. pair[1] .. "/" .. pair[2] .. " " .. col .. "," .. row)
      end
    end
  end
end)

test("the plain row runs from all A to all B", function()
  local left = F.recipe(0, 2, 1, F.PLAIN_ROW)
  eq(#left, 1); eq(left[1][1], 0)
  local right = F.recipe(0, 2, F.COLS, F.PLAIN_ROW)
  eq(#right, 1); eq(right[1][1], 2)
  local mid = F.recipe(0, 2, 5, F.PLAIN_ROW)
  eq(#mid, 2); eq(mid[1][2], 1); eq(mid[2][2], 1)
end)

test("lighter rows add white, darker rows add black", function()
  local function has(r, id) for _, e in ipairs(r) do if e[1] == id then return true end end return false end
  ok(has(F.recipe(0, 2, 5, 1), F.WHITE)); ok(has(F.recipe(0, 2, 5, 7), F.BLACK))
  ok(not has(F.recipe(0, 2, 5, F.PLAIN_ROW), F.WHITE))
end)

test("lighter is lighter and darker is darker", function()
  local function lum(c) return math.floor(c / 65536) * 3 + math.floor(c / 256) % 256 * 6 + c % 256 end
  local plain = lum(F.color(0, 2, 5, F.PLAIN_ROW))
  ok(lum(F.color(0, 2, 5, 1)) > lum(F.color(0, 2, 5, 3)) and lum(F.color(0, 2, 5, 3)) > plain)
  ok(lum(F.color(0, 2, 5, 7)) < lum(F.color(0, 2, 5, 5)) and lum(F.color(0, 2, 5, 5)) < plain)
end)

test("a cell is only makeable when every paint in it has paintings left", function()
  local tubes = { [0] = 5, [2] = 5 }
  ok(F.makeable(0, 2, 5, F.PLAIN_ROW, tubes))
  ok(not F.makeable(0, 2, 5, 1, tubes), "needs white")
  tubes[3] = 1
  ok(F.makeable(0, 2, 5, 1, tubes))
end)

test("choosing white as paint A doesn't break the cells", function()
  for col = 1, F.COLS do for row = 1, #F.ROWS do
    local r = F.recipe(3, 2, col, row)
    ok(r == nil or Pots.valid_recipe(r))
  end end
end)
