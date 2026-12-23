-- lua/paint_dish.lua: drops, the Recipe guide, the tubes shown and where a new color goes.
local Dish = require "lua.paint_dish"
local Pots = require "lua.paint_pots"

test("a tap adds a drop, up to nine of a paint and eight paints", function()
  local drops = {}
  for _ = 1, 9 do ok(Dish.add(drops, 1)) end
  eq(Dish.add(drops, 1), false); eq(Dish.count(drops, 1), 9); eq(Dish.count(drops, 2), 0)
  for id = 2, 8 do ok(Dish.add(drops, id)) end
  eq(#drops, 8); eq(Dish.add(drops, 9), false); eq(#drops, 8)
  ok(Pots.valid_recipe(drops), "the server takes a full dish")
end)

test("tubes: owned ones only, red yellow blue white black first", function()
  local ids = Dish.tube_ids({ ["4"] = 5, ["17"] = 5, [0] = 5, ["1"] = 5, ["9"] = 5, ["2"] = 0, ["1200"] = 5 })
  eq(table.concat(ids, ","), "1,0,4,9,17,1200")
end)

test("the Recipe guide needs only the primaries and says what is missing", function()
  eq(#Dish.RECIPES, 7)
  local all = { ["0"] = 5, ["1"] = 5, ["2"] = 5, ["3"] = 5, ["4"] = 5 }
  for _, r in ipairs(Dish.RECIPES) do ok(Pots.valid_recipe(r.drops)); eq(#Dish.missing(r.drops, all), 0) end
  eq(table.concat(Dish.missing(Dish.RECIPES[4].drops, { ["1"] = 5 }), ","), "0,2")
  local copy = Dish.copy(Dish.RECIPES[1].drops)
  Dish.add(copy, 1); eq(Dish.RECIPES[1].drops[1][2], 1, "trying a recipe never changes the guide")
end)

test("a new color goes after the last one, one you have is only picked, a full palette says so", function()
  local pots = { { recipe = { { 0, 1 } } }, false, { recipe = { { 0, 1 }, { 1, 1 } } } }
  local well, how = Dish.place(pots, { { 2, 1 } }); eq(well, 3); eq(how, "new")
  well, how = Dish.place(pots, { { 1, 3 }, { 0, 3 } }); eq(well, 2); eq(how, "have")
  eq(#Dish.filled(pots), 2); eq(Dish.filled(pots)[2].well, 2)
  well, how = Dish.place({}, { { 2, 1 } }); eq(well, 0); eq(how, "new")
  local full = {}
  for i = 1, 120 do full[i] = { recipe = { { 1000 + i, 1 } } } end
  well, how = Dish.place(full, { { 2, 1 } }); eq(well, nil); eq(how, "full")
  full[7] = false
  well, how = Dish.place(full, { { 2, 1 } }); eq(well, 6); eq(how, "new")
end)

test("paint dish: a bought tube is offered beside the mixed colors until it has a well of its own", function()
  local pots = { [1] = { recipe = { { 1, 3 } } }, [3] = { recipe = { { 0, 1 }, { 2, 1 } } } }
  local list = Dish.choices(pots, { ["0"] = 1, ["1"] = 1, ["18"] = 1, ["2"] = 0 })
  eq(#list, 4)
  eq(list[1].well, 0); eq(list[2].well, 2)
  eq(list[3].tube, 0); eq(list[4].tube, 18); eq(list[4].well, nil)
  eq(#Dish.choices(nil, nil), 0)
end)
