-- Generated from packages/core/src/paint/fixtures/pot-golden.json by a one-off node command.
-- Only the recipeKey cases are kept (the uses model has no quantities). Do not edit by hand.
return {
  { op = "recipeKey", input = { recipe = { { 2, 2 }, { 0, 1 } } }, expect = { key = "0:1,2:2", recipe = { { 0, 1 }, { 2, 2 } } } },
  { op = "recipeKey", input = { recipe = { { 2, 4 }, { 0, 2 } } }, expect = { key = "0:1,2:2", recipe = { { 0, 1 }, { 2, 2 } } } },
  { op = "recipeKey", input = { recipe = { { 0, 2 }, { 2, 4 } } }, expect = { key = "0:1,2:2", recipe = { { 0, 1 }, { 2, 2 } } } },
  { op = "recipeKey", input = { recipe = { { 0, 1 }, { 2, 2 } } }, expect = { key = "0:1,2:2", recipe = { { 0, 1 }, { 2, 2 } } } },
  { op = "recipeKey", input = { recipe = { { 1, 3 }, { 0, 6 }, { 2, 9 } } }, expect = { key = "0:2,1:1,2:3", recipe = { { 0, 2 }, { 1, 1 }, { 2, 3 } } } },
  { op = "recipeKey", input = { recipe = { { 5, 10 } } }, expect = { key = "5:1", recipe = { { 5, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 5, 1 } } }, expect = { key = "5:1", recipe = { { 5, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 0, 6 }, { 1, 4 } } }, expect = { key = "0:3,1:2", recipe = { { 0, 3 }, { 1, 2 } } } },
  { op = "recipeKey", input = { recipe = { { 3, 7 }, { 4, 7 } } }, expect = { key = "3:1,4:1", recipe = { { 3, 1 }, { 4, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 0, 0 } } }, expect = { error = "bad_recipe" } },
  { op = "recipeKey", input = { recipe = { { 0, 1 }, { 0, 1 } } }, expect = { error = "bad_recipe" } },
  { op = "recipeKey", input = { recipe = { { 10, 9 } } }, expect = { key = "10:1", recipe = { { 10, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 0, 1 }, { 10, 6 } } }, expect = { key = "0:1,10:6", recipe = { { 0, 1 }, { 10, 6 } } } },
  { op = "recipeKey", input = { recipe = { { 10, 5 } } }, expect = { key = "10:1", recipe = { { 10, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 10, 1 }, { 6, 2 } } }, expect = { key = "6:2,10:1", recipe = { { 6, 2 }, { 10, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 11, 1 } } }, expect = { key = "11:1", recipe = { { 11, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 2, 3 }, { 8, 10 } } }, expect = { key = "2:3,8:10", recipe = { { 2, 3 }, { 8, 10 } } } },
  { op = "recipeKey", input = { recipe = { { 1, 7 } } }, expect = { key = "1:1", recipe = { { 1, 1 } } } },
  { op = "recipeKey", input = { recipe = { { 4, 5 }, { 0, 6 } } }, expect = { key = "0:6,4:5", recipe = { { 0, 6 }, { 4, 5 } } } },
  { op = "recipeKey", input = { recipe = { { 14, 3 } } }, expect = { key = "14:1", recipe = { { 14, 1 } } } },
}
