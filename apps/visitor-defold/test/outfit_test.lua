-- Vectors from packages/core/src/slots/outfit.test.ts.
local O = require "lua.outfit"
local N = O.NULL

local function same(a, b)
  if type(a) ~= "table" or type(b) ~= "table" or a == N or b == N then return a == b end
  for k, v in pairs(a) do if not same(v, b[k]) then return false end end
  for k in pairs(b) do if a[k] == nil then return false end end
  return true
end

test("outfit: latest keeps the later choice and breaks equal stamps the same way on every device", function()
  local a, b = { v = "cat", at = 10 }, { v = "bunny", at = 12 }
  eq(O.latest(a, b), b); eq(O.latest(b, a), b)
  local ta, tb = { v = "cat", at = 10 }, { v = "bunny", at = 10 }
  ok(same(O.latest(ta, tb), O.latest(tb, ta)))
end)

test("outfit: restamp always moves forward, even when the clock is behind the stored choice", function()
  local future = { v = "cat", at = 2e12 }
  ok(O.restamp(future, "bunny", 1e12).at > future.at)
end)

test("outfit: parse accepts unknown clothing ids and validates each register", function()
  local function valid()
    return { character = { v = "cat", at = 1 }, costume = { v = "a-new-costume", at = 2 }, bow = { v = N, at = 0 }, top = { v = N, at = 0 }, shoes = { v = N, at = 0 } }
  end
  ok(O.parse(valid()))
  local d = valid(); d.character = { v = "dog", at = 1 }; eq(O.parse(d), nil)
  d = valid(); d.character = { v = "cat", at = -1 }; eq(O.parse(d), nil)
  d = valid(); d.costume = { v = "Bad Id", at = 2 }; eq(O.parse(d), nil)
  d = valid(); d.bow = { v = "Bad Bow", at = 2 }; eq(O.parse(d), nil)
  d = valid(); d.bow = { v = N, at = -1 }; eq(O.parse(d), nil)
  d = valid(); d.top = { v = "Bad Top", at = 2 }; eq(O.parse(d), nil)
  d = valid(); d.shoes = { v = "Bad Shoes", at = 2 }; eq(O.parse(d), nil)
  d = valid(); d.extra = 1; eq(O.parse(d), nil)
  d = valid(); d.top = nil; eq(O.parse(d), nil)
  d = valid(); d.character = { v = "cat", at = 1, extra = 1 }; eq(O.parse(d), nil)
end)

test("outfit: merging two devices keeps each field's own latest choice", function()
  local phone = { character = { v = "cat", at = 20 }, costume = { v = N, at = 5 }, bow = { v = "kiki", at = 40 }, top = { v = "cardigan-red", at = 50 }, shoes = { v = "cowboy-boots", at = 70 } }
  local laptop = { character = { v = "bunny", at = 10 }, costume = { v = "kiki", at = 30 }, bow = { v = N, at = 10 }, top = { v = N, at = 60 }, shoes = { v = N, at = 0 } }
  ok(same(O.merge(phone, laptop), { character = { v = "cat", at = 20 }, costume = { v = "kiki", at = 30 }, bow = { v = "kiki", at = 40 }, top = { v = N, at = 60 }, shoes = { v = "cowboy-boots", at = 70 } }))
end)

test("outfit: version one outfits retain both Kiki pieces when upgraded", function()
  ok(same(O.upgrade(1, { character = { v = "cat", at = 2 }, costume = { v = "kiki", at = 7 } }),
    { character = { v = "cat", at = 2 }, costume = { v = "kiki", at = 7 }, bow = { v = "kiki", at = 7 }, top = { v = N, at = 0 }, shoes = { v = N, at = 0 } }))
  ok(same(O.upgrade(1, { character = { v = "bunny", at = 2 }, costume = { v = N, at = 7 } }),
    { character = { v = "bunny", at = 2 }, costume = { v = N, at = 7 }, bow = { v = N, at = 7 }, top = { v = N, at = 0 }, shoes = { v = N, at = 0 } }))
  eq(O.upgrade(1, { character = { v = "dog", at = 2 }, costume = { v = N, at = 7 } }), nil)
end)

test("outfit: version two outfits move a worn cardigan onto the top layer over no dress", function()
  ok(same(O.upgrade(2, { character = { v = "otter", at = 2 }, costume = { v = "cardigan-red", at = 9 }, bow = { v = "kiki", at = 4 } }),
    { character = { v = "otter", at = 2 }, costume = { v = N, at = 9 }, bow = { v = "kiki", at = 4 }, top = { v = "cardigan-red", at = 9 }, shoes = { v = N, at = 0 } }))
  eq(O.upgrade(2, { character = { v = "cat", at = 1 }, costume = { v = "cardigan-navy-blue", at = 3 }, bow = { v = N, at = 0 } }).top.v, "cardigan-navy-blue")
  ok(same(O.upgrade(2, { character = { v = "cat", at = 1 }, costume = { v = "blue-floral", at = 3 }, bow = { v = N, at = 0 } }),
    { character = { v = "cat", at = 1 }, costume = { v = "blue-floral", at = 3 }, bow = { v = N, at = 0 }, top = { v = N, at = 0 }, shoes = { v = N, at = 0 } }))
  eq(O.upgrade(2, { character = { v = "cat", at = 1 }, costume = { v = N, at = 3 } }), nil)
  eq(O.upgrade(5, O.empty()), nil)
end)

test("outfit: version three outfits keep everything worn and have bare feet", function()
  local old = { character = { v = "cat", at = 1 }, costume = { v = "tutu", at = 3 }, bow = { v = "kiki", at = 4 }, top = { v = "cardigan-red", at = 5 } }
  local new = O.upgrade(3, old)
  eq(new.costume.v, "tutu"); eq(new.bow.v, "kiki"); eq(new.top.v, "cardigan-red"); eq(new.shoes.v, N); eq(new.shoes.at, 0)
  old.extra = 1; eq(O.upgrade(3, old), nil)
end)

test("outfit: a shirt is a top layer like a cardigan, a scarf is not", function()
  ok(O.is_top("shirt-yellow")); ok(O.is_top("cardigan-red")); ok(O.is_top("sweater-carrot")); ok(O.is_top("sweater-bear"))
  ok(not O.is_top("scarf-purple")); ok(not O.is_top("bow-purple")); ok(not O.is_top(nil))
end)

test("outfit: what the rig wears", function()
  local c, dress, bow, top, shoes = O.worn({ character = { v = "otter", at = 4 }, costume = { v = "blue-floral", at = 6 }, bow = { v = N, at = 0 }, top = { v = "cardigan-red", at = 7 }, shoes = { v = "cowboy-boots", at = 8 } })
  eq(c, "otter"); eq(dress, "blue-floral"); eq(bow, nil); eq(top, "cardigan-red"); eq(shoes, "cowboy-boots")
end)
