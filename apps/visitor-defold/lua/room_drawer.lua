-- The personal room's catalog drawer (F1-A) and its phone layouts (F12-A/B/C), as data and geometry.
-- Pure: no Defold calls, so the tabs, badges and every layout are unit tested under test/run.lua.
--
-- The drawer follows the owner's mock A organisation with mock B's two rows: a tab line above the
-- panel holds ten picture-only folder tabs, then undo, redo and the pink Done; below it the items sit
-- in two rows that scroll sideways together, with the put-away basket at the end of the shelf. A
-- sideways phone lays this desktop drawer out at 1024x576 and shrinks it (lua/screen_scale.lua), so
-- every target is at least 94 layout px (44 real CSS px on the owner's phone). While an item is
-- dragged the drawer ducks to a thin strip and the basket stays as the drop target.
local Catalog = require "lua.catalog"
local M = {}

M.PAD = 4
-- The tab line sits above the drawer, as in the owner's mock A: one picture folder-tab per category,
-- then undo, redo and the pink Done on the right. A sideways phone draws this desktop layout shrunk by
-- 0.4667 (lua/screen_scale.lua), so every target here is at least 94 layout px: 44 real CSS px.
M.TAB_ROW = 96
M.TAB = 96
M.TILE_MIN = 96
M.TILE_MAX = 120
M.BASKET_MIN = 96 -- a 44 real CSS px target on a sideways phone (x 280/600), so the box itself is drawn small
M.BUTTON = 96
M.STORAGE_H = 96
M.DONE = 134
M.TEXT = 26 -- 12.1 real CSS px on the owner's 844x280 phone.
M.GAP = 4
M.JOIN = 4

-- Ten picture tabs. `icon` is real art from the room atlas (texture "room") or the decor atlas.
M.TABS = {
  { id = "all", label = "All", icon = "sparkle", texture = "decor" },
  { id = "furniture", label = "Furniture", icon = "prop-armchair", texture = "room" },
  { id = "wall", label = "Wall things", icon = "prop-portrait-otter", texture = "room" },
  { id = "small", label = "Small things", icon = "prop-mug", texture = "room" },
  { id = "plants", label = "Plants", icon = "prop-plant", texture = "room" },
  { id = "rugs", label = "Rugs", icon = "prop-lily-stitch-rug", texture = "room" },
  { id = "lights", label = "Lights", icon = "prop-reading-lamp", texture = "room" },
  { id = "wallpaper", label = "Wallpaper", icon = "swatch-wallpaper-pink-stripes", texture = "decor" },
  { id = "floors", label = "Floors", icon = "floor", texture = "room" },
  { id = "trophies", label = "Trophies", icon = "prop-fish-star-snapper", texture = "room" },
}

M.TAB_BY_ID = {}
for i, tab in ipairs(M.TABS) do M.TAB_BY_ID[tab.id] = tab; tab.index = i end

-- The four starter themes (F10-B): a picture card each, drawn from real art. The model lane applies
-- them (the GUI only chooses and confirms).
M.THEMES = {
  { id = "cozy", label = "Cozy", wallpaper = "wallpaper-peach-stripes", props = { "armchair", "reading-lamp", "lily-stitch-rug" } },
  { id = "ocean", label = "Ocean", wallpaper = "wallpaper-blue-floral", props = { "fish-star-snapper", "fish-crab", "moonwake-rug" } },
  { id = "garden", label = "Garden", wallpaper = "wallpaper-cream", props = { "plant", "tulip-vase", "pressed-fern" } },
  { id = "museum", label = "Museum", wallpaper = "wallpaper-ornate", props = { "column", "gold-frame", "ammonite-display" } },
}

local function is_prop(ref) return Catalog.ITEMS["prop:" .. ref] ~= nil end

-- Which tab a prop belongs to. Grouped by what it is, not by room (Toca, F1).
function M.tab_of(ref)
  return require("lua.decorate").tabOf(ref)
end

-- The GUI hands the generated spec in once (lua/cozy_spec.lua); cards use it when present.
function M.use_spec(spec) M.spec = spec end

function M.tab(id) return M.TAB_BY_ID[id] end

function M.label(ref)
  local name = ref:gsub("-", " ")
  return name:sub(1, 1):upper() .. name:sub(2)
end

-- The Keep it? chip's title. A free finish is still a try-on, but it has no price to show.
function M.keep_label(price)
  local p = tonumber(price)
  if not p or p <= 0 then return "Keep it?" end
  return ("Keep it? %d"):format(p)
end

-- The art a tile draws: the real prop picture, a finish swatch, or the floor itself.
function M.art_for(kind, ref)
  if kind == "floor" or kind == "prop" then return "prop-" .. ref, "room" end
  if kind == "finish" then
    if ref:match("^wallpaper%-") or ref:match("^baseboard%-") then return "swatch-" .. ref, "decor" end
    return "swatch-" .. ref, "decor"
  end
  return nil, nil
end

-- Cards for a tab. view is decor.lua's Shared.view:
--   items (wallet ids), placements, new_refs, balance, is_member.
-- o: label(ref), price(item), spec, refs (all catalog prop refs in order), is_member.
function M.cards(view, tab, o)
  view, o = view or {}, o or {}
  local spec = o.spec or M.spec or {}
  local counts = require("lua.room_ui").counts(view.items)
  local placed = {}
  local finish_at = {}
  for _, p in ipairs(view.placements or {}) do
    if p.kind == "prop" then placed[p.ref] = (placed[p.ref] or 0) + 1
    elseif p.kind == "finish" then finish_at[p.zone] = p.ref end
  end
  local label = o.label or M.label
  local price = o.price or function(item) local it = Catalog.ITEMS[item] return it and it.price or nil end
  local member = o.is_member ~= nil and o.is_member or view.is_member
  local out = {}
  local function add_prop(ref)
    local known = is_prop(ref)
    local owned = (counts["prop:" .. ref] or 0) > 0
    local count = counts["prop:" .. ref] or 0
    local inroom = placed[ref] or 0
    local item = "prop:" .. ref
    -- Earned things (Pond fish, keepsakes) are not for sale; only owned ones appear.
    if not owned and not (member and known and Catalog.is_buyable(item)) then return end
    local cost = price(item)
    out[#out + 1] = {
      kind = "prop", ref = ref, item = item, tab = M.tab_of(ref), label = label(ref),
      owned = owned, count = count, placed = inroom, allout = owned and count > 0 and inroom >= count,
      new = view.new_refs and view.new_refs[ref] == true,
      price = owned and nil or cost,
      art = "prop-" .. ref, texture = "room", aspect = (spec.aspect or {})[ref],
    }
  end
  local function add_finish(zone, ref)
    local owned = (counts["finish:" .. ref] or 0) > 0
    local current = finish_at[zone] == ref
    if not owned and not (member and Catalog.ITEMS["finish:" .. ref]) then return end
    out[#out + 1] = {
      kind = "finish", zone = zone, ref = ref, item = "finish:" .. ref, tab = zone == "flooring" and "floors" or "wallpaper",
      label = label(ref), owned = owned or current, count = counts["finish:" .. ref] or 0,
      placed = current and 1 or 0, current = current, allout = false,
      price = owned and nil or price("finish:" .. ref),
      art = "swatch-" .. ref, texture = "decor",
    }
  end
  local function add_floor(ref)
    local zoneSpec = spec.finishes and spec.finishes.flooring
    local default = zoneSpec and zoneSpec.default or "floor-oak"
    local owned = ref == "floor-oak" or (counts["finish:" .. ref] or 0) > 0
    local current = finish_at.flooring == ref or (finish_at.flooring == nil and ref == default)
    owned = owned or current
    local cost
    if not owned then cost = price("finish:" .. ref) end
    out[#out + 1] = {
      kind = "floor", zone = "flooring", ref = ref, item = "finish:" .. ref, tab = "floors", label = label(ref),
      owned = owned, count = counts["finish:" .. ref] or 0, placed = current and 1 or 0,
      current = current, allout = false, price = cost,
      art = ref == "floor-oak" and "floor" or ref, texture = "room",
    }
  end

  if tab == "wallpaper" then
    for _, zone in ipairs({ "wallpaper", "baseboard" }) do
      local zoneSpec = spec.finishes and spec.finishes[zone]
      for _, ref in ipairs(zoneSpec and zoneSpec.ids or {}) do add_finish(zone, ref) end
    end
  elseif tab == "floors" then
    local zoneSpec = spec.finishes and spec.finishes.flooring
    for _, ref in ipairs(zoneSpec and zoneSpec.ids or {}) do add_floor(ref) end
  else
    local refs = o.refs
    if not refs then
      refs = {}
      for _, item in ipairs(Catalog.ORDER) do
        local ref = item:match("^prop:(.+)$")
        if ref then refs[#refs + 1] = ref end
      end
    end
    for _, ref in ipairs(refs) do
      if (spec.aspect or {})[ref] ~= nil then
        local which = M.tab_of(ref)
        if tab == "all" or which == tab then add_prop(ref) end
      end
    end
  end
  -- Owned things first (so a first-time player sees what they can use), then catalog order.
  local order = {}
  for i, c in ipairs(out) do order[c] = i end
  table.sort(out, function(a, b)
    if a.owned ~= b.owned then return a.owned end
    if (a.price or 0) ~= (b.price or 0) and not a.owned then return (a.price or 0) < (b.price or 0) end
    return order[a] < order[b]
  end)
  return out
end

function M.empty_text(tab, has_owned)
  if tab == "wallpaper" then return "No wallpapers to show yet." end
  if tab == "floors" then return "Floor finishes are still being painted." end
  if not has_owned then return "Nothing here yet. Visit the shop, or catch a fish in the Pond." end
  if tab == "all" then return "Everything you own is already out in the room." end
  return "Nothing of that kind left to place."
end

-- The drawer's geometry, in CSS px with y down. o: phone, side, duck, safe {left,right,bottom}.
--
-- Bottom drawer (the mock's organisation, used on computers and on a sideways phone's shrunk desktop):
--   [ 10 picture tabs, scrolling sideways  ] [undo] [redo] [Done]
--   [ 2 rows of item tiles, scrolling sideways .................. ] [Themes / basket]
-- The room stays visible above it; the panel is about mock A's tile area plus its second row.
function M.layout(W, H, o)
  o = o or {}
  local safe = o.safe or {}
  -- o.bar: the page toolbar's band at the bottom (frame bottom to 6 px above the bar's top). The
  -- toolbar stays up while decorating, so the drawer sits on top of it rather than under it.
  local bar = o.bar or 0
  local lifted = bar > (safe.bottom or 0)
  if lifted then safe = { left = safe.left, right = safe.right, top = safe.top, bottom = bar } end
  local below = lifted and bar or 0
  local pad = M.PAD
  local L = { mode = o.side and "side" or "bottom", duck = o.duck == true, phone = o.phone == true, W = W, H = H }

  if L.duck then
    -- While an item is dragged the drawer ducks to a thin strip, but the basket must stay a thumb's
    -- target (44 real CSS px), so the strip is as tall as the basket rather than the old 64 px.
    local d = M.BASKET_MIN
    if L.mode == "side" then
      local w = d + 12
      L.panel = { x = W - w - (safe.right or 0), y = 0, w = w, h = H - below }
      -- The strip's basket sits in the same corner as the chat button (main/presence/chat.lua:
      -- ~48 CSS px, ~15 off the bottom). Lift it clear so the drop target is never under chat.
      L.basket = { x = L.panel.x + (w - d) / 2, y = H - d - 12 - M.CHAT_LIFT - (safe.bottom or 0), w = d, h = d }
    else
      local h = d + 2 * pad + (safe.bottom or 0)
      L.panel = { x = 0, y = H - h, w = W, h = h - below }
      L.basket = { x = W - d - pad - (safe.right or 0), y = L.panel.y + pad, w = d, h = d }
    end
    L.tabs, L.tab_area, L.grid = {}, nil, nil
    L.basket_label = { x = L.basket.x + d / 2, y = L.basket.y + d + 2 }
    return L
  end

  if L.mode == "side" then
    -- Short non-shrunk screens keep the older side drawer. Sideways phones never take this branch:
    -- they draw the desktop layout above, shrunk (lua/screen_scale.lua).
    local w = math.min(300, math.max(238, math.floor(W * 0.34)))
    w = math.min(w, W - 220)
    L.panel = { x = W - w - (safe.right or 0), y = 0, w = w, h = H - below }
    local top = 8 + (o.top_inset or 0)
    local rail = 64
    local tabs_w = 64
    L.tab_area = { x = L.panel.x + 6, y = top, w = tabs_w, h = H - 2 * top - (safe.bottom or 0) }
    L.tab_cols, L.tab_w, L.tab_gap = 1, tabs_w, 5
    L.tab_h = 64
    L.tab_axis = "y"
    L.tab_rows = math.max(1, math.floor((L.tab_area.h + L.tab_gap) / (L.tab_h + L.tab_gap)))
    local gx = L.tab_area.x + tabs_w + 8
    L.gap = 6
    L.cols = 2
    local gw = L.panel.x + w - 10 - gx
    L.tile = math.min(84, math.floor((gw - L.gap) / 2), math.floor((L.tab_area.h - 2 * L.gap) / 3))
    L.basket = { x = L.panel.x + (w - rail) / 2, y = H - 64 - 20 - (safe.bottom or 0), w = rail, h = 64 }
    L.themes = { x = L.basket.x, y = L.basket.y - 8 - 64, w = rail, h = 64 }
    local room_for_rows = H - (top + 22) - 150 - (safe.bottom or 0)
    L.rows = math.max(2, math.min(3, math.floor((room_for_rows + L.gap) / (L.tile + L.gap))))
    L.grid = { x = gx, y = top + 22, w = L.tile * 2 + L.gap, h = L.rows * L.tile + (L.rows - 1) * L.gap }
    L.header = { x = gx, y = top, w = L.panel.x + w - 10 - gx, h = 20 }
    L.dot = { x = L.panel.x + w - 100, y = top + 6, w = 10, h = 10 }
    L.status = { x = L.panel.x + 10, y = top + 6, w = w - 36 }
    L.basket_label = { x = L.basket.x + rail / 2, y = L.basket.y + rail + 2 }
    L.themes_label = { x = L.themes.x + rail / 2, y = L.themes.y + L.themes.h + 1 }
    L.tab_scroll_max = math.max(0, 10 * (L.tab_h + L.tab_gap) - L.tab_gap - L.tab_area.h)
    L.stars = nil
    return L
  end

  -- Bottom drawer: the owner's mock A, at desktop size. A sideways phone lays this out at 1024x576
  -- and shrinks it, so no phone branch is needed here.
  local tile = math.max(M.TILE_MIN, math.min(M.TILE_MAX, math.floor(W / 12)))
  local gap = M.GAP
  local basket_w = math.max(M.BASKET_MIN, tile)
  local grid_h = 2 * tile + gap
  local panel_h = grid_h + 2 * pad
  L.panel = { x = 0, y = H - panel_h - (safe.bottom or 0), w = W, h = panel_h + (safe.bottom or 0) - below }
  L.tile, L.gap, L.rows = tile, gap, 2
  local right = W - pad - (safe.right or 0)
  local avail = right - basket_w - gap - pad
  -- Every category starts at the drawer's left edge, as in the mock; the basket and Themes keep the
  -- drawer's right end. A short category simply leaves cream space between its last tile and the rail.
  L.grid = { x = pad, y = L.panel.y + pad, w = avail, h = grid_h }
  L.line_join = M.JOIN

  -- The tab line, above the drawer. Its bottom overlaps the panel by JOIN px so the active tab joins
  -- the drawer. Whole tabs only: a partial one at the edge reads as cut. A chevron says it scrolls.
  local line_bottom = L.panel.y + M.JOIN
  local line_top = line_bottom - M.TAB_ROW
  L.tab_line = { x = pad, y = line_top, w = right - pad, h = M.TAB_ROW }
  L.tab_area = { x = pad, y = line_top, w = 0, h = M.TAB_ROW }
  L.tab_axis, L.tab_w, L.tab_gap, L.tab_h = "x", M.TAB, 0, M.TAB
  L.done = { x = right - M.DONE, y = line_top, w = M.DONE, h = M.TAB_ROW }
  L.redo = { x = L.done.x - 6 - M.BUTTON, y = line_top, w = M.BUTTON, h = M.TAB_ROW }
  L.undo = { x = L.redo.x - 6 - M.BUTTON, y = line_top, w = M.BUTTON, h = M.TAB_ROW }
  -- An upright phone is too narrow for the tabs and the three buttons on one line: the tabs take the
  -- whole width and the buttons go to the top of the screen, right-aligned, over the wall. A row just
  -- above the tabs sat on the floor, over the player's character (Dec 11 phone screenshot).
  local upright = W < H
  if upright then
    local up = M.upright_buttons(W, safe, o.mail, right)
    L.undo, L.redo, L.done, L.actions_row = up.undo, up.redo, up.done, up.row
  end
  local line_avail = math.max(0, (upright and right or L.undo.x - 6) - pad)
  local hint = 28
  local shown = line_avail >= #M.TABS * L.tab_w and #M.TABS or math.max(1, math.floor((line_avail - hint) / (L.tab_w + L.tab_gap)))
  L.tab_area.w = math.max(L.tab_w, shown * L.tab_w + (shown - 1) * L.tab_gap)
  L.tab_scroll_max = math.max(0, #M.TABS * L.tab_w + (#M.TABS - 1) * L.tab_gap - L.tab_area.w)
  if L.tab_scroll_max > 0 then
    L.tab_hint = { x = L.tab_area.x + L.tab_area.w + 4, y = line_top, w = hint, h = M.TAB_ROW }
  end

  -- The right rail: a small Themes button above the main put-away basket. Both keep the drawer's
  -- right end, where a carried thing is dragged to put it away.
  L.themes = { x = right - basket_w, y = L.grid.y, w = basket_w, h = M.BUTTON }
  -- Storage is a small drop target under Themes, not the rest of the rail.
  L.basket = { x = right - basket_w, y = L.grid.y + M.BUTTON + gap, w = basket_w, h = math.min(M.STORAGE_H, grid_h - M.BUTTON - gap) }
  L.basket_label = { x = L.basket.x + basket_w / 2, y = L.basket.y + L.basket.h - 16 }
  L.themes_label = { x = L.themes.x + basket_w / 2, y = L.themes.y + L.themes.h - 12 }
  L.dot = { x = pad + 2, y = line_top + 6, w = 10, h = 10 }
  L.status = { x = pad + 16, y = line_top + 4, w = L.undo.x - pad - 24 }
  if upright then L.dot.y, L.status.y = L.done.y + 6, L.done.y + 4 end
  L.stars = nil
  return L
end

-- Upright screens: undo, redo and Done in a row at the top right, clear of Percy's mail corner (the
-- page toolbar's top-left button; mail = { right, bottom } in layout px, or nil while it is hidden).
-- Upright, one layout px is one CSS px, so the 56 px buttons are thumb targets as they stand. Done
-- narrows (never below UP_DONE_MIN) before the row gives way; only when even that does not fit beside
-- Percy does the row drop below his corner.
M.UP_BUTTON = 56
M.UP_DONE_MIN = 96
M.UP_TOP = 8
M.UP_GAP, M.UP_DONE_GAP = 6, 8
M.UP_MAIL_GAP = 6
function M.upright_buttons(W, safe, mail, right)
  safe = safe or {}
  right = right or (W - M.PAD - (safe.right or 0))
  local b = M.UP_BUTTON
  local top = (safe.top or 0) + M.UP_TOP
  local left = math.max(M.PAD + (safe.left or 0), mail and (mail.right + M.UP_MAIL_GAP) or 0)
  local fixed = b + M.UP_GAP + b + M.UP_DONE_GAP
  local done_w = math.min(M.DONE, math.max(M.UP_DONE_MIN, right - left - fixed))
  if mail and right - left < fixed + M.UP_DONE_MIN then
    -- Too narrow beside Percy: the row goes under his corner instead of over him.
    top = math.max(top, mail.bottom + M.UP_MAIL_GAP)
    done_w = math.min(M.DONE, math.max(M.UP_DONE_MIN, right - M.PAD - (safe.left or 0) - fixed))
  end
  local done = { x = right - done_w, y = top, w = done_w, h = b }
  local redo = { x = done.x - M.UP_DONE_GAP - b, y = top, w = b, h = b }
  local undo = { x = redo.x - M.UP_GAP - b, y = top, w = b, h = b }
  return { undo = undo, redo = redo, done = done, row = { x = undo.x, y = top, w = right - undo.x, h = b } }
end

-- A tab's rect. Bottom drawers scroll sideways; side drawers scroll the vertical rail.
function M.tab_rect(L, i, scroll)
  if not L.tab_area then return nil end
  scroll = scroll or 0
  if (L.tab_axis or "y") == "x" then
    return { x = L.tab_area.x + (i - 1) * (L.tab_w + (L.tab_gap or 0)) - scroll,
      y = L.tab_area.y, w = L.tab_w, h = L.tab_h }
  end
  local cols, rows = L.tab_cols or 1, L.tab_rows or 2
  local col = (i - 1) % cols
  local row = math.floor((i - 1) / cols)
  local s = (cols == 1 and scroll or 0)
  return {
    x = L.tab_area.x + col * (L.tab_w + (L.tab_gap or 6)),
    y = L.tab_area.y + row * (L.tab_h + (L.tab_gap or 6)) - s,
    w = L.tab_w, h = L.tab_h,
  }
end

-- A tile's rect; bottom layouts scroll sideways, side layouts scroll down.
function M.tile_rect(L, i, scroll)
  if not L.grid then return nil end
  scroll = scroll or 0
  if L.mode == "side" then
    local cols = L.cols or 2
    local col = (i - 1) % cols
    local row = math.floor((i - 1) / cols)
    return { x = L.grid.x + col * (L.tile + L.gap), y = L.grid.y + row * (L.tile + L.gap) - scroll, w = L.tile, h = L.tile }
  end
  local rows = L.rows or 2
  local col = math.floor((i - 1) / rows)
  local row = (i - 1) % rows
  return { x = L.grid.x + col * (L.tile + L.gap) - scroll, y = L.grid.y + row * (L.tile + L.gap), w = L.tile, h = L.tile }
end

-- The picture inside a tile, inset so the badges have room.
function M.tile_art(tile, inset)
  inset = inset or 10
  return { x = tile.x + inset, y = tile.y + inset, w = math.max(0, tile.w - 2 * inset), h = math.max(0, tile.h - 2 * inset) }
end

-- How far the tiles can scroll for n cards.
function M.scroll_max(L, n)
  if not L.grid then return 0 end
  if L.mode == "side" then
    local cols = L.cols or 2
    local rows = math.ceil((n or 0) / cols)
    return math.max(0, rows * L.tile + math.max(0, rows - 1) * L.gap - L.grid.h)
  end
  local rows = L.rows or 2
  local cols = math.ceil((n or 0) / rows)
  return math.max(0, cols * L.tile + math.max(0, cols - 1) * L.gap - L.grid.w)
end

-- Visible columns/rows, for the tests and the scroll hint.
function M.visible(L)
  if not L.grid then return 0, 0 end
  return math.max(1, math.floor((L.grid.w + L.gap) / (L.tile + L.gap))),
    math.max(1, math.floor((L.grid.h + L.gap) / (L.tile + L.gap)))
end

-- The big round Decorate/Done button (F2-A/B). In edit mode it sits above the drawer.
function M.action(W, H, L, safe, edit)
  safe = safe or {}
  local d = 64
  if edit and L and L.panel then
    if L.mode == "side" then
      return { x = L.panel.x - 12 - d, y = H - 16 - d - (safe.bottom or 0), w = d, h = d }
    end
    return { x = W - 16 - d - (safe.right or 0), y = L.panel.y - 12 - d, w = d, h = d }
  end
  -- Idle: a berry disc in the toolbar's button language; the word "Decorate" under it is gone (the roller says it).
  local pw, ph = M.DECORATE_W, M.DECORATE_H
  return { x = W - 16 - pw - (safe.right or 0), y = H - M.CHAT_CLEAR - ph - (safe.bottom or 0), w = pw, h = ph }
end
M.DECORATE_DISC = 62
M.DECORATE_W, M.DECORATE_H = 62, 62
-- The chat button (main/presence/chat.lua: up to 56 px, 18 px off the bottom) owns the corner and is
-- drawn over this GUI, so the idle button sits 12 px above it.
M.CHAT_CLEAR = 18 + 56 + 12
-- On a sideways phone the chat disc's own corner (the drawer's duck strip) needs the same clearance
-- in the 600-tall layout: chat is ~48 CSS px tall with ~15 below it, about 78 layout px at s = 0.65.
M.CHAT_LIFT = 78

return M
