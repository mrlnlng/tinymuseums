-- main/paint/paints_store.lua: the colour-mixer logic behind step 2 of Ochre's "Paint your own".
local Paints = require "main.paint.paints_store"
local Store = require "main.paint.supplies_store"
local D = require "lua.paint_designer"

test("paints store: the nearest name is by RGB distance", function()
  eq(Paints.nearest_name({ 0x5C, 0x8A, 0x2A }), "Sap Green")
  eq(Paints.nearest_name({ 0x5E, 0x88, 0x2C }), "Sap Green")
  eq(Paints.nearest_name({ 0x2B, 0x4A, 0x9B }), "Lapis Lazuli")
  eq(Paints.nearest_name({ 0xff, 0xff, 0xff }), "Zinc White")
  eq(Paints.nearest_name({ 0, 0, 0 }), "Ivory Black")
end)

test("paints store: snap gives the designer id and the colour that tube really has", function()
  local id, rgb = Paints.snap(92, 52, 36)
  eq(id, D.designer_id(90, 50, 35))
  local h, s, l = D.designer_hsl(id)
  eq(h, 90); eq(s, 50); eq(l, 35)
  local want = D.hsl_to_rgb8(h, s, l)
  eq(rgb[1], want[1]); eq(rgb[2], want[2]); eq(rgb[3], want[3])
  local same = Paints.snap(88, 48, 37)
  eq(same, id, "close picks land on one paint")
  local h2, s2, l2 = Paints.rgb_to_hsl(0xff, 0, 0)
  eq(h2, 0); eq(s2, 100); eq(math.floor(l2 + 0.5), 50)
  local h3 = Paints.rgb_to_hsl(0, 0, 0xff)
  eq(h3, 240)
end)

test("paints store: series counts and tube toggling", function()
  local basket = Store.new_basket()
  Paints.toggle(basket, 1, {})
  Paints.toggle(basket, 3, {})
  Paints.toggle(basket, 19, {})
  Paints.toggle(basket, 1042, {})
  eq(Paints.series_count(basket, "primary"), 2)
  eq(Paints.series_count(basket, "iridescent"), 1)
  eq(Paints.series_count(basket, "designer"), 1)
  Paints.toggle(basket, 1, {})
  eq(basket.tubes[1], nil, "a second tap takes it out")
  eq(Paints.series_count(basket, "primary"), 1)
end)

test("paints store: mixes add and remove as dots, capped at eight", function()
  local basket, mixes = Store.new_basket(), {}
  for i = 1, 8 do ok(Paints.add_mix(basket, mixes, 1000 + i * 13, {})) end
  eq(#mixes, 8)
  eq(Paints.add_mix(basket, mixes, 1500, {}), false, "the ninth is refused")
  eq(Paints.series_count(basket, "designer"), 8)
  eq(Paints.add_mix(basket, {}, 1000 + 13, {}), true, "a fresh list takes the same colour")
  Paints.remove_mix(basket, mixes, 3)
  eq(#mixes, 7)
  eq(basket.tubes[1000 + 3 * 13], nil)
  ok(Paints.add_mix(basket, mixes, 1500, {}))
  eq(Paints.add_mix(basket, mixes, 1500, {}), false, "the same colour is not added twice")
  basket.tubes = {}
  Paints.sync_mixes(basket, mixes)
  eq(#mixes, 0, "mixes follow the basket")
end)
