-- lua/guest_items.lua: a guest's worn-before list, and that it only ever feeds the guest backpack.
local G = require "lua.guest_items"
local B = require "lua.backpack"
local Owned = require "lua.owned"

test("guest items: parse drops junk and repeats, keeps first-seen order", function()
  local l = G.parse("costume:tutu, bow:kiki,costume:tutu,,BAD,x:Y,costume:cardigan-red")
  eq(#l, 3); eq(l[1], "costume:tutu"); eq(l[2], "bow:kiki"); eq(l[3], "costume:cardigan-red")
  eq(#G.parse(nil), 0); eq(#G.parse(42), 0); eq(#G.parse(""), 0)
end)

test("guest items: worn ids and add dedupe across looks", function()
  local ids = G.worn_ids({ kind = "bunny", costume = "tutu", top = "cardigan-red", bow = "kiki" })
  eq(#ids, 3)
  local l = G.add({}, ids)
  l = G.add(l, G.worn_ids({ costume = "tutu" }))
  eq(#l, 3)
  eq(G.encode(G.parse(G.encode(l))), G.encode(l)) -- round trip
end)

test("guest items: an old worn costume stays in the guest backpack once the look changes", function()
  local guest = { is_member = false, items = {} }
  local kept = G.set(G.add({}, G.worn_ids({ costume = "tutu", bow = "kiki" })))
  local now = B.model(guest, "outfits", { kind = "bunny", bow = "kiki", collected = kept })
  local refs = {}
  for _, it in ipairs(now.outfits) do refs[it.ref] = (refs[it.ref] or 0) + 1 end
  eq(refs.tutu, 1); eq(refs.kiki, 1) -- tutu is no longer worn, not listed twice
end)

test("guest items: a member's backpack never reads the guest list", function()
  local member = { is_member = true, balance = 100, items = {} }
  local kept = G.set({ "costume:tutu", "bow:kiki" })
  local m = B.model(member, "outfits", { kind = "bunny", collected = kept })
  eq(#m.outfits, 0)
  eq(Owned.owns(member, "costume:tutu"), false) -- and it is no purchase
end)
