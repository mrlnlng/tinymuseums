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

test("keeps: one stamp per unkept thing, each with its own price", function()
  local s = K.stamps({ kind = "otter", costume = "kiki", bow = "flower-crown" }, member(10000))
  eq(#s, 3); eq(s[1].part, "character"); eq(s[2].part, "costume"); eq(s[3].part, "bow")
  for _, st in ipairs(s) do eq(st.state, "ready"); eq(st.progress, 1); eq(st.price, O.price_of(st.item_id)) end
  local top = K.stamps({ kind = "cat", top = "cardigan-red" }, member(0))
  eq(top[1].item_id, "costume:cardigan-red")
end)

test("keeps: short of stamps shows how far along the purse is; guests see a lock", function()
  local short = K.stamps({ kind = "otter" }, member(125))[1]
  eq(short.state, "short"); eq(short.progress, 0.5)
  eq(K.stamps({ kind = "otter" }, O.GUEST)[1].state, "locked")
  near(K.ring(short, 0.5), 0.75); eq(K.shown(200, { price = 120 }, 0.5), 140); eq(K.shown(200, nil, 0.5), 200)
end)

test("keeps: the column stands right of the visitor, or left when the screen is too narrow", function()
  local s = { { price = 120 } }
  local x, y, w = K.column({ x = 100, y = 500, w = 120, h = 200 }, s, 390)
  eq(x, 224); eq(y, 530); eq(w, 52)
  x = K.column({ x = 250, y = 500, w = 120, h = 200 }, s, 390)
  eq(x, 250 - 52 - 4)
  eq(select(2, K.column({ x = 0, y = -100, w = 10, h = 10 }, s, 390)), 8)
  local face, price = K.stamp_rects(224, 530, 52, 2, 60)
  eq(face.y, 530 + 85); eq(price.y, 530 + 85 + 55); eq(price.w, 46); eq(price.x, 224 + 3)
end)

test("keeps: the rig's drawn box stands on the feet, taller than the character (rig.ts spriteScale)", function()
  local b = K.drawn_box("bunny", 200, 700, 100)
  near(b.h, 100 * 2214 / 1914, 1e-9); near(b.y + b.h * (2162 - 48) / 2214, 700, 1e-9); near(b.x + b.w / 2, 200, 1e-9)
end)

test("keeps: the stamps' animations follow globals.css keep-*", function()
  near(K.bezier(0.42, 0, 0.58, 1)(0.5), 0.5, 1e-6); near(K.bezier(0, 0, 1, 1)(0.3), 0.3, 1e-6)
  local dy, k, a = K.drop(0); near(dy, -14, 1e-6); near(k, 0.6, 1e-6); near(a, 0, 1e-6)
  eq(select(2, K.drop(1)), 1)
  near(K.breathe(0.9), 1.08, 1e-6); near(select(2, K.breathe(0.9)), 0.75, 1e-6); near(K.breathe(1.8), 1, 1e-6)
  near(K.nudge(0.42 * 0.4), 90, 1e-6); eq(K.nudge(1), 0)
  near(K.shake(0.42 * 0.2), -4, 1e-6); near(K.shake(0.42 * 0.4), 4, 1e-6); eq(K.shake(0.5), 0)
  local s, alpha = K.thunk(0.65 * 0.25); near(s, 0.8, 1e-6); near(select(1, K.thunk(0.65)), 0.4, 1e-6); near(select(2, K.thunk(0.65)), 0, 1e-6)
  near(select(2, K.hint(0.4 + 0.35)), 1, 1e-6); eq(K.hint(0.4 + 4.3), nil)
end)
