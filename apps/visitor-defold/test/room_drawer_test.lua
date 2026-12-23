local D = require "lua.room_drawer"
local Spec = require "lua.cozy_spec"

D.use_spec(Spec)

local function find(cards, ref)
  for _, card in ipairs(cards) do if card.ref == ref then return card end end
end

test("room drawer: the five handoff categories keep the existing objects reachable", function()
  local ids = {}
  for i, tab in ipairs(D.TABS) do ids[i] = tab.id; ok(tab.icon) end
  eq(table.concat(ids, ","), "furniture,wall,surfaces,lights,plants")
  eq(D.tab_of("reading-armchair"), "furniture")
  eq(D.tab_of("mug"), "furniture")
  eq(D.tab_of("portrait-otter"), "wall")
  eq(D.tab_of("fish-star-snapper"), "wall")
  eq(D.tab_of("reading-nook-lamp"), "lights")
  eq(D.tab_of("tulip-vase"), "plants")
end)

test("room drawer: placed objects disappear and available objects show their owned counts", function()
  local view = {
    items = { "prop:armchair", "prop:armchair", "prop:mug", "prop:round-table", "prop:reading-armchair" },
    placements = { { kind = "prop", ref = "armchair" } },
    new_refs = { mug = true },
  }
  local cards = D.cards(view, "furniture")
  eq(find(cards, "armchair"), nil)
  eq(find(cards, "round-table"), nil)
  eq(find(cards, "mug").count, 1)
  eq(find(cards, "mug").new, true)
  eq(find(cards, "reading-armchair").price, nil)
  view.placements = {}
  eq(find(D.cards(view, "furniture"), "armchair").count, 2)
end)

test("room drawer: shop objects keep their price and earned objects stay out of the shop", function()
  local view = { is_member = true, items = { "prop:fish-crab" } }
  local armchair = find(D.cards(view, "furniture"), "armchair")
  eq(armchair.owned, false)
  eq(armchair.price, 120)
  eq(find(D.cards(view, "furniture", { is_member = false }), "armchair"), nil)
  local wall = D.cards(view, "wall")
  ok(find(wall, "fish-crab"))
  eq(find(wall, "fish-puffer"), nil)
end)

test("room drawer: Walls & floors includes wallpaper, trim and flooring with the active finishes", function()
  local cards = D.cards({
    is_member = true,
    placements = { { kind = "finish", zone = "baseboard", ref = "baseboard-short" } },
  }, "surfaces")
  for _, ref in ipairs({ "wallpaper-cream", "baseboard-short", "floor-oak" }) do
    eq(find(cards, ref).current, true)
    eq(find(cards, ref).price, nil)
  end
  eq(find(cards, "floor-honey").price, 60)
  eq(find(cards, "wallpaper-reading-floral").zone, "wallpaper")
  eq(find(cards, "wallpaper-reading-floral").price, 90)
  eq(D.keep_label(0), "Keep it?")
  eq(D.keep_label(90), "Keep it? 90")
end)

test("room drawer: reference desktop layout keeps two rows and the controls in their corners", function()
  local L = D.layout(1366, 768)
  eq(L.panel.x, 14)
  eq(L.panel.w, 1338)
  eq(L.panel.y + L.panel.h, 758)
  eq(L.undo.x, 14); eq(L.undo.y, 24)
  eq(L.done.x + L.done.w, 1366 - 24); eq(L.done.y, 14)
  near(L.grid.x + L.grid.w, L.more.x - 8)
  local cols, rows = D.visible(L)
  eq(cols, 8); eq(rows, 2)
  local a, b, c = D.tile_rect(L, 1), D.tile_rect(L, 2), D.tile_rect(L, 3)
  eq(a.x, b.x); ok(b.y > a.y); ok(c.x > a.x); eq(a.y, c.y)
  eq(D.scroll_max(L, 16), 0)
  ok(D.scroll_max(L, 18) > 0)
  eq(L.themes.y, L.basket.y)
  ok(L.grid.x + L.grid.w < L.more.x)
  local first = D.tab_rect(L, 1, 0, 1)
  eq(first.w, 150)
  eq(first.y + first.h, L.panel.y + L.line_join)
  ok(D.tab_rect(L, 2, 0, 1).y > first.y)
end)

test("room drawer: phone layouts keep two rows, safe insets and accessible tabs", function()
  for _, size in ipairs({ { 390, 844, 44 }, { 1205, 557, 63 }, { 1250, 425, 94 } }) do
    local w, h, target = unpack(size)
    local L = D.layout(w, h, { safe = { left = 12, right = 12, bottom = 21 }, min_target = target })
    local _, rows = D.visible(L)
    eq(rows, 2)
    ok(L.panel.y > h * 0.36)
    ok(L.panel.x >= 12); ok(L.panel.x + L.panel.w <= w - 12)
    ok(L.panel.y + L.panel.h <= h - 21)
    for _, r in ipairs({ L.undo, L.redo, L.done, L.basket, L.themes, L.more, D.tile_rect(L, 1) }) do
      ok(r.w >= target and r.h >= target)
    end
    if L.tab_scroll_max > 0 then
      local last = D.tab_rect(L, #D.TABS, L.tab_scroll_max, 1)
      near(last.x + last.w, L.tab_area.x + L.tab_area.w, 0.01)
    end
  end
end)

test("room drawer: the drawer ducks during placement and still shows Storage", function()
  local L = D.layout(390, 844, { duck = true, min_target = 44 })
  eq(L.grid, nil)
  eq(L.tab_area, nil)
  ok(L.basket.y >= L.panel.y)
  ok(L.basket.y + L.basket.h < L.panel.y + L.panel.h)
  ok(L.basket.h >= 44)
end)

test("room editor: props with visible writing keep their orientation", function()
  local Decorate = require "lua.decorate"
  eq(Decorate.canFlip("opening-night-invite"), false)
  eq(Decorate.canFlip("reading-armchair"), true)
end)


test("the room action leaves clearance above the live toolbar and safe edge", function()
  local safe = { right = 8, bottom = 22 }
  local normal = D.action(390, 680, safe, false)
  local above_toolbar = D.action(390, 680, safe, false, 72)
  near(above_toolbar.y + above_toolbar.h, 680 - 72 - 12)
  eq(above_toolbar.x, normal.x)
  ok(above_toolbar.y < normal.y)
end)

test("room drawer: purchased easels can be placed independently", function()
  local view = {
    items = { "prop:easel-3", "prop:easel-4" },
    placements = { { kind = "prop", ref = "easel-3" } },
    is_member = true,
  }
  local cards = D.cards(view, "furniture")
  eq(find(cards, "easel-3"), nil)
  eq(find(cards, "easel-4").art, "prop-easel")
  eq(find(cards, "easel-4").owned, true)
  eq(find(cards, "easel-5"), nil)
end)

test("room drawer: easels put away share one card with their number", function()
  local view = { items = { "prop:easel-3", "prop:easel-4", "prop:easel-5" }, placements = {}, is_member = true }
  local cards = D.cards(view, "furniture")
  eq(find(cards, "easel-3").count, 3)
  eq(find(cards, "easel-4"), nil); eq(find(cards, "easel-5"), nil)
  view.placements = { { kind = "prop", ref = "easel-3" } }
  eq(find(D.cards(view, "furniture"), "easel-4").count, 2)
end)
