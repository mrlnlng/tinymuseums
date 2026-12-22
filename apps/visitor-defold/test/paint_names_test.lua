-- The names the "Mix a color" dish and the Recipe guide show.
local Names = require "lua.paint_names"
local Mix = require "lua.paint_mix"

test("every Recipe guide mix is named what the guide says", function()
  local R, Y, B, W, K = 1, 0, 2, 3, 4
  for _, c in ipairs({
    { "Orange", { { R, 1 }, { Y, 1 } } }, { "Green", { { Y, 1 }, { B, 1 } } }, { "Purple", { { R, 1 }, { B, 1 } } },
    { "Brown", { { R, 1 }, { Y, 1 }, { B, 1 } } }, { "Pink", { { R, 1 }, { W, 2 } } },
    { "Light blue", { { B, 1 }, { W, 1 } } }, { "Grey", { { W, 2 }, { K, 1 } } },
  }) do eq(Names.name(Mix.mix_color(c[2])), c[1]) end
end)

test("the plain paints are named after themselves", function()
  for id, want in pairs({ [0] = "Yellow", [1] = "Red", [2] = "Blue", [3] = "White", [4] = "Black" }) do
    eq(Names.name(Mix.mix_color({ { id, 1 } })), want)
    eq(Names.short(id), want)
  end
  eq(Names.short(17), "Gold"); eq(Names.short(9), "Viridian"); eq(Names.short(1000), nil)
end)

test("the recipe line counts drops", function()
  eq(Names.recipe({}, Names.short), "Pick two paints to start")
  eq(Names.recipe({ { 2, 1 } }, Names.short), "1 blue drop")
  eq(Names.recipe({ { 2, 3 } }, Names.short), "3 blue drops")
  eq(Names.recipe({ { 1, 1 }, { 0, 2 } }, Names.short), "1 red + 2 yellow drops")
end)
