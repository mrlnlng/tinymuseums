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

test("owned: the wallet's answer, and a malformed one refused", function()
  local s = O.from_wallet({ balance = 12, items = { "bow:kiki" }, bait = {}, today = {} })
  ok(s.is_member); eq(s.balance, 12); ok(O.owns(s, "bow:kiki"))
  eq(O.from_wallet({ balance = "12", items = {} }), nil)
  eq(O.from_wallet({ balance = 1, items = { 3 } }), nil)
  eq(O.from_wallet(nil), nil)
end)
