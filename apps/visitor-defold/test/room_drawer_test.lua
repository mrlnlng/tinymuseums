-- lua/room_drawer.lua: the ten picture tabs, the item badges and the desktop/phone/landscape layouts.
local D = require "lua.room_drawer"
local UI = require "lua.room_ui"
local Spec = require "lua.cozy_spec"
local Decorate = require "lua.decorate"

D.use_spec(Spec)
local SAFE = { left = 0, right = 0, bottom = 0 }

local function view(over)
  local v = { items = {}, placements = {}, new_refs = {}, is_member = true, balance = 1000, width = 12 }
  for k, x in pairs(over or {}) do v[k] = x end
  return v
end

local function find(list, ref)
  for _, c in ipairs(list) do if c.ref == ref then return c end end
end

test("room_drawer: ten picture-only tabs with real prop art", function()
  eq(#D.TABS, 10)
  local seen = {}
  for _, tab in ipairs(D.TABS) do
    ok(not seen[tab.id], "duplicate tab " .. tab.id)
    seen[tab.id] = true
    ok(tab.icon and tab.texture, tab.id .. " needs an icon")
  end
  for _, want in ipairs({ "all", "furniture", "wall", "small", "plants", "rugs", "lights", "wallpaper", "floors", "trophies" }) do
    ok(seen[want], "missing tab " .. want)
  end
  for _, tab in ipairs(D.TABS) do
    if tab.texture == "room" and tab.icon:sub(1, 5) == "prop-" then
      local ref = tab.icon:sub(6)
      ok(Spec.aspect[ref] or Spec.finishes, "tab " .. tab.id .. " has no art for " .. ref)
    end
  end
end)

test("room_drawer: things group by what they are", function()
  eq(D.tab_of("armchair"), "furniture")
  eq(D.tab_of("portrait-otter"), "wall")
  eq(D.tab_of("mug"), "small")
  eq(D.tab_of("plant"), "plants")
  eq(D.tab_of("tulip-vase"), "plants")
  eq(D.tab_of("rug"), "rugs")
  eq(D.tab_of("studio-stripe-carpet"), "rugs")
  eq(D.tab_of("reading-lamp"), "lights")
  eq(D.tab_of("bare-bulb"), "lights")
  eq(D.tab_of("fish-star-snapper"), "trophies")
end)

test("room_drawer: props with words are never flippable", function()
  eq(Decorate.canFlip("opening-night-invite"), false)
  eq(Decorate.canFlip("armchair"), true)
end)

test("room_drawer: owned, in-room, new and all-out badges", function()
  local v = view({
    items = { "prop:armchair", "prop:armchair", "prop:mug", "prop:chair" },
    placements = { { id = "a", kind = "prop", ref = "armchair", zone = "floor", x = 2 }, { id = "c", kind = "prop", ref = "chair", zone = "floor", x = 4 } },
    new_refs = { mug = true },
  })
  local all = D.cards(v, "all", { spec = Spec })
  local chair = find(all, "armchair")
  eq(chair.owned, true); eq(chair.count, 2); eq(chair.placed, 1); eq(chair.allout, false); eq(chair.new, false)
  eq(find(all, "mug").new, true)
  local out = find(all, "chair")
  eq(out.owned, true); eq(out.allout, true); eq(out.count, 1); eq(out.placed, 1)
  eq(find(all, "mug").tab, "small")
  -- Owned first, then the rest; no unowned prop of the same kind ahead of an owned one.
  eq(all[1].owned, true)
end)

test("room_drawer: an unowned prop shows its stamp price, and members can buy it", function()
  local v = view({ items = { "prop:mug" }, is_member = true })
  local f = D.cards(v, "furniture", { spec = Spec })
  local armchair = find(f, "armchair")
  eq(armchair.owned, false)
  eq(armchair.price, 120)
  local no = D.cards(view({ items = {}, is_member = false }), "furniture", { spec = Spec })
  eq(#no, 0)
  -- Earned fish are not shop stock: only the trophy the member owns shows.
  local fish = D.cards(view({ items = { "prop:fish-crab" } }), "trophies", { spec = Spec })
  eq(#fish, 1); eq(fish[1].ref, "fish-crab")
end)

test("room_drawer: the rug, light and trophy tabs each hold their own things", function()
  local v = view({ items = { "prop:rug", "prop:reading-lamp", "prop:fish-crab" } })
  ok(find(D.cards(v, "rugs", { spec = Spec }), "rug"))
  ok(find(D.cards(v, "lights", { spec = Spec }), "reading-lamp"))
  ok(find(D.cards(v, "trophies", { spec = Spec }), "fish-crab"))
  ok(not find(D.cards(v, "trophies", { spec = Spec }), "rug"))
end)

test("room_drawer: wallpaper, wainscot and floors are finish cards with a current tick", function()
  local v = view({
    items = { "finish:wallpaper-cream", "finish:wallpaper-ornate", "finish:baseboard-short" },
    placements = {
      { id = "w", kind = "finish", zone = "wallpaper", ref = "wallpaper-cream", x = 0 },
      { id = "b", kind = "finish", zone = "baseboard", ref = "baseboard-short", x = 0 },
    },
  })
  local walls = D.cards(v, "wallpaper", { spec = Spec })
  eq(find(walls, "wallpaper-cream").current, true)
  eq(find(walls, "wallpaper-ornate").owned, true)
  eq(find(walls, "baseboard-short").current, true)
  eq(find(walls, "wallpaper-cream").kind, "finish")
  local floors = D.cards(v, "floors", { spec = Spec })
  eq(#floors, 6)
  local oak = find(floors, "floor-oak")
  eq(oak.kind, "floor"); eq(oak.zone, "flooring"); eq(oak.current, true)
  eq(oak.owned, true); eq(oak.price, nil); eq(oak.art, "floor"); eq(oak.texture, "room")
  local honey = find(floors, "floor-honey")
  eq(honey.current, false); eq(honey.owned, false); eq(honey.price, 60)
  eq(honey.art, "floor-honey"); eq(honey.texture, "room")
  local chosen = D.cards(view({
    items = { "finish:floor-honey" },
    placements = { { id = "f", kind = "finish", zone = "flooring", ref = "floor-honey", x = 0 } },
  }), "floors", { spec = Spec })
  eq(find(chosen, "floor-honey").current, true)
  eq(find(chosen, "floor-oak").current, false)
end)

test("room_drawer: the Keep it? chip drops the price of a free finish", function()
  eq(D.keep_label(0), "Keep it?")
  eq(D.keep_label(nil), "Keep it?")
  eq(D.keep_label(90), "Keep it? 90")
  eq(D.keep_label(120), "Keep it? 120")
end)

test("room_drawer: desktop drawer: picture tabs on the tab line, two rows, basket right", function()
  local L = D.layout(1280, 720, { phone = false, side = false, safe = SAFE, count = 20 })
  eq(L.mode, "bottom")
  eq(L.panel.x, 0); eq(L.panel.w, 1280)
  ok(L.panel.y > 480 and L.panel.y < 510, "drawer starts at " .. L.panel.y)
  eq(L.tab_axis, "x"); eq(L.tab_w, 96); eq(L.tab_h, 96)
  eq(L.undo.w, 96); eq(L.redo.w, 96); eq(L.done.w, 134)
  ok(L.tab_line.y < L.panel.y, "the tab line sits above the panel")
  ok(L.undo.y + L.undo.h <= L.panel.y + D.JOIN + 0.01, "the buttons join the drawer's rim")
  for i = 1, 10 do
    local r = D.tab_rect(L, i)
    ok(r, "tab " .. i)
    eq(r.y, L.tab_area.y)
  end
  local s = 280 / 600
  ok(L.tab_w * s >= 44, "tab target " .. (L.tab_w * s))
  ok(L.undo.w * s >= 44 and L.redo.w * s >= 44, "undo/redo targets")
  ok(L.done.w * s >= 44 and L.done.h * s >= 44, "Done target")
  ok(D.TEXT * s >= 12, "text " .. (D.TEXT * s))
  local c, r = D.visible(L)
  eq(r, 2)
  ok(c >= 9, "desktop shows " .. c .. " columns")
  ok(L.tile >= 96, "desktop tile " .. L.tile)
  eq(D.tile_rect(L, 1).y, L.grid.y)
  ok(D.tile_rect(L, 2).y > D.tile_rect(L, 1).y)
  eq(D.tile_rect(L, 2).x, D.tile_rect(L, 1).x)
  ok(D.tile_rect(L, 3).x > D.tile_rect(L, 1).x)
  eq(D.tile_rect(L, 3).y, L.grid.y)
  eq(D.scroll_max(L, 0), 0)
  ok(D.scroll_max(L, 60) > 0)
  ok(L.basket.x > 1100, "basket x " .. L.basket.x)
  ok(L.basket.x + L.basket.w <= 1280)
  ok(L.grid.x + L.grid.w <= L.basket.x)
  ok(L.basket.w * s >= 44 and L.basket.h * s >= 44, "basket target")
  ok(L.tab_scroll_max >= 0)
  ok(L.tab_area.w % (L.tab_w + L.tab_gap) == 0, "the row shows whole tabs, never a cut one")
end)

test("room_drawer: the 1024-wide sideways-phone stage scrolls the tab row and shows two rows", function()
  local L = D.layout(1024, 576, { safe = SAFE, count = 20 })
  eq(L.mode, "bottom")
  eq(L.tile, 96)
  ok(L.panel.y >= 250, "room above the drawer stays visible (" .. L.panel.y .. ")")
  local c, r = D.visible(L)
  eq(r, 2)
  ok(c >= 8, "the 1024 stage shows " .. c .. " columns")
  ok(L.tab_scroll_max > 0, "ten tabs do not fit beside the buttons, so the row scrolls")
  ok(D.tab_rect(L, 1).x >= L.tab_area.x - 0.01)
  local last = D.tab_rect(L, 10, 0)
  ok(last.x + last.w > L.tab_area.x + L.tab_area.w, "the last tab is off the row until scrolled")
  local scrolled = D.tab_rect(L, 10, L.tab_scroll_max)
  ok(scrolled.x + scrolled.w <= L.tab_area.x + L.tab_area.w + 0.01)
  ok(L.basket.y + L.basket.h <= L.panel.y + L.panel.h + 0.01)
  ok(L.themes.y + L.themes.h <= L.basket.y, "Themes clears the basket")
  -- A full tab uses the drawer's width: the basket reaches the right end.
  local full = D.layout(1366, 768, { safe = SAFE, count = 48 })
  ok(full.basket.x + full.basket.w >= 1366 - 24, "the full drawer puts the basket at its right end")
end)

test("room_drawer: every target on the owner phone is 44 real CSS px and text is 12", function()
  -- The sideways phone's desktop stage is 1024x576 and the page shrinks it by 280/600.
  local L = D.layout(1024, 576, { safe = SAFE, count = 20 })
  local s = 280 / 600
  local t = D.tab_rect(L, 1)
  for name, r in pairs({ tab = t, undo = L.undo, redo = L.redo, done = L.done, tile = D.tile_rect(L, 1),
    basket = L.basket, themes = L.themes }) do
    ok(r.w * s >= 44 and r.h * s >= 44, ("%s is %.1fx%.1f real CSS px"):format(name, r.w * s, r.h * s))
  end
  ok(D.TEXT * s >= 12, ("text is %.1f real CSS px"):format(D.TEXT * s))
end)

test("room_drawer: a short tab starts at the left edge and keeps the basket at the right", function()
  local L = D.layout(1024, 576, { safe = SAFE, count = 9 })
  local right = 1024 - D.PAD
  local avail = right - L.basket.w - L.gap - D.PAD
  eq(L.grid.x, D.PAD)
  near(L.grid.w, avail, 0.01)
  eq(L.basket.x + L.basket.w, right)
  eq(L.themes.x + L.themes.w, right)
  ok(L.basket.x > L.grid.x + 5 * L.tile, "the empty cream sits between the tiles and the right rail")
  ok(L.tab_hint and L.tab_hint.w >= 28, "a scrolling tab row shows its chevron")
end)

test("room_drawer: a sideways phone's boosted layout keeps thumb-sized tabs and themes", function()
  -- What main/room/decor.gui_script passes after Screen.panel_live on an 844x390 phone: 1205x557
  -- layout px, so 64 layout px is 44.8 CSS px.
  local L = D.layout(1205, 557, { phone = false, side = true, safe = SAFE })
  eq(L.mode, "side")
  ok(L.tab_w >= 63, "tab target " .. L.tab_w)
  ok(L.tab_h >= 63, "tab height " .. L.tab_h)
  ok(L.themes.h >= 63, "themes target " .. L.themes.h)
  ok(L.basket.h >= 63, "basket target " .. L.basket.h)
  ok(L.tile >= 76, "tile " .. L.tile)
  -- The Themes rail clears the basket, not drawn over it.
  ok(L.themes.y + L.themes.h <= L.basket.y, ("themes %s..%s basket %s"):format(L.themes.y, L.themes.y + L.themes.h, L.basket.y))
  local c, r = D.visible(L)
  eq(c, 2); eq(r, 3) -- the 557-tall boosted layout has room for three rows
end)

test("room_drawer: the duck strip keeps the basket clear of the chat corner", function()
  local side = D.layout(1205, 557, { side = true, duck = true, safe = SAFE })
  eq(side.panel.w, 108)
  eq(side.grid, nil)
  -- chat: ~48 CSS px high with ~15 below = ~78 layout px of clearance at this scale.
  ok(side.basket.y + side.basket.h <= 557 - D.CHAT_LIFT + 8,
    ("basket ends %s, chat starts %s"):format(side.basket.y + side.basket.h, 557 - D.CHAT_LIFT))
end)

test("room_drawer: the side drawer respects the notch and home-bar insets", function()
  local safe = { left = 47, right = 47, bottom = 21 }
  local L = D.layout(1205, 557, { phone = false, side = true, safe = safe })
  ok(L.panel.x + L.panel.w <= 1205 - 47 + 0.01, "panel right " .. (L.panel.x + L.panel.w))
  ok(L.basket.y + L.basket.h <= 557 - 21 + 0.01, "basket bottom " .. (L.basket.y + L.basket.h))
end)

test("room_drawer: landscape/short phone puts the drawer on the right side", function()
  local L = D.layout(844, 390, { phone = true, side = true, safe = SAFE })
  eq(L.mode, "side")
  eq(L.panel.y, 0); eq(L.panel.h, 390)
  ok(L.panel.x >= 500 and L.panel.w >= 238, ("side panel %s/%s"):format(L.panel.x, L.panel.w))
  eq(L.cols, 2); eq(L.rows, 2) -- a 390-tall stage leaves room for the Themes + basket rail
  ok(L.tile >= 76, "landscape tile " .. L.tile)
  ok(L.basket.y > 280, "basket at the bottom " .. L.basket.y)
  local c, r = D.visible(L)
  eq(c, 2); eq(r, 2)
  -- Tiles run across two columns, then down.
  eq(D.tile_rect(L, 1).y, L.grid.y)
  ok(D.tile_rect(L, 2).x > D.tile_rect(L, 1).x)
  ok(D.tile_rect(L, 3).y > D.tile_rect(L, 1).y)
  eq(D.visible(L), 2, 2)
  ok(D.scroll_max(L, 40) > 0)
end)

test("room_drawer: while dragging, the drawer ducks and the basket stays a thumb target", function()
  local bottom = D.layout(1024, 576, { duck = true, safe = SAFE })
  eq(bottom.duck, true)
  eq(bottom.panel.h, D.BASKET_MIN + 2 * D.PAD)
  eq(bottom.grid, nil); eq(bottom.tab_area, nil)
  ok(bottom.basket.y >= 576 - bottom.panel.h and bottom.basket.y + bottom.basket.h <= 576)
  ok(bottom.basket.w * (280 / 600) >= 44, "the ducked basket is still 44 real CSS px")
  local side = D.layout(844, 390, { phone = true, side = true, duck = true, safe = SAFE })
  eq(side.panel.w, D.BASKET_MIN + 12)
  eq(side.grid, nil)
  ok(side.basket.y + side.basket.h <= 390)
end)

test("room_drawer: the Decorate button becomes Done above the drawer", function()
  local L = D.layout(390, 844, { phone = true, safe = SAFE })
  local idle = D.action(390, 844, L, SAFE, false)
  eq(idle.w, D.DECORATE_W); eq(idle.h, D.DECORATE_H)
  ok(idle.x + idle.w <= 390 and idle.y + idle.h <= 844)
  local done = D.action(390, 844, L, SAFE, true)
  eq(done.w, 64)
  eq(done.y, L.panel.y - 12 - 64)
end)

test("room_drawer: the idle Decorate button clears the chat button in the same corner", function()
  -- main/presence/chat.lua: 16 px from the right, 18 from the bottom, 56 px (computer) or 40 (phone)
  for _, s in ipairs({ { 1366, 768, 56 }, { 390, 844, 40 } }) do
    local W, H, B = s[1], s[2], s[3]
    local r = D.action(W, H, nil, {}, false)
    local chat = { x = W - 16 - B, y = H - 18 - B }
    ok(r.x >= 0 and r.y >= 0 and r.x + r.w <= W and r.y + r.h <= H)
    ok(r.y + r.h <= chat.y or r.x + r.w <= chat.x, W .. "x" .. H .. " overlaps the chat button")
  end
end)

test("room_drawer: four picture themes exist, with real art", function()
  eq(#D.THEMES, 4)
  local names = {}
  for _, t in ipairs(D.THEMES) do
    names[t.id] = true
    ok(Spec.finishes.wallpaper.ids and (#Spec.sizes[t.wallpaper] > 0 or Spec.aspect[t.wallpaper]), t.id .. " wallpaper art")
    for _, ref in ipairs(t.props) do ok(Spec.aspect[ref], t.id .. " prop " .. ref) end
  end
  ok(names.cozy and names.ocean and names.garden and names.museum)
end)

test("room_drawer: the dashboard never overlaps itself on any layout", function()
  for _, c in ipairs({
    { 1280, 720, { phone = false } },
    { 390, 844, { phone = true } },
    { 844, 390, { phone = true, side = true } },
    { 1280, 720, { phone = false, duck = true } },
  }) do
    local L = D.layout(c[1], c[2], c[3])
    ok(UI.inside({ x = 0, y = 0, w = c[1], h = c[2] }, L.panel.x, L.panel.y), "panel inside screen")
    ok(L.panel.x + L.panel.w <= c[1] + 0.01)
    ok(L.panel.y + L.panel.h <= c[2] + 0.01)
    if L.grid then
      ok(L.grid.y >= L.panel.y, "grid below the panel top")
      ok(L.grid.x + L.grid.w <= L.panel.x + L.panel.w + 0.01)
    end
    if L.basket then
      ok(UI.inside(L.panel, L.basket.x, L.basket.y), "basket inside")
      ok(L.basket.x + L.basket.w <= L.panel.x + L.panel.w + 0.01)
      ok(L.basket.y + L.basket.h <= L.panel.y + L.panel.h + 0.01)
    end
  end
end)

test("room_drawer: a short sideways phone keeps 44 px tab targets and scrolls the rail", function()
  -- 1081x404 is what Screen.panel_live gives a 757x283 phone (the visible window times 0.7/s).
  local L = D.layout(1081, 404, { phone = true, side = true, top_inset = 80 })
  eq(L.tab_h, 64)
  ok(L.tab_rows >= 1)
  ok(L.tab_scroll_max > 0, "ten tabs do not fit, so the rail scrolls")
  eq(L.tab_area.w, 64)
end)

test("room drawer: with the toolbar up, the drawer sits on the bar instead of under it", function()
  local L = D.layout(1024, 576, { safe = {}, bar = 70 })
  assert(math.abs(L.panel.y + L.panel.h - (576 - 70)) < 1e-6, "bottom drawer ends at the bar's band")
  local S = D.layout(1024, 576, { side = true, safe = {}, bar = 70 })
  assert(math.abs(S.panel.h - (576 - 70)) < 1e-6, "side drawer stops above the bar")
  local N = D.layout(1024, 576, { safe = { bottom = 10 } })
  assert(math.abs(N.panel.y + N.panel.h - 576) < 1e-6, "no bar: the drawer still runs to the bottom")
end)

test("room_drawer: tabs and tiles move the same way as the finger that drags them", function()
  -- decor.gui_script scrolls each row with RoomUI.drag_scroll; the rows must land where the finger
  -- went, in every layout (they used to slide the other way).
  local function check(L, axis_of, rect_of, max, label)
    local before = rect_of(0)[axis_of]
    local moved = -40
    local after = rect_of(UI.drag_scroll(0, moved, max))[axis_of]
    near(after - before, moved, 1e-9, label .. " follows the finger")
    local back = rect_of(UI.drag_scroll(40, 25, max))[axis_of] - rect_of(40)[axis_of]
    near(back, 25, 1e-9, label .. " comes back with the finger")
  end
  local bottom = D.layout(1024, 576, { safe = SAFE, count = 40 })
  ok(D.scroll_max(bottom, 40) > 40, "bottom rows scroll")
  check(bottom, "x", function(s) return D.tile_rect(bottom, 1, s) end, D.scroll_max(bottom, 40), "bottom tiles")
  if bottom.tab_scroll_max > 40 then
    local x = (bottom.tab_axis or "y") == "x" and "x" or "y"
    check(bottom, x, function(s) return D.tab_rect(bottom, 1, s) end, bottom.tab_scroll_max, "bottom tabs")
  end
  local side = D.layout(844, 390, { phone = true, side = true, safe = SAFE })
  ok(D.scroll_max(side, 40) > 40, "side tiles scroll")
  check(side, "y", function(s) return D.tile_rect(side, 1, s) end, D.scroll_max(side, 40), "side tiles")
  if side.tab_scroll_max > 40 then
    check(side, "y", function(s) return D.tab_rect(side, 1, s) end, side.tab_scroll_max, "side tabs")
  end
end)

-- Dec 11 phone screenshot: upright, undo and redo floated over the floor on the bunny, and the
-- "5 more this way" pill sat on Done. Upright screens now put the three buttons at the top right.
local function overlap(a, b)
  return a.x < b.x + b.w and b.x < a.x + a.w and a.y < b.y + b.h and b.y < a.y + a.h
end

-- Safari's visible viewport on common phones held upright (CSS px), the toolbar band at the bottom
-- (~42 px) and Percy's narrow mail corner top-left.
local PHONES = {
  { "SE 1st gen", 320, 454 }, { "SE 2/3", 375, 548 }, { "13 mini", 375, 629 },
  { "14", 390, 664 }, { "14 Plus", 428, 746 }, { "15 Pro Max", 430, 740 },
}
local MAIL = { right = 88, bottom = 62 }

test("room_drawer: upright phones put undo, redo and Done at the top, clear of everything", function()
  for _, p in ipairs(PHONES) do
    local name, W, H = p[1], p[2], p[3]
    local L = D.layout(W, H, { phone = true, safe = SAFE, count = 20, bar = 42, mail = MAIL })
    eq(L.mode, "bottom", name)
    ok(L.actions_row, name .. ": the button row")
    local floor_top = L.actions_row.y + L.actions_row.h
    ok(floor_top <= 72, name .. ": the row sits at the top (" .. floor_top .. ")")
    -- The 454-tall first SE leaves little room above its drawer whatever the row does.
    ok(L.tab_line.y - floor_top >= (H >= 540 and 100 or 40), name .. ": room shows between the row and the tabs")
    for key, r in pairs({ undo = L.undo, redo = L.redo, done = L.done }) do
      ok(r.x >= MAIL.right, ("%s: %s clears Percy (x %.0f)"):format(name, key, r.x))
      ok(r.x + r.w <= W - D.PAD + 0.01, ("%s: %s on screen"):format(name, key))
      ok(r.w >= 44 and r.h >= 44, ("%s: %s is a thumb target"):format(name, key))
      ok(r.y + r.h <= L.tab_line.y, ("%s: %s is above the tabs"):format(name, key))
    end
    ok(not overlap(L.undo, L.redo) and not overlap(L.redo, L.done) and not overlap(L.undo, L.done), name .. ": no two buttons overlap")
    ok(L.done.w >= D.UP_DONE_MIN, name .. ": Done keeps room for its word and tick")
    ok(L.tab_area.w >= L.tab_line.w - L.tab_w - 28, name .. ": the tabs keep the whole width")
    -- The edge pill (44 tall) and the item toolbar (72 tall) keep between the row and the tabs.
    local DUI = require "lua.decor_ui"
    local e = { x = W - 10 - 60, y = DUI.edge_y(H, 44, L), w = 60, h = 44 }
    ok(not overlap(e, L.done) and not overlap(e, L.actions_row), name .. ": the edge pill clears Done")
    ok(e.y + e.h <= L.tab_line.y, name .. ": the edge pill stays above the tabs")
    local lo, hi = DUI.toolbar_band(H, L, SAFE)
    ok(lo >= floor_top and hi <= L.tab_line.y, name .. ": the item toolbar keeps off the row and the tabs")
  end
end)

test("room_drawer: without Percy the row still sits top right; too narrow beside him it drops below", function()
  local L = D.layout(390, 664, { phone = true, safe = SAFE, count = 20, bar = 42 })
  eq(L.done.x + L.done.w, 390 - D.PAD)
  eq(L.done.w, D.DONE)
  eq(L.done.y, D.UP_TOP)
  local tight = D.upright_buttons(300, SAFE, { right = 120, bottom = 60 })
  ok(tight.done.y >= 66, "the row drops under Percy's corner when it cannot fit beside him")
  ok(tight.undo.x >= D.PAD, "and stays on screen")
  local notch = D.layout(390, 664, { phone = true, safe = { left = 0, right = 0, top = 47, bottom = 0 }, count = 20, mail = MAIL })
  eq(notch.done.y, 47 + D.UP_TOP)
end)

test("room_drawer: sideways and computer drawers keep undo, redo and Done on the tab line", function()
  for _, s in ipairs({ { 1024, 576 }, { 1280, 720 }, { 1366, 768 } }) do
    local L = D.layout(s[1], s[2], { safe = SAFE, count = 20, mail = MAIL })
    ok(not L.actions_row, "no top row at " .. s[1])
    eq(L.undo.y, L.tab_line.y); eq(L.done.y, L.tab_line.y)
    eq(L.undo.w, D.BUTTON); eq(L.done.w, D.DONE)
  end
end)
