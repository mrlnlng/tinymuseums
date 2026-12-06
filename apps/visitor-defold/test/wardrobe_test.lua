-- Vectors from apps/web scene/closet.test.ts, mirror.test.ts and wardrobe.test.ts.
local W = require "lua.wardrobe"
local O = require "lua.outfit"
local N = O.NULL

local function look_eq(a, b)
  for _, k in ipairs({ "kind", "costume", "bow", "top" }) do eq(a[k], b[k], k) end
end

test("wardrobe: the wheels turn any number of steps either way and find each choice again", function()
  for i = 1, #W.OUTFITS do
    local id = W.OUTFITS[i] or nil
    eq(W.choice_at(W.OUTFITS, W.position_of(W.OUTFITS, id)), id)
  end
  eq(W.choice_at(W.OUTFITS, 0), nil)
  eq(W.choice_at(W.OUTFITS, -1), "tutu")
  eq(W.choice_at(W.HEADPIECES, #W.HEADPIECES * 3 + 1), "kiki")
  eq(W.position_of(W.HEADPIECES, "cape"), 0)
end)

test("wardrobe: the mirror runs round all four characters, a swipe moves one", function()
  eq(W.kind_at(0), "bunny"); eq(W.kind_at(-1), "bruce"); eq(W.kind_at(5), "cat")
  eq(W.settle(2, -10, 300), 2); eq(W.settle(2, -80, 300), 3); eq(W.settle(2, 80, 300), 1)
  eq(W.settle(2, -900, 300), 3); eq(W.settle(2, -20, 300, -0.8), 3); eq(W.settle(2, 20, 300, -0.8), 2)
  eq(W.settle(2, 0, 300, 1), 2)
end)

test("wardrobe: the cardigan goes over a dress, the cape and cardigan swap instead of stacking", function()
  local l = W.put_on({}, "kiki")
  l = W.put_on(l, "cardigan-red")
  eq(l.costume, "kiki"); eq(l.top, "cardigan-red")
  l = W.put_on(l, "gold-cape")
  eq(l.costume, "gold-cape"); eq(l.top, nil)
  l = W.put_on(l, "cardigan-red")
  eq(l.costume, nil); eq(l.top, "cardigan-red")
  l = W.toggle(l, "cardigan-red")
  eq(l.top, nil)
  eq(W.is_worn({ costume = "tutu" }, "tutu"), true); eq(W.is_worn({}, nil), false)
  local wish = { costume = "gold-cape", top = "cardigan-red" }
  eq(W.settle_clash(wish, "top").costume, nil)
  eq(W.settle_clash(wish, "costume").top, nil)
end)

test("wardrobe: a change restamps only the places that changed, and unknown pieces read as nothing", function()
  local doc = O.empty()
  local a = W.dress(doc, { kind = "bunny", costume = "kiki", bow = "flower-crown" }, 1000)
  look_eq(W.look_of(a), { kind = "bunny", costume = "kiki", bow = "flower-crown" })
  eq(a.character, doc.character); eq(a.top, doc.top)
  local b = W.dress(a, { kind = "cat", costume = "blue-floral", bow = "flower-crown" }, 1000)
  eq(b.bow, a.bow)
  ok(b.costume.at > a.costume.at)
  eq(b.character.v, "cat")
  local c = W.dress(b, { kind = "cat" }, 5000)
  eq(c.costume.v, N); eq(c.bow.v, N); eq(c.bow.at, 5000)
  c.costume = { v = "cape", at = 1 }
  eq(W.look_of(c).costume, nil)
end)

test("wardrobe: the yellow shirt stacks over the purple scarf, and both are known", function()
  eq(W.layer_of("shirt-yellow"), "top"); eq(W.layer_of("scarf-purple"), "costume")
  local l = W.put_on({}, "scarf-purple")
  eq(l.costume, "scarf-purple"); eq(l.top, nil)
  l = W.put_on(l, "shirt-yellow")
  eq(l.costume, "scarf-purple"); eq(l.top, "shirt-yellow")
  eq(W.is_worn(l, "shirt-yellow"), true); eq(W.is_worn(l, "scarf-purple"), true)
  local look = W.look_of({ character = { v = "bunny", at = 0 }, costume = { v = "scarf-purple", at = 1 },
    bow = { v = "bow-purple", at = 2 }, top = { v = "shirt-yellow", at = 3 } })
  look_eq(look, { kind = "bunny", costume = "scarf-purple", bow = "bow-purple", top = "shirt-yellow" })
  eq(W.position_of(W.OUTFITS, "shirt-yellow") >= 0, true)
  eq(W.position_of(W.OUTFITS, "scarf-purple") >= 0, true)
  eq(W.position_of(W.HEADPIECES, "bow-purple") >= 0, true)
end)

test("wardrobe: the PUT body is the slot route's JSON, with null and big stamps", function()
  local doc = W.dress(O.empty(), { kind = "otter", top = "cardigan-red" }, 1732900000123)
  eq(W.body(doc), '{"version":3,"doc":{"character":{"v":"otter","at":1732900000123},"costume":{"v":null,"at":0},'
    .. '"bow":{"v":null,"at":0},"top":{"v":"cardigan-red","at":1732900000123}}}')
end)
