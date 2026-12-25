-- Vectors from apps/web scene/wardrobe.test.ts (ownedLook, shouldRewriteOutfit) and economy ownership.ts.
local O = require "lua.owned"
local Wardrobe = require "lua.wardrobe"

local function look_eq(a, b)
  for _, k in ipairs({ "kind", "costume", "bow", "top" }) do eq(a[k], b[k], k) end
end

test("owned: every piece the atelier shows has its catalog price", function()
  for _, id in ipairs(Wardrobe.OUTFITS) do if id then ok(O.price_of(O.item_id("costume", id)), id) end end
  for _, id in ipairs(Wardrobe.HEADPIECES) do if id then ok(O.price_of(O.item_id("bow", id)), id) end end
  eq(O.price_of("costume:gold-cape"), 180); eq(O.price_of("character:bruce"), 250); eq(O.price_of("character:cat"), nil)
end)

test("owned: a guest keeps the free characters only, so leaving takes the rest off", function()
  local look = { kind = "otter", costume = "kiki", bow = "blue-cap", top = "cardigan-red" }
  ok(O.ready(O.GUEST))
  look_eq(O.owned_look(look, O.GUEST), { kind = "bunny" })
  look_eq(O.owned_look({ kind = "cat", costume = "tutu" }, O.GUEST), { kind = "cat" })
  ok(O.changed(look, O.owned_look(look, O.GUEST)))
  ok(not O.changed({ kind = "cat" }, O.owned_look({ kind = "cat" }, O.GUEST)))
end)

test("owned: a member keeps what the wallet lists; before it arrives nothing comes off", function()
  local s = { is_member = true, balance = 40, items = { "costume:kiki", "character:bruce", "costume:cardigan-red" } }
  local look = { kind = "bruce", costume = "kiki", bow = "kiki", top = "cardigan-red" }
  look_eq(O.owned_look(look, s), { kind = "bruce", costume = "kiki", top = "cardigan-red" })
  local waiting = { is_member = true, items = {} }
  ok(not O.ready(waiting)); ok(not O.ready(nil))
  look_eq(O.owned_look(look, waiting), look)
end)

test("owned: the price tag shows under an unkept piece only", function()
  local s = { is_member = true, balance = 0, items = { "bow:kiki" } }
  eq(O.price_tag(s, "bow", "kiki"), nil); eq(O.price_tag(s, "bow", "blue-cap"), 60)
  eq(O.price_tag(s, "costume", nil), nil); eq(O.price_tag(O.GUEST, "costume", "tutu"), 120)
end)


local TryOn = require "lua.owned"

test("trying on: only what is owned is saved, and an unpaid thing leaves what was worn before in its place", function()
  local w = { is_member = true, balance = 5, items = { "costume:tutu", "bow:kiki", "costume:cardigan-red", "costume:gold-sequin" } }
  local saved = { kind = "cat", costume = "tutu", bow = "kiki", top = "cardigan-red" }
  local function keep(look) return TryOn.keep(look, saved, w) end
  local k = keep({ kind = "otter", costume = "tutu", bow = "lure-hat", top = "cardigan-red", shoes = "cowboy-boots" })
  eq(k.kind, "cat"); eq(k.bow, "kiki"); eq(k.costume, "tutu"); eq(k.top, "cardigan-red"); eq(k.shoes, nil)
  -- owned things put on and taken off are saved
  k = keep({ kind = "bunny", costume = "gold-sequin" })
  eq(k.kind, "bunny"); eq(k.costume, "gold-sequin"); eq(k.bow, nil); eq(k.top, nil)
  -- the unpaid cape pushed the cardigan off: both the dress and the cardigan come back
  k = keep({ kind = "cat", costume = "gold-cape", bow = "kiki" })
  eq(k.costume, "tutu"); eq(k.top, "cardigan-red")
  -- a guest owns nothing, and an old outfit saved with unpaid things does not bring them back
  k = TryOn.keep({ kind = "otter", bow = "lure-hat" }, { kind = "cheese", costume = "tutu", bow = "fish-cap" }, TryOn.GUEST)
  eq(k.kind, "bunny"); eq(k.costume, nil); eq(k.bow, nil)
end)

test("trying on: a change saved elsewhere goes on without taking off the rest of what is tried on", function()
  local look = { kind = "otter", costume = "gold-sequin", bow = "lure-hat" }
  local l = TryOn.follow(look, { kind = "bunny" }, { kind = "bunny" })
  ok(not TryOn.changed(l, look))
  l = TryOn.follow(look, { kind = "bunny" }, { kind = "bunny", bow = "kiki" })
  eq(l.kind, "otter"); eq(l.costume, "gold-sequin"); eq(l.bow, "kiki")
  l = TryOn.follow({ kind = "cat", costume = "gold-cape" }, { kind = "cat" }, { kind = "cat", top = "cardigan-red" })
  eq(l.top, "cardigan-red"); eq(l.costume, nil)
end)
