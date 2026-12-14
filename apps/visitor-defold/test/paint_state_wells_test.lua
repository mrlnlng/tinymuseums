local State = require "lua.paint_state"

test("paint_state.wells: the server's keyed object becomes pots[well + 1]; arrays are left alone", function()
  local w = State.wells({ ["0"] = { recipe = { { 0, 1 } } }, ["3"] = { recipe = { { 2, 2 } } } })
  eq(w[1].recipe[1][1], 0)
  eq(w[4].recipe[1][1], 2)
  eq(w[2], nil)
  local a = State.wells({ { recipe = { { 5, 1 } } }, false, { recipe = { { 6, 1 } } } })
  eq(a[1].recipe[1][1], 5)
  eq(a[2], nil)
  eq(a[3].recipe[1][1], 6)
  eq(next(State.wells(nil)), nil)
end)
