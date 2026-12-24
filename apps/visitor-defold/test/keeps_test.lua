-- Vectors from apps/web scene/keep-stamps.test.ts, and the column beside the visitor (AtelierKeeps follow).
local K = require "lua.keeps"
local O = require "lua.owned"

local function member(balance, items) return { is_member = true, balance = balance, items = items or {} } end

test("keeps: nothing to keep while the wallet loads, or when everything worn is kept or free", function()
  eq(#K.stamps({ kind = "otter", costume = "kiki" }, nil), 0)
  eq(#K.stamps({ kind = "otter" }, { is_member = true, items = {} }), 0)
  eq(#K.stamps({ kind = "bunny" }, member(0)), 0)
  eq(#K.stamps({ kind = "otter", costume = "kiki" }, member(0, { "character:otter", "costume:kiki" })), 0)
end)

test("keeps: one entry per unowned thing", function()
  local s = K.stamps({ kind = "otter", costume = "kiki", bow = "flower-crown" }, member(0))
  eq(#s, 3); eq(s[1].item_id, "character:otter"); eq(s[2].part, "costume"); eq(s[3].id, "flower-crown")
  eq(K.stamps({ kind = "cat", top = "cardigan-red" }, member(0))[1].item_id, "costume:cardigan-red")
end)

test("keeps: the rig's drawn box stands on the feet, taller than the character (rig.ts spriteScale)", function()
  local b = K.drawn_box("bunny", 200, 700, 100)
  near(b.h, 100 * 2214 / 1914, 1e-9); near(b.y + b.h * (2162 - 48) / 2214, 700, 1e-9); near(b.x + b.w / 2, 200, 1e-9)
end)

test("keeps: an easing curve", function()
  near(K.bezier(0.42, 0, 0.58, 1)(0.5), 0.5, 1e-6); near(K.bezier(0, 0, 1, 1)(0.3), 0.3, 1e-6)
end)
