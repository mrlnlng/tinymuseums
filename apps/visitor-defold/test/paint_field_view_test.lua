local V = require "lua.paint_field_view"

test("field view: default pair is the first two paints with paintings left", function()
  local p = V.default_pair({ 0, 1, 2, 7 }, { [0] = 0, [1] = 3, ["2"] = 5, [7] = 1 })
  eq(p.a, 1); eq(p.b, 2)
  local one = V.default_pair({ 4 }, { [4] = 2 })
  eq(one.a, 4); eq(one.b, 4)
  eq(V.default_pair({ 4 }, { [4] = 0 }).a, nil)
end)

test("field view: taps fill A then B, then replace the older one", function()
  local tubes = { [0] = 1, [1] = 1, [2] = 1, [3] = 1, [9] = 0 }
  local p = { }
  ok(V.pick(p, 0, tubes)); eq(p.a, 0); eq(p.b, nil)
  ok(V.pick(p, 1, tubes)); eq(p.b, 1)
  ok(V.pick(p, 2, tubes)); eq(p.a, 2); eq(p.b, 1)
  ok(V.pick(p, 3, tubes)); eq(p.b, 3); eq(p.a, 2)
  ok(not V.pick(p, 9, tubes)); eq(p.a, 2); eq(p.b, 3)
  local d = V.default_pair({ 0, 1, 2 }, tubes)
  V.pick(d, 2, tubes); eq(d.a, 2); eq(d.b, 1)
end)
